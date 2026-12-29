import type { ScenarioProgress, ScenarioStatus } from "./run-state.ts";
import { scenarioStatus, type RunState } from "./run-state.ts";

export interface Case extends ScenarioProgress {
  status: ScenarioStatus;
}

export interface CaseGroup {
  label: string;
  cases: Case[];
}

const GROUPS: [label: string, statuses: ScenarioStatus[]][] = [
  ["Mismatches", ["fail"]],
  ["Unavailable", ["error", "not-finished"]],
  ["Passed", ["pass"]],
  ["Skipped", ["skipped"]],
  ["Not run", ["not-run"]],
];

export const casesOf = (run: RunState): Case[] =>
  run.scenarios.map((scenario) => ({ ...scenario, status: scenarioStatus(scenario, run.phase) }));

/** Problems first once everything is in. During a run the order stays put, so rows never jump. */
export function groupCases(cases: Case[]): CaseGroup[] {
  if (cases.some(({ status }) => status === "running" || status === "waiting")) return [{ label: "Cases", cases }];
  return GROUPS.map(([label, statuses]) => ({ label, cases: cases.filter(({ status }) => statuses.includes(status)) })).filter(
    (group) => group.cases.length > 0,
  );
}

/** What to show before anyone has picked a case. */
export const defaultCase = (cases: Case[]): Case | undefined =>
  cases.find(({ status }) => status === "running") ?? groupCases(cases)[0]?.cases[0];
