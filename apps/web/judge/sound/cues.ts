/** When each coin is heard, worked out the way film-source/tray.py animates it. A test holds the two together. */

import { WELLS, type Layout, type TrayClip } from "../film.ts";
import type { Sound } from "./timbres.ts";

export interface Cue {
  /** Seconds into the clip. */
  at: number;
  sound: Sound;
  /** From -1 on the left to 1 on the right. */
  pan: number;
  level: number;
  /** 1 is as struck. Every coin is slightly off, like real ones. */
  pitch: number;
}

/** The tray, row by row from the back. */
export const ROWS: Record<Layout, string[][]> = {
  wide: [
    ["w-address", "m-address", "lookalike-token", "g-address-memo", "no-id"],
    ["large-id", "unknown-id", "failed-transaction", "identical-payments", "wrong-issuer"],
    ["path-payment", "two-customers-one-transaction", "issuer-payment", "one-stroop", "contract-call-to-memo-address"],
  ],
  tall: [
    ["w-address", "m-address", "lookalike-token"],
    ["large-id", "g-address-memo", "no-id"],
    ["unknown-id", "failed-transaction", "wrong-issuer"],
    ["two-customers-one-transaction", "identical-payments", "one-stroop"],
    ["path-payment", "issuer-payment", "contract-call-to-memo-address"],
  ],
};

/** A coin touches down again this long after it lands. */
const BOUNCE = 0.26;
/** The repair film's last frame. */
const REPAIR_ENDS = 2.3;
/** Coins at the edges are heard to the side, but never from one ear only. */
const WIDTH = 0.55;

interface Well {
  id: string;
  x: number;
  y: number;
  pan: number;
  pitch: number;
  level: number;
}

/** The same number between 0 and 1 for the same well, every time. */
const chance = (seed: number) => {
  const spread = Math.sin(seed * 12.9898) * 43758.5453;
  return spread - Math.floor(spread);
};

function wellsOf(layout: Layout): Well[] {
  const rows = ROWS[layout];
  return rows.flatMap((row, fromBack) =>
    row.map((id, column) => {
      const x = column - (row.length - 1) / 2;
      const seed = fromBack * row.length + column + 1;
      return {
        id,
        x,
        y: (rows.length - 1) / 2 - fromBack,
        pan: (x / ((row.length - 1) / 2)) * WIDTH,
        pitch: 0.965 + 0.07 * chance(seed),
        level: 0.8 + 0.2 * chance(seed + 50),
      };
    }),
  );
}

/** Left to right, and within that from the back. */
const inOrder = (wells: Well[]) => [...wells].sort((a, b) => a.x - a.y * 0.45 - (b.x - b.y * 0.45) || a.y - b.y);

const cue = (well: Well, at: number, sound: Sound, level = 1): Cue => ({ at, sound, pan: well.pan, pitch: well.pitch, level: well.level * level });

const land = (well: Well, at: number, sound: "coin" | "slug"): Cue[] => [
  cue(well, at, sound),
  cue(well, at + BOUNCE, sound === "coin" ? "coin-tap" : "slug-tap"),
];

function arrive(layout: Layout): Cue[] {
  return inOrder(wellsOf(layout)).flatMap((well, index) => {
    const at = 0.75 + index * 0.125;
    const kind = WELLS[well.id];
    if (kind === "empty") return [];
    if (kind === "fake") return land(well, at, "slug");
    return kind === "extra" ? [...land(well, at, "coin"), ...land(well, at + 0.5, "coin")] : land(well, at, "coin");
  });
}

/** The wells the repair changes, with the second each one is put right. */
const repairs = (layout: Layout) =>
  wellsOf(layout)
    .filter(({ id }) => WELLS[id])
    .sort((a, b) => a.x - b.x || a.y - b.y)
    .map((well, index) => ({ well, kind: WELLS[well.id]!, at: 0.75 + 0.14 * index }));

function repair(layout: Layout): Cue[] {
  return repairs(layout).flatMap(({ well, kind, at }) => {
    if (kind === "extra") return [cue(well, at - 0.3, "coin-lift")];
    const landing = land(well, at, "coin");
    return kind === "fake" ? [cue(well, at - 0.62, "slug-lift"), ...landing] : landing;
  });
}

/** Backwards, a landing is a coin leaving, and what was lifted out settles back in. */
function undo(layout: Layout): Cue[] {
  return repairs(layout).flatMap(({ well, kind, at }) => {
    if (kind === "extra") return [cue(well, REPAIR_ENDS - (at - 0.3), "coin-tap")];
    const leaving = cue(well, REPAIR_ENDS - at, "coin-lift");
    return kind === "fake" ? [leaving, cue(well, REPAIR_ENDS - (at - 0.62), "slug-tap")] : [leaving];
  });
}

function heist(isRobbed: boolean): Cue[] {
  const wells = inOrder(wellsOf("wide"));
  const slug = wells.find(({ id }) => id === "issuer-payment")!;
  const paidOut = wells.filter((well) => well !== slug).map((well, index) => cue(well, 1.7 + index * 0.075, "coin-lift"));
  return [...land(slug, 0.85, "slug"), ...(isRobbed ? paidOut : [cue(slug, 1.75, "slug-lift")])];
}

const inTime = (cues: Cue[]) => cues.sort((a, b) => a.at - b.at);

const trayCues = { arrive, repair, undo };

export const cuesOfTray = (layout: Layout, clip: TrayClip): Cue[] => inTime(trayCues[clip](layout));

export const cuesOfHeist = (isRobbed: boolean): Cue[] => inTime(heist(isRobbed));

/** The cues from one moment up to, but not including, another. */
export const cuesBetween = (cues: readonly Cue[], from: number, until: number) => cues.filter(({ at }) => at >= from && at < until);
