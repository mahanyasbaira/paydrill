import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";

const ENV_PATH = fileURLToPath(new URL("../../../.env", import.meta.url));

type SampleShop = "CAREFUL" | "NAIVE";

/** Only public values: a shop never needs a secret key to receive money. */
export interface ShopConfig {
  rpcUrl: string;
  /** The classic account behind M addresses and memo deposits. */
  account: string;
  /** The contract behind W addresses. */
  vault: string;
  asset: { contractId: string; code: string; issuer: string };
}

export function loadShopConfig(shop: SampleShop): ShopConfig {
  const required = settings();
  if (required("PAYDRILL_NETWORK_PASSPHRASE") !== Networks.TESTNET) {
    throw new Error("The sample shops only run on testnet");
  }
  const code = required("PAYDRILL_ASSET_CODE");
  const issuer = required("PAYDRILL_ASSET_ISSUER");
  return {
    rpcUrl: process.env.PAYDRILL_RPC_URL ?? "https://soroban-testnet.stellar.org",
    account: required(`PAYDRILL_${shop}_ACCOUNT`),
    vault: required(`PAYDRILL_${shop}_VAULT`),
    asset: { contractId: new Asset(code, issuer).contractId(Networks.TESTNET), code, issuer },
  };
}

/** Kept apart from the config: only withdrawals need a key. */
export function loadVaultAdmin(shop: SampleShop): Keypair {
  return Keypair.fromSecret(settings()(`PAYDRILL_${shop}_SECRET`));
}

function settings(): (name: string) => string {
  const file = existsSync(ENV_PATH) ? parseEnv(readFileSync(ENV_PATH, "utf8")) : {};
  return (name) => {
    const value = process.env[name] ?? file[name];
    if (!value) throw new Error(`${name} is not set. Run "pnpm setup:testnet" first.`);
    return value;
  };
}
