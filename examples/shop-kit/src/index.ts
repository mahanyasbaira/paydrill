/**
 * Plumbing shared by the two sample shops: configuration, the customer list, the
 * drill HTTP protocol and an event poller. Neither shop is a real company, and
 * deciding who gets credited is left entirely to each shop.
 */
export { loadShopConfig, loadVaultAdmin, type ShopConfig } from "./config.ts";
export { CustomerList, type Customer } from "./customers.ts";
export { serveDrillProtocol } from "./http.ts";
export { openShop, type OpenShop } from "./open-shop.ts";
export { vaultPayOut } from "./withdrawals.ts";
export { transferTopics, watchEvents, type TransferEvent } from "./events.ts";
