/**
 * Matter: particles and piles of them, and liquids standing in a
 * container or flowing as a stream.
 *
 * Every particle is a pure function of its emitter's time `t`: where it
 * was born, how fast and which way it left, and how long it lives come
 * from a seed, and where it is at `t` is worked out in closed form, so
 * the same `t` gives the same picture on every renderer and any frame
 * can be drawn without the ones before it. `t` is whatever the beat
 * drives it with: a param animated from 0 to 1 from a word, for a burst
 * that fires on that word, or a clock, for smoke that keeps rising.
 * Its unit is the emitter's own: speeds are distances per unit of `t`
 * and lives are spans of it, so a burst timed to a short phrase plays
 * fast and one spread over a line plays slow, and no beat names a second.
 */

import type { RGBA } from "./color.ts";
import { formatColor, parseColor } from "./color.ts";
import type { Component } from "./component.ts";
import { component, random, z } from "./component.ts";
import type {
  BlendMode,
  Element,
  GroupElement,
  PathElement,
  Placement,
} from "./element.ts";
import { madeBy } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { radial } from "./gradient.ts";
import type { Stop } from "./mark.ts";
import { stopColor } from "./mark.ts";
import type { Painted } from "./organic.ts";
import * as P from "./path.ts";
import * as libm from "./libm.ts";

// ----- Particles --------------------------------------------------------------

export type ParticleShape =
  | "dot"
  | "streak"
  | "flake"
  | "puff"
  | "ring"
  | "pebble"
  | "grain"
  | "cube"
  | "coin";

export const PARTICLE_SHAPES: readonly ParticleShape[] = [
  "dot",
  "streak",
  "flake",
  "puff",
  "ring",
  "pebble",
  "grain",
  "cube",
  "coin",
];

/** A pile's mound: as wide and as high as this, its base on `from`. */
export interface PileSize {
  readonly width: number;
  readonly height: number;
}

/** What a particle system does, as its presets and options say it. */
export interface ParticleOptions extends Placement {
  /** The emitter's time: how far its life has run. */
  readonly t: number;
  /** Where particles are born. */
  readonly from?: Vec;
  /**
   * Where they are going: each is aimed to arrive about here when its
   * life ends, falling on the way under gravity; `spread` scatters them
   * around it. Without it they leave `from` in `direction`.
   */
  readonly to?: Vec;
  /** How many, all told: a burst, born over `emit`. */
  readonly count?: number;
  /** How many are born per unit of `t`, for as long as `emit` runs: a stream. */
  readonly rate?: number;
  /**
   * When particles are born, from and to, in `t`: a burst is all born at
   * 0 unless told; a stream runs from 0 on.
   */
  readonly emit?: readonly [number, number];
  /** How long each lives, in `t`, between these two. */
  readonly life?: readonly [number, number];
  /** Degrees, counter-clockwise from +x: 90 is up. */
  readonly direction?: number;
  /** Degrees across the cone they leave in, or scatter around `to` in. */
  readonly spread?: number;
  /** Distance per unit of `t` as they leave, between these two. */
  readonly speed?: readonly [number, number];
  /** Downward pull, in distance per unit of `t` squared; below 0 lifts. */
  readonly gravity?: number;
  /** How fast air slows them: their speed falls by this share per unit of `t`. */
  readonly drag?: number;
  /** Their radius when born, between these two. */
  readonly size?: readonly [number, number];
  /** Their size when they die, as a multiple of their size when born. */
  readonly grow?: number;
  readonly colors?: readonly string[];
  /** Colors in turn over each one's life, rather than one picked each. */
  readonly over?: "life" | "pick";
  /** "out" fades each as it dies, "inout" in and out, "none" not at all. */
  readonly fade?: "out" | "inout" | "none";
  readonly shape?: ParticleShape;
  /** Where around `from` they are born: a radius, or a [width, height] box. */
  readonly spawn?: number | readonly [number, number];
  /** Sideways sway as they go, as smoke curls and snow drifts. */
  readonly wobble?: number;
  /** Turns per unit of `t` around `from`, as matter stirred in a pot. */
  readonly swirl?: number;
  /** A route each runs along over its life instead of flying: a drip down a pane. */
  readonly path?: readonly Vec[];
  readonly seed?: number;
  readonly glow?: number;
  readonly blend?: BlendMode;
  readonly opacity?: number;
  /**
   * Settles `count` pieces into a mound on `from` instead of flying:
   * gravel, grain, sugar cubes, coins, a crowd's heads. `t` from 0 to 1
   * is how much has landed, bottom up.
   */
  readonly pile?: PileSize;
  /** The edge of each piece of a pile or a tumbling solid piece. */
  readonly outline?: string;
}

type Resolved = Required<
  Omit<
    ParticleOptions,
    | keyof Placement
    | "to"
    | "count"
    | "rate"
    | "path"
    | "swirl"
    | "glow"
    | "blend"
    | "opacity"
    | "pile"
    | "outline"
  >
> &
  Pick<
    ParticleOptions,
    | "to"
    | "count"
    | "rate"
    | "path"
    | "swirl"
    | "glow"
    | "blend"
    | "opacity"
    | "outline"
  >;

export const PARTICLE_KINDS = [
  "sparks",
  "smoke",
  "fire",
  "rain",
  "snow",
  "confetti",
  "bubbles",
  "magic",
  "dust",
  "splash",
  "sprinkle",
  "spray",
  "drip",
  "swirl",
] as const;

export type ParticleKind = (typeof PARTICLE_KINDS)[number];

type Preset = Partial<Omit<Resolved, "t" | "from">>;

/**
 * Each kind's defaults, tuned for `t` driven from 0 to 1 over a phrase
 * or a line, or counted in seconds by a clock; every one may be given.
 */
