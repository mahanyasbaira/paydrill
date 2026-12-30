import { expect, test } from "vitest";
import { LEASE_MS, takeTurn, type SharedNote, type Turn } from "../src/turn.ts";

function sharedNote(text = "") {
  let version = 1;
  const state = { text };
  const note: SharedNote = {
    read: async () => ({ version: String(version), text: state.text }),
    write: async (from, next) => {
      if (from !== String(version)) return null;
      state.text = next;
      return String(++version);
    },
  };
  return { note, state };
}
const NOW = Date.UTC(2026, 11, 30, 12);
const release = (turn: Turn) => (turn.outcome === "yours" ? turn.release() : Promise.reject(new Error(turn.outcome)));

test("of several visitors at the same moment, exactly one gets the turn", async () => {
  const { note } = sharedNote();
  const turns = await Promise.all([1, 2, 3, 4].map(() => takeTurn(note, 10, () => NOW)));
  expect(turns.filter(({ outcome }) => outcome === "yours")).toHaveLength(1);
  expect(turns.filter(({ outcome }) => outcome === "busy")).toHaveLength(3);
});

test("the turn is free again once it is given back", async () => {
  const { note } = sharedNote();
  const first = await takeTurn(note, 10, () => NOW);
  expect(await takeTurn(note, 10, () => NOW + 30_000)).toEqual({ outcome: "busy", secondsLeft: 60 });
  await release(first);
  expect((await takeTurn(note, 10, () => NOW + 31_000)).outcome).toBe("yours");
});

test("a drill that never ends loses its turn, and can't give away the next one", async () => {
  const { note, state } = sharedNote();
  const stuck = await takeTurn(note, 10, () => NOW);
  expect((await takeTurn(note, 10, () => NOW + LEASE_MS - 1)).outcome).toBe("busy");
  expect((await takeTurn(note, 10, () => NOW + LEASE_MS)).outcome).toBe("yours");
  const held = state.text;
  await release(stuck);
  expect(state.text).toBe(held);
});

test("the day's runs are counted, and start again the next day", async () => {
  const { note, state } = sharedNote();
  for (let run = 0; run < 2; run++) await release(await takeTurn(note, 2, () => NOW));
  expect((await takeTurn(note, 2, () => NOW)).outcome).toBe("used-up");
  expect((await takeTurn(note, 2, () => NOW + 86_400_000)).outcome).toBe("yours");
  expect(Buffer.byteLength(state.text)).toBeLessThanOrEqual(64);
});
