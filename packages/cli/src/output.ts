import { styleText } from "node:util";
import type { DrillEvent, DrillReport, Verdict } from "@paydrill/shared";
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

export function printProgress(event: DrillEvent): void {
  if (event.type === "run-started") {
    printError(`Running ${event.scenarios.length} scenarios with real testnet payments...`);
  } else if (event.type === "scenario-finished") {
    printError(`  ${event.result.verdict.padEnd(7)} ${event.result.title}`);
  }
}

export function printReport(report: DrillReport, asJson: boolean): void {
  print(asJson ? JSON.stringify(report, null, 2) : `\n${formatReport(report, paint)}`);
}
