/**
 * What a hernia is (notebooks/assets.md, "What a hernia is"): what pushes
 * through a weak spot in the belly's wall and when it goes back, where
 * hernias form, why the groin is the most likely place, especially men's,
 * the one through the diaphragm, how a hernia is trapped and loses its
 * blood, when to get help, and what waiting and repairing do.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * `outAt` is the one account of a hernia: how hard the belly presses and
 * how weak the wall is give how far the bulge is out. `drawnWall` draws
 * the wall from that, for the hernia that comes and goes, the one that is
 * trapped and the one that is repaired.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, soft, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import {
  ABS_LEFT,
  ABS_RIGHT,
  GROIN_ARTERY,
  GROIN_CANAL,
  GROIN_HIP,
  GROIN_LIGAMENT,
  GROIN_PUBIS,
  GROIN_RAMUS,
  GROIN_VEIN,
  GROIN_WALL,
  GULLET,
  HIP_LEFT,
  HIP_RIGHT,
  SEAM,
  SIDE_LEFT,
  SIDE_RIGHT,
  STOMACH,
} from "./hernia-shapes.ts";
import { clamp, lerp } from "./kit.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const HERNIA_VIEWS = [
  "bulge",
  "where",
  "groin",
  "hiatal",
  "trapped",
  "help",
  "wait",
  "repair",
  "results",
] as const;
export type HerniaView = (typeof HERNIA_VIEWS)[number];
export const LAST: Readonly<Record<HerniaView, number>> = {
  bulge: 4,
  where: 1,
  groin: 2,
  hiatal: 1,
  trapped: 3,
  help: 2,
  wait: 1,
  repair: 2,
  results: 2,
};
export interface HerniaBuild {
  readonly shows: HerniaView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** The pressure inside the belly, in millimeters of mercury: averages of 20 healthy adults from 18 to 30 (Cobb 2005). */
export const PRESSURE = [
  { key: "standing", name: "standing", n: 20 },
  { key: "lifting", name: "lifting 10 pounds", n: 26 },
  { key: "coughing", name: "coughing", n: 108 },
  { key: "jumping", name: "jumping", n: 171 },
] as const;
const REST = PRESSURE[0].n;
const COUGH = PRESSURE[2].n;
/** Of 100 people, how many have a groin hernia repaired in a lifetime (Primatesta 1996). */
export const LIFETIME = [
  { key: "men", name: "men", n: 27 },
  { key: "women", name: "women", n: 3 },
] as const;
/** Of 100 adults, how many had a groin hernia repaired within about 5 years, by whether the passage was open (van Veen 2007). */
export const PASSAGE = [
  { key: "leftOpen", name: "passage still open", n: 12 },
  { key: "closed", name: "passage closed", n: 3 },
] as const;
/** Of 100 repairs, how many were done as an emergency (Dahlstrand 2009). */
export const EMERGENCY = [
  { key: "inguinal", name: "inguinal, of 138,309 repairs", n: 4.9 },
  { key: "femoral", name: "femoral, of 3,980 repairs", n: 35.9 },
] as const;
/** Of 100 men with few symptoms, how many had pain that limited what they did after 2 years (Fitzgibbons 2006). */
export const PAINED = [
  { key: "waited", name: "watched", n: 5.1 },
  { key: "mended", name: "repaired at once", n: 2.2 },
] as const;
/** Of 100 men who were watched, how many had it repaired later (Fitzgibbons 2006 and 2013, van den Dop 2023). */
export const LATER = [
  { key: "two", name: "after 2 years, 364 men in North America", n: 23 },
  { key: "ten", name: "within 11½ years, 254 of the same men", n: 68 },
  {
    key: "twelve",
    name: "after 12 years, 258 men 50 and older, Netherlands",
    n: 64,
  },
] as const;
/**
 * Of 1,000 repairs with mesh, how many more or fewer than with stitches
 * alone (Lockhart 2018): 1,000 over the review's own number of people
 * for one more or one fewer.
 */
export const MESH = [
  { key: "back", name: "came back", one: 46, more: false },
  {
    key: "hurt",
    name: "hurt a nerve, a vessel or an organ",
    one: 22,
    more: false,
  },
  { key: "fluid", name: "swelling filled with fluid", one: 72, more: true },
  { key: "infected", name: "infected wound (unsure)", one: 200, more: true },
] as const;
export const perThousand = (one: number): number => Math.round(1000 / one);
/** Of 100 men, by how they were operated on (Eklund 2010; Neumayer 2004). */
export const WAYS = [
  { key: "anyPain", name: "any pain 5 years later", open: 18.8, keyhole: 9.4 },
  {
    key: "badPain",
    name: "moderate or severe pain 5 years later",
    open: 3.5,
    keyhole: 1.9,
  },
  {
    key: "returned",
    name: "it came back within 2 years",
    open: 4.9,
    keyhole: 10.1,
  },
] as const;
/** Of 100 repairs, how many came back, with mesh and with stitches alone (Kaufmann 2018; Luijendijk 2000). */
export const RETURNS = [
  {
    key: "navel",
    name: "at the navel, small ones, within 2½ years",
    mesh: 4,
    stitches: 12,
  },
  { key: "scar", name: "at a scar, within 3 years", mesh: 24, stitches: 43 },
] as const;

// ----- What a hernia does ---------------------------------------------------------------------------

/** The belly's pressure, how weak the wall is, 0 to 1, and how far what is inside is out, 0 to 1. */
export interface Now {
  readonly pressure: number;
  readonly weak: number;
  readonly out: number;
}
/** How far the bulge comes out: only through a weak spot, and only as the pressure rises above rest. */
export const outAt = (pressure: number, weak: number): number =>
  weak * clamp((pressure - REST) / (COUGH - REST));
/** "bulge" at `t`: a cough at 1, against a whole wall, and one at 3, with a weak spot in it. */
export function coughAt(t: number): Now {
  const push = (at: number): number =>
    ramp(t, at - 0.75, at) * (1 - ramp(t, at, at + 0.75));
  const pressure = lerp(REST, COUGH, push(1) + push(3));
  const weak = ramp(t, 1.45, 2);
  return { pressure, weak, out: outAt(pressure, weak) };
}
/** What becomes of a hernia that is out: how tightly it is held, how swollen it is, and how much blood still gets in. */
export interface Held {
  readonly stuck: number;
  readonly swollen: number;
  readonly blood: number;
}
export const heldAt = (step: number): Held => ({
  stuck: ramp(step, 0.1, 0.9),
  swollen: ramp(step, 1.1, 1.9),
  blood: 1 - ramp(step, 2.1, 2.9),
});

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  track: "#d7dce2",
  skin: "#e3bb9c",
  skinEdge: "#b98a68",
  fat: "#f0dc9c",
  muscle: "#c9655c",
  muscleEdge: "#94433d",
  canal: "#efc4b4",
  bone: "#ecd9a8",
  boneEdge: "#8d7a4e",
  inside: "#f4e6df",
  lining: "#8a63b8",
  bowel: "#e9a39c",
  bowelEdge: "#b8625d",
  starved: "#5f3a57",
  starvedEdge: "#3d2238",
  artery: "#c8323c",
  vein: "#4b6fb5",
  tendon: "#dfe5ea",
  tendonEdge: "#7f8c99",
  testis: "#b9a6dd",
  testisEdge: "#7a63ab",
  diaphragm: "#b5564f",
  usual: "#1c8f86",
  hernia: "#d1483f",
  push: "#7a4fb0",
  mesh: "#2f73c4",
  thread: "#334155",
  tool: "#5d6a78",
  men: "#2f73c4",
  women: "#8a63b8",
  now: "#c22f45",
  soon: "#b8701d",
  see: "#2f73a8",
} as const;
const BEHIND = { container: false } as const;
type Side = "left" | "center" | "right";
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.42, "left"),
  word("subtitle", line, [-7.45, 3.37], 0.29, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: Side = "left",
  color: string = HUE.said,
  size = 0.25,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * size * 1.38], size, align, color),
  );
const FIRST =
  "Severe belly pain, vomiting, or a bulge that is stuck, very sore or discolored? Go to an emergency room now.";
/** Burning in the chest can be taken for a heart attack, and the other way around. */
const CHEST_PAIN =
  "Chest pain that squeezes, crushes or presses? It can be a heart attack. Call the emergency number now.";
