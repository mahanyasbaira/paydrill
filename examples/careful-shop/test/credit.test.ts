import { CustomerList, type ShopConfig, type TransferEvent } from "@paydrill/shop-kit";
import { beforeEach, expect, test } from "vitest";
import { CarefulLedger } from "../src/credit.ts";

const config: ShopConfig = {
  rpcUrl: "",
  account: "GSHOP",
  vault: "CVAULT",
  asset: { contractId: "CASSET", code: "DRILL", issuer: "GISSUER" },
};
let customers: CustomerList;
let ledger: CarefulLedger;
let id: bigint;
beforeEach(() => {
  customers = new CustomerList();
  ledger = new CarefulLedger(customers, config);
  id = customers.register("ann").depositId;
});

const event = (changes: Partial<TransferEvent> = {}): TransferEvent => ({
  id: "1",
  txHash: "tx",
  contractId: "CASSET",
  topics: ["transfer", "GPAYER", "CVAULT", "DRILL:GISSUER"],
  data: { amount: 5n, to_muxed_id: id },
  ...changes,
});
const credited = () => customers.get("ann")!.creditedStroops;

test("credits transfers and issuer payments once per event", () => {
  ledger.handle(event());
  ledger.handle(event());
  ledger.handle(event({ id: "2" }));
  ledger.handle(event({ id: "3", topics: ["mint", "GSHOP", "DRILL:GISSUER"] }));
  expect(credited()).toBe(15n);
});

test.each<[string, () => Partial<TransferEvent>]>([
  ["another contract", () => ({ contractId: "CFAKE" })],
  ["another destination", () => ({ topics: ["transfer", "GPAYER", "COTHER", "DRILL:GISSUER"] })],
  ["another kind of event", () => ({ topics: ["burn", "GPAYER", "DRILL:GISSUER"] })],
  ["the shop's own vault as sender", () => ({ topics: ["transfer", "CVAULT", "GSHOP", "DRILL:GISSUER"] })],
  ["the shop's own account as sender", () => ({ topics: ["transfer", "GSHOP", "CVAULT", "DRILL:GISSUER"] })],
  ["no id", () => ({ data: 5n })],
  ["a neighbouring id", () => ({ data: { amount: 5n, to_muxed_id: id ^ 1n } })],
  ["a text memo that spells the id", () => ({ data: { amount: 5n, to_muxed_id: `${id}` } })],
])("ignores %s", (_, changes) => {
  ledger.handle(event(changes()));
  expect(credited()).toBe(0n);
});
