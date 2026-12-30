import type { RequestListener, Server } from "node:http";
import { Networks } from "@stellar/stellar-sdk";
import { afterEach, expect, test } from "vitest";
import { TargetClient } from "../src/target.ts";
import { ASSET, listen, urlOf } from "./fake-target.ts";

let server: Server | undefined;
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
});

async function clientFor(handler: RequestListener, timeoutMs?: number): Promise<TargetClient> {
  server = await listen(handler);
  return new TargetClient(urlOf(server), timeoutMs);
}

const asset = {
  contractId: ASSET.contractId(Networks.TESTNET),
  code: ASSET.getCode(),
  issuer: ASSET.getIssuer(),
};

test.each([
  ["a number balance", { creditedStroops: 123 }],
  ["a decimal balance", { creditedStroops: "1.5" }],
  ["a negative balance", { creditedStroops: "-1" }],
  ["no balance", {}],
])("rejects %s", async (_, body) => {
  const client = await clientFor((_request, response) => response.end(JSON.stringify(body)));
  await expect(client.creditedStroops("a")).rejects.toThrow("creditedStroops");
});

test.each([
  ["a contract address as w", { asset, w: asset.contractId }, '"w"'],
  ["a memo id above 64 bits", { asset, g: { address: asset.issuer, memoId: `${2n ** 64n}` } }, "memoId"],
  ["a numeric memo id", { asset, g: { address: asset.issuer, memoId: 5 } }, "memoId"],
  ["a contract ID that is not the asset's", { asset: { ...asset, contractId: "C" } }, "contractId"],
  ["a missing asset", {}, "asset"],
])("rejects %s", async (_, body, message) => {
  const client = await clientFor((_request, response) => response.end(JSON.stringify(body)));
  await expect(client.createCustomer("a")).rejects.toThrow(message);
});

test("gives up on a target that never answers", async () => {
  const client = await clientFor(() => {}, 50);
  await expect(client.creditedStroops("a")).rejects.toThrow("did not answer");
});

test("does not follow redirects or accept huge responses", async () => {
  const client = await clientFor((request, response) => {
    if (request.url?.includes("redirect")) {
      response.writeHead(302, { location: "http://127.0.0.1:1/" }).end();
    } else response.end("x".repeat(100_000));
  });
  await expect(client.creditedStroops("redirect")).rejects.toThrow("could not reach");
  await expect(client.creditedStroops("huge")).rejects.toThrow("too large");
});

test("only accepts http URLs without credentials", () => {
  expect(() => new TargetClient("file:///etc/passwd")).toThrow("http");
  expect(() => new TargetClient("http://user:secret@example.com")).toThrow("credentials");
});

test("repeats what the target said went wrong, shortened and without control characters", async () => {
  const answers = [JSON.stringify({ error: "db\u001b[31m down" }), JSON.stringify({ error: "x".repeat(500) }), "<h1>Oops</h1>", "null"];
  const client = await clientFor((_request, response) => response.writeHead(500).end(answers.shift()));
  const next = () => client.createCustomer("a").catch((error: Error) => error.message);
  expect(await next()).toBe("POST /drill/customers returned HTTP 500. The target said: db [31m down");
  expect(await next()).toHaveLength("POST /drill/customers returned HTTP 500. The target said: ".length + 200);
  expect(await next()).toBe("POST /drill/customers returned HTTP 500");
  expect(await next()).toBe("POST /drill/customers returned HTTP 500");
});
