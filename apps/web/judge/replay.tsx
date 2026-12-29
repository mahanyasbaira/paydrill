import { IconArrowDown, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { Segmented } from "../src/components/segmented.tsx";
import { useMediaQuery } from "../src/hooks/use-media-query.ts";
import { formatStroopCount } from "../src/lib/amount.ts";
import type { CoinScene } from "./coin-scene.ts";
import { recordings, resultOf } from "./recordings.ts";

const names = recordings.map(({ name }) => name);

/** The recorded issuer payment, acted out by a coin. The sentence below it says the same in words. */
export function Replay() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const caption = useRef<HTMLParagraphElement>(null);
  const [scene, setScene] = useState<CoinScene | null>(null);
  const [shop, setShop] = useState(names[0]!);
  const [take, setTake] = useState(0);
  const isStill = useMediaQuery("(prefers-reduced-motion: reduce)");

  const result = resultOf(recordings.find(({ name }) => name === shop)!, "issuer-payment");
  const credit = result?.credits[0];

  useEffect(() => {
    let isGone = false;
    let made: CoinScene | null = null;
    // Loaded after the words are on screen. Without WebGL the page still says everything.
    import("./coin-scene.ts")
      .then(({ createCoinScene }) => {
        if (isGone || !canvas.current) return;
        const hero = canvas.current;
        made = createCoinScene(hero, () => {
          const top = hero.getBoundingClientRect().top;
          return {
            top: (hero.parentElement!.querySelector(".hero-copy")?.getBoundingClientRect().bottom ?? top) - top,
            bottom: (caption.current?.getBoundingClientRect().top ?? top + hero.clientHeight) - top,
          };
        });
        setScene(made);
      })
      .catch(() => canvas.current?.remove());
    return () => {
      isGone = true;
      made?.dispose();
    };
  }, []);

  useEffect(() => {
    if (!scene || !credit) return;
    scene.play({ shop, paid: Number(credit.expected), credited: Number(credit.observed), landed: result.verdict === "pass" }, isStill);
  }, [scene, shop, take, isStill, credit, result]);

  if (!credit) return null;
  return (
    <>
      <canvas ref={canvas} aria-hidden onClick={() => setTake((count) => count + 1)} />
      <div className="replay">
        <p ref={caption} className="caption" role="status">
          <span>
            The asset’s issuer paid <strong>{formatStroopCount(credit.expected)}</strong> stroops. {shop} credited{" "}
            <strong>{formatStroopCount(credit.observed)}</strong>.
          </span>
        </p>
        <div className="replay-controls">
          <Segmented label="Sample shop" value={shop} options={names} onChange={setShop} />
          <button type="button" className="button button-ink" onClick={() => setTake((count) => count + 1)}>
            <IconPlayerPlayFilled size={16} aria-hidden />
            Replay
          </button>
          <a className="button button-text" href="#cases">
            See all {recordings[0]!.report.results.length} cases
            <IconArrowDown size={18} stroke={1.75} aria-hidden />
          </a>
        </div>
      </div>
    </>
  );
}
