import type { DepositKind } from "../target.ts";
import { addressOf, describe, preferredAddress, someStroops, type Scenario } from "./scenario.ts";

function exactPayment(id: string, kind: DepositKind, title: string, why: string): Scenario {
  return {
    id,
    title,
    why,
    async run({ newCustomer, payments }) {
      const customer = await newCustomer();
      const to = addressOf(customer, kind);
      const amount = someStroops();
      await payments.pay(to, amount);
      return {
        sent: `Sent ${amount} stroops to ${describe(to)}.`,
        expected: [{ customerId: customer.customerId, amount }],
      };
    },
  };
}

export const wAddress = exactPayment(
  "w-address",
  "w",
  "Exact payment to a W address",
  "W addresses are new in Protocol 30. A system that cannot read them leaves the customer's money uncredited.",
);

export const mAddress = exactPayment(
  "m-address",
  "m",
  "Payment to an M address on a classic account",
  "Many wallets still pay M addresses. Supporting W must not break them.",
);

export const gAddressWithMemo = exactPayment(
  "g-address-memo",
  "g",
  "Payment to a G address with a memo id",
  "This is how most exchange deposits work today. The memo is the only sign of whose money it is.",
);

export const oneStroop: Scenario = {
  id: "one-stroop",
  title: "One stroop",
  why: "Rounding or floating-point maths makes the smallest payments vanish, and the books stop adding up.",
  async run({ newCustomer, payments }) {
    const customer = await newCustomer();
    const to = preferredAddress(customer);
    await payments.pay(to, 1n);
    return {
      sent: `Sent 1 stroop (0.0000001) to ${describe(to)}.`,
      expected: [{ customerId: customer.customerId, amount: 1n }],
    };
  },
};
