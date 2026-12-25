/**
 * What happens in the brain during a migraine, for someone who has them
 * (notebooks/assets.md, "What happens in the brain during a migraine").
 * On the left, a head cut down the middle, seen from the left, the brain
 * inside it; on the right, what the person sees, and in the headache the
 * brain's covering up close; under both, one line of time, its stages in
 * hours, and the aura's own minutes under what the person sees.
 *
 * "course" takes the stages in order: a migraine as a whole (0); the
 * first signs, hours or a day or two before (1); an aura beginning, a
 * slow wave of activity at the back of the brain, where sight is made
 * (2); the wave spreading at about 3 mm a minute, the cortex quiet
 * behind it, and in sight a zigzag edge growing outward from near where
 * the eyes look, a patch not seen behind it (3); the edge reaching the
 * edge of sight as the aura ends (4); the headache, the trigeminal nerve
 * carrying signals from the brain's covering and its vessels to the
 * brainstem and up (5); and after (6).
 *
 * The wave and the edge are one: from the aura's minutes comes how far
 * the wave has gone along the visual cortex, and from that, by how the
 * visual cortex maps sight, how far out the edge is. Nothing in it
 * flickers, flashes or shimmers: every part comes and goes once, slowly,
 * no color changes, and what moves differs in brightness from what is
 * under it by less than WCAG's flash does, since a flickering picture
 * could set off a migraine in whoever watches.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp, rings, soft, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { drawnKeys } from "./unseen.ts";

export const LAST = 6;

export const HUE = {
  skin: "#f1d8c6",
  bone: "#ebe3d4",
  // The brain's covering, the dura, and the brain in one calm rose; the
  // cerebellum and the brainstem as the brain figures color them, paler.
  dura: "#e3d3dc",
  brain: "#efd2d8",
  fold: "#e4c0c9",
  callosum: "#f5e9df",
  cerebellum: "#e2d2ec",
  stem: "#f3dcc3",
  // The visual cortex a deeper rose; the wave a full gold and the quiet
  // behind it a clear sky blue, each near the brain in brightness, so the
  // wave reads by its hue and never as a flash.
  visual: "#e5b9c6",
  wave: "#f6c83a",
  quiet: "#94dcf6",
  glow: "#f1c8a8",
  nerve: "#d9a63c",
  lit: "#e8b04a",
  vessel: "#cf8f9f",
  lumen: "#e7aab8",
  // What the person sees: a still scene in quiet middle tones, close to
  // each other in brightness, so it neither glares in dark nor fades in
  // light; the edge a full orange and the patch a plain gray, near the
  // scene in brightness, so they read by hue and never as a flash.
  field: "#88a6c6",
  hill: "#8aa874",
  crown: "#74a066",
  trunk: "#a68a68",
  wall: "#c99c84",
  roof: "#8194b4",
  fieldLine: "#b8c0ca",
  zigzag: "#e08a1e",
  patch: "#9c9c9c",
  look: "#4f5862",
  tissue: "#f2e3e7",
  cgrp: "#e9d0ec",
  signs: "#e3c27e",
  aura: "#b9a6dc",
  headache: "#d9a0b4",
  after: "#adc0cd",
} as const;

// ----- The time ----------------------------------------------------------------------------

/**
 * One attack, an example inside what sources give, in hours from when the
 * headache begins: first signs from 12 hours before (hours, up to 2 days:
 * NHS); an aura of 25 minutes (5 to 60: the Migraine Trust) ending 10
 * minutes before the headache (often 10 to 15: MedlinePlus); a headache of
 * 12 hours (4 hours to 3 days: NHS); and a day after it (hours or days:
 * the Migraine Trust).
 */
export const SIGNS_FROM = -12;
export const AURA_MINUTES = 25;
export const AURA_FROM = -35 / 60;
export const AURA_TO = AURA_FROM + AURA_MINUTES / 60;
export const HEADACHE_TO = 12;
export const AFTER_TO = 36;

/** The line of time, in hours, and where an hour is on it. */
export const LINE = { h0: -13.5, h1: 37.5, x0: -7.0, x1: 7.0 } as const;
export const xOfHour = (h: number): number =>
  lerp(LINE.x0, LINE.x1, (h - LINE.h0) / (LINE.h1 - LINE.h0));

/**
 * The aura's minutes on "course": 0 at 2, 18 at 3, where the zigzag and
 * the patch both read, and 24 at 4, near the edge of sight; on at the
 * same pace to the aura's end.
 */
export const MINUTE_AT_3 = 18;
export const MINUTE_AT_4 = 24;
export const minutesOf = (c: number): number =>
  c <= 3
    ? MINUTE_AT_3 * clamp(c - 2)
    : Math.min(
        AURA_MINUTES,
        MINUTE_AT_3 + (MINUTE_AT_4 - MINUTE_AT_3) * (c - 3),
      );
/** Where the aura's minutes end on "course". */
export const AURA_ENDS =
  3 + (AURA_MINUTES - MINUTE_AT_3) / (MINUTE_AT_4 - MINUTE_AT_3);

/** The hour each count stands at; between, it runs on with the stage. */
const KNOTS: readonly (readonly [number, number])[] = [
  [0, LINE.h0],
  [0.1, LINE.h0],
  [1, -8],
  [1.9, AURA_FROM],
  [2, AURA_FROM],
  [AURA_ENDS, AURA_TO],
  [5, 3],
  [5.5, HEADACHE_TO],
  [6, 24],
];
export const hourOf = (c: number): number => {
  if (c >= 2 && c <= AURA_ENDS) {
    return AURA_FROM + minutesOf(c) / 60;
  }
  const i = Math.max(
    0,
    KNOTS.findLastIndex(([k]) => k <= c),
  );
  const [k0, h0] = KNOTS[i]!;
  const next = KNOTS[i + 1];
  if (next === undefined) {
    return h0;
  }
  const [k1, h1] = next;
  return lerp(h0, h1, clamp((c - k0) / (k1 - k0)));
};

/** From when each count's words are said. */
export const WORDS_FROM = [0, 0.5, 1.9, 2.5, 3.5, 4.5, 5.6] as const;

// ----- The wave ------------------------------------------------------------------------------

/**
 * The wave crosses the visual cortex at about 3 mm a minute (Dahlem and
 * Hadjikhani, 2009; "a few millimetres per minute", the Migraine Trust).
 */
export const SPEED = 3;
/** Where it starts, in mm from where the center of sight is seen: judged, so the edge begins near where the eyes look. */
export const D0 = 10;
/**
 * How the visual cortex maps sight along its middle: what is θ degrees out
 * from where the eyes look is seen A·ln(1 + θ/E2) mm from where the
 * center is (Dahlem and Hadjikhani, after Horton and Hoyt).
 */
export const A = 17.3;
export const E2 = 0.75;
/** How far out sight goes to the side, in degrees, and so the visual cortex's length along its middle, about 83 mm. */
export const SIGHT = 90;
export const V1_MM = A * libm.log(1 + SIGHT / E2);
/** How many minutes of the wave's way behind it are quiet: judged. */
export const QUIET_MINUTES = 8;
/** The wave's own width, in minutes of its way. */
const FRONT_MINUTES = 1.2;

