import { useState } from "react";
import type { ScenarioResult } from "@paydrill/shared";
import { RecordedScenarios, VerdictLabel } from "../src/components/scenario-list.tsx";
import { Transactions } from "../src/components/transactions.tsx";
import { describeDifference, formatStroopCount } from "../src/lib/amount.ts";
import { developerCheck } from "../src/lib/developer-checks.ts";
import { formatRunTime } from "../src/lib/report.ts";
import { countVerdicts, summarizeVerdicts } from "../src/lib/run-state.ts";
import { carefulShop, naiveShop, type Recording } from "./recordings.ts";

const REPOSITORY = "https://github.com/mahanyasbaira/paydrill";
const recordings = [naiveShop, carefulShop];

const resultOf = ({ report }: Recording, id: string) => report.results.find((result) => result.id === id);

const tally = ({ report }: Recording) =>
  summarizeVerdicts(countVerdicts(report.results.map((result) => ({ result }))));

export function JudgePage() {
  return (
    <>
      <header className="site-header">
        <span className="wordmark">Paydrill</span>
        <span>Recorded run, Stellar testnet</span>
      </header>
      <main className="judge">
        <section className="opening">
          <h1>Stellar recorded the payment. Did the right customer get the right credit?</h1>
          <p className="lead">
            Paydrill is a release check for teams adding Stellar deposit addresses. It sends real testnet payments to a
            test copy of your system, then compares the credit each customer got with what was paid.
          </p>
          <p className="recorded">
            Recorded {formatRunTime(naiveShop.report.startedAt)} against two sample shops we wrote. Nothing on this page
            is live.
          </p>
        </section>
        <IssuerPayment />
        <TwoMoreDeposits />
        <AllCases />
        <Reading />
      </main>
    </>
  );
}

function IssuerPayment() {
  return (
    <section aria-labelledby="issuer-heading">
      <h2 id="issuer-heading">A payment from the asset's issuer went missing</h2>
      <div className="observations">
        {recordings.map((recording) => (
          <Observation key={recording.name} recording={recording} result={resultOf(recording, "issuer-payment")} />
        ))}
      </div>
      <div className="explain">
        <p>
          These are two separate runs with different amounts. Compare each shop with its own payment, not with the other
          shop.
        </p>
        <p>
          <strong>Why it happens.</strong> When an asset's issuer sends it, new units are created, so Stellar reports a{" "}
          <code>mint</code> event. A payment between ordinary accounts is a <code>transfer</code> event. Naive Shop only
          listens for <code>transfer</code>. Careful Shop reads both.
        </p>
        <p>
          <strong>What to check in your code.</strong> {developerCheck("issuer-payment")}
        </p>
      </div>
    </section>
  );
}

function Observation({ recording, result }: { recording: Recording; result: ScenarioResult | undefined }) {
  const credit = result?.credits[0];
  if (!result || !credit) {
    return (
      <article className="observation">
        <h3>{recording.name}</h3>
        <p>This report has no figures for this case.</p>
      </article>
    );
  }
  return (
    <article className="observation" data-status={result.verdict}>
      <div className="scenario-heading">
        <h3>{recording.name}</h3>
        <VerdictLabel status={result.verdict} />
      </div>
      <p className="why">{recording.about}</p>
      <dl className="figures">
        <div>
          <dt>Paid on Stellar</dt>
          <dd>
            {formatStroopCount(credit.expected)} <small>stroops</small>
          </dd>
        </div>
        <div className="reported">
          <dt>Reported by shop</dt>
          <dd>
            {formatStroopCount(credit.observed)} <small>stroops</small>
          </dd>
        </div>
        <div className="gap">
          <dt>Difference</dt>
          <dd>{describeDifference(credit.expected, credit.observed)}</dd>
        </div>
      </dl>
      <Transactions hashes={result.txHashes} />
    </article>
  );
}

function TwoMoreDeposits() {
  const ids = ["w-address", "two-customers-one-transaction"];
  const results = ids.map((id) => resultOf(naiveShop, id)).filter((result) => result !== undefined);
  const carefulPassed = ids.every((id) => resultOf(carefulShop, id)?.verdict === "pass");
  return (
    <section aria-labelledby="more-heading">
      <h2 id="more-heading">Two more deposits to Naive Shop</h2>
      <p>
        Protocol 30 gave contracts <code>W</code> addresses, which carry a customer id inside the address. Naive Shop
        reads a simple one correctly. When a contract pays two customers in one transaction, it credits only the first.
        {carefulPassed && " Careful Shop passed both cases in its own run."}
      </p>
      <RecordedScenarios results={results} />
    </section>
  );
}

function AllCases() {
  const [selected, setSelected] = useState(naiveShop);
  const { report } = selected;
  return (
    <section aria-labelledby="all-heading">
      <h2 id="all-heading">All {report.results.length} cases</h2>
      <fieldset className="shops">
        <legend className="visually-hidden">Show results for</legend>
        {recordings.map((recording) => (
          <label key={recording.name}>
            <input
              type="radio"
              name="shop"
              checked={recording === selected}
              onChange={() => setSelected(recording)}
            />
            <span>
              <strong>{recording.name}</strong>
              {tally(recording)}
            </span>
          </label>
        ))}
      </fieldset>
      <dl className="facts">
        <Fact name="Target" value={`${report.targetUrl} on our computer`} />
        <Fact name="Started" value={formatRunTime(report.startedAt)} />
        <Fact name="Finished" value={report.finishedAt ? formatRunTime(report.finishedAt) : "Not recorded"} />
        <Fact name="Asset" value={report.metadata.asset ?? "Not recorded in this report"} />
        <Fact name="Engine" value={report.metadata.engineCommit ?? "Commit not recorded in this report"} />
      </dl>
      <p className="hint">Amounts are in stroops. One stroop is 0.0000001 of the test asset.</p>
      <RecordedScenarios key={selected.name} results={report.results} />
    </section>
  );
}

const Fact = ({ name, value }: { name: string; value: string }) => (
  <div>
    <dt>{name}</dt>
    <dd>{value}</dd>
  </div>
);

function Reading() {
  return (
    <section aria-labelledby="reading-heading" className="reading">
      <h2 id="reading-heading">How to read this</h2>
      <dl className="meanings">
        <div>
          <dt>Passed</dt>
          <dd>Every customer we watched was credited exactly what they were owed.</dd>
        </div>
        <div>
          <dt>Mismatch</dt>
          <dd>The shop reported more or less than a customer was owed.</dd>
        </div>
        <div>
          <dt>Unavailable</dt>
          <dd>Something stopped the check, such as a network problem. It says nothing about the shop.</dd>
        </div>
        <div>
          <dt>Skipped</dt>
          <dd>The shop doesn't offer the kind of address this case needs.</dd>
        </div>
      </dl>
      <p>
        A transaction link proves what happened on Stellar. The credit figures come from each shop's own balance
        endpoint, and Paydrill can't check a shop's database. We only watched the customers created for each case, so a
        wrong credit to anyone else would be missed. A pass covers these cases on this run. It isn't a security audit.
      </p>
      <h3>Check the data</h3>
      <div className="actions">
        {recordings.map(({ name, file, fileName }) => (
          <a key={name} className="button button-plain" href={file} download={fileName}>
            Download {name} JSON
          </a>
        ))}
      </div>
      <h3>Run it yourself</h3>
      <p>
        The live drill is a separate local app. Clone <a href={REPOSITORY}>the Paydrill repository</a>, then run{" "}
        <code>pnpm install</code> and <code>pnpm demo</code>.
      </p>
    </section>
  );
}
