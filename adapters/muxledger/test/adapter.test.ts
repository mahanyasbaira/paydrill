import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test } from "vitest";
import { createAdapter } from "../src/adapter.ts";

const ASSET = { contractId: "CASSET", code: "DRILL", issuer: "GISSUER" };
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function openAdapter(muxLedger: RequestListener) {
  const muxLedgerUrl = await listen(createServer(muxLedger));
  return listen(createAdapter({ muxLedgerUrl, apiToken: "secret", asset: ASSET }));
}

const createAlice = (url: string) =>
  fetch(`${url}/drill/customers`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ customerId: "alice" }),
  });

test("passes on MuxLedger's own address and received amount", async () => {
  const seen: string[] = [];
  const url = await openAdapter((request, response) => {
    seen.push(`${request.method} ${request.url} ${request.headers.authorization}`);
    const answers: Record<string, unknown> = {
      "/v1/customers": { id: "c-1" },
      "/v1/destinations": { address: "WALICE", contractId: "CTREASURY" },
      "/v1/operator/customers/c-1": { receivedAmountMinor: "90071992547409931" },
    };
    response.end(JSON.stringify(answers[request.url!]));
  });

  expect(await (await createAlice(url)).json()).toEqual({
    w: "WALICE",
    contract: "CTREASURY",
    asset: ASSET,
  });
  expect(await (await fetch(`${url}/drill/customers/alice/balance`)).json()).toEqual({
    creditedStroops: "90071992547409931",
  });
  expect(seen).toEqual([
    "POST /v1/customers Bearer secret",
    "POST /v1/destinations Bearer secret",
    "GET /v1/operator/customers/c-1 Bearer secret",
  ]);
});

test("a web page can't create a customer without the browser asking first", async () => {
  let calls = 0;
  const url = await openAdapter((_request, response) => {
    calls++;
    response.end("{}");
  });
  const body = JSON.stringify({ customerId: "alice" });
  expect((await fetch(`${url}/drill/customers`, { method: "POST", body })).status).toBe(415);
  expect(calls).toBe(0);
});

test("an outage is an error, never a zero balance", async () => {
  const url = await openAdapter((_request, response) => response.writeHead(500).end("{}"));
  expect((await createAlice(url)).status).toBe(502);
  expect((await fetch(`${url}/drill/customers/alice/balance`)).status).toBe(404);
});
