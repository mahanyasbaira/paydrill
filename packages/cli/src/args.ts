import { parseArgs } from "node:util";
import { SCENARIOS } from "@paydrill/engine";

export const USAGE = `Usage: pnpm drill --target URL [--json] [--credit-deadline SECONDS]
                                [--amount-seed TEXT] [--case ID]

  --target URL  The deposit system to test, for example http://127.0.0.1:4201
  --json        Print the full report as JSON (use "pnpm -s drill" to keep pnpm quiet)
  --credit-deadline SECONDS
                How long a credit may take before it counts as late (default 45)
  --amount-seed TEXT
                Pay the same amounts on every run with this text, to compare two targets
  --case ID     Run only this case, for example while you fix it. Repeat it for more
  --help        Show this help

A late credit of the right amount still passes, and the report says so.

Exit codes: 0 every scenario that ran passed, 1 something failed or could not be
proved, 2 the drill could not start.

Cases:
${SCENARIOS.map(({ id }) => `  ${id}`).join("\n")}`;

export interface Args {
  help: boolean;
  json: boolean;
  target: string;
  amountSeed?: string;
  creditDeadlineMs?: number;
  /** Ids of the only cases to run. Every case runs without it. */
  cases?: string[];
}

export function readArgs(argv: string[]): Args {
  const { values } = parseArgs({
    // pnpm passes a leading "--" through to the script.
    args: argv[0] === "--" ? argv.slice(1) : argv,
    options: {
      target: { type: "string" },
      json: { type: "boolean", default: false },
      "amount-seed": { type: "string" },
      "credit-deadline": { type: "string" },
      case: { type: "string", multiple: true },
      help: { type: "boolean", default: false },
    },
  });
  if (!values.target && !values.help) throw new Error("--target is required");
  return {
    help: values.help,
    json: values.json,
    target: values.target ?? "",
    amountSeed: values["amount-seed"],
    creditDeadlineMs: readSeconds(values["credit-deadline"]),
    cases: readCases(values.case),
  };
}

function readCases(ids: string[] | undefined): string[] | undefined {
  const unknown = ids?.find((wanted) => !SCENARIOS.some(({ id }) => id === wanted));
  if (unknown !== undefined) throw new Error(`There is no case called "${unknown}"`);
  return ids;
}

const MAX_DEADLINE_SECONDS = 3600;

function readSeconds(text: string | undefined): number | undefined {
  if (text === undefined) return undefined;
  const seconds = /^\d{1,4}$/.test(text) ? Number(text) : 0;
  if (seconds < 1 || seconds > MAX_DEADLINE_SECONDS) {
    throw new Error(`--credit-deadline must be a whole number of seconds from 1 to ${MAX_DEADLINE_SECONDS}`);
  }
  return seconds * 1000;
}
