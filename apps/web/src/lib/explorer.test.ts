import { expect, it } from "vitest";
import { explorerUrl } from "./explorer.ts";

it("links real hashes to testnet and nothing else", () => {
  const hash = "ab".repeat(32);
  expect(explorerUrl(hash)).toBe(`https://stellar.expert/explorer/testnet/tx/${hash}`);
  expect(explorerUrl("MOCK-exact-1")).toBeNull();
  expect(explorerUrl(`${hash}/../..`)).toBeNull();
});
