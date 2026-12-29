import { expect, it } from "vitest";
import { splitWAddress } from "./w-address.ts";

const VAULT = "CAVYLOLNTH76X4O5IDLPBIFL7WXYJ6GLFC7ZFQQ7U4PWKXJW2KDILKW3";

it("gives the same address as encodeMuxedContractAddress in the Stellar SDK", () => {
  const { contract, rest } = splitWAddress(VAULT, 17471411626082171703n)!;
  expect(`W${contract}${rest}`).toBe("WAVYLOLNTH76X4O5IDLPBIFL7WXYJ6GLFC7ZFQQ7U4PWKXJW2KDIL4TW5RHHCQP3G4BW2");
  expect(VAULT.slice(1).startsWith(contract)).toBe(true);
});

it("refuses anything that isn't a contract address", () => {
  expect(splitWAddress("GABC", 1n)).toBeNull();
  expect(splitWAddress("C0", 1n)).toBeNull();
});
