import type { DrillEvent, DrillReport } from "@paydrill/shared";
import { afterEach, describe, expect, test } from "vitest";
import { runDrill } from "../src/drill.ts";
import { sleep } from "../src/network.ts";
import { RunStore } from "../src/runs.ts";
import type { Scenario } from "../src/scenarios/scenario.ts";
import { ASSET, creditExactly, startFakeTarget, type Deposit, type FakeCustomer } from "./fake-target.ts";

const TIMING = { pollMs: 5, creditDeadlineMs: 60, settleMs: 30 };
/** Longer than a case can take, so the case before it has been judged. */
const AFTER_THE_CASE = 250;
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

/**
 * One ordinary payment, a second case that is still running after the first was judged, and an
 * isolated case at the end like the heist. `duringSecond` and `duringLast` change the target then.
 */
async function drill({
  credit = creditExactly,
  duringSecond = () => {},
  duringLast = () => {},
}: {
  credit?: (customers: FakeCustomer[], deposit: Deposit) => void;
  duringSecond?: Change;
  duringLast?: Change;
}) {
  const seen: { customers: FakeCustomer[]; deposit: Deposit }[] = [];
  const target = await startFakeTarget((customers, deposit) => {
    seen.push({ customers, deposit });
    credit(customers, deposit);
  });
  closers.push(target.close);
  const payment = (id: string, extra: Partial<Scenario>, before: () => void | Promise<void> = () => {}): Scenario => ({
    id,
    title: id,
    why: "",
    ...extra,
    async run({ newCustomer, nextAmount, payments }) {
      await before();
      const { customerId, addresses } = await newCustomer();
      const amount = nextAmount();
      await payments.pay(addresses.w!, amount);
      return { sent: "Sent it.", expected: [{ customerId, amount }] };
    },
  });
  /** Gives the first customer what the first payment was worth, once more. */
  const creditFirstAgain = () => creditExactly(seen[0]!.customers, seen[0]!.deposit);
  const change = { creditFirstAgain, stopTarget: target.close };
  const events: DrillEvent[] = [];
  const report = await runDrill({
    targetUrl: target.url,
    lanes: [target.lane],
    ledger: target.ledger,
    asset: ASSET,
    timing: TIMING,
    scenarios: [
      payment("first", {}),
      payment("second", {}, async () => {
        await sleep(AFTER_THE_CASE);
        duringSecond(change);
      }),
      payment("last", { alone: true }, () => duringLast(change)),
    ],
    onEvent: (event) => events.push(event),
  });
  return { report, events };
}
type Change = (change: { creditFirstAgain: () => void; stopTarget: () => void }) => void;

const verdicts = ({ results }: DrillReport) => Object.fromEntries(results.map(({ id, verdict }) => [id, verdict]));
const missTheFirst = (customers: FakeCustomer[], deposit: Deposit) => {
  if (deposit.transaction !== 1) creditExactly(customers, deposit);
};

describe("every case is judged from the last read", () => {
  test("a second credit that comes after its case is a mismatch, for that case only", async () => {
    const { report } = await drill({ duringSecond: ({ creditFirstAgain }) => creditFirstAgain() });
    expect(verdicts(report)).toEqual({ first: "fail", second: "pass", last: "pass" });
    const { expected, observed } = report.results[0]!.credits[0]!;
    expect(BigInt(observed)).toBe(2n * BigInt(expected));
  });

  test("a second credit during the last isolated case is a mismatch too", async () => {
    const { report } = await drill({ duringLast: ({ creditFirstAgain }) => creditFirstAgain() });
    expect(verdicts(report)).toEqual({ first: "fail", second: "pass", last: "pass" });
  });

  test("the exact amount after the deadline is a pass that says it was late", async () => {
    const { report } = await drill({ credit: missTheFirst, duringSecond: ({ creditFirstAgain }) => creditFirstAgain() });
    expect(verdicts(report)).toEqual({ first: "pass", second: "pass", last: "pass" });
    expect(report.results[0]!.detail).toMatch(/late/i);
    expect(report.results[0]!.credits[0]!.observed).toBe(report.results[0]!.credits[0]!.expected);
  });

  test("a last read that fails leaves no pass standing", async () => {
    const { report } = await drill({ duringLast: ({ stopTarget }) => stopTarget() });
    expect(Object.values(verdicts(report))).toEqual(["error", "error", "error"]);
  });
});

describe("what must stay as it is", () => {
  test("money that never comes is a mismatch, for that case only", async () => {
    const { report } = await drill({ credit: missTheFirst });
    expect(verdicts(report)).toEqual({ first: "fail", second: "pass", last: "pass" });
  });

  test("the last word on each case in the stream is what the report says", async () => {
    const { report, events } = await drill({ duringSecond: ({ creditFirstAgain }) => creditFirstAgain() });
    const shown = new Map(events.flatMap((event) => (event.type === "scenario-finished" ? [[event.result.id, event.result]] : [])));
    for (const result of report.results) expect(shown.get(result.id)).toEqual(result);
    expect(events.at(-1)).toEqual({ type: "run-finished", report });
  });

  test("too much credit is still proof when the last read fails", async () => {
    const twice = (customers: FakeCustomer[], deposit: Deposit) => {
      creditExactly(customers, deposit);
      if (deposit.transaction === 1) creditExactly(customers, deposit);
    };
    const { report } = await drill({ credit: twice, duringLast: ({ stopTarget }) => stopTarget() });
    expect(verdicts(report)).toEqual({ first: "fail", second: "error", last: "error" });
    expect(report.metadata!.lastRead).toBeNull();
  });

  test("a missing credit may only be late, so without the last read it isn't a mismatch", async () => {
    const { report } = await drill({ credit: missTheFirst, duringLast: ({ stopTarget }) => stopTarget() });
    expect(verdicts(report).first).toBe("error");
  });
});

test("the times say when a credit came and which read decided", async () => {
  const late = await drill({ credit: missTheFirst, duringSecond: ({ creditFirstAgain }) => creditFirstAgain() });
  const [first, second] = late.report.results.map(({ timing }) => timing!);
  expect(first).toMatchObject({ isLate: true, isLastRead: true, firstSeenAt: first!.readAt });
  expect(second).toMatchObject({ isLate: false, isLastRead: true, readAt: first!.readAt });
  expect(Date.parse(second!.firstSeenAt!)).toBeGreaterThanOrEqual(Date.parse(second!.paidAt));
  expect(late.report.metadata!.lastRead).toEqual({ at: first!.readAt, customers: 4 });
  const never = await drill({ credit: missTheFirst });
  expect(never.report.results[0]!.timing).toMatchObject({ isLate: false, firstSeenAt: null });
});

test("a run in progress keeps one result per case, the newest", async () => {
  const { events, report } = await drill({ duringSecond: ({ creditFirstAgain }) => creditFirstAgain() });
  let send = (_event: DrillEvent) => {};
  const runs = new RunStore(({ onEvent }) => {
    send = onEvent;
    return new Promise(() => {});
  });
  const runId = runs.start("http://target.test");
  const beforeTheEnd = events.slice(0, -1);
  beforeTheEnd.forEach((event) => send(event));
  expect(runs.report(runId)!.results).toEqual(report.results);
  const first = beforeTheEnd.flatMap((event) => (event.type === "scenario-finished" && event.result.id === "first" ? [event] : []));
  expect(first.map(({ provisional, result }) => [provisional, result.verdict])).toEqual([[true, "pass"], [undefined, "fail"]]);
});
