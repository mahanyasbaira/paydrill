import { Keypair, Networks } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { loadShopConfig, loadVaultAdmin } from "../src/config.ts";

test("a broken vault key names the setting and never the value", () => {
  const broken = `${Keypair.random().secret().slice(0, -2)}AA`;
  const load = () => loadVaultAdmin("CAREFUL", { PAYDRILL_CAREFUL_SECRET: broken });
  expect(load).toThrow("PAYDRILL_CAREFUL_SECRET is not a valid secret key");
  expect(load).not.toThrow(broken);
});

test("takes the RPC URL from the same settings as everything else", () => {
  const env = {
    PAYDRILL_NETWORK_PASSPHRASE: Networks.TESTNET,
    PAYDRILL_ASSET_CODE: "DRILL",
    PAYDRILL_ASSET_ISSUER: Keypair.random().publicKey(),
    PAYDRILL_CAREFUL_ACCOUNT: "G",
    PAYDRILL_CAREFUL_VAULT: "C",
  };
  const rpcUrl = "https://rpc.example";
  expect(loadShopConfig("CAREFUL", { ...env, PAYDRILL_RPC_URL: rpcUrl }).rpcUrl).toBe(rpcUrl);
  expect(loadShopConfig("CAREFUL", env).rpcUrl).toBe("https://soroban-testnet.stellar.org");
});
