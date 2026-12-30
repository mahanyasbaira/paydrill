import { randomUUID } from "node:crypto";
import type { DrillEvent, DrillReport, ReportMetadata, ScenarioResult } from "@paydrill/shared";
import type { Asset } from "@stellar/stellar-sdk";
import { conclude, type Attempt, type Reading } from "./conclude.ts";
import { messageOf, sleep } from "./network.ts";
import type { Ledger, Payments } from "./payments.ts";
import { describeScenario, SCENARIOS } from "./scenarios/index.ts";
import {
  amountsFor,
  ScenarioSkipped,
  type Expectation,
  type Scenario,
  type ScenarioContext,
} from "./scenarios/scenario.ts";
import { applyStrays, findStrays, type Trail } from "./strays.ts";
import { parseTargetUrl, TargetClient, TargetError } from "./target.ts";
import { judge, judgeUnread } from "./verdict.ts";
import { attemptWithdrawal } from "./withdrawal.ts";

export interface Timing {
  pollMs: number;
  /** How long a target has to credit a payment after the ledger confirmed it. */
  creditDeadlineMs: number;
  /**
   * How long a case then waits before its own reading. Ledgers close about every 5 s, so 10 s
   * gives a target two more ledgers and several polls to credit something late,
   * twice, or to the wrong customer.
   */
  settleMs: number;
}

export const DEFAULT_TIMING: Timing = { pollMs: 1_000, creditDeadlineMs: 45_000, settleMs: 10_000 };

export interface DrillOptions {
  targetUrl: string;
  /** Scenario n uses lane n, so scenarios never wait for each other's account. */
  lanes: Payments[];
  ledger: Ledger;
  asset: Asset;
  runId?: string;
  timing?: Timing;
  scenarios?: readonly Scenario[];
  /** Runs with the same seed pay the same amounts. */
  amountSeed?: string;
  engineCommit?: string;
  onEvent?: (event: DrillEvent) => void;
}

/** Runs every scenario against one target. Rejects only if the drill could not start. */
export async function runDrill({
  targetUrl,
  lanes,
  ledger,
  asset,
  runId = randomUUID(),
  timing = DEFAULT_TIMING,
  scenarios = SCENARIOS,
  amountSeed,
  engineCommit,
  onEvent = () => {},
}: DrillOptions): Promise<DrillReport> {
  const startedAt = new Date().toISOString();
  onEvent({ type: "run-started", runId, scenarios: scenarios.map(describeScenario) });

  let results: ScenarioResult[];
  let url: string;
  let lastRead: ReportMetadata["lastRead"];
  try {
    if (lanes.length === 0) throw new Error("No payer accounts are configured");
    url = parseTargetUrl(targetUrl).href;
    const target = new TargetClient(targetUrl);
    const trails = [await checkTarget(target, `drill-${runId}-check`, asset)];
    const run = async (scenario: Scenario): Promise<Attempt> => {
      onEvent({ type: "scenario-started", scenarioId: scenario.id });
      const { attempt, trail } = await runScenario(scenario, {
        target,
        lane: lanes[scenarios.indexOf(scenario) % lanes.length]!,
        ledger,
        customerPrefix: `drill-${runId.slice(0, 8)}-${scenario.id}`,
        timing,
        nextAmount: amountsFor(scenario.id, amountSeed),
        onPayment: (txHash) => onEvent({ type: "payment-sent", scenarioId: scenario.id, txHash }),
      });
      trails.push(trail);
      if (!scenario.unassigned) {
        const result = conclude(attempt, timing.creditDeadlineMs);
        onEvent({ type: "scenario-finished", result, provisional: true });
      }
      return attempt;
    };
    const attempts = await Promise.all(scenarios.filter(({ alone }) => !alone).map(run));
    for (const scenario of scenarios.filter(({ alone }) => alone)) {
      attempts.push(await run(scenario));
    }
    ({ results, lastRead } = await judgeAll(target, attempts, trails, timing));
    for (const result of results) onEvent({ type: "scenario-finished", result });
  } catch (error) {
    onEvent({ type: "run-failed", message: messageOf(error) });
    throw error;
  }

  const metadata: ReportMetadata = {
    asset: asset.toString(),
    ...(engineCommit && { engineCommit }),
    ...(amountSeed && { amountSeed }),
    observation: { creditDeadlineMs: timing.creditDeadlineMs, settleMs: timing.settleMs },
    verdictPolicy: 2,
    lastRead,
  };
  const report: DrillReport = {
    runId,
    targetUrl: url,
    network: "testnet",
    startedAt,
    finishedAt: new Date().toISOString(),
    results,
    metadata,
  };
  onEvent({ type: "run-finished", report });
  return report;
}

