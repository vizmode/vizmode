/**
 * How an eye could evolve by small steps: one eye cut open, folding from
 * a patch of light-sensitive cells to a cup, a pinhole, a closed chamber
 * and a lens, what one of its cells takes in of a scene, and the picture
 * all of them make of it, over six animals alive today, each with its own
 * eye, on the tree that joins them (notebooks/assets.md, "How an eye
 * evolved"). "course" counts the stages, and "pupil" closes the hole.
 */

import { Annelid } from "./annelid.ts";
import { silhouetteOf } from "./anatomy.ts";
import { lined, part, unnamed } from "./cell-draw.ts";
import { dots, facets, soft, strokes } from "./cell-geom.ts";
import { Cephalopod } from "./cephalopod.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, word } from "./deep-time.ts";
import { BACKGROUND } from "./color.ts";
import type { Element } from "./draw.ts";
import { group, named, path } from "./draw.ts";
import { HIGH, WATER, WIDE, outlook, telling } from "./eye-sight.ts";
import type { Sight } from "./eye-sight.ts";
import { Fish } from "./fish.ts";
import { Flatworm } from "./flatworm.ts";
import { RenderError } from "./flatten.ts";
import { Gastropod } from "./gastropod.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, window } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { drawnKeys } from "./unseen.ts";

// ----- What is known ---------------------------------------------------------------------------

/**
 * The stages, each as an eye alive today has it. `hole` is how wide the
 * opening is and `deep` how far the cells lie behind it, in millimeters;
 * `takes` is how many degrees of the scene one cell takes in, where a
 * lens and not the hole decides it.
 *
 * The nautilus's pupil closes from 4 to 0.2 square millimeters, 10 mm
 * before its retina (Hurley 1978, in Douglas 2005). The land snail's eye
 * is the lapidary snail's, its pupil 103 micrometers wide and its focal
 * length 162, and two points 1/8.5 of a radian apart are told as two
 * (Shepeleva 2021). An octopus's pupil closes from 33 to 4 square
 * millimeters (Hanke and Kelber 2020); its lens is taken to have a focal
 * length 2.5 times its radius, as such round lenses do, and it told
 * stripes at least as fine as 9.7 minutes (Muntz and Gwyther 1988).
 */
export const STAGES = [
  { name: "patch", hole: 1, deep: 0 },
  { name: "cup", hole: 2, deep: 1 },
  { name: "pinhole", hole: 2.257, deep: 10, shut: 0.505 },
  { name: "closed", hole: 0.103, deep: 0.162, takes: 6.7 },
  { name: "lens", hole: 6.48, deep: 8.1, shut: 2.257, takes: 0.16 },
] as const;
export const LAST = STAGES.length - 1;

const DEG = 180 / Math.PI;
/** How wide an opening looks from the cell behind its middle, in degrees. */
const across = (hole: number, deep: number): number =>
  2 * libm.atan2(hole / 2, deep) * DEG;

/** How wide the opening looks from a cell at a stage, its pupil shut by `shut`. */
function openAt(stage: number, shut: number): number {
  const s = STAGES[stage]!;
  const hole =
    "shut" in s
      ? libm.exp(lerp(libm.log(s.hole), libm.log(s.shut), shut))
      : s.hole;
  return across(hole, s.deep);
}
const takesAt = (stage: number, shut: number): number => {
  const s = STAGES[stage]!;
  return "takes" in s ? s.takes : openAt(stage, shut);
};
/** Between two stages, by ratio, as both run over a thousandfold. */
const staged = (course: number, of: (stage: number) => number): number => {
  const i = Math.min(LAST - 1, Math.floor(course));
  const t = window(course, i, i + 1);
  return libm.exp(lerp(libm.log(of(i)), libm.log(of(i + 1)), t));
};

/** What the eye makes of light. */
export interface Optics extends Sight {
  /** How wide the opening looks from a cell, in degrees. */
  readonly open: number;
  /** The light on a cell, as a share of what falls on a bare patch. */
  readonly light: number;
}
export function opticsAt(course: number, pupil: number): Optics {
  const open = staged(course, (i) => openAt(i, pupil));
  const s = libm.sin(open / 2 / DEG);
  return {
    open,
    takes: staged(course, (i) => takesAt(i, pupil)),
    // A sheet of even light gives a cell this share of itself, by the opening alone.
    light: s * s,
    spread: window(course, 0, 1),
  };
}

