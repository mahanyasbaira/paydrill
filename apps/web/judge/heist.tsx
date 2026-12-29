import { IconExternalLink, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Segmented } from "../src/components/segmented.tsx";
import { useMediaQuery } from "../src/hooks/use-media-query.ts";
import { formatStroopCount } from "../src/lib/amount.ts";
import { explorerUrl } from "../src/lib/explorer.ts";
import { FilmClip } from "./film-clip.tsx";
import { clip, heistStill } from "./film-files.ts";
import { cuesOfHeist } from "./sound/cues.ts";
import { carefulShop, naiveShop, recordings, resultOf } from "./recordings.ts";

const names = recordings.map(({ name }) => name);

/** The recorded theft: one forged deposit, then a withdrawal of everything. The balances come from the ledger. */
export function Heist({ shop, onShop }: { shop: string; onShop: (name: string) => void }) {
  const stage = useRef<HTMLDivElement>(null);
  const isStill = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [isSeen, setIsSeen] = useState(false);
  const [take, setTake] = useState(0);
  const state = shop === carefulShop.name ? "careful" : "naive";
  const result = resultOf(recordings.find(({ name }) => name === shop) ?? naiveShop, "heist");

  // A clip waits until it can be seen, also after the shop was changed further up the page.
  useEffect(() => {
    if (!stage.current) return;
    const watcher = new IntersectionObserver(([entry]) => setIsSeen(entry?.isIntersecting ?? false), { threshold: 0.55 });
    watcher.observe(stage.current);
    return () => watcher.disconnect();
  }, []);

  if (!result?.withdrawal) return null;
  const { vaultBefore, vaultAfter, txHash } = result.withdrawal;
  const [forged] = result.txHashes;
  const wasRobbed = BigInt(vaultAfter) < BigInt(vaultBefore);

  return (
    <section className="heist dark-stage" aria-labelledby="heist-heading">
      <div className="heist-words">
        <h2 id="heist-heading">{wasRobbed ? "One forged deposit emptied the vault" : "The same forgery got nothing"}</h2>
        <p>
          {wasRobbed
            ? "The attacker faked a deposit worth everything the shop held. No tokens moved. Naive Shop credited it anyway, then paid it out in real ones."
            : "Careful Shop checks which contract an event came from. It never credited the fake deposit, so it refused the withdrawal."}
        </p>
        <dl>
          <div>
            <dt>Vault before</dt>
            <dd>{formatStroopCount(vaultBefore)}</dd>
          </div>
          <div>
            <dt>Vault after</dt>
            <dd>{formatStroopCount(vaultAfter)}</dd>
          </div>
        </dl>
        <p className="heist-note">Both shops are samples we wrote, and Naive Shop's mistake is planted. The figures are stroops of our test asset, read from the ledger.</p>
        <div className="actions">
          <Segmented label="Sample shop in the vault" value={shop} options={names} onChange={onShop} />
          {!isStill && (
            <button type="button" className="icon-button" aria-label="Play the theft again" onClick={() => setTake((count) => count + 1)}>
              <IconPlayerPlayFilled size={18} aria-hidden />
            </button>
          )}
        </div>
        <p className="heist-links">
          {forged && <LedgerLink hash={forged}>The forged deposit</LedgerLink>}
          {txHash && <LedgerLink hash={txHash}>The payout</LedgerLink>}
        </p>
      </div>
      <div className="heist-film" ref={stage}>
        <FilmClip
          key={`${state} ${take}`}
          sources={clip("wide", `heist-${state}`)}
          before={heistStill("before")}
          after={heistStill(state)}
          isOn={isSeen}
          isStill={isStill}
          cues={cuesOfHeist(state === "naive")}
          isInView={() => isMostlyVisible(stage.current)}
        />
      </div>
    </section>
  );
}

function isMostlyVisible(stage: HTMLElement | null) {
  if (!stage) return false;
  const { top, bottom, height } = stage.getBoundingClientRect();
  return Math.min(bottom, window.innerHeight) - Math.max(top, 0) > Math.min(height, window.innerHeight) * 0.4;
}

function LedgerLink({ hash, children }: { hash: string; children: string }) {
  const url = explorerUrl(hash);
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer">
      {children}
      <IconExternalLink size={16} stroke={1.75} aria-hidden />
      <span className="visually-hidden">, opens on stellar.expert in a new tab</span>
    </a>
  );
}
