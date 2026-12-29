import { withId } from "../payments.ts";
import { depositRoutes, describe, ScenarioSkipped, type Scenario } from "./scenario.ts";

const MAX_UINT64 = 2n ** 64n - 1n;

/**
 * A different id that a JavaScript number cannot tell apart from this one, or
 * null when the id is small enough to be safe.
 */
export function confusableId(id: bigint): bigint | null {
  const rounded = BigInt(Number(id));
  if (rounded !== id && rounded <= MAX_UINT64) return rounded;
  return (
    [id + 1n, id - 1n].find(
      (other) => other >= 0n && other <= MAX_UINT64 && Number(other) === Number(id),
    ) ?? null
  );
}

export const largeId: Scenario = {
  id: "large-id",
  title: "Id above 2^53",
  why: "Ids are 64-bit. Read as a JavaScript number, a large id is rounded, and the money goes to a neighbour or to nobody.",
  unassigned: true,
  async run({ newCustomer, payments, nextAmount }) {
    const customer = await newCustomer();
    const target = depositRoutes(customer)
      .map((to) => ({ to, neighbour: confusableId(to.id) }))
      .find(({ neighbour }) => neighbour !== null);
    if (!target) {
      throw new ScenarioSkipped(
        "The target gave out an id that a JavaScript number holds exactly, so precision loss cannot show here.",
      );
    }

    // Matching on rounded ids credits this customer with both payments; matching a
    // rounded id against an exact one credits them with neither.
    const { to } = target;
    const neighbour = withId(to, target.neighbour!);
    const neighbourAmount = nextAmount();
    const amount = nextAmount();
    await payments.pay(neighbour, neighbourAmount);
    await payments.pay(to, amount);
    return {
      sent: `Sent ${amount} stroops to ${describe(to)}, and ${neighbourAmount} to the nearby id ${neighbour.id}, which rounds to the same number.`,
      expected: [{ customerId: customer.customerId, amount }],
    };
  },
};
