/**
 * A membrane drawn, cut down through (membrane.ts): the lipids of its two
 * layers, the proteins set in it, and what is in the water on each side.
 *
 * A protein is drawn cut open to its passage: its far wall, and before
 * that its two halves, which turn about the middle of the membrane to
 * open one side or the other.
 */

import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { SILHOUETTE } from "./anatomy.ts";
import * as P from "./path.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import {
  add,
  darker,
  dots,
  facets,
  lighter,
  putAll,
  ramp,
  ribbon,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { part } from "./cell-draw.ts";
import type {
  MembraneBuild,
  MembraneColors,
  Particle,
  Protein,
} from "./membrane-types.ts";
import {
  HALF,
  NM,
  PARTICLES,
  PITCH,
  SHOWN,
  TALL,
  THICK,
  PROCESS_NAMES,
  places,
  spanOf,
} from "./membrane-types.ts";
import type { At } from "./membrane-cross.ts";
import {
  PUMP,
  gateOf,
  openness,
  particles,
  restingOn,
  shiftOf,
} from "./membrane-cross.ts";

export interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

/** Nanometers to the drawing's units. */
const to = (pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]) => [x * NM, y * NM]);
const dot = ([x, y]: Vec, r: number): [number, number, number] => [
  x * NM,
  y * NM,
  r * NM,
];
const flip = (pts: readonly Vec[]): Vec[] => pts.map(([x, y]) => [-x, y]);
const moved = (pts: readonly Vec[], at: Vec): Vec[] =>
  pts.map((p) => add(p, at));
const ellipse = (c: Vec, rx: number, ry: number, turn = 0): Vec[] =>
  putAll(roundOutline(rx, ry, 0.7, 20), c, turn);

// ----- The lipids -----------------------------------------------------------------

const HEAD = 0.4;

interface Lipid {
  readonly x: number;
  /** 1 in the layer that faces out, -1 in the one that faces in. */
  readonly way: 1 | -1;
  readonly kind: "plain" | "sugared" | "cholesterol" | "marked";
  readonly seed: number;
  /** Out of its row a little, as it passes its neighbor. */
  readonly dy: number;
}

/** The lipids of one stretch of one layer, wherever they have drifted. */
function row(
  b: MembraneBuild,
  x0: number,
  x1: number,
  way: 1 | -1,
  stretch: number,
  stretches: number,
): Lipid[] {
  const n = Math.max(1, Math.floor((x1 - x0) / PITCH + 0.35));
  const pitch = (x1 - x0) / n;
  const salt = 13 * stretch + (way === 1 ? 0 : 7) + b.seed;
  // Each lipid by its place at the start; `order` says who is where now.
  let order = Array.from({ length: n }, (_, i) => i);
  const t = b.drift ?? 0;
  const whole = Math.floor(t);
  const swaps = (k: number): number[] => {
    const out: number[] = [];
    for (let i = k % 2; i + 1 < n; i += 2) {
      if (hashed(31 * k + i, salt) < 0.62) {
        out.push(i);
      }
    }
    return out;
  };
  for (let k = 0; k < whole; k++) {
    order = [...order];
    for (const i of swaps(k)) {
      [order[i], order[i + 1]] = [order[i + 1]!, order[i]!];
    }
  }
  const now = new Set(swaps(whole));
  const f = ramp(t - whole, 0, 1);
  const middle = Math.floor(n / 2);
  return order.map((id, i): Lipid => {
    const right = now.has(i);
    const left = now.has(i - 1);
    const at = i + (right ? f : left ? -f : 0);
    return {
      x: x0 + (at + 0.5) * pitch,
      way,
      kind:
        b.drift !== undefined && id === middle && way === 1
          ? "marked"
          : b.cholesterol && n > 2 && id === (way === 1 ? n - 2 : 1)
            ? "cholesterol"
            : way === 1 &&
                id === 1 &&
                n > 3 &&
                (stretch === stretches - 1 ||
                  (stretch > 1 && stretch % 2 === 0))
              ? "sugared"
              : "plain",
      seed: salt * 100 + id,
      dy: (right ? 0.3 : left ? -0.3 : 0) * libm.sin(Math.PI * f),
    };
  });
}

