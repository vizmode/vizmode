/**
 * What crosses a membrane, and when (membrane.ts): every particle of
 * every process, and where it is as its process goes on.
 *
 * Each stands in a place of its own in the water, kept for it from the
 * first moment to the last, and leaves it only to cross. A process runs
 * as it does in life: what diffuses goes from where there is more of it
 * to where there is less, until there is as much on both sides, and what
 * a pump moves goes the other way.
 */

import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { add, mid, ramp } from "./cell-geom.ts";
import { hashed } from "./plant-geom.ts";
import type { MembraneBuild, Particle, Process } from "./membrane-types.ts";
import {
  HALF,
  PITCH,
  PROCESSES,
  TALL,
  THICK,
  places,
  spanOf,
} from "./membrane-types.ts";

export type Side = "out" | "in";

// ----- The water's volume ---------------------------------------------------------

/** What can't cross, on the side with more of it and the side with less. */
export const SOLUTES = { more: 10, less: 5 } as const;
/** The water drawn on each side to begin with, and what crosses in all. */
export const WATERS = 18;
const NET = 6;
const BACK = 2;

/** How far the membrane has moved, up where the cell has taken water in. */
export function shiftOf(b: MembraneBuild): number {
  const t = b.at.osmosis ?? 0;
  const way = b.tonicity === "hypotonic" ? 1 : -1;
  // Each side's share of the room comes to be its share of the solute.
  const most =
    2 * (TALL - THICK) * (SOLUTES.more / (SOLUTES.more + SOLUTES.less) - 1 / 2);
  return way * most * crossedShare(t);
}

/** The share of the net water that has crossed, smoothly. */
const crossedShare = (t: number): number => ramp(t, 0.04, 0.96);

/** A protein held on the inner face, between two that go through and clear of the pump. */
export function restingOn(
  proteins: MembraneBuild["proteins"],
): { readonly x: number; readonly half: number } | undefined {
  const at = places(proteins);
  for (let i = proteins.length - 1; i > 0; i--) {
    const [a, z] = [proteins[i - 1]!, proteins[i]!];
    if (a !== "pump" && z !== "pump") {
      const x0 = at[i - 1]! + HALF[a];
      const x1 = at[i]! - HALF[z];
      return { x: (x0 + x1) / 2, half: Math.min(1.7, (x1 - x0) / 2 - 0.2) };
    }
  }
  return undefined;
}

/** A place in the water, `f` of the way from the membrane to the edge. */
const depth = (side: Side, f: number, shift: number): number =>
  side === "out" ? lerp(shift + THICK, TALL, f) : lerp(shift - THICK, -TALL, f);

// ----- A place for each ------------------------------------------------------------

interface Place {
  readonly x: number;
  readonly f: number;
  readonly side: Side;
}

const CELL = 1.85;

/** Places in the water on one side, clear of the proteins, in a mixed order. */
function slots(b: MembraneBuild, side: Side): Place[] {
  const span = spanOf(b.proteins);
  const at = places(b.proteins);
  const deep = TALL - THICK;
  const nx = Math.floor((span - 1) / CELL);
  const ny = Math.floor((deep - 0.6) / CELL);
  const salt = side === "out" ? 3 : 41;
  const rest = restingOn(b.proteins);
  const all: Place[] = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      const n = j * nx + i;
      const x =
        -span / 2 +
        0.5 +
        ((i + 0.5 + 0.34 * (hashed(n, salt) - 0.5)) * (span - 1)) / nx;
      const f =
        (0.75 + (j + 0.5 + 0.34 * (hashed(n, salt + 1) - 0.5)) * CELL) /
        (deep + 0.6);
      const clear = b.proteins.every((p, k) => {
        const off = Math.abs(x - at[k]!);
        const d = f * deep;
        if (p === "glycoprotein") {
          return side === "in" ? off > 1.4 || d > 2.4 : off > 4.2 || d > 7.4;
        }
        if (p === "pump" && side === "in") {
          // And clear of the ATP beside it.
          const atp = x > at[k]! && off < 8.6 && d < 7.2;
          return (off > 5.4 || d > 9) && !atp;
        }
        if (p === "pump") {
          return off > 4 || d > 3.6;
        }
        // Room at the mouth, to come and go by.
        return off > HALF[p] + 0.6 || d > 2.6;
      });
      const held =
        side === "in" &&
        rest !== undefined &&
        Math.abs(x - rest.x) < rest.half + 0.6 &&
        f * deep < 2.7;
      if (clear && !held) {
        all.push({ x, f, side });
      }
    }
  }
  return spread(all, hashed(salt, b.seed));
}

