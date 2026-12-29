import { loadConfig, readEngineCommit } from "./config.ts";
import { runDrill } from "./drill.ts";
import { RunStore } from "./runs.ts";
import { createApiServer } from "./server.ts";
import { openTestnetLanes, openTestnetLedger } from "./testnet.ts";
import { messageOf } from "./network.ts";

const PORT = 4100;
const HOST = "127.0.0.1";

try {
  const config = loadConfig();
  const lanes = await openTestnetLanes(config);
  const ledger = await openTestnetLedger(config);
  const engineCommit = readEngineCommit();
  const runs = new RunStore((options) =>
    runDrill({ ...options, lanes, ledger, asset: config.asset, engineCommit }),
  );
  createApiServer(runs)
    .on("error", fail)
    .listen(PORT, HOST, () => process.stdout.write(`Engine ready on http://${HOST}:${PORT}\n`));
} catch (error) {
  fail(error);
}

function fail(error: unknown): never {
  process.stderr.write(`Engine stopped: ${messageOf(error)}\n`);
  process.exit(1);
}
