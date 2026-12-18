/**
 * The cells a nerve's signal runs through (cell.ts): a neuron whole, and
 * a synapse up close, where one neuron's axon meets the next cell.
 *
 * Each has a course it goes round, at rest on whole numbers. A neuron's
 * `signal` is the place its action potential has reached: the start of
 * the axon, each node between two sheaths of myelin, the terminals, and
 * then at rest again. Under a sheath only the current runs, inside the
 * axon, and the signal is made anew at the next node. A synapse's
 * `release` is the signal handed on.
 */

import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  DEG,
  add,
  boxOf,
  darker,
  dist,
  dots,
  facets,
  hoops,
  inset,
  lighter,
  mid,
  putAll,
  ramp,
  ribbon,
  rings,
  roundOutline,
  soft,
  spoke,
  stretch,
  strokes,
} from "./cell-geom.ts";
import { hueOf, part } from "./cell-draw.ts";
import { Room, layoutOf, restLoop } from "./cell-layout.ts";
import { smoothly } from "./cell-motile.ts";
import { golgi, mitochondria, roughER } from "./cell-organelles.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** A signal's own light, over what it has reached. */
const PALE = "#ffe7a6";

/** A count's place in a course of `n` steps, which comes round to rest. */
const within = (x: number, n: number): number => x - Math.floor(x / n) * n;

// ----- A neuron -------------------------------------------------------------------------

/**
 * The places a neuron's signal stops at, in order, the last its return
 * to rest: with no myelin there is no node to stop at, and it runs from
 * the start of the axon to the terminals without a stop.
 */
export function signalSteps(myelin: number): string[] {
  const nodes = Math.max(0, myelin - 1);
  return [
    "at rest",
    "the start of the axon",
    ...Array.from(
      { length: nodes },
      (_, i) =>
        `the ${["first", "second", "third", "fourth", "fifth", "sixth"][i]!} node`,
    ),
    "the terminals",
  ];
}

/** The cell body's middle, and its radius. */
const SOMA: Vec = [-0.53, 0];
const R = 0.2;
/** An axon's half width, and the membrane's within it. */
const AXON = 0.024;
const SKIN = 0.0085;
const SHEATH = 0.06;

/** A dendrite: its branches, each a line and its half widths from its root. */
interface Branch {
  readonly line: Vec[];
  readonly from: number;
  readonly to: number;
}
interface Tree {
  readonly branches: Branch[];
  /** From a tip in to the cell body's edge. */
  readonly way: Vec[];
}

/** The dendrites, each forking twice in a share of the round of its own. */
function trees(b: CellBuild): Tree[] {
  const n = b.has.dendrites;
  const [a0, a1] = [42, 318];
  const share = (a1 - a0) / Math.max(n, 1);
  const wide = Math.min(share, 62) * DEG;
  return Array.from({ length: n }, (_, k): Tree => {
    const rnd = (i: number): number => hashed(k * 11 + i, b.seed + 20) - 0.5;
    const a = (a0 + share * (k + 0.5)) * DEG + rnd(0) * wide * 0.16;
    const point = (r: number, q: number): Vec => spoke(SOMA, r, q);
    const r1 = 0.285 + 0.03 * rnd(1);
    const branches: Branch[] = [
      {
        line: [point(0.1, a), point(0.17, a), point(0.23, a), point(r1, a)],
        from: 0.1,
        to: 0.026,
      },
    ];
    const tips: Vec[][] = [];
    [-1, 1].forEach((s, i) => {
      const b1 = a + s * wide * (0.19 + 0.05 * rnd(2 + i));
      const r2 = 0.37 + 0.05 * rnd(4 + i);
      const child = [
        point(r1 - 0.03, a),
        point(r1 - 0.004, a),
        point(lerp(r1, r2, 0.45), lerp(a, b1, 0.62)),
        point(r2, b1),
      ];
      branches.push({ line: child, from: 0.026, to: 0.0165 });
      [-1, 1].forEach((t, j) => {
        const b2 = b1 + t * wide * (0.12 + 0.04 * rnd(6 + 2 * i + j));
        const r3 = 0.455 + 0.07 * rnd(10 + 2 * i + j);
        const line = [
          mid(child.at(-1)!, child.at(-2)!, 0.22),
          point(r2, b1),
          point(lerp(r2, r3, 0.5), lerp(b1, b2, 0.75)),
          point(r3, b2 + rnd(15 + i + j) * 0.06),
        ];
        branches.push({ line, from: 0.0165, to: 0.0085 });
        tips.push([
          ...line.toReversed(),
          ...child.toReversed().slice(1),
          point(0.23, a),
          point(0.18, a),
        ]);
      });
    });
    return {
      branches,
      way: tips[Math.floor(hashed(k, b.seed + 5) * 4) % 4]!,
    };
  });
}

/** A branch's outline, `deep` in from its surface, its root flaring into the cell body. */
const limb = (l: Branch, deep: number): Vec[] =>
  // Every other place along it: its outline is drawn smooth through them.
  ribbon(
    smoothly(l.line).filter((_, i, all) => i % 2 === 0 || i === all.length - 1),
    (u) =>
      Math.max(
        0.002,
        (l.from > 0.05
          ? l.to + (l.from - l.to) * (1 - u) * (1 - u) * (1 - u)
          : lerp(l.from, l.to, u)) - deep,
      ),
  );

/** A ribbon whose half width is by how far along x it is. */
const flared = (line: readonly Vec[], half: (x: number) => number): Vec[] =>
  ribbon(line, (u) => half(line[Math.round(u * (line.length - 1))]![0]));

