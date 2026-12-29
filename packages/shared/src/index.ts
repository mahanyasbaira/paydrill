export type Verdict = "pass" | "fail" | "error" | "skipped";

export interface ScenarioInfo {
  id: string;
  title: string;
  /** What goes wrong in real life when a deposit system gets this case wrong. */
  why: string;
}

/** Amounts are decimal strings in stroops, because JSON numbers lose precision above 2^53. */
export interface CustomerCredit {
  customerId: string;
  expected: string;
  observed: string;
}

export interface ScenarioResult extends ScenarioInfo {
  verdict: Verdict;
  credits: CustomerCredit[];
  /** Plain-language explanation of the verdict. */
  detail: string;
  /** Real testnet transaction hashes, never placeholders. */
  txHashes: string[];
  durationMs: number;
}

export interface DrillReport {
  runId: string;
  targetUrl: string;
  network: "testnet";
  startedAt: string;
  finishedAt: string | null;
  results: ScenarioResult[];
}

export type DrillEvent =
  | { type: "run-started"; runId: string; scenarios: ScenarioInfo[] }
  | { type: "scenario-started"; scenarioId: string }
  | { type: "payment-sent"; scenarioId: string; txHash: string }
  | { type: "scenario-finished"; result: ScenarioResult }
  | { type: "run-finished"; report: DrillReport }
  | { type: "run-failed"; message: string };

export interface SampleTarget {
  name: string;
  url: string;
  description: string;
}

/*
 * Engine HTTP API (packages/engine, port 4100)
 *   GET  /api/scenarios        -> ScenarioInfo[]
 *   GET  /api/targets          -> SampleTarget[]
 *   POST /api/runs             { targetUrl: string } -> { runId: string }
 *   GET  /api/runs/:id         -> DrillReport
 *   GET  /api/runs/:id/events  -> SSE; each `data:` line is one DrillEvent, past events replayed first
 */