/**
 * Places in the order that keeps any run of them far apart: each next
 * one is the farthest from those before it, so a few of a kind stand all
 * through the water, as they do in life, and not in a heap.
 */
function spread(all: readonly Place[], start: number): Place[] {
  const left = [...all];
  const deep = TALL - THICK;
  const near = left.map((p) => -hashed(p.x * 7 + p.f, 5));
  const out: Place[] = [];
  let next = Math.floor(start * left.length);
  while (left.length > 0) {
    const [p] = left.splice(next, 1) as [Place];
    near.splice(next, 1);
    out.push(p);
    // Past a dozen the first are forgotten: the next kind begins anew.
    const since = out.slice(-12);
    let best = -1;
    left.forEach((q, i) => {
      const d = Math.min(
        ...since.map((o) => Math.hypot(o.x - q.x, (o.f - q.f) * deep)),
      );
      const score = d + 0.3 * near[i]!;
      if (score > best) {
        best = score;
        next = i;
      }
    });
  }
  return out;
}

// ----- What crosses ------------------------------------------------------------------

/** One particle: where it stands, and its crossing, if it has one. */
interface Mover {
  readonly kind: Particle;
  readonly from: Place;
  readonly go?: {
    readonly to: Place;
    readonly by: Process;
    /** When in its process's count it leaves, and arrives. */
    readonly t0: number;
    readonly t1: number;
    /** Where it waits on its way, off the membrane's middle: share, then place. */
    readonly via: readonly (readonly [number, number, number])[];
  };
}

/** The moments of one turn of a carrier, a symporter or a pump. */
export const TURN = {
  /** Bound on the side it is open to. */
  bound: 0.3,
  turns: 0.4,
  turned: 0.54,
  let: 0.6,
  off: 0.84,
  back: 0.86,
} as const;

export const PUMP = {
  sodiumIn: [0.02, 0.14],
  atp: [0.1, 0.24],
  split: 0.27,
  outward: [0.3, 0.4],
  sodiumOut: [0.41, 0.56],
  potassiumIn: [0.52, 0.66],
  phosphateOff: [0.68, 0.78],
  inward: [0.74, 0.84],
  potassiumOut: [0.85, 0.99],
} as const;

/** Below the pump, where the ions come to the cleft they go up by, in file. */
const CLEFT = -10.2;

/** Where in the pump the three sodium and the two potassium are held. */
const HELD: readonly Vec[] = [
  [-0.5, -0.45],
  [0.5, -0.35],
  [0, 0.5],
];

/** Every particle of a membrane: the same for every count. */
const KEPT = new WeakMap<object, readonly Mover[]>();

export function movers(b: MembraneBuild): readonly Mover[] {
  const kept = KEPT.get(b);
  if (kept !== undefined) {
    return kept;
  }
  const out = moversOf(b);
  KEPT.set(b, out);
  return out;
}

