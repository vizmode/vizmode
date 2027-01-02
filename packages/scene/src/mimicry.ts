/**
 * Camouflage and mimicry (notebooks/assets.md, "Camouflage and
 * mimicry"): a moth that vanishes as its color and then its outline go;
 * shading that flattens a round body; an animal taken for a twig or for
 * weed; one tiger as a person, a deer and a bird see it; warning colors,
 * and how a bird learns them; a harmless copy and a shared warning, and
 * why copies must be few; the coral snake rhyme; the viceroy, corrected;
 * how small steps add up; the peppered moth, doubted and tested again;
 * animals that change color; and mimicry to hunt.
 *
 * What is worked out is worked out here: the light on a round body, the
 * colors an eye with two kinds of cone tells apart, and two small models
 * that run from fixed seeds.
 */

import { toned } from "./anatomy.ts";
import { Avian } from "./avian.ts";
import { lined } from "./cell-draw.ts";
import {
  DEG,
  dots,
  facets,
  inside,
  ribbon,
  soft,
  strokes,
} from "./cell-geom.ts";
import { parseColor } from "./color.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { Insect } from "./insect.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { KIN } from "./mimicry-kin.ts";
import type { Kin, KinKey } from "./mimicry-kin.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

export const MIMICRY_VIEWS = [
  "hide",
  "shade",
  "stick",
  "eyes",
  "warn",
  "copies",
  "few",
  "rhyme",
  "viceroy",
  "steps",
  "moth",
  "change",
  "hunt",
] as const;
export type MimicryView = (typeof MIMICRY_VIEWS)[number];
export const LAST: Readonly<Record<MimicryView, number>> = {
  hide: 3,
  shade: 2,
  stick: 1,
  eyes: 2,
  warn: 1,
  copies: 1,
  few: 3,
  rhyme: 1,
  viceroy: 3,
  steps: 3,
  moth: 3,
  change: 2,
  hunt: 0,
};
export interface MimicryBuild {
  readonly shows: MimicryView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -----------------------------------------------------------------------

const HUE = {
  said: "#6f6a63",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  axis: "#8d8a83",
  found: "#137f7b",
  eaten: "#c5386c",
  spared: "#cfc9bc",
  wasp: "#e0ab1f",
  sun: "#f2b632",
  bark: "#8f877a",
  barkDark: "#5d564c",
  lichen: "#c3c7b4",
  soot: "#4a4540",
  sootDark: "#332f2b",
  cream: "#f4ead2",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
const on = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  size = 0.26,
  fill: string = INK,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill),
  );
const titled = (
  step: number,
  all: readonly string[],
  title: string,
): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word(
    "subtitle",
    all[Math.min(all.length - 1, Math.round(step))]!,
    [-7.45, 3.35],
    0.28,
    "left",
  ),
];
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
/** There from one step until another comes. */
const during = (step: number, from: number, to: number): number =>
  Math.min(comes(step, from), leaves(step, to));
const eased = (t: number): number => {
  const u = clamp(t);
  return u * u * (3 - 2 * u);
};
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const blocks = (
  key: string,
  all: readonly Box[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element[] =>
  all.length === 0
    ? []
    : [
        path(
          all.flatMap(([x0, y0, x1, y1]) => shut(box(x0, y0, x1, y1))),
          { key, fill, stroke: null, ...BEHIND, ...extra },
        ),
      ];
const PAGE: Box = [-7.4, -3.2, 7.4, 2.95];
const LEFT: Box = [-7.4, -3.2, -0.12, 2.95];
const RIGHT: Box = [0.12, -3.2, 7.4, 2.95];
/** A wide card for a picture, and a narrow one beside it. */
const WIDE: Box = [-7.4, -3.2, 2.6, 2.95];
const SLIM: Box = [2.84, -3.2, 7.4, 2.95];
const paper = (key: string, at: Box): Element =>
  group({ key }, [
    ...blocks("paper", [at], HUE.card),
    path(shut(box(...at)), {
      key: "paperRim",
      fill: null,
      stroke: HUE.cardRim,
      width: 0.03,
    }),
  ]);
const cards = (): Element[] => [
  paper("leftCard", LEFT),
  paper("rightCard", RIGHT),
];
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
const grid = (
  n: number,
  wide: number,
  [x, y]: Vec,
  dx: number,
  dy = dx,
): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * dx,
    y - Math.floor(i / wide) * dy,
  ]);
/** Cards that take the place of others: the new ones come over the old, which stay until they are covered, so that no word is read on a half-gone card. */
const swapped = (
  step: number,
  n: number,
  before: readonly Element[],
  after: readonly Element[],
): Element[] => {
  const k = clamp((step - n + 1) * 5);
  return [
    ...(k < 1 ? before : []),
    ...(k > 0.01 ? [group({ key: "cardsIn", opacity: k }, after)] : []),
  ];
};
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.06,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
  const [u, v] = [((b[0] - a[0]) / d) * head, ((b[1] - a[1]) / d) * head];
  return lines(
    [
      line,
      [
        [b[0] - u - v * 0.75, b[1] - v + u * 0.75],
        b,
        [b[0] - u + v * 0.75, b[1] - v - u * 0.75],
      ],
    ],
    width,
    { key, stroke },
  );
};

/** Numbers from 0 to 1 in an order fixed by the seed, the same in every run. */
const seeded = (seed: number): (() => number) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s >>> 8) / 16777216;
  };
};

// ----- The library's animals ------------------------------------------------------------------------

/** An insect keeps its drawing by what it is told of its scene: here, nothing. */
const ALONE = { node: "kin", params: {}, warn: () => {} } as never;
const StillInsect: Component = {
  ...Insect,
  render: (p: never) => Insect.render(p, ALONE),
};
/** A shape of straight sides with the corners dropped that no eye could tell at the size it is drawn; a curve is left as it is. */
const slimmed = (shape: P.Path, tol: number): P.Path =>
  shape.flatMap((sub): P.Path => {
    const { pts, closed } = sub;
    const corners: Vec[] = [[pts[0]!, pts[1]!]];
    for (let i = 0; i + 7 < pts.length; i += 6) {
      const [ax, ay, bx, by, cx, cy, dx, dy] = pts.slice(i, i + 8) as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const long = Math.hypot(dx - ax, dy - ay) || 1;
      const off = (x: number, y: number): number =>
        Math.abs((x - ax) * (dy - ay) - (y - ay) * (dx - ax)) / long;
      if (off(bx, by) > 1e-6 || off(cx, cy) > 1e-6) {
        return [sub];
      }
      corners.push([dx, dy]);
    }
    return P.polyline(
      closed
        ? P.simplifiedLoop(corners, tol)
        : P.simplified(corners, tol, true),
      closed,
    );
  });
/** What one path is drawn with, but for its name and its shape. */
const styleOf = (e: Element): string =>
  JSON.stringify({ ...e, key: undefined, d: undefined });
/** Neighbors drawn alike joined into one path: the same picture, in fewer pieces. */
const joined = (els: readonly Element[], tol: number): Element[] => {
  const out: Element[] = [];
  let last = "";
  for (const given of els) {
    const e: Element =
      given.kind === "path" && typeof given.d !== "string"
        ? { ...given, d: slimmed(given.d, tol) }
        : given;
    const before = out.at(-1);
    if (e.kind === "group") {
      out.push({ ...e, children: joined(e.children, tol) });
      last = "";
    } else if (e.kind === "path" && typeof e.d !== "string") {
      const style = styleOf(e);
      if (before?.kind === "path" && style === last) {
        out[out.length - 1] = {
          ...before,
          d: [...(before.d as P.Path), ...e.d],
        };
      } else {
        out.push(e);
      }
      last = style;
    } else {
      out.push(e);
      last = "";
    }
  }
  return out;
};
const lean = new Map<string, Element[]>();
/** A figure of the library, or one on its plan, drawn once and kept. */
const kept = (
  name: string,
  from: Component,
  build: Readonly<Record<string, unknown>>,
  tol = 0.003,
): Element[] => {
  const had = lean.get(name);
  if (had !== undefined) {
    return had;
  }
  const made = joined(
    borrowed(`mimicry ${name}`, from === Insect ? StillInsect : from, build),
    tol,
  );
  lean.set(name, made);
  return made;
};
const figure = (who: KinKey): Element[] => {
  const kin: Kin = KIN[who];
  return kept(who, kin.from, kin.build);
};
/** A drawing of `box` in its own size, its lowest point at a place, and so wide; `flip` faces it left. */
const stood = (
  key: string,
  els: readonly Element[],
  [x0, y0, x1]: readonly [number, number, number, number],
  [x, y]: Vec,
  wide: number,
  flip = false,
): Element => {
  const s = wide / (x1 - x0);
  return group(
    {
      key,
      at: [x - (flip ? -1 : 1) * ((s * (x0 + x1)) / 2), y - s * y0],
      scale: flip ? [-s, s] : s,
    },
    els,
  );
};
const beast = (
  key: string,
  who: KinKey,
  at: Vec,
  wide: number,
  flip = false,
): Element => stood(key, figure(who), KIN[who].box, at, wide, flip);

// ----- A moth on bark --------------------------------------------------------------------------------

const mirrored = (right: readonly Vec[]): Vec[] => [
  ...right,
  ...[...right].reverse().map(([x, y]): Vec => [-x, y]),
];
/** A moth at rest from above, its wings spread flat: half its span is 1.14. */
export const MOTH: readonly Vec[] = mirrored([
  [0.03, 0.57],
  [0.1, 0.5],
  [0.09, 0.4],
  [0.3, 0.41],
  [0.7, 0.37],
  [1.06, 0.23],
  [1.13, 0.1],
  [0.97, -0.1],
  [0.77, -0.26],
  [0.74, -0.42],
  [0.6, -0.6],
  [0.38, -0.67],
  [0.17, -0.61],
  [0.06, -0.53],
]);
const MOTH_BODY: readonly Vec[] = mirrored([
  [0.03, 0.57],
  [0.1, 0.5],
  [0.085, 0.36],
  [0.1, 0.1],
  [0.075, -0.3],
  [0.02, -0.56],
]);
/** Where its forewings lie over its hind ones. */
const WING_LINES: readonly (readonly Vec[])[] = [1, -1].map((s) => [
  [0.09 * s, 0.02],
  [0.4 * s, -0.16],
  [0.75 * s, -0.28],
]);
/** Its outline as a smooth shape, for a fill, a line or a window. */
const mothPath = (at: Vec, s: number): P.Path =>
  P.smooth(around(MOTH, at, s), true);
const around = (line: readonly Vec[], [x, y]: Vec, s: number): Vec[] =>
  line.map(([a, b]): Vec => [x + a * s, y + b * s]);

interface Bark {
  readonly base: string;
  readonly dark: string;
  readonly pale?: string;
}
const CLEAN: Bark = { base: HUE.bark, dark: HUE.barkDark, pale: HUE.lichen };
/** Bark under a crust of pale lichen. */
const CRUSTED: Bark = { base: "#c6c5b6", dark: "#77716a", pale: "#dcdbce" };
const SOOTY: Bark = { base: HUE.soot, dark: HUE.sootDark };
/** One furrow of bark: its two ends, and how far it bulges to each side of the line between them. */
interface Furrow {
  readonly from: Vec;
  readonly to: Vec;
  readonly wide: number;
  /** Its corners. */
  readonly shape: readonly Vec[];
}
interface BarkMarks {
  readonly furrows: readonly Furrow[];
  readonly lichen: readonly (readonly Vec[])[];
  readonly specks: readonly (readonly Vec[])[];
}
/** The marks of bark over a box: furrows, lichen and specks, laid by a seed. */
export const marksOf = (
  seed: number,
  [x0, y0, x1, y1]: Box,
  size = 1,
): BarkMarks => {
  const r = seeded(seed);
  const [w, h] = [x1 - x0, y1 - y0];
  const area = (w * h) / (size * size);
  const furrows = Array.from({ length: Math.round(area * 1.1) }, (): Furrow => {
    const [x, y] = [x0 + r() * w, y0 + r() * h];
    const long = (0.45 + r() * 1.1) * size;
    const wide = (0.03 + r() * 0.055) * size;
    const lean = (r() - 0.5) * 0.3 * size;
    return {
      from: [x + lean, y + long],
      to: [x - lean, y - long],
      wide,
      shape: [
        [x + lean, y + long],
        [x + wide + lean * 0.3, y + long * 0.3],
        [x + wide * 0.7 - lean * 0.4, y - long * 0.4],
        [x - lean, y - long],
        [x - wide - lean * 0.4, y - long * 0.25],
        [x - wide * 0.6 + lean * 0.4, y + long * 0.45],
      ],
    };
  });
  const lichen = Array.from({ length: Math.round(area * 0.55) }, (): Vec[] => {
    const [x, y] = [x0 + r() * w, y0 + r() * h];
    const big = (0.1 + r() * 0.2) * size;
    return Array.from({ length: 9 }, (_, i): Vec => {
      const a = (i / 9) * 360 * DEG;
      const d = big * (0.65 + r() * 0.6);
      return [x + libm.cos(a) * d, y + libm.sin(a) * d * 1.15];
    });
  });
  const specks = Array.from({ length: Math.round(area * 4) }, (): Vec[] => {
    const [x, y] = [x0 + r() * w, y0 + r() * h];
    const d = (0.014 + r() * 0.02) * size;
    return [
      [x - d, y],
      [x, y + d * 1.2],
      [x + d, y],
      [x, y - d * 1.2],
    ];
  });
  return { furrows, lichen, specks };
};
const painted = (m: BarkMarks, color: Bark): Element[] => [
  facets(
    m.furrows.map((f) => f.shape),
    color.dark,
    { key: "furrows", ...BEHIND },
  ),
  ...(color.pale === undefined
    ? []
    : [soft(m.lichen, color.pale, { key: "lichen", ...BEHIND })]),
  facets(m.specks, color.dark, { key: "specks", ...BEHIND }),
];
const furrows = (seed: number, at: Box, color: Bark, size = 1): Element[] =>
  painted(marksOf(seed, at, size), color);
