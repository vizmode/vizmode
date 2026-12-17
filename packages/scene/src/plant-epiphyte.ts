/**
 * An epiphyte (plant.ts, `form: "epiphyte"`), an orchid's kind: it
 * grows on a tree's branch, not in the ground. Its stem is short and
 * hidden by the sheaths of its few fleshy leaves, which hang from it in
 * two ranks; its aerial roots, silvery with the dead cells of their
 * velamen and green at their tips, cling along the bark and hang free
 * in the air; an arching spike from below its leaves carries its
 * orchid flowers, which open in succession from the spike's foot to
 * its tip, and a pollinated flower's ovary swells into a capsule.
 *
 * `grow` takes it from its dust seed (0, shown in the lens) through
 * its germination with a fungus (1), its protocorm (2) and its first
 * leaf and root (3) to the grown plant (4); its spike rises (4 to
 * 4.4), its flowers open from its foot up (5), and as they fall the
 * pollinated ones' ovaries ripen into capsules (6). Short of water
 * (`wilt`), its leaves droop and fold. It is drawn without a sway, and
 * it keeps its leaves the year round.
 *
 * Each flower faces the eye, drawn flat in the page by `orchidFace`,
 * the same shapes the flower up close is drawn from.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  litness,
  nearOf,
  oval,
  pageOf,
  turned,
  viewOf,
} from "./plant-geom.ts";
import { filled, shadeOf, stroked } from "./plant-organs.ts";
import { many } from "./plant-sections.ts";
import type { Flower, PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly unseen?: ReadonlySet<string>;
}

/** The bark of the branch it grows on, and its fissures' (judged: a tree's gray-brown bark). */
export const BARK = "#6e5d4b";
const FISSURE = "#4a3d31";

/** The branch's radius, cm (judged: a branch a hand across, as the moth orchid is drawn on in the floras' plates). */
const BRANCH = 6;

/**
 * A stage's share of the grown plant's height: a dust seed, a
 * protocorm a millimeter or two across, a seedling of a first leaf
 * and root a centimeter or two long by 3, its leaves grown by 4 and
 * its spike risen by 5.
 */
