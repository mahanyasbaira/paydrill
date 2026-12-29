import { useEffect, useRef, useState } from "react";
import type { Source } from "./film-files.ts";
import type { Phase } from "./film.ts";
import type { Cue } from "./sound/cues.ts";
import { followClip } from "./sound/follow-clip.ts";

interface FilmClipProps {
  sources: Source[];
  /** Shown until the clip can play. */
  before: string;
  /** Shown once it's over, and instead of it when it can't or shouldn't play. */
  after: string;
  /** False leaves it on `before`, waiting. */
  isOn?: boolean;
  isStill: boolean;
  /** Where in the clip to begin, in seconds. */
  from?: number;
  video?: React.RefObject<HTMLVideoElement | null>;
  cues: readonly Cue[];
  /** Nothing out of view is heard. */
  isInView: () => boolean;
  /** The pictures didn't load, so there's nothing to look at here. */
  onMissing?: () => void;
}

const PATIENCE_MS = 6000;

/** One rendered clip between two stills, so a slow or refused video never leaves a hole. Give it a new key to play it again. */
export function FilmClip({ sources, before, after, isOn = true, isStill, from = 0, video, cues, isInView, onMissing }: FilmClipProps) {
  const own = useRef<HTMLVideoElement>(null);
  const player = video ?? own;
  const [phase, setPhase] = useState<Phase>("waiting");

  useEffect(() => {
    const clip = player.current;
    if (!clip || !isOn || isStill || clip.dataset.phase !== "waiting") return;
    let isGone = false;
    const giveUp = () => {
      if (isGone) return;
      clip.pause();
      setPhase((now) => (now === "waiting" ? "over" : now));
    };
    // Safari drops a position set before it knows how long the clip is.
    const skipAhead = () => {
      if (from > 0) clip.currentTime = from;
    };
    if (clip.readyState >= HTMLMediaElement.HAVE_METADATA) skipAhead();
    else clip.addEventListener("loadedmetadata", skipAhead, { once: true });
    // Saving power can refuse to play.
    clip.play().catch(giveUp);
    const patience = window.setTimeout(() => clip.dataset.phase === "waiting" && giveUp(), PATIENCE_MS);
    return () => {
      isGone = true;
      window.clearTimeout(patience);
      clip.removeEventListener("loadedmetadata", skipAhead);
      if (clip.dataset.phase === "waiting") clip.pause();
    };
  }, [player, isOn, isStill, from]);

  // The clip is remounted for each take, so what it was given at the start holds until it ends.
  const sound = useRef({ cues, isInView });
  useEffect(() => {
    if (phase !== "playing" || !player.current) return;
    return followClip(player.current, sound.current.cues, sound.current.isInView);
  }, [phase, player]);

  return (
    <>
      {/* Decoded with the rest of the frame, so swapping stills never shows the wall behind them. */}
      <img
        src={!isStill && phase === "waiting" ? before : after}
        alt=""
        decoding="sync"
        onLoad={({ currentTarget }) => (currentTarget.hidden = false)}
        onError={({ currentTarget }) => {
          currentTarget.hidden = true;
          onMissing?.();
        }}
      />
      {!isStill && (
        <video
          ref={player}
          muted
          playsInline
          preload="auto"
          data-phase={phase}
          // Once the page has moved on to the last still, a late clip stays away.
          onPlaying={() => setPhase((now) => (now === "waiting" ? "playing" : now))}
          onEnded={() => setPhase("over")}
          aria-hidden
          tabIndex={-1}
        >
          {sources.map(({ src, type }) => (
            <source key={src} src={src} type={type} />
          ))}
        </video>
      )}
    </>
  );
}
