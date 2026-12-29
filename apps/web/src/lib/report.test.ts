import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { developerCheck } from "./developer-checks.ts";
import { explorerUrl } from "./explorer.ts";
import { assetCode, describeCreditTiming, describeLastRead, describeTiming, formatRunTime, readReport } from "./report.ts";
import { countVerdicts, summarizeVerdicts } from "./run-state.ts";

const evidenceFolder = new URL("../../../../docs/evidence/", import.meta.url);
const evidence = readdirSync(evidenceFolder)
  .filter((name) => name.endsWith(".json"))
  .map((name) => ({ name, json: JSON.parse(readFileSync(new URL(name, evidenceFolder), "utf8")) as unknown }));

describe("saved evidence", () => {
  it.each(evidence)("$name reads completely, old or new", ({ json }) => {
    const report = readReport(json);
    expect(report.results.length).toBeGreaterThanOrEqual(12);
    expect(report.results).toEqual((json as { results: unknown }).results);
    expect(formatRunTime(report.startedAt)).toMatch(/2026, \d\d:\d\d UTC$/);
    for (const { id, txHashes } of report.results) {
      expect(developerCheck(id), id).not.toBeNull();
      expect(txHashes.every((hash) => explorerUrl(hash) !== null)).toBe(true);
    }
  });
});

describe("readReport", () => {
  const result = { id: "w-address", verdict: "pass", credits: [{ customerId: "a", expected: "5", observed: "5" }] };

  it("leaves missing metadata missing", () => {
    const report = readReport({ results: [result] });
    expect(report.metadata).toEqual({ asset: null, engineCommit: null });
    expect(report.finishedAt).toBeNull();
    expect(formatRunTime(report.startedAt)).toBe("Time not recorded");
  });

  it("says how long a run waited only when the report does", () => {
    const observation = { creditDeadlineMs: 300_000, settleMs: 10_000 };
    expect(describeTiming(readReport({ results: [], metadata: { observation } }))).toContain("up to 300 seconds");
    for (const metadata of [undefined, {}, { observation: { creditDeadlineMs: "45", settleMs: 10_000 } }]) {
      expect(describeTiming(readReport({ results: [], metadata }))).toBe("This report doesn't record how long the run waited for a credit.");
    }
  });

  it("names the asset only when the report does", () => {
    expect(assetCode(readReport({ results: [], metadata: { asset: "DRILL:GABC" } }))).toBe("DRILL");
    expect(assetCode(readReport({ results: [] }))).toBeNull();
  });

  it("reads metadata when a newer engine wrote it", () => {
    const report = readReport({ results: [], metadata: { asset: "DRILL:GABC", engineCommit: "839ef81" } });
    expect(report.metadata).toEqual({ asset: "DRILL:GABC", engineCommit: "839ef81" });
  });

  it("shows a verdict it doesn't know as unavailable, never as a pass or a mismatch", () => {
    const report = readReport({ results: [{ ...result, verdict: "partial" }, { ...result, verdict: undefined }] });
    expect(report.results.map(({ verdict }) => verdict)).toEqual(["error", "error"]);
  });

  it("drops credits it can't read instead of showing blanks", () => {
    const report = readReport({ results: [{ ...result, credits: [{ customerId: "a", expected: 5 }, null] }] });
    expect(report.results[0]?.credits).toEqual([]);
  });

  it("drops a withdrawal it can't read instead of guessing a balance", () => {
    const withdrawal = { outcome: "paid", reason: null, requested: "5", vaultBefore: "5", vaultAfter: "0", txHash: null };
    const read = (value: unknown) => readReport({ results: [{ ...result, withdrawal: value }] }).results[0]?.withdrawal;
    expect(read(withdrawal)).toEqual(withdrawal);
    expect(read({ ...withdrawal, vaultAfter: 0 })).toBeUndefined();
    expect(read({ ...withdrawal, outcome: "stolen" })).toBeUndefined();
  });

  it.each([null, [], "x", {}, { results: {} }])("rejects %j", (value) => {
    expect(() => readReport(value)).toThrow("isn't a Paydrill report");
  });
});

describe("summarizeVerdicts", () => {
  it("keeps unavailable and skipped apart from mismatches", () => {
    const verdicts = ["pass", "fail", "error", "skipped", "skipped"].map((verdict) => ({ verdict }));
    const counts = countVerdicts(readReport({ results: verdicts }).results.map((result) => ({ result })));
    expect(summarizeVerdicts(counts)).toBe("1 passed, 1 mismatch, 1 unavailable, 2 skipped");
  });
});

describe("the last read", () => {
  const timing = {
    paidAt: "2026-12-30T01:00:00.000Z",
    firstSeenAt: "2026-12-30T01:00:06.000Z",
    readAt: "2026-12-30T01:01:11.000Z",
    isLastRead: true,
    isLate: false,
  };
  const result = { id: "one", verdict: "pass", timing };

  it("is described only when the report has one", () => {
    expect(describeLastRead(readReport({ results: [] }))).toContain("can't rule out a late second credit");
    expect(describeLastRead(readReport({ results: [], metadata: { lastRead: null } }))).toContain("can't rule out");
    const lastRead = { at: timing.readAt, customers: 31 };
    expect(describeLastRead(readReport({ results: [], metadata: { lastRead } }))).toContain("all 31 customers again");
  });

  it("says when a credit was seen, late or never", () => {
    expect(describeCreditTiming(timing)).toBe("Seen 6 seconds after the payment. This amount was read 71 seconds after the payment.");
    expect(describeCreditTiming({ ...timing, firstSeenAt: timing.readAt, isLate: true })).toContain("which is late");
    expect(describeCreditTiming({ ...timing, firstSeenAt: null })).toContain("Never seen in full");
  });

  it("drops times that aren't times, and never invents them for an old report", () => {
    expect(readReport({ results: [result] }).results[0]!.timing).toEqual(timing);
    for (const bad of [undefined, {}, { ...timing, paidAt: "soon" }, { ...timing, isLate: "no" }]) {
      expect(readReport({ results: [{ ...result, timing: bad }] }).results[0]).not.toHaveProperty("timing");
    }
  });
});
