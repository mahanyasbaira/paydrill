import type { DrillReport, SampleTarget, ScenarioInfo } from "@paydrill/shared";

/** True only under `pnpm dev:mock`. The production build compiles this to false. */
export const isMock = import.meta.env.DEV && import.meta.env.MODE === "mock";

const engineUrl = isMock ? "" : "http://127.0.0.1:4100";

export class EngineError extends Error {
  readonly kind: "offline" | "not-found" | "rejected";

  constructor(kind: EngineError["kind"], message: string) {
    super(message);
    this.kind = kind;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${engineUrl}${path}`, init);
  } catch (error) {
    if (init?.signal?.aborted) throw error;
    throw new EngineError("offline", "The Paydrill engine isn't answering on port 4100.");
  }

  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new EngineError(
      response.status === 404 ? "not-found" : "rejected",
      errorMessage(body) ?? `The engine answered with HTTP ${response.status}.`,
    );
  }
  if (body === null) throw new EngineError("rejected", "The engine sent a reply that isn't JSON.");
  return body as T;
}

/** The shared contract doesn't define an error body, so accept the two common shapes. */
export function errorMessage(body: unknown): string | null {
  if (typeof body !== "object" || body === null) return null;
  const { error, message } = body as { error?: unknown; message?: unknown };
  if (typeof error === "string" && error) return error;
  return typeof message === "string" && message ? message : null;
}

export const fetchScenarios = (signal?: AbortSignal) => request<ScenarioInfo[]>("/api/scenarios", { signal });

export const fetchTargets = (signal?: AbortSignal) => request<SampleTarget[]>("/api/targets", { signal });

export const fetchRun = (runId: string, signal?: AbortSignal) =>
  request<DrillReport>(`/api/runs/${encodeURIComponent(runId)}`, { signal });

export const startRun = (targetUrl: string) =>
  request<{ runId: string }>("/api/runs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ targetUrl }),
  });

export const runEventsUrl = (runId: string) => `${engineUrl}/api/runs/${encodeURIComponent(runId)}/events`;
