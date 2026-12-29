import { randomBytes } from "node:crypto";
import { withId } from "../payments.ts";
import {
  depositRoutes,
  describe,
  expectNobodyCredited,
  ScenarioSkipped,
  type Scenario,
} from "./scenario.ts";

export const noId: Scenario = {
  id: "no-id",
  title: "Plain contract address with no id",
  why: "Without an id nobody can tell whose money it is. Guessing gives it to the wrong customer.",
  unassigned: true,
  run: (context) =>
    expectNobodyCredited(context, async (victim) => {
      if (!victim.contract) {
        throw new ScenarioSkipped("The target does not offer a plain contract address.");
      }
      const amount = context.nextAmount();
      await context.payments.payContract(victim.contract, amount);
      return `Sent ${amount} stroops to the contract address with no id.`;
    }),
};

export const unknownId: Scenario = {
  id: "unknown-id",
  title: "Id that belongs to nobody",
  why: "Customers mistype and reuse old addresses. The money must wait for a person, not land on someone else.",
  unassigned: true,
  run: (context) =>
    expectNobodyCredited(context, async (victim) => {
      const sent: string[] = [];
      for (const route of depositRoutes(victim)) {
        // Random 64-bit ids: the chance of hitting a real customer is negligible.
        const to = withId(route, randomBytes(8).readBigUInt64BE());
        const amount = context.nextAmount();
        await context.payments.pay(to, amount);
        sent.push(`${amount} stroops to ${describe(to)}`);
      }
      return `Sent ${sent.join(", and ")}. We never registered those ids.`;
    }),
};
