import {
  Address,
  Asset,
  encodeMuxedAccount,
  encodeMuxedAccountToAddress,
  encodeMuxedContractAddress,
  Keypair,
  Networks,
  scValToNative,
  type Operation,
} from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import type { EngineConfig } from "../src/config.ts";
import { TestnetPayments } from "../src/payments.ts";
import type { DepositAddress } from "../src/target.ts";
import type { SubmitOptions, Wallet } from "../src/wallet.ts";

type BuiltOperation = ReturnType<typeof Operation.payment>;
interface Sent {
  source: string;
  operations: BuiltOperation[];
  options: SubmitOptions;
}

const issuerKey = Keypair.random();
const asset = new Asset("DRILL", issuerKey.publicKey());
const account = Keypair.random().publicKey();
const ID = 2n ** 60n + 1n;
const AMOUNT = 12_345_678n;
const g: DepositAddress = { kind: "g", address: account, base: account, id: ID, acceptsMuxedId: true };

/** Real operations, but a wallet that keeps them instead of sending them. */
function capture() {
  const sent: Sent[] = [];
  const wallet = (source: string) =>
    ({
      address: source,
      submit: async (operations: BuiltOperation[], options: SubmitOptions = {}) => {
        sent.push({ source, operations, options });
        return "hash";
      },
    }) as unknown as Wallet;
  const payer = Keypair.random().publicKey();
  const payments = new TestnetPayments(wallet(payer), wallet(issuerKey.publicKey()), { asset } as EngineConfig);
  return { sent, payer, payments };
}

function onlyCall({ operations }: Sent) {
  expect(operations).toHaveLength(1);
  return operations[0]!.body;
}

/** The contract, function and arguments of an invoke-contract operation. */
function contractCall(sent: Sent) {
  const body = onlyCall(sent);
  if (body.type !== "invokeHostFunction") throw new Error(`Expected a contract call, got ${body.type}`);
  const host = body.value.hostFunction;
  if (host.type !== "hostFunctionTypeInvokeContract") throw new Error(`Unexpected ${host.type}`);
  const { contractAddress, functionName, args } = host.value;
  return {
    contract: Address.fromScAddress(contractAddress).toString(),
    functionName: functionName.toString(),
    args: args.map((arg) => scValToNative(arg) as unknown),
  };
}

test("a contract call to a memo customer calls transfer with an M address and no memo", async () => {
  const { sent, payer, payments } = capture();
  await payments.payByContractCall(g, AMOUNT);
  expect(contractCall(sent[0]!)).toEqual({
    contract: asset.contractId(Networks.TESTNET),
    functionName: "transfer",
    args: [payer, encodeMuxedAccountToAddress(encodeMuxedAccount(account, ID.toString())), AMOUNT],
  });
  expect(sent[0]!.source).toBe(payer);
  expect(sent[0]!.options.memo).toBeUndefined();
});

test("a path payment converts nothing and carries the memo id", async () => {
  const { sent, payer, payments } = capture();
  await payments.payByPath(g, AMOUNT);
  const body = onlyCall(sent[0]!);
  if (body.type !== "pathPaymentStrictReceive") throw new Error(`Unexpected ${body.type}`);
  expect(body.value.sendAsset).toEqual(body.value.destAsset);
  expect(body.value.path).toEqual([]);
  expect(encodeMuxedAccountToAddress(body.value.destination)).toBe(account);
  expect(BigInt(body.value.destAmount)).toBe(AMOUNT);
  expect(BigInt(body.value.sendMax)).toBe(AMOUNT);
  expect(sent[0]!.source).toBe(payer);
  expect(String(sent[0]!.options.memo!.value)).toBe(ID.toString());
});

test("an issuer payment is sent from the asset's issuer, with the memo id", async () => {
  const { sent, payments } = capture();
  await payments.payFromIssuer(g, AMOUNT);
  const body = onlyCall(sent[0]!);
  if (body.type !== "payment") throw new Error(`Unexpected ${body.type}`);
  expect(BigInt(body.value.amount)).toBe(AMOUNT);
  expect(encodeMuxedAccountToAddress(body.value.destination)).toBe(account);
  expect(sent[0]!.source).toBe(asset.getIssuer());
  expect(String(sent[0]!.options.memo!.value)).toBe(ID.toString());
});

test("an issuer payment to a W address calls the asset's own contract", async () => {
  const { sent, payments } = capture();
  const vault = asset.contractId(Networks.TESTNET);
  const address = encodeMuxedContractAddress(vault, ID.toString());
  await payments.payFromIssuer({ kind: "w", address, base: vault, id: ID }, AMOUNT);
  expect(contractCall(sent[0]!)).toEqual({
    contract: vault,
    functionName: "transfer",
    args: [asset.getIssuer(), address, AMOUNT],
  });
  expect(sent[0]!.options.memo).toBeUndefined();
});
