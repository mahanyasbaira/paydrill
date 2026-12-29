import { useEffect, useRef, useState } from "react";
import { useRun, type Connection } from "../hooks/use-run.ts";
import { homePath } from "../lib/route.ts";
import { countVerdicts, scenarioStatus, type RunState } from "../lib/run-state.ts";
import { Link } from "./link.tsx";
import { Notice } from "./notice.tsx";
import { ScenarioList, scenarioAnchor } from "./scenario-list.tsx";

interface RunViewProps {
  runId: string;
  navigate: (path: string) => void;
}

const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

function headline(run: RunState): string {
  const { fail, error, pass } = countVerdicts(run.scenarios);
  if (run.phase === "loading") return "Loading the run";
  if (run.phase === "running") return "Drill running";
  if (run.phase === "failed") return "The drill stopped early";
  if (fail > 0) return `${plural(fail, "scenario")} failed`;
  if (error > 0) return `${plural(error, "scenario")} couldn't be checked`;
  return pass > 0 ? "Every scenario that ran passed" : "Nothing was tested";
}

function progress(run: RunState): string {
  const finished = run.scenarios.filter((scenario) => scenario.result).length;
  if (run.phase !== "finished") return `${finished} of ${run.scenarios.length} scenarios finished`;
  const counts = countVerdicts(run.scenarios);
  return [
    `${counts.pass} passed`,
    `${counts.fail} failed`,
    counts.error > 0 && `${counts.error} couldn't be checked`,
    counts.skipped > 0 && `${counts.skipped} skipped`,
  ]
    .filter(Boolean)
    .join(", ");
}

export function RunView({ runId, navigate }: RunViewProps) {
  const { run, connection, reconnect } = useRun(runId);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = connection === "missing" ? "Run not found" : headline(run);
  const current = run.scenarios.find((scenario) => scenarioStatus(scenario, run.phase) === "running");
  const failures = run.scenarios.filter(({ result }) => result?.verdict === "fail" || result?.verdict === "error");

  useEffect(() => heading.current?.focus({ preventScroll: true }), [runId]);
  useEffect(() => {
    document.title = `${title} | Paydrill`;
  }, [title]);

  return (
    <main className="layout">
      <section className="panel panel-run">
        <h1 ref={heading} tabIndex={-1}>
          {title}
        </h1>
        {connection !== "missing" && (
          <>
            {run.scenarios.length > 0 && (
              <p className="progress" role="status">
                {progress(run)}
              </p>
            )}
            <dl className="facts">
              {current && <Fact name="Now" value={current.info.title} />}
              {run.targetUrl && <Fact name="Target" value={run.targetUrl} />}
              <Fact name="Network" value="Stellar testnet" />
              {run.startedAt && <Fact name="Started" value={new Date(run.startedAt).toLocaleString()} />}
            </dl>
          </>
        )}
        <ConnectionNotice connection={connection} hasFinished={run.phase === "finished" || run.phase === "failed"} reconnect={reconnect} />
        {run.phase === "failed" && (
          <Notice tone="problem" title="The engine couldn't finish this run">
            <p>{run.failure}</p>
            <p>Finished results below still stand, but the run is incomplete. Fix the cause and start a new drill.</p>
          </Notice>
        )}
        {run.phase === "finished" && failures.length > 0 && (
          <nav aria-label="Scenarios to look at">
            <h2>Look at these first</h2>
            <ul className="failures">
              {failures.map(({ info }) => (
                <li key={info.id}>
                  <a href={`#${scenarioAnchor(info.id)}`}>{info.title}</a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div className="actions">
          {connection !== "missing" && <CopyLink />}
          <Link className="button button-plain" href={homePath(run.targetUrl)} navigate={navigate}>
            New drill
          </Link>
        </div>
      </section>

      <section aria-labelledby="results-heading">
        <h2 id="results-heading">Results</h2>
        {run.scenarios.length > 0 ? (
          <>
            <p className="hint">Amounts are in units of the test asset. One stroop is 0.0000001.</p>
            <ScenarioList run={run} />
          </>
        ) : (
          <p className="empty">{emptyResults(connection, run.phase)}</p>
        )}
      </section>
    </main>
  );
}

function emptyResults(connection: Connection, phase: RunState["phase"]): string {
  if (connection === "missing") return "There is nothing to show for this address.";
  if (phase === "finished" || phase === "failed") return "This run ended before any scenario finished.";
  return "Results show up here as each scenario finishes.";
}

function Fact({ name, value }: { name: string; value: string }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function ConnectionNotice({ connection, hasFinished, reconnect }: { connection: Connection; hasFinished: boolean; reconnect: () => void }) {
  if (connection === "missing") {
    return (
      <Notice tone="problem" title="The engine doesn't have this run">
        <p>Check the link. A run can only be opened from the engine that ran it.</p>
      </Notice>
    );
  }
  if (hasFinished) return null;
  if (connection === "reconnecting") {
    return (
      <Notice tone="info" title="Live updates dropped">
        <p>Reconnecting now. The drill keeps going and missed results will be filled in.</p>
      </Notice>
    );
  }
  if (connection === "lost") {
    return (
      <Notice tone="problem" title="Can't reach the engine" action={{ label: "Reconnect", onClick: reconnect }}>
        <p>Results may be out of date. Check that the engine is running on port 4100, then reconnect.</p>
      </Notice>
    );
  }
  return null;
}

function CopyLink() {
  const [status, setStatus] = useState<"idle" | "copied" | "blocked">("idle");

  const copy = () =>
    navigator.clipboard.writeText(window.location.origin + window.location.pathname).then(
      () => setStatus("copied"),
      () => setStatus("blocked"),
    );

  return (
    <>
      <button type="button" className="button button-plain" onClick={copy}>
        Copy run link
      </button>
      <span className="copy-status" role="status">
        {status === "copied" && "Link copied"}
        {status === "blocked" && "Copying was blocked. Use the address bar."}
      </span>
    </>
  );
}
