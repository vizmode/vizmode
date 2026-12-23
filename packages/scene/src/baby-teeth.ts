/**
 * Why baby teeth fall out: a lower front tooth of a child, in the mouth
 * and cut through from front to back in the jaw, with the adult tooth
 * that forms under and behind it. "course" takes the adult tooth up,
 * cells dissolving the baby tooth's root before it, until the baby tooth
 * wobbles and falls and the adult tooth comes in (notebooks/assets.md,
 * "Why baby teeth fall out").
 *
 * Both teeth are drawn from Black's measurements, in millimeters by `MM`,
 * and from no scan. Where the adult tooth is at each count, how far the
 * root has gone and the shape of the jaw are judged.
 */

import { silhouetteOf } from "./anatomy.ts";
import { lined } from "./cell-draw.ts";
import {
  TAU,
  distanceTo,
  dots,
  facets,
  inside,
  put,
  putAll,
  ramp,
  strokes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { AXIS, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hullOf } from "./plant-flowers.ts";
import { hashed, lined as curve, oval, through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 5;

// ----- What is measured, in millimeters (Black 1902) ----------------------------------------------

/** A tooth: its crown, its root, how wide it is, and how thick from front to back. */
export interface Size {
  readonly crown: number;
  readonly root: number;
  readonly wide: number;
  readonly thick: number;
}
/** The lower central incisor, the baby one and the adult one. */
export const BABY: Size = { crown: 5, root: 9, wide: 4.2, thick: 4 };
export const ADULT: Size = { crown: 8.8, root: 11.8, wide: 5.4, thick: 6 };
/** The other front teeth, as a child of six has them: how wide and how tall each crown is. */
const LOWER: readonly Vec[] = [
  [4.2, 5],
  [4.1, 5.2],
  [5, 6],
];
const UPPER: readonly Vec[] = [
  [6.5, 6],
  [5.1, 5.6],
  [7, 6.5],
];

// ----- What happens at each count -------------------------------------------------------------------

/** A value for each count, eased from one to the next. */
const steps =
  (at: readonly number[]) =>
  (c: number): number => {
    const i = Math.min(Math.floor(c), at.length - 2);
    return lerp(at[i]!, at[i + 1]!, eased(c - i, 0, 1));
  };
/** How much of the baby tooth's root is left, on its front and on its back, where the adult tooth is. */
const leftFront = steps([1, 0.74, 0.3, 0.3, 0.3, 0.3]);
const leftBack = steps([1, 0.42, 0.1, 0.1, 0.1, 0.1]);
export const rootLeft = (c: number): number => (leftFront(c) + leftBack(c)) / 2;
/** How much of the adult tooth's root has grown. */
export const rootGrown = steps([0, 0.2, 0.42, 0.55, 0.68, 0.85]);
/** Where the adult tooth's neck is, from the gum's edge and the baby tooth's middle. It stops at the bite, a little over the baby teeth beside it, with some of its crown still under the gum. */
const adultX = steps([3.7, 3.1, 2.2, 1.4, 0.7, 0.3]);
const adultY = steps([-16, -13.7, -11.2, -9.6, -6.4, -2.2]);
/** The top of the adult tooth, from the gum's edge: over 0, it is in the mouth. */
export const edgeAt = (c: number): number => adultY(c) + ADULT.crown;
/** How far the loose tooth has tipped forward, in turns, and gone. */
const tipped = steps([0, 0, 0.026, 0.13, 0.13, 0.13]);
const outX = steps([0, 0, 0, 2.6, 2.6, 2.6]);
const outY = steps([0, 0, 0.2, 6.6, 6.6, 6.6]);
/** How far the cells are at work. */
const eatingAt = (c: number): number =>
  eased(c, 0.15, 0.7) * (1 - eased(c, 2.05, 2.4));
export const babyAt = (c: number): number => 1 - eased(c, 3.15, 3.5);

// ----- Colors ------------------------------------------------------------------------------------------

export const HUE = {
  bone: "#e8dcc2",
  grain: "#cdbb97",
  gum: "#e08f8a",
  lip: "#c9696b",
  skin: "#e9bd98",
  sac: "#f0b7a8",
  ligament: "#c9655a",
  dentin: "#f0d48a",
  enamel: "#f8f5ec",
  edge: "#cfc6b2",
  pulp: "#e5737b",
  cell: "#7b4fb0",
  nucleus: "#d9c7f0",
  mouth: "#5a2430",
  tongue: "#cf6f76",
  ink: "#5b3324",
} as const;

const n3 = (v: number): number => Math.round(1000 * v) / 1000;
const FAINT = 0.03;
const shown = (
  key: string,
  u: number,
  els: () => readonly Element[],
): Element[] =>
  u <= FAINT
    ? []
    : [group({ key, ...(u >= 1 ? {} : { opacity: n3(u) }) }, els())];

// ----- A front tooth, cut from front to back ---------------------------------------------------------

/** Scene units to a millimeter, in the cut. */
export const MM = 0.21;
/** Where the baby tooth meets the gum, in the cut. */
const NECK: Vec = [3.3, 0.55];
const u = ([x, y]: Vec): Vec => [NECK[0] + x * MM, NECK[1] + y * MM];
const all = (pts: readonly Vec[]): Vec[] => pts.map(u);

/** Half as thick as a tooth of thickness 1 is, up its crown from the neck: its front, then its back, which is hollowed near the edge. */
const FRONT: readonly Vec[] = [
  [-0.44, 0],
  [-0.5, 0.2],
  [-0.41, 0.52],
  [-0.2, 0.86],
  [-0.07, 1],
];
const BACK: readonly Vec[] = [
  [0.04, 1],
  [0.09, 0.88],
  [0.2, 0.56],
  [0.49, 0.22],
  [0.44, 0],
];
/** A crown from its neck in front, over its edge and down behind. */
const crownOf = (s: Size, k = 1): Vec[] =>
  through(
    [...FRONT, ...BACK].map(([x, y]): Vec => [
      x * s.thick * k,
      y * s.crown * (k < 1 ? 0.86 : 1),
    ]),
  );
/** The dentin's top: the crown's own shape, smaller by `k`, out to its edge at the neck, where the enamel ends. */
function underEnamel(s: Size, k: number): Vec[] {
  const small = crownOf(s, k);
  return crownOf(s).map((p, i): Vec => {
    const t = ramp(p[1], 0, 0.22 * s.crown);
    return [lerp(p[0], small[i]![0], t), lerp(p[1], small[i]![1], t)];
  });
}
/** Half a root's thickness, some of the way down it. */
const rootHalf = (s: Size, t: number): number =>
  0.44 * s.thick * Math.sqrt(Math.max(0, 1 - libm.pow(t, 1.9)));

/** One side of a root, from the neck down to `to` of its length. */
const rootSide = (s: Size, side: 1 | -1, to: number, n = 14): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const t = (to * i) / n;
    return [side * rootHalf(s, t), -s.root * t];
  });