/** How far the wave has gone, in mm from where the center of sight is seen. */
export const waveAt = (minutes: number): number => D0 + SPEED * minutes;
/** Where in sight what a point of the visual cortex holds is, in degrees out. */
export const seenAt = (mm: number): number =>
  Math.min(SIGHT, E2 * (libm.exp(Math.max(0, mm) / A) - 1));
/** How much of the aura is drawn: it comes as the aura begins and goes as it ends. */
export const auraIn = (c: number): number =>
  ramp(c, 1.85, 2.0) * (1 - ramp(c, AURA_ENDS, AURA_ENDS + 0.25));

// ----- The head ----------------------------------------------------------------------------

/** Where the head is drawn: the figure's pixels to the scene, y up. */
const SCALE = 0.0039;
const AT: Vec = [-6.74, 2.55];
type Px = readonly [number, number];
const px = ([x, y]: Px): Vec => [AT[0] + SCALE * x, AT[1] - SCALE * y];
const pxs = (l: readonly Px[]): Vec[] => l.map(px);

/**
 * The brain cut down the middle, seen from the left, lent by the
 * library's figure "brain_inside" (BodyParts3D, CC BY 4.0): each part's
 * outline in the figure's pixels, y down, thinned to within 3 pixels.
 * It is the right hemisphere, seen from the middle.
 */
const FIGURE: Readonly<Record<string, readonly Px[]>> = {
  frontal: [
    [529, 31],
    [484, 35],
    [463, 50],
    [434, 49],
    [373, 57],
    [289, 78],
    [240, 108],
    [186, 127],
    [172, 144],
    [102, 198],
    [90, 217],
    [62, 243],
    [31, 347],
    [42, 377],
    [43, 403],
    [49, 421],
    [55, 426],
    [56, 458],
    [79, 493],
    [97, 502],
    [118, 498],
    [182, 522],
    [239, 530],
    [317, 530],
    [340, 515],
    [365, 463],
    [367, 446],
    [342, 429],
    [289, 423],
    [285, 432],
    [276, 451],
    [250, 453],
    [184, 418],
    [188, 325],
    [200, 308],
    [220, 246],
    [231, 235],
    [246, 236],
    [269, 251],
    [277, 251],
    [325, 231],
    [348, 228],
    [374, 211],
    [386, 210],
    [410, 226],
    [541, 226],
    [563, 221],
    [571, 224],
    [598, 255],
    [632, 248],
    [656, 252],
    [662, 240],
    [703, 223],
    [706, 124],
    [700, 105],
    [679, 72],
    [657, 55],
    [623, 52],
    [618, 43],
    [601, 36],
  ],
  parietal: [
    [691, 66],
    [676, 70],
    [700, 105],
    [706, 124],
    [703, 223],
    [662, 240],
    [656, 255],
    [681, 292],
    [741, 306],
    [742, 398],
    [755, 400],
    [808, 371],
    [833, 365],
    [848, 399],
    [854, 401],
    [858, 397],
    [869, 352],
    [886, 338],
    [902, 338],
    [916, 348],
    [938, 378],
    [948, 368],
    [948, 342],
    [919, 263],
    [907, 244],
    [892, 236],
    [889, 215],
    [878, 199],
    [853, 177],
    [825, 176],
    [828, 160],
    [802, 126],
    [764, 101],
    [750, 105],
    [723, 77],
  ],
  occipital: [
    [887, 338],
    [869, 352],
    [854, 401],
    [848, 399],
    [833, 365],
    [808, 371],
    [755, 400],
    [743, 399],
    [716, 461],
    [714, 479],
    [701, 501],
    [734, 515],
    [755, 532],
    [795, 590],
    [805, 596],
    [832, 598],
    [876, 614],
    [904, 618],
    [939, 594],
    [958, 552],
    [969, 498],
    [963, 412],
    [949, 390],
    [940, 388],
    [936, 374],
    [916, 348],
    [902, 338],
  ],
  temporal: [
    [379, 514],
    [363, 521],
    [362, 527],
    [359, 523],
    [345, 523],
    [314, 540],
    [301, 533],
    [248, 530],
    [254, 561],
    [277, 589],
    [278, 600],
    [289, 617],
    [322, 629],
    [346, 630],
    [380, 639],
    [434, 637],
    [417, 592],
    [412, 591],
    [402, 595],
    [395, 588],
    [392, 558],
    [396, 536],
    [392, 526],
    [380, 546],
    [388, 565],
    [385, 583],
    [374, 592],
    [364, 593],
    [350, 589],
    [341, 579],
    [342, 557],
    [371, 541],
  ],
  cingulate: [
    [378, 210],
    [348, 228],
    [325, 231],
    [282, 250],
    [269, 251],
    [243, 235],
    [231, 235],
    [223, 241],
    [200, 308],
    [187, 329],
    [184, 418],
    [197, 422],
    [235, 448],
    [250, 453],
    [274, 452],
    [281, 446],
    [285, 437],
    [283, 422],
    [253, 413],
    [244, 402],
    [239, 378],
    [249, 355],
    [266, 333],
    [303, 307],
    [395, 287],
    [457, 289],
    [533, 307],
    [598, 337],
    [667, 370],
    [687, 394],
    [691, 411],
    [683, 447],
    [668, 471],
    [638, 484],
    [642, 508],
    [656, 501],
    [701, 501],
    [714, 479],
    [716, 461],
    [743, 401],
    [741, 306],
    [681, 292],
    [654, 250],
    [632, 248],
    [596, 255],
    [574, 227],
    [563, 221],
    [541, 226],
    [410, 226],
    [390, 212],
  ],
  callosum: [
    [396, 287],
    [348, 294],
    [306, 306],
    [278, 321],
    [249, 355],
    [240, 373],
    [244, 402],
    [256, 415],
    [283, 422],
    [284, 432],
    [289, 423],
    [324, 426],
    [354, 433],
    [366, 443],
    [381, 442],
    [376, 432],
    [358, 419],
    [292, 409],
    [281, 394],
    [282, 378],
    [287, 365],
    [300, 352],
    [350, 328],
    [382, 322],
    [436, 322],
    [469, 328],
    [539, 355],
    [570, 373],
    [570, 379],
    [604, 413],
    [638, 478],
    [648, 479],
    [671, 467],
    [683, 447],
    [691, 407],
    [679, 382],
    [664, 368],
    [514, 301],
    [457, 289],
  ],
  thalamus: [
    [455, 387],
    [425, 392],
    [423, 401],
    [484, 395],
    [512, 403],
    [539, 418],
    [563, 440],
    [576, 458],
    [565, 460],
    [591, 472],
    [593, 465],
    [592, 446],
    [584, 428],
    [573, 418],
    [514, 395],
  ],
  hypothalamus: [
    [382, 441],
    [367, 443],
    [365, 463],
    [341, 511],
    [342, 517],
    [358, 523],
    [378, 510],
    [372, 537],
    [378, 543],
    [393, 520],
    [413, 504],
    [431, 490],
    [434, 480],
    [403, 496],
    [388, 513],
    [394, 488],
    [392, 478],
    [382, 479],
    [370, 488],
  ],
  midbrain: [
    [451, 476],
    [434, 479],
    [431, 490],
    [437, 501],
    [431, 509],
    [421, 511],
    [413, 503],
    [404, 510],
    [414, 551],
    [429, 551],
    [436, 556],
    [527, 560],
    [523, 513],
    [510, 482],
  ],
  pons: [
    [414, 551],
    [410, 555],
    [410, 571],
    [427, 622],
    [454, 672],
    [469, 692],
    [476, 693],
    [498, 684],
    [554, 684],
    [533, 616],
    [527, 560],
    [436, 556],
    [429, 551],
  ],
  medulla: [
    [531, 682],
    [498, 684],
    [482, 688],
    [475, 696],
    [478, 714],
    [503, 754],
    [529, 776],
    [549, 804],
    [577, 889],
    [635, 895],
    [608, 809],
    [562, 710],
    [555, 686],
  ],
  cerebellum: [
    [665, 500],
    [632, 513],
    [598, 552],
    [580, 583],
    [586, 589],
    [586, 603],
    [600, 614],
    [641, 623],
    [639, 628],
    [615, 632],
    [592, 667],
    [595, 693],
    [605, 713],
    [633, 733],
    [648, 753],
    [646, 757],
    [637, 756],
    [612, 740],
    [620, 765],
    [648, 775],
    [688, 777],
    [719, 767],
    [727, 758],
    [730, 745],
    [804, 734],
    [831, 719],
    [850, 692],
    [852, 653],
    [842, 624],
    [795, 590],
    [778, 561],
    [767, 554],
    [765, 542],
    [741, 520],
    [723, 509],
    [713, 509],
    [704, 501],
  ],
  parahippocampal: [
    [631, 483],
    [606, 492],
    [604, 501],
    [591, 500],
    [564, 516],
    [560, 525],
    [567, 537],
    [565, 558],
    [574, 553],
    [603, 547],
    [619, 526],
    [642, 508],
    [639, 486],
  ],
};