// ----- Where things stand ----------------------------------------------------------------------

const W = 6.4;
const TOP = 4.1;
const HUES = {
  flesh: "#d9a78f",
  skin: "#b97f68",
  pigment: "#453a3f",
  cell: "#f0cf9d",
  cellTip: "#c86f5b",
  jelly: "#dcebe6",
  clear: "#a9cfd6",
  lens: "#fbf6e2",
  lensEdge: "#b9a878",
  nerve: "#e9c46a",
  light: "#ffd54a",
  frame: "#8a8f96",
  lit: "#4f8fd0",
} as const;

/** The two pictures: their middles, and how large a degree is drawn. */
const DEGREE = 0.039;
const SCENE: Vec = [-W + WIDE * DEGREE, TOP - HIGH * DEGREE];
const VIEW: Vec = [W - WIDE * DEGREE, TOP - HIGH * DEGREE];
/** The band the pictures and the eye between them stand in. */
const BAND: readonly [number, number, number, number] = [
  -W,
  TOP - 2 * HIGH * DEGREE,
  W,
  TOP,
];
const PANEL: readonly [number, number, number, number] = [
  -WIDE,
  -HIGH,
  WIDE,
  HIGH,
];

// ----- The eye, cut open --------------------------------------------------------------------------

/** How round the eye is, and where the cells at its back lie. */
const ROUND = 1.16;
const BACK = 1.35;
const CELLS = 41;
/** How far round from the back the light cells reach in an eye that has an iris, in radians. */
const REACH = 1.9;

/** The cells' curve at a stage: how sharply it bends, how far from the back the cells reach, and the rims. */
interface Bend {
  readonly k: number;
  readonly cells: number;
  readonly rim: number;
}
function bendAt(stage: number, pupil: number): Bend {
  if (stage === 0) {
    return { k: 0, cells: 1.05, rim: 1.05 };
  }
  if (stage === 1) {
    // Half round, so as deep as half its opening.
    const half = (Math.PI / 2) * ROUND;
    return { k: 1 / ROUND, cells: half, rim: half };
  }
  // As wide open, for its depth, as the real one: a hole's depth is the
  // whole eye's, and a lens's is from its own middle.
  const deep = stage > 2 ? BACK - lensAt(stage).at[0] : 2 * ROUND;
  const half = deep * libm.tan(openAt(stage, pupil) / 2 / DEG);
  return {
    k: 1 / ROUND,
    cells: REACH * ROUND,
    rim: (Math.PI - libm.asin(Math.min(0.9, half / ROUND))) * ROUND,
  };
}

/** The eye drawn: its cells' curve, its iris and its opening. */
interface Shape {
  /** The cells round the back, from one end to the other: where each is, and which way is in. */
  readonly cells: readonly { readonly at: Vec; readonly in: Vec }[];
  /** From the cells' ends to the rims, above and below. */
  readonly iris: readonly [readonly Vec[], readonly Vec[]];
  readonly hasIris: boolean;
  /** Half the opening, where it is, and where the skin over the head lies. */
  readonly half: number;
  readonly door: number;
  readonly face: number;
}
function shapeAt(course: number, pupil: number): Shape {
  const i = Math.min(LAST - 1, Math.floor(course));
  const t = window(course, i, i + 1);
  const [a, b] = [bendAt(i, pupil), bendAt(i + 1, pupil)];
  const k = lerp(a.k, b.k, t);
  const cells = lerp(a.cells, b.cells, t);
  const rim = lerp(a.rim, b.rim, t);
  const on = (s: number): Vec =>
    k < 1e-4
      ? [BACK, s]
      : [BACK - (1 - libm.cos(s * k)) / k, libm.sin(s * k) / k];
  const side = (up: 1 | -1): Vec[] =>
    Array.from({ length: 9 }, (_, j) => on(up * lerp(cells, rim, j / 8)));
  const [door, half] = on(rim);
  return {
    cells: Array.from({ length: CELLS }, (_, j) => {
      const s = (j / (CELLS - 1) - 0.5) * 2 * cells;
      return {
        at: on(s),
        in: [-libm.cos(s * k), -libm.sin(s * k)] as Vec,
      };
    }),
    iris: [side(1), side(-1)],
    hasIris: rim - cells > 0.05,
    half,
    door,
    face: door - 0.1 * window(course, 0, 2),
  };
}

