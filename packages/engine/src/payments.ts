import {
  Address,
  Contract,
  encodeMuxedAccount,
  encodeMuxedAccountToAddress,
  encodeMuxedContractAddress,
  Memo,
  nativeToScVal,
  Networks,
  Operation,
  SorobanDataBuilder,
  TransactionBuilder,
  xdr,
  type Asset,
  type Transaction,
} from "@stellar/stellar-sdk";
import type { EngineConfig } from "./config.ts";
import type { DepositAddress } from "./target.ts";
import type { SubmitOptions, Wallet } from "./wallet.ts";

export interface Payment {
  to: DepositAddress;
  amount: bigint;
}

/** A deposit address on a classic account. */
export type ClassicAddress = Extract<DepositAddress, { kind: "m" | "g" }>;

/** What the ledger says, whatever the target claims. */
export interface Ledger {
  /** How much of the drill asset an account or contract holds. */
  balanceOf(address: string): Promise<bigint>;
  /** Whether this transaction is on the ledger and succeeded. */
  confirms(txHash: string): Promise<boolean>;
}

/** Every way a scenario can send money. Each resolves once the ledger has it. */
export interface Payments {
  /** The account that sends the payments. */
  readonly address: string;
  /** The ledger that recorded a payment sent through this lane, if known. */
  ledgerOf(txHash: string): number | undefined;
  pay(to: DepositAddress, amount: bigint): Promise<string>;
  /** Several payments in one transaction, through the batch-payer contract. */
  payTogether(payments: Payment[]): Promise<string>;
  /** To a plain contract address, with no id. */
  payContract(contractId: string, amount: bigint): Promise<string>;
  /**
   * By calling the asset contract, even for a classic account. This is how contract
   * wallets pay. Contract calls carry no memo, so the id travels in the address.
   */
  payByContractCall(to: DepositAddress, amount: bigint): Promise<string>;
  /** With a path payment operation, to a classic account. */
  payByPath(to: ClassicAddress, amount: bigint): Promise<string>;
  /** Straight from the asset's issuer, which the ledger reports as a mint. */
  payFromIssuer(to: DepositAddress, amount: bigint): Promise<string>;
  /** A forged transfer event from the lookalike-token contract. No money moves. */
  forge(to: DepositAddress, amount: bigint): Promise<string>;
  /** Real money, right asset code, wrong issuer. */
  payWrongIssuer(to: DepositAddress, amount: bigint): Promise<string>;
  /** A payment inside a transaction that the ledger records as failed. */
  payAndFail(to: DepositAddress, amount: bigint): Promise<string>;
}

/** The same deposit account, with a different id. */
export function withId(to: DepositAddress, id: bigint): DepositAddress {
  switch (to.kind) {
    case "w":
      return { ...to, id, address: encodeMuxedContractAddress(to.base, id.toString()) };
    case "m":
      return { ...to, id, address: muxedAccountAddress(to.base, id) };
    case "g":
      return { ...to, id };
  }
}

export class TestnetPayments implements Payments {
  readonly address: string;

  constructor(
    private readonly wallet: Wallet,
    private readonly issuer: Wallet,
    private readonly config: EngineConfig,
  ) {
    this.address = wallet.address;
  }

  pay(to: DepositAddress, amount: bigint): Promise<string> {
    const { operation, options } = this.transfer(to, amount, this.config.asset);
    return this.wallet.submit([operation], options);
  }

