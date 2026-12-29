import { IconExternalLink } from "@tabler/icons-react";
import { isMock } from "../lib/api.ts";
import { explorerUrl } from "../lib/explorer.ts";

const shorten = (hash: string) => `${hash.slice(0, 8)}…${hash.slice(-8)}`;

export function Transactions({ hashes }: { hashes: string[] }) {
  return (
    <div className="transactions">
      <p>{hashes.length === 1 ? "Transaction" : "Transactions"}</p>
      <ul>
        {hashes.map((hash) => {
          const url = isMock ? null : explorerUrl(hash);
          return (
            <li key={hash}>
              {url ? (
                <a href={url} target="_blank" rel="noreferrer" aria-label={`Transaction ${hash} on stellar.expert, opens in a new tab`}>
                  <code>{shorten(hash)}</code>
                  <IconExternalLink size={16} stroke={1.75} aria-hidden />
                </a>
              ) : (
                <code>{hash}</code>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
