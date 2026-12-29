import type { EngineConfig } from "./config.ts";
import { connectToTestnet } from "./network.ts";
import { TestnetPayments, type Payments } from "./payments.ts";
import { Wallet } from "./wallet.ts";

/** One payment lane per payer account. Share them between runs in the same process. */
export async function openTestnetLanes(config: EngineConfig): Promise<Payments[]> {
  const server = await connectToTestnet(config.rpcUrl);
  return config.payers.map((payer) => new TestnetPayments(new Wallet(server, payer), config));
}
