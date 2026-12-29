import { IconArrowDown, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Segmented } from "../src/components/segmented.tsx";
import { statusDisplay } from "../src/components/status.tsx";
import { useMediaQuery } from "../src/hooks/use-media-query.ts";
import { formatStroopCount } from "../src/lib/amount.ts";
import { clip, diveFrames, opening, still, wells, type Clip } from "./film-files.ts";
import { turnBackFrom, type ShopState } from "./film.ts";
import { carefulShop, naiveShop, recordings, resultOf } from "./recordings.ts";
import { useDive } from "./use-dive.ts";

const LEAD = "issuer-payment";
const names = recordings.map(({ name }) => name);

interface TrayProps {
  shop: string;
  onShop: (name: string) => void;
  onOpen: (id: string) => void;
}

/** Fifteen recorded cases as fifteen wells. The film is drawn from the reports, and a test holds it to them. */
export function Tray({ shop, onShop, onOpen }: TrayProps) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const isStill = useMediaQuery("(prefers-reduced-motion: reduce)");
  const isWide = useMediaQuery("(min-width: 640px)");
  const layout = isWide ? "wide" : "tall";
  const state: ShopState = shop === carefulShop.name ? "careful" : "naive";
  const [playing, setPlaying] = useState<{ name: Clip; from: number; take: number }>({ name: "arrive", from: 0, take: 0 });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isOver, setIsOver] = useState(false);

  const frames = useMemo(() => diveFrames(layout, state), [layout, state]);
  useDive({ section, canvas, frames, isOn: !isStill });

  const recording = recordings.find(({ name }) => name === shop) ?? naiveShop;
  const credit = resultOf(recording, LEAD)?.credits[0];
  const sources = clip(layout, playing.name);

  // Changing shops halfway through a change turns back from where it got to.
  const lastState = useRef(state);
  useEffect(() => {
    if (lastState.current === state) return;
    lastState.current = state;
    const clipNow = video.current;
    const isTurningBack = clipNow && !clipNow.ended && !clipNow.paused && playing.name !== "arrive";
    const from = isTurningBack ? turnBackFrom(clipNow.currentTime, clipNow.duration) : 0;
    setPlaying(({ take }) => ({ name: state === "careful" ? "repair" : "undo", from, take: take + 1 }));
  }, [state, playing.name]);

  useEffect(() => {
    const clipNow = video.current;
    if (!clipNow || isStill) return;
    clipNow.currentTime = playing.from;
    // Saving power can refuse to play. The still is already there.
    clipNow.play().catch(() => setIsOver(true));
    const tooSlow = window.setTimeout(() => clipNow.currentTime === playing.from && setIsOver(true), 5000);
    return () => window.clearTimeout(tooSlow);
  }, [playing, isStill, layout]);

  const replay = () => {
    window.scrollTo({ top: 0 });
    setPlaying(({ take }) => ({ name: state === "careful" ? "repair" : "arrive", from: 0, take: take + 1 }));
  };

  const isOpening = !isStill && !isPlaying && !isOver && playing.name === "arrive";

  if (!credit) return null;
  return (
    <section ref={section} className="tray" data-still={isStill || undefined} aria-label="The recorded run">
      <div className="stage" onPointerMove={isStill ? undefined : moveLight}>
        <div className="film" data-layout={layout}>
          <img src={isOpening ? opening(layout) : still(layout, state)} alt="" fetchPriority="high" />
          {!isStill && (
            <video
              key={`${layout} ${playing.name} ${playing.take}`}
              ref={video}
              muted
              playsInline
              preload="auto"
              data-on={isPlaying || undefined}
              onPlaying={() => setIsPlaying(true)}
              onEnded={() => setIsOver(true)}
              aria-hidden
              tabIndex={-1}
            >
              {sources.map(({ src, type }) => (
                <source key={src} src={src} type={type} />
              ))}
            </video>
          )}
          <canvas ref={canvas} aria-hidden />
          <div className="lamp" aria-hidden />
          <div className="wells" aria-hidden>
            {recording.report.results.map(({ id, title, verdict }) => {
              const place = wells[layout][id];
              if (!place) return null;
              const [left, top, width, height] = place;
              return (
                <button
                  key={id}
                  type="button"
                  tabIndex={-1}
                  onClick={() => onOpen(id)}
                  style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` } as CSSProperties}
                >
                  <span className="well-label" data-verdict={verdict}>
                    {title}
                    <small>{statusDisplay[verdict].label}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="opening">
          <h1 key={state} data-first={playing.take === 0 || undefined}>
            <span>The payment arrived.</span> <em>{state === "naive" ? "The credit didn’t." : "So did the credit."}</em>
          </h1>
          <div className="opening-side">
            <p>Paydrill sends real testnet payments to your deposit system and finds the customers it forgets to credit.</p>
            <div className="tray-controls">
              <Segmented label="Sample shop in the tray" value={shop} options={names} onChange={onShop} />
              {!isStill && (
                <button type="button" className="icon-button" aria-label="Play the animation again" onClick={replay}>
                  <IconPlayerPlayFilled size={18} aria-hidden />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="landing">
          <p className="visually-hidden" role="status">
            The asset’s issuer paid {formatStroopCount(credit.expected)} stroops. {shop} credited {formatStroopCount(credit.observed)}.
          </p>
          <dl aria-hidden>
            <div>
              <dt>The asset’s issuer paid</dt>
              <dd>{formatStroopCount(credit.expected)}</dd>
            </div>
            <div data-match={credit.expected === credit.observed}>
              <dt>{shop} credited</dt>
              <dd>{formatStroopCount(credit.observed)}</dd>
            </div>
          </dl>
          <a className="button button-brass" href="#cases">
            See all {recording.report.results.length} cases
            <IconArrowDown size={18} stroke={1.75} aria-hidden />
          </a>
        </div>
      </div>
    </section>
  );
}

/** A soft light under the pointer, so the metal answers to it. */
function moveLight({ currentTarget, clientX, clientY, pointerType }: PointerEvent<HTMLElement>) {
  if (pointerType !== "mouse") return;
  const box = currentTarget.getBoundingClientRect();
  currentTarget.style.setProperty("--light-x", `${clientX - box.left}px`);
  currentTarget.style.setProperty("--light-y", `${clientY - box.top}px`);
}
