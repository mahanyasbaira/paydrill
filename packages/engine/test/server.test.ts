import { request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { DrillEvent, DrillReport } from "@paydrill/shared";
import { afterEach, beforeEach, expect, test } from "vitest";
import { RunStore } from "../src/runs.ts";
import { createApiServer } from "../src/server.ts";

const report: DrillReport = {
  runId: "",
  targetUrl: "http://target.test/",
  network: "testnet",
  startedAt: "2026-01-01T00:00:00.000Z",
  finishedAt: "2026-01-01T00:01:00.000Z",
  results: [],
};
let server: Server;
let url: string;
let finish: () => void;

beforeEach(async () => {
  const runs = new RunStore(({ runId, onEvent }) => {
    onEvent({ type: "run-started", runId, scenarios: [] });
    return new Promise((resolve) => {
      finish = () => {
        const finished = { ...report, runId };
        onEvent({ type: "run-finished", report: finished });
        resolve(finished);
      };
    });
  });
  server = createApiServer(runs);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(() => {
  server.closeAllConnections();
  server.close();
});

const startRun = (headers: Record<string, string> = {}, body = '{"targetUrl":"http://target.test"}') =>
  fetch(`${url}/api/runs`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
  });

test("lists the scenarios and labels both targets as samples", async () => {
  expect(await (await fetch(`${url}/api/scenarios`)).json()).toHaveLength(16);
  const targets = (await (await fetch(`${url}/api/targets`)).json()) as { description: string }[];
  expect(targets).toHaveLength(2);
  for (const { description } of targets) expect(description).toContain("sample shop we wrote");
});

test("runs a drill, replays past events and then streams new ones", async () => {
  const { runId } = (await (await startRun()).json()) as { runId: string };
  const inProgress = (await (await fetch(`${url}/api/runs/${runId}`)).json()) as DrillReport;
  expect(inProgress.finishedAt).toBeNull();

  const stream = await fetch(`${url}/api/runs/${runId}/events`);
  expect(stream.headers.get("content-type")).toBe("text/event-stream");
  finish();
  const events = (await stream.text())
    .split("\n\n")
    .filter(Boolean)
    .map((block) => JSON.parse(block.replace(/^data: /, "")) as DrillEvent);
  expect(events.map(({ type }) => type)).toEqual(["run-started", "run-finished"]);
  expect(await (await fetch(`${url}/api/runs/${runId}`)).json()).toEqual({ ...report, runId });
});

test("answers localhost origins and refuses other websites", async () => {
  const allowed = await startRun({ origin: "http://localhost:5173" });
  expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:5173");
  for (const origin of ["https://evil.example", "http://localhost.evil.example", "null"]) {
    const refused = await startRun({ origin });
    expect(refused.status).toBe(403);
    expect(refused.headers.get("access-control-allow-origin")).toBeNull();
  }
});

test("answers the web app's preflight, but not another website's", async () => {
  const preflight = (origin: string) =>
    fetch(`${url}/api/runs`, {
      method: "OPTIONS",
      headers: { origin, "access-control-request-method": "POST" },
    });
  const { status, headers } = await preflight("http://127.0.0.1:4200");
  expect(status).toBe(204);
  expect(headers.get("access-control-allow-origin")).toBe("http://127.0.0.1:4200");
  expect(headers.get("access-control-allow-methods")).toContain("POST");
  expect(headers.get("access-control-allow-headers")).toContain("content-type");
  expect((await preflight("https://evil.example")).status).toBe(403);
});

test("refuses a foreign Host header, which stops DNS rebinding", async () => {
  const status = await new Promise((resolve) =>
    request(`${url}/api/scenarios`, { headers: { host: "evil.example" } }, (response) => {
      response.resume();
      resolve(response.statusCode);
    }).end(),
  );
  expect(status).toBe(403);
});

test("rejects bad input", async () => {
  expect((await startRun({}, "{}")).status).toBe(400);
  expect((await startRun({}, "nope")).status).toBe(400);
  expect((await startRun({}, '{"targetUrl":"file:///etc/passwd"}')).status).toBe(400);
  expect((await startRun({ "content-type": "text/plain" })).status).toBe(415);
  expect((await fetch(`${url}/api/runs/unknown`)).status).toBe(404);
  expect((await fetch(`${url}/api/runs/unknown/events`)).status).toBe(404);
});

test("runs one drill at a time and tells the second caller to wait", async () => {
  expect((await startRun()).status).toBe(201);
  const refused = await startRun();
  expect(refused.status).toBe(429);
  // The web app shows this text as it is.
  expect(await refused.json()).toEqual({
    error: "Another drill is already running. Wait for it to finish, then start this one.",
  });
  finish();
  expect((await startRun()).status).toBe(201);
});
