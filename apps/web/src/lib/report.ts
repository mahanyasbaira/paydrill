import type { CreditTiming, CustomerCredit, DrillReport, ScenarioResult, Verdict, WithdrawalAttempt } from "@paydrill/shared";

/** Facts newer engines may add. Older reports don't have them, and we never fill them in ourselves. */
export interface ReportMetadata {
  asset: string | null;
  engineCommit: string | null;
  /** How long the run waited for a credit, and then for the balance to settle. */
  observation?: { creditDeadlineMs: number; settleMs: number };
  /** The one read, after the last case, that decided every credit. Missing if this run had none. */
  lastRead?: { at: string; customers: number };
}

export interface RecordedReport extends DrillReport {
  metadata: ReportMetadata;
}

const VERDICTS: readonly string[] = ["pass", "fail", "error", "skipped"] satisfies Verdict[];

/**
 * Reads a saved report of any age. Missing parts stay visibly missing, and a verdict we don't
 * recognise becomes "error" (unavailable), so an odd file can never look like a pass or a mismatch.
 */
export function readReport(value: unknown): RecordedReport {
  if (!isRecord(value) || !Array.isArray(value.results)) throw new Error("This file isn't a Paydrill report.");
  const metadata = isRecord(value.metadata) ? value.metadata : {};
  return {
    runId: text(value.runId) ?? "",
    targetUrl: text(value.targetUrl) ?? "",
    network: "testnet",
    startedAt: text(value.startedAt) ?? "",
    finishedAt: text(value.finishedAt),
    results: value.results.filter(isRecord).map(readResult),
    metadata: {
      asset: text(metadata.asset),
      engineCommit: text(metadata.engineCommit),
      ...(isObservation(metadata.observation) && { observation: metadata.observation }),
      ...(isLastRead(metadata.lastRead) && { lastRead: metadata.lastRead }),
    },
  };
}

function readResult(result: Record<string, unknown>): ScenarioResult {
  const id = text(result.id) ?? "unknown";
  const isKnown = typeof result.verdict === "string" && VERDICTS.includes(result.verdict);
  return {
    id,
    title: text(result.title) ?? id,
    why: text(result.why) ?? "",
    verdict: isKnown ? (result.verdict as Verdict) : "error",
    credits: Array.isArray(result.credits) ? result.credits.filter(isCredit) : [],
    detail: isKnown ? (text(result.detail) ?? "") : "This report has a verdict this page doesn't know, so no result is shown.",
    txHashes: Array.isArray(result.txHashes) ? result.txHashes.filter((hash) => typeof hash === "string") : [],
    durationMs: typeof result.durationMs === "number" ? result.durationMs : 0,
    ...(isLedgers(result.ledgers) && { ledgers: result.ledgers }),
    ...(isTiming(result.timing) && { timing: result.timing }),
    ...(isWithdrawal(result.withdrawal) && { withdrawal: result.withdrawal }),
  };
}

const text = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isCredit = (value: unknown): value is CustomerCredit =>
  isRecord(value) && [value.customerId, value.expected, value.observed].every((field) => typeof field === "string");

const isStroops = (value: unknown) => typeof value === "string" && /^\d+$/.test(value);

const isObservation = (value: unknown): value is { creditDeadlineMs: number; settleMs: number } =>
  isRecord(value) && [value.creditDeadlineMs, value.settleMs].every((time) => Number.isFinite(time) && Number(time) >= 0);

const isTime = (value: unknown) => typeof value === "string" && !Number.isNaN(Date.parse(value));

const isLastRead = (value: unknown): value is { at: string; customers: number } =>
  isRecord(value) && isTime(value.at) && Number.isInteger(value.customers);

const isTiming = (value: unknown): value is CreditTiming =>
  isRecord(value) &&
  [value.paidAt, value.readAt].every(isTime) &&
  (value.firstSeenAt === null || isTime(value.firstSeenAt)) &&
  [value.isLastRead, value.isLate].every((flag) => typeof flag === "boolean");

/** The ledger each transaction is in, by hash. */
const isLedgers = (value: unknown): value is Record<string, number> =>
  isRecord(value) && Object.values(value).every((ledger) => Number.isInteger(ledger));

const isWithdrawal = (value: unknown): value is WithdrawalAttempt =>
  isRecord(value) &&
  ["paid", "refused", "unclear"].includes(String(value.outcome)) &&
  [value.requested, value.vaultBefore, value.vaultAfter].every(isStroops) &&
  [value.reason, value.txHash].every((field) => field === null || typeof field === "string");

/** "DRILL" from "DRILL:G...", or null when the report doesn't name its asset. */
export const assetCode = ({ metadata }: RecordedReport): string | null => metadata.asset?.split(":")[0] || null;

/** What this run's own settings were. An old report that doesn't say gets no guess. */
export function describeTiming({ metadata: { observation } }: RecordedReport): string {
  if (!observation) return "This report doesn't record how long the run waited for a credit.";
  const [wait, settle] = [observation.creditDeadlineMs, observation.settleMs].map((time) => `${Number((time / 1000).toFixed(1))} seconds`);
  return `This run waited up to ${wait} for each credit. Once the money was there, it read the balance again after ${settle}.`;
}

/** What a pass in this run can't rule out, which depends on when it stopped looking. */
export function describeLastRead({ metadata: { lastRead } }: RecordedReport): string {
  if (!lastRead) return "A credit that changes after that isn't in this report, so a pass can't rule out a late second credit.";
  return `Once every case was done, it read all ${lastRead.customers} customers again, at ${formatRunTime(lastRead.at)}, and judged every credit from that. Anything later isn't in this report.`;
}

/** "Seen 6 seconds after the payment. Last read after 71 seconds." */
export function describeCreditTiming({ paidAt, firstSeenAt, readAt, isLate }: CreditTiming): string {
  const after = (time: string) => {
    const seconds = Math.max(0, Math.round((Date.parse(time) - Date.parse(paidAt)) / 1000));
    return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  };
  const seen = firstSeenAt ? `Seen ${after(firstSeenAt)} after the payment${isLate ? ", which is late" : ""}.` : "Never seen in full.";
  return `${seen} This amount was read ${after(readAt)} after the payment.`;
}

/** "29 Dec 2026, 06:00 UTC". Always UTC, so everyone reads the same time. */
export function formatRunTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Time not recorded";
  const formatted = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date);
  return `${formatted} UTC`;
}
