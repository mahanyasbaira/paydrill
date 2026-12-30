/** The whole live drill in one Vercel function: the engine, a sample shop and the turn. */
import { openCarefulShop } from "@paydrill/careful-shop";
import { loadConfig, openTestnetLanes, openTestnetLedger, runDrill } from "@paydrill/engine";
import { openNaiveShop } from "@paydrill/naive-shop";
import type { DrillEvent } from "@paydrill/shared";
import { Keypair } from "@stellar/stellar-sdk";
import { waitUntil } from "@vercel/functions";
import { createLiveApi, type Shop } from "./api.ts";
import { openLedgerNote } from "./ledger-note.ts";
import { takeTurn } from "./turn.ts";

/** Filled in by build.mjs. */
declare const ENGINE_COMMIT: string | undefined;

const RUNS_PER_DAY = 150;
const RUNS_PER_VISITOR_PER_HOUR = 6;
const OPEN_SHOP = { naive: openNaiveShop, careful: openCarefulShop };

async function drill(shop: Shop, onEvent: (event: DrillEvent) => void) {
  const config = loadConfig();
  const [lanes, ledger, { url, close }] = await Promise.all([
    openTestnetLanes(config),
    openTestnetLedger(config),
    OPEN_SHOP[shop](0),
  ]);
  try {
    return await runDrill({
      targetUrl: url,
      lanes,
      ledger,
      asset: config.asset,
      engineCommit: typeof ENGINE_COMMIT === "string" ? ENGINE_COMMIT : undefined,
      onEvent,
    });
  } finally {
    close();
  }
}

const setting = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

export default createLiveApi({
  origins: setting("PAYDRILL_LIVE_ORIGINS").split(","),
  runsPerVisitorPerHour: RUNS_PER_VISITOR_PER_HOUR,
  takeTurn: async () =>
    takeTurn(await openLedgerNote(loadConfig().rpcUrl, Keypair.fromSecret(setting("PAYDRILL_TURN_SECRET"))), RUNS_PER_DAY),
  drill,
  keepAlive: waitUntil,
});
