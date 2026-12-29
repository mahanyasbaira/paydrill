export type Route = { name: "home"; targetUrl: string } | { name: "run"; runId: string };

export function parseRoute(pathname: string, search: string): Route {
  const encodedId = /^\/runs\/([^/]+)\/?$/.exec(pathname)?.[1];
  if (encodedId) {
    try {
      return { name: "run", runId: decodeURIComponent(encodedId) };
    } catch {
      return { name: "run", runId: encodedId };
    }
  }
  return { name: "home", targetUrl: new URLSearchParams(search).get("target") ?? "" };
}

export const runPath = (runId: string) => `/runs/${encodeURIComponent(runId)}`;

export const homePath = (targetUrl?: string | null) =>
  targetUrl ? `/?${new URLSearchParams({ target: targetUrl })}` : "/";

/** Returns what is wrong with the address, or null when it can be sent to the engine. */
export function targetUrlProblem(value: string): string | null {
  if (!value) return "Enter the address of the deposit system you want to test.";
  // Not URL.parse, which Safari 17 doesn't have.
  if (!URL.canParse(value) || !["http:", "https:"].includes(new URL(value).protocol)) {
    return "Use a full address that starts with http:// or https://.";
  }
  return null;
}

/** The engine adds a slash to the end of an address, so the same one can come back looking different. */
export const isSameTarget = (one: string, other: string) => one.trim().replace(/\/+$/, "") === other.trim().replace(/\/+$/, "");