const out = (p: Vec, n: Vec, d: number): Vec => [
  p[0] - n[0] * d,
  p[1] - n[1] * d,
];

/** How much of the skin closes over, and how much of a lens there is, soft and then hard. */
const closing = (course: number): number => window(course, 2.05, 2.7);
const softLens = (course: number): number => window(course, 2.3, 3);
const hardLens = (course: number): number => window(course, 3, 4);

const DEEP = { cell: 0.2, pigment: 0.12, skin: 0.09 } as const;

interface Eye {
  readonly course: number;
  readonly pupil: number;
  /** How far the skin runs above and below the eye's middle, and how deep the flesh is behind it. */
  readonly tall: number;
  readonly end: number;
}

/**
 * The lens: where its middle is, and its radius. The hard one is a ball
 * that stands two and a half of its radii before the cells, where such a
 * ball focuses.
 */
function lensAt(course: number): { at: Vec; r: number } {
  const hard = hardLens(course);
  const r = lerp(0.68, 0.62, hard);
  return { at: [BACK - lerp(1.5, 2.5 * r, hard), 0], r };
}

/** The clear skin over the opening, bulging before it, from its top to its foot. */
const bulgeAt = (s: Shape, t: number): Vec => {
  const wide = s.half + 0.12;
  return [s.face - 0.17 * libm.sin(Math.PI * t), lerp(wide, -wide, t)];
};

/** Everything of the eye but the light in it. */
function eye({ course, pupil, tall, end }: Eye): Element[] {
  const s = shapeAt(course, pupil);
  const inner = s.cells.map(({ at }) => at);
  const under = s.cells.map(({ at, in: n }) => out(at, n, DEEP.cell));
  const shut = closing(course);
  const hard = hardLens(course);
  const l = lensAt(course);
  const root = under[(CELLS - 1) / 2]![0];
  const [above, below] = s.iris;
  // The skin over the head turns in at the rims.
  const face = (up: 1 | -1): Vec[] => [
    [s.face, up * tall],
    [s.face, up * (s.half + 0.11)],
    [lerp(s.face, s.door, 0.3), up * (s.half + 0.02)],
    [s.door, up * s.half],
  ];
  const bulge = Array.from({ length: 13 }, (_, i) => bulgeAt(s, i / 12));
  return [
    group({ key: "flesh" }, [
      facets(
        [
          [
            ...face(1),
            ...above.toReversed(),
            ...inner.toReversed(),
            ...below,
            ...face(-1).toReversed(),
            [end, -tall],
            [end, tall],
          ],
        ],
        HUES.flesh,
        { key: "head" },
      ),
    ]),
    path(
      P.polyline(
        [
          [root, 0.17],
          [root + 0.35, 0.1],
          [end, 0.09],
          [end, -0.09],
          [root + 0.35, -0.1],
          [root, -0.17],
        ],
        true,
      ),
      { key: "nerve", fill: HUES.nerve, stroke: null },
    ),
    path(P.smooth(under), {
      key: "pigment",
      fill: null,
      stroke: HUES.pigment,
      width: DEEP.pigment,
      cap: "round",
    }),
    group({ key: "lightCells" }, [
      path(
        s.cells.flatMap(({ at }, i) => P.polyline([at, under[i]!])),
        {
          key: "bodies",
          fill: null,
          stroke: HUES.cell,
          width: 0.062,
          cap: "round",
        },
      ),
      dots(
        s.cells.map(({ at }) => [at[0], at[1], 0.034] as const),
        HUES.cellTip,
        { key: "tips" },
      ),
    ]),
    ...part(
      "jelly",
      [
        soft(
          [[...bulge, ...below.toReversed(), ...inner, ...above]],
          HUES.jelly,
          {
            key: "filling",
          },
        ),
      ],
      0.9 * shut,
    ),
    ...part(
      "lens",
      [
        path(P.circle(l.at[0], l.at[1], l.r), {
          key: "ball",
          fill: HUES.lens,
          stroke: null,
          opacity: lerp(0.7, 0.95, hard),
        }),
        // Denser toward its middle, which is what lets so round a lens focus.
        ...[0.8, 0.58, 0.34].map((k, i) =>
          path(P.circle(l.at[0], l.at[1], k * l.r), {
            key: `layer${i}`,
            fill: HUES.lensEdge,
            stroke: null,
            opacity: 0.18 * hard,
          }),
        ),
        path(P.circle(l.at[0], l.at[1], l.r), {
          key: "edge",
          fill: null,
          stroke: HUES.lensEdge,
          width: lerp(0.02, 0.04, hard),
        }),
      ],
      softLens(course),
    ),
    ...(s.hasIris
      ? [
          path([...P.smooth(above), ...P.smooth(below)], {
            key: "iris",
            fill: null,
            stroke: HUES.pigment,
            width: 0.08,
            cap: "round",
          }),
        ]
      : []),
    strokes([face(1), face(-1)], HUES.skin, DEEP.skin, { key: "skin" }),
    ...part(
      "clearSkin",
      [strokes([bulge], HUES.clear, 0.07, { key: "window" })],
      shut,
    ),
  ];
}

