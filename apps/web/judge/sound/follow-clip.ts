import { cuesBetween, type Cue } from "./cues.ts";
import type { Voice } from "./mixer.ts";
import { playAt, reactionTime } from "./sound.ts";

/** How far ahead of the picture sounds are handed to the audio clock, in seconds. */
const AHEAD = 0.1;
/** Later than this and a sound no longer belongs to what's on screen. */
const TOO_LATE_MS = 30;

interface Pending {
  cue: Cue;
  voice: Voice;
  shownAt: number;
}

/** Plays a clip's cues against the frames it really shows, so a stalled clip holds its sounds back too. */
export function followClip(clip: HTMLVideoElement, cues: readonly Cue[], isInView: () => boolean): () => void {
  let through: number | null = null;
  let pending: Pending[] = [];

  /** The frame at `position` seconds is on screen at `shownAt`, on the page's clock. */
  const onFrame = (position: number, shownAt: number) => {
    // The last frame before a stall is reported after it.
    if (clip.paused || clip.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) return;
    const until = position + AHEAD + reactionTime();
    const due = cuesBetween(cues, through ?? position - 0.02, until);
    through = Math.max(through ?? 0, until);
    const now = performance.now();
    pending = pending.filter((each) => each.shownAt > now);
    if (due.length === 0 || !isInView()) return;
    for (const cue of due) {
      const cueShownAt = shownAt + (cue.at - position) * 1000;
      if (cueShownAt < now - TOO_LATE_MS) continue;
      const voice = playAt(cue, cueShownAt);
      if (voice) pending.push({ cue, voice, shownAt: cueShownAt });
    }
  };

  /** Takes back what was scheduled for frames that aren't coming yet. */
  const holdBack = () => {
    const now = performance.now();
    for (const { cue, voice, shownAt } of pending) {
      if (shownAt <= now) continue;
      voice.stop();
      through = Math.min(through ?? cue.at, cue.at);
    }
    pending = [];
  };

  const stopWatching = watchFrames(clip, onFrame);
  clip.addEventListener("waiting", holdBack);
  clip.addEventListener("pause", holdBack);
  return () => {
    stopWatching();
    clip.removeEventListener("waiting", holdBack);
    clip.removeEventListener("pause", holdBack);
    if (!clip.ended) holdBack();
  };
}

function watchFrames(clip: HTMLVideoElement, onFrame: (position: number, shownAt: number) => void): () => void {
  let request = 0;
  if ("requestVideoFrameCallback" in clip) {
    const next = (_: number, { mediaTime, expectedDisplayTime }: VideoFrameCallbackMetadata) => {
      onFrame(mediaTime, expectedDisplayTime);
      request = clip.requestVideoFrameCallback(next);
    };
    request = clip.requestVideoFrameCallback(next);
    return () => clip.cancelVideoFrameCallback(request);
  }
  const video = clip as HTMLVideoElement;
  const next = (now: number) => {
    onFrame(video.currentTime, now);
    request = requestAnimationFrame(next);
  };
  request = requestAnimationFrame(next);
  return () => cancelAnimationFrame(request);
}