/** The axon's line, from the cell body to where it branches. */
const axonLine = (): Vec[] =>
  Array.from({ length: 41 }, (_, i): Vec => {
    const u = i / 40;
    return [
      lerp(-0.33, 0.67, u),
      0.034 * libm.sin(u * 5.2) * u * (1.6 - u * 0.6),
    ];
  });

/** How the axon's length is shared: its bare start, then sheath, gap, sheath. */
function sharedOut(myelin: number): {
  readonly sheaths: readonly (readonly [number, number])[];
  /** Each place the signal is made anew, as a stretch of the axon. */
  readonly gaps: readonly (readonly [number, number])[];
} {
  const [a, z] = [0.135, 0.965];
  const gap = 0.03;
  const long = (z - a - gap * Math.max(0, myelin - 1)) / Math.max(1, myelin);
  const sheaths = Array.from(
    { length: myelin },
    (_, i) => [a + i * (long + gap), a + i * (long + gap) + long] as const,
  );
  return {
    sheaths,
    gaps: sheaths.slice(1).map(([s], i) => [sheaths[i]![1], s] as const),
  };
}

/** The axon's branches, each ending in a terminal. */
function endings(b: CellBuild, from: Vec, before: Vec): Vec[][] {
  const n = b.has.terminals;
  const dir = libm.atan2(from[1] - before[1], from[0] - before[0]);
  return Array.from({ length: n }, (_, i) => {
    const u = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    const spread = 0.085 * (n - 1);
    const end: Vec = [
      0.945 - 0.05 * u * u + 0.02 * (hashed(i, 3) - 0.5),
      from[1] + u * Math.min(0.34, spread),
    ];
    const c0 = spoke(from, 0.07, dir + u * 0.35);
    const c1: Vec = [lerp(from[0], end[0], 0.62), lerp(from[1], end[1], 0.86)];
    return Array.from({ length: 13 }, (_, k): Vec => {
      const t = k / 12;
      const [p, q, r] = [mid(from, c0, t), mid(c0, c1, t), mid(c1, end, t)];
      return mid(mid(p, q, t), mid(q, r, t), t);
    });
  });
}

/** The edge of the cell body, from one side of the axon round to the other. */
const bodyEdge = (b: CellBuild): Vec[] =>
  Array.from({ length: 33 }, (_, i): Vec => {
    const a = lerp(30, 330, i / 32) * DEG;
    return [
      SOMA[0] + (R - 0.004) * libm.cos(a),
      SOMA[1] + (R - 0.004) * b.width * libm.sin(a),
    ];
  });

/** An organelle drawn whole, its own parts too small to name. */
const unnamed = (els: readonly Element[]): Element[] =>
  els.map(({ key: _, ...e }): Element =>
    e.kind === "group" ? { ...e, children: unnamed(e.children) } : e,
  );

/**
 * The organelles of a neuron's cell body, in a cell 2 long. The body is
 * a fifth of the drawing, so each is drawn as simply as it can be read.
 */
function insides(b: CellBuild): Element[] {
  const c = b.colors;
  const L = layoutOf(b);
  const { at, r } = L.nucleus;
  const disc = (c0: Vec, r0: number): Vec[] =>
    roundOutline(r0, r0, 0.4, 24).map((p) => add(p, c0));
  const hue = hueOf(c, "nucleus");
  return [
    ...part(
      "ribosomes",
      L.ribosomes.length === 0
        ? []
        : [
            dots(
              L.ribosomes.map((p) => [p.at[0], p.at[1], p.size / 2] as const),
              c.ribosomes,
            ),
          ],
    ),
    ...part(
      "roughER",
      L.roughER.length === 0
        ? []
        : unnamed(
            roughER(
              L.roughER,
              hueOf(c, "roughER"),
              c.ribosomes,
              b.sizes.ribosomes,
            ),
          ),
    ),
    ...part(
      "nucleus",
      r === 0
        ? []
        : [
            soft([disc(at, r)], hue.line),
            soft([disc(at, r - 0.03)], hue.fill),
            ...part("nucleolus", [
              soft([disc(L.nucleolus.at, L.nucleolus.r)], c.nucleolus),
            ]),
          ],
    ),
    ...part(
      "golgi",
      L.golgi.length === 0
        ? []
        : unnamed(golgi(L.golgi, b.has.golgi, hueOf(c, "golgi"))),
    ),
    ...part(
      "mitochondria",
      L.mitochondria.length === 0
        ? []
        : unnamed(mitochondria(L.mitochondria, hueOf(c, "mitochondria"), 0.46)),
    ),
  ];
}

/** What is lit: the axon's membrane where the signal is, the current within it, and the terminals. */
interface Lit {
  /** Stretches of line whose membrane fires together, and how strongly. */
  readonly fires: (readonly [Vec[][], number])[];
  /** Lines the current runs along. */
  readonly runs: Vec[][];
  /** The terminals' share. */
  readonly ends: number;
  readonly at: Vec;
}

