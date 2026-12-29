import { parseArgs } from "node:util";

export const USAGE = `Usage: pnpm drill --target URL [--json] [--amount-seed TEXT]

  --target URL  The deposit system to test, for example http://127.0.0.1:4201
  --json        Print the full report as JSON (use "pnpm -s drill" to keep pnpm quiet)
  --amount-seed TEXT
                Pay the same amounts on every run with this text, to compare two targets
  --help        Show this help

Exit codes: 0 every scenario that ran passed, 1 something failed or could not be
proved, 2 the drill could not start.`;

export interface Args {
  help: boolean;
  json: boolean;
  target: string;
  amountSeed?: string;
}

export function readArgs(argv: string[]): Args {
  const { values } = parseArgs({
    // pnpm passes a leading "--" through to the script.
    args: argv[0] === "--" ? argv.slice(1) : argv,
    options: {
      target: { type: "string" },
      json: { type: "boolean", default: false },
      "amount-seed": { type: "string" },
      help: { type: "boolean", default: false },
    },
  });
  if (!values.target && !values.help) throw new Error("--target is required");
  return { help: values.help, json: values.json, target: values.target ?? "", amountSeed: values["amount-seed"] };
}
