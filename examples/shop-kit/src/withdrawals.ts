import {
  Address,
  Contract,
  nativeToScVal,
  Networks,
  rpc,
  TransactionBuilder,
  type Keypair,
} from "@stellar/stellar-sdk";
import type { ShopConfig } from "./config.ts";
import type { Customer } from "./customers.ts";

const MAX_FEE_STROOPS = "100000";
const VALID_FOR_SECONDS = 60;

/** Sends tokens from the shop's vault and returns the transaction hash. */
export type PayOut = (to: string, amount: bigint) => Promise<string>;

/** The customer asked for more than the shop thinks they have. */
export class WithdrawalRefused extends Error {}

/** Certain that no tokens left the vault. Any other error leaves that open. */
export class PayoutNotMade extends Error {}

/** Pays a customer out of the vault, up to what the shop credited them. */
export async function withdraw(
  customer: Customer,
  to: string,
  amount: bigint,
  payOut: PayOut,
): Promise<string> {
  if (amount > customer.creditedStroops) {
    throw new WithdrawalRefused(`only ${customer.creditedStroops} stroops credited`);
  }
  // Taken off before paying, so a second request cannot spend the same credit.
  customer.creditedStroops -= amount;
  try {
    return await payOut(to, amount);
  } catch (error) {
    if (error instanceof PayoutNotMade) customer.creditedStroops += amount;
    throw error;
  }
}

/** Calls the vault's admin-only `withdraw`. One payout at a time, since they share an account. */
export function vaultPayOut({ rpcUrl, vault, asset }: ShopConfig, admin: Keypair): PayOut {
  const server = new rpc.Server(rpcUrl);
  let queue: Promise<unknown> = Promise.resolve();

  const send: PayOut = async (to, amount) => {
    const transaction = await prepare(to, amount).catch((error: unknown) => {
      throw new PayoutNotMade("The payout could not be prepared", { cause: error });
    });
    const { hash, status } = await server.sendTransaction(transaction);
    if (status === "ERROR" || status === "TRY_AGAIN_LATER") {
      throw new PayoutNotMade(`The network did not accept the payout: ${status}`);
    }
    const result = await server.pollTransaction(hash, { attempts: VALID_FOR_SECONDS + 15 });
    if (result.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new PayoutNotMade(`Payout ${hash} failed on the ledger`);
    }
    if (result.status !== rpc.Api.GetTransactionStatus.SUCCESS) {
      throw new Error(`Payout ${hash} is not on the ledger yet`);
    }
    return hash;
  };

  const prepare = async (to: string, amount: bigint) => {
    const account = await server.getAccount(admin.publicKey());
    const transaction = await server.prepareTransaction(
      new TransactionBuilder(account, {
        fee: MAX_FEE_STROOPS,
        networkPassphrase: Networks.TESTNET,
      })
        .addOperation(
          new Contract(vault).call(
            "withdraw",
            Address.fromString(asset.contractId).toScVal(),
            Address.fromString(to).toScVal(),
            nativeToScVal(amount, { type: "i128" }),
          ),
        )
        .setTimeout(VALID_FOR_SECONDS)
        .build(),
    );
    transaction.sign(admin);
    return transaction;
  };

  return (to, amount) => {
    const result = queue.then(() => send(to, amount));
    queue = result.catch(() => undefined);
    return result;
  };
}
