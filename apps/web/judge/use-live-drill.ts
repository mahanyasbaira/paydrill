import type { DrillReport } from "@paydrill/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { LiveBusy, runLive, type LiveShop } from "../src/lib/live.ts";
import { initialRunState, runReducer, type RunState } from "../src/lib/run-state.ts";

/** How often to ask again while someone else is drilling. */
const ASK_AGAIN_MS = 8000;

export type LiveStatus =
  | { phase: "idle" }
  | { phase: "asking" }
  | { phase: "waiting"; secondsLeft: number }
  | { phase: "running" }
  | { phase: "finished"; report: DrillReport }
  | { phase: "failed"; reason: string };

export function useLiveDrill(url: string) {
  const [status, setStatus] = useState<LiveStatus>({ phase: "idle" });
  const [run, setRun] = useState<RunState>(initialRunState);
  const current = useRef<AbortController>(undefined);

  const stop = useCallback(() => {
    current.current?.abort();
    setStatus({ phase: "idle" });
  }, []);
  useEffect(() => () => current.current?.abort(), []);

  const start = useCallback(
    async (shop: LiveShop) => {
      current.current?.abort();
      const { signal } = (current.current = new AbortController());
      const show = (next: LiveStatus) => signal.aborted || setStatus(next);
      show({ phase: "asking" });
      let hasEnded = false;
      for (;;) {
        try {
          await runLive(
            url,
            shop,
            (event) => {
              if (signal.aborted) return;
              if (event.type === "run-started") {
                setRun(runReducer(initialRunState, event));
                return show({ phase: "running" });
              }
              setRun((state) => runReducer(state, event));
              if (event.type !== "run-finished" && event.type !== "run-failed") return;
              hasEnded = true;
              show(event.type === "run-finished" ? { phase: "finished", report: event.report } : { phase: "failed", reason: event.message });
            },
            signal,
          );
          if (!hasEnded) throw new Error("The connection closed before the drill finished.");
          return;
        } catch (error) {
          if (signal.aborted || hasEnded) return;
          if (!(error instanceof LiveBusy)) {
            // The browser's own words for a failed connection help nobody.
            const reason = error instanceof TypeError ? "The live drill can't be reached right now." : (error as Error).message;
            setRun((state) => (state.phase === "running" ? runReducer(state, { type: "run-failed", message: reason }) : state));
            return show({ phase: "failed", reason });
          }
          show({ phase: "waiting", secondsLeft: error.secondsLeft });
          await new Promise((resolve) => setTimeout(resolve, Math.min(ASK_AGAIN_MS, error.secondsLeft * 1000)));
          if (signal.aborted) return;
        }
      }
    },
    [url],
  );

  return { status, run, start, stop };
}
