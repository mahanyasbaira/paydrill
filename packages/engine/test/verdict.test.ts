import { expect, test } from "vitest";
import { judge } from "../src/verdict.ts";

const victim = { customerId: "victim", amount: 0n };
const control = { customerId: "control", amount: 5n, control: true };
const verdictFor = (credits: Record<string, bigint>) =>
  judge([victim, control], new Map(Object.entries(credits)), 45).verdict;

test("a silent control payment proves nothing", () => {
  expect(verdictFor({ victim: 0n, control: 5n })).toBe("pass");
  expect(verdictFor({ victim: 0n, control: 0n })).toBe("error");
});

test("a wrong credit is a failure whatever the control says", () => {
  expect(verdictFor({ victim: 1n, control: 0n })).toBe("fail");
  expect(verdictFor({ victim: 0n, control: 6n })).toBe("fail");
  expect(verdictFor({ victim: -1n, control: 5n })).toBe("fail");
});

test("amounts are exact above 2^53", () => {
  const amount = 2n ** 53n;
  const paid = [{ customerId: "a", amount }];
  expect(judge(paid, new Map([["a", amount + 1n]]), 45).verdict).toBe("fail");
});
