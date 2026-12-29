import { describe, expect, it } from "vitest";
import { compareCredit, formatAmount, formatStroops, parseStroops, splitAtMismatch } from "./amount.ts";

describe("formatAmount", () => {
  it.each([
    ["0", "0.0000000"],
    ["1", "0.0000001"],
    ["10000000", "1.0000000"],
    ["12345678901", "1,234.5678901"],
    ["-15000000", "-1.5000000"],
    ["-1", "-0.0000001"],
  ])("formats %s stroops as %s", (stroops, expected) => {
    expect(formatAmount(stroops)).toBe(expected);
  });

  it("keeps every digit above 2^53 and at the i128 limit", () => {
    expect(formatAmount("9007199254740993")).toBe("900,719,925.4740993");
    expect(formatAmount("170141183460469231731687303715884105727")).toBe(
      "17,014,118,346,046,923,173,168,730,371,588.4105727",
    );
  });

  it("shows unreadable values as they came instead of guessing", () => {
    expect(formatAmount("1.5")).toBe("1.5");
    expect(formatAmount("")).toBe("");
  });
});

describe("parseStroops", () => {
  it.each(["", " 1", "1e7", "0x10", "1.0", "abc", "--1"])("rejects %j", (value) => {
    expect(parseStroops(value)).toBeNull();
  });
});

describe("compareCredit", () => {
  it("sees a one stroop difference above 2^53", () => {
    expect(compareCredit("9007199254740993", "9007199254740992")).toEqual({ kind: "short", byStroops: 1n });
    expect(compareCredit("9007199254740992", "9007199254740993")).toEqual({ kind: "over", byStroops: 1n });
  });

  it("compares by value and flags unreadable amounts", () => {
    expect(compareCredit("0", "000")).toEqual({ kind: "match" });
    expect(compareCredit("100", "1e2")).toEqual({ kind: "unreadable" });
  });
});

describe("formatStroops", () => {
  it("uses the singular for one and groups large counts", () => {
    expect(formatStroops(1n)).toBe("1 stroop");
    expect(formatStroops(250000000n)).toBe("250,000,000 stroops");
  });
});

describe("splitAtMismatch", () => {
  it("marks from the first wrong digit", () => {
    expect(splitAtMismatch("25.0000001", "25.0000000")).toEqual(["25.000000", "0"]);
    expect(splitAtMismatch("25.0000000", "0.0000000")).toEqual(["", "0.0000000"]);
    expect(splitAtMismatch("1.0000000", "1.0000000")).toEqual(["1.0000000", ""]);
  });
});