// ----- Light -----------------------------------------------------------------------------------------

/** Where the eye stands, and its size. */
const EYE: Vec = [-0.72, SCENE[1]];
const SIZE = 0.86;
const onEye = ([x, y]: Vec): Vec => [EYE[0] + SIZE * x, EYE[1] + SIZE * y];

/** Half the width of the ring round what a cell takes in, no smaller than shows. */
const ringOf = (takes: number): number => Math.max(0.045, (takes / 2) * DEGREE);

/** From what one cell takes in, through the opening, to the cell. */
function beam(course: number, pupil: number, o: Optics): Element[] {
  const s = shapeAt(course, pupil);
  const r = Math.min(ringOf(o.takes), HIGH * DEGREE);
  // A patch has no opening, so the light comes straight to the cell.
  const gate = window(course, 0, 0.35);
  const half = 0.97 * s.half * gate;
  const door = lerp(BACK, s.door, gate);
  const bent = lerp(door, lensAt(course).at[0], softLens(course));
  return [
    group({ key: "lightIn", clip: BAND }, [
      facets(
        [
          [
            [SCENE[0], SCENE[1] - r],
            onEye([door, -half]),
            onEye([bent, -half]),
            onEye([BACK, 0]),
            onEye([bent, half]),
            onEye([door, half]),
            [SCENE[0], SCENE[1] + r],
          ],
          Array.from({ length: 48 }, (_, i): Vec => {
            const a = (i / 48) * 2 * Math.PI;
            const wide = ringOf(o.takes);
            return [
              SCENE[0] + Math.min(wide * libm.cos(a), WIDE * DEGREE),
              SCENE[1] + wide * libm.sin(a),
            ];
          }),
        ],
        HUES.light,
        { key: "rays", opacity: 0.42 },
      ),
    ]),
    group({ key: "oneCell" }, [
      strokes(
        [[onEye([BACK, 0]), onEye([BACK + DEEP.cell, 0])]],
        HUES.light,
        0.1,
        { key: "body" },
      ),
      dots([[...onEye([BACK, 0]), 0.075]], HUES.light, { key: "tip" }),
    ]),
  ];
}

/** Both pictures, framed: what is there, and what the eye tells of it. */
function pictures(o: Optics): Element[] {
  const frame = (key: string, at: Vec, inside: readonly Element[]): Element =>
    group({ key, at, scale: DEGREE }, [
      group({ key: "inside", clip: PANEL }, inside),
      path(P.rect(-WIDE, -HIGH, 2 * WIDE, 2 * HIGH), {
        key: "frame",
        fill: null,
        stroke: HUES.frame,
        width: 0.03,
      }),
    ]);
  return [
    frame("scene", SCENE, outlook()),
    frame("view", VIEW, [
      ...telling(o),
      path(P.rect(-WIDE, -HIGH, 2 * WIDE, 2 * HIGH), {
        key: "dimness",
        // The dark ground's own color, which that theme alone doesn't
        // raise (held.ts), so a dim picture is as dim on either ground.
        fill: BACKGROUND,
        stroke: null,
        opacity: 1 - brightness(o.light),
      }),
    ]),
  ];
}

