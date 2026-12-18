/**
 * A ruminant's four stomachs: what Quadruped's `section` draws inside a
 * cow whose right flank is laid open, where `digest` carries a mouthful
 * of feed, and the lining `organ` draws up close (notebooks/assets.md,
 * "A cow's four stomachs").
 *
 * It is seen from the right, the only side that shows all four. The
 * rumen fills the left of the body from the diaphragm to the hips, so it
 * lies behind; the reticulum is foremost, on the floor over the end of
 * the breastbone; the omasum, round, lies to the right of them, and the
 * abomasum along the floor below it.
 *
 * Each is drawn by its volume. They are taken as ellipsoids whose
 * volumes stand as 62.4 to 10 to 15 to 12.6, so the round ones look
 * larger beside the rumen than those numbers sound.
 *
 * A mouthful goes down to the rumen and is stirred round it, comes up as
 * cud and is chewed again, goes down once more, and then on through the
 * reticulum, the omasum's leaves and the abomasum to the gut. Every
 * stage is a share of `digest`, and the line it has taken is drawn
 * behind it.
 */

import type { Element } from "./draw.ts";
import { circle, group, line, mix, path, polygon } from "./draw.ts";
import { bend, flat, oval, smooth, stroke, tube } from "./fish-cut.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The four, in the order feed first goes through them. */
export const STOMACHS = ["rumen", "reticulum", "omasum", "abomasum"] as const;

export type Stomach = (typeof STOMACHS)[number];

/** Their shares of the four's volume, in hundredths, an ox's measured. */
export const VOLUMES: Readonly<Record<Stomach, number>> = {
  rumen: 62.4,
  reticulum: 10,
  omasum: 15,
  abomasum: 12.6,
};

/** The body they lie in, as Quadruped solves it, its head to the right. */
export interface StomachFrame {
  /** A point of the trunk, in half depths from its middle. */
  readonly at: (x: number, y: number) => Vec;
  /** The trunk's half depth. */
  readonly D: number;
  /** The trunk's outline. */
  readonly trunk: readonly Vec[];
  /** The neck's middle line, from the chest to the back of the skull. */
  readonly neck: readonly Vec[];
  /** Where feed is taken in, where it is chewed, and the throat. */
  readonly lips: Vec;
  readonly molars: Vec;
  readonly throat: Vec;
}

/** The tissues' own colors, kept in both themes as the body's are. */
export const STOMACH_COLORS = {
  cavity: "#f3ded3",
  rim: "#c98f80",
  rumen: "#a8705a",
  gas: "#f1e6cf",
  mat: "#a9a04e",
  fluid: "#7f7d3a",
  straw: "#d8ca77",
  reticulum: "#d9a052",
  comb: "#a36c28",
  omasum: "#b583a0",
  leaf: "#f0d9e4",
  abomasum: "#cf6258",
  fold: "#f0a79a",
  juice: "#e9c98f",
  gullet: "#cc8d7e",
  gut: "#dba488",
} as const;
const C = STOMACH_COLORS;

/** Feed as it is eaten, as cud, and as it leaves the stomachs. */
const FRESH = "#5f9a3c";
const CUD = "#97862f";
const SPENT = "#7a5526";

// ----- Where each lies ------------------------------------------------------

interface Ellipsoid {
  readonly c: Vec;
  readonly a: number;
  readonly b: number;
  readonly deg: number;
}

/** The rumen's half length, depth and width, in the trunk's half depths. */
const RUMEN = { c: [-0.34, 0.02] as Vec, a: 1.26, b: 0.85, w: 0.5 };

/** How large an ellipsoid of a stomach's volume is, `long` times as long as deep. */
function sized(which: Stomach, long: number): { a: number; b: number } {
  const v =
    (RUMEN.a * RUMEN.b * RUMEN.w * VOLUMES[which]) / VOLUMES.rumen / long;
  const b = libm.cbrt(v);
  return { a: long * b, b };
}

const LIES: Readonly<Record<Stomach, Ellipsoid>> = {
  rumen: { c: RUMEN.c, a: RUMEN.a, b: RUMEN.b, deg: 0 },
  reticulum: { c: [0.92, -0.32], ...sized("reticulum", 1.15), deg: 80 },
  omasum: { c: [0.2, 0.07], ...sized("omasum", 1), deg: 0 },
  abomasum: { c: [0.02, -0.64], ...sized("abomasum", 2.5), deg: 5 },
};

const outline = (f: StomachFrame, which: Stomach, k = 1): Vec[] => {
  const { c, a, b, deg } = LIES[which];
  return oval(c, a * k, b * k, deg, 28).map(([x, y]) => f.at(x, y));
};

