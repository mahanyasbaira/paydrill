import { Keypair } from "@stellar/stellar-sdk";
import { expect, test } from "vitest";
import { loadVaultAdmin } from "../src/config.ts";

test("a broken vault key names the setting and never the value", () => {
  const broken = `${Keypair.random().secret().slice(0, -2)}AA`;
  const load = () => loadVaultAdmin("CAREFUL", { PAYDRILL_CAREFUL_SECRET: broken });
  expect(load).toThrow("PAYDRILL_CAREFUL_SECRET is not a valid secret key");
  expect(load).not.toThrow(broken);
});