export function epiphyteHeightAt(g: number): number {
  const stops = [0, 0.0008, 0.003, 0.03, 0.45, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** How grown the plant is past its seedling: 0 at 3, 1 at 4. */
const grownOf = (g: number): number => smoothstep(clamp(g - 3));
/** How far its spike has risen: from 4 to 4.45. */
const riseOf = (g: number): number => smoothstep(clamp((g - 4) / 0.45));

/**
 * Where along each branch of the spike its flowers have opened to, its
 * foot 0 and its tip 1: they open in succession from 4.4, the last
 * one or two still in bud at 5 (judged, from the floras' "opening in
 * succession"), all open by 5.4.
 */
function openFront(g: number): number {
  return g < 5
    ? lerp(-0.15, 0.82, clamp((g - 4.4) / 0.6))
    : 0.82 + (g - 5) * 0.66;
}

/** Where along each branch its flowers have withered and fallen to: the first spent at 5, all gone by 5.8 (judged: a flower lasts weeks, the spike months). */
function fadeFront(g: number): number {
  return g < 4.95 ? -1 : lerp(0, 1.2, clamp((g - 4.95) / 0.85));
}

// ----- The flower, face on --------------------------------------------------------------

/** A part's outline from its foot along `dir`, `hw(t)` its half-width at t of its length. */
function petalShape(
  foot: Vec,
  dir: number,
  length: number,
  hw: (t: number) => number,
  n = 14,
): Vec[] {
  const dx = libm.sin(dir);
  const dy = libm.cos(dir);
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const h = hw(t);
    const at: Vec = [foot[0] + dx * length * t, foot[1] + dy * length * t];
    left.push([at[0] - dy * h, at[1] + dx * h]);
    right.push([at[0] + dy * h, at[1] - dx * h]);
  }
  return [...left, ...right.reverse()];
}

/** An elliptic tepal's half-width: narrow at its foot, widest at its middle, pointed. */
const elliptic =
  (W: number) =>
  (t: number): number =>
    (W / 2) *
    libm.pow(libm.sin(Math.PI * clamp(t, 0, 1)), 0.7) *
    lerp(0.55, 1, smoothstep(clamp(t / 0.3)));

/**
 * A petal's half-width: a short claw, then broad and rounded, almost
 * square, wider than it is long (as the moth orchid's, 2.7 by 3.1 cm).
 */
const broad =
  (W: number) =>
  (t: number): number => {
    const w = W / 2;
    if (t < 0.55) {
      return w * lerp(0.08, 1, libm.pow(smoothstep(t / 0.55), 0.6));
    }
    const u = (t - 0.55) / 0.45;
    return w * Math.sqrt(Math.max(0, 1 - u * u));
  };

/** An orchid's flower as shapes in the page: each part's outlines, in drawing order. */
export interface OrchidFace {
  readonly lateralSepals: Vec[][];
  readonly dorsalSepal: Vec[][];
  readonly petals: Vec[][];
  readonly sideLobes: Vec[][];
  readonly midlobe: Vec[][];
  readonly callus: Vec[][];
  readonly spots: Vec[][];
  readonly streaks: Vec[][];
  readonly margins: Vec[][];
  readonly cirri: Vec[][];
  readonly column: Vec[][];
  readonly antherCap: Vec[][];
  /** Its outline points, to bound it. */
  readonly pts: Vec[];
  /** Where each part is, to point at. */
  readonly at: Record<string, Vec>;
}

/**
 * An orchid's flower face on, its column at `c`, `k` units a
 * centimeter, turned `turn` from upright, `open` from bud (0) to open
 * (1): the dorsal sepal up, the lateral sepals down either side of the
 * lip, the broad petals out to the sides, the lip hanging lowest, its
 * side lobes curved up round the column, its midlobe cross-shaped
 * with two cirri at its tip and the callus on its disc. Its measures
 * are the flower's (`sepal`, `lateral`, `length` and `width` for the
 * petals, `lip`, `cirri`, `callus`, `column`); where they fall short,
 * its shapes are judged from the floras' words and photographs.
 */
export function orchidFace(
  fl: Flower,
  c: Vec,
  k: number,
  turn: number,
  open: number,
): OrchidFace {
  const o = smoothstep(clamp((open - 0.35) / 0.65));
  const sc = k * lerp(0.5, 1, o);
  const at = (p: Vec): Vec => {
    const q = turned(p, turn);
    return [c[0] + q[0] * sc, c[1] + q[1] * sc];
  };
  const shape = (pts: readonly Vec[]): Vec[] => pts.map(at);
  const neck = 0.2;
  const dorsal = petalShape([0, neck], 0, fl.sepal, elliptic(fl.sepalWidth));
  const laterals = [-1, 1].map((s) =>
    petalShape(
      [s * 0.12, -neck * 0.6],
      s * lerp(165, 128, o) * DEG,
      fl.lateral,
      elliptic(fl.lateralWidth),
    ),
  );
  const petals = [-1, 1].map((s) =>
    petalShape(
      [s * neck, neck * 0.4],
      s * lerp(25, 78, o) * DEG,
      fl.length,
      broad(fl.width),
    ),
  );
  // The lip: a short claw, its side lobes standing either side of the
  // column, its midlobe below them cross-shaped, narrowing to its tip.
  const L = fl.lip;
  const lw = fl.lipWidth / 2;
  const lip = lerp(0.3, 1, smoothstep(clamp((o - 0.2) / 0.8)));
  const sideLobes = [-1, 1].map((s) =>
    oval(
      [s * lw * 0.55 * lip, -L * 0.2],
      lw * 0.5 * lip,
      L * 0.3 * lip,
      16,
      s * 0.35,
    ),
  );
  const top = -L * 0.3;
  const arms = -L * 0.42;
  const tip = -L * lip * 0.9;
  const midlobe: Vec[] = [
    [-0.12, top],
    [-L * 0.13, arms + L * 0.04],
    [-L * 0.28 * lip, arms - L * 0.01],
    [-L * 0.12, arms - L * 0.08],
    [-L * 0.1, lerp(arms, tip, 0.55)],
    [-L * 0.06, tip + L * 0.05],
    [0, tip],
    [L * 0.06, tip + L * 0.05],
    [L * 0.1, lerp(arms, tip, 0.55)],
    [L * 0.12, arms - L * 0.08],
    [L * 0.28 * lip, arms - L * 0.01],
    [L * 0.13, arms + L * 0.04],
    [0.12, top],
  ];
  const cw = fl.callus / 2;
  const callus = [-1, 1].map((s) =>
    oval([s * cw * 0.5, top - L * 0.02], cw * 0.55, L * 0.09, 12, s * 0.25),
  );
  // Red spots on the callus, and streaks on the side lobes, rayed from
  // their feet; a yellow rim along each side lobe's margin.
  const spots: Vec[][] = [];
  for (let i = 0; i < 6; i++) {
    const s = i % 2 === 0 ? -1 : 1;
    spots.push(
      oval(
        [
          s * cw * (0.25 + hashed(i, 3) * 0.5),
          top - L * (0.02 + (hashed(i, 4) - 0.5) * 0.1),
        ],
        cw * 0.1,
        cw * 0.1,
        6,
      ),
    );
  }
  const streaks: Vec[][] = [];
  const margins: Vec[][] = [];
  for (const s of [-1, 1]) {
    const foot: Vec = [s * lw * 0.2 * lip, -L * 0.28];
    for (let i = 0; i < 4; i++) {
      const a = s * (0.25 + i * 0.28);
      const r = L * 0.26 * lip * (0.75 - i * 0.08);
      streaks.push([
        foot,
        [foot[0] + libm.sin(a) * r, foot[1] + libm.cos(a) * r],
      ]);
    }
    const rim = oval(
      [s * lw * 0.55 * lip, -L * 0.2],
      lw * 0.5 * lip,
      L * 0.3 * lip,
      16,
      s * 0.35,
    );
    margins.push(s < 0 ? rim.slice(1, 7) : rim.slice(10, 16));
  }
  // The cirri: two filaments from the midlobe's tip, waved, curling out and back up.
  const cirri: Vec[][] = [];
  if (fl.cirri > 0 && o > 0.6) {
    const len = fl.cirri * smoothstep(clamp((o - 0.6) / 0.4));
    for (const s of [-1, 1]) {
      const line: Vec[] = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        line.push([
          s * (len * 0.55 * t + len * 0.06 * libm.sin(3 * Math.PI * t)),
          tip - len * 0.3 * t + len * 0.55 * t * t,
        ]);
      }
      cirri.push(line);
    }
  }
  // The column, short and stout at the middle, its anther cap at its tip.
  const col = fl.column;
  const column = oval([0, -col * 0.05], col * 0.3, col * 0.5, 14);
  const cap = oval([0, -col * 0.42], col * 0.22, col * 0.17, 12);
  const out: OrchidFace = {
    lateralSepals: laterals.map(shape),
    dorsalSepal: [shape(dorsal)],
    petals: petals.map(shape),
    sideLobes: o > 0.2 ? sideLobes.map(shape) : [],
    midlobe: o > 0.2 ? [shape(midlobe)] : [],
    callus: o > 0.3 ? callus.map(shape) : [],
    spots: o > 0.3 ? spots.map(shape) : [],
    streaks: o > 0.3 ? streaks.map(shape) : [],
    margins: o > 0.3 ? margins.map(shape) : [],
    cirri: cirri.map(shape),
    column: [shape(column)],
    antherCap: [shape(cap)],
    pts: [
      ...dorsal,
      ...laterals.flat(),
      ...petals.flat(),
      ...midlobe,
      ...cirri.flat(),
    ].map(at),
    at: {
      dorsalSepal: at([0, neck + fl.sepal * 0.6]),
      lateralSepals: at([-fl.lateral * 0.5, -fl.lateral * 0.45]),
      petals: at([fl.length * 0.62, fl.length * 0.2]),
      lip: at([0, -L * 0.55]),
      sideLobes: at([-lw * 0.7 * lip, -L * 0.12]),
      midlobe: at([L * 0.2, arms]),
      callus: at([cw * 0.5, top - L * 0.02]),
      cirri: at([fl.cirri * 0.45, tip + fl.cirri * 0.05]),
      column: at([0, col * 0.25]),
      antherCap: at([0, -col * 0.42]),
    },
  };
  return out;
}

