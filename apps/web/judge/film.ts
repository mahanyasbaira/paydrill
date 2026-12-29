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

/** Where to join the opposite clip when one is interrupted. The length isn't a number until the clip has loaded. */
export const turnBackFrom = (current: number, duration: number) => (Number.isFinite(duration) ? clamp(duration - current, 0, duration) : 0);

/** The frames nearest the reader first, so a fast scroll finds a picture early. Coarse, then fine. */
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

/** The loaded frame closest to the one we want. */
export function nearestLoaded(wanted: number, isLoaded: readonly boolean[]): number | null {
  for (let away = 0; away < isLoaded.length; away++) {
    if (isLoaded[wanted - away]) return wanted - away;
    if (isLoaded[wanted + away]) return wanted + away;
  }
  return null;
}
