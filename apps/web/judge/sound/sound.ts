import type { Cue } from "./cues.ts";
import type { Mixer, Voice } from "./mixer.ts";
import type { Sound } from "./timbres.ts";

const STORED_AS = "paydrill-sound";
/** A click heard later than this feels like a mistake. */
const STILL_FEELS_INSTANT_MS = 200;

let isOn = readChoice();
let context: AudioContext | null = null;
let mixer: Mixer | null = null;
const listeners = new Set<() => void>();

const loadMixer = () => import("./mixer.ts");

/** Storage can be blocked altogether. Then the choice lasts as long as the page. */
function readChoice(): boolean {
  try {
    return localStorage.getItem(STORED_AS) !== "off";
  } catch {
    return true;
  }
}

function storeChoice() {
  try {
    localStorage.setItem(STORED_AS, isOn ? "on" : "off");
  } catch {
    // Nothing to do about it.
  }
}

export const isSoundOn = () => isOn;

export function onSoundChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setSoundOn(next: boolean) {
  isOn = next;
  storeChoice();
  if (isOn) unlock();
  else mixer?.silence();
  for (const listener of listeners) listener();
}

const isAllowed = () =>
  navigator.userActivation?.isActive ??
  // Older browsers can't say. This only runs inside a press, which is what they ask for.
  true;

/** Browsers only allow sound after a press, and complain in the console about anything sooner. */
function unlock() {
  if (!isOn || document.hidden || !isAllowed()) return;
  if (context) {
    if (context.state !== "running") context.resume().catch(() => {});
    return;
  }
  try {
    context = new AudioContext({ latencyHint: "interactive" });
  } catch {
    return;
  }
  const opened = context;
  opened.resume().catch(() => {});
  loadMixer().then(
    ({ createMixer }) => (mixer = createMixer(opened)),
    () => {},
  );
}

const canPlay = () => isOn && !document.hidden && mixer !== null && context?.state === "running";

/** How long a sound takes to reach the ear. Wireless headphones can need a quarter of a second. */
export const reactionTime = () => context?.outputLatency || context?.baseLatency || 0;

/** The moment on the audio clock that is heard at the given moment on the page's clock. */
function audioTimeAt(open: AudioContext, heardAt: number): number {
  const estimate = open.currentTime + (heardAt - performance.now()) / 1000 - reactionTime();
  const { contextTime = 0, performanceTime = 0 } = open.getOutputTimestamp?.() ?? {};
  const exact = contextTime + (heardAt - performanceTime) / 1000;
  // Some browsers report nothing useful here.
  return performanceTime > 0 && Math.abs(exact - estimate) < 0.1 ? exact : estimate;
}

export function playAt({ sound, ...how }: Cue, heardAt: number): Voice | null {
  if (!canPlay()) return null;
  return mixer!.play(sound, { pan: how.pan, level: how.level, pitch: how.pitch, when: audioTimeAt(context!, heardAt) });
}

/** A press answers right away. The very first one waits a moment for the sounds to load. */
function tick(sound: Sound) {
  if (!isOn) return;
  if (canPlay()) return void mixer!.play(sound);
  const pressedAt = performance.now();
  const retry = () => {
    if (canPlay()) mixer!.play(sound);
    else if (performance.now() - pressedAt < STILL_FEELS_INSTANT_MS) window.setTimeout(retry, 16);
  };
  retry();
}

const TICKS: [selector: string, sound: Sound][] = [
  ['.segmented button:not([data-state="on"])', "switch"],
  [".row, .wells button, [data-opens-case]", "case"],
  ['button[aria-label^="Copy"]', "copy"],
];

function onPress({ target }: Event) {
  unlock();
  if (!(target instanceof Element)) return;
  const found = TICKS.find(([selector]) => target.closest(selector));
  if (found) tick(found[1]);
}

function onVisibility() {
  if (!context) return;
  if (document.hidden) context.suspend().catch(() => {});
  else if (isOn) context.resume().catch(() => {});
}

/**
 * Done while nothing else is happening, so the first press is heard at once.
 * Opening the first audio context makes Chrome start its audio service, and the page freezes for 150 ms while it waits.
 * Asking what devices there are starts it without the wait. It needs no permission, and the answer isn't used.
 */
function getReady() {
  if (!isOn) return;
  loadMixer().catch(() => {});
  navigator.mediaDevices?.enumerateDevices().catch(() => {});
}

/** Listens for presses anywhere on the page, before the page reacts to them. */
export function listenForPresses(): () => void {
  const presses = ["pointerup", "keydown"] as const;
  for (const press of presses) document.addEventListener(press, unlock, true);
  document.addEventListener("click", onPress, true);
  document.addEventListener("visibilitychange", onVisibility);
  const idle = window.setTimeout(getReady, 2500);
  return () => {
    window.clearTimeout(idle);
    for (const press of presses) document.removeEventListener(press, unlock, true);
    document.removeEventListener("click", onPress, true);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