function moversOf(b: MembraneBuild): Mover[] {
  const at = places(b.proteins);
  const xOf = (p: MembraneBuild["proteins"][number]): number =>
    at[b.proteins.indexOf(p)] ?? 0;
  const free: Record<Side, Place[]> = {
    out: slots(b, "out"),
    in: slots(b, "in"),
  };
  const taken: Record<Side, number> = { out: 0, in: 0 };
  const take = (side: Side): Place => {
    const all = free[side];
    const n = taken[side]++;
    const p = all[n % all.length]!;
    // A second round of them stands between the first.
    return n < all.length
      ? p
      : {
          ...p,
          x: p.x + (p.x > 0 ? -CELL / 2 : CELL / 2),
          f: Math.min(0.94, p.f + 0.07),
        };
  };
  const out: Mover[] = [];
  const stay = (kind: Particle, side: Side, n: number): void => {
    for (let i = 0; i < n; i++) {
      out.push({ kind, from: take(side) });
    }
  };
  const go = (
    kind: Particle,
    from: Side,
    by: Process,
    t0: number,
    t1: number,
    via: readonly (readonly [number, number, number])[],
  ): void => {
    out.push({
      kind,
      from: take(from),
      go: { to: take(from === "out" ? "in" : "out"), by, t0, t1, via },
    });
  };
  const has = (p: MembraneBuild["proteins"][number]): boolean =>
    b.proteins.includes(p);

  // ----- Sodium and potassium, far more sodium outside, more potassium in.
  const roomy = has("channel") || has("symporter");
  const turns = has("pump") ? PROCESSES.pump : 0;
  for (let n = 0; n < turns; n++) {
    for (let i = 0; i < 3; i++) {
      const [x, y] = HELD[i]!;
      const lag = 0.012 * i;
      go("sodium", "in", "pump", n + PUMP.sodiumIn[0] + lag, n + 0.6, [
        [0.14, xOf("pump") + x * 0.4, CLEFT - 1.1 * i],
        [0.22, xOf("pump") + x, y],
        [0.66, xOf("pump") + x, y],
        [0.78, xOf("pump") + x * 1.6 - 0.4, THICK + 1.6],
      ]);
    }
  }
  for (let n = 0; n < (has("channel") ? PROCESSES.flow : 0); n++) {
    for (let i = 0; i < 2; i++) {
      const t0 = n + 0.12 + 0.18 * i;
      go("sodium", "out", "flow", t0, t0 + 0.42, [
        [0.35, xOf("channel"), THICK + 1.5],
        [0.65, xOf("channel"), -THICK - 1.5],
      ]);
    }
  }
  for (let n = 0; n < (has("symporter") ? PROCESSES.cotransport : 0); n++) {
    const x = xOf("symporter");
    for (let i = 0; i < 2; i++) {
      go("sodium", "out", "cotransport", n + 0.02 + 0.02 * i, n + TURN.off, [
        [0.2, x + (i === 0 ? -0.7 : 0.7), THICK + 1.4],
        [0.3, x + (i === 0 ? -0.52 : 0.52), 0.35],
        [0.72, x + (i === 0 ? -0.52 : 0.52), 0.35],
        [0.84, x + (i === 0 ? -0.5 : 0.5), -THICK - 1.4],
      ]);
    }
  }
  stay("sodium", "out", roomy ? 12 : 9);
  stay("sodium", "in", 1);
  for (let n = 0; n < turns; n++) {
    for (let i = 0; i < 2; i++) {
      const [x, y] = HELD[i]!;
      go("potassium", "out", "pump", n + 0.5 + 0.015 * i, n + 1, [
        [0.14, xOf("pump") + x * 1.6 - 0.4, THICK + 1.6],
        [0.28, xOf("pump") + x, y],
        [0.68, xOf("pump") + x, y],
        [0.86, xOf("pump") + x * 0.4, CLEFT - 1.1 * i],
      ]);
    }
  }
  stay("potassium", "out", 1);
  stay("potassium", "in", roomy ? 12 : 8);

  // ----- Glucose: down its gradient by a carrier, up it with sodium.
  if (has("symporter")) {
    const x = xOf("symporter");
    for (let n = 0; n < PROCESSES.cotransport; n++) {
      go("glucose", "out", "cotransport", n + 0.1, n + 0.92, [
        [0.16, x, THICK + 1.6],
        [0.24, x, -0.5],
        [0.6, x, -0.5],
        [0.74, x, -THICK - 1.6],
      ]);
    }
    stay("glucose", "out", 1);
    stay("glucose", "in", 5);
  } else {
    const x = xOf("carrier");
    for (let n = 0; n < PROCESSES.carry; n++) {
      go("glucose", "out", "carry", n + 0.02, n + 0.9, [
        [0.18, x, THICK + 1.6],
        [0.3, x, 0],
        [0.64, x, 0],
        [0.78, x, -THICK - 1.6],
      ]);
    }
    stay("glucose", "out", 4);
    stay("glucose", "in", 1);
  }

  // ----- Oxygen, straight through between the lipids.
  const clear = between(b);
  const through = (i: number): [number, number] => {
    const x = clear[(i * 5 + 1) % clear.length]!;
    return [x, x + 0.5 * (hashed(i, 77) - 0.5)];
  };
  const breathe = (from: Side, t0: number, i: number): void => {
    const [x, y] = through(i);
    const way = from === "out" ? 1 : -1;
    go("oxygen", from, "diffuse", t0, t0 + 0.36, [
      [0.36, x, way * (THICK + 0.7)],
      [0.68, y, -way * (THICK + 0.7)],
    ]);
  };
  // Six in and one out leave as many on both sides; then as many each way.
  for (let i = 0; i < 6; i++) {
    breathe("out", 0.02 + 0.115 * i, i);
  }
  breathe("in", 0.4, 6);
  for (let i = 0; i < 2; i++) {
    breathe("out", 1.06 + 0.4 * i, 7 + 2 * i);
    breathe("in", 1.18 + 0.4 * i, 8 + 2 * i);
  }
  stay("oxygen", "out", 5);

  // ----- What can't cross, and the water that does.
  const full: Side = b.tonicity === "hypotonic" ? "in" : "out";
  const thin: Side = full === "in" ? "out" : "in";
  stay("solute", full, SOLUTES.more);
  stay("solute", thin, SOLUTES.less);
  const pore = xOf("aquaporin");
  const seep = (from: Side, t0: number): void => {
    const way = from === "out" ? 1 : -1;
    go("water", from, "osmosis", t0, t0 + 0.3, [
      [0.36, pore, way * (THICK + 0.6)],
      [0.68, pore, -way * (THICK + 0.6)],
    ]);
  };
  const pores = has("aquaporin") ? 1 : 0;
  for (let i = 0; i < pores * (NET + BACK); i++) {
    seep(thin, 0.02 + 0.092 * i);
  }
  for (let i = 0; i < pores * BACK; i++) {
    seep(full, 0.2 + 0.34 * i);
  }
  stay("water", thin, WATERS - NET - BACK);
  stay("water", full, WATERS - BACK);
  return out;
}