function tailsOf(l: Lipid): Vec[][] {
  const top = THICK - 2 * HEAD + 0.06 + l.dy;
  return [-1, 1].map((s) => {
    const bend = 0.1 * (hashed(l.seed, s + 3) - 0.3) * s;
    return [0, 0.35, 0.7, 1].map((u): Vec => {
      const wave = 0.07 * libm.sin(7 * u + 6 * hashed(l.seed, 5 + s));
      return [
        l.x + s * 0.17 + wave + (u > 0.5 ? bend : 0),
        l.way * lerp(top, 0.1 + 0.12 * hashed(l.seed, 9 + s), u),
      ];
    });
  });
}

/** A chain of sugars from a point, its beads' middles. */
function chain(from: Vec, way: number, n: number, seed: number): Vec[] {
  let a = way;
  let p = from;
  return Array.from({ length: n }, (_, i) => {
    a += 0.5 * (hashed(i, seed) - 0.5);
    p = spoke(p, 0.62, a);
    return p;
  });
}
/** A sugar's ring, as glucose and the sugars on lipids are drawn. */
export const hexagon = (c: Vec, r: number, turn = 0): Vec[] =>
  Array.from({ length: 6 }, (_, i) => spoke(c, r, turn + (i * Math.PI) / 3));

// ----- The proteins ---------------------------------------------------------------

/** Half of a protein that turns: the right one, open 1 to the top, -1 to the bottom. */
function half(
  w: number,
  h: number,
  open: number,
  pocket: number,
  wide: number,
): Vec[] {
  const inner = (y: number): number => {
    const flare =
      open > 0
        ? open * ramp(y, 0.1, h * 0.75)
        : -open * ramp(-y, 0.1, h * 0.75);
    return 0.04 + pocket * libm.exp(-(y * y) / 0.9) + wide * flare;
  };
  const lean = (y: number): number => (0.22 * open * y) / h;
  const n = 12;
  const inside = Array.from({ length: n + 1 }, (_, i): Vec => {
    const y = lerp(h, -h, i / n);
    const end = Math.max(0, Math.abs(y) / h - 0.82) / 0.18;
    return [inner(y) + 0.3 * end * end, y];
  });
  const outside = Array.from({ length: 9 }, (_, i): Vec => {
    const y = lerp(-h, h, i / 8);
    const end = Math.max(0, Math.abs(y) / h - 0.7) / 0.3;
    return [w + lean(y) - 0.55 * end * end, y];
  });
  return [...inside, ...outside.slice(1, -1)];
}

interface Protein2 {
  /** Behind what passes through it, and before. */
  readonly back: Element[];
  readonly front: Element[];
}

/** Both halves of a protein, its far wall behind them. */
function halves(
  x: number,
  shift: number,
  right: readonly Vec[],
  color: string,
  h: number,
  w: number,
): Protein2 {
  const at: Vec = [x, shift];
  const loops = [right, flip(right).toReversed()].map((l) => to(moved(l, at)));
  const wall = putAll(
    [
      [-w + 0.7, -h + 0.35],
      [w - 0.7, -h + 0.35],
      [w - 0.5, 0],
      [w - 0.7, h - 0.35],
      [-w + 0.7, h - 0.35],
      [-w + 0.5, 0],
    ],
    at,
    0,
  );
  return {
    back: [soft([to(wall)], mix(color, "#1c1626", 0.42))],
    front: [
      soft(loops, color),
      soft(
        [right, flip(right).toReversed()].map((l, i) => {
          // The light falls on each half from the upper left.
          const c: Vec = [i === 0 ? w * 0.62 : -w * 0.68, h * 0.12];
          return to(moved(ellipse(c, w * 0.17, h * 0.55), at));
        }),
        lighter(color, 0.05),
      ),
    ],
  };
}

const H = THICK + 0.5;

