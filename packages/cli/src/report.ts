import type { DrillReport, ScenarioResult, Verdict } from "@paydrill/shared";

export const EXPLORER_TX = "https://stellar.expert/explorer/testnet/tx/";

const LABELS: Record<Verdict, string> = {
  pass: "PASS",
  fail: "FAIL",
  error: "ERROR",
  skipped: "SKIP",
};

export type Paint = (verdict: Verdict, text: string) => string;

export function formatReport(report: DrillReport, paint: Paint): string {
  const blocks = report.results.map((result) => formatResult(result, paint));
  return [`Paydrill report for ${report.targetUrl} (testnet)`, ...blocks, summary(report)].join(
    "\n\n",
  );
}

function formatResult(result: ScenarioResult, paint: Paint): string {
  const seconds = Math.round(result.durationMs / 1000);
  const lines = [
    `${paint(result.verdict, LABELS[result.verdict].padEnd(5))} ${result.title} (${seconds} s)`,
    `      ${result.detail}`,
  ];
  if (result.verdict === "fail") lines.push(`      Why it matters: ${result.why}`);
  lines.push(...result.txHashes.map((hash) => `      ${EXPLORER_TX}${hash}`));
  return lines.join("\n");
}

function summary({ results }: DrillReport): string {
  const count = (verdict: Verdict) => results.filter((result) => result.verdict === verdict).length;
  const parts = [`${count("pass")} passed`, `${count("fail")} failed`];
  if (count("error")) parts.push(`${count("error")} could not be proved`);
  if (count("skipped")) parts.push(`${count("skipped")} skipped`);
  return parts.join(", ");
}

/** Skipped scenarios are fine, but a report where nothing passed proves nothing. */
export function exitCodeFor({ results }: DrillReport): 0 | 1 {
  const isBad = results.some(({ verdict }) => verdict === "fail" || verdict === "error");
  const hasPass = results.some(({ verdict }) => verdict === "pass");
  return isBad || !hasPass ? 1 : 0;
}
