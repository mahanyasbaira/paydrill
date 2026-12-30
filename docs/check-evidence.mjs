// Checks the saved reports in docs/evidence. Node 22.12+, no packages, no keys.
//
//   node docs/check-evidence.mjs            what the files say, against each other
//   node docs/check-evidence.mjs --ledger   also looks up every transaction on Stellar testnet
//
// Exits with 0 when nothing is wrong, 1 when something is, and 2 when a transaction couldn't be looked up.
// It can't confirm what a shop credited. That number is the shop's own answer and isn't on the ledger.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HORIZON = "https://horizon-testnet.stellar.org";
export const CASES = [
  "w-address", "large-id", "two-customers-one-transaction", "m-address", "g-address-memo", "no-id", "unknown-id", "lookalike-token",
  "wrong-issuer", "failed-transaction", "identical-payments", "one-stroop", "contract-call-to-memo-address", "path-payment",
  "issuer-payment", "heist",
];
/** In these, the forged transactions must not move any tokens. The last payment of each case is a normal one. */
const FORGED = { "lookalike-token": (hashes) => hashes.slice(0, -1), heist: (hashes) => hashes.slice(0, 1) };

/** Problems make the check fail. Gaps are facts the report never recorded, so nobody can check them. */
export function checkReport(name, report) {
  const problems = [];
  const gaps = [];
  const wrong = (text) => problems.push(`${name}: ${text}`);
  const { results, metadata } = report;

  if (report.network !== "testnet") wrong(`the network is ${report.network}.`);
  const ids = results.map(({ id }) => id);
  if (JSON.stringify(ids) !== JSON.stringify(CASES)) wrong(`the cases aren't the 16 we know, in order: ${ids.join(", ")}`);
  if (!(Date.parse(report.startedAt) < Date.parse(report.finishedAt))) wrong("the run has no valid start and end.");
  for (const [field, value] of Object.entries({
    asset: metadata?.asset,
    "engine commit": metadata?.engineCommit,
    "amount seed": metadata?.amountSeed,
    "observation times": metadata?.observation,
  })) if (!value) gaps.push(`${name}: ${field}, not recorded.`);
  if (metadata?.engineCommit?.endsWith("-dirty")) wrong("it came from an engine with uncommitted changes.");

  const hashes = results.flatMap(({ txHashes }) => txHashes);
  if (new Set(hashes).size !== hashes.length) wrong("a transaction is listed twice.");
  for (const result of results) checkResult(result, wrong);
  if (results.some(({ txHashes, ledgers }) => txHashes.length > 0 && !ledgers)) gaps.push(`${name}: ledger numbers, not recorded.`);
  return { problems, gaps };
}

function checkResult({ id, verdict, credits, txHashes, ledgers, withdrawal }, wrong) {
  if (!txHashes.every((hash) => /^[0-9a-f]{64}$/.test(hash))) wrong(`${id} has something that isn't a transaction hash.`);
  if (verdict === "skipped") {
    if (credits.length || txHashes.length) wrong(`${id} was skipped but has payments.`);
    return;
  }
  if (credits.length === 0 || txHashes.length === 0) return wrong(`${id} has no payments to show for its verdict.`);
  if (!credits.every(({ expected, observed }) => /^\d+$/.test(expected) && /^\d+$/.test(observed))) return wrong(`${id} has an amount that isn't whole stroops.`);

  const isShort = withdrawal ? BigInt(withdrawal.vaultAfter) < BigInt(withdrawal.vaultBefore) : false;
  const isOff = credits.some(({ expected, observed }) => expected !== observed);
  const deserved = isOff || isShort ? "fail" : "pass";
  if (verdict !== deserved) wrong(`${id} says "${verdict}", but its own numbers say "${deserved}".`);

  if (withdrawal?.txHash && !txHashes.includes(withdrawal.txHash)) wrong(`${id} doesn't list its payout.`);
  // The payout is the shop's transaction, so the drill never recorded its ledger.
  const sent = txHashes.filter((hash) => hash !== withdrawal?.txHash);
  if (ledgers && !(sent.every((hash) => Number.isInteger(ledgers[hash])) && Object.keys(ledgers).every((hash) => sent.includes(hash)))) {
    wrong(`${id}: the ledger numbers don't belong to its payments.`);
  }
}

/** Two shops can only be compared if they were paid the same, by the same engine, in the same way. */
export function checkPair(careful, naive) {
  const problems = [];
  const same = (what, read) => {
    if (JSON.stringify(read(careful)) !== JSON.stringify(read(naive)) || read(careful) === undefined) problems.push(`The two shops don't have the same ${what}.`);
  };
  same("asset", ({ metadata }) => metadata?.asset);
  same("engine commit", ({ metadata }) => metadata?.engineCommit);
  same("amount seed", ({ metadata }) => metadata?.amountSeed);
  same("observation times", ({ metadata }) => metadata?.observation);
  same("amounts", ({ results }) => results.map(({ id, credits }) => [id, credits.map(({ expected }) => expected)]));
  const seen = new Set(careful.results.flatMap(({ txHashes }) => txHashes));
  if (naive.results.some(({ txHashes }) => txHashes.some((hash) => seen.has(hash)))) problems.push("The two shops share a transaction.");
  return problems;
}

const toStroops = (amount) => BigInt(amount.replace(/^(\d+)\.(\d{7})$/, "$1$2"));

/** What one transaction did, from Horizon's answers. */
export function readTransaction(transaction, operations) {
  return {
    ledger: transaction.ledger,
    successful: transaction.successful,
    closedAt: transaction.created_at,
    moved: transaction.successful
      ? operations.flatMap((operation) =>
          (operation.asset_balance_changes ?? (operation.amount ? [operation] : [])).map(({ amount, asset_code, asset_issuer }) => ({
            stroops: toStroops(amount),
            asset: `${asset_code}:${asset_issuer}`,
          })),
        )
      : [],
  };
}

