import { Networks, rpc } from "@stellar/stellar-sdk";
import type { EngineConfig } from "./config.ts";
import { connectToTestnet, withRetry } from "./network.ts";
import { TestnetPayments, type Ledger, type Payments } from "./payments.ts";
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

export async function openTestnetLedger({ rpcUrl, asset }: EngineConfig): Promise<Ledger> {
  const server = await connectToTestnet(rpcUrl);
  return {
    async balanceOf(address) {
      const { balanceEntry } = await withRetry(() =>
        server.getAssetBalance(address, asset, Networks.TESTNET),
      );
      return BigInt(balanceEntry?.amount ?? 0);
    },
    async confirms(txHash) {
      const { status } = await withRetry(() => server.getTransaction(txHash));
      return status === rpc.Api.GetTransactionStatus.SUCCESS;
    },
  };
}