const CELLS = 4;
/** How far each cell has eaten into the root. */
const BITE = 0.5;
/** Where the root is dissolving: from its front to its back, hollowed by each cell. */
function eaten(c: number): { line: Vec[]; cells: Vec[] } {
  const a = rootSide(BABY, -1, leftFront(c)).at(-1)!;
  const b = rootSide(BABY, 1, leftBack(c)).at(-1)!;
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const len = Math.max(1e-6, Math.hypot(dx, dy));
  // Up into the root.
  const up: Vec = [-dy / len, dx / len];
  const deep = Math.min(BITE, len / 6);
  const at = (t: number, off: number): Vec => [
    a[0] + dx * t + up[0] * off,
    a[1] + dy * t + up[1] * off,
  ];
  return {
    line: Array.from({ length: CELLS * 8 + 1 }, (_, i): Vec => {
      const t = i / (CELLS * 8);
      return at(t, deep * Math.abs(libm.sin((CELLS * t * TAU) / 2)));
    }),
    cells: Array.from({ length: CELLS }, (_, i): Vec =>
      at((i + 0.5) / CELLS, deep - 0.62),
    ),
  };
}

/** The baby tooth, in its own millimeters. */
function babyTooth(c: number): {
  whole: Vec[];
  dentin: Vec[];
  enamel: Vec[];
  pulp: Vec[];
  sides: Vec[][];
} {
  const front = rootSide(BABY, -1, leftFront(c));
  const back = rootSide(BABY, 1, leftBack(c));
  const root = [...back.slice(1), ...eaten(c).line.toReversed()];
  const under = [...root, ...front.slice(1, -1).toReversed()];
  const outer = crownOf(BABY);
  const inner = underEnamel(BABY, 0.74);
  return {
    whole: [...outer, ...under],
    dentin: [...inner, ...under],
    enamel: [...outer, ...inner.toReversed()],
    pulp: pulpOf(BABY, 1, 0),
    sides: [front, back],
  };
}
/** A tooth's pulp: wide and open at the end of a root still growing. */
function pulpOf(s: Size, grown: number, open: number): Vec[] {
  const low = -s.root * grown;
  const half = (y: number): number => {
    const t = -y / s.root;
    const shut = 0.085 * s.thick * (1 - 0.75 * Math.max(0, t));
    // Flaring from inside the crown to the open end.
    const down = (0.2 * s.crown - y) / (0.2 * s.crown - low);
    return lerp(shut, 0.74 * rootHalf(s, Math.max(0, t)), open * down);
  };
  const ys = Array.from({ length: 13 }, (_, i) =>
    lerp(0.2 * s.crown, low, i / 12),
  );
  return [
    [0, 0.5 * s.crown],
    ...ys.map((y): Vec => [half(y), y]),
    ...ys.toReversed().map((y): Vec => [-half(y), y]),
  ];
}
/** The adult tooth, in its own millimeters. */
function adultTooth(c: number): {
  whole: Vec[];
  dentin: Vec[];
  enamel: Vec[];
  pulp: Vec[];
  sides: Vec[][];
} {
  const g = rootGrown(c);
  const front = rootSide(ADULT, -1, g);
  const back = rootSide(ADULT, 1, g);
  const outer = crownOf(ADULT);
  const inner = underEnamel(ADULT, 0.8);
  const under = [...back.slice(1), ...front.slice(1).toReversed()];
  return {
    whole: [...outer, ...under],
    dentin: [...inner, ...under],
    enamel: [...outer, ...inner.toReversed()],
    pulp: pulpOf(ADULT, g, 1 - eased(g, 0.8, 1)),
    sides: [front, back],
  };
}
/** Moves the baby tooth's points to where it has tipped and gone. */
const babyPut =
  (c: number) =>
  (p: Vec): Vec =>
    put([p[0], p[1] + 1], [outX(c), outY(c) - 1], tipped(c) * TAU);
