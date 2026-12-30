import { randomBytes } from "node:crypto";

/** Longer than the function can live, so a crashed drill can't still be paying when the next one starts. */
export const LEASE_MS = 310_000;
/** What a visitor is told. The lease is only for drills that never let go. */
const USUAL_DRILL_MS = 90_000;

/** One note that everyone can see, and that only one writer at a time can change. */
export interface SharedNote {
  read(): Promise<{ version: string; text: string }>;
  /** Writes only if nobody else has since `version`. Answers the new version, or null if someone was faster. */
  write(version: string, text: string): Promise<string | null>;
}

export type Turn =
  | { outcome: "yours"; release: () => Promise<void> }
  | { outcome: "busy"; secondsLeft: number }
  | { outcome: "used-up" };

/** Drills share the payer accounts, so only one can run at a time, on any server. */
export async function takeTurn(note: SharedNote, runsPerDay: number, now = Date.now): Promise<Turn> {
  const { version, text } = await note.read();
  const { startedAt, day, count } = parse(text);
  const running = now() - startedAt;
  if (startedAt > 0 && running < LEASE_MS) {
    return { outcome: "busy", secondsLeft: Math.ceil(Math.max(USUAL_DRILL_MS - running, 10_000) / 1000) };
  }
  const today = new Date(now()).toISOString().slice(0, 10);
  const runsToday = day === today ? count : 0;
  if (runsToday >= runsPerDay) return { outcome: "used-up" };

  // The random part keeps two visitors in the same millisecond from writing the same note.
  const format = (since: number) =>
    [since, today, runsToday + 1, randomBytes(6).toString("hex")].join("|");
  const mine = await note.write(version, format(now()));
  if (mine === null) return { outcome: "busy", secondsLeft: USUAL_DRILL_MS / 1000 };
  return {
    outcome: "yours",
    // If the lease ran out and someone else has the turn, the version is old and this changes nothing.
    release: async () => void (await note.write(mine, format(0))),
  };
}

function parse(text: string): { startedAt: number; day: string; count: number } {
  const [startedAt = "", day = "", count = ""] = text.split("|");
  return { startedAt: Number(startedAt) || 0, day, count: Number(count) || 0 };
}
