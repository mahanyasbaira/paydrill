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

/** "19430938" -> "1.9430938". Exact, because it only moves the point. A stroop is 0.0000001 of any Stellar asset. */
export function formatTokens(value: string): string {
  const stroops = parseStroops(value);
  if (stroops === null) return value;
  const digits = (stroops < 0n ? -stroops : stroops).toString().padStart(8, "0");
  const decimals = digits.slice(-7).replace(/0+$/, "");
  return `${stroops < 0n ? "-" : ""}${groupDigits(BigInt(digits.slice(0, -7)))}${decimals && `.${decimals}`}`;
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

/** How much of the longer amount each bar fills, from 0 to 1. Any real amount stays visible. */
export function barLengths(expected: string, observed: string): [owed: number, credited: number] {
  const amounts = [parseStroops(expected) ?? 0n, parseStroops(observed) ?? 0n].map((amount) => (amount < 0n ? 0n : amount));
  const longest = amounts[0]! > amounts[1]! ? amounts[0]! : amounts[1]!;
  const length = (amount: bigint) => (amount === 0n ? 0 : Math.max(0.01, Number((amount * 10_000n) / longest) / 10_000));
  return [length(amounts[0]!), length(amounts[1]!)];
}
