import { useEffect, useRef, useState } from "react";
import { useRun, type Connection } from "../hooks/use-run.ts";
import { casesOf, defaultCase } from "../lib/cases.ts";
import { copy } from "../lib/copy.ts";
import { homePath } from "../lib/route.ts";
import { countVerdicts, summarizeVerdicts, type RunState } from "../lib/run-state.ts";
import { CaseInspector } from "./case-inspector.tsx";
import { Link } from "./link.tsx";
import { Notice } from "./notice.tsx";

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
  if (fail > 0) return `${plural(fail, "scenario")} didn't match`;
  if (error > 0) return `${plural(error, "scenario")} couldn't be checked`;
  return pass > 0 ? "Every scenario that ran passed" : "Nothing was tested";
}

function progress(run: RunState): string {
  const finished = run.scenarios.filter((scenario) => scenario.result).length;
  if (run.phase !== "finished") {
    const canChange = run.scenarios.some(({ isProvisional }) => isProvisional);
    return `${finished} of ${run.scenarios.length} scenarios finished${canChange ? ". Results can change until the last read of every balance" : ""}`;
  }
  return summarizeVerdicts(countVerdicts(run.scenarios));
}

export function RunView({ runId, navigate }: RunViewProps) {
  const { run, connection, reconnect } = useRun(runId);
  const [picked, setPicked] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const title = connection === "missing" ? "Run not found" : headline(run);
  const cases = casesOf(run);
  const selected = cases.find(({ info }) => info.id === picked) ?? defaultCase(cases);

  useEffect(() => heading.current?.focus({ preventScroll: true }), [runId]);
  useEffect(() => {
    document.title = `${title} | Paydrill`;
  }, [title]);

  return (
    <main className="page">
      <header className="run-header">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            {title}
          </h1>
          {connection !== "missing" && run.scenarios.length > 0 && (
            <p className="progress" role="status">
              {progress(run)}
            </p>
          )}
          {run.targetUrl && (
            <p className="hint">
              {run.targetUrl}
              {run.startedAt && `, started ${new Date(run.startedAt).toLocaleString()}`}
            </p>
          )}
        </div>
        <div className="actions">
          {connection !== "missing" && (
            <button
              type="button"
              className="button button-gray"
              onClick={() => copy(window.location.origin + window.location.pathname, "Run link copied")}
            >
              Copy run link
            </button>
          )}
          <Link className="button button-solid" href={homePath(run.targetUrl)} navigate={navigate}>
            New drill
          </Link>
        </div>
      </header>
      <ConnectionNotice connection={connection} hasFinished={run.phase === "finished" || run.phase === "failed"} reconnect={reconnect} />
      {run.phase === "failed" && (
        <Notice tone="problem" title="The engine couldn't finish this run">
          <p>{run.failure}</p>
          <p>Finished results below still stand, but the run is incomplete. Fix the cause and start a new drill.</p>
        </Notice>
      )}
      {selected ? (
        <CaseInspector cases={cases} selected={selected} onSelect={setPicked} />
      ) : (
        <p className="empty">{emptyResults(connection, run.phase)}</p>
      )}
    </main>
  );
}

function emptyResults(connection: Connection, phase: RunState["phase"]): string {
  if (connection === "missing") return "There is nothing to show for this address.";
  if (phase === "finished" || phase === "failed") return "This run ended before any scenario finished.";
  return "Results show up here as each scenario finishes.";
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
