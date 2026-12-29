import { renderRoom, renderSound, type Sound } from "./timbres.ts";

export interface Voice {
  /** When it starts, on the audio clock. */
  when: number;
  stop: () => void;
}

export interface Mixer {
  play: (sound: Sound, options?: { when?: number; pan?: number; level?: number; pitch?: number }) => Voice;
  /** Stops everything, the room included. */
  silence: () => void;
}

/** More than this at once is only mud. */
const MOST_VOICES = 20;
const LOUDNESS = 1.4;
const ROOM_LEVEL = 0.3;
const FADE_SECONDS = 0.012;

/** Plays the page's sounds into any audio context, so a test can listen to it faster than real time. */
export function createMixer(context: BaseAudioContext): Mixer {
  const master = new GainNode(context, { gain: LOUDNESS });
  master.connect(context.destination);
  const room = createRoom(context, master);
  const buffers = new Map<Sound, AudioBuffer>();
  let isSilent = false;
  const playing: { voice: Voice; fade: () => void }[] = [];

  const bufferOf = (sound: Sound) => {
    const known = buffers.get(sound);
    if (known) return known;
    const samples = renderSound(sound, context.sampleRate);
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.copyToChannel(samples, 0);
    buffers.set(sound, buffer);
    return buffer;
  };

  const play: Mixer["play"] = (sound, { when = 0, pan = 0, level = 1, pitch = 1 } = {}) => {
    const source = new AudioBufferSourceNode(context, { buffer: bufferOf(sound), playbackRate: pitch });
    const gain = new GainNode(context, { gain: level });
    const panner = new StereoPannerNode(context, { pan });
    source.connect(gain).connect(panner);
    panner.connect(master);
    panner.connect(room);

    const starts = Math.max(when, context.currentTime);
    const fade = () => {
      gain.gain.setTargetAtTime(0, context.currentTime, FADE_SECONDS / 4);
      // One that hasn't started yet never will.
      source.stop(starts > context.currentTime ? 0 : context.currentTime + FADE_SECONDS);
    };
    const entry = { voice: { when: starts, stop: fade }, fade };
    source.onended = () => {
      panner.disconnect();
      const place = playing.indexOf(entry);
      if (place >= 0) playing.splice(place, 1);
    };
    if (isSilent) master.gain.setTargetAtTime(LOUDNESS, context.currentTime, 0.001);
    isSilent = false;
    source.start(starts);
    playing.push(entry);
    if (playing.length > MOST_VOICES) playing.shift()?.fade();
    return entry.voice;
  };

  return {
    play,
    silence() {
      isSilent = true;
      master.gain.setTargetAtTime(0, context.currentTime, FADE_SECONDS / 4);
      for (const { fade } of playing.splice(0)) fade();
    },
  };
}

function createRoom(context: BaseAudioContext, out: AudioNode): AudioNode {
  const buffer = context.createBuffer(2, renderRoom(context.sampleRate, 0).length, context.sampleRate);
  for (const side of [0, 1]) buffer.copyToChannel(renderRoom(context.sampleRate, side), side);
  const echo = new ConvolverNode(context, { buffer });
  const level = new GainNode(context, { gain: ROOM_LEVEL });
  echo.connect(level).connect(out);
  return echo;
}
