# MuxLedger adapter

Lets Paydrill drill [MuxLedger](https://github.com/0xuser64bit/MuxLedger), an open-source invoicing system we did not write. MuxLedger is MIT licensed, and none of its code is copied here.

## Run it
You need Docker running, and `pnpm setup:testnet` done once.

```bash
pnpm muxledger
```

The first start takes a few minutes, because Docker builds MuxLedger. When it says it is ready, run this in a second terminal:

```bash
pnpm drill --target http://127.0.0.1:4301
```

## Who does what
| MuxLedger | The adapter |
|---|---|
| Picks each customer's `W...` address | Passes the address on |
| Reads the ledger and decides who gets credited | Passes on `receivedAmountMinor` unchanged |

The adapter never looks at a payment. If MuxLedger is down, it returns an error, not a zero balance.

## Result
On 29 December 2026, MuxLedger passed all 11 scenarios it supports. The other 5 were skipped: it has no classic account addresses, and the adapter offers no withdrawals. See the [saved report](../../docs/evidence/muxledger-8cda63f.json).

This covers only these scenarios. It is not a security audit.

## Repeat it exactly
- MuxLedger commit `8cda63fa8b94469dc7a15fcc1a580d1c6e5a134a`, built with its own `apps/api/Dockerfile` and `pnpm-lock.yaml`. The Node 26 base image is not pinned, so it can change.
- Its own treasury contract, SHA-256 `2be877d2…d603e1`, deployed again on every start.
- The settings are in `src/container.ts`.

The container gets none of our files or keys. It does have network access, because it has to read testnet.
