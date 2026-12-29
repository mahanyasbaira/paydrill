import type { EngineConfig } from "./config.ts";
import { connectToTestnet } from "./network.ts";
import { TestnetPayments, type Payments } from "./payments.ts";
import { Wallet } from "./wallet.ts";

/** One payment lane per payer account. Share them between runs in the same process. */
export async function openTestnetLanes(config: EngineConfig): Promise<Payments[]> {
  const server = await connectToTestnet(config.rpcUrl);
  // Every lane shares the one issuer wallet, so its transactions queue up instead of colliding.
  const issuer = new Wallet(server, config.issuer);
  return config.payers.map(
    (payer) => new TestnetPayments(new Wallet(server, payer), issuer, config),
  );
}
