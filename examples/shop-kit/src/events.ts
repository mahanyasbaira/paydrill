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
 */
export async function watchEvents(
  rpcUrl: string,
  filter: rpc.Api.EventFilter,
  onEvent: (event: TransferEvent) => void,
  onError: (error: unknown) => void,
): Promise<void> {
  const server = new rpc.Server(rpcUrl);
  const { sequence } = await server.getLatestLedger();
  let position: { startLedger: number } | { cursor: string } = { startLedger: sequence };

  const poll = async () => {
    let more = false;
    try {
      const page = await server.getEvents({
        ...position,
        filters: [{ type: "contract", ...filter }],
        limit: PAGE_SIZE,
      });
      // The cursor only moves on after every event on the page was handled.
      for (const event of page.events) {
        onEvent({
          id: event.id,
          txHash: event.txHash,
          contractId: event.contractId?.contractId() ?? "",
          topics: event.topic.map((topic) => scValToNative(topic)),
          data: scValToNative(event.value),
        });
      }
      position = { cursor: page.cursor };
      more = page.events.length === PAGE_SIZE;
    } catch (error) {
      onError(error);
    }
    setTimeout(poll, more ? 0 : POLL_MS);
  };
  void poll();
}
