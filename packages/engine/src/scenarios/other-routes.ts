import type { ClassicAddress } from "../payments.ts";
import {
  addressOf,
  describe,
  preferredAddress,
  ScenarioSkipped,
  type Scenario,
} from "./scenario.ts";

/** Genuine deposits that reach the ledger some other way than a plain payment. */

export const contractCallToMemoAddress: Scenario = {
  id: "contract-call-to-memo-address",
  title: "Contract call paying a G address customer",
  why: "Contract wallets cannot attach a memo, so the memo id arrives inside the address instead. A system that only reads memos never credits the customer.",
  async run({ newCustomer, payments, nextAmount }) {
    const customer = await newCustomer();
    const to = addressOf(customer, "g");
    if (to.kind !== "g" || !to.acceptsMuxedId) {
      throw new ScenarioSkipped(
        "The target doesn't say it reads a memo id from an M address (g.acceptsMuxedId), so this optional case doesn't apply.",
      );
    }
    const amount = nextAmount();
    await payments.payByContractCall(to, amount);
    return {
      sent: `Sent ${amount} stroops to ${describe(to)} by calling the asset contract, with the id in an M address and no memo.`,
      expected: [{ customerId: customer.customerId, amount }],
    };
  },
};

export const pathPayment: Scenario = {
  id: "path-payment",
  title: "Path payment to a classic account",
  why: "Wallets that convert currencies send path payments. A system that only looks for plain payment operations misses them.",
  async run({ newCustomer, payments, nextAmount }) {
    const customer = await newCustomer();
    const to: ClassicAddress | undefined = customer.addresses.g ?? customer.addresses.m;
    if (!to) throw new ScenarioSkipped("The target does not offer an address on a classic account.");
    const amount = nextAmount();
    await payments.payByPath(to, amount);
    return {
      sent: `Sent ${amount} stroops to ${describe(to)} with a path payment.`,
      expected: [{ customerId: customer.customerId, amount }],
    };
  },
};

export const issuerPayment: Scenario = {
  id: "issuer-payment",
  title: "Payment straight from the asset's issuer",
  why: "The ledger reports a payment from the issuer as a mint, not a transfer. A system that only listens for transfers loses it.",
  async run({ newCustomer, payments, nextAmount }) {
    const customer = await newCustomer();
    const to = preferredAddress(customer);
    const amount = nextAmount();
    await payments.payFromIssuer(to, amount);
    return {
      sent: `Sent ${amount} stroops from the issuer to ${describe(to)}.`,
      expected: [{ customerId: customer.customerId, amount }],
    };
  },
};
