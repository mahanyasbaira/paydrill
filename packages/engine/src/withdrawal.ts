import type { WithdrawalAttempt } from "@paydrill/shared";
import type { Timing } from "./drill.ts";
import { messageOf, sleep } from "./network.ts";
import type { Ledger } from "./payments.ts";
import type { WithdrawalPlan } from "./scenarios/scenario.ts";
import type { TargetClient, WithdrawalAnswer } from "./target.ts";

interface WithdrawalOptions {
  target: TargetClient;
  ledger: Ledger;
  /** Where the money should go. */
  to: string;
  timing: Timing;
}

/** Asks the target for real tokens, then checks its vault on the ledger. */
export async function attemptWithdrawal(
  { customerId, vault, amount }: WithdrawalPlan,
  { target, ledger, to, timing }: WithdrawalOptions,
): Promise<WithdrawalAttempt> {
  const vaultBefore = await ledger.balanceOf(vault);
  const answer = await target
    .withdraw(customerId, to, amount)
    .catch((error: unknown) => ({ outcome: "unclear" as const, reason: messageOf(error) }));

  // Even after a refusal, so a payout that arrives anyway is still noticed.
  const deadline = Date.now() + timing.settleMs;
  let vaultAfter = await ledger.balanceOf(vault);
  while (vaultAfter >= vaultBefore && Date.now() < deadline) {
    await sleep(timing.pollMs);
    // One failed look must not throw away the balances we already have.
    vaultAfter = await ledger.balanceOf(vault).catch(() => vaultAfter);
  }

  return {
    outcome: answer.outcome,
    reason: "reason" in answer ? answer.reason : null,
    requested: amount.toString(),
    to,
    vault,
    vaultBefore: vaultBefore.toString(),
    vaultAfter: vaultAfter.toString(),
    txHash: await confirmedHash(answer, ledger),
  };
}

/** A hash the ledger does not confirm, or cannot look up, is only a claim, so it stays out of the report. */
async function confirmedHash(
  answer: WithdrawalAnswer | { outcome: "unclear" },
  ledger: Ledger,
): Promise<string | null> {
  if (answer.outcome !== "paid") return null;
  const isConfirmed = await ledger.confirms(answer.txHash).catch(() => false);
  return isConfirmed ? answer.txHash : null;
}