/** A bud face on: a rounded bud `size` of the grown one, greenish white (judged, from photographs). */
function budShape(
  fl: Flower,
  c: Vec,
  k: number,
  size: number,
  turn: number,
): Vec[] {
  const r = Math.max(fl.sepal, fl.length) * 0.42 * size * k;
  return oval(c, r * 0.85, r, 14, turn);
}

/** The colors a flower's parts are filled with. */
export function faceColors(b: PlantBuild): Record<string, string> {
  const fl = b.flower;
  return {
    sepal: fl.sepalColor,
    petal: fl.color,
    sideLobe: mix(fl.color, "#c9c3b2", 0.3),
    midlobe: fl.lipColor,
    callus: fl.callusColor,
    spot: toned(fl.streakColor, 0.08),
    streak: fl.streakColor,
    margin: fl.callusColor,
    cirri: mix(fl.lipColor, "#ffffff", 0.45),
    column: fl.columnColor,
    cap: fl.antherColor,
    edge: "#a39e8c",
    bud: mix(fl.color, "#b7c98f", 0.35),
  };
}

/** A flower face on as elements, its edges drawn so its white reads on a white page. */
export function faceElements(
  b: PlantBuild,
  f: OrchidFace,
  line: number,
  keyed: boolean,
): Element[] {
  const col = faceColors(b);
  const part = (key: string, shapes: Vec[][], fill: string): Element[] =>
    shapes.length === 0
      ? []
      : [
          group(keyed ? { key } : {}, [
            many(shapes, fill),
            ...shapes.map((s) => stroked([...s, s[0]!], col.edge!, line)),
          ]),
        ];
  const out: Element[] = [
    ...part("lateralSepals", f.lateralSepals, col.sepal!),
    ...part("dorsalSepal", f.dorsalSepal, col.sepal!),
    ...part("petals", f.petals, col.petal!),
  ];
  if (f.sideLobes.length > 0) {
    const lobes: Element[] = [...part("sideLobes", f.sideLobes, col.sideLobe!)];
    if (f.streaks.length > 0) {
      lobes.push(
        group(keyed ? { key: "streaks" } : {}, [
          ...f.streaks.map((s) => stroked(s, col.streak!, line * 1.4)),
          ...f.margins.map((s) => stroked(s, col.margin!, line * 2.2)),
        ]),
      );
    }
    out.push(
      group(keyed ? { key: "lip" } : {}, [
        ...lobes,
        ...part("midlobe", f.midlobe, col.midlobe!),
        ...part("callus", f.callus, col.callus!),
        ...(f.spots.length > 0 ? [many(f.spots, col.spot!)] : []),
        ...(f.cirri.length > 0
          ? [
              group(keyed ? { key: "cirri" } : {}, [
                ...f.cirri.map((s) => stroked(s, col.edge!, line * 3)),
                ...f.cirri.map((s) => stroked(s, col.cirri!, line * 1.6)),
              ]),
            ]
          : []),
      ]),
    );
  }
  out.push(...part("column", f.column, col.column!));
  out.push(...part("antherCap", f.antherCap, col.cap!));
  return out;
}