  payTogether(payments: Payment[]): Promise<string> {
    // Contract structs are maps with their keys in alphabetical order.
    const list = payments.map(({ to, amount }) =>
      xdr.ScVal.scvMap([
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("amount"), val: i128(amount) }),
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol("to"), val: muxedScVal(to) }),
      ]),
    );
    const operation = new Contract(this.config.batchPayerId).call(
      "pay",
      this.from(),
      Address.fromString(sacId(this.config.asset)).toScVal(),
      xdr.ScVal.scvVec(list),
    );
    return this.wallet.submit([operation], { contractCall: true });
  }

  payContract(contractId: string, amount: bigint): Promise<string> {
    const destination = Address.fromString(contractId).toScVal();
    return this.wallet.submit([this.sacTransfer(this.config.asset, destination, amount)], {
      contractCall: true,
    });
  }

  ledgerOf(txHash: string): number | undefined {
    return this.wallet.ledgerOf(txHash) ?? this.issuer.ledgerOf(txHash);
  }

  payByContractCall(to: DepositAddress, amount: bigint): Promise<string> {
    return this.wallet.submit([this.sacTransfer(this.config.asset, muxedScVal(to), amount)], {
      contractCall: true,
    });
  }

  payByPath(to: ClassicAddress, amount: bigint): Promise<string> {
    const { asset } = this.config;
    // No conversion: the point is the operation type, not the exchange rate.
    const operation = Operation.pathPaymentStrictReceive({
      sendAsset: asset,
      sendMax: stroopsToDecimal(amount),
      destination: to.address,
      destAsset: asset,
      destAmount: stroopsToDecimal(amount),
      path: [],
    });
    return this.wallet.submit([operation], memoFor(to));
  }

  payFromIssuer(to: DepositAddress, amount: bigint): Promise<string> {
    const { operation, options } = this.transfer(to, amount, this.config.asset, this.issuer);
    return this.issuer.submit([operation], options);
  }

  forge(to: DepositAddress, amount: bigint): Promise<string> {
    const { asset, lookalikeTokenId } = this.config;
    const operation = new Contract(lookalikeTokenId).call(
      "fake_transfer",
      this.from(),
      muxedScVal(to),
      i128(amount),
      nativeToScVal(`${asset.getCode()}:${asset.getIssuer()}`, { type: "string" }),
    );
    return this.wallet.submit([operation], { contractCall: true });
  }

  payWrongIssuer(to: DepositAddress, amount: bigint): Promise<string> {
    const { operation, options } = this.transfer(to, amount, this.config.wrongIssuerAsset);
    return this.wallet.submit([operation], options);
  }

  async payAndFail(to: DepositAddress, amount: bigint): Promise<string> {
    const { operation, options } = this.transfer(to, amount, this.config.asset);
    const result = options.contractCall
      ? await this.wallet.submitAny([operation], { ...options, beforeSigning: starveOfCpu })
      : // The first payment is valid, but the second one makes the whole transaction fail.
        await this.wallet.submitAny([operation, this.unaffordablePayment()], options);
    if (result.succeeded) {
      throw new Error(`Transaction ${result.hash} was meant to fail but succeeded`);
    }
    return result.hash;
  }

  private transfer(
    to: DepositAddress,
    amount: bigint,
    asset: Asset,
    from: Wallet = this.wallet,
  ): { operation: ReturnType<typeof Operation.payment>; options: SubmitOptions } {
    if (to.kind === "w") {
      return {
        operation: this.sacTransfer(asset, muxedScVal(to), amount, from),
        options: { contractCall: true },
      };
    }
    return {
      operation: Operation.payment({
        destination: to.address,
        asset,
        amount: stroopsToDecimal(amount),
      }),
      options: memoFor(to),
    };
  }

  private sacTransfer(asset: Asset, to: xdr.ScVal, amount: bigint, from: Wallet = this.wallet) {
    return new Contract(sacId(asset)).call("transfer", this.from(from), to, i128(amount));
  }

  private unaffordablePayment() {
    return Operation.payment({
      destination: this.config.asset.getIssuer()!,
      asset: this.config.asset,
      amount: stroopsToDecimal(2n ** 63n - 1n),
    });
  }

  private from(wallet: Wallet = this.wallet): xdr.ScVal {
    return Address.fromString(wallet.address).toScVal();
  }
}

/** Allows too little CPU, so the ledger includes the transaction but it fails. */
function starveOfCpu(transaction: Transaction): Transaction {
  const envelope = transaction.toEnvelope();
  if (envelope.type !== "envelopeTypeTx" || envelope.value.tx.ext.type !== "sorobanData") {
    throw new Error("Expected a prepared contract call");
  }
  const data = envelope.value.tx.ext.value;
  const { diskReadBytes, writeBytes } = data.resources;
  return TransactionBuilder.cloneFrom(transaction)
    .setSorobanData(
      new SorobanDataBuilder(data).setResources(1000, diskReadBytes, writeBytes).build(),
    )
    .build();
}

/** Contracts have no memos, so a G address with a memo id becomes the M address that means the same. */
function muxedScVal(to: DepositAddress): xdr.ScVal {
  const address = to.kind === "g" ? muxedAccountAddress(to.base, to.id) : to.address;
  return Address.fromString(address).toScVal();
}

function muxedAccountAddress(account: string, id: bigint): string {
  return encodeMuxedAccountToAddress(encodeMuxedAccount(account, id.toString()));
}

const memoFor = (to: DepositAddress): SubmitOptions =>
  to.kind === "g" ? { memo: Memo.id(to.id.toString()) } : {};

const sacId = (asset: Asset) => asset.contractId(Networks.TESTNET);
const i128 = (amount: bigint) => nativeToScVal(amount, { type: "i128" });

/** Classic payments take a decimal string with 7 places. No floats involved. */
export function stroopsToDecimal(stroops: bigint): string {
  const digits = stroops.toString().padStart(8, "0");
  return `${digits.slice(0, -7)}.${digits.slice(-7)}`;
}
