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

test("suggests a stopped event watcher only when money was paid and nobody was credited", () => {
  const textFor = (...credits: [expected: string, observed: string][]) => {
    const report = reportWith("fail");
    report.results[0]!.credits = credits.map(([expected, observed]) => ({
      customerId: "ann",
      expected,
      observed,
    }));
    return formatReport(report, (_, label) => label);
  };
  const hint = "its event watcher may be down";
  expect(textFor(["5", "0"], ["0", "0"])).toContain(hint);
  expect(textFor(["5", "0"], ["5", "5"])).not.toContain(hint);
  expect(textFor(["0", "0"])).not.toContain(hint);
  expect(textFor()).not.toContain(hint);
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

test("runs only the cases asked for, and refuses one that doesn't exist", () => {
  const read = (...args: string[]) => readArgs(["--target", "http://a", ...args]).cases;
  expect(read()).toBeUndefined();
  expect(read("--case", "heist", "--case", "one-stroop")).toEqual(["heist", "one-stroop"]);
  expect(() => read("--case", "hiest")).toThrow('There is no case called "hiest"');
});

test("a run of some cases can't be mistaken for a full one", () => {
  const text = formatReport(reportWith("fail"), (_, label) => label);
  expect(text).toContain("Run only this case: --case fail");
  expect(text).toContain("0 passed, 1 failed. 15 other cases were not run");
});

test("a late pass still exits with 0, and the summary counts it", () => {
  const report = reportWith("pass", "skipped");
  report.results[0]!.timing = { paidAt: "", firstSeenAt: "", readAt: "", isLastRead: true, isLate: true };
  expect(exitCodeFor(report)).toBe(0);
  expect(formatReport(report, (_, label) => label)).toContain("1 passed (1 late), 0 failed");
});

test("reads a credit deadline in whole seconds, and refuses anything else", () => {
  const read = (seconds: string) => readArgs(["--target", "http://a", `--credit-deadline=${seconds}`]).creditDeadlineMs;
  expect(read("300")).toBe(300_000);
  for (const bad of ["0", "-5", "1.5", "soon", "", "99999"]) {
    expect(() => read(bad)).toThrow("--credit-deadline must be a whole number");
  }
});