// ----- The leaves -----------------------------------------------------------------------

/** A leaf's half-width at t of its length: narrow at its sheathing foot, widest at `widest`, its tip rounded. */
export function leafHalf(t: number, W: number, widest: number): number {
  if (t < widest) {
    return (W / 2) * lerp(0.3, 1, libm.pow(smoothstep(t / widest), 0.7));
  }
  const u = (t - widest) / (1 - widest);
  return (W / 2) * Math.sqrt(Math.max(0, 1 - libm.pow(u, 2.4)));
}

/** A ribbon in the world on the page: its midline, its half-widths, the way its face looks. */
function ribbon(
  w: View,
  line: readonly V3[],
  halves: readonly number[],
  face: V3,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const t = norm3([c[0] - a[0], c[1] - a[1], c[2] - a[2]]);
    const across = norm3(cross3(t, face));
    left.push(pageOf(w, add3(line[i]!, scale3(across, halves[i]!))));
    right.push(pageOf(w, add3(line[i]!, scale3(across, -halves[i]!))));
  }
  return [...left, ...right.reverse()];
}

/** A leaf of the plant: where it leaves the stem, its side, length and how far it droops. */
interface LeafSlot {
  readonly foot: V3;
  readonly side: number;
  readonly L: number;
  readonly droop: number;
}

/** A leaf's midline: out to its side, curving down as it hangs. */
function leafLine(f: LeafSlot): V3[] {
  const n = 16;
  const out: V3[] = [f.foot];
  let p = f.foot;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const a = lerp(12 * DEG, 12 * DEG + f.droop, libm.pow(t, 1.4));
    const d = norm3([f.side * libm.cos(a), -0.3 * libm.cos(a), -libm.sin(a)]);
    p = add3(p, scale3(d, f.L / n));
    out.push(p);
  }
  return out;
}

// ----- The roots ------------------------------------------------------------------------

/** A point on the branch's surface, `phi` round it from its front (up positive), lifted `lift` off it, cm. */
const onBranch = (x: number, phi: number, lift = 0): V3 => [
  x,
  BRANCH - (BRANCH + lift) * libm.cos(phi),
  (BRANCH + lift) * libm.sin(phi),
];

/** An aerial root: its line, whether it clings to the bark or hangs free, its width. */
interface RootLine {
  readonly line: V3[];
  readonly clings: boolean;
}

/**
 * Its aerial roots, `count` of them grown, half clinging along the
 * bark either way from the stem's foot, rising round it or falling,
 * half hanging free in the air below it, waving as they grow (judged,
 * from the floras' "many, extensive, flattened" and photographs).
 */
function rootLines(b: PlantBuild, s: number): RootLine[] {
  const r = b.root;
  const n = Math.max(2, Math.round(lerp(2, r.count, s)));
  const out: RootLine[] = [];
  for (let j = 0; j < n; j++) {
    const clings = j % 2 === 0;
    const side = (j >> 1) % 2 === 0 ? 1 : -1;
    const len =
      (clings ? r.spread : r.depth) * lerp(0.55, 1, hashed(j, 21)) * s;
    const line: V3[] = [];
    const m = 18;
    if (clings) {
      const rise = (hashed(j, 22) - 0.45) * 1.6;
      for (let i = 0; i <= m; i++) {
        const t = i / m;
        line.push(
          onBranch(
            side * len * t + side * 0.6,
            rise * t * t + 0.12 * libm.sin(5 * t + j) - 0.05,
            0.2,
          ),
        );
      }
    } else {
      const lean = side * (0.15 + hashed(j, 23) * 0.35);
      for (let i = 0; i <= m; i++) {
        const t = i / m;
        line.push([
          side * 0.8 + lean * len * t + 1.2 * libm.sin(3 * t + j * 1.7) * t,
          -1.5 - len * 0.12 * t,
          -0.8 - len * t * lerp(1, 0.92, t),
        ]);
      }
    }
    out.push({ line, clings });
  }
  return out;
}

