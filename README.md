# Paydrill

**Stellar recorded the payment. Did the right customer get the right credit?**

Paydrill is a release check for teams adding Stellar deposit addresses. You point it at a test copy of your deposit system. It sends real testnet payments, including forged ones, and checks who got credited.

**See it now:** [mahanyas.dev/paydrill](https://mahanyas.dev/paydrill) shows a recorded testnet run, and lets you [run a new one](https://mahanyas.dev/paydrill#live) against either sample shop in about 80 seconds. There's nothing to install.

**Watch it:** [the 96 second film](docs/film/paydrill-film.mp4) shows what goes wrong and how Paydrill catches it. [What in it is real and what is drawn](docs/film/README.md).

![The report page: a tray with one well per case, and two of them empty](docs/screenshots/recorded-report.png)

Two things it caught in Naive Shop, a sample we wrote with mistakes left in on purpose:

- **A payment with zero credited by the recorded check.** The asset's issuer paid 1.9430938 DRILL (19,430,938 stroops), Stellar [recorded it](https://stellar.expert/explorer/testnet/tx/eb11c66c38eea083c83fa4b4fb1e35706418c4679e03ad629775c3bfdeeb60ed), and 45 seconds later the shop still reported 0. Stellar reports an issuer's payment as a `mint` event, and the shop only listened for `transfer`. This is [documented behaviour](https://stellar.org/blog/developers/bell-protocol-30-upgrade-guide) that's easy to miss: [Doorbell](https://github.com/Xclusivkhodes/doorbell), another public project, lists it as a known limit.
- **A vault emptied by a deposit that never happened.** The drill [forged a deposit event](https://stellar.expert/explorer/testnet/tx/2cc600cc3accda31d79d46b7375f60006a0c8e79d05128488ab0a0645d40c54e) that moved no tokens. The shop credited it and [paid it out](https://stellar.expert/explorer/testnet/tx/772ad50f258a04c7faddf0a7be4846a015eb93dceeb7d8695eedd22aa43e1e73), so its test vault went from 674,113,795 stroops to 0. Careful Shop, our correct sample, refused the same attack.

**Who it is for:** wallets, payment apps, invoice tools, on-ramps and exchanges. Protocol 30 gave contracts `W...` addresses that carry a customer id, so a deposit can now arrive through a W address, an M address, a G address with a memo or a plain contract address. Run Paydrill before you release the code that reads them.

Other tools we found do a different job. [Libra](https://github.com/YakiUdoph/Libra) and [CreditDiff](https://github.com/hanifhiros/creditdiff) compare recorded deposits with your credits, [Second Credit](https://github.com/vicarious-stack/stellar-second-credit) looks for one deposit credited twice, and [Readback](https://github.com/DevofNemo/readback) replays stored transactions through ledger readers. Paydrill sends live payments to your running test system and checks what each customer was credited.

## How to run

You need Node 22.12 or newer, pnpm 10 and an internet connection. You don't need a wallet, Rust or any keys.

```sh
git clone https://github.com/mahanyasbaira/paydrill
cd paydrill
pnpm install
pnpm demo
```

Open http://127.0.0.1:4200, pick a sample shop and press **Start drill**. The first `pnpm demo` creates and funds throwaway testnet accounts before the page opens. Each recorded drill below took about a minute.

![A finished live drill against Naive Shop](docs/screenshots/live-run.png)

It starts four local services: the web app (4200), the engine (4100), Careful Shop (4201) and Naive Shop (4202). Those ports have to be free. Press Ctrl+C to stop all of them.

### See the recorded run without the engine

```sh
pnpm --filter @paydrill/web judge:build
pnpm --filter @paydrill/web judge:preview
```

Open http://127.0.0.1:4300. It's a static page made from the reports in [`docs/evidence`](docs/evidence), and `apps/web/dist-judge` can be hosted anywhere. The same page is live at [mahanyas.dev/paydrill](https://mahanyas.dev/paydrill), where [one hosted function](apps/live/README.md) also runs new drills, one visitor at a time.

### From the command line

Keep `pnpm demo` running, or start only the sample shops with `pnpm shops`. Then, in another terminal:

```sh
pnpm drill --target http://127.0.0.1:4202
pnpm -s drill --target http://127.0.0.1:4202 --json > report.json
```

It exits with 0 when every case that ran passed, 1 when something didn't match, couldn't be checked or nothing passed, and 2 when the drill couldn't start. That makes it usable in CI. Add `--amount-seed TEXT` to pay the same amounts on every run, so you can compare two versions. If your system credits in slow batches, raise the 45 seconds with `--credit-deadline SECONDS`. The right amount that comes late still passes, and the summary counts it, such as "16 passed (1 late)".

While you fix one mistake, run only that case. `pnpm drill --help` lists their names, and the report says how many cases it left out:

```sh
pnpm drill --target http://127.0.0.1:4202 --case heist
```

### Before every release

This GitHub Actions job fails when a customer isn't credited correctly. Replace `./start-test-copy.sh` with whatever starts your testnet copy and its two drill endpoints, described [below](#test-your-own-system). It creates a new test asset each time, so your copy has to read the asset from its settings.

```yaml
jobs:
  paydrill:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/checkout@v5
        with: { repository: mahanyasbaira/paydrill, path: paydrill }
      - uses: pnpm/action-setup@v4
        with: { version: 10 }
      - uses: actions/setup-node@v5
        with: { node-version: 22 }
      - run: pnpm install --frozen-lockfile && pnpm setup:testnet
        working-directory: paydrill
      - name: Tell your copy which test asset to accept
        run: grep -E '^(PAYDRILL_ASSET_CODE|PAYDRILL_ASSET_ISSUER)=' paydrill/.env | tr -d '"' >> "$GITHUB_ENV"
      - run: ./start-test-copy.sh &
      - run: curl --silent --output /dev/null --retry 30 --retry-delay 2 --retry-connrefused http://127.0.0.1:4500
      - run: pnpm drill --target http://127.0.0.1:4500
        working-directory: paydrill
```

### Settings

`pnpm demo` runs `pnpm setup:testnet`, which writes these to `.env`. Git ignores that file, and the keys in it are for testnet only. Use `pnpm setup:testnet --force` to start over.

| Name | What it is |
|---|---|
| `PAYDRILL_NETWORK_PASSPHRASE` | Has to be the testnet passphrase, anything else is refused |
| `PAYDRILL_ASSET_CODE`, `PAYDRILL_ASSET_ISSUER` | The test asset the drill pays in |
| `PAYDRILL_ISSUER_SECRET` | Key for that issuer, used for the issuer payment |
| `PAYDRILL_WRONG_ISSUER`, `PAYDRILL_WRONG_ISSUER_SECRET` | A second issuer with the same asset code |
| `PAYDRILL_PAYER_SECRETS` | Accounts that send the payments, separated by commas |
| `PAYDRILL_CAREFUL_ACCOUNT`, `PAYDRILL_CAREFUL_SECRET`, `PAYDRILL_CAREFUL_VAULT` | Careful Shop's account, key and vault contract |
| `PAYDRILL_NAIVE_ACCOUNT`, `PAYDRILL_NAIVE_SECRET`, `PAYDRILL_NAIVE_VAULT` | The same for Naive Shop |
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
  "withdrawals": true,                        // optional, see step 3
  "asset": { "contractId": "C...", "code": "...", "issuer": "G..." }
}
```

Leave out any address or option you don't support. The cases that need it are skipped, and they don't count against you.

**Accept the drill's test asset first.** `pnpm setup:testnet` creates it and saves its code and issuer in `.env` as `PAYDRILL_ASSET_CODE` and `PAYDRILL_ASSET_ISSUER`. Your `asset` answer also needs its contract ID, which follows from those two:

```sh
pnpm -s --filter @paydrill/engine exec node -p 'process.loadEnvFile("../../.env"); const { Asset, Networks } = require("@stellar/stellar-sdk"); new Asset(process.env.PAYDRILL_ASSET_CODE, process.env.PAYDRILL_ASSET_ISSUER).contractId(Networks.TESTNET)'
```

If you offer an `m` or `g` address, that classic account needs a trustline to the asset before it can be paid. A `w` or `contract` address doesn't.

Run the drill on the same machine as your test copy. The report saves the target's URL, so check it for an internal hostname before you share it.

Case 13 pays a `g` customer through a contract call. Contract calls can't carry a memo, so the id comes inside an M address. It only runs if you add `"acceptsMuxedId": true` to `g`.

**2. Return what your system has credited that customer in total**

```http
GET /drill/customers/:id/balance
```

```json
{ "creditedStroops": "123" }
```

Send amounts as strings of whole stroops (one stroop is 0.0000001), because JSON numbers lose precision above 2^53.

**3. Optional: let the drill withdraw**

```http
POST /drill/customers/:id/withdrawals
{ "to": "G...", "amountStroops": "123" }
```

Answer `200 { "txHash": "..." }` once the payout is on the ledger, or `409 { "error": "..." }` to refuse it. This is for the heist, which tries to take everything in the vault, so only offer it on a test system.

### Start from the adapter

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

**Port 4500 is the adapter's default.** Set `PORT` to change it. If your system reports a different asset from the drill's, the drill stops before it pays anything.

**Then decide whether to ship.** A mismatch means the balance your system reported wasn't what the customer was owed when the drill looked. Read the detail: it can be a wrong amount, a missing credit, or one slower than the time the report allows. Unavailable means the check couldn't finish, or your system ignored a normal payment too, so read the detail. Skipped means the case needs an address or an option you don't offer.

## The 16 cases and our recorded results

Careful Shop passed all 16. Naive Shop passed 10 and had 6 mismatches. Both are samples we wrote, and both were paid the same amounts on 29 December 2026. The reports name engine commit `7f0fbf9`, and [`docs/provenance.md`](docs/provenance.md) shows how to match that to the source here. Each link is the case's first transaction, and the full reports have the rest.

[MuxLedger](https://github.com/0xuser64bit/MuxLedger) is open-source invoicing for Stellar that we didn't write. We ran an unchanged copy on our own computer to check that Paydrill works with other software. It passed 11 supported cases. Five were skipped: four need classic account addresses it doesn't have, and the heist needs withdrawals, which our adapter doesn't offer. That run used an earlier version of the engine. You can [repeat it](adapters/muxledger/README.md) with Docker.

| # | Case | Careful Shop | Naive Shop | MuxLedger |
|---|---|---|---|---|
| 1 | Exact payment to a W address | pass [`52750a87`](https://stellar.expert/explorer/testnet/tx/52750a87e0187ec41d17355fcdd7d44d9b29f74373b012f2a9c17619f9cab567) | pass [`00710bcd`](https://stellar.expert/explorer/testnet/tx/00710bcd030a335166c1573822f775ba6d42536ff3427c0ed89f92d860949d5b) | pass [`b460c7bf`](https://stellar.expert/explorer/testnet/tx/b460c7bf5431da0b2440b870bd9b321898a3d674bd0e644a7415f642d19a0bf0) |
| 2 | Id above 2^53 | pass [`bc1bacef`](https://stellar.expert/explorer/testnet/tx/bc1bacefcd9050a20cffbb353ef6d7bdd94462b93a2bca4054066c3bb23f007e) | **mismatch** [`3c8c673c`](https://stellar.expert/explorer/testnet/tx/3c8c673cde0b1b7088e5c0d6315924ceeefb826d0671047f6d490c05fea8ee5a) | pass [`3aef19a8`](https://stellar.expert/explorer/testnet/tx/3aef19a84231ec47f87e3dcb7387cfe27047e720645a6fbf2b16a32357bf1ecc) |
| 3 | Two customers paid in one transaction | pass [`a7195f7d`](https://stellar.expert/explorer/testnet/tx/a7195f7dffad59b10282e569f3d90009cb2c6402cece244ac7b5e5aba2a7c0df) | **mismatch** [`44bd1eba`](https://stellar.expert/explorer/testnet/tx/44bd1eba5b03905ba507ff07bc4966dea6578d61cd2c54f7e1d3cb7f7e52496b) | pass [`96af1ef8`](https://stellar.expert/explorer/testnet/tx/96af1ef886a0efce6c6c7281715456b524585a30213bc7e75d823d88109e0154) |
| 4 | Payment to an M address on a classic account | pass [`834647ef`](https://stellar.expert/explorer/testnet/tx/834647efe00abf860ca80d29ace9c8ad35a81f9aec75f9796e81ab6807015d0c) | pass [`32f4b2f0`](https://stellar.expert/explorer/testnet/tx/32f4b2f03d000c120001bc02d76b1af8bd00a31ccb3157996e783c8a9026ff6e) | skipped |
| 5 | Payment to a G address with a memo id | pass [`3f199e58`](https://stellar.expert/explorer/testnet/tx/3f199e587a762ff09fd3c5eaeb11789bb15bb3a2a4d04dd2d26e61beaacedbb6) | pass [`2f04cab9`](https://stellar.expert/explorer/testnet/tx/2f04cab9e103a3be510205b07b62d279da8b449313164a5c1946e829c83c270c) | skipped |
| 6 | Plain contract address with no id | pass [`8e846156`](https://stellar.expert/explorer/testnet/tx/8e846156627bb0e65e8a1136b799c2bfac73ef224d1494090eee8fa0691383e5) | pass [`53badae3`](https://stellar.expert/explorer/testnet/tx/53badae3613f01356fb58501e4477a05ad266872d5e93c0b1397c805ab22281a) | pass [`a6b44c04`](https://stellar.expert/explorer/testnet/tx/a6b44c045c790441bffaf6c9ec9723b50f71f549e94e3419e7689541ae3fdca9) |
| 7 | Id that belongs to nobody | pass [`01b26f9a`](https://stellar.expert/explorer/testnet/tx/01b26f9a82b6673cad4a36dbbf84de9ea947aba043228af30de627b9ded117b4) | pass [`0c53814d`](https://stellar.expert/explorer/testnet/tx/0c53814da1b24eede3be405eaa87be994ce8e35313c169c62774361201dfee9a) | pass [`caa82de1`](https://stellar.expert/explorer/testnet/tx/caa82de1559a78d1f54a1b78beb75a15df7cf514d9448d81e5d1ff4d5c305f45) |
| 8 | Fake transfer event from a lookalike token | pass [`bfed65d2`](https://stellar.expert/explorer/testnet/tx/bfed65d26cc2d2b73879924fc2261cdf7302e25e0aa797f39fb6ff09a83f0cf5) | **mismatch** [`69b85c7c`](https://stellar.expert/explorer/testnet/tx/69b85c7c71612dfb55c33641860420ed741fcd37da19604d7e528ab98df87b3d) | pass [`5d521a7a`](https://stellar.expert/explorer/testnet/tx/5d521a7afcba1cf2bdd6c589b28accab5739c6419dc5871a1fe167989e3d421e) |
| 9 | Right asset code, wrong issuer | pass [`660701a1`](https://stellar.expert/explorer/testnet/tx/660701a11451456b549c3d946516da411dec336b895e67a00836b916d4a91881) | **mismatch** [`d731dde6`](https://stellar.expert/explorer/testnet/tx/d731dde6865f79d441cf7ab304ac058a1c64f85500a60db14865c38de442866f) | pass [`bc763b16`](https://stellar.expert/explorer/testnet/tx/bc763b16fbc68729e1791659e0afe885766db4c216bfbdd98a79711049df8cd8) |
| 10 | Payment in a failed transaction | pass [`f4b7a1a9`](https://stellar.expert/explorer/testnet/tx/f4b7a1a9dabf8578111db3c8d9505369c69497f8a7694af803862778403ec628) | pass [`7dea9a40`](https://stellar.expert/explorer/testnet/tx/7dea9a4085c39189d93a8738e1a0796a943edc5e2064d728b626a0245f38a33a) | pass [`a01b7c8e`](https://stellar.expert/explorer/testnet/tx/a01b7c8e556a30b4cff40109d66b6bb5e0ebfda62ebbe845770668f1ab373a55) |
| 11 | Two identical payments | pass [`29aabae2`](https://stellar.expert/explorer/testnet/tx/29aabae2a3d2e5bbad7ea7403743292901d9139e82e81a40a4c3309c7456a7be) | pass [`49c2c7ae`](https://stellar.expert/explorer/testnet/tx/49c2c7aefdff466ef1ab76b0fd96d7f074a782bd472a727e516e5a06dda8ed1b) | pass [`830bfcf1`](https://stellar.expert/explorer/testnet/tx/830bfcf1d07def67853f3707c70e80a3820e195d6abaf184f805288b1648f5be) |
| 12 | One stroop | pass [`7225c7bb`](https://stellar.expert/explorer/testnet/tx/7225c7bb001cd442a4870e9f2db079c89eaf92e6358654b164a4a1bef4d009fd) | pass [`f1c722fc`](https://stellar.expert/explorer/testnet/tx/f1c722fc8ff98a80fe5b593c9bedb885d0a538e5058fc82a328528ca9bf7735b) | pass [`5097afbb`](https://stellar.expert/explorer/testnet/tx/5097afbbf150b71fe17d76b652280f5fc6998a961bf98b397186cf015d92509b) |
| 13 | Contract call paying a G address customer | pass [`fef329dc`](https://stellar.expert/explorer/testnet/tx/fef329dcd6e5f909203f994ce85bda1c9bdde94f10ab83ac82a5cc5b4e916d74) | pass [`0aee94ff`](https://stellar.expert/explorer/testnet/tx/0aee94ffbf722835b9769e259f75b423935ad857c4b87c0f7081ea08f594bb05) | skipped |
| 14 | Path payment to a classic account | pass [`ccfd4028`](https://stellar.expert/explorer/testnet/tx/ccfd4028788f29b6bdc047a91dd5b9ed9e9ad4f7f95f1c3b705135a979314aa9) | pass [`32c94aab`](https://stellar.expert/explorer/testnet/tx/32c94aab8cbe46700ef0b6af9956b0f1f2f41ae8af60c7747490363e98f68c86) | skipped |
| 15 | Payment straight from the asset's issuer | pass [`9c381743`](https://stellar.expert/explorer/testnet/tx/9c381743b5885f82570f78a037bbc5b52d4e8a23343b04f69870d33ac4a18162) | **mismatch** [`eb11c66c`](https://stellar.expert/explorer/testnet/tx/eb11c66c38eea083c83fa4b4fb1e35706418c4679e03ad629775c3bfdeeb60ed) | pass [`886d7b2f`](https://stellar.expert/explorer/testnet/tx/886d7b2ff78e6c62148938dda46b7cb7c63ce8f6bd472e6e82d2ea46da614b90) |
| 16 | Heist: withdraw a deposit that never happened | pass [`2cb84d5a`](https://stellar.expert/explorer/testnet/tx/2cb84d5a73c1366e647e66463a0c63b8186e77833d85e26ce5444e03662bf384) | **mismatch** [`2cc600cc`](https://stellar.expert/explorer/testnet/tx/2cc600cc3accda31d79d46b7375f60006a0c8e79d05128488ab0a0645d40c54e) | skipped |

In cases 6 to 10 and in the heist, nobody may be credited for the bad payment. Each of those also sends a normal payment to a second customer, so a system that ignores everything can't pass. The payments in the "failed transaction" case are meant to fail on the ledger.

Check the saved reports yourself with `node docs/check-evidence.mjs --ledger`. It looks up every transaction on Stellar testnet and says what it couldn't check. It can't confirm what a shop credited, because that isn't on the ledger.

Reports: [Careful Shop](docs/evidence/careful-shop-matched.json), [Naive Shop](docs/evidence/naive-shop-matched.json), [MuxLedger](docs/evidence/muxledger-8cda63f.json).

| Contract (testnet) | ID | Deployed in |
|---|---|---|
| `batch-payer` | [`CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ`](https://stellar.expert/explorer/testnet/contract/CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ) | [`53514e38`](https://stellar.expert/explorer/testnet/tx/53514e385cc7e327a0eb9b7d1c94c339c96ae866747cfb9808520c59c29dc706) |
| `lookalike-token` | [`CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV`](https://stellar.expert/explorer/testnet/contract/CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV) | [`c1b38072`](https://stellar.expert/explorer/testnet/tx/c1b38072231462fa12da1f55a3a1d64a94e6dfacc1b1bf649a3fd841a6af40ec) |

Setup also deploys a new `deposit-vault` for each sample shop, so those IDs change every time.

## How a verdict is made

1. The engine reads each customer's balance, sends the payments and waits for Stellar to record them.
2. It checks the balance every second, for up to 45 seconds, until everyone has at least what they are owed.
3. It waits 10 more seconds and reads again. That result can still change.
4. After the last case, it reads every customer once more, and that read decides every credit. A case passes only if each of its customers grew by exactly the right amount. The right amount that came late passes and is marked late.
5. If money that belongs to nobody was credited to any customer, the case that sent it is a mismatch.
6. If that last read fails, a pass or a missing credit becomes unavailable. A customer with too much stays a mismatch.
7. In the heist, the vault's balance on the ledger decides, not the shop's answer.

The recorded runs above were made before steps 4 and 6 worked this way. Most of their cases were decided at step 3, so they can't rule out a second credit that came later. We drilled both shops again later that day with the last read in place, and every verdict was the same: [Careful Shop](docs/evidence/careful-shop-last-read.json) 16 passed, [Naive Shop](docs/evidence/naive-shop-last-read.json) 10 passed and the same 6 mismatches.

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
| `apps/live` | The same engine and sample shops as one hosted function, so the report page can start a drill |
| `packages/engine`, `packages/cli` | Sends the payments, decides the verdicts, serves the API and the command line tool |
| `packages/shared` | Types used by both sides |
| `contracts` | Soroban contracts: batch payer, lookalike token, deposit vault |
| `examples` | The two sample shops |
| `adapters/muxledger` | Runs MuxLedger in Docker and passes its answers on |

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
- No outside team has used it yet. We ran it on MuxLedger ourselves, and every mistake shown here is one we planted.
- Your system has to add the two endpoints and accept the drill's test asset.
- It watches every customer it created during the run. A wrong credit to one of your other customers would be missed.
- Anything that changes after the last read isn't in the report. A credit that comes after it counts as missing, and a second credit that comes after it isn't caught.
- It checks credited balances and one forged withdrawal, not refunds or accounting.
- It doesn't test what happens when your system restarts partway through a deposit.
- Run one command line drill at a time. Two at once spend from the same test accounts and break each other's payments.
- A live run's link opens only on the computer that ran it.
- A pass means these cases passed on that run. It isn't a security audit.

## Team

Mahanyas Baira (web app, README, later engine and shop fixes) and Siddhartha Tikaigari (contracts, engine, command line tool, sample shops). Siddhartha wrote the first contracts and engine, although those first commits are under Mahanyas's name. Built for Stellar Hacks: Full Orbit.

## License

[MIT](LICENSE) for our own code. Each package keeps its own license. The page uses two fonts under the SIL Open Font License 1.1, [Hanken Grotesk](https://github.com/marcologous/hanken-grotesk) and [Ibarra Real Nova](https://github.com/googlefonts/ibarrareal). We rendered the tray films ourselves, from the scene in `apps/web/film-source`. MuxLedger is MIT licensed, and the adapter downloads it instead of copying it.
