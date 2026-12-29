# Paydrill

Paydrill checks that a Stellar deposit system credits the right customer. You point it at your system, it sends real testnet payments, including awkward and hostile ones, then it reads back what each customer was credited. You get a pass or fail report with a link to every transaction.

Protocol 30 gave Stellar contracts `W...` deposit addresses that carry a customer id. So a deposit can now arrive through a W address, an M address, a G address with a memo, or a plain contract address, and each one has its own way of going wrong. One mistake either loses a customer's money or credits a deposit that never happened. Other tools check deposits after the fact: [Libra](https://github.com/YakiUdoph/Libra) compares past deposits with your credits, and [Second Credit](https://github.com/vicarious-stack/stellar-second-credit) looks for one deposit credited twice. Paydrill goes first. It sends the bad cases to your running test system, so you find the bug before a customer does.

**Who it is for:** teams adding W address support, like exchanges, anchors, payment processors, wallet backends and invoice apps.

> **Status, 2026-12-28.** All 12 scenarios run on live Stellar testnet from the web app and the command line. See [Contract IDs and evidence](#contract-ids-and-evidence).

## How to run

You need Node 22.12 or newer, pnpm, and an internet connection.

```sh
pnpm install
pnpm demo
```

Then open http://127.0.0.1:4200, pick a sample target or enter your own address, and press **Start drill**.

The first run creates and funds its own testnet accounts, so you don't need any keys or environment variables.

## Test your own system

Add two endpoints to a **testnet** copy of your deposit system. Don't expose them in production, they create customers and show balances without a login.

**Create a customer and return their deposit addresses**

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

Leave out any address kind you don't support. Those scenarios are skipped, not failed.

**Return what a customer has been credited in total**

```http
GET /drill/customers/:id/balance
```

```json
{ "creditedStroops": "123" }
```

Send amounts as strings of whole stroops (one stroop is 0.0000001). JSON numbers lose precision above 2^53.

## Scenarios

| # | Payment | What should happen |
|---|---|---|
| 1 | Exact payment to a W address | The customer is credited the exact amount |
| 2 | W address with an id above 2^53 | The right customer is credited, the id isn't rounded |
| 3 | Two customers paid in one transaction, through our batch payer contract | Both are credited |
| 4 | M address on a classic account | The customer is credited |
| 5 | G address with a memo id | The customer is credited |
| 6 | Plain contract address with no id | Nobody is credited |
| 7 | Unknown id | Nobody is credited |
| 8 | Lookalike token contract that emits the same event shape | Nobody is credited |
| 9 | Right asset code from the wrong issuer | Nobody is credited |
| 10 | Failed transaction | Nobody is credited |
| 11 | Two identical payments | Both are credited, once each |
| 12 | One stroop | The customer is credited one stroop |

This is the plan from [the brief](docs/BRIEF.md). If the network makes one impossible as written, the change and the reason get recorded there.

## Architecture

```mermaid
flowchart LR
  web["Web app<br/>apps/web, port 4200"] -- "start a run, read the report" --> engine["Engine<br/>packages/engine, port 4100"]
  engine -- "live events (SSE)" --> web
  engine -- "create customers, read balances" --> target["Your deposit system"]
  engine -- "send payments" --> testnet["Stellar testnet"]
  testnet -- "deposits" --> target
```

| Folder | What it is |
|---|---|
| `apps/web` | React app to start a drill, watch it live and read the report |
| `packages/shared` | Types for events, results and reports, shared by both sides |
| `packages/engine`, `packages/cli` | Runs the scenarios and serves the API |
| `contracts` | Contracts the scenarios need, like the batch payer and the lookalike token |
| `examples` | Sample targets |

Each run has its own address, `/runs/:id`. Opening it loads the saved report and then replays the run's events, so a refresh or a dropped connection doesn't lose results. Amounts stay strings or BigInt the whole way, never floats.

## Work on the web app

```sh
pnpm --filter @paydrill/web dev        # needs the engine on port 4100
pnpm --filter @paydrill/web dev:mock   # no engine needed
pnpm --filter @paydrill/web test
pnpm --filter @paydrill/web typecheck
pnpm --filter @paydrill/web build
```

The browser calls the engine directly, so the engine has to allow requests from `http://127.0.0.1:4200` (CORS), including the `POST` with a JSON body.

`dev:mock` uses made-up results. It shows a MOCK banner on every page, its hashes start with `MOCK-`, it never links to an explorer, and it can't be built for production. The pictures in [`docs/screenshots`](docs/screenshots) come from it, so they show the interface and not real test results.

![Mock run in progress, with made-up results](docs/screenshots/mock-live-desktop-light.png)

## Contract IDs and evidence

Everything here is on Stellar testnet.

| Contract | ID | Deploy transaction |
|---|---|---|
| `batch-payer` | [`CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ`](https://stellar.expert/explorer/testnet/contract/CDLZYQESYSU3IIORWDP775QR457TZHZGQPGKIIWVFZUS5WGPSV3O4WXZ) | [`53514e38`](https://stellar.expert/explorer/testnet/tx/53514e385cc7e327a0eb9b7d1c94c339c96ae866747cfb9808520c59c29dc706) |
| `lookalike-token` | [`CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV`](https://stellar.expert/explorer/testnet/contract/CC52GHHDVRL6QFYOW2BCCUZGB6IQ4Y2VE76LGUTRPVT4JHZFKP74KMOV) | [`c1b38072`](https://stellar.expert/explorer/testnet/tx/c1b38072231462fa12da1f55a3a1d64a94e6dfacc1b1bf649a3fd841a6af40ec) |

`pnpm demo` also deploys one `deposit-vault` for each sample shop, so those IDs are different on every setup.

These are the results of one saved run against each sample shop. We wrote both shops, and the naive one has mistakes left in on purpose. Full reports: [careful shop](docs/evidence/careful-shop.json), [naive shop](docs/evidence/naive-shop.json).

| Scenario | Careful shop | Naive shop | Transactions (naive shop run) |
|---|---|---|---|
| Exact payment to a W address | pass | pass | [`3f73aaea`](https://stellar.expert/explorer/testnet/tx/3f73aaeae781d751bbb9fc561333bf91fe163819127293a46e3746580a3ee162) |
| Id above 2^53 | pass | fail | [`675cdcdf`](https://stellar.expert/explorer/testnet/tx/675cdcdf7953ddb4276d1b9b2550a6988a6242aa8537e87a8e8c3e75e495f6cb) [`f918e019`](https://stellar.expert/explorer/testnet/tx/f918e019818e84349dc55e873f8cfafa108235eef77b6d597e6651206682ae99) |
| Two customers paid in one transaction | pass | fail | [`965f0502`](https://stellar.expert/explorer/testnet/tx/965f050250adf2418537e0bed51159d2440df6c1fddd7658cd286da4d7d0e62f) |
| Payment to an M address on a classic account | pass | pass | [`cb1900e5`](https://stellar.expert/explorer/testnet/tx/cb1900e52cf68af18bbe6d6e48b1ac162bb80f03e96da8dad98be21316628337) |
| Payment to a G address with a memo id | pass | pass | [`5f751d1c`](https://stellar.expert/explorer/testnet/tx/5f751d1c340f539356415922fd11ed00ffad5849f9f03a3107977aaef4fc994b) |
| Plain contract address with no id | pass | pass | [`51a6c285`](https://stellar.expert/explorer/testnet/tx/51a6c2851fc909e6961662cdc4a8ffe6e35045d363ce11401aff18a009e4aa49) [`455e8952`](https://stellar.expert/explorer/testnet/tx/455e89527034397d0ad242b565787a9865a13e6bbaf66b3db21b256382962fa3) |
| Id that belongs to nobody | pass | pass | [`8f9cb129`](https://stellar.expert/explorer/testnet/tx/8f9cb1297de0e75a30ad9e5e26a777edc67425bdf27ae9350a072f17436a6575) [`7037bf75`](https://stellar.expert/explorer/testnet/tx/7037bf75dda9cf0b42ec926d78932a5a64c94d05713a173c681f9932fb05a348) [`03672749`](https://stellar.expert/explorer/testnet/tx/03672749a86adb044f0015c0c0317d2b1e7d00e47b0b78b91143bf0af71d591f) |
| Fake transfer event from a lookalike token | pass | fail | [`36b10412`](https://stellar.expert/explorer/testnet/tx/36b10412769538eb8d32c9adc0305bc181515093f5573c377daf216a58aec8fc) [`514de79e`](https://stellar.expert/explorer/testnet/tx/514de79e1605ca059e58dfc6f7f3691e5fd4b22f9a8e05cd102080e7039b225e) [`e935495a`](https://stellar.expert/explorer/testnet/tx/e935495a7e8864d90dc10a16830d7b8ee5cfae208f7c828fd40dc9dd6424abb2) |
| Right asset code, wrong issuer | pass | fail | [`c4dfe1b3`](https://stellar.expert/explorer/testnet/tx/c4dfe1b3a8d002942af0ab6a857c2717a145829c2f2f6f1744562dea0aab095e) [`6670a399`](https://stellar.expert/explorer/testnet/tx/6670a399c138aeea2de0bfe94ef308751b8df0dfbdbe9f6f2b2e971311a59404) |
| Payment in a failed transaction | pass | pass | [`934380b0`](https://stellar.expert/explorer/testnet/tx/934380b0e40692ad3c331be0a1d4cda883509cbbfb145767701f49c2783e1756) [`33f2e141`](https://stellar.expert/explorer/testnet/tx/33f2e1411f82ec3c20397890ddfadc8f06bdcedc7ee46a5aa078d76c2feb6ba2) [`c50f65b0`](https://stellar.expert/explorer/testnet/tx/c50f65b0bda669f4865c9ba0d8c3896a68add5018188af55b4bcfdea6ea49443) |
| Two identical payments | pass | pass | [`a9ee4f5d`](https://stellar.expert/explorer/testnet/tx/a9ee4f5dfa8d96483afbf7eab63070553466a4a173350836c19603478ea1a863) [`3728f102`](https://stellar.expert/explorer/testnet/tx/3728f1022974a1e43228559b82a2bff53e005f7b2f64dfb14f2908cf96029d90) |
| One stroop | pass | pass | [`19a04f4f`](https://stellar.expert/explorer/testnet/tx/19a04f4f5ab161b0da49a818471f4f0ea1aef428186ab3435a6901e730885982) |

The payments in the "failed transaction" scenario are meant to fail on the ledger.

## Limits

- Testnet only.
- Run one command line drill at a time. Two at once spend from the same test accounts and break each other's payments.
- It doesn't test what happens when your system restarts partway through a deposit.
- The target has to accept the test asset that `pnpm setup:testnet` creates. If it doesn't, the drill stops before it pays anything.
- Each scenario only watches the customers it created. A wrong credit to one of the target's other customers would be missed.
- A pass means these scenarios passed on that run. It isn't a security audit.
- It checks credited balances only, not withdrawals, refunds or accounting.
- The target has to add the two drill endpoints, so Paydrill can't test a system from the outside.
- A run link opens only on a computer where the engine that ran it is running, because the web app always talks to `127.0.0.1:4100`.

## Team

Mahanyas (web app, README, demo) and Siddhartha (contracts, engine, CLI, sample targets). Built for Stellar Hacks: Full Orbit.

## License

[MIT](LICENSE)
