import { randomBytes } from "node:crypto";

const TOP_BIT = 1n << 63n;

export interface Customer {
  customerId: string;
  /** The id inside this customer's W and M addresses, and their memo id. */
  depositId: bigint;
  creditedStroops: bigint;
}

/** Kept in memory: a real shop would store this in a database. */
export class CustomerList {
  private readonly customers = new Map<string, Customer>();

  register(customerId: string): Customer {
    const existing = this.customers.get(customerId);
    if (existing) return existing;
    const customer = {
      customerId,
      // Random, so nobody can guess another customer's id or count the customers.
      // The top bit keeps every id above 2^53, where careless number handling shows.
      depositId: randomBytes(8).readBigUInt64BE() | TOP_BIT,
      creditedStroops: 0n,
    };
    this.customers.set(customerId, customer);
    return customer;
  }

  get(customerId: string): Customer | undefined {
    return this.customers.get(customerId);
  }

  find(matches: (customer: Customer) => boolean): Customer | undefined {
    return [...this.customers.values()].find(matches);
  }
}
