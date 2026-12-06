/**
 * Matter: particles, pouring, liquids and heaps.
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

// ----- Particles --------------------------------------------------------------

export type ParticleShape = "dot" | "streak" | "flake" | "puff" | "ring";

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
  >
> &
  Pick<
    ParticleOptions,
    "to" | "count" | "rate" | "path" | "swirl" | "glow" | "blend" | "opacity"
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
        : Math.sin(Math.PI * Math.min(1, u * 1.4 + 0.0001) ** 0.8);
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
        scale: [1, Math.cos(((spin * age) / 180) * Math.PI * 1.7) || 0.05],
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
    const a0 = Math.atan2(offset[1], offset[0]);
    const r = r0 + speed * a;
    const turn = a0 + 2 * Math.PI * o.swirl * a;
    return [fx + r * Math.cos(turn), fy + r * Math.sin(turn)];
  }
  const k = o.drag;
  // Distance covered by a unit of launch speed, and by a unit of
  // gravity, after `a` of `t` under drag k.
  const travel = (s: number) => (k > 1e-9 ? (1 - Math.exp(-k * s)) / k : s);
  const fall = (s: number) =>
    k > 1e-9 ? (s - (1 - Math.exp(-k * s)) / k) / k : (s * s) / 2;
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
    vx = ax * Math.cos(turn) - ay * Math.sin(turn);
    vy = ax * Math.sin(turn) + ay * Math.cos(turn);
  } else {
    const rad = (angle * Math.PI) / 180;
    vx = speed * Math.cos(rad);
    vy = speed * Math.sin(rad);
  }
  let x = fx + offset[0] + vx * travel(a);
  let y = fy + offset[1] + vy * travel(a) - o.gravity * fall(a);
  if (o.wobble > 0) {
    // A sway across the way it goes, two or three times in its life.
    const w =
      o.wobble *
      Math.sin(sway + (5 * a) / life) *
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
    return [r * Math.cos(a), r * Math.sin(a)];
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
    'Sparks, smoke, fire, rain, snow, confetti, bubbles, magic, dust, a splash, a sprinkle of pepper, a spray of mist, drips and stirred specks, each a "kind" whose defaults any prop overrides. t is its time: a param animated from 0 to 1 from the word it fires on, {"animate": "hit", "to": 1, "at": "slash", "over": "line", "ease": "linear"}, or a clock for one that keeps going. Speeds are distances per unit of t and lives spans of it, so the span the beat gives sets the pace. A burst (count) is born at once; a stream (rate per unit of t) keeps coming while "emit" runs. "from" is where they are born and "to", if given, where each lands, falling on the way: pepper from the mill onto the pan. Points take expressions, {"$": "@sword.tip"}. It draws where its points are: give it no place. Each particle is keyed, "sparks.p3".',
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
    shape: z.enum(["dot", "streak", "flake", "puff", "ring"]).optional(),
    spawn: z.union([z.number().min(0), vec]).optional(),
    wobble: z.number().min(0).optional(),
    swirl: z.number().optional(),
    path: z.array(vec).optional(),
    seed: z.number().int().default(1),
    glow: z.number().min(0).optional(),
    blend: z.enum(["normal", "screen"]).optional(),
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
  // flown, so placing against it never chases them.
  bounds: (p) => {
    const [x, y] = p.from;
    return [x - 0.05, y - 0.05, x + 0.05, y + 0.05];
  },
});

// ----- Pouring ----------------------------------------------------------------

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

export const Pour: Component = component({
  describe:
    'Liquid poured from one place to another: a stream falling from "from" (a lip, a spout, a tap) in an arc onto "to", with a splash where it lands. t runs it: from 0 the stream leaves the lip and reaches "to" by 0.2, flows, and from 0.8 its tail falls away, gone by 1; animate a param from 0 to 1 over the words it pours on. To show the target filling, animate a Liquid\'s level with the same param. Points take expressions, {"$": "@bowl.lip"}. It draws where its points are: give it no place.',
  props: z.object({
    from: vec,
    to: vec,
    t: z.number(),
    color: z.string().default("#e8d9a0"),
    width: z.number().positive().default(0.16),
    splash: z.boolean().default(true),
    seed: z.number().int().default(1),
  }),
  render: (p) => {
    const at = pourArc(p.from, p.to);
    const t = Math.max(0, Math.min(1, p.t));
    // The head falls faster as it goes, as anything dropped does, so it
    // covers the arc by its parameter's square root of the time.
    const head = Math.min(1, Math.sqrt(Math.min(1, t / 0.2)));
    const tail = t <= 0.8 ? 0 : Math.min(1, Math.sqrt((t - 0.8) / 0.2));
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
        // The stream thins as it falls and speeds up, as poured honey
        // narrows toward the pan.
        const w =
          (p.width / 2) *
          (1 - 0.45 * s) *
          (1 + 0.06 * Math.sin(17 * s + p.seed));
        left.push([q[0] - (dy / l) * w, q[1] + (dx / l) * w]);
        right.push([q[0] + (dy / l) * w, q[1] - (dx / l) * w]);
      }
      out.push({
        kind: "path",
        key: "stream",
        d: P.smooth([...left, ...right.reverse()], true),
        fill: p.color,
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
            return [q[0] - p.width * 0.18 * (1 - 0.45 * s), q[1]] as Vec;
          }),
        ),
        fill: null,
        stroke: "white",
        width: p.width * 0.12,
        opacity: 0.35,
      });
    }
    if (p.splash) {
      // Drops thrown up where the stream lands, while it lands.
      out.push(
        particles({
          key: "splash",
          kind: "splash",
          t,
          from: p.to,
          emit: [0.2, 0.85],
          rate: 160,
          life: [0.04, 0.08],
          speed: [4, 9],
          gravity: 220,
          size: [p.width * 0.15, p.width * 0.25],
          colors: [p.color],
          seed: p.seed,
        }),
      );
    }
    return out;
  },
  bounds: (p) => {
    const x0 = Math.min(p.from[0], p.to[0]);
    const x1 = Math.max(p.from[0], p.to[0]);
    const y0 = Math.min(p.from[1], p.to[1]);
    const y1 = Math.max(p.from[1], p.to[1]);
    return [x0, y0, x1, y1];
  },
});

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

export const Liquid: Component = component({
  describe:
    'Liquid standing in a container, filled to a level: water in a glass, batter in a bowl, oil in a pan. "inside" names the node or part whose shape holds it, such as "glass" or "pan.inside", which must enclose an area (a filled or closed shape); or give "outline", the container\'s inside as points in the scene, for a cup drawn as an open line. "level" is how full, 0 to 1 of the container\'s height: animate it to fill or empty. "wave" ripples the surface and "phase" moves the ripple (a clock param keeps it lapping); "bubbles" rise through it on "phase" too; "foam" froths the surface. It draws where the container is: give it no place, and add it after the container, or give it a higher z, so it sits in it rather than behind it.',
  props: z.object({
    inside: z.string().optional(),
    outline: z.array(vec).min(3).optional(),
    level: z.number().min(0).max(1).default(0.5),
    color: z.string().default("blue"),
    opacity: z.number().min(0).max(1).default(0.8),
    wave: z.number().min(0).default(0.04),
    phase: z.number().default(0),
    tilt: z.number().min(-60).max(60).default(0),
    bubbles: z.number().int().min(0).max(80).default(0),
    foam: z.number().min(0).default(0),
    seed: z.number().int().default(1),
  }),
  nodeProps: ["inside"],
  render: (p, ctx) => {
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
        'Liquid: give "inside", the node or part that holds it, or "outline", the container\'s inside as points',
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
    const slope = Math.tan((p.tilt * Math.PI) / 180);
    const top = (x: number) =>
      surface +
      slope * (x - cx) +
      p.wave *
        (Math.sin(
          ((x - x0) / (x1 - x0 || 1)) * 2 * Math.PI * 1.5 +
            2 * Math.PI * p.phase,
        ) *
          0.7 +
          Math.sin(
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
          d: P.circle(x + 0.06 * Math.sin(10 * u + 6 * rng()), y, r),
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

// ----- Heap -------------------------------------------------------------------

export const Heap: Component = component({
  describe:
    'A heap of pieces piled into a mound on 0,0, its base on the ground there: pebbles, curds, grains, chopped onion, coins. n is how many, size their size, width and height the mound\'s; "shape" is "pebble", "grain", "cube" or "coin". "fill" from 0 to 1 shows the first share of them, bottom up, so animating it builds the heap as something is poured on. The same seed gives the same heap.',
  props: z.object({
    n: z.number().int().min(1).max(400).default(40),
    size: z.number().positive().default(0.16),
    width: z.number().positive().default(2.4),
    height: z.number().positive().default(1),
    shape: z.enum(["pebble", "grain", "cube", "coin"]).default("pebble"),
    colors: z
      .array(z.string())
      .min(1)
      .default(["#c9b89a", "#b5a283", "#d8cbb0"]),
    outline: z.string().default("#00000055"),
    fill: z.number().min(0).max(1).default(1),
    seed: z.number().int().default(1),
  }),
  render: (p) => {
    const rng = random(p.seed);
    // Pieces drop into the mound's outline from the bottom up: each goes
    // to the lowest free place under a parabolic mound, so the heap
    // fills like a pile does.
    const half = p.width / 2;
    const placed: { x: number; y: number; r: number }[] = [];
    const roof = (x: number) => p.height * Math.max(0, 1 - (x / half) ** 2);
    const tries = 24;
    for (let i = 0; i < p.n; i++) {
      const r = p.size * (0.75 + 0.5 * rng()) * 0.5;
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
    const shown = Math.round(placed.length * p.fill);
    const out: PathElement[] = [];
    placed.slice(0, shown).forEach((q, i) => {
      const prng = random(p.seed * 31 + i);
      const color = p.colors[Math.floor(prng() * p.colors.length)]!;
      const turn = prng() * 180;
      const common = {
        kind: "path" as const,
        key: `piece${i}`,
        at: [q.x, q.y] as Vec,
        rotate: turn,
        fill: color,
        stroke: p.outline,
        width: 0.012,
      };
      switch (p.shape) {
        case "pebble":
          out.push({
            ...common,
            d: P.smooth(
              Array.from({ length: 7 }, (_, k): Vec => {
                const a = (2 * Math.PI * k) / 7;
                const w = 1 + 0.18 * Math.sin(3 * a + prng() * 6);
                return [Math.cos(a) * q.r * w, Math.sin(a) * q.r * 0.8 * w];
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
            d: P.rect(
              -q.r * 0.85,
              -q.r * 0.85,
              q.r * 1.7,
              q.r * 1.7,
              q.r * 0.2,
            ),
          });
          break;
        case "coin":
          out.push({
            ...common,
            rotate: (turn - 90) * 0.15,
            d: P.ellipse(0, 0, q.r, q.r * 0.35),
          });
          break;
      }
    });
    return out;
  },
  bounds: (p) => [-p.width / 2, 0, p.width / 2, p.height + p.size],
});
