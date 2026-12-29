/** Every sound on the page, worked out sample by sample. Nothing is recorded. */

export type Sound = "coin" | "coin-tap" | "coin-lift" | "slug" | "slug-tap" | "slug-lift" | "switch" | "case" | "copy";

interface Recipe {
  /** Relative to the others. Every recipe is levelled first. */
  level: number;
  /** Frequency, share, and the seconds it takes to fall to a third. */
  partials: [hertz: number, share: number, decay: number][];
  /** The scrape or knock of the contact itself, between two frequencies. */
  contact: { share: number; low: number; high: number; attack: number; decay: number };
}

/** How a free round plate rings. The ratios aren't whole numbers, which is what makes it sound like metal. */
const PLATE = [1, 1.73, 2.33, 3.91, 4.11, 6.3];

const ring = (hertz: number, decays: number[], shares: number[]): Recipe["partials"] =>
  decays.map((decay, index) => [hertz * PLATE[index]!, shares[index]!, decay]);

/** The felt under the coin. */
const thud = (hertz: number, share: number): Recipe["partials"][number] => [hertz, share, 0.035];

const RECIPES: Record<Sound, Recipe> = {
  coin: {
    level: 0.15,
    partials: [...ring(1480, [0.2, 0.15, 0.12, 0.07, 0.055, 0.03], [1, 0.55, 0.5, 0.26, 0.2, 0.1]), thud(170, 0.9)],
    contact: { share: 0.5, low: 1200, high: 5200, attack: 0.0005, decay: 0.004 },
  },
  "coin-tap": {
    level: 0.04,
    partials: [...ring(1510, [0.1, 0.08, 0.06, 0.03], [1, 0.6, 0.4, 0.2]), thud(190, 0.5)],
    contact: { share: 0.4, low: 1400, high: 5600, attack: 0.0005, decay: 0.003 },
  },
  "coin-lift": {
    level: 0.036,
    partials: ring(1540, [0.22, 0.16, 0.1], [0.5, 0.32, 0.2]),
    contact: { share: 1, low: 1700, high: 5200, attack: 0.007, decay: 0.04 },
  },
  slug: {
    level: 0.13,
    partials: [...ring(430, [0.045, 0.032, 0.025, 0.014], [1, 0.5, 0.35, 0.15]), thud(105, 1.3)],
    contact: { share: 0.5, low: 200, high: 1500, attack: 0.0005, decay: 0.007 },
  },
  "slug-tap": {
    level: 0.045,
    partials: [...ring(455, [0.03, 0.022, 0.016], [1, 0.5, 0.3]), thud(120, 0.8)],
    contact: { share: 0.4, low: 250, high: 1600, attack: 0.0005, decay: 0.005 },
  },
  "slug-lift": {
    level: 0.032,
    partials: [[430, 0.12, 0.03]],
    contact: { share: 1, low: 350, high: 1900, attack: 0.007, decay: 0.045 },
  },
  switch: {
    level: 0.05,
    partials: [[820, 1, 0.009], [2150, 0.4, 0.006], [240, 0.7, 0.014]],
    contact: { share: 0.4, low: 700, high: 3800, attack: 0.0004, decay: 0.002 },
  },
  case: {
    level: 0.024,
    partials: [[620, 1, 0.009], [1580, 0.25, 0.005], [210, 0.6, 0.012]],
    contact: { share: 0.3, low: 500, high: 2600, attack: 0.0004, decay: 0.002 },
  },
  copy: {
    level: 0.036,
    partials: [[1240, 1, 0.011], [2900, 0.3, 0.007], [300, 0.5, 0.01]],
    contact: { share: 0.3, low: 900, high: 4200, attack: 0.0004, decay: 0.002 },
  },
};

/** Repeatable noise, so a sound is the same on every visit. */
export function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    return state / 2 ** 31;
  };
}

/** A fading sine takes two multiplications a sample this way, instead of a sine and a power. */
function addPartial(out: Float32Array, rate: number, [hertz, share, decay]: Recipe["partials"][number]) {
  const turn = (2 * Math.PI * hertz) / rate;
  const fade = Math.exp(-1 / (decay * rate));
  const [near, far] = [2 * fade * Math.cos(turn), -fade * fade];
  let last = 0;
  let now = share * fade * Math.sin(turn);
  for (let index = 1; index < out.length; index++) {
    out[index]! += now;
    [last, now] = [now, near * now + far * last];
  }
}

function addContact(out: Float32Array, rate: number, { share, low, high, attack, decay }: Recipe["contact"]) {
  const next = noise(7);
  const smoothing = (hertz: number) => 1 - Math.exp((-2 * Math.PI * hertz) / rate);
  const [upper, lower] = [smoothing(high), smoothing(low)];
  let rough = 0;
  let bright = 0;
  let dull = 0;
  for (let index = 0; index < out.length; index++) {
    const time = index / rate;
    // Softened twice, or the hiss above the scrape gives it away as noise.
    rough += upper * (next() - rough);
    bright += upper * (rough - bright);
    dull += lower * (bright - dull);
    out[index]! += 2 * share * (bright - dull) * Math.min(time / attack, 1) * Math.exp(-time / decay);
  }
}

/** One sound, as loud as its recipe says and silent at both ends. */
export function renderSound(sound: Sound, rate: number): Float32Array<ArrayBuffer> {
  const { level, partials, contact } = RECIPES[sound];
  const longest = Math.max(contact.decay, ...partials.map(([, , decay]) => decay));
  const out = new Float32Array(Math.ceil((longest * 6 + 0.02) * rate));
  for (const partial of partials) addPartial(out, rate, partial);
  addContact(out, rate, contact);
  const peak = out.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  const tail = Math.round(rate * 0.01);
  return out.map((value, index) => (value / peak) * level * Math.min((out.length - 1 - index) / tail, 1));
}

/** A small, soft room: noise that fades within half a second and loses its brightness first. */
export function renderRoom(rate: number, side: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round(rate * 0.55));
  const next = noise(100 + side);
  const wait = Math.round(rate * 0.009);
  let soft = 0;
  for (let index = wait; index < out.length; index++) {
    const time = (index - wait) / rate;
    soft += (0.42 * Math.exp(-time / 0.16) + 0.04) * (next() - soft);
    out[index] = soft * Math.exp(-time / 0.1);
  }
  return out;
}
