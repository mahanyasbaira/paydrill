import type { DrillEvent, DrillReport, Verdict } from "@paydrill/shared";
import { afterEach, expect, test } from "vitest";
import { runDrill } from "../src/drill.ts";
import { sleep } from "../src/network.ts";
import type { Ledger } from "../src/payments.ts";
import { SCENARIOS } from "../src/scenarios/index.ts";
import type { ScenarioContext, ScenarioOutcome } from "../src/scenarios/scenario.ts";
import {
  ASSET,
  creditExactly,
  PAYOUT_HASH,
  startFakeTarget,
  WRONG_ISSUER_ASSET,
  type Deposit,
  type FakeCustomer,
} from "./fake-target.ts";

const TIMING = { pollMs: 5, creditDeadlineMs: 60, settleMs: 30 };
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

async function drill(
  credit: Parameters<typeof startFakeTarget>[0],
  overrides?: Record<string, unknown>,
  {
    optIn,
    withdraw,
    ledger,
    ...options
  }: {
    optIn?: boolean;
    withdraw?: Parameters<typeof startFakeTarget>[2];
    ledger?: Partial<Ledger> | ((real: Ledger) => Partial<Ledger>);
    amountSeed?: string;
    engineCommit?: string;
  } = {},
) {
  const target = await startFakeTarget(credit, overrides, withdraw, optIn);
  closers.push(target.close);
  const events: DrillEvent[] = [];
  const report = await runDrill({
    targetUrl: target.url,
    lanes: [target.lane],
    ledger: { ...target.ledger, ...(typeof ledger === "function" ? ledger(target.ledger) : ledger) },
    asset: ASSET,
    timing: TIMING,
    ...options,
    onEvent: (event) => events.push(event),
  });
  return { report, events };
}

const creditAnything = (customers: FakeCustomer[], deposit: Deposit) =>
  creditExactly(customers, { ...deposit, genuine: true });

const withVerdict = (report: DrillReport, verdict: Verdict) =>
  report.results.filter((result) => result.verdict === verdict).map(({ id }) => id);

test("a correct target passes everything", async () => {
  const { report, events } = await drill(creditExactly);
  expect(withVerdict(report, "pass")).toHaveLength(16);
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
    "heist",
  ]);
});

