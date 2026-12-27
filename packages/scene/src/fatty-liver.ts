/**
 * What fatty liver disease is: a person, their whole liver, and beside it
 * one patch of liver cells up close, in rows with blood running between
 * them from a corner to a vein. "course" moves the patch through the
 * years: healthy; fat gathering as drops in the cells; inflamed, some
 * cells swollen and white cells among them; scar between
 * the cells; and cirrhosis, scar ringing lumps of regrown cells. Then how
 * many go on, and how it is usually found (notebooks/assets.md, "What
 * fatty liver disease is").
 *
 * The share written is the share drawn: the cells holding fat are
 * counted among the cells drawn, and the scar is the area inside its own
 * outlines, against the patch's. Up to the scar the count runs back as
 * well as forward, as it can in life; cirrhosis is said to be what
 * mostly can't be undone, as its words say.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, rings, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { borrowed } from "./cycle-place.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { hashed, oval } from "./plant-geom.ts";
import { contourLoops } from "./sessile.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 6;

export const HUE = {
  // The liver figures' own: a hepatocyte's lilac and the liver's brown (atlas.ts).
  cell: "#d9b3d9",
  plate: "#b58fb7",
  nucleus: "#6b4f86",
  blood: "#c98a86",
  redCell: "#a9483f",
  fat: "#fdf8ea",
  swollen: "#f1e6f1",
  whiteCells: "#4f5a96",
  scar: "#8ea4b8",
  stroma: "#efe6d8",
  portalVein: "#7d8fb8",
  artery: "#b8675c",
  duct: "#8fb38a",
  veinWall: "#9a7290",
  flow: "#5e4d63",
  liver: "#a8513f",
  fatty: "#d8a25c",
  cirrhotic: "#a8876a",
  frame: "#b99f93",
  zoom: "#98a2aa",
  lit: "#9a86b4",
  fatDot: "#d6b466",
  inflamedDot: "#a48ccf",
  cirrhosisDot: "#7f93a8",
  glass: "#dfe7ec",
  cap: "#6f8fae",
  screen: "#30363b",
  echo: "#d4d6d8",
} as const;

// ----- When things happen --------------------------------------------------------------------------------

/** From when each count's words are said: as its change to the drawing begins. */
export const WORDS_FROM = [0, 0.1, 1.1, 2.1, 3.1, 4.1, 5.1] as const;
/** Where the patch is on its way, from healthy (0) to cirrhosis (4); it stays there after. */
export const stageOf = (c: number): number => Math.min(c, 4);
const fatIn = (s: number): number => ramp(s, 0.1, 0.9);
const swellIn = (s: number): number => ramp(s, 1.1, 1.9);
const scarIn = (s: number): number => ramp(s, 2.1, 2.9);
const ringIn = (s: number): number => ramp(s, 3.1, 3.9);
/** The patch and the whole liver, drawn to "course" 4, then the count's own pictures. */
const patchIn = (c: number): number => 1 - ramp(c, 4.1, 4.4);
const peopleIn = (c: number): number =>
  ramp(c, 4.3, 4.7) * (1 - ramp(c, 5.1, 5.25));
/** The tests come once the people have gone, in the same place. */
const foundIn = (c: number): number => ramp(c, 5.25, 5.45);

/** The share of cells holding fat in a healthy liver, drawn, and in the fatty one, from "course" 1. */
export const FAT_HEALTHY = 0.02;
export const FAT = 0.4;
/** The usual line: a liver more than 5% fat is called fatty. */
export const FAT_LINE = 0.05;
/** The share of the patch that is scar at "course" 3 and at 4. */
export const SCAR = 0.08;
export const SCAR_RINGED = 0.2;

// ----- The person ------------------------------------------------------------------------------------------

export const PERSON = {
  pose: "stand",
  facing: "front",
  joints: { armL: 14, armR: 14 },
  mood: "calm",
  face: { smile: 0.7, eyes: 0.8 },
  skin: "brown",
  hair: "curly",
  hairColor: "black",
  color: "#8aa7c4",
  pants: "#5d6b7a",
};
const PERSON_AT: Vec = [-6.55, -1.5];
const fromPerson = ([x, y]: Vec): Vec => [PERSON_AT[0] + x, PERSON_AT[1] + y];
const onPerson = (name: string): Vec =>
  fromPerson(
    Person.anchors!(Person.props.parse(PERSON), undefined as never)[name]!,
  );
/** Where the liver is in the body: high on the right of the belly, under the ribs, the person's right. */
export const IN_BODY: Vec = fromPerson([-0.15, 0.15]);
const RING = 0.17;

const person = (): Element[] => [
  group(
    { key: "person", at: PERSON_AT },
    borrowed("liver person", Person, PERSON),
  ),
];

// ----- The whole liver -------------------------------------------------------------------------------------

/**
 * The liver from the front, its right lobe and its left, lent by the
 * library's figure "liver" (HRA, CC BY 4.0), in its pixels, y down.
 */
const RIGHT_LOBE: readonly (readonly [number, number])[] = [
  [306, 48],
  [281, 51],
  [261, 56],
  [236, 65],
  [216, 75],
  [184, 97],
  [148, 133],
  [124, 169],
  [103, 213],
  [84, 268],
  [67, 335],
  [56, 407],
  [48, 495],
  [48, 572],
  [53, 639],
  [66, 721],
  [86, 795],
  [97, 825],
  [110, 850],
  [123, 868],
  [131, 871],
  [138, 868],
  [159, 851],
  [184, 822],
  [250, 753],
  [337, 661],
  [406, 627],
  [436, 613],
  [472, 598],
  [476, 582],
  [480, 530],
  [534, 519],
  [537, 511],
  [543, 474],
  [544, 436],
  [553, 392],
  [564, 354],
  [573, 307],
  [585, 271],
  [603, 229],
  [618, 200],
  [637, 179],
  [580, 154],
  [544, 136],
  [510, 117],
  [457, 85],
  [412, 64],
  [384, 55],
  [361, 50],
  [344, 48],
];
const LEFT_LOBE: readonly (readonly [number, number])[] = [
  [894, 163],
  [863, 167],
  [791, 184],
  [754, 190],
  [705, 195],
  [679, 195],
  [666, 197],
  [652, 207],
  [636, 223],
  [623, 241],
  [612, 261],
  [600, 289],
  [591, 321],
  [576, 391],
  [562, 473],
  [557, 491],
  [555, 511],
  [560, 522],
  [579, 531],
  [594, 542],
  [614, 550],
  [631, 552],
  [648, 549],
  [678, 535],
  [699, 517],
  [735, 482],
  [747, 469],
  [761, 453],
  [798, 399],
  [822, 369],
  [846, 340],
  [872, 313],
  [879, 303],
  [924, 263],
  [943, 233],
  [952, 203],
  [952, 193],
  [947, 174],
  [937, 167],
  [921, 163],
];
/** Where the two lobes meet, along the ligament between them. */
const DIVIDE: readonly (readonly [number, number])[] = [
  [650, 162],
  [616, 203],
  [592, 254],
  [573, 307],
  [553, 392],
  [543, 474],
  [537, 511],
  [528, 545],
];
const LIVER_K = 3.3 / 905;
const LIVER_C: Vec = [-3.4, 0.8];
const LIVER_PX: Vec = [500, 460];
const fromPixel = ([px, py]: readonly [number, number]): Vec => [
  LIVER_C[0] + (px - LIVER_PX[0]) * LIVER_K,
  LIVER_C[1] - (py - LIVER_PX[1]) * LIVER_K,
];
/** Each lobe's outline with a point between each two, so its edge can be drawn lumpy. */
const finer = (l: readonly (readonly [number, number])[]): Vec[] =>
  l.flatMap((p, i): Vec[] => {
    const [a, b] = [fromPixel(p), fromPixel(l[(i + 1) % l.length]!)];
    return [0, 1, 2].map((k): Vec => [
      lerp(a[0], b[0], k / 3),
      lerp(a[1], b[1], k / 3),
    ]);
  });
const LOBES = [finer(RIGHT_LOBE), finer(LEFT_LOBE)];
/** Where the patch is taken from: on the left lobe. */
const TAKEN: Vec = fromPixel([780, 300]);
const TAKEN_HALF = 0.12;

/** How big the liver is drawn: a little larger with fat, smaller with cirrhosis. */
const liverScale = (s: number): number =>
  1 + 0.06 * fatIn(s) - 0.13 * ringIn(s);