function channel(b: MembraneBuild, x: number, shift: number): Protein2 {
  const w = HALF.channel;
  const open = gateOf(b);
  const right: Vec[] = [
    [1.35, H],
    [0.95, H - 0.9],
    [0.5, 1.1],
    [0.47, 0.2],
    [0.75, -0.6],
    [0.7, -1.4],
    [lerp(0.03, 0.55, open), -2.1],
    [lerp(0.03, 0.62, open), -2.55],
    [lerp(0.5, 0.95, open), -H],
    [w - 0.6, -H],
    [w, -H + 0.8],
    [w + 0.05, 0],
    [w, H - 0.8],
    [w - 0.5, H],
  ];
  const p = halves(x, shift, right, b.colors.channel, H, w);
  const gate = [right, flip(right).toReversed()].map((_, i) => {
    const s = i === 0 ? 1 : -1;
    return to(
      moved(ellipse([s * (lerp(0.03, 0.58, open) + 0.42), -2.35], 0.42, 0.46), [
        x,
        shift,
      ]),
    );
  });
  return {
    back: p.back,
    front: [
      ...p.front,
      ...part("gate", [soft(gate, darker(b.colors.channel, 0.13))]),
    ],
  };
}

function aquaporin(b: MembraneBuild, x: number, shift: number): Protein2 {
  const w = HALF.aquaporin;
  const right: Vec[] = [
    [1.1, H],
    [0.72, H - 0.9],
    [0.34, 0.9],
    [0.3, 0],
    [0.34, -0.9],
    [0.72, -H + 0.9],
    [1.1, -H],
    [w - 0.35, -H],
    [w, -H + 0.7],
    [w + 0.04, 0],
    [w, H - 0.7],
    [w - 0.35, H],
  ];
  return halves(x, shift, right, b.colors.aquaporin, H, w);
}

const turning = (
  b: MembraneBuild,
  by: "carry" | "cotransport",
  x: number,
  shift: number,
): Protein2 => {
  const p = by === "carry" ? "carrier" : "symporter";
  const w = HALF[p];
  return halves(
    x,
    shift,
    half(w, H, openness(b, by), by === "carry" ? 0.55 : 1.15, 1.15),
    b.colors[p],
    H,
    w,
  );
};

/**
 * A carrier's two halves alone, in nanometers about its middle, open 1
 * to the top and -1 to the bottom, for a drawing that puts one elsewhere.
 */
export function carrierHalves(open: number): Vec[][] {
  const right = half(HALF.carrier, H, open, 0.55, 1.15);
  return [right, flip(right).toReversed()];
}

/** Where the pump holds what it spends: ATP in its cleft, then the phosphate. */
const DOCK: Vec = [3.75, -5.5];
const PHOSPHATE: Vec = [2.5, -4.4];

