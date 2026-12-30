import type { DrillEvent } from "@paydrill/shared";
import { parseDrillEvent } from "./run-state.ts";

export type LiveShop = "naive" | "careful";

/** Someone else is drilling. Try again in about this long. */
export class LiveBusy extends Error {
  constructor(readonly secondsLeft: number) {
    super("Another drill is running.");
  }
}

/** Starts one hosted drill and passes on each event. Resolves when the stream ends, whatever the drill found. */
export async function runLive(url: string, shop: LiveShop, onEvent: (event: DrillEvent) => void, signal: AbortSignal): Promise<void> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ shop }),
    signal,
  });
  if (!response.ok || !response.body) {
    const { error, secondsLeft } = (await response.json().catch(() => ({}))) as { error?: unknown; secondsLeft?: unknown };
    if (response.status === 409) throw new LiveBusy(typeof secondsLeft === "number" ? secondsLeft : 60);
    throw new Error(typeof error === "string" ? error : "The live drill isn't available right now.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let waiting = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    // A piece can end in the middle of a line, so the last one waits for the rest.
    const lines = (waiting + value).split("\n");
    waiting = lines.pop()!;
    for (const line of lines) {
      const event = line.startsWith("data: ") ? parseDrillEvent(line.slice(6)) : null;
      if (event) onEvent(event);
    }
  }
}