/** The head round it, judged: the skin, the skull's outer face and its inner, where the covering lies. */
const SKIN: readonly Px[] = [
  [850, 1040],
  [862, 950],
  [890, 870],
  [950, 790],
  [1010, 680],
  [1045, 520],
  [1035, 360],
  [990, 220],
  [900, 100],
  [760, 15],
  [560, -40],
  [360, -30],
  [190, 30],
  [70, 140],
  [5, 260],
  [-25, 390],
  [-12, 450],
  [-45, 510],
  [-125, 635],
  [-112, 665],
  [-60, 690],
  [-70, 745],
  [-55, 785],
  [-70, 815],
  [-60, 880],
  [-30, 935],
  [60, 965],
  [170, 985],
  [200, 1040],
];
const BONE: readonly Px[] = [
  [-15, 520],
  [-25, 400],
  [-5, 270],
  [60, 150],
  [180, 45],
  [360, -5],
  [560, -15],
  [750, 40],
  [880, 120],
  [965, 230],
  [1012, 360],
  [1022, 520],
  [990, 660],
  [925, 760],
  [830, 840],
  [695, 875],
  [548, 865],
  [500, 760],
  [420, 650],
  [395, 590],
  [330, 615],
  [180, 615],
  [60, 580],
];
const INSIDE: readonly Px[] = BONE.map(([x, y]): Px => [
  500 + 0.955 * (x - 500),
  430 + 0.955 * (y - 430),
]);
/** The spinal cord, on from the brainstem into the neck. */
const CORD: readonly Px[] = [
  [578, 885],
  [636, 890],
  [652, 1040],
  [602, 1040],
];

// ----- The visual cortex ----------------------------------------------------------------------

/**
 * The visual cortex lies along the calcarine groove, from the back of the
 * brain forward; two thirds of it inside the groove (Dahlem and
 * Hadjikhani). Its middle line, from the back, where the center of sight
 * is seen, forward, where the edge of sight is; drawn as a band along it,
 * its 83 mm, folded, fitted to the groove's length.
 */
const GROOVE: readonly Px[] = [
  [966, 498],
  [930, 495],
  [860, 492],
  [780, 478],
  [712, 480],
];
const STEPS = 48;
/** The groove's middle line by its length: a point and its normal at each of STEPS + 1. */
export const CALCARINE: readonly { at: Vec; up: Vec }[] = (() => {
  const l = pxs(GROOVE);
  const lengths = l
    .slice(1)
    .map((q, i) => Math.hypot(q[0] - l[i]![0], q[1] - l[i]![1]));
  const total = lengths.reduce((a, b) => a + b, 0);
  return Array.from({ length: STEPS + 1 }, (_, k) => {
    let d = (total * k) / STEPS;
    let i = 0;
    while (i < lengths.length - 1 && d > lengths[i]!) {
      d -= lengths[i]!;
      i += 1;
    }
    const [a, b] = [l[i]!, l[i + 1]!];
    const u = clamp(d / lengths[i]!);
    const [dx, dy] = [(b[0] - a[0]) / lengths[i]!, (b[1] - a[1]) / lengths[i]!];
    // Forward is toward the face, leftward: up is its left.
    return {
      at: [lerp(a[0], b[0], u), lerp(a[1], b[1], u)] as Vec,
      up: [dy, -dx] as Vec,
    };
  });
})();
/** A point of the band: `s` 0 at the back to 1 forward, `v` -1 below to 1 above. */
export const onCortex = (s: number, v: number, half: number): Vec => {
  const f = clamp(s) * STEPS;
  const i = Math.min(STEPS - 1, Math.floor(f));
  const [p, q] = [CALCARINE[i]!, CALCARINE[i + 1]!];
  const u = f - i;
  const n = [lerp(p.up[0], q.up[0], u), lerp(p.up[1], q.up[1], u)];
  const d = Math.hypot(n[0]!, n[1]!);
  return [
    lerp(p.at[0], q.at[0], u) + (half * v * n[0]!) / d,
    lerp(p.at[1], q.at[1], u) + (half * v * n[1]!) / d,
  ];
};
/** The band's half-width, narrowing to its forward end. */
const HALF = 40 * SCALE;
const halfAt = (s: number): number => HALF * (1 - 0.7 * ramp(s, 0.8, 1));
/** A piece of the band from `a` to `b` along it, `wide` times its width. */
const piece = (a: number, b: number, wide = 1): Vec[] => {
  const n = Math.max(2, Math.ceil((b - a) * 40));
  const ss = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
  return [
    ...ss.map((s) => onCortex(s, 1, wide * halfAt(s))),
    ...ss.toReversed().map((s) => onCortex(s, -1, wide * halfAt(s))),
  ];
};
/** Where along the band a millimeter of the visual cortex is. */
export const sOfMm = (mm: number): number => mm / V1_MM;

// ----- The nerve and the covering ------------------------------------------------------------

/**
 * The trigeminal nerve, drawn where it lies to the side, as a view from
 * the side shows it through the head: its ganglion at the skull's base,
 * its root into the pons, three branches to the face (the forehead and
 * eye, the cheek, the jaw), and the branch back along the covering to the
 * back of the head. Where each runs is judged.
 */
