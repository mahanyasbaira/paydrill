/** The rendered film: which picture to show, and where each case sits in it. */

export type Layout = "wide" | "tall";
export type ShopState = "naive" | "careful";

/** What the tray shows in each well for Naive Shop. Every other well holds one coin. */
export const WELLS: Readonly<Record<string, "empty" | "fake" | "extra">> = {
  "issuer-payment": "empty",
  "two-customers-one-transaction": "empty",
  "lookalike-token": "fake",
  "wrong-issuer": "fake",
  "large-id": "extra",
};

export const clamp = (value: number, low = 0, high = 1) => Math.min(Math.max(value, low), high);

/** How far down the pinned section the reader is, from 0 to 1. */
export function scrolledThrough(top: number, height: number, viewport: number): number {
  const distance = height - viewport;
  return distance <= 0 ? 0 : clamp(-top / distance);
}

/** The camera moves through the middle of the scroll, and holds still at both ends so there's time to read. */
export function diveAt(scrolled: number, starts = 0.06, ends = 0.8): number {
  return clamp((scrolled - starts) / (ends - starts));
}

export const frameAt = (dive: number, count: number) => Math.round(clamp(dive) * (count - 1));

/** Moves a share of the way to the target, the same per second at any refresh rate. */
export function follow(current: number, target: number, seconds: number, halfLife = 0.07): number {
  const next = target + (current - target) * 0.5 ** (seconds / halfLife);
  return Math.abs(next - target) < 0.0004 ? target : next;
}

/** The repair film's length. "Undo" is the same film backwards. */
export const REPAIR_SECONDS = 139 / 60;

export type Phase = "waiting" | "playing" | "over";
export type TrayClip = "arrive" | "repair" | "undo";

/** How far the tray on screen has been repaired, in seconds: 0 is Naive Shop's tray and the full length is Careful Shop's. */
export function repairedSoFar(clip: { name: TrayClip; from: number }, phase: Phase, currentTime: number): number {
  if (clip.name === "arrive") return 0;
  const at = phase === "over" ? REPAIR_SECONDS : phase === "playing" ? currentTime : clip.from;
  return clamp(clip.name === "repair" ? at : REPAIR_SECONDS - at, 0, REPAIR_SECONDS);
}

/** The clip that takes the tray from there to the other shop. There may be nothing left to play. */
export function changeTo(shop: ShopState, repaired: number): { name: TrayClip; from: number; isDone: boolean } {
  const from = shop === "careful" ? repaired : REPAIR_SECONDS - repaired;
  return { name: shop === "careful" ? "repair" : "undo", from, isDone: REPAIR_SECONDS - from < 0.05 };
}

/** The order to download frames in, so a fast scroll finds a picture early. Coarse, then fine. */
export function loadingOrder(count: number): number[] {
  const order: number[] = [];
  const seen = new Set<number>();
  for (const step of [16, 8, 4, 2, 1]) {
    for (let index = 0; index < count; index += step) {
      if (!seen.has(index)) order.push(index);
      seen.add(index);
    }
  }
  if (count > 0) order.splice(1, 0, ...order.splice(order.indexOf(count - 1), 1));
  return order;
}

/** Which frames to keep decoded: the one on screen, a coarse set for jumps, then its neighbours until there's no more room. */
export function framesToHold(centre: number, count: number, room: number): number[] {
  const chosen = new Set([centre]);
  for (let index = 0; index < count && chosen.size < room; index += 8) chosen.add(index);
  for (let away = 1; away < count && chosen.size < room; away++) {
    if (centre + away < count) chosen.add(centre + away);
    if (centre - away >= 0 && chosen.size < room) chosen.add(centre - away);
  }
  return [...chosen];
}

/** The loaded frame closest to the one we want. */
export function nearestLoaded(wanted: number, isLoaded: readonly boolean[]): number | null {
  for (let away = 0; away < isLoaded.length; away++) {
    if (isLoaded[wanted - away]) return wanted - away;
    if (isLoaded[wanted + away]) return wanted + away;
  }
  return null;
}