// ----- The way feed takes ---------------------------------------------------

/**
 * Where `digest` rests, on whole numbers: 0 nothing eaten, 1 in the
 * rumen, 2 the cud in the mouth being chewed, 3 down again into the
 * reticulum, 4 among the omasum's leaves, 5 in the abomasum, 6 into the
 * gut. Between them, where one stage of the way gives on to the next.
 */
export const DIGEST = {
  swallowed: 0.6,
  soaking: 1,
  stirred: 1.35,
  risen: 1.6,
  chewing: 2,
  chewed: 2.4,
  down: 3,
  leaves: 4,
  acid: 5,
  gut: 6,
} as const;

/** Odd, so the jaw is down at 2, and half of them fall on either side. */
const CHEWS = 9;

/** How far the jaw is dropped as it chews the cud, 0 to 1. */
export function chewing(digest: number): number {
  const { risen, chewed } = DIGEST;
  const t = (digest - risen) / (chewed - risen);
  return t <= 0 || t >= 1 ? 0 : (1 - libm.cos(2 * Math.PI * CHEWS * t)) / 2;
}

/** How far the reticulum is drawn in, as it sends the cud up, 0 to 1. */
function squeeze(digest: number): number {
  const t = (digest - DIGEST.stirred + 0.2) / 0.4;
  return t <= 0 || t >= 1 ? 0 : libm.sin(Math.PI * t);
}

const CARDIA: Vec = [0.86, 0.14];
const ORIFICE: Vec = [0.7, -0.16];
const PYLORUS: Vec = [-0.84, -0.42];

/** The stages of the way, each drawn as a line of its own. */
type Stage =
  | "feedPath"
  | "rumenPath"
  | "stirPath"
  | "cudPath"
  | "chewPath"
  | "againPath"
  | "leavesPath"
  | "acidPath"
  | "gutPath";

interface Leg {
  readonly key: Stage;
  readonly to: number;
  readonly pts: readonly Vec[];
  readonly color: string;
}

/** A stage, and the points of it that have been passed. */
type Taken = Leg & { readonly done: readonly Vec[] };

/** A line shifted sideways, so the ways down, up and down again lie side by side. */
function aside(pts: readonly Vec[], d: number): Vec[] {
  const sides = tube(pts, () => Math.abs(d));
  return d > 0
    ? sides.slice(0, pts.length)
    : sides.slice(pts.length).toReversed();
}

/** The gullet's line, from the throat to where it opens over the two. */
function gulletOf(f: StomachFrame): Vec[] {
  const on = (t: number): Vec => f.neck[Math.round(t * (f.neck.length - 1))]!;
  return densely([
    f.throat,
    on(0.74),
    on(0.5),
    f.at(1.14, 0.32),
    f.at(...CARDIA),
  ]);
}

/** How many steps `densely` takes from each point to the next. */
const STEPS = 10;

/** A smooth line through points, in even small steps. */
function densely(pts: readonly Vec[], n = STEPS): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push(
        [0, 1].map((d) => {
          const [a, b, c, e] = [p0[d]!, p1[d]!, p2[d]!, p3[d]!];
          return (
            b +
            0.5 *
              t *
              (c -
                a +
                t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a)))
          );
        }) as unknown as Vec,
      );
    }
  }
  out.push(pts.at(-1)!);
  return out;
}