const GANGLION: Px = [395, 680];
const NERVES: readonly (readonly Px[])[] = [
  [GANGLION, [430, 640], [455, 615]],
  [GANGLION, [280, 655], [150, 600], [40, 470], [-12, 385]],
  [GANGLION, [250, 690], [100, 665], [-40, 625]],
  [GANGLION, [300, 745], [150, 805], [30, 860]],
];
const BACK: readonly Px[] = [
  GANGLION,
  [520, 600],
  [640, 560],
  [790, 592],
  [900, 622],
  [975, 565],
  [985, 470],
  [975, 400],
  [962, 330],
];
/** A vessel of the covering at the back of the head, and its branches. */
const VESSEL: readonly (readonly Px[])[] = [
  [
    [890, 185],
    [933, 250],
    [952, 300],
    [968, 355],
    [978, 400],
  ],
  [
    [952, 300],
    [968, 284],
  ],
];
/** Where the covering is seen up close: on the vessel, by the nerve's last twigs. */
export const SPOT: Vec = px([960, 318]);
export const SPOT_R = 0.17;
/**
 * The way the signals go in the headache: from the covering back along the
 * nerve to its ganglion, in by its root, down to its nucleus low in the
 * brainstem, then up to the thalamus and on to the cortex (Puledda and
 * others, 2023). Where each runs is judged.
 */
const SIGNALS: readonly Px[] = [
  ...BACK.toReversed(),
  [455, 615],
  [480, 700],
  [540, 790],
  [595, 850],
  [580, 760],
  [548, 640],
  [526, 540],
  [576, 438],
  [580, 300],
  [645, 125],
];
/** The thalamus and the nerve's nucleus, on the way. */
export const NUCLEUS: Vec = px([595, 850]);
export const THALAMUS: Vec = px([576, 438]);
export const HYPOTHALAMUS: Vec = px([363, 501]);
/** The way's length, along it, at each of its points. */
const SIGNAL_LINE = pxs(SIGNALS);
const SIGNAL_AT = SIGNAL_LINE.reduce<number[]>(
  (acc, q, i) =>
    i === 0
      ? [0]
      : [
          ...acc,
          acc[i - 1]! +
            Math.hypot(
              q[0] - SIGNAL_LINE[i - 1]![0],
              q[1] - SIGNAL_LINE[i - 1]![1],
            ),
        ],
  [],
);
/** The way the signals have gone by `u`, 0 to 1, as a line. */
export const signalsTo = (u: number): Vec[] => {
  const d = clamp(u) * SIGNAL_AT.at(-1)!;
  const out: Vec[] = [SIGNAL_LINE[0]!];
  for (let i = 1; i < SIGNAL_LINE.length; i++) {
    const [a, b] = [SIGNAL_AT[i - 1]!, SIGNAL_AT[i]!];
    if (d >= b) {
      out.push(SIGNAL_LINE[i]!);
      continue;
    }
    const v = (d - a) / (b - a);
    const [p, q] = [SIGNAL_LINE[i - 1]!, SIGNAL_LINE[i]!];
    out.push([lerp(p[0], q[0], v), lerp(p[1], q[1], v)]);
    break;
  }
  return out;
};
/** How far the signals have gone: from the covering to the cortex over "course" 4.6 to 5. */
export const signalsGone = (c: number): number => ramp(c, 4.65, 5.0);

// ----- Drawn: the head -----------------------------------------------------------------------

const BRAIN: readonly (readonly [string, string])[] = [
  ["frontal", HUE.brain],
  ["parietal", HUE.brain],
  ["occipital", HUE.brain],
  ["temporal", HUE.brain],
  ["cingulate", HUE.fold],
  ["parahippocampal", HUE.fold],
  ["callosum", HUE.callosum],
  ["thalamus", HUE.fold],
  ["hypothalamus", HUE.fold],
  ["cerebellum", HUE.cerebellum],
  ["midbrain", HUE.stem],
  ["pons", HUE.stem],
  ["medulla", HUE.stem],
];
const loopOf = (name: string): Vec[] => pxs(FIGURE[name]!);
const OCCIPITAL = loopOf("occipital");
/** How much the first signs are drawn: the hypothalamus, active then. */
export const signsIn = (c: number): number =>
  ramp(c, 0.3, 0.7) * (1 - ramp(c, 1.8, 2.0));
/** How much the headache's nerve and its signals are drawn. */
export const headacheIn = (c: number): number =>
  ramp(c, 4.65, 4.85) * (1 - ramp(c, 5.6, 5.8));

/** The wave and the quiet behind it, on the visual cortex and past it to the occipital lobe's edge. */
const wave = (c: number): Element[] => {
  const m = minutesOf(c);
  const front = sOfMm(waveAt(m));
  const back = sOfMm(waveAt(m - FRONT_MINUTES));
  const quiet = sOfMm(waveAt(Math.max(-D0 / SPEED, m - QUIET_MINUTES)));
  const third = (back - quiet) / 3;
  const span = (a: number, b: number): Vec[][] =>
    Math.min(b, 1) > Math.max(a, 0)
      ? [piece(Math.max(a, 0), Math.min(b, 1), 3.2)]
      : [];
  return [
    group({ key: "wave", clip: OCCIPITAL }, [
      facets(span(quiet, quiet + third), HUE.quiet, {
        key: "recovering",
        opacity: 0.35,
      }),
      facets(span(quiet + third, back - third), HUE.quiet, {
        key: "quieting",
        opacity: 0.65,
      }),
      facets(span(back - third, back), HUE.quiet, { key: "quiet" }),
      facets(span(back, front), HUE.wave, { key: "front" }),
    ]),
  ];
};

const head = (c: number): Element[] => {
  const all = BRAIN.map(([k]) => loopOf(k));
  return [
    soft([pxs(SKIN)], HUE.skin, { key: "head" }),
    soft([pxs(BONE)], HUE.bone, { key: "bone" }),
    soft([pxs(INSIDE)], HUE.dura, { key: "covering" }),
    strokes(VESSEL.map(pxs), HUE.vessel, 0.032, { key: "vessels" }),
    facets([pxs(CORD)], HUE.stem, { key: "cord" }),
    group({ key: "brain" }, [
      ...BRAIN.map(([k, fill]) => soft([loopOf(k)], fill, { key: k })),
      rings(all, HUE.fold, 0.014, { key: "folds" }),
    ]),
    facets([piece(0, 1)], HUE.visual, { key: "visualCortex" }),
    ...shown("signs", signsIn(c), () => [
      soft([circle(HYPOTHALAMUS, 0.2, 24)], HUE.glow, {
        key: "glow",
        opacity: 0.7,
      }),
    ]),
    ...shown("aura", auraIn(c), () => wave(c)),
    strokes([...NERVES, BACK].map(pxs), HUE.nerve, 0.026, {
      key: "trigeminal",
    }),
    dots([[...px(GANGLION), 0.05]], HUE.nerve, { key: "ganglion" }),
    ...shown("signals", headacheIn(c), () => [
      strokes([signalsTo(signalsGone(c))], HUE.lit, 0.05, { key: "way" }),
    ]),
  ];
};

// ----- Drawn: what the person sees, and the covering up close ------------------------------------

