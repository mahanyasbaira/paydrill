import type { DrillEvent } from "@paydrill/shared";
import { afterEach, expect, it, vi } from "vitest";
import { LiveBusy, runLive } from "./live.ts";

afterEach(() => void vi.unstubAllGlobals());

const answer = (body: BodyInit, status = 200) => vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status })));
const run = async () => {
  const events: DrillEvent[] = [];
  await runLive("http://live.test", "naive", (event) => events.push(event), new AbortController().signal);
  return events;
};

it("reads events however the network cuts them up, and skips heartbeats", async () => {
  const text = ': your turn\n\ndata: {"type":"scenario-started","scenarioId":"é"}\n\n: still running\n\ndata: {"type":"run-failed","message":"x"}\n\n';
  const bytes = new TextEncoder().encode(text);
  for (const size of [1, 7, bytes.length]) {
    const pieces = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += size) controller.enqueue(bytes.slice(at, at + size));
        controller.close();
      },
    });
    answer(pieces);
    expect(await run()).toEqual([
      { type: "scenario-started", scenarioId: "é" },
      { type: "run-failed", message: "x" },
    ]);
  }
});

it("tells waiting apart from a real problem", async () => {
  answer('{"error":"Another drill is running.","secondsLeft":40}', 409);
  await expect(run()).rejects.toEqual(new LiveBusy(40));
  answer('{"error":"Today\'s live drills are used up."}', 429);
  await expect(run()).rejects.toThrow("Today's live drills are used up.");
  answer("<h1>Bad gateway</h1>", 502);
  await expect(run()).rejects.toThrow("isn't available right now");
});