export const PRESETS: Readonly<Record<ParticleKind, Preset>> = {
  sparks: {
    count: 48,
    life: [0.3, 0.7],
    direction: 90,
    spread: 220,
    speed: [3, 8],
    gravity: 9,
    drag: 2,
    size: [0.035, 0.06],
    grow: 0.5,
    colors: ["#fff6c8", "yellow", "orange"],
    shape: "streak",
  },
  smoke: {
    rate: 10,
    life: [1.6, 2.6],
    direction: 90,
    spread: 30,
    speed: [0.4, 0.8],
    gravity: -0.1,
    drag: 0.6,
    size: [0.15, 0.25],
    grow: 3,
    colors: ["gray-light", "gray", "gray-dark"],
    over: "life",
    shape: "puff",
    fade: "inout",
    wobble: 0.25,
    spawn: 0.15,
  },
  fire: {
    rate: 50,
    life: [0.4, 0.8],
    direction: 90,
    spread: 20,
    speed: [0.6, 1.3],
    gravity: -2,
    size: [0.28, 0.42],
    grow: 0.15,
    colors: ["#fffbe0", "#ffd75f", "orange", "#e8442a", "#3a1208"],
    over: "life",
    shape: "puff",
    spawn: 0.18,
    wobble: 0.1,
    blend: "screen",
  },
  rain: {
    rate: 40,
    life: [0.6, 0.8],
    direction: -100,
    spread: 3,
    speed: [9, 11],
    gravity: 0,
    size: [0.012, 0.018],
    colors: ["blue-light"],
    shape: "streak",
    fade: "none",
    spawn: [16, 0],
  },
  snow: {
    rate: 15,
    life: [5, 7],
    direction: -90,
    spread: 20,
    speed: [0.5, 0.9],
    gravity: 0,
    size: [0.04, 0.08],
    colors: ["white"],
    fade: "inout",
    wobble: 0.3,
    spawn: [16, 0],
  },
  confetti: {
    count: 60,
    life: [0.75, 1],
    direction: 90,
    spread: 70,
    speed: [7, 10],
    gravity: 9,
    drag: 3,
    size: [0.06, 0.09],
    colors: ["red", "yellow", "blue", "green", "pink", "orange"],
    shape: "flake",
  },
  bubbles: {
    rate: 6,
    life: [2, 3],
    direction: 90,
    spread: 10,
    speed: [0.6, 1],
    gravity: -0.2,
    size: [0.05, 0.11],
    grow: 1.2,
    colors: ["blue-light"],
    shape: "ring",
    fade: "inout",
    wobble: 0.06,
    spawn: [1, 0],
  },
  magic: {
    rate: 25,
    life: [0.8, 1.4],
    direction: 90,
    spread: 360,
    speed: [0.2, 0.6],
    gravity: -0.3,
    size: [0.03, 0.06],
    colors: ["purple-light", "pink-light", "white"],
    fade: "inout",
    wobble: 0.1,
    spawn: 0.3,
    blend: "screen",
  },
  dust: {
    count: 25,
    life: [0.6, 1],
    direction: 90,
    spread: 160,
    speed: [0.5, 1.5],
    gravity: -0.1,
    drag: 2.5,
    size: [0.08, 0.14],
    grow: 2.5,
    colors: ["#a89a85"],
    shape: "puff",
  },
  splash: {
    rate: 30,
    life: [0.25, 0.45],
    direction: 90,
    spread: 120,
    speed: [1.2, 2.5],
    gravity: 9,
    size: [0.03, 0.05],
    colors: ["blue-light"],
  },
  sprinkle: {
    rate: 25,
    life: [0.6, 0.9],
    direction: -90,
    spread: 30,
    speed: [0.3, 0.8],
    gravity: 8,
    size: [0.02, 0.035],
    colors: ["#3a3a3a", "#5a5045"],
    fade: "none",
    spawn: [0.3, 0],
  },
  spray: {
    rate: 60,
    life: [0.4, 0.7],
    direction: 0,
    spread: 35,
    speed: [4, 6],
    drag: 3,
    size: [0.015, 0.03],
    grow: 2,
    colors: ["blue-light"],
  },
  drip: {
    rate: 1.5,
    life: [1, 1.5],
    direction: -90,
    spread: 0,
    speed: [0, 0],
    gravity: 6,
    size: [0.06, 0.08],
    colors: ["blue"],
    fade: "none",
  },
  swirl: {
    rate: 20,
    life: [2, 3],
    swirl: 0.5,
    speed: [0, 0],
    gravity: 0,
    size: [0.03, 0.05],
    colors: ["white"],
    fade: "inout",
    spawn: 1,
  },
};

const BASE: Omit<Resolved, "t"> = {
  from: [0, 0],
  emit: [0, Infinity],
  life: [0.5, 1],
  direction: 90,
  spread: 60,
  speed: [1, 2],
  gravity: 0,
  drag: 0,
  size: [0.04, 0.06],
  grow: 1,
  colors: ["white"],
  over: "pick",
  fade: "out",
  shape: "dot",
  spawn: 0,
  wobble: 0,
  seed: 1,
};

/** The most particles one system draws at once. */
const MAX_ALIVE = 600;

/**
 * Particles: sparks, smoke, fire, rain, snow, confetti, bubbles and
 * the rest, as a group of keyed elements. A burst gives `count`; a
 * stream gives `rate`; `kind` starts from a preset.
 *
 *     particles({ kind: "sparks", t: p.hit, from: tip, direction: 30 })
 */
export function particles(
  options: ParticleOptions & { readonly kind?: ParticleKind },
): GroupElement {
  if (options.pile !== undefined) {
    return pileOf(options);
  }
  const { kind, key, at, rotate, scale, pivot, depth, ...given } = options;
  const preset = kind === undefined ? {} : PRESETS[kind];
  if (preset === undefined) {
    throw new RenderError(
      `particles: kind is one of ${PARTICLE_KINDS.map((k) => `"${k}"`).join(", ")}; got ${JSON.stringify(kind)}`,
    );
  }
  const o = {
    ...BASE,
    ...preset,
    ...Object.fromEntries(
      Object.entries(given).filter(([, v]) => v !== undefined),
    ),
  } as Resolved;
  // A burst is born at once unless told; a stream runs from 0 on.
  const burst = o.count !== undefined && given.rate === undefined;
  const emit: readonly [number, number] =
    given.emit ?? (burst ? [0, 0] : (preset.emit ?? BASE.emit));
  check(o, emit);
  const children = burst
    ? burstOf(o, emit, o.count ?? 0)
    : streamOf(o, emit, o.rate ?? 10);
  const style = {
    ...(o.glow === undefined || o.glow === 0 ? {} : { glow: o.glow }),
    ...(o.blend === undefined ? {} : { blend: o.blend }),
    ...(o.opacity === undefined ? {} : { opacity: o.opacity }),
  };
  return madeBy(
    {
      kind: "group",
      ...(key === undefined ? {} : { key }),
      ...(at === undefined ? {} : { at }),
      ...(rotate === undefined ? {} : { rotate }),
      ...(scale === undefined ? {} : { scale }),
      ...(pivot === undefined ? {} : { pivot }),
      ...(depth === undefined ? {} : { depth }),
      ...style,
      children,
    },
    "particles",
  );
}

