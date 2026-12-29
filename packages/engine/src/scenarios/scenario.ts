import { createHash, randomInt } from "node:crypto";
import type { ScenarioInfo } from "@paydrill/shared";
import type { Payments } from "../payments.ts";
import type { DepositAddress, DepositKind, TargetCustomer } from "../target.ts";

export interface Expectation {
  customerId: string;
  /** Exactly how much this customer's balance must grow, in stroops. */
  amount: bigint;
  /**
   * A genuine payment that only shows the target is alive and has read past the
   * bad one. If it never arrives, the scenario proves nothing either way.
   */
  control?: boolean;
}

export interface ScenarioOutcome {
  /** One sentence on what was sent. */
  sent: string;
  expected: Expectation[];
  /** Tried once the balances have settled. */
  withdrawal?: WithdrawalPlan;
}

export interface WithdrawalPlan {
  customerId: string;
  vault: string;
  amount: bigint;
}

export interface ScenarioContext {
  payments: Payments;
  /** The next amount to pay, in stroops. */
  nextAmount(): bigint;
  /** Registers a fresh customer with the target and records their starting balance. */
  newCustomer(): Promise<TargetCustomer>;
  /** How much of the drill asset the ledger says an address holds. */
  balanceOf(address: string): Promise<bigint>;
}

/** Sends real payments and says what should happen. It never decides the verdict. */
export interface Scenario extends ScenarioInfo {
  /** Runs after the others, because their deposits would change the balance it measures. */
  alone?: true;
  /**
   * Sends money that belongs to no customer. Its result waits until everyone's
   * balance has been read again, in case the target gave the money to someone else.
   */
  unassigned?: true;
  run(context: ScenarioContext): Promise<ScenarioOutcome>;
}

/** The target does not offer what this scenario needs. */
export class ScenarioSkipped extends Error {}

const KIND_NAMES: Record<DepositKind, string> = {
  w: "a W address",
  m: "an M address",
  g: "a G address with a memo id",
};

export function addressOf(customer: TargetCustomer, kind: DepositKind): DepositAddress {
  const address = customer.addresses[kind];
  if (!address) throw new ScenarioSkipped(`The target does not offer ${KIND_NAMES[kind]}.`);
  return address;
}

/** The customer's contract address and account address, whichever of them exist. */
export function depositRoutes(customer: TargetCustomer): DepositAddress[] {
  const { w, m, g } = customer.addresses;
  const routes = [w, m ?? g].filter((route) => route !== undefined);
  if (routes.length === 0) {
    throw new ScenarioSkipped("The target does not offer any address that carries an id.");
  }
  return routes;
}

export const preferredAddress = (customer: TargetCustomer) => depositRoutes(customer)[0]!;

const PHRASES: Record<DepositKind, string> = {
  w: "a W address with id",
  m: "an M address with id",
  g: "a G address with memo id",
};

export const describe = (to: DepositAddress) => `${PHRASES[to.kind]} ${to.id}`;

const AMOUNT_RANGE = 10_000_000n;

/**
 * Different every time, so a credit can be traced to the payment that caused it.
 * With a seed, the nth amount of a scenario is always the same, so two targets
 * can be paid identical amounts.
 */
export function amountsFor(scenarioId: string, seed?: string): () => bigint {
  if (seed === undefined) return () => AMOUNT_RANGE + BigInt(randomInt(1, Number(AMOUNT_RANGE)));
  let count = 0;
  return () => {
    const digest = createHash("sha256").update(`${seed}:${scenarioId}:${count++}`).digest();
    return AMOUNT_RANGE + 1n + (digest.readBigUInt64BE() % (AMOUNT_RANGE - 1n));
  };
}

/** Runs `attack`, then pays another customer normally. Only that payment may be credited. */
export async function expectNobodyCredited(
  context: ScenarioContext,
  attack: (victim: TargetCustomer) => Promise<string>,
): Promise<ScenarioOutcome> {
  const victim = await context.newCustomer();
  const control = await context.newCustomer();
  const controlAddress = preferredAddress(control);
  const sent = await attack(victim);
  const amount = context.nextAmount();
  await context.payments.pay(controlAddress, amount);
  return {
    sent,
    expected: [
      { customerId: victim.customerId, amount: 0n },
      { customerId: control.customerId, amount, control: true },
    ],
  };
}