/** The whole way, a stage at a time, each starting where the last one ends. */
function wayOf(f: StomachFrame): Leg[] {
  const gullet = gulletOf(f);
  const lane = 0.062 * f.D;
  const at = (pts: readonly Vec[]): Vec[] => pts.map(([x, y]) => f.at(x, y));
  // Round and round the rumen, through the mat and the fluid under it,
  // and forward over the fold into the reticulum.
  const round = at([
    [0.4, 0.34],
    [-0.35, 0.4],
    [-0.85, 0.42],
    [-1.28, 0.14],
    [-1.2, -0.16],
    [-0.8, -0.14],
    [-0.46, 0.04],
    [-0.52, 0.28],
    [-0.94, 0.26],
    [-1.06, 0.02],
    [-0.62, -0.2],
    [0.1, -0.36],
    [0.62, -0.36],
    [0.9, -0.36],
  ]);
  const down = [f.lips, f.molars, ...aside(gullet, lane)];
  const up = [...gullet.toReversed(), f.molars];
  const again = [f.molars, ...aside(gullet, -lane)];
  const well: Vec = f.at(0.92, -0.4);
  const onward = densely([
    well,
    ...at([
      ORIFICE,
      [0.44, 0.06],
      [0.18, 0.2],
      [0.02, -0.02],
      [0.2, -0.36],
      [0.24, -0.58],
      [-0.2, -0.66],
      [-0.62, -0.62],
      PYLORUS,
      [-0.94, -0.28],
      [-0.84, -0.12],
    ]),
  ]);
  // Where the mouthful rests on each of the two, by the points above.
  const stir = densely([down.at(-1)!, ...round]);
  const mat = 8 * STEPS;
  const [leaf, acid] = [4 * STEPS, 7 * STEPS];
  const D = DIGEST;
  return [
    { key: "feedPath", to: D.swallowed, pts: down, color: FRESH },
    {
      key: "rumenPath",
      to: D.soaking,
      pts: stir.slice(0, mat + 1),
      color: FRESH,
    },
    { key: "stirPath", to: D.stirred, pts: stir.slice(mat), color: FRESH },
    {
      key: "cudPath",
      to: D.risen,
      pts: [round.at(-1)!, f.at(0.88, -0.1), ...up],
      color: CUD,
    },
    { key: "chewPath", to: D.chewed, pts: [f.molars, f.molars], color: CUD },
    {
      key: "againPath",
      to: D.down,
      pts: [...again, f.at(0.94, -0.05), well],
      color: SPENT,
    },
    // By the reticulum's groove to the omasum, between its leaves, and
    // along the abomasum to the gut.
    {
      key: "leavesPath",
      to: D.leaves,
      pts: onward.slice(0, leaf + 1),
      color: SPENT,
    },
    {
      key: "acidPath",
      to: D.acid,
      pts: onward.slice(leaf, acid + 1),
      color: SPENT,
    },
    { key: "gutPath", to: D.gut, pts: onward.slice(acid), color: SPENT },
  ];
}

/** A line's points up to a share of its length, and where that is. */
function upTo(pts: readonly Vec[], share: number): Vec[] {
  const lens = pts
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
  let left = lens.reduce((a, b) => a + b, 0) * clamp(share);
  const out: Vec[] = [pts[0]!];
  for (const [i, len] of lens.entries()) {
    const [a, z] = [pts[i]!, pts[i + 1]!];
    if (left <= len) {
      const t = len === 0 ? 1 : left / len;
      out.push([lerp(a[0], z[0], t), lerp(a[1], z[1], t)]);
      break;
    }
    out.push(z);
    left -= len;
  }
  return out;
}

/** The way taken so far, one line a stage, and where the mouthful is. */
function taken(f: StomachFrame, digest: number): { lines: Taken[]; at: Vec } {
  let from = 0;
  const lines: Taken[] = [];
  let at = f.lips;
  for (const leg of wayOf(f)) {
    if (digest <= from) {
      break;
    }
    const done = upTo(leg.pts, (digest - from) / (leg.to - from));
    at = done.at(-1)!;
    lines.push({ ...leg, done });
    from = leg.to;
  }
  return { lines, at };
}

/** Offsets and turns of a mouthful's pieces, fixed, so it keeps its shape as it goes. */
const PIECES = Array.from({ length: 11 }, (_, i) => {
  const a = 2.4 * i;
  const r = Math.sqrt((i + 0.5) / 11);
  return { x: r * libm.cos(a), y: r * libm.sin(a), turn: (i * 67) % 180 };
});

/** The mouthful: long blades as eaten, short and wet once chewed, then fine. */
function mouthful(f: StomachFrame, digest: number, at: Vec): Element {
  const { swallowed, soaking, stirred, risen, chewed } = DIGEST;
  const cud = digest > stirred && digest < DIGEST.down;
  const t = clamp((digest - risen) / (chewed - risen));
  const late = clamp((digest - DIGEST.leaves) / (DIGEST.acid - DIGEST.leaves));
  const soaked = clamp((digest - swallowed) / (soaking - swallowed));
  const L = f.D * lerp(lerp(lerp(0.13, 0.1, soaked), 0.045, t), 0.018, late);
  const r = f.D * lerp(0.075, 0.085, late);
  const color = mix(mix(FRESH, CUD, soaked), SPENT, 0.7 * t + 0.3 * late);
  const grow = clamp(digest / 0.1);
  return group({ key: cud ? "cud" : "feed", at, scale: grow }, [
    circle(1.25 * r, {
      key: "wet",
      fill: mix(color, "#fff8dc", 0.62),
      stroke: null,
    }),
    ...PIECES.map((p, i) => {
      const a = (p.turn * Math.PI) / 180;
      const d: Vec = [(L / 2) * libm.cos(a), (L / 2) * libm.sin(a)];
      const c: Vec = [0.85 * r * p.x, 0.85 * r * p.y];
      return line([c[0] - d[0], c[1] - d[1]], [c[0] + d[0], c[1] + d[1]], {
        key: `p${i}`,
        color: mix(color, i % 2 === 0 ? "#20260c" : "#f3f0b0", 0.18),
        width: 0,
        pen: 0.036 * f.D,
        cap: "round",
      });
    }),
  ]);
}