/** What a pile is made of when told nothing: pale stones. */
const PILE_COLORS = ["#c9b89a", "#b5a283", "#d8cbb0"];

/**
 * A pile: `count` pieces settled into a mound with its base centered
 * on `from`, `t` the share of them that has landed. A kind's preset
 * flies; it does not pile, so only the pieces' own options apply.
 */
function pileOf(o: ParticleOptions): GroupElement {
  const pile = o.pile!;
  const shape = o.shape ?? "pebble";
  if (!(PILE_SHAPES as readonly string[]).includes(shape)) {
    throw new RenderError(
      `particles: a pile is made of ${PILE_SHAPES.map((s) => `"${s}"`).join(", ")} pieces; got shape "${shape}"`,
    );
  }
  if (!(pile.width > 0 && pile.height > 0)) {
    throw new RenderError(
      `particles: a pile's width and height are above 0; got ${JSON.stringify(pile)}`,
    );
  }
  const count = o.count ?? 40;
  if (!(count >= 0 && count <= MAX_PILE)) {
    throw new RenderError(
      `particles: a pile's count is how many pieces, 0 to ${MAX_PILE}; got ${count}`,
    );
  }
  return madeBy(
    {
      kind: "group",
      ...(o.key === undefined ? {} : { key: o.key }),
      ...(o.opacity === undefined ? {} : { opacity: o.opacity }),
      children: pilePieces({
        count,
        size: o.size ?? [0.06, 0.1],
        width: pile.width,
        height: pile.height,
        shape: shape as PileShape,
        colors: o.colors ?? PILE_COLORS,
        outline: o.outline ?? "#00000055",
        fill: o.t,
        seed: o.seed ?? 1,
        at: o.from ?? [0, 0],
      }),
    },
    "particles",
  );
}

/** The most pieces a pile settles: each looks at every one before it. */
const MAX_PILE = 400;

function check(o: Resolved, emit: readonly [number, number]): void {
  const fail = (message: string): never => {
    throw new RenderError(`particles: ${message}`);
  };
  const range = (name: string, r: readonly number[], min = 0) => {
    if (
      !Array.isArray(r) ||
      r.length !== 2 ||
      !r.every((v) => typeof v === "number" && Number.isFinite(v)) ||
      r[0]! < min ||
      r[1]! < r[0]!
    ) {
      fail(
        `${name} is [least, most], numbers from ${min} with the least first; got ${JSON.stringify(r)}`,
      );
    }
  };
  if (typeof o.t !== "number" || !Number.isFinite(o.t)) {
    fail(
      `t is the emitter's time, a number, usually a param animated from 0 to 1 from the word it fires on, or a clock; got ${JSON.stringify(o.t)}`,
    );
  }
  range("life", o.life);
  if (o.life[1] <= 0) {
    fail(`life must be above 0; got ${JSON.stringify(o.life)}`);
  }
  range("speed", o.speed);
  range("size", o.size);
  if (!(emit[0] <= emit[1])) {
    fail(
      `emit is [first, last], when particles are born in t; got ${JSON.stringify(emit)}`,
    );
  }
  if (o.count !== undefined && !(o.count >= 0 && o.count <= MAX_ALIVE)) {
    fail(`count is how many in all, 0 to ${MAX_ALIVE}; got ${o.count}`);
  }
  if (o.rate !== undefined && !(o.rate > 0 && Number.isFinite(o.rate))) {
    fail(`rate is how many are born per unit of t, above 0; got ${o.rate}`);
  }
  if (o.rate !== undefined && o.rate * o.life[1] > MAX_ALIVE) {
    fail(
      `rate ${o.rate} with lives up to ${o.life[1]} keeps up to ${Math.round(o.rate * o.life[1])} alive at once, more than ${MAX_ALIVE}; lower the rate or shorten the life`,
    );
  }
  if (o.colors.length === 0) {
    fail("colors needs at least one color");
  }
  if (o.path !== undefined && o.path.length < 2) {
    fail("path needs at least two points to run along");
  }
}

/** A burst: `count` particles born evenly over `emit`. */
function burstOf(
  o: Resolved,
  emit: readonly [number, number],
  count: number,
): Element[] {
  const out: Element[] = [];
  const n = Math.round(count);
  for (let i = 0; i < n; i++) {
    const born =
      n <= 1 ? emit[0] : emit[0] + ((emit[1] - emit[0]) * i) / (n - 1);
    const el = particle(o, i, born);
    if (el !== null) {
      out.push(el);
    }
  }
  return out;
}

/**
 * A stream: one particle every `1 / rate` of `t` while `emit` runs.
 * Only those alive at `t` are drawn, so a stream on a clock can run
 * for ever. Particle k is born at `emit[0] + k / rate` and keyed by
 * k, so it keeps its key, and its seed, as long as it lives.
 */
function streamOf(
  o: Resolved,
  emit: readonly [number, number],
  rate: number,
): Element[] {
  const first = Math.max(0, Math.ceil((o.t - o.life[1] - emit[0]) * rate));
  const last = Math.min(
    Math.floor((o.t - emit[0]) * rate),
    Number.isFinite(emit[1])
      ? Math.floor((emit[1] - emit[0]) * rate)
      : Infinity,
  );
  const out: Element[] = [];
  for (let k = first; k <= last; k++) {
    const el = particle(o, k, emit[0] + k / rate);
    if (el !== null) {
      out.push(el);
    }
  }
  return out;
}

/** A particle's own random numbers, the same for it at every `t`. */
function particleRandom(seed: number, k: number): () => number {
  return random(Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b));
}