/** Finds setup mistakes before any money is sent. */
async function checkTarget(
  target: TargetClient,
  customerId: string,
  asset: Asset,
): Promise<Trail> {
  const customer = await target.createCustomer(customerId);
  const balance = await target.creditedStroops(customerId);
  if (!customer.asset.equals(asset)) {
    throw new TargetError(
      `The target accepts ${customer.asset}, but this drill pays in ${asset}. Set the target up to accept the drill asset.`,
    );
  }
  // Nobody ever pays this customer, so they must not end up with anything.
  return {
    scenarioId: "check",
    unassigned: false,
    sent: null,
    amounts: [],
    customers: new Map([[customerId, balance]]),
    owed: new Map([[customerId, 0n]]),
  };
}

/** Reads every customer once, now that nothing else will be sent, and judges every case from that. */
async function judgeAll(
  target: TargetClient,
  attempts: Attempt[],
  trails: Trail[],
  timing: Timing,
): Promise<{ results: ScenarioResult[]; lastRead: ReportMetadata["lastRead"] }> {
  const trailOf = (scenarioId: string) => trails.find((trail) => trail.scenarioId === scenarioId)!;
  const customerIds = trails.flatMap(({ customers }) => [...customers.keys()]);
  let balances: ReadonlyMap<string, bigint>;
  try {
    balances = await retryUntil(Date.now() + timing.creditDeadlineMs, timing.pollMs, () =>
      readBalances(target, customerIds),
    );
  } catch (error) {
    const results = attempts.map((attempt) =>
      judgeUnread(
        conclude(attempt, timing.creditDeadlineMs),
        attempt.outcome?.sent ?? null,
        messageOf(error),
      ),
    );
    return { results, lastRead: null };
  }

  const at = Date.now();
  const strays = findStrays(trails, balances);
  const results = attempts.map((attempt) => {
    const { scenarioId, customers } = trailOf(attempt.info.id);
    // Another case's money is that case's mismatch, so it isn't counted here as well.
    const foreign = (id: string) =>
      strays
        .filter(({ customerId, from, isEarly }) => customerId === id && from !== null && from !== scenarioId && !isEarly)
        .reduce((total, { amount }) => total + amount, 0n);
    const growth = new Map(
      [...customers].map(([id, start]) => [id, balances.get(id)! - start - foreign(id)]),
    );
    return conclude(attempt, timing.creditDeadlineMs, { at, growth });
  });
  return {
    results: applyStrays(results, trails, strays),
    lastRead: { at: new Date(at).toISOString(), customers: customerIds.length },
  };
}

interface ScenarioOptions {
  target: TargetClient;
  lane: Payments;
  ledger: Ledger;
  customerPrefix: string;
  timing: Timing;
  nextAmount: () => bigint;
  onPayment: (txHash: string) => void;
}