/** Places along the membrane with nothing but lipids. */
function between(b: MembraneBuild): number[] {
  const span = spanOf(b.proteins);
  const at = places(b.proteins);
  const out: number[] = [];
  for (let x = -span / 2 + 1; x < span / 2 - 1; x += PITCH) {
    if (
      b.proteins.every((p, i) => Math.abs(x - at[i]!) > HALF[p] + PITCH * 0.7)
    ) {
      out.push(x);
    }
  }
  return out;
}

// ----- Where each is -------------------------------------------------------------------

export interface At {
  readonly kind: Particle;
  readonly at: Vec;
  /** Which side of the membrane it is on, or neither while it crosses. */
  readonly side: Side | "crossing";
}

/** A particle never quite still: it goes a little one way and back. */
const stir = (b: MembraneBuild, i: number): Vec => {
  const t = Object.values(b.at).reduce((s, v) => s + v, 0);
  const a = 6.283 * hashed(i, 91);
  return [
    0.14 * libm.sin(5.1 * t + a) * (0.6 + hashed(i, 92)),
    0.14 * libm.cos(4.3 * t + 2 * a) * (0.6 + hashed(i, 93)),
  ];
};

/** Every particle of every kind, wherever its process has brought it. */
export function particles(b: MembraneBuild): At[] {
  const shift = shiftOf(b);
  const standing = (p: Place, i: number): Vec =>
    add([p.x, depth(p.side, p.f, shift)], stir(b, i));
  return movers(b).map((m, i): At => {
    const t = m.go === undefined ? 0 : (b.at[m.go.by] ?? 0);
    if (m.go === undefined || t <= m.go.t0) {
      return { kind: m.kind, at: standing(m.from, i), side: m.from.side };
    }
    if (t >= m.go.t1) {
      return { kind: m.kind, at: standing(m.go.to, i), side: m.go.to.side };
    }
    const u = (t - m.go.t0) / (m.go.t1 - m.go.t0);
    const stops: readonly (readonly [number, Vec])[] = [
      [0, standing(m.from, i)],
      ...m.go.via.map(([s, x, y]): readonly [number, Vec] => [
        s,
        [x, Math.max(y + shift, 0.8 - TALL)],
      ]),
      [1, standing(m.go.to, i)],
    ];
    let k = 0;
    while (k < stops.length - 2 && u > stops[k + 1]![0]) {
      k++;
    }
    const [u0, p0] = stops[k]!;
    const [u1, p1] = stops[k + 1]!;
    const at = mid(p0, p1, ramp(u, u0, u1));
    const y = at[1] - shift;
    return {
      kind: m.kind,
      at,
      side: y > THICK ? "out" : y < -THICK ? "in" : "crossing",
    };
  });
}

/** How many of a kind are on each side. */
export function counts(
  b: MembraneBuild,
  kind: Particle,
): { out: number; in: number; crossing: number } {
  const all = particles(b).filter((p) => p.kind === kind);
  const on = (s: At["side"]): number => all.filter((p) => p.side === s).length;
  return { out: on("out"), in: on("in"), crossing: on("crossing") };
}

// ----- How each protein stands -----------------------------------------------------------

/**
 * How far a protein that turns is open, 1 to the outside, -1 to the
 * inside, and 0 shut on both: it is never open to both at once.
 */
export function openness(b: MembraneBuild, by: Process): number {
  const t = b.at[by];
  if (by === "pump") {
    const u = t === undefined ? 0 : t % 1;
    return (
      -1 +
      2 * ramp(u, PUMP.outward[0], PUMP.outward[1]) -
      2 * ramp(u, PUMP.inward[0], PUMP.inward[1])
    );
  }
  const u = t === undefined ? 0 : t % 1;
  return (
    1 - 2 * ramp(u, TURN.turns, TURN.turned) + 2 * ramp(u, TURN.back, 0.98)
  );
}

/** How far the channel's gate is open. */
export function gateOf(b: MembraneBuild): number {
  const u = (b.at.flow ?? 0) % 1;
  return ramp(u, 0.02, 0.14) * (1 - ramp(u, 0.84, 0.96));
}
