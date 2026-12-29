import { useCallback, useEffect, useReducer, useState } from "react";
import { EngineError, fetchRun, runEventsUrl } from "../lib/api.ts";
import { initialRunState, parseDrillEvent, runReducer, type RunState } from "../lib/run-state.ts";

const maxAttempts = 6;
const stableAfterMs = 5000;
const retryDelay = (attempt: number) => Math.min(500 * 2 ** attempt, 8000);

/** "lost" means automatic retries ran out, "missing" means the engine doesn't know this run. */
export type Connection = "connecting" | "live" | "reconnecting" | "lost" | "missing" | "closed";

/** Expects a component keyed by runId, so a new run always starts from empty state. */
export function useRun(runId: string): { run: RunState; connection: Connection; reconnect: () => void } {
  const [run, dispatch] = useReducer(runReducer, initialRunState);
  const [connection, setConnection] = useState<Connection>("connecting");
  const [session, setSession] = useState(0);
  const reconnect = useCallback(() => setSession((count) => count + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    let stream: EventSource | undefined;
    let timer: number | undefined;
    let attempt = 0;
    setConnection("connecting");

    const retryLater = () => {
      if (attempt >= maxAttempts) return setConnection("lost");
      setConnection("reconnecting");
      timer = window.setTimeout(connect, retryDelay(attempt));
      attempt += 1;
    };

    async function connect() {
      let isSaved = false;
      try {
        const report = await fetchRun(runId, abort.signal);
        if (abort.signal.aborted) return;
        dispatch({ type: "report-loaded", report });
        isSaved = report.finishedAt !== null;
      } catch (error) {
        if (abort.signal.aborted) return;
        if (error instanceof EngineError && error.kind === "not-found") return setConnection("missing");
        return retryLater();
      }
      // A saved report can't say that a run failed, only the replayed events can, so read them too.
      listen(isSaved);
    }

    function listen(isSaved: boolean) {
      let openedAt = Infinity;
      const source = new EventSource(runEventsUrl(runId));
      stream = source;

      source.onopen = () => {
        openedAt = Date.now();
        setConnection("live");
      };
      source.onmessage = ({ data }: MessageEvent<string>) => {
        const event = parseDrillEvent(data);
        if (!event) return;
        dispatch(event);
        if (event.type === "run-finished" || event.type === "run-failed") {
          source.close();
          setConnection("closed");
        }
      };
      source.onerror = () => {
        // The browser's own retry never checks the saved report, so take over from it.
        source.close();
        if (isSaved) return setConnection("closed");
        if (Date.now() - openedAt > stableAfterMs) attempt = 0;
        retryLater();
      };
    }

    void connect();
    return () => {
      abort.abort();
      stream?.close();
      window.clearTimeout(timer);
    };
  }, [runId, session]);

  return { run, connection, reconnect };
}
