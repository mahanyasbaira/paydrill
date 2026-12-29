import { expect, it } from "vitest";
import { errorMessage } from "./api.ts";
import { homePath, isSameTarget, parseRoute, runPath, targetUrlProblem } from "./route.ts";

it("round trips run and home addresses", () => {
  expect(parseRoute(runPath("a b/c"), "")).toEqual({ name: "run", runId: "a b/c" });
  expect(parseRoute("/runs/%E0%A4%A", "")).toEqual({ name: "run", runId: "%E0%A4%A" });
  expect(parseRoute("/runs/", "")).toEqual({ name: "home", targetUrl: "" });
  const home = new URL(homePath("http://localhost:4300/x?y=1&z=2"), "http://paydrill");
  expect(parseRoute(home.pathname, home.search)).toEqual({ name: "home", targetUrl: "http://localhost:4300/x?y=1&z=2" });
});

it("accepts http addresses only", () => {
  expect(targetUrlProblem("http://127.0.0.1:4300")).toBeNull();
  for (const bad of ["", "localhost:4300", "ftp://x", "javascript:alert(1)"]) expect(targetUrlProblem(bad)).not.toBeNull();
});

it("reads engine error bodies", () => {
  expect(errorMessage({ error: "no answer" })).toBe("no answer");
  expect(errorMessage({ message: "bad url" })).toBe("bad url");
  expect(errorMessage({ error: { code: 1 } })).toBeNull();
  expect(errorMessage(null)).toBeNull();
});

it("knows a sample shop again when the engine adds a slash to its address", () => {
  expect(isSameTarget("http://127.0.0.1:4202/", "http://127.0.0.1:4202")).toBe(true);
  expect(isSameTarget("http://127.0.0.1:4202", "http://127.0.0.1:4201")).toBe(false);
});