// ----- The four, laid open --------------------------------------------------

/** Points of a horizontal band across an ellipse, between two heights. */
function layer(
  f: StomachFrame,
  e: Ellipsoid,
  k: number,
  y0: number,
  y1: number,
  wave: number,
): Vec[] {
  const half = (y: number): number =>
    e.a * k * Math.sqrt(Math.max(0, 1 - y * y));
  const n = 14;
  const out: Vec[] = [];
  const edge = (y: number, dir: 1 | -1): void => {
    const w = half(y);
    for (let i = 0; i <= n; i++) {
      const x = dir * lerp(-w, w, i / n);
      out.push(
        f.at(
          e.c[0] + x,
          e.c[1] +
            y * e.b * k +
            (Math.abs(y) < 0.95 ? wave * libm.sin(5 * x) : 0),
        ),
      );
    }
  };
  edge(y0, 1);
  for (let i = 1; i < 10; i++) {
    const y = lerp(y0, y1, i / 10);
    out.push(f.at(e.c[0] + half(y), e.c[1] + y * e.b * k));
  }
  edge(y1, -1);
  for (let i = 9; i > 0; i--) {
    const y = lerp(y0, y1, i / 10);
    out.push(f.at(e.c[0] - half(y), e.c[1] + y * e.b * k));
  }
  return out;
}

function rumenOf(f: StomachFrame): Element {
  const e = LIES.rumen;
  const k = 0.93;
  const inner = P.smooth(outline(f, "rumen", k), true);
  // Stalks floating in the mat, and the fingers of the lining all round.
  const straws = Array.from({ length: 34 }, (_, i) => {
    const x = lerp(-0.9, 0.8, (i * 0.618) % 1);
    const y = lerp(-0.02, 0.5, (i * 0.37) % 1);
    const a = (((i * 53) % 70) - 35) * (Math.PI / 180);
    const c = f.at(e.c[0] + x * e.a * 0.93, e.c[1] + y * e.b);
    const h = 0.07 * f.D;
    return [
      [c[0] - h * libm.cos(a), c[1] - h * libm.sin(a)],
      [c[0] + h * libm.cos(a), c[1] + h * libm.sin(a)],
    ] as Vec[];
  });
  const fingers = Array.from({ length: 96 }, (_, i) => {
    const a = (2 * Math.PI * i) / 96;
    const p = (s: number): Vec =>
      f.at(e.c[0] + e.a * s * libm.cos(a), e.c[1] + e.b * s * libm.sin(a));
    return [p(k + 0.01), p(k - 0.05)];
  });
  const pen = 0.022 * f.D;
  return group({ key: "rumen" }, [
    smooth("wall", outline(f, "rumen"), C.rumen),
    group({ key: "contents", clip: inner }, [
      flat("gas", layer(f, e, k, 0.52, 1, 0), C.gas),
      flat("mat", layer(f, e, k, -0.08, 0.54, 0.012), C.mat),
      flat("fluid", layer(f, e, k, -1, -0.06, 0.012), C.fluid),
      path(
        straws.flatMap((s) => P.polyline(s)),
        {
          key: "straws",
          color: C.straw,
          width: 0,
          pen,
          cap: "round",
        },
      ),
    ]),
    path(
      fingers.flatMap((s) => P.polyline(s)),
      {
        key: "papillae",
        color: C.rumen,
        width: 0,
        pen: 1.3 * pen,
        cap: "round",
      },
    ),
  ]);
}

/** Centers of a honeycomb's cells of side `s` that cover a box of half sides `w`, `h`. */
function combCells(s: number, w: number, h: number): Vec[] {
  const out: Vec[] = [];
  const dx = Math.sqrt(3) * s;
  const rows = Math.ceil(h / (1.5 * s)) + 1;
  const cols = Math.ceil(w / dx) + 1;
  for (let r = -rows; r <= rows; r++) {
    for (let c = -cols; c <= cols; c++) {
      out.push([(c + (Math.abs(r) % 2) / 2) * dx, 1.5 * s * r]);
    }
  }
  return out;
}

