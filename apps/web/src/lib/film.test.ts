import { describe, expect, it } from "vitest";
import careful from "../../../../docs/evidence/careful-shop-16-scenarios.json";
import naive from "../../../../docs/evidence/naive-shop-16-scenarios.json";
import tallWells from "../../judge/film/wells-tall.json";
import wideWells from "../../judge/film/wells-wide.json";
import { diveAt, follow, frameAt, loadingOrder, nearestLoaded, scrolledThrough, turnBackFrom, WELLS } from "../../judge/film.ts";

// The heist has a film of its own.
const deposits = naive.results.filter(({ id }) => id !== "heist");
const ids = deposits.map(({ id }) => id).sort();

describe("the tray shows what the reports say", () => {
  it("has one well for every deposit case, in both layouts", () => {
    expect(Object.keys(wideWells).sort()).toEqual(ids);
    expect(Object.keys(tallWells).sort()).toEqual(ids);
  });

  it("puts something other than one coin exactly where Naive Shop has a mismatch", () => {
    const mismatches = deposits.filter(({ verdict }) => verdict === "fail").map(({ id }) => id);
    expect(Object.keys(WELLS).sort()).toEqual(mismatches.sort());
  });

  it("matches each kind of mistake to the recorded amounts", () => {
    for (const { id, credits } of deposits) {
      const kind = WELLS[id];
      if (!kind) continue;
      const wrong = credits.filter(({ expected, observed }) => expected !== observed);
      expect(wrong).toHaveLength(1);
      const [{ expected, observed }] = wrong as [(typeof wrong)[number]];
      if (kind === "empty") expect(observed).toBe("0");
      if (kind === "fake") expect(expected).toBe("0");
      if (kind === "extra") expect(BigInt(observed) > BigInt(expected) && expected !== "0").toBe(true);
    }
  });

  it("fills every well for Careful Shop, because every case passed", () => {
    expect(careful.results.every(({ verdict }) => verdict === "pass")).toBe(true);
  });
});

describe("changing shops halfway", () => {
  it("turns back from where the clip got to", () => {
    expect(turnBackFrom(0.5, 2.3)).toBeCloseTo(1.8);
  });

  it("starts from the beginning when the clip hasn't loaded", () => {
    expect(turnBackFrom(0, NaN)).toBe(0);
    expect(turnBackFrom(0, Infinity)).toBe(0);
  });
});

describe("the heist film shows what the ledger says", () => {
  const vaultOf = (report: typeof naive | typeof careful) => report.results.find(({ id }) => id === "heist")?.withdrawal;

  it("empties Naive Shop's vault", () => {
    expect(vaultOf(naive)).toMatchObject({ outcome: "paid", vaultAfter: "0" });
  });

  it("leaves Careful Shop's vault as it was", () => {
    const vault = vaultOf(careful);
    expect(vault?.outcome).toBe("refused");
    expect(vault?.vaultAfter).toBe(vault?.vaultBefore);
  });
});

describe("the dive", () => {
  it("measures how far through the pinned section the reader is", () => {
    expect(scrolledThrough(0, 2600, 800)).toBe(0);
    expect(scrolledThrough(-900, 2600, 800)).toBe(0.5);
    expect(scrolledThrough(-5000, 2600, 800)).toBe(1);
    expect(scrolledThrough(-10, 800, 800)).toBe(0);
  });

  it("holds still at both ends", () => {
    expect(diveAt(0.05)).toBe(0);
    expect(diveAt(0.9)).toBe(1);
    expect(frameAt(diveAt(0.43), 90)).toBe(45);
  });

  it("follows at the same speed on any screen", () => {
    const once = follow(0, 1, 1 / 30);
    const twice = follow(follow(0, 1, 1 / 60), 1, 1 / 60);
    expect(twice).toBeCloseTo(once, 6);
    expect(follow(0.9999, 1, 1 / 60)).toBe(1);
  });

  it("loads both ends first and every frame once", () => {
    const order = loadingOrder(90);
    expect(order.slice(0, 2)).toEqual([0, 89]);
    expect([...order].sort((a, b) => a - b)).toEqual(Array.from({ length: 90 }, (_, index) => index));
  });

  it("falls back to the closest loaded frame", () => {
    expect(nearestLoaded(5, [true, false, false, false, false, false, false, true])).toBe(7);
    expect(nearestLoaded(2, [false, false, false])).toBeNull();
  });
});
