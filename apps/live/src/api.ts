import type { IncomingMessage, ServerResponse } from "node:http";
import { messageOf } from "@paydrill/engine";
import type { DrillEvent } from "@paydrill/shared";
import type { Turn } from "./turn.ts";

const MAX_BODY_BYTES = 256;
const HEARTBEAT_MS = 10_000;
const HOUR_MS = 3_600_000;

export const SHOPS = ["naive", "careful"] as const;
export type Shop = (typeof SHOPS)[number];

export interface LiveOptions {
  /** The pages that may start a drill. */
  origins: readonly string[];
  runsPerVisitorPerHour: number;
  takeTurn: () => Promise<Turn>;
  /** Drills one of our own sample shops. It never takes an address from a visitor. */
  drill: (shop: Shop, onEvent: (event: DrillEvent) => void) => Promise<unknown>;
  /** Keeps the server awake until this is done, even if the visitor leaves. */
  keepAlive: (work: Promise<unknown>) => void;
}

/** POST { shop } runs one drill and streams it, one DrillEvent in each `data:` line. */
export function createLiveApi(options: LiveOptions) {
  const starts = new Map<string, number[]>();

  /** Only this server's memory, so it slows one visitor down. The daily limit is the real one. */
  const isTooMany = (visitor: string): boolean => {
    const recent = (starts.get(visitor) ?? []).filter((at) => Date.now() - at < HOUR_MS);
    starts.set(visitor, recent);
    return recent.length >= options.runsPerVisitorPerHour;
  };

  return async (request: IncomingMessage, response: ServerResponse): Promise<void> => {
    const { origin } = request.headers;
    const reply = (status: number, body: Record<string, unknown>) =>
      void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

    response.setHeader("vary", "Origin");
    if (!origin || !options.origins.includes(origin)) return reply(403, { error: "Not available from this page." });
    response.setHeader("access-control-allow-origin", origin);
    if (request.method === "OPTIONS") {
      response.setHeader("access-control-allow-methods", "POST");
      response.setHeader("access-control-allow-headers", "content-type");
      return void response.writeHead(204).end();
    }
    if (request.method !== "POST") return reply(405, { error: "Send a POST request." });
    const shop = await readShop(request);
    if (!shop) return reply(400, { error: `"shop" has to be one of: ${SHOPS.join(", ")}.` });
    const visitor = String(request.headers["x-real-ip"] ?? "unknown");
    if (isTooMany(visitor)) return reply(429, { error: "You have started several drills this hour. Try again later." });

    let turn: Turn;
    try {
      turn = await options.takeTurn();
    } catch (error) {
      process.stderr.write(`Could not take a turn: ${messageOf(error)}\n`);
      return reply(503, { error: "Stellar testnet isn't answering right now." });
    }
    if (turn.outcome === "busy") return reply(409, { error: "Another drill is running.", secondsLeft: turn.secondsLeft });
    if (turn.outcome === "used-up") return reply(429, { error: "Today's live drills are used up. They start again at 00:00 UTC." });
    starts.get(visitor)!.push(Date.now());

    const work = stream(response, (onEvent) => options.drill(shop, onEvent)).finally(() =>
      turn.release().catch((error) => process.stderr.write(`Could not give the turn back: ${messageOf(error)}\n`)),
    );
    options.keepAlive(work);
    await work;
  };
}

async function stream(response: ServerResponse, run: (onEvent: (event: DrillEvent) => void) => Promise<unknown>) {
  // A visitor who closes the page must not stop a drill halfway through its payments.
  response.on("error", () => undefined);
  const write = (text: string) => void (response.destroyed || response.write(text));
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache, no-transform",
    "x-accel-buffering": "no",
  });
  write(": your turn\n\n");
  const heartbeat = setInterval(() => write(": still running\n\n"), HEARTBEAT_MS);
  let hasEnded = false;
  const send = (event: DrillEvent) => {
    if (event.type === "run-finished" || event.type === "run-failed") hasEnded = true;
    write(`data: ${JSON.stringify(event)}\n\n`);
  };
  try {
    await run(send);
  } catch (error) {
    process.stderr.write(`Drill failed: ${messageOf(error)}\n`);
    if (!hasEnded) send({ type: "run-failed", message: "The sample shop could not start." });
  } finally {
    clearInterval(heartbeat);
    response.end();
  }
}

async function readShop(request: IncomingMessage): Promise<Shop | null> {
  // Browsers ask first before sending JSON to another site, and we only say yes to our own pages.
  if (!request.headers["content-type"]?.startsWith("application/json")) return null;
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) return null;
  }
  try {
    const { shop } = JSON.parse(text) as { shop?: unknown };
    return SHOPS.find((known) => known === shop) ?? null;
  } catch {
    return null;
  }
}
