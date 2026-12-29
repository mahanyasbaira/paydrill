import {
  IconAlertTriangleFilled,
  IconCircle,
  IconCircleCheckFilled,
  IconCircleDashed,
  IconCircleMinus,
  IconCircleXFilled,
  IconLoader2,
} from "@tabler/icons-react";
import type { ScenarioInfo, ScenarioResult } from "@paydrill/shared";
import { developerCheck } from "../lib/developer-checks.ts";
import { scenarioStatus, type RunState, type ScenarioProgress, type ScenarioStatus } from "../lib/run-state.ts";
import { CreditTable } from "./credit-table.tsx";
import { Transactions } from "./transactions.tsx";

const statusDisplay: Record<ScenarioStatus, { label: string; Icon: typeof IconCircle }> = {
  pass: { label: "Passed", Icon: IconCircleCheckFilled },
  fail: { label: "Mismatch", Icon: IconCircleXFilled },
  error: { label: "Unavailable", Icon: IconAlertTriangleFilled },
  skipped: { label: "Skipped", Icon: IconCircleMinus },
  running: { label: "Running", Icon: IconLoader2 },
  waiting: { label: "Waiting", Icon: IconCircle },
  "not-finished": { label: "Not finished", Icon: IconCircleDashed },
  "not-run": { label: "Not run", Icon: IconCircleDashed },
};

export const scenarioAnchor = (id: string) => `scenario-${id}`;

/** The same list before and during a run, so people see the plan first and then watch it fill in. */
export function PlannedScenarios({ scenarios }: { scenarios: ScenarioInfo[] }) {
  return (
    <ol className="scenarios">
      {scenarios.map(({ id, title, why }) => (
        <li key={id} className="scenario">
          <h3>{title}</h3>
          <p className="why">{why}</p>
        </li>
      ))}
    </ol>
  );
}

export function ScenarioList({ run }: { run: RunState }) {
  return (
    <ol className="scenarios">
      {run.scenarios.map((scenario) => (
        <ScenarioRow key={scenario.info.id} scenario={scenario} status={scenarioStatus(scenario, run.phase)} />
      ))}
    </ol>
  );
}

/** The same rows for a saved report, where every result is already in. */
export function RecordedScenarios({ results }: { results: ScenarioResult[] }) {
  return (
    <ol className="scenarios">
      {results.map((result) => (
        <ScenarioRow
          key={result.id}
          scenario={{ info: result, started: true, txHashes: result.txHashes, result }}
          status={result.verdict}
        />
      ))}
    </ol>
  );
}

export function VerdictLabel({ status }: { status: ScenarioStatus }) {
  const { label, Icon } = statusDisplay[status];
  return (
    <p className="verdict">
      <Icon size={20} stroke={2} aria-hidden />
      {label}
    </p>
  );
}

function ScenarioRow({ scenario, status }: { scenario: ScenarioProgress; status: ScenarioStatus }) {
  const { info, result, txHashes } = scenario;
  const check = developerCheck(info.id);
  return (
    <li id={scenarioAnchor(info.id)} className="scenario" data-status={status} tabIndex={-1}>
      <div className="scenario-heading">
        <h3>{info.title}</h3>
        <VerdictLabel status={status} />
      </div>
      {result && <p className="detail">{result.detail}</p>}
      {result && result.credits.length > 0 && <CreditTable credits={result.credits} title={info.title} />}
      <p className="why">
        <strong>Why it matters.</strong> {info.why}
      </p>
      {result && check && (
        <p className="check">
          <strong>What to check.</strong> {check}
        </p>
      )}
      {txHashes.length > 0 && <Transactions hashes={txHashes} />}
    </li>
  );
}
