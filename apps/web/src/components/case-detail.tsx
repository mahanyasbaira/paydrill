import { IconCopy, IconExternalLink } from "@tabler/icons-react";
import { isMock } from "../lib/api.ts";
import type { Case } from "../lib/cases.ts";
import { formatStroopCount } from "../lib/amount.ts";
import { copy } from "../lib/copy.ts";
import { developerCheck, explanation } from "../lib/developer-checks.ts";
import { explorerUrl } from "../lib/explorer.ts";
import { describeCreditTiming } from "../lib/report.ts";
import { CreditBars } from "./credit-bars.tsx";
import { StatusIcon, statusDisplay } from "./status.tsx";

/** Everything about one case. The heading level is set by the caller, because a sheet has its own title. */
export function CaseDetail({ item, hideTitle = false }: { item: Case; hideTitle?: boolean }) {
  const { info, result, status, txHashes } = item;
  const check = developerCheck(info.id);
  return (
    <div className="detail" data-status={status}>
      <header>
        {!hideTitle && <h3 tabIndex={-1}>{info.title}</h3>}
        <p className="verdict">
          <StatusIcon status={status} />
          <span aria-hidden>{statusDisplay[status].label}</span>
        </p>
      </header>

      {result && result.credits.length > 0 && <CreditBars credits={result.credits} />}

      {result ? <p className="sent">{result.detail}</p> : <p className="sent">{waitingText(item)}</p>}

      <dl className="notes">
        <div>
          <dt>Why it matters</dt>
          <dd>{explanation(info.id) ?? info.why}</dd>
        </div>
        {check && (
          <div>
            <dt>What to check</dt>
            <dd>{check}</dd>
          </div>
        )}
        {result?.timing && (
          <div>
            <dt>Timing</dt>
            <dd>{describeCreditTiming(result.timing)}</dd>
          </div>
        )}
        {result?.withdrawal && (
          <div>
            <dt>The vault</dt>
            <dd>
              Held {formatStroopCount(result.withdrawal.vaultBefore)} stroops before the withdrawal and{" "}
              {formatStroopCount(result.withdrawal.vaultAfter)} after, read from the ledger.
            </dd>
          </div>
        )}
        {txHashes.length > 0 && (
          <div>
            <dt>{txHashes.length === 1 ? "Transaction" : "Transactions"}</dt>
            <dd>
              <ul className="hashes">
                {txHashes.map((hash) => (
                  <Hash key={hash} hash={hash} />
                ))}
              </ul>
            </dd>
          </div>
        )}
        {result && result.credits.length > 0 && (
          <div>
            <dt>Source</dt>
            <dd>Amounts are in stroops, and 10,000,000 stroops make one token. The credit is what the target's own balance endpoint reported.</dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function waitingText({ status, txHashes }: Case): string {
  if (status === "waiting") return "This case hasn't started yet.";
  if (status === "running") return txHashes.length > 0 ? "Paid on testnet. Waiting for the target to credit it." : "Sending the payment on testnet.";
  return "The drill ended before this case finished.";
}

function Hash({ hash }: { hash: string }) {
  const url = isMock ? null : explorerUrl(hash);
  const short = `${hash.slice(0, 8)}…${hash.slice(-8)}`;
  if (!url) return <li><code>{hash}</code></li>;
  return (
    <li>
      <a href={url} target="_blank" rel="noreferrer" aria-label={`Transaction ${hash} on stellar.expert, opens in a new tab`}>
        <code>{short}</code>
        <IconExternalLink size={16} stroke={1.75} aria-hidden />
      </a>
      <button type="button" className="icon-button" aria-label={`Copy transaction hash ${short}`} onClick={() => copy(hash, "Hash copied")}>
        <IconCopy size={18} stroke={1.75} aria-hidden />
      </button>
    </li>
  );
}