/** A root's stretch from `from` to its end, of its length along it. */
function stretch(line: readonly V3[], from: number): V3[] {
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    total += Math.hypot(
      line[i]![0] - line[i - 1]![0],
      line[i]![1] - line[i - 1]![1],
      line[i]![2] - line[i - 1]![2],
    );
  }
  const out: V3[] = [];
  let run = 0;
  for (let i = 0; i < line.length; i++) {
    if (i > 0) {
      run += Math.hypot(
        line[i]![0] - line[i - 1]![0],
        line[i]![1] - line[i - 1]![1],
        line[i]![2] - line[i - 1]![2],
      );
    }
    if (run >= total - from) {
      out.push(line[i]!);
    }
  }
  return out.length > 1 ? out : line.slice(-2);
}

// ----- The spike -----------------------------------------------------------------------

/** A branch of the spike: its line, and where along it its flowers are. */
interface SpikeArm {
  readonly line: V3[];
  readonly flowers: number;
  readonly from: number;
}

/** A line arching from `foot`, `length` cm, out along `h`, its angle off straight up from `a0` to `a1`. */
function arch(foot: V3, h: V3, length: number, a0: number, a1: number): V3[] {
  const n = 28;
  const out: V3[] = [foot];
  let p = foot;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const a = lerp(a0, a1, libm.pow(t, 1.6));
    const d = add3(scale3(h, libm.sin(a)), [0, 0, libm.cos(a)]);
    p = add3(p, scale3(d, length / n));
    out.push(p);
  }
  return out;
}

/**
 * The spike from a node below the leaves, arching up and out, its
 * first branch the main axis and the rest off it partway; its flowers
 * shared between them, more on the main one, along the outer part of
 * each (judged: the flora gives a panicle to 75 cm of 1 to 3 branches).
 */
function spikeOf(b: PlantBuild, rise: number): SpikeArm[] {
  const fl = b.flower;
  const S = fl.spike * rise;
  const foot: V3 = [0.8, -1.4, -0.6];
  const main = arch(foot, norm3([1, -0.35, 0]), S, 18 * DEG, 150 * DEG);
  const arms: SpikeArm[] = [];
  const extra = fl.branches - 1;
  const share = extra > 0 ? 0.62 : 1;
  arms.push({ line: main, flowers: Math.round(fl.count * share), from: 0.45 });
  for (let i = 0; i < extra; i++) {
    const at = main[Math.round(main.length * (0.42 - i * 0.06))]!;
    const h = norm3([0.7, -0.8 + i * 0.5, 0]);
    arms.push({
      line: arch(at, h, S * 0.45, 55 * DEG, 160 * DEG),
      flowers: Math.max(1, Math.round((fl.count * (1 - share)) / extra)),
      from: 0.25,
    });
  }
  return arms;
}

/** A point along a line, `u` of its length (by its points, evenly spaced). */
const along = (line: readonly V3[], u: number): V3 => {
  const f = clamp(u) * (line.length - 1);
  const i = Math.min(Math.floor(f), line.length - 2);
  const t = f - i;
  const a = line[i]!;
  const c = line[i + 1]!;
  return [lerp(a[0], c[0], t), lerp(a[1], c[1], t), lerp(a[2], c[2], t)];
};

/** A flower on the spike: where it hangs, how far along its branch, its pedicel's way. */
interface Bloom {
  readonly j: number;
  readonly u: number;
  readonly node: V3;
  readonly at: V3;
  readonly dir: V3;
}

/** The spike's flowers, alternate along each branch, each on its pedicel hanging out and down. */
function bloomsOf(b: PlantBuild, arms: readonly SpikeArm[]): Bloom[] {
  const out: Bloom[] = [];
  let j = 0;
  for (const arm of arms) {
    for (let i = 0; i < arm.flowers; i++) {
      const u = arm.flowers === 1 ? 0.5 : i / (arm.flowers - 1);
      const node = along(arm.line, lerp(arm.from, 0.97, u));
      const side = i % 2 === 0 ? 1 : -1;
      const dir = norm3([side * 0.45, -0.55, -0.7]);
      out.push({
        j,
        u,
        node,
        at: add3(node, scale3(dir, b.flower.pedicel)),
        dir,
      });
      j++;
    }
  }
  return out;
}

