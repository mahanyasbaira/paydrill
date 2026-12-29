import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { Asset, Keypair, Networks } from "@stellar/stellar-sdk";
import { assertTestnet, TESTNET_RPC_URL } from "./network.ts";

export const ENV_PATH = fileURLToPath(new URL("../../../.env", import.meta.url));
const DEPLOYMENTS_PATH = fileURLToPath(
  new URL("../../../contracts/deployments.testnet.json", import.meta.url),
);

const RECOVERY = 'Run "pnpm setup:testnet --force" to create new testnet accounts.';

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
    if (!value) throw new Error(`${name} is not set. ${RECOVERY}`);
    return value;
  };

  /** Never repeats the value: it is a secret even when it is wrong. */
  const keypair = (name: string, secret: string): Keypair => {
    try {
      return Keypair.fromSecret(secret);
    } catch {
      throw new Error(`${name} is not a valid secret key. ${RECOVERY}`);
    }
  };

  assertTestnet(env.PAYDRILL_NETWORK_PASSPHRASE ?? Networks.TESTNET);
  const deployments = readDeployments();
  const code = required("PAYDRILL_ASSET_CODE");
  const asset = new Asset(code, required("PAYDRILL_ASSET_ISSUER"));
  const issuer = keypair("PAYDRILL_ISSUER_SECRET", required("PAYDRILL_ISSUER_SECRET"));
  if (issuer.publicKey() !== asset.getIssuer()) {
    throw new Error(
      `PAYDRILL_ISSUER_SECRET belongs to ${issuer.publicKey()}, but the asset's issuer is ${asset.getIssuer()}. ${RECOVERY}`,
    );
  }
  const wrongIssuer = required("PAYDRILL_WRONG_ISSUER");
  // Otherwise the counterfeit is the real asset, and a correct target would fail for crediting it.
  if (wrongIssuer === asset.getIssuer()) {
    throw new Error(
      `PAYDRILL_WRONG_ISSUER must be a different account from PAYDRILL_ASSET_ISSUER. ${RECOVERY}`,
    );
  }
  return {
    rpcUrl: env.PAYDRILL_RPC_URL ?? TESTNET_RPC_URL,
    asset,
    wrongIssuerAsset: new Asset(code, wrongIssuer),
    issuer,
    payers: required("PAYDRILL_PAYER_SECRETS")
      .split(",")
      .map((secret) => keypair("PAYDRILL_PAYER_SECRETS", secret)),
    batchPayerId: deployments.contracts["batch-payer"].contractId,
    lookalikeTokenId: deployments.contracts["lookalike-token"].contractId,
  };
}

/** The commit this engine runs from, or undefined outside a git checkout. */
export function readEngineCommit(): string | undefined {
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: import.meta.dirname, encoding: "utf8", stdio: "pipe" }).trim();
  try {
    return git("rev-parse", "--short", "HEAD") + (git("status", "--porcelain", "-uno") ? "-dirty" : "");
  } catch {
    return undefined;
  }
}