function signalled(
  b: CellBuild,
  axon: readonly Vec[],
  ways: readonly Vec[][],
  dendrites: readonly Tree[],
): Lit {
  const myelin = b.has.myelin;
  const last = signalSteps(myelin).length - 1;
  const s = within(b.signal, last + 1);
  const { gaps } = sharedOut(myelin);
  const fires: (readonly [Vec[][], number])[] = [];
  const runs: Vec[][] = [];
  const span = (p: number, q: number): Vec[] => stretch(axon, p, q);
  const places: (readonly [number, number])[] = [[0.035, 0.12], ...gaps];
  // Each place fires as the current reaches it, and is at rest again by
  // the time the next one's has passed on.
  const bare = myelin === 0;
  places.forEach((p, i) => {
    const k = i + 1;
    const on =
      ramp(s, k - 0.28, k) * (1 - ramp(s, k + 0.15, k + (bare ? 0.5 : 0.95)));
    if (on > 0.02) {
      fires.push([[span(...p)], on]);
    }
  });
  const middle = ([p, q]: readonly [number, number]): number => (p + q) / 2;
  for (let i = 0; i + 1 < places.length; i++) {
    const k = i + 1;
    const [p, q] = [places[i]![1], places[i + 1]![0]];
    const head = ramp(s, k + 0.1, k + 0.84);
    const tail = ramp(s, k + 0.36, k + 1);
    if (head > tail + 0.01) {
      runs.push(span(lerp(p, q, tail), lerp(p, q, head)));
    }
  }
  // From the last of them out along every branch.
  const k = last - 1;
  const p0 = places.at(-1)![1];
  const out = ways.map((w) => [...span(p0, 1), ...w.slice(1)]);
  if (bare) {
    // With no sheath the membrane fires all along it.
    const c = clamp(s - 1, 0, 1);
    if (c > 0 && c < 1) {
      const half = 0.05;
      const on = ramp(c, 0, 0.08) * (1 - ramp(c, 0.93, 1));
      fires.push([
        out.map((w) =>
          stretch(w, Math.max(0, c - half), Math.min(1, c + half)),
        ),
        on,
      ]);
    }
  } else {
    const head = ramp(s, k + 0.1, k + 0.84);
    const tail = ramp(s, k + 0.36, k + 1);
    if (head > tail + 0.01) {
      runs.push(...out.map((w) => stretch(w, tail, head)));
    }
  }
  const ends =
    ramp(s, last - 0.28, last) * (1 - ramp(s, last + 0.15, last + 0.95));
  // What reaches the dendrites spreads in to the cell body, and over it.
  if (s < 1) {
    const head = ramp(s, 0.02, 0.5);
    const tail = ramp(s, 0.2, 0.72);
    if (head > tail + 0.01) {
      runs.push(...dendrites.map((d) => stretch(d.way, tail, head)));
    }
    const on = ramp(s, 0.34, 0.6) * (1 - ramp(s, 0.74, 0.98));
    if (on > 0.02) {
      fires.push([[bodyEdge(b)], on]);
    }
  }
  // Where it is now, for what points at it.
  const i = Math.min(places.length - 1, Math.max(0, Math.round(s) - 1));
  const at =
    Math.round(s) >= last && s <= last + 0.95
      ? (ways[Math.floor(ways.length / 2)] ?? axon).at(-1)!
      : stretch(axon, 0, middle(places[i]!)).at(-1)!;
  return { fires, runs, ends, at };
}

/** The glow over what fires, and the current within. */
function glowing(
  lit: Lit,
  ways: readonly Vec[][],
  bulb: number,
  c: CellBuild["colors"],
): Element[] {
  const els: Element[] = [];
  for (const [lines, on] of lit.fires) {
    els.push(
      strokes(lines, c.signal, 0.13, { opacity: 0.26 * on, spill: true }),
      strokes(lines, c.signal, 2 * AXON + 0.012, { opacity: on }),
      strokes(lines, PALE, AXON * 0.9, { opacity: on }),
    );
  }
  if (lit.runs.length > 0) {
    els.push(
      strokes(lit.runs, c.signal, 0.021),
      strokes(lit.runs, PALE, 0.0075),
    );
  }
  // Within each terminal's membrane, which shows round it.
  if (lit.ends > 0.02) {
    const at = ways.map((w) => w.at(-1)!);
    els.push(
      dots(
        at.map(([x, y]) => [x, y, bulb * 1.55] as const),
        c.signal,
        { opacity: 0.26 * lit.ends, spill: true },
      ),
      hoops(
        at.map(([x, y]) => [x, y, bulb - SKIN - 0.0065] as const),
        c.signal,
        0.013,
        { opacity: lit.ends },
      ),
    );
  }
  return els;
}

