/**
 * Where the coin is at any moment, as plain numbers. One unit is the coin's radius.
 * It drops onto Stellar, rolls off, and either goes into the shop or falls over in front of it.
 */
export interface Stage {
  /** Centre of the Stellar block and of the shop, left and right of 0. */
  ledgerX: number;
  shopX: number;
}

export interface CoinPose {
  x: number;
  y: number;
  z: number;
  /** Turning as it rolls. */
  roll: number;
  /** 0 is standing on its edge, a quarter turn is lying flat. */
  tip: number;
  isInside: boolean;
}

export const LEDGER = { width: 4.4, height: 1.9, depth: 2.4 };
export const SHOP = { width: 4, height: 3.5, depth: 2.8 };
export const COIN = { radius: 1, thickness: 0.26 };

export const RECORDED_AT = 0.5;
export const ARRIVES_AT = 1.75;
const DROP_FROM = 12;
/** How far it bounces back off a slot that is too small. */
const REBOUND = 0.75;
const LEAVES_LEDGER_AT = 1.1;
const LANDS_AT = 1.38;
export const duration = (landed: boolean) => (landed ? 2.7 : 3.1);

const between = (from: number, to: number, t: number) => from + (to - from) * t;
const progress = (t: number, start: number, end: number) => Math.min(1, Math.max(0, (t - start) / (end - start)));

export function coinAt(t: number, landed: boolean, { ledgerX, shopX }: Stage): CoinPose {
  const start = ledgerX - 0.5;
  const edge = ledgerX + LEDGER.width / 2 + 0.25;
  const ground = edge + 1.1;
  const wall = shopX - SHOP.width / 2 - COIN.radius;
  const top = LEDGER.height + COIN.radius;
  // Counted back from where it stops, so its lettering ends upright.
  const rolled = (x: number) => (wall - REBOUND - x) / COIN.radius;
  const standing = (x: number, y: number): CoinPose => ({ x, y, z: 0, roll: rolled(x), tip: 0, isInside: false });

  if (t < RECORDED_AT) return standing(start, between(DROP_FROM, top, progress(t, 0, RECORDED_AT) ** 2));
  if (t < LEAVES_LEDGER_AT) {
    const bounce = 4 * progress(t, RECORDED_AT, 0.74) * (1 - progress(t, RECORDED_AT, 0.74));
    return standing(between(start, edge, progress(t, 0.62, LEAVES_LEDGER_AT) ** 1.7), top + bounce * 0.28);
  }
  if (t < LANDS_AT) {
    const fall = progress(t, LEAVES_LEDGER_AT, LANDS_AT);
    return standing(between(edge, ground, fall), between(top, COIN.radius, fall ** 2));
  }
  if (t < ARRIVES_AT) return standing(between(ground, wall, progress(t, LANDS_AT, ARRIVES_AT)), COIN.radius);

  if (landed) {
    const inward = progress(t, ARRIVES_AT, 2.15);
    return { ...standing(between(wall, shopX, inward), COIN.radius), isInside: inward === 1 };
  }

  const back = progress(t, ARRIVES_AT, 2.3);
  const x = wall - REBOUND * (1 - (1 - back) ** 2);
  const fall = progress(t, 1.95, 2.45) ** 2.2;
  // A dropped coin rattles before it lies still.
  const rattle = t > 2.45 ? 0.16 * Math.exp(-6 * (t - 2.45)) * Math.abs(Math.sin((t - 2.45) * 24)) : 0;
  const settled = t >= duration(false) ? 0 : rattle;
  const tip = (Math.PI / 2) * fall - settled;
  const lift = COIN.radius * Math.abs(Math.cos(tip)) + (COIN.thickness / 2) * Math.abs(Math.sin(tip));
  return { x, y: lift, z: 0.95 * fall, roll: rolled(x), tip, isInside: false };
}

/** The credited amount on the shop's display. It only counts up when the coin went in. */
export function creditedAt(t: number, landed: boolean, observed: number): number {
  return landed ? Math.round(observed * (1 - (1 - progress(t, 2.1, duration(true))) ** 3)) : observed;
}