const adultPut =
  (c: number) =>
  ([x, y]: Vec): Vec => [adultX(c) + x, adultY(c) + y];

const toothEls = (
  t: ReturnType<typeof babyTooth>,
  at: (p: Vec) => Vec,
): Element[] => {
  const on = (pts: readonly Vec[]): Vec[] => all(pts.map(at));
  return [
    facets([on(t.dentin)], HUE.dentin, { key: "dentin" }),
    group({ key: "inside", clip: curve(on(t.whole), true) }, [
      facets([on(t.pulp)], HUE.pulp, { key: "pulp" }),
    ]),
    facets([on(t.enamel)], HUE.enamel, { key: "enamel" }),
    strokes([on(crownLine(t))], HUE.edge, 0.022, { key: "rim" }),
  ];
};
/** The enamel's outside: the first half of its loop. */
const crownLine = (t: { readonly enamel: readonly Vec[] }): Vec[] =>
  t.enamel.slice(0, 55);

// ----- The jaw, cut from front to back -------------------------------------------------------------------

const LOW = -16.9;
const GUM = through([
  [-7.2, LOW],
  [-6.9, -12],
  [-5.6, -5],
  [-4, -1],
  [-2.9, 0.5],
  [-1.7, 0.3],
  [0, -0.15],
  [1.8, 0.3],
  [3.2, 0.5],
  [5, -1.4],
  [7.6, -6],
  [9.2, -12],
  [9.8, LOW],
]);
const BONE = through([
  [-6.1, LOW],
  [-5.8, -12],
  [-4.5, -5.4],
  [-3.2, -2.4],
  [-2.2, -1.7],
  [2.2, -1.7],
  [3.6, -2.6],
  [6.4, -6.6],
  [8, -12],
  [8.6, LOW],
]);
/** The lip and the chin below it, which meet the gum at the bottom of the fold between them. */
const LIP_LINE: readonly Vec[] = through([
  [-5, -8.7],
  [-6.2, -8.2],
  [-7, -6.4],
  [-7.3, -2.8],
  [-7.2, 0.6],
  [-7.6, 3],
  [-8.9, 4.2],
  [-10.8, 3.7],
  [-12, 1.5],
  [-12, -1.4],
  [-11.4, -4.6],
  [-11.6, -7.4],
  [-12.6, -10.5],
  [-12.9, -14],
  [-12.3, LOW],
]);
const LIP: readonly Vec[] = [...LIP_LINE, [-4, LOW], [-4, -8.7]];
/** The red of the lip: its rolled top. */
const RED = LIP_LINE.slice(19, 53);