test("crediting everything it sees fails the counterfeit and failed payments", async () => {
  const { report } = await drill(creditAnything);
  expect(withVerdict(report, "fail")).toEqual([
    "lookalike-token",
    "wrong-issuer",
    "failed-transaction",
    "heist",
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

test("two customers with each other's money fail, even though the total is right", async () => {
  const seen = new Map<number, Deposit[]>();
  const { report } = await drill((customers, deposit) => {
    const pair = seen.get(deposit.transaction) ?? [];
    seen.set(deposit.transaction, [...pair, deposit]);
    if (!deposit.genuine) return;
    if (pair.length === 0) return creditExactly(customers, deposit);
    const [first] = pair as [Deposit];
    // Undo the first credit, then pay both the wrong way round.
    creditExactly(customers, { ...first, amount: -first.amount });
    creditExactly(customers, { ...first, id: deposit.id });
    creditExactly(customers, { ...deposit, id: first.id });
  });
  const result = report.results.find(({ id }) => id === "two-customers-one-transaction")!;
  const total = (field: "expected" | "observed") =>
    result.credits.reduce((sum, credit) => sum + BigInt(credit[field]), 0n);
  expect(total("observed")).toBe(total("expected"));
  expect(withVerdict(report, "fail")).toEqual(["two-customers-one-transaction"]);
});

/** Drills the no-id scenario next to another one, with control over when each step happens. */
async function drillNoId(
  credit: Parameters<typeof startFakeTarget>[0],
  neighbour: (context: ScenarioContext, stopTarget: () => void) => Promise<ScenarioOutcome>,
  delayMs = 0,
) {
  const target = await startFakeTarget(credit);
  closers.push(target.close);
  const events: DrillEvent[] = [];
  const report = await runDrill({
    targetUrl: target.url,
    lanes: [
      {
        ...target.lane,
        async payContract(contractId, amount) {
          await sleep(delayMs);
          return target.lane.payContract(contractId, amount);
        },
      },
    ],
    ledger: target.ledger,
    asset: ASSET,
    timing: TIMING,
    scenarios: [
      SCENARIOS.find(({ id }) => id === "no-id")!,
      { id: "neighbour", title: "", why: "", run: (context) => neighbour(context, target.close) },
    ],
    onEvent: (event) => events.push(event),
  });
  return { events, noId: report.results[0]!, neighbour: report.results[1]! };
}

test("a deposit with no id that goes to the newest customer is caught in someone else's balance", async () => {
  const { events, noId, neighbour } = await drillNoId(
    (customers, deposit) =>
      creditExactly(customers, { ...deposit, id: deposit.id ?? customers.at(-1)!.id }),
    async ({ newCustomer, nextAmount, payments }) => {
      await sleep(50); // so that this customer is the newest
      const { customerId, addresses } = await newCustomer();
      const amount = nextAmount();
      await payments.pay(addresses.w!, amount);
      return { sent: "", expected: [{ customerId, amount }] };
    },
    250, // after the neighbour's own balance was judged
  );
  expect(noId.verdict).toBe("fail");
  expect(noId.detail).toMatch(/drill-\w+-neighbour-1 was credited \d+ stroops of it/);
  expect(neighbour.verdict).toBe("pass");
  // Nobody watching the run may see it pass first.
  const shown = events.flatMap((event) =>
    event.type === "scenario-finished" && event.result.id === "no-id" ? [event.result.verdict] : [],
  );
  expect(shown).toEqual(["fail"]);
});

test("without a last look at every balance, unassigned money proves nothing", async () => {
  const { noId } = await drillNoId(creditExactly, async (_context, stopTarget) => {
    await sleep(400); // the no-id scenario has passed by now
    stopTarget();
    return { sent: "", expected: [] };
  });
  expect(noId.verdict).toBe("error");
  expect(noId.detail).toContain("could not read every customer's balance");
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
  expect(withVerdict(report, "skipped")).toEqual([
    "w-address",
    "no-id",
    "wrong-issuer",
    "heist",
  ]);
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
      ledger: target.ledger,
      asset: ASSET,
      timing: TIMING,
      onEvent: (event) => events.push(event),
    }),
  ).rejects.toThrow("The target accepts");
  expect(events.map(({ type }) => type)).toEqual(["run-started", "run-failed"]);
});

const heistOf = (report: DrillReport) => report.results.find(({ id }) => id === "heist")!;

test("one forged deposit empties the vault of a target that believes it", async () => {
  const { report } = await drill(creditAnything);
  const { verdict, txHashes, withdrawal } = heistOf(report);
  expect(verdict).toBe("fail");
  expect(withdrawal).toMatchObject({ outcome: "paid", vaultAfter: "0", txHash: PAYOUT_HASH });
  expect(withdrawal!.vaultBefore).toBe(withdrawal!.requested);
  expect(BigInt(withdrawal!.vaultBefore)).toBeGreaterThan(0n);
  expect(txHashes).toContain(PAYOUT_HASH);
});

test("a correct target refuses the withdrawal and keeps its vault", async () => {
  const { report } = await drill(creditExactly);
  const { verdict, withdrawal } = heistOf(report);
  expect(verdict).toBe("pass");
  expect(withdrawal).toMatchObject({
    outcome: "refused",
    reason: "not enough credit",
    txHash: null,
  });
  expect(withdrawal!.vaultAfter).toBe(withdrawal!.vaultBefore);
});

test("the heist runs after every other scenario has finished", async () => {
  const { events } = await drill(creditExactly);
  const started = events.findIndex(
    (event) => event.type === "scenario-started" && event.scenarioId === "heist",
  );
  const isFrom = (event: DrillEvent) => event.type === "payment-sent" && event.scenarioId !== "heist";
  expect(events.slice(0, started).filter(isFrom).length).toBeGreaterThan(15);
  expect(events.slice(started).filter(isFrom)).toEqual([]);
});

test("a target without withdrawals skips the heist", async () => {
  const { report } = await drill(creditExactly, { withdrawals: undefined });
  expect(withVerdict(report, "skipped")).toEqual(["heist"]);
});

test("saying the withdrawal was refused does not hide a payout", async () => {
  const { report } = await drill(creditExactly, {}, {
    withdraw: (_customer, amount) => ({
      status: 409,
      body: { error: "refused" },
      taken: amount,
    }),
  });
  expect(heistOf(report)).toMatchObject({
    verdict: "fail",
    withdrawal: { outcome: "refused", vaultAfter: "0" },
  });
});

test("a payout the ledger does not know is not reported as one", async () => {
  const { report } = await drill(creditExactly, {}, {
    withdraw: () => ({ status: 200, body: { txHash: "cd".repeat(32) }, taken: 0n }),
  });
  expect(heistOf(report)).toMatchObject({ verdict: "error", withdrawal: { txHash: null } });
});

test("a crash while withdrawing does not hide the false credit", async () => {
  const { report } = await drill(creditAnything, {}, {
    withdraw: () => ({ status: 500, body: null, taken: 0n }),
  });
  expect(heistOf(report)).toMatchObject({ verdict: "fail", withdrawal: { outcome: "unclear" } });
});

test("a forged deposit given to a customer from an earlier case fails the heist", async () => {
  // In the heist two payments go out after everything else, and the first of them is the forgery.
  const { report } = await drill((customers, deposit) => {
    creditExactly(customers, deposit);
    const isHeistForgery = !deposit.genuine && deposit.amount > 100_000_000n;
    if (isHeistForgery) customers[1]!.credited += deposit.amount;
  });
  expect(withVerdict(report, "fail")).toEqual(["heist"]);
  expect(heistOf(report).detail).toMatch(/That money belongs to nobody, but \S+ was credited/);
});

test("a payout hash that can't be looked up does not hide the empty vault", async () => {
  const confirms = async () => {
    throw new Error("rpc is down");
  };
  const { report } = await drill(creditAnything, {}, { ledger: { confirms } });
  expect(heistOf(report)).toMatchObject({ verdict: "fail", withdrawal: { vaultAfter: "0", txHash: null } });
});

/** The heist reads the vault once before it forges anything. Every later read fails. */
const vaultGoesDark = ({ balanceOf }: Ledger): Partial<Ledger> => {
  let reads = 0;
  return {
    balanceOf: async (address) => {
      if (reads++ > 0) throw new Error("rpc is down");
      return balanceOf(address);
    },
  };
};

test("a vault that can't be read keeps the false credit, and is never a pass", async () => {
  const careless = heistOf((await drill(creditAnything, {}, { ledger: vaultGoesDark })).report);
  expect(careless.verdict).toBe("fail");
  expect(BigInt(careless.credits[0]!.observed)).toBeGreaterThan(0n);
  const careful = heistOf((await drill(creditExactly, {}, { ledger: vaultGoesDark })).report);
  expect(careful).toMatchObject({ verdict: "error" });
  expect(careful.detail).toContain("could not be checked (rpc is down)");
});

test("one failed look at the vault afterwards does not lose the first one", async () => {
  let reads = 0;
  const { report } = await drill(creditExactly, {}, {
    ledger: ({ balanceOf }) => ({
      balanceOf: async (address) => {
        if (++reads > 3) throw new Error("rpc is down");
        return balanceOf(address);
      },
    }),
  });
  expect(heistOf(report)).toMatchObject({ verdict: "pass", withdrawal: { outcome: "refused" } });
});

test("a refusal can't put control characters in the report", async () => {
  const { report } = await drill(creditExactly, {}, {
    withdraw: () => ({ status: 409, body: { error: "no\u001b[2J\u009b1m\u202Emoney\n" }, taken: 0n }),
  });
  expect(heistOf(report).withdrawal!.reason).toBe("no [2J 1m money");
  expect(heistOf(report).detail).not.toMatch(/[\p{Cc}\p{Cf}]/u);
});

test("a memo-only target that hasn't opted in skips the contract call case", async () => {
  const memoOnly = { w: undefined, m: undefined, contract: undefined };
  const { report } = await drill(creditExactly, memoOnly, { optIn: false });
  expect(withVerdict(report, "skipped")).toContain("contract-call-to-memo-address");
  expect(withVerdict(report, "fail")).toEqual([]);
  const skipped = report.results.find(({ id }) => id === "contract-call-to-memo-address")!;
  expect(skipped).toMatchObject({ txHashes: [], credits: [] });
});

test("the same seed pays the same amounts, scenario by scenario", async () => {
  const amounts = ({ results }: DrillReport) =>
    results.map(({ id, credits }) => [id, credits.map(({ expected }) => expected)]);
  const [first, second, other] = await Promise.all(
    ["a", "a", "b"].map((amountSeed) => drill(creditExactly, {}, { amountSeed })),
  );
  expect(amounts(first!.report)).toEqual(amounts(second!.report));
  expect(amounts(first!.report)).not.toEqual(amounts(other!.report));
});

test("the report says how it was made", async () => {
  const { report } = await drill(creditExactly, {}, { amountSeed: "a", engineCommit: "abc1234" });
  expect(report.metadata).toEqual({
    asset: ASSET.toString(),
    engineCommit: "abc1234",
    amountSeed: "a",
    observation: { creditDeadlineMs: 60, settleMs: 30 },
    verdictPolicy: 2,
    lastRead: { at: expect.any(String), customers: expect.any(Number) },
  });
  for (const { txHashes, ledgers } of report.results) {
    expect(Object.keys(ledgers!).sort()).toEqual([...new Set(txHashes)].sort());
  }
  expect((await drill(creditExactly)).report.metadata).not.toHaveProperty("engineCommit");
});