/**
 * Particle k, born at `born`, as it is at `o.t`: null when it has not
 * yet been born or has died. Its random draws come in a fixed order,
 * so changing one option leaves the rest of each particle as it was.
 */
function particle(o: Resolved, k: number, born: number): Element | null {
  const rng = particleRandom(o.seed, k);
  const life = lerp(o.life[0], o.life[1], rng());
  const angle = o.direction + (rng() - 0.5) * o.spread;
  const speed = lerp(o.speed[0], o.speed[1], rng());
  const size = lerp(o.size[0], o.size[1], rng());
  const pick = rng();
  const sway = rng() * 2 * Math.PI;
  const spin = (rng() - 0.5) * 1440;
  const [sx, sy] = spawnOffset(o.spawn, rng(), rng());
  const age = o.t - born;
  if (!(age > 0 && age < life)) {
    return null;
  }
  const u = age / life;
  const where = (a: number): Vec =>
    position(o, a, life, angle, speed, sway, [sx, sy]);
  const p = where(age);
  const radius = size * lerp(1, o.grow, u);
  const color = colorAt(o, pick, u);
  const opacity =
    o.fade === "none"
      ? 1
      : o.fade === "out"
        ? 1 - u * u
        : libm.sin(Math.PI * libm.pow(Math.min(1, u * 1.4 + 0.0001), 0.8));
  const key = `p${k}`;
  switch (o.shape) {
    case "dot":
      return {
        kind: "path",
        key,
        d: P.circle(p[0], p[1], radius),
        fill: color,
        stroke: null,
        opacity,
      };
    case "streak": {
      // The streak is where it was a moment ago to where it is, so it
      // lengthens with speed and shrinks as drag slows it.
      const q = where(Math.max(0, age - Math.min(0.05, 0.12 * life)));
      return {
        kind: "path",
        key,
        d: P.polyline([q, p]),
        fill: null,
        stroke: color,
        width: radius * 2,
        cap: "round",
        opacity,
      };
    }
    case "flake":
      // A scrap of paper tumbling: turned, and flipped through its width.
      return {
        kind: "path",
        key,
        d: P.rect(-radius, -radius / 2, radius * 2, radius, 0),
        at: p,
        rotate: spin * age,
        scale: [1, libm.cos(((spin * age) / 180) * Math.PI * 1.7) || 0.05],
        fill: color,
        stroke: null,
        opacity,
      };
    case "puff":
      return {
        kind: "path",
        key,
        d: P.circle(0, 0, radius),
        at: p,
        fill: radial([0, 0], radius, [
          [0, color],
          [0.3, color],
          [1, "transparent"],
        ]),
        stroke: null,
        opacity: opacity * 0.85,
      };
    case "pebble":
    case "grain":
    case "cube":
    case "coin": {
      // A solid piece tumbling as it flies, drawn as a pile draws it.
      const turn = spin * age;
      const edge =
        o.outline === undefined
          ? { stroke: null }
          : { stroke: o.outline, width: 0.012 };
      const d =
        o.shape === "pebble"
          ? P.smooth(
              Array.from({ length: 7 }, (_, j): Vec => {
                const a = (2 * Math.PI * j) / 7;
                const w = 1 + 0.18 * libm.sin(3 * a + sway * 3);
                return [
                  libm.cos(a) * radius * w,
                  libm.sin(a) * radius * 0.8 * w,
                ];
              }),
              true,
            )
          : o.shape === "grain"
            ? P.ellipse(0, 0, radius, radius * 0.45)
            : o.shape === "cube"
              ? P.rect(
                  -radius * 0.85,
                  -radius * 0.85,
                  radius * 1.7,
                  radius * 1.7,
                  radius * 0.2,
                )
              : P.circle(0, 0, radius);
      return {
        kind: "path",
        key,
        d,
        at: p,
        rotate: turn,
        // A coin flips through its face as it turns.
        ...(o.shape === "coin"
          ? { scale: [1, libm.cos((turn / 180) * Math.PI) || 0.05] as Vec }
          : {}),
        fill: color,
        ...edge,
        opacity,
      };
    }
    case "ring":
      return {
        kind: "group",
        key,
        at: p,
        opacity,
        children: [
          {
            kind: "path",
            key: "body",
            d: P.circle(0, 0, radius),
            fill: withAlpha(color, 0.15),
            stroke: color,
            width: Math.max(0.008, radius * 0.18),
          },
          {
            kind: "path",
            key: "shine",
            d: P.circle(-radius * 0.35, radius * 0.35, radius * 0.22),
            fill: "white",
            stroke: null,
            opacity: 0.7,
          },
        ],
      };
  }
}

/** Where a particle is at age `a`, in closed form. */
function position(
  o: Resolved,
  a: number,
  life: number,
  angle: number,
  speed: number,
  sway: number,
  offset: Vec,
): Vec {
  const [fx, fy] = o.from;
  if (o.path !== undefined) {
    // Running along a route: slow to start, as a drop gathers itself,
    // then quicker, reaching the end as it dies.
    const u = Math.min(1, a / life);
    const q = along(o.path, u * u * (3 - 2 * u) * 0.35 + u * 0.65);
    return [q[0] + offset[0] * 0.2, q[1] + offset[1] * 0.2];
  }
  if (o.swirl !== undefined && o.swirl !== 0) {
    // Going round `from` at the radius it was born at, drifting out at
    // its speed, as matter stirred in a pot.
    const r0 = Math.hypot(offset[0], offset[1]);
    const a0 = libm.atan2(offset[1], offset[0]);
    const r = r0 + speed * a;
    const turn = a0 + 2 * Math.PI * o.swirl * a;
    return [fx + r * libm.cos(turn), fy + r * libm.sin(turn)];
  }
  const k = o.drag;
  // Distance covered by a unit of launch speed, and by a unit of
  // gravity, after `a` of `t` under drag k.
  const travel = (s: number) => (k > 1e-9 ? (1 - libm.exp(-k * s)) / k : s);
  const fall = (s: number) =>
    k > 1e-9 ? (s - (1 - libm.exp(-k * s)) / k) / k : (s * s) / 2;
  let vx: number;
  let vy: number;
  if (o.to !== undefined) {
    // Aimed: the launch that lands it on the target as its life ends,
    // turned by its share of the spread to scatter around the target.
    const dx = o.to[0] - fx - offset[0];
    const dy = o.to[1] - fy - offset[1] + o.gravity * fall(life);
    const f = travel(life);
    const turn = ((angle - o.direction) * Math.PI) / 180;
    const scale =
      speed > 0 && o.speed[1] > 0 ? speed / ((o.speed[0] + o.speed[1]) / 2) : 1;
    const ax = (dx / f) * scale;
    const ay = (dy / f) * scale;
    vx = ax * libm.cos(turn) - ay * libm.sin(turn);
    vy = ax * libm.sin(turn) + ay * libm.cos(turn);
  } else {
    const rad = (angle * Math.PI) / 180;
    vx = speed * libm.cos(rad);
    vy = speed * libm.sin(rad);
  }
  let x = fx + offset[0] + vx * travel(a);
  let y = fy + offset[1] + vy * travel(a) - o.gravity * fall(a);
  if (o.wobble > 0) {
    // A sway across the way it goes, two or three times in its life.
    const w =
      o.wobble *
      libm.sin(sway + (5 * a) / life) *
      Math.min(1, a / (0.3 * life));
    const norm = Math.hypot(vx, vy) || 1;
    x += (-vy / norm) * w;
    y += (vx / norm) * w;
    if (Math.hypot(vx, vy) === 0) {
      x += w;
    }
  }
  return [x, y];
}

