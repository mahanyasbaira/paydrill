import { IconDownload, IconPlayerPlayFilled } from "@tabler/icons-react";
import type { DrillReport } from "@paydrill/shared";
import { useState } from "react";
import { CaseInspector } from "../src/components/case-inspector.tsx";
import { Notice } from "../src/components/notice.tsx";
import { Segmented } from "../src/components/segmented.tsx";
import type { LiveShop } from "../src/lib/live.ts";
import { casesOf, defaultCase } from "../src/lib/cases.ts";
import { countVerdicts, summarizeVerdicts, type RunState } from "../src/lib/run-state.ts";
import { recordings } from "./recordings.ts";
import { useLiveDrill, type LiveStatus } from "./use-live-drill.ts";

const SHOP_IDS: Record<string, LiveShop> = { "Naive Shop": "naive", "Careful Shop": "careful" };
const names = recordings.map(({ name }) => name);

/** A real drill that anyone can start. If it can't run, the recorded results below still stand. */
export function LiveDrill({ url }: { url: string }) {
  const [shop, setShop] = useState(names[0]!);
  const [ran, setRan] = useState(shop);
  const [picked, setPicked] = useState<string | null>(null);
  const { status, run, start, stop } = useLiveDrill(url);
  const isActive = status.phase === "asking" || status.phase === "waiting" || status.phase === "running";
  const cases = casesOf(run);
  const selected = cases.find(({ info }) => info.id === picked) ?? defaultCase(cases);

  const begin = () => {
    setRan(shop);
    setPicked(null);
    void start(SHOP_IDS[shop]!);
  };

  return (
    <section id="live" aria-labelledby="live-heading">
      <header className="section-header">
        <h2 id="live-heading">Run a drill yourself</h2>
        <p>
          This runs all 16 cases against one of our sample shops, with new transactions on Stellar testnet, and shows what the shop
          credits. It takes about 80 seconds, and there's nothing to install. Test tokens only, so no real money moves.
        </p>
      </header>
      <div className="live-controls">
        <Segmented label="Sample shop to drill" value={shop} options={names} onChange={setShop} />
        {status.phase === "waiting" ? (
          <button type="button" className="button button-gray" onClick={stop}>
            Stop waiting
          </button>
        ) : (
          <button type="button" className="button button-solid" onClick={begin} disabled={isActive}>
            <IconPlayerPlayFilled size={18} aria-hidden />
            {status.phase === "idle" ? "Start drill" : isActive ? "Drill running" : "Start another drill"}
          </button>
        )}
        <p role="status">{describe(status, run)}</p>
      </div>
      {status.phase === "failed" && (
        <Notice tone="problem" title="This drill didn't finish">
          <p>{status.reason}</p>
          <p>The recorded results below are complete and don't depend on it.</p>
        </Notice>
      )}
      {selected && status.phase !== "asking" && status.phase !== "waiting" && (
        <CaseInspector
          cases={cases}
          selected={selected}
          onSelect={setPicked}
          toolbar={
            <>
              <p>
                {ran}
                {run.phase === "finished" && `: ${summarizeVerdicts(countVerdicts(run.scenarios))}`}
              </p>
              {status.phase === "finished" && (
                <button type="button" className="button button-gray" onClick={() => save(status.report)}>
                  <IconDownload size={18} stroke={1.75} aria-hidden />
                  Download JSON
                </button>
              )}
            </>
          }
        />
      )}
    </section>
  );
}

function describe(status: LiveStatus, run: RunState): string {
  const finished = run.scenarios.filter(({ result }) => result).length;
  switch (status.phase) {
    case "asking":
      return "Getting your turn on testnet";
    case "waiting":
      return `Someone else is drilling. Yours starts by itself in about ${status.secondsLeft} seconds`;
    case "running":
      return finished === 0 ? "Sending payments" : `${finished} of ${run.scenarios.length} cases in. The last read of every balance can still change them`;
    case "finished":
      return "Done. Every transaction below is on Stellar testnet";
    default:
      return "";
  }
}

function save(report: DrillReport) {
  const file = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: file, download: `paydrill-live-${report.runId.slice(0, 8)}.json` }).click();
  URL.revokeObjectURL(file);
}
