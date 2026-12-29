import { useEffect, useRef, useState } from "react";
import type { Source } from "./film-files.ts";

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
  onOver?: () => void;
}

const PATIENCE_MS = 6000;

/** One rendered clip between two stills, so a slow or refused video never leaves a hole. Give it a new key to play it again. */
export function FilmClip({ sources, before, after, isOn = true, isStill, from = 0, video, onOver }: FilmClipProps) {
  const own = useRef<HTMLVideoElement>(null);
  const player = video ?? own;
  const [phase, setPhase] = useState<"waiting" | "playing" | "over">("waiting");

  useEffect(() => {
    const clip = player.current;
    if (!clip || !isOn || isStill) return;
    if (from > 0) clip.currentTime = from;
    // Saving power can refuse to play, and pausing it to unmount rejects too.
    clip.play().catch(() => clip.isConnected && setPhase("over"));
    const patience = window.setTimeout(() => setPhase((now) => (now === "waiting" ? "over" : now)), PATIENCE_MS);
    return () => window.clearTimeout(patience);
  }, [player, isOn, isStill, from]);

  return (
    <>
      <img src={!isStill && phase === "waiting" ? before : after} alt="" />
      {!isStill && (
        <video
          ref={player}
          muted
          playsInline
          preload="auto"
          data-on={phase === "playing" || undefined}
          onPlaying={() => setPhase("playing")}
          onEnded={() => {
            setPhase("over");
            onOver?.();
          }}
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