const bark = (
  key: string,
  seed: number,
  at: Box,
  color: Bark,
  size = 1,
): Element =>
  group({ key, clip: at }, [
    ...blocks("barkGround", [at], color.base),
    ...furrows(seed, at, color, size),
  ]);

const HIDE_SAID = [
  "A pale moth on a tree. A bird finds it at once.",
  "Match the color. Better, but its plain shape still shows.",
  "Break the outline. Patches run off its edge, and the shape is gone.",
  "Found again: a line goes around it, and nothing else has changed.",
] as const;
export const HIDDEN = { at: [0.9, -0.1] as Vec, size: 1.55 };
/** What lays the marks it has between those that meet the bark's. */
const MOTH_SEED = 58;
/** The bark it hides on. */
export const TRUNK = marksOf(7, PAGE);
/** Its edge, as corners, where it rests. */
const EDGE: readonly Vec[] = P.smooth(
  around(MOTH, HIDDEN.at, HIDDEN.size),
  true,
).flatMap((sub) =>
  Array.from({ length: P.segmentCount(sub) * 6 }, (_, i): Vec => {
    const k = Math.floor(i / 6) * 6;
    const u = (i % 6) / 6;
    const v = 1 - u;
    const c = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
    const at = (d: 0 | 1): number =>
      c.reduce((a, n, q) => a + n * sub.pts[k + q * 2 + d]!, 0);
    return [at(0), at(1)];
  }),
);
const near = (line: readonly Vec[], [x, y]: Vec, by: number): boolean =>
  line.some(([a, b]) => Math.hypot(a - x, b - y) < by);
/** How far a furrow's sides are across at a height, or none where it isn't. */
const across = (shape: readonly Vec[], y: number): Vec | undefined => {
  const xs = shape.flatMap((a, i): number[] => {
    const b = shape[(i + 1) % shape.length]!;
    return a[1] === b[1] || (y - a[1]) * (y - b[1]) > 0
      ? []
      : [lerp(a[0], b[0], (y - a[1]) / (b[1] - a[1]))];
  });
  return xs.length < 2 ? undefined : [Math.min(...xs), Math.max(...xs)];
};
/** Where a furrow of the bark goes under its edge: the place, and whether it goes up or down into it. */
export const MEETINGS: readonly {
  readonly at: Vec;
  readonly down: boolean;
  readonly shape: readonly Vec[];
}[] = TRUNK.furrows.flatMap(({ from, to, shape }) => {
  const n = 120;
  const on = (k: number): Vec => [
    lerp(from[0], to[0], k / n),
    lerp(from[1], to[1], k / n),
  ];
  return Array.from({ length: n }, (_, k) => k).flatMap((k) => {
    const [a, b] = [inside(EDGE, on(k)), inside(EDGE, on(k + 1))];
    return a === b ? [] : [{ at: on(k), down: b, shape }];
  });
});
/** The moth's own marks: some that meet the bark's at its edge and run on a way of their own, and some between them. */
const OWN: BarkMarks = (() => {
  const r = seeded(MOTH_SEED);
  const met = MEETINGS.flatMap(({ at, down, shape }): Furrow[] => {
    const way = down ? -1 : 1;
    // As wide as the bark's from just outside its edge to just within.
    const sides = [-0.12, -0.04, 0.04, 0.12].flatMap((d) => {
      const y = at[1] + way * d;
      const x = across(shape, y);
      return x === undefined ? [] : [[x[0], x[1], y] as const];
    });
    const [x0, x1, y] = sides.at(-1) ?? [at[0], at[0], at[1]];
    const tip: Vec = [
      (x0 + x1) / 2 + (r() - 0.5) * 0.16,
      y + way * (0.25 + r() * 0.55),
    ];
    return [
      {
        from: at,
        to: tip,
        wide: (x1 - x0) / 2,
        shape: [
          ...sides.map(([a, , h]): Vec => [a, h]),
          [lerp(x0, tip[0], 0.45) - 0.012, lerp(y, tip[1], 0.5)],
          tip,
          [lerp(x1, tip[0], 0.4) + 0.012, lerp(y, tip[1], 0.45)],
          ...sides.map(([, b, h]): Vec => [b, h]).reverse(),
        ],
      },
    ];
  });
  const [x, y] = HIDDEN.at;
  const more = marksOf(MOTH_SEED, [x - 1.8, y - 1.05, x + 1.8, y + 0.9], 0.8);
  // Its right wing takes smaller ones, or it would be bare.
  const small = marksOf(
    MOTH_SEED + 1,
    [x + 0.6, y - 0.45, x + 1.75, y + 0.55],
    0.5,
  );
  const whole = (shape: readonly Vec[]): boolean =>
    shape.every((q) => inside(EDGE, q));
  // Lichen that lies across its edge goes on over it, a little otherwise.
  const over = TRUNK.lichen
    .filter((l) => l.some((q) => inside(EDGE, q)) && !whole(l))
    .map((l) =>
      l.map(([a, b]): Vec =>
        inside(EDGE, [a, b]) && !near(EDGE, [a, b], 0.1)
          ? [a + (r() - 0.5) * 0.08, b + (r() - 0.5) * 0.08]
          : [a, b],
      ),
    );
  return {
    furrows: [
      ...met,
      ...[...more.furrows, ...small.furrows].filter((f) => whole(f.shape)),
    ],
    lichen: [...over, ...[...more.lichen, ...small.lichen].filter(whole)],
    specks: more.specks,
  };
})();

function hide({ step: t }: MimicryBuild): Element[] {
  const { at, size } = HIDDEN;
  const match = eased(t);
  const broken = eased(t - 1);
  const where = mothPath([0, 0], size);
  const plain = mix(HUE.cream, HUE.bark, match);
  return [
    ...titled(t, HIDE_SAID, "Hiding in plain sight"),
    paper("card", PAGE),
    bark("trunk", 7, PAGE, CLEAN),
    group({ key: "moth", at }, [
      // Its ground stops a hair inside its marks, or a seam would show there.
      path(mothPath([0, 0], size * (1 - 0.015 * broken)), {
        key: "wings",
        fill: plain,
        stroke: null,
        ...BEHIND,
      }),
      ...lit("plainMarks", 1 - broken, [
        strokes(
          WING_LINES.map((l) => around(l, [0, 0], size)),
          toned(plain, -0.12),
          0.035,
          { key: "wingLines" },
        ),
        facets([around(MOTH_BODY, [0, 0], size)], toned(plain, -0.07), {
          key: "mothBody",
        }),
      ]),
      ...lit("brokenMarks", broken, [
        group({ key: "patches", clip: where }, [
          group({ key: "ownMarks", at: [-at[0], -at[1]] }, painted(OWN, CLEAN)),
        ]),
      ]),
      ...lit("found", comes(t, 3), [
        path(mothPath([0, 0], size * 1.05), {
          key: "foundLine",
          fill: null,
          stroke: HUE.sun,
          width: 0.07,
          join: "round",
        }),
      ]),
    ]),
  ];
}

// ----- Shading that flattens --------------------------------------------------------------------------

/** How many bands the round body is drawn in, from belly to back. */
export const BANDS = 18;
/** The light on a round body at a height from -1, its belly, to 1, its back, under an even sky. */
export const lightAt = (h: number): number => 0.25 + (0.75 * (1 + h)) / 2;
/** A paint of one color all over, and one that is darker where there is more light. */
export const PLAIN = 0.42;
export const shaded = (h: number): number => 0.25 / lightAt(h);
/** The paint at a height, at a step: plain, shaded, and the shaded one upside down. */
export const paintAt = (step: number, h: number): number =>
  step <= 1
    ? lerp(PLAIN, shaded(h), eased(step))
    : lerp(shaded(h), shaded(-h), eased(step - 1));