/** An octopus's light, against which the pictures are dimmed. */
const FULL = opticsAt(LAST, 0).light;
/**
 * How bright a picture is drawn: by the ratio of its light, a tenth of it
 * a quarter darker, as an eye tells light by ratios. By the light itself
 * the nautilus's would be drawn all but black.
 */
export const brightness = (light: number): number =>
  clamp(1 + 0.26 * libm.log10(light / FULL), 0.1, 1);

/** The edge of what one cell takes in: a ring, or for a bare patch the whole of what there is. */
function ring(o: Optics): Element[] {
  const whole = window(o.takes, 95, 175);
  const x = WIDE * DEGREE;
  const y = HIGH * DEGREE;
  return [
    group(
      {
        key: "oneCellTakes",
        clip: [SCENE[0] - x, SCENE[1] - y, SCENE[0] + x, SCENE[1] + y],
      },
      [
        path(P.circle(SCENE[0], SCENE[1], ringOf(o.takes)), {
          key: "edge",
          fill: null,
          stroke: HUES.light,
          width: 0.055,
        }),
        ...(whole <= 0.01
          ? []
          : [
              path(P.rect(SCENE[0] - x, SCENE[1] - y, 2 * x, 2 * y), {
                key: "all",
                fill: null,
                stroke: HUES.light,
                width: 0.13,
                opacity: whole,
              }),
            ]),
      ],
    ),
  ];
}

// ----- How sharp, and how bright --------------------------------------------------------------------------

const BARS = { x: [-0.55, 3.72] as const, long: 1.5, y: 0.96, high: 0.19 };
/** How far along each bar: by ratios, from the whole sky to an octopus's sharpest, and from the nautilus's shut pupil to a bare patch. */
export const sharpness = (takes: number): number =>
  clamp(libm.log(180 / takes) / libm.log(180 / takesAt(LAST, 0)));
const DARKEST = 0.0003;
export const lightness = (light: number): number =>
  clamp(libm.log(light / DARKEST) / libm.log(1 / DARKEST));

/** An amount as it is said: two figures at most. */
const said = (x: number): string =>
  x >= 9.95 ? String(Math.round(x)) : String(Number(x.toPrecision(2)));

function meters(o: Optics): Element[] {
  const row = (
    key: string,
    x: number,
    name: string,
    share: number,
    value: string,
  ): Element => {
    const y = BARS.y + 0.08 - BARS.high / 2;
    return group({ key }, [
      word("name", name, [x - 0.14, BARS.y], 0.27, "right"),
      path(P.rect(x, y, BARS.long, BARS.high, 0.04), {
        key: "track",
        fill: AXIS,
        stroke: null,
        opacity: 0.28,
      }),
      ...(share < 0.01
        ? []
        : [
            path(P.rect(x, y, BARS.long * share, BARS.high, 0.04), {
              key: "bar",
              fill: HUES.lit,
              stroke: null,
            }),
          ]),
      word("value", value, [x + BARS.long + 0.12, BARS.y], 0.27, "left"),
    ]);
  };
  return [
    row(
      "sharpness",
      BARS.x[0],
      "sharpness",
      sharpness(o.takes),
      `${said(o.takes)}°`,
    ),
    row(
      "light",
      BARS.x[1],
      "light",
      lightness(o.light),
      `${said(100 * o.light)}%`,
    ),
  ];
}

// ----- Six animals alive today --------------------------------------------------------------------------------

