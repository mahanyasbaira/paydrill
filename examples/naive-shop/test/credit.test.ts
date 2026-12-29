import {
  CustomerList,
  transferTopics,
  type ShopConfig,
  type TransferEvent,
} from "@paydrill/shop-kit";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { beforeEach, expect, test } from "vitest";
import { eventFilter, NaiveLedger } from "../src/credit.ts";

/** Keeps the deliberate mistakes in place, since the demo depends on them. */

const config: ShopConfig = {
  rpcUrl: "",
  account: "GSHOP",
  vault: "CVAULT",
  asset: { contractId: "CASSET", code: "DRILL", issuer: "GISSUER" },
};
let customers: CustomerList;
let ledger: NaiveLedger;
beforeEach(() => {
  customers = new CustomerList();
  ledger = new NaiveLedger(customers, config);
  customers.register("ann").depositId = 2n ** 60n;
});

const event = (changes: Partial<TransferEvent> = {}): TransferEvent => ({
  id: "1",
  txHash: "tx",
  contractId: "CASSET",
  topics: ["transfer", "GPAYER", "CVAULT", "DRILL:GISSUER"],
  data: { amount: 5n, to_muxed_id: 2n ** 60n },
  ...changes,
});
const credited = () => customers.get("ann")!.creditedStroops;

test("handles an ordinary payment", () => {
  ledger.handle(event());
  expect(credited()).toBe(5n);
});

test("is fooled by a forged event", () => {
  ledger.handle(event({ contractId: "CFAKE" }));
  expect(credited()).toBe(5n);
});

test("confuses neighbouring large ids", () => {
  ledger.handle(event({ data: { amount: 5n, to_muxed_id: 2n ** 60n + 1n } }));
  expect(credited()).toBe(5n);
});

test("drops the second deposit in a transaction", () => {
  ledger.handle(event());
  ledger.handle(event({ id: "2" }));
  expect(credited()).toBe(5n);
});

test("loses a payment from the issuer", () => {
  ledger.handle(event({ topics: ["mint", "CVAULT", "DRILL:GISSUER"] }));
  expect(credited()).toBe(0n);
});

test("accepts the right asset code from the wrong issuer", () => {
  ledger.handle(event({ contractId: "COTHER", topics: ["transfer", "GPAYER", "CVAULT", "DRILL:GFAKE"] }));
  expect(credited()).toBe(5n);
});

test("listens to every contract, and only for transfers", () => {
  const account = Keypair.random().publicKey();
  const vault = Asset.native().contractId(Networks.TESTNET); // any valid contract ID will do
  const filter = eventFilter({ vault, account });
  expect(filter).not.toHaveProperty("contractIds");
  expect(filter.topics).toEqual([
    transferTopics("transfer", vault),
    transferTopics("transfer", account),
  ]);
});