/** Which of the flowers were pollinated: `fruit.count` of the earliest to open (judged; a few in a spike set fruit). */
function pollinated(blooms: readonly Bloom[], count: number): Set<number> {
  return new Set(
    [...blooms]
      .filter((x) => x.u < 0.6)
      .sort((a, c) => hashed(a.j, 17) - hashed(c.j, 17))
      .slice(0, count)
      .map((x) => x.j),
  );
}

// ----- The whole --------------------------------------------------------------------------

/** The branch it grows on, across the picture, its top lit and its fissures along it. */
function drawBranch(w: View, reach: number): { els: Element[]; pts: Vec[] } {
  // Its silhouette on the page: the circle round its axis, seen from
  // a little above it, as wide as the branch either way of its axis.
  const cy = pageOf(w, [0, BRANCH, 0])[1];
  const r = BRANCH * w.k;
  const x0 = -reach;
  const x1 = reach;
  const band: Vec[] = [
    [x0, cy + r],
    [x1, cy + r],
    [x1, cy - r],
    [x0, cy - r],
  ];
  const lit: Vec[] = [
    [x0, cy + r],
    [x1, cy + r],
    [x1, cy + r * 0.35],
    [x0, cy + r * 0.35],
  ];
  const fissures: Vec[][] = [];
  for (let i = 0; i < 22; i++) {
    const y = cy + r * lerp(-0.85, 0.85, hashed(i, 31));
    const len = r * lerp(1.2, 3.2, hashed(i, 33));
    const x = lerp(x0, x1 - len, hashed(i, 32));
    fissures.push([
      [x, y],
      [x + len * 0.5, y + r * 0.04 * (hashed(i, 34) - 0.5)],
      [x + len, y],
    ]);
  }
  return {
    els: [
      group({ key: "host" }, [
        filled(band, BARK),
        filled(lit, toned(BARK, 0.08), { opacity: 0.8 }),
        ...fissures.map((f) => stroked(f, FISSURE, r * 0.05)),
      ]),
    ],
    pts: band,
  };
}