export function neuron(b: CellBuild): Drawing {
  const c = b.colors;
  const pale = mix(c.cytoplasm, "#ffffff", 0.28);
  const deep = darker(c.membrane, 0.09);
  const low = (pts: readonly Vec[], d: number): Vec[] =>
    pts.map(([x, y]) => [x, y - d]);
  const dendrites = trees(b);
  const limbs = dendrites.flatMap((t) => t.branches);
  const axon = axonLine();
  const ways = endings(b, axon.at(-1)!, axon.at(-4)!);
  const { sheaths, gaps } = sharedOut(b.has.myelin);
  const bulb = Math.min(0.052, 0.3 / Math.max(5, b.has.terminals));
  // As many vesicles as it holds, apart.
  const grain = Math.min(
    0.0078,
    (0.62 * (bulb - 0.012)) / Math.sqrt(Math.max(1, b.has.vesicles)),
  );
  const at = ways.map((w) => w.at(-1)!);
  const bulbs = (d: number): [number, number, number][] =>
    at.map(([x, y]) => [x, y, bulb - d]);
  const lit = signalled(b, axon, ways, dendrites);

  // ----- The sheath: each length of it one glial cell, wound round the axon.
  const wrap = sheaths.map(([p, q]) =>
    Array.from({ length: 25 }, (_, i): Vec =>
      stretch(axon, 0, lerp(p, q, (1 - libm.cos((i / 24) * Math.PI)) / 2)).at(
        -1,
      )!,
    ),
  );
  const round = (u: number): number =>
    Math.sqrt(clamp(1 - libm.pow(Math.abs(libm.cos(u * Math.PI)), 5)));
  const coat = (d: number): Vec[][] =>
    wrap.map((l) =>
      ribbon(l, (u) => AXON * 0.5 + (SHEATH - d - AXON * 0.5) * round(u)),
    );
  const turns = [0.36, 0.68].flatMap((k) =>
    wrap.flatMap((l) =>
      [-1, 1].map((q) =>
        beside(
          stretch(l, 0.05 + 0.06 * k, 0.95 - 0.06 * k),
          q * lerp(AXON, SHEATH, k),
        ),
      ),
    ),
  );
  const humps = wrap.map((l, i) => {
    const p = stretch(l, 0, 0.5).at(-1)!;
    return { p, s: i % 2 === 0 ? 1 : -1 };
  });
  const oval = (p: Vec, w: number, h: number): Vec[] =>
    Array.from({ length: 16 }, (_, i): Vec => {
      const t = (i / 16) * 2 * Math.PI;
      return [p[0] + w * libm.cos(t), p[1] + h * libm.sin(t)];
    });

  // ----- The cell body, its organelles laid out in a cell 2 long.
  const unit = restLoop(b);
  const body = putAll(unit, SOMA, 0, R);
  const inner = putAll(inset(unit, 0.075), SOMA, 0, R);
  const cone: Vec[] = [
    [SOMA[0] + 0.1, 0],
    [SOMA[0] + 0.15, 0],
    ...stretch(axon, 0, 0.1),
  ];
  const hillock = (d: number, more = 0): Vec[] =>
    flared(
      more === 0 ? cone : [...cone, ...stretch(axon, 0.1, 0.1 + more).slice(1)],
      (x) =>
        AXON +
        0.16 * libm.pow(clamp((cone.at(-1)![0] - x) / (0.5 * R + 0.2)), 1.4) -
        d,
    );
  // A dendrite's cytoplasm runs on into the cell body's.
  const roots = dendrites.map((t) => limb(t.branches[0]!, SKIN));

  return {
    els: [
      ...part(
        "dendrites",
        [
          soft(
            limbs.map((l) => low(limb(l, 0), 0.009)),
            deep,
            { key: "outside" },
          ),
          soft(
            limbs.map((l) => limb(l, 0)),
            c.membrane,
            { key: "membrane" },
          ),
          soft(
            limbs.map((l) => limb(l, SKIN)),
            c.cytoplasm,
            { key: "cytoplasm" },
          ),
        ].slice(0, limbs.length === 0 ? 0 : 3),
      ),
      ...part(
        "myelin",
        wrap.length === 0
          ? []
          : [
              soft(
                coat(0).map((l) => low(l, 0.011)),
                darker(c.myelin, 0.12),
                { key: "outside" },
              ),
              soft(coat(0), c.myelin),
              soft(coat(0.0065), mix(c.myelin, "#ffffff", 0.74)),
              strokes(turns, mix(c.myelin, "#ffffff", 0.12), 0.0035, {
                key: "turns",
              }),
              ...part("schwannNuclei", [
                soft(
                  humps.map(({ p, s }) =>
                    oval([p[0], p[1] + s * (SHEATH - 0.002)], 0.036, 0.017),
                  ),
                  c.myelin,
                ),
                soft(
                  humps.map(({ p, s }) =>
                    oval([p[0], p[1] + s * (SHEATH - 0.003)], 0.025, 0.0095),
                  ),
                  c.nucleus,
                ),
              ]),
            ],
      ),
      ...part(
        "terminals",
        ways.length === 0
          ? []
          : [
              dots(
                bulbs(0).map(([x, y, r]) => [x, y - 0.009, r] as const),
                deep,
                { key: "outside" },
              ),
              ...part("membrane", [
                strokes(ways, c.membrane, 0.034),
                dots(bulbs(0), c.membrane),
              ]),
              ...part("cytoplasm", [
                strokes(ways, c.cytoplasm, 0.034 - 2 * SKIN),
                dots(bulbs(SKIN), c.cytoplasm),
              ]),
              ...part(
                "vesicles",
                b.has.vesicles === 0
                  ? []
                  : [
                      dots(
                        at.flatMap((p, i) =>
                          Array.from({ length: b.has.vesicles }, (_, k) => {
                            const q = spoke(
                              p,
                              (bulb - 0.02) *
                                Math.sqrt((k + 0.6) / b.has.vesicles),
                              k * 2.4 + i,
                            );
                            return [q[0], q[1], grain] as const;
                          }),
                        ),
                        c.vesicles,
                      ),
                    ],
              ),
            ],
      ),
      ...part("axon", [
        soft(
          [
            low(
              ribbon(axon, () => AXON),
              0.009,
            ),
            low(hillock(0), 0.009),
          ],
          deep,
          { key: "outside" },
        ),
        soft([ribbon(axon, () => AXON)], c.membrane, { key: "membrane" }),
        soft(
          [
            // Its cytoplasm runs on into its branches.
            flared(
              ways.length === 0
                ? axon
                : [...axon, add(axon.at(-1)!, [0.028, 0.002])],
              (x) => (x > axon.at(-1)![0] ? 0.6 : 1) * (AXON - SKIN),
            ),
          ],
          c.cytoplasm,
          { key: "cytoplasm" },
        ),
        ...part(
          "nodes",
          gaps.length === 0
            ? []
            : [
                strokes(
                  gaps.flatMap(([p, q]) => {
                    const l = stretch(axon, p, q);
                    return [-1, 1].map((s) =>
                      l.map(([x, y]): Vec => [x, y + s * (AXON - 0.002)]),
                    );
                  }),
                  deep,
                  0.014,
                ),
              ],
        ),
      ]),
      ...part("cellBody", [
        ...part("membrane", [
          soft([low(body, 0.02)], deep, { key: "outside" }),
          soft([hillock(0)], c.membrane, { key: "neck" }),
          soft([body], c.membrane, { key: "bilayer" }),
          rings(
            [putAll(inset(unit, 0.037), SOMA, 0, R)],
            mix(c.membrane, "#fff3e2", 0.6),
            0.0042,
          ),
        ]),
        ...part("cytoplasm", [
          soft([inner], c.cytoplasm),
          soft(roots, c.cytoplasm, { key: "roots" }),
          soft([putAll(inset(unit, 0.17), SOMA, 0, R)], pale),
        ]),
        ...part("axonHillock", [soft([hillock(SKIN, 0.03)], c.cytoplasm)]),
        group({ at: SOMA, scale: R }, insides(b)),
      ]),
      ...part("signal", glowing(lit, ways, bulb, c)),
    ],
    anchors: {
      nucleus: add(SOMA, [R * 0.02, R * 0.02]),
      start: stretch(axon, 0, 0.078).at(-1)!,
      end: at[Math.floor(at.length / 2)] ?? axon.at(-1)!,
      signal: lit.at,
      ...Object.fromEntries(
        gaps.map(([p, q], i) => [
          `node${i + 1}`,
          stretch(axon, 0, (p + q) / 2).at(-1)!,
        ]),
      ),
    },
    reach: [
      ...low(body, 0.02),
      ...limbs.flatMap((l) => low(limb(l, 0), 0.009)),
      ...axon,
      ...at.flatMap(([x, y]): Vec[] => [
        [x + bulb, y + bulb],
        [x + bulb, y - bulb - 0.009],
      ]),
    ],
  };
}

