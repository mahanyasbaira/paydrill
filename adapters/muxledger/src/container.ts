import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { TESTNET_RPC_URL } from "@paydrill/engine";
import type { Treasury } from "./treasury.ts";

export const MUXLEDGER_COMMIT = "8cda63fa8b94469dc7a15fcc1a580d1c6e5a134a";
export const MUXLEDGER_PORT = 4310;
const IMAGE = `paydrill-muxledger:${MUXLEDGER_COMMIT.slice(0, 7)}`;
const NAME = "paydrill-muxledger";

/** Builds MuxLedger with its own Dockerfile and lockfile, inside Docker. Slow the first time. */
export function buildImage(): void {
  if (spawnSync("docker", ["image", "inspect", IMAGE]).status === 0) return;
  const source = `https://github.com/0xuser64bit/MuxLedger.git#${MUXLEDGER_COMMIT}`;
  const args = ["build", "--tag", IMAGE, "--file", "apps/api/Dockerfile", source];
  if (spawnSync("docker", args, { stdio: "inherit" }).status !== 0) {
    throw new Error("Could not build MuxLedger. Is Docker running?");
  }
}

/**
 * Someone else's code, so it gets no folders or keys of ours, no extra rights
 * and a disk that disappears with it. It can still reach the network, because it
 * has to read testnet.
 */
export function startMuxLedger(
  treasury: Treasury,
  assetContractId: string,
  apiToken: string,
): ChildProcess {
  const settings: Record<string, string> = {
    NODE_ENV: "production",
    LOG_LEVEL: "warn",
    HOST: "0.0.0.0",
    PORT: "3001",
    DATABASE_PATH: "/tmp/muxledger.db",
    API_ACCESS_TOKEN: apiToken,
    STELLAR_NETWORK: "testnet",
    STELLAR_RPC_URL: TESTNET_RPC_URL,
    STELLAR_CONTRACT_ID: treasury.contractId,
    STELLAR_ASSET_CONTRACT_ID: assetContractId,
    INGESTION_ENABLED: "true",
    INGESTION_POLL_INTERVAL_MS: "2000",
    INGESTION_CONFIRMATION_LAG: "0",
    INGESTION_START_LEDGER: String(treasury.startLedger),
  };
  const isolation = [
    "--read-only",
    "--tmpfs=/tmp",
    "--cap-drop=ALL",
    "--security-opt=no-new-privileges",
    "--memory=1g",
    "--pids-limit=200",
  ];
  const programs =
    "node dist/db/migrate-cli.js && (node dist/worker/main.js & exec node dist/server.js)";
  return spawn(
    "docker",
    [
      ...["run", "--rm", "--init", "--name", NAME, ...isolation],
      ...["--publish", `127.0.0.1:${MUXLEDGER_PORT}:3001`],
      ...Object.keys(settings).flatMap((name) => ["--env", name]),
      ...[IMAGE, "sh", "-c", programs],
    ],
    // By name only: other users of this computer can read a command's arguments.
    { stdio: "inherit", detached: true, env: { ...process.env, ...settings } },
  );
}

export function stopMuxLedger(): void {
  spawnSync("docker", ["stop", "--time", "3", NAME]);
}
