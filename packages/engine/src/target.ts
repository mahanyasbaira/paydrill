import { Asset, extractBaseAddress, MuxedAccount, Networks, StrKey } from "@stellar/stellar-sdk";

const REQUEST_TIMEOUT_MS = 8_000;
/** A payout has to reach the ledger before the target can answer. */
const WITHDRAWAL_TIMEOUT_MS = 90_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const MAX_REASON_LENGTH = 200;
const MAX_UINT64 = 2n ** 64n - 1n;

/** An address with an id that tells the target whose deposit it is. */
export type DepositAddress =
  | { kind: "w"; address: string; base: string; id: bigint }
  | { kind: "m"; address: string; base: string; id: bigint }
  | {
      kind: "g";
      address: string;
      base: string;
      id: bigint;
      /** The target says it reads the memo id from an M address too, as contract calls send it. */
      acceptsMuxedId: boolean;
    };

export type DepositKind = DepositAddress["kind"];

export interface TargetCustomer {
  customerId: string;
  addresses: { [Kind in DepositKind]?: Extract<DepositAddress, { kind: Kind }> };
  /** The plain contract address, with nothing to say whose deposit it is. */
  contract?: string;
  /** Whether customers can take money out through the drill protocol. */
  withdrawals: boolean;
  asset: Asset;
}

/** What the target answered. Whether money moved is for the ledger to say. */
export type WithdrawalAnswer =
  | { outcome: "paid"; txHash: string }
  | { outcome: "refused"; reason: string };

/** What a target says ends up in a terminal and a page, so it may not carry control or invisible characters. */
const plain = (text: string) => text.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim();

export class TargetError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(plain(message), options);
  }
}

export function parseTargetUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new TargetError(`"${input}" is not a valid URL`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TargetError("The target URL must start with http:// or https://");
  }
  if (url.username || url.password) {
    throw new TargetError("Do not put credentials in the target URL: it is shown in reports");
  }
  url.hash = "";
  url.search = "";
  return url;
}

/** A W address is the 32-byte contract ID followed by the id as a big-endian uint64. */
function muxedContractId(address: string): bigint {
  return Buffer.from(StrKey.decodeMuxedContract(address)).readBigUInt64BE(32);
}

/** Talks to the deposit system under test. Nothing it says is trusted without checking. */
export class TargetClient {
  private readonly base: string;

  constructor(
    url: string,
    private readonly timeoutMs = REQUEST_TIMEOUT_MS,
  ) {
    this.base = parseTargetUrl(url).href.replace(/\/+$/, "");
  }

  async createCustomer(customerId: string): Promise<TargetCustomer> {
    const body = await this.request("/drill/customers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ customerId }),
    });
    return parseCustomer(customerId, body);
  }

  async creditedStroops(customerId: string): Promise<bigint> {
    const body = await this.request(`/drill/customers/${encodeURIComponent(customerId)}/balance`);
    const credited = asRecord(body, "balance response").creditedStroops;
    if (typeof credited !== "string" || !/^\d{1,39}$/.test(credited)) {
      throw new TargetError(
        `creditedStroops must be a string of digits, got ${JSON.stringify(credited)}`,
      );
    }
    return BigInt(credited);
  }

  async withdraw(customerId: string, to: string, amount: bigint): Promise<WithdrawalAnswer> {
    const path = `/drill/customers/${encodeURIComponent(customerId)}/withdrawals`;
    const { status, body } = await this.send(
      path,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to, amountStroops: amount.toString() }),
      },
      WITHDRAWAL_TIMEOUT_MS,
    );
    if (status === 409) {
      asRecord(body, "refusal");
      return { outcome: "refused", reason: errorIn(body) || "no reason given" };
    }
    if (status !== 200) throw new TargetError(describeFailure(`POST ${path}`, status, body));
    const { txHash } = asRecord(body, "withdrawal response");
    if (typeof txHash !== "string" || !/^[0-9a-f]{64}$/.test(txHash)) {
      throw new TargetError(`"txHash" is not a transaction hash: ${JSON.stringify(txHash)}`);
    }
    return { outcome: "paid", txHash };
  }

  private async request(path: string, init?: RequestInit): Promise<unknown> {
    const { status, body } = await this.send(path, init);
    if (status < 200 || status > 299) {
      throw new TargetError(describeFailure(`${init?.method ?? "GET"} ${path}`, status, body));
    }
    return body;
  }

  /** Error pages need not be JSON, so their body is only parsed when it is. */
  private async send(
    path: string,
    init: RequestInit = {},
    timeoutMs = this.timeoutMs,
  ): Promise<{ status: number; body: unknown }> {
    const label = `${init.method ?? "GET"} ${path}`;
    try {
      const response = await fetch(this.base + path, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await readLimited(response);
      const { status } = response;
      try {
        return { status, body: JSON.parse(text) };
      } catch {
        if (!response.ok) return { status, body: null };
        throw new TargetError(`${label} did not return JSON`);
      }
    } catch (error) {
      if (error instanceof TargetError) throw error;
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new TargetError(
        timedOut
          ? `${label} did not answer within ${timeoutMs / 1000} s`
          : `${label} could not reach ${this.base}`,
        { cause: error },
      );
    }
  }
}

