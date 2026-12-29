import type { AddressInfo } from "node:net";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { afterEach, expect, test } from "vitest";
import { CustomerList } from "../src/customers.ts";
import { serveDrillProtocol } from "../src/http.ts";
import { PayoutNotMade, type PayOut } from "../src/withdrawals.ts";

const ISSUER = Keypair.random().publicKey();
const ASSET_ID = new Asset("DRILL", ISSUER).contractId(Networks.TESTNET);
const TO = Keypair.random().publicKey();
const HASH = "ab".repeat(32);
const closers: (() => void)[] = [];
afterEach(() => closers.splice(0).forEach((close) => close()));

async function openShop(payOut: PayOut, credited = 100n) {
  const customers = new CustomerList();
  const customer = customers.register("alice");
  customer.creditedStroops = credited;
  const server = serveDrillProtocol(
    customers,
    {
      rpcUrl: "http://unused",
      account: ISSUER,
      vault: ASSET_ID, // any valid contract ID will do
      asset: { contractId: ASSET_ID, code: "DRILL", issuer: ISSUER },
    },
    payOut,
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  closers.push(() => server.close());
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const withdraw = async (body: unknown, contentType = "application/json", who = "alice") => {
    const response = await fetch(`${url}/drill/customers/${who}/withdrawals`, {
      method: "POST",
      headers: { "content-type": contentType },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { customer, withdraw };
}

test("pays out what was credited and lowers the balance", async () => {
  const paid: unknown[] = [];
  const { customer, withdraw } = await openShop(async (...payout) => {
    paid.push(payout);
    return HASH;
  });
  expect(await withdraw({ to: TO, amountStroops: "60" })).toEqual({
    status: 200,
    body: { txHash: HASH },
  });
  expect(paid).toEqual([[TO, 60n]]);
  expect(customer.creditedStroops).toBe(40n);
});

test("refuses more than was credited", async () => {
  const { customer, withdraw } = await openShop(() => Promise.reject(new Error("must not pay")));
  expect((await withdraw({ to: TO, amountStroops: "101" })).status).toBe(409);
  expect(customer.creditedStroops).toBe(100n);
});

test("two requests at once cannot spend the same credit", async () => {
  const { withdraw } = await openShop(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return HASH;
  });
  const request = { to: TO, amountStroops: "100" };
  const answers = await Promise.all([withdraw(request), withdraw(request)]);
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
});

test("gives the credit back only when no money can have left", async () => {
  const notMade = await openShop(() => Promise.reject(new PayoutNotMade("rejected")));
  expect((await notMade.withdraw({ to: TO, amountStroops: "100" })).status).toBe(500);
  expect(notMade.customer.creditedStroops).toBe(100n);

  const unknown = await openShop(() => Promise.reject(new Error("no answer")));
  expect((await unknown.withdraw({ to: TO, amountStroops: "100" })).status).toBe(500);
  expect(unknown.customer.creditedStroops).toBe(0n);
});

test("rejects bad requests without paying", async () => {
  const { withdraw } = await openShop(() => Promise.reject(new Error("must not pay")));
  const good = { to: TO, amountStroops: "1" };
  expect((await withdraw({ ...good, to: "nowhere" })).status).toBe(400);
  for (const amountStroops of ["0", "-1", "1.5", 1]) {
    expect((await withdraw({ ...good, amountStroops })).status).toBe(400);
  }
  expect((await withdraw(good, "text/plain")).status).toBe(415);
  expect((await withdraw(good, "application/json", "nobody")).status).toBe(404);
  expect((await withdraw(good, "application/json", "%E0%A4%A")).status).toBe(400);
});
