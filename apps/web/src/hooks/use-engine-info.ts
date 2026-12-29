import type { SampleTarget, ScenarioInfo } from "@paydrill/shared";
import { useCallback, useEffect, useState } from "react";
import { EngineError, fetchScenarios, fetchTargets } from "../lib/api.ts";

const retryMs = 3000;

export type EngineInfo =
  | { status: "loading" }
  | { status: "offline" }
  | { status: "error"; message: string }
  | { status: "ready"; scenarios: ScenarioInfo[]; targets: SampleTarget[] };

/** Loads what the engine offers, and keeps trying while it is offline so the page recovers by itself. */
export function useEngineInfo(): [EngineInfo, () => void] {
  const [info, setInfo] = useState<EngineInfo>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((count) => count + 1), []);

  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined;

    Promise.all([fetchScenarios(abort.signal), fetchTargets(abort.signal)])
      .then(([scenarios, targets]) => setInfo({ status: "ready", scenarios, targets }))
      .catch((error: unknown) => {
        if (abort.signal.aborted) return;
        if (error instanceof EngineError && error.kind === "offline") {
          setInfo({ status: "offline" });
          timer = window.setTimeout(retry, retryMs);
        } else {
          setInfo({ status: "error", message: error instanceof Error ? error.message : String(error) });
        }
      });

    return () => {
      abort.abort();
      window.clearTimeout(timer);
    };
  }, [attempt, retry]);

  return [info, retry];
}
