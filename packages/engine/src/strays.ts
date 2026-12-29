import type { ScenarioResult } from "@paydrill/shared";
import { judgeStrays, type StrayCredit } from "./verdict.ts";

/** What one scenario sent and to whom, so extra money can be traced back to it. */
export interface Trail {
  scenarioId: string;
  /** It sent money that belongs to nobody. */
  unassigned: boolean;
  /** One sentence on what was sent, or null if the scenario did not get that far. */
  sent: string | null;
  /** Amounts are different for every payment, which is what makes them traceable. */
  amounts: bigint[];
  /** Every customer it registered, with their balance at the time. */
  customers: ReadonlyMap<string, bigint>;
  /** Empty if the scenario did not finish, because then nobody knows. */
  owed: ReadonlyMap<string, bigint>;
}

/**
 * Changes the results of the scenarios whose unassigned money may have gone to
 * someone. `credits` comes from `findStrays`, with the last read of every balance.
 */
export function applyStrays(
  results: ScenarioResult[],
  trails: Trail[],
  credits: StrayCredit[],
): ScenarioResult[] {
  return results.map((result) => {
    const trail = trails.find(({ scenarioId }) => scenarioId === result.id);
    if (!trail?.unassigned) return result;
    // The scenario has already failed for its own customers.
    const reported = new Set(result.credits.map(({ customerId }) => customerId));
    const strays = credits.filter(
      ({ customerId, from }) =>
        from === null ||
        (from === result.id && !(result.verdict === "fail" && reported.has(customerId))),
    );
    return { ...result, ...judgeStrays(result, trail.sent, strays) };
  });
}

/** `from` is the scenario that sent the money, or null when the amount matches no payment. */
export function findStrays(trails: Trail[], balances: ReadonlyMap<string, bigint>): StrayCredit[] {
  const unassigned = trails
    .filter((trail) => trail.unassigned)
    .flatMap(({ scenarioId, amounts, owed }) => {
      const owedAmounts = new Set(owed.values());
      return amounts
        .filter((amount) => !owedAmounts.has(amount))
        .map((amount) => ({ from: scenarioId, amount }));
    });
  const combinations = subsets(unassigned).filter(({ length }) => length > 0);

  return trails.flatMap((trail) =>
    [...trail.customers].flatMap(([customerId, start]): StrayCredit[] => {
      const trace = (amount: bigint, own: ReadonlySet<bigint>) =>
        combinations.find((deposits) => own.has(amount - sum(deposits.map((d) => d.amount))));
      const credit = (deposits: typeof unassigned) =>
        deposits.map((deposit) => ({ customerId, ...deposit }));

      // Money can land after a customer is registered but before their first balance is read.
      const early = credit(trace(start, new Set([0n])) ?? []).map(
        (stray): StrayCredit => ({ ...stray, isEarly: true }),
      );

      const got = balances.get(customerId)! - start;
      const owed = trail.owed.get(customerId);
      if (got === owed) return early;
      // Lost, doubled and swapped credits are that scenario's own mismatch, not a stray deposit.
      const own = ownSums(trail);
      if (own.has(got)) return early;
      const traced = trace(got, own);
      if (traced) return [...early, ...credit(traced)];
      if (owed === undefined || got < owed) return early;
      return [...early, { customerId, from: null, amount: got - owed }];
    }),
  );
}

/** Every total this scenario's own payments could explain, even if each was credited twice. */
function ownSums({ unassigned, amounts, owed }: Trail): Set<bigint> {
  const own = [...owed.values()];
  // Its unassigned money is never an excuse, unless we don't know which part that was.
  if (!unassigned || owed.size === 0) own.push(...amounts);
  return new Set(subsets([...own, ...own]).map(sum));
}

const sum = (amounts: bigint[]) => amounts.reduce((total, amount) => total + amount, 0n);

/** Smallest first, so the simplest explanation wins. */
function subsets<T>(items: T[]): T[][] {
  return items
    .reduce<T[][]>((found, item) => [...found, ...found.map((set) => [...set, item])], [[]])
    .sort((a, b) => a.length - b.length);
}
