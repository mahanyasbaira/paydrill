import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  encodeMuxedAccount,
  encodeMuxedAccountToAddress,
  encodeMuxedContractAddress,
} from "@stellar/stellar-sdk";
import type { ShopConfig } from "./config.ts";
import type { Customer, CustomerList } from "./customers.ts";

const MAX_BODY_BYTES = 8 * 1024;

/** The two endpoints from docs/BRIEF.md that a system adds to be drilled. */
export function serveDrillProtocol(customers: CustomerList, config: ShopConfig): Server {
  return createServer(async (request, response) => {
    const reply = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));

    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "POST" && pathname === "/drill/customers") {
      const customerId = await readCustomerId(request).catch(() => null);
      if (!customerId) return reply(400, { error: "customerId must be a non-empty string" });
      return reply(200, depositDetails(customers.register(customerId), config));
    }
    const [, id] = /^\/drill\/customers\/([^/]+)\/balance$/.exec(pathname) ?? [];
    if (request.method === "GET" && id) {
      const customer = customers.get(decodeURIComponent(id));
      if (!customer) return reply(404, { error: "Unknown customer" });
      return reply(200, { creditedStroops: customer.creditedStroops.toString() });
    }
    reply(404, { error: "Not found" });
  });
}

function depositDetails({ depositId }: Customer, { account, vault, asset }: ShopConfig) {
  const id = depositId.toString();
  return {
    w: encodeMuxedContractAddress(vault, id),
    m: encodeMuxedAccountToAddress(encodeMuxedAccount(account, id)),
    g: { address: account, memoId: id },
    contract: vault,
    asset,
  };
}

async function readCustomerId(request: IncomingMessage): Promise<string | null> {
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) return null;
  }
  const { customerId } = JSON.parse(text) as { customerId?: unknown };
  return typeof customerId === "string" && customerId.length > 0 ? customerId : null;
}
