/**
 * A virus infecting its cell (virus.ts): near it, attached, entered, its
 * genome and proteins copied, the new viruses leaving. How one enters,
 * where it is copied and how it leaves are its build's, so each step is
 * drawn once and every virus takes the steps its life has.
 *
 * The cell is 2 long and stays where it is from first to last, as does
 * the frame round it. The virus beside it is drawn far too large, by
 * `largerBy`, or it would be too small to see.
 */

import type { Element } from "./draw.ts";
import { mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  TAU,
  add,
  around,
  dist,
  dots,
  inset,
  inside,
  mid,
  normals,
  put,
  putAll,
  ramp,
  rings,
  rodOutline,
  roundOutline,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import { nucleoidLoop } from "./cell-organelles.ts";
import { COLORED } from "./cell-types.ts";
import type { Foot, Layer, Stand, State } from "./virus-draw.ts";
import {
  WHOLE,
  coreLayers,
  headOutline,
  laid,
  layersOf,
  neckOf,
  reachOf,
  rim,
  scattered,
  spikesAt,
  stood,
  tangle,
  together,
} from "./virus-draw.ts";
import type { VirusBuild } from "./virus-types.ts";

/** A virus's radius beside its cell, its spikes and fibers apart. */
const ROUND = 0.135;
/** A phage's length there, from its baseplate to the top of its head. */
const LONG = 0.47;
/** The same where its cell is drawn to become two, and so is smaller. */
const LONG_BY_TWO = 0.38;
/** How long a cell that is to grow and become two is drawn when it is new. */
export const NEWBORN = 1.5;

const SMALL: State = { ...WHOLE, detail: false };

/** A phage's length in nanometers: its head, its tail and its baseplate. */
export const longOf = (b: VirusBuild): number => b.tailed.head + neckOf(b, 0);

/** The scale a virus's own frame is laid at beside its cell. */
export const scaleOf = (b: VirusBuild): number =>
  b.form !== "phage"
    ? ROUND
    : (b.life.lysogenic ? LONG_BY_TWO : LONG) / longOf(b);

/** How many times too large a virus is drawn beside the cell it infects. */
export function largerBy(b: VirusBuild): number {
  const cell = (b.life.lysogenic ? NEWBORN : 2) / (b.host.size * 1000);
  const virus = b.form === "phage" ? scaleOf(b) : (2 * ROUND) / b.size;
  return virus / cell;
}

/** The frame: the cell and the room round it, the same at every step. */
export function infectBounds(
  b: VirusBuild,
): readonly [number, number, number, number] {
  if (b.life.lysogenic) {
    return [-1.72, -1.1, 1.72, 1.1];
  }
  return b.host.form === "rod"
    ? [-1.62, -1.12, 1.62, 1.12]
    : [-1.52, -b.host.width - 0.5, 1.52, b.host.width + 0.5];
}

export interface Infection {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

export const named = (key: string, layers: readonly Layer[]): Element[] =>
  part(key, laid(layers));

/** Several of a thing as one part, with no names within it. */
export const crowd = (
  key: string,
  all: readonly (readonly Layer[])[],
): Element[] => part(key, laid(together(all), false));

const circle = (c: Vec, r: number, n = 32): Vec[] =>
  Array.from({ length: n }, (_, i) => spoke(c, r, (i / n) * TAU));

// ----- Passing through a membrane ---------------------------------------------------------

interface Disc {
  readonly at: Vec;
  readonly r: number;
}

/** Where the line from `a`, outside a disc, to `b`, within it, meets its edge. */
function meeting(a: Vec, b: Vec, d: Disc): Vec {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) {
    const t = (lo + hi) / 2;
    if (dist(mid(a, b, t), d.at) > d.r) {
      lo = t;
    } else {
      hi = t;
    }
  }
  return mid(a, b, hi);
}

/**
 * A loop with a disc that crosses its edge joined to it, as a bud is, or
 * taken from it, as a pit is. One that does not cross it changes nothing.
 */
export function crossed(
  loop: readonly Vec[],
  d: Disc,
  how: "bud" | "pit",
): Vec[] {
  const n = loop.length;
  const within = loop.map((p) => dist(p, d.at) < d.r);
  const first = within.findIndex((h, i) => h && !within[(i + n - 1) % n]!);
  if (first < 0) {
    return [...loop];
  }
  let m = 0;
  while (within[(first + m) % n]!) {
    m++;
  }
  const from = meeting(loop[(first + n - 1) % n]!, loop[first]!, d);
  const to = meeting(loop[(first + m) % n]!, loop[(first + m - 1) % n]!, d);
  const a0 = libm.atan2(from[1] - d.at[1], from[0] - d.at[0]);
  let a1 = libm.atan2(to[1] - d.at[1], to[0] - d.at[0]);
  // The loop runs counter-clockwise: round a bud it goes on so, by the
  // far side, and round a pit the other way, by the side within.
  if (how === "bud" && a1 <= a0) {
    a1 += TAU;
  } else if (how === "pit" && a1 >= a0) {
    a1 -= TAU;
  }
  return [
    ...Array.from({ length: n - m }, (_, i) => loop[(first + m + i) % n]!),
    ...Array.from({ length: 23 }, (_, i) =>
      spoke(d.at, d.r, lerp(a0, a1, i / 22)),
    ),
  ];
}

export interface Gap {
  readonly at: Vec;
  readonly half: number;
}

/** A closed line less what lies within any of these gaps in it. */
export function broken(loop: readonly Vec[], gaps: readonly Gap[]): Vec[][] {
  const open = gaps.filter((g) => g.half > 0.001);
  if (open.length === 0) {
    return [[...loop, loop[0]!]];
  }
  const n = 200;
  const fine = around(loop, n);
  const cut = fine.map((p) => open.some((g) => dist(g.at, p) < g.half));
  const start = cut.findIndex((c, i) => !c && cut[(i + n - 1) % n]!);
  if (start < 0) {
    return cut.includes(true) ? [] : [[...loop, loop[0]!]];
  }
  const runs: Vec[][] = [[]];
  for (let i = 0; i < n; i++) {
    const k = (start + i) % n;
    if (!cut[k]!) {
      runs.at(-1)!.push(fine[k]!);
    } else if (runs.at(-1)!.length > 0) {
      runs.push([]);
    }
  }
  return runs.filter((r) => r.length > 2);
}

/**
 * How far what is in a burst cell draws in, as a share of the way to its
 * middle and at the most, and how far it swells out.
 */
const DRAWN_IN = 0.36;
const MOST_IN = 0.2;
const SWELLS = 0.07;

/** What is left in a burst cell, and how any place in the cell goes with it. */
export interface Spill {
  readonly flow: (p: Vec) => Vec;
  readonly pool: readonly (readonly Vec[])[];
}

/**
 * What was in a cell as it runs out, `s` of the way: it draws in from
 * the wall toward `middle`, unevenly, swells out at each breach, and is
 * let go there as a cloud with drops beyond, which dwindle. It thins by
 * its shape and never by its color, so it is as plain on a dark page as
 * on a light one.
 */
export function spilled(
  loop: readonly Vec[],
  breaches: readonly Gap[],
  s: number,
  middle: Vec,
): Spill {
  if (s <= 0) {
    return { flow: (p) => p, pool: [loop] };
  }
  const fine = around(loop, 120);
  const ns = normals(fine);
  const ways = breaches.map((g) => {
    const far = fine.map((p) => dist(p, g.at));
    return { ...g, out: ns[far.indexOf(Math.min(...far))]! };
  });
  const flow = (p: Vec): Vec => {
    let held = 1;
    let on: Vec = [0, 0];
    for (const g of ways) {
      const near = 1 - ramp(dist(p, g.at), 0.15 * g.half, 1.6 * g.half);
      held = Math.min(held, 1 - near);
      on = add(on, [g.out[0] * SWELLS * near, g.out[1] * SWELLS * near]);
    }
    const a = libm.atan2(p[1] - middle[1], p[0] - middle[0]);
    const uneven = 1 + 0.3 * libm.sin(5 * a + 0.7) + 0.22 * libm.sin(8 * a + 2);
    const deep = Math.min(DRAWN_IN, MOST_IN / (dist(p, middle) || 1));
    const q = mid(p, middle, deep * s * held * uneven);
    return [q[0] + on[0] * s, q[1] + on[1] * s];
  };
  // A cloud at each breach, and three drops beyond it.
  const drops = ways.flatMap((g, i) =>
    [0, 1, 2, 3].flatMap((j): Vec[][] => {
      const from = 0.05 + 0.15 * j;
      const size =
        (j === 0 ? 0.46 * g.half : 0.04 - 0.009 * j) *
        ramp(s, from, from + 0.35) *
        (1 - 0.35 * ramp(s, 0.5, 1));
      if (size < 0.004) {
        return [];
      }
      // A wider breach lets it go further.
      const out =
        (g.half / 0.28) *
        (j === 0
          ? 0.15 * s - 0.05
          : (0.135 + 0.03 * j + 0.01 * hashed(i, j)) * s);
      const aside = (hashed(i, j + 7) - 0.5) * g.half * (j === 0 ? 0.3 : 1.1);
      const at: Vec = [
        g.at[0] + g.out[0] * out - g.out[1] * aside,
        g.at[1] + g.out[1] * out + g.out[0] * aside,
      ];
      return [
        j === 0
          ? roundOutline(size, size * 0.8, 2.6 * i, 24).map((p) =>
              add(at, put(p, [0, 0], libm.atan2(g.out[1], g.out[0]) + 1.57)),
            )
          : circle(at, size, 14),
      ];
    }),
  );
  return { flow, pool: [fine.map(flow), ...drops] };
}

// ----- A bacterium, and the phages that burst it -------------------------------------------

/** Where along the cell the phage lands. */
const LANDS = -0.5;

/** A new phage's: where it is put together, the breach it leaves by, and where to. */
export interface Seat {
  readonly at: Vec;
  readonly turn: number;
  readonly by: Vec;
  readonly out: Vec;
  readonly then: number;
}

const NEW: readonly Seat[] = [
  {
    at: [0.62, 0.2],
    turn: -1.62,
    by: [1.05, 0.1],
    out: [1.36, 0.46],
    then: -0.9,
  },
  {
    at: [0.06, 0.21],
    turn: 1.52,
    by: [0.46, 0.45],
    out: [0.62, 0.84],
    then: 0.35,
  },
  {
    at: [-0.06, -0.21],
    turn: 1.6,
    by: [-0.2, -0.45],
    out: [-0.1, -0.82],
    then: 2.75,
  },
  {
    at: [0.5, -0.2],
    turn: -1.5,
    by: [1.02, -0.12],
    out: [1.32, -0.46],
    then: -2.1,
  },
  {
    at: [-0.62, -0.19],
    turn: 1.5,
    by: [-1.04, -0.08],
    out: [-1.34, -0.46],
    then: 1.95,
  },
  { at: [-0.5, 0.2], turn: -1.55, by: [-1.02, 0.1], out: [-1.3, 0.5], then: 1 },
];

/** Where the wall gives way. */
const BREACHES: readonly Gap[] = [
  { at: [1, 0], half: 0.33 },
  { at: [0.46, 0.42], half: 0.24 },
  { at: [-0.2, -0.42], half: 0.24 },
  { at: [-1, 0], half: 0.33 },
];

/**
 * The new phages, `t` of the way through: a head, its DNA packed in, its
 * tail put on, and then out by the breach nearest.
 */
export function newPhages(
  b: VirusBuild,
  t: number,
  seats: readonly Seat[],
  k: number,
): Layer[][] {
  return seats.flatMap((p, i): Layer[][] => {
    const from = 2.4 + 0.05 * i;
    const size = ramp(t, from, from + 0.16);
    if (size <= 0.03) {
      return [];
    }
    const tail = ramp(t, from + 0.2, from + 0.34);
    const go = ramp(t, 3.15 + 0.06 * i, 3.66 + 0.06 * i);
    const at = go <= 0 ? p.at : stretch([p.at, p.by, p.out], 0, go).at(-1)!;
    const layers = layersOf(b, {
      ...SMALL,
      full: ramp(t, from + 0.12, from + 0.28),
      bare: tail < 0.6,
      folded: 1 - ramp(go, 0.45, 0.9),
    }).filter((l) => tail > 0.3 || l.key === "capsid" || l.key === "dna");
    // It turns about the middle of its length.
    return [
      stood(stood(layers, { at: [0, -longOf(b) / 2], turn: 0, k: 1 }), {
        at,
        turn: lerp(p.turn, p.then, go),
        k: k * lerp(0.5, 1, size),
      }),
    ];
  });
}

/** Heads and tails not yet put together, each where and how it lies. */
export function unjoined(
  b: VirusBuild,
  t: number,
  k: number,
  heads: readonly (readonly [number, number, number])[],
  tails: readonly (readonly [number, number, number])[],
): Layer[][] {
  const c = b.colors;
  const spare = ramp(t, 2.35, 2.7) * (1 - ramp(t, 3.05, 3.4));
  const bits = (
    layers: readonly Layer[],
    middle: number,
    stands: readonly (readonly [number, number, number])[],
  ): Layer[][] =>
    spare <= 0.03
      ? []
      : stands.map(([x, y, turn]) =>
          stood(stood(layers, { at: [0, -middle], turn: 0, k: 1 }), {
            at: [x, y],
            turn,
            k: k * spare,
          }),
        );
  const head = headOutline(b);
  return [
    ...bits(
      [
        { key: "capsid", color: c.capsid, facets: [head] },
        { key: "capsid", color: c.interior, facets: [inset(head, 7)] },
      ],
      b.tailed.head / 2,
      heads,
    ),
    ...bits(
      layersOf(b, { ...SMALL, full: 0, bare: true }).filter((l) =>
        l.key.startsWith("tail"),
      ),
      neckOf(b, 0) / 2,
      tails,
    ),
  ];
}

function bacterium(b: VirusBuild, t: number): Infection {
  const h = COLORED.rod;
  const c = b.colors;
  const r = b.host.width;
  const k = scaleOf(b);
  const burst = ramp(t, 3.05, 3.5);
  const spent = ramp(t, 3.1, 3.9);
  const layer = (d: number): Vec[] => rodOutline(1, r, 0, 0, d)[0]!;
  const gaps = BREACHES.map((g) => ({ at: g.at, half: g.half * burst }));
  const ring = (d: number): Vec[][] => broken(layer(d), gaps);

  // ----- The phage that infects it: above the cell, then on it, its
  // sheath contracting to drive its tube through the wall.
  const high = lerp(0.36, 0, ramp(t, 0.1, 1));
  const drawn = ramp(t, 1.12, 1.45);
  const given = ramp(t, 1.5, 1.97);
  const foot: Vec = [LANDS, r + high + 0.004];
  const tip: Vec = [LANDS, r - reachOf(b, drawn) * k];

  // ----- Its DNA, down the tube and round into a ring; then its copies.
  const ringed = nucleoidLoop(0.24, 0.2, b.seed + 4)
    .filter((_, i) => i % 3 === 0)
    .map((p): Vec => add(p, [-0.62, -0.06]));
  const at0 = 12;
  const way = [
    tip,
    mid(tip, ringed[at0]!),
    ...ringed.slice(at0),
    ...ringed.slice(0, at0 + 1),
  ];
  const strands: Vec[][] = [];
  if (given > 0.01) {
    const neck = neckOf(b, drawn) * k;
    strands.push(
      given < 1
        ? [
            add(foot, [0, neck]),
            add(foot, [0, neck / 2]),
            ...stretch(way, 0, given),
          ]
        : [...ringed, ringed[0]!].map((p) =>
            // Packed into a head in its turn.
            mid(p, NEW[4]!.at, ramp(t, 2.6, 2.8)),
          ),
    );
    if (t >= 2.79) {
      strands.pop();
    }
  }
  const copied = ramp(t, 2.1, 2.5);
  (
    [
      [0.06, 0.2],
      [0.6, 0.16],
      [0.46, -0.2],
      [0, -0.2],
      [0.24, 0],
    ] as const
  ).forEach((at, i) => {
    // Each goes into a head, but for the last.
    const size =
      copied * (i > 3 ? 1 : 1 - ramp(t, 2.5 + 0.04 * i, 2.8 + 0.04 * i));
    if (size > 0.03) {
      const l = nucleoidLoop(0.14, 0.08, b.seed + 7 + i)
        .filter((_, j) => j % 5 === 0)
        .map((p) => put(p, at, i * 0.9, size));
      strands.push([...l, l[0]!]);
    }
  });

  // ----- The cell's own chromosome, cut up for what it is made of.
  const cutUp = ramp(t, 2.05, 2.5);
  const own = nucleoidLoop(0.54, r * 0.56, 1).map((p) => add(p, [0.26, 0]));
  const shut = [...own, own[0]!];
  const n = 15;
  const pieces =
    cutUp <= 0
      ? [shut]
      : cutUp >= 0.99
        ? []
        : Array.from({ length: n }, (_, i) =>
            stretch(shut, (i + 0.48 * cutUp) / n, (i + 1 - 0.48 * cutUp) / n),
          );

  // ----- The new phages, and what they are made of.
  const copies = newPhages(b, t, NEW, k);
  const loose = unjoined(
    b,
    t,
    k,
    [
      [0.52, 0, 1.45],
      [-0.04, 0, 1.7],
    ],
    [
      [0.78, 0, 1.5],
      [-0.32, 0, 1.63],
      [-0.72, 0, 1.55],
    ],
  );

  // ----- The cell. What was in it is let out with them.
  const spill = spilled(layer(0.066), BREACHES, spent, [0, 0]);
  const ribs = scattered(layer(0.12), 70, 0.0115, 8).map(
    ([x, y, q]): [number, number, number] => [...spill.flow([x, y]), q],
  );
  const outer = mix(h.membrane, "#8a4fa0", 0.45);
  const stand: Stand = { at: foot, turn: 0, k };
  return {
    els: [
      ...part("hostCytoplasm", [
        soft(spill.pool, h.cytoplasm, { key: "outside" }),
      ]),
      ...part("hostWall", [
        strokes(ring(0.011), outer, 0.024),
        strokes(ring(0.034), h.wall, 0.024),
      ]),
      ...part("hostMembrane", [strokes(ring(0.058), h.membrane, 0.026)]),
      ...part("hostRibosomes", [dots(ribs, h.ribosomes)]),
      ...part(
        "hostDna",
        pieces.length === 0
          ? []
          : [
              ...(cutUp >= 0.5
                ? []
                : [
                    soft(
                      [
                        roundOutline(0.62, r * 0.66, 1.4, 22).map((p) =>
                          add(p, [0.26, 0]),
                        ),
                      ],
                      mix(h.nucleoid, "#ffffff", 0.76),
                      { opacity: 1 - 2 * cutUp },
                    ),
                  ]),
              strokes(pieces, h.nucleoid, 0.02 * (1 - 0.6 * cutUp)),
              strokes(
                pieces,
                mix(h.nucleoid, "#ffffff", 0.6),
                0.007 * (1 - 0.6 * cutUp),
              ),
            ],
      ),
      ...part(
        "genomeCopies",
        strands.length === 0 ? [] : [strokes(strands, c.genome, 0.015)],
        1 - spent,
      ),
      ...crowd("proteins", loose),
      ...crowd("copies", copies),
      ...named(
        "virus",
        stood(layersOf(b, { ...SMALL, full: 1 - given, drawn }), stand),
      ),
    ],
    anchors: {
      virus: add(foot, [0, (longOf(b) / 2) * k]),
      contact: [LANDS, r],
    },
  };
}

// ----- An animal's cell --------------------------------------------------------------------

/** Where the virus comes to the cell, as an angle from its middle. */
const COMES = 0.66;

interface Door {
  readonly a: number;
  readonly from: number;
  readonly to: number;
}

/**
 * Where the new viruses leave, round the cell, and when each sets out and
 * is away. The last of them are still on their way at the last step.
 */
const DOORS: Readonly<Record<VirusBuild["life"]["leave"], readonly Door[]>> = {
  budding: [
    { a: -0.28, from: 3.02, to: 3.62 },
    { a: 1.5, from: 3.12, to: 3.74 },
    { a: 2.5, from: 3.22, to: 3.88 },
    { a: -1.05, from: 3.32, to: 4.12 },
    { a: 0.16, from: 3.42, to: 4.4 },
  ],
  // A vesicle is wider than a bud, so there is room for fewer.
  exocytosis: [
    { a: 0.02, from: 3.02, to: 3.62 },
    { a: 1.45, from: 3.14, to: 3.78 },
    { a: 2.5, from: 3.26, to: 4.16 },
    { a: -0.95, from: 3.38, to: 4.5 },
  ],
  bursting: [],
};

/** One place on a membrane, and the way out of the cell there. */
interface Edge {
  readonly at: Vec;
  readonly out: Vec;
}

const off = (e: Edge, d: number): Vec => [
  e.at[0] + e.out[0] * d,
  e.at[1] + e.out[1] * d,
];
const turnOf = (v: Vec): number => libm.atan2(v[1], v[0]);

/** What the steps add to the cell, in the order they are drawn. */
interface Stage {
  /** The cell's membrane, as buds and pits have it. */
  loop: Vec[];
  readonly virus: Layer[][];
  /** Spikes left in a membrane by the virus, and set there for the new ones. */
  readonly shed: Layer[][];
  readonly buds: Layer[][];
  readonly copies: Layer[][];
  /** The vesicles the new ones are carried out in. */
  readonly carried: Vec[][];
  readonly gaps: Gap[];
  readonly nuclearGaps: Gap[];
  endosome?: { readonly d: Disc; readonly open: number };
  /** Where the virus's core is, once it is let in. */
  core?: Vec;
}

function animal(b: VirusBuild, t: number): Infection {
  const c = b.colors;
  const h = COLORED.round;
  const { life, host } = b;
  const R = ROUND;
  const nm = 2 / b.size;
  const rest = roundOutline(1, host.width, 0.7, 96);
  const ns = normals(rest);
  const edge = (a: number): Edge => {
    const i = Math.round(((a / TAU + 1) % 1) * rest.length) % rest.length;
    return { at: rest[i]!, out: ns[i]! };
  };
  // One that fills with new viruses swells to hold them.
  const swells = life.leave === "bursting" ? 0.24 : 0;
  const widest = host.nucleus * (1 + swells);
  const N = {
    at: [-0.24 + 0.12 * host.nucleus, -0.16] as Vec,
    r: host.nucleus * (1 + swells * ramp(t, 2.5, 2.95)),
  };
  const door = edge(COMES);
  const toward = turnOf([door.at[0] - N.at[0], door.at[1] - N.at[1]]);
  /** Where what is let in stands in the cytoplasm, on its way. */
  const within = spoke(N.at, (N.r + dist(N.at, door.at)) / 2, toward);
  /** How far out its spikes or fibers reach, from its middle. */
  const proud =
    R *
    (1 +
      nm *
        (b.form === "enveloped"
          ? Math.max(0, ...b.spikes.map((s) => s.length))
          : b.fiber));
  const st: Stage = {
    loop: [...rest],
    virus: [],
    shed: [],
    buds: [],
    copies: [],
    carried: [],
    gaps: [],
    nuclearGaps: [],
  };
  const feetOf = rim(b, false);
  const spiked = (feet: readonly (readonly Foot[])[], at: Vec, k = R) =>
    stood(
      b.spikes.flatMap((s, i) => spikesAt(s, feet[i]!, nm, false)),
      { at, turn: 0, k },
    );
  /** Spikes standing in the membrane round a place on it. */
  const patch = (a: number, reach: readonly number[], k: number): Layer[] =>
    k <= 0.05
      ? []
      : spiked(
          b.spikes.map((_, j) =>
            reach
              .filter((_q, i) => i % b.spikes.length === j)
              .map((q) => {
                const e = edge(a + q);
                const p = off(e, 0.014);
                return { at: [p[0] / R, p[1] / R], turn: turnOf(e.out), k };
              }),
          ),
          [0, 0],
        );
  /** Those of a virus at a disc's place that are outside the cell. */
  const outside = (at: Vec): Layer[] =>
    spiked(
      feetOf.map((fs) => fs.filter((f) => !inside(rest, put(f.at, at, 0, R)))),
      at,
    );

  // ----- Near it, then held by the receptors that its spikes fit.
  const touching = proud * 0.98;
  const near = lerp(0.36, 0, ramp(t, 0.1, 1));
  const swallowed = life.enter === "endocytosis";
  const into = swallowed ? ramp(t, 1.1, 1.62) : ramp(t, 1.12, 1.8);
  let at = off(door, touching + near);
  // A bare capsid comes fiber first, the one at a corner in its cut.
  const facing = b.form === "icosahedral" ? turnOf(door.out) - 1.0172 : 0;
  if (into <= 0) {
    st.virus.push(stood(layersOf(b, SMALL), { at, turn: facing, k: R }));
  } else if (swallowed) {
    // The membrane folds in round it and closes, a vesicle in the cell.
    const ball = proud * 1.04;
    const s = lerp(touching, -ball * 1.12, into);
    at = mid(off(door, s), within, ramp(t, 1.62, 1.8));
    const d: Disc = { at, r: ball };
    const open = ramp(t, 1.8, 1.97);
    const closed = s <= -ball * 0.99;
    if (closed) {
      st.endosome = { d, open };
    } else {
      st.loop = crossed(st.loop, d, "pit");
    }
    const out = mid(at, spoke(at, -ball, toward), open);
    if (open <= 0) {
      st.virus.push(stood(layersOf(b, SMALL), { at, turn: facing, k: R }));
    } else if (b.form === "enveloped") {
      // Its envelope joins the vesicle's, and its core is let out.
      st.shed.push(
        spiked(
          feetOf.map((fs) =>
            fs.filter((f) => {
              const a = turnOf(f.at) - toward;
              return libm.cos(a) > -1 + open * 0.75;
            }),
          ),
          at,
        ),
      );
      st.core = out;
    } else {
      st.core = out;
    }
  } else {
    // Its envelope joins the cell's membrane and flattens into it, and
    // its core is in the cell.
    const s = lerp(touching, -R * 1.02, into);
    at = off(door, s);
    if (s > R * 0.97) {
      st.virus.push(stood(layersOf(b, SMALL), { at, turn: facing, k: R }));
    } else {
      st.loop = crossed(st.loop, { at, r: R }, "bud");
      st.shed.push(
        outside(at),
        patch(COMES, [-0.15, -0.05, 0.05, 0.15], ramp(into, 0.8, 1)),
      );
      st.core = mid(at, within, ramp(t, 1.5, 1.95));
    }
  }

  // ----- Its genome, to where it is copied.
  const nuclear = life.copy === "nucleus";
  const inward = ramp(t, 2.24, 2.42);
  const gone = nuclear ? ramp(t, 2.42, 2.6) : ramp(t, 2.12, 2.4);
  const pore = spoke(N.at, N.r, toward);
  const genomes: Vec[][] = [];
  const dna: Vec[][] = [];
  const strand = (p: Vec, k: number, seed: number): Vec[] =>
    tangle(roundOutline(0.085 * k, 0.06 * k, 1.5, 16), 9, seed).map((q) =>
      add(p, q),
    );
  if (st.core !== undefined) {
    if (nuclear) {
      st.core = mid(
        st.core,
        spoke(N.at, N.r + R * 1.02, toward),
        ramp(t, 2.02, 2.24),
      );
    }
    if (gone < 0.97) {
      const layers =
        b.form === "enveloped"
          ? coreLayers(b, SMALL).filter((l) => inward < 0.5 || l.key !== "rna")
          : layersOf(b, { ...SMALL, bare: true, full: 1 - inward });
      st.virus.push(
        stood(layers, {
          at: st.core,
          turn: b.core === "cone" ? toward + Math.PI / 2 : facing,
          k: R * (1 - gone),
        }),
      );
    }
    if (nuclear && inward > 0.02) {
      const seat = spoke(N.at, N.r * 0.42, toward);
      (life.reverse ? dna : genomes).push(
        stretch(
          [pore, spoke(N.at, N.r * 0.75, toward), ...strand(seat, 1.5, 2)],
          0.28 * ramp(t, 2.42, 2.6),
          inward,
        ),
      );
    }
  }

  // ----- Its copies, the messages made from it, and its proteins, made by
  // the cell's ribosomes along each message.
  const copied = ramp(t, 2.42, 2.78);
  const home = nuclear ? N.at : within;
  const many = nuclear ? 4 : 3;
  const loosed = nuclear ? 0 : ramp(t, 2.1, 2.34);
  if (loosed > 0.05 && st.core !== undefined) {
    // Its RNA comes free of its proteins where it stands.
    genomes.push(strand(st.core, 1.5 * loosed, 2));
  }
  for (let i = 0; i < many; i++) {
    const k = clamp(copied * 1.5 - 0.15 * i);
    if (k > 0.05) {
      const p = spoke(home, nuclear ? N.r * 0.6 : 0.15, (i / many) * TAU + 0.5);
      genomes.push(strand(p, 0.9 * k, 3 + i));
    }
  }
  const reads = [-0.62, 0.95, -1.9].map((a) => ({
    at: spoke(N.at, widest + 0.12, toward + a),
    a: toward + a + Math.PI / 2,
  }));
  const telling = ramp(t, 2.45, 2.7);
  const messages =
    telling <= 0.03
      ? []
      : reads.map(({ at: p, a }) =>
          stretch(
            [-0.13, -0.06, 0, 0.06, 0.13].map((x, i) =>
              put([x, i % 2 === 0 ? 0.012 : -0.012], p, a),
            ),
            0,
            telling,
          ),
        );
  const beside = (y: number, r: number): [number, number, number][] =>
    reads.flatMap(({ at: p, a }) =>
      [-0.1, -0.035, 0.035, 0.1].map((x): [number, number, number] => {
        const q = put([x, y], p, a);
        return [q[0], q[1], r];
      }),
    );
  const making = ramp(t, 2.55, 2.95);
  const proteins = making <= 0.03 ? [] : beside(0.042, 0.016 * making);

  if (t > 2.6) {
    leave(b, t, st, { edge, N, proud, patch, outside });
  }

  // ----- The cell.
  const spent = life.leave === "bursting" ? ramp(t, 3.3, 3.7) : 0;
  const skin = broken(inset(st.loop, 0.016), st.gaps);
  const shell = roundOutline(N.r, N.r * 0.96, 0.8, 48).map((p) => add(p, N.at));
  const wide = (gaps: readonly Gap[], half: number): Gap[] =>
    gaps.map((g) => ({ at: g.at, half }));
  const spill = spilled(
    inset(st.loop, 0.016),
    wide(st.gaps, BREACH),
    spent,
    N.at,
  );
  const spillOf = ([x, y, q]: [number, number, number]): [
    number,
    number,
    number,
  ] => [...spill.flow([x, y]), q];
  /** How far along the way in a place is. */
  const way = (p: Vec): number => {
    const [x, y] = [within[0] - door.at[0], within[1] - door.at[1]];
    return clamp(
      ((p[0] - door.at[0]) * x + (p[1] - door.at[1]) * y) / (x * x + y * y),
    );
  };
  const ribs = scattered(
    inset(rest, 0.1),
    64,
    0.0115,
    5,
    (p) =>
      dist(p, N.at) > widest + 0.05 &&
      dist(p, within) > 0.2 &&
      reads.every((q) => dist(p, q.at) > 0.15) &&
      DOORS[life.leave].every(
        (q) =>
          dist(p, off(edge(q.a), -0.16)) >
          (life.leave === "budding" ? 0.19 : 0.28),
      ) &&
      (!swallowed || dist(p, mid(door.at, within, way(p))) > proud * 1.16),
  );
  const own = [0, 1, 2, 3, 4].map((i) =>
    putAll(
      tangle(
        roundOutline(host.nucleus * 0.3, host.nucleus * 0.22, 2, 18),
        11,
        i + 1,
        1.9,
      ),
      spoke(N.at, host.nucleus * 0.56, (i / 5) * TAU + 0.9 + toward),
      i,
    ),
  );
  // Made from its RNA, its DNA is set in the cell's own.
  const set = life.reverse ? ramp(t, 2.42, 2.55) : 0;
  const provirus = set <= 0.02 ? [] : [stretch(own[0]!, 0.3, 0.3 + 0.4 * set)];
  // Those that take hold of it go in with it.
  const held = swallowed && into > 0.3 ? 3 : 0;
  const forks = [-0.13, 0, 0.13, 1.05, 2, 2.95, 3.5, 4.1, 4.7, 5.65]
    .slice(held)
    .filter((q) =>
      st.gaps.every((g) => dist(edge(COMES + q).at, g.at) > g.half + 0.03),
    )
    .flatMap((q): Vec[][] => {
      const e = edge(COMES + q);
      const at1 = (x: number, y: number): Vec =>
        put([x, y], e.at, turnOf(e.out));
      return [
        [at1(-0.03, 0), at1(0, 0), at1(0.026, 0)],
        [at1(0.026, 0), at1(0.036, 0.008), at1(0.046, 0.018)],
        [at1(0.026, 0), at1(0.036, -0.008), at1(0.046, -0.018)],
      ];
    });
  const pale = mix(h.cytoplasm, "#ffffff", 0.6);
  const sac = st.endosome;
  return {
    els: [
      ...part("hostCytoplasm", [
        soft(spill.pool, h.cytoplasm, { key: "outside" }),
      ]),
      ...part("hostMembrane", [
        strokes(skin, h.membrane, 0.034),
        strokes(skin, mix(h.membrane, "#ffffff", 0.72), 0.011),
      ]),
      ...part("receptors", [strokes(forks, c.receptors, 0.013)]),
      ...part("hostRibosomes", [
        dots([...ribs, ...beside(0, 0.0145)].map(spillOf), h.ribosomes),
      ]),
      ...part("hostNucleus", [
        soft([shell], mix(h.nucleus, "#ffffff", 0.66)),
        strokes(broken(shell, st.nuclearGaps), h.nucleus, 0.03),
        strokes(
          broken(shell, st.nuclearGaps),
          mix(h.nucleus, "#ffffff", 0.7),
          0.009,
        ),
        ...part("hostDna", [
          strokes(own, mix(h.chromatin, "#ffffff", 0.16), 0.016),
        ]),
      ]),
      ...part(
        "provirus",
        provirus.length === 0 ? [] : [strokes(provirus, c.provirus, 0.026)],
      ),
      ...(sac === undefined
        ? []
        : part(
            "endosome",
            [
              ...(sac.open > 0
                ? []
                : [soft([circle(sac.d.at, sac.d.r)], pale)]),
              strokes(
                broken(circle(sac.d.at, sac.d.r, 48), [
                  {
                    at: spoke(sac.d.at, -sac.d.r, toward),
                    half: sac.d.r * 0.85 * sac.open,
                  },
                ]),
                h.membrane,
                0.026,
              ),
            ],
            1 - ramp(t, 2.1, 2.5),
          )),
      ...part(
        "vesicles",
        st.carried.length === 0
          ? []
          : [soft(st.carried, pale), rings(st.carried, h.membrane, 0.024)],
      ),
      ...part(
        "messages",
        messages.length === 0
          ? []
          : [
              strokes(
                messages.map((l) => l.map(spill.flow)),
                mix(c.genome, "#ffffff", 0.35),
                0.013,
              ),
            ],
        1 - spent,
      ),
      ...part(
        "proteins",
        proteins.length === 0
          ? []
          : [dots(proteins.map(spillOf), b.spikes[0]?.color ?? c.hexons)],
        1 - spent,
      ),
      ...part(
        "genomeCopies",
        genomes.length === 0 ? [] : [strokes(genomes, c.genome, 0.013)],
        1 - spent,
      ),
      ...part(
        "viralDna",
        dna.length === 0 ? [] : [strokes(dna, c.provirus, 0.016)],
        1 - set,
      ),
      // Left in a vesicle's wall, they go as it does.
      ...part(
        "shed",
        laid(together(st.shed), false),
        swallowed ? 1 - ramp(t, 2.1, 2.5) : 1,
      ),
      ...crowd("copies", [...st.buds, ...st.copies]),
      ...named("virus", together(st.virus)),
    ],
    anchors: {
      contact: door.at,
      virus: st.core ?? at,
      nucleus: N.at,
    },
  };
}

/** The new viruses, put together and on their way out. */
/** How wide each breach is, where the new viruses burst the cell. */
const BREACH = 0.28;

function leave(
  b: VirusBuild,
  t: number,
  st: Stage,
  by: {
    readonly edge: (a: number) => Edge;
    readonly N: Disc;
    readonly proud: number;
    readonly patch: (a: number, reach: readonly number[], k: number) => Layer[];
    readonly outside: (at: Vec) => Layer[];
  },
): void {
  const { edge, N, proud } = by;
  const R = ROUND;
  if (b.life.leave === "bursting") {
    // Put together in the nucleus, and let out as it and the cell break.
    [0.95, 0.3, 1.557, 2.813, 4.07, 5.327].forEach((a, i) => {
      const here = ramp(t, 2.6 + 0.04 * i, 2.74 + 0.04 * i);
      if (here <= 0.05) {
        return;
      }
      const made = i === 0 ? N.at : spoke(N.at, N.r * 0.58, a);
      const e = edge(a);
      const u = ramp(t, 3.3 + 0.05 * i, 3.8 + 0.06 * i);
      const path = [made, off(e, -0.2), off(e, 0.3)];
      st.copies.push(
        stood(
          layersOf(b, {
            ...SMALL,
            full: ramp(t, 2.72 + 0.04 * i, 2.86 + 0.03 * i),
          }),
          {
            at: u <= 0 ? made : stretch(path, 0, u).at(-1)!,
            turn: i === 0 ? 0 : a + 0.52,
            k: R * here,
          },
        ),
      );
      st.gaps.push({ at: e.at, half: BREACH * ramp(t, 3.3, 3.7) });
      st.nuclearGaps.push({
        at: spoke(N.at, N.r, turnOf([e.at[0] - N.at[0], e.at[1] - N.at[1]])),
        half: 0.17 * ramp(t, 3.1, 3.5),
      });
    });
    return;
  }
  DOORS[b.life.leave].forEach((q, i) => {
    const e = edge(q.a);
    const here = ramp(t, 2.68 + 0.03 * i, 2.95);
    if (here <= 0.05) {
      return;
    }
    const u = ramp(t, q.from, q.to);
    if (b.life.leave === "budding") {
      // Its core pushes out the membrane its spikes are set in, until
      // that closes round it, its envelope.
      const s = lerp(-R * 0.72, R, clamp(u / 0.72));
      if (u >= 0.72) {
        st.copies.push(
          stood(
            layersOf(b, { ...SMALL, mature: b.core !== "cone" || u > 0.9 }),
            { at: off(e, s + (0.26 * (u - 0.72)) / 0.28), turn: 0, k: R },
          ),
        );
        return;
      }
      const at = off(e, s);
      st.loop = crossed(st.loop, { at, r: R }, "bud");
      st.buds.push(
        by.outside(at),
        by.patch(
          q.a,
          [-0.13, -0.065, 0, 0.065, 0.13],
          here * clamp(1 - (s + R * 0.72) / (R * 0.5)),
        ),
      );
      st.copies.push(
        stood(
          b.core === "cone"
            ? layersOf(b, { ...SMALL, mature: false, bare: true }).filter(
                (l) => l.key !== "envelope",
              )
            : coreLayers(b, SMALL),
          { at: off(e, s), turn: 0, k: R * here * 0.94 },
        ),
      );
      return;
    }
    // Carried to the membrane in a vesicle, which opens there.
    const room = proud * 1.06;
    const opens = clamp((u - 0.3) / 0.4);
    const s = lerp(
      lerp(-room - 0.1, -room * 1.02, clamp(u / 0.3)),
      room * 0.86,
      opens,
    );
    if (opens > 0) {
      st.loop = crossed(st.loop, { at: off(e, s), r: room }, "pit");
    } else {
      st.carried.push(circle(off(e, s), room * here, 26));
    }
    st.copies.push(
      stood(layersOf(b, SMALL), {
        at: off(e, s + 0.26 * clamp((u - 0.7) / 0.3)),
        turn: 0,
        k: R * here,
      }),
    );
  });
}

/** The cell, and what its virus has done in it by `infect`. */
export function drawInfection(b: VirusBuild): Infection {
  const t = b.infect ?? 0;
  return b.host.form === "rod" ? bacterium(b, t) : animal(b, t);
}