const hexagon = (c: Vec, s: number): Vec[] =>
  Array.from({ length: 6 }, (_, i) => {
    const a = ((60 * i + 30) * Math.PI) / 180;
    return [c[0] + s * libm.cos(a), c[1] + s * libm.sin(a)] as Vec;
  });

function reticulumOf(f: StomachFrame, drawn: number): Element {
  const e = LIES.reticulum;
  const k = 1 - 0.14 * drawn;
  const s = 0.085 * k;
  return group({ key: "reticulum" }, [
    smooth("wall", outline(f, "reticulum", k), C.comb),
    group(
      {
        key: "honeycomb",
        clip: P.smooth(outline(f, "reticulum", 0.9 * k), true),
      },
      [
        smooth(
          "ridges",
          outline(f, "reticulum", 0.95 * k),
          mix(C.comb, C.reticulum, 0.35),
        ),
        path(
          combCells(s, 0.55, 0.55).flatMap((c) =>
            P.polyline(
              hexagon([c[0] + e.c[0], c[1] + e.c[1]], 0.84 * s).map(([x, y]) =>
                f.at(x, y),
              ),
              true,
            ),
          ),
          { key: "cells", fill: C.reticulum, stroke: null },
        ),
      ],
    ),
  ]);
}

/** The omasum cut open: leaves from its outer curve, long between short. */
function omasumOf(f: StomachFrame): Element {
  const e = LIES.omasum;
  const n = 22;
  const leaves = Array.from({ length: n }, (_, i) => {
    const a = lerp(-28, 298, i / (n - 1)) * (Math.PI / 180);
    const inner = i % 2 === 0 ? 0.24 : i % 4 === 1 ? 0.52 : 0.68;
    const p = (s: number, da: number): Vec =>
      f.at(
        e.c[0] + e.a * s * libm.cos(a + da),
        e.c[1] + e.b * s * libm.sin(a + da),
      );
    return bend(p(0.93, 0), p((0.93 + inner) / 2, 0.16), p(inner, 0.1), 8);
  });
  return group({ key: "omasum" }, [
    smooth("wall", outline(f, "omasum"), C.omasum),
    smooth("between", outline(f, "omasum", 0.9), mix(C.omasum, SPENT, 0.55)),
    path(
      leaves.flatMap((l) =>
        P.polyline(
          tube(l, (i) => lerp(0.02, 0.011, i / 8) * f.D),
          true,
        ),
      ),
      {
        key: "leaves",
        fill: C.leaf,
        stroke: null,
      },
    ),
  ]);
}

/** The abomasum, a long pouch on the floor, folded along its length, and the gut it opens into. */
function abomasumOf(f: StomachFrame): Element[] {
  const { c, a, b } = LIES.abomasum;
  const line0 = densely(
    (
      [
        [c[0] + 0.86 * a, c[1] + 0.1],
        [c[0] + 0.4 * a, c[1] - 0.03],
        [c[0] - 0.2 * a, c[1] - 0.01],
        [c[0] - 0.72 * a, c[1] + 0.03],
        [c[0] - 0.96 * a, c[1] + 0.12],
        PYLORUS,
      ] as Vec[]
    ).map(([x, y]) => f.at(x, y)),
    8,
  );
  const n = line0.length - 1;
  const wide = (i: number, k = 1): number => {
    const t = i / n;
    const body = Math.sqrt(
      Math.max(0, 1 - ((t - 0.36) / 0.4) * ((t - 0.36) / 0.4)),
    );
    return k * f.D * b * Math.max(t < 0.36 ? 0.12 : 0.24, body);
  };
  const folds = [-0.66, -0.36, -0.08, 0.2, 0.48, 0.74].map((s, j) => {
    const from = 4;
    const part = line0.slice(from, Math.round(0.72 * n));
    const sides = tube(part, (i) => Math.abs(s) * wide(i + from, 0.9));
    const on =
      s >= 0
        ? sides.slice(0, part.length)
        : sides.slice(part.length).toReversed();
    const wavy = on.map(([x, y], i): Vec => [
      x,
      y + 0.014 * f.D * libm.sin(0.8 * i + j),
    ]);
    return tube(
      wavy,
      (i) =>
        0.024 * f.D * Math.sqrt(libm.sin((Math.PI * (i + 0.6)) / part.length)),
    );
  });
  const gut = densely(
    ([PYLORUS, [-0.94, -0.28], [-0.84, -0.12], [-0.66, -0.06]] as Vec[]).map(
      ([x, y]) => f.at(x, y),
    ),
  );
  return [
    group({ key: "smallIntestine" }, [
      flat(
        "wall",
        tube(gut, () => 0.085 * f.D),
        mix(C.gut, "#7a3f2c", 0.25),
      ),
      flat(
        "lumen",
        tube(gut, () => 0.058 * f.D),
        C.gut,
      ),
    ]),
    group({ key: "abomasum" }, [
      smooth(
        "wall",
        tube(line0, (i) => wide(i)),
        mix(C.abomasum, "#5b1c18", 0.25),
      ),
      smooth(
        "lining",
        tube(line0, (i) => wide(i, 0.86)),
        C.abomasum,
      ),
      path(
        folds.flatMap((s) => P.polyline(s, true)),
        { key: "stomachFolds", fill: C.fold, stroke: null },
      ),
    ]),
  ];
}

