/** Makes testnet accounts for the hosted drill only, so it never shares one with a drill on our own computers. */
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { connectToTestnet, messageOf, saveEnv, setUp, TESTNET_RPC_URL, withRetry } from "@paydrill/engine";
import { Keypair } from "@stellar/stellar-sdk";

const PATH = fileURLToPath(new URL("../../../.env.live", import.meta.url));
const ORIGINS = ["https://mahanyas.dev", "https://www.mahanyas.dev", "http://127.0.0.1:4300"];

try {
  if (existsSync(PATH) && !process.argv.includes("--force")) {
    process.stdout.write(".env.live is already there. Use --force to create new accounts.\n");
  } else {
    await setUp((message) => process.stdout.write(`${message}\n`), PATH);
    const turn = Keypair.random();
    const server = await connectToTestnet(TESTNET_RPC_URL);
    await withRetry(() => server.fundAddress(turn.publicKey()));
    saveEnv(PATH, { PAYDRILL_TURN_SECRET: turn.secret(), PAYDRILL_LIVE_ORIGINS: ORIGINS.join(",") });
  }
} catch (error) {
  process.stderr.write(`Setup failed: ${messageOf(error)}\n`);
  process.exitCode = 1;
}
