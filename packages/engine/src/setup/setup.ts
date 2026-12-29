import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { Address, Asset, Keypair, Networks, Operation, type rpc } from "@stellar/stellar-sdk";
import { ENV_PATH, readDeployments, readEnv } from "../config.ts";
import { connectToTestnet, TESTNET_RPC_URL, withRetry } from "../network.ts";
import { Wallet } from "../wallet.ts";

const ASSET_CODE = "DRILL";
const PAYER_COUNT = 12; // one per scenario
const PAYER_XLM = "200";
const PAYER_TOKENS = "1000000";
const SAMPLE_SHOPS = ["CAREFUL", "NAIVE"] as const;

/** True when .env exists and its accounts and contracts are still on testnet (it resets now and then). */
export async function isSetUp(): Promise<boolean> {
  const env = readEnv();
  const { PAYDRILL_PAYER_SECRETS, PAYDRILL_NAIVE_VAULT } = env;
  if (!PAYDRILL_PAYER_SECRETS || !PAYDRILL_NAIVE_VAULT) return false;
  const server = await connectToTestnet(env.PAYDRILL_RPC_URL ?? TESTNET_RPC_URL);
  const payer = Keypair.fromSecret(PAYDRILL_PAYER_SECRETS.split(",")[0]!).publicKey();
  try {
    await server.getAccount(payer);
    await server.getContractInstance(PAYDRILL_NAIVE_VAULT);
    return true;
  } catch (error) {
    // A network problem must not be mistaken for a reset: that would replace the keys.
    if (/not found|does not exist|no contract|could not (find|obtain)/i.test(String(error))) return false;
    throw error;
  }
}

/** Creates and funds throwaway testnet accounts and a test asset, then saves them in .env. */
export async function setUp(log: (message: string) => void): Promise<void> {
  const deployments = readDeployments();
  const server = await connectToTestnet(process.env.PAYDRILL_RPC_URL ?? TESTNET_RPC_URL);
  await assertContractsExist(server, Object.values(deployments.contracts));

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

  saveEnv({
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
  log("Saved the testnet keys in .env (ignored by git)");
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

async function assertContractsExist(
  server: rpc.Server,
  contracts: { contractId: string }[],
): Promise<void> {
  for (const { contractId } of contracts) {
    try {
      await withRetry(() => server.getContractInstance(contractId), 2);
    } catch (error) {
      throw new Error(
        `Contract ${contractId} is not on testnet. If testnet was reset, run contracts/deploy-testnet.sh.`,
        { cause: error },
      );
    }
  }
}

/** Replaces our own settings and keeps any other lines already in the file. */
function saveEnv(values: Record<string, string>): void {
  const kept = existsSync(ENV_PATH)
    ? readFileSync(ENV_PATH, "utf8")
        .split("\n")
        .filter((line) => line.trim() && !(line.split("=")[0]!.trim() in values))
    : [];
  const ours = Object.entries(values).map(([name, value]) => `${name}="${value}"`);
  const temporary = `${ENV_PATH}.tmp`;
  writeFileSync(temporary, [...kept, ...ours, ""].join("\n"), { mode: 0o600 });
  renameSync(temporary, ENV_PATH);
}