const goNow = (says = FIRST): Element =>
  word("goNow", says, [-7.45, -3.31], 0.29, "left", HUE.plea);
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with step `n`. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : ramp(step, n - 0.6, n - 0.1);
/** How plain something is that is there only at step `n`. */
const turn = (step: number, n: number): number =>
  (n === 0 ? 1 : ramp(step, n - 0.6, n - 0.15)) *
  (1 - ramp(step, n + 0.05, n + 0.42));
const bar = (
  key: string,
  [x0, y0, x1, y1]: Box,
  fill: string,
  extra: Record<string, unknown> = {},
): Element => facets([box(x0, y0, x1, y1)], fill, { key, ...extra });
const paper = (
  [x0, y0, x1, y1]: Box,
  rim: string = HUE.cardRim,
  width = 0.03,
): Element[] => [
  bar("paper", [x0, y0, x1, y1], HUE.card, BEHIND),
  lines([[...box(x0, y0, x1, y1), [x0, y0]]], width, {
    key: "paperRim",
    stroke: rim,
  }),
];
const rim = (
  key: string,
  loop: readonly Vec[],
  stroke: string,
  width = 0.025,
): Element =>
  path(P.polyline(loop, true), {
    key,
    fill: null,
    stroke,
    width,
    join: "round",
  });
/** A name and the thin line from it to what it names. */
const pointed = (
  key: string,
  s: string,
  at: Vec,
  align: Side,
  from: Vec,
  to: Vec,
  color: string = HUE.said,
): Element[] => [
  word(key, s, at, 0.25, align, color),
  lines([[from, to]], 0.02, { key: `${key}Lead`, stroke: "#64727e" }),
];
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.07,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.1 + width * 1.3;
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
/** A row of bars, each named above and numbered at its end. */
const barRows = (
  rows: readonly {
    readonly key: string;
    readonly name: string;
    readonly n: number;
    readonly hue: string;
    readonly said: string;
  }[],
  [x, y]: Vec,
  per: number,
  apart: number,
  whole?: number,
): Element[] =>
  rows.flatMap((r, i) => {
    const at = y - i * apart;
    return [
      word(`${r.key}Name`, r.name, [x, at + 0.36], 0.27, "left"),
      ...(whole === undefined
        ? []
        : [
            bar(
              `${r.key}Whole`,
              [x, at - 0.2, x + whole * per, at + 0.18],
              HUE.track,
              BEHIND,
            ),
          ]),
      bar(r.key, [x, at - 0.2, x + r.n * per, at + 0.18], r.hue),
      word(
        `${r.key}N`,
        r.said,
        [x + (whole ?? r.n) * per + 0.14, at - 0.09],
        0.27,
        "left",
        r.hue,
      ),
    ];
  });

// ----- The wall, cut through ---------------------------------------------------------------------------

/** Where the wall is drawn, and how large. The inside of the belly is on the left. */
interface Place {
  readonly at: Vec;
  readonly k: number;
}
/** How far across each layer begins, from the lining out. */
const LAYER = { lining: -0.08, muscle: 0, fat: 0.55, skin: 1.25, out: 1.42 };
const TALL = 2.15;
/** Half the height of a weak spot that is as wide as they are drawn. */
const GAP = 0.42;
/** How far out the sac's tip is when all of it is out. */
const FAR = 1.86;
interface Wall {
  readonly weak: number;
  readonly out: number;
  readonly held?: Held | undefined;
}
/** How far the skin is pushed out at `y`. */
const swell = (y: number, out: number): number => {
  const u = clamp(1 - (y / 1.35) * (y / 1.35));
  return 0.86 * out * u * u;
};
const STEPS = 48;
/** The edge of a layer, from the top down. */
const edgeOf = (x: number, out: number): Vec[] =>
  Array.from({ length: STEPS + 1 }, (_, i): Vec => {
    const y = lerp(TALL, -TALL, i / STEPS);
    return [x + swell(y, out), y];
  });
/** Points that crowd toward 1, where a tip is round. */
const near = (u: number): number => 1 - (1 - u) * (1 - u) * (1 - u);
/** The sac that the lining makes, `out` of the way out: half its height at each `x`. */
export function sacOf({ weak, out }: Wall): Vec[] {
  const tip = lerp(LAYER.lining, FAR, out);
  const half = (x: number): number => {
    const u = clamp((x - LAYER.lining) / (tip - LAYER.lining || 1));
    const wide = lerp(GAP * 0.94 * weak, 0.7, ramp(x, 0.5, 1.05));
    return wide * Math.sqrt(1 - u * u * u * u);
  };
  const upper = Array.from({ length: 25 }, (_, i): Vec => {
    const x = lerp(LAYER.lining, tip, near(i / 24));
    return [x, half(x)];
  });
  return [...upper, ...upper.map(([x, y]): Vec => [x, -y]).toReversed()];
}
/** The middle of the loop of bowel at the weak spot. */
function loopOf({ out, held }: Wall): Vec[] {
  const tip = lerp(-0.52, 1.42, out);
  const pinch = 0.21 - 0.045 * (held?.stuck ?? 0);
  const apart = (x: number): number =>
    x < -0.1
      ? lerp(1.5, pinch, ramp(x, -2.1, -0.1))
      : lerp(pinch, 0.36, ramp(x, 0.5, 1));
  const upper = Array.from({ length: 33 }, (_, i): Vec => {
    const x = lerp(-2.1, tip, near(i / 32));
    const u = (x + 2.1) / (tip + 2.1);
    const w = u * u * u * u;
    return [x, apart(x) * Math.sqrt(1 - w * w)];
  });
  return [
    ...upper,
    ...upper
      .slice(0, -1)
      .map(([x, y]): Vec => [x, -y])
      .toReversed(),
  ];
}
/** How thick the loop is, as a part of it lies at `x`. */
const thickAt = (x: number, held: Held | undefined): number =>
  0.15 -
  0.045 * (held?.stuck ?? 0) * clamp(1 - Math.abs(x - 0.25) / 0.45) +
  0.085 * (held?.swollen ?? 0) * ramp(x, 0.55, 1);
/** A tube along a line, as thick at each point as `thick` says. */
function tube(line: readonly Vec[], thick: (p: Vec) => number): Vec[] {
  const side = (d: number): Vec[] =>
    line.map((p, i) => {
      const a = line[Math.max(0, i - 1)]!;
      const b = line[Math.min(line.length - 1, i + 1)]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const t = thick(p) * d;
      return [
        p[0] - ((b[1] - a[1]) / len) * t,
        p[1] + ((b[0] - a[0]) / len) * t,
      ];
    });
  return [...side(1), ...side(-1).toReversed()];
}
/** The other coils of bowel, inside the belly. */
const COILS: readonly (readonly Vec[])[] = [
  through(
    [
      [-2.1, 1.98],
      [-1.2, 1.9],
      [-0.5, 1.72],
      [-0.42, 1.3],
      [-0.9, 1.08],
    ],
    6,
  ),
  through(
    [
      [-2.1, -1.98],
      [-1.2, -1.9],
      [-0.5, -1.72],
      [-0.42, -1.3],
      [-0.9, -1.08],
    ],
    6,
  ),
];
const toPlace =
  ({ at, k }: Place) =>
  ([x, y]: Vec): Vec => [at[0] + x * k, at[1] + y * k];
