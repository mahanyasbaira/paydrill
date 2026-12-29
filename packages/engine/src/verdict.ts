import type { Verdict, WithdrawalAttempt } from "@paydrill/shared";
import type { Expectation } from "./scenarios/scenario.ts";

export interface Judgement {
  verdict: Extract<Verdict, "pass" | "fail" | "error">;
  detail: string;
}

/** The only place a verdict is decided, and balances are the only evidence it sees. */
export function judge(
  expected: Expectation[],
  observed: ReadonlyMap<string, bigint>,
  deadlineSeconds: number,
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
      detail: `Nobody was wrongly credited, but the target also ignored our genuine control payment for ${deadlineSeconds} s. It may not be reading payments at all, so this proves nothing.`,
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

function explain({ customerId, amount, got }: Expectation & { got: bigint }): string {
  if (amount === 0n) return `${customerId} was credited ${got} stroops they were never paid.`;
  if (got === 0n) return `${customerId} was paid ${amount} stroops but credited nothing.`;
  const problem = got > amount ? `${got - amount} too many` : `${amount - got} too few`;
  return `${customerId} was paid ${amount} stroops but credited ${got} (${problem}).`;
}
