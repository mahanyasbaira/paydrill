import {
  Keypair,
  Networks,
  rpc,
  TransactionBuilder,
  type Memo,
  type Operation,
  type Transaction,
  type xdr,
} from "@stellar/stellar-sdk";
import { sleep, withRetry } from "./network.ts";

/** The most we will pay per operation. Testnet normally charges the 100 stroop minimum. */
const MAX_FEE_STROOPS = "100000";
const VALID_FOR_SECONDS = 60;
const SUBMIT_ATTEMPTS = 4;

type BuiltOperation = ReturnType<typeof Operation.payment>;

export interface SubmitOptions {
  memo?: Memo;
  /** Simulate first to fill in the resources a contract call needs. */
  contractCall?: boolean;
  extraSigners?: Keypair[];
  /** Last chance to change the transaction before it is signed. */
  beforeSigning?: (transaction: Transaction) => Transaction;
}

export interface SubmittedTransaction {
  hash: string;
  succeeded: boolean;
  resultCode: string;
  ledger: number;
  returnValue?: xdr.ScVal;
}

export class TransactionFailedError extends Error {
  constructor(readonly transaction: SubmittedTransaction) {
    super(`Transaction ${transaction.hash} failed on the ledger: ${transaction.resultCode}`);
  }
}

/**
 * One testnet account. An account can only have one transaction in flight, so
 * submissions queue up here; accounts are independent of each other.
 */
export class Wallet {
  private queue: Promise<unknown> = Promise.resolve();
  private readonly ledgers = new Map<string, number>();

  constructor(
    private readonly server: rpc.Server,
    private readonly keypair: Keypair,
  ) {}

  get address(): string {
    return this.keypair.publicKey();
  }

  /** The ledger that recorded one of this wallet's transactions. */
  ledgerOf(hash: string): number | undefined {
    return this.ledgers.get(hash);
  }

  async submit(operations: BuiltOperation[], options: SubmitOptions = {}): Promise<string> {
    const transaction = await this.submitAny(operations, options);
    if (!transaction.succeeded) throw new TransactionFailedError(transaction);
    return transaction.hash;
  }

  /** For contract calls that return something. */
  async submitForValue(operations: BuiltOperation[], options: SubmitOptions): Promise<xdr.ScVal> {
    const transaction = await this.submitAny(operations, options);
    if (!transaction.succeeded) throw new TransactionFailedError(transaction);
    if (!transaction.returnValue) throw new Error(`Transaction ${transaction.hash} returned nothing`);
    return transaction.returnValue;
  }

  /** Resolves once the ledger has recorded the transaction, even if it failed there. */
  submitAny(
    operations: BuiltOperation[],
    options: SubmitOptions = {},
  ): Promise<SubmittedTransaction> {
    const result = this.queue.then(() => this.buildAndSend(operations, options));
    this.queue = result.then(({ hash, ledger }) => this.ledgers.set(hash, ledger)).catch(() => undefined);
    return result;
  }

  private async buildAndSend(
    operations: BuiltOperation[],
    options: SubmitOptions,
  ): Promise<SubmittedTransaction> {
    for (let attempt = 1; ; attempt++) {
      const transaction = await this.build(operations, options);
      const hash = Buffer.from(transaction.hash()).toString("hex");
      const rejection = await this.send(transaction);
      if (!rejection) return this.waitForResult(hash);

      // Another process may have used this account's sequence number.
      if (rejection !== "txBadSeq" || attempt >= SUBMIT_ATTEMPTS) {
        throw new Error(`The network rejected the transaction: ${rejection}`);
      }
      await sleep(1000 * attempt);
    }
  }

  private async build(
    operations: BuiltOperation[],
    { memo, contractCall, extraSigners = [], beforeSigning }: SubmitOptions,
  ): Promise<Transaction> {
    const account = await withRetry(() => this.server.getAccount(this.address));
    const builder = new TransactionBuilder(account, {
      fee: MAX_FEE_STROOPS,
      networkPassphrase: Networks.TESTNET,
    }).setTimeout(VALID_FOR_SECONDS);
    for (const operation of operations) builder.addOperation(operation);
    if (memo) builder.addMemo(memo);

    let transaction = builder.build();
    if (contractCall) {
      const unprepared = transaction;
      transaction = await withRetry(() => this.server.prepareTransaction(unprepared), 3);
    }
    if (beforeSigning) transaction = beforeSigning(transaction);
    transaction.sign(this.keypair, ...extraSigners);
    return transaction;
  }

  /** Returns why the network refused the transaction, or null once it is queued. */
  private async send(transaction: Transaction): Promise<string | null> {
    // Re-sending the same signed transaction is safe: it can only apply once.
    for (let attempt = 1; ; attempt++) {
      const response = await withRetry(() => this.server.sendTransaction(transaction));
      if (response.status === "PENDING" || response.status === "DUPLICATE") return null;
      if (response.status === "ERROR") {
        // A retry after a dropped reply lands here if the first copy was applied.
        const existing = await withRetry(() =>
          this.server.getTransaction(Buffer.from(transaction.hash()).toString("hex")),
        );
        if (existing.status !== "NOT_FOUND") return null;
        return response.errorResult?.result.type ?? "unknown reason";
      }
      if (attempt >= 8) return "the network stayed too busy to accept it";
      await sleep(2000);
    }
  }

  private async waitForResult(hash: string): Promise<SubmittedTransaction> {
    const deadline = Date.now() + (VALID_FOR_SECONDS + 15) * 1000;
    while (Date.now() < deadline) {
      const response = await withRetry(() => this.server.getTransaction(hash));
      if (response.status !== rpc.Api.GetTransactionStatus.NOT_FOUND) {
        const succeeded = response.status === rpc.Api.GetTransactionStatus.SUCCESS;
        return {
          hash,
          succeeded,
          resultCode: describeResult(response.resultXdr.result),
          ledger: response.ledger,
          returnValue: succeeded ? response.returnValue : undefined,
        };
      }
      await sleep(1000);
    }
    throw new Error(`Transaction ${hash} never reached the ledger`);
  }
}

type LedgerResult = rpc.Api.GetSuccessfulTransactionResponse["resultXdr"]["result"];

/** "txFailed: paymentUnderfunded" tells the reader more than "txFailed". */
function describeResult(result: LedgerResult): string {
  if (result.type !== "txFailed") return result.type;
  const reasons = result.value.map((operation) =>
    operation.type === "opInner" ? operation.tr.value.type : operation.type,
  );
  return `${result.type}: ${reasons.join(", ")}`;
}
