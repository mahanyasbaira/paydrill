import { HomeView } from "./components/home-view.tsx";
import { Link } from "./components/link.tsx";
import { RunView } from "./components/run-view.tsx";
import { useRoute } from "./hooks/use-route.ts";
import { isMock } from "./lib/api.ts";

export function App() {
  const [route, navigate] = useRoute();
  return (
    <>
      {isMock && (
        <p className="mock-banner">
          <strong>MOCK</strong> Made-up results for interface work. No payments are sent.
        </p>
      )}
      <header className="site-header">
        <Link className="wordmark" href="/" navigate={navigate}>
          Paydrill
        </Link>
        <span>Stellar testnet only</span>
      </header>
      {route.name === "run" ? (
        <RunView key={route.runId} runId={route.runId} navigate={navigate} />
      ) : (
        <HomeView key={route.targetUrl} initialUrl={route.targetUrl} navigate={navigate} />
      )}
    </>
  );
}
