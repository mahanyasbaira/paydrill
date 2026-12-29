import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { SAMPLE_TARGETS } from "./sample-targets.ts";
import { isLast, TooManyRunsError, type RunStore } from "./runs.ts";
import { describeScenario, SCENARIOS } from "./scenarios/index.ts";
import { parseTargetUrl, TargetError } from "./target.ts";

const MAX_BODY_BYTES = 8 * 1024;
const HEARTBEAT_MS = 15_000;
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The HTTP API described in packages/shared. */
export function createApiServer(runs: RunStore): Server {
  return createServer((request, response) => {
    handle(runs, request, response).catch((error: unknown) => {
      if (response.headersSent) return response.destroy();
      const status = error instanceof HttpError ? error.status : 500;
      const message = error instanceof HttpError ? error.message : "Internal error";
      sendJson(response, status, { error: message });
    });
  });
}

async function handle(
  runs: RunStore,
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  // The engine holds testnet keys and calls any URL it is given, so other
  // websites open in the user's browser must not be able to drive it.
  if (!isLocal(`http://${request.headers.host}`)) throw new HttpError(403, "Localhost only");
  const { origin } = request.headers;
  if (origin !== undefined) {
    if (!isLocal(origin)) throw new HttpError(403, "This origin is not allowed");
    response.setHeader("access-control-allow-origin", origin);
    response.setHeader("vary", "origin");
  }

  if (request.method === "OPTIONS") {
    response
      .writeHead(204, {
        "access-control-allow-methods": "GET, POST",
        "access-control-allow-headers": "content-type",
      })
      .end();
    return;
  }

  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  const route = `${request.method} ${pathname}`;
  if (route === "GET /api/scenarios") {
    return sendJson(response, 200, SCENARIOS.map(describeScenario));
  }
  if (route === "GET /api/targets") return sendJson(response, 200, SAMPLE_TARGETS);
  if (route === "POST /api/runs") {
    return sendJson(response, 201, { runId: startRun(runs, await readJson(request)) });
  }

  const [, runId, events] = /^GET \/api\/runs\/([\w-]+)(\/events)?$/.exec(route) ?? [];
  if (!runId) throw new HttpError(404, "Not found");
  if (events) return streamEvents(runs, runId, request, response);
  const report = runs.report(runId);
  if (!report) throw new HttpError(404, "Unknown run");
  sendJson(response, 200, report);
}

function startRun(runs: RunStore, body: unknown): string {
  const targetUrl = (body as { targetUrl?: unknown } | null)?.targetUrl;
  if (typeof targetUrl !== "string") throw new HttpError(400, "targetUrl must be a string");
  try {
    return runs.start(parseTargetUrl(targetUrl).href);
  } catch (error) {
    if (error instanceof TargetError) throw new HttpError(400, error.message);
    if (error instanceof TooManyRunsError) throw new HttpError(429, error.message);
    throw error;
  }
}

function streamEvents(
  runs: RunStore,
  runId: string,
  request: IncomingMessage,
  response: ServerResponse,
): void {
  if (!runs.report(runId)) throw new HttpError(404, "Unknown run");
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  const heartbeat = setInterval(() => response.write(": still running\n\n"), HEARTBEAT_MS);
  const unsubscribe = runs.subscribe(runId, (event) => {
    response.write(`data: ${JSON.stringify(event)}\n\n`);
    if (isLast(event)) response.end();
  });
  const stop = () => {
    clearInterval(heartbeat);
    unsubscribe?.();
  };
  response.on("finish", stop);
  request.on("close", stop);
}

function isLocal(origin: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  // Browsers send a preflight for JSON, so this also blocks cross-site form posts.
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "Send application/json");
  }
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "Body too large");
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body is not valid JSON");
  }
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}
