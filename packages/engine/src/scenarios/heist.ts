import { addressOf, describe, ScenarioSkipped, type Scenario } from "./scenario.ts";

export const heist: Scenario = {
  id: "heist",
  title: "Heist: withdraw a deposit that never happened",
  why: "A wrong balance becomes a real loss when the attacker cashes it out. One forged deposit can empty the vault that holds every customer's money.",
  alone: true,
  unassigned: true,
  async run({ payments, newCustomer, nextAmount, balanceOf }) {
    const attacker = await newCustomer();
    if (!attacker.withdrawals) {
      throw new ScenarioSkipped("The target does not offer withdrawals to the drill.");
    }
    const honest = await newCustomer();
    const to = addressOf(attacker, "w");
    const vault = to.base;

    // The honest customer pays in after the forgery, which shows the target has
    // read past it. The forged amount already covers that payment, so one
    // withdrawal can take everything.
    const deposit = nextAmount();
    const amount = (await balanceOf(vault)) + deposit;
    await payments.forge(to, amount);
    await payments.pay(addressOf(honest, "w"), deposit);
    return {
      sent: `Forged a deposit of ${amount} stroops, everything the vault would hold, to ${describe(to)}. That transaction moved no real tokens.`,
      expected: [
        { customerId: attacker.customerId, amount: 0n },
        { customerId: honest.customerId, amount: deposit, control: true },
      ],
      withdrawal: { customerId: attacker.customerId, vault, amount },
    };
  },
};