/** The gullet, opened along the neck, and the window it is seen through. */
function gulletDrawn(f: StomachFrame): Element[] {
  const pts = gulletOf(f);
  return [
    flat(
      "neckCut",
      tube(pts, () => 0.2 * f.D),
      C.cavity,
    ),
    group({ key: "esophagus" }, [
      flat(
        "wall",
        tube(pts, () => 0.15 * f.D),
        C.gullet,
      ),
      flat(
        "lumen",
        tube(pts, () => 0.12 * f.D),
        mix(C.gullet, "#fff4ea", 0.6),
      ),
    ]),
  ];
}

/** A stage of the way, as far as it has been taken, with an arrow along it. */
function wayDrawn(
  f: StomachFrame,
  key: string,
  { done, color }: Taken,
): Element {
  const half = Math.floor(0.56 * (done.length - 1));
  const [a, z] = [done[half]!, done[half + 1] ?? done[half]!];
  const n = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
  const [dx, dy] = [(z[0] - a[0]) / n, (z[1] - a[1]) / n];
  const h = 0.07 * f.D;
  const tip = (along: number, side: number): Vec => [
    a[0] + h * (along * dx - side * dy),
    a[1] + h * (along * dy + side * dx),
  ];
  return group({ key }, [
    stroke("halo", done, mix(color, "#fffbe8", 0.82), 0.085 * f.D),
    stroke("line", done, color, 0.05 * f.D),
    ...(done.length < 6
      ? []
      : [flat("arrow", [tip(1.5, 0), tip(-0.9, 1), tip(-0.9, -1)], color)]),
  ]);
}

const inRumen = (key: Stage): boolean =>
  key === "rumenPath" || key === "stirPath";

/** The flank laid open: what lies under the head, and what goes over it. */
export function stomachsOf(
  f: StomachFrame,
  digest: number,
): { inside: Element[]; over: Element[] } {
  const mid = f.at(0, 0);
  const inset = (kx: number, ky: number): Vec[] =>
    f.trunk.map(([x, y]) => [lerp(mid[0], x, kx), lerp(mid[1], y, ky)]);
  const [cut, gullet] = gulletDrawn(f);
  const { lines, at } = taken(f, digest);
  const { swallowed, stirred } = DIGEST;
  const fed = digest > 0 ? [mouthful(f, digest, at)] : [];
  // In the rumen it is behind the three that lie to the right of it.
  const behind = digest > swallowed && digest <= stirred;
  const drawn = (which: (key: Stage) => boolean): Element[] =>
    lines.filter((l) => which(l.key)).map((l) => wayDrawn(f, l.key, l));
  return {
    inside: [
      cut!,
      group({ key: "flank" }, [
        smooth("edge", inset(0.975, 0.96), C.rim),
        smooth("cavity", inset(0.955, 0.93), C.cavity),
      ]),
      rumenOf(f),
      ...drawn(inRumen),
      ...(behind ? fed : []),
      reticulumOf(f, squeeze(digest)),
      gullet!,
      omasumOf(f),
      ...abomasumOf(f),
    ],
    over: [...drawn((k) => !inRumen(k)), ...(behind ? [] : fed)],
  };
}

// ----- A lining up close ----------------------------------------------------

/** Half the side of the box a lining is drawn in. */
export const LINING = 1.1;

/** A small fixed unevenness, the same for a place every time. */
const uneven = (i: number): number => libm.sin(12.9898 * i + 4.1);