export const PANEL: Vec = [1.75, 0.62];
export const PANEL_R = 1.72;
/** The edge in sight, as far out as the wave has gone, in degrees, and so in the panel. */
export const radiusOf = (degrees: number): number =>
  (PANEL_R * degrees) / SIGHT;
/** Its teeth: as many at every size, each at its own angle, so it grows and never shimmers. */
export const TEETH = 9;
const FROM_ANGLE = 100;
const TO_ANGLE = 260;
const toothAngle = (k: number): number =>
  ((FROM_ANGLE + ((TO_ANGLE - FROM_ANGLE) * k) / (2 * TEETH)) * Math.PI) / 180;
const toothDepth = (r: number): number =>
  Math.min(0.02 + (0.06 * r) / PANEL_R, 0.5 * r);
/** The zigzag at `r`: its corners, out and in by turns. */
export const zigzagAt = (r: number): Vec[] =>
  Array.from({ length: 2 * TEETH + 1 }, (_, k): Vec => {
    const a = toothAngle(k);
    const rr = r + (k % 2 === 0 ? 1 : -1) * toothDepth(r);
    return [PANEL[0] + rr * libm.cos(a), PANEL[1] + rr * libm.sin(a)];
  });
const sector = (r0: number, r1: number): Vec[][] => {
  if (r1 - r0 < 0.004) {
    return [];
  }
  const n = 24;
  const at = (r: number, i: number): Vec => {
    const a =
      ((FROM_ANGLE + ((TO_ANGLE - FROM_ANGLE) * i) / n) * Math.PI) / 180;
    return [PANEL[0] + r * libm.cos(a), PANEL[1] + r * libm.sin(a)];
  };
  return [
    [
      ...Array.from({ length: n + 1 }, (_, i) => at(r1, i)),
      ...Array.from({ length: n + 1 }, (_, i) => at(r0, n - i)),
    ],
  ];
};
/** Where the edge is in the panel at "course" `c`. */
export const edgeAt = (c: number): number =>
  radiusOf(seenAt(waveAt(minutesOf(c))));

const seen = (c: number): Element[] => {
  const m = minutesOf(c);
  const r = edgeAt(c);
  const behind = radiusOf(seenAt(waveAt(m - FRONT_MINUTES)));
  const quiet = radiusOf(seenAt(waveAt(Math.max(0, m - QUIET_MINUTES))));
  const third = Math.max(0, behind - toothDepth(r) - quiet) / 3;
  const [x, y] = PANEL;
  return [
    group({ key: "scene", clip: circle(PANEL, PANEL_R) }, scene()),
    rings([circle(PANEL, PANEL_R)], HUE.fieldLine, 0.02, { key: "fieldLine" }),
    lines(
      [
        [
          [x - 0.09, y],
          [x + 0.09, y],
        ],
        [
          [x, y - 0.09],
          [x, y + 0.09],
        ],
      ],
      0.02,
      { key: "look", stroke: HUE.look },
    ),
    ...shown("aura", auraIn(c), () => [
      facets(sector(quiet, quiet + third), HUE.patch, {
        key: "recovering",
        opacity: 0.35,
      }),
      facets(sector(quiet + third, quiet + 2 * third), HUE.patch, {
        key: "quieting",
        opacity: 0.65,
      }),
      facets(sector(quiet + 2 * third, quiet + 3 * third), HUE.patch, {
        key: "patch",
      }),
      lines([zigzagAt(r)], 0.05, { key: "edge", stroke: HUE.zigzag }),
    ]),
    word("sightSaid", "what the person sees", [x, y + PANEL_R + 0.22], 0.24),
  ];
};
/** A point of the scene, in parts of the panel's radius from its middle. */
const inPanel = ([u, v]: Vec): Vec => [
  PANEL[0] + PANEL_R * u,
  PANEL[1] + PANEL_R * v,
];
/** The top of the hill, at `u` across the panel. */
const hillAt = (u: number): number => -0.2 + 0.12 * libm.cos(2.2 * (u + 0.35));
/** Where the house stands, on the left, where the patch will come; the tree on the right, where it won't. */
const HOUSE = { u: -0.32, wide: 0.26, high: 0.17, roof: 0.13 } as const;
const TREE = { u: 0.45, high: 0.13, crown: 0.11 } as const;
const box = (u0: number, v0: number, u1: number, v1: number): Vec[] =>
  (
    [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ] as Vec[]
  ).map(inPanel);
/** A still scene, a hill, a house and a tree, for the patch to hide part of and give back. */
const scene = (): Element[] => {
  const hill: Vec[] = [
    ...Array.from({ length: 41 }, (_, i): Vec => {
      const u = -1.05 + (2.1 * i) / 40;
      return [u, hillAt(u)];
    }),
    [1.05, -1.05],
    [-1.05, -1.05],
  ];
  const { u, wide, high, roof } = HOUSE;
  const base = hillAt(u) - 0.03;
  const [l, r] = [u - wide / 2, u + wide / 2];
  const foot = hillAt(TREE.u) - 0.02;
  return [
    facets([circle(PANEL, PANEL_R)], HUE.field, { key: "field" }),
    facets([hill.map(inPanel)], HUE.hill, { key: "hill" }),
    facets(
      [box(TREE.u - 0.02, foot, TREE.u + 0.02, foot + TREE.high)],
      HUE.trunk,
      {
        key: "trunk",
      },
    ),
    facets(
      [
        circle(
          inPanel([TREE.u, foot + TREE.high + TREE.crown * 0.7]),
          PANEL_R * TREE.crown,
          32,
        ),
      ],
      HUE.crown,
      { key: "crown" },
    ),
    facets([box(l, base, r, base + high)], HUE.wall, { key: "wall" }),
    facets(
      [
        (
          [
            [l - 0.03, base + high],
            [r + 0.03, base + high],
            [u, base + high + roof],
          ] as Vec[]
        ).map(inPanel),
      ],
      HUE.roof,
      { key: "roof" },
    ),
    facets([box(u - 0.03, base, u + 0.03, base + 0.1)], HUE.trunk, {
      key: "door",
    }),
  ];
};
const circle = (at: Vec, r: number, n = 64): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    at[0] + r * libm.cos((2 * Math.PI * i) / n),
    at[1] + r * libm.sin((2 * Math.PI * i) / n),
  ]);

