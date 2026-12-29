import type { ScenarioInfo } from "@paydrill/shared";
import { lookalikeToken, wrongIssuer } from "./counterfeit-deposits.ts";
import { failedTransaction } from "./failed-transaction.ts";
import { gAddressWithMemo, mAddress, oneStroop, wAddress } from "./genuine-payments.ts";
import { largeId } from "./large-id.ts";
import { identicalPayments, twoCustomersOneTransaction } from "./multiple-deposits.ts";
import { contractCallToMemoAddress, issuerPayment, pathPayment } from "./other-routes.ts";
import { heist } from "./heist.ts";
import type { Scenario } from "./scenario.ts";
import { noId, unknownId } from "./unassigned-deposits.ts";

/** In the order of docs/BRIEF.md. */
export const SCENARIOS: readonly Scenario[] = [
  wAddress,
  largeId,
  twoCustomersOneTransaction,
  mAddress,
  gAddressWithMemo,
  noId,
  unknownId,
  lookalikeToken,
  wrongIssuer,
  failedTransaction,
  identicalPayments,
  oneStroop,
  contractCallToMemoAddress,
  pathPayment,
  issuerPayment,
  heist,
];

export const describeScenario = ({ id, title, why }: Scenario): ScenarioInfo => ({ id, title, why });
