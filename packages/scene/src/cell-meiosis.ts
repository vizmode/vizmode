/**
 * A round cell (cell.ts) at any moment of its meiosis: one cell to four,
 * each with half its chromosomes and no two alike.
 *
 * It is the cell of `mitosis` (cell-draw.ts), its chromosomes in the same
 * two colors, one for each parent, so the two divisions can be set side
 * by side. What differs is drawn: each chromosome joins the one like it
 * from the other parent, they exchange the end of an arm, and it is the
 * pairs that line up and part. The chromatids part only in a second
 * division, across the first.
 *
 * Every chromatid keeps its own places from the first step to the last,
 * and an exchanged piece is a piece of its own, which goes over to the
 * other chromosome and stays with it.
 */

import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import {
  TAU,
  dist,
  dots,
  lobed,
  mid,
  put,
  ramp,
  ribbon,
  roundOutline,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import {
  CHROMATID,
  HALF,
  hueOf,
  interphase,
  nuclei,
  nucleusOf,
  part,
  parentColors,
  skin,
  spindle,
  thread,
  under,
} from "./cell-draw.ts";
import type { Nucleus } from "./cell-draw.ts";
import { layoutOf, paired } from "./cell-layout.ts";
import { centrosomes, mitochondria } from "./cell-organelles.ts";
import type { Place } from "./cell-organelles.ts";
import type { CellBuild, Drawing } from "./cell-types.ts";

/** Between two cells that have come apart. */
const GAP = 0.06;
/** Where along an arm, 0 its middle to 1 its end, a piece is exchanged from. */
const CROSS = 1 / 3;
/** A chromatid's line has this many steps either side of its middle. */
const STEPS = 12;
const CROSS_AT = Math.round(STEPS * CROSS);

const UP = Math.PI / 2;

/** One of a chromosome's two chromatids. */
interface Chromatid {
  readonly pair: number;
  /** 0 from one parent, 1 from the other. */
  readonly parent: number;
  /** The side of its chromosome it is on, -1 or 1. */
  readonly s: number;
}

/** Which way a chromosome goes at the first division: -1 left, 1 right. */
export const wayOf = (b: CellBuild, pair: number, parent: number): number =>
  (parent === 0 ? -1 : 1) * (b.lineup === "mixed" && pair % 2 === 1 ? -1 : 1);

/** Which way a chromatid goes at the second: 1 up, -1 down. */
const riseOf = (c: Chromatid): number => c.s * (c.pair % 2 === 1 ? -1 : 1);

/** The arm a pair exchanges the end of: 1 its upper, -1 its lower. */
const armOf = (pair: number): number => (pair % 2 === 0 ? 1 : -1);

/** Whether a chromatid is the one of its chromosome that exchanges: the one beside the other chromosome. */
export const exchanges = (b: CellBuild, c: Chromatid): boolean =>
  c.s === -wayOf(b, c.pair, c.parent);

/** The colors of a cell's chromatids as they end: one parent's along a body, the same or the other's at its end. */
export interface Inherited {
  readonly pair: number;
  readonly body: number;
  readonly end: number;
}

/** What each of the four cells ends with, by where it is: "left up" and so on. */
export function gametes(b: CellBuild): Record<string, Inherited[]> {
  const out: Record<string, Inherited[]> = {};
  for (const c of chromatidsOf(b)) {
    const at = `${wayOf(b, c.pair, c.parent) < 0 ? "left" : "right"} ${riseOf(c) > 0 ? "up" : "down"}`;
    (out[at] ??= []).push({
      pair: c.pair,
      body: c.parent,
      end: exchanges(b, c) ? 1 - c.parent : c.parent,
    });
  }
  return out;
}

const chromatidsOf = (b: CellBuild): Chromatid[] =>
  Array.from({ length: b.has.chromosomes / 2 }, (_, pair) =>
    [0, 1].flatMap((parent) => [-1, 1].map((s) => ({ pair, parent, s }))),
  ).flat();

// ----- The cells ----------------------------------------------------------------------

interface Cells {
  /** How far the two, and then the two of each, have come apart. */
  readonly x: number;
  readonly y: number;
  /** A cell's radius as it stands. */
  readonly r: number;
  readonly loops: Vec[][];
  readonly necks: readonly {
    readonly at: Vec;
    readonly upright: boolean;
    readonly half: number;
  }[];
}

function cellsAt(b: CellBuild, d: number): Cells {
  const R0 = Math.sqrt(b.width);
  const R1 = R0 * HALF;
  const R2 = R1 * HALF;
  const one = ramp(d, 2.2, 3.7);
  const pinched = ramp(d, 2.75, 3.85);
  const two = ramp(d, 5.2, 6.6);
  const pinchedAgain = ramp(d, 5.75, 6.85);
  const x1 = lerp(0, lerp(R1, R1 + GAP / 2, ramp(d, 3.7, 4)), one);
  const x = lerp(x1, R2 + GAP / 2, two);
  const y = lerp(0, lerp(R2, R2 + GAP / 2, ramp(d, 6.6, 7)), two);
  if (d < 3.95) {
    const round = ramp(d, 0.3, 2);
    const r = lerp(R0, R1, one);
    const neck = lerp(r, 0, pinched);
    const whole = one <= 0;
    return {
      x,
      y,
      r,
      loops: whole
        ? [
            roundOutline(
              lerp(1, R0, round),
              lerp(b.width, R0, round),
              1 - round,
            ),
          ]
        : lobed({ x: -x, r }, { x, r }, neck, 0.03),
      necks:
        whole || neck < 0.03
          ? []
          : [{ at: [0, 0], upright: false, half: neck }],
    };
  }
  const r = lerp(R1, R2, two);
  const neck = lerp(r, 0, pinchedAgain);
  return {
    x,
    y,
    r,
    loops: [-1, 1].flatMap((side) =>
      (two <= 0
        ? [roundOutline(r, r, 0)]
        : lobed({ x: -y, r }, { x: y, r }, neck, 0.03)
      ).map((l) => l.map((p) => put(p, [side * x, 0], UP))),
    ),
    necks:
      two <= 0 || neck < 0.03
        ? []
        : [-1, 1].map((side) => ({
            at: [side * x, 0] as Vec,
            upright: true,
            half: neck,
          })),
  };
}

// ----- The chromosomes ----------------------------------------------------------------

/** Where a chromatid's middle is, how it lies, and how its arms trail. */
interface Lying {
  readonly at: Vec;
  readonly lean: number;
  /** How far it is off its own middle line, still beside its sister. */
  readonly beside: number;
  /** Its arms, left behind as it is hauled off: which way, and how much. */
  readonly trail: Vec;
}

function lyingAt(b: CellBuild, d: number, c: Chromatid, cells: Cells): Lying {
  const f = b.sizes.chromosomes;
  const pairs = b.has.chromosomes / 2;
  const way = wayOf(b, c.pair, c.parent);
  const rise = riseOf(c);
  const L = layoutOf(b);
  const { at: center, r } = L.nucleus;
  const k = 2 * c.pair + c.parent;
  // Alone in the nucleus, then beside the one like it.
  const alone = spoke(center, r * 0.52, (k / (2 * pairs)) * TAU + 0.6);
  const across = (c.pair - (pairs - 1) / 2) / Math.max(2, pairs);
  const half = 0.06 * f;
  const joined: Vec = [
    center[0] + across * r * 1.5 + way * half,
    center[1] + (c.pair % 2 === 0 ? 0.04 : -0.04),
  ];
  let at = mid(alone, joined, ramp(d, 0.2, 0.6));
  const tilt = (c.pair % 2 === 0 ? 0.16 : -0.16) * (1 - ramp(d, 1.1, 1.9));
  // The pairs, one over the other, astride the middle.
  const up = ((pairs - 1) / 2 - c.pair) * (pairs > 2 ? 0.42 : 0.56);
  at = mid(at, [way * half, up], ramp(d, 1.1, 1.9));
  // Whole chromosomes go, one of each pair each way.
  const hauled = ramp(d, 2.08, 3.1);
  at = mid(at, [way * Math.max(cells.x, 0.52), up * 0.8], hauled);
  // In each cell they line up again, across the first.
  const again = ramp(d, 4.15, 4.9);
  const slot = (c.pair - (pairs - 1) / 2) * (pairs > 2 ? 0.34 : 0.44);
  at = mid(at, [way * cells.x + slot, 0], again);
  // And the chromatids go, one up and one down.
  const split = ramp(d, 5.08, 6.1);
  const home: Vec = [
    way * cells.x,
    rise * Math.max(cells.y, 0.36) + ((pairs - 1) / 2 - c.pair) * 0.17,
  ];
  at = mid(at, [at[0], rise * Math.max(cells.y, 0.36)], split);
  const rest = ramp(d, 6.2, 7);
  at = mid(at, home, rest);
  const pull = ramp(d, 2.08, 2.5) * (1 - ramp(d, 3.4, 4.1));
  const pullAgain = ramp(d, 5.08, 5.5) * (1 - rest);
  return {
    at,
    // Turned a quarter, so that the side that goes up is up.
    lean: tilt + again * UP * c.s * rise,
    beside: c.s * 0.0235 * f * (1 - ramp(d, 5.08, 5.4)),
    trail: [-way * 0.085 * f * pull, -rise * 0.085 * f * pullAgain],
  };
}

/** A chromatid's line, its lower end first, as tight as it is wound. */
function lineOf(
  b: CellBuild,
  d: number,
  c: Chromatid,
  cells: Cells,
  wound: number,
): Vec[] {
  const f = b.sizes.chromosomes;
  const lies = lyingAt(b, d, c, cells);
  const len = (CHROMATID.long - CHROMATID.less * c.pair) * f;
  const n = b.has.chromosomes;
  const L = layoutOf(b);
  const loose =
    wound >= 1
      ? undefined
      : thread(2 * c.pair + c.parent, n, L.nucleus.at, L.nucleus.r * 0.96);
  return Array.from({ length: 2 * STEPS + 1 }, (_, i): Vec => {
    const u = i / STEPS - 1;
    const q = put([lies.beside, u * len], lies.at, lies.lean);
    const back = u * u;
    const there: Vec = [
      q[0] + lies.trail[0] * back,
      q[1] + lies.trail[1] * back,
    ];
    return loose === undefined ? there : mid(loose[i]!, there, wound);
  });
}

/** Half a chromatid's width at each step along it, waisted at its middle. */
const wideAt = (i: number, wound: number, f: number): number => {
  const v = (i / STEPS - 1) / 0.16;
  return (
    lerp(0.0075, CHROMATID.half * f, wound) *
    (1 - 0.34 * wound * libm.exp(-v * v))
  );
};

interface Chromosomes {
  readonly els: Element[];
  /** Where one of them changes color, once it does. */
  readonly crossover?: Vec;
  readonly kinetochores: readonly { readonly c: Chromatid; readonly at: Vec }[];
}

function chromosomesAt(b: CellBuild, d: number, cells: Cells): Chromosomes {
  const f = b.sizes.chromosomes;
  const wound = ramp(d, 0.1, 0.75);
  const crossed = ramp(d, 0.62, 0.95);
  const all = chromatidsOf(b);
  const lines = new Map(
    all.map((c) => [c, lineOf(b, d, c, cells, wound)] as const),
  );
  const bodies: [Vec[][], Vec[][]] = [[], []];
  const piece = (line: readonly Vec[], from: number): Vec[] =>
    ribbon(line, (t) => wideAt(from + t * (line.length - 1), wound, f));
  let crossover: Vec | undefined;
  for (const c of all) {
    const line = lines.get(c)!;
    if (!exchanges(b, c)) {
      bodies[c.parent]!.push(piece(line, 0));
      continue;
    }
    const other = all.find(
      (o) => o.pair === c.pair && o.parent !== c.parent && exchanges(b, o),
    )!;
    const there = lines.get(other)!;
    const up = armOf(c.pair) > 0;
    const cut = up ? STEPS + CROSS_AT : STEPS - CROSS_AT;
    const body = up ? line.slice(0, cut + 1) : line.slice(cut);
    // Its end goes over to the other chromosome, and is that one's from then on.
    const end = line.map((p, i) => mid(p, there[i]!, crossed));
    bodies[c.parent]!.push(
      piece(body, up ? 0 : cut),
      piece(up ? end.slice(cut) : end.slice(0, cut + 1), up ? cut : 0),
    );
    if (crossed > 0.5 && c.pair === 0 && c.parent === 0) {
      crossover = d < 2.1 ? mid(line[cut]!, there[cut]!) : line[cut]!;
    }
  }
  const { one, two } = parentColors(b.colors);
  const line = b.colors.chromatin;
  const kin = all.map((c) => ({ c, at: lines.get(c)![STEPS]! }));
  return {
    els: part(wound > 0.35 ? "chromosomes" : "chromatin", [
      soft(bodies[0], mix(line, one, wound), { key: "maternal" }),
      soft(bodies[1], mix(line, two, wound), { key: "paternal" }),
      ...(wound < 0.95 || d > 6.6
        ? []
        : [
            dots(
              kin.map(({ at }) => [at[0], at[1], 0.0115 * f] as const),
              "#f3c04a",
              { key: "kinetochores" },
            ),
          ]),
    ]),
    ...(crossover === undefined ? {} : { crossover }),
    kinetochores: kin,
  };
}

// ----- What moves them ----------------------------------------------------------------

/** The two poles the first division pulls to, and each second one. */
function polesAt(
  b: CellBuild,
  d: number,
  cells: Cells,
): { readonly at: Vec; readonly size: number }[] {
  const L = layoutOf(b);
  const c0 = L.centrosome[0];
  const size = c0?.size ?? 0.17;
  const from = c0?.at ?? [0.2, 0.4];
  if (d < 4) {
    const away = ramp(d, 0.35, 1.9);
    const start = libm.atan2(
      from[1] - L.nucleus.at[1],
      from[0] - L.nucleus.at[0],
    );
    return [-1, 1].map((s) => {
      const turn = lerp(start, s > 0 ? 0 : Math.PI, away);
      const r = lerp(dist(from, L.nucleus.at), 0.7, away);
      const way = spoke(mid(L.nucleus.at, [0, 0], away), r, turn);
      // Between the nucleus and the membrane, however near the two are.
      const at: Vec = [way[0], Math.min(way[1], b.width * 0.75)];
      const end: Vec = [s * (cells.x + cells.r * 0.62), 0];
      return {
        at: mid(at, end, ramp(d, 2.2, 3.4)),
        size: size * lerp(1, 0.84, away),
      };
    });
  }
  // Each doubles, and the two go round to the top and the bottom.
  const away = ramp(d, 4.02, 4.7);
  const part2 = ramp(d, 5.2, 6.4);
  return [-1, 1].flatMap((side) =>
    [-1, 1].map((s) => {
      const turn = lerp(side > 0 ? 0 : Math.PI, s * UP, away);
      const turned =
        side < 0 && s < 0 ? lerp(Math.PI, 1.5 * Math.PI, away) : turn;
      const at = spoke(
        [side * cells.x, 0],
        cells.r * lerp(0.62, 0.72, away),
        turned,
      );
      const end: Vec = [side * cells.x, s * (cells.y + cells.r * 0.68)];
      return {
        at: mid(at, end, part2),
        size: size * 0.84 * lerp(1, 0.78, away),
      };
    }),
  );
}

/** A spindle drawn along x between two poles, stood between these two. */
function spindleBetween(
  b: CellBuild,
  poles: readonly [Vec, Vec],
  kin: readonly Vec[],
  made: number,
  asters: number,
  upright: boolean,
): Element[] {
  const middle = mid(poles[0], poles[1]);
  const back = (p: Vec): Vec =>
    upright
      ? [p[1] - middle[1], -(p[0] - middle[0])]
      : [p[0] - middle[0], p[1] - middle[1]];
  const inside = spindle(
    b,
    [back(poles[0]), back(poles[1])],
    kin.map((p) => {
      const at = back(p);
      return { at, side: at[0] };
    }),
    made,
    asters,
  );
  return inside.length === 0
    ? []
    : [
        group(
          { at: middle, ...(upright ? { rotate: 90 } : {}) },
          inside.flatMap((e) => (e.kind === "group" ? e.children : [e])),
        ),
      ];
}

function spindlesAt(
  b: CellBuild,
  d: number,
  poles: readonly { readonly at: Vec }[],
  kin: Chromosomes["kinetochores"],
): Element[] {
  if (d < 4) {
    const made = ramp(d, 1.1, 1.8) * (1 - ramp(d, 3, 3.5));
    const asters = ramp(d, 0.45, 1.3) * (1 - ramp(d, 3, 3.6));
    const on = d > 1.6 && d < 3.2;
    return made <= 0.01 && asters <= 0.01
      ? []
      : spindleBetween(
          b,
          [poles[0]!.at, poles[1]!.at],
          on ? kin.map(({ at }) => at) : [],
          made,
          asters,
          false,
        );
  }
  const made = ramp(d, 4.3, 4.85) * (1 - ramp(d, 6, 6.5));
  const asters = ramp(d, 4.3, 4.85) * (1 - ramp(d, 6, 6.6));
  const on = d > 4.8 && d < 6.2;
  return made <= 0.01
    ? []
    : [0, 1].flatMap((i) =>
        spindleBetween(
          b,
          [poles[2 * i]!.at, poles[2 * i + 1]!.at],
          on
            ? kin
                .filter(
                  ({ c }) => wayOf(b, c.pair, c.parent) === (i === 0 ? -1 : 1),
                )
                .map(({ at }) => at)
            : [],
          made,
          asters,
          true,
        ),
      );
}

/** The mitochondria, shared out to the four from the start, each with its own cell. */
function sharedOut(b: CellBuild, d: number, cells: Cells): Place[] {
  const { mitochondria: from } = layoutOf(b);
  const one = ramp(d, 2.2, 3.7);
  const two = ramp(d, 5.2, 6.6);
  // Not before the envelope opens, for their ways cross where it was.
  const loose = ramp(d, 1.25, 1.95);
  const deg = Math.PI / 180;
  const r0 = Math.sqrt(b.width) * 0.76;
  // Round the cell, clear of the spindle, then at the sides of the next.
  const homes = from.map((_, i) => {
    const j = Math.floor(i / 4) % 2;
    return {
      side: i % 2 === 0 ? 1 : -1,
      up: i % 4 < 2 ? 1 : -1,
      turns: (j === 0 ? [38, 24, -14] : [66, 156, 194]).map((a) => a * deg),
    };
  });
  const place = (
    { side, up }: { side: number; up: number },
    x: number,
    y: number,
    r: number,
    a: number,
  ): Vec => [
    // Never over the middle, where the cell is to part.
    side * Math.max(0.13, x + r * libm.cos(a)),
    up * (y + r * libm.sin(a)),
  ];
  const firsts = homes.map((h) => place(h, 0, 0, r0, h.turns[0]!));
  const goes = paired(
    from.map((p) => p.at),
    firsts,
  );
  return from.map((p, i): Place => {
    const to = goes.get(i) ?? i;
    const h = homes[to]!;
    const [a0, a1, a2] = h.turns as [number, number, number];
    const second = place(h, cells.x, 0, cells.r * 0.74, a1);
    const third = place(h, cells.x, cells.y, cells.r * 0.76, a2);
    // The way it lies, by the shorter turn.
    const along = (a: number): number => h.side * h.up * (a + UP);
    const near = (a: number, was: number): number =>
      a + Math.round((was - a) / Math.PI) * Math.PI;
    const t0 = near(along(a0), p.turn);
    const t1 = near(along(a1), t0);
    const t2 = near(along(a2), t1);
    return {
      at: mid(mid(p.at, firsts[to]!, loose), mid(second, third, two), one),
      turn: lerp(lerp(p.turn, t0, loose), lerp(t1, t2, two), one),
      size: p.size * lerp(1, HALF, one) * lerp(1, HALF, two),
      seed: p.seed,
    };
  });
}

export function meiosis(b: CellBuild): Drawing {
  const d = b.divide;
  const L = layoutOf(b);
  if (d <= 0) {
    return interphase(b, L);
  }
  const c = b.colors;
  const cells = cellsAt(b, d);
  const chromosomes = chromosomesAt(b, d, cells);
  const poles = polesAt(b, d, cells);
  const gone = ramp(d, 1.05, 1.7);
  const back = ramp(d, 6.15, 6.95);
  const mother: Nucleus = {
    ...nucleusOf(L),
    nucleolus: 1 - ramp(d, 0.1, 0.5),
    threads: false,
  };
  const four = [-1, 1].flatMap((side) =>
    [-1, 1].map((up): Nucleus => {
      const at: Vec = [side * cells.x, up * cells.y];
      const r = cells.r * 0.6;
      return {
        outline: roundOutline(r, r, 0.3, 56).map(([x, y]): Vec => [
          x + at[0],
          y + at[1],
        ]),
        at,
        r,
        nucleolus: 0,
        spot: { at, r: 0 },
        threads: false,
      };
    }),
  );
  return {
    els: [
      ...skin(cells.loops, c, 0.1),
      ...(d < 1.7
        ? nuclei(b, [mother], gone, gone * 0.12)
        : d > 6.15
          ? nuclei(b, four, 1 - back, (1 - back) * 0.05)
          : []),
      ...(b.has.mitochondria === 0
        ? []
        : part(
            "mitochondria",
            mitochondria(
              sharedOut(b, d, cells),
              hueOf(c, "mitochondria"),
              0.46,
            ),
          )),
      ...part("spindle", spindlesAt(b, d, poles, chromosomes.kinetochores)),
      ...chromosomes.els,
      ...(b.has.centrosome === 0
        ? []
        : part(
            "centrosome",
            centrosomes(
              poles.map(({ at, size }) => ({ at, size, turn: 0.5, seed: 1 })),
              hueOf(c, "centrosome"),
            ),
          )),
      ...part(
        "contractileRing",
        cells.necks.length === 0
          ? []
          : [
              strokes(
                cells.necks.flatMap(({ at, upright, half }) =>
                  [1, -1].map((s) => {
                    const y = s * (half - 0.05);
                    return (
                      [
                        [-0.085, y + s * 0.012],
                        [0, y - s * 0.012],
                        [0.085, y + s * 0.012],
                      ] as Vec[]
                    ).map((p) => put(p, at, upright ? UP : 0));
                  }),
                ),
                mix("#c0405a", c.membrane, 0.15),
                0.03,
              ),
            ],
        d < 4 ? ramp(d, 2.6, 2.95) : ramp(d, 5.6, 5.95),
      ),
    ],
    anchors: {
      ...(d < 1.5 ? { nucleus: L.nucleus.at } : {}),
      ...(chromosomes.crossover === undefined
        ? {}
        : { crossover: chromosomes.crossover }),
      ...(d < 3.9
        ? {}
        : d < 6.5
          ? { left: [-cells.x, 0] as Vec, right: [cells.x, 0] as Vec }
          : {
              one: [-cells.x, cells.y] as Vec,
              two: [cells.x, cells.y] as Vec,
              three: [-cells.x, -cells.y] as Vec,
              four: [cells.x, -cells.y] as Vec,
            }),
    },
    reach: cells.loops.flatMap((l) => under(l, 0.1)),
  };
}