const inLiver = (p: Vec, s: number): Vec => {
  const k = liverScale(s);
  return [
    LIVER_C[0] + (p[0] - LIVER_C[0]) * k,
    LIVER_C[1] + (p[1] - LIVER_C[1]) * k,
  ];
};
export const liverColor = (s: number): string =>
  mix(
    mix(HUE.liver, HUE.fatty, fatIn(s)),
    HUE.cirrhotic,
    0.3 * scarIn(s) + 0.7 * ringIn(s),
  );
/** Inside a loop, by the even-odd rule. */
const within = (l: readonly Vec[], p: Vec): boolean => {
  let inside = false;
  for (let i = 0, j = l.length - 1; i < l.length; j = i++) {
    const [a, b] = [l[i]!, l[j]!];
    if (a[1] > p[1] !== b[1] > p[1]) {
      const x = a[0] + ((p[1] - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
      if (p[0] < x) {
        inside = !inside;
      }
    }
  }
  return inside;
};
/** Each lobe's outline at even steps along it, with how far out each point goes in cirrhosis: in rounded scallops of uneven width, so the edge is smooth and bumpy. */
const EDGES: readonly { at: Vec; out: Vec }[][] = LOBES.map((l, n) => {
  const len = l.map((p, i) => {
    const q = l[(i + 1) % l.length]!;
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  });
  const total = len.reduce((a, b) => a + b, 0);
  const steps = Math.round(total / 0.03);
  const area = l.reduce((a, [x, y], i) => {
    const [u, v] = l[(i + 1) % l.length]!;
    return a + x * v - u * y;
  }, 0);
  const pointAt = (t: number): Vec => {
    let [i, rest] = [0, t];
    while (rest > len[i]!) {
      rest -= len[i]!;
      i = (i + 1) % l.length;
    }
    const [a, b] = [l[i]!, l[(i + 1) % l.length]!];
    const k = rest / len[i]!;
    return [lerp(a[0], b[0], k), lerp(a[1], b[1], k)];
  };
  // Where each scallop ends along the edge: 0.2 to 0.4 apart.
  const ends = [0];
  while (ends.at(-1)! < total) {
    ends.push(ends.at(-1)! + 0.2 + 0.2 * hashed(ends.length + 50 * n, 43));
  }
  const scale = total / ends.at(-1)!;
  const points = Array.from({ length: steps }, (_, k) =>
    pointAt((k * total) / steps),
  );
  return points.map((p, k) => {
    const t = (k * total) / steps / scale;
    const m = ends.findIndex((e) => e > t);
    const u = (t - ends[m - 1]!) / (ends[m]! - ends[m - 1]!);
    const [a, b] = [points[(k + steps - 1) % steps]!, points[(k + 1) % steps]!];
    const [tx, ty] = [b[0] - a[0], b[1] - a[1]];
    const tl = Math.hypot(tx, ty);
    const side = area > 0 ? 1 : -1;
    const h = 0.05 * libm.sin(Math.PI * u);
    return { at: p, out: [((side * ty) / tl) * h, ((-side * tx) / tl) * h] };
  });
});
/** The lumps over a cirrhotic liver's face, of uneven sizes, none over another and all inside its edge. */
export const BUMPS: readonly (readonly [number, number, number])[] = (() => {
  const out: [number, number, number][] = [];
  for (let k = 0; k < 2400 && out.length < 400; k++) {
    const p: Vec = [-5.1 + 3.6 * hashed(k, 47), -0.6 + 3.0 * hashed(k, 53)];
    const r = 0.05 + 0.08 * hashed(k, 59);
    const inside = [0, 1, 2, 3, 4, 5].every((n) => {
      const a = (n * Math.PI) / 3;
      const q: Vec = [
        p[0] + 1.1 * r * libm.cos(a),
        p[1] + 1.1 * r * libm.sin(a),
      ];
      return LOBES.some((l) => within(l, q));
    });
    if (
      inside &&
      out.every(([x, y, rr]) => Math.hypot(x - p[0], y - p[1]) > r + rr + 0.012)
    ) {
      out.push([p[0], p[1], r]);
    }
  }
  return out;
})();

const wholeLiver = (s: number): Element[] => {
  const color = liverColor(s);
  const lump = ringIn(s);
  const edge = (l: readonly { at: Vec; out: Vec }[]): Vec[] =>
    l.map(({ at, out }) =>
      inLiver([at[0] + lump * out[0], at[1] + lump * out[1]], s),
    );
  const k = liverScale(s);
  const bump = (shift: number, size: number) =>
    BUMPS.map(([x, y, r]) => {
      const q = inLiver([x - shift * r, y + shift * r], s);
      return [q[0], q[1], size * r * k] as const;
    });
  return [
    group({ key: "organ" }, [
      facets(EDGES.map(edge), color, { key: "lobes" }),
      ...(lump > 0.03
        ? [
            group({ key: "bumps", opacity: Math.round(1000 * lump) / 1000 }, [
              dots(bump(0, 1), mix(color, "#6f5440", 0.3), { key: "lumps" }),
              dots(bump(0.25, 0.6), mix(color, "#fff4e0", 0.14), {
                key: "shine",
              }),
            ]),
          ]
        : []),
      strokes(
        [DIVIDE.map((p) => inLiver(fromPixel(p), s))],
        mix(color, "#5a3a2a", 0.35),
        0.03,
        {
          key: "divide",
        },
      ),
    ]),
  ];
};

// ----- The patch -------------------------------------------------------------------------------------------

export const PATCH = { x0: -0.75, y0: -1.75, x1: 6.95, y1: 1.85 } as const;
const MID_Y = (PATCH.y0 + PATCH.y1) / 2;
const PATCH_W = PATCH.x1 - PATCH.x0;
const PATCH_AREA = PATCH_W * (PATCH.y1 - PATCH.y0);
/** Where blood comes in, at a corner of the lobule: a vein, an artery and a bile duct (the figure "portal_triad"). */
export const TRIAD: Vec = [PATCH.x0 + 0.6, MID_Y];
export const TRIAD_R = 0.42;
/** Where it leaves: the vein at the lobule's middle. */
export const VEIN: Vec = [PATCH.x1 - 0.5, MID_Y];
export const VEIN_R = 0.3;

const ROWS = 6;
/** How far along the patch a point is, from the corner (0) to the vein (1): the rows draw together toward the vein. */
const along = (x: number): number => (x - PATCH.x0) / PATCH_W;
const rowY = (j: number, x: number): number => {
  const left =
    PATCH.y0 + 0.32 + (j * (PATCH.y1 - PATCH.y0 - 0.64)) / (ROWS - 1);
  return (
    MID_Y +
    (left - MID_Y) * (1 - 0.22 * along(x)) +
    0.05 * libm.sin(2.1 * x + 1.3 * j)
  );
};
const halfAt = (x: number): number => 0.2 * (1 - 0.22 * along(x));

/** One liver cell: its place in its row, its outline, and its order among the cells that take up fat. */
interface Cell {
  readonly i: number;
  readonly row: number;
  readonly at: Vec;
  readonly outline: readonly Vec[];
  readonly hw: number;
  readonly hh: number;
}
const INSET = 0.024;
export const CELLS: readonly Cell[] = (() => {
  const out: Cell[] = [];
  for (let j = 0; j < ROWS; j++) {
    const xs = [PATCH.x0 + 0.06];
    while (xs.at(-1)! < PATCH.x1 - 0.4) {
      const x = xs.at(-1)!;
      xs.push(
        x +
          0.54 *
            (1 - 0.15 * along(x)) *
            (0.85 + 0.3 * hashed(xs.length + 40 * j, 7)),
      );
    }
    xs[xs.length - 1] = PATCH.x1 - 0.06;
    for (let k = 0; k + 1 < xs.length; k++) {
      const [a, b] = [xs[k]! + INSET, xs[k + 1]! - INSET];
      const m = (a + b) / 2;
      const at: Vec = [m, rowY(j, m)];
      if (
        Math.hypot(at[0] - TRIAD[0], at[1] - TRIAD[1]) < TRIAD_R + 0.36 ||
        Math.hypot(at[0] - VEIN[0], at[1] - VEIN[1]) < VEIN_R + 0.3
      ) {
        continue;
      }
      const top = (x: number): Vec => [x, rowY(j, x) + halfAt(x) - INSET];
      const bottom = (x: number): Vec => [x, rowY(j, x) - halfAt(x) + INSET];
      out.push({
        i: out.length,
        row: j,
        at,
        outline: [bottom(a), bottom(m), bottom(b), top(b), top(m), top(a)],
        hw: (b - a) / 2,
        hh: halfAt(m) - INSET,
      });
    }
  }
  return out;
})();
/** The order the cells take up fat in: a fixed shuffle, so a cell that holds fat keeps it as the count goes on. */
const FAT_ORDER: readonly number[] = CELLS.map((c) => c.i).sort(
  (a, b) => hashed(a, 11) - hashed(b, 11),
);
const fatRank = new Map(FAT_ORDER.map((i, r) => [i, r]));

// ----- Scar, as outlines -----------------------------------------------------------------------------------

/**
 * The lumps of regrown cells in cirrhosis: each a middle and a radius, of
 * uneven sizes, some running on past the patch's edge. Scar rings each, and
 * between them a way is left for the blood, which bends round them. No
 * lump's ring reaches another's cells, and none comes within a tenth of the
 * way the blood takes.
 */
export const LUMPS: readonly (readonly [number, number, number])[] = [
  [-0.5, 1.111, 0.5],
  [0.95, 0.95, 0.55],
  [2.34, 0.714, 0.68],
  [3.55, 1.167, 0.5],
  [4.9, 0.788, 0.68],
  [6.25, 1.021, 0.5],
  [7.0, 1.701, 0.4],
  [-0.35, -1.051, 0.5],
  [1.06, -0.756, 0.68],
  [2.3, -1.122, 0.5],
  [3.62, -0.603, 0.68],
  [4.95, -0.914, 0.52],
  [6.3, -0.981, 0.55],
  [-0.1, 1.9, 0.25],
  [0.15, -1.8, 0.25],
  [0.65, 1.9, 0.3],
  [0.9, -1.8, 0.25],
  [1.4, 1.9, 0.3],
  [1.65, -1.8, 0.3],
  [2.15, 1.9, 0.3],
  [2.9, 1.9, 0.3],
  [2.9, -1.8, 0.25],
  [3.65, -1.8, 0.36],
  [4.15, 1.9, 0.3],
  [4.4, -1.8, 0.25],
  [4.9, 1.9, 0.3],
  [5.15, -1.8, 0.25],
  [5.65, 1.9, 0.3],
  [5.9, -1.8, 0.25],
  [6.9, -1.8, 0.3],
];
/** How far a point is outside the nearest lump's edge, or, inside one, how deep: below 0. */
const lumpEdge = (p: Vec): number => {
  let inside = 0;
  let out = Infinity;
  for (const [x, y, r] of LUMPS) {
    const e = Math.hypot(p[0] - x, p[1] - y) - r;
    if (e < 0) {
      inside = Math.min(inside, e);
    } else {
      out = Math.min(out, e);
    }
  }
  return inside < 0 ? inside : out;
};

/** The way the blood takes from the corner to the vein: along the middle way between the rows in health, bent round the lumps in cirrhosis. */
const FLOW_FROM = TRIAD[0] + TRIAD_R + 0.15;
const FLOW_TO = VEIN[0] - VEIN_R - 0.2;
const bend = (x: number): number => {
  const u = (x - FLOW_FROM) / (FLOW_TO - FLOW_FROM);
  return (
    0.38 *
    libm.sin(Math.PI * u) *
    libm.sin((2 * Math.PI * (x - FLOW_FROM)) / 2.56)
  );
};
interface Scarring {
  /** Half the width of the strands along the ways between the rows. */
  readonly strand: number;
  /** How far the strands have run from the corner and the vein. */
  readonly reach: number;
  /** How wide the scar round the corner and the vein is. */
  readonly wide: number;
  /** How wide the rings round the lumps have grown. */
  readonly ring: number;
  /** How far short of its full size each lump still is: they grow as the blood's way bends round them. */
  readonly short: number;
}
/** The scar at each stage: strands first, run out from the corner and the vein; then rings round the lumps, as the strands give way to them. */
const scarringAt = (s: number, h3: number, w4: number): Scarring => ({
  strand: h3 * scarIn(s) * (1 - ramp(ringIn(s), 0.3, 1)),
  reach: 0.3 + 2.1 * scarIn(s),
  wide: 1.3 * h3 * scarIn(s),
  ring: w4 * ringIn(s),
  short: LUMP_GROWTH * (1 - ringIn(s)),
});
/** How much smaller the lumps are as they begin than when grown. */
const LUMP_GROWTH = 0.2;
/** Half the way between rows `j` and `j + 1`, at `x`. */
const gapY = (j: number, x: number): number =>
  (rowY(j, x) + rowY(j + 1, x)) / 2;
/** The ways between the rows that scar runs along: all but the middle one, which the blood takes to the vein. */
const STRANDED = [0, 1, 3, 4] as const;
/** What scar at a point depends on, whatever the stage: how far it is from a way between the rows that scar runs along, from a lump's edge, from the corner's vessels and from the vein. */
const placeOf = (
  p: Vec,
  gaps: readonly number[] = STRANDED.map((j) => gapY(j, p[0])),
): readonly [number, number, number, number] => {
  let gap = Infinity;
  for (const y of gaps) {
    gap = Math.min(gap, Math.abs(p[1] - y));
  }
  return [
    gap,
    lumpEdge(p),
    Math.hypot(p[0] - TRIAD[0], p[1] - TRIAD[1]),
    Math.hypot(p[0] - VEIN[0], p[1] - VEIN[1]),
  ];
};
/** Scar's field at a place: above 0 inside the scar. */
const scarFrom = (
  gap: number,
  edge: number,
  dt: number,
  dv: number,
  k: Scarring,
): number => {
  const reached = clamp((k.reach - Math.min(dt, dv)) / 0.8);
  // Each part only once it has begun, so none is ever near scar that isn't there; and none inside the corner or the vein, which are drawn over it, so the share counts only scar that is seen.
  const outside = Math.min(dt - TRIAD_R, dv - VEIN_R);
  const strand =
    k.strand > 0 ? Math.min(k.strand * reached - gap, outside) : -1;
  const e = edge + k.short;
  const ring =
    k.ring > 0 ? Math.min(e < 0 ? e : Math.min(e, k.ring - e), outside) : -1;
  const around = (d: number, r: number): number =>
    Math.min(r + k.wide - d, d - r);
  return Math.max(strand, ring, around(dt, TRIAD_R), around(dv, VEIN_R));
};
const unscarred = (k: Scarring): boolean =>
  k.strand <= 0 && k.ring <= 0 && k.wide <= 0;
const scarField = (p: Vec, k: Scarring): number =>
  unscarred(k) ? -1 : scarFrom(...placeOf(p), k);
const SCAR_STEP = 0.025;
const COLS = Math.round(PATCH_W / SCAR_STEP);
const ROWS_OF_GRID = Math.round((PATCH.y1 - PATCH.y0) / SCAR_STEP);
const gridPoint = (i: number, j: number): Vec => [
  PATCH.x0 + (i * PATCH_W) / COLS,
  PATCH.y0 + (j * (PATCH.y1 - PATCH.y0)) / ROWS_OF_GRID,
];
/** Each grid point's place, found once: the stages differ only in how it is weighed. */
let places: Float64Array | undefined;
const placesOnGrid = (): Float64Array => {
  if (places === undefined) {
    places = new Float64Array((COLS + 1) * (ROWS_OF_GRID + 1) * 4);
    for (let i = 0; i <= COLS; i++) {
      // The ways between the rows, once a column.
      const x = gridPoint(i, 0)[0];
      const gaps = STRANDED.map((j) => gapY(j, x));
      for (let j = 0; j <= ROWS_OF_GRID; j++) {
        places.set(placeOf(gridPoint(i, j), gaps), (j * (COLS + 1) + i) * 4);
      }
    }
  }
  return places;
};
const scarLoops = (k: Scarring): Vec[][] => {
  if (unscarred(k)) {
    return [];
  }
  const g = placesOnGrid();
  return contourLoops(COLS, ROWS_OF_GRID, (i, j) => {
    const o = (j * (COLS + 1) + i) * 4;
    return scarFrom(g[o]!, g[o + 1]!, g[o + 2]!, g[o + 3]!, k);
  })
    .map((l) =>
      P.simplifiedLoop(
        l.map(([i, j]) => gridPoint(i, j)),
        0.003,
      ),
    )
    .filter((l) => l.length >= 3);
};
/** The area inside loops that wind round it, holes taken away. */
export const areaOf = (ls: readonly (readonly Vec[])[]): number =>
  ls.reduce(
    (sum, l) =>
      sum +
      l.reduce((a, [x, y], i) => {
        const [u, v] = l[(i + 1) % l.length]!;
        return a + (x * v - u * y) / 2;
      }, 0),
    0,
  );
/** The strands' half width (`s` below 4), or the rings' full width (4), that makes `share` of the patch scar, found by halving. */
export const widthFor = (share: number, s: number, h3: number): number => {
  let [lo, hi] = [0, 0.6];
  for (let n = 0; n < 24; n++) {
    const mid = (lo + hi) / 2;
    const k = s >= 4 ? scarringAt(s, h3, mid) : scarringAt(s, mid, 0);
    if (areaOf(scarLoops(k)) / PATCH_AREA < share) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2;
};
/**
 * The strands' half width at "course" 3 and the rings' full width at 4,
 * found by halving with `widthFor` so that the scar is SCAR and
 * SCAR_RINGED of the patch, and written down: nothing is solved while it
 * plays. A test holds each to its share.
 */
export const SCAR_WIDTHS: readonly [number, number] = [0.050606, 0.088167];
const scarWidths = (): readonly [number, number] => SCAR_WIDTHS;

// ----- The cells in cirrhosis ------------------------------------------------------------------------------

/** How much of a lump a cell takes, the blood between them counted: about a row cell's share of the rows. */
const CELL_ROOM = 0.11;
/** Where a cell is in cirrhosis: the lump it is packed into, its place there, its size and how it is turned. */
interface Packing {
  readonly lump: number;
  readonly at: Vec;
  readonly r: number;
  readonly turn: number;
}
const inPatch = (p: Vec, margin: number): boolean =>
  p[0] > PATCH.x0 + margin &&
  p[0] < PATCH.x1 - margin &&
  p[1] > PATCH.y0 + margin &&
  p[1] < PATCH.y1 - margin;
/** The places in a lump, nearest its middle first: packed edge to edge, each lump turned its own way and each cell a little off its place, so none are in rows. */
const packedIn = (
  [x, y, r]: readonly [number, number, number],
  l: number,
  d: number,
): { at: Vec; r: number }[] => {
  const cr = (0.97 * d) / Math.sqrt(3);
  const turn = (Math.PI / 3) * hashed(l, 17);
  const [c, sn] = [libm.cos(turn), libm.sin(turn)];
  const shift: Vec = [d * (hashed(l, 29) - 0.5), d * (hashed(l, 31) - 0.5)];
  const out: { at: Vec; r: number }[] = [];
  const n = Math.ceil(r / d) + 1;
  for (let a = -n; a <= n; a++) {
    for (let b = -n; b <= n; b++) {
      const u = d * (a + b / 2) + shift[0];
      const v = ((d * Math.sqrt(3)) / 2) * b + shift[1];
      const k = out.length + 97 * l;
      const at: Vec = [
        x + c * u - sn * v + 0.05 * d * (hashed(k, 37) - 0.5),
        y + sn * u + c * v + 0.05 * d * (hashed(k, 41) - 0.5),
      ];
      if (Math.hypot(at[0] - x, at[1] - y) + 0.9 * cr <= r - 0.03) {
        out.push({ at, r: cr });
      }
    }
  }
  return out
    .filter((p) => inPatch(p.at, 0.8 * p.r))
    .toSorted(
      (p, q) =>
        Math.hypot(p.at[0] - x, p.at[1] - y) -
        Math.hypot(q.at[0] - x, q.at[1] - y),
    );
};
/** Where a cell is looked at for scar: its middle and a little way out each side. A cell is lost to scar once scar covers any of them. */
export const PROBES: readonly Vec[] = [
  [0, 0],
  [0.08, 0],
  [-0.08, 0],
  [0, 0.08],
  [0, -0.08],
];
/** Whether scar has covered any of a cell's probes in its row by stage `s`, up to 3: such a cell is lost, and no lump takes it. Strands only widen, so a cell once lost stays lost. */
const lostToStrands = (c: Cell, s: number): boolean => {
  const k = scarringAt(s, SCAR_WIDTHS[0], 0);
  return (
    !unscarred(k) &&
    PROBES.some(([dx, dy]) => scarField([c.at[0] + dx, c.at[1] + dy], k) > 0)
  );
};
/**
 * Each cell a lump takes in cirrhosis, and where: the lumps take the cells
 * nearest them, those inside first, as many as they have room for in the
 * patch, packed with no rows; a cell no lump takes is lost.
 */
export const PACKED: ReadonlyMap<number, Packing> = (() => {
  // How many cells each lump has room for: its area inside the patch over a cell's share.
  const room = LUMPS.map(([x, y, r]) => {
    let inside = 0;
    for (let u = -r; u <= r; u += 0.02) {
      for (let v = -r; v <= r; v += 0.02) {
        if (u * u + v * v <= r * r && inPatch([x + u, y + v], 0)) {
          inside += 0.0004;
        }
      }
    }
    return Math.round(inside / CELL_ROOM);
  });
  // The cells nearest each lump, those inside it first.
  const nearest = CELLS.map((c) => {
    let [best, e] = [0, Infinity];
    LUMPS.forEach(([x, y, r], l) => {
      const d = Math.hypot(c.at[0] - x, c.at[1] - y) - r;
      if (d < e) {
        [best, e] = [l, d];
      }
    });
    return { c, lump: best, e };
  })
    .filter((x) => x.e < 0.6 && !lostToStrands(x.c, 3))
    .sort((a, b) => a.e - b.e || a.c.i - b.c.i);
  const taken = LUMPS.map((): Cell[] => []);
  for (const { c, lump } of nearest) {
    if (taken[lump]!.length < room[lump]!) {
      taken[lump]!.push(c);
    }
  }
  // Each cell to the spot at its own side of the lump, so none crosses another to get there.
  const out = new Map<number, Packing>();
  taken.forEach((cs, l) => {
    if (cs.length === 0) {
      return;
    }
    const [x, y] = LUMPS[l]!;
    // As far apart as they can be and all fit, so each lump is full.
    let d = 0.5;
    while (d > 0.27 && packedIn(LUMPS[l]!, l, d).length < cs.length) {
      d -= 0.005;
    }
    const spots = packedIn(LUMPS[l]!, l, d);
    const angle = (p: Vec): number => libm.atan2(p[1] - y, p[0] - x);
    // A lump cut by the patch's edge may hold fewer than it took; the nearest stay.
    const byAngle = cs
      .slice(0, spots.length)
      .toSorted((a, b) => angle(a.at) - angle(b.at));
    // The cells taken spread out together, middles and sizes alike, until the outermost meets the lump's edge or the patch's: packed, and filling it.
    const [, , r] = LUMPS[l]!;
    const kept = spots.slice(0, cs.length);
    const reach = Math.max(
      ...kept.map((p) => Math.hypot(p.at[0] - x, p.at[1] - y) + 0.93 * p.r),
    );
    let grow = Math.min(1.6, (r - 0.03) / reach);
    const spread = (p: { at: Vec; r: number }, g: number) => ({
      at: [x + g * (p.at[0] - x), y + g * (p.at[1] - y)] as Vec,
      r: g * p.r,
    });
    while (
      grow > 1 &&
      kept.some((p) => {
        const q = spread(p, grow);
        return !inPatch(q.at, 0.8 * q.r);
      })
    ) {
      grow -= 0.01;
    }
    const places = kept
      .map((p) => spread(p, Math.max(1, grow)))
      .toSorted((a, b) => angle(a.at) - angle(b.at));
    byAngle.forEach((c, k) => {
      out.set(c.i, {
        lump: l,
        at: places[k]!.at,
        r: places[k]!.r * (0.94 + 0.06 * hashed(c.i, 19)),
        turn: (Math.PI / 3) * hashed(c.i, 23),
      });
    });
  });
  return out;
})();
/** The cells that hold fat in cirrhosis: the same share of those left, the ones that took it up first. */
const FAT_PACKED: ReadonlySet<number> = new Set(
  FAT_ORDER.filter((i) => PACKED.has(i)).slice(
    0,
    Math.round(FAT * PACKED.size),
  ),
);

/** The patch at one stage: the scar, which cells are drawn and where, and each one's fat. */
interface Patch {
  readonly scar: readonly Vec[][];
  readonly scarring: Scarring;
  readonly cells: readonly {
    readonly cell: Cell;
    readonly at: Vec;
    /** Half its width and height as drawn. */
    readonly hw: number;
    readonly hh: number;
    /** How much of its size is left: a cell no lump takes shrinks away. */
    readonly left: number;
    /** How far it has turned from its row's shape to its lump's. */
    readonly packed: number;
    readonly fat: number;
    readonly swell: number;
  }[];
}
const PATCHES = new Map<number, Patch>();
/** The four cells that swell and are hurt, near the vein, none holding fat or lost: written down so nothing is looked for as it plays. `swollenFound` gives the rule they were chosen by, and a test holds them to it. */
export const SWOLLEN: readonly number[] = [35, 25, 22, 36];
export const swollen = (): readonly number[] => SWOLLEN;
/** Cells two thirds of the way to the vein, holding no fat at any stage, clear of the strands and taken by a lump, picked by a hash. */
export const swollenFound = (): readonly number[] => {
  const [h3] = scarWidths();
  const strands = scarringAt(3, h3, 0);
  const n1 = Math.round(FAT * CELLS.length);
  return CELLS.filter(
    (c) =>
      along(c.at[0]) > 0.5 &&
      along(c.at[0]) < 0.85 &&
      fatRank.get(c.i)! >= n1 + 4 &&
      PACKED.has(c.i) &&
      !FAT_PACKED.has(c.i) &&
      scarField(c.at, strands) < -0.12,
  )
    .sort((a, b) => hashed(a.i, 5) - hashed(b.i, 5))
    .slice(0, 4)
    .map((c) => c.i);
};
/** A cell no lump takes is gone once it has shrunk to this much of its size. */
const GONE = 0.04;
/** Where a cell is drawn at stage `s`, or would be: in its row, or on its way to its lump. */
export const cellAt = (c: Cell, s: number): Vec => {
  const k = PACKED.get(c.i);
  const m = ringIn(s);
  return k === undefined
    ? c.at
    : [lerp(c.at[0], k.at[0], m), lerp(c.at[1], k.at[1], m)];
};
/** The lump a cell is packed into in cirrhosis, if any. */
export const lumpOf = (c: Cell): number | undefined => PACKED.get(c.i)?.lump;
export function patchAt(s: number): Patch {
  const known = PATCHES.get(s);
  if (known !== undefined) {
    return known;
  }
  // Where the scar will be weighed is found at the first drawing, healthy or not, so none waits on it as it plays.
  placesOnGrid();
  const [h3, w4] = scarWidths();
  const scarring = scarringAt(s, h3, w4);
  const m = ringIn(s);
  const n0 = Math.max(1, Math.round(FAT_HEALTHY * CELLS.length));
  const n1 = Math.round(FAT * CELLS.length);
  const n = lerp(n0, n1, fatIn(s));
  const cells = CELLS.flatMap((cell) => {
    const k = PACKED.get(cell.i);
    // A cell no lump takes shrinks away as the lumps form.
    const left = k === undefined ? 1 - ramp(m, 0, 0.45) : 1;
    const at = cellAt(cell, s);
    if (left < GONE || lostToStrands(cell, Math.min(s, 3))) {
      return [];
    }
    const fat = clamp(n - fatRank.get(cell.i)!);
    const r = k === undefined ? 0 : 0.97 * k.r;
    return [
      {
        cell,
        at,
        hw: k === undefined ? cell.hw : lerp(cell.hw, r, m),
        hh: k === undefined ? cell.hh : lerp(cell.hh, r, m),
        left,
        packed: k === undefined ? 0 : m,
        fat:
          k === undefined ? fat : lerp(fat, FAT_PACKED.has(cell.i) ? 1 : 0, m),
        swell: swollen().includes(cell.i) ? swellIn(s) : 0,
      },
    ];
  });
  const p: Patch = { scar: scarLoops(scarring), scarring, cells };
  if (PATCHES.size > 128) {
    PATCHES.clear();
  }
  PATCHES.set(s, p);
  return p;
}
/** A drawn cell holds fat when its drop is drawn. */
const DROP = 0.05;
/** The share of the cells drawn that hold fat, and of the patch that is scar. */
export const fatShare = (s: number): number => {
  const p = patchAt(s);
  return p.cells.filter((c) => c.fat > DROP).length / p.cells.length;
};
export const scarShare = (s: number): number =>
  areaOf(patchAt(s).scar) / PATCH_AREA;

/** The corners of a cell's shape in a lump, in the order of its row shape's: bottom left, bottom, bottom right, top right, top, top left. */
const HEX = [210, 270, 330, 30, 90, 150].map((d) => (d * Math.PI) / 180);
const cellOutline = (c: Patch["cells"][number]): Vec[] => {
  const k = PACKED.get(c.cell.i);
  const grow = c.left * (1 + 0.3 * c.swell * (1 - 0.6 * c.packed));
  const round = 0.6 * c.swell;
  return c.cell.outline.map((p, i): Vec => {
    const row: Vec = [p[0] - c.cell.at[0], p[1] - c.cell.at[1]];
    const lump: Vec =
      k === undefined
        ? row
        : [k.r * libm.cos(HEX[i]! + k.turn), k.r * libm.sin(HEX[i]! + k.turn)];
    const [ox, oy] = [
      lerp(row[0], lump[0], c.packed),
      lerp(row[1], lump[1], c.packed),
    ];
    const a = (i / c.cell.outline.length) * 2 * Math.PI + Math.PI * 1.25;
    const [ex, ey] = [c.hw * libm.cos(a) * 1.1, c.hh * libm.sin(a) * 1.1];
    return [
      c.at[0] + grow * lerp(ox, ex, round),
      c.at[1] + grow * lerp(oy, ey, round),
    ];
  });
};
const dropOf = (
  c: Patch["cells"][number],
  s: number,
): readonly [number, number, number] => {
  const r =
    Math.min(c.hw, c.hh) * 0.85 * c.fat * (0.45 + 0.55 * fatIn(s)) * c.left;
  return [c.at[0] - 0.2 * c.hw * c.fat * c.left, c.at[1], r];
};
const nucleusOf = (
  c: Patch["cells"][number],
): readonly [number, number, number] => {
  const push = c.fat > DROP ? c.fat : 0;
  return [
    c.at[0] + 0.58 * c.hw * push * c.left,
    c.at[1] + 0.25 * c.hh * push * c.left,
    0.05 * c.left,
  ];
};

/** Red blood cells in the ways between the rows, fewer getting through in cirrhosis. */
const RED: readonly Vec[] = (() => {
  const out: Vec[] = [];
  for (let j = 0; j + 1 < ROWS; j++) {
    for (let k = 0; k < 9; k++) {
      const x =
        PATCH.x0 + 1.15 + k * 0.72 + 0.3 * (hashed(k + 10 * j, 2) - 0.5);
      const p: Vec = [x, gapY(j, x)];
      if (
        x < PATCH.x1 - 0.2 &&
        Math.hypot(p[0] - VEIN[0], p[1] - VEIN[1]) > VEIN_R + 0.2
      ) {
        out.push(p);
      }
    }
  }
  return out;
})();
/** Where the white cells gather, by the swollen cells: in the way beside each in the rows, and at its edge in its lump. */
const immuneAt = (s: number): Vec[] => {
  const m = ringIn(s);
  return swollen()
    .slice(0, 3)
    .flatMap((i) => {
      const c = CELLS[i]!;
      const k = PACKED.get(i)!;
      const at = cellAt(c, s);
      const x = c.at[0] + 0.32;
      const between =
        (rowY(c.row, x) + rowY(c.row < ROWS - 1 ? c.row + 1 : c.row - 1, x)) /
        2;
      return [0, 1, 2, 3].map((n): Vec => {
        const wobble = 0.03 * (n % 2 ? 1 : -1);
        const row: Vec = [
          x + 0.1 * (n - 1.5) - c.at[0],
          between + wobble - c.at[1],
        ];
        const lump: Vec = [0.1 * (n - 1.5), k.r + 0.07 + wobble];
        return [
          at[0] + lerp(row[0], lump[0], m),
          at[1] + lerp(row[1], lump[1], m),
        ];
      });
    });
};

/** The way the blood runs, from the corner to the vein: along the middle way between the rows, bent round the lumps in cirrhosis. */
export const flowAt = (s: number): Vec[] => {
  const m = ringIn(s);
  return Array.from({ length: 24 }, (_, i): Vec => {
    const x = lerp(FLOW_FROM, FLOW_TO, i / 23);
    return [x, lerp(gapY(2, x), MID_Y + bend(x), m)];
  });
};
/** How wide the blood's arrow is drawn: thinner in cirrhosis, as less gets through. */
export const flowWidth = (s: number): number => 0.045 - 0.023 * ringIn(s);

const triad = (): Element[] => [
  group({ key: "triad" }, [
    facets([oval(TRIAD, TRIAD_R, TRIAD_R, 36)], HUE.stroma, { key: "stroma" }),
    facets(
      [oval([TRIAD[0] - 0.06, TRIAD[1] + 0.09], 0.17, 0.13, 28)],
      HUE.portalVein,
      {
        key: "portalVein",
      },
    ),
    dots([[TRIAD[0] + 0.18, TRIAD[1] - 0.12, 0.075]], HUE.artery, {
      key: "hepaticArtery",
    }),
    dots([[TRIAD[0] - 0.12, TRIAD[1] - 0.19, 0.075]], HUE.duct, {
      key: "bileDuct",
    }),
    dots([[TRIAD[0] - 0.12, TRIAD[1] - 0.19, 0.035]], HUE.stroma, {
      key: "ductLumen",
    }),
  ]),
];
const vein = (): Element[] => [
  group({ key: "centralVein" }, [
    dots([[VEIN[0], VEIN[1], VEIN_R]], HUE.veinWall, { key: "wall" }),
    dots([[VEIN[0], VEIN[1], VEIN_R - 0.05]], HUE.blood, { key: "lumen" }),
  ]),
];

const arrowHead = (end: Vec, before: Vec, size: number): Vec[] => {
  const a = libm.atan2(end[1] - before[1], end[0] - before[0]);
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return [
    [end[0], end[1]],
    [end[0] - size * c + 0.55 * size * s, end[1] - size * s - 0.55 * size * c],
    [end[0] - size * c - 0.55 * size * s, end[1] - size * s + 0.55 * size * c],
  ];
};

const patch = (c: number): Element[] => {
  const s = stageOf(c);
  const p = patchAt(s);
  const m = ringIn(s);
  const plain = p.cells.filter((x) => x.swell <= 0.03);
  const swelled = p.cells.filter((x) => x.swell > 0.03);
  const fat = p.cells.filter((x) => x.fat > DROP);
  // Fewer blood cells get through in cirrhosis, and none is drawn in a lump, among its packed cells.
  const red = RED.filter(
    (q, i) =>
      hashed(i, 9) < 1 - 0.55 * m &&
      scarField(q, p.scarring) < -0.02 &&
      (m < 0.3 || lumpEdge(q) > 0.03),
  );
  const flow = flowAt(s);
  const immune = immuneAt(s).filter(
    (_, k) => k % 4 < Math.round(4 * swellIn(s)),
  );
  const frame = box(PATCH.x0, PATCH.y0, PATCH.x1, PATCH.y1);
  return [
    group({ key: "closeUp" }, [
      facets([frame], HUE.blood, { key: "blood" }),
      dots(
        red.map((q) => [q[0], q[1], 0.055] as const),
        HUE.redCell,
        { key: "redCells" },
      ),
      facets(
        plain.map((x) => cellOutline(x)),
        HUE.cell,
        { key: "cells" },
      ),
      dots(plain.map(nucleusOf), HUE.nucleus, { key: "nuclei" }),
      ...(fat.length > 0
        ? [
            dots(
              fat.map((x) => dropOf(x, s)),
              HUE.fat,
              { key: "fat" },
            ),
          ]
        : []),
      ...(swelled.length > 0
        ? [
            group({ key: "swollen" }, [
              facets(
                swelled.map((x) => cellOutline(x)),
                mix(HUE.cell, HUE.swollen, swellIn(s)),
                {
                  key: "fill",
                },
              ),
              dots(swelled.map(nucleusOf), HUE.nucleus, { key: "nuclei" }),
            ]),
          ]
        : []),
      ...(p.scar.length > 0 ? [facets(p.scar, HUE.scar, { key: "scar" })] : []),
      // Over the scar: white cells gather in it too.
      ...(immune.length > 0
        ? [
            dots(
              immune.map((q) => [q[0], q[1], 0.05] as const),
              HUE.whiteCells,
              { key: "whiteCells" },
            ),
          ]
        : []),
      ...triad(),
      ...vein(),
      group(
        { key: "flow", opacity: Math.round(1000 * (1 - 0.45 * m)) / 1000 },
        [
          strokes([flow.slice(0, -1)], HUE.flow, flowWidth(s), {
            key: "shaft",
          }),
          facets(
            [arrowHead(flow.at(-1)!, flow.at(-2)!, 0.2 - 0.07 * m)],
            HUE.flow,
            {
              key: "head",
            },
          ),
        ],
      ),
      lines([[...frame, frame[0]!]], 0.025, { key: "edge", stroke: HUE.frame }),
    ]),
  ];
};

// ----- Where it is: the person, the liver, the patch -------------------------------------------------------

const zoom = (s: number): Element[] => {
  const t = inLiver(TAKEN, s);
  const h = TAKEN_HALF;
  const left = LOBES[0]!.map((q) => inLiver(q, s));
  const [top, low] = [
    left.reduce((a, q) => (q[0] - q[1] * 0.4 < a[0] - a[1] * 0.4 ? q : a)),
    left.reduce((a, q) => (q[0] + q[1] * 0.4 < a[0] + a[1] * 0.4 ? q : a)),
  ];
  return [
    group({ key: "zoom" }, [
      lines(
        [
          [...oval(IN_BODY, RING, RING, 28), oval(IN_BODY, RING, RING, 28)[0]!],
          [
            [IN_BODY[0] + 0.05, IN_BODY[1] + RING],
            [top[0] - 0.05, top[1]],
          ],
          [
            [IN_BODY[0] + 0.05, IN_BODY[1] - RING],
            [low[0] - 0.05, low[1]],
          ],
          [
            ...box(t[0] - h, t[1] - h, t[0] + h, t[1] + h),
            [t[0] - h, t[1] - h],
          ],
          [
            [t[0] + h, t[1] + h],
            [PATCH.x0, PATCH.y1],
          ],
          [
            [t[0] + h, t[1] - h],
            [PATCH.x0, PATCH.y0],
          ],
        ],
        0.025,
        { key: "lines", stroke: HUE.zoom },
      ),
    ]),
  ];
};

// ----- The way on, and back ------------------------------------------------------------------------------

const STAGES = ["healthy", "fat", "inflamed", "scar", "cirrhosis"] as const;
const LADDER_Y = -2.45;
const stageX = (i: number): number =>
  PATCH.x0 + ((i + 0.5) * PATCH_W) / STAGES.length;
/** How wide each stage's word is drawn, near enough to leave room for the arrows between. */
const wordHalf = (w: string): number => 0.064 * w.length + 0.04;
/** The stage lit: the one the patch is nearest, while the patch is drawn. */
export const litStage = (c: number): number | undefined =>
  c > 4.1 ? undefined : clamp(Math.round(stageOf(c)), 0, 4);
const ladder = (c: number): Element[] => {
  const lit = litStage(c);
  const ahead = STAGES.slice(0, -1).map((w, i): Vec[] => [
    [stageX(i) + wordHalf(w) + 0.21, LADDER_Y + 0.08],
    [stageX(i + 1) - wordHalf(STAGES[i + 1]!) - 0.21, LADDER_Y + 0.08],
  ]);
  // Back from fat, from inflamed and from scar; none from cirrhosis.
  const back = [1, 2, 3].map((i): Vec[] => {
    const [a, b] = [stageX(i) - 0.15, stageX(i - 1) + 0.15];
    return [
      [a, LADDER_Y - 0.18],
      [(a + b) / 2, LADDER_Y - 0.42],
      [b, LADDER_Y - 0.18],
    ];
  });
  return [
    group({ key: "stages" }, [
      ...(lit !== undefined
        ? [
            // A ring round the stage drawn, which reads on either ground.
            rings(
              [
                oval(
                  [stageX(lit), LADDER_Y + 0.08],
                  wordHalf(STAGES[lit]!) + 0.16,
                  0.2,
                  32,
                ),
              ],
              HUE.lit,
              0.035,
              { key: "lit" },
            ),
          ]
        : []),
      ...STAGES.map((w, i) =>
        word(`stage${i}`, w, [stageX(i), LADDER_Y], 0.24),
      ),
      strokes(
        ahead.map((l) => [l[0]!, [l[1]![0] - 0.1, l[1]![1]]]),
        AXIS,
        0.025,
        {
          key: "ahead",
        },
      ),
      facets(
        ahead.map((l) => arrowHead(l[1]!, l[0]!, 0.12)),
        AXIS,
        { key: "aheadHeads" },
      ),
      strokes(
        back.map((l) => [l[0]!, l[1]!, [l[2]![0] + 0.08, l[2]![1] - 0.05]]),
        AXIS,
        0.025,
        {
          key: "back",
        },
      ),
      facets(
        back.map((l) =>
          arrowHead(l[2]!, [l[2]![0] + 0.2, l[2]![1] - 0.15], 0.12),
        ),
        AXIS,
        { key: "backHeads" },
      ),
      word("backSaid", "can go back", [stageX(2), LADDER_Y - 0.72], 0.24),
      word(
        "notBackSaid",
        "mostly can't be undone",
        [stageX(4), LADDER_Y - 0.42],
        0.24,
      ),
    ]),
  ];
};

// ----- How many go on --------------------------------------------------------------------------------------

/**
 * Of 100 people with fat in the liver: 20 to 30 have the inflamed kind
 * (about 20%, ACG; up to 30%, MedlinePlus), drawn as 20 sure and 10 that
 * may be; and about 1 in 5 of those with it may come to cirrhosis if it
 * goes on for years (ACG), drawn as 4 of the 20 and 2 of the 10. The rest,
 * most, go no further (NHS), with no number given.
 */
export const PEOPLE = {
  most: 70,
  maybe: 10,
  inflamed: 20,
  maybeCirrhosis: 2,
  cirrhosis: 4,
} as const;
const PEOPLE_AT: Vec = [-4.55, 1.75];
const PEOPLE_STEP = 0.3;
const personDot = (k: number): Vec => [
  PEOPLE_AT[0] + (k % 10) * PEOPLE_STEP,
  PEOPLE_AT[1] - Math.floor(k / 10) * PEOPLE_STEP,
];
/** The people each mark stands for, in order: most first, then those who may have the inflamed kind, then those who do; the last of each come to cirrhosis. */
const PEOPLE_RUNS = (() => {
  const { most, maybe, inflamed, maybeCirrhosis, cirrhosis } = PEOPLE;
  const at = (from: number, to: number): Vec[] =>
    Array.from({ length: to - from }, (_, k) => personDot(from + k));
  const a = most;
  const b = a + maybe;
  return {
    fatOnly: at(0, a),
    inflamedMaybe: at(a, b - maybeCirrhosis),
    toCirrhosisMaybe: at(b - maybeCirrhosis, b),
    inflamedOnly: at(b, b + inflamed - cirrhosis),
    toCirrhosis: at(b + inflamed - cirrhosis, b + inflamed),
  };
})();
const people = (): Element[] => {
  const r = 0.11;
  const ring = 0.03;
  const solid = (ps: readonly Vec[], color: string, key: string): Element =>
    dots(
      ps.map((p) => [p[0], p[1], r] as const),
      color,
      { key },
    );
  const open = (ps: readonly Vec[], color: string, key: string): Element =>
    rings(
      ps.map((p) => oval(p, r - ring / 2, r - ring / 2, 16)),
      color,
      ring,
      { key },
    );
  const legend = (
    key: string,
    color: string,
    y: number,
    s: string,
    maybe = false,
  ): Element =>
    group({ key }, [
      dots([[-0.75, y + 0.08, r]], color, { key: "swatch" }),
      ...(maybe
        ? [
            rings(
              [oval([-0.45, y + 0.08], r - ring / 2, r - ring / 2, 16)],
              color,
              ring,
              { key: "maybe" },
            ),
          ]
        : []),
      word(`${key}Said`, s, [maybe ? -0.2 : -0.5, y], 0.24, "left"),
    ]);
  return [
    group({ key: "people" }, [
      solid(PEOPLE_RUNS.fatOnly, HUE.fatDot, "fatOnly"),
      open(PEOPLE_RUNS.inflamedMaybe, HUE.inflamedDot, "inflamedMaybe"),
      open(PEOPLE_RUNS.toCirrhosisMaybe, HUE.cirrhosisDot, "toCirrhosisMaybe"),
      solid(PEOPLE_RUNS.inflamedOnly, HUE.inflamedDot, "inflamedOnly"),
      solid(PEOPLE_RUNS.toCirrhosis, HUE.cirrhosisDot, "toCirrhosis"),
      word(
        "peopleSaid",
        "100 people with fat in the liver",
        [PEOPLE_AT[0] - 0.11, 2.2],
        0.24,
        "left",
      ),
      legend("fatKey", HUE.fatDot, 1.35, "most: fat, and it goes no further"),
      legend(
        "inflamedKey",
        HUE.inflamedDot,
        0.75,
        "20 to 30: the inflamed kind, MASH",
        true,
      ),
      legend(
        "cirrhosisKey",
        HUE.cirrhosisDot,
        0.15,
        "about 1 in 5 of those may get cirrhosis, over years",
        true,
      ),
    ]),
  ];
};

// ----- How it is found -------------------------------------------------------------------------------------

const TUBE_X = -3.6;
const SCAN_AT: Vec = [2.6, 2.0];
/** The scan's fan, from the probe at its tip. */
export const FAN: readonly Vec[] = [
  SCAN_AT,
  ...Array.from({ length: 25 }, (_, i): Vec => {
    const a = -Math.PI / 2 + ((i / 24) * 2 - 1) * 0.62;
    return [SCAN_AT[0] + 3.2 * libm.cos(a), SCAN_AT[1] + 3.2 * libm.sin(a)];
  }),
];
/** The part of a loop inside a convex one, as a scan shows only what is in its fan. */
export const clipTo = (l: readonly Vec[], hull: readonly Vec[]): Vec[] => {
  const turn = hull.reduce((a, [x, y], i) => {
    const [u, v] = hull[(i + 1) % hull.length]!;
    return a + x * v - u * y;
  }, 0);
  let out: Vec[] = [...l];
  hull.forEach((a, i) => {
    const b = hull[(i + 1) % hull.length]!;
    const side = (p: Vec): number =>
      Math.sign(turn) *
      ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
    const from = out;
    out = [];
    from.forEach((p, k) => {
      const q = from[(k + 1) % from.length]!;
      const [sp, sq] = [side(p), side(q)];
      if (sp >= 0) {
        out.push(p);
      }
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
      }
    });
  });
  return out;
};
/** The liver as the scan shows it, cut off at the fan's edge. */
export const ECHO: readonly Vec[][] = [RIGHT_LOBE, LEFT_LOBE]
  .map((l) =>
    clipTo(
      l.map(([px, py]): Vec => [
        SCAN_AT[0] + (px - LIVER_PX[0]) * 0.0021,
        SCAN_AT[1] - 1.75 - (py - LIVER_PX[1]) * 0.0021,
      ]),
      FAN,
    ),
  )
  .filter((l) => l.length >= 3);
const found = (): Element[] => {
  return [
    group({ key: "bloodTest" }, [
      facets([box(TUBE_X - 0.24, -0.55, TUBE_X + 0.24, 1.45)], HUE.glass, {
        key: "glass",
      }),
      facets([box(TUBE_X - 0.18, -0.49, TUBE_X + 0.18, 0.75)], HUE.redCell, {
        key: "sample",
      }),
      facets([box(TUBE_X - 0.3, 1.45, TUBE_X + 0.3, 1.8)], HUE.cap, {
        key: "cap",
      }),
      word("bloodTestSaid", "a blood test", [TUBE_X, -1.0], 0.24),
    ]),
    group({ key: "scan" }, [
      facets([[...FAN]], HUE.screen, { key: "screen" }),
      facets(ECHO, HUE.echo, { key: "echo" }),
      word(
        "scanSaid",
        "a scan, done for something else",
        [SCAN_AT[0], -1.55],
        0.24,
      ),
    ]),
  ];
};

// ----- Words -----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string, string])[] = [
  [
    "the liver up close",
    "A liver is made of cells in rows. Blood comes in at a corner, runs",
    "between the rows, where the cells work on it, and leaves by a vein.",
  ],
  [
    "fat in the liver",
    "Fat can gather in the cells as drops. When more than 5% of the liver is",
    "fat, it's called fatty liver disease: MASLD, once called NAFLD.",
  ],
  [
    "inflamed",
    "In some, the liver becomes inflamed: some cells swell and are hurt,",
    "and white cells gather. This is MASH, once called NASH.",
  ],
  [
    "scar",
    "Over years, inflammation can leave scar between the cells. Fat and",
    "inflammation can go away, and scar can lessen.",
  ],
  [
    "cirrhosis",
    "In cirrhosis, scar rings lumps of regrown cells, and blood gets through",
    "less well. It mostly can't be undone, but can be kept from worsening.",
  ],
  [
    "not everyone",
    "Most with fat in the liver go no further. Of 100, 20 to 30 have the",
    "inflamed kind; if it lasts for years, 1 in 5 of those may get cirrhosis.",
  ],
  [
    "no signs early",
    "There are usually no signs early. It's often found by a blood test",
    "or a scan done for something else.",
  ],
];

const KEY_X = [-5.05, -3.1] as const;
const KEY_Y = [-1.2, -1.62, -2.04] as const;
/** The key to the patch's colors, each shown while it is drawn. */
const key = (c: number): Element[] => {
  const s = stageOf(c);
  const item = (
    k: string,
    color: string,
    col: 0 | 1,
    row: 0 | 1 | 2,
    name: string,
  ): Element =>
    group({ key: k }, [
      facets(
        [
          box(
            KEY_X[col],
            KEY_Y[row] - 0.02,
            KEY_X[col] + 0.28,
            KEY_Y[row] + 0.18,
          ),
        ],
        color,
        {
          key: "fill",
        },
      ),
      lines(
        [
          [
            ...box(
              KEY_X[col],
              KEY_Y[row] - 0.02,
              KEY_X[col] + 0.28,
              KEY_Y[row] + 0.18,
            ),
            [KEY_X[col], KEY_Y[row] - 0.02],
          ],
        ],
        0.02,
        { key: "edge", stroke: HUE.frame },
      ),
      word(`${k}Said`, name, [KEY_X[col] + 0.38, KEY_Y[row]], 0.24, "left"),
    ]);
  return [
    item("cellsKey", HUE.cell, 0, 0, "liver cells"),
    item("bloodKey", HUE.blood, 0, 1, "blood"),
    item("fatKey", HUE.fat, 0, 2, "fat"),
    ...shown("swollenShown", ramp(s, 1.1, 1.3), () => [
      item("swollenKey", HUE.swollen, 1, 0, "swollen cells"),
    ]),
    ...shown("whiteCellsShown", ramp(s, 1.1, 1.3), () => [
      item("whiteCellsKey", HUE.whiteCells, 1, 1, "white cells"),
    ]),
    ...shown("scarShown", ramp(s, 2.1, 2.3), () => [
      item("scarKey", HUE.scar, 1, 2, "scar"),
    ]),
  ];
};

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  const s = stageOf(c);
  const scar = scarShare(s);
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    word("saidToo", two, [-7.3, 3.17], 0.28, "left"),
    ...(patchIn(c) > 0.5
      ? [
          word("organSaid", "the whole organ", [LIVER_C[0], 2.72], 0.24),
          word("closeSaid", "up close", [PATCH.x0, 2.2], 0.24, "left"),
          word(
            "fatSaid",
            `cells holding fat: ${Math.round(100 * fatShare(s))}%`,
            [PATCH.x0 + 1.45, 2.2],
            0.24,
            "left",
          ),
          ...(scar >= 0.005
            ? [
                word(
                  "scarSaid",
                  `scar: ${Math.round(100 * scar)}% of the patch`,
                  [PATCH.x1, 2.2],
                  0.24,
                  "right",
                ),
              ]
            : []),
        ]
      : []),
  ];
};

