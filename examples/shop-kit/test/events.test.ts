import { nativeToScVal, rpc } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { watchEvents, type TransferEvent } from "../src/events.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const event = (id: string) =>
  ({ id, txHash: `tx-${id}`, topic: [], value: nativeToScVal(id) }) as unknown as rpc.Api.EventResponse;

/** Serves one page of events and then nothing new. */
function mockRpc(events: rpc.Api.EventResponse[]) {
  vi.spyOn(rpc.Server.prototype, "getEvents").mockImplementation(
    async (request) =>
      ({ events: "cursor" in request && request.cursor ? [] : events, cursor: "end" }) as unknown as rpc.Api.GetEventsResponse,
  );
  return vi
    .spyOn(rpc.Server.prototype, "getLatestLedger")
    .mockResolvedValue({ sequence: 7 } as rpc.Api.GetLatestLedgerResponse);
}

test("keeps trying to find the latest ledger instead of giving up", async () => {
  mockRpc([event("1")]).mockRejectedValueOnce(new Error("dropped"));
  const seen: string[] = [];
  const problems: string[] = [];
  const started = watchEvents("https://rpc.test", {}, ({ id }) => seen.push(id), (p) => problems.push(p));
  await vi.advanceTimersByTimeAsync(5_000);
  await started;
  expect(seen).toEqual(["1"]);
  expect(problems).toEqual(["Could not read the latest ledger, will retry: Error: dropped"]);
});

test("reports an event it cannot handle once, skips it and goes on", async () => {
  mockRpc([event("1"), event("bad"), event("3")]);
  const seen: string[] = [];
  const problems: string[] = [];
  const onEvent = ({ id }: TransferEvent) => {
    if (id === "bad") throw new Error("odd data");
    seen.push(id);
  };
  await watchEvents("https://rpc.test", {}, onEvent, (problem) => problems.push(problem));
  await vi.advanceTimersByTimeAsync(10_000);
  expect(seen).toEqual(["1", "3"]);
  expect(problems).toEqual(["Skipped event bad in transaction tx-bad: Error: odd data"]);
});
