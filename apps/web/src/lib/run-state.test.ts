import type { DrillEvent, DrillReport, ScenarioInfo, ScenarioResult } from "@paydrill/shared";
import { describe, expect, it } from "vitest";
import {
  countVerdicts,
  initialRunState,
  parseDrillEvent,
  runReducer,
  scenarioStatus,
  type RunAction,
} from "./run-state.ts";

const first: ScenarioInfo = { id: "exact", title: "Exact payment", why: "basic case" };
const second: ScenarioInfo = { id: "dust", title: "One stroop", why: "rounding" };

const firstResult: ScenarioResult = {
  ...first,
  verdict: "pass",
  credits: [{ customerId: "a", expected: "9007199254740993", observed: "9007199254740993" }],
  detail: "credited",
  txHashes: ["tx-1"],
  durationMs: 10,
};
const secondResult: ScenarioResult = { ...second, verdict: "fail", credits: [], detail: "lost", txHashes: ["tx-2"], durationMs: 5 };

const report = (overrides: Partial<DrillReport> = {}): DrillReport => ({
  runId: "run-1",
  targetUrl: "http://target",
  network: "testnet",
  startedAt: "2026-12-28T10:00:00Z",
  finishedAt: "2026-12-28T10:01:00Z",
  results: [firstResult, secondResult],
  ...overrides,
});

const history: DrillEvent[] = [
  { type: "run-started", runId: "run-1", scenarios: [first, second] },
  { type: "scenario-started", scenarioId: "exact" },
  { type: "payment-sent", scenarioId: "exact", txHash: "tx-1" },
  { type: "scenario-finished", result: firstResult },
  { type: "scenario-started", scenarioId: "dust" },
  { type: "payment-sent", scenarioId: "dust", txHash: "tx-2" },
];

const play = (actions: RunAction[], from = initialRunState) => actions.reduce(runReducer, from);
const statuses = (state = initialRunState) => state.scenarios.map((s) => scenarioStatus(s, state.phase));

describe("runReducer", () => {
  it("follows a run from start to finish", () => {
    expect(statuses(play(history.slice(0, 1)))).toEqual(["waiting", "waiting"]);
    expect(statuses(play(history))).toEqual(["pass", "running"]);

    const done = play([...history, { type: "scenario-finished", result: secondResult }, { type: "run-finished", report: report() }]);
    expect(done.phase).toBe("finished");
    expect(done.targetUrl).toBe("http://target");
    expect(countVerdicts(done.scenarios)).toEqual({ pass: 1, fail: 1, error: 0, skipped: 0 });
  });

  it("gives the same state when the whole history is replayed", () => {
    const once = play(history);
    expect(play(history, once)).toEqual(once);
  });

  it("does not go back to running when a finished run is replayed", () => {
    const loaded = play([{ type: "report-loaded", report: report() }]);
    const replayed = play(history, loaded);
    expect(replayed.phase).toBe("finished");
    expect(statuses(replayed)).toEqual(["pass", "fail"]);
  });

  it("fills in the planned order around results loaded first", () => {
    const loaded = play([{ type: "report-loaded", report: report({ finishedAt: null, results: [secondResult] }) }]);
    expect(loaded.phase).toBe("running");
    const state = play(history.slice(0, 1), loaded);
    expect(state.scenarios.map((s) => s.info.id)).toEqual(["exact", "dust"]);
    expect(statuses(state)).toEqual(["waiting", "fail"]);
  });

  it("keeps a failure when a report loads after it, and marks unfinished work", () => {
    const failed = play([...history, { type: "run-failed", message: "friendbot is down" }, { type: "report-loaded", report: report({ results: [firstResult] }) }]);
    expect(failed.phase).toBe("failed");
    expect(failed.failure).toBe("friendbot is down");
    expect(statuses(failed)).toEqual(["pass", "not-finished"]);
  });

  it("shows a replayed failure even if the saved report looks finished", () => {
    const state = play([{ type: "report-loaded", report: report({ results: [] }) }, ...history.slice(0, 1), { type: "run-failed", message: "stopped" }]);
    expect(state.phase).toBe("failed");
    expect(statuses(state)).toEqual(["not-run", "not-run"]);
  });

  it("keeps two different hashes, drops repeats, and ignores unknown scenarios", () => {
    const state = play([
      ...history,
      { type: "payment-sent", scenarioId: "dust", txHash: "tx-3" },
      { type: "payment-sent", scenarioId: "dust", txHash: "tx-3" },
      { type: "payment-sent", scenarioId: "nope", txHash: "tx-4" },
    ]);
    expect(state.scenarios.map((s) => s.txHashes)).toEqual([["tx-1"], ["tx-2", "tx-3"]]);
  });

  it("lets the last read change an early result, and never the other way round", () => {
    const early: DrillEvent = { type: "scenario-finished", result: firstResult, provisional: true };
    const final: DrillEvent = { type: "scenario-finished", result: { ...firstResult, verdict: "fail" } };
    const during = play([...history.slice(0, 3), early]);
    expect(statuses(during)).toEqual(["pass", "waiting"]);
    expect(during.scenarios[0]!.isProvisional).toBe(true);
    const after = play([final], during);
    expect(statuses(after)).toEqual(["fail", "waiting"]);
    expect(after.scenarios[0]!.isProvisional).toBeUndefined();
    expect(statuses(play([early], after))).toEqual(["fail", "waiting"]);
  });

  it("does not mutate the state it was given", () => {
    const before = play(history);
    const copy = structuredClone(before);
    runReducer(before, { type: "scenario-finished", result: secondResult });
    expect(before).toEqual(copy);
  });
});

describe("parseDrillEvent", () => {
  it("reads a known event and rejects everything else", () => {
    expect(parseDrillEvent(JSON.stringify(history[1]))).toEqual(history[1]);
    for (const bad of ["", "{", "null", "[]", '{"type":"later-version"}', '{"type":7}']) {
      expect(parseDrillEvent(bad)).toBeNull();
    }
  });
});
