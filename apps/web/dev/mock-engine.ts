import type { DrillEvent, DrillReport, SampleTarget } from "@paydrill/shared";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { mockHashes, mockResult, mockScenarios } from "./mock-data.ts";

/*
 * A stand-in for packages/engine, for working on the interface only. It sends no payments.
 * Vite loads it only for `pnpm dev:mock`, and vite.config.ts refuses to build in that mode.
 */

const stepMs = 350;

const targets: SampleTarget[] = [
  { name: "Mock: careful target", url: "http://careful.mock.invalid", description: "Credits everyone correctly." },
  { name: "Mock: careless target", url: "http://careless.mock.invalid", description: "Gets several cases wrong." },
  { name: "Mock: run stops halfway", url: "http://stops.mock.invalid", description: "The engine gives up after four scenarios." },
  { name: "Mock: connection drops", url: "http://drops.mock.invalid", description: "Live updates are cut off every two scenarios." },
  { name: "Mock: unreachable", url: "http://unreachable.mock.invalid", description: "The engine refuses to start the run." },
];

interface MockRun {
  report: DrillReport;
  events: DrillEvent[];
  streams: Set<ServerResponse>;
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function mockEngine(): Plugin {
  const runs = new Map<string, MockRun>();
  return {
    name: "paydrill-mock-engine",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!request.url?.startsWith("/api/")) return next();
        handle(runs, request, response).catch(next);
      });
    },
  };
}

async function handle(runs: Map<string, MockRun>, request: IncomingMessage, response: ServerResponse) {
  const path = new URL(request.url ?? "/", "http://mock").pathname;
  if (path === "/api/scenarios") return send(response, 200, mockScenarios.map(({ id, title, why }) => ({ id, title, why })));
  if (path === "/api/targets") return send(response, 200, targets);

  if (path === "/api/runs" && request.method === "POST") {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const { targetUrl } = JSON.parse(Buffer.concat(chunks).toString()) as { targetUrl: string };
    if (targetUrl.includes("unreachable")) {
      return send(response, 502, { error: `Mock: nothing answered at ${targetUrl}.` });
    }
    const run = createRun(targetUrl);
    runs.set(run.report.runId, run);
    void play(run);
    return send(response, 201, { runId: run.report.runId });
  }

  const [, runId = "", events] = /^\/api\/runs\/([^/]+)(\/events)?$/.exec(path) ?? [];
  const run = runs.get(runId);
  if (!run) return send(response, 404, { error: "Mock: no such run." });
  if (!events) return send(response, 200, run.report);

  response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" });
  for (const event of run.events) response.write(encode(event));
  run.streams.add(response);
  response.on("close", () => run.streams.delete(response));
}

function createRun(targetUrl: string): MockRun {
  const runId = `mock-${crypto.randomUUID().slice(0, 8)}`;
  return {
    report: { runId, targetUrl, network: "testnet", startedAt: new Date().toISOString(), finishedAt: null, results: [] },
    events: [],
    streams: new Set(),
  };
}

async function play(run: MockRun) {
  const { report } = run;
  const emit = (event: DrillEvent) => {
    run.events.push(event);
    for (const stream of run.streams) stream.write(encode(event));
  };

  emit({ type: "run-started", runId: report.runId, scenarios: mockScenarios.map(({ id, title, why }) => ({ id, title, why })) });
  for (const [index, scenario] of mockScenarios.entries()) {
    if (index === 4 && report.targetUrl.includes("stops")) {
      emit({ type: "run-failed", message: "Mock: the testnet account ran out of funds." });
      return;
    }
    if (index % 2 === 1 && report.targetUrl.includes("drops")) {
      for (const stream of run.streams) stream.destroy();
    }
    emit({ type: "scenario-started", scenarioId: scenario.id });
    for (const txHash of mockHashes(scenario)) {
      await wait(stepMs);
      emit({ type: "payment-sent", scenarioId: scenario.id, txHash });
    }
    await wait(stepMs);
    const result = mockResult(scenario, report.targetUrl.includes("careless"));
    report.results.push(result);
    emit({ type: "scenario-finished", result });
  }
  report.finishedAt = new Date().toISOString();
  emit({ type: "run-finished", report });
}

const encode = (event: DrillEvent) => `data: ${JSON.stringify(event)}\n\n`;

function send(response: ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(body));
}