interface Living {
  readonly key: string;
  readonly stage: number;
  readonly from: Component;
  readonly build: Readonly<Record<string, unknown>>;
  readonly at: Vec;
  readonly size: number;
}
/** Where each stands, evenly along one line: none is further on than another. */
const STAND = [-5.3, -3.18, -1.06, 1.06, 3.18, 5.3] as const;
const ANIMALS_AT = -0.32;
const LIVING: readonly Living[] = [
  {
    key: "secondFocusing",
    stage: 4,
    from: Fish,
    build: {
      body: "deep",
      tail: "forked",
      dorsal: "single",
      pelvic: "belly",
      proportions: {
        length: 0.95,
        depth: 0.85,
        head: 0.9,
        eye: 1.4,
        mouth: 0.7,
        tail: 1.3,
        pectoral: 1.1,
        stalk: 1.25,
        snout: 0.65,
        dorsalBase: 1.4,
      },
      color: "#f28a1e",
      back: "#e0661a",
      belly: "#f9c46a",
      fins: "#f5a03c",
      iris: "#e8c860",
    },
    at: [0.14, -0.06],
    size: 0.62,
  },
  {
    key: "cup",
    stage: 1,
    from: Flatworm,
    build: {
      form: "planarian",
      width: 0.16,
      colors: { body: "#8a735c", spots: "#5a4738" },
    },
    at: [0, 0],
    size: 0.92,
  },
  {
    key: "patch",
    stage: 0,
    from: Annelid,
    build: {
      form: "earthworm",
      segments: 140,
      clitellum: [32, 37],
      proportions: { width: 0.075, tail: 0.55 },
      color: "#9a5244",
      bellyColor: "#d39a68",
      headColor: "#7a3a34",
      tailColor: "#b07a5c",
      clitellumColor: "#c4775c",
    },
    at: [0, 0],
    size: 0.44,
  },
  {
    key: "covered",
    stage: 3,
    from: Gastropod,
    build: {
      form: "snail",
      shell: {
        whorls: 4.5,
        shape: 0.92,
        aperture: 0.72,
        expansion: 2.1,
        oblique: 25,
        coil: "right",
      },
      proportions: { shell: 0.42 },
      color: "#7d7266",
      shellColor: "#b08840",
      bandColor: "#5a3a1e",
      lipColor: "#efe6d6",
      insideColor: "#6a4a30",
    },
    at: [-0.14, -0.3],
    size: 0.4,
  },
  {
    key: "pinhole",
    stage: 2,
    from: Cephalopod,
    build: {
      form: "nautilus",
      cirri: 90,
      proportions: { coil: 1.33, tentacles: 0.3, eye: 0.09 },
      color: "#c98b6e",
      shell: "#f1e9da",
      stripes: "#9a5a33",
      hood: "#7c4f3c",
      iris: "#e0c49a",
    },
    at: [0.24, -0.4],
    size: 0.74,
  },
  {
    key: "focusing",
    stage: 4,
    from: Cephalopod,
    build: {
      form: "octopus",
      markings: "mottled",
      marks: 34,
      rows: 2,
      proportions: { arms: 4.0, web: 0.18, eye: 0.13 },
      color: "#9c5a43",
      belly: "#c99a85",
      dark: "#5a2c20",
      accent: "#e9d7c8",
      camo: "#8a7b5e",
      iris: "#c9a24a",
    },
    at: [-0.05, 0],
    size: 0.3,
  },
];

const EYES_AT = -1.6;
const SMALL = 0.36;
const TREE = { top: -2.26, low: -3.36 };

/** The tree that joins them: each line up to today, and where two part. */
function tree(): Element {
  const [fish, flat, worm, snail, naut, octo] = STAND;
  const cephalopods = (naut + octo) / 2;
  const mollusks = (snail + cephalopods) / 2;
  const without = (flat + mollusks) / 2;
  const square = (from: Vec, to: Vec): Vec[] => [from, [to[0], from[1]], to];
  const y = { root: -3.24, many: -2.97, mollusks: -2.71, cephalopods: -2.47 };
  const lines: Vec[][] = [
    square([(fish + without) / 2, y.root], [fish, TREE.top]),
    square([(fish + without) / 2, y.root], [without, y.many]),
    square([without, y.many], [flat, TREE.top]),
    square([without, y.many], [worm, TREE.top]),
    square([without, y.many], [mollusks, y.mollusks]),
    square([mollusks, y.mollusks], [snail, TREE.top]),
    square([mollusks, y.mollusks], [cephalopods, y.cephalopods]),
    square([cephalopods, y.cephalopods], [naut, TREE.top]),
    square([cephalopods, y.cephalopods], [octo, TREE.top]),
    [
      [(fish + without) / 2, TREE.low],
      [(fish + without) / 2, y.root],
    ],
  ];
  return path(
    lines.flatMap((l) => P.polyline(l)),
    {
      key: "kinship",
      fill: null,
      stroke: AXIS,
      width: 0.045,
      cap: "round",
      join: "round",
    },
  );
}

