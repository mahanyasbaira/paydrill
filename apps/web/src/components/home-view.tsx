import { useEffect } from "react";
import { useEngineInfo } from "../hooks/use-engine-info.ts";
import { Notice } from "./notice.tsx";
import { StartForm } from "./start-form.tsx";

export function HomeView({ initialUrl, navigate }: { initialUrl: string; navigate: (path: string) => void }) {
  const [engine, retry] = useEngineInfo();

  useEffect(() => {
    document.title = "Paydrill";
  }, []);

  return (
    <main className="page home">
      <section className="intro">
        <h1>Check that every deposit reaches the right customer</h1>
        <p className="lead">
          Paydrill sends real testnet payments to your deposit system, then compares what each customer was owed with what they were credited.
        </p>
        {engine.status === "offline" && (
          <Notice tone="problem" title="The Paydrill engine is offline" action={{ label: "Check again", onClick: retry }}>
            <p>
              Run <code>pnpm demo</code> in the project folder. This page connects by itself once the engine is up.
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
          <ul className="list plan">
            {engine.scenarios.map(({ id, title, why }) => (
              <li key={id}>
                <h3>{title}</h3>
                <p>{why}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty">
            {engine.status === "loading" && "Loading cases from the engine."}
            {engine.status === "ready" && "The engine has no cases to run."}
            {(engine.status === "offline" || engine.status === "error") && "The cases show up here once the engine answers."}
          </p>
        )}
      </section>
    </main>
  );
}
