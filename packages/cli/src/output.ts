import { styleText } from "node:util";
import type { DrillEvent, DrillReport, ScenarioResult, Verdict } from "@paydrill/shared";
import { formatReport, type Paint } from "./report.ts";

/** The only module that prints. Results go to stdout, progress and errors to stderr. */

const COLORS: Record<Verdict, "green" | "red" | "yellow" | "gray"> = {
  pass: "green",
  fail: "red",
  error: "yellow",
  skipped: "gray",
};

const paint: Paint = (verdict, text) => styleText(COLORS[verdict], text, { stream: process.stdout });

export const print = (text: string) => void process.stdout.write(`${text}\n`);
export const printError = (text: string) => void process.stderr.write(`${text}\n`);

const shown = new Map<string, Verdict>();

/** Every case is sent again after the last read, so only news is printed. */
function printVerdict({ id, title, verdict }: ScenarioResult): void {
  const before = shown.get(id);
  if (before === verdict) return;
  shown.set(id, verdict);
  printError(`  ${verdict.padEnd(7)} ${title}${before ? ` (was ${before} before the last read)` : ""}`);
}

export function printProgress(event: DrillEvent): void {
  if (event.type === "run-started") {
    const { length } = event.scenarios;
    printError(`Running ${length} ${length === 1 ? "scenario" : "scenarios"} with real testnet payments...`);
  } else if (event.type === "scenario-finished") {
    printVerdict(event.result);
  }
}

export function printReport(report: DrillReport, asJson: boolean): void {
  print(asJson ? JSON.stringify(report, null, 2) : `\n${formatReport(report, paint)}`);
}
