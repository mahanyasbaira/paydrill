import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { assertTestnet, TESTNET_RPC_URL } from "./network.ts";

export const ENV_PATH = fileURLToPath(new URL("../../../.env", import.meta.url));
const DEPLOYMENTS_PATH = fileURLToPath(
  new URL("../../../contracts/deployments.testnet.json", import.meta.url),
);

export interface Deployments {
  networkPassphrase: string;
  contracts: Record<"batch-payer" | "lookalike-token", { contractId: string }>;
  uploadedOnly: Record<"deposit-vault", { wasmHash: string }>;
}

export interface EngineConfig {
  rpcUrl: string;
  /** The asset every payment is made in. A target must be set up to accept it. */
  asset: Asset;
  /** Same code, different issuer. */
  wrongIssuerAsset: Asset;
  /** Issues `asset`, so its payments reach the target as a mint. */
  issuer: Keypair;
  /** One account per scenario, so scenarios can run at the same time. */
  payers: Keypair[];
  batchPayerId: string;
  lookalikeTokenId: string;
}

export function readDeployments(): Deployments {
  const deployments = JSON.parse(readFileSync(DEPLOYMENTS_PATH, "utf8")) as Deployments;
  assertTestnet(deployments.networkPassphrase);
  return deployments;
}

/** The repo's .env, overridden by the process environment. */
export function readEnv(): NodeJS.Dict<string> {
  const file = existsSync(ENV_PATH) ? parseEnv(readFileSync(ENV_PATH, "utf8")) : {};
  return { ...file, ...process.env };
}

export function loadConfig(env: NodeJS.Dict<string> = readEnv()): EngineConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`${name} is not set. Run "pnpm setup:testnet" first.`);
    return value;
  };

  assertTestnet(env.PAYDRILL_NETWORK_PASSPHRASE ?? Networks.TESTNET);
  const deployments = readDeployments();
  const code = required("PAYDRILL_ASSET_CODE");
  return {
    rpcUrl: env.PAYDRILL_RPC_URL ?? TESTNET_RPC_URL,
    asset: new Asset(code, required("PAYDRILL_ASSET_ISSUER")),
    wrongIssuerAsset: new Asset(code, required("PAYDRILL_WRONG_ISSUER")),
    issuer: Keypair.fromSecret(required("PAYDRILL_ISSUER_SECRET")),
    payers: required("PAYDRILL_PAYER_SECRETS")
      .split(",")
      .map((secret) => Keypair.fromSecret(secret)),
    batchPayerId: deployments.contracts["batch-payer"].contractId,
    lookalikeTokenId: deployments.contracts["lookalike-token"].contractId,
  };
}
