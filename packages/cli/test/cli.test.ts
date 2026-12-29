import type { DrillReport, ScenarioResult, Verdict } from "@paydrill/shared";
import { expect, test } from "vitest";
import { readArgs } from "../src/args.ts";
import { exitCodeFor, formatReport } from "../src/report.ts";

const reportWith = (...verdicts: Verdict[]): DrillReport => ({
  runId: "run",
  targetUrl: "http://shop.test/",
  network: "testnet",
  startedAt: "",
  finishedAt: "",
  results: verdicts.map(
    (verdict): ScenarioResult => ({
      id: verdict,
      title: `Scenario ${verdict}`,
      why: "Money goes missing.",
      verdict,
      credits: [],
      detail: "What happened.",
      txHashes: ["abc123"],
      durationMs: 1200,
    }),
  ),
});

test("exits non-zero unless something passed and nothing went wrong", () => {
  expect(exitCodeFor(reportWith("pass", "skipped"))).toBe(0);
  expect(exitCodeFor(reportWith("pass", "fail"))).toBe(1);
  expect(exitCodeFor(reportWith("pass", "error"))).toBe(1);
  expect(exitCodeFor(reportWith("skipped"))).toBe(1);
});

test("the report shows verdicts, reasons and transaction links", () => {
  const text = formatReport(reportWith("pass", "fail", "skipped"), (_, label) => label);
  expect(text).toContain("FAIL  Scenario fail");
  expect(text.match(/Why it matters/g)).toHaveLength(1);
  expect(text).toContain("https://stellar.expert/explorer/testnet/tx/abc123");
  expect(text).toContain("1 passed, 1 failed, 1 skipped");
});

test("reads arguments, with or without pnpm's separator", () => {
  expect(readArgs(["--", "--target", "http://a", "--json"])).toEqual({
    help: false,
    json: true,
    target: "http://a",
  });
  expect(() => readArgs([])).toThrow("--target is required");
  expect(() => readArgs(["--nope"])).toThrow();
});