function spawnOffset(
  spawn: number | readonly [number, number],
  r1: number,
  r2: number,
): Vec {
  if (typeof spawn === "number") {
    // Evenly over a disc of that radius.
    const r = spawn * Math.sqrt(r1);
    const a = 2 * Math.PI * r2;
    return [r * libm.cos(a), r * libm.sin(a)];
  }
  return [(r1 - 0.5) * spawn[0], (r2 - 0.5) * spawn[1]];
}

/** The point a share `u` of the way along a polyline, by length. */
function along(points: readonly Vec[], u: number): Vec {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += dist(points[i - 1]!, points[i]!);
  }
  let left = Math.max(0, Math.min(1, u)) * total;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const d = dist(a, b);
    if (left <= d || i === points.length - 1) {
      const k = d === 0 ? 0 : Math.min(1, left / d);
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }
    left -= d;
  }
  return points[0]!;
}

function colorAt(o: Resolved, pick: number, u: number): string {
  const colors = o.colors;
  if (o.over === "life" && colors.length > 1) {
    const stops: Stop[] = colors.map((c, i) => ({
      offset: i / (colors.length - 1),
      color: parseColor(c),
    }));
    return formatColor(stopColor(stops, u));
  }
  return colors[Math.min(colors.length - 1, Math.floor(pick * colors.length))]!;
}

