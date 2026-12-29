import type { ScenarioInfo, ScenarioResult, WithdrawalAttempt } from "@paydrill/shared";
import type { ScenarioOutcome } from "./scenarios/scenario.ts";
import { judge, judgeWithdrawal, type Judgement } from "./verdict.ts";

/** How much each watched customer's balance had grown at one moment. */
export interface Reading {
  at: number;
  growth: ReadonlyMap<string, bigint>;
}

/** Everything one case did and saw, before anyone decides what it means. */
export interface Attempt {
  info: ScenarioInfo;
  txHashes: string[];
  ledgers: Record<string, number>;
  durationMs: number;
  /** Set when the target doesn't offer what the case needs. */
  skipped?: string;
  /** What stopped the case, or its withdrawal, from finishing. */
  problem?: string;
  outcome?: ScenarioOutcome;
  /** When the ledger had the last payment. */
  paidAt?: number;
  /** The case's own reading of its customers. Missing if the target couldn't be read. */
  first?: Reading;
  /** When everyone first had at least what they were owed. */
  firstSeenAt?: number;
  withdrawal?: WithdrawalAttempt;
}

/**
 * Turns an attempt into a result. Without `last` the result is provisional. With it,
 * the amounts, the times, the detail and the verdict all come from that one reading.
 */
export function conclude(attempt: Attempt, creditDeadlineMs: number, last?: Reading): ScenarioResult {
  const { info, txHashes, ledgers, durationMs, skipped, problem, outcome, firstSeenAt } = attempt;
  const base = { ...info, credits: [], txHashes, ledgers, durationMs };
  if (skipped !== undefined) return { ...base, verdict: "skipped", detail: skipped };
  const reading = decidingReading(attempt, last);
  if (!outcome || !reading) {
    return { ...base, verdict: "error", detail: problem ?? "The case did not finish." };
  }

  const paidAt = attempt.paidAt!;
  const seconds = Math.round((reading.at - paidAt) / 1000);
  const { expected, sent } = outcome;
  const credit = judge(expected, reading.growth, seconds);
  const isLate =
    credit.verdict === "pass" &&
    firstSeenAt === undefined &&
    reading.at - paidAt > creditDeadlineMs;
  const note = isLate
    ? ` It came late: we first saw it ${seconds} s after the payment, and this run allows ${creditDeadlineMs / 1000} s.`
    : credit.verdict === "fail" && reading === last
      ? ` We last looked ${seconds} s after the payment.`
      : "";
  const { verdict, detail } = withWithdrawal({ ...credit, detail: credit.detail + note }, attempt);
  const seenAt = firstSeenAt ?? (isLate ? reading.at : undefined);
  return {
    ...base,
    verdict,
    detail: `${sent} ${detail}`,
    credits: expected.map(({ customerId, amount }) => ({
      customerId,
      expected: amount.toString(),
      observed: (reading.growth.get(customerId) ?? 0n).toString(),
    })),
    timing: {
      paidAt: new Date(paidAt).toISOString(),
      firstSeenAt: seenAt === undefined ? null : new Date(seenAt).toISOString(),
      readAt: new Date(reading.at).toISOString(),
      isLastRead: reading === last,
      isLate,
    },
    ...(attempt.withdrawal && { withdrawal: attempt.withdrawal }),
  };
}

/**
 * The last reading decides, with one exception. A payout takes the money back off the
 * attacker's balance, so a wrong credit seen before the withdrawal must stay.
 */
function decidingReading({ outcome, first }: Attempt, last?: Reading): Reading | undefined {
  if (!last || !first || !outcome?.withdrawal) return last ?? first;
  return judge(outcome.expected, first.growth, 0).verdict === "fail" ? first : last;
}

function withWithdrawal(credit: Judgement, { outcome, withdrawal, problem }: Attempt): Judgement {
  if (withdrawal) return judgeWithdrawal(credit, withdrawal);
  if (!outcome?.withdrawal || credit.verdict === "error") return credit;
  const reason = problem ?? "the normal payment was not credited in time";
  return {
    verdict: credit.verdict === "fail" ? "fail" : "error",
    detail: `${credit.detail} The withdrawal could not be checked (${reason}).`,
  };
}
