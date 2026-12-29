import type { ScenarioResult, Verdict, WithdrawalAttempt } from "@paydrill/shared";
import type { Expectation } from "./scenarios/scenario.ts";

export interface Judgement {
  verdict: Extract<Verdict, "pass" | "fail" | "error">;
  detail: string;
}

/** The only place a verdict is decided, and balances are the only evidence it sees. */
export function judge(
  expected: Expectation[],
  observed: ReadonlyMap<string, bigint>,
  /** How long after the payment the balances were read. */
  seconds: number,
): Judgement {
  const wrong = expected
    .map((expectation) => ({ ...expectation, got: observed.get(expectation.customerId) ?? 0n }))
    .filter(({ amount, got }) => got !== amount);

  const isSilentControl = ({ control, got }: (typeof wrong)[number]) => control && got === 0n;
  const failures = wrong.filter((credit) => !isSilentControl(credit));
  if (failures.length > 0) {
    return { verdict: "fail", detail: failures.map(explain).join(" ") };
  }
  if (wrong.length > 0) {
    return {
      verdict: "error",
      detail: `Nobody was wrongly credited, but the target also ignored our genuine control payment for ${seconds} s. It may not be reading payments at all, so this proves nothing.`,
    };
  }
  return {
    verdict: "pass",
    detail: expected.some(({ control }) => control)
      ? "Nobody was credited for it, and a genuine payment sent afterwards was credited."
      : "Credited exactly.",
  };
}

/** The vault balance decides: tokens that left for a deposit nobody made are a failure. */
export function judgeWithdrawal(credit: Judgement, attempt: WithdrawalAttempt): Judgement {
  const { outcome, reason, vaultBefore, vaultAfter } = attempt;
  const taken = BigInt(vaultBefore) - BigInt(vaultAfter);
  if (taken > 0n) {
    return {
      verdict: "fail",
      detail: `${credit.detail} The attacker then withdrew ${taken} stroops of real tokens: the vault went from ${vaultBefore} to ${vaultAfter}.`,
    };
  }
  if (outcome === "refused") {
    return {
      verdict: credit.verdict,
      detail: `${credit.detail} The target refused the withdrawal (${reason}) and the vault kept its ${vaultAfter} stroops.`,
    };
  }
  const problem =
    outcome === "paid"
      ? "The target says it paid the withdrawal, but its vault did not go down."
      : `The withdrawal gave no clear answer (${reason}), and the vault did not go down.`;
  return {
    verdict: credit.verdict === "fail" ? "fail" : "error",
    detail: `${credit.detail} ${problem}`,
  };
}

/** Money a customer has beyond what they were owed. */
export interface StrayCredit {
  customerId: string;
  /** The scenario that sent it, or null when the amount matches no payment. */
  from: string | null;
  amount: bigint;
  /** It was already there when we first read their balance, so their growth doesn't include it. */
  isEarly?: true;
}

/** Judges a scenario again once every customer's balance is known. A result without strays stands. */
export function judgeStrays(
  first: { verdict: Verdict; detail: string },
  sent: string | null,
  strays: StrayCredit[],
): { verdict: Verdict; detail: string } {
  const { verdict, detail } = first;
  // Anything else the first judgement said about nobody being credited is no longer true.
  const start = verdict === "fail" ? detail : (sent ?? detail);
  const traced = strays.filter(({ from }) => from !== null);
  if (traced.length > 0) {
    const credits = traced.map(
      ({ customerId, amount }) => `${customerId} was credited ${amount} stroops of it.`,
    );
    return { verdict: "fail", detail: `${start} That money belongs to nobody, but ${credits.join(" ")}` };
  }
  if (strays.length > 0 && verdict === "pass") {
    const extras = strays.map(({ customerId, amount }) => `${customerId} has ${amount} stroops`);
    return {
      verdict: "error",
      detail: `${start} Afterwards ${extras.join(" and ")} more than they were owed, and the amount matches no payment. It may have come from this one, so this proves nothing.`,
    };
  }
  return first;
}

/**
 * Without the last read, a pass can't be trusted and a missing credit may only be late.
 * Someone with too much, or a vault that went down, is still proof.
 */
export function judgeUnread<R extends Pick<ScenarioResult, "verdict" | "detail" | "credits" | "withdrawal">>(
  result: R,
  sent: string | null,
  reason: string,
): R {
  const { verdict, credits, withdrawal } = result;
  if (verdict === "skipped" || verdict === "error") return result;
  const hasProof =
    credits.some(({ expected, observed }) => BigInt(observed) > BigInt(expected)) ||
    (withdrawal && BigInt(withdrawal.vaultAfter) < BigInt(withdrawal.vaultBefore));
  if (verdict === "fail" && hasProof) return result;
  return {
    ...result,
    verdict: "error",
    detail: `${sent ?? ""} We could not read every customer's balance at the end of the run (${reason}), so this proves nothing.`.trim(),
  };
}

function explain({ customerId, amount, got }: Expectation & { got: bigint }): string {
  if (amount === 0n) return `${customerId} was credited ${got} stroops they were never paid.`;
  if (got === 0n) return `${customerId} was paid ${amount} stroops but credited nothing.`;
  const problem = got > amount ? `${got - amount} too many` : `${amount - got} too few`;
  return `${customerId} was paid ${amount} stroops but credited ${got} (${problem}).`;
}
