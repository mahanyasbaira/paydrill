import { IconBrandGithub, IconCopy, IconDownload } from "@tabler/icons-react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { Toaster } from "sonner";
import { CaseInspector } from "../src/components/case-inspector.tsx";
import { Segmented } from "../src/components/segmented.tsx";
import { StatusIcon } from "../src/components/status.tsx";
import { TopBar } from "../src/components/top-bar.tsx";
import { defaultCase, type Case } from "../src/lib/cases.ts";
import { copy } from "../src/lib/copy.ts";
import { formatRunTime } from "../src/lib/report.ts";
import { countVerdicts, summarizeVerdicts, type ScenarioStatus } from "../src/lib/run-state.ts";
import { muxLedger, naiveShop, recordings, type Recording } from "./recordings.ts";
import { well } from "./film-files.ts";
import { Addresses } from "./addresses.tsx";
import { Heist } from "./heist.tsx";
import { SoundButton } from "./sound/sound-button.tsx";
import { Tray } from "./tray.tsx";

/** Set when building, once the repository is public. Until then a link would only show visitors a 404. */
const REPOSITORY: string | undefined = import.meta.env.VITE_REPOSITORY;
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
        <SoundButton />
        {REPOSITORY && (
          <a className="button button-text" href={REPOSITORY}>
            <IconBrandGithub size={18} stroke={1.75} aria-hidden />
            Source
          </a>
        )}
      </TopBar>
      <Tray shop={shop} onShop={setShop} onOpen={open} />

      <main className="page">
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

        <Heist shop={shop} onShop={setShop} />
        <Outside />
        <Addresses open={open} />
        <Connect />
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
  ["empty", "Empty", "A customer was paid and never credited."],
  ["fake", "Grey slug", "Credited for a token that isn't the real asset."],
  ["extra", "Two coins", "Credited with a payment meant for a different id as well."],
] as const;

/** What each kind of well in the film stands for. */
function Key() {
  return (
    <ul className="key" aria-label="How to read the tray">
      {KEY.map(([kind, name, meaning]) => (
        <li key={kind}>
          <img src={well(kind)} alt="" width={400} height={312} loading="lazy" />
          <h3>{name}</h3>
          <p>{meaning}</p>
        </li>
      ))}
    </ul>
  );
}

/** One result from a project that isn't ours. A pass here covers these cases and nothing more. */
function Outside() {
  const { report, file, fileName } = muxLedger;
  return (
    <section className="columns" aria-labelledby="outside-heading">
      <h2 id="outside-heading">It passed software we didn't write</h2>
      <div className="prose">
        <p>
          MuxLedger is open-source invoicing for Stellar, built by someone else. We ran an unchanged copy on our own computer and drilled it
          on {formatRunTime(report.startedAt)}: {summarizeVerdicts(countVerdicts(report.results.map((result) => ({ result }))))}.
        </p>
        <p>
          The skipped cases need classic account addresses, which it doesn't have, or withdrawals, which we didn't connect. It handled every
          case it supports. That covers these cases only, and it isn't a security audit.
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
  return (
    <section className="columns" aria-labelledby="connect-heading">
      <h2 id="connect-heading">Two endpoints, then decide whether to ship</h2>
      <div className="prose">
        <p>Add these to a testnet copy of your system. Leave out any address you don't support, and those cases are skipped.</p>
        <Exchange
          request="POST /drill/customers"
          about="Creates a customer and returns their deposit addresses."
          body={`{ "customerId": "drill-1" }`}
          answer={`{ "w": "W…", "m": "M…",
  "g": { "address": "G…", "memoId": "42" },
  "asset": { "contractId": "C…",
             "code": "USDC", "issuer": "G…" } }`}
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
        <p>A mismatch means a customer would have been credited the wrong amount, so fix it before you release.</p>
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
  ["pass", "Passed. Every customer we watched was credited exactly what they were owed."],
  ["fail", "Mismatch. The shop reported more or less than a customer was owed, or took longer than 45 seconds to credit it."],
  ["error", "Unavailable. The check couldn't finish, so it says nothing about the shop."],
  ["skipped", "Skipped. The shop doesn't offer the kind of address this case needs."],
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
          A transaction link proves what happened on Stellar. The credited amount is what the shop says about itself, because Paydrill can't
          read its database. We only watched the customers made for each case, and a pass isn't a security audit.
        </p>
        <p>
          {asset ? `Test asset: ${asset}. ` : "This report doesn't name its test asset. "}
          {engineCommit ? `Engine commit: ${engineCommit}.` : "It doesn't record the engine commit either."}
        </p>
        <h3>Run it live</h3>
        <p>
          The live drill is a separate app that runs on your own computer.{" "}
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
