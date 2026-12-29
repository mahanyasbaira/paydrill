/** Careful Shop: a SAMPLE we wrote for Paydrill, not a real company. */
import {
  CustomerList,
  loadShopConfig,
  loadVaultAdmin,
  serveDrillProtocol,
  transferTopics,
  vaultPayOut,
  watchEvents,
} from "@paydrill/shop-kit";
import { CarefulLedger } from "./credit.ts";

const PORT = 4201;

const config = loadShopConfig("CAREFUL");
const customers = new CustomerList();
const ledger = new CarefulLedger(customers, config);

await watchEvents(
  config.rpcUrl,
  {
    contractIds: [config.asset.contractId],
    topics: [config.vault, config.account].flatMap((address) => [
      transferTopics("transfer", address),
      transferTopics("mint", address),
    ]),
  },
  (event) => ledger.handle(event),
  (error) => process.stderr.write(`Could not read events, will retry: ${error}\n`),
);
const payOut = vaultPayOut(config, loadVaultAdmin("CAREFUL"));
serveDrillProtocol(customers, config, payOut).listen(PORT, "127.0.0.1", () =>
  process.stdout.write(`Careful Shop (sample) ready on http://127.0.0.1:${PORT}\n`),
);