const drawing = (c: number): Element[] => {
  const s = stageOf(c);
  return [
    ...person(),
    ...shown("liverShown", patchIn(c), () => [
      ...wholeLiver(s),
      ...zoom(s),
      ...patch(c),
      ...key(c),
    ]),
    ...ladder(c),
    ...shown("howMany", peopleIn(c), () => people()),
    ...shown("found", foundIn(c), () => found()),
    ...written(c),
  ];
};

export interface FattyLiverBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["person"];
/** Inked inside, as a line where one part lies on another: the patch's ground, the liver, the 100 people, the sample in its tube and the liver in the scan. */
const INKED = [
  "blood",
  "lobes",
  "fatOnly",
  "inflamedOnly",
  "toCirrhosis",
  "inflamedMaybe",
  "toCirrhosisMaybe",
  "maybe",
  "sample",
  "echo",
];
export const drawFattyLiver = (b: FattyLiverBuild): Element[] => [
  group(
    { key: "fattyLiver", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const FATTY_LIVER_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.3, 7.5, 4.25,
];

/** A point on the scar, as deep in it as any, for a label. */
/** How far inside the scar a point is at stage `s`: above 0 inside. */
export const scarAt = (q: Vec, s: number): number =>
  scarField(q, patchAt(s).scarring);
/** Whether a point is in the way between two rows, clear of cells, blood cells and scar, at stage `s`. */
export const bloodClear = (q: Vec, s: number): boolean => {
  const p = patchAt(s);
  return (
    scarField(q, p.scarring) < -0.015 &&
    RED.every((r) => Math.hypot(r[0] - q[0], r[1] - q[1]) > 0.1) &&
    p.cells.every((x) => {
      const l = cellOutline(x);
      return (
        !within(l, q) &&
        l.every((v) => Math.hypot(v[0] - q[0], v[1] - q[1]) > 0.01)
      );
    })
  );
};
/** Where the scar's label ends: in the scar round the vein, scar from when its share is first written. A test holds it there. */
export const SCAR_AT: Vec = [6.14, 0.08];
/** Where the blood's label ends: in a way between the rows, clear at every stage. A test holds it there. */
export const BLOOD_AT: Vec = [1.6, 0.18];

/** Where a label for each part ends. */
export function fattyLiverAnchors(b: FattyLiverBuild): Record<string, Vec> {
  const c = b.course;
  const s = stageOf(c);
  const p = patchAt(s);
  const shownPatch = patchIn(c) > 0.5;
  // Each label on a cell clear of scar, as cells cross the strands on their way to the lumps.
  const clear = (q: Vec): boolean => scarField(q, p.scarring) < -0.08;
  const plain = p.cells.find(
    (x) =>
      x.fat <= DROP &&
      x.swell <= 0.03 &&
      along(x.at[0]) > 0.3 &&
      clear(x.at) &&
      clear([x.at[0] - 0.55 * x.hw, x.at[1]]),
  );
  const fat = p.cells.find((x) => {
    const [dx, dy] = dropOf(x, s);
    return x.fat > 0.5 && clear(x.at) && clear([dx, dy]);
  });
  const swelled = p.cells.find((x) => x.swell > 0.5 && clear(x.at));
  return {
    person: onPerson("chest"),
    ...(shownPatch
      ? {
          organ: inLiver(fromPixel([300, 450]), s),
          closeUp: [PATCH.x1, PATCH.y1] as Vec,
          ...(plain !== undefined
            ? {
                cells: [plain.at[0] - 0.55 * plain.hw, plain.at[1]] as Vec,
              }
            : {}),
          blood: BLOOD_AT,
          triad: [TRIAD[0] - 0.06, TRIAD[1] + 0.09] as Vec,
          centralVein: VEIN,
          ...(fat !== undefined
            ? { fat: [dropOf(fat, s)[0], dropOf(fat, s)[1]] as Vec }
            : {}),
          ...(swelled !== undefined && swellIn(s) > 0.5
            ? { swollen: swelled.at }
            : {}),
          ...(swellIn(s) > 0.5 ? { whiteCells: immuneAt(s)[0]! } : {}),
          ...(scarShare(s) >= 0.005 ? { scar: SCAR_AT } : {}),
        }
      : {}),
    stages: [
      (stageX(0) + wordHalf(STAGES[0]) + stageX(1) - wordHalf(STAGES[1])) / 2 -
        0.05,
      LADDER_Y + 0.08,
    ],
    ...(peopleIn(c) >= 0.5 ? { people: personDot(45) } : {}),
    ...(foundIn(c) >= 0.5
      ? {
          bloodTest: [TUBE_X, 0.2] as Vec,
          scan: [SCAN_AT[0], SCAN_AT[1] - 1.2] as Vec,
        }
      : {}),
  };
}
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  organ: 'is drawn at "course" 0 to 4, beside the patch',
  closeUp: 'is drawn at "course" 0 to 4',
  cells: 'are drawn at "course" 0 to 4, in the patch',
  blood: 'is drawn at "course" 0 to 4, in the patch',
  triad: 'is drawn at "course" 0 to 4, at the patch\'s corner',
  centralVein: 'is drawn at "course" 0 to 4, at the patch\'s middle',
  fat: 'is drawn at "course" 0 to 4, in the cells',
  swollen: 'are drawn at "course" 2 to 4, near the vein (from 1.5 on)',
  whiteCells:
    'are drawn at "course" 2 to 4, among the swollen cells (from 1.5 on)',
  scar: 'is drawn at "course" 3 and 4, between the cells (from about 2.3 on)',
  people: 'are drawn at "course" 5, how many go on',
  bloodTest: 'is drawn at "course" 6, how it is found',
  scan: 'is drawn at "course" 6, how it is found',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): FattyLiverBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a healthy liver up close, to ${LAST}, how it is found, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const FattyLiver = component({
  describe:
    "What fatty liver disease is: liver cells in rows with blood between, then fat in them, inflammation, scar and cirrhosis over years; how many go on, what can go back, and how it is found.",
  props,
  presets: "asset",
  render: (p: Props) => drawFattyLiver(buildOf(p)),
  anchors: (p: Props) => fattyLiverAnchors(buildOf(p)),
  bounds: () => FATTY_LIVER_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawFattyLiver({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
