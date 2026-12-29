# Paydrill

Paydrill checks that a Stellar deposit system credits the right customer. You point it at your system, it sends real testnet payments, including awkward and hostile ones, then it reads back what each customer was credited. You get a pass or fail report with a link to every transaction.

Protocol 30 gave Stellar contracts `W...` deposit addresses that carry a customer id. So a deposit can now arrive through a W address, an M address, a G address with a memo, or a plain contract address, and each one has its own way of going wrong. One mistake either loses a customer's money or credits a deposit that never happened. The tools we found replay old ledger data offline. We didn't find one that checks who actually got credited.

**Who it is for:** teams adding W address support, like exchanges, anchors, payment processors, wallet backends and invoice apps.

> **Status, 2026-12-28.** This branch has the web app and its mock engine. The engine, contracts and `pnpm demo` are being built on `siddhartha/engine` and aren't merged here yet. The web app hasn't been run against the real engine yet. See [Contract IDs and evidence](#contract-ids-and-evidence).

## How to run

You need Node 22.12 or newer, pnpm, and an internet connection.

```sh
pnpm install
pnpm demo
```

Then open http://127.0.0.1:4200, pick a sample target or enter your own address, and press **Start drill**.

`pnpm demo` comes from the engine branch, so it works only after that branch is merged.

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
| `packages/engine`, `packages/cli` | Runs the scenarios and serves the API (engine branch) |
| `contracts` | Contracts the scenarios need, like the batch payer and the lookalike token (engine branch) |
| `examples` | Sample targets (engine branch) |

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

> **TODO, fill in from `siddhartha/engine` before submitting. Nothing here is verified yet.**
>
> - [ ] Batch payer contract ID (testnet):
> - [ ] Lookalike token contract ID (testnet):
> - [ ] Any other contract IDs:
> - [ ] Transaction hash for each scenario, from a real run:
> - [ ] Report from a full run against a sample target:
> - [ ] `pnpm demo` checked on a clean clone:

## Limits

- Testnet only.
- A pass means these scenarios passed on that run. It isn't a security audit.
- It checks credited balances only, not withdrawals, refunds or accounting.
- The target has to add the two drill endpoints, so Paydrill can't test a system from the outside.
- A run link opens only on a computer where the engine that ran it is running, because the web app always talks to `127.0.0.1:4100`.

## Team

Mahanyas (web app, README, demo) and Siddhartha (contracts, engine, CLI, sample targets). Built for Stellar Hacks: Full Orbit.

## License

[MIT](LICENSE)
