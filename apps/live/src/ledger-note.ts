import { connectToTestnet, sleep, withRetry } from "@paydrill/engine";
import { Account, Keypair, Networks, Operation, TransactionBuilder, xdr } from "@stellar/stellar-sdk";
import type { SharedNote } from "./turn.ts";

const NAME = "turn";
const VALID_FOR_SECONDS = 30;

/**
 * Keeps the note on a testnet account of its own. The ledger accepts each sequence
 * number once, so of two writers with the same one, exactly one succeeds.
 */
export async function openLedgerNote(rpcUrl: string, keypair: Keypair): Promise<SharedNote> {
  const server = await connectToTestnet(rpcUrl);
  const accountId = keypair.xdrAccountId();
  const accountKey = xdr.LedgerKey.account(new xdr.LedgerKeyAccount({ accountId }));
  const noteKey = xdr.LedgerKey.data(new xdr.LedgerKeyData({ accountId, dataName: NAME }));

  const read: SharedNote["read"] = async () => {
    // One request, so the number and the text belong to the same ledger.
    const { entries } = await withRetry(() => server.getLedgerEntries(accountKey, noteKey));
    let version: string | undefined;
    let text = "";
    for (const { val } of entries) {
      if (val.type === "account") version = val.value.seqNum.toString();
      if (val.type === "data") text = Buffer.from(val.value.dataValue.value).toString("utf8");
    }
    if (version === undefined) throw new Error("The turn account is not on testnet");
    return { version, text };
  };

  return {
    read,

    async write(version, text) {
      const transaction = new TransactionBuilder(new Account(keypair.publicKey(), version), {
        fee: "100000",
        networkPassphrase: Networks.TESTNET,
      })
        .addOperation(Operation.manageData({ name: NAME, value: text }))
        .setTimeout(VALID_FOR_SECONDS)
        .build();
      transaction.sign(keypair);
      // Sending the same signed transaction again is safe, because it can only apply once.
      const { status, errorResult } = await withRetry(() => server.sendTransaction(transaction));
      if (status === "ERROR" && errorResult?.result.type !== "txBadSeq") {
        throw new Error(`The network refused the turn: ${errorResult?.result.type ?? "no reason given"}`);
      }

      const deadline = Date.now() + (VALID_FOR_SECONDS + 10) * 1000;
      for (;;) {
        const now = await read();
        // Whoever used the number wrote the note, and no two notes are the same.
        if (BigInt(now.version) > BigInt(version)) return now.text === text ? now.version : null;
        if (Date.now() >= deadline) return null;
        await sleep(1000);
      }
    },
  };
}