function drawnWall(place: Place, w: Wall): Element[] {
  const to = toPlace(place);
  const all = (l: readonly Vec[]): Vec[] => l.map(to);
  const k = place.k;
  const { out, held } = w;
  const starved = 1 - (held?.blood ?? 1);
  // Blood that can't leave darkens it first, a little.
  const dusky = Math.max(starved, 0.28 * (held?.swollen ?? 0));
  const gap = GAP * w.weak;
  // The fat lies behind the muscle too, so it shows through a weak spot.
  const fatIn: Vec[] = [
    [LAYER.muscle, -TALL],
    [LAYER.muscle, TALL],
  ];
  const fatOut = edgeOf(LAYER.skin, out);
  const skinOut = edgeOf(LAYER.out, out);
  const slab = (d: 1 | -1): Vec[] => [
    [LAYER.muscle, d * TALL],
    [LAYER.fat, d * TALL],
    [LAYER.fat, d * (gap + 0.05 * w.weak)],
    [LAYER.fat - 0.12, d * gap],
    [LAYER.muscle + 0.12, d * gap],
    [LAYER.muscle, d * (gap + 0.05 * w.weak)],
  ];
  const slabs =
    gap > 0.004
      ? [slab(1), slab(-1)]
      : [
          [
            [LAYER.muscle, TALL],
            [LAYER.fat, TALL],
            [LAYER.fat, -TALL],
            [LAYER.muscle, -TALL],
          ] as Vec[],
        ];
  const sac = sacOf(w);
  const loop = loopOf(w);
  const vein = mix(HUE.vein, "#26345c", 0.7 * (held?.swollen ?? 0));
  const reach = lerp(-0.75, 1.05, out);
  const cut = lerp(reach, Math.min(reach, 0.02), starved);
  const lining: Vec[] =
    out > 0.004
      ? [
          [LAYER.lining, TALL],
          [LAYER.lining, GAP * 0.94 * w.weak + 0.02],
          ...sac.slice(1, -1),
          [LAYER.lining, -GAP * 0.94 * w.weak - 0.02],
          [LAYER.lining, -TALL],
        ]
      : [
          [LAYER.lining, TALL],
          [LAYER.lining, -TALL],
        ];
  const looped = (from: number, to2: number): Vec[][] => {
    // The loop in the parts inside and outside the neck, for its color.
    const runs: Vec[][] = [];
    let run: Vec[] = [];
    for (const p of loop) {
      if (p[0] >= from && p[0] <= to2) {
        run.push(p);
      } else if (run.length > 0) {
        runs.push(run);
        run = [];
      }
    }
    return [...runs, run].filter((r) => r.length > 1);
  };
  return [
    group({ key: "wall" }, [
      facets(
        [
          all([
            [-2.1, -TALL],
            [LAYER.muscle, -TALL],
            [LAYER.muscle, TALL],
            [-2.1, TALL],
          ]),
        ],
        HUE.inside,
        { key: "cavity", ...BEHIND },
      ),
      facets([all([...fatIn, ...fatOut])], HUE.fat, { key: "fat" }),
      facets([all([...fatOut, ...skinOut.toReversed()])], HUE.skin, {
        key: "body",
      }),
      facets(slabs.map(all), HUE.muscle, { key: "muscle" }),
      ...slabs.map((l, i) =>
        rim(`muscleRim${i}`, all(l), HUE.muscleEdge, 0.02),
      ),
      lines([all(skinOut)], 0.03, { key: "skinRim", stroke: HUE.skinEdge }),
    ]),
    group({ key: "bowel" }, [
      ...(out > 0.004
        ? [facets([all(sac)], HUE.inside, { key: "room", ...BEHIND })]
        : []),
      strokes(COILS.map(all), HUE.bowelEdge, 0.36 * k, {
        key: "coilsRim",
        cap: "butt",
      }),
      strokes(COILS.map(all), HUE.bowel, 0.3 * k, {
        key: "coils",
        cap: "butt",
      }),
      lines(
        [
          all([
            [-2.1, 0.06],
            [cut, 0.06],
          ]),
        ],
        0.05,
        {
          key: "artery",
          stroke: HUE.artery,
        },
      ),
      lines(
        [
          all([
            [-2.1, -0.07],
            [reach, -0.07],
          ]),
        ],
        lerp(0.05, 0.085, held?.swollen ?? 0),
        {
          key: "vein",
          stroke: vein,
        },
      ),
      facets(
        [all(tube(loop, ([x]) => thickAt(x, held) + 0.03))],
        HUE.bowelEdge,
        { key: "loopRim", ...BEHIND },
      ),
      facets([all(tube(loop, ([x]) => thickAt(x, held)))], HUE.bowel, {
        key: "loop",
      }),
      ...(dusky > 0.01
        ? [
            facets(
              looped(0.12, 9).map((r) =>
                all(tube(r, ([x]) => thickAt(x, held) + 0.03)),
              ),
              HUE.starvedEdge,
              { key: "darkRim", opacity: dusky, ...BEHIND },
            ),
            facets(
              looped(0.12, 9).map((r) =>
                all(tube(r, ([x]) => thickAt(x, held))),
              ),
              HUE.starved,
              { key: "dark", opacity: dusky, ...BEHIND },
            ),
          ]
        : []),
    ]),
    group({ key: "lining" }, [
      lines([all(lining)], 0.05, { key: "body", stroke: HUE.lining }),
    ]),
  ];
}
/** The layers' names over the wall. */
const layerNames = (place: Place): Element[] => {
  const to = toPlace(place);
  const y = TALL + 0.32;
  return (
    [
      ["bowelName", "bowel", -1.75, -1.75, 2.0],
      ["liningName", "lining", -0.82, LAYER.lining, 2.1],
      ["muscleName", "muscle", 0.14, 0.25, 2.1],
      ["fatName", "fat", 0.95, 0.9, 2.1],
      ["skinName", "skin", 1.6, 1.34, 2.1],
    ] as const
  ).flatMap(([key, s, x, tx, ty]) =>
    pointed(key, s, to([x, y]), "center", to([x, y - 0.08]), to([tx, ty])),
  );
};

// ----- "bulge" ------------------------------------------------------------------------------------------

