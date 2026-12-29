import { expect, test } from "vitest";
// @ts-expect-error: a plain script, so anyone can run it without installing anything
import { checkAgainstLedger, checkPair, checkReport, FILES, readEvidence, readTransaction } from "../../../../docs/check-evidence.mjs";

type Report = ReturnType<typeof JSON.parse>;
const careful = (): Report => readEvidence(FILES["Careful Shop"]);
const naive = (): Report => readEvidence(FILES["Naive Shop"]);
const find = (report: Report, id: string) => report.results.find((result: { id: string }) => result.id === id);
const problemsIn = (report: Report): string[] => checkReport("report", report).problems;

test("the saved reports agree with themselves and each other", () => {
  for (const file of Object.values(FILES)) expect(problemsIn(readEvidence(file))).toEqual([]);
  expect(checkPair(careful(), naive())).toEqual([]);
});

test("what an old report never recorded is listed, not filled in or called wrong", () => {
  const { problems, gaps } = checkReport("MuxLedger", readEvidence(FILES.MuxLedger));
  expect(problems).toEqual([]);
  expect(gaps).toHaveLength(5);
});

const tampering: [string, (report: Report) => void][] = [
  ["a mismatch turned into a pass", (report) => (find(report, "issuer-payment").verdict = "pass")],
  ["a credit that doesn't fit its pass", (report) => (find(report, "w-address").credits[0].observed = "1")],
  ["a missing case", (report) => report.results.pop()],
  ["a made-up hash", (report) => (find(report, "one-stroop").txHashes[0] = "not-a-hash")],
  ["a hash used twice", (report) => (find(report, "one-stroop").txHashes = find(report, "w-address").txHashes)],
  ["a ledger number for another payment", (report) => (find(report, "one-stroop").ledgers = find(report, "w-address").ledgers)],
  ["another network", (report) => (report.network = "public")],
  ["uncommitted engine changes", (report) => (report.metadata.engineCommit += "-dirty")],
  ["a skipped case that has payments", (report) => (find(report, "m-address").verdict = "skipped")],
];
test.each(tampering)("notices %s", (_, tamper) => {
  const report = naive();
  tamper(report);
  expect(problemsIn(report)).not.toEqual([]);
});

test("notices two shops that weren't paid the same way", () => {
  for (const change of [
    (report: Report) => (report.metadata.amountSeed = "another"),
    (report: Report) => (report.metadata.engineCommit = "0000000"),
    (report: Report) => (find(report, "w-address").credits[0].expected = "5"),
    (report: Report) => (report.results = careful().results),
  ]) {
    const report = naive();
    change(report);
    expect(checkPair(careful(), report)).not.toEqual([]);
  }
});

/** A ledger that agrees with one case of the report. */
function ledgerFor(id: string) {
  const report = naive();
  report.results = [find(report, id)];
  const [result] = report.results;
  const [code, issuer] = report.metadata.asset.split(":");
  const hash = result.txHashes[0];
  const operations = [{ asset_balance_changes: [{ amount: "1.9430938", asset_code: code, asset_issuer: issuer }] }];
  const transaction = { ledger: result.ledgers[hash], successful: true, created_at: report.startedAt };
  return { report, hash, operations, transaction };
}
const lookUp = ({ report, hash, operations, transaction }: ReturnType<typeof ledgerFor>, changes = {}, moved = operations) =>
  checkAgainstLedger("report", report, new Map([[hash, readTransaction({ ...transaction, ...changes }, moved)]]));

test("a payment has to be on the ledger with its amount, asset, ledger number, outcome and time", () => {
  const known = ledgerFor("issuer-payment");
  const change = (field: object) => [{ asset_balance_changes: [{ ...known.operations[0]!.asset_balance_changes[0]!, ...field }] }];
  expect(lookUp(known).problems).toEqual([]);
  expect(lookUp(known, { ledger: 1 }).problems).toHaveLength(1);
  expect(lookUp(known, { successful: false }).problems).toHaveLength(2);
  expect(lookUp(known, { created_at: "2020-01-01T00:00:00Z" }).problems).toHaveLength(1);
  expect(lookUp(known, {}, change({ amount: "1.9430939" })).problems).toHaveLength(1);
  expect(lookUp(known, {}, change({ asset_issuer: "GSOMEONEELSE" })).problems).toHaveLength(1);
});

test("a transaction nobody could look up is missing, not wrong and not fine", () => {
  const { report, hash } = ledgerFor("issuer-payment");
  const { problems, missing } = checkAgainstLedger("report", report, new Map([[hash, null]]));
  expect(problems).toEqual([]);
  expect(missing).toHaveLength(1);
});
