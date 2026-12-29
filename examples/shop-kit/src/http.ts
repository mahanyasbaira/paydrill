import { createServer, type IncomingMessage, type Server } from "node:http";
import {
  encodeMuxedAccount,
  encodeMuxedAccountToAddress,
  encodeMuxedContractAddress,
  StrKey,
} from "@stellar/stellar-sdk";
import type { ShopConfig } from "./config.ts";
import type { Customer, CustomerList } from "./customers.ts";
import { withdraw, WithdrawalRefused, type PayOut } from "./withdrawals.ts";

const MAX_BODY_BYTES = 8 * 1024;

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The endpoints from docs/BRIEF.md that a system adds to be drilled. */
export function serveDrillProtocol(
  customers: CustomerList,
  config: ShopConfig,
  payOut: PayOut,
): Server {
  return createServer(async (request, response) => {
    const reply = (status: number, body: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      reply(200, await handle(request, customers, config, payOut));
    } catch (error) {
      if (error instanceof HttpError) return reply(error.status, { error: error.message });
      if (error instanceof WithdrawalRefused) return reply(409, { error: error.message });
      process.stderr.write(`Request failed: ${error}\n`);
      reply(500, { error: "Internal error" });
    }
  });
}

async function handle(
  request: IncomingMessage,
  customers: CustomerList,
  config: ShopConfig,
  payOut: PayOut,
): Promise<unknown> {
  const { pathname } = new URL(request.url ?? "/", "http://localhost");
  if (request.method === "POST" && pathname === "/drill/customers") {
    const { customerId } = await readJson(request);
    if (typeof customerId !== "string" || !customerId) {
      throw new HttpError(400, "customerId must be a non-empty string");
    }
    return depositDetails(customers.register(customerId), config);
  }

  const [, id, action] =
    /^\/drill\/customers\/([^/]+)\/(balance|withdrawals)$/.exec(pathname) ?? [];
  if (!id || request.method !== (action === "balance" ? "GET" : "POST")) {
    throw new HttpError(404, "Not found");
  }
  const customer = customers.get(decodeId(id));
  if (!customer) throw new HttpError(404, "Unknown customer");
  if (action === "balance") return { creditedStroops: customer.creditedStroops.toString() };

  const { to, amountStroops } = await readJson(request);
  if (typeof to !== "string" || !StrKey.isValidEd25519PublicKey(to)) {
    throw new HttpError(400, "to must be a G address");
  }
  if (typeof amountStroops !== "string" || !/^[1-9]\d{0,38}$/.test(amountStroops)) {
    throw new HttpError(400, "amountStroops must be a string of digits above zero");
  }
  return { txHash: await withdraw(customer, to, BigInt(amountStroops), payOut) };
}

function decodeId(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    throw new HttpError(400, "The customer id in the URL is not valid percent-encoding");
  }
}

function depositDetails({ depositId }: Customer, { account, vault, asset }: ShopConfig) {
  const id = depositId.toString();
  return {
    w: encodeMuxedContractAddress(vault, id),
    m: encodeMuxedAccountToAddress(encodeMuxedAccount(account, id)),
    g: { address: account, memoId: id, acceptsMuxedId: true },
    contract: vault,
    withdrawals: true,
    asset,
  };
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  // Browsers ask first before sending JSON to another site, so a web page the
  // operator has open cannot trigger a withdrawal.
  if (!request.headers["content-type"]?.startsWith("application/json")) {
    throw new HttpError(415, "Send application/json");
  }
  let text = "";
  for await (const chunk of request.setEncoding("utf8")) {
    text += chunk;
    if (text.length > MAX_BODY_BYTES) throw new HttpError(413, "Body too large");
  }
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Body is not valid JSON");
  }
  if (typeof body !== "object" || body === null) throw new HttpError(400, "Send a JSON object");
  return body as Record<string, unknown>;
}
