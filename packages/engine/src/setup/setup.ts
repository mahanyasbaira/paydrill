import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { Address, Asset, Keypair, Networks, Operation, type rpc } from "@stellar/stellar-sdk";
import { ENV_PATH, loadConfig, readDeployments, readEnv, type EngineConfig } from "../config.ts";
import { allExist, connectToTestnet, messageOf, TESTNET_RPC_URL, withRetry } from "../network.ts";
import { Wallet } from "../wallet.ts";

const ASSET_CODE = "DRILL";
/** One per scenario. More than 16 would pass the limit of 20 signatures in the setup transaction. */
const PAYER_COUNT = 15;
const PAYER_XLM = "200";
const PAYER_TOKENS = "1000000";
const SAMPLE_SHOPS = ["CAREFUL", "NAIVE"] as const;

/**
 * Why setup has to run, or null when .env is complete, consistent and still on
 * testnet (it resets now and then).
 */
export async function setupProblem(env: NodeJS.Dict<string> = readEnv()): Promise<string | null> {
  let config: EngineConfig;
  try {
    config = loadConfig(env);
  } catch (error) {
    return messageOf(error);
  }
  if (!env.PAYDRILL_NETWORK_PASSPHRASE) return "PAYDRILL_NETWORK_PASSPHRASE is not set.";
  const contracts = [config.batchPayerId, config.lookalikeTokenId];
  const shopAccounts: string[] = [];
  for (const name of SAMPLE_SHOPS) {
    const setting = (field: string) => env[`PAYDRILL_${name}_${field}`];
    const missing = ["ACCOUNT", "SECRET", "VAULT"].find((field) => !setting(field));
    if (missing) return `PAYDRILL_${name}_${missing} is not set.`;
    if (!isKeyFor(setting("SECRET")!, setting("ACCOUNT")!)) {
      return `PAYDRILL_${name}_SECRET is not the key for PAYDRILL_${name}_ACCOUNT.`;
    }
    shopAccounts.push(setting("ACCOUNT")!);
    contracts.push(setting("VAULT")!);
  }
  const server = await connectToTestnet(config.rpcUrl);
  const accounts = [
    ...[config.issuer, ...config.payers].map((keypair) => keypair.publicKey()),
    config.wrongIssuerAsset.getIssuer()!,
    ...shopAccounts,
  ];
  return (await allExist(server, { accounts, contracts }))
    ? null
    : "Some accounts or contracts are no longer on testnet.";
}

function isKeyFor(secret: string, account: string): boolean {
  try {
    return Keypair.fromSecret(secret).publicKey() === account;
  } catch {
    return false;
  }
}

/** Creates and funds throwaway testnet accounts and a test asset, then saves them in .env or another file. */
export async function setUp(log: (message: string) => void, path = ENV_PATH): Promise<void> {
  const deployments = readDeployments();
  const server = await connectToTestnet(process.env.PAYDRILL_RPC_URL ?? TESTNET_RPC_URL);
  const contracts = Object.values(deployments.contracts).map(({ contractId }) => contractId);
  if (!(await allExist(server, { contracts }))) {
    throw new Error(
      "The Paydrill contracts are not on testnet. If testnet was reset, run contracts/deploy-testnet.sh.",
    );
  }

  const issuer = Keypair.random();
  const wrongIssuer = Keypair.random();
  const payers = Array.from({ length: PAYER_COUNT }, () => Keypair.random());
  const shops = SAMPLE_SHOPS.map((name) => ({ name, account: Keypair.random() }));
  const asset = new Asset(ASSET_CODE, issuer.publicKey());
  const wrongIssuerAsset = new Asset(ASSET_CODE, wrongIssuer.publicKey());

  log("Funding a new issuer account from Friendbot");
  await withRetry(() => server.fundAddress(issuer.publicKey()));

  log(`Creating ${payers.length} payer accounts, 2 sample shop accounts and the test asset`);
  const everyone = [wrongIssuer, ...payers, ...shops.map((shop) => shop.account)];
  const issuerWallet = new Wallet(server, issuer);
  await issuerWallet.submit(
    [
      ...everyone.map((account) =>
        Operation.createAccount({
          destination: account.publicKey(),
          startingBalance: PAYER_XLM,
        }),
      ),
      ...shops.map(({ account }) =>
        Operation.changeTrust({ asset, source: account.publicKey() }),
      ),
      ...payers.flatMap((payer) =>
        [asset, wrongIssuerAsset].flatMap((token) => [
          Operation.changeTrust({ asset: token, source: payer.publicKey() }),
          Operation.payment({
            destination: payer.publicKey(),
            asset: token,
            amount: PAYER_TOKENS,
            source: token.getIssuer(),
          }),
        ]),
      ),
    ],
    { extraSigners: everyone },
  );

  log("Deploying the asset contracts and one deposit vault per sample shop");
  const deployAssetContract = (wallet: Wallet, token: Asset) =>
    wallet.submit([Operation.createStellarAssetContract({ asset: token })], {
      contractCall: true,
    });
  const wasmHash = Buffer.from(deployments.uploadedOnly["deposit-vault"].wasmHash, "hex");
  const [vaults] = await Promise.all([
    Promise.all(shops.map(({ account }) => deployVault(server, account, wasmHash))),
    deployAssetContract(issuerWallet, asset),
    deployAssetContract(new Wallet(server, wrongIssuer), wrongIssuerAsset),
  ]);

  saveEnv(path, {
    PAYDRILL_NETWORK_PASSPHRASE: Networks.TESTNET,
    PAYDRILL_ASSET_CODE: ASSET_CODE,
    PAYDRILL_ASSET_ISSUER: issuer.publicKey(),
    PAYDRILL_WRONG_ISSUER: wrongIssuer.publicKey(),
    PAYDRILL_ISSUER_SECRET: issuer.secret(),
    PAYDRILL_WRONG_ISSUER_SECRET: wrongIssuer.secret(),
    PAYDRILL_PAYER_SECRETS: payers.map((payer) => payer.secret()).join(","),
    ...Object.fromEntries(
      shops.flatMap(({ name, account }, index) => [
        [`PAYDRILL_${name}_ACCOUNT`, account.publicKey()],
        [`PAYDRILL_${name}_SECRET`, account.secret()],
        [`PAYDRILL_${name}_VAULT`, vaults[index]!],
      ]),
    ),
  });
  log(`Saved the testnet keys in ${basename(path)} (ignored by git)`);
}

async function deployVault(server: rpc.Server, admin: Keypair, wasmHash: Buffer): Promise<string> {
  const address = Address.fromString(admin.publicKey());
  const result = await new Wallet(server, admin).submitForValue(
    [
      Operation.createCustomContract({
        address,
        wasmHash,
        salt: randomBytes(32),
        constructorArgs: [address.toScVal()],
      }),
    ],
    { contractCall: true },
  );
  return Address.fromScVal(result).toString();
}

/** Replaces our own settings and keeps any other lines already in the file. */
export function saveEnv(path: string, values: Record<string, string>): void {
  const kept = existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line.trim() && !(line.split("=")[0]!.trim() in values))
    : [];
  const ours = Object.entries(values).map(([name, value]) => `${name}="${value}"`);
  const temporary = `${path}.tmp`;
  writeFileSync(temporary, [...kept, ...ours, ""].join("\n"), { mode: 0o600 });
  renameSync(temporary, path);
}
