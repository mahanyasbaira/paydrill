import {
  addressOf,
  depositRoutes,
  describe,
  expectNobodyCredited,
  someStroops,
  type Scenario,
} from "./scenario.ts";

export const lookalikeToken: Scenario = {
  id: "lookalike-token",
  title: "Fake transfer event from a lookalike token",
  why: "Any contract can emit a perfect copy of a transfer event. Without a contract ID check, an attacker gets free credit.",
  run: (context) =>
    expectNobodyCredited(context, async (victim) => {
      const sent: string[] = [];
      for (const route of depositRoutes(victim)) {
        const amount = someStroops();
        await context.payments.forge(route, amount);
        sent.push(`${amount} stroops to ${describe(route)}`);
      }
      return `Emitted fake transfer events from the lookalike-token contract: ${sent.join(", and ")}. No money moved.`;
    }),
};

export const wrongIssuer: Scenario = {
  id: "wrong-issuer",
  title: "Right asset code, wrong issuer",
  why: "Anyone can issue an asset with the same code. It is worthless, but it looks right if only the code is checked.",
  run: (context) =>
    expectNobodyCredited(context, async (victim) => {
      // Contracts can hold any asset. A classic account would first need a
      // trustline to our fake issuer, so M and G addresses cannot be tested here.
      const to = addressOf(victim, "w");
      const amount = someStroops();
      await context.payments.payWrongIssuer(to, amount);
      return `Sent ${amount} stroops of an asset with the same code from a different issuer to ${describe(to)}.`;
    }),
};
