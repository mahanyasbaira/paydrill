import { describe, expect, it } from "vitest";
import { compareCredit, describeDifference, formatStroopCount, formatStroops, parseStroops, splitAtMismatch } from "./amount.ts";

describe("formatStroopCount", () => {
  it.each([
    ["0", "0"],
    ["13372997", "13,372,997"],
    ["9007199254740993", "9,007,199,254,740,993"],
    ["170141183460469231731687303715884105727", "170,141,183,460,469,231,731,687,303,715,884,105,727"],
  ])("groups %s as %s", (stroops, expected) => {
    expect(formatStroopCount(stroops)).toBe(expected);
  });

  it("shows unreadable values as they came instead of guessing", () => {
    expect(formatStroopCount("1.5")).toBe("1.5");
    expect(formatStroopCount("")).toBe("");
  });
});

describe("describeDifference", () => {
  it("says how much is missing, extra or unreadable", () => {
    expect(describeDifference("13372997", "0")).toBe("13,372,997 stroops short");
    expect(describeDifference("0", "1")).toBe("1 stroop over");
    expect(describeDifference("5", "5")).toBe("None");
    expect(describeDifference("5", "1e2")).toBe("Not a whole number of stroops");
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