/** How far an animal's eye is the one drawn large. */
const shownAs = (stage: number, course: number): number =>
  1 - window(Math.abs(course - stage), 0.25, 0.6);

function living(course: number): Element[] {
  return [
    tree(),
    ...LIVING.map((a, i) => {
      const x = STAND[i]!;
      const lit = shownAs(a.stage, course);
      return group({ key: a.key }, [
        ...(lit <= 0.01
          ? []
          : [
              path(P.rect(x - 1.03, -2.2, 2.06, 2.62, 0.14), {
                key: "plate",
                fill: HUES.lit,
                stroke: null,
                opacity: 0.24 * lit,
              }),
            ]),
        group(
          {
            key: "animal",
            at: [x + a.at[0], ANIMALS_AT + a.at[1]],
            scale: a.size,
          },
          borrowed(`eye ${a.key}`, a.from, a.build),
        ),
        group(
          {
            key: "itsEye",
            at: [x - 0.19 * SMALL, EYES_AT],
            scale: SMALL,
            clip: P.rect(-1.5, -1.42, 3.38, 2.84, 0.3),
          },
          [
            water("water", -1.6, 1.9, -1.5, 1.5),
            // Its parts go by the large eye's names, so here they have none.
            ...unnamed(
              eye({ course: a.stage, pupil: 0, tall: 1.5, end: 1.95 }),
            ),
          ],
        ),
      ]);
    }),
  ];
}

// ----- The drawing --------------------------------------------------------------------------------------

export interface EyeBuild {
  readonly course: number;
  readonly pupil: number;
  readonly outline?: string | undefined;
}

const LIFT = 0.47 - (TOP + TREE.low) / 2;
const placed = ([x, y]: Vec): Vec => [x, y + LIFT];

/** The scene's water, on between the pictures and into the eye. */
const water = (key: string, x0: number, x1: number, y0: number, y1: number) =>
  path(P.rect(x0, y0, x1 - x0, y1 - y0), {
    key,
    fill: {
      gradient: "linear",
      from: [0, y1],
      to: [0, y0],
      stops: [...WATER],
    },
    stroke: null,
  });

function drawing(b: EyeBuild): Element[] {
  const o = opticsAt(b.course, b.pupil);
  const [scene, view] = pictures(o) as [Element, Element];
  const x = WIDE * DEGREE;
  return [
    water("water", SCENE[0] + x, VIEW[0] - x, BAND[1], BAND[3]),
    scene,
    group({ key: "eye", clip: BAND }, [
      group(
        { key: "cut", at: EYE, scale: SIZE },
        eye({
          course: b.course,
          pupil: b.pupil,
          tall: (HIGH * DEGREE) / SIZE + 0.1,
          end: (VIEW[0] - x - EYE[0]) / SIZE,
        }),
      ),
    ]),
    ...beam(b.course, b.pupil, o),
    ...ring(o),
    view,
    ...meters(o),
    ...living(b.course),
  ];
}

export const drawEyeEvolution = (b: EyeBuild): Element[] => [
  group(
    { key: "eyeEvolution", trueColor: true, scaleWidth: true, at: [0, LIFT] },
    lined(
      drawing(b),
      b.outline,
      LIVING.map((a) => a.key),
      ["nerve", "ball"],
      // And round the pictures and the eye between them, as one.
      (color) =>
        silhouetteOf(
          [
            path(
              P.rect(BAND[0], BAND[1], BAND[2] - BAND[0], BAND[3] - BAND[1]),
              {
                key: "band",
                fill: HUES.frame,
                stroke: null,
              },
            ),
          ],
          color,
        ),
    ),
  ),
];

export const EYE_BOUNDS: readonly [number, number, number, number] = [
  ...placed([-W - 0.02, TREE.low - 0.05]),
  ...placed([W + 0.02, TOP + 0.02]),
];

