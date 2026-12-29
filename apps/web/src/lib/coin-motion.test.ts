import { expect, it } from "vitest";
import { ARRIVES_AT, COIN, coinAt, creditedAt, duration, LEDGER, RECORDED_AT, SHOP, type Stage } from "../../judge/coin-motion.ts";

const stages: Stage[] = [{ ledgerX: -5.2, shopX: 5.2 }, { ledgerX: -3.6, shopX: 3.6 }];

it.each(stages)("moves without jumps, and never through the floor, on stage %j", (stage) => {
  for (const landed of [true, false]) {
    let last = coinAt(0, landed, stage);
    for (let t = 0; t <= duration(landed); t += 1 / 120) {
      const pose = coinAt(t, landed, stage);
      expect(Math.hypot(pose.x - last.x, pose.y - last.y, pose.z - last.z), `at ${t.toFixed(2)} s`).toBeLessThan(0.35);
      expect(pose.y).toBeGreaterThanOrEqual(COIN.thickness / 2 - 1e-9);
      last = pose;
    }
  }
});

it.each(stages)("rests on Stellar when it is recorded, on stage %j", (stage) => {
  expect(coinAt(RECORDED_AT, false, stage).y).toBeCloseTo(LEDGER.height + COIN.radius);
});

it.each(stages)("ends inside one shop and flat on the ground outside the other, on stage %j", (stage) => {
  const wall = stage.shopX - SHOP.width / 2;
  expect(coinAt(duration(true), true, stage).isInside).toBe(true);
  const missed = coinAt(duration(false), false, stage);
  expect(missed.isInside).toBe(false);
  expect(missed.tip).toBeCloseTo(Math.PI / 2);
  expect(missed.x + COIN.radius).toBeLessThan(wall);
});

it("shows the recorded credit, and never counts before the coin is in", () => {
  expect(creditedAt(ARRIVES_AT, true, 19_274_771)).toBe(0);
  expect(creditedAt(duration(true), true, 19_274_771)).toBe(19_274_771);
  expect(creditedAt(duration(false), false, 0)).toBe(0);
});