function withAlpha(color: string, a: number): string {
  const c: RGBA = parseColor(color);
  return formatColor([c[0], c[1], c[2], c[3] * a]);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function dist(a: Vec, b: Vec): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

const vec = z.tuple([z.number(), z.number()]);
const range = z.tuple([z.number(), z.number()]);

export const Particles: Component = component({
  describe:
    'Sparks, smoke, fire, rain, snow, confetti, bubbles, magic, dust, a splash, pepper, mist, drips and stirred specks, each a "kind" whose defaults any prop overrides. t is its time: a param animated from 0 to 1 from the word it fires on, {"animate": "hit", "to": 1, "at": "slash", "over": "line", "ease": "linear"}, or a clock for one that keeps going. Speeds are distances per unit of t and lives spans of it, so the span the beat gives sets the pace. A burst (count) is born at once; a stream (rate per unit of t) keeps coming while "emit" runs. "from" is where they are born and "to", if given, where each lands, falling on the way: pepper from the mill onto the pan. Points take expressions, {"$": "@sword.tip"}. It draws where its points are: give it no place. Each particle is keyed, "sparks.p3". shape: dot, streak, flake, puff, ring, or a solid piece, pebble, grain, cube or coin, which tumbles as it flies. "pile": {"width", "height"} settles count pieces into a mound with its base on "from" instead of flying them: gravel, grain, sugar cubes, a stack of coins; t (0 to 1) is how much has landed, bottom up, so animating it builds the pile as something pours on. shape (pebble), size (each piece\'s radius, [least, most]), colors, outline and seed shape a pile, and its box is the mound\'s.',
  props: z.object({
    kind: z.enum(PARTICLE_KINDS).default("sparks"),
    t: z.number(),
    from: vec.default([0, 0]),
    to: vec.optional(),
    count: z.number().int().min(0).max(MAX_ALIVE).optional(),
    rate: z.number().positive().optional(),
    emit: range.optional(),
    life: range.optional(),
    direction: z.number().optional(),
    spread: z.number().min(0).max(360).optional(),
    speed: range.optional(),
    gravity: z.number().optional(),
    drag: z.number().min(0).optional(),
    size: range.optional(),
    grow: z.number().min(0).optional(),
    colors: z.array(z.string()).min(1).optional(),
    color: z.string().optional(),
    over: z.enum(["life", "pick"]).optional(),
    fade: z.enum(["out", "inout", "none"]).optional(),
    shape: z.enum(PARTICLE_SHAPES).optional(),
    spawn: z.union([z.number().min(0), vec]).optional(),
    wobble: z.number().min(0).optional(),
    swirl: z.number().optional(),
    path: z.array(vec).optional(),
    seed: z.number().int().default(1),
    glow: z.number().min(0).optional(),
    blend: z.enum(["normal", "screen"]).optional(),
    pile: z
      .object({ width: z.number().positive(), height: z.number().positive() })
      .optional(),
    outline: z.string().optional(),
  }),
  render: (p) => {
    const { color, ...rest } = p;
    return particles({
      ...(Object.fromEntries(
        Object.entries(rest).filter(([, v]) => v !== undefined),
      ) as unknown as ParticleOptions & { kind: ParticleKind }),
      ...(color === undefined || p.colors !== undefined
        ? {}
        : { colors: [color] }),
      key: "particles",
    });
  },
  // Its box is where the particles come from, not wherever they have
  // flown, so placing against it never chases them; a pile's is its
  // mound's.
  bounds: (p) => {
    if (p.pile !== undefined) {
      return pileBounds(
        p.pile.width,
        p.pile.height,
        2 * (p.size?.[1] ?? 0.1),
        p.from,
      );
    }
    const [x, y] = p.from;
    return [x - 0.05, y - 0.05, x + 0.05, y + 0.05];
  },
});

// ----- Streams ----------------------------------------------------------------

/**
 * The arc a poured stream falls along, from the lip to where it lands:
 * it leaves the lip level and falls under gravity, the path of anything
 * tipped over an edge, so it is a parabola with its top at the lip.
 */
function pourArc(from: Vec, to: Vec): (s: number) => Vec {
  return (s) => [
    from[0] + (to[0] - from[0]) * s,
    from[1] + (to[1] - from[1]) * s * s,
  ];
}

/** How a stream runs, from wherever its route comes from. */
export interface StreamOptions {
  /** The point a share `s` of the way along the route. */
  readonly route: (s: number) => Vec;
  /** Where it lands, for the splash. */
  readonly end: Vec;
  readonly t: number;
  readonly color: string;
  readonly width: number;
  readonly splash: boolean;
  readonly seed: number;
  /**
   * True for a stream falling under gravity: its head and tail speed
   * up as they fall, and the shine sits on its left. A stream along a
   * route moves evenly, its shine along its side.
   */
  readonly falling: boolean;
  /** How much narrower it is at the end than at the start, 0 to 1. */
  readonly taper: number;
}

/**
 * A stream of liquid along a route: from 0 its head leaves the start
 * and reaches the end by 0.2, it flows, and from 0.8 its tail follows,
 * gone by 1, with a splash where it lands while it lands.
 */
export function stream(o: StreamOptions): Element[] {
  const at = o.route;
  const t = Math.max(0, Math.min(1, o.t));
  // Falling, the head speeds up as anything dropped does, so it covers
  // the arc by its parameter's square root of the time.
  const head = o.falling
    ? Math.min(1, Math.sqrt(Math.min(1, t / 0.2)))
    : Math.min(1, t / 0.2);
  const tail =
    t <= 0.8
      ? 0
      : o.falling
        ? Math.min(1, Math.sqrt((t - 0.8) / 0.2))
        : Math.min(1, (t - 0.8) / 0.2);
  const out: Element[] = [];
  if (t > 0 && t < 1 && head - tail > 1e-6) {
    const n = 24;
    const left: Vec[] = [];
    const right: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const s = tail + ((head - tail) * i) / n;
      const q = at(s);
      const q2 = at(Math.min(1, s + 0.01));
      const q1 = at(Math.max(0, s - 0.01));
      const dx = q2[0] - q1[0];
      const dy = q2[1] - q1[1];
      const l = Math.hypot(dx, dy) || 1;
      // A falling stream thins as it speeds up, as poured honey
      // narrows toward the pan.
      const w =
        (o.width / 2) *
        (1 - o.taper * s) *
        (1 + 0.06 * libm.sin(17 * s + o.seed));
      left.push([q[0] - (dy / l) * w, q[1] + (dx / l) * w]);
      right.push([q[0] + (dy / l) * w, q[1] - (dx / l) * w]);
    }
    out.push({
      kind: "path",
      key: "stream",
      d: P.smooth([...left, ...right.reverse()], true),
      fill: o.color,
      stroke: null,
      opacity: 0.95,
    });
    out.push({
      kind: "path",
      key: "shine",
      d: P.smooth(
        Array.from({ length: 9 }, (_, i) => {
          const s = tail + (head - tail) * (0.1 + 0.8 * (i / 8));
          const q = at(s);
          const off = o.width * 0.18 * (1 - o.taper * s);
          if (o.falling) {
            return [q[0] - off, q[1]] as Vec;
          }
          const q2 = at(Math.min(1, s + 0.01));
          const q1 = at(Math.max(0, s - 0.01));
          const l = Math.hypot(q2[0] - q1[0], q2[1] - q1[1]) || 1;
          return [
            q[0] - ((q2[1] - q1[1]) / l) * off,
            q[1] + ((q2[0] - q1[0]) / l) * off,
          ] as Vec;
        }),
      ),
      fill: null,
      stroke: "white",
      width: o.width * 0.12,
      opacity: 0.35,
    });
  }
  if (o.splash) {
    // Drops thrown up where the stream lands, while it lands.
    out.push(
      particles({
        key: "splash",
        kind: "splash",
        t,
        from: o.end,
        emit: [0.2, 0.85],
        rate: 160,
        life: [0.04, 0.08],
        speed: [4, 9],
        gravity: 220,
        size: [o.width * 0.15, o.width * 0.25],
        colors: [o.color],
        seed: o.seed,
      }),
    );
  }
  return out;
}

/** The point a share `s` of the way along a route, by length. */
function routeAlong(points: readonly Vec[]): (s: number) => Vec {
  return (s) => along(points, s);
}

