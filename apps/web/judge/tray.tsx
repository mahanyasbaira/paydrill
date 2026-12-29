import { IconArrowDown, IconPlayerPlayFilled } from "@tabler/icons-react";
import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Segmented } from "../src/components/segmented.tsx";
import { statusDisplay } from "../src/components/status.tsx";
import { useMediaQuery } from "../src/hooks/use-media-query.ts";
import { formatStroopCount, formatTokens } from "../src/lib/amount.ts";
import { explorerUrl } from "../src/lib/explorer.ts";
import { assetCode } from "../src/lib/report.ts";
import { FilmClip } from "./film-clip.tsx";
import { clip, diveFrames, opening, still, wells } from "./film-files.ts";
import { changeTo, repairedSoFar, type Phase, type ShopState, type TrayClip } from "./film.ts";
import { carefulShop, naiveShop, recordings, resultOf } from "./recordings.ts";
import { cuesOfTray } from "./sound/cues.ts";
import { useDive } from "./use-dive.ts";

const LEAD = "issuer-payment";
const names = recordings.map(({ name }) => name);

interface Playing {
  name: TrayClip;
  from: number;
  take: number;
  /** Nothing to play, so it goes straight to the last still. */
  isDone: boolean;
  /** The picture the last clip stopped on stays up until this one starts. */
  isHeld: boolean;
}

interface TrayProps {
  shop: string;
  onShop: (name: string) => void;
  onOpen: (id: string) => void;
}

/** The recorded deposit cases, one well each. The film is drawn from the reports, and a test holds it to them. */
export function Tray({ shop, onShop, onOpen }: TrayProps) {
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const held = useRef<HTMLCanvasElement>(null);
  // Without its pictures the film is only an empty wall to scroll past, so the page drops it.
  const [isMissing, setIsMissing] = useState(false);
  const isStill = useMediaQuery("(prefers-reduced-motion: reduce)") || isMissing;
  const isWide = useMediaQuery("(min-width: 640px)");
  const layout = isWide ? "wide" : "tall";
  const state: ShopState = shop === carefulShop.name ? "careful" : "naive";
  const [playing, setPlaying] = useState<Playing>({ name: "arrive", from: 0, take: 0, isDone: false, isHeld: false });

  const frames = useMemo(() => diveFrames(layout, state), [layout, state]);
  useDive({ section, canvas, layout, frames, isOn: !isStill });

  const recording = recordings.find(({ name }) => name === shop) ?? naiveShop;
  const lead = resultOf(recording, LEAD);
  const credit = lead?.credits[0];
  const payment = lead?.txHashes[0] && explorerUrl(lead.txHashes[0]);
  const unit = assetCode(recording.report) ?? "tokens";

  // Changing shops carries on from the picture on screen, however far that got. Before the paint, or the wrong still flashes.
  const lastState = useRef(state);
  useLayoutEffect(() => {
    if (lastState.current === state) return;
    lastState.current = state;
    const clipNow = video.current;
    const phase = (clipNow?.dataset.phase ?? "over") as Phase;
    const next = changeTo(state, repairedSoFar(playing, phase, clipNow?.currentTime ?? 0));
    const isDone = next.isDone || !isWatched(section.current);
    if (!isDone && phase === "playing") hold(held.current, clipNow);
    const isHeld = !isDone && (phase === "playing" || (phase === "waiting" && playing.isHeld));
    setPlaying({ ...next, isDone, isHeld, take: playing.take + 1 });
  }, [state, playing]);

  const replay = () =>
    setPlaying(({ take }) => ({ name: state === "careful" ? "repair" : "arrive", from: 0, take: take + 1, isDone: false, isHeld: false }));
  const before = playing.name === "arrive" ? opening(layout) : still(layout, playing.name === "repair" ? "naive" : "careful");

  if (!credit) return null;
  return (
    <section ref={section} className="tray" data-still={isStill || undefined} aria-label="The recorded run">
      <p className="visually-hidden" role="status">
        A customer was owed {formatTokens(credit.expected)} {unit}, which is {formatStroopCount(credit.expected)} stroops. {shop} reported{" "}
        {formatTokens(credit.observed)}.
      </p>
      <div className="stage dark-stage" onPointerMove={isStill ? undefined : moveLight}>
        <div className="film" data-layout={layout}>
          <FilmClip
            key={`${layout} ${playing.name} ${playing.take}`}
            sources={clip(layout, playing.name)}
            before={before}
            after={still(layout, state)}
            from={playing.from}
            isStill={isStill || playing.isDone}
            video={video}
            cues={cuesOfTray(layout, playing.name)}
            isInView={() => isWatched(section.current)}
            onMissing={() => setIsMissing(true)}
          />
          <canvas ref={held} className="held" data-on={playing.isHeld || undefined} aria-hidden />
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
            <p>
              For teams that take Stellar deposits.{" "}
              <span className="roomy">Paydrill pays a test copy of your system with real testnet payments, then checks each customer’s balance. </span>
              Here a customer was owed {formatTokens(credit.expected)} {unit} and{" "}
              {state === "naive" ? "our faulty sample shop reported 0" : "our correct sample shop reported all of it"}.{" "}
              {payment && (
                <a href={payment} target="_blank" rel="noreferrer">
                  See the payment<span className="visually-hidden"> on stellar.expert, opens in a new tab</span>
                </a>
              )}
            </p>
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
          <dl aria-hidden>
            <div>
              <dt>Owed to the customer</dt>
              <dd>
                {formatTokens(credit.expected)} <span>{unit}</span>
              </dd>
              <dd className="exact">{formatStroopCount(credit.expected)} stroops</dd>
            </div>
            <div data-match={credit.expected === credit.observed}>
              <dt>{shop} reported</dt>
              <dd>
                {formatTokens(credit.observed)} <span>{unit}</span>
              </dd>
              <dd className="exact">{formatStroopCount(credit.observed)} stroops</dd>
            </div>
          </dl>
          <p>
            {state === "naive"
              ? "The asset’s issuer sent it, so Stellar recorded a mint. This shop only listens for transfers."
              : "The asset’s issuer sent it, so Stellar recorded a mint. This shop listens for those too."}
          </p>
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

/** The clip is only in view at the top of the page. Further down the dive covers it, or it's gone. */
const isWatched = (section: HTMLElement | null) =>
  section !== null && !section.hasAttribute("data-away") && section.getBoundingClientRect().bottom > 0;

function hold(canvas: HTMLCanvasElement | null, clip: HTMLVideoElement | null) {
  if (!canvas || !clip) return;
  canvas.width = clip.videoWidth;
  canvas.height = clip.videoHeight;
  canvas.getContext("2d")?.drawImage(clip, 0, 0);
}
