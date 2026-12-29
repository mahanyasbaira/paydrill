import type { Layout, ShopState } from "./film.ts";
import tallWells from "./film/wells-tall.json";
import wideWells from "./film/wells-wide.json";

const files = import.meta.glob<string>("./film/*.{mp4,webm,webp}", { eager: true, query: "?url", import: "default" });
const frames = import.meta.glob<string>("./film/dive/*.webp", { eager: true, query: "?url", import: "default" });

const file = (name: string) => files[`./film/${name}`]!;

export const still = (layout: Layout, shop: ShopState) => file(`${layout}-${shop}.webp`);

export const opening = (layout: Layout) => file(`${layout}-opening.webp`);

/** A close look at one kind of well, for the key. */
export const well = (kind: "coin" | "empty" | "fake" | "extra") => file(`well-${kind}.webp`);

/** The vault, before the theft and after each shop has answered it. */
export const heistStill = (moment: "before" | ShopState) => file(`wide-heist-${moment}.webp`);

export type Clip = "arrive" | "repair" | "undo" | "heist-naive" | "heist-careful";

export interface Source {
  src: string;
  type: string;
}

/** AV1 where the browser can play it, because it keeps the dark gradients smooth. */
export const clip = (layout: Layout, name: Clip): Source[] => [
  { src: file(`${layout}-${name}.webm`), type: 'video/webm; codecs="av01.0.12M.10"' },
  { src: file(`${layout}-${name}.mp4`), type: "video/mp4" },
];

export const diveFrames = (layout: Layout, shop: ShopState): string[] =>
  Object.keys(frames)
    .filter((path) => path.startsWith(`./film/dive/${layout}-${shop}-`))
    .sort()
    .map((path) => frames[path]!);

/** Left, top, width and height of each well, in percent of the picture. */
export const wells: Record<Layout, Record<string, number[]>> = { wide: wideWells, tall: tallWells };
