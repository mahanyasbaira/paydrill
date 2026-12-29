import { depositRoutes, describe, expectNobodyCredited, someStroops, type Scenario } from "./scenario.ts";

export const failedTransaction: Scenario = {
  id: "failed-transaction",
  title: "Payment in a failed transaction",
  why: "Failed transactions are recorded on the ledger too. Crediting one gives away money that never moved.",
  run: (context) =>
    expectNobodyCredited(context, async (victim) => {
      const sent: string[] = [];
      for (const route of depositRoutes(victim)) {
        const amount = someStroops();
        await context.payments.payAndFail(route, amount);
        sent.push(`${amount} stroops to ${describe(route)}`);
      }
      return `Sent payments that the ledger recorded as failed: ${sent.join(", and ")}.`;
    }),
};
