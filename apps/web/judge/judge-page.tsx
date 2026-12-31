import { IconBrandGithub, IconCopy, IconDownload, IconPlayerPlay } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Toaster } from "sonner";
import { CaseInspector } from "../src/components/case-inspector.tsx";
import { Segmented } from "../src/components/segmented.tsx";
import { StatusIcon } from "../src/components/status.tsx";
import { TopBar } from "../src/components/top-bar.tsx";
import { defaultCase, type Case } from "../src/lib/cases.ts";
import { copy } from "../src/lib/copy.ts";
import { assetCode, describeLastRead, describeTiming, formatRunTime } from "../src/lib/report.ts";
import { countVerdicts, summarizeVerdicts, type ScenarioStatus } from "../src/lib/run-state.ts";
import { muxLedger, naiveShop, recordings, type Recording } from "./recordings.ts";
import { well } from "./film-files.ts";
import { Addresses } from "./addresses.tsx";
import { Heist } from "./heist.tsx";
import { LiveDrill } from "./live-drill.tsx";
import { SoundButton } from "./sound/sound-button.tsx";
import { Tray } from "./tray.tsx";

/** Set when building, once the repository is public. Until then a link would only show visitors a 404. */
const REPOSITORY: string | undefined = import.meta.env.VITE_REPOSITORY;
/** Where the hosted drill is, set when building. Without it the page is only the recorded report. */
const LIVE_URL: string | undefined = import.meta.env.VITE_LIVE_URL;
const FILM = "https://youtu.be/B5fh161QBHM";
const LEAD = "issuer-payment";
const names = recordings.map(({ name }) => name);

/** The lead case comes first in its group, because it's the one the page opens on. */
const casesIn = ({ report }: Recording): Case[] =>
  report.results
    .map((result) => ({ info: result, started: true, txHashes: result.txHashes, result, status: result.verdict }))
    .sort((a, b) => Number(b.info.id === LEAD) - Number(a.info.id === LEAD));

export function JudgePage() {
  const [shop, setShop] = useState(naiveShop.name);
  const [picked, setPicked] = useState(LEAD);
  const recording = recordings.find(({ name }) => name === shop)!;
  const cases = casesIn(recording);
  const selected = cases.find(({ info }) => info.id === picked) ?? defaultCase(cases)!;

  // The browser looks for the link's section before React has drawn it.
  useEffect(() => {
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
  }, []);

  const open = (id: string) => {
    // Rendered now, so the heading that takes the focus is the new one.
    flushSync(() => setPicked(id));
    const inspector = document.querySelector("#cases .inspector");
    inspector?.scrollIntoView();
    inspector?.querySelector<HTMLElement>(".detail h3")?.focus({ preventScroll: true });
  };

  return (
    <>
      <TopBar home={<span className="wordmark">Paydrill</span>}>
        {LIVE_URL && (
          <a className="button button-text" href="#live">
            Run a drill
          </a>
        )}
        <a className="button button-text" href={FILM} target="_blank" rel="noreferrer">
          <IconPlayerPlay size={18} stroke={1.75} aria-hidden />
          <span className="bar-word">Film</span>
          <span className="visually-hidden">, opens on YouTube in a new tab</span>
        </a>
        <SoundButton />
        {REPOSITORY && (
          <a className="button button-text" href={REPOSITORY}>
            <IconBrandGithub size={18} stroke={1.75} aria-hidden />
            <span className="bar-word">Source</span>
          </a>
        )}
      </TopBar>
      <Tray shop={shop} onShop={setShop} onOpen={open} />

      <main className="page">
        {LIVE_URL && <LiveDrill url={LIVE_URL} />}
        <section id="cases" aria-labelledby="cases-heading">
          <header className="section-header">
            <h2 id="cases-heading">{recording.report.results.length} ways to get a deposit wrong</h2>
            <p>
              Recorded {formatRunTime(recording.report.startedAt)} on Stellar testnet, against two sample shops we wrote. Naive Shop has
              mistakes left in on purpose. Both were paid the same amounts.
            </p>
          </header>
          <Key />
          <CaseInspector
            cases={cases}
            selected={selected}
            onSelect={setPicked}
            lead={selected}
            toolbar={
              <>
                <Segmented label="Sample shop" value={shop} options={names} onChange={setShop} />
                <p>{summarizeVerdicts(countVerdicts(recording.report.results.map((result) => ({ result }))))}</p>
                <a className="button button-gray" href={recording.file} download={recording.fileName}>
                  <IconDownload size={18} stroke={1.75} aria-hidden />
                  Download JSON
                </a>
              </>
            }
          />
        </section>

        <Outside />
        <Connect />
        <Addresses open={open} />
        <Heist shop={shop} onShop={setShop} />
        <Reading recording={recording} />
      </main>
      <footer className="page-footer">
        <p>Built by Mahanyas Baira and Siddhartha Tikaigari for Stellar Hacks: Full Orbit.</p>
        {REPOSITORY && <a href={REPOSITORY}>Source on GitHub</a>}
      </footer>
      <Toaster position="bottom-center" />
    </>
  );
}

const KEY = [
  ["coin", "One gold coin", "Handled correctly, including when the right credit was nothing."],
  ["empty", "Empty", "The ledger has the payment, and the shop reported no credit for it."],
  ["fake", "Grey slug", "Credited for a token that isn't the real asset."],
  ["extra", "Two coins", "Credited with a payment meant for a different id as well."],
] as const;