/** The target's own words for what went wrong, or nothing if it gave none. */
function errorIn(body: unknown): string {
  const error = (body as { error?: unknown } | null)?.error;
  return typeof error === "string" ? plain(error.slice(0, MAX_REASON_LENGTH)) : "";
}

function describeFailure(label: string, status: number, body: unknown): string {
  const reason = errorIn(body);
  return `${label} returned HTTP ${status}${reason && `. The target said: ${reason}`}`;
}

async function readLimited(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_RESPONSE_BYTES) throw new TargetError("The target's response is too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseCustomer(customerId: string, body: unknown): TargetCustomer {
  const fields = asRecord(body, "customer response");
  const customer: TargetCustomer = {
    customerId,
    addresses: {},
    withdrawals: fields.withdrawals === true,
    asset: parseAsset(fields.asset),
  };

  if (fields.w != null) {
    if (typeof fields.w !== "string" || !StrKey.isValidMuxedContract(fields.w)) {
      throw new TargetError(`"w" is not a valid W address: ${JSON.stringify(fields.w)}`);
    }
    customer.addresses.w = {
      kind: "w",
      address: fields.w,
      base: extractBaseAddress(fields.w),
      id: muxedContractId(fields.w),
    };
  }
  if (fields.m != null) {
    if (typeof fields.m !== "string" || !StrKey.isValidMed25519PublicKey(fields.m)) {
      throw new TargetError(`"m" is not a valid M address: ${JSON.stringify(fields.m)}`);
    }
    const muxed = MuxedAccount.fromAddress(fields.m, "0");
    customer.addresses.m = {
      kind: "m",
      address: fields.m,
      base: muxed.baseAccount().accountId(),
      id: BigInt(muxed.id()),
    };
  }
  if (fields.g != null) {
    const { address, memoId, acceptsMuxedId } = asRecord(fields.g, '"g"');
    if (typeof address !== "string" || !StrKey.isValidEd25519PublicKey(address)) {
      throw new TargetError(`"g.address" is not a valid G address: ${JSON.stringify(address)}`);
    }
    if (typeof memoId !== "string" || !/^\d{1,20}$/.test(memoId) || BigInt(memoId) > MAX_UINT64) {
      throw new TargetError(
        `"g.memoId" must be a string holding an unsigned 64-bit number, got ${JSON.stringify(memoId)}`,
      );
    }
    if (acceptsMuxedId != null && typeof acceptsMuxedId !== "boolean") {
      throw new TargetError('"g.acceptsMuxedId" must be true or false');
    }
    customer.addresses.g = {
      kind: "g",
      address,
      base: address,
      id: BigInt(memoId),
      acceptsMuxedId: acceptsMuxedId === true,
    };
  }
  if (fields.contract != null) {
    if (typeof fields.contract !== "string" || !StrKey.isValidContract(fields.contract)) {
      throw new TargetError(
        `"contract" is not a valid contract address: ${JSON.stringify(fields.contract)}`,
      );
    }
    customer.contract = fields.contract;
  }
  return customer;
}

function parseAsset(value: unknown): Asset {
  const { contractId, code, issuer } = asRecord(value, '"asset"');
  if (typeof code !== "string" || typeof issuer !== "string") {
    throw new TargetError('"asset" needs a string "code" and "issuer"');
  }
  let asset: Asset;
  try {
    asset = new Asset(code, issuer);
  } catch (error) {
    throw new TargetError(`"asset" is not a valid Stellar asset: ${code}:${issuer}`, {
      cause: error,
    });
  }
  const expected = asset.contractId(Networks.TESTNET);
  if (contractId !== expected) {
    throw new TargetError(
      `"asset.contractId" should be ${expected} for ${code}:${issuer} on testnet, got ${JSON.stringify(contractId)}`,
    );
  }
  return asset;
}

function asRecord(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TargetError(`${what} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}
