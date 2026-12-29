# Paydrill

**Stellar recorded the payment. Did the right customer get the right credit?**

Paydrill is a release check for teams adding Stellar deposit addresses. You point it at a test copy of your deposit system, it sends real testnet payments, and it compares what each customer was credited with what was paid.

Here is one it caught in a sample shop we wrote. The asset's issuer paid a customer 13,372,997 stroops, Stellar [recorded it](https://stellar.expert/explorer/testnet/tx/b4c764f7c61a8d7656dd4dba202b86ab17b99b7d3863f24c0b267ab12907e3bc), and the shop credited 0. Stellar reports a payment from the issuer as a `mint` event, and the shop only listened for `transfer`.

![The recorded report: the issuer payment was missed by one sample shop and credited by the other](docs/screenshots/recorded-report.png)

**Who it is for:** wallets, payment apps, invoice tools, on-ramps and exchanges. Protocol 30 gave contracts `W...` addresses that carry a customer id, so a deposit can now arrive through a W address, an M address, a G address with a memo or a plain contract address. Run Paydrill before you release the code that reads them.

Other tools check deposits after the fact. [Libra](https://github.com/YakiUdoph/Libra) compares past deposits with your credits, and [Second Credit](https://github.com/vicarious-stack/stellar-second-credit) looks for one deposit credited twice. Paydrill sends the difficult payments to your running test system first.

## How to run

You need Node 22.12 or newer, pnpm 10 and an internet connection. You don't need a wallet, Rust or any keys.

```sh
git clone https://github.com/mahanyasbaira/paydrill
cd paydrill
pnpm install
pnpm demo
```

Open http://127.0.0.1:4200, pick a sample shop and press **Start drill**. The first start creates and funds throwaway testnet accounts, and each drill takes about a minute.

![A finished live drill against Naive Shop: 10 passed, 5 mismatches](docs/screenshots/live-run.png)

`pnpm demo` starts four local services: the web app (4200), the engine (4100), Careful Shop (4201) and Naive Shop (4202). Those ports have to be free. Press Ctrl+C to stop all of them.

### See a recorded run without the engine

```sh
pnpm --filter @paydrill/web judge:build
pnpm --filter @paydrill/web judge:preview
```

Open http://127.0.0.1:4300. It's a static page made from the two reports in [`docs/evidence`](docs/evidence), and `apps/web/dist-judge` can be hosted anywhere.

### From the command line

```sh
pnpm drill --target http://127.0.0.1:4202
pnpm -s drill --target http://127.0.0.1:4202 --json > report.json
```

It exits with 0 when every case that ran passed, 1 when something didn't match or couldn't be checked, and 2 when the drill couldn't start. That makes it usable in CI.

### Settings

`pnpm demo` runs `pnpm setup:testnet`, which writes these to `.env`. Git ignores that file, and the keys in it are for testnet only. Use `pnpm setup:testnet --force` to start over.

| Name | What it is |
|---|---|
| `PAYDRILL_NETWORK_PASSPHRASE` | Has to be the testnet passphrase, anything else is refused |
| `PAYDRILL_ASSET_CODE`, `PAYDRILL_ASSET_ISSUER` | The test asset the drill pays in |
| `PAYDRILL_ISSUER_SECRET` | Key for that issuer, used for the issuer payment |
| `PAYDRILL_WRONG_ISSUER`, `PAYDRILL_WRONG_ISSUER_SECRET` | A second issuer with the same asset code |
| `PAYDRILL_PAYER_SECRETS` | Accounts that send the payments, separated by commas |
| `PAYDRILL_CAREFUL_ACCOUNT`, `_SECRET`, `_VAULT` | Careful Shop's account, key and vault contract |
| `PAYDRILL_NAIVE_ACCOUNT`, `_SECRET`, `_VAULT` | The same for Naive Shop |
| `PAYDRILL_RPC_URL` | Optional. A different testnet RPC server |

## Test your own system

Add two endpoints to a **testnet** copy of your system. Don't expose them in production, because they create customers and show balances without a login.

**1. Create a customer and return their deposit details**

```http
POST /drill/customers
{ "customerId": "..." }
```

```jsonc
{
  "w": "W...",                                // optional
  "m": "M...",                                // optional
  "g": { "address": "G...", "memoId": "42" }, // optional
  "contract": "C...",                         // optional, the plain contract address
  "asset": { "contractId": "C...", "code": "...", "issuer": "G..." }
}
```

Leave out any address you don't support. Those cases are skipped, they don't count against you.

**2. Return what your system has credited that customer in total**

```http
GET /drill/customers/:id/balance
```

```json
{ "creditedStroops": "123" }
```

Send amounts as strings of whole stroops (one stroop is 0.0000001), because JSON numbers lose precision above 2^53.

[`docs/adapter-example.mjs`](docs/adapter-example.mjs) is a complete adapter in one file with no packages. You give it two functions that call your own code:

```js
// your-system.mjs
import { deposits, customers } from "./your-app.js";

export const openCustomer = (customerId) => customers.createWithDepositAddress(customerId);
export const creditedStroops = (customerId) => deposits.totalCredited(customerId); // BigInt, or null
```

```sh
node docs/adapter-example.mjs ./your-system.mjs
pnpm drill --target http://127.0.0.1:4500
```

**Set your test copy to accept the drill's asset first.** The code and issuer are `PAYDRILL_ASSET_CODE` and `PAYDRILL_ASSET_ISSUER` in `.env`. If your system reports a different asset, the drill stops before it pays anything.

**Then decide whether to ship.** A mismatch means a customer would have been credited the wrong amount, so fix it first. Unavailable means the check couldn't finish, so run it again. Skipped means the case doesn't apply to the addresses you offer.

## The 15 cases and our recorded results

Both shops are samples we wrote. Careful Shop handles deposits correctly, and Naive Shop has realistic mistakes left in on purpose. These runs started on 29 December 2026 at 06:00 UTC. Careful Shop passed all 15, and Naive Shop passed 10 and had 5 mismatches. The two runs used different amounts, so compare each shop with its own payments. Each link is the case's first transaction, and the full reports have the rest.

| # | Case | Careful Shop | Naive Shop |
|---|---|---|---|
| 1 | Exact payment to a W address | pass [`514a5f91`](https://stellar.expert/explorer/testnet/tx/514a5f91be2cb3c09fec389f3e876af41fbb18994e78a40e1d101502a08621cb) | pass [`67b791ef`](https://stellar.expert/explorer/testnet/tx/67b791efc0d2c50259138d5745bc9bf5862ace99653650b76a5a254bdea3a348) |
| 2 | Id above 2^53 | pass [`199b98b6`](https://stellar.expert/explorer/testnet/tx/199b98b6b80c442b04a4df6ab43707d56fda982c8171d2f47b20fa3c4597d131) | **mismatch** [`81d8eac7`](https://stellar.expert/explorer/testnet/tx/81d8eac7c07061f2e51433c8747169bf49067ba659ad8045886a29dddc88a4d9) |
| 3 | Two customers paid in one transaction | pass [`5a81e33b`](https://stellar.expert/explorer/testnet/tx/5a81e33b9cf34d60d083cc4df32f1ffb67ea4d399532e4e8ea76e8af3adb59bd) | **mismatch** [`c1d33c47`](https://stellar.expert/explorer/testnet/tx/c1d33c47ce90db6c001dcb0aa4b7b789c7d7aaac5b23580d94555bc95bf380fd) |
| 4 | Payment to an M address on a classic account | pass [`e64637eb`](https://stellar.expert/explorer/testnet/tx/e64637ebfb5d170f22afd0f195479336bc8bb475d6d7af05024b31a0f06620bf) | pass [`7ccf357d`](https://stellar.expert/explorer/testnet/tx/7ccf357dfb0ec309991e2602abeb16652d827d622321bd6106a1d5cdfbd42683) |
| 5 | Payment to a G address with a memo id | pass [`09fdb07a`](https://stellar.expert/explorer/testnet/tx/09fdb07ab6fa52f5a1a2fccd9df490406c207be198c591a82b55f5f0057b0381) | pass [`8613dbe0`](https://stellar.expert/explorer/testnet/tx/8613dbe0ae980b1cadead3fe0eb416ef1a58229ef8a02390ecec801479a2123b) |
| 6 | Plain contract address with no id | pass [`da4978ff`](https://stellar.expert/explorer/testnet/tx/da4978ffe38c7cba7936e29c6026b202bb1c838f38ac8c95cb83ec5debf01f15) | pass [`a850f9d8`](https://stellar.expert/explorer/testnet/tx/a850f9d8addc08a2a3904e37e4036273839f33f9cf204e891e8aded867e30705) |
| 7 | Id that belongs to nobody | pass [`8a135340`](https://stellar.expert/explorer/testnet/tx/8a135340353ae3b6e9d3f6ce808bdefe98bee4968bb95f711cb2f961721be9b3) | pass [`c01752cb`](https://stellar.expert/explorer/testnet/tx/c01752cbd3a5d169e0c44bb96c22f3f2919a92deefc4aac0850896e03f0319c8) |
| 8 | Fake transfer event from a lookalike token | pass [`a87b0602`](https://stellar.expert/explorer/testnet/tx/a87b06021eb1d01d93b677051630b79b52cc8643a0bc4722590b3dc3e3e3cf54) | **mismatch** [`d7274383`](https://stellar.expert/explorer/testnet/tx/d7274383cc3e0a45b4823a301047e63530859e83772ff7063aa275bb4d38317f) |
| 9 | Right asset code, wrong issuer | pass [`b6705374`](https://stellar.expert/explorer/testnet/tx/b6705374ebe84502f8f8238f3a84c9f228b0ebab102c5915f2dd7afc9f27b73e) | **mismatch** [`ce96359e`](https://stellar.expert/explorer/testnet/tx/ce96359e8a3832721d26046475f6a4171d0224d62246b3c34b6a1f1202a64e23) |
| 10 | Payment in a failed transaction | pass [`882bcb46`](https://stellar.expert/explorer/testnet/tx/882bcb46fa10bdf47573b064734434ef8ec2037f9dc1e577307ab9c33ad4700b) | pass [`0f013930`](https://stellar.expert/explorer/testnet/tx/0f0139309f2342030cef7912de24dced4796a1352ee792e546c3982e55fb088a) |
| 11 | Two identical payments | pass [`4b174801`](https://stellar.expert/explorer/testnet/tx/4b174801f6128821a131f55ee7751e5fc92c183bae479c9d378c11a4a1b8fa31) | pass [`5b193008`](https://stellar.expert/explorer/testnet/tx/5b193008d05cae11474fbaa5e4ce930df2ea90930c15da5de93bb7bb7897d396) |
| 12 | One stroop | pass [`953e4f29`](https://stellar.expert/explorer/testnet/tx/953e4f297c25b4dba9a7d6e78ece2f86d202de47b48d19faeb64439fb9aa4eed) | pass [`783be1d6`](https://stellar.expert/explorer/testnet/tx/783be1d6bee22af6a19d1473ec24f27fd742f6baed3bc246aa03e634240f9961) |
| 13 | Contract call paying a G address customer | pass [`6e812954`](https://stellar.expert/explorer/testnet/tx/6e8129546d8e548833d3cb8b309d8b74542243422cec155b478b1259eeffa548) | pass [`1ab67b15`](https://stellar.expert/explorer/testnet/tx/1ab67b15942a8ead0dacb4049078af43c04a80d77b11861164ec6be3cdf09285) |
| 14 | Path payment to a classic account | pass [`2b985a1a`](https://stellar.expert/explorer/testnet/tx/2b985a1a956e16db0eefc3966ebeb271a591e15beb4bcadf850844cd8d85c3cf) | pass [`c31b6f2c`](https://stellar.expert/explorer/testnet/tx/c31b6f2c273689b11a44a9f7aba16447b904671228916de952cc09370ae471d6) |
| 15 | Payment straight from the asset's issuer | pass [`8e9e755d`](https://stellar.expert/explorer/testnet/tx/8e9e755debe2c06f53c51dbc4da8e81026e99d11a0529b02c42bbb5f74cc0f82) | **mismatch** [`b4c764f7`](https://stellar.expert/explorer/testnet/tx/b4c764f7c61a8d7656dd4dba202b86ab17b99b7d3863f24c0b267ab12907e3bc) |

In cases 6 to 10 nobody may be credited for the bad payment. Each of those also sends a normal payment to a second customer, so a system that ignores everything can't pass.

Reports: [Careful Shop](docs/evidence/careful-shop-15-scenarios.json), [Naive Shop](docs/evidence/naive-shop-15-scenarios.json). The payments in the "failed transaction" case are meant to fail on the ledger.

| Contract (testnet) | ID | Deployed in |
|---|---|---|
| `batch-payer` | [`CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ`](https://stellar.expert/explorer/testnet/contract/CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ) | [`53514e38`](https://stellar.expert/explorer/testnet/tx/53514e385cc7e327a0eb9b7d1c94c339c96ae866747cfb9808520c59c29dc706) |
| `lookalike-token` | [`CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV`](https://stellar.expert/explorer/testnet/contract/CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV) | [`c1b38072`](https://stellar.expert/explorer/testnet/tx/c1b38072231462fa12da1f55a3a1d64a94e6dfacc1b1bf649a3fd841a6af40ec) |

Setup also deploys a new `deposit-vault` for each sample shop, so those IDs change every time.

## How a verdict is made

1. The engine reads each customer's balance, sends the payments and waits for Stellar to record them.
2. It checks the balance every second, for up to 45 seconds, until everyone has at least what they are owed.
3. It waits 10 more seconds and reads again, to catch a credit that arrives late or twice.
4. The case passes only if every watched balance grew by exactly the right amount.

A transaction link proves what happened on Stellar. The credited amount is what your system says about itself, and Paydrill doesn't read your database.

```mermaid
flowchart LR
  web["Web app<br/>apps/web"] -- "start a run, read the report" --> engine["Engine<br/>packages/engine"]
  engine -- "create customers, read balances" --> target["Your deposit system"]
  engine -- "send payments" --> testnet["Stellar testnet"]
  testnet -- "deposits" --> target
```

| Folder | What it is |
|---|---|
| `apps/web` | The live web app, and the recorded report in `judge/` |
| `packages/engine`, `packages/cli` | Sends the payments, decides the verdicts, serves the API and the command line tool |
| `packages/shared` | Types used by both sides |
| `contracts` | Soroban contracts: batch payer, lookalike token, deposit vault |
| `examples` | The two sample shops |

## Work on the code

```sh
pnpm typecheck
pnpm test             # TypeScript
pnpm test:contracts   # needs Rust with the wasm32v1-none target
pnpm --filter @paydrill/web build
```

`pnpm --filter @paydrill/web dev:mock` runs the interface with made-up results. It shows a MOCK banner on every page and can't be built for production.

## Limits

- Testnet only.
- No outside team has used it yet. The only results here are from our two sample shops.
- Your system has to add the two endpoints and accept the drill's test asset.
- Each case only watches the customers it created. A wrong credit to anyone else would be missed.
- A credit that takes longer than 45 seconds counts as missing, and one that changes after the last read isn't seen.
- It checks credited balances, not withdrawals, refunds or accounting.
- It doesn't test what happens when your system restarts partway through a deposit.
- Run one command line drill at a time. Two at once spend from the same test accounts and break each other's payments.
- A live run's link opens only on the computer that ran it.
- A pass means these cases passed on that run. It isn't a security audit.

## Team

Mahanyas Baira (web app, README) and Siddhartha Tikaigari (contracts, engine, command line tool, sample shops). Built for Stellar Hacks: Full Orbit.

## License

[MIT](LICENSE)