/** The box of some points. */
function boxOf(points: readonly Vec[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [x0, y0, x1, y1];
}

/** A poured stream from a lip to a target, as Liquid draws it. */
export function pour(p: {
  readonly from: Vec;
  readonly to: Vec;
  readonly t: number;
  readonly color: string;
  readonly width: number;
  readonly splash: boolean;
  readonly seed: number;
}): Element[] {
  return stream({
    route: pourArc(p.from, p.to),
    end: p.to,
    t: p.t,
    color: p.color,
    width: p.width,
    splash: p.splash,
    seed: p.seed,
    falling: true,
    taper: 0.45,
  });
}

/** The box a poured stream is placed by: from its lip to its target. */
export function pourBounds(
  from: Vec,
  to: Vec,
): [number, number, number, number] {
  return boxOf([from, to]);
}

// ----- Liquid -----------------------------------------------------------------

/** The rings of an area's regions, as polygons for a clip. */
function ringsOf(area: Painted): Vec[][] {
  const out: Vec[][] = [];
  for (const r of area.regions) {
    for (const ring of r.rings) {
      const pts: Vec[] = [];
      for (let i = 0; i + 1 < ring.length; i += 2) {
        pts.push([ring[i]!, ring[i + 1]!]);
      }
      if (pts.length >= 3) {
        out.push(pts);
      }
    }
  }
  return out;
}

const liquidProps = z.object({
  inside: z.string().optional(),
  outline: z.array(vec).min(3).optional(),
  level: z.number().min(0).max(1).default(0.5),
  /** A stream falling from here onto `to`. */
  from: vec.optional(),
  to: vec.optional(),
  /** Or a stream along this route. */
  path: z.array(vec).min(2).optional(),
  /** The stream's time: it arrives by 0.2, flows, and is gone by 1. */
  t: z.number().optional(),
  width: z.number().positive().optional(),
  taper: z.number().min(0).max(1).optional(),
  splash: z.boolean().default(true),
  color: z.string().default("blue"),
  opacity: z.number().min(0).max(1).default(0.8),
  wave: z.number().min(0).default(0.04),
  phase: z.number().default(0),
  tilt: z.number().min(-60).max(60).default(0),
  bubbles: z.number().int().min(0).max(80).default(0),
  foam: z.number().min(0).default(0),
  seed: z.number().int().default(1),
});

type LiquidProps = z.infer<typeof liquidProps>;

/** The route a streaming Liquid runs along, or undefined for a body. */
function streamRoute(p: LiquidProps): Vec[] | undefined {
  const falls = p.from !== undefined || p.to !== undefined;
  if (falls && p.path !== undefined) {
    throw new RenderError(
      'Liquid: a stream either falls from "from" onto "to" or runs along "path"; give one or the other',
      "path",
    );
  }
  if (falls) {
    if (p.from === undefined || p.to === undefined) {
      throw new RenderError(
        'Liquid: a falling stream needs both "from", where it leaves, and "to", where it lands',
        p.from === undefined ? "from" : "to",
      );
    }
    return [p.from, p.to];
  }
  return p.path === undefined ? undefined : [...p.path];
}

function streamOfLiquid(p: LiquidProps, route: readonly Vec[]): Element[] {
  if (p.inside !== undefined || p.outline !== undefined) {
    throw new RenderError(
      'Liquid: a stream ("from" and "to", or "path") and a body filling a container ("inside" or "outline") are two Liquids; give one of them',
      p.inside !== undefined ? "inside" : "outline",
    );
  }
  const falls = p.path === undefined;
  return [
    madeBy(
      {
        kind: "group",
        key: "liquid",
        children: stream({
          route: falls ? pourArc(route[0]!, route[1]!) : routeAlong(route),
          end: route[route.length - 1]!,
          t: p.t ?? 0.5,
          color: p.color,
          width: p.width ?? 0.16,
          splash: p.splash,
          seed: p.seed,
          falling: falls,
          taper: p.taper ?? (falls ? 0.45 : 0),
        }),
      },
      "group",
    ),
  ];
}

export const Liquid: Component = component({
  describe:
    'Liquid, standing in a container or flowing as a stream. Standing, filled to a level: water in a glass, batter in a bowl, oil in a pan. "inside" names the node or part whose shape holds it, such as "glass" or "pan.inside", which must enclose an area (a filled or closed shape); or give "outline", the container\'s inside as points in the scene, for a cup drawn as an open line. "level" is how full, 0 to 1 of the container\'s height: animate it to fill or empty. "wave" ripples the surface and "phase" moves the ripple (a clock param keeps it lapping); "bubbles" rise through it on "phase" too; "foam" froths the surface. Flowing, as a stream: give "from" (a lip, a spout, a tap) and "to", and it falls from one onto the other in an arc, thinning as it falls, with a splash where it lands; or give "path", points it runs along, for a gutter, a channel or a pipe. t runs a stream: from 0 it leaves, reaching its end by 0.2, flows, and from 0.8 its tail follows, gone by 1; animate a param from 0 to 1 over the words it pours on. width (0.16), taper (how much narrower it ends, 0 to 1) and splash (true) shape it. Points take expressions, {"$": "@bowl.lip"}. It draws where the container or its points are: give it no place, and add a body after its container, or give it a higher z, so it sits in it rather than behind it.',
  props: liquidProps,
  nodeProps: ["inside"],
  render: (p, ctx) => {
    const route = streamRoute(p);
    if (route !== undefined) {
      return streamOfLiquid(p, route);
    }
    let rings: Vec[][];
    if (p.outline !== undefined) {
      rings = [p.outline];
    } else if (p.inside !== undefined) {
      const area = ctx.shapeOf(p.inside);
      rings = area === undefined ? [] : ringsOf(area);
      if (rings.length === 0) {
        throw new RenderError(
          `Liquid: "${p.inside}" encloses no area to fill; name a node or part with a filled or closed shape, or give "outline", the container's inside as points`,
          "inside",
        );
      }
    } else {
      throw new RenderError(
        'Liquid: give "inside", the node or part that holds it, or "outline", the container\'s inside as points; or "from" and "to", or "path", for a stream',
        "inside",
      );
    }
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const ring of rings) {
      for (const [x, y] of ring) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    const surface = y0 + (y1 - y0) * p.level;
    const cx = (x0 + x1) / 2;
    const slope = libm.tan((p.tilt * Math.PI) / 180);
    const top = (x: number) =>
      surface +
      slope * (x - cx) +
      p.wave *
        (libm.sin(
          ((x - x0) / (x1 - x0 || 1)) * 2 * Math.PI * 1.5 +
            2 * Math.PI * p.phase,
        ) *
          0.7 +
          libm.sin(
            ((x - x0) / (x1 - x0 || 1)) * 2 * Math.PI * 3.2 -
              2 * Math.PI * 1.3 * p.phase,
          ) *
            0.3);
    const n = 40;
    const pad = 0.2;
    const edge: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const x = x0 - pad + ((x1 - x0 + 2 * pad) * i) / n;
      edge.push([x, top(x)]);
    }
    const body: Vec[] = [
      [x0 - pad, y0 - pad - 1],
      ...edge,
      [x1 + pad, y0 - pad - 1],
    ];
    const children: Element[] = [];
    if (p.level > 0) {
      children.push({
        kind: "path",
        key: "body",
        d: P.polyline(body, true),
        fill: p.color,
        stroke: null,
        opacity: p.opacity,
      });
      children.push({
        kind: "path",
        key: "surface",
        d: P.smooth(edge),
        fill: null,
        stroke: "white",
        width: 0.03,
        opacity: 0.35 * p.opacity,
      });
      if (p.foam > 0) {
        const rng = random(p.seed * 7919);
        const count = Math.round(((x1 - x0) / p.foam) * 2.2);
        for (let i = 0; i < count; i++) {
          const x = x0 + ((x1 - x0) * (i + rng())) / count;
          const r = p.foam * (0.35 + 0.4 * rng());
          children.push({
            kind: "path",
            key: `foam${i}`,
            d: P.circle(x, top(x) + r * (rng() - 0.3), r),
            fill: "white",
            stroke: null,
            opacity: 0.75,
          });
        }
      }
      for (let i = 0; i < p.bubbles; i++) {
        // Each bubble rises from the floor to the surface once a cycle of
        // the phase, wobbling, starting at a phase and place of its own.
        const rng = random(p.seed * 104729 + i);
        const x = x0 + (x1 - x0) * (0.12 + 0.76 * rng());
        const speed = 0.6 + 0.8 * rng();
        const u = (((p.phase * speed + rng()) % 1) + 1) % 1;
        const y = y0 + (top(x) - y0) * u;
        const r = 0.025 + 0.04 * rng() * (0.6 + u);
        if (y + r >= top(x)) {
          continue;
        }
        children.push({
          kind: "path",
          key: `bubble${i}`,
          d: P.circle(x + 0.06 * libm.sin(10 * u + 6 * rng()), y, r),
          fill: "#ffffff22",
          stroke: "white",
          width: 0.012,
          opacity: 0.8,
        });
      }
    }
    return madeBy(
      {
        kind: "group",
        key: "liquid",
        clip: rings.flatMap((r) => P.polyline(r, true)),
        children,
      },
      "group",
    );
  },
});