/** The pump, its three domains in the cell below it, and the fuel it spends. */
function pump(
  b: MembraneBuild,
  x: number,
  shift: number,
): Protein2 & { fuel: Element[] } {
  const c = b.colors;
  const w = HALF.pump;
  const open = openness(b, "pump");
  const shut = (open + 1) / 2;
  const at: Vec = [x, shift];
  const body = halves(x, shift, half(w, H, open, 1.05, 1), c.pump, H, w);
  // The three domains close under the passage as it opens to the outside.
  const domains: Vec[][] = [
    ellipse([-2.1 + 0.95 * shut, -4.5], 1.4, 2.05, 0.12),
    ellipse([2.2 - 0.4 * shut, -4], 1.35, 1.75, -0.1),
    ellipse([2.75 - 0.95 * shut, -6.85], 1.7, 1.45, 0.35 + 0.35 * shut),
  ];
  const beta = ellipse([w - 0.7, H + 0.75], 1.15, 0.95, -0.2);
  const t = b.at.pump;
  const fuel: Element[] = [];
  if (t !== undefined) {
    const u = t % 1;
    const s = (p: Vec): Vec => add(p, at);
    const far: Vec = [6.6, Math.max(-8.2, 1.2 - TALL - shift)];
    const come = ramp(u, PUMP.atp[0], PUMP.atp[1]);
    const go = ramp(u, PUMP.split, PUMP.outward[1]);
    const body_: Vec = [
      u < PUMP.split ? lerp(far[0], DOCK[0], come) : lerp(DOCK[0], far[0], go),
      u < PUMP.split
        ? lerp(far[1], DOCK[1], come)
        : lerp(DOCK[1], far[1] + 2.4, go),
    ];
    const done = t >= 2;
    const shown = u < PUMP.split ? (done ? 0 : 1) : 1 - ramp(u, 0.5, 0.62);
    const spent = u >= PUMP.split;
    // Adenine and its sugar, and the phosphates in a row toward the pump.
    const tail = (k: number): Vec => [-0.95 - 0.62 * k, 0.12 * k];
    const phosphates = Array.from({ length: spent ? 2 : 3 }, (_, k) => tail(k));
    if (shown > 0.01) {
      const word = spent ? "adp" : "atp";
      fuel.push(
        ...part(
          word,
          [
            soft(
              [
                to(moved(hexagon([0.45, 0], 0.5), s(body_))),
                to(moved(hexagon([-0.32, 0], 0.38, 0.3), s(body_))),
              ],
              c.atp,
            ),
            dots(
              phosphates.map((p) => dot(add(p, s(body_)), 0.34)),
              c.phosphate,
            ),
          ],
          shown,
        ),
      );
    }
    if (spent) {
      const off = ramp(u, PUMP.phosphateOff[0], PUMP.phosphateOff[1]);
      const on = ramp(u, PUMP.split, PUMP.split + 0.06);
      const p: Vec = [
        lerp(lerp(DOCK[0] - 2.19, PHOSPHATE[0] - 0.5, on), 6.2, off),
        lerp(lerp(DOCK[1] + 0.24, PHOSPHATE[1], on), -4.6, off),
      ];
      fuel.push(
        ...part(
          "phosphate",
          [dots([dot(s(p), 0.36)], c.phosphate)],
          1 - ramp(u, 0.88, 0.97),
        ),
      );
    }
  }
  return {
    back: body.back,
    front: [
      ...domains.map((d, i) =>
        soft([to(moved(d, at))], darker(c.pump, 0.03 + 0.03 * i)),
      ),
      ...body.front,
      ...part("betaSubunit", [
        soft([to(moved(beta, at))], mix(c.pump, "#ffffff", 0.3)),
      ]),
    ],
    fuel,
  };
}

function glycoprotein(b: MembraneBuild, x: number, shift: number): Element[] {
  const c = b.colors;
  const at = (p: Vec): Vec => add(p, [x, shift]);
  const trunks: [Vec, number, number][] = [
    [[-0.9, 3.9], 2.5, 4],
    [[0.85, 4.3], 0.7, 4],
    [[0.15, 5.1], 1.6, 3],
  ];
  const beads = trunks.flatMap(([from, way, n], i) => [
    ...chain(at(from), way, n, 5 + i),
    ...chain(
      chain(at(from), way, 2, 5 + i)[1]!,
      way + (i === 1 ? 0.9 : -0.9),
      2,
      11 + i,
    ),
  ]);
  return [
    group({ key: "glycoprotein" }, [
      soft(
        [
          to(
            ribbon(
              [-3.6, -1.5, 0, 1.5, 3.4].map((y): Vec => at([0, y])),
              () => HALF.glycoprotein,
            ),
          ),
        ],
        c.glycoprotein,
      ),
      soft([to(ellipse(at([0, 4.1]), 1.5, 1.25))], c.glycoprotein),
      ...part("sugars", [
        facets(
          beads.map((p) => to(hexagon(p, 0.34, 0.5))),
          c.sugars,
        ),
      ]),
    ]),
  ];
}

// ----- What is in the water -----------------------------------------------------------

/** How large each is drawn, in nanometers. */
export const SIZE: Readonly<Record<Particle, number>> = {
  sodium: 0.42,
  potassium: 0.46,
  glucose: 0.56,
  oxygen: 0.26,
  solute: 0.62,
  water: 0.25,
};

