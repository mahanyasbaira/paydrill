import { Networks, rpc } from "@stellar/stellar-sdk";
import { afterEach, expect, test, vi } from "vitest";
import { loadConfig } from "../src/config.ts";
import { assertTestnet, connectToTestnet, messageOf } from "../src/network.ts";
import { stroopsToDecimal } from "../src/payments.ts";
import { confusableId } from "../src/scenarios/large-id.ts";

afterEach(() => void vi.restoreAllMocks());

test("refuses every network except testnet", () => {
  expect(() => assertTestnet(Networks.TESTNET)).not.toThrow();
  for (const passphrase of [Networks.PUBLIC, Networks.FUTURENET, "", undefined]) {
    expect(() => assertTestnet(passphrase)).toThrow("only runs on testnet");
  }
  expect(() => loadConfig({ PAYDRILL_NETWORK_PASSPHRASE: Networks.PUBLIC })).toThrow(
    "only runs on testnet",
  );
});

test("refuses an RPC server that turns out to serve mainnet", async () => {
  vi.spyOn(rpc.Server.prototype, "getNetwork").mockResolvedValue({
    passphrase: Networks.PUBLIC,
    protocolVersion: "30",
  });
  await expect(connectToTestnet("https://rpc.test")).rejects.toThrow("only runs on testnet");
});

test("formats stroops without floating point", () => {
  expect(stroopsToDecimal(1n)).toBe("0.0000001");
  expect(stroopsToDecimal(2n ** 63n - 1n)).toBe("922337203685.4775807");
});

test("finds an id that rounds to the same number, only when there is one", () => {
  expect(confusableId(42n)).toBeNull();
  expect(confusableId(2n ** 53n - 1n)).toBeNull();
  for (const id of [2n ** 53n + 1n, 2n ** 60n, 2n ** 64n - 1n]) {
    const other = confusableId(id)!;
    expect(other).not.toBe(id);
    expect(Number(other)).toBe(Number(id));
    expect(other < 2n ** 64n).toBe(true);
  }
});

test("reads the message of the plain objects the SDK throws", () => {
  expect(messageOf({ code: 404, message: "missing" })).toBe("missing");
  expect(messageOf(new Error("broken"))).toBe("broken");
  expect(messageOf("text")).toBe("text");
});
