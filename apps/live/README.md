# The hosted drill

One function that runs a full drill against one of our sample shops and streams it to the report page. It uses the same engine and shops as `pnpm demo`.

- **It only drills our own shops.** A visitor picks `naive` or `careful` and can't give it an address, so it can't be pointed at someone else's system. To drill your own, run Paydrill on your computer.
- **One drill at a time.** Drills share their payer accounts. A note on a testnet account says who has the turn, and the ledger accepts only one change to it at a time. Nobody has to run a database.
- **A drill that crashes** gives up its turn after 310 seconds, which is longer than the function can live.
- **Limits:** 150 drills a day, and about 6 an hour for each visitor.
- **Its own accounts.** `.env.live` is separate from `.env`, so it never disturbs a drill on your computer.

## Try it on your computer

```sh
pnpm --filter @paydrill/live run setup   # once, writes .env.live
pnpm --filter @paydrill/live start       # http://127.0.0.1:4400/api/drill
VITE_LIVE_URL=http://127.0.0.1:4400/api/drill pnpm --filter @paydrill/web judge:build
pnpm --filter @paydrill/web judge:preview
```

## Put it online

It is built for Vercel, where a function may run for 300 seconds. A drill takes about 80. From `apps/live`:

```sh
vercel link                            # once
bash save-settings.sh                  # copies .env.live to the project, testnet keys only
pnpm build && vercel deploy --prebuilt --prod
```

Then build the page with `VITE_LIVE_URL` set to the function's address. The page's own site has to be in `PAYDRILL_LIVE_ORIGINS`. Without `VITE_LIVE_URL` the page is only the recorded report.
