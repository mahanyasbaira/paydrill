import { Keypair, Networks } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { loadConfig } from "../src/config.ts";
import { setupProblem } from "../src/setup/setup.ts";

const issuer = Keypair.random();
const env = {
  PAYDRILL_ASSET_CODE: "DRILL",
  PAYDRILL_ASSET_ISSUER: issuer.publicKey(),
  PAYDRILL_WRONG_ISSUER: Keypair.random().publicKey(),
  PAYDRILL_ISSUER_SECRET: issuer.secret(),
  PAYDRILL_PAYER_SECRETS: Keypair.random().secret(),
};
const failure = (changes: Record<string, string | undefined>) => {
  try {
    loadConfig({ ...env, ...changes });
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error("loadConfig accepted it");
};

test("accepts an issuer key that matches the asset", () => {
  expect(loadConfig(env).issuer.publicKey()).toBe(loadConfig(env).asset.getIssuer());
});

test("refuses an issuer key for another account, without showing the key", () => {
  const other = Keypair.random();
  const message = failure({ PAYDRILL_ISSUER_SECRET: other.secret() });
  expect(message).toContain(other.publicKey());
  expect(message).toContain("pnpm setup:testnet --force");
  expect(message).not.toContain(other.secret());
});

test.each(["PAYDRILL_ISSUER_SECRET", "PAYDRILL_PAYER_SECRETS"])("a broken %s is never repeated", (name) => {
  // Always a different last character, or a key that already ended this way would still be valid.
  const secret = issuer.secret();
  const broken = secret.slice(0, -1) + (secret.endsWith("A") ? "B" : "A");
  const message = failure({ [name]: broken });
  expect(message).toContain(name);
  expect(message).not.toContain(broken);
});

test("refuses a wrong issuer that is really the asset's own issuer", () => {
  const message = failure({ PAYDRILL_WRONG_ISSUER: issuer.publicKey() });
  expect(message).toContain("PAYDRILL_WRONG_ISSUER must be a different account from PAYDRILL_ASSET_ISSUER");
});

test("setup explains what is missing before it touches the network", async () => {
  expect(await setupProblem({})).toContain("PAYDRILL_ASSET_CODE is not set");
  expect(await setupProblem({ ...env, PAYDRILL_ISSUER_SECRET: undefined })).toContain("PAYDRILL_ISSUER_SECRET is not set");
  expect(await setupProblem(env)).toBe("PAYDRILL_NETWORK_PASSPHRASE is not set.");
  const testnet = { ...env, PAYDRILL_NETWORK_PASSPHRASE: Networks.TESTNET };
  expect(await setupProblem(testnet)).toBe("PAYDRILL_CAREFUL_ACCOUNT is not set.");
  const shop = Keypair.random();
  const careful = { ...testnet, PAYDRILL_CAREFUL_ACCOUNT: shop.publicKey(), PAYDRILL_CAREFUL_SECRET: shop.secret() };
  expect(await setupProblem(careful)).toBe("PAYDRILL_CAREFUL_VAULT is not set.");
  const other = Keypair.random().secret();
  const mixedUp = await setupProblem({ ...careful, PAYDRILL_CAREFUL_VAULT: "C", PAYDRILL_CAREFUL_SECRET: other });
  expect(mixedUp).toBe("PAYDRILL_CAREFUL_SECRET is not the key for PAYDRILL_CAREFUL_ACCOUNT.");
});
