import type { CustomerList, ShopConfig, TransferEvent } from "@paydrill/shop-kit";

/** Credits deposits only when it is certain whose they are and that they are real. */
export class CarefulLedger {
  private readonly handled = new Set<string>();

  constructor(
    private readonly customers: CustomerList,
    private readonly config: ShopConfig,
  ) {}

  handle(event: TransferEvent): void {
    // Anyone can emit an event that looks like ours. Only the contract ID proves
    // it came from the real asset, and it covers both the code and the issuer.
    if (event.contractId !== this.config.asset.contractId) return;

    // Payments straight from the issuer are reported as "mint", with no sender.
    const [name, ...rest] = event.topics;
    const to = name === "transfer" ? rest[1] : name === "mint" ? rest[0] : undefined;
    if (to !== this.config.vault && to !== this.config.account) return;

    // One transaction can hold many deposits, so remember events, not transactions.
    if (this.handled.has(event.id)) return;
    this.handled.add(event.id);

    // With no numeric id (a plain transfer, or a text or hash memo) or an id we
    // never issued, the money stays in the vault for a person to look at.
    const { amount, to_muxed_id: id } = (event.data ?? {}) as Record<string, unknown>;
    if (typeof id !== "bigint" || typeof amount !== "bigint" || amount <= 0n) return;
    const customer = this.customers.find(({ depositId }) => depositId === id);
    if (customer) customer.creditedStroops += amount;
  }
}
