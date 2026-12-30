import {
  DEFAULT_TIMING,
  loadConfig,
  messageOf,
  openTestnetLanes,
  openTestnetLedger,
  readEngineCommit,
  runDrill,
  SCENARIOS,
} from "@paydrill/engine";
import { readArgs, USAGE, type Args } from "./args.ts";
import { print, printError, printProgress, printReport } from "./output.ts";
import { exitCodeFor } from "./report.ts";

const COULD_NOT_START = 2;

process.exitCode = await main();

async function main(): Promise<number> {
  let args: Args;
  try {
    args = readArgs(process.argv.slice(2));
  } catch (error) {
    printError(`${messageOf(error)}\n\n${USAGE}`);
    return COULD_NOT_START;
  }
  if (args.help) {
    print(USAGE);
    return 0;
  }

  try {
    const config = loadConfig();
    const report = await runDrill({
      targetUrl: args.target,
      lanes: await openTestnetLanes(config),
      ledger: await openTestnetLedger(config),
      asset: config.asset,
      scenarios: SCENARIOS.filter(({ id }) => args.cases?.includes(id) ?? true),
      amountSeed: args.amountSeed,
      timing: {
        ...DEFAULT_TIMING,
        ...(args.creditDeadlineMs && { creditDeadlineMs: args.creditDeadlineMs }),
      },
      engineCommit: readEngineCommit(),
      onEvent: printProgress,
    });
    printReport(report, args.json);
    return exitCodeFor(report);
  } catch (error) {
    printError(`The drill could not start: ${messageOf(error)}`);
    return COULD_NOT_START;
  }
}
