import { useEffect } from "react";
import { useEngineInfo } from "../hooks/use-engine-info.ts";
import { Notice } from "./notice.tsx";
import { PlannedScenarios } from "./scenario-list.tsx";
import { StartForm } from "./start-form.tsx";

export function HomeView({ initialUrl, navigate }: { initialUrl: string; navigate: (path: string) => void }) {
  const [engine, retry] = useEngineInfo();

  useEffect(() => {
    document.title = "Paydrill";
  }, []);

  return (
    <main className="layout">
      <section className="panel">
        <h1>Check that every deposit reaches the right customer</h1>
        <p className="lead">
          Paydrill sends real Stellar testnet payments to your deposit system, then checks who got credited and how much.
        </p>
        {engine.status === "offline" && (
          <Notice tone="problem" title="The Paydrill engine is offline" action={{ label: "Check again", onClick: retry }}>
            <p>
              Run <code>pnpm demo</code> in the project folder. This page connects by itself once the engine is up on port 4100.
            </p>
          </Notice>
        )}
        {engine.status === "error" && (
          <Notice tone="problem" title="The engine sent an error" action={{ label: "Try again", onClick: retry }}>
            <p>{engine.message}</p>
          </Notice>
        )}
        <StartForm engine={engine} initialUrl={initialUrl} navigate={navigate} onOffline={retry} />
      </section>

      <section aria-labelledby="plan-heading">
        <h2 id="plan-heading">What the drill sends</h2>
        {engine.status === "ready" && engine.scenarios.length > 0 ? (
          <PlannedScenarios scenarios={engine.scenarios} />
        ) : (
          <p className="empty">
            {engine.status === "loading" && "Loading scenarios from the engine."}
            {engine.status === "ready" && "The engine has no scenarios to run."}
            {(engine.status === "offline" || engine.status === "error") && "The scenario list shows up here once the engine answers."}
          </p>
        )}
      </section>
    </main>
  );
}
