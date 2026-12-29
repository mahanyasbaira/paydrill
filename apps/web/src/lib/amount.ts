/** Returns null for anything that is not a whole number of stroops, so callers never show a guess. */
export function parseStroops(value: string): bigint | null {
  return /^-?\d+$/.test(value) ? BigInt(value) : null;
}

export function groupDigits(value: bigint): string {
  return value.toString().replace(/\B(?=(\d{3})+$)/g, ",");
}

/** "12345678901" -> "12,345,678,901". Whole stroops, like the report itself, so figures can be checked against the file. */
export function formatStroopCount(value: string): string {
  const stroops = parseStroops(value);
  return stroops === null ? value : groupDigits(stroops);
}

export type CreditComparison =
  | { kind: "match" }
  | { kind: "short" | "over"; byStroops: bigint }
  | { kind: "unreadable" };

export function compareCredit(expected: string, observed: string): CreditComparison {
  const expectedStroops = parseStroops(expected);
  const observedStroops = parseStroops(observed);
  if (expectedStroops === null || observedStroops === null) return { kind: "unreadable" };

  const difference = observedStroops - expectedStroops;
  if (difference === 0n) return { kind: "match" };
  return difference < 0n
    ? { kind: "short", byStroops: -difference }
    : { kind: "over", byStroops: difference };
}

export function formatStroops(stroops: bigint): string {
  return `${groupDigits(stroops)} ${stroops === 1n ? "stroop" : "stroops"}`;
}

/** "13,372,997 stroops short", "None", or a plain note when an amount can't be read. */
export function describeDifference(expected: string, observed: string): string {
  const comparison = compareCredit(expected, observed);
  if (comparison.kind === "match") return "None";
  if (comparison.kind === "unreadable") return "Not a whole number of stroops";
  return `${formatStroops(comparison.byStroops)} ${comparison.kind}`;
}

/** Splits the observed amount where it stops agreeing with the expected one, so the wrong digits can be marked. */
export function splitAtMismatch(expected: string, observed: string): [same: string, different: string] {
  if (expected === observed) return [observed, ""];
  if (expected.length !== observed.length) return ["", observed];

  let index = 0;
  while (expected[index] === observed[index]) index += 1;
  return [observed.slice(0, index), observed.slice(index)];
}
