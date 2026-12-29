import { preferredAddress, type Scenario } from "./scenario.ts";

export const twoCustomersOneTransaction: Scenario = {
  id: "two-customers-one-transaction",
  title: "Two customers paid in one transaction",
  why: "A contract can pay many people at once. A system that expects one deposit per transaction loses all but one.",
  async run({ newCustomer, payments, nextAmount }) {
    const first = await newCustomer();
    const second = await newCustomer();
    const firstAmount = nextAmount();
    const secondAmount = nextAmount();
    await payments.payTogether([
      { to: preferredAddress(first), amount: firstAmount },
      { to: preferredAddress(second), amount: secondAmount },
    ]);
    return {
      sent: `Sent ${firstAmount} and ${secondAmount} stroops to two customers through the batch-payer contract.`,
      expected: [
        { customerId: first.customerId, amount: firstAmount },
        { customerId: second.customerId, amount: secondAmount },
      ],
    };
  },
};

export const identicalPayments: Scenario = {
  id: "identical-payments",
  title: "Two identical payments",
  why: "A customer who pays the same amount twice is owed both. Careless duplicate checks drop the second one.",
  async run({ newCustomer, payments, nextAmount }) {
    const customer = await newCustomer();
    const to = preferredAddress(customer);
    const amount = nextAmount();
    await payments.pay(to, amount);
    await payments.pay(to, amount);
    return {
      sent: `Sent ${amount} stroops twice, in separate transactions.`,
      expected: [{ customerId: customer.customerId, amount: amount * 2n }],
    };
  },
};
