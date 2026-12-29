import { expect, test } from "vitest";
import { CustomerList } from "../src/customers.ts";

test("every customer id is a different 64-bit number above 2^53", () => {
  const customers = new CustomerList();
  const ids = Array.from({ length: 100 }, (_, index) => customers.register(`c${index}`).depositId);
  expect(new Set(ids).size).toBe(100);
  // Checks the top bit itself: a random id is above 2^53 almost every time anyway.
  expect(ids.every((id) => id >= 2n ** 63n && id < 2n ** 64n)).toBe(true);
});