/** The covering up close: a vessel, nerve endings beside it, and what they let out. */
const VESSEL_Y = PANEL[1] - 0.25;
const WALL = 0.26;
const LUMEN = 0.17;
const FIBERS: readonly (readonly Vec[])[] = [
  [
    [PANEL[0] - 1.62, PANEL[1] + 0.48],
    [PANEL[0] - 0.9, PANEL[1] + 0.62],
    [PANEL[0] - 0.1, PANEL[1] + 0.42],
    [PANEL[0] + 0.6, PANEL[1] + 0.58],
    [PANEL[0] + 1.25, PANEL[1] + 0.4],
  ],
  [
    [PANEL[0] - 1.6, PANEL[1] - 0.95],
    [PANEL[0] - 0.8, PANEL[1] - 1.08],
    [PANEL[0] + 0.1, PANEL[1] - 0.9],
    [PANEL[0] + 0.85, PANEL[1] - 1.02],
  ],
];
/** Each twig: from where on its fiber, down or up to an ending by the vessel's wall. */
const TWIGS: readonly { from: Vec; end: Vec }[] = [
  ...[-0.75, -0.15, 0.45, 1.0].map((dx, i) => ({
    from: [PANEL[0] + dx, PANEL[1] + [0.6, 0.45, 0.55, 0.45][i]!] as Vec,
    end: [PANEL[0] + dx + 0.12, VESSEL_Y + WALL + 0.08] as Vec,
  })),
  ...[-0.5, 0.4].map((dx) => ({
    from: [PANEL[0] + dx, PANEL[1] - 0.98] as Vec,
    end: [PANEL[0] + dx + 0.12, VESSEL_Y - WALL - 0.08] as Vec,
  })),
];
/** CGRP let out at each ending: it drifts a little way, once. */
export const cgrpOut = (c: number): number => ramp(c, 4.75, 5.3);
const CGRP_WAYS: readonly Vec[] = [
  [-0.12, -0.1],
  [0.0, -0.16],
  [0.13, -0.08],
];
export const cgrpAt = (c: number): Vec[] =>
  TWIGS.flatMap(({ end }) => {
    const toward = end[1] > VESSEL_Y ? 1 : -1;
    return CGRP_WAYS.map(([dx, dy]): Vec => [
      end[0] + dx * (0.4 + 0.6 * cgrpOut(c)),
      end[1] + toward * dy * (0.4 + 0.6 * cgrpOut(c)),
    ]);
  });

const upClose = (c: number): Element[] => {
  const [x, y] = PANEL;
  const reach =
    Math.sqrt(PANEL_R * PANEL_R - (WALL + 0.25) * (WALL + 0.25)) - 0.08;
  const band = (h: number): Vec[] => [
    [x - reach, VESSEL_Y - h],
    [x + reach, VESSEL_Y - h],
    [x + reach, VESSEL_Y + h],
    [x - reach, VESSEL_Y + h],
  ];
  return [
    facets([circle(PANEL, PANEL_R)], HUE.tissue, { key: "tissue" }),
    rings([circle(PANEL, PANEL_R)], HUE.fieldLine, 0.02, { key: "tissueLine" }),
    facets([band(WALL)], HUE.vessel, { key: "vessel" }),
    facets([band(LUMEN)], HUE.lumen, { key: "lumen" }),
    strokes(
      [...FIBERS, ...TWIGS.map(({ from, end }) => [from, end])],
      HUE.nerve,
      0.03,
      { key: "fibers" },
    ),
    dots(
      TWIGS.map(({ end }) => [...end, 0.045] as [number, number, number]),
      HUE.nerve,
      { key: "endings" },
    ),
    ...shown("firing", ramp(c, 4.7, 4.9), () => [
      strokes(
        [...FIBERS, ...TWIGS.map(({ from, end }) => [from, end])],
        HUE.lit,
        0.03,
        { key: "firing" },
      ),
    ]),
    ...shown("cgrp", ramp(c, 4.72, 4.9), () => [
      dots(
        cgrpAt(c).map((q) => [...q, 0.032] as [number, number, number]),
        HUE.cgrp,
        { key: "messenger" },
      ),
    ]),
    word(
      "closeSaid",
      "the brain's covering, up close",
      [x, y + PANEL_R + 0.22],
      0.24,
    ),
    ...zoom(),
  ];
};

/** Where two circles' outer tangents touch them: the lines from the spot to the panel. */
const zoom = (): Element[] => {
  const [dx, dy] = [PANEL[0] - SPOT[0], PANEL[1] - SPOT[1]];
  const d = Math.hypot(dx, dy);
  const phi = libm.atan2(dy, dx);
  const t = libm.acos((SPOT_R - PANEL_R) / d);
  const touch = (at: Vec, r: number, a: number): Vec => [
    at[0] + r * libm.cos(a),
    at[1] + r * libm.sin(a),
  ];
  return [
    rings([circle(SPOT, SPOT_R, 32)], AXIS, 0.018, { key: "spot" }),
    lines(
      [phi + t, phi - t].map((a): Vec[] => [
        touch(SPOT, SPOT_R, a),
        touch(PANEL, PANEL_R, a),
      ]),
      0.012,
      { key: "zoom" },
    ),
  ];
};

/** How much of each panel is drawn: what the person sees, but for the headache, when the covering is shown up close. */
export const sightIn = (c: number): number =>
  1 - ramp(c, AURA_ENDS + 0.27, AURA_ENDS + 0.42) + ramp(c, 5.75, 5.95);
export const closeIn = (c: number): number =>
  ramp(c, 4.6, 4.8) * (1 - ramp(c, 5.6, 5.8));

/** The aura's minutes, under what the person sees. */
const MINUTES_Y = -1.7;
const xOfMinute = (m: number): number => lerp(0.35, 3.15, m / 30);
const minutes = (c: number): Element[] => {
  const m = minutesOf(c);
  return [
    lines(
      [
        [
          [xOfMinute(0), MINUTES_Y],
          [xOfMinute(30), MINUTES_Y],
        ],
        ...[0, 10, 20, 30].map((k): Vec[] => [
          [xOfMinute(k), MINUTES_Y - 0.05],
          [xOfMinute(k), MINUTES_Y + 0.05],
        ]),
      ],
      0.015,
      { key: "minuteLine" },
    ),
    facets(
      [
        [
          [xOfMinute(0), MINUTES_Y - 0.06],
          [xOfMinute(m), MINUTES_Y - 0.06],
          [xOfMinute(m), MINUTES_Y + 0.06],
          [xOfMinute(0), MINUTES_Y + 0.06],
        ],
      ],
      HUE.aura,
      { key: "minutesGone" },
    ),
    ...[0, 10, 20].map((k) =>
      word(`minute${k}`, `${k}`, [xOfMinute(k), MINUTES_Y - 0.28], 0.24),
    ),
    word("minute30", "30 min", [xOfMinute(30), MINUTES_Y - 0.28], 0.24),
    word(
      "minutesSaid",
      "the aura's minutes: 5 to 60, here 25",
      [xOfMinute(0), MINUTES_Y + 0.27],
      0.24,
      "left",
    ),
  ];
};

const panels = (c: number): Element[] => [
  ...shown("sight", sightIn(c), () => seen(c)),
  ...shown("closeUp", closeIn(c), () => upClose(c)),
  ...shown("minutes", auraIn(c), () => minutes(c)),
];

// ----- Names ---------------------------------------------------------------------------------

const NOTE_X = 3.72;
/** A name and its thin line to what it names. */
const named_ = (
  key: string,
  s: string,
  at: Vec,
  to: Vec,
  align: "left" | "right" | "center" = "left",
): Element[] => {
  // From the middle of a word's side, or for a word centered over or
  // under what it names, from clear of its top or its foot: words stand
  // on their line and rise about 0.18 above it.
  const dx = align === "left" ? -0.08 : align === "right" ? 0.08 : 0;
  const dy = align === "center" ? (to[1] > at[1] ? 0.26 : -0.1) : 0.07;
  return [
    word(key, s, at, 0.24, align),
    lines([[[at[0] + dx, at[1] + dy], to]], 0.012, { key: `${key}Lead` }),
  ];
};
const NAMES_Y = -1.85;

