import { expect, it } from "vitest";
import { defaultCase, groupCases, type Case } from "./cases.ts";
import type { ScenarioStatus } from "./run-state.ts";

const make = (id: string, status: ScenarioStatus): Case => ({ info: { id, title: id, why: "" }, started: true, txHashes: [], result: null, status });
const ids = (cases: Case[]) => groupCases(cases).map(({ label, cases: found }) => [label, found.map(({ info }) => info.id)]);

it("puts mismatches first and keeps unavailable and skipped apart", () => {
  const cases = [make("a", "pass"), make("b", "skipped"), make("c", "error"), make("d", "fail")];
  expect(ids(cases)).toEqual([["Mismatches", ["d"]], ["Unavailable", ["c"]], ["Passed", ["a"]], ["Skipped", ["b"]]]);
  expect(defaultCase(cases)?.info.id).toBe("d");
});

it("never reorders rows while a drill is running, and follows the running case", () => {
  const cases = [make("a", "pass"), make("b", "running"), make("c", "waiting"), make("d", "fail")];
  expect(ids(cases)).toEqual([["Cases", ["a", "b", "c", "d"]]]);
  expect(defaultCase(cases)?.info.id).toBe("b");
});

it("has nothing to show for an empty run", () => {
  expect(groupCases([])).toEqual([]);
  expect(defaultCase([])).toBeUndefined();
});

it("doesn't call a case skipped when the drill never got to it", () => {
  expect(ids([make("a", "skipped"), make("b", "not-run")])).toEqual([["Skipped", ["a"]], ["Not run", ["b"]]]);
});