async function runScenario(
  scenario: Scenario,
  options: ScenarioOptions,
): Promise<{ attempt: Attempt; trail: Trail }> {
  const { target, lane, ledger, customerPrefix, timing, nextAmount, onPayment } = options;
  const startedAt = Date.now();
  const txHashes: string[] = [];
  const baselines = new Map<string, bigint>();
  const amounts: bigint[] = [];
  const seen: Partial<Attempt> = {};

  const context: ScenarioContext = {
    nextAmount() {
      const amount = nextAmount();
      amounts.push(amount);
      return amount;
    },
    payments: recordHashes(lane, (txHash) => {
      txHashes.push(txHash);
      onPayment(txHash);
    }),
    async newCustomer() {
      const customer = await target.createCustomer(`${customerPrefix}-${baselines.size + 1}`);
      baselines.set(customer.customerId, await target.creditedStroops(customer.customerId));
      return customer;
    },
    balanceOf: (address) => ledger.balanceOf(address),
  };

  try {
    const outcome = await scenario.run(context);
    seen.outcome = outcome;
    seen.paidAt = Date.now();
    // Nobody is owed this money, so finding it on any customer is a mismatch.
    if (outcome.withdrawal) amounts.push(outcome.withdrawal.amount);
    Object.assign(seen, await watchBalances(target, outcome.expected, baselines, timing));
    // If the target never saw the control payment, a refusal would prove nothing.
    if (outcome.withdrawal && judge(outcome.expected, seen.first!.growth, 0).verdict !== "error") {
      seen.withdrawal = await attemptWithdrawal(outcome.withdrawal, {
        target,
        ledger,
        to: lane.address,
        timing,
      });
      if (seen.withdrawal.txHash) {
        txHashes.push(seen.withdrawal.txHash);
        onPayment(seen.withdrawal.txHash);
      }
    }
  } catch (error) {
    if (error instanceof ScenarioSkipped) seen.skipped = error.message;
    else seen.problem = messageOf(error);
  }

  return {
    attempt: {
      ...seen,
      info: describeScenario(scenario),
      txHashes,
      ledgers: Object.fromEntries(
        txHashes.flatMap((hash) => {
          const ledger = lane.ledgerOf(hash);
          return ledger === undefined ? [] : [[hash, ledger]];
        }),
      ),
      durationMs: Date.now() - startedAt,
    },
    trail: {
      scenarioId: scenario.id,
      unassigned: scenario.unassigned === true,
      sent: seen.outcome?.sent ?? null,
      amounts,
      customers: baselines,
      owed: new Map(seen.outcome?.expected.map(({ customerId, amount }) => [customerId, amount])),
    },
  };
}

/**
 * Waits until everyone has at least what they are owed (or time runs out), then
 * lets the balances settle and returns how much each one grew.
 */
async function watchBalances(
  target: TargetClient,
  expected: Expectation[],
  baselines: ReadonlyMap<string, bigint>,
  timing: Timing,
): Promise<Pick<Attempt, "first" | "firstSeenAt">> {
  const customerIds = expected.map(({ customerId }) => customerId);
  const readUntil = (deadline: number) =>
    retryUntil(deadline, timing.pollMs, async (): Promise<Reading> => {
      const balances = await readBalances(target, customerIds);
      const growth = new Map([...balances].map(([id, balance]) => [id, balance - baselines.get(id)!]));
      return { at: Date.now(), growth };
    });

  const deadline = Date.now() + timing.creditDeadlineMs;
  for (;;) {
    const reading = await readUntil(deadline);
    const everyoneIsPaid = expected.every(
      ({ customerId, amount }) => reading.growth.get(customerId)! >= amount,
    );
    if (everyoneIsPaid) {
      await sleep(timing.settleMs);
      return { first: await readUntil(Date.now() + timing.creditDeadlineMs), firstSeenAt: reading.at };
    }
    if (Date.now() >= deadline) return { first: reading };
    await sleep(timing.pollMs);
  }
}

async function readBalances(target: TargetClient, customerIds: string[]): Promise<Map<string, bigint>> {
  return new Map(
    await Promise.all(
      customerIds.map(async (id) => [id, await target.creditedStroops(id)] as const),
    ),
  );
}

/** One dropped request must not decide a verdict, so failed reads are retried until `deadline`. */
async function retryUntil<T>(deadline: number, pollMs: number, read: () => Promise<T>): Promise<T> {
  for (;;) {
    try {
      return await read();
    } catch (error) {
      if (Date.now() >= deadline) throw error;
      await sleep(pollMs);
    }
  }
}

function recordHashes(payments: Payments, record: (txHash: string) => void): Payments {
  const recorded =
    <Args extends unknown[]>(send: (...args: Args) => Promise<string>) =>
    async (...args: Args) => {
      const txHash = await send(...args);
      record(txHash);
      return txHash;
    };
  return {
    address: payments.address,
    ledgerOf: payments.ledgerOf.bind(payments),
    pay: recorded(payments.pay.bind(payments)),
    payTogether: recorded(payments.payTogether.bind(payments)),
    payContract: recorded(payments.payContract.bind(payments)),
    payByContractCall: recorded(payments.payByContractCall.bind(payments)),
    payByPath: recorded(payments.payByPath.bind(payments)),
    payFromIssuer: recorded(payments.payFromIssuer.bind(payments)),
    forge: recorded(payments.forge.bind(payments)),
    payWrongIssuer: recorded(payments.payWrongIssuer.bind(payments)),
    payAndFail: recorded(payments.payAndFail.bind(payments)),
  };
}
