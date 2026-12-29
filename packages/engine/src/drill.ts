import { randomUUID } from "node:crypto";
import type { DrillEvent, DrillReport, ReportMetadata, ScenarioResult } from "@paydrill/shared";
import type { Asset } from "@stellar/stellar-sdk";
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
import { parseTargetUrl, TargetClient, TargetError } from "./target.ts";
import { judge, judgeWithdrawal } from "./verdict.ts";
import { attemptWithdrawal } from "./withdrawal.ts";

export interface Timing {
  pollMs: number;
  /** How long a target has to credit a payment after the ledger confirmed it. */
  creditDeadlineMs: number;
  /**
   * How long balances must then stay put. Ledgers close about every 5 s, so 10 s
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
  try {
    if (lanes.length === 0) throw new Error("No payer accounts are configured");
    url = parseTargetUrl(targetUrl).href;
    const target = new TargetClient(targetUrl);
    await checkTarget(target, `drill-${runId}-check`, asset);
    const run = async (scenario: Scenario): Promise<ScenarioResult> => {
      onEvent({ type: "scenario-started", scenarioId: scenario.id });
      const result = await runScenario(scenario, {
        target,
        lane: lanes[scenarios.indexOf(scenario) % lanes.length]!,
        ledger,
        customerPrefix: `drill-${runId.slice(0, 8)}-${scenario.id}`,
        timing,
        nextAmount: amountsFor(scenario.id, amountSeed),
        onPayment: (txHash) => onEvent({ type: "payment-sent", scenarioId: scenario.id, txHash }),
      });
      onEvent({ type: "scenario-finished", result });
      return result;
    };
    results = await Promise.all(scenarios.filter(({ alone }) => !alone).map(run));
    for (const scenario of scenarios.filter(({ alone }) => alone)) {
      results.push(await run(scenario));
    }
  } catch (error) {
    onEvent({ type: "run-failed", message: messageOf(error) });
    throw error;
  }

  const metadata: ReportMetadata = {
    asset: asset.toString(),
    ...(engineCommit && { engineCommit }),
    ...(amountSeed && { amountSeed }),
    observation: { creditDeadlineMs: timing.creditDeadlineMs, settleMs: timing.settleMs },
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
async function checkTarget(target: TargetClient, customerId: string, asset: Asset): Promise<void> {
  const customer = await target.createCustomer(customerId);
  await target.creditedStroops(customerId);
  if (!customer.asset.equals(asset)) {
    throw new TargetError(
      `The target accepts ${customer.asset}, but this drill pays in ${asset}. Set the target up to accept the drill asset.`,
    );
  }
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

async function runScenario(scenario: Scenario, options: ScenarioOptions): Promise<ScenarioResult> {
  const { target, lane, ledger, customerPrefix, timing, nextAmount, onPayment } = options;
  const startedAt = Date.now();
  const txHashes: string[] = [];
  const baselines = new Map<string, bigint>();
  const finish = (
    verdict: ScenarioResult["verdict"],
    detail: string,
    credits: ScenarioResult["credits"] = [],
    withdrawal?: ScenarioResult["withdrawal"],
  ): ScenarioResult => ({
    ...describeScenario(scenario),
    verdict,
    credits,
    detail,
    txHashes,
    ledgers: Object.fromEntries(
      txHashes.flatMap((hash) => {
        const ledger = lane.ledgerOf(hash);
        return ledger === undefined ? [] : [[hash, ledger]];
      }),
    ),
    durationMs: Date.now() - startedAt,
    ...(withdrawal && { withdrawal }),
  });

  const context: ScenarioContext = {
    nextAmount,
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
    const { sent, expected, withdrawal: plan } = await scenario.run(context);
    const observed = await watchBalances(target, expected, baselines, timing);
    const judgement = judge(expected, observed, timing.creditDeadlineMs / 1000);
    const credits = expected.map(({ customerId, amount }) => ({
      customerId,
      expected: amount.toString(),
      observed: observed.get(customerId)!.toString(),
    }));
    // If the target never saw the control payment, a refusal would prove nothing.
    if (!plan || judgement.verdict === "error") {
      return finish(judgement.verdict, `${sent} ${judgement.detail}`, credits);
    }
    const withdrawal = await attemptWithdrawal(plan, { target, ledger, to: lane.address, timing });
    if (withdrawal.txHash) {
      txHashes.push(withdrawal.txHash);
      onPayment(withdrawal.txHash);
    }
    const { verdict, detail } = judgeWithdrawal(judgement, withdrawal);
    return finish(verdict, `${sent} ${detail}`, credits, withdrawal);
  } catch (error) {
    if (error instanceof ScenarioSkipped) return finish("skipped", error.message);
    return finish("error", messageOf(error));
  }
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
): Promise<Map<string, bigint>> {
  const readGrowth = async () =>
    new Map(
      await Promise.all(
        expected.map(async ({ customerId }) => {
          const balance = await target.creditedStroops(customerId);
          return [customerId, balance - baselines.get(customerId)!] as const;
        }),
      ),
    );
  /** One dropped request must not decide a verdict, so failed reads are retried until `deadline`. */
  const readUntil = async (deadline: number) => {
    for (;;) {
      try {
        return await readGrowth();
      } catch (error) {
        if (Date.now() >= deadline) throw error;
        await sleep(timing.pollMs);
      }
    }
  };

  const deadline = Date.now() + timing.creditDeadlineMs;
  for (;;) {
    const growth = await readUntil(deadline);
    const everyoneIsPaid = expected.every(
      ({ customerId, amount }) => growth.get(customerId)! >= amount,
    );
    if (everyoneIsPaid) break;
    if (Date.now() >= deadline) return growth;
    await sleep(timing.pollMs);
  }
  await sleep(timing.settleMs);
  return readUntil(Date.now() + timing.creditDeadlineMs);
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
