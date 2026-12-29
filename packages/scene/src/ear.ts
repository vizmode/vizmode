/**
 * Ear: an ear cut through from the front, from the canal to the cochlea,
 * and a sound going in (notebooks/anatomy.md, "how we hear"). The eardrum
 * moves, the three small bones pass it on, the fluid behind the oval
 * window moves and the round window gives, and a wave runs along the
 * basilar membrane to the place that is that note's own.
 *
 * Composed from published measurements, in millimeters by `MM`, and from
 * no scan: no source this library has holds a middle or an inner ear. How
 * far things move is not to scale, since in life it is too little to see.
 */

import { lined, part } from "./cell-draw.ts";
import {
  DEG,
  add,
  darker,
  dist,
  dots,
  inside,
  facets,
  mid,
  ramp,
  ribbon,
  rings,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { PALETTE } from "./color.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is measured, in millimeters -------------------------------------------

/** Scene units to a millimeter. */
export const MM = 0.14;
export const CANAL = { long: 25, wide: 7 } as const;
/** The eardrum, and its angle with the canal's floor. */
export const DRUM = { across: 9.59, tilt: 55, deep: 2 } as const;
export const STAPES = { long: 2.97, footplate: 2.93 } as const;
/** How much longer the malleus's handle is than the incus's arm. */
export const LEVER = 1.3;
/** The basilar membrane: its length, its turns, and its width at each end. */
export const MEMBRANE = {
  long: 35,
  turns: 2.75,
  base: 0.12,
  apex: 0.5,
} as const;
/** The semicircular canals, each two thirds of a circle of its length. */
export const CANALS = { anterior: 17.5, posterior: 20, lateral: 13.5 } as const;

/** The notes a person hears, in hertz. */
export const HEARD = [20, 20_000] as const;

/**
 * Where along the basilar membrane a note is heard, in millimeters from
 * the oval window: Greenwood's map of the human cochlea,
 * f = 165.4 (10^(2.1 x) - 0.88), x the share of the way from the apex.
 */
export const placeOf = (hz: number): number =>
  MEMBRANE.long * (1 - clamp(libm.log10(hz / 165.4 + 0.88) / 2.1));

// ----- Where things are -----------------------------------------------------------
// From the middle of the eardrum: x inward, to the middle of the head, y up.

const ALONG: Vec = [libm.cos(DRUM.tilt * DEG), -libm.sin(DRUM.tilt * DEG)];
export const INWARD: Vec = [-ALONG[1], ALONG[0]];
const plus = (p: Vec, d: Vec, k: number): Vec => [
  p[0] + d[0] * k,
  p[1] + d[1] * k,
];
export const DRUM_TOP = plus([0, 0], ALONG, -DRUM.across / 2);
export const DRUM_LOW = plus([0, 0], ALONG, DRUM.across / 2);
const UMBO = plus([0, 0], INWARD, DRUM.deep);

/** What the malleus and the incus rock about, as one. */
const PIVOT: Vec = [0, 6.6];
/** Where the incus meets the stapes, and the middle of its footplate. */
const JOINT: Vec = [1.85, 2.6];
const PISTON: Vec = [libm.cos(20 * DEG), libm.sin(20 * DEG)];
const PLATE = plus(JOINT, PISTON, STAPES.long);
/** How far a push rocks the two bones, drawn: in life far too little to see. */
const ROCK = 8 * DEG;

/** How long the two bones' arms are, from what they rock about. */
export const armsOf = (): { handle: number; arm: number } => ({
  handle: dist(PIVOT, UMBO),
  arm: dist(PIVOT, JOINT),
});

const turned = (p: Vec, c: Vec, a: number): Vec => {
  const [x, y] = [p[0] - c[0], p[1] - c[1]];
  const [co, si] = [libm.cos(a), libm.sin(a)];
  return [c[0] + x * co - y * si, c[1] + x * si + y * co];
};

/** Where the eardrum's tip is when the bones are pushed in, 1, or out, -1. */
export const tipAt = (push: number): Vec => turned(UMBO, PIVOT, ROCK * push);

/** Where the cochlea's passages start, and how far they run straight. */
const START: Vec = [6.6, 0.2];
const HOOK = 4;
const N = 280;
const STEP = MEMBRANE.long / N;
/** How tightly it winds at each step, coiled: from 3 millimeters round to 0.6. */
const WINDS: readonly number[] = (() => {
  const raw = Array.from({ length: N }, (_, i) => {
    const s = (i + 0.5) * STEP;
    return s < HOOK
      ? 0
      : 1 / lerp(3, 0.62, (s - HOOK) / (MEMBRANE.long - HOOK));
  });
  const sum = raw.reduce((a, k) => a + k * STEP, 0);
  return raw.map((k) => (k * MEMBRANE.turns * 2 * Math.PI) / sum);
})();
/** The membrane's line, coiled at 0 and straight at 1. */
export function courseAt(uncoil: number): Vec[] {
  let heading = 0;
  let at = START;
  const line = [at];
  for (const k of WINDS) {
    const turn = k * STEP * (1 - uncoil);
    heading -= turn / 2;
    at = [at[0] + STEP * libm.cos(heading), at[1] + STEP * libm.sin(heading)];
    heading -= turn / 2;
    line.push(at);
  }
  return line;
}
/** Half the width of the cochlea's two passages together. */
const halfAt = (s: number): number =>
  lerp(1.15, 0.45, libm.pow(clamp(s / MEMBRANE.long), 0.6));

// ----- A sound ---------------------------------------------------------------------

/** What each count is, the first few. */
export const SOUND_STEPS: readonly string[] = [
  "quiet",
  "the sound has come down the canal to the eardrum",
  "a push: the eardrum and the bones go in, the oval window with them, and the round window bulges out",
  "a pull: all of them back the other way",
  "a push again, and the wave runs on along the membrane",
  "a pull",
  "a push, and the wave has come to the note's place and grows no further",
];
const MOST = 60;

/** How far in the eardrum is: 1 in, -1 out. */
export function pushAt(sound: number): number {
  return sound <= 1
    ? 0
    : sound < 2
      ? smoothstep(sound - 1)
      : libm.cos(Math.PI * sound);
}

/** How many half waves lie between the oval window and the note's place. */
const BEHIND = 3;
/**
 * The wave along the membrane, -1 to 1 of its most, at s millimeters: it
 * grows to the note's place, slowing and crowding, and dies soon after.
 */
export function waveAt(s: number, sound: number, place: number): number {
  const near = Math.max(place, 1.2);
  const u = s / near;
  const tall =
    u <= 1
      ? 0.1 + 0.9 * libm.exp(-2.6 * (1 - u)) * smoothstep(clamp(u * 3))
      : libm.exp(-((s - near) * (s - near)) / (2 * 1.1 * 1.1));
  const late = BEHIND * libm.pow(u, 1.8);
  const come = smoothstep(clamp(sound - 1 - late));
  return tall * come * libm.cos(Math.PI * (sound - late));
}

// ----- The drawing -----------------------------------------------------------------

export const HUES = {
  skin: "#e9b79b",
  cartilage: "#b9d3cf",
  bone: "#e8dcc2",
  grain: "#cdbb97",
  air: "#8fa9bd",
  drum: "#e08f8a",
  lining: "#d88f8c",
  malleus: "#f2c14e",
  incus: "#e7964f",
  stapes: "#c9655a",
  fluid: "#9fd0ea",
  fluidLow: "#c3e3f3",
  labyrinth: "#7b86c9",
  fleck: "#3f86b8",
  window: "#4a5aa8",
  membrane: "#7a3f98",
  place: "#ff5d8f",
  nerve: "#f2d35c",
  sound: PALETTE.blue!,
  ink: "#4b4034",
  bar: "#8a8f98",
} as const;

export interface EarBuild {
  readonly sound: number;
  readonly note: number;
  readonly uncoil: number;
  readonly scaleBar: boolean;
  readonly outline?: string | undefined;
}
interface Drawing {
  readonly els: Element[];
  readonly anchors: Readonly<Record<string, Vec>>;
}

const u2 = ([x, y]: Vec): Vec => [x * MM, y * MM];
const all = (pts: readonly Vec[]): Vec[] => pts.map(u2);
/** A curve through a few points, as many. */
function through(pts: readonly Vec[], per = 10): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [
      pts[Math.max(0, i - 1)]!,
      pts[i]!,
      pts[i + 1]!,
      pts[Math.min(pts.length - 1, i + 2)]!,
    ];
    for (let k = 0; k < per; k++) {
      const t = k / per;
      const at = (j: 0 | 1): number =>
        0.5 *
        (2 * b[j] +
          (c[j] - a[j]) * t +
          (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t +
          (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([at(0), at(1)]);
    }
  }
  out.push(pts.at(-1)!);
  return out;
}

/** The drawing's edges, in millimeters from the middle of the eardrum. */
export const TOP = 14.6;
export const LOW = -12.6;
const LEFT = -36;
export const RIGHT = 18.5;
/** Where the canal goes from cartilage into bone, a third of the way in. */
const SEAM = -16.5;
/** The canal's two walls, from the outside in: an S, its outer third in cartilage. */
export const ROOF = through([
  [-27.4, 4.6],
  [-25, 2.9],
  [-20, 2.5],
  [-14, 4.3],
  [-8, 4.4],
  DRUM_TOP,
]);
export const FLOOR = through([
  [-27, -6.4],
  [-24.6, -4.4],
  [-19, -4.4],
  [-13, -2.8],
  [-6, -3],
  [-1, -4.2],
  DRUM_LOW,
]);
/** The air behind the eardrum, up to the roof over the bones. */
export const CAVITY = through([
  DRUM_TOP,
  [-3.3, 6],
  [-2.6, 9],
  [0.6, 10],
  [3, 9.2],
  [3.4, 7],
  [4.1, 5.4],
  [5, 3.4],
  [5.5, 2],
  [5.2, 1],
  [6.5, 0.2],
  [6.5, -0.9],
  [5.2, -1.9],
  [5.4, -3.6],
  [6.6, -5.6],
]);
/** The tube to the throat, running on down out of the drawing. */
export const TUBE_IN = through([
  [6.6, -5.6],
  [8, -8.2],
  [10.2, LOW],
]);
export const TUBE_OUT = through([
  [7.8, LOW],
  [5.4, -8.6],
  [3.9, -6.2],
  DRUM_LOW,
]);

/** The semicircular canals' loops, turned a little so that all three show. */
interface Loop {
  readonly key: "anteriorCanal" | "posteriorCanal" | "lateralCanal";
  readonly line: readonly Vec[];
  /** Where its swelling is. */
  readonly swell: Vec;
}
const LOOPS: readonly Loop[] = (() => {
  const radius = (long: number): number => long / (240 * DEG);
  // The two upright ones rise from one stem, at right angles to each other:
  // seen from between them, they are 0.8 and 0.6 of their width.
  const stem: Vec = [10.4, 5.4];
  const upright = (long: number, seen: number): Vec[] => {
    const r = radius(long);
    return Array.from({ length: 25 }, (_, i): Vec => {
      const a = (-30 + 240 * (i / 24)) * DEG;
      return [
        stem[0] + seen * r * (libm.cos(a) - libm.cos(30 * DEG)),
        stem[1] + r * (0.5 + libm.sin(a)),
      ];
    });
  };
  const r = radius(CANALS.lateral);
  const flat = Array.from({ length: 25 }, (_, i): Vec => {
    const a = (-30 + 240 * (i / 24)) * DEG;
    return turned(
      [7.2 - r * libm.cos(a), 5.9 + r * 0.42 * libm.sin(a)],
      [7.2, 5.9],
      -12 * DEG,
    );
  });
  const front = upright(CANALS.anterior, 0.8);
  const back = upright(CANALS.posterior, 0.6);
  return [
    { key: "posteriorCanal", line: back, swell: back.at(-1)! },
    { key: "anteriorCanal", line: front, swell: front.at(-1)! },
    { key: "lateralCanal", line: flat, swell: flat.at(-1)! },
  ];
})();
const VESTIBULE: readonly Vec[] = [
  plus(PLATE, [PISTON[1], -PISTON[0]], -1.5),
  [5.2, 6.1],
  [7.2, 6.9],
  [9.6, 6.6],
  [10.4, 4.6],
  [9.8, 2.6],
  [9.4, 1.35],
  [6.6, 1.35],
  plus(PLATE, [PISTON[1], -PISTON[0]], 1.5),
];

/** A bone of the middle ear, its pieces filled as one. */
const bone = (loops: readonly (readonly Vec[])[], color: string): Element[] => [
  soft(
    loops.map((l) => wound(all(l))),
    color,
    { key: "bone" },
  ),
];
/** A loop going round one way, so that two that overlap fill as one. */
const wound = (l: readonly Vec[]): Vec[] => {
  const area = l.reduce((sum, [x, y], i) => {
    const [nx, ny] = l[(i + 1) % l.length]!;
    return sum + x * ny - nx * y;
  }, 0);
  return area < 0 ? l.toReversed() : [...l];
};

const speak = (hz: number): string =>
  hz >= 1000 && hz % 1000 === 0
    ? `${hz / 1000},000 Hz`
    : `${Math.round(hz)} Hz`;

function drawing(b: EarBuild): Drawing {
  const push = pushAt(b.sound);
  const place = placeOf(b.note);
  const rock = ROCK * push;
  const rocked = (p: Vec): Vec => turned(p, PIVOT, rock);
  const joint = rocked(JOINT);
  // The stapes slides along its own line, by what the incus's tip gives it.
  const slid =
    (joint[0] - JOINT[0]) * PISTON[0] + (joint[1] - JOINT[1]) * PISTON[1];
  const slide = (p: Vec): Vec => plus(p, PISTON, slid);
  const umbo = rocked(UMBO);

  // ----- The outer ear, and the bone it runs into
  const corner = (c: Vec, from: number): Vec[] =>
    Array.from({ length: 7 }, (_, i) => spoke(c, 2, (from + i * 15) * DEG));
  const above: Vec[] = [
    [SEAM + 1, TOP],
    ...ROOF.filter(([x]) => x > SEAM),
    ...CAVITY,
    ...TUBE_IN,
    ...corner([RIGHT - 2, LOW + 2], -90),
    ...corner([RIGHT - 2, TOP - 2], 0),
  ];
  const below: Vec[] = [
    [SEAM - 1, LOW],
    ...FLOOR.filter(([x]) => x > SEAM),
    ...TUBE_OUT.toReversed(),
  ];
  const upper: Vec[] = [
    ...through([
      [-30.5, TOP],
      [-32.6, 10.6],
      [-31.2, 7.2],
      [-28.6, 7.4],
      [-27.4, 4.6],
    ]),
    ...ROOF.filter(([x]) => x < SEAM + 0.8),
    [SEAM + 1, TOP],
  ];
  const lower: Vec[] = [
    ...through([
      [-27.6, LOW],
      [-30, -10.6],
      [-30.4, -8.2],
      [-28.8, -6.6],
      [-27, -6.4],
    ]),
    ...FLOOR.filter(([x]) => x < SEAM + 0.8),
    [SEAM - 1, LOW],
  ];
  const grains: [number, number, number][] = [];
  for (let n = 0; n < 190; n++) {
    const x = lerp(SEAM, RIGHT - 0.8, (0.5 + n * 0.7548776662466927) % 1);
    const y = lerp(LOW + 0.8, TOP - 0.8, (0.5 + n * 0.5698402909980532) % 1);
    const r = 0.1 + 0.16 * ((n * 0.618034) % 1);
    if (inside(above, [x, y]) || inside(below, [x, y])) {
      grains.push([x * MM, y * MM, r * MM]);
    }
  }
  const cavity = [...CAVITY, DRUM_LOW];
  const passage = [...ROOF, ...FLOOR.toReversed()];

  // ----- The eardrum, a shallow cone drawn in at its tip by the malleus
  const skinOf = (): Vec[] => {
    const bow = (a: Vec, c: Vec): Vec =>
      plus(mid(a, c, 0.5), INWARD, 0.35 * (1 - 0.4 * push));
    return through([
      DRUM_TOP,
      bow(DRUM_TOP, umbo),
      umbo,
      bow(umbo, DRUM_LOW),
      DRUM_LOW,
    ]);
  };
  const drum = skinOf();

  // ----- The three bones
  const handle = through(
    (
      [
        [-0.4, 6.4],
        [-1.25, 4.9],
        [-0.5, 3.55],
        [0.6, 2.4],
        plus(UMBO, INWARD, 0.3),
      ] as Vec[]
    ).map(rocked),
  );
  const malleus = [
    ribbon(handle, (t) => lerp(0.8, 0.28, libm.pow(t, 0.6))),
    Array.from({ length: 16 }, (_, i): Vec => {
      const a = (i / 16) * 2 * Math.PI;
      return rocked([-0.45 + 1.3 * libm.cos(a), 7.35 + 1.35 * libm.sin(a)]);
    }),
  ];
  const incus = [
    ribbon(
      through([
        [2, 7.2],
        [2.35, 5.6],
        [2.2, 3.9],
        [1.5, 2.75],
      ]).map(rocked),
      (t) => lerp(0.95, 0.32, libm.pow(t, 0.55)),
    ),
    (
      [
        [0.75, 8.1],
        [1.7, 8.7],
        [3, 8.5],
        [3.1, 7.3],
        [2.6, 6.2],
        [1.5, 6.1],
        [0.95, 7],
      ] as Vec[]
    ).map(rocked),
  ];
  const across: Vec = [-PISTON[1], PISTON[0]];
  const st = (along: number, up: number): Vec =>
    slide(plus(plus(JOINT, PISTON, along), across, up));
  const half = STAPES.footplate / 2;
  const arch = through([
    st(STAPES.long - 0.25, half - 0.25),
    st(1.7, half - 0.35),
    st(0.75, 0.42),
    st(0.35, 0),
    st(0.75, -0.42),
    st(1.7, -half + 0.35),
    st(STAPES.long - 0.25, -half + 0.25),
  ]);
  const plate = [st(STAPES.long - 0.12, half), st(STAPES.long - 0.12, -half)];

  // ----- The inner ear
  const hall = VESTIBULE.map((p, i) =>
    i === 0 || i === VESTIBULE.length - 1 ? plus(p, PISTON, slid) : p,
  );
  const line = courseAt(b.uncoil);
  const normal = line.map((_, i): Vec => {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(N, i + 1)]!;
    const d = dist(a, c);
    return [-(c[1] - a[1]) / d, (c[0] - a[0]) / d];
  });
  const wide = line.map((_, i) => halfAt(i * STEP));
  // Straightened, the wave stands taller, since there is room to see it.
  const reach = lerp(0.4, 0.85, b.uncoil);
  const lift = line.map(
    (_, i) => -reach * wide[i]! * waveAt(i * STEP, b.sound, place),
  );
  const off = (i: number, k: number): Vec => plus(line[i]!, normal[i]!, k);
  const side = (i0: number, i1: number, k: (i: number) => number): Vec[] => {
    const out: Vec[] = [];
    for (let i = i0; i < i1; i += 2) {
      out.push(off(i, k(i)));
    }
    out.push(off(i1, k(i1)));
    return out;
  };
  // In lengths, the outer turns first, so each turn lies over the one before.
  const LENGTHS = 28;
  const turns: Element[] = [];
  for (let n = 0; n < LENGTHS; n++) {
    const i0 = (n * N) / LENGTHS;
    const i1 = ((n + 1) * N) / LENGTHS;
    const i2 = Math.min(N, i1 + 4);
    // The fluid starts a little before its wall, over the last length's
    // own, so that no seam shows.
    const strip = (
      from: number,
      a: (i: number) => number,
      c: (i: number) => number,
    ) => all([...side(from, i2, a), ...side(from, i2, c).reverse()]);
    const wet = Math.max(0, i0 - 3);
    const wall = 0.2;
    turns.push(
      group({ key: `length${n}` }, [
        facets(
          [
            strip(
              i0,
              (i) => wide[i]! + wall,
              (i) => -wide[i]! - wall,
            ),
          ],
          HUES.labyrinth,
        ),
        facets(
          [
            strip(
              wet,
              (i) => wide[i]!,
              (i) => lift[i]!,
            ),
          ],
          HUES.fluid,
        ),
        facets(
          [
            strip(
              wet,
              (i) => lift[i]!,
              (i) => -wide[i]!,
            ),
          ],
          HUES.fluidLow,
        ),
      ]),
    );
  }
  const thick = (i: number): number =>
    lerp(MEMBRANE.base, MEMBRANE.apex, i / N) / 2 + 0.03;
  const membrane = [
    ...side(0, N, (i) => lift[i]! + thick(i)),
    ...side(0, N, (i) => lift[i]! - thick(i)).reverse(),
  ];
  // Flecks in the fluid: it shifts as far as it is pushed, less and less
  // toward the note's place, where the push goes through the membrane.
  const flecks = (upper: boolean): [number, number, number][] =>
    Array.from({ length: 24 }, (_, k) => {
      const s = 1.6 + k * 1.4;
      const gone = 0.9 * push * clamp(1 - s / Math.max(place, 1.2));
      const i = Math.round(
        clamp((s + (upper ? gone : -gone)) / MEMBRANE.long) * N,
      );
      const [x, y] = off(i, (upper ? 0.62 : -0.62) * wide[i]!);
      return [x * MM, y * MM, 0.13 * MM];
    });
  // The far end, where the two passages join round the membrane's end.
  const tip = line[N]!;
  const tipR = halfAt(MEMBRANE.long);
  const round = (r: number): Vec[] =>
    Array.from({ length: 13 }, (_, i): Vec => {
      const a = libm.atan2(normal[N]![1], normal[N]![0]) - (i / 12) * Math.PI;
      return spoke(tip, r, a);
    });

  const placeI = Math.round(clamp(place / MEMBRANE.long) * N);
  const heard = clamp((b.sound - 1 - BEHIND) / 2);
  const spot = off(placeI, lift[placeI]!);

  // The round window, at the lower passage's start: out when the oval is in.
  const r0 = off(0, -0.12);
  const r1 = off(0, -halfAt(0));
  const bulge = plus(mid(r0, r1), [-1, 0], 0.15 + 0.6 * push);
  const roundWindow = Array.from({ length: 13 }, (_, i): Vec => {
    const a = (i / 12) * Math.PI;
    const p = mid(r0, r1, (1 - libm.cos(a)) / 2);
    return plus(p, [bulge[0] - r0[0], 0], libm.sin(a));
  });

  // ----- The sound in the air: where it is crowded, a wave apart
  const lambda = 8;
  const coming =
    b.sound <= 0
      ? []
      : Array.from({ length: 40 }, (_, k) => {
          const gone = (Math.max(1, b.sound) / 2 - 1 - k) * lambda;
          return gone - (1 - smoothstep(clamp(b.sound))) * 34;
        }).filter((x) => x > LEFT - 2 && x < 0.4);
  // After the count's own last wave more keep coming.
  const crest = (x: number): Vec[] => {
    const inside = ramp(x, -33, -25);
    const roof = lerp(10.5, 4.6, inside);
    const tilt = ramp(x, -12, 0);
    return Array.from({ length: 11 }, (_, i): Vec => {
      const v = lerp(-1, 1, i / 10);
      const y = v * roof - (1 - ramp(x, -20, -12)) * 1;
      return [
        x + lerp(-2.6 * v * v, -y * (ALONG[0] / -ALONG[1]) * -1 * -1, tilt),
        y,
      ];
    });
  };

  const nerve = (pts: Vec[], w0: number, w1: number): Vec[] =>
    ribbon(all(through(pts, 6)), (t) => lerp(w0, w1, t) * MM).map(([x, y]) => [
      Math.min(x, RIGHT * MM),
      y,
    ]);
  const coil = 1 - b.uncoil;
  const scaleX = -13.4;

  const marks = [100, 1000, 10_000];
  const ticks = ramp(b.uncoil, 0.85, 1);

  return {
    els: [
      ...part("temporalBone", [
        facets([all(above), all(below)], HUES.bone, { key: "bed" }),
        dots(grains, HUES.grain, { key: "grain" }),
      ]),
      ...part("outerEar", [
        facets([all(upper), all(lower)], HUES.skin, { key: "flesh" }),
        strokes(
          [
            all(
              through([
                [-30.6, 10.6],
                [-29.2, 9],
                [-27, 8],
                [-25, 5],
                [-21, 4.3],
                [-18, 5],
              ]),
            ),
            all(
              through([
                [-28.4, -8.4],
                [-26, -7.2],
                [-23, -6],
                [-19, -5.7],
              ]),
            ),
          ],
          HUES.cartilage,
          0.2,
          { key: "cartilage" },
        ),
      ]),
      ...part("earCanal", [
        facets([all(passage)], HUES.air, { opacity: 0.4 }),
        strokes([all(ROOF), all(FLOOR)], darker(HUES.skin, 0.14), 0.05, {
          key: "lining",
        }),
      ]),
      ...part("middleEar", [
        facets([all(cavity)], HUES.air, { opacity: 0.4 }),
        strokes([all(CAVITY)], HUES.lining, 0.05, { key: "lining" }),
      ]),
      ...part("eustachianTube", [
        facets([all([...TUBE_IN, ...TUBE_OUT])], HUES.air, { opacity: 0.4 }),
        strokes([all(TUBE_IN), all(TUBE_OUT)], HUES.lining, 0.05, {
          key: "wall",
        }),
      ]),
      ...part(
        "soundWaves",
        coming.length === 0
          ? []
          : [
              group(
                {
                  key: "outside",
                  clip: all([
                    [LEFT, TOP],
                    [LEFT, LOW],
                    [-27, LOW],
                    ...FLOOR,
                    ...drum.toReversed(),
                    ...ROOF.toReversed(),
                    [-27, TOP],
                  ]),
                },
                coming.map((x, k) =>
                  strokes([all(crest(x))], HUES.sound, 0.075, {
                    key: `crest${k}`,
                    opacity: 0.85,
                  }),
                ),
              ),
            ],
      ),
      ...part(
        "auditoryNerve",
        [
          facets(
            [
              nerve(
                [
                  [10.4, -2.6],
                  [13, -1.2],
                  [16, 0.6],
                  [RIGHT + 2, 1],
                ],
                1.1,
                1.2,
              ),
            ],
            HUES.nerve,
          ),
        ],
        coil,
      ),
      ...part(
        "balanceNerve",
        [
          facets(
            [
              nerve(
                [
                  [9.6, 4.4],
                  [12.4, 3.6],
                  [15, 2.6],
                  [RIGHT + 2, 2.5],
                ],
                0.6,
                0.7,
              ),
            ],
            darker(HUES.nerve, 0.08),
          ),
        ],
        coil,
      ),
      ...LOOPS.flatMap((l) =>
        part(l.key, [
          strokes([all(l.line)], HUES.labyrinth, 1.5 * MM, { key: "wall" }),
          dots(
            [[l.swell[0] * MM, l.swell[1] * MM, 1.15 * MM]],
            HUES.labyrinth,
            { key: "swelling" },
          ),
          strokes([all(l.line)], HUES.fluid, 1.05 * MM, { key: "fluid" }),
          dots([[l.swell[0] * MM, l.swell[1] * MM, 0.9 * MM]], HUES.fluid, {
            key: "inside",
          }),
        ]),
      ),
      ...part("vestibule", [
        rings([all(hall)], HUES.labyrinth, 0.4 * MM, { key: "wall" }),
        soft([all(hall)], HUES.fluid, { key: "hall" }),
      ]),
      ...part("cochlea", [
        ...turns,
        strokes(
          [
            all([
              [6.6, 1.4],
              [6.6, 0.8],
              [6.6, 0.2],
            ]),
          ],
          HUES.labyrinth,
          0.2 * MM,
          { key: "start" },
        ),
        facets(
          [
            all([
              [6.72, 1.9],
              [9.1, 1.9],
              [9.1, 0.9],
              [6.72, 0.9],
            ]),
          ],
          HUES.fluid,
          { key: "opening" },
        ),
        facets([all(round(tipR + 0.2))], HUES.labyrinth, { key: "end" }),
        facets([all(round(tipR))], HUES.fluid, { key: "join" }),
      ]),
      ...part("fluid", [
        dots(flecks(true), HUES.fleck, { key: "upper" }),
        ...(b.uncoil > 0.5
          ? [
              dots(flecks(false), HUES.fleck, {
                key: "lower",
                opacity: ramp(b.uncoil, 0.5, 1),
              }),
            ]
          : []),
      ]),
      ...part("basilarMembrane", [facets([all(membrane)], HUES.membrane)]),
      ...(heard > 0.01
        ? part("notePlace", [
            dots(
              [[spot[0] * MM, spot[1] * MM, 0.62 * MM * heard]],
              HUES.place,
              { key: "spot" },
            ),
            rings(
              [
                Array.from({ length: 20 }, (_, i) =>
                  spoke(u2(spot), 0.95 * MM * heard, (i / 20) * 2 * Math.PI),
                ),
              ],
              HUES.place,
              0.03,
              { key: "ring" },
            ),
          ])
        : []),
      ...part("roundWindow", [
        ...(push > -0.2
          ? [facets([all(roundWindow)], HUES.fluidLow, { key: "behind" })]
          : []),
        strokes([all(roundWindow)], HUES.window, 0.075),
      ]),
      ...part("ovalWindow", [
        strokes(
          [
            all([
              st(STAPES.long + 0.42, half + 0.25),
              st(STAPES.long + 0.42, 0),
              st(STAPES.long + 0.42, -half - 0.25),
            ]),
          ],
          HUES.window,
          0.06,
        ),
      ]),
      ...part("stapes", [
        strokes([all(arch)], HUES.stapes, 0.08, { key: "arch" }),
        strokes([all(plate)], HUES.stapes, 0.08, { key: "footplate" }),
        dots(
          [[...u2(st(0.3, 0)), 0.5 * MM] as [number, number, number]],
          HUES.stapes,
          { key: "head" },
        ),
      ]),
      ...part("incus", bone(incus, HUES.incus)),
      ...part("malleus", bone(malleus, HUES.malleus)),
      ...part("eardrum", [
        strokes([all(drum)], HUES.drum, 0.075, { key: "skin" }),
      ]),
      ...(ticks > 0.01
        ? part(
            "noteMap",
            marks.flatMap((hz, k) => {
              const i = Math.round((placeOf(hz) / MEMBRANE.long) * N);
              const from = u2(off(i, -wide[i]! - 0.4));
              const to = u2(off(i, -wide[i]! - 1.3));
              return [
                strokes([[from, mid(from, to), to]], HUES.bar, 0.035, {
                  key: `tick${k}`,
                }),
                text(speak(hz), {
                  key: `hz${k}`,
                  at: add(to, [0, -0.22]),
                  size: 0.26,
                  fill: to[0] < RIGHT * MM ? HUES.ink : HUES.bar,
                  align: "center",
                }),
              ];
            }),
            ticks,
          )
        : []),
      ...(b.scaleBar
        ? part("scaleBar", [
            strokes(
              [
                all([
                  [scaleX, LOW + 1],
                  [scaleX + 2.5, LOW + 1],
                  [scaleX + 5, LOW + 1],
                ]),
              ],
              HUES.ink,
              0.04,
            ),
            text("5 mm", {
              at: u2([scaleX + 2.5, LOW + 2.2]),
              size: 0.24,
              fill: HUES.ink,
              align: "center",
            }),
          ])
        : []),
    ],
    anchors: {
      eardrum: u2(umbo),
      ovalWindow: u2(st(STAPES.long + 0.42, 0)),
      roundWindow: u2(bulge),
      notePlace: u2(spot),
      farEnd: u2(tip),
    },
  };
}

/** Its parts, each a group by its key, for a drawing that shows some of them (ear-infection.ts). */
export const earParts = (b: EarBuild): readonly Element[] => drawing(b).els;

export const drawEar = (b: EarBuild): Element[] => [
  group(
    { key: "ear", trueColor: true, scaleWidth: true },
    lined(
      drawing(b).els,
      b.outline,
      ["temporalBone", "outerEar", "cochlea"],
      ["bed", "flesh", "bone"],
    ),
  ),
];

/** The layout box: wider by what the cochlea runs on to as it uncoils. */
export const earBounds = (
  b: EarBuild,
): readonly [number, number, number, number] => [
  LEFT * MM,
  LOW * MM,
  Math.max(RIGHT, START[0] + lerp(0, MEMBRANE.long + 1, b.uncoil)) * MM,
  TOP * MM,
];

// ----- The component --------------------------------------------------------------

const props = z.object({
  /** An ear by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** A sound going in, in half waves from 0, quiet. */
  sound: z.number().default(0),
  /** The note, in hertz, 20 to 20000. */
  note: z.number().default(440),
  /** How far the cochlea is straightened, 0 to 1. */
  uncoil: z.number().default(0),
  scaleBar: z.boolean().default(true),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): EarBuild {
  if (p.sound < 0 || p.sound > MOST) {
    throw new RenderError(
      `"sound" counts half waves of a sound going in, from 0 to ${MOST}, not ${p.sound}`,
      "sound",
    );
  }
  if (p.note < HEARD[0] || p.note > HEARD[1]) {
    throw new RenderError(
      `"note" is a note a person hears, from 20 to 20000 hertz, not ${p.note}`,
      "note",
    );
  }
  if (p.uncoil < 0 || p.uncoil > 1) {
    throw new RenderError(
      `"uncoil" goes from 0, the cochlea coiled, to 1, straight, not ${p.uncoil}`,
      "uncoil",
    );
  }
  return {
    sound: p.sound,
    note: p.note,
    uncoil: p.uncoil,
    scaleBar: p.scaleBar,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const earBuild = (given: Record<string, unknown>): EarBuild =>
  buildOf(props.parse(given));

export const Ear = component({
  describe:
    "An ear cut through from the front, composed from measurements: the canal, the eardrum, the three small bones, the semicircular canals and the cochlea, and a sound going in.",
  props,
  presets: "asset",
  render: (p: Props) => drawEar(buildOf(p)),
  anchors: (p: Props) => drawing(buildOf(p)).anchors,
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const why: Record<string, string> = {
      soundWaves: `there is no sound: give "sound": 1 or more`,
      notePlace: `the wave hasn't come to the note's place: give "sound": 6`,
      noteMap: `it is marked on the cochlea straightened: give "uncoil": 1`,
      auditoryNerve: `it is drawn with the cochlea coiled: give "uncoil": 0`,
      balanceNerve: `it is drawn with the cochlea coiled: give "uncoil": 0`,
      scaleBar: `it is left out: give "scaleBar": true`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: (p: Props) => earBounds(buildOf(p)),
});