const names = (c: number): Element[] => {
  const r = edgeAt(c);
  const m = minutesOf(c);
  const behind = radiusOf(seenAt(waveAt(m - FRONT_MINUTES)));
  const quiet = radiusOf(seenAt(waveAt(Math.max(0, m - QUIET_MINUTES))));
  const front = sOfMm(waveAt(m));
  const a = (150 * Math.PI) / 180;
  const b = (200 * Math.PI) / 180;
  const mid = (quiet + behind) / 2;
  return [
    ...shown("hypothalamusNamed", signsIn(c), () =>
      named_(
        "hypothalamusSaid",
        "the hypothalamus",
        [px([390, 0])[0], NAMES_Y],
        px([388, 530]),
        "center",
      ),
    ),
    ...shown("cortexNamed", sightIn(c) * (1 - closeIn(c)), () =>
      named_(
        "cortexSaid",
        "the visual cortex",
        [-2.45, -0.45],
        onCortex(0.45, -1, halfAt(0.45)),
      ),
    ),
    ...shown("waveNamed", auraIn(c) * ramp(c, 2.05, 2.25), () => [
      ...named_(
        "waveSaid",
        "the wave,",
        [-2.45, -0.85],
        onCortex(Math.min(1, front), -1, 1.4 * halfAt(Math.min(1, front))),
      ),
      word("waveSaidToo", "3 mm a minute", [-2.45, -1.19], 0.24, "left"),
    ]),
    ...shown("edgeNamed", auraIn(c) * ramp(c, 2.3, 2.5), () => [
      ...named_(
        "edgeSaid",
        "the edge, a zigzag,",
        [NOTE_X, 1.75],
        [PANEL[0] + r * libm.cos(a), PANEL[1] + r * libm.sin(a)],
      ),
      word(
        "edgeSaidToo",
        "slowly growing outward",
        [NOTE_X, 1.41],
        0.24,
        "left",
      ),
      ...named_(
        "patchSaid",
        "behind it, a patch",
        [NOTE_X, 0.35],
        [PANEL[0] + mid * libm.cos(b), PANEL[1] + mid * libm.sin(b)],
      ),
      word(
        "patchSaidToo",
        "not seen, for a while",
        [NOTE_X, 0.01],
        0.24,
        "left",
      ),
    ]),
    ...shown("lookNamed", 1 - ramp(c, 2.3, 2.5), () =>
      named_(
        "lookSaid",
        "where the eyes look",
        [NOTE_X, 0.95],
        [PANEL[0] + 0.12, PANEL[1] + 0.06],
      ),
    ),
    ...shown("headacheNamed", headacheIn(c), () => [
      ...named_(
        "nerveSaid",
        "the trigeminal nerve",
        [-6.3, NAMES_Y],
        px([150, 803]),
        "center",
      ),
      ...named_(
        "stemSaid",
        "the brainstem",
        [-3.95, NAMES_Y],
        px([585, 800]),
        "center",
      ),
      ...named_("thalamusSaid", "the thalamus", [-2.45, 2.62], px([586, 433])),
      ...named_("coveringSaid", "the covering", [-2.45, 2.25], px([918, 228])),
    ]),
    ...shown("closeNamed", closeIn(c), () => [
      ...named_(
        "vesselSaid",
        "a vessel, its width unchanged",
        [NOTE_X, -0.35],
        [PANEL[0] + 1.3, VESSEL_Y],
      ),
      ...named_(
        "endingsSaid",
        "nerve endings by it",
        [NOTE_X, 1.75],
        [TWIGS[3]!.end[0] + 0.05, TWIGS[3]!.end[1] + 0.05],
      ),
      ...named_("cgrpSaid", "letting out CGRP", [NOTE_X, 0.75], cgrpAt(c)[11]!),
      word("cgrpSaidToo", "a messenger", [NOTE_X, 0.41], 0.24, "left"),
      ...(
        [
          ["agreedSaid", "agreed: this nerve and CGRP"],
          ["debatedSaid", "still debated: what starts"],
          ["debatedSaidToo", "an attack, and whether the"],
          ["debatedSaidThree", "wave sets off the pain"],
        ] as const
      ).map(([k, said], i) =>
        word(k, said, [NOTE_X, -0.9 - 0.34 * i], 0.24, "left"),
      ),
    ]),
  ];
};

// ----- The line of time -----------------------------------------------------------------------

export const BAR_Y = -2.62;
const BAR = 0.08;
const STAGES: readonly (readonly [
  string,
  string,
  number,
  number,
  string,
  string,
])[] = [
  [
    "signs",
    HUE.signs,
    SIGNS_FROM,
    AURA_FROM,
    "first signs",
    "hours, up to 2 days",
  ],
  ["aura", HUE.aura, AURA_FROM, AURA_TO, "aura", ""],
  [
    "headache",
    HUE.headache,
    0,
    HEADACHE_TO,
    "the headache",
    "4 hours to 3 days",
  ],
  ["after", HUE.after, HEADACHE_TO, AFTER_TO, "after", "hours or days"],
];
/** What the hour drawn is, said beside its mark. */
export function nowSaid(c: number): string {
  const h = hourOf(c);
  if (h < AURA_FROM) {
    return `${Math.round(-h)} hours before: first signs`;
  }
  if (c <= AURA_ENDS + 0.02) {
    return `the aura, minute ${Math.floor(minutesOf(c) + 1e-9)}`;
  }
  if (h < 0.5) {
    return "the headache begins";
  }
  if (h < HEADACHE_TO) {
    return `the headache, hour ${Math.floor(h + 1e-9)}`;
  }
  return `after: hour ${Math.round(h)}`;
}
const timeline = (c: number): Element[] => {
  const x = xOfHour(hourOf(c));
  // The hour's words go right of the mark until they would reach the
  // example's, then left of it.
  const right = x < 1.5;
  return [
    group({ key: "timeline" }, [
      ...STAGES.map(([k, fill, from, to]) =>
        facets(
          [
            [
              [xOfHour(from), BAR_Y - BAR],
              [xOfHour(to), BAR_Y - BAR],
              [xOfHour(to), BAR_Y + BAR],
              [xOfHour(from), BAR_Y + BAR],
            ],
          ],
          fill,
          { key: `${k}Bar` },
        ),
      ),
      ...STAGES.map(([k, , from, to, said]) =>
        word(
          `${k}Said`,
          said,
          [
            k === "aura" ? xOfHour(from) - 0.05 : xOfHour((from + to) / 2),
            BAR_Y - 0.3,
          ],
          0.24,
        ),
      ),
      ...STAGES.filter(([, , , , , range]) => range !== "").map(
        ([k, , from, to, , range]) =>
          word(
            `${k}Long`,
            range,
            [xOfHour((from + to) / 2), BAR_Y - 0.64],
            0.24,
          ),
      ),
      word(
        "exampleSaid",
        "one attack, for example",
        [xOfHour(AFTER_TO), BAR_Y + 0.32],
        0.24,
        "right",
      ),
    ]),
    ...shown("now", ramp(c, 0.1, 0.25), () => [
      facets(
        [
          [
            [x - 0.07, BAR_Y + BAR + 0.14],
            [x + 0.07, BAR_Y + BAR + 0.14],
            [x, BAR_Y + BAR + 0.01],
          ],
        ],
        AXIS,
        { key: "mark" },
      ),
      word(
        "nowSaid",
        nowSaid(c),
        [right ? x + 0.12 : x - 0.12, BAR_Y + 0.32],
        0.24,
        right ? "left" : "right",
      ),
    ]),
  ];
};