function swarm(
  kind: Particle,
  all: readonly At[],
  c: MembraneColors,
): Element[] {
  const r = SIZE[kind];
  const color = c[kind];
  switch (kind) {
    case "glucose":
      return [
        facets(
          all.map((p, i) => to(hexagon(p.at, r, hashed(i, 21)))),
          color,
        ),
      ];
    case "oxygen":
      return [
        dots(
          all.flatMap((p, i) => {
            const a = 6.28 * hashed(i, 23);
            return [0, Math.PI].map((q) => dot(spoke(p.at, 0.2, a + q), r));
          }),
          color,
        ),
      ];
    case "solute":
      return [
        facets(
          all.flatMap((p, i) =>
            [-0.5, 0.5].map((q) =>
              to(hexagon(spoke(p.at, q, 6.28 * hashed(i, 25)), r * 0.72, 0.4)),
            ),
          ),
          color,
        ),
      ];
    case "sodium":
    case "potassium":
      return [
        dots(
          all.map((p) => dot(p.at, r)),
          color,
        ),
        // Each bears one charge.
        strokes(
          all.flatMap((p) => [
            to([add(p.at, [-0.2, 0]), add(p.at, [0.2, 0])]),
            to([add(p.at, [0, -0.2]), add(p.at, [0, 0.2])]),
          ]),
          "#ffffff",
          0.12 * NM,
        ),
      ];
    default:
      return [
        dots(
          all.map((p) => dot(p.at, r)),
          color,
        ),
      ];
  }
}

// ----- The whole ---------------------------------------------------------------------------

/** Half the height drawn, and the rounding of its corners. */
const CORNER = 1.1;

/**
 * The water outside the cell is a tint the page shows through in either
 * theme, as outside a cell drawn whole is the page itself (Cell).
 */
const WATER = 0.22;

function water(span: number, y0: number, y1: number, top: boolean): Vec[] {
  const w = span / 2;
  const far = top ? y1 : y0;
  const near = top ? y0 : y1;
  const s = top ? -1 : 1;
  const bend = (cx: number, from: number): Vec[] =>
    Array.from({ length: 13 }, (_, i) =>
      spoke([cx, far + s * CORNER], CORNER, from + (i / 12) * (Math.PI / 2)),
    );
  return top
    ? [
        [-w, near],
        [w, near],
        ...bend(w - CORNER, 0),
        ...bend(-w + CORNER, Math.PI / 2),
      ]
    : [
        [w, near],
        [-w, near],
        ...bend(-w + CORNER, Math.PI),
        ...bend(w - CORNER, (3 * Math.PI) / 2),
      ];
}

/**
 * The line an outline draws round the water, as heavy as the line round
 * the cytoplasm. The water is too faint to hide the half of it that
 * falls inside, so only what is outside is drawn.
 */
export function waterline(b: MembraneBuild, color: string): Element {
  const w = spanOf(b.proteins) / 2;
  const [, right, ...rest] = water(2 * w, 0, TALL, true);
  const edge = [right!, ...rest, [-w, 0]] as const;
  const far = 1 / NM;
  const outside = to([
    ...edge,
    [-w - far, 0],
    [-w - far, TALL + far],
    [w + far, TALL + far],
    [w + far, 0],
  ]);
  return group({ key: "extracellularFluid", clip: outside }, [
    path(P.polyline(to(edge)), {
      fill: null,
      stroke: color,
      width: 0,
      pen: 2 * SILHOUETTE,
      join: "round",
    }),
  ]);
}

