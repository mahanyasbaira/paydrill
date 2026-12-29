import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { cuesBetween, cuesOfHeist, cuesOfTray, ROWS } from "../../judge/sound/cues.ts";
import { renderRoom, renderSound, type Sound } from "../../judge/sound/timbres.ts";

const film = readFileSync(new URL("../../film-source/tray.py", import.meta.url), "utf8");
const rowsInFilm = (name: string) => JSON.parse(new RegExp(`^${name} = (\\[[\\s\\S]*?^\\])`, "m").exec(film)![1]!.replace(/,\s*\]$/, "]"));
const timesOf = (cues: ReturnType<typeof cuesOfTray>, sound: Sound) => cues.filter((cue) => cue.sound === sound).map(({ at }) => +at.toFixed(3));

describe("the cues follow the film", () => {
  it("uses the film's own tray", () => {
    expect(ROWS.wide).toEqual(rowsInFilm("WIDE"));
    expect(ROWS.tall).toEqual(rowsInFilm("TALL"));
  });

  it("uses the film's own times", () => {
    for (const line of [
      "lands_at = 0.75 + index * 0.125",
      "repaired_at = 0.75 + 0.14 * ",
      "fall(extra, lands_at + 0.5)",
      "lift_out(slug, repaired_at - 0.62)",
      "lift_out(extra, repaired_at - 0.3)",
      "lift_out(coin, 1.7 + index * 0.075",
      "fall(slug, 0.85)",
      "lift_out(slug, 1.75)",
      "if t < 0.26 else 0",
      '"repair": round(2.3 * FPS)',
      "places[name][0] - places[name][1] * 0.45, places[name][1]",
      "key=lambda n: places[n]",
    ])
      expect(film).toContain(line);
  });

  it("lands every coin in the arrival, and nothing in the two empty wells", () => {
    for (const layout of ["wide", "tall"] as const) {
      const cues = cuesOfTray(layout, "arrive");
      expect(timesOf(cues, "coin")).toHaveLength(12);
      expect(timesOf(cues, "slug")).toHaveLength(2);
      const landed = [...timesOf(cues, "coin"), ...timesOf(cues, "slug")];
      expect(Math.min(...landed)).toBeGreaterThanOrEqual(0.75);
      expect(Math.max(...landed)).toBeLessThanOrEqual(0.75 + 14 * 0.125);
    }
  });

  it("puts four wells right with a coin, and lifts out two slugs and the extra coin", () => {
    const cues = cuesOfTray("wide", "repair");
    expect(timesOf(cues, "coin")).toEqual([0.89, 1.03, 1.17, 1.31]);
    expect(timesOf(cues, "slug-lift")).toHaveLength(2);
    expect(timesOf(cues, "coin-lift")).toEqual([0.45]);
  });

  it("plays the repair backwards when it's undone", () => {
    expect(timesOf(cuesOfTray("wide", "undo"), "coin-lift")).toEqual([0.99, 1.13, 1.27, 1.41]);
    expect(timesOf(cuesOfTray("wide", "undo"), "coin-tap")).toEqual([1.85]);
  });

  it("pays the vault out one coin after another, or only takes the slug back", () => {
    const paidOut = timesOf(cuesOfHeist(true), "coin-lift");
    expect(paidOut).toHaveLength(14);
    expect(paidOut[0]).toBe(1.7);
    expect(paidOut[13]).toBeCloseTo(1.7 + 13 * 0.075);
    expect(cuesOfHeist(false).map(({ sound }) => sound)).toEqual(["slug", "slug-tap", "slug-lift"]);
  });

  it("hears each coin from its own side", () => {
    const cues = cuesOfTray("wide", "arrive");
    expect(cues[0]!.pan).toBeLessThan(0);
    expect(cues.at(-1)!.pan).toBeGreaterThan(0);
    expect(cues.every(({ pan }) => Math.abs(pan) < 0.6)).toBe(true);
  });

  it("hands out each cue once", () => {
    const cues = cuesOfTray("tall", "arrive");
    const steps = Array.from({ length: 300 }, (_, frame) => cuesBetween(cues, frame / 60, (frame + 1) / 60)).flat();
    expect(steps).toEqual(cues);
  });
});

describe("the sounds", () => {
  const sounds: Sound[] = ["coin", "coin-tap", "coin-lift", "slug", "slug-tap", "slug-lift", "switch", "case", "copy"];
  const peak = (samples: Float32Array) => samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

  it("are quiet, and start and end in silence", () => {
    for (const sound of sounds) {
      const samples = renderSound(sound, 48000);
      expect(peak(samples)).toBeLessThan(0.2);
      expect(peak(samples)).toBeGreaterThan(0.01);
      expect(Math.abs(samples[0]!)).toBeLessThan(0.001);
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.0001);
    }
  });

  it("share a room that stays quiet", () => {
    const room = renderRoom(48000, 0);
    expect(room.every(Number.isFinite)).toBe(true);
    expect(peak(room)).toBeLessThan(1);
  });
});