const BULGE: Place = { at: [-4.75, 0.2], k: 1 };
const BULGE_SAID = [
  "The belly's wall holds in the bowel and all that is with it. Muscle and the tough sheets around it do the work.",
  "A cough squeezes everything inside. A whole wall holds.",
  "Here the wall has a weak spot. At rest, nothing comes through.",
  "The same cough now pushes the lining out through the weak spot, with bowel or fat inside it: a bulge.",
  "The pressure drops, and it slides back. The weak spot stays.",
] as const;
const PER_MMHG = 0.021;
function bulge({ step }: HerniaBuild): Element[] {
  const now = coughAt(step);
  const to = toPlace(BULGE);
  const push = clamp((now.pressure - REST) / (COUGH - REST));
  return [
    ...drawnWall(BULGE, now),
    ...layerNames(BULGE),
    ...(push > 0.02
      ? [
          group(
            { key: "push", opacity: clamp(push * 1.6) },
            [0.78, 0, -0.78].map((y, i) =>
              arrow(
                `arrow${i}`,
                [to([-2.62, y * 1.3]), to([-2.2, y * 1.3])],
                HUE.push,
                0.09,
              ),
            ),
          ),
        ]
      : []),
    ...part(
      "weakSpot",
      pointed(
        "name",
        "the weak spot",
        to([1.75, -1.75]),
        "left",
        to([1.68, -1.62]),
        to([0.42, -0.5]),
      ),
      clamp(now.weak * 1.2 - 0.2),
    ),
    group({ key: "pressure" }, [
      word("name", "The pressure inside the belly", [0.3, 2.6], 0.31, "left"),
      ...[
        {
          key: "nowBar",
          name: "in the picture now",
          n: now.pressure,
          hue: HUE.push,
          said: `${Math.round(now.pressure)}`,
        },
        ...PRESSURE.map((p) => ({
          ...p,
          hue: HUE.usual,
          said: p.key === "lifting" ? `${p.n}, at most` : `${p.n}`,
        })),
      ].flatMap((b, i) => {
        const y = 1.85 - i * 0.62;
        const end = 2.95 + b.n * PER_MMHG;
        return [
          word(`${b.key}Name`, b.name, [0.3, y - 0.1], 0.27, "left"),
          bar(b.key, [2.95, y - 0.19, end, y + 0.19], b.hue),
          word(`${b.key}N`, b.said, [end + 0.14, y - 0.1], 0.27, "left", b.hue),
        ];
      }),
      ...small(
        "whom",
        [
          "In millimeters of mercury. Averages in 20 healthy people",
          "aged 18 to 30 (Cobb 2005).",
        ],
        [0.3, -1.3],
      ),
    ]),
    ...small(
      "note",
      [
        "Does heavy lifting cause one? The Merck Manual says it only makes one show. In 1.5 million Danish men, years of lifting and",
        "standing at work went with more repairs of one kind of groin hernia, and not of the other (Vad 2012).",
      ],
      [-7.45, -2.42],
    ),
    ...titles("What a hernia is", BULGE_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "where" --------------------------------------------------------------------------------------------

const TRUNK: Place = { at: [-5.4, -0.02], k: 0.0034 };
const PLACES = [
  {
    key: "scar",
    name: "At a scar (incisional)",
    spots: [[0, 360]],
    says: [
      "Where an operation cut the wall. In 13 of 100 within about 2 years",
      "of a cut down the middle (14,618 people, 56 studies; Bosanquet 2015).",
    ],
  },
  {
    key: "navel",
    name: "At the navel (umbilical)",
    spots: [[0, 0]],
    says: [
      "Where the cord went through. Common in babies, and most close",
      "by themselves. In adults they seldom do.",
    ],
  },
  {
    key: "inguinal",
    name: "In the groin (inguinal)",
    spots: [
      [-170, -470],
      [170, -470],
    ],
    says: [
      "Of 100 groin hernias repaired in Denmark, 97 are these.",
      "90 of 100 of them are in men and boys (Burcharth 2013).",
    ],
  },
  {
    key: "femoral",
    name: "Just below the groin's fold (femoral)",
    spots: [
      [-215, -625],
      [215, -625],
    ],
    says: [
      "The other 3, and 70 of 100 of them are in women and girls.",
      "Small, and trapped far more often.",
    ],
  },
] as const;
const ROW_Y = [1.8, 0.69, -0.42, -1.53] as const;
const WHERE_SAID = [
  "Where the belly's wall has a natural gap, or was once cut, it is weaker.",
  "One kind goes up, inside, through the diaphragm. It makes no bulge that can be seen.",
] as const;
function where({ step }: HerniaBuild): Element[] {
  const to = toPlace(TRUNK);
  const all = (l: readonly Vec[]): Vec[] => l.map(to);
  return [
    group({ key: "trunk" }, [
      facets([all(HIP_RIGHT), all(HIP_LEFT)], HUE.bone, { key: "hips" }),
      ...[HIP_RIGHT, HIP_LEFT].map((l, i) =>
        rim(`hipRim${i}`, all(l), HUE.boneEdge, 0.02),
      ),
      facets([all(SIDE_RIGHT), all(SIDE_LEFT)], HUE.muscle, { key: "body" }),
      facets(
        [all(ABS_RIGHT), all(ABS_LEFT)],
        mix(HUE.muscle, "#ffffff", 0.14),
        {
          key: "abs",
        },
      ),
      facets([all(SEAM)], HUE.tendon, { key: "seam", ...BEHIND }),
      ...[SIDE_RIGHT, SIDE_LEFT, ABS_RIGHT, ABS_LEFT].map((l, i) =>
        rim(`rim${i}`, all(l), HUE.muscleEdge, 0.02),
      ),
      lines(
        [
          all([
            [0, 180],
            [0, 540],
          ]),
          ...[220, 300, 420, 500].map((y) =>
            all([
              [-26, y],
              [26, y],
            ]),
          ),
        ],
        0.03,
        { key: "stitches", stroke: HUE.thread },
      ),
    ]),
    ...PLACES.map((p, i) => {
      const y = ROW_Y[i]!;
      const spot = to(p.spots.at(-1)!);
      return group({ key: p.key }, [
        dots(
          p.spots.map((s) => [...to(s as Vec), 0.17] as const),
          HUE.hernia,
          { key: "body" },
        ),
        lines(
          [
            [
              [spot[0] + 0.19, spot[1]],
              [-3.35, y + 0.1],
              [-3.1, y + 0.1],
            ],
          ],
          0.02,
          { key: "lead", stroke: "#64727e" },
        ),
        word("name", p.name, [-3.0, y], 0.3, "left", HUE.hernia),
        ...small("says", p.says, [-3.0, y - 0.38]),
      ]);
    }),
    ...part(
      "upInside",
      [
        hoops([[...to([40, 765]), 0.17]], HUE.push, 0.06, { key: "ring" }),
        lines([[to([95, 765]), [-3.35, 2.75], [-3.1, 2.75]]], 0.02, {
          key: "lead",
          stroke: "#64727e",
        }),
        word(
          "name",
          "Through the diaphragm (hiatal): a different thing",
          [-3.0, 2.65],
          0.3,
          "left",
          HUE.push,
        ),
        ...small(
          "says",
          [
            "The top of the stomach slides up into the chest. Often nothing is felt.",
          ],
          [-3.0, 2.27],
        ),
      ],
      comes(step, 1),
    ),
    ...small(
      "note",
      [
        "A herniated disc isn't one of these. It is a cushion between two bones of the spine that bulges, and may press on a nerve.",
      ],
      [-7.45, -2.8],
    ),
    ...titles("Where hernias form", WHERE_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "groin" --------------------------------------------------------------------------------------------

const GROIN: Place = { at: [-4.9, 0.25], k: 0.0034 };
/** The way from the belly through the wall: down, across in the canal, and out. */
const WAY: readonly Vec[] = through(
  [
    [-120, 560],
    [-150, 400],
    [-160, 262],
    [-60, 170],
    [70, 80],
    [150, -20],
    [180, -160],
    [190, -340],
    [192, -560],
  ],
  8,
);
export interface Passage {
  /** How far down the testicle has come, 0 to 1. */
  readonly down: number;
  /** How open the way behind it is. */
  readonly open: number;
  /** How far bowel has followed. */
  readonly follows: number;
}
export const passageAt = (step: number): Passage => ({
  down: ramp(step, 0.05, 0.6),
  open: Math.max(1 - ramp(step, 0.55, 0.95), ramp(step, 1.05, 1.45)),
  follows: ramp(step, 1.45, 1.95),
});
const alongWay = (u: number): Vec => {
  const at = clamp(u) * (WAY.length - 1);
  const i = Math.min(WAY.length - 2, Math.floor(at));
  const [a, b] = [WAY[i]!, WAY[i + 1]!];
  return [lerp(a[0], b[0], at - i), lerp(a[1], b[1], at - i)];
};
const GROIN_SAID = [
  "Before birth the testicles form in the belly, and leave it through a slanting canal in the wall.",
  "They come down before birth, and the way behind them closes. The canal stays, for the testicle's cord.",
  "In some people the way stays open, and years later bowel can follow. Or the wall itself weakens there with age.",
] as const;
function groin({ step }: HerniaBuild): Element[] {
  const to = toPlace(GROIN);
  const all = (l: readonly Vec[]): Vec[] =>
    l.map(([x, y]) => to([x, Math.max(y, -640)]));
  const p = passageAt(step);
  const some = WAY.slice(
    0,
    Math.max(2, Math.round(lerp(0.12, 0.93, p.down) * WAY.length)),
  );
  const bowelWay = Array.from({ length: 24 }, (_, i) =>
    alongWay((i / 23) * lerp(0.16, 0.62, p.follows)),
  );
  const spot = to(alongWay(lerp(0.02, 1, p.down)));
  return [
    group({ key: "groinWall" }, [
      facets([all(GROIN_HIP), all(GROIN_RAMUS), all(GROIN_PUBIS)], HUE.bone, {
        key: "bone",
      }),
      ...[GROIN_HIP, GROIN_RAMUS, GROIN_PUBIS].map((l, i) =>
        rim(`boneRim${i}`, all(l), HUE.boneEdge, 0.02),
      ),
      facets([all(GROIN_WALL)], HUE.muscle, { key: "body" }),
      rim("wallRim", all(GROIN_WALL), HUE.muscleEdge, 0.02),
      facets([all(GROIN_CANAL)], HUE.canal, { key: "canalRoom" }),
      rim("canalRim", all(GROIN_CANAL), HUE.muscleEdge, 0.02),
      facets([all(GROIN_ARTERY)], HUE.artery, { key: "artery" }),
      facets([all(GROIN_VEIN)], HUE.vein, { key: "vein" }),
      facets([all(GROIN_LIGAMENT)], HUE.tendon, { key: "ligament" }),
      rim("ligamentRim", all(GROIN_LIGAMENT), HUE.tendonEdge, 0.02),
    ]),
    group({ key: "canal" }, [
      strokes([some.map(to)], HUE.lining, lerp(0.09, 0.42, p.open), {
        key: "body",
      }),
      ...(p.open > 0.02
        ? [
            strokes([some.map(to)], HUE.inside, 0.34 * p.open, {
              key: "room",
            }),
          ]
        : []),
    ]),
    ...(p.follows > 0.01
      ? part(
          "follows",
          [
            strokes([bowelWay.map(to)], HUE.bowelEdge, 0.27, {
              key: "bowelRim",
            }),
            strokes([bowelWay.map(to)], HUE.bowel, 0.2, { key: "body" }),
          ],
          clamp(p.follows * 3),
        )
      : []),
    group({ key: "testicle" }, [
      dots([[...spot, 0.24]], HUE.testisEdge, { key: "edge", ...BEHIND }),
      dots([[...spot, 0.21]], HUE.testis, { key: "body" }),
    ]),
    ...pointed(
      "wallName",
      "belly wall",
      [-2.95, 2.1],
      "left",
      [-3.02, 2.18],
      to([230, 560]),
    ),
    ...pointed(
      "canalName",
      "the canal",
      [-2.95, 1.0],
      "left",
      [-3.02, 1.08],
      to([20, 150]),
    ),
    ...pointed(
      "ligamentName",
      "the groin's fold",
      [-7.45, -0.85],
      "left",
      [-6.75, -0.6],
      to([-300, 280]),
    ),
    ...pointed(
      "femoralName",
      "femoral hernias: here",
      [-2.95, 0.05],
      "left",
      [-3.02, 0.13],
      to([128, -70]),
    ),
    ...part(
      "testicleName",
      [
        word(
          "name",
          "testicle",
          [spot[0] + 0.34, spot[1] - 0.09],
          0.25,
          "left",
          p.down < 0.5 ? INK : HUE.said,
        ),
      ],
      1 - ramp(p.down, 0.02, 0.12) + ramp(p.down, 0.9, 1),
    ),
    ...part(
      "lifetime",
      [
        word(
          "name",
          "Of 100, how many have one repaired in their life",
          [0.3, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          LIFETIME.map((l) => ({
            ...l,
            hue: l.key === "men" ? HUE.men : HUE.women,
            said: `${l.n}`,
          })),
          [0.3, 1.65],
          0.05,
          1.0,
          100,
        ),
        ...small(
          "whom",
          [
            "Inguinal hernias, by the rates of 1976 to 1986 around Oxford,",
            "England: 30,675 repairs (Primatesta 1996).",
            "",
            "In women the canal is narrower. A cord from the womb runs",
            "through it, and helps to hold the wall (Cleveland Clinic).",
          ].filter((s) => s !== ""),
          [0.3, -0.05],
        ),
      ],
      1 - ramp(step, 1.05, 1.42),
    ),
    ...part(
      "stayedOpen",
      [
        word(
          "name",
          "Of 100, how many had a repair in about 5 years",
          [0.3, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          PASSAGE.map((l, i) => ({
            ...l,
            hue: i === 0 ? HUE.hernia : HUE.usual,
            said: `${l.n}`,
          })),
          [0.3, 1.65],
          0.05,
          1.0,
          100,
        ),
        ...small(
          "whom",
          [
            "337 adults whose groins were looked at from inside, in the",
            "Netherlands, during keyhole surgery for something else.",
            "In 12 of 100 a passage was still open (van Veen 2007).",
            "Most people with one had no repair in those years.",
          ],
          [0.3, -0.05],
        ),
      ],
      ramp(step, 1.4, 1.85),
    ),
    ...small(
      "note",
      [
        "A right groin, from the front, simplified. The canal is drawn over the muscle to show it.",
      ],
      [-7.45, -2.6],
    ),
    ...titles("Why the groin, and why mostly men", GROIN_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "hiatal" ---------------------------------------------------------------------------------------------

const CHEST: Place = { at: [-5.75, 0.15], k: 0.0036 };
/** How far up the join of gullet and stomach goes, in the figure's units. */
const UP = 215;
export const slidAt = (step: number): number => ramp(step, 0.1, 0.9);
const DOME: readonly (readonly Vec[])[] = [
  through(
    [
      [-330, 60],
      [-220, 105],
      [-120, 60],
      [-62, 5],
    ],
    8,
  ),
  through(
    [
      [92, 5],
      [150, 110],
      [310, 205],
      [500, 150],
      [640, -20],
      [700, -260],
    ],
    8,
  ),
];
function hiatal({ step }: HerniaBuild): Element[] {
  const to = toPlace(CHEST);
  const all = (l: readonly Vec[]): Vec[] => l.map(to);
  const s = slidAt(step);
  const up = UP * s;
  // The gullet is held at its top, and shortens.
  const gullet = GULLET.map(([x, y]): Vec => {
    const top = 660;
    const at = Math.min(y, top);
    return [x, lerp(62 + up, top, (at - 62) / (top - 62))];
  });
  const pouch: Vec[] = [
    [-34, -80],
    [-46, 10],
    [-46 - 62 * s, 10 + 0.4 * up],
    [-40 - 34 * s, 40 + 0.8 * up],
    [-34, 70 + up],
    [46, 70 + up],
    [58 + 40 * s, 40 + 0.8 * up],
    [70 + 66 * s, 10 + 0.4 * up],
    [74, 10],
    [84, -60],
  ];
  return [
    group({ key: "stomach" }, [
      soft([all(STOMACH)], HUE.bowel, { key: "body" }),
      path(P.smooth(all(STOMACH), true), {
        key: "stomachRim",
        fill: null,
        stroke: HUE.bowelEdge,
        width: 0.03,
      }),
      facets([all(gullet)], mix(HUE.bowel, "#ffffff", 0.25), { key: "gullet" }),
      rim("gulletRim", all(gullet), HUE.bowelEdge),
    ]),
    group({ key: "slid" }, [
      soft(
        [all(pouch)],
        s > 0.02 ? mix(HUE.bowel, HUE.hernia, 0.45 * s) : HUE.bowel,
        {
          key: "body",
        },
      ),
      lines(
        [
          all([
            [-36, 66 + up],
            [48, 66 + up],
          ]),
        ],
        0.13,
        { key: "ring", stroke: HUE.diaphragm },
      ),
    ]),
    group({ key: "diaphragm" }, [
      strokes(DOME.map(all), HUE.muscleEdge, 0.2, { key: "rim" }),
      strokes(DOME.map(all), HUE.diaphragm, 0.15, { key: "body" }),
    ]),
    ...pointed(
      "gulletName",
      "esophagus (food pipe)",
      [-4.4, 2.2],
      "left",
      [-4.47, 2.28],
      to([50, 540]),
    ),
    ...pointed(
      "ringName",
      "the ring at its end",
      [-4.4, 1.65],
      "left",
      [-4.47, 1.73],
      to([52, 72 + up]),
    ),
    ...pointed(
      "diaphragmName",
      "diaphragm",
      [-2.75, 0.75],
      "left",
      [-2.82, 0.83],
      to([480, 165]),
    ),
    word("stomachName", "stomach", to([330, -190]), 0.27, "center", INK),
    word("chestSide", "the chest", [-7.45, 1.4], 0.25, "left"),
    word("bellySide", "the belly", [-7.45, -0.6], 0.25, "left"),
    group({ key: "itsSigns" }, [
      word("name", "How it differs", [0.2, 2.55], 0.31, "left", HUE.push),
      ...small(
        "says",
        [
          "It is deep inside, so there is no bulge to see or feel.",
          "Most people with a small one notice nothing.",
          "When there are signs, they are mostly those of acid reflux:",
          "burning in the chest, worse lying down after a meal.",
          "Treatment is mostly for the reflux, and seldom an operation.",
        ],
        [0.2, 2.1],
      ),
      word("rareName", "A rarer kind", [0.2, 0.15], 0.31, "left", HUE.push),
      ...small(
        "rare",
        [
          "Part of the stomach goes up beside the esophagus. The ring",
          "stays where it was. It can be trapped and lose its blood, with",
          "chest pain, bloating or trouble swallowing: an emergency.",
        ],
        [0.2, -0.3],
      ),
      ...small("whence", ["From the Merck Manual and the NHS."], [0.2, -1.55]),
    ]),
    ...small(
      "note",
      [
        "From the front, simplified. The join is drawn as sliding once. In life it often goes up and down.",
      ],
      [-7.45, -2.6],
    ),
    ...titles(
      "A hiatal hernia is a different thing",
      step > 0.5
        ? "The top of the stomach has slid up through the gap where the esophagus passes the diaphragm."
        : "The esophagus goes through a gap in the diaphragm, the muscle under the lungs, to the stomach.",
    ),
    goNow(CHEST_PAIN),
  ];
}

// ----- "trapped" ----------------------------------------------------------------------------------------------

const TRAP: Place = { at: [-4.75, 0.2], k: 1 };
const TRAPPED = [
  {
    key: "slides",
    name: "It slides",
    says: ["Out with a cough or on standing, and back on lying down."],
  },
  {
    key: "stuck",
    name: "It is stuck (incarcerated)",
    says: [
      "The gap holds the loop, and it doesn't go back.",
      "The bowel can be blocked, so nothing gets through.",
    ],
  },
  {
    key: "swells",
    name: "It swells",
    says: [
      "Blood still comes in by the arteries, and can't leave by",
      "the veins, which are easier to press shut.",
    ],
  },
  {
    key: "starves",
    name: "Its blood is cut off (strangulated)",
    says: [
      "The trapped bowel starts to die. That can take as little",
      "as 6 hours (Merck Manual). It needs surgery at once.",
    ],
  },
] as const;
const TRAP_Y = [2.45, 1.5, 0.25, -1.0] as const;
function trapped({ step }: HerniaBuild): Element[] {
  const held = heldAt(step);
  const to = toPlace(TRAP);
  const at = Math.min(3, Math.round(step));
  return [
    ...drawnWall(TRAP, { weak: 1, out: 1, held }),
    ...pointed(
      "neckName",
      "the gap's edge",
      to([1.75, -1.75]),
      "left",
      to([1.68, -1.62]),
      to([0.42, -0.5]),
    ),
    word("arteryName", "blood in", to([-2.02, 0.2]), 0.25, "left", HUE.artery),
    word("veinName", "blood out", to([-2.02, -0.37]), 0.25, "left", HUE.vein),
    ...TRAPPED.map((s, i) =>
      group({ key: s.key }, [
        ...(i === at
          ? [
              bar(
                "mark",
                [
                  0.02,
                  TRAP_Y[i]! - 0.42 - (s.says.length - 1) * 0.35,
                  0.1,
                  TRAP_Y[i]! + 0.25,
                ],
                i === 0 ? HUE.usual : HUE.hernia,
                BEHIND,
              ),
            ]
          : []),
        word(
          "name",
          s.name,
          [0.3, TRAP_Y[i]!],
          0.3,
          "left",
          i === 0 ? HUE.usual : HUE.hernia,
        ),
        ...small("says", s.says, [0.3, TRAP_Y[i]! - 0.37]),
      ]),
    ),
    ...small(
      "note",
      [
        `In Sweden ${Math.round(EMERGENCY[0].n)} of 100 repairs of inguinal hernias were emergencies, compared with ${Math.round(EMERGENCY[1].n)} of 100 of femoral ones (142,289 repairs,`,
        "1992 to 2006; Dahlstrand 2009). The femoral kind is less common, and trapped far more often.",
      ],
      [-7.45, -2.42],
    ),
    ...titles(
      "When it becomes an emergency",
      "A hernia that slides is seldom a danger. One that is trapped can be, within hours.",
    ),
    goNow(),
  ];
}

// ----- "help" ----------------------------------------------------------------------------------------------------

const TIERS = [
  {
    key: "cantWait",
    name: "1  To an emergency room, now",
    hue: HUE.now,
    says: [
      "Very bad belly pain, or sudden or severe pain at the bulge",
      "Vomiting or feeling sick to your stomach, or not being able to pass gas or have a bowel movement",
      "A bulge that is suddenly larger, changes color, or no longer goes back as it used to",
      "Fever, shivering or sudden confusion, with a hernia",
    ],
  },
  {
    key: "urgent",
    name: "2  Medical help the same day",
    hue: HUE.soon,
    says: [
      "Any other pain in or around the hernia, a bloated belly, or constipation",
    ],
  },
  {
    key: "doctor",
    name: "3  See a doctor",
    hue: HUE.see,
    says: [
      "A new lump or bulge, even one that doesn't hurt. Other things can look the same.",
    ],
  },
] as const;
const TIER_Y = [
  [0.45, 2.85],
  [-0.84, 0.32],
  [-2.13, -0.97],
] as const;
function help({ step }: HerniaBuild): Element[] {
  return [
    ...TIERS.map((t, i) => {
      const [y0, y1] = TIER_Y[i]!;
      const on = clamp(1 - Math.abs(step - i));
      return group({ key: t.key }, [
        ...paper(
          [-7.45, y0, 7.45, y1],
          mix(HUE.cardRim, t.hue, on),
          lerp(0.03, 0.08, on),
        ),
        bar("stripe", [-7.45, y0, -7.2, y1], t.hue, BEHIND),
        word("name", t.name, [-6.95, y1 - 0.45], 0.33, "left", t.hue),
        ...t.says.map((s, j) =>
          word(`says${j}`, s, [-6.55, y1 - 0.9 - j * 0.41], 0.28, "left", INK),
        ),
      ]);
    }),
    group({ key: "babies" }, [
      ...small(
        "says",
        [
          "In a baby, a bulge in the groin is a different matter and needs a doctor soon: in 12 of 100 it was trapped before surgery (1,065",
          "children under 2; Zamakhshary 2008). One at the navel mostly closes by itself. The levels join the NHS's and NIDDK's lists.",
        ],
        [-7.45, -2.5],
      ),
    ]),
    ...titles(
      "When to get help for a hernia",
      "The most urgent first. Someone else should drive.",
    ),
    goNow(),
  ];
}

// ----- "wait" -----------------------------------------------------------------------------------------------------

const WAIT_SAID = [
  "In men with few or no symptoms, a trial compared watching the hernia with repairing it.",
  "Most of the men who were watched had it repaired in the end, mostly because it began to hurt.",
] as const;
function wait({ step }: HerniaBuild): Element[] {
  return [
    ...part(
      "twoYears",
      [
        word(
          "name",
          "Of 100 men, how many had pain that limited what they did, after 2 years",
          [-7.45, 2.6],
          0.29,
          "left",
        ),
        ...barRows(
          PAINED.map((b, i) => ({
            ...b,
            hue: i === 0 ? HUE.men : HUE.usual,
            said: b.n.toFixed(1),
          })),
          [-7.45, 1.7],
          0.065,
          1.0,
          100,
        ),
        ...small(
          "whom",
          [
            "720 men with an inguinal hernia, 5 centers in North America (Fitzgibbons 2006).",
            "The difference could be chance.",
          ],
          [-7.45, 0.1],
        ),
        word(
          "trappedName",
          "How many were trapped while watched",
          [-7.45, -0.85],
          0.29,
          "left",
        ),
        ...small(
          "trappedSays",
          [
            "1 of 364 men within 2 years. That is rare, and why watching was judged safe for men like these.",
            "In a Dutch trial, 10 of 255 men aged 50 and older, within about 12 years (van den Dop 2023).",
          ],
          [-7.45, -1.25],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "later",
      [
        word(
          "name",
          "Of 100 men who were watched, how many had it repaired later",
          [-7.45, 2.6],
          0.29,
          "left",
        ),
        ...barRows(
          LATER.map((b) => ({ ...b, hue: HUE.men, said: `${b.n}` })),
          [-7.45, 1.7],
          0.065,
          1.0,
          100,
        ),
        ...small(
          "whom",
          [
            "Fitzgibbons 2006 and 2013; van den Dop 2023.",
            "In the Dutch trial 200 of the men were asked: 38 of 100 who were watched regretted it, compared with 18 of 100 after a repair.",
          ],
          [-7.45, -0.85],
        ),
      ],
      turn(step, 1),
    ),
    ...small(
      "note",
      [
        "These trials say nothing of women, or of femoral hernias. Those are trapped far more often, and surgeons repair them soon.",
        "Whether and when to repair one is up to the person and their surgeon.",
      ],
      [-7.45, -2.42],
    ),
    ...titles("Watch it, or repair it?", WAIT_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "repair" ---------------------------------------------------------------------------------------------------

const MENDED: Place = { at: [-4.75, 0.2], k: 1 };
const REPAIR_SAID = [
  "An operation puts back what came out, and closes or covers the weak spot. Nothing else mends it for good.",
  "Open surgery: one longer cut over the hernia, and mostly a sheet of mesh over the weak spot from outside.",
  "Keyhole surgery: a few small cuts, a camera and long tools, and the mesh behind the weak spot, from inside.",
] as const;
/** The repair at `step`: how far out the hernia is, and which mesh is in. */
export const mendAt = (
  step: number,
): { out: number; open: number; keyhole: number } => ({
  out: 1 - ramp(step, 0.05, 0.6),
  open: ramp(step, 0.55, 0.95) * (1 - ramp(step, 1.05, 1.4)),
  keyhole: ramp(step, 1.5, 1.9),
});
const meshAt = (x: number, tall: number): Vec[] =>
  Array.from({ length: 29 }, (_, i): Vec => [
    x + (i % 2 === 0 ? -0.035 : 0.035),
    lerp(tall, -tall, i / 28),
  ]);
const OPERATIONS = [
  {
    key: "openWay",
    name: "Open",
    says: [
      "One cut in the groin, or over the hernia.",
      "Asleep, or awake with the place numbed.",
    ],
  },
  {
    key: "keyholeWay",
    name: "Laparoscopic (keyhole)",
    says: [
      "A few small cuts, near the navel and below it.",
      "Mostly asleep. Often less pain in the first days.",
    ],
  },
  {
    key: "either",
    name: "After either",
    says: [
      "Most people go home the same day. The NHS says",
      "4 to 6 weeks to recover, and it can take longer.",
      "Sometimes stitches are used with no mesh.",
    ],
  },
] as const;
const WAY_Y = [2.45, 1.1, -0.25] as const;
function repair({ step }: HerniaBuild): Element[] {
  const m = mendAt(step);
  const to = toPlace(MENDED);
  const all = (l: readonly Vec[]): Vec[] => l.map(to);
  return [
    ...drawnWall(MENDED, { weak: 1, out: m.out }),
    ...layerNames(MENDED),
    ...part(
      "openMesh",
      [
        lines([all(meshAt(0.64, 1.15))], 0.06, {
          key: "body",
          stroke: HUE.mesh,
        }),
        lines(
          [
            all([
              [LAYER.skin - 0.55, 0.5],
              [LAYER.out + 0.04, 0.5],
            ]),
          ],
          0.05,
          { key: "cut", stroke: HUE.thread },
        ),
        word("name", "mesh", to([1.75, -1.0]), 0.27, "left", HUE.mesh),
        lines([[to([1.68, -0.92]), to([0.7, -0.92])]], 0.02, {
          key: "nameLead",
          stroke: "#64727e",
        }),
        word("cutName", "the cut", to([1.75, 0.42]), 0.25, "left"),
      ],
      m.open,
    ),
    ...part(
      "keyholeMesh",
      [
        lines([all(meshAt(-0.05, 1.15))], 0.06, {
          key: "body",
          stroke: HUE.mesh,
        }),
        lines(
          [
            all([
              [2.15, 1.95],
              [-0.55, 0.78],
            ]),
          ],
          0.11,
          { key: "tool", stroke: HUE.tool },
        ),
        word("name", "mesh", to([1.75, -1.0]), 0.27, "left", HUE.mesh),
        lines([[to([1.68, -0.92]), to([0.02, -0.92])]], 0.02, {
          key: "nameLead",
          stroke: "#64727e",
        }),
        word("toolName", "a long tool", to([1.75, 1.3]), 0.25, "left"),
      ],
      m.keyhole,
    ),
    ...OPERATIONS.map((o, i) =>
      group({ key: o.key }, [
        word("name", o.name, [0.7, WAY_Y[i]!], 0.31, "left", HUE.mesh),
        ...small(
          "says",
          o.says,
          [0.7, WAY_Y[i]! - 0.4],
          "left",
          HUE.said,
          0.26,
        ),
      ]),
    ),
    ...small(
      "note",
      [
        "What can go wrong: infection, bleeding or fluid under the wound, numbness, pain that lasts, the hernia coming back and, rarely,",
        "harm to the bowel, the bladder or a vessel (NHS). Which operation suits whom is up to the person and their surgeon.",
      ],
      [-7.45, -2.42],
    ),
    ...titles("How a hernia is repaired", REPAIR_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "results" ------------------------------------------------------------------------------------------------------

const RESULTS_SAID = [
  "Of 1,000 groin repairs with mesh, how many more or fewer had each than with stitches alone",
  "Of 100 men, how many had each, after open and after keyhole surgery, both with mesh",
  "Of 100 repairs, how many came back, with mesh and with stitches alone",
] as const;
const AXIS = 0.1;
const PER_ONE = 0.075;
function results({ step }: HerniaBuild): Element[] {
  const pair = (
    key: string,
    name: string,
    y: number,
    two: readonly { key: string; name: string; n: number; hue: string }[],
    digits: number,
  ): Element[] => [
    word(`${key}Name`, name, [-7.45, y + 0.42], 0.27, "left"),
    ...two.flatMap((g, j) => {
      const at = y - j * 0.45;
      return [
        word(`${key}${g.key}Name`, g.name, [-5.85, at - 0.1], 0.25, "right"),
        bar(
          `${key}${g.key}`,
          [-5.7, at - 0.18, -5.7 + g.n * 0.1, at + 0.16],
          g.hue,
        ),
        word(
          `${key}${g.key}N`,
          g.n.toFixed(digits),
          [-5.58 + g.n * 0.1, at - 0.1],
          0.27,
          "left",
          g.hue,
        ),
      ];
    }),
  ];
  return [
    ...part(
      "meshFor",
      [
        word(
          "fewer",
          "fewer with mesh",
          [AXIS - 0.2, 2.6],
          0.29,
          "right",
          HUE.usual,
        ),
        word(
          "more",
          "more with mesh",
          [AXIS + 0.2, 2.6],
          0.29,
          "left",
          HUE.hernia,
        ),
        lines(
          [
            [
              [AXIS, 2.4],
              [AXIS, -0.85],
            ],
          ],
          0.03,
          { key: "axis", stroke: HUE.said },
        ),
        ...MESH.flatMap((r, i) => {
          const y = 1.95 - i * 0.78;
          const n = perThousand(r.one);
          const d = r.more ? 1 : -1;
          const hue = r.more ? HUE.hernia : HUE.usual;
          const [x0, x1] = [AXIS, AXIS + d * n * PER_ONE].toSorted(
            (a, b) => a - b,
          ) as [number, number];
          return [
            bar(r.key, [x0, y - 0.2, x1, y + 0.2], hue),
            word(
              `${r.key}N`,
              `${n}`,
              [AXIS + d * (n * PER_ONE + 0.14), y - 0.1],
              0.29,
              r.more ? "left" : "right",
              hue,
            ),
            word(
              `${r.key}Name`,
              r.name,
              [AXIS - d * 0.2, y - 0.1],
              0.27,
              r.more ? "right" : "left",
            ),
          ];
        }),
        ...small(
          "whom",
          [
            "From 25 trials of 6,293 adults, nearly all with inguinal hernias (Lockhart 2018, a Cochrane review). It judged the first and third",
            "bars probable, the second well shown, and the last unsure. Lasting pain was measured in too many ways to compare.",
          ],
          [-7.45, -1.4],
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "ways",
      [
        ...WAYS.flatMap((r, i) =>
          pair(
            r.key,
            r.name,
            2.2 - i * 1.5,
            [
              { key: "Open", name: "open", n: r.open, hue: HUE.men },
              { key: "Keyhole", name: "keyhole", n: r.keyhole, hue: HUE.usual },
            ],
            1,
          ),
        ),
        ...small(
          "painSo",
          [
            "1,370 men in Sweden (Eklund 2010). Most pain was mild.",
            "The gap in moderate or severe pain could be chance.",
            "Surgeons' guidelines of 2018 put pain that troubles daily life,",
            "for 3 months or more, at 10 to 12 of 100. It lessens with time.",
          ],
          [0.35, 2.3],
        ),
        ...small(
          "backSo",
          [
            "1,696 US veterans (Neumayer 2004), another trial than the",
            "one above. A surgeon needs about 100 keyhole repairs to do",
            "as well as with open ones (guidelines of 2018).",
          ],
          [0.35, -0.55],
        ),
      ],
      turn(step, 1),
    ),
    ...part(
      "returns",
      [
        ...RETURNS.flatMap((r, i) =>
          pair(
            r.key,
            r.name,
            2.0 - i * 1.6,
            [
              { key: "Mesh", name: "mesh", n: r.mesh, hue: HUE.mesh },
              {
                key: "Stitches",
                name: "stitches",
                n: r.stitches,
                hue: HUE.hernia,
              },
            ],
            0,
          ),
        ),
        ...small(
          "navelSo",
          [
            "300 adults with one 1 to 4 cm wide, in the Netherlands,",
            "Germany and Italy (Kaufmann 2018).",
          ],
          [0.75, 2.05],
        ),
        ...small(
          "scarSo",
          [
            "154 people with a first one at a cut down the middle,",
            "less than 6 cm wide (Luijendijk 2000). These come back",
            "more than the others do, whichever way they are closed.",
          ],
          [0.75, 0.45],
        ),
      ],
      turn(step, 2),
    ),
    ...small(
      "note",
      ["These are groups of people, and no one's own chance."],
      [-7.45, -2.6],
    ),
    ...titles("What repairs do", RESULTS_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<HerniaView, (b: HerniaBuild) => readonly Element[]>
> = { bulge, where, groin, hiatal, trapped, help, wait, repair, results };
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<HerniaView, readonly string[]>> = {
  bulge: ["wall", "bowel", "pressure"],
  where: ["trunk"],
  groin: ["groinWall", "testicle", "lifetime", "stayedOpen"],
  hiatal: ["stomach", "slid"],
  trapped: ["wall", "bowel"],
  help: TIERS.map((t) => t.key),
  wait: ["twoYears", "later"],
  repair: ["wall", "bowel"],
  results: ["meshFor", "ways", "returns"],
};
const INKED = [
  "body",
  "paper",
  "loop",
  "muscle",
  "nowBar",
  ...PRESSURE.map((b) => b.key),
  ...LIFETIME.map((b) => b.key),
  ...PASSAGE.map((b) => b.key),
  ...PAINED.map((b) => b.key),
  ...LATER.map((b) => b.key),
  ...MESH.map((b) => b.key),
  ...WAYS.flatMap((b) => [`${b.key}Open`, `${b.key}Keyhole`]),
  ...RETURNS.flatMap((b) => [`${b.key}Mesh`, `${b.key}Stitches`]),
];
export const drawHernia = (b: HerniaBuild): Element[] => [
  group(
    { key: "herniaDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const HERNIA_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function herniaAnchors(b: HerniaBuild): Record<string, Vec> {
  const inWall = toPlace(BULGE);
  const inTrunk = toPlace(TRUNK);
  const inGroin = toPlace(GROIN);
  const inChest = toPlace(CHEST);
  const out =
    b.shows === "bulge"
      ? coughAt(b.step).out
      : b.shows === "repair"
        ? mendAt(b.step).out
        : 1;
  const wall: Record<string, Vec> = {
    wall: inWall([0.28, 1.5]),
    bowel: inWall([lerp(-0.52, 1.42, out), 0]),
    lining: inWall([LAYER.lining, 1.2]),
  };
  const all: Readonly<Record<HerniaView, Record<string, Vec>>> = {
    bulge: {
      ...wall,
      push: inWall([-2.4, 0]),
      weakSpot: inWall([0.42, -0.5]),
      pressure: [0.4, 1.85],
    },
    where: {
      trunk: inTrunk([-330, 100]),
      ...Object.fromEntries(
        PLACES.map((p): [string, Vec] => [
          p.key,
          inTrunk(p.spots.at(-1)! as Vec),
        ]),
      ),
      upInside: inTrunk([40, 765]),
    },
    groin: {
      groinWall: inGroin([-300, 560]),
      canal: inGroin([20, 120]),
      testicle: inGroin(alongWay(lerp(0.02, 1, passageAt(b.step).down))),
      follows: inGroin(alongWay(0.4)),
      lifetime: [0.4, 1.65],
      stayedOpen: [0.4, 1.65],
    },
    hiatal: {
      stomach: inChest([330, -100]),
      slid: inChest([14, 30 + 0.5 * UP * slidAt(b.step)]),
      diaphragm: inChest([310, 205]),
      itsSigns: [0.2, 2.6],
    },
    trapped: {
      ...wall,
      ...Object.fromEntries(
        TRAPPED.map((s, i): [string, Vec] => [s.key, [0.3, TRAP_Y[i]! + 0.1]]),
      ),
    },
    help: {
      ...Object.fromEntries(
        TIERS.map((t, i): [string, Vec] => [
          t.key,
          [-7.3, TIER_Y[i]![1] - 0.4],
        ]),
      ),
      babies: [-7.45, -2.4],
    },
    wait: { twoYears: [-7.35, 1.7], later: [-7.35, 1.7] },
    repair: {
      ...wall,
      openMesh: inWall([0.64, -0.6]),
      keyholeMesh: inWall([-0.05, -0.6]),
      ...Object.fromEntries(
        OPERATIONS.map((o, i): [string, Vec] => [
          o.key,
          [0.7, WAY_Y[i]! + 0.1],
        ]),
      ),
    },
    results: {
      meshFor: [AXIS - 0.5, 1.95],
      ways: [-5.6, 2.2],
      returns: [-5.6, 2.0],
    },
  };
  const here = drawnKeys(drawHernia({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: HerniaView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  wall: `${IN("bulge")}, the default`,
  bowel: `${IN("bulge")}, the default`,
  lining: `${IN("bulge")}, the default`,
  push: `${IN("bulge")} at step 1`,
  weakSpot: `${IN("bulge")} from step 2`,
  pressure: `${IN("bulge")}, the default`,
  trunk: IN("where"),
  scar: IN("where"),
  navel: IN("where"),
  inguinal: IN("where"),
  femoral: IN("where"),
  upInside: `${IN("where")} at step 1`,
  groinWall: IN("groin"),
  canal: IN("groin"),
  testicle: IN("groin"),
  follows: `${IN("groin")} at step 2`,
  lifetime: `${IN("groin")} at step 0`,
  stayedOpen: `${IN("groin")} at step 2`,
  stomach: IN("hiatal"),
  slid: IN("hiatal"),
  diaphragm: IN("hiatal"),
  itsSigns: IN("hiatal"),
  slides: IN("trapped"),
  stuck: IN("trapped"),
  swells: IN("trapped"),
  starves: IN("trapped"),
  cantWait: IN("help"),
  urgent: IN("help"),
  doctor: IN("help"),
  babies: IN("help"),
  twoYears: `${IN("wait")} at step 0`,
  later: `${IN("wait")} at step 1`,
  openWay: IN("repair"),
  keyholeWay: IN("repair"),
  either: IN("repair"),
  openMesh: `${IN("repair")} at step 1`,
  keyholeMesh: `${IN("repair")} at step 2`,
  meshFor: `${IN("results")} at step 0`,
  ways: `${IN("results")} at step 1`,
  returns: `${IN("results")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "bulge" a cough against a whole wall, and against one with a weak spot; "where" the places hernias form; "groin" why there, and why mostly in men; "hiatal" the stomach through the diaphragm, a different thing; "trapped" how one is stuck and loses its blood; "help" when to get help, the most urgent first; "wait" watching one compared with repairing it; "repair" the operations; "results" what mesh, open and keyhole surgery did. */
  shows: z.enum(HERNIA_VIEWS).default("bulge"),
  /** "bulge": 0 at rest, 1 a cough, the wall whole, 2 a weak spot, 3 a cough, and the bulge, 4 it slides back. "where": 0 the belly's wall, 1 the diaphragm too. "groin": 0 before birth, 1 the way closed, 2 left open. "hiatal": 0 usual, 1 slid up. "trapped": 0 it slides, 1 stuck, 2 swollen, 3 its blood cut off. "help": 0 an emergency, 1 the same day, 2 a doctor. "wait": 0 after 2 years, 1 later. "repair": 0 the hernia, 1 open, 2 keyhole. "results": 0 mesh, 1 open and keyhole, 2 how often it comes back. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): HerniaBuild {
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

export const Hernia = component({
  describe:
    "What a hernia is: what pushes through a weak spot in the belly's wall, where and why, the hiatal kind, how one is trapped, when to get help, and what waiting and repairs did in trials.",
  props,
  presets: "asset",
  render: (p: Props) => drawHernia(buildOf(p)),
  anchors: (p: Props) => herniaAnchors(buildOf(p)),
  bounds: () => HERNIA_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawHernia(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
