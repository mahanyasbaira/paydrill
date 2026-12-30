import type { DrillEvent, DrillReport, ScenarioInfo, ScenarioResult, Verdict } from "@paydrill/shared";

export interface ScenarioProgress {
  info: ScenarioInfo;
  started: boolean;
  txHashes: string[];
  result: ScenarioResult | null;
  /** The engine will send this case again after its last read, and the verdict can change. */
  isProvisional?: boolean;
}

export interface RunState {
  phase: "loading" | "running" | "finished" | "failed";
  targetUrl: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  scenarios: ScenarioProgress[];
  failure: string | null;
}

export type RunAction = DrillEvent | { type: "report-loaded"; report: DrillReport };

export const initialRunState: RunState = {
  phase: "loading",
  targetUrl: null,
  startedAt: null,
  finishedAt: null,
  scenarios: [],
  failure: null,
};

/**
 * The engine replays every past event when the stream reconnects, so each case has to give the
 * same state when it is applied twice, and an old event must never undo a newer one.
 */
export function runReducer(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case "run-started":
      return {
        ...state,
        phase: state.phase === "loading" ? "running" : state.phase,
        scenarios: withPlannedOrder(state.scenarios, action.scenarios),
      };
    case "scenario-started":
      return updateScenario(state, action.scenarioId, (scenario) => ({ ...scenario, started: true }));
    case "payment-sent":
      return updateScenario(state, action.scenarioId, (scenario) => ({
        ...scenario,
        started: true,
        txHashes: union(scenario.txHashes, [action.txHash]),
      }));
    case "scenario-finished":
      return { ...state, scenarios: withResult(state.scenarios, action.result, action.provisional) };
    case "report-loaded":
    case "run-finished":
      return withReport(state, action.report, action.type === "run-finished");
    case "run-failed":
      return { ...state, phase: "failed", failure: action.message };
  }
}

function withReport(state: RunState, report: DrillReport, confirmedFinished: boolean): RunState {
  const isFinished = confirmedFinished || report.finishedAt !== null;
  // A report has no field for "the run failed", so a failure already seen on the stream stays.
  const settled = state.phase === "failed" || state.phase === "finished";
  return {
    ...state,
    phase: settled ? state.phase : isFinished ? "finished" : "running",
    targetUrl: report.targetUrl,
    startedAt: report.startedAt,
    finishedAt: report.finishedAt ?? state.finishedAt,
    scenarios: report.results.reduce((known, result) => withResult(known, result, !isFinished), state.scenarios),
  };
}

function withPlannedOrder(current: ScenarioProgress[], planned: ScenarioInfo[]): ScenarioProgress[] {
  const known = new Map(current.map((scenario) => [scenario.info.id, scenario]));
  const plannedIds = new Set(planned.map((info) => info.id));
  return [
    ...planned.map((info) => known.get(info.id) ?? { info, started: false, txHashes: [], result: null }),
    ...current.filter((scenario) => !plannedIds.has(scenario.info.id)),
  ];
}

function withResult(scenarios: ScenarioProgress[], result: ScenarioResult, isProvisional = false): ScenarioProgress[] {
  const { id, title, why } = result;
  const previous = scenarios.find((scenario) => scenario.info.id === id);
  // A replayed early result must not undo the final one.
  if (isProvisional && previous?.result && !previous.isProvisional) return scenarios;
  const next: ScenarioProgress = {
    info: { id, title, why },
    started: true,
    txHashes: union(previous?.txHashes ?? [], result.txHashes),
    result,
    ...(isProvisional && { isProvisional }),
  };
  return previous
    ? scenarios.map((scenario) => (scenario === previous ? next : scenario))
    : [...scenarios, next];
}

function updateScenario(
  state: RunState,
  id: string,
  update: (scenario: ScenarioProgress) => ScenarioProgress,
): RunState {
  return {
    ...state,
    scenarios: state.scenarios.map((scenario) => (scenario.info.id === id ? update(scenario) : scenario)),
  };
}

function union(current: string[], added: string[]): string[] {
  return [...new Set([...current, ...added])];
}

export type ScenarioStatus = Verdict | "waiting" | "running" | "not-finished" | "not-run";

export function scenarioStatus(scenario: ScenarioProgress, phase: RunState["phase"]): ScenarioStatus {
  if (scenario.result) return scenario.result.verdict;
  const isOver = phase === "finished" || phase === "failed";
  if (scenario.started) return isOver ? "not-finished" : "running";
  return isOver ? "not-run" : "waiting";
}

export function countVerdicts(scenarios: Pick<ScenarioProgress, "result">[]): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { pass: 0, fail: 0, error: 0, skipped: 0 };
  for (const { result } of scenarios) if (result) counts[result.verdict] += 1;
  return counts;
}

/** "10 passed, 5 mismatches". Unavailable and skipped only show up when there are any. */
export function summarizeVerdicts({ pass, fail, error, skipped }: Record<Verdict, number>): string {
  return [
    `${pass} passed`,
    `${fail} ${fail === 1 ? "mismatch" : "mismatches"}`,
    error > 0 && `${error} unavailable`,
    skipped > 0 && `${skipped} skipped`,
  ]
    .filter(Boolean)
    .join(", ");
}

const eventTypes = new Set<string>([
  "run-started",
  "scenario-started",
  "payment-sent",
  "scenario-finished",
  "run-finished",
  "run-failed",
] satisfies DrillEvent["type"][]);

/** Returns null for broken JSON and for event types this version doesn't know. */
export function parseDrillEvent(data: string): DrillEvent | null {
  try {
    const event = JSON.parse(data) as { type?: unknown } | null;
    return typeof event?.type === "string" && eventTypes.has(event.type) ? (event as DrillEvent) : null;
  } catch {
    return null;
  }
}
