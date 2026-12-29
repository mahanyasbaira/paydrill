import { randomUUID } from "node:crypto";
import type { DrillEvent, DrillReport, ScenarioResult } from "@paydrill/shared";
import type { DrillOptions } from "./drill.ts";

const MAX_RUNS_KEPT = 50;
/** Drills share the payer accounts, so two at once break each other's payments. */
const MAX_ACTIVE_RUNS = 1;

export class TooManyRunsError extends Error {}

interface Run {
  report: DrillReport;
  events: DrillEvent[];
  listeners: Set<(event: DrillEvent) => void>;
  active: boolean;
}

export type StartDrill = (
  options: Required<Pick<DrillOptions, "targetUrl" | "runId" | "onEvent">>,
) => Promise<DrillReport>;

/** Keeps recent runs in memory. */
export class RunStore {
  private readonly runs = new Map<string, Run>();

  constructor(private readonly startDrill: StartDrill) {}

  start(targetUrl: string): string {
    if ([...this.runs.values()].filter((run) => run.active).length >= MAX_ACTIVE_RUNS) {
      throw new TooManyRunsError(
        "Another drill is already running. Wait for it to finish, then start this one.",
      );
    }
    const runId = randomUUID();
    const run: Run = {
      report: {
        runId,
        targetUrl,
        network: "testnet",
        startedAt: new Date().toISOString(),
        finishedAt: null,
        results: [],
      },
      events: [],
      listeners: new Set(),
      active: true,
    };
    this.runs.set(runId, run);
    this.forgetOldRuns();
    // A drill that cannot start reports it as a run-failed event.
    this.startDrill({ targetUrl, runId, onEvent: (event) => this.record(run, event) }).catch(
      () => undefined,
    );
    return runId;
  }

  report(runId: string): DrillReport | undefined {
    return this.runs.get(runId)?.report;
  }

  /** Replays past events, then passes on new ones. Returns undefined for an unknown run. */
  subscribe(runId: string, listener: (event: DrillEvent) => void): (() => void) | undefined {
    const run = this.runs.get(runId);
    if (!run) return undefined;
    run.events.forEach(listener);
    if (run.active) run.listeners.add(listener);
    return () => run.listeners.delete(listener);
  }

  private record(run: Run, event: DrillEvent): void {
    run.events.push(event);
    if (event.type === "scenario-finished") {
      run.report = { ...run.report, results: withResult(run.report.results, event.result) };
    } else if (event.type === "run-finished") {
      run.report = event.report;
    } else if (event.type === "run-failed") {
      run.report = { ...run.report, finishedAt: new Date().toISOString() };
    }
    if (isLast(event)) run.active = false;
    for (const listener of run.listeners) listener(event);
    if (!run.active) run.listeners.clear();
  }

  private forgetOldRuns(): void {
    for (const [runId, run] of this.runs) {
      if (this.runs.size <= MAX_RUNS_KEPT) return;
      if (!run.active) this.runs.delete(runId);
    }
  }
}

/** A case can be sent twice, first as a provisional result. The newest one counts. */
function withResult(results: ScenarioResult[], result: ScenarioResult): ScenarioResult[] {
  return results.some(({ id }) => id === result.id)
    ? results.map((known) => (known.id === result.id ? result : known))
    : [...results, result];
}

export const isLast = (event: DrillEvent) =>
  event.type === "run-finished" || event.type === "run-failed";