/** Compares a report with what the ledger says. `ledger` maps each hash to readTransaction's answer, or null. */
export function checkAgainstLedger(name, report, ledger) {
  const problems = [];
  const missing = [];
  const wrong = (text) => problems.push(`${name}: ${text}`);
  const asset = report.metadata?.asset;
  for (const { id, txHashes, ledgers, credits, withdrawal } of report.results) {
    const found = txHashes.map((hash) => ledger.get(hash));
    if (found.some((transaction) => !transaction)) {
      missing.push(`${name}: ${id} has a transaction we couldn't look up.`);
      continue;
    }
    txHashes.forEach((hash, index) => {
      const { ledger: number, successful, closedAt } = found[index];
      if (ledgers?.[hash] !== undefined && ledgers[hash] !== number) wrong(`${id}: ${hash.slice(0, 8)} is in ledger ${number}, not ${ledgers[hash]}.`);
      const shouldFail = id === "failed-transaction" && index < txHashes.length - 1;
      if (successful === shouldFail) wrong(`${id}: ${hash.slice(0, 8)} ${successful ? "succeeded" : "failed"}, and it shouldn't have.`);
      // A ledger's time can be a few seconds away from this computer's clock.
      const at = Date.parse(closedAt);
      if (at < Date.parse(report.startedAt) - 10_000 || at > Date.parse(report.finishedAt) + 10_000) wrong(`${id}: ${hash.slice(0, 8)} is from outside this run.`);
    });
    for (const hash of FORGED[id]?.(txHashes) ?? []) {
      if (ledger.get(hash).moved.length > 0) wrong(`${id}: the forged ${hash.slice(0, 8)} moved real tokens.`);
    }
    const paid = found.flatMap(({ moved }) => moved).filter((move) => !asset || move.asset === asset);
    const total = paid.reduce((sum, { stroops }) => sum + stroops, 0n);
    for (const expected of credits.map((credit) => BigInt(credit.expected)).filter((amount) => amount > 0n)) {
      if (total !== expected && !paid.some(({ stroops }) => stroops === expected)) wrong(`${id}: no payment of ${expected} stroops is on the ledger.`);
    }
    if (withdrawal?.txHash) {
      const payout = ledger.get(withdrawal.txHash).moved.reduce((sum, { stroops }) => sum + stroops, 0n);
      const lost = BigInt(withdrawal.vaultBefore) - BigInt(withdrawal.vaultAfter);
      if (payout !== lost) wrong(`${id}: the payout was ${payout} stroops, but the vault lost ${lost}.`);
    }
  }
  return { problems, gaps: missing, missing };
}

async function getJson(path) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const response = await fetch(HORIZON + path, { signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (response?.ok) return response.json();
    if (response?.status === 404) return null;
    await new Promise((done) => setTimeout(done, 1000 * 2 ** attempt));
  }
  return null;
}

async function lookUp(hashes) {
  const found = new Map();
  const queue = [...hashes];
  const lane = async () => {
    for (let hash = queue.shift(); hash; hash = queue.shift()) {
      const [transaction, operations] = await Promise.all([
        getJson(`/transactions/${hash}`),
        getJson(`/transactions/${hash}/operations?include_failed=true&limit=200`),
      ]);
      found.set(hash, transaction && operations ? readTransaction(transaction, operations._embedded.records) : null);
    }
  };
  await Promise.all(Array.from({ length: 6 }, lane));
  return found;
}

export const FILES = {
  "Careful Shop": "careful-shop-matched.json",
  "Naive Shop": "naive-shop-matched.json",
  MuxLedger: "muxledger-8cda63f.json",
  "Careful Shop, last read": "careful-shop-last-read.json",
  "Naive Shop, last read": "naive-shop-last-read.json",
};
export const readEvidence = (file) => JSON.parse(readFileSync(new URL(`evidence/${file}`, import.meta.url), "utf8"));

async function main() {
  const reports = Object.entries(FILES).map(([name, file]) => [name, readEvidence(file)]);
  const checks = reports.map(([name, report]) => checkReport(name, report));
  const byName = Object.fromEntries(reports);
  for (const run of ["", ", last read"]) {
    checks.push({ problems: checkPair(byName[`Careful Shop${run}`], byName[`Naive Shop${run}`]), gaps: [] });
  }
  if (process.argv.includes("--ledger")) {
    const hashes = reports.flatMap(([, { results }]) => results.flatMap(({ txHashes }) => txHashes));
    const ledger = await lookUp(hashes);
    process.stdout.write(`Found ${[...ledger.values()].filter(Boolean).length} of ${hashes.length} transactions on Stellar testnet.\n`);
    checks.push(...reports.map(([name, report]) => checkAgainstLedger(name, report, ledger)));
  }
  const problems = checks.flatMap((check) => check.problems);
  const gaps = checks.flatMap((check) => check.gaps);
  for (const gap of gaps) process.stdout.write(`Not checked. ${gap}\n`);
  for (const problem of problems) process.stderr.write(`Wrong. ${problem}\n`);
  process.stdout.write("Not checked. What each shop credited is its own answer, and it isn't on the ledger.\n");
  if (problems.length > 0) process.exitCode = 1;
  else if (checks.some(({ missing }) => missing?.length > 0)) {
    process.stdout.write("Some transactions couldn't be looked up, so this isn't a full check. Try again later.\n");
    process.exitCode = 2;
  } else process.stdout.write("Everything that could be checked is consistent.\n");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
