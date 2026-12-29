import {
  CustomerList,
  loadShopConfig,
  loadVaultAdmin,
  openShop,
  serveDrillProtocol,
  transferTopics,
  vaultPayOut,
  watchEvents,
  type OpenShop,
} from "@paydrill/shop-kit";
import { CarefulLedger } from "./credit.ts";

/** Opens the shop with no customers yet. It only notices payments made from now on. */
export async function openCarefulShop(port: number): Promise<OpenShop> {
  const config = loadShopConfig("CAREFUL");
  const customers = new CustomerList();
  const ledger = new CarefulLedger(customers, config);
  const payOut = vaultPayOut(config, loadVaultAdmin("CAREFUL"));
  const stopWatching = await watchEvents(
    config.rpcUrl,
    {
      contractIds: [config.asset.contractId],
      topics: [config.vault, config.account].flatMap((address) => [
        transferTopics("transfer", address),
        transferTopics("mint", address),
      ]),
    },
    (event) => ledger.handle(event),
    (problem) => process.stderr.write(`${problem}\n`),
  );
  return openShop(serveDrillProtocol(customers, config, payOut), port, stopWatching);
}