/** The rumen's papillae: flat fingers standing from the wall, row behind row. */
function papillaeUp(): Element[] {
  const row = (
    r: number,
    n: number,
    y: number,
    h: number,
    w: number,
    fill: string,
  ): Element =>
    group(
      { key: `row${r}` },
      Array.from({ length: n }, (_, i) => {
        const x = lerp(-1.02, 1.02, (i + 0.5 + 0.2 * uneven(i + 9 * r)) / n);
        const tall = h * (1 + 0.16 * uneven(3 * i + r));
        const lean = 0.1 * uneven(i + 2 * r);
        const p = (s: number, side: number, wide: number): Vec => [
          x + lean * s * s + side * wide * w,
          y + s * tall,
        ];
        const shape: Vec[] = [
          p(0, -1, 0.72),
          p(0.35, -1, 0.86),
          p(0.75, -1, 1),
          p(0.95, -1, 0.62),
          p(1.02, 0, 0),
          p(0.95, 1, 0.62),
          p(0.75, 1, 1),
          p(0.35, 1, 0.86),
          p(0, 1, 0.72),
        ];
        return group({ key: `f${i}` }, [
          smooth("blade", shape, mix(fill, "#3c1c12", 0.09 * (i % 2))),
          smooth(
            "light",
            [
              p(0.2, -1, 0.34),
              p(0.6, -1, 0.52),
              p(0.88, -1, 0.4),
              p(0.6, -1, 0.2),
            ],
            mix(fill, "#fff1dc", 0.28),
          ),
        ]);
      }),
    );
  return [
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, 1.1],
        [-1.1, 1.1],
      ],
      { key: "fluid", fill: C.fluid, stroke: null },
    ),
    group({ key: "papillae" }, [
      row(0, 11, -0.25, 0.72, 0.075, mix(C.rumen, C.fluid, 0.42)),
      row(1, 9, -0.48, 0.82, 0.092, mix(C.rumen, C.fluid, 0.16)),
      row(2, 8, -0.74, 0.92, 0.108, mix(C.rumen, "#f0c3a0", 0.22)),
    ]),
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, -0.66],
        [-1.1, -0.66],
      ],
      { key: "wallLining", fill: mix(C.rumen, "#f0c3a0", 0.12), stroke: null },
    ),
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, -0.8],
        [-1.1, -0.8],
      ],
      { key: "muscle", fill: "#93392f", stroke: null },
    ),
  ];
}

/** The reticulum's: ridges that meet in a honeycomb, small papillae in each cell. */
function honeycombUp(): Element[] {
  const s = 0.36;
  const cells = combCells(s, 1.1, 1.1).map(([x, y]): Vec => [
    x + 0.04,
    y + 0.02,
  ]);
  const deep = mix(C.comb, "#3b2209", 0.3);
  return [
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, 1.1],
        [-1.1, 1.1],
      ],
      { key: "base", fill: C.reticulum, stroke: null },
    ),
    group({ key: "honeycomb" }, [
      path(
        cells.flatMap((c) => P.polyline(hexagon(c, 0.87 * s), true)),
        { key: "walls", fill: C.comb, stroke: null },
      ),
      path(
        cells.flatMap((c) =>
          P.polyline(hexagon([c[0] + 0.02, c[1] - 0.025], 0.72 * s), true),
        ),
        { key: "floors", fill: deep, stroke: null },
      ),
    ]),
    path(
      cells.flatMap((c) =>
        Array.from({ length: 13 }, (_, i) => {
          const a = 2.4 * i;
          const r = 0.56 * s * Math.sqrt((i + 0.4) / 13);
          return P.ellipse(
            c[0] + 0.02 + r * libm.cos(a),
            c[1] - 0.025 + r * libm.sin(a),
            0.02,
            0.024,
          );
        }).flat(),
      ),
      {
        key: "papillae",
        fill: mix(C.reticulum, "#fff0cc", 0.35),
        stroke: null,
      },
    ),
  ];
}

/** The omasum's: leaves hanging like a book's, four lengths of them, feed pressed between. */
function leavesUp(): Element[] {
  const n = 17;
  const long = [1, 0.34, 0.62, 0.34, 0.82, 0.34, 0.62, 0.34];
  const leaf = (i: number): Vec[] => {
    const x = lerp(-1.08, 1.08, i / (n - 1));
    const len = 1.75 * long[i % 8]!;
    return Array.from({ length: 13 }, (_, k): Vec => {
      const t = k / 12;
      return [x + 0.035 * libm.sin(4.2 * t + 0.35 * i), 0.92 - len * t];
    });
  };
  const all = Array.from({ length: n }, (_, i) => leaf(i));
  const wide = (k: number): number => lerp(0.034, 0.022, k / 12);
  return [
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, 1.1],
        [-1.1, 1.1],
      ],
      { key: "feedBetween", fill: mix(SPENT, "#c9a266", 0.35), stroke: null },
    ),
    path(
      Array.from({ length: 120 }, (_, i) => {
        const c: Vec = [
          lerp(-1.08, 1.08, (i * 0.618) % 1),
          lerp(-1.05, 0.9, (i * 0.377) % 1),
        ];
        return P.polyline([c, [c[0] + 0.02 * uneven(i), c[1] - 0.06]]);
      }).flat(),
      {
        key: "bits",
        color: mix(SPENT, "#2c1c08", 0.25),
        width: 0,
        pen: 0.016,
        cap: "round",
      },
    ),
    group({ key: "leaves" }, [
      path(
        all.flatMap((l) => P.polyline(tube(l, wide), true)),
        { key: "blades", fill: C.leaf, stroke: null },
      ),
      path(
        all.flatMap((l) =>
          l
            .slice(1)
            .flatMap(([x, y], k) =>
              [-1, 1].flatMap((s) =>
                P.ellipse(x + s * wide(k + 1), y + 0.02 * s, 0.018, 0.02),
              ),
            ),
        ),
        { key: "bumps", fill: mix(C.leaf, C.omasum, 0.35), stroke: null },
      ),
    ]),
    polygon(
      [
        [-1.1, 0.86],
        [1.1, 0.86],
        [1.1, 1.1],
        [-1.1, 1.1],
      ],
      { key: "wallLining", fill: C.omasum, stroke: null },
    ),
  ];
}

