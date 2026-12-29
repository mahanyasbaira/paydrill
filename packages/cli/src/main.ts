import { loadConfig, openTestnetLanes, runDrill } from "@paydrill/engine";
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
      asset: config.asset,
      onEvent: printProgress,
    });
    printReport(report, args.json);
    return exitCodeFor(report);
  } catch (error) {
    printError(`The drill could not start: ${messageOf(error)}`);
    return COULD_NOT_START;
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
