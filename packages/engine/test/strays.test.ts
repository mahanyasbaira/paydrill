import type { ScenarioResult } from "@paydrill/shared";
import { expect, test } from "vitest";
import { applyStrays, findStrays, type Trail } from "../src/strays.ts";

const trail = (scenarioId: string, changes: Partial<Trail>): Trail => ({
  scenarioId,
  unassigned: false,
  sent: "Sent money.",
  amounts: [],
  customers: new Map(),
  owed: new Map(),
  ...changes,
});
/** Sent 1003 to nobody, then 207 to its own customer. */
const noId = trail("no-id", {
  unassigned: true,
  amounts: [1003n, 207n],
  customers: new Map([["victim", 0n], ["control", 0n]]),
  owed: new Map([["victim", 0n], ["control", 207n]]),
});
const unknownId = trail("unknown-id", { unassigned: true, amounts: [5011n], owed: new Map([["other", 0n]]) });
const ann = (changes: Partial<Trail> = {}) =>
  trail("w-address", {
    amounts: [31n],
    customers: new Map([["ann", 0n]]),
    owed: new Map([["ann", 31n]]),
    ...changes,
  });
const strays = (annsBalance: bigint, annsTrail = ann()) =>
  findStrays([noId, unknownId, annsTrail], new Map([["victim", 0n], ["control", 207n], ["ann", annsBalance]]));

test.each<[string, bigint]>([
  ["exactly what they were owed, however late", 31n],
  ["nothing", 0n],
  ["their own payment twice", 62n],
])("%s is not a stray deposit", (_, balance) => {
  expect(strays(balance)).toEqual([]);
});

test("traces extra money to the scenario that sent it", () => {
  expect(strays(31n + 1003n)).toEqual([{ customerId: "ann", from: "no-id", amount: 1003n }]);
  expect(strays(31n + 1003n + 5011n).map(({ from }) => from)).toEqual(["no-id", "unknown-id"]);
});

test("traces it even when their own payment is missing", () => {
  expect(strays(1003n)).toEqual([{ customerId: "ann", from: "no-id", amount: 1003n }]);
});

test("traces money that landed before their first balance was read", () => {
  const early = ann({ customers: new Map([["ann", 1003n]]) });
  expect(strays(1003n + 31n, early)).toEqual([{ customerId: "ann", from: "no-id", amount: 1003n }]);
});

test("a starting balance the target gives everyone is not a stray deposit", () => {
  expect(strays(100n + 31n, ann({ customers: new Map([["ann", 100n]]) }))).toEqual([]);
});

test("extra money that matches no payment is reported without blaming a scenario", () => {
  expect(strays(31n + 8n)).toEqual([{ customerId: "ann", from: null, amount: 8n }]);
});

test("an unfinished scenario's customer is only judged on money traced elsewhere", () => {
  const unfinished = ann({ owed: new Map() });
  expect(strays(8n, unfinished)).toEqual([]);
  expect(strays(1003n, unfinished)).toHaveLength(1);
});

const result = (id: string, verdict: ScenarioResult["verdict"]): ScenarioResult => ({
  id,
  title: id,
  why: "",
  verdict,
  credits: [],
  detail: "Nobody was credited for it.",
  txHashes: [],
  durationMs: 1,
});
const verdictsWhenAnnHas = (balance: bigint, first: ScenarioResult["verdict"] = "pass") =>
  applyStrays(
    [result("no-id", first), result("unknown-id", first), result("w-address", "pass")],
    [noId, unknownId, ann()],
    new Map([["victim", 0n], ["control", 207n], ["ann", balance]]),
  );

test("only the scenario whose money went astray becomes a mismatch, and it names the customer", () => {
  const [mismatch, untouched, ownScenario] = verdictsWhenAnnHas(31n + 1003n);
  expect(mismatch!.verdict).toBe("fail");
  expect(mismatch!.detail).toContain("ann was credited 1003 stroops");
  expect(mismatch!.detail).not.toContain("Nobody was credited");
  expect([untouched!.verdict, ownScenario!.verdict]).toEqual(["pass", "pass"]);
});

test("money nobody can trace makes the unassigned scenarios unavailable, not a mismatch", () => {
  const results = verdictsWhenAnnHas(31n + 8n);
  expect(results.map(({ verdict }) => verdict)).toEqual(["error", "error", "pass"]);
  expect(results[0]!.detail).toContain("ann has 8 stroops more than they were owed");
});

test("a skipped scenario stays skipped", () => {
  expect(verdictsWhenAnnHas(31n + 8n, "skipped")[0]!.verdict).toBe("skipped");
});
