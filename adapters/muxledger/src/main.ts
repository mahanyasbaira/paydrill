/** Runs MuxLedger, an open-source project we did not write, so Paydrill can drill it. */
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { loadConfig, messageOf } from "@paydrill/engine";
import { Networks } from "@stellar/stellar-sdk";
import { createAdapter } from "./adapter.ts";
import {
  buildImage,
  MUXLEDGER_COMMIT,
  MUXLEDGER_PORT,
  startMuxLedger,
  stopMuxLedger,
} from "./container.ts";
import { deployTreasury } from "./treasury.ts";

const PORT = 4301;
const READY_ATTEMPTS = 60;
const say = (text: string) => void process.stdout.write(`${text}\n`);

try {
  const { asset } = loadConfig();
  const contractId = asset.contractId(Networks.TESTNET);
  say(`Preparing MuxLedger at ${MUXLEDGER_COMMIT.slice(0, 7)} in Docker`);
  buildImage();
  const treasury = await deployTreasury(MUXLEDGER_COMMIT);
  say(`Its treasury on testnet is ${treasury.contractId}`);

  const apiToken = randomBytes(32).toString("hex");
  const container = startMuxLedger(treasury, contractId, apiToken);
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, stopMuxLedger);
  container.on("exit", (code) => process.exit(code ?? 0));

  const muxLedgerUrl = `http://127.0.0.1:${MUXLEDGER_PORT}`;
  await untilReady(`${muxLedgerUrl}/ready`);
  createAdapter({
    muxLedgerUrl,
    apiToken,
    asset: { contractId, code: asset.getCode(), issuer: asset.getIssuer()! },
  }).listen(PORT, "127.0.0.1", () => say(`MuxLedger is ready to drill on http://127.0.0.1:${PORT}`));
} catch (error) {
  process.stderr.write(`MuxLedger adapter stopped: ${messageOf(error)}\n`);
  stopMuxLedger();
  process.exit(1);
}

async function untilReady(url: string): Promise<void> {
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt++) {
    const ready = await fetch(url).then(
      (response) => response.ok,
      () => false,
    );
    if (ready) return;
    await sleep(1000);
  }
  throw new Error("MuxLedger did not become ready");
}