export function eyeAnchors(b: EyeBuild): Record<string, Vec> {
  const here = drawnKeys(drawEyeEvolution(b));
  const s = shapeAt(b.course, b.pupil);
  const l = lensAt(b.course);
  const cell = s.cells[30]!;
  const all: Record<string, Vec> = {
    scene: [SCENE[0], SCENE[1] + 0.6 * HIGH * DEGREE],
    view: VIEW,
    lightIn: [SCENE[0] + WIDE * DEGREE + 0.3, SCENE[1]],
    oneCell: onEye([BACK + 0.1, 0]),
    oneCellTakes: [
      SCENE[0] -
        Math.min(
          ringOf(opticsAt(b.course, b.pupil).takes),
          WIDE * DEGREE - 0.03,
        ),
      SCENE[1],
    ],
    lightCells: onEye(cell.at),
    pigment: onEye(out(s.cells[11]!.at, s.cells[11]!.in, DEEP.cell + 0.045)),
    nerve: onEye([2.1, 0]),
    iris: onEye(s.iris[0][4]!),
    // Over the light, which the skin is fainter than as it comes.
    clearSkin: onEye(bulgeAt(s, 0.025 / (s.half + 0.12))),
    jelly: onEye([BACK - 0.45, 0.62]),
    lens: onEye([l.at[0], 0.8 * l.r]),
    sharpness: [BARS.x[0] + 0.02, BARS.y + 0.08],
    light: [BARS.x[1] + 0.02, BARS.y + 0.08],
    kinship: [STAND[0], TREE.top - 0.31],
    ...Object.fromEntries(
      LIVING.map((a, i) => [
        a.key,
        // On the snail's shell; the rest are drawn round their middles.
        [STAND[i]! - (a.key === "covered" ? 0.4 : 0), ANIMALS_AT] as Vec,
      ]),
    ),
  };
  return Object.fromEntries(
    Object.entries(all)
      .filter(([k]) => here.has(k))
      .map(([k, p]) => [k, placed(p)]),
  );
}

function absentOf(b: EyeBuild): Record<string, string> {
  const here = drawnKeys(drawEyeEvolution(b));
  const why: Record<string, string> = {
    iris: `a patch and a cup have no hole to close: it is drawn from "course" 2`,
    clearSkin: `the eye is still open to the water: it is drawn from "course" 3`,
    jelly: `the eye is still open to the water: it is drawn from "course" 3`,
    lens: `nothing focuses the light yet: it is drawn from "course" 3, soft, and hard at "course" 4`,
  };
  return Object.fromEntries(Object.entries(why).filter(([k]) => !here.has(k)));
}

// ----- The component --------------------------------------------------------------------------------------

const props = z.object({
  /** The drawing by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** 0 a patch of light-sensitive cells; 1 a cup; 2 a pinhole; 3 closed over, with a soft lens; 4 a lens that focuses. */
  course: z.number().default(0),
  /** The pupil: 0 open, 1 as small as it goes. The pinhole's (2) and the lens eye's (4) close; the others have none that does. */
  pupil: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): EyeBuild {
  if (p.course < 0 || p.course > LAST) {
    throw new RenderError(
      `"course" counts from 0, a patch of light-sensitive cells, to ${LAST}, a lens that focuses, not ${p.course}`,
      "course",
    );
  }
  if (p.pupil < 0 || p.pupil > 1) {
    throw new RenderError(
      `"pupil" goes from 0, open, to 1, as small as it goes, not ${p.pupil}`,
      "pupil",
    );
  }
  return {
    course: p.course,
    pupil: p.pupil,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const eyeBuild = (given: Record<string, unknown>): EyeBuild =>
  buildOf(props.parse(given));

export const EyeEvolution = component({
  describe:
    "How an eye evolved by small steps: one eye cut open, from a patch of light cells to a cup, a pinhole and a lens, and the picture each makes of one scene, over six living animals and their eyes.",
  props,
  presets: "asset",
  render: (p: Props) => drawEyeEvolution(buildOf(p)),
  anchors: (p: Props) => eyeAnchors(buildOf(p)),
  absent: (p: Props) => absentOf(buildOf(p)),
  bounds: () => EYE_BOUNDS,
});
