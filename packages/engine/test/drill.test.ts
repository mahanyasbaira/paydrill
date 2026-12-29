import type { DrillEvent, DrillReport, Verdict } from "@paydrill/shared";
import { afterEach, expect, test } from "vitest";
import { runDrill } from "../src/drill.ts";
import { ASSET, creditExactly, startFakeTarget, WRONG_ISSUER_ASSET } from "./fake-target.ts";

const TIMING = { pollMs: 5, creditDeadlineMs: 60, settleMs: 30 };
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

async function drill(
  credit: Parameters<typeof startFakeTarget>[0],
  overrides?: Record<string, unknown>,
) {
  const target = await startFakeTarget(credit, overrides);
  closers.push(target.close);
  const events: DrillEvent[] = [];
  const report = await runDrill({
    targetUrl: target.url,
    lanes: [target.lane],
    asset: ASSET,
    timing: TIMING,
    onEvent: (event) => events.push(event),
  });
  return { report, events };
}

const withVerdict = (report: DrillReport, verdict: Verdict) =>
  report.results.filter((result) => result.verdict === verdict).map(({ id }) => id);

test("a correct target passes everything", async () => {
  const { report, events } = await drill(creditExactly);
  expect(withVerdict(report, "pass")).toHaveLength(15);
  expect(report.results.every(({ txHashes }) => txHashes.length > 0)).toBe(true);
  expect(events.at(0)?.type).toBe("run-started");
  expect(events.at(-1)).toEqual({ type: "run-finished", report });
});

test("a target that never credits anyone passes nothing", async () => {
  const { report } = await drill(() => {});
  expect(withVerdict(report, "pass")).toEqual([]);
  expect(withVerdict(report, "error")).toEqual([
    "no-id",
    "unknown-id",
    "lookalike-token",
    "wrong-issuer",
    "failed-transaction",
  ]);
});

test("crediting everything it sees fails the counterfeit and failed payments", async () => {
  const { report } = await drill((customers, deposit) =>
    creditExactly(customers, { ...deposit, genuine: true }),
  );
  expect(withVerdict(report, "fail")).toEqual([
    "lookalike-token",
    "wrong-issuer",
    "failed-transaction",
  ]);
});

test("comparing ids as numbers fails only the large id scenario", async () => {
  const { report } = await drill((customers, deposit) => {
    const match = customers.find(({ id }) => Number(id) === Number(deposit.id));
    creditExactly(customers, { ...deposit, id: match?.id });
  });
  expect(withVerdict(report, "fail")).toEqual(["large-id"]);
});

test("rounding an id before an exact lookup fails the large id scenario", async () => {
  const { report } = await drill((customers, deposit) => {
    const rounded = deposit.id === undefined ? undefined : BigInt(Number(deposit.id));
    creditExactly(customers, { ...deposit, id: rounded });
  });
  expect(withVerdict(report, "fail")).toContain("large-id");
});

test("one deposit per transaction loses a customer's money", async () => {
  const seen = new Set<number>();
  const { report } = await drill((customers, deposit) => {
    if (deposit.genuine && !seen.has(deposit.transaction)) creditExactly(customers, deposit);
    seen.add(deposit.transaction);
  });
  expect(withVerdict(report, "fail")).toEqual(["two-customers-one-transaction"]);
});

test("a second credit that arrives late is still caught", async () => {
  const { report } = await drill((customers, deposit) => {
    creditExactly(customers, deposit);
    setTimeout(() => creditExactly(customers, deposit), 15);
  });
  expect(withVerdict(report, "fail")).toContain("w-address");
});

test("addresses the target does not offer are skipped, not failed", async () => {
  const { report } = await drill(creditExactly, { w: undefined, contract: undefined });
  expect(withVerdict(report, "skipped")).toEqual(["w-address", "no-id", "wrong-issuer"]);
  expect(withVerdict(report, "pass")).toHaveLength(12);
});

test("a target with only a memo address still gets the contract call and path payment", async () => {
  const { report } = await drill(creditExactly, { w: undefined, m: undefined, contract: undefined });
  expect(withVerdict(report, "pass")).toEqual(
    expect.arrayContaining(["contract-call-to-memo-address", "path-payment", "issuer-payment"]),
  );
});

test("a target with only a W address skips the classic account scenarios", async () => {
  const { report } = await drill(creditExactly, { m: undefined, g: undefined });
  expect(withVerdict(report, "skipped")).toEqual([
    "m-address",
    "g-address-memo",
    "contract-call-to-memo-address",
    "path-payment",
  ]);
});

test("refuses a target that accepts a different asset before paying anything", async () => {
  const target = await startFakeTarget(creditExactly, {
    asset: {
      contractId: WRONG_ISSUER_ASSET.contractId("Test SDF Network ; September 2015"),
      code: WRONG_ISSUER_ASSET.getCode(),
      issuer: WRONG_ISSUER_ASSET.getIssuer(),
    },
  });
  closers.push(target.close);
  const events: DrillEvent[] = [];
  await expect(
    runDrill({
      targetUrl: target.url,
      lanes: [target.lane],
      asset: ASSET,
      timing: TIMING,
      onEvent: (event) => events.push(event),
    }),
  ).rejects.toThrow("The target accepts");
  expect(events.map(({ type }) => type)).toEqual(["run-started", "run-failed"]);
});