/** The whole epiphyte at its state, on its branch. */
export function drawEpiphyte(b: PlantBuild, st: PlantState): Whole {
  const w = viewOf(b);
  const g = st.grow;
  const fl = b.flower;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = { base: [0, 0] };
  const s = grownOf(g);
  const reach =
    Math.max(fl.spike * 0.75, b.leaf.length * 1.3, b.root.spread * 1.3) * w.k;
  const branch = drawBranch(w, reach);
  els.push(...branch.els);
  pts.push(...branch.pts);
  if (g < 3) {
    // Too small to read: the lens shows its seed and protocorm.
    anchors["stem"] = [0, 0];
    anchors["top"] = [0, 0];
    return { els, pts, anchors };
  }
  const size = lerp(0.08, 1, s);
  const wilt = st.wilt;
  // Its roots: those clinging to the bark, then those hanging behind its leaves.
  const roots = rootLines(b, size);
  const rw = (b.root.anatomy?.diameter ?? 4) / 10;
  const edge = toned(b.root.color, -0.28);
  const tips: Vec[][] = [];
  const drawRoot = (rl: RootLine): Element[] => {
    const page = rl.line.map((p) => pageOf(w, p));
    pts.push(...page);
    const wd = Math.max(0.004, rw * w.k * (rl.clings ? 1.3 : 1));
    const tip = stretch(rl.line, b.root.tip * size).map((p) => pageOf(w, p));
    tips.push(tip);
    return [stroked(page, edge, wd * 1.35), stroked(page, b.root.color, wd)];
  };
  const clinging = roots.filter((x) => x.clings);
  const hanging = roots.filter((x) => !x.clings);
  const rootEls: Element[] = [
    ...clinging.flatMap(drawRoot),
    ...hanging.flatMap(drawRoot),
  ];
  els.push(group({ key: "aerialRoots" }, rootEls));
  const tipW = Math.max(0.004, rw * w.k);
  els.push(
    group({ key: "rootTips" }, [
      ...tips.map((t) => stroked(t, toned(b.root.tipColor, -0.2), tipW * 1.3)),
      ...tips.map((t) => stroked(t, b.root.tipColor, tipW)),
    ]),
  );
  const hang = hanging[0] ?? roots[0]!;
  anchors["roots"] = pageOf(w, hang.line[Math.round(hang.line.length * 0.6)]!);
  // Its stem, short, down from where it holds the bark, hidden in its leaves' sheaths.
  const stemLen = b.stem.length * size;
  const stemDir = norm3([0, -0.35, -1]);
  const stemTop: V3 = [0, -0.4, 0.3];
  const stemEnd = add3(stemTop, scale3(stemDir, stemLen));
  const sheathColor = toned(b.leaf.color, -0.05);
  const stemPage = [pageOf(w, stemTop), pageOf(w, stemEnd)];
  // Its leaves, alternate either side down the stem, the oldest at its foot.
  const n = Math.max(2, Math.round(lerp(2, b.leaf.count, s)));
  const slots: LeafSlot[] = [];
  for (let i = 0; i < n; i++) {
    const age = n === 1 ? 1 : 1 - i / (n - 1);
    const foot = add3(
      stemTop,
      scale3(stemDir, stemLen * lerp(0.15, 1, i / Math.max(1, n - 1))),
    );
    const young = i === n - 1 && n > 2 ? 0.72 : 1;
    slots.push({
      foot,
      side: i % 2 === 0 ? -1 : 1,
      L: b.leaf.length * size * young * lerp(0.9, 1, hashed(i, 41)),
      droop: lerp(18, 78, age) * DEG + wilt * 32 * DEG,
    });
  }
  const face: V3 = norm3([0, -1, 0.25]);
  const leafEls: { near: number; el: Element }[] = [];
  const fold = 1 - wilt * 0.35;
  const color = mix(b.leaf.color, "#8a8f3a", wilt * 0.25);
  slots.forEach((f, i) => {
    const line = leafLine(f);
    const halves = line.map((_, m) =>
      leafHalf(
        m / (line.length - 1),
        b.leaf.width * size * fold,
        b.leaf.widest,
      ),
    );
    const outline = ribbon(w, line, halves, face);
    const mid = line[Math.round(line.length * 0.5)]!;
    const nrm = cross3(norm3([f.side, 0, -1]), [0, 1, 0]);
    const lit = litness([nrm[0], -Math.abs(nrm[1]) - 0.6, nrm[2]]);
    const fill = shadeOf(color, lit + (i % 2 === 0 ? 0.15 : -0.1));
    const midrib = line.slice(0, -2).map((p) => pageOf(w, p));
    leafEls.push({
      near: nearOf(w, mid),
      el: group({ key: `leaf${i}` }, [
        filled(outline, fill),
        stroked(
          [...outline, outline[0]!],
          toned(color, -0.2),
          Math.max(0.003, 0.05 * w.k),
        ),
        stroked(midrib, toned(fill, -0.12), Math.max(0.003, 0.08 * w.k)),
      ]),
    });
    pts.push(...outline);
  });
  const leafSorted = leafEls.sort((a, c) => a.near - c.near).map((x) => x.el);
  els.push(
    stroked(stemPage, sheathColor, Math.max(0.006, b.stem.width * w.k), {
      key: "stem",
    }),
  );
  els.push(group({ key: "leaves" }, leafSorted));
  anchors["stem"] = pageOf(w, add3(stemTop, scale3(stemDir, stemLen * 0.5)));
  const biggest = slots.reduce((a, c) => (c.L > a.L ? c : a));
  anchors["leaf"] = pageOf(w, along(leafLine(biggest), 0.55));
  // The spike, its flowers and its capsules.
  const rise = riseOf(g);
  if (rise > 0) {
    const arms = spikeOf(b, rise);
    const spikeW = Math.max(0.004, 0.45 * w.k);
    const lines = arms.map((a) => a.line.map((p) => pageOf(w, p)));
    els.push(
      group({ key: "flowerSpike" }, [
        stroked(lines[0]!, b.stem.color, spikeW),
        ...lines
          .slice(1)
          .map((l) =>
            stroked(l, b.stem.color, spikeW * 0.8, { key: "spikeBranch" }),
          ),
      ]),
    );
    pts.push(...lines.flat());
    anchors["spike"] = lines[0]![Math.round(lines[0]!.length * 0.3)]!;
    const top = lines.flat().reduce((a, c) => (c[1] > a[1] ? c : a));
    anchors["top"] = top;
    const blooms = bloomsOf(b, arms);
    const set = pollinated(blooms, b.fruit.count);
    const front = openFront(g);
    const fade = fadeFront(g);
    const order = [...blooms].sort((a, c) => nearOf(w, a.at) - nearOf(w, c.at));
    const flowers: Element[] = [];
    const spent: Element[] = [];
    const buds: Vec[][] = [];
    const capsules: Element[] = [];
    const pedicels: Vec[][] = [];
    const col = faceColors(b);
    let shown: Vec | undefined;
    let fruitAt: Vec | undefined;
    for (const bl of order) {
      const open = smoothstep(clamp((front - bl.u) / 0.18));
      const gone = smoothstep(clamp((fade - bl.u) / 0.15));
      const fruiting = set.has(bl.j);
      const c = pageOf(w, bl.at);
      const turn = (hashed(bl.j, 9) - 0.5) * 0.4;
      // A capsule: the ovary below the flower swelling, held out on its pedicel.
      const swell = fruiting ? smoothstep(clamp((g - 5.1) / 0.7)) : 0;
      if (gone < 1 || fruiting) {
        pedicels.push([pageOf(w, bl.node), c]);
      }
      if (swell > 0) {
        const L = b.fruit.length * lerp(0.3, 1, swell);
        const Wd = b.fruit.width * lerp(0.3, 1, swell);
        const foot = add3(bl.node, scale3(bl.dir, b.flower.pedicel * 0.35));
        const tipAt = add3(foot, scale3(bl.dir, L));
        const a = pageOf(w, foot);
        const z = pageOf(w, tipAt);
        const len = Math.hypot(z[0] - a[0], z[1] - a[1]);
        const ang = libm.atan2(z[0] - a[0], z[1] - a[1]);
        const body = oval(
          [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2],
          (Wd * w.k) / 2,
          len / 2,
          16,
          -ang,
        );
        const ripe = clamp((g - 5.6) / 0.4);
        const tone = mix(b.fruit.unripe, b.fruit.color, ripe);
        const ribs: Vec[][] = [-0.4, 0, 0.4].map((v) => {
          const q: Vec[] = [];
          for (let i = 0; i <= 8; i++) {
            const t = i / 8;
            const along2 = lerp(-0.42, 0.42, t) * len;
            const across = v * (Wd * w.k) * 0.5 * libm.sin(Math.PI * t);
            q.push([
              (a[0] + z[0]) / 2 +
                libm.sin(ang) * along2 +
                libm.cos(ang) * across,
              (a[1] + z[1]) / 2 +
                libm.cos(ang) * along2 -
                libm.sin(ang) * across,
            ]);
          }
          return q;
        });
        capsules.push(
          group({ key: `capsule${bl.j}` }, [
            filled(body, tone),
            ...ribs.map((r) =>
              stroked(r, toned(tone, -0.15), Math.max(0.002, 0.06 * w.k)),
            ),
          ]),
        );
        pts.push(...body);
        fruitAt = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
      }
      if (gone >= 1 && !fruiting) {
        continue;
      }
      if (open < 0.35) {
        const size2 =
          lerp(0.45, 1, clamp(front + 0.6 - bl.u)) * lerp(0.5, 1, rise);
        buds.push(budShape(fl, c, w.k, size2, turn));
        continue;
      }
      const f = orchidFace(
        fl,
        c,
        w.k * lerp(1, 0.55, fruiting ? clamp(gone * 2) : gone),
        turn,
        open,
      );
      const wither = clamp((fruiting ? clamp(gone * 2) : gone) * 2);
      if (wither > 0) {
        if (fruiting && clamp(gone * 2) >= 1) {
          // Its withered flower stays at the capsule's tip (judged).
          spent.push(
            filled(
              oval(c, 0.5 * w.k, 0.7 * w.k, 8, turn),
              mix(col.petal!, "#9c835a", 0.8),
            ),
          );
          continue;
        }
        spent.push(
          group({ opacity: 1 - clamp(gone * 2 - 1) }, [
            many(
              [
                ...f.lateralSepals,
                ...f.dorsalSepal,
                ...f.petals,
                ...f.sideLobes,
                ...f.midlobe,
              ],
              mix(col.petal!, "#b59a6a", wither * 0.7),
            ),
          ]),
        );
        continue;
      }
      flowers.push(
        group(
          { key: `flower${bl.j}` },
          faceElements(b, f, Math.max(0.002, 0.04 * w.k), false),
        ),
      );
      pts.push(...f.pts);
      if (shown === undefined && open >= 1) {
        shown = c;
      }
    }
    if (pedicels.length > 0) {
      els.push(
        group(
          { key: "pedicels" },
          pedicels.map((p) =>
            stroked(p, mix(fl.pistilColor, b.stem.color, 0.3), spikeW * 0.6),
          ),
        ),
      );
    }
    if (capsules.length > 0) {
      els.push(group({ key: "capsules" }, capsules));
      anchors["fruit"] = fruitAt!;
    }
    if (spent.length > 0) {
      els.push(group({ key: "spentFlowers" }, spent));
    }
    if (buds.length > 0) {
      els.push(
        group({ key: "buds" }, [
          many(buds, col.bud!),
          ...buds.map((x) =>
            stroked([...x, x[0]!], col.edge!, Math.max(0.002, 0.04 * w.k)),
          ),
        ]),
      );
      pts.push(...buds.flat());
    }
    if (flowers.length > 0) {
      els.push(group({ key: "flowers" }, flowers));
      anchors["flower"] = shown ?? pageOf(w, order.at(-1)!.at);
    }
  } else {
    anchors["top"] = pageOf(w, [0, BRANCH, BRANCH]);
  }
  return { els, pts, anchors };
}
