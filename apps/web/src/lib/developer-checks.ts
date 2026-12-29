const CHECKS: Record<string, string> = {
  "w-address": "Read the customer id from the transfer event's to_muxed_id field.",
  "large-id": "Keep ids as strings or 64-bit integers from the event to the database, never as JavaScript numbers.",
  "two-customers-one-transaction": "Use the event id, not the transaction hash, to decide whether a deposit was already credited.",
  "m-address": "Decode the id inside the M address and look the customer up by it.",
  "g-address-memo": "Match the transaction's memo id to the customer.",
  "no-id": "Hold deposits that arrive without an id for review instead of guessing the customer.",
  "unknown-id": "Hold deposits for ids you never issued instead of crediting the closest match.",
  "lookalike-token": "Accept events only from your asset's own contract ID, whatever the event says it is.",
  "wrong-issuer": "Compare the asset's issuer or contract ID as well as its code.",
  "failed-transaction": "Credit only transactions the ledger marked as successful.",
  "identical-payments": "Treat two payments of the same amount as two deposits when their event ids differ.",
  "one-stroop": "Store amounts as whole stroops so the smallest payment isn't rounded away.",
  "contract-call-to-memo-address": "Accept the id from an M address as well as from a memo, because contract calls can't carry a memo.",
  "path-payment": "Watch path payment operations, or the asset's transfer events, as well as plain payments.",
  "issuer-payment": "Listen for mint events as well as transfer events from your asset's contract.",
  heist: "Check the asset's contract ID before crediting, and check the vault's real balance before paying anything out.",
};

/** One thing to look at in the deposit code, or null for a scenario newer than this page. */
export const developerCheck = (scenarioId: string): string | null => CHECKS[scenarioId] ?? null;

const EXPLANATIONS: Record<string, string> = {
  "issuer-payment":
    "When an asset's issuer sends it, new units are created, so Stellar reports a mint event. A payment between ordinary accounts is a transfer event. Code that only listens for transfers never sees this deposit.",
};

/** A longer reason where one sentence isn't enough. */
export const explanation = (scenarioId: string): string | null => EXPLANATIONS[scenarioId] ?? null;
