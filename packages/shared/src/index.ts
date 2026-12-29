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

/** An attempt to turn credit into real tokens. Amounts are decimal strings in stroops. */
export interface WithdrawalAttempt {
  /**
   * What the target answered. "unclear" means an error or no answer, so only the
   * vault balances say what happened.
   */
  outcome: "paid" | "refused" | "unclear";
  /** The target's own words when it did not pay. Untrusted text. */
  reason: string | null;
  requested: string;
  /** The account that asked for the money. */
  to: string;
  /** The contract holding the target's deposits. */
  vault: string;
  /** Both read from the ledger, never from the target. */
  vaultBefore: string;
  vaultAfter: string;
  /** The payout, once the ledger confirmed it. Also listed in the scenario's txHashes. */
  txHash: string | null;
}

export interface ScenarioResult extends ScenarioInfo {
  verdict: Verdict;
  credits: CustomerCredit[];
  /** Plain-language explanation of the verdict. */
  detail: string;
  /** Real testnet transaction hashes, never placeholders. */
  txHashes: string[];
  /** Ledger number for each payment the drill sent. Missing from older reports. */
  ledgers?: Record<string, number>;
  durationMs: number;
  /** Only on scenarios that go on to withdraw what was credited. */
  withdrawal?: WithdrawalAttempt;
}

export interface DrillReport {
  runId: string;
  targetUrl: string;
  network: "testnet";
  startedAt: string;
  finishedAt: string | null;
  results: ScenarioResult[];
  /** Missing from reports made before this field existed. Never fill it in afterwards. */
  metadata?: ReportMetadata;
}

/** The engine always writes everything but the commit and seed. A page reading an old file may not find them. */
export interface ReportMetadata {
  /** CODE:ISSUER */
  asset: string | null;
  /** "-dirty" is added when the engine had uncommitted changes. */
  engineCommit?: string | null;
  /** Two runs with the same seed pay the same amounts. Ids still come from the target. */
  amountSeed?: string;
  /** How balances were watched: up to `creditDeadlineMs` for a credit, then `settleMs` more. */
  observation?: { creditDeadlineMs: number; settleMs: number };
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