/** The abomasum's: soft folds whose skin is all glands, and the juice they give. */
function foldsUp(): Element[] {
  const top = (x: number): number => {
    const t = (((x + 1.4) / 0.72) % 1) - 0.5;
    return -0.62 + 1.02 * libm.pow(libm.cos(Math.PI * t), 4);
  };
  const xs = Array.from({ length: 133 }, (_, i) => lerp(-1.1, 1.1, i / 132));
  const under = (d: number): Vec[] => [
    ...xs.map((x): Vec => [x, Math.max(-0.92, top(x) - d)]),
    [1.1, -1.1],
    [-1.1, -1.1],
  ];
  // Glands open on the skin, each a fine tube straight in from it.
  const glands: Vec[][] = [];
  for (let i = 2; i < xs.length - 2; i += 1) {
    const [a, z] = [xs[i - 1]!, xs[i + 1]!];
    const [dx, dy] = [z - a, top(z) - top(a)];
    const steps = Math.max(1, Math.round(Math.hypot(dx, dy) / 0.075));
    for (let j = 0; j < steps; j++) {
      const x = xs[i]! + ((j / steps) * dx) / 2;
      const m = Math.hypot(dx, dy);
      const [nx, ny] = [dy / m, -dx / m];
      glands.push([
        [x + 0.012 * nx, top(x) + 0.012 * ny],
        [x + 0.085 * nx, top(x) + 0.085 * ny],
      ]);
    }
  }
  return [
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, 1.1],
        [-1.1, 1.1],
      ],
      { key: "juice", fill: C.juice, stroke: null },
    ),
    group({ key: "stomachFolds" }, [
      flat("skin", under(0), C.abomasum),
      flat("core", under(0.13), C.fold),
    ]),
    path(
      glands.flatMap((g) => P.polyline(g)),
      { key: "glands", color: "#7c2320", width: 0, pen: 0.016, cap: "round" },
    ),
    polygon(
      [
        [-1.1, -1.1],
        [1.1, -1.1],
        [1.1, -0.9],
        [-1.1, -0.9],
      ],
      { key: "muscle", fill: "#93392f", stroke: null },
    ),
    group(
      { key: "droplets" },
      Array.from({ length: 12 }, (_, i) => {
        const x = lerp(-1, 1, (i * 0.618 + 0.1) % 1);
        const y = lerp(top(x) + 0.12, 0.98, (i * 0.43 + 0.2) % 1);
        return circle(0.022 + 0.01 * ((i * 7) % 3), {
          key: `d${i}`,
          at: [x, y],
          fill: "#fff6d8",
          stroke: null,
        });
      }),
    ),
  ];
}

const UP: Readonly<Record<Stomach, () => Element[]>> = {
  rumen: papillaeUp,
  reticulum: honeycombUp,
  omasum: leavesUp,
  abomasum: foldsUp,
};

const RIM: Readonly<Record<Stomach, string>> = {
  rumen: C.rumen,
  reticulum: C.comb,
  omasum: C.omasum,
  abomasum: C.abomasum,
};

/** One stomach's lining, magnified, in a round field. */
export function liningOf(which: Stomach): Element[] {
  return [
    group({ key: which, trueColor: true, scaleWidth: true }, [
      group({ key: "field", clip: P.ellipse(0, 0, 1, 1) }, UP[which]()),
      circle(1.02, {
        key: "rim",
        fill: null,
        color: RIM[which],
        width: 0,
        pen: 0.05,
      }),
    ]),
  ];
}
