/** Naive Shop: a SAMPLE we wrote for Paydrill with mistakes on purpose, not a real company. */
import {
  CustomerList,
  loadShopConfig,
  loadVaultAdmin,
  serveDrillProtocol,
  transferTopics,
  vaultPayOut,
  watchEvents,
} from "@paydrill/shop-kit";
import { NaiveLedger } from "./credit.ts";

const PORT = 4202;

const config = loadShopConfig("NAIVE");
const customers = new CustomerList();
const ledger = new NaiveLedger(customers, config);

await watchEvents(
  config.rpcUrl,
  // MISTAKE: listens to every contract instead of only the asset's own.
  { topics: [config.vault, config.account].map((address) => transferTopics("transfer", address)) },
  (event) => ledger.handle(event),
  (error) => process.stderr.write(`Could not read events, will retry: ${error}\n`),
);
const payOut = vaultPayOut(config, loadVaultAdmin("NAIVE"));
serveDrillProtocol(customers, config, payOut).listen(PORT, "127.0.0.1", () =>
  process.stdout.write(`Naive Shop (sample) ready on http://127.0.0.1:${PORT}\n`),
);