/** Where the bone is named, on it. */
const BONE_NAME: Vec = [-4.05, -14.6];

const GRAINS = Array.from({ length: 150 }, (_, i): [number, number, number] => [
  lerp(-6, 8, hashed(i, 1)),
  lerp(LOW, -2.2, hashed(i, 2)),
  0.1 + 0.12 * hashed(i, 3),
]).filter(
  ([x, y, r]) =>
    inside(BONE, [x, y]) &&
    distanceTo(BONE, [x, y]) > r + 0.25 &&
    // Clear of the bone's name.
    !(Math.abs(x - BONE_NAME[0]) < 1.7 && Math.abs(y - BONE_NAME[1]) < 1),
);

/** A loop with its corners rounded off: evenly spaced points, each drawn toward its neighbors. */
function rounded(loop: readonly Vec[], n = 120, passes = 40): Vec[] {
  const ends = [...loop, loop[0]!];
  const far = [0];
  for (let i = 1; i < ends.length; i++) {
    const [a, b] = [ends[i - 1]!, ends[i]!];
    far.push(far[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  let k = 0;
  let pts = Array.from({ length: n }, (_, i): Vec => {
    const at = (far.at(-1)! * i) / n;
    while (far[k + 1]! < at) {
      k++;
    }
    const t = (at - far[k]!) / Math.max(1e-9, far[k + 1]! - far[k]!);
    return [
      lerp(ends[k]![0], ends[k + 1]![0], t),
      lerp(ends[k]![1], ends[k + 1]![1], t),
    ];
  });
  for (let p = 0; p < passes; p++) {
    pts = pts.map(([x, y], i): Vec => {
      const [a, b] = [pts[(i + n - 1) % n]!, pts[(i + 1) % n]!];
      return [(a[0] + 2 * x + b[0]) / 4, (a[1] + 2 * y + b[1]) / 4];
    });
  }
  return pts;
}

/**
 * The soft tissue round the adult tooth: the sac it forms in, opening
 * up toward the baby tooth's root as that dissolves.
 */
const sacOf = (c: number): Vec[] => {
  const at = adultPut(c);
  const top = at([0, ADULT.crown]);
  const open = eased(c, 0, 0.8);
  const way = eaten(c).line.map(babyPut(Math.min(c, 2)));
  return rounded(
    hullOf([
      ...adultTooth(c).whole.flatMap((p) => oval(at(p), 0.8, 0.8, 10)),
      ...way.flatMap(([x, y]) =>
        oval([lerp(top[0], x, open), lerp(top[1], y, open)], 0.5, 0.5, 10),
      ),
    ]),
  );
};

const cut = (c: number): Element[] => {
  const baby = babyTooth(c);
  const adult = adultTooth(c);
  const [atBaby, atAdult] = [babyPut(c), adultPut(c)];
  const gone = eaten(c);
  // The baby tooth stands in its socket until it falls.
  const inSocket = 1 - eased(c, 2.1, 2.6);
  const under = 1 - eased(c, 3.35, 3.9);
  const eating = eatingAt(c);
  return [
    group({ key: "lip" }, [
      facets([all(LIP)], HUE.skin, { key: "skin" }),
      facets([all(RED)], HUE.lip, { key: "red" }),
    ]),
    group({ key: "gum" }, [facets([all(GUM)], HUE.gum, { key: "flesh" })]),
    group({ key: "bone" }, [
      facets([all(BONE)], HUE.bone, { key: "bed" }),
      dots(
        GRAINS.map(([x, y, r]) => [...u([x, y]), r * MM] as const),
        HUE.grain,
        { key: "grain" },
      ),
    ]),
    ...shown("sac", under, () => [
      group({ key: "soft", clip: curve(all(GUM), true) }, [
        facets([all(sacOf(c))], HUE.sac, { key: "wall" }),
      ]),
    ]),
    ...shown("ligament", 1, () => [
      ...shown("babyHeld", inSocket, () => [
        strokes(
          baby.sides.map((s) => all(s.map(atBaby))),
          HUE.ligament,
          0.13,
          { key: "fibers" },
        ),
      ]),
      ...shown("adultHeld", eased(c, 3.6, 4), () => [
        strokes(
          adult.sides.map((s) => all(s.slice(0, -1).map(atAdult))),
          HUE.ligament,
          0.13,
          { key: "fibers" },
        ),
      ]),
    ]),
    group({ key: "adultTooth" }, toothEls(adult, atAdult)),
    ...shown("babyTooth", babyAt(c), () => toothEls(baby, atBaby)),
    ...shown("cells", eating, () => [
      dots(
        gone.cells.map((p) => [...u(atBaby(p)), 0.66 * MM] as const),
        HUE.cell,
        { key: "bodies" },
      ),
      dots(
        gone.cells.flatMap((p) =>
          [0, 1, 2].map(
            (k) =>
              [
                ...u(atBaby(putAll([[0.3, 0]], p, (k * TAU) / 3 + 0.4)[0]!)),
                0.15 * MM,
              ] as const,
          ),
        ),
        HUE.nucleus,
        { key: "nuclei" },
      ),
    ]),
  ];
};

// ----- The mouth, from the front --------------------------------------------------------------------------

const MOUTH: Vec = [-3.75, -0.2];
/** How large the mouth is drawn, of what its points say. */
export const SMILE = 0.92;
/** Scene units to a millimeter, in the mouth. */
export const IN_MOUTH = 0.14;
const FACE = P.rect(-6.9, -3.1, 6.3, 5.75, 0.5);
const m = ([x, y]: Vec): Vec => [MOUTH[0] + SMILE * x, MOUTH[1] + SMILE * y];
const OPEN = through(
  [
    [-2.55, 0.85],
    [-1.3, 0.72],
    [0, 0.68],
    [1.3, 0.72],
    [2.55, 0.85],
    [2.42, -0.35],
    [1.7, -1.4],
    [0, -1.85],
    [-1.7, -1.4],
    [-2.42, -0.35],
  ],
  16,
  true,
);
const LIPS = through(
  [
    [-2.85, 0.98],
    [-1.4, 1.12],
    [-0.45, 1.2],
    [0, 1.1],
    [0.45, 1.2],
    [1.4, 1.12],
    [2.85, 0.98],
    [2.72, -0.45],
    [1.9, -1.72],
    [0, -2.25],
    [-1.9, -1.72],
    [-2.72, -0.45],
  ],
  16,
  true,
);
/** The line the lower gum's edge follows. */
const lowerGum = (x: number): number => -1.4 + 0.1 * x * x;
const upperGum = (x: number): number => 0.62 + 0.03 * x * x;

/** A front tooth from the front: wider at its edge than at its neck, `up` 1 from below and -1 from above. */
const facing = (w: number, h: number, up: 1 | -1): Vec[] =>
  through(
    [
      [-0.36 * w, -0.12 * h],
      [-0.42 * w, 0.25 * h],
      [-0.5 * w, 0.78 * h],
      [-0.44 * w, 0.97 * h],
      [0, h],
      [0.44 * w, 0.97 * h],
      [0.5 * w, 0.78 * h],
      [0.42 * w, 0.25 * h],
      [0.36 * w, -0.12 * h],
      [0, -0.18 * h],
    ],
    5,
    true,
  ).map(([x, y]): Vec => [x, y * up]);

/** Millimeters between one baby tooth and the next. */
const GAP = 0.5;
/** The middles of a row's teeth, from the middle outward. */
const row = (teeth: readonly Vec[]): number[] => {
  let x = GAP / 2;
  return teeth.map(([w]) => {
    const at = x + w / 2;
    x += w + GAP;
    return at;
  });
};
/** The tooth that goes, the child's left of the middle, on the picture's right. */
const LOOSE = row(LOWER)[0]! * IN_MOUTH;

/** Over the loose tooth, the way it wobbles: from side to side. */
const WOBBLE: readonly Vec[] = Array.from({ length: 17 }, (_, i): Vec =>
  put([0, 0.95], [LOOSE - 0.04, lowerGum(LOOSE)], lerp(0.3, -0.3, i / 16)),
);

const mouth = (c: number): Element[] => {
  // The adult tooth is wider, and its neighbors move over as it comes.
  const push = 0.1 * eased(c, 3.2, 3.9);
  const seen = (key: string, pts: Vec[]): Element[] => [
    facets([pts], HUE.enamel, { key }),
    strokes([[...pts, pts[0]!]], HUE.edge, 0.022, { key: `${key}Rim` }),
  ];
  const tooth = ([w, h]: Vec, x: number, up: 1 | -1): Vec[] => {
    const y = up === 1 ? lowerGum(x) : upperGum(x);
    return putAll(
      facing(w * IN_MOUTH, h * IN_MOUTH, up),
      [x, y],
      up * 0.05 * x,
    );
  };
  const up = Math.max(0, edgeAt(c) / ADULT.crown);
  const grown = facing(ADULT.wide * IN_MOUTH, ADULT.crown * IN_MOUTH, 1).map(
    ([x, y]): Vec => [
      LOOSE + 0.04 + x,
      lowerGum(LOOSE) + y - (1 - up) * ADULT.crown * IN_MOUTH,
    ],
  );
  const tilt = -0.15 * eased(c, 1.2, 2);
  return [
    path(FACE, { key: "face", fill: HUE.skin, stroke: null }),
    group({ key: "smile", at: MOUTH, scale: SMILE }, [
      group({ key: "nose" }, [
        dots(
          [-0.3, 0.3].map((x) => [x, 2.3, 0.11] as const),
          mix(HUE.skin, "#7a4632", 0.55),
          { key: "nostrils" },
        ),
        strokes(
          [
            through([
              [-0.75, 2.62],
              [-0.72, 2.3],
              [-0.42, 2.2],
              [0, 2.08],
              [0.42, 2.2],
              [0.72, 2.3],
              [0.75, 2.62],
            ]),
          ],
          mix(HUE.skin, "#7a4632", 0.4),
          0.05,
          { key: "tip" },
        ),
      ]),
      group({ key: "lips" }, [facets([LIPS], HUE.lip, { key: "red" })]),
      group({ key: "mouth", clip: curve(OPEN, true) }, [
        facets([OPEN], HUE.mouth, { key: "inside" }),
        facets([oval([0, -0.95], 1.5, 0.62, 40)], HUE.tongue, {
          key: "tongue",
        }),
        group(
          { key: "upperTeeth" },
          UPPER.flatMap((t, i) =>
            ([-1, 1] as const).flatMap((s) =>
              seen(
                `${s < 0 ? "left" : "right"}${i}`,
                tooth(t, s * row(UPPER)[i]! * IN_MOUTH, -1),
              ),
            ),
          ),
        ),
        ...shown("newTooth", eased(up, 0.02, 0.1), () => seen("adult", grown)),
        group(
          { key: "lowerTeeth" },
          LOWER.flatMap((t, i) =>
            ([-1, 1] as const)
              .filter((s) => !(i === 0 && s === 1))
              .flatMap((s) =>
                seen(
                  `${s < 0 ? "left" : "right"}${i}`,
                  tooth(t, s * (row(LOWER)[i]! * IN_MOUTH + push), 1),
                ),
              ),
          ),
        ),
        ...shown("looseTooth", 1 - eased(c, 2.2, 2.6), () =>
          seen(
            "baby",
            putAll(
              facing(BABY.wide * IN_MOUTH, BABY.crown * IN_MOUTH, 1),
              [LOOSE, lowerGum(LOOSE)],
              tilt,
            ),
          ),
        ),
        group({ key: "gums" }, [
          facets(
            [
              [
                ...Array.from({ length: 33 }, (_, i): Vec => {
                  const x = -2.6 + (5.2 * i) / 32;
                  return [x, lowerGum(x) + 0.02];
                }),
                [2.6, -2.2],
                [-2.6, -2.2],
              ],
            ],
            HUE.gum,
            { key: "lower" },
          ),
        ]),
      ]),
      ...shown("wobble", eased(c, 1.5, 1.9) * (1 - eased(c, 2.1, 2.4)), () => [
        strokes([WOBBLE], "#ffffff", 0.05, { key: "arc" }),
        facets(
          [WOBBLE, WOBBLE.toReversed()].map((l): Vec[] => {
            const [end, before] = [l.at(-1)!, l.at(-4)!];
            const way = libm.atan2(end[1] - before[1], end[0] - before[0]);
            return putAll(
              [
                [0.13, 0],
                [-0.04, 0.09],
                [-0.04, -0.09],
              ],
              end,
              way,
            );
          }),
          "#ffffff",
          { key: "heads" },
        ),
      ]),
    ]),
  ];
};

// ----- The words ----------------------------------------------------------------------------------------------

const SAID: readonly (readonly [string, string])[] = [
  ["a baby tooth, held by its root,", "and an adult tooth forming below"],
  ["the adult tooth grows and moves up,", "and cells dissolve the baby root"],
  ["little of the root is left,", "so the tooth wobbles"],
  ["it falls out, nearly all crown,", "and the gap is only for a while"],
  ["the adult tooth", "comes up through the gum"],
  ["it has come up to the bite, larger,", "its root still growing"],
];

const written = (c: number): Element[] => {
  const said = SAID[Math.floor(c + 0.5)]!;
  // On the crown while it is in the jaw, and lower once the crown is out,
  // so that its line keeps clear of the gum's.
  const top = u(
    adultPut(c)([
      0.35 * ADULT.thick,
      Math.min(0.24 * ADULT.crown, -2.9 - adultY(c)),
    ]),
  );
  const baby = u(babyPut(c)([-0.42 * BABY.thick, 0.5 * BABY.crown]));
  const labelX = 5.75;
  const which = c < 2.5 ? "this tooth" : c < 3.5 ? "the gap" : "the new tooth";
  const y = Math.min(-0.95, top[1]);
  const cell = u(babyPut(c)(eaten(c).cells.at(-1)!));
  return [
    word("title", said[0], [-6.9, 3.62], 0.34, "left"),
    word("titleToo", said[1], [-6.9, 3.2], 0.34, "left"),
    word(
      "cutSaid",
      "the same tooth, cut from front to back",
      [6.9, 3.2],
      0.27,
      "right",
    ),
    word("frontSaid", "lip and chin", [u([-8.8, 0])[0], -3.33], 0.27),
    word("backSaid", "tongue side", [u([7.6, 0])[0], -3.33], 0.27),
    strokes(
      [[m([LOOSE, lowerGum(LOOSE) + 0.2]), m([LOOSE, -2.45])]],
      HUE.ink,
      0.03,
      {
        key: "whichLeader",
      },
    ),
    word("which", which, [m([LOOSE, 0])[0], -2.72], 0.27, "center", HUE.ink),
    ...shown("babySaid", babyAt(c), () => [
      strokes([[[1.85, 1.95], baby]], AXIS, 0.03, { key: "leader" }),
      word("babyName", "baby tooth", [0.35, 1.87], 0.27, "left"),
    ]),
    ...shown("cellsSaid", eatingAt(c), () => [
      strokes([[[5.25, 1.02], cell]], AXIS, 0.03, { key: "leader" }),
      word("cellsName", "cells dissolving", [4.85, 1.52], 0.27, "left"),
      word("cellsToo", "the root", [4.85, 1.2], 0.27, "left"),
    ]),
    strokes([[[labelX - 0.08, 0.32], u([4.9, -2.9])]], AXIS, 0.03, {
      key: "gumLeader",
    }),
    word("gumName", "gum", [labelX, 0.24], 0.27, "left"),
    word("boneName", "bone", u(BONE_NAME), 0.25, "center", HUE.ink),
    strokes([[[labelX - 0.08, y], top]], AXIS, 0.03, { key: "adultLeader" }),
    word("adultName", "adult", [labelX, y + 0.02], 0.27, "left"),
    word("adultToo", "tooth", [labelX, y - 0.3], 0.27, "left"),
  ];
};

// ----- The drawing --------------------------------------------------------------------------------------------

export interface BabyTeethBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}

const drawing = (c: number): Element[] => [
  ...mouth(c),
  ...cut(c),
  ...written(c),
];
const solid = { fill: "#000000", stroke: null };
const FRAMES: readonly Element[] = [
  path(FACE, { key: "faceFrame", ...solid }),
  facets([all(GUM), all(LIP)], "#000000", { key: "cutFrame" }),
];
export const drawBabyTeeth = (b: BabyTeethBuild): Element[] => [
  group(
    { key: "babyTeeth", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, [], ["face"], (color) =>
      silhouetteOf(FRAMES, color),
    ),
  ),
];
export const BABY_TEETH_BOUNDS: readonly [number, number, number, number] = [
  -7, -3.4, 7, 3.95,
];

/** Where a label for each part ends. */
export function babyTeethAnchors(b: BabyTeethBuild): Record<string, Vec> {
  const c = b.course;
  const here = drawnKeys(drawBabyTeeth(b));
  const [baby, adult] = [babyPut(c), adultPut(c)];
  const every: Record<string, Vec> = {
    babyTooth: u(baby([-0.3 * BABY.thick, 0.35 * BABY.crown])),
    adultTooth: u(adult([0.3 * ADULT.thick, 0.24 * ADULT.crown])),
    cells: u(baby(eaten(c).cells[1]!)),
    gum: u([-4.9, -5.2]),
    bone: u([-4.6, -10.5]),
    // In the soft tissue behind the tooth, between it and the bone.
    sac: u(adult([0.44 * ADULT.thick + 0.42, 0])),
    lip: u([-10, -8]),
    upperTeeth: m([-row(UPPER)[0]! * IN_MOUTH, 0.2]),
    lowerTeeth: m([-LOOSE, lowerGum(LOOSE) + 0.35]),
    looseTooth: m([LOOSE - 0.12, lowerGum(LOOSE) + 0.35]),
    newTooth: m([
      LOOSE - 0.1,
      lowerGum(LOOSE) + Math.max(0.06, (edgeAt(c) * IN_MOUTH) / 2),
    ]),
  };
  return Object.fromEntries(Object.entries(every).filter(([k]) => here.has(k)));
}

// ----- Props --------------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 is a baby tooth held by its root, an adult tooth forming below; 1, the adult tooth moving up as cells dissolve the root; 2, the tooth loose; 3, out; 4, the adult tooth coming through the gum; 5, in its place. */
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

/** When each part that isn't always there is drawn. */
const SHOWN = {
  babyTooth: '"course" 0 to 3, until it has fallen',
  looseTooth: '"course" 0 to 2, until it falls',
  cells: '"course" 1 or 2, as the root dissolves',
  sac: '"course" 0 to 3, while the adult tooth is under the gum',
  newTooth: '"course" 4 or 5, once it is through the gum',
} as const;
function absentOf(b: BabyTeethBuild): Record<string, string> {
  const here = drawnKeys(drawBabyTeeth(b));
  return Object.fromEntries(
    Object.entries(SHOWN)
      .filter(([k]) => !here.has(k))
      .map(([k, when]) => [k, `is drawn at ${when}`]),
  );
}

function buildOf(p: Props): BabyTeethBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a baby tooth held by its root, to ${LAST}, the adult tooth in its place, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const babyTeethBuild = (
  given: Record<string, unknown>,
): BabyTeethBuild => buildOf(props.parse(given));

export const BabyTeeth = component({
  describe:
    "Why baby teeth fall out: an adult tooth growing beneath, cells dissolving the baby tooth's root until it wobbles and falls, and the adult tooth coming in.",
  props,
  presets: "asset",
  render: (p: Props) => drawBabyTeeth(buildOf(p)),
  anchors: (p: Props) => babyTeethAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => BABY_TEETH_BOUNDS,
});
