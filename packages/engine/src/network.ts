import { Networks, rpc } from "@stellar/stellar-sdk";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";

export function assertTestnet(passphrase: string | undefined): void {
  if (passphrase !== Networks.TESTNET) {
    throw new Error(
      `Paydrill only runs on testnet. Refusing network passphrase "${passphrase ?? "(none)"}".`,
    );
  }
}

/** Asks the server which network it serves, so a mainnet RPC URL is refused too. */
export async function connectToTestnet(rpcUrl: string): Promise<rpc.Server> {
  const server = new rpc.Server(rpcUrl);
  assertTestnet((await withRetry(() => server.getNetwork())).passphrase);
  return server;
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** For reads only: the public testnet RPC drops or rate-limits the odd request. */
export async function withRetry<T>(read: () => Promise<T>, attempts = 5): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await read();
    } catch (error) {
      if (attempt >= attempts) throw error;
      await sleep(300 * 2 ** attempt);
    }
  }
}
