import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { createLiveApi, type LiveOptions } from "../src/api.ts";

const PAGE = "https://page.test";
const servers: Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => (server.closeAllConnections(), server.close())));

async function open(changes: Partial<LiveOptions> = {}) {
  const release = vi.fn(async () => {});
  const drill = vi.fn<LiveOptions["drill"]>(async (_shop, onEvent) => {
    onEvent({ type: "scenario-started", scenarioId: "one" });
    onEvent({ type: "run-failed", message: "stopped here" });
  });
  const handle = createLiveApi({
    origins: [PAGE],
    runsPerVisitorPerHour: 2,
    takeTurn: async () => ({ outcome: "yours", release }),
    drill,
    keepAlive: () => {},
    ...changes,
  });
  const server = createServer((request, response) => void handle(request, response));
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const start = (body: unknown = { shop: "naive" }, headers: Record<string, string> = {}) =>
    fetch(url, {
      method: "POST",
      headers: { origin: PAGE, "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  return { url, start, release, drill };
}

test("streams the drill and then gives the turn back", async () => {
  const { start, release, drill } = await open();
  const response = await start();
  expect(response.headers.get("content-type")).toBe("text/event-stream");
  expect(response.headers.get("access-control-allow-origin")).toBe(PAGE);
  const events = (await response.text()).split("\n").filter((line) => line.startsWith("data: "));
  expect(events.map((line) => JSON.parse(line.slice(6)).type)).toEqual(["scenario-started", "run-failed"]);
  expect(drill.mock.calls[0]![0]).toBe("naive");
  await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
});

test("only drills our own shops, and only for our own page", async () => {
  const { url, start, drill } = await open();
  for (const body of [{}, { shop: "http://169.254.169.254" }, { targetUrl: "http://a" }, { shop: "x".repeat(500) }]) {
    expect((await start(body)).status).toBe(400);
  }
  expect((await start(undefined, { "content-type": "text/plain" })).status).toBe(400);
  expect((await start(undefined, { origin: "https://evil.test" })).status).toBe(403);
  expect((await fetch(url, { method: "POST" })).status).toBe(403);
  expect((await fetch(url, { headers: { origin: PAGE } })).status).toBe(405);
  expect((await fetch(url, { method: "OPTIONS", headers: { origin: PAGE } })).status).toBe(204);
  expect(drill).not.toHaveBeenCalled();
});

test("says how long to wait, and when the day is used up", async () => {
  const busy = await open({ takeTurn: async () => ({ outcome: "busy", secondsLeft: 40 }) });
  const response = await busy.start();
  expect([response.status, await response.json()]).toEqual([409, { error: "Another drill is running.", secondsLeft: 40 }]);
  expect((await (await open({ takeTurn: async () => ({ outcome: "used-up" }) })).start()).status).toBe(429);
  const down = await open({ takeTurn: () => Promise.reject(new Error("rpc is down")) });
  expect((await down.start()).status).toBe(503);
});

test("one visitor can't take every turn", async () => {
  const { start } = await open();
  const statuses = [];
  for (let run = 0; run < 3; run++) statuses.push((await start(undefined, { "x-real-ip": "1.2.3.4" })).status);
  expect(statuses).toEqual([200, 200, 429]);
  expect((await start(undefined, { "x-real-ip": "5.6.7.8" })).status).toBe(200);
});

test("a shop that can't start ends the run and gives the turn back, without the reason", async () => {
  const { start, release } = await open({ drill: () => Promise.reject(new Error("SECRET is not set")) });
  const text = await (await start()).text();
  expect(text).toContain("The sample shop could not start.");
  expect(text).not.toContain("SECRET");
  await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
});

test("a visitor who leaves doesn't stop the drill, and the turn still comes back", async () => {
  let finish = () => {};
  const { url, release } = await open({ drill: () => new Promise<void>((resolve) => (finish = resolve)) });
  const leaving = new AbortController();
  await fetch(url, {
    method: "POST",
    headers: { origin: PAGE, "content-type": "application/json" },
    body: '{"shop":"careful"}',
    signal: leaving.signal,
  });
  leaving.abort();
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(release).not.toHaveBeenCalled();
  finish();
  await vi.waitFor(() => expect(release).toHaveBeenCalledOnce());
});