// ----- Piles ------------------------------------------------------------------

export type PileShape = "dot" | "pebble" | "grain" | "cube" | "coin";

export const PILE_SHAPES: readonly PileShape[] = [
  "dot",
  "pebble",
  "grain",
  "cube",
  "coin",
];

/** A pile's pieces, settled into a mound whose base is centered on 0,0. */
export interface PileOptions {
  readonly count: number;
  /**
   * Each piece's radius, between these two; or, as a single number,
   * the pieces' size across, each a quarter bigger or smaller.
   */
  readonly size: number | readonly [number, number];
  readonly width: number;
  readonly height: number;
  readonly shape: PileShape;
  readonly colors: readonly string[];
  readonly outline: string;
  /** How much has landed, 0 to 1: the first share of pieces, bottom up. */
  readonly fill: number;
  readonly seed: number;
  /** Where the mound's base is centered. */
  readonly at?: Vec;
}

/**
 * A pile of pieces: pebbles, curds, grains, chopped onion, coins.
 * Pieces drop into the mound's outline from the bottom up: each goes
 * to the lowest free place under a parabolic mound, so it fills as a
 * pile does, and `fill` shows the first share of them.
 */
export function pilePieces(o: PileOptions): PathElement[] {
  const rng = random(o.seed);
  const half = o.width / 2;
  const placed: { x: number; y: number; r: number }[] = [];
  const roof = (x: number) => o.height * Math.max(0, 1 - libm.pow(x / half, 2));
  const tries = 24;
  const size = o.size;
  const radius =
    typeof size === "number"
      ? () => size * (0.75 + 0.5 * rng()) * 0.5
      : () => lerp(size[0], size[1], rng());
  for (let i = 0; i < o.count; i++) {
    const r = radius();
    let best: { x: number; y: number } | null = null;
    for (let j = 0; j < tries; j++) {
      const x = (rng() * 2 - 1) * (half - r);
      // Rest on the ground or on the highest piece beneath.
      let y = r;
      for (const q of placed) {
        const dx = x - q.x;
        const reach = r + q.r;
        if (Math.abs(dx) < reach) {
          y = Math.max(y, q.y + Math.sqrt(reach * reach - dx * dx) * 0.92);
        }
      }
      if (y + r * 0.5 > roof(x) + r && placed.length > 0) {
        continue;
      }
      if (best === null || y < best.y) {
        best = { x, y };
      }
    }
    if (best === null) {
      continue;
    }
    placed.push({ ...best, r });
  }
  placed.sort((a, b) => a.y - b.y);
  const shown = Math.round(placed.length * Math.max(0, Math.min(1, o.fill)));
  const out: PathElement[] = [];
  const base = o.at;
  placed.slice(0, shown).forEach((q, i) => {
    const prng = random(o.seed * 31 + i);
    const color = o.colors[Math.floor(prng() * o.colors.length)]!;
    const turn = prng() * 180;
    const common = {
      kind: "path" as const,
      key: `piece${i}`,
      at: (base === undefined
        ? [q.x, q.y]
        : [base[0] + q.x, base[1] + q.y]) as Vec,
      rotate: turn,
      fill: color,
      stroke: o.outline,
      width: 0.012,
    };
    switch (o.shape) {
      case "pebble":
        out.push({
          ...common,
          d: P.smooth(
            Array.from({ length: 7 }, (_, k): Vec => {
              const a = (2 * Math.PI * k) / 7;
              const w = 1 + 0.18 * libm.sin(3 * a + prng() * 6);
              return [libm.cos(a) * q.r * w, libm.sin(a) * q.r * 0.8 * w];
            }),
            true,
          ),
        });
        break;
      case "grain":
        out.push({ ...common, d: P.ellipse(0, 0, q.r, q.r * 0.45) });
        break;
      case "cube":
        out.push({
          ...common,
          d: P.rect(-q.r * 0.85, -q.r * 0.85, q.r * 1.7, q.r * 1.7, q.r * 0.2),
        });
        break;
      case "coin":
        out.push({
          ...common,
          rotate: (turn - 90) * 0.15,
          d: P.ellipse(0, 0, q.r, q.r * 0.35),
        });
        break;
      case "dot":
        out.push({ ...common, d: P.circle(0, 0, q.r) });
        break;
    }
  });
  return out;
}

/** The box a pile is placed by: its mound's, from the ground up. */
export function pileBounds(
  width: number,
  height: number,
  size: number,
  at: Vec = [0, 0],
): [number, number, number, number] {
  return [at[0] - width / 2, at[1], at[0] + width / 2, at[1] + height + size];
}