export function drawSheet(b: MembraneBuild): Drawing {
  const c = b.colors;
  const span = spanOf(b.proteins);
  const at = places(b.proteins);
  const shift = shiftOf(b);
  const up = (pts: readonly Vec[]): Vec[] => to(moved(pts, [0, shift]));

  // ----- The lipids, stretch by stretch between the proteins.
  const edges: [number, number][] = [];
  let x0 = -span / 2;
  b.proteins.forEach((p, i) => {
    edges.push([x0, at[i]! - HALF[p] - 0.08]);
    x0 = at[i]! + HALF[p] + 0.08;
  });
  edges.push([x0, span / 2]);
  const lipids = edges.flatMap(([a, z], i) =>
    ([1, -1] as const).flatMap((way) => row(b, a, z, way, i, edges.length)),
  );
  const of = (...kinds: Lipid["kind"][]): Lipid[] =>
    lipids.filter((l) => kinds.includes(l.kind));
  const headAt = (l: Lipid): Vec => [
    l.x,
    l.way * (THICK - HEAD + l.dy) + shift,
  ];
  const heads = (ls: readonly Lipid[]): [number, number, number][] =>
    ls.map((l) => dot(headAt(l), HEAD));
  const tails = (ls: readonly Lipid[]): Vec[][] =>
    ls.flatMap((l) => tailsOf(l).map(up));
  const plates = of("cholesterol").map((l) =>
    up(
      ribbon(
        [1.55, 1.1, 0.65, 0.3].map((y): Vec => [l.x, l.way * (y + l.dy)]),
        (u) => 0.3 - 0.12 * u,
      ),
    ),
  );
  const sugared = of("sugared");
  const beads = sugared.flatMap((l) =>
    chain(add(headAt(l), [0, 0.25]), Math.PI / 2, 4, l.seed).map((p) =>
      to(hexagon(p, 0.32, 0.5)),
    ),
  );

  // ----- The proteins.
  const drawn = b.proteins.map((p, i): [Protein, Protein2, Element[]] => {
    const x = at[i]!;
    switch (p) {
      case "channel":
        return [p, channel(b, x, shift), []];
      case "carrier":
        return [p, turning(b, "carry", x, shift), []];
      case "symporter":
        return [p, turning(b, "cotransport", x, shift), []];
      case "aquaporin":
        return [p, aquaporin(b, x, shift), []];
      case "pump": {
        const q = pump(b, x, shift);
        return [p, q, q.fuel];
      }
      default:
        return [p, { back: [], front: glycoprotein(b, x, shift) }, []];
    }
  });
  const rest = restingOn(b.proteins);

  // ----- What is in the water: only what is being shown crossing.
  const kinds = new Set(
    PROCESS_NAMES.flatMap((k) => (b.at[k] === undefined ? [] : SHOWN[k])),
  );
  const every = particles(b);
  const inWater = PARTICLES.filter((k) => kinds.has(k)).flatMap((k) =>
    part(
      k,
      swarm(
        k,
        every.filter((p) => p.kind === k),
        c,
      ),
    ),
  );

  const named = (k: Protein): string => k;
  const els: Element[] = [
    ...part("extracellularFluid", [
      facets([to(water(span, shift, TALL, true))], c.extracellularFluid, {
        key: "outside",
        opacity: WATER,
      }),
    ]),
    ...part("cytoplasm", [
      facets([to(water(span, -TALL, shift, false))], c.cytoplasm, {
        key: "outside",
      }),
    ]),
    // Between the two layers it is oil, where the tails meet.
    facets(
      [
        up([
          [-span / 2, -THICK + HEAD],
          [span / 2, -THICK + HEAD],
          [span / 2, THICK - HEAD],
          [-span / 2, THICK - HEAD],
        ]),
      ],
      mix(c.tails, "#ffffff", 0.72),
    ),
    ...part("tails", [
      strokes(tails(of("plain", "sugared", "marked")), c.tails, 0.15 * NM),
    ]),
    ...part(
      "cholesterol",
      plates.length === 0
        ? []
        : [
            soft(plates, c.cholesterol),
            dots(
              of("cholesterol").map((l) =>
                dot([l.x, l.way * (1.85 + l.dy) + shift], 0.2),
              ),
              darker(c.cholesterol, 0.12),
            ),
          ],
    ),
    ...part("heads", [dots(heads(of("plain")), c.heads)]),
    ...part(
      "glycolipids",
      sugared.length === 0
        ? []
        : [
            dots(heads(sugared), mix(c.heads, c.glycolipids, 0.6)),
            facets(beads, c.glycolipids),
          ],
    ),
    ...part(
      "markedLipids",
      b.drift === undefined
        ? []
        : [
            strokes(tails(of("marked")), c.markedLipids, 0.19 * NM),
            dots(heads(of("marked")), c.markedLipids),
          ],
    ),
    ...drawn.flatMap(([, p]) => p.back),
    ...inWater,
    ...part(
      "peripheralProtein",
      rest === undefined
        ? []
        : [
            soft(
              [to(ellipse([rest.x, shift - THICK - 0.85], rest.half, 0.95))],
              c.peripheralProtein,
            ),
          ],
    ),
    ...drawn.flatMap(([k, p, fuel]) => [
      ...(k === "glycoprotein" ? p.front : part(named(k), p.front)),
      ...fuel,
    ]),
  ];
  return {
    els,
    anchors: {
      outside: [0, ((TALL + shift + THICK) / 2) * NM],
      inside: [0, ((-TALL + shift - THICK) / 2) * NM],
      middle: [0, shift * NM],
    },
  };
}