/** What each kind of well in the film stands for. */
function Key() {
  return (
    <ul className="key" aria-label="How to read the tray">
      {KEY.map(([kind, name, meaning]) => (
        <li key={kind}>
          <img src={well(kind)} alt="" width={400} height={312} loading="lazy" onError={({ currentTarget }) => (currentTarget.hidden = true)} />
          <h3>{name}</h3>
          <p>{meaning}</p>
        </li>
      ))}
    </ul>
  );
}

const WORDS = ["None", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine"];

/** Shows that the drill works with software that isn't ours. A pass covers these cases and nothing more. */
function Outside() {
  const { report, file, fileName } = muxLedger;
  const { pass, skipped } = countVerdicts(report.results.map((result) => ({ result })));
  return (
    <section className="columns" aria-labelledby="outside-heading">
      <h2 id="outside-heading">
        MuxLedger passed {pass} supported checks. {WORDS[skipped] ?? skipped} were skipped.
      </h2>
      <div className="prose">
        <p>
          MuxLedger is open-source invoicing for Stellar, built by someone else. We ran an unchanged copy on our own computer on{" "}
          {formatRunTime(report.startedAt)}, to see whether Paydrill works with software we didn't write. Its team wasn't involved.
        </p>
        <p>
          Four of the skipped cases need classic account addresses, which it doesn't have. The other needs withdrawals, which we didn't
          connect. This covers these cases only, and it isn't a security audit.
        </p>
        <div className="actions">
          <a className="button button-gray" href={file} download={fileName}>
            <IconDownload size={18} stroke={1.75} aria-hidden />
            Download the MuxLedger report
          </a>
        </div>
      </div>
    </section>
  );
}

const COMMAND = "pnpm drill --target http://127.0.0.1:4500";

function Connect() {
  const code = assetCode(naiveShop.report) ?? "DRILL";
  return (
    <section className="columns" aria-labelledby="connect-heading">
      <h2 id="connect-heading">Connect a test copy: two endpoints and our test asset</h2>
      <div className="prose">
        <p>
          <strong>Accept the test asset first.</strong> Setup creates it, called {code}. A classic account (an M or G address) needs a
          trustline to it before it can be paid. A W address doesn't.
        </p>
        <p>
          Then add these to a testnet copy of your system. Every address is optional, and so are <code>acceptsMuxedId</code> and{" "}
          <code>withdrawals</code>. The cases that need what you leave out are skipped. Offer withdrawals only on a test
          system, because the drill tries to take everything.
        </p>
        <Exchange
          request="POST /drill/customers"
          about="Creates a customer and returns their deposit addresses."
          body={`{ "customerId": "drill-1" }`}
          answer={`{ "w": "W…", "m": "M…",
  "g": { "address": "G…", "memoId": "42",
         "acceptsMuxedId": true },
  "withdrawals": true,
  "asset": { "contractId": "C…",
             "code": "${code}", "issuer": "G…" } }`}
        />
        <Exchange
          request="GET /drill/customers/drill-1/balance"
          about="Returns what your system has credited them so far."
          answer={`{ "creditedStroops": "15028318" }`}
        />
        <div className="command">
          <code>{COMMAND}</code>
          <button type="button" className="icon-button" aria-label="Copy the command" onClick={() => copy(COMMAND, "Command copied")}>
            <IconCopy size={18} stroke={1.75} aria-hidden />
          </button>
        </div>
        <p>4500 is the port our example adapter listens on. Use your own system's address if it answers these itself.</p>
        <p>
          Read each mismatch before you release. It can be a wrong amount, a missing credit, or one that came later than the time the run
          allows.
        </p>
      </div>
    </section>
  );
}

function Exchange({ request, about, body, answer }: { request: string; about: string; body?: string; answer: string }) {
  return (
    <section className="exchange" aria-label={request}>
      <p>{about}</p>
      <pre>
        <strong>{request}</strong>
        {body && `\n${body}`}
      </pre>
      <pre>{answer}</pre>
    </section>
  );
}

const MEANINGS: [ScenarioStatus, string][] = [
  ["pass", "Passed. Every customer we watched had exactly what they were owed when the case was read."],
  ["fail", "Mismatch. A balance the shop reported wasn't what the customer was owed. Each case says by how much. A credit that comes after the time limit counts too."],
  ["error", "Unavailable. The check couldn't finish, so it says nothing about the shop."],
  ["skipped", "Skipped. The case needs an address, or an option like withdrawals, that the shop doesn't offer."],
];

function Reading({ recording: { report } }: { recording: Recording }) {
  const { asset, engineCommit } = report.metadata;
  return (
    <section className="columns" aria-labelledby="reading-heading">
      <h2 id="reading-heading">What a result proves</h2>
      <div className="prose">
        <ul className="list meanings">
          {MEANINGS.map(([status, text]) => (
            <li key={status}>
              <StatusIcon status={status} />
              <span>{text}</span>
            </li>
          ))}
        </ul>
        <p>
          {describeTiming(report)} {describeLastRead(report)}
        </p>
        <p>
          A transaction link proves what happened on Stellar. The credited amount is what the shop says about itself, because Paydrill can't
          read its database. We only watched the customers made for each case, and a pass isn't a security audit.
        </p>
        <p>
          {asset ? `Test asset: ${asset}. ` : "This report doesn't name its test asset. "}
          {engineCommit ? `Engine commit: ${engineCommit}.` : "It doesn't record the engine commit either."}
        </p>
        <h3>Run it on your own system</h3>
        <p>
          Paydrill drills your own test system from your own computer.{" "}
          {REPOSITORY ? (
            <>
              Clone the <a href={REPOSITORY}>source</a>, then run <code>pnpm install</code> and <code>pnpm demo</code>.
            </>
          ) : (
            "We'll link the source here when it's public."
          )}
        </p>
      </div>
    </section>
  );
}