// ----- Words -------------------------------------------------------------------------------------

export const SAID: readonly (readonly [string, string, string])[] = [
  [
    "A migraine: hours or days, in stages",
    "A migraine is something the brain does, over hours or days, and not just a bad headache.",
    "Its stages: first signs, an aura in some, the headache, and after. Not everyone has every one.",
  ],
  [
    "1. First signs",
    "Hours, or up to 2 days, before: feeling tired, yawning a lot, a stiff neck, changes in mood.",
    "Scans find a deep part of the brain, the hypothalamus, already busy then.",
  ],
  [
    "2. An aura, for up to 1 in 3",
    "In some, a slow wave of activity starts at the back of the brain, where sight is made.",
    "This is the brain's right hemisphere, seen from the middle, so what it changes is on the left.",
  ],
  [
    "The wave spreads, about 3 mm a minute",
    "The cortex goes quiet behind it for a while. In sight: a zigzag edge, slowly growing outward,",
    "and a patch not seen behind it. The wave's place on the brain sets where both are.",
  ],
  [
    "It reaches the edge of sight",
    "Farther out, each millimeter of the cortex holds more of sight, so the edge grows faster.",
    "An aura lasts 5 to 60 minutes, this one 25, and then sight comes back.",
  ],
  [
    "3. The headache",
    "The trigeminal nerve, of the face and head, also reaches the brain's covering and its vessels.",
    "Its endings let out CGRP and send signals to the brainstem and up. Widened vessels are the old account.",
  ],
  [
    "4. After",
    "For hours or days after, many feel tired or washed out: the postdrome.",
    "Stages can overlap, and differ from one attack, and one person, to the next.",
  ],
];

const written = (c: number): Element[] => {
  const now = WORDS_FROM.findLastIndex((from) => c >= from);
  const [title, one, two] = SAID[now]!;
  return [
    word("title", title, [-7.3, 3.95], 0.36, "left"),
    word("said", one, [-7.3, 3.52], 0.28, "left"),
    word("saidToo", two, [-7.3, 3.17], 0.28, "left"),
  ];
};

// ----- The whole ---------------------------------------------------------------------------------

const drawing = (c: number): Element[] => [
  ...head(c),
  ...panels(c),
  ...timeline(c),
  ...names(c),
  ...written(c),
];

export interface MigraineBuild {
  readonly course: number;
  readonly outline?: string | undefined;
}
const SOLID = ["head"];
const INKED = ["head", "bone", "field", "tissue"];
export const drawMigraine = (b: MigraineBuild): Element[] => [
  group(
    { key: "migraine", trueColor: true, scaleWidth: true },
    lined(drawing(b.course), b.outline, SOLID, INKED),
  ),
];
export const MIGRAINE_BOUNDS: readonly [number, number, number, number] = [
  -7.5, -3.45, 7.5, 4.25,
];

/** Where a label for each part ends. */
export function migraineAnchors(b: MigraineBuild): Record<string, Vec> {
  const c = b.course;
  const m = minutesOf(c);
  const front = Math.min(1, sOfMm(waveAt(m)));
  const r = edgeAt(c);
  // Where the wave and the quiet behind it are not.
  const clear = auraIn(c) > 0 && front < 0.55 ? 0.85 : 0.04;
  return {
    head: px([60, 700]),
    brain: px([300, 250]),
    covering: px([195, 93]),
    vessels: px(VESSEL[0]![2]!),
    visualCortex: onCortex(clear, 0, 0),
    hypothalamus: HYPOTHALAMUS,
    thalamus: px([559, 423]),
    brainstem: px([480, 612]),
    trigeminal: px(NERVES[2]![1]!),
    ...(sightIn(c) >= 0.5
      ? {
          sight: [PANEL[0] + PANEL_R * 0.7, PANEL[1] - PANEL_R * 0.7] as Vec,
          look: [PANEL[0] + 0.06, PANEL[1]] as Vec,
        }
      : {}),
    ...(auraIn(c) >= 0.5
      ? {
          wave: onCortex(front - 0.01, 0, 0),
          ...(sightIn(c) >= 0.5
            ? {
                edge: zigzagAt(r)[TEETH]!,
              }
            : {}),
        }
      : {}),
    ...(auraIn(c) >= 0.5
      ? { minutes: [xOfMinute(m / 2), MINUTES_Y] as Vec }
      : {}),
    ...(closeIn(c) >= 0.5
      ? {
          closeUp: [PANEL[0] + PANEL_R * 0.7, PANEL[1] - PANEL_R * 0.7] as Vec,
          cgrp: cgrpAt(c)[4]!,
        }
      : {}),
    ...(headacheIn(c) >= 0.5
      ? { signals: signalsTo(signalsGone(c)).at(-1)! }
      : {}),
    timeline: [xOfHour(-12), BAR_Y],
    ...(c >= 0.2
      ? { now: [xOfHour(hourOf(c)), BAR_Y + BAR + 0.09] as Vec }
      : {}),
  };
}

/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  signs: 'is drawn at "course" 1, the first signs (0.3 to 2)',
  aura: 'is drawn at "course" 2 to 4, the aura (1.85 to 4.4)',
  wave: 'is drawn at "course" 2 to 4, the aura (1.85 to 4.4)',
  edge: 'is drawn at "course" 2 to 4, the aura (1.85 to 4.4)',
  patch:
    'is drawn at "course" 3 and 4, behind the edge (from about 2.2 to 4.4)',
  minutes: 'is drawn at "course" 2 to 4, the aura\'s minutes (1.85 to 4.4)',
  sight:
    'is drawn at "course" 0 to 4 and at 6, as the person sees (to 4.6, and from 5.75)',
  closeUp: 'is drawn at "course" 5, the headache (4.6 to 5.8)',
  signals: 'is drawn at "course" 5, the headache (4.65 to 5.8)',
  messenger: 'is drawn at "course" 5, the headache (4.72 to 5.8)',
  now: 'is drawn from "course" 1, the hour drawn (from 0.1)',
};
const props = z.object({
  asset: z.string().optional(),
  course: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MigraineBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a migraine as a whole, to ${LAST}, after it, not ${p.course}`,
      "course",
    );
  }
  return {
    course: p.course,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Migraine = component({
  describe:
    "What happens in the brain during a migraine, stage by stage on one line of time: first signs, the aura's slow wave and what it does to sight, the headache's nerve and signals, and after.",
  props,
  presets: "asset",
  render: (p: Props) => drawMigraine(buildOf(p)),
  anchors: (p: Props) => migraineAnchors(buildOf(p)),
  bounds: () => MIGRAINE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMigraine({ course: p.course }));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
