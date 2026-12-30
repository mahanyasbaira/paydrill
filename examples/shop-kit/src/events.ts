import { Address, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";

const POLL_MS = 2_000;
const PAGE_SIZE = 200;

/** A contract event, decoded but not judged. */
export interface TransferEvent {
  /** Unique per event, even within one transaction. */
  id: string;
  txHash: string;
  /** The contract that really emitted it. */
  contractId: string;
  topics: unknown[];
  data: unknown;
}

/** Matches [name, ..., address, asset] with any sender and any asset. */
export function transferTopics(name: "transfer" | "mint", to: string): string[] {
  const symbol = nativeToScVal(name, { type: "symbol" }).toXdr("base64");
  const address = Address.fromString(to).toScVal().toXdr("base64");
  return name === "transfer" ? [symbol, "*", address, "*"] : [symbol, address, "*"];
}

/**
 * Follows new events, oldest first. RPC reports classic payments and contract
 * transfers the same way, and leaves out events from failed transactions.
 * Returns a function that stops following them.
 */
export async function watchEvents(
  rpcUrl: string,
  filter: rpc.Api.EventFilter,
  onEvent: (event: TransferEvent) => void,
  /** Told in one sentence what went wrong. Watching goes on either way. */
  onProblem: (problem: string) => void,
): Promise<() => void> {
  const server = new rpc.Server(rpcUrl);
  let isStopped = false;
  let position: { startLedger: number } | { cursor: string } = {
    startLedger: await latestLedger(server, onProblem),
  };

  /** An event that breaks once breaks every time, so it is skipped, or no later deposit would be read. */
  const handle = (event: rpc.Api.EventResponse) => {
    try {
      onEvent({
        id: event.id,
        txHash: event.txHash,
        contractId: event.contractId?.contractId() ?? "",
        topics: event.topic.map((topic) => scValToNative(topic)),
        data: scValToNative(event.value),
      });
    } catch (error) {
      onProblem(`Skipped event ${event.id} in transaction ${event.txHash}: ${error}`);
    }
  };

  const poll = async () => {
    if (isStopped) return;
    let more = false;
    try {
      const page = await server.getEvents({
        ...position,
        filters: [{ type: "contract", ...filter }],
        limit: PAGE_SIZE,
      });
      page.events.forEach(handle);
      position = { cursor: page.cursor };
      more = page.events.length === PAGE_SIZE;
    } catch (error) {
      onProblem(`Could not read events, will retry: ${error}`);
    }
    setTimeout(poll, more ? 0 : POLL_MS);
  };
  void poll();
  return () => {
    isStopped = true;
  };
}

/** The public RPC drops the odd request, and one of those must not stop a shop from starting. */
async function latestLedger(
  server: rpc.Server,
  onProblem: (problem: string) => void,
): Promise<number> {
  for (;;) {
    try {
      return (await server.getLatestLedger()).sequence;
    } catch (error) {
      onProblem(`Could not read the latest ledger, will retry: ${error}`);
      await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    }
  }
}
