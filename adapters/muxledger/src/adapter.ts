import { createServer, type IncomingMessage, type Server } from "node:http";

const MAX_BODY_BYTES = 8 * 1024;
const REQUEST_TIMEOUT_MS = 7_000;

export interface AdapterConfig {
  muxLedgerUrl: string;
  apiToken: string;
  asset: { contractId: string; code: string; issuer: string };
}

/**
 * Puts the drill protocol in front of MuxLedger. It only translates: MuxLedger
 * picks the deposit address, reads the ledger and decides who gets credited.
 */
export function createAdapter({ muxLedgerUrl, apiToken, asset }: AdapterConfig): Server {
  /** Drill customer id -> MuxLedger customer id. */
  const customers = new Map<string, string>();

  const muxLedger = async (path: string, body?: unknown): Promise<Record<string, unknown>> => {
    const response = await fetch(`${muxLedgerUrl}/v1${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${apiToken}`,
        ...(body !== undefined && { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      throw new Error(`MuxLedger answered ${response.status} to ${path}: ${await response.text()}`);
    }
    return (await response.json()) as Record<string, unknown>;
  };

  return createServer(async (request, response) => {
    const reply = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      const { pathname } = new URL(request.url ?? "/", "http://localhost");
      if (request.method === "POST" && pathname === "/drill/customers") {
        // Browsers ask before sending JSON to another site, so this keeps web pages from creating customers.
        if (!request.headers["content-type"]?.startsWith("application/json")) {
          return reply(415, { error: "Send application/json" });
        }
        const customerId = await readCustomerId(request);
        if (!customerId) return reply(400, { error: "customerId must be a non-empty string" });
        const customer = await muxLedger("/customers", {
          name: customerId,
          externalRef: customerId,
        });
        const destination = await muxLedger("/destinations", { customerId: customer.id });
        customers.set(customerId, String(customer.id));
        return reply(200, { w: destination.address, contract: destination.contractId, asset });
      }

      const [, id] = /^\/drill\/customers\/([^/]+)\/balance$/.exec(pathname) ?? [];
      const customer = id && customers.get(decodeURIComponent(id));
      if (request.method !== "GET" || !customer) return reply(404, { error: "Not found" });
      const { receivedAmountMinor } = await muxLedger(`/operator/customers/${customer}`);
      reply(200, { creditedStroops: receivedAmountMinor });
    } catch (error) {
      process.stderr.write(`Adapter request failed: ${error}\n`);
      reply(502, { error: "MuxLedger could not answer" });
    }
  });
}

async function readCustomerId(request: IncomingMessage): Promise<string | null> {
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) return null;
  }
  try {
    const { customerId } = JSON.parse(text) as { customerId?: unknown };
    return typeof customerId === "string" && customerId ? customerId : null;
  } catch {
    return null;
  }
}