// ----- A synapse ------------------------------------------------------------------------

/** What each step of a synapse's `release` rests at. */
export const RELEASE_STEPS: readonly string[] = [
  "at rest",
  "the signal in, calcium entering",
  "vesicles emptied into the cleft",
  "receptors open, sodium entering the next cell",
];

/**
 * The cleft's height: 20 to 40 nanometers in life, half a vesicle's
 * breadth to one, and drawn so against its vesicles.
 */
const CLEFT = 0.1;
const MEMBRANE = 0.044;
/** Where a vesicle docks, along the membrane over the cleft. */
const DOCKS = [-0.3, 0, 0.3] as const;

/** A place on the way from `a` to `b`, bowed up to its side by `bow`. */
const arc = (a: Vec, b: Vec, t: number, bow: number): Vec => {
  const c: Vec = [(a[0] + b[0]) / 2, Math.max(a[1], b[1]) + bow];
  return mid(mid(a, c, t), mid(c, b, t), t);
};

/** A line's own course, `d` to its left. */
const beside = (line: readonly Vec[], d: number): Vec[] =>
  line.map((p, i): Vec => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const n = dist(a, b) || 1;
    return [p[0] - ((b[1] - a[1]) / n) * d, p[1] + ((b[0] - a[0]) / n) * d];
  });

/** Dots large enough to see, as they come and go. */
const seen = (
  all: readonly (readonly [number, number, number])[],
): (readonly [number, number, number])[] => all.filter(([, , r]) => r > 0.003);

/** Dots within a vesicle of radius `r` about `p`. */
const load = (p: Vec, r: number, seed: number): [number, number, number][] =>
  Array.from({ length: 6 }, (_, i) => {
    const q = spoke(p, r * 0.62 * Math.sqrt((i + 0.35) / 6), i * 2.4 + seed);
    return [q[0], q[1], r * 0.17];
  });

/** A vesicle's membrane closing on the one over the cleft, open into it. */
interface Fusing {
  readonly x: number;
  /** 0 docked, 1 run into the membrane. */
  readonly f: number;
}

