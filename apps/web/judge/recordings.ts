import careful from "../../../docs/evidence/careful-shop-16-scenarios.json";
import carefulFile from "../../../docs/evidence/careful-shop-16-scenarios.json?url";
import naive from "../../../docs/evidence/naive-shop-16-scenarios.json";
import naiveFile from "../../../docs/evidence/naive-shop-16-scenarios.json?url";
import muxLedgerReport from "../../../docs/evidence/muxledger-8cda63f.json";
import muxLedgerFile from "../../../docs/evidence/muxledger-8cda63f.json?url";
import type { ScenarioResult } from "@paydrill/shared";
import { readReport, type RecordedReport } from "../src/lib/report.ts";

export interface Recording {
  name: string;
  about: string;
  report: RecordedReport;
  /** The untouched evidence file, for download. */
  file: string;
  fileName: string;
}

export const naiveShop: Recording = {
  name: "Naive Shop",
  about: "A sample we wrote, with realistic mistakes left in on purpose.",
  report: readReport(naive),
  file: naiveFile,
  fileName: "naive-shop-16-scenarios.json",
};

export const carefulShop: Recording = {
  name: "Careful Shop",
  about: "A sample we wrote to show correct handling.",
  report: readReport(careful),
  file: carefulFile,
  fileName: "careful-shop-16-scenarios.json",
};

/** Software we didn't write, run unchanged at a fixed commit. */
export const muxLedger: Recording = {
  name: "MuxLedger",
  about: "Open-source invoicing for Stellar, written by someone else.",
  report: readReport(muxLedgerReport),
  file: muxLedgerFile,
  fileName: "muxledger-8cda63f.json",
};

export const recordings: readonly Recording[] = [naiveShop, carefulShop];

export const resultOf = ({ report }: Recording, id: string): ScenarioResult | undefined =>
  report.results.find((result) => result.id === id);
