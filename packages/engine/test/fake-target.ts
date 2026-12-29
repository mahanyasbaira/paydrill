import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import {
  Asset,
  encodeMuxedAccount,
  encodeMuxedAccountToAddress,
  encodeMuxedContractAddress,
  Keypair,
  Networks,
} from "@stellar/stellar-sdk";
import type { Ledger, Payments } from "../src/payments.ts";
import type { DepositAddress } from "../src/target.ts";

export const ASSET = new Asset("DRILL", Keypair.random().publicKey());
export const WRONG_ISSUER_ASSET = new Asset("DRILL", Keypair.random().publicKey());
const PAYER = Keypair.random().publicKey();
const ACCOUNT = Keypair.random().publicKey();
const VAULT = WRONG_ISSUER_ASSET.contractId(Networks.TESTNET); // any valid contract ID will do

export interface Deposit {
  id: bigint | undefined;
  amount: bigint;
  transaction: number;
  genuine: boolean;
}

export interface FakeCustomer {
  id: bigint;
  credited: bigint;
}

type Credit = (customers: FakeCustomer[], deposit: Deposit) => void;

export const creditExactly: Credit = (customers, { id, amount, genuine }) => {
  const customer = customers.find((candidate) => candidate.id === id);
  if (genuine && customer) customer.credited += amount;
};

export const PAYOUT_HASH = "ab".repeat(32);

export interface FakeAnswer {
  status: number;
  body: unknown;
  /** What really leaves the vault, whatever the answer says. */
  taken: bigint;
}
type Withdraw = (customer: FakeCustomer, amount: bigint) => FakeAnswer;

export const payWhatIsCredited: Withdraw = ({ credited }, amount) =>
  amount <= credited
    ? { status: 200, body: { txHash: PAYOUT_HASH }, taken: amount }
    : { status: 409, body: { error: "not enough credit" }, taken: 0n };

/** A deposit system and the ledger it watches, both in memory, joined by `credit`. */
export async function startFakeTarget(
  credit: Credit,
  overrides: Record<string, unknown> = {},
  withdraw: Withdraw = payWhatIsCredited,
  optIn = true,
) {
  const customers = new Map<string, FakeCustomer>();
  // Odd and above 2^53, so a JavaScript number cannot hold them.
  let nextId = 2n ** 60n + 1n;
  let transactions = 0;
  let vaultBalance = 0n;

  const server = await listen(async (request, response) => {
    const reply = (body: unknown) => response.end(JSON.stringify(body));
    if (request.method === "POST") {
      let text = "";
      for await (const chunk of request) text += chunk;
      if (request.url!.endsWith("/withdrawals")) {
        const customer = customers.get(decodeURIComponent(request.url!.split("/")[3]!))!;
        const amount = BigInt((JSON.parse(text) as { amountStroops: string }).amountStroops);
        const answer = withdraw(customer, amount);
        vaultBalance -= answer.taken;
        response.statusCode = answer.status;
        return reply(answer.body);
      }
      const { customerId } = JSON.parse(text) as { customerId: string };
      const id = (nextId += 100_000n);
      customers.set(customerId, { id, credited: 0n });
      return reply({
        w: encodeMuxedContractAddress(VAULT, id.toString()),
        m: encodeMuxedAccountToAddress(encodeMuxedAccount(ACCOUNT, id.toString())),
        g: { address: ACCOUNT, memoId: id.toString(), acceptsMuxedId: optIn },
        contract: VAULT,
        withdrawals: true,
        asset: {
          contractId: ASSET.contractId(Networks.TESTNET),
          code: ASSET.getCode(),
          issuer: ASSET.getIssuer(),
        },
        ...overrides,
      });
    }
    const customerId = decodeURIComponent(request.url!.split("/")[3]!);
    reply({ creditedStroops: customers.get(customerId)!.credited.toString() });
  });

  const record = async (
    deposits: { to?: DepositAddress; amount: bigint }[],
    genuine: boolean,
  ): Promise<string> => {
    const transaction = ++transactions;
    for (const { to, amount } of deposits) {
      if (genuine) vaultBalance += amount;
      credit([...customers.values()], { id: to?.id, amount, transaction, genuine });
    }
    return `tx-${transaction}`;
  };
  const lane: Payments = {
    address: PAYER,
    ledgerOf: (txHash) => Number(txHash.split("-")[1]),
    pay: (to, amount) => record([{ to, amount }], true),
    payTogether: (payments) => record(payments, true),
    payContract: (_contract, amount) => record([{ amount }], true),
    payByContractCall: (to, amount) => record([{ to, amount }], true),
    payByPath: (to, amount) => record([{ to, amount }], true),
    payFromIssuer: (to, amount) => record([{ to, amount }], true),
    forge: (to, amount) => record([{ to, amount }], false),
    payWrongIssuer: (to, amount) => record([{ to, amount }], false),
    payAndFail: (to, amount) => record([{ to, amount }], false),
  };
  const ledger: Ledger = {
    balanceOf: async () => vaultBalance,
    confirms: async (txHash) => txHash === PAYOUT_HASH,
  };
  return { url: urlOf(server), lane, ledger, close: () => server.close() };
}

export function listen(handler: RequestListener): Promise<Server> {
  const server = createServer(handler);
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

export const urlOf = (server: Server) =>
  `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
