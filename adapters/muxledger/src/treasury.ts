import { createHash, randomBytes } from "node:crypto";
import { connectToTestnet, TESTNET_RPC_URL, Wallet, withRetry } from "@paydrill/engine";
import { Address, Keypair, Operation, scValToNative } from "@stellar/stellar-sdk";

const WASM_SHA256 = "2be877d264a1692b1931b6460474aa90e7a0e3203b4f58a363eac570a3d603e1";

export interface Treasury {
  contractId: string;
  /** A ledger from before the treasury could have been paid. */
  startLedger: number;
}

/** Deploys MuxLedger's own treasury contract, unchanged, from a new testnet account. */
export async function deployTreasury(commit: string): Promise<Treasury> {
  const wasm = await downloadWasm(commit);
  const server = await connectToTestnet(TESTNET_RPC_URL);
  const { sequence } = await server.getLatestLedger();
  const admin = Keypair.random();
  await withRetry(() => server.fundAddress(admin.publicKey()));

  const wallet = new Wallet(server, admin);
  const address = Address.fromString(admin.publicKey());
  const contractCall = { contractCall: true };
  const uploaded = await wallet.submitForValue(
    [Operation.uploadContractWasm({ wasm })],
    contractCall,
  );
  const created = await wallet.submitForValue(
    [
      Operation.createCustomContract({
        address,
        wasmHash: Buffer.from(scValToNative(uploaded) as Uint8Array),
        salt: randomBytes(32),
        constructorArgs: [address.toScVal(), address.toScVal()], // admin, settlement address
      }),
    ],
    contractCall,
  );
  return { contractId: Address.fromScVal(created).toString(), startLedger: sequence };
}

async function downloadWasm(commit: string): Promise<Buffer> {
  const response = await fetch(
    `https://raw.githubusercontent.com/0xuser64bit/MuxLedger/${commit}/contracts/artifacts/muxledger_treasury.wasm`,
  );
  if (!response.ok) throw new Error(`Could not download the treasury: HTTP ${response.status}`);
  const wasm = Buffer.from(await response.arrayBuffer());
  if (createHash("sha256").update(wasm).digest("hex") !== WASM_SHA256) {
    throw new Error("The treasury contract is not the one we checked");
  }
  return wasm;
}
