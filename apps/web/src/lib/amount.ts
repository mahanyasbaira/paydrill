const STROOPS_PER_UNIT = 10_000_000n;
const DECIMALS = 7;

/** Returns null for anything that is not a whole number of stroops, so callers never show a guess. */
export function parseStroops(value: string): bigint | null {
  return /^-?\d+$/.test(value) ? BigInt(value) : null;
}

export function groupDigits(value: bigint): string {
  return value.toString().replace(/\B(?=(\d{3})+$)/g, ",");
}

/** "12345678901" -> "1,234.5678901". Always seven decimals so columns line up. */
export function formatAmount(value: string): string {
  const stroops = parseStroops(value);
  if (stroops === null) return value;

  const absolute = stroops < 0n ? -stroops : stroops;
  const whole = groupDigits(absolute / STROOPS_PER_UNIT);
  const fraction = (absolute % STROOPS_PER_UNIT).toString().padStart(DECIMALS, "0");
  return `${stroops < 0n ? "-" : ""}${whole}.${fraction}`;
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

/** Splits the observed amount where it stops agreeing with the expected one, so the wrong digits can be marked. */
export function splitAtMismatch(expected: string, observed: string): [same: string, different: string] {
  if (expected === observed) return [observed, ""];
  if (expected.length !== observed.length) return ["", observed];

  let index = 0;
  while (expected[index] === observed[index]) index += 1;
  return [observed.slice(0, index), observed.slice(index)];
}