export function synapse(b: CellBuild): Drawing {
  const c = b.colors;
  const s = within(b.release, 4);
  const W = b.width;
  const vr = b.sizes.vesicles;
  const both = (half: readonly Vec[]): Vec[] => [
    ...half.map(([x, y]): Vec => [-x, y]),
    ...half.toReversed(),
  ];
  // ----- The axon's end over the cleft: down one side, along, and up.
  const side: Vec[] = [
    [0.155, 1.02],
    [0.16, 0.95],
    [0.185, 0.87],
    [0.27, 0.79],
    [0.46, 0.725],
    [W - 0.1, 0.61],
    [W - 0.015, 0.44],
    [W - 0.02, 0.24],
    [W - 0.1, 0.085],
    [W - 0.22, 0.03],
    [W - 0.36, MEMBRANE / 2],
  ];
  const left = smoothly(both(side).slice(0, side.length));
  const right = smoothly(both(side).slice(side.length));
  const end = [...left, ...right];
  // ----- The next cell's dendrite under it, cut at both ends.
  const y0 = -CLEFT - MEMBRANE / 2;
  const top = smoothly(
    both([
      [1, y0 - 0.1],
      [0.88, y0 - 0.085],
      [W - 0.02, y0 - 0.03],
      [W - 0.18, y0],
      [0.3, y0],
    ]),
  );
  const foot = smoothly([
    [-1, -0.55],
    [-0.5, -0.575],
    [0, -0.56],
    [0.5, -0.58],
    [1, -0.56],
  ]);

  // ----- Where the vesicles are. Each lane has one docked and, with
  // enough of them, one waiting over it; the rest are a store above.
  const n = b.has.vesicles;
  const docked = DOCKS.slice(0, Math.min(3, n));
  const waiting = DOCKS.slice(0, Math.max(0, Math.min(3, n - 3)));
  const dock = (x: number, r = vr): Vec => [x, MEMBRANE + r + 0.012];
  const wait = (x: number): Vec => [x * 1.1, MEMBRANE + vr * 3.6 + 0.03];
  const bulb = new Room(inset(end, 0.06), b.seed);
  bulb.bar([0, 1], 0.24);
  bulb.along(
    [
      [-W + 0.2, 0.09],
      [W - 0.2, 0.09],
    ],
    0.09,
  );
  for (const x of DOCKS) {
    bulb.along([dock(x), wait(x)], vr * 1.15);
  }
  // Where new ones come in, and their way to the docks.
  const pit = (x: number, y = 0.2): Vec => {
    const at = right.reduce((m, p) =>
      Math.abs(p[1] - y) < Math.abs(m[1] - y) ? p : m,
    );
    return [(x < 0 ? -1 : 1) * (at[0] - MEMBRANE / 2 - vr + 0.012), y];
  };
  for (const x of [-1, 1]) {
    bulb.along(
      [pit(x), arc(pit(x), wait(x * 0.3), 0.5, 0.07), wait(x * 0.3)],
      vr,
    );
  }
  bulb.bar(pit(1, 0.38), vr * 1.1);
  const mito = bulb.place(b.has.mitochondria, b.sizes.mitochondria * 2, 0.46);
  const store = bulb.place(Math.max(0, n - 6), vr * 2, 1);
  // Where the store is crowded all are drawn smaller, the docked with it.
  const size =
    store.reduce((sum, p) => sum + p.size / 2, 0) / store.length || vr;

  const fuse = docked.map((x, i): Fusing => ({
    x,
    // Open into the cleft at 2, and gone into its membrane after.
    f:
      0.45 * ramp(s, 1.08 + 0.05 * i, 1.8 + 0.05 * i) +
      0.55 * ramp(s, 2.05, 2.7),
  }));
  const emptied = s >= 1.05;
  const shown: {
    readonly at: Vec;
    readonly r: number;
    readonly full: number;
    readonly seed: number;
  }[] = [
    ...store.map((p) => ({ at: p.at, r: p.size / 2, full: 1, seed: p.seed })),
  ];
  const steps = ramp(s, 3.05, 3.8);
  docked.forEach((x, i) => {
    if (!emptied) {
      shown.push({ at: dock(x, size), r: size, full: 1, seed: i });
    }
  });
  waiting.forEach((x, i) => {
    shown.push({
      at: mid(wait(x), dock(x, size), steps),
      r: size,
      full: 1,
      seed: i,
    });
  });
  // The membrane they brought is drawn in again at the side, as new ones.
  const made = ramp(s, 2.3, 2.85);
  const gone = ramp(s, 3.05, 3.95);
  const pits: { readonly at: Vec; readonly k: number }[] = [];
  if (s > 2.3) {
    docked.forEach((x, i) => {
      const last = waiting.includes(x) ? wait(x) : dock(x, size);
      const late = i === 1 ? 0.12 : 0;
      const t = ramp(s, 3.05 + late, 3.95);
      const from = pit(x, i === 1 ? 0.38 : 0.2);
      if (made > 0.02 && t <= 0) {
        // It bulges in from the membrane, and nips off from it.
        const out = Math.sign(from[0]) * size * 0.7 * (1 - made);
        pits.push({ at: add(from, [out, 0]), k: made });
      } else if (t > 0) {
        shown.push({
          at: arc(from, last, t, 0.07),
          r: size,
          full: gone,
          seed: i,
        });
      }
    });
  }

  // ----- The transmitter: shed, across, bound, and cleared.
  const site = (i: number): number =>
    b.has.receptors === 1
      ? 0
      : lerp(-0.42, 0.42, i / Math.max(1, b.has.receptors - 1));
  const sites = Array.from({ length: b.has.receptors }, (_, i) => site(i));
  const shed: [number, number, number][] = [];
  const bound = b.has.receptors === 0 ? 0 : ramp(s, 2.15, 2.85);
  const cleared = ramp(s, 3.08, 3.8);
  if (emptied && cleared < 1) {
    docked.forEach((x, i) => {
      load(dock(x, size), size, i).forEach(([px, py], k) => {
        const q = i * 6 + k;
        const late = k % 3 === 2 ? 0.3 : 0;
        const u = ramp(s, 1.35 + late + 0.12 * hashed(q, 1), 2 + late);
        const across: Vec = [
          x + (hashed(q, 2) - 0.5) * 0.34,
          -CLEFT * (0.28 + 0.5 * hashed(q, 3)),
        ];
        // Down through the pore first, then out along the cleft.
        const pore: Vec = [x + (px - x) * 0.25, 0];
        const fell = mid(mid([px, py], pore, u), mid(pore, across, u), u);
        const near =
          sites.length === 0
            ? 0
            : sites.reduce(
                (m, v) =>
                  Math.abs(v - across[0]) < Math.abs(m - across[0]) ? v : m,
                sites[0]!,
              );
        const to: Vec =
          k % 2 === 0
            ? [near + (k === 0 ? -0.011 : 0.011), -CLEFT + 0.006]
            : [across[0] + (hashed(q, 4) - 0.5) * 0.12, across[1]];
        const there = mid(fell, to, bound);
        const away: Vec = [
          there[0] + Math.sign(there[0] || hashed(q, 6) - 0.5) * 0.3,
          lerp(there[1], -CLEFT * 0.5, 0.6),
        ];
        const at = mid(there, away, cleared);
        shed.push([at[0], at[1], size * 0.17 * (1 - cleared * 0.98)]);
      });
    });
  }

  // ----- Ions, each through the channel it opens.
  const calling = ramp(s, 0.3, 0.62) * (1 - ramp(s, 1.35, 1.75));
  const doors = [-0.15, 0.15, -0.45, 0.45].slice(0, b.has.calciumChannels);
  const calcium: [number, number, number][] = [];
  if (s > 0.05 && s < 2.7) {
    const out = 1 - ramp(s, 1.9, 2.7);
    const here = ramp(s, 0.05, 0.3);
    for (const [i, x] of doors.entries()) {
      for (let k = 0; k < 5; k++) {
        const t = ramp(s, 0.36 + 0.07 * k, 0.76 + 0.055 * k);
        const from: Vec = [
          x + (hashed(i * 5 + k, 7) - 0.5) * 0.1,
          -CLEFT * (0.3 + 0.45 * hashed(i * 5 + k, 8)),
        ];
        const to: Vec = [
          x + (hashed(i * 5 + k, 9) - 0.5) * 0.17,
          MEMBRANE + 0.035 + 0.12 * hashed(i * 5 + k, 10),
        ];
        const p = mid(
          mid(from, [x, MEMBRANE / 2], t),
          mid([x, MEMBRANE / 2], to, t),
          t,
        );
        calcium.push([p[0], p[1], 0.0105 * here * out]);
      }
    }
  }
  const open = ramp(s, 2.5, 2.78) * (1 - ramp(s, 3.25, 3.6));
  const sodium: [number, number, number][] = [];
  if (s > 2.35 && s < 3.95) {
    const here = ramp(s, 2.35, 2.55) * (1 - ramp(s, 3.3, 3.95));
    for (const [i, x] of sites.entries()) {
      for (let k = 0; k < 3; k++) {
        const t = ramp(s, 2.55 + 0.06 * k, 2.9 + 0.05 * k);
        const y = y0 - MEMBRANE / 2;
        const to: Vec = [
          x + (hashed(i * 3 + k, 12) - 0.5) * 0.12,
          y - 0.06 - 0.16 * ((k + 0.6 * hashed(i, 13)) / 3),
        ];
        const from: Vec = [x + (k - 1) * 0.02, -CLEFT * 0.55];
        const p = mid(mid(from, [x, y0], t), mid([x, y0], to, t), t);
        sodium.push([p[0], p[1], 0.0115 * here]);
      }
    }
  }

  // ----- The membrane over the cleft, a vesicle opening through it.
  const skin = (l: readonly (readonly Vec[])[], color: string): Element[] => [
    strokes(l, color, MEMBRANE, { cap: "butt" }),
    strokes(l, mix(color, "#fff3e2", 0.62), MEMBRANE * 0.3, { cap: "butt" }),
  ];
  const open1 = fuse.filter(({ f }) => f > 0 && f < 1 && s < 3);
  // Its opening widens as it flattens out.
  const omega = ({ x, f }: Fusing): Vec[] => {
    const neck = lerp(0.016, vr * 1.5, ramp(f, 0.1, 1));
    const h = lerp(2 * size, 0, ramp(f, 0.2, 1));
    const wide = lerp(size, vr * 1.35, f) - 0.006;
    const half: Vec[] = [
      [neck, 0],
      [neck, MEMBRANE * 0.5],
      [lerp(wide, neck, 0.3 + 0.5 * f), MEMBRANE + h * 0.18],
      [wide, MEMBRANE + h * 0.46],
      [wide * 0.8, MEMBRANE + h * 0.82],
      [wide * 0.36, MEMBRANE + h],
    ];
    return smoothly(both(half).map(([px, py]): Vec => [px + x, py]));
  };
  const lobes = (
    at: readonly number[],
    y: number,
    high: number,
    gap: number,
  ): Vec[][] =>
    at.flatMap((x) =>
      [-1, 1].map((q) =>
        ribbon(
          [
            [x + q * (gap + 0.013), y - high / 2 + 0.011],
            [x + q * (gap * 0.72 + 0.012), y],
            [x + q * (gap + 0.013), y + high / 2 - 0.011],
          ],
          () => 0.0125,
        ),
      ),
    );
  // ----- The signal's light, along the inner face of the membrane it
  // runs in: down the axon's end, then out over the next cell's.
  const glow: Element[] = [];
  const face = MEMBRANE / 2 + 0.01;
  const light = (lines: readonly (readonly Vec[])[], on: number): void => {
    glow.push(
      strokes(lines, c.signal, 0.15, { opacity: 0.2 * on, spill: true }),
      strokes(lines, c.signal, 0.022, { opacity: on }),
      strokes(lines, PALE, 0.008, { opacity: on }),
    );
  };
  const reached = ramp(s, 0.02, 0.6);
  const leaving = 1 - ramp(s, 1.02, 1.7);
  if (s > 0.02 && leaving > 0.02) {
    const middle: Vec = [0, MEMBRANE / 2];
    light(
      [
        beside([...left, middle], face),
        beside([...right.toReversed(), middle], -face),
      ].map((l) => stretch(l, 0, Math.max(0.03, reached))),
      Math.min(1, reached * 4) * leaving,
    );
  }
  const next = ramp(s, 2.62, 3) * (1 - ramp(s, 3.2, 3.9));
  if (next > 0.02) {
    const wide = lerp(0.14, 0.02, ramp(s, 2.62, 3));
    light([stretch(beside(top, -face), wide, 1 - wide)], next);
  }
  const cell = mix(c.dendrites, "#fff6ec", 0.7);
  // The cleft: the fluid between the two, out to where they part.
  const edge = W - 0.12;
  const over = end.filter(([x, y]) => Math.abs(x) <= edge && y < 0.3);
  const below = top.filter(([x]) => Math.abs(x) <= edge);
  // Its sides bow in a little between them.
  const brim = (p: Vec, q: Vec): Vec[] =>
    [0.2, 0.4, 0.6, 0.8].map((u): Vec => {
      const [x, y] = mid(p, q, u);
      return [x - Math.sign(x) * 0.14 * u * (1 - u), y];
    });
  const between = [
    ...over,
    ...brim(over.at(-1)!, below.at(-1)!),
    ...below.toReversed(),
    ...brim(below[0]!, over[0]!),
  ];
  const hue = hueOf(c, "vesicles");
  return {
    els: [
      ...part("cleft", [facets([between], c.cleft)]),
      ...part("dendrites", [
        facets([[...top, ...foot.toReversed()]], cell, { key: "cytoplasm" }),
        ...part("membrane", skin([foot], c.dendrites)),
        ...part("postsynapticMembrane", skin([top], c.dendrites)),
        ...part("postsynapticDensity", [
          facets(
            [
              [
                ...[-0.5, -0.46, 0.46, 0.5].map((x): Vec => [
                  x,
                  y0 - MEMBRANE / 2 + 0.004,
                ]),
                ...[0.46, 0.3, 0.1, -0.1, -0.3, -0.46].map((x, i): Vec => [
                  x,
                  y0 - MEMBRANE / 2 - 0.054 - 0.006 * (i % 2),
                ]),
              ],
            ],
            darker(c.dendrites, 0.1),
            { opacity: 0.8 },
          ),
        ]),
      ]),
      ...part("terminals", [
        facets([end], c.cytoplasm, { key: "cytoplasm" }),
        ...(b.has.cytoskeleton === 0
          ? []
          : part(
              "cytoskeleton",
              part("microtubules", [
                strokes(
                  [-0.07, -0.015, 0.045].map((x, i) => [
                    [x, 1.01],
                    [x * 1.05, 0.86],
                    [x * 1.5 + 0.01 * i, 0.74 - 0.03 * i],
                  ]),
                  c.cytoskeleton,
                  0.013,
                ),
              ]),
            )),
        ...part(
          "membrane",
          skin([stretch(left, 0, 0.91), stretch(right, 0.09, 1)], c.membrane),
        ),
        ...part(
          "presynapticMembrane",
          skin(
            [[...stretch(left, 0.89, 1), ...stretch(right, 0, 0.11)]],
            c.membrane,
          ),
        ),
        ...part(
          "activeZone",
          docked.length === 0
            ? []
            : [
                facets(
                  [-0.22, -0.08, 0.08, 0.22, -0.38, 0.38].map((x) => [
                    [x - 0.026, MEMBRANE],
                    [x + 0.026, MEMBRANE],
                    [x + 0.008, MEMBRANE + 0.05],
                    [x - 0.008, MEMBRANE + 0.05],
                  ]),
                  darker(c.membrane, 0.12),
                ),
              ],
        ),
      ]),
      ...part("signal", glow),
      ...part(
        "mitochondria",
        mito.length === 0
          ? []
          : mitochondria(mito, hueOf(c, "mitochondria"), 0.46),
      ),
      ...part(
        "vesicles",
        shown.length + open1.length + pits.length === 0
          ? []
          : [
              // Open into the cleft, then run into the membrane over it.
              ...open1.map((f) =>
                group({ opacity: 1 - ramp(f.f, 0.72, 0.98) }, [
                  facets([omega(f)], c.cleft),
                  strokes([omega(f)], hue.line, 0.013, { cap: "butt" }),
                ]),
              ),
              ...(pits.length === 0
                ? []
                : [
                    dots(
                      pits.map(
                        ({ at, k }) =>
                          [at[0], at[1], size * (0.3 + 0.7 * k)] as const,
                      ),
                      hue.line,
                    ),
                    dots(
                      pits.map(
                        ({ at, k }) =>
                          [
                            at[0],
                            at[1],
                            size * (0.3 + 0.7 * k) - 0.013,
                          ] as const,
                      ),
                      c.cleft,
                    ),
                  ]),
              ...(shown.length === 0
                ? []
                : [
                    dots(
                      shown.map(({ at, r }) => [at[0], at[1], r] as const),
                      hue.line,
                    ),
                    dots(
                      shown.map(
                        ({ at, r }) => [at[0], at[1], r - 0.013] as const,
                      ),
                      hue.fill,
                    ),
                  ]),
            ],
      ),
      ...part(
        "calciumChannels",
        doors.length === 0
          ? []
          : [
              soft(
                lobes(
                  doors,
                  MEMBRANE / 2,
                  MEMBRANE + 0.03,
                  lerp(0.002, 0.014, calling),
                ),
                c.calciumChannels,
              ),
            ],
      ),
      ...part(
        "receptors",
        sites.length === 0
          ? []
          : [
              soft(
                lobes(
                  sites,
                  y0 + 0.004,
                  MEMBRANE + 0.042,
                  lerp(0.002, 0.014, open),
                ),
                c.receptors,
              ),
            ],
      ),
      ...part(
        "calcium",
        seen(calcium).length === 0
          ? []
          : [dots(seen(calcium), lighter(c.calciumChannels, 0.05))],
      ),
      ...part(
        "sodium",
        seen(sodium).length === 0 ? [] : [dots(seen(sodium), c.signal)],
      ),
      ...part("neurotransmitter", [
        dots(
          [
            ...shown.flatMap(({ at, r, full, seed }) =>
              full < 0.05
                ? []
                : load(at, r, seed).map(
                    ([x, y, q]) => [x, y, q * full] as const,
                  ),
            ),
            ...seen(shed),
          ],
          c.neurotransmitter,
        ),
      ]),
    ],
    anchors: {
      cleft: [0, -CLEFT / 2],
      ...(docked.length === 0
        ? {}
        : { dock: dock(docked[Math.floor(docked.length / 2)]!, size) }),
    },
    reach: [...end, ...top, ...foot, [0, boxOf(end)[3]]],
  };
}
