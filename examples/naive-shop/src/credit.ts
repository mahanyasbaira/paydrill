import {
  transferTopics,
  type CustomerList,
  type ShopConfig,
  type TransferEvent,
} from "@paydrill/shop-kit";

/** What the shop asks the RPC for. Here so that a test can hold its mistakes in place. */
export const eventFilter = ({ vault, account }: Pick<ShopConfig, "vault" | "account">) => ({
  // MISTAKE: has no contractIds, so it listens to every contract, not just the asset's own.
  // MISTAKE: asks only for "transfer", so payments from the issuer never arrive.
  topics: [vault, account].map((address) => transferTopics("transfer", address)),
});

/**
 * A SAMPLE with mistakes left in on purpose. Each one is easy to make and passes
 * a quick manual test. Do not copy this file; see examples/careful-shop instead.
 */
export class NaiveLedger {
  private readonly handledTransactions = new Set<string>();

  constructor(
    private readonly customers: CustomerList,
    private readonly config: ShopConfig,
  ) {}

  handle(event: TransferEvent): void {
    // MISTAKE: trusts the asset named in the event, and checks only its code. It
    // never looks at event.contractId, so any contract can forge a deposit.
    // MISTAKE: skips "mint", which is how a payment from the issuer is reported.
    const [name, , to, asset] = event.topics;
    if (name !== "transfer" || !String(asset).startsWith(`${this.config.asset.code}:`)) return;
    if (to !== this.config.vault && to !== this.config.account) return;

    // MISTAKE: treats a transaction as one deposit, so a second transfer in the
    // same transaction looks like a duplicate.
    if (this.handledTransactions.has(event.txHash)) return;
    this.handledTransactions.add(event.txHash);

    const { amount, to_muxed_id: id } = (event.data ?? {}) as Record<string, unknown>;
    if (id === undefined || typeof amount !== "bigint") return;

    // MISTAKE: ids are 64-bit, but Number is only exact up to 2^53, so different
    // ids can compare as equal.
    const customer = this.customers.find(({ depositId }) => Number(depositId) === Number(id));
    if (customer) customer.creditedStroops += amount;
  }
}
