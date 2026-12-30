import {
  CustomerList,
  loadShopConfig,
  loadVaultAdmin,
  openShop,
  serveDrillProtocol,
  vaultPayOut,
  watchEvents,
  type OpenShop,
} from "@paydrill/shop-kit";
import { eventFilter, NaiveLedger } from "./credit.ts";

/** Opens the shop with no customers yet. It only notices payments made from now on. */
export async function openNaiveShop(port: number): Promise<OpenShop> {
  const config = loadShopConfig("NAIVE");
  const customers = new CustomerList();
  const ledger = new NaiveLedger(customers, config);
  const payOut = vaultPayOut(config, loadVaultAdmin("NAIVE"));
  const stopWatching = await watchEvents(
    config.rpcUrl,
    eventFilter(config),
    (event) => ledger.handle(event),
    (problem) => process.stderr.write(`${problem}\n`),
  );
  return openShop(serveDrillProtocol(customers, config, payOut), port, stopWatching);
}