const channel = (linear: number): number => {
  const v = clamp(linear);
  return Math.round(
    255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * libm.pow(v, 1 / 2.4) - 0.055),
  );
};
const hex = (r: number, g: number, b: number): string =>
  `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
/** A green that sends back this much of a white light. */
const green = (k: number): string =>
  hex(channel(k * 0.72), channel(k), channel(k * 0.34));
const gray = (k: number): string => hex(channel(k), channel(k), channel(k));
const bandAt = (i: number): number => -1 + (2 * (i + 0.5)) / BANDS;

const SHADE_SAID = [
  "One color, lit from above: a bright back and a dark belly. It looks round.",
  "A dark back and a pale belly cancel the light. It looks flat, and fades away.",
  "Turn it over, and the same paint makes it stand out more than before.",
] as const;
const GRUB = { x0: -6.2, x1: 1.35, y: 0.05, r: 0.95 } as const;
const grubOutline = (): Vec[] => {
  const { x0, x1, y, r } = GRUB;
  const rings = 9;
  const long = (x1 - x0) / rings;
  const top = Array.from({ length: rings * 6 + 1 }, (_, i): Vec => {
    const u = i / 6;
    const x = x0 + u * long;
    const swell = Math.abs(libm.sin(u * 180 * DEG));
    const end = Math.min(1, (x - x0) / 0.9, (x1 - x) / 0.7);
    const round = Math.sqrt(Math.max(0, 1 - (1 - end) * (1 - end)));
    return [x, r * round * (0.93 + 0.07 * swell)];
  });
  return [
    ...top.map(([x, h]): Vec => [x, y + h]),
    ...[...top].reverse().map(([x, h]): Vec => [x, y - h]),
  ];
};
const GRUB_LINE = grubOutline();
function shade({ step: t }: MimicryBuild): Element[] {
  const { x0, x1, y, r } = GRUB;
  const tall = (2 * r) / BANDS;
  const seen = (i: number): number =>
    paintAt(t, bandAt(i)) * lightAt(bandAt(i));
  const column = (
    key: string,
    x: number,
    of: (i: number) => string,
  ): Element[] =>
    Array.from({ length: BANDS }, (_, i) =>
      blocks(
        `${key}${i}`,
        [
          [
            x,
            -1.2 + i * 0.15,
            x + 0.95,
            -1.2 + (i + 1) * 0.15 + (i === BANDS - 1 ? 0 : 0.03),
          ],
        ],
        of(i),
      ),
    ).flat();
  const turned = eased(t - 1);
  const legs = [-4.9, -4.5, -4.1, -1.9, -1.35, -0.8, 0.55];
  const side = 1 - 2 * turned;
  return [
    ...titled(t, SHADE_SAID, "Shading that hides a round body"),
    paper("wideCard", WIDE),
    ...blocks("leafGround", [[-7.1, -2.2, 2.3, 2.65]], green(0.25)),
    group({ key: "sunlight" }, [
      ...[-4.9, -2.4, 0.1].map((x, i) =>
        arrow(
          `ray${i}`,
          [
            [x, 2.45],
            [x, 1.45],
          ],
          HUE.sun,
          0.08,
        ),
      ),
    ]),
    group({ key: "grub" }, [
      strokes(
        legs.map((x): Vec[] => [
          [x, y - side * r * 0.85],
          [x - 0.06, y - side * (r + 0.24)],
        ]),
        green(0.2),
        0.13,
        { key: "grubLegs" },
      ),
      group(
        { key: "grubBody", clip: GRUB_LINE },
        Array.from({ length: BANDS }, (_, i) =>
          blocks(
            `band${i}`,
            [
              [
                x0,
                y - r + i * tall,
                x1,
                y - r + (i + 1) * tall + (i === BANDS - 1 ? 0 : 0.03),
              ],
            ],
            green(seen(i)),
          ),
        ).flat(),
      ),
      dots([[x0 + 0.42, y + side * 0.12, 0.07]], green(0.06), {
        key: "grubEye",
      }),
    ]),
    ...on(
      "shadeSaid",
      ["Worked out for a round body under a cloudy sky."],
      [-7.1, -2.72],
      "left",
      0.25,
    ),
    paper("slimCard", SLIM),
    ...on("paintName", ["paint"], [3.72, 2.0], "center", 0.27),
    ...on("lightName", ["light"], [5.12, 2.0], "center", 0.27),
    ...on("seenName", ["seen"], [6.52, 2.0], "center", 0.27),
    group(
      { key: "paint" },
      column("paintBand", 3.245, (i) => green(paintAt(t, bandAt(i)))),
    ),
    group(
      { key: "light" },
      column("lightBand", 4.645, (i) => gray(lightAt(bandAt(i)))),
    ),
    group(
      { key: "seen" },
      column("seenBand", 6.045, (i) => green(seen(i))),
    ),
    ...on("times", ["×"], [4.42, 0.15], "center", 0.34),
    ...on("equals", ["="], [5.82, 0.15], "center", 0.34),
    ...on(
      "backName",
      ["back at the top, belly below"],
      [5.12, -1.62],
      "center",
      0.25,
    ),
    ...on(
      "shadeKnown",
      [
        "Birds found fewer model",
        "caterpillars shaded to",
        "suit the day's light.",
      ],
      [5.12, -2.12],
      "center",
      0.25,
    ),
  ];
}

// ----- Taken for something else --------------------------------------------------------------------------

/** A frame that a picture on the left card, or the right, is kept in. */
const LEFT_PICTURE: Box = [-7.1, -2.45, -0.42, 2.65];
const RIGHT_PICTURE: Box = [0.42, -2.45, 7.1, 2.65];
const TWIG = { wood: "#7d6a55", dark: "#5f4f3e", bud: "#8f7a52" } as const;
/** A twig from a point, turned by an angle, so long, and thinning to its tip. */
const twig = (at: Vec, turn: number, long: number, wide: number): Vec[] => {
  const line = [0, 0.3, 0.6, 1].map((u): Vec => {
    const bend = libm.sin(u * 180 * DEG) * 0.05 * long;
    return [
      at[0] + libm.cos(turn * DEG) * long * u - libm.sin(turn * DEG) * bend,
      at[1] + libm.sin(turn * DEG) * long * u + libm.cos(turn * DEG) * bend,
    ];
  });
  return ribbon(line, (u) => (wide / 2) * (1 - 0.35 * u));
};
/** Where the twigs leave the branch, how they turn, and how long they are; the third is no twig. */
const TWIGS: readonly (readonly [at: Vec, turn: number, long: number])[] = [
  [[-6.45, -1.5], 68, 2.2],
  [[-4.95, -1.2], 60, 2.5],
  [[-3.55, -0.9], 66, 2.35],
  [[-2.05, -0.57], 58, 2.1],
  [[-5.5, -1.32], -64, 0.85],
  [[-2.95, -0.76], -58, 1.15],
];
const LOOPER = 1;
const STICK_SAID = [
  "One of these twigs is a caterpillar, and some of this weed is a fish.",
  "There they are. A bird that sees this caterpillar takes it for a twig.",
] as const;
const along = (at: Vec, turn: number, u: number, off = 0): Vec => [
  at[0] + libm.cos(turn * DEG) * u - libm.sin(turn * DEG) * off,
  at[1] + libm.sin(turn * DEG) * u + libm.cos(turn * DEG) * off,
];
function looper(): Element[] {
  const [at, turn, long] = TWIGS[LOOPER]!;
  const short = (u: number, off: number, d: number): Vec[] => [
    along(at, turn, u, off),
    along(at, turn, u + d, off + 0.13 * Math.sign(off)),
  ];
  return [
    facets([twig(at, turn, long, 0.24)], TWIG.wood, { key: "looperBody" }),
    strokes(
      [
        ...[0.8, 0.87, 0.93].map((u) => short(u * long, -0.08, 0.06)),
        ...[0.03, 0.15].map((u) => short(u * long, 0.1, -0.1)),
      ],
      TWIG.wood,
      0.055,
      { key: "looperLegs" },
    ),
    dots([[...along(at, turn, long + 0.01), 0.125]], TWIG.wood, {
      key: "looperHead",
    }),
    strokes(
      [0.28, 0.52, 0.72].map((u) => [
        along(at, turn, u * long, 0.1),
        along(at, turn, u * long + 0.02, -0.1),
      ]),
      TWIG.dark,
      0.03,
      { key: "looperRings" },
    ),
  ];
}
const WEED = ["#a48f35", "#8d8a35"] as const;
const WATER = "#bcd9dc";
/** Weed growing up from the bottom: a stalk, and leaves like lobes along it. */
const weed = (
  key: string,
  seed: number,
  stalks: readonly (readonly [x: number, tall: number, lean: number])[],
): Element => {
  const r = seeded(seed);
  const leaves: [Vec[][], Vec[][]] = [[], []];
  const lines: Vec[][] = [];
  for (const [x, tall, lean] of stalks) {
    const at = (u: number): Vec => [
      x + lean * u + libm.sin(u * 400 * DEG) * 0.1,
      -2.35 + tall * u,
    ];
    lines.push([0, 0.25, 0.5, 0.75, 1].map(at));
    for (let i = 1; i <= 9; i++) {
      const u = i / 9.3;
      const side = i % 2 === 0 ? 1 : -1;
      const a = (90 - side * (48 + r() * 22)) * DEG;
      const big = 0.3 + r() * 0.16;
      const [cx, cy] = at(u);
      const to = (d: number, off: number): Vec => [
        cx + libm.cos(a) * d * big - libm.sin(a) * off * big,
        cy + libm.sin(a) * d * big + libm.cos(a) * off * big,
      ];
      leaves[i % 3 === 0 ? 1 : 0].push([
        to(0, 0),
        to(0.5, 0.18),
        to(0.82, 0.4),
        to(1.12, 0.36),
        to(1.36, 0.1),
        to(1.34, -0.16),
        to(1.08, -0.38),
        to(0.8, -0.37),
        to(0.5, -0.16),
      ]);
    }
  }
  return group({ key }, [
    strokes(lines, "#7d6c2c", 0.07, { key: "stalks" }),
    facets(leaves[0], WEED[0], { key: "weedLeaves", ...BEHIND }),
    facets(leaves[1], WEED[1], { key: "weedLeavesDark", ...BEHIND }),
  ]);
};
function stick({ step: t }: MimicryBuild): Element[] {
  const away = lerp(1, 0.22, eased(t));
  const [at, turn, long] = TWIGS[LOOPER]!;
  return [
    ...titled(t, STICK_SAID, "Looking like something else"),
    ...cards(),
    ...blocks("sky", [[-7.1, -2.45, -0.42, 2.65]], "#dfe7e2"),
    group({ key: "twigs", opacity: away, clip: LEFT_PICTURE }, [
      facets(
        [
          ribbon(
            [
              [-7.6, -1.78],
              [-5, -1.2],
              [-2.6, -0.68],
              [0.1, -0.16],
            ],
            () => 0.19,
          ),
        ],
        TWIG.wood,
        { key: "branch" },
      ),
      facets(
        TWIGS.filter((_, i) => i !== LOOPER).map(([a, turned, far]) =>
          twig(a, turned, far, 0.24),
        ),
        TWIG.wood,
        { key: "realTwigs" },
      ),
      soft(
        TWIGS.filter((_, i) => i !== LOOPER).map(([a, turned, far]) =>
          [
            [far - 0.1, 0.09],
            [far + 0.08, 0.1],
            [far + 0.25, 0],
            [far + 0.08, -0.1],
            [far - 0.1, -0.09],
          ].map(([u, off]): Vec => along(a, turned, u!, off)),
        ),
        TWIG.bud,
        { key: "buds" },
      ),
      strokes(
        TWIGS.filter((_, i) => i !== LOOPER).flatMap(([a, turned, far]) =>
          [0.35, 0.66].map((u) => [
            along(a, turned, u * far, 0.1),
            along(a, turned, u * far + 0.02, -0.1),
          ]),
        ),
        TWIG.dark,
        0.03,
        { key: "twigScars" },
      ),
    ]),
    group({ key: "looper" }, looper()),
    ...lit("looperSaid", comes(t, 1), [
      ...on(
        "headSaid",
        ["head"],
        along(at, turn, long + 0.05, 0.3),
        "right",
        0.26,
      ),
      ...on(
        "legSaid",
        ["legs"],
        along(at, turn, long * 0.86, -0.34),
        "left",
        0.26,
      ),
      ...on(
        "holdSaid",
        ["holds on", "by its back legs"],
        [-4.55, -1.72],
        "left",
        0.26,
      ),
    ]),
    ...on(
      "looperName",
      ["the peppered moth's caterpillar"],
      [-7.1, -2.86],
      "left",
      0.27,
    ),
    ...blocks("sea", [[0.42, -2.45, 7.1, 2.65]], WATER),
    group({ key: "weedBehind", opacity: away, clip: RIGHT_PICTURE }, [
      weed("weedBack", 5, [
        [1.0, 4.3, 0.35],
        [2.5, 4.7, -0.2],
        [4.3, 4.4, 0.25],
        [6.2, 4.6, -0.25],
      ]),
    ]),
    beast("dragon", "seadragon", [3.7, -0.75], 4.4),
    group({ key: "weedBefore", opacity: away, clip: RIGHT_PICTURE }, [
      weed("weedFront", 11, [
        [1.75, 3.2, -0.3],
        [3.45, 2.3, 0.3],
        [5.3, 2.9, 0.2],
        [6.75, 3.5, -0.2],
      ]),
    ]),
    ...on(
      "dragonName",
      ["a leafy seadragon, southern Australia"],
      [0.42, -2.86],
      "left",
      0.27,
    ),
  ];
}

// ----- Who is looking ------------------------------------------------------------------------------------

/** What an eye without the cone for red makes of a color, in linear light (Viénot, Brettel and Mollon 1999). */
const sightOf = new Map<string, string>();
export function twoConed(color: string): string {
  const had = sightOf.get(color);
  if (had !== undefined) {
    return had;
  }
  const c = parseColor(color);
  const [r, g, b] = [c[0], c[1], c[2]].map((v) =>
    v <= 0.04045 ? v / 12.92 : libm.pow((v + 0.055) / 1.055, 2.4),
  ) as [number, number, number];
  const yellow = 0.11238 * r + 0.88762 * g;
  const out = hex(
    channel(yellow),
    channel(yellow),
    channel(0.00401 * r - 0.00401 * g + b),
  );
  sightOf.set(color, out);
  return out;
}
const repainted = (els: readonly Element[]): Element[] =>
  els.map((e): Element => {
    if (e.kind === "group") {
      return { ...e, children: repainted(e.children) };
    }
    const done = { ...e } as Record<string, unknown>;
    for (const k of ["fill", "stroke", "color"]) {
      if (typeof done[k] === "string") {
        done[k] = twoConed(done[k]);
      }
    }
    return done as unknown as Element;
  });
export const ORANGE = "#d9772a";
export const MEADOW = ["#6f8a35", "#87973f", "#a39a4c"] as const;
const blades = (
  key: string,
  seed: number,
  n: number,
  [x0, x1]: Vec,
  y: number,
  tall: number,
): Element[] => {
  const r = seeded(seed);
  const sets: Vec[][][] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const x = lerp(x0, x1, (i + r()) / n);
    const h = tall * (0.55 + r() * 0.45);
    const lean = (r() - 0.5) * 0.5;
    const w = 0.07 + r() * 0.05;
    sets[i % 3]!.push([
      [x - w, y],
      [x - w * 0.5 + lean * 0.35, y + h * 0.55],
      [x + lean, y + h],
      [x + w * 0.6 + lean * 0.35, y + h * 0.5],
      [x + w, y],
    ]);
  }
  return sets.map((s, i) =>
    facets(s, MEADOW[i]!, { key: `${key}${i}`, ...BEHIND }),
  );
};
let meadow: readonly Element[] | undefined;
let meadowTwo: readonly Element[] | undefined;
const meadowFor = (two: boolean): readonly Element[] => {
  meadow ??= [
    ...blocks("field", [[-7.1, -2.45, 2.3, 2.65]], "#96984a"),
    group(
      { key: "grassBehind" },
      blades("back", 3, 96, [-7.1, 2.3], -2.45, 4.4),
    ),
    beast("prowler", "tiger", [-2.4, -2.0], 6.4),
    group(
      { key: "grassBefore" },
      blades("front", 9, 72, [-7.1, 2.3], -2.45, 2.7),
    ),
  ];
  meadowTwo ??= repainted(meadow);
  return two ? meadowTwo : meadow;
};
const EYES_SAID = [
  "To a person, an orange tiger stands out in green grass.",
  "To a deer, orange and green are much the same color. The tiger fades into the grass.",
  "To a bird it stands out again. Color hides an animal only from some eyes.",
] as const;
const CONES = [
  { key: "uv", name: "ultraviolet", fill: "#7f5bc4" },
  { key: "blue", name: "blue", fill: "#3f74cf" },
  { key: "green", name: "green", fill: "#3f9a55" },
  { key: "red", name: "red", fill: "#cf4a3a" },
] as const;
export const EYES = [
  { who: "a person", has: ["blue", "green", "red"] },
  { who: "a deer", has: ["blue", "green"] },
  { who: "a bird", has: ["uv", "blue", "green", "red"] },
] as const;
const EYES_KNOWN = [
  ["Kinds of color cell, or cone,", "each best at one color."],
  [
    "Two kinds, measured in deer.",
    "The view is worked out from",
    "people who lack the red cone.",
    "A deer's is likely close.",
  ],
  [
    "Measured in blue tits. No screen",
    "shows ultraviolet, so this leaves",
    "out part of what a bird sees.",
  ],
] as const;
function eyes({ step: t }: MimicryBuild): Element[] {
  const deer = Math.max(0, 1 - Math.abs(t - 1) * 1.6);
  const swatch = (color: string): string => mix(color, twoConed(color), deer);
  return [
    ...titled(t, EYES_SAID, "It depends who is looking"),
    paper("wideCard", WIDE),
    group({ key: "scene", clip: [-7.1, -2.45, 2.3, 2.65] }, [
      ...(deer < 0.999 ? [group({ key: "asPeople" }, meadowFor(false))] : []),
      ...(deer > 0.001
        ? [group({ key: "asDeer", opacity: deer }, meadowFor(true))]
        : []),
    ]),
    ...on(
      "prowlerName",
      ["a tiger in tall grass"],
      [-7.1, -2.86],
      "left",
      0.27,
    ),
    paper("slimCard", SLIM),
    ...EYES.flatMap((e, i) =>
      lit(
        `${["person", "deer", "bird"][i]}Sees`,
        i === 0 ? leaves(t, 1) : i === 1 ? during(t, 1, 2) : comes(t, 2),
        [
          ...on("whoSees", [`as ${e.who} sees it`], [3.14, 2.45], "left", 0.3),
          ...e.has.flatMap((k, j) => {
            const cone = CONES.find((c) => c.key === k)!;
            const y = 1.85 - j * 0.46;
            return [
              facets(
                [
                  [
                    [3.2, y - 0.14],
                    [3.2, y + 0.14],
                    [3.72, y],
                  ],
                ],
                cone.fill,
                { key: `${k}Cone` },
              ),
              ...on(`${k}Said`, [cone.name], [3.95, y], "left", 0.26),
            ];
          }),
          ...on("eyeKnown", EYES_KNOWN[i]!, [3.14, -1.6], "left", 0.25),
        ],
      ),
    ),
    ...blocks("tigerSwatch", [[3.2, -0.85, 4.95, -0.2]], swatch(ORANGE)),
    ...blocks("grassSwatch", [[4.95, -0.85, 6.7, -0.2]], swatch(MEADOW[1])),
    ...on("tigerSaid", ["tiger"], [4.07, -1.12], "center", 0.24),
    ...on("grassSaid", ["grass"], [5.82, -1.12], "center", 0.24),
  ];
}

// ----- Warning colors, and how they are learned ----------------------------------------------------------

/** What a bold color warns of, in each. */
const BOLD: readonly {
  readonly key: KinKey;
  readonly said: readonly string[];
  readonly wide: number;
}[] = [
  { key: "wasp", said: ["common wasp", "stings"], wide: 2.6 },
  {
    key: "frog",
    said: ["strawberry poison frog", "poison in its skin"],
    wide: 2.0,
  },
  {
    key: "salamander",
    said: ["fire salamander", "poison in its skin"],
    wide: 3.4,
  },
  { key: "skunk", said: ["striped skunk", "sprays a foul musk"], wide: 3.0 },
  { key: "monarch", said: ["monarch", "makes birds sick"], wide: 1.75 },
  {
    key: "ladybird",
    said: ["seven-spot ladybug", "bleeds poison from its legs"],
    wide: 2.3,
  },
];
const WARN_SAID = [
  "Some animals do the opposite of hiding. Bold colors say: don't.",
  "A bird has to learn that. One bad meal, and it knows the colors on sight.",
] as const;
const JAY = {
  beak: "cone",
  tail: "fan",
  posture: 42,
  color: "#4b7fc0",
  plumage: {
    breast: "#dfe3e6",
    face: "#dfe3e6",
    wing: "#2f5f9e",
    beak: "#2c2c30",
    legs: "#3a3a3e",
    tail: "#3b6fb0",
  },
  iris: "#2a211a",
} as const;
const jay = (key: string, at: Vec, wide: number): Element =>
  stood(key, kept("jay", Avian, JAY), JAY_BOX, at, wide);
const JAY_BOX = [-1.16, -1, 1.08, 0.78] as const;
/** What came of one meal (Brower's photographs, Science Friday 2013). */
const LESSON = [
  ["It eats a monarch.", "It has never met one."],
  ["Twelve minutes later,", "it is sick."],
  ["From then on, it leaves", "them alone on sight."],
] as const;
function warn({ step: t }: MimicryBuild): Element[] {
  const first = leaves(t, 1);
  return [
    ...titled(t, WARN_SAID, "Bright colors that mean don't"),
    paper("card", PAGE),
    ...lit("bold", first, [
      ...BOLD.flatMap((b, i): Element[] => {
        const [x, y] = [-4.95 + (i % 3) * 4.95, i < 3 ? 0.75 : -2.05];
        return [
          beast(`${b.key}Bold`, b.key, [x, y], b.wide),
          ...on(`${b.key}Name`, [b.said[0]!], [x, y - 0.32], "center", 0.27),
          ...on(
            `${b.key}Harm`,
            [b.said[1]!],
            [x, y - 0.68],
            "center",
            0.25,
            HUE.eaten,
          ),
        ];
      }),
    ]),
    ...lit(
      "lesson",
      comes(t, 1),
      LESSON.flatMap((says, i): Element[] => {
        const x = -4.95 + i * 4.95;
        return [
          jay(`jay${i}`, [x - 0.75, -0.95], 2.5),
          ...(i === 1
            ? [
                ...beads(
                  "sick",
                  [
                    [x + 0.62, 0.35],
                    [x + 0.82, 0.08],
                    [x + 0.74, -0.22],
                    [x + 0.95, -0.5],
                    [x + 0.8, -0.78],
                  ],
                  0.09,
                  "#9aa23c",
                ),
              ]
            : [
                beast(
                  `meal${i}`,
                  "monarch",
                  i === 0 ? [x + 0.72, 0.02] : [x + 1.45, 0.55],
                  1.15,
                  true,
                ),
              ]),
          ...on(`lessonSaid${i}`, says, [x, -1.5], "center", 0.28),
          ...(i === 0
            ? []
            : [
                arrow(
                  `next${i}`,
                  [
                    [x - 2.85, 0.0],
                    [x - 2.3, 0.0],
                  ],
                  HUE.axis,
                  0.06,
                ),
              ]),
        ];
      }).concat(
        on(
          "watchSaid",
          ["Great tits learn it too by watching another bird's disgust."],
          [0, -2.72],
          "center",
          0.28,
        ),
      ),
    ),
  ];
}

// ----- Copies, and sharing ---------------------------------------------------------------------------------

/** A hoverfly: a fly of the library's own plan, in a wasp's bands. */
const HOVERFLY = {
  antennae: "bristle",
  mouth: "sponging",
  wings: "halteres",
  abdomen: "oval",
  markings: "bands",
  proportions: {
    length: 1,
    girth: 1.15,
    thorax: 1.05,
    abdomen: 1.05,
    head: 1,
    eye: 1.25,
    wings: 1.15,
  },
  color: "#2a241c",
  head: "#3a2a20",
  thorax: "#3a3226",
  abdomenColor: "#f2c52e",
  legs: "#c8962e",
  accent: "#1e1915",
  eye: "#7a3020",
} as const;
const HOVERFLY_BOX = [-1.13, -0.29, 0.95, 0.62] as const;
const hoverfly = (key: string, at: Vec, wide: number): Element =>
  stood(key, kept("hoverfly", Insect, HOVERFLY), HOVERFLY_BOX, at, wide);
/** The same bumblebee in colors that nothing else wears, for a warning it does not share. */
const ODD_BEE = {
  ...KIN.bumblebee.build,
  accent: "#3f9ac0",
  collar: "#3f9ac0",
  tip: "#3f9ac0",
} as const;
const oddBee = (key: string, at: Vec, wide: number): Element =>
  stood(key, kept("oddBee", Insect, ODD_BEE), KIN.bumblebee.box, at, wide);
/** In the worked sum, how many of one pattern birds must try before they all know it. */
export const LESSONS = 10;
const COPIES_SAID = [
  "One of these can sting. The other is a fly that only looks as if it could.",
  "Two that sting can share one warning. Birds learn it once, and both gain.",
] as const;
function copies({ step: t }: MimicryBuild): Element[] {
  const pair = leaves(t, 1);
  const share = comes(t, 1);
  const row = (key: string, x: number, y: number, n: number): Element[] =>
    beads(key, grid(n, 5, [x, y], 0.42, 0.42), 0.15, HUE.eaten);
  return [
    ...titled(t, COPIES_SAID, "Two ways to look alike"),
    ...cards(),
    ...lit("model", pair, [
      ...on("modelName", ["a common wasp"], [-7.05, 2.5], "left", 0.3),
      beast("stinger", "wasp", [-3.76, 0.0], 5.4),
      ...on(
        "modelTells",
        ["four wings", "long antennae", "a narrow waist, and a sting"],
        [-7.05, -1.55],
        "left",
        0.27,
      ),
    ]),
    ...lit("mimic", pair, [
      ...on("mimicName", ["a hoverfly"], [0.47, 2.5], "left", 0.3),
      hoverfly("copy", [3.76, 0.0], 4.7),
      ...on(
        "mimicTells",
        ["two wings", "short antennae, and big eyes", "no waist, and no sting"],
        [0.47, -1.55],
        "left",
        0.27,
      ),
    ]),
    ...lit("apartWarnings", share, [
      ...on(
        "apartName",
        ["each with its own warning"],
        [-7.05, 2.5],
        "left",
        0.3,
      ),
      beast("waspApart", "wasp", [-5.4, 0.75], 2.9),
      oddBee("beeApart", [-2.0, 0.75], 2.2),
      ...row("waspLost", -6.24, -0.1, LESSONS),
      ...row("beeLost", -2.84, -0.1, LESSONS),
      ...on(
        "apartSaid",
        ["Say birds must try 10 of a kind", "to learn it. Each kind loses 10."],
        [-7.05, -1.55],
        "left",
        0.27,
      ),
    ]),
    ...lit("sharedWarning", share, [
      ...on("sharedName", ["one warning, shared"], [0.47, 2.5], "left", 0.3),
      beast("waspShared", "wasp", [2.1, 0.75], 2.9),
      beast("beeShared", "bumblebee", [5.5, 0.75], 2.2),
      ...row("waspShare", 1.26, -0.1, LESSONS / 2),
      ...row("beeShare", 4.66, -0.1, LESSONS / 2),
      ...on(
        "sharedSaid",
        [
          "Ten tries teach both at once.",
          "Each kind loses about 5.",
          "The 10 is made up, to show the sum.",
        ],
        [0.47, -1.55],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- Why copies must be few --------------------------------------------------------------------------------

/** Banded insects a bird meets in the model, and how many it leaves alone once stung. */
export const MET = 300;
export const WARY = 8;
/** How many of them are harmless copies, at each of the model's steps. */
export const MIXES = [30, 150, 270] as const;
export type Met = "stung" | "eaten" | "waspSpared" | "copySpared";
/** The model: a bird eats what is banded until it is stung, then leaves the next few alone. */
export function meetings(copiesIn: number, bird = 0): readonly Met[] {
  const r = seeded(2024 + copiesIn + bird * 7919);
  const all = Array.from({ length: MET }, (_, i) => i < copiesIn);
  for (let i = MET - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  let wary = 0;
  return all.map((copy): Met => {
    if (wary > 0) {
      wary -= 1;
      return copy ? "copySpared" : "waspSpared";
    }
    if (copy) {
      return "eaten";
    }
    wary = WARY;
    return "stung";
  });
}
const RUNS = MIXES.map((n) => meetings(n));
/** How many birds the shares are counted over; the first of them is drawn. */
export const BIRDS = 50;
/** Copies eaten, of every hundred that the birds met. */
const SHARES = MIXES.map((n) => {
  const eaten = Array.from(
    { length: BIRDS },
    (_, b) => meetings(n, b).filter((m) => m === "eaten").length,
  ).reduce((a, b) => a + b, 0);
  return Math.round((100 * eaten) / (n * BIRDS));
});
export const eatenShare = (i: number): number => SHARES[i]!;
/** Clay snakes drawn bitten, of six: with coral snakes about, and with none. Which has more is Pfennig and others' (2001); how many isn't. */
export const CLAY = 6;
export const BITTEN = { near: [4], far: [0, 1, 3, 5] } as const;
const FEW_SAID = [
  "A model of one bird. Few copies: most banded insects sting, and it learns to leave them.",
  "Half are copies. Stings are fewer, so it tries more, and eats more copies.",
  "Nearly all are copies. The warning is mostly a lie, and it stops working.",
  "Tested with clay snakes: ringed ones were safe only where coral snakes live.",
] as const;
const MET_LOOK = [
  { kind: "stung", said: "wasp tried: it stings", fill: INK },
  { kind: "waspSpared", said: "wasp left alone", fill: HUE.wasp },
  { kind: "copySpared", said: "copy left alone", fill: "#f3dfa0" },
  { kind: "eaten", said: "copy eaten", fill: HUE.eaten },
] as const;
const SNAKE = { red: "#c93a2c", black: "#26221f", yellow: "#e9c545" } as const;
function few({ step: t }: MimicryBuild): Element[] {
  const model = leaves(t, 3);
  const at = grid(MET, 25, [-6.98, 2.45], 0.38, 0.36);
  return [
    ...titled(t, FEW_SAID, "Why copies have to be few"),
    ...swapped(
      t,
      3,
      [paper("wideCard", WIDE), paper("slimCard", SLIM)],
      cards(),
    ),
    ...RUNS.flatMap((run, i) =>
      lit(
        `run${i}`,
        i === 0 ? leaves(t, 1) : during(t, i, i + 1),
        MET_LOOK.flatMap((m) =>
          beads(
            `${m.kind}Dots`,
            at.filter((_, j) => run[j] === m.kind),
            0.14,
            m.fill,
          ),
        ),
      ),
    ),
    ...lit("modelSaid", model, [
      ...MET_LOOK.flatMap((m, i) => {
        const [x, y] = [
          -6.98 + (i % 2) * 4.6,
          -2.25 - Math.floor(i / 2) * 0.45,
        ];
        return [
          ...beads(`${m.kind}Key`, [[x, y + 0.05]], 0.14, m.fill),
          ...on(`${m.kind}Said`, [m.said], [x + 0.3, y], "left", 0.26),
        ];
      }),
      ...on(
        "eatenName",
        ["copies eaten, by 50 birds"],
        [3.14, 2.45],
        "left",
        0.3,
      ),
      ...MIXES.flatMap((n, i) => {
        const y = 1.55 - i * 1.25;
        const k = comes(t, i);
        return lit(`mix${i}`, k, [
          ...on(
            "mixSaid",
            [`${(10 * n) / MET} in 10 are copies`],
            [3.14, y + 0.34],
            "left",
            0.25,
          ),
          ...blocks("mixAll", [[3.14, y - 0.22, 5.74, y + 0.1]], HUE.spared),
          ...blocks(
            "mixEaten",
            [[3.14, y - 0.22, 3.14 + (2.6 * eatenShare(i)) / 100, y + 0.1]],
            HUE.eaten,
          ),
          ...on(
            "mixShare",
            [`${eatenShare(i)} in 100`],
            [5.86, y - 0.06],
            "left",
            0.25,
          ),
        ]);
      }),
      ...on(
        "ruleSaid",
        [
          "The model's rule: once stung,",
          "it leaves the next 8 alone.",
          "Real birds vary.",
        ],
        [3.14, -2.1],
        "left",
        0.25,
      ),
    ]),
    ...lit("clay", comes(t, 3), [
      ...(
        [
          ["near", "where coral snakes live", LEFT],
          ["far", "where none live", RIGHT],
        ] as const
      ).flatMap(([key, name, [x0]]) => [
        ...on(`${key}Name`, [name], [x0 + 0.35, 2.5], "left", 0.3),
        ...Array.from({ length: CLAY }, (_, i) => {
          const at: Vec = [
            x0 + 0.35 + (i % 2) * 3.45,
            1.6 - Math.floor(i / 2) * 0.95,
          ];
          const bitten = (BITTEN[key] as readonly number[]).includes(i);
          return group({ key: `${key}Clay${i}` }, [
            snake("claySnake", "kingsnake", at, 3.1),
            ...(bitten
              ? [
                  lines(
                    [0, 0.16, 0.32].map((d): Vec[] => [
                      [at[0] + 1.27 + d, at[1] + 0.27],
                      [at[0] + 1.33 + d, at[1] - 0.27],
                    ]),
                    0.07,
                    { key: "bites", stroke: HUE.eaten },
                  ),
                ]
              : []),
          ]);
        }),
      ]),
      ...on(
        "nearSaid",
        [
          "Few ringed clay snakes were bitten.",
          "They copy the harmless kingsnake.",
        ],
        [-7.05, -1.35],
        "left",
        0.28,
      ),
      ...on(
        "farSaid",
        [
          "They were bitten far more. Nothing",
          "there taught hunters to fear them.",
        ],
        [0.47, -1.35],
        "left",
        0.28,
      ),
      ...on(
        "claySaid",
        ["How many are drawn shows which way, no counts."],
        [-7.05, -2.55],
        "left",
        0.26,
      ),
    ]),
  ];
}

// ----- The rhyme ---------------------------------------------------------------------------------------------

type Ring = readonly [fill: string, share: number];
const { red: RED, black: BLACK, yellow: YELLOW } = SNAKE;
/** The rings of each snake, over and over from the neck. */
export const SNAKES = {
  coral: {
    nose: BLACK,
    rings: [
      [YELLOW, 0.1],
      [RED, 0.36],
      [YELLOW, 0.1],
      [BLACK, 0.44],
    ],
  },
  kingsnake: {
    nose: RED,
    rings: [
      [BLACK, 0.14],
      [YELLOW, 0.2],
      [BLACK, 0.14],
      [RED, 0.52],
    ],
  },
  shovelnose: {
    nose: YELLOW,
    rings: [
      [BLACK, 0.3],
      [YELLOW, 0.16],
      [RED, 0.38],
      [YELLOW, 0.16],
    ],
  },
  oddCoral: {
    nose: BLACK,
    rings: [
      [RED, 0.5],
      [BLACK, 0.5],
    ],
  },
} as const satisfies Record<string, { nose: string; rings: readonly Ring[] }>;
export type SnakeKey = keyof typeof SNAKES;
/** A snake lying straight, from above, its head at the left. */
const snake = (
  key: string,
  who: SnakeKey,
  [x, y]: Vec,
  long: number,
): Element => {
  const { nose, rings } = SNAKES[who];
  const line: Vec[] = [
    [x, y],
    [x + 0.12, y + 0.17],
    [x + 0.42, y + 0.2],
    [x + 0.62, y + 0.17],
    [x + 1.2, y + 0.22],
    [x + long * 0.7, y + 0.21],
    [x + long * 0.9, y + 0.12],
    [x + long, y],
    [x + long * 0.9, y - 0.12],
    [x + long * 0.7, y - 0.21],
    [x + 1.2, y - 0.22],
    [x + 0.62, y - 0.17],
    [x + 0.42, y - 0.2],
    [x + 0.12, y - 0.17],
  ];
  const turns = 6;
  const unit = (long - 0.5) / turns;
  const by = new Map<string, Box[]>();
  for (let n = 0; n < turns; n++) {
    let u = x + 0.5 + n * unit;
    for (const [fill, share] of rings) {
      const had = by.get(fill) ?? [];
      had.push([u, y - 0.3, u + share * unit + 0.004, y + 0.3]);
      by.set(fill, had);
      u += share * unit;
    }
  }
  return group({ key, clip: line }, [
    ...blocks("snakeHead", [[x, y - 0.3, x + 0.5, y + 0.3]], nose),
    ...[...by].flatMap(([fill, all], i) => blocks(`rings${i}`, all, fill)),
    ...beads(
      "snakeEyes",
      [
        [x + 0.22, y + 0.11],
        [x + 0.22, y - 0.11],
      ],
      0.035,
      nose === BLACK ? "#8d8780" : "#1c1917",
    ),
  ]);
};
const RHYME_SAID = [
  "The old rhyme: red touches yellow, kill a fellow. Red touches black, friend of Jack.",
  "It isn't safe to trust. It fails both ways, so leave any ringed snake alone.",
] as const;
function rhyme({ step: t }: MimicryBuild): Element[] {
  const k = comes(t, 1);
  const shown = (
    key: string,
    who: SnakeKey,
    y: number,
    name: string,
    says: string,
    venom: boolean,
  ): Element[] => [
    snake(`${key}Snake`, who, [-7.0, y], 6.4),
    ...on(`${key}Name`, [name], [0.1, y + 0.17], "left", 0.28),
    ...on(
      `${key}Said`,
      [says],
      [0.1, y - 0.22],
      "left",
      0.26,
      venom ? HUE.eaten : HUE.found,
    ),
  ];
  return [
    ...titled(t, RHYME_SAID, "A rhyme not to trust"),
    paper("card", PAGE),
    ...shown(
      "coral",
      "coral",
      2.15,
      "eastern coral snake, southeastern US",
      "venomous: red touches yellow",
      true,
    ),
    ...shown(
      "king",
      "kingsnake",
      0.95,
      "scarlet kingsnake, southeastern US",
      "harmless: red touches black",
      false,
    ),
    ...lit(
      "touching",
      leaves(t, 1),
      (
        [
          ["yellowTouch", -7.0, "red touches yellow", [RED, YELLOW, BLACK]],
          ["blackTouch", 0.3, "red touches black", [RED, BLACK, YELLOW]],
        ] as const
      ).flatMap(([key, x, said, fills]) => [
        group(
          { key },
          fills.flatMap((fill, i) =>
            blocks(
              `${key}${i}`,
              [[x + [0, 2.6, 4.1][i]!, -1.75, x + [2.6, 4.1, 6.3][i]!, -0.35]],
              fill,
            ),
          ),
        ),
        ...on(`${key}Said`, [said], [x + 2.6, -2.15], "center", 0.3),
      ]),
    ),
    ...lit("rhymeFails", k, [
      ...lines2("failLine", [
        [
          [-7.0, 0.3],
          [7.0, 0.3],
        ],
      ]),
      ...shown(
        "shovel",
        "shovelnose",
        -0.45,
        "shovel-nosed snake, US Southwest",
        "harmless, and red can touch yellow",
        false,
      ),
      ...shown(
        "odd",
        "oddCoral",
        -1.65,
        "some coral snakes, many of them farther south",
        "venomous, and red can touch black",
        true,
      ),
      ...on(
        "leaveSaid",
        ["A bite needs a hospital at once, whatever the colors."],
        [-7.0, -2.65],
        "left",
        0.28,
      ),
    ]),
  ];
}
const lines2 = (key: string, all: readonly (readonly Vec[])[]): Element[] => [
  lines(all, 0.03, { key, stroke: HUE.cardRim }),
];

// ----- The viceroy -------------------------------------------------------------------------------------------

/** Of every hundred offered to captive blackbirds, how many were eaten whole (Ritland 1991). */
export const EATEN_WHOLE = [
  { key: "other", name: "other butterflies", n: 98 },
  { key: "queen", name: "queens, the monarch's kin", n: 65 },
  { key: "viceroyEaten", name: "viceroys", n: 40 },
] as const;
const VICEROY = {
  ...KIN.monarch.build,
  proportions: { girth: 1.4, abdomen: 0.72, wings: 1.5, legs: 0.9 },
} as const;
const VICEROY_BOX = [-1.46, -0.29, 1.26, 2.18] as const;
const viceroyFly = (key: string, at: Vec, wide: number): Element => {
  return stood(
    key,
    [
      ...kept("viceroy", Insect, VICEROY),
      lines([VICEROY_LINE], 0.04, { key: "crossLine", stroke: "#16110f" }),
    ],
    VICEROY_BOX,
    at,
    wide,
  );
};
/** The black line across a viceroy's hind wing, which a monarch lacks. */
const VICEROY_LINE: readonly Vec[] = [
  [-0.74, 0.52],
  [-0.9, 0.45],
  [-0.96, 0.37],
  [-0.92, 0.3],
];
/** Where the veins of a hind wing end, around its edge from its root. */
const WING_RIM: readonly Vec[] = [
  [0.1, 0.02],
  [0.55, 0.34],
  [1.05, 0.38],
  [1.42, 0.1],
  [1.5, -0.38],
  [1.28, -0.86],
  [0.86, -1.12],
  [0.42, -0.92],
  [0.14, -0.42],
];
/** One hind wing, spread, from above: a monarch's, or a viceroy's with its line. */
const hindWing = (
  key: string,
  at: Vec,
  size: number,
  crossed: boolean,
): Element => {
  const rim = WING_RIM.map(([x, y]): Vec => [x * size, y * size]);
  const inner = WING_RIM.map(([x, y]): Vec => [
    (0.3 + (x - 0.3) * 0.84) * size,
    (-0.14 + (y + 0.14) * 0.84) * size,
  ]);
  const root: Vec = [0.12 * size, -0.06 * size];
  const part = (u: number): Vec[] =>
    inner
      .slice(1, -1)
      .map(([x, y]): Vec => [lerp(root[0], x, u), lerp(root[1], y, u)]);
  const spots = [...rim.slice(1), rim[0]!].flatMap((b, i) => {
    const a = rim[i]!;
    const c = inner[i]!;
    const d = inner[(i + 1) % inner.length]!;
    return i <= 1 || i >= rim.length - 2
      ? []
      : [0.25, 0.75].map(
          (u) =>
            [
              (lerp(a[0], b[0], u) + lerp(c[0], d[0], u)) / 2,
              (lerp(a[1], b[1], u) + lerp(c[1], d[1], u)) / 2,
              0.03 * size,
            ] as const,
        );
  });
  return group({ key, at }, [
    soft([rim], "#1d1816", { key: "wingRim" }),
    soft([inner], "#e2791e", { key: "wingField" }),
    lines(
      part(1).map((q) => [root, q]),
      0.035 * size,
      { key: "wingVeins", stroke: "#1d1816" },
    ),
    dots(spots, "#f5f1e6", { key: "wingSpots" }),
    ...(crossed
      ? [
          strokes([part(0.7).slice(1, -1)], "#1d1816", 0.055 * size, {
            key: "wingCross",
          }),
        ]
      : []),
  ]);
};
const VICEROY_SAID = [
  "A monarch and a viceroy. The sign is a line across the viceroy's hind wing.",
  "Books long said the monarch tastes bad and the viceroy is a harmless copy.",
  "In 1991 two scientists tested it. Birds disliked viceroys as much as monarchs.",
  "So both are bad to eat, and they share a warning. How bad depends on the place.",
] as const;
function viceroy({ step: t }: MimicryBuild): Element[] {
  const story = (key: string, k: number, els: readonly Element[]): Element[] =>
    lit(key, k, els);
  return [
    ...titled(t, VICEROY_SAID, "The viceroy, corrected"),
    ...cards(),
    beast("monarchHere", "monarch", [-5.3, -0.55], 2.9),
    viceroyFly("viceroyHere", [-1.95, -0.55], 2.5),
    ...on("monarchName", ["monarch"], [-5.3, -1.05], "center", 0.3),
    ...on("viceroyName", ["viceroy"], [-1.95, -1.05], "center", 0.3),
    ...on(
      "sizeSaid",
      [
        "Both have bold orange and black wings.",
        "The viceroy is a little smaller.",
      ],
      [-7.05, -2.1],
      "left",
      0.27,
    ),
    ...story("tell", leaves(t, 1), [
      ...on("tellName", ["how to tell them apart"], [0.47, 2.5], "left", 0.3),
      ...on(
        "tellSaid",
        [
          "The viceroy has a black line that",
          "crosses the veins of its hind wing.",
          "The monarch has none.",
          "",
        ].filter((s) => s !== ""),
        [0.47, 1.8],
        "left",
        0.28,
      ),
      hindWing("monarchWing", [0.75, -0.55], 1.55, false),
      hindWing("viceroyWing", [4.2, -0.55], 1.55, true),
      ...on("monarchWingSaid", ["monarch"], [1.9, -2.75], "center", 0.27),
      ...on("viceroyWingSaid", ["viceroy"], [5.35, -2.75], "center", 0.27),
    ]),
    ...story("taught", during(t, 1, 2), [
      ...on("taughtName", ["what was taught"], [0.47, 2.5], "left", 0.3),
      ...on(
        "taughtSaid",
        [
          "Monarch: bad to eat. Its young eat",
          "milkweed, and keep the poison.",
          "Viceroy: good to eat, and safe only",
          "because it looks like a monarch.",
        ],
        [0.47, 1.8],
        "left",
        0.28,
      ),
      ...on(
        "askSaid",
        ["It was the textbook example of a", "harmless copy."],
        [0.47, -0.35],
        "left",
        0.28,
      ),
    ]),
    ...story("tasted", comes(t, 2), [
      ...on(
        "tastedName",
        ["eaten whole by blackbirds, of 100"],
        [0.47, 2.5],
        "left",
        0.3,
      ),
      ...EATEN_WHOLE.flatMap((e, i) => {
        const y = 1.75 - i * 0.92;
        return [
          ...on(`${e.key}Name`, [e.name], [0.47, y + 0.2], "left", 0.26),
          ...blocks(
            `${e.key}All`,
            [[0.47, y - 0.36, 5.97, y - 0.06]],
            HUE.spared,
          ),
          ...blocks(
            `${e.key}Bar`,
            [[0.47, y - 0.36, 0.47 + (5.5 * e.n) / 100, y - 0.06]],
            HUE.eaten,
          ),
          ...on(`${e.key}Said`, [`${e.n}`], [6.15, y - 0.21], "left", 0.27),
        ];
      }),
    ]),
    ...story("tastedHow", during(t, 2, 3), [
      ...on(
        "howSaid",
        [
          "Butterflies from Florida. Only bodies were",
          "offered, so taste alone was judged.",
        ],
        [0.47, -1.35],
        "left",
        0.27,
      ),
    ]),
    ...story("byPlace", comes(t, 3), [
      ...on(
        "placeSaid",
        [
          "In Florida, where queens are few,",
          "viceroys are worse to eat (2019).",
          "An idea in many textbooks was wrong,",
          "and a test put it right.",
        ],
        [0.47, -1.35],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- Small steps -------------------------------------------------------------------------------------------

/** Moths in the model of small steps, how many birds take each time, and how dark the bark is, 0 to 1. */
export const BROOD = 24;
export const TAKEN = 8;
export const BARK_SHADE = 0.72;
export const GENERATIONS = 20;
/** How far the young's shade can fall from their parent's. */
export const DIFFER = 0.06;
export interface Generation {
  readonly shades: readonly number[];
  /** Which of them birds take. */
  readonly taken: readonly number[];
}
/** The model: birds take the moths that stand out most, or any at all, and the rest have young like themselves. */
export function broods(byLooks: boolean): readonly Generation[] {
  const r = seeded(byLooks ? 41 : 97);
  const first = seeded(5);
  let shades = Array.from({ length: BROOD }, () => 0.08 + first() * 0.3);
  const out: Generation[] = [];
  for (let g = 0; g <= GENERATIONS; g++) {
    const order = shades.map((s, i) => ({
      i,
      by: byLooks ? Math.abs(s - BARK_SHADE) : r(),
    }));
    order.sort((a, b) => b.by - a.by || a.i - b.i);
    const taken = order.slice(0, TAKEN).map((o) => o.i);
    out.push({ shades, taken });
    const left = shades.filter((_, i) => !taken.includes(i));
    shades = Array.from({ length: BROOD }, () =>
      clamp(left[Math.floor(r() * left.length)]! + (r() - 0.5) * 2 * DIFFER),
    );
  }
  return out;
}
const BY_LOOKS = broods(true);
const BY_CHANCE = broods(false);
/** How far a generation is from the bark, on average. */
export const apartFrom = (g: Generation): number =>
  g.shades.reduce((a, s) => a + Math.abs(s - BARK_SHADE), 0) / BROOD;
/** The generations drawn at the steps. */
export const SHOWN_AT = [0, 5, 20, 20] as const;
const shadeOf = (s: number): string => mix("#efe6d2", "#4d463d", s);
const STEPS_SAID = [
  "A model. Pale moths on dark bark, each a little different. Birds take what they see first.",
  "Five generations on. Those left had young like themselves, so the moths are darker.",
  "Twenty generations on. No moth tried to change, but the moths now match.",
  "If birds took any moth at random, nothing would build up. The choosing does it.",
] as const;
function steps({ step: t }: MimicryBuild): Element[] {
  const at = grid(BROOD, 6, [-6.35, 1.85], 1.04, 1.2);
  const chart = { x0: 1.2, x1: 7.0, y0: -1.35, y1: 1.7 };
  const onChart = (g: number, v: number): Vec => [
    lerp(chart.x0, chart.x1, g / GENERATIONS),
    lerp(chart.y0, chart.y1, v / 0.6),
  ];
  const reached =
    t <= 1 ? 5 * eased(t) : t <= 2 ? 5 + 15 * eased(t - 1) : GENERATIONS;
  const line = (all: readonly Generation[], until: number): Vec[] =>
    all
      .map((g, i) => onChart(i, apartFrom(g)))
      .filter((_, i) => i <= until + 1e-9);
  return [
    ...titled(t, STEPS_SAID, "How it comes about: small steps"),
    ...cards(),
    ...blocks("barkPlain", [[-7.1, -2.45, -0.42, 2.65]], shadeOf(BARK_SHADE)),
    group({ key: "generation" }, [
      ...[0, 1, 2].flatMap((i) => {
        const k =
          i === 0 ? leaves(t, 1) : i === 1 ? during(t, 1, 2) : comes(t, 2);
        const g = BY_LOOKS[SHOWN_AT[i]!]!;
        return lit(`brood${i}`, k, [
          ...g.shades.map((s, j) =>
            facets([around(MOTH, at[j]!, 0.42)], shadeOf(s), {
              key: `brood${i}Moth${j}`,
            }),
          ),
          ...g.taken.map((j) =>
            path(P.circle(at[j]![0], at[j]![1] - 0.02, 0.5), {
              key: `brood${i}Ring${j}`,
              fill: null,
              stroke: "#f0679a",
              width: 0.05,
            }),
          ),
        ]);
      }),
    ]),
    ...on(
      "takenSaid",
      ["Ringed: the 8 that birds take next."],
      [-7.1, -2.86],
      "left",
      0.27,
    ),
    ...on(
      "gapName",
      ["how far the moths are from the bark"],
      [0.47, 2.5],
      "left",
      0.3,
    ),
    lines(
      [
        [
          [chart.x0, chart.y1 + 0.2],
          [chart.x0, chart.y0],
          [chart.x1, chart.y0],
        ],
      ],
      0.03,
      { key: "gapAxes", stroke: HUE.axis },
    ),
    ...on("farSaid", ["far"], [chart.x0 - 0.12, chart.y1], "right", 0.25),
    ...on(
      "noneSaid",
      ["none"],
      [chart.x0 - 0.12, chart.y0 + 0.02],
      "right",
      0.25,
    ),
    ...[0, 5, 10, 15, 20].flatMap((g) =>
      on(
        `gen${g}Said`,
        [`${g}`],
        [onChart(g, 0)[0], chart.y0 - 0.28],
        "center",
        0.25,
      ),
    ),
    ...on("genSaid", ["generations"], [4.1, chart.y0 - 0.66], "center", 0.25),
    ...(reached >= 1
      ? [
          lines([line(BY_LOOKS, reached)], 0.08, {
            key: "looksLine",
            stroke: HUE.eaten,
          }),
        ]
      : []),
    ...beads("looksDot", [line(BY_LOOKS, reached).at(-1)!], 0.13, HUE.eaten),
    ...lit("byChance", comes(t, 3), [
      lines([line(BY_CHANCE, GENERATIONS)], 0.06, {
        key: "chanceLine",
        stroke: HUE.axis,
      }),
      ...on("chanceName", ["taken at random"], [7.0, 1.6], "right", 0.26),
      ...on(
        "looksName",
        ["taken on sight"],
        [1.4, -0.8],
        "left",
        0.26,
        HUE.eaten,
      ),
    ]),
    ...on(
      "jaysSaid",
      t > 2.5
        ? [
            "With real blue jays hunting moths on a screen,",
            "the moths grew harder to find too (2002).",
          ]
        : ["Shades and numbers here are made up,", "to show how it works."],
      [0.47, -2.5],
      "left",
      0.25,
    ),
  ];
}

// ----- The peppered moth --------------------------------------------------------------------------------------

/** Majerus's moths, 2002 to 2007: how many of each form were out, and how many birds ate (Cook and others 2012). */
export const RELEASED = {
  pale: {
    out: [706, 731, 751, 763, 774, 797],
    eaten: [162, 204, 128, 166, 145, 158],
  },
  black: {
    out: [101, 82, 53, 58, 34, 14],
    eaten: [31, 24, 17, 18, 6, 4],
  },
} as const;
const summed = (all: readonly number[]): number =>
  all.reduce((a, b) => a + b, 0);
export const eatenOf = (form: "pale" | "black"): number =>
  Math.round((100 * summed(RELEASED[form].eaten)) / summed(RELEASED[form].out));
/** The black form's share of the moths caught nearby, 2001 to 2007, in a hundred. */
export const BLACK_SHARE = [12, 10, 6, 7, 4, 2, 1] as const;
const MOTH_SAID = [
  "Pale moths vanish on clean bark, and black ones on sooty bark. Birds eat what they see.",
  "From 1998 on, critics said the tests were poor. Some of what they said was fair.",
  "So Michael Majerus ran it again over six years, and met each point.",
  "Birds took more black moths on clean bark, and the black form kept falling.",
] as const;
/** A peppered moth, pale and speckled, or black: its marks are its own, in the colors of the bark it suits. */
const peppered = (
  key: string,
  at: Vec,
  size: number,
  black: boolean,
): Element => {
  const where = mothPath([0, 0], size);
  const color: Bark = black
    ? { base: "#3f3a35", dark: HUE.sootDark }
    : { base: "#cfcec0", dark: "#77716a", pale: "#e0dfd3" };
  return group({ key, at }, [
    path(where, { key: "wings", fill: color.base, stroke: null, ...BEHIND }),
    group(
      { key: "pepper", clip: where },
      furrows(
        black ? 61 : 67,
        [-1.2 * size, -0.75 * size, 1.2 * size, 0.6 * size],
        color,
        size * 0.5,
      ),
    ),
  ]);
};
const DOUBTS = [
  ["Moths were set out on trunks,", "where few were thought to rest."],
  ["Too many were set out at once,", "like food at a bird feeder."],
  ["Bats eat moths too, and they had", "been left out."],
] as const;
const ANSWERS = [
  ["Of 135 wild moths he found,", "48 were on trunks, 70 on branches."],
  ["He set out few, at dusk, and let", "them rest where they chose."],
  ["He tested bats. They took", "both forms alike."],
] as const;
function moth({ step: t }: MimicryBuild): Element[] {
  const trees = leaves(t, 1);
  const points = during(t, 1, 3);
  const made = (
    key: string,
    at: readonly (readonly string[])[],
    x: number,
    fill: string,
  ): Element[] =>
    at.flatMap((says, i) => [
      ...beads(`${key}Dot${i}`, [[x + 0.1, 1.55 - i * 1.5]], 0.1, fill),
      ...on(`${key}${i}Line`, says, [x + 0.4, 1.55 - i * 1.5], "left", 0.29),
    ]);
  return [
    ...titled(t, MOTH_SAID, "The peppered moth: found, doubted, found again"),
    ...cards(),
    ...lit("trees", trees, [
      bark("cleanTree", 13, [-7.1, -1.7, -0.42, 2.65], CRUSTED, 0.8),
      bark("sootyTree", 17, [0.42, -1.7, 7.1, 2.65], SOOTY, 0.8),
      peppered("paleOnClean", [-5.45, 0.55], 1.25, false),
      peppered("blackOnClean", [-2.1, 0.3], 1.25, true),
      peppered("paleOnSooty", [2.05, 0.3], 1.25, false),
      peppered("blackOnSooty", [5.4, 0.55], 1.25, true),
      ...on(
        "cleanSaid",
        ["Clean air, and lichen on the bark.", "The pale form is hard to see."],
        [-7.05, -2.15],
        "left",
        0.28,
      ),
      ...on(
        "sootSaid",
        ["Soot, and no lichen. In Manchester 98 of", "100 were black by 1895."],
        [0.47, -2.15],
        "left",
        0.28,
      ),
    ]),
    ...lit("doubts", points, [
      ...on("doubtName", ["what was doubted"], [-7.05, 2.5], "left", 0.32),
      ...made("doubt", DOUBTS, -7.05, HUE.eaten),
    ]),
    ...lit("tested", during(t, 1, 2), [
      ...on("testedName", ["what had been done"], [0.47, 2.5], "left", 0.32),
      bark("testTree", 19, [0.42, -0.9, 7.1, 2.05], CRUSTED, 0.7),
      peppered("testPale0", [1.55, 1.2], 0.72, false),
      peppered("testBlack0", [3.5, 0.9], 0.72, true),
      peppered("testPale1", [5.6, 1.3], 0.72, false),
      peppered("testBlack1", [2.1, -0.15], 0.72, true),
      peppered("testPale2", [4.25, -0.25], 0.72, false),
      peppered("testBlack2", [6.1, 0.05], 0.72, true),
      ...on(
        "testedSaid",
        [
          "In the 1950s Bernard Kettlewell set moths",
          "on trees, clean and sooty. On each, birds",
          "ate more of the form that stood out.",
        ],
        [0.47, -1.4],
        "left",
        0.27,
      ),
    ]),
    ...lit("answers", during(t, 2, 3), [
      ...on("answerName", ["what he did"], [0.47, 2.5], "left", 0.32),
      ...made("answer", ANSWERS, 0.47, HUE.found),
      ...on(
        "fairSaid",
        [
          "Cambridge, 2001 to 2007. He died in 2009,",
          "and others published it in 2012.",
        ],
        [0.47, -2.5],
        "left",
        0.26,
      ),
    ]),
    ...lit("counted", comes(t, 3), [
      ...on(
        "countName",
        ["eaten, of each 100 set out"],
        [-7.05, 2.5],
        "left",
        0.32,
      ),
      ...(["pale", "black"] as const).flatMap((form, i) => {
        const x = -7.05 + i * 3.45;
        const all = grid(100, 10, [x + 0.14, 1.15], 0.3, 0.3);
        const n = eatenOf(form);
        return [
          ...on(`${form}Name`, [`${form}: ${n}`], [x, 1.75], "left", 0.3),
          ...beads(`${form}Eaten`, all.slice(0, n), 0.11, HUE.eaten),
          ...beads(
            `${form}Left`,
            all.slice(n),
            0.11,
            form === "pale" ? "#c4c0b2" : "#4a453f",
          ),
        ];
      }),
      ...on(
        "outSaid",
        [
          "4,864 moths, the most ever in such a test.",
          "Nine kinds of bird were seen eating them.",
        ],
        [-7.05, -2.35],
        "left",
        0.27,
      ),
      ...on(
        "fallName",
        ["black, of 100 moths caught nearby"],
        [0.47, 2.5],
        "left",
        0.32,
      ),
      ...BLACK_SHARE.flatMap((n, i) => {
        const x = 0.75 + i * 0.93;
        return [
          ...blocks(
            `fall${i}`,
            [[x, -1.35, x + 0.6, -1.35 + n * 0.25]],
            "#4a453f",
          ),
          ...on(
            `fall${i}Said`,
            [`${n}`],
            [x + 0.3, -1.35 + n * 0.25 + 0.24],
            "center",
            0.26,
          ),
          ...on(
            `fall${i}Year`,
            [`${2001 + i}`],
            [x + 0.3, -1.65],
            "center",
            0.24,
          ),
        ];
      }),
      ...on(
        "oneStepSaid",
        [
          "The black form began as one change",
          "in the DNA, about 1819, not small steps.",
        ],
        [0.47, -2.35],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- Animals that change color ---------------------------------------------------------------------------------

const CHANGE_SAID = [
  "A cuttlefish over sand. Its skin holds millions of tiny sacs of color.",
  "Muscles pull the sacs open, and it matches. It can take a fifth of a second.",
  "A chameleon's boldest changes are mostly signals, to rivals and to mates.",
] as const;
const SAND = "#a8946f";
const SAND_DARK = "#8b7757";
const SAND_PALE = "#c9b78f";
const cuttle = (key: string, k: number): Element[] => {
  const kin: Kin = KIN.cuttlefish;
  return kept(`cuttle ${key}`, kin.from, {
    ...kin.build,
    camo: SAND,
    camouflage: k,
    ...(k === 0
      ? { color: "#6e4636" }
      : { color: SAND, belly: SAND, dark: SAND_DARK, accent: SAND_PALE }),
  });
};
const sand = (): Element[] => {
  const r = seeded(77);
  const spots = (
    n: number,
    big: number,
  ): (readonly [number, number, number])[] =>
    Array.from(
      { length: n },
      () =>
        [
          -7.1 + r() * 14.2,
          -2.45 + r() * 5.1,
          big * (0.5 + r() * 0.5),
        ] as const,
    );
  return [
    ...blocks("sandGround", [[-7.1, -2.45, 7.1, 2.65]], SAND),
    dots(spots(90, 0.1), SAND_DARK, { key: "sandDark", ...BEHIND }),
    dots(spots(70, 0.12), SAND_PALE, { key: "sandPale", ...BEHIND }),
  ];
};
const SHOWING = {
  ...KIN.chameleon.build,
  mood: "threatening",
} as const;
function change({ step: t }: MimicryBuild): Element[] {
  const wet = leaves(t, 2);
  const k = eased(t);
  const box = KIN.cuttlefish.box;
  return [
    ...titled(t, CHANGE_SAID, "Animals that change color"),
    ...swapped(t, 2, [paper("card", PAGE)], cards()),
    ...lit("sea", wet, [
      group({ key: "sandBed", clip: [-7.1, -2.45, 7.1, 2.65] }, sand()),
      ...lit("cuttleCalm", 1 - k, [
        stood("calm", cuttle("calm", 0), box, [0, -1.15], 9),
      ]),
      ...lit("cuttleMatched", k, [
        stood("matched", cuttle("matched", 1), box, [0, -1.15], 9),
      ]),
      ...on(
        "blindSaid",
        [
          "It can't see color itself. How it matches so well isn't fully known.",
        ],
        [-7.1, -2.86],
        "left",
        0.27,
      ),
    ]),
    ...lit("lizards", comes(t, 2), [
      beast("calmLizard", "chameleon", [-3.76, -0.65], 5.2),
      stood(
        "showyLizard",
        kept("showing", KIN.chameleon.from, SHOWING),
        KIN.chameleon.box,
        [3.76, -0.65],
        5.2,
        true,
      ),
      ...on("calmName", ["calm"], [-7.05, 2.5], "left", 0.3),
      ...on("showyName", ["facing a rival"], [0.47, 2.5], "left", 0.3),
      ...on(
        "calmSaid",
        ["Its everyday green suits the leaves", "it lives among."],
        [-7.05, -1.7],
        "left",
        0.27,
      ),
      ...on(
        "showySaid",
        [
          "In 17 contests, the male whose head",
          "grew brighter was more likely to win.",
          "It turns bolder, not harder to see.",
        ],
        [0.47, -1.7],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- Mimicry to hunt --------------------------------------------------------------------------------------------

const MANTIS = {
  ...KIN.mantis.build,
  color: "#f3cfde",
  head: "#f6dbe6",
  thorax: "#f3cfde",
  abdomenColor: "#f9e6ee",
  legs: "#efbfd3",
  wing: "#fbeff4",
  underside: "#ffffff",
  veins: "#e3a9c1",
  eye: "#b9748f",
  legSpots: "#e3a9c1",
} as const;
const MANTIS_BOX = [-1.49, -0.27, 0.75, 0.64] as const;
/** The broad lobes on the mantis's legs, like petals: where each is, and how it turns. */
const lobes = (
  key: string,
  fill: string,
  at: readonly (readonly [x: number, y: number, turn: number])[],
): Element =>
  soft(
    at.map(([x, y, turn]): Vec[] =>
      [
        [-0.24, 0],
        [-0.12, 0.1],
        [0.08, 0.12],
        [0.22, 0.03],
        [0.1, -0.11],
        [-0.1, -0.1],
      ].map(([a, b]): Vec => along([x, y], turn, a!, b)),
    ),
    fill,
    { key },
  );
/** An orchid's flower: three narrow parts, two broad ones, and a lip. */
const blossom = (
  key: string,
  [x, y]: Vec,
  s: number,
  turn: number,
): Element => {
  const petal = (a: number, long: number, wide: number): Vec[] =>
    [
      [0.05, 0],
      [0.35, wide * 0.8],
      [0.75, wide],
      [1, wide * 0.3],
      [1, -wide * 0.3],
      [0.75, -wide],
      [0.35, -wide * 0.8],
    ].map(([u, v]): Vec => {
      const [c, d] = [libm.cos((a + turn) * DEG), libm.sin((a + turn) * DEG)];
      return [
        x + s * (c * u! * long - d * v!),
        y + s * (d * u! * long + c * v!),
      ];
    });
  return group({ key }, [
    soft(
      [90, 215, 325].map((a) => petal(a, 1, 0.24)),
      "#f4d3e0",
      {
        key: "sepals",
        ...BEHIND,
      },
    ),
    soft(
      [20, 160].map((a) => petal(a, 1, 0.42)),
      "#fae3ec",
      {
        key: "petals",
        ...BEHIND,
      },
    ),
    soft([petal(270, 0.45, 0.2)], "#d9719b", { key: "lip" }),
  ]);
};
const HUNT_SAID = [
  "Looking like something else can also bring a meal to you.",
] as const;
function hunt({ step: t }: MimicryBuild): Element[] {
  return [
    ...titled(t, HUNT_SAID, "Mimicry to hunt"),
    ...cards(),
    ...blocks("leafShade", [[-7.1, -1.35, -0.42, 2.65]], "#5d7a4e"),
    strokes(
      [
        [
          [-7.1, -0.9],
          [-5, -0.35],
          [-2.6, -0.2],
          [-0.42, 0.45],
        ],
      ],
      "#7f9a5a",
      0.12,
      { key: "stem" },
    ),
    blossom("bloom0", [-6.05, 1.35], 0.95, 10),
    blossom("bloom1", [-1.5, 1.7], 0.85, -15),
    blossom("bloom2", [-1.35, -0.55], 0.7, 30),
    group({ key: "mantis" }, [
      stood(
        "mantisBody",
        [
          lobes("farLobes", "#f1cbda", [
            [-0.47, 0.43, 42],
            [-0.08, 0.35, -38],
          ]),
          ...kept("mantis", Insect, MANTIS),
          lobes("nearLobes", "#fbe3ec", [
            [-0.58, 0.02, 36],
            [0.0, -0.02, -42],
          ]),
        ],
        MANTIS_BOX,
        [-3.75, 0.0],
        3.5,
      ),
    ]),
    beast("visitor", "bumblebee", [-1.25, 0.55], 0.75, true),
    ...on(
      "mantisName",
      ["orchid mantis, Malaysia"],
      [-7.05, -1.72],
      "left",
      0.3,
    ),
    ...on(
      "mantisSaid",
      [
        "To a bee its color is a flower's. Out in",
        "the open, it drew more insects than real",
        "flowers did, and it ate some of them.",
      ],
      [-7.05, -2.15],
      "left",
      0.26,
    ),
    ...blocks("deepSea", [[0.42, -1.35, 7.1, 2.65]], "#0f2233"),
    beast("angler", "anglerfish", [3.5, -0.9], 4.4),
    ...on(
      "anglerName",
      ["anglerfish, in the deep sea"],
      [0.47, -1.72],
      "left",
      0.3,
    ),
    ...on(
      "anglerSaid",
      [
        "A light on a stalk, where a small animal",
        "might look for food. It is seldom seen",
        "hunting, so this is less well known.",
      ],
      [0.47, -2.15],
      "left",
      0.26,
    ),
  ];
}

// ----- Putting it together -----------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<MimicryView, (b: MimicryBuild) => readonly Element[]>
> = {
  hide,
  shade,
  stick,
  eyes,
  warn,
  copies,
  few,
  rhyme,
  viceroy,
  steps,
  moth,
  change,
  hunt,
};
const SOLID = [
  "cardsIn",
  "card",
  "leftCard",
  "rightCard",
  "wideCard",
  "slimCard",
];
const INKED = ["paper"];
export const drawMimicry = (b: MimicryBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const MIMICRY_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function mimicryAnchors(b: MimicryBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const until = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t < n - 0.82 ? all : {};
  switch (b.shows) {
    case "hide":
      return {
        moth: HIDDEN.at,
        trunk: [-5, 0.5],
        ...from(3, { found: [HIDDEN.at[0], HIDDEN.at[1] + 0.6 * HIDDEN.size] }),
      };
    case "shade":
      return {
        grub: [-2.4, GRUB.y],
        sunlight: [-2.4, 1.9],
        paint: [3.72, 0.15],
        light: [5.12, 0.15],
        seen: [6.52, 0.15],
      };
    case "stick": {
      const [at, turn, long] = TWIGS[LOOPER]!;
      return {
        looper: along(at, turn, long / 2),
        twigs: along(TWIGS[3]![0], TWIGS[3]![1], 1),
        dragon: [3.9, 0.3],
      };
    }
    case "eyes":
      return {
        prowler: [-2.2, -0.6],
        tigerSwatch: [4.07, -0.5],
        grassSwatch: [5.82, -0.5],
      };
    case "warn":
      return {
        ...until(1, { bold: [-4.95, 1.2] }),
        ...from(1, { lesson: [-5.7, -0.2] }),
      };
    case "copies":
      return {
        ...until(1, { model: [-4.9, 0.55], mimic: [2.5, 0.6] }),
        ...from(1, { apartWarnings: [-5.9, 1.2], sharedWarning: [1.6, 1.2] }),
      };
    case "few": {
      return {
        ...until(3, { modelSaid: [3.4, 1.49] }),
        ...from(3, { clay: [-6.9, 1.75] }),
      };
    }
    case "rhyme":
      return {
        coralSnake: [-5.2, 2.15],
        kingSnake: [-5.2, 0.95],
        ...from(1, { rhymeFails: [-5.2, -0.45] }),
      };
    case "viceroy":
      return {
        monarchHere: [-5.9, 0.9],
        viceroyHere: [-2.5, 0.7],
        ...from(2, { tasted: [1, 1.54] }),
      };
    case "steps":
      return {
        generation: grid(BROOD, 6, [-6.35, 1.85], 1.04, 1.2)[8]!,
        ...(t > 0.3
          ? {
              looksLine: [
                1.2,
                lerp(-1.35, 1.7, apartFrom(BY_LOOKS[0]!) / 0.6),
              ] as Vec,
            }
          : {}),
        ...from(3, {
          byChance: [
            7.0,
            lerp(-1.35, 1.7, apartFrom(BY_CHANCE[GENERATIONS]!) / 0.6),
          ],
        }),
      };
    case "moth":
      return {
        ...until(1, { trees: [-5.45, 0.55] }),
        ...(t > 0.3 && t < 2.18 ? { doubts: [-6.95, 1.55] as Vec } : {}),
        ...(t > 1.3 && t < 2.18 ? { answers: [0.57, 1.55] as Vec } : {}),
        ...from(3, { counted: [-6.91, 1.15] }),
      };
    case "change":
      return {
        ...until(2, { sea: [0, -0.6] }),
        ...from(2, { lizards: [-3.8, 0.4] }),
      };
    default:
      return { mantis: [-3.6, 0.6], angler: [3.2, 0.3] };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const SHOWN: Readonly<Record<string, string>> = {
  moth: WITH("hide"),
  trunk: WITH("hide"),
  found: `${WITH("hide")} at step 3`,
  grub: WITH("shade"),
  sunlight: WITH("shade"),
  paint: WITH("shade"),
  light: WITH("shade"),
  seen: WITH("shade"),
  looper: WITH("stick"),
  twigs: WITH("stick"),
  dragon: WITH("stick"),
  prowler: WITH("eyes"),
  tigerSwatch: WITH("eyes"),
  grassSwatch: WITH("eyes"),
  bold: `${WITH("warn")} at step 0`,
  lesson: `${WITH("warn")} at step 1`,
  model: `${WITH("copies")} at step 0`,
  mimic: `${WITH("copies")} at step 0`,
  apartWarnings: `${WITH("copies")} at step 1`,
  sharedWarning: `${WITH("copies")} at step 1`,
  modelSaid: `${WITH("few")} at step 0`,
  clay: `${WITH("few")} at step 3`,
  coralSnake: WITH("rhyme"),
  kingSnake: WITH("rhyme"),
  rhymeFails: `${WITH("rhyme")} at step 1`,
  monarchHere: WITH("viceroy"),
  viceroyHere: WITH("viceroy"),
  tasted: `${WITH("viceroy")} from step 2`,
  generation: WITH("steps"),
  looksLine: `${WITH("steps")} from step 1`,
  byChance: `${WITH("steps")} at step 3`,
  trees: `${WITH("moth")} at step 0`,
  doubts: `${WITH("moth")} at step 1`,
  answers: `${WITH("moth")} at step 2`,
  counted: `${WITH("moth")} at step 3`,
  sea: `${WITH("change")} at step 0`,
  lizards: `${WITH("change")} at step 2`,
  mantis: WITH("hunt"),
  angler: WITH("hunt"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "hide" a moth vanishes on bark; "shade" a dark back and a pale belly flatten a round body; "stick" a caterpillar as a twig, and a fish as weed; "eyes" one tiger as a person, a deer and a bird see it; "warn" bold colors, and how a bird learns them; "copies" a harmless copy, and a shared warning; "few" why copies must be few, as a model, then a field test; "rhyme" the coral snake rhyme, and where it fails; "viceroy" the viceroy and the monarch, as science corrected it; "steps" how small steps add up, as a model; "moth" the peppered moth, doubted and tested again; "change" a cuttlefish matches sand, and a chameleon shows off; "hunt" a mantis like a flower, and an anglerfish. */
  shows: z.enum(MIMICRY_VIEWS).default("hide"),
  /** "hide": 0 pale, 1 the bark's color, 2 its outline broken, 3 found again. "shade": 0 one color, 1 a dark back, 2 upside down. "stick": 0 hidden, 1 found. "eyes": 0 a person, 1 a deer, 2 a bird. "warn": 0 who warns, 1 a bird learns. "copies": 0 a harmless copy, 1 two that share. "few": 0 to 2 more and more copies, 3 clay snakes. "rhyme": 0 the rhyme, 1 where it fails. "viceroy": 0 the two, 1 what was taught, 2 what birds ate, 3 by place. "steps": 0 the first, 1 five generations on, 2 twenty, 3 beside chance. "moth": 0 found, 1 doubted, 2 answered, 3 counted. "change": 0 plain, 1 matched, 2 a chameleon. "hunt" has one. Between, one turns into the next. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MimicryBuild {
  const last = LAST[p.shows];
  const step = p.step ?? last;
  if (step < 0 || step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Mimicry = component({
  describe:
    "Camouflage and mimicry: how animals hide, who sees them, warning colors and how birds learn them, harmless copies, the viceroy, the peppered moth, and animals that change color.",
  props,
  presets: "asset",
  render: (p: Props) => drawMimicry(buildOf(p)),
  anchors: (p: Props) => mimicryAnchors(buildOf(p)),
  bounds: () => MIMICRY_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMimicry(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(SHOWN).filter(([k]) => !here.has(k)),
    );
  },
});
