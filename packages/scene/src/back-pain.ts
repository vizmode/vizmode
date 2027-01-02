/**
 * Back pain and sciatica (notebooks/assets.md, "Back pain and
 * sciatica"): a low back that bends and is loaded; how back pain goes,
 * and how seldom one cause is found; a disc that herniates and shrinks
 * again; the way a pinched root is felt down the leg; what scans show in
 * people with no pain; what helps, each gain beside its harm; and when to
 * get help.
 *
 * "shows" picks the picture, and "step" goes through it.
 *
 * `backAt` is the one account of the low back: how far it bends and what
 * it carries give each vertebra's turn, each disc's wedge, the gaps the
 * nerves leave by and the pressure inside a disc.
 */

import {
  ARCH,
  CANAL,
  CENTER,
  DISC_23,
  DISC_34,
  DISC_45,
  DISC_5S,
  FIBULAR,
  FOOT,
  GONE_FAR,
  GONE_NEAR,
  HIP,
  L2,
  L3,
  L4,
  L5,
  NEXT_FAR,
  NEXT_NEAR,
  OUTER_SHIN,
  PUSHED,
  RING,
  ROOT_FAR,
  ROOT_NEAR,
  SACRUM,
  SCIATIC,
  SHIN,
  TAIL,
  TAILBONE,
  THIGH,
  TIBIAL,
} from "./back-shapes.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets, ramp, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const BACK_VIEWS = [
  "bend",
  "course",
  "disc",
  "leg",
  "scan",
  "helps",
  "help",
] as const;
export type BackView = (typeof BACK_VIEWS)[number];
export const LAST: Readonly<Record<BackView, number>> = {
  bend: 4,
  course: 1,
  disc: 3,
  leg: 1,
  scan: 1,
  helps: 2,
  help: 2,
};
export interface BackBuild {
  readonly shows: BackView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What is measured --------------------------------------------------------------------------

/** The pressure inside a disc, in megapascals, in one man of 45 (Wilke 1999). Leaning back was not in what could be read. */
export const PRESSURE = [
  { key: "lying", name: "lying down", n: 0.1 },
  { key: "standing", name: "standing", n: 0.5 },
  { key: "bentOver", name: "bent forward", n: 1.1 },
  { key: "lifting", name: "lifting 44 pounds, bent", n: 2.3 },
] as const;
/** How a gap a nerve leaves by changes, of what it is upright (Inufusa 1996). */
export const GAPS = { forward: 1.12, back: 0.85 } as const;
/** How far one joint of the low back bends in all, in degrees (Pearcy 1984); how it is shared is judged, but for more forward than back. */
export const JOINT = { forward: 10, back: -4 } as const;
/** Of 100 people who see a doctor about a low back, by what is found (Bardin 2017). */
export const FOUND = [
  { key: "noOne", n: 92 },
  { key: "aNerve", n: 7 },
  { key: "serious", n: 1 },
] as const;
/** How bad the pain was, of 100, at the start and after 6, 26 and 52 weeks (Wallwork 2024). */
export const COURSE = {
  weeks: [0, 6, 26, 52],
  fresh: [56, 26, 22, 21],
  lasting: [56, 48, 43, 40],
} as const;
/** Of 100 who had recovered, how many had it again within a year (da Silva 2019). */
export const AGAIN = [
  { key: "anyAgain", name: "any episode again", n: 69 },
  { key: "limiting", name: "one that limited what they did", n: 40 },
] as const;
/** Of 100 herniated discs, how many got smaller by themselves, by kind (Chiu 2015). */
export const SHRANK = [
  { key: "bulging", name: "only a bulge", n: 13 },
  { key: "pushedOut", name: "pushed out, wide at its base", n: 41 },
  { key: "throughIt", name: "squeezed through the ring", n: 70 },
  { key: "brokenOff", name: "a piece broken off", n: 96 },
] as const;
/** Of 100 people with no back pain, how many have each on a scan, at 20 and at 80 (Brinjikji 2015). */
export const SCANNED = [
  { key: "worn", name: "a worn disc", at20: 37, at80: 96 },
  { key: "bulge", name: "a bulging disc", at20: 30, at80: 84 },
  { key: "herniated", name: "a disc pushed out", at20: 29, at80: 43 },
  { key: "fissure", name: "a tear in the ring", at20: 19, at80: 29 },
] as const;
/**
 * How many points of 100 less pain than in the group compared, and how
 * many more of 100 people had a side effect, where the trials give it.
 */
export const HELPS = [
  {
    key: "exercise",
    name: "Exercise",
    who: "long-lasting pain, compared with none or usual care (Hayden 2021)",
    gain: 15.2,
    harm: 17,
    said: "none more serious, in trials for many illnesses (Niemeijer 2020)",
  },
  {
    key: "antiInflammatory",
    name: "Anti-inflammatory painkillers",
    who: "new pain, compared with a placebo (van der Gaag 2020)",
    gain: 7.3,
    harm: undefined,
    said: "stomach and gut trouble 2½ times as often (Machado 2017)",
  },
  {
    key: "acetaminophen",
    name: "Acetaminophen",
    who: "new pain, compared with a placebo (Williams 2014)",
    gain: 0,
    harm: 0,
    said: "none more. Better in 17 days, and in 16 with a placebo",
  },
  {
    key: "opioids",
    name: "Opioids",
    who: "new back or neck pain, compared with a placebo (Jones 2023)",
    gain: -5.3,
    harm: 5,
    said: "they can be addictive. The 5 and the 5 could be chance",
  },
  {
    key: "injection",
    name: "A steroid injection by the nerve",
    who: "sciatica, up to 3 months, compared with a placebo (Oliveira 2020)",
    gain: 4.9,
    harm: undefined,
    said: "not well counted in the trials",
  },
] as const;
/** How many points of 100 less leg pain with surgery than without, by when (Liu 2023). */
export const SURGERY = [
  { key: "atOnce", name: "up to 6 weeks", n: 12.1 },
  { key: "soonAfter", name: "6 weeks to 3 months", n: 11.7 },
  { key: "midway", name: "3 to 12 months", n: 6.5 },
  { key: "aYear", name: "at a year", n: 2.3 },
] as const;

// ----- The low back -----------------------------------------------------------------------------------

/** How far it bends, −1 fully back to 1 fully forward, what it carries, 0 to 1, and the pressure in a disc, if it is known. */
export interface Back {
  readonly bend: number;
  readonly load: number;
  readonly lies: number;
  readonly pressure: number | undefined;
}
export function backAt(step: number): Back {
  const forward = ramp(step, 0.1, 0.9) * (1 - ramp(step, 2.1, 2.5));
  const back = ramp(step, 2.5, 2.95) * (1 - ramp(step, 3.1, 3.5));
  const load = ramp(step, 1.1, 1.9) * (1 - ramp(step, 2.05, 2.3));
  const lies = ramp(step, 3.5, 3.95);
  const [lying, standing, bent, lifting] = PRESSURE.map((p) => p.n);
  const pressure =
    back > 0.02
      ? undefined
      : lerp(
          lerp(lerp(standing!, bent!, forward), lifting!, load),
          lying!,
          lies,
        );
  return { bend: forward - back, load, lies, pressure };
}
/** The turn of one joint, in degrees. */
export const turnAt = (bend: number): number =>
  bend >= 0 ? JOINT.forward * bend : -JOINT.back * bend;
/** How large the gaps are, of what they are upright. */
export const gapAt = (bend: number): number =>
  bend >= 0 ? lerp(1, GAPS.forward, bend) : lerp(1, GAPS.back, -bend);

interface Joint {
  readonly disc: readonly Vec[];
  /** Its middle, how it tilts in degrees and half its thickness. */
  readonly at: Vec;
  readonly tilt: number;
  readonly half: number;
  /** Where the nerve leaves, and where the joint at the back is. */
  readonly gap: Vec;
  readonly facet: Vec;
}
/** The joints, the lowest first. */
const JOINTS: readonly Joint[] = [
  {
    disc: DISC_5S,
    at: [-25, -405],
    tilt: 27.3,
    half: 40,
    gap: [118, -256],
    facet: [196, -262],
  },
  {
    disc: DISC_45,
    at: [-117, -148],
    tilt: 22.1,
    half: 33,
    gap: [46, -68],
    facet: [170, -50],
  },
  {
    disc: DISC_34,
    at: [-168, 79],
    tilt: 13.1,
    half: 36,
    gap: [-8, 156],
    facet: [142, 110],
  },
  {
    disc: DISC_23,
    at: [-209, 346],
    tilt: 3.5,
    half: 34,
    gap: [-30, 384],
    facet: [120, 318],
  },
];
const BONES = [L5, L4, L3, L2] as const;
const turned = ([x, y]: Vec, [cx, cy]: Vec, degrees: number): Vec => {
  const a = (degrees * TAU) / 360;
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c];
};
/** Where a point above the first `n` joints goes when each turns by `degrees`. */
export const carried = (p: Vec, n: number, degrees: number): Vec => {
  let at = p;
  for (let i = n - 1; i >= 0; i--) {
    at = turned(at, JOINTS[i]!.at, degrees);
  }
  return at;
};
/** A point of a disc: as much turned as it is near the bone above. */
const inDisc = (p: Vec, i: number, degrees: number): Vec => {
  const j = JOINTS[i]!;
  const a = (j.tilt * TAU) / 360;
  const up = -(p[0] - j.at[0]) * libm.sin(a) + (p[1] - j.at[1]) * libm.cos(a);
  const share = clamp(up / (2 * j.half) + 0.5);
  return carried(turned(p, j.at, degrees * share), i, degrees);
};
/** How thick a disc is at its front and its back, of what each is upright. */
export function wedgeOf(
  i: number,
  bend: number,
): { front: number; back: number } {
  const j = JOINTS[i]!;
  const thick = (x: number, degrees: number): number => {
    const a = (j.tilt * TAU) / 360;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const at = (up: number): Vec =>
      inDisc([j.at[0] + x * c - up * s, j.at[1] + x * s + up * c], i, degrees);
    const [p, q] = [at(j.half), at(-j.half)];
    return Math.hypot(p[0] - q[0], p[1] - q[1]);
  };
  const turn = turnAt(bend);
  return {
    front: thick(-120, turn) / thick(-120, 0),
    back: thick(120, turn) / thick(120, 0),
  };
}

// ----- A disc that herniates ------------------------------------------------------------------------------

export interface Herniated {
  /** How far the center is pushed out, 0 to 1. */
  readonly out: number;
  /** How sore the root is. */
  readonly sore: number;
}
export const herniatedAt = (step: number): Herniated => ({
  out:
    0.84 * ramp(step, 0.1, 0.9) +
    0.16 * ramp(step, 1.1, 1.6) -
    0.5 * ramp(step, 2.1, 2.9),
  sore: ramp(step, 1.4, 1.9) * (1 - ramp(step, 2.15, 2.6)),
});

// ----- Colors and words -------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  track: "#d7dce2",
  bone: "#ecd9a8",
  boneEdge: "#8d7a4e",
  disc: "#a9cfe0",
  discEdge: "#54829a",
  center: "#e0a63c",
  centerEdge: "#9a6d1c",
  hard: "#d1483f",
  gap: "#f2cf3e",
  nerve: "#e8c22e",
  nerveEdge: "#8f7412",
  sore: "#d1483f",
  muscle: "#c9655c",
  canal: "#cfe8ea",
  skin: "#e6c3a6",
  skinEdge: "#b98a68",
  person: "#7f8ea2",
  box: "#9a7b4c",
  usual: "#1c8f86",
  nerveFound: "#b8701d",
  serious: "#c22f45",
  lasting: "#8a63b8",
  rootFive: "#2f73c4",
  rootOne: "#8a63b8",
  less: "#1c8f86",
  more: "#d1483f",
  young: "#2f73c4",
  old: "#8a63b8",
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
  "Numb between the legs, trouble with urine or stool, or weak in both legs? Go to an emergency room now.";
const goNow = (): Element =>
  word("goNow", FIRST, [-7.45, -3.31], 0.29, "left", HUE.plea);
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

const curve = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(P.polyline(line), {
    key,
    fill: null,
    stroke,
    width,
    cap: "round",
    join: "round",
    ...extra,
  });
const oval = ([x, y]: Vec, rx: number, ry: number, tilt = 0): Vec[] =>
  Array.from({ length: 28 }, (_, i): Vec => {
    const a = (i / 28) * TAU;
    return turned([x + rx * libm.cos(a), y + ry * libm.sin(a)], [x, y], tilt);
  });

// ----- "bend" --------------------------------------------------------------------------------------------

const SPINE = { at: [-4.45, 0.12] as Vec, k: 0.0041 };
const onSpine = ([x, y]: Vec): Vec => [
  SPINE.at[0] + x * SPINE.k,
  SPINE.at[1] + y * SPINE.k,
];
const BEND_SAID = [
  "Vertebrae with discs between them, two joints behind each disc, and gaps on each side for the nerves.",
  "Bending forward, each disc thins in front and widens behind, and the gaps for the nerves open.",
  "Of these, lifting with the back bent loads a disc most. Changing position often helps to feed the discs.",
  "Leaning back, the discs widen in front and the gaps narrow, which can hurt where they were narrow already.",
  "Lying down takes most of the load away. Too long of it, though, weakens the muscles that hold the back.",
] as const;
/** A small person, from the side, as the back is. */
function person(b: Back): Element[] {
  const at = ([x, y]: Vec): Vec => [-6.6 + x, -1.05 + y];
  const lean = (4 * turnAt(b.bend) * TAU) / 360;
  const lying = b.lies > 0.5;
  const plain = lying ? ramp(b.lies, 0.5, 0.9) : 1 - ramp(b.lies, 0.1, 0.5);
  const limb = (key: string, line: readonly Vec[], width: number): Element =>
    curve(key, line.map(at), HUE.person, width);
  const from: Vec = [0, 0];
  const up = (d: number, off = 0): Vec => [
    from[0] - d * libm.sin(lean) + off * libm.cos(lean),
    from[1] + d * libm.cos(lean) + off * libm.sin(lean),
  ];
  const hand: Vec = [
    up(0.72)[0] - 0.08 - 0.12 * Math.max(0, b.bend),
    up(0.72)[1] - 0.62,
  ];
  return [
    group(
      { key: "person", opacity: plain },
      lying
        ? [
            limb(
              "trunk",
              [
                [-0.45, -0.85],
                [-0.08, -0.85],
              ],
              0.22,
            ),
            limb(
              "legs",
              [
                [-0.08, -0.87],
                [0.95, -0.9],
              ],
              0.15,
            ),
            dots([[...at([-0.75, -0.8]), 0.15]], HUE.person, { key: "body" }),
            limb(
              "ground",
              [
                [-1, -1.02],
                [1.05, -1.02],
              ],
              0.03,
            ),
          ]
        : [
            limb(
              "legs",
              [
                [0, 0],
                [0.02, -0.5],
                [0, -1],
              ],
              0.15,
            ),
            limb("trunk", [from, up(0.4, 0.02), up(0.78)], 0.22),
            limb("arm", [up(0.72), hand], 0.1),
            dots([[...at(up(1.08)), 0.15]], HUE.person, { key: "body" }),
            ...(b.load > 0.05
              ? [
                  facets(
                    [
                      box(
                        hand[0] - 0.16,
                        hand[1] - 0.24,
                        hand[0] + 0.14,
                        hand[1] + 0.02,
                      ).map(at),
                    ],
                    HUE.box,
                    { key: "box", opacity: clamp(b.load * 2) },
                  ),
                ]
              : []),
            limb(
              "ground",
              [
                [-0.6, -1.09],
                [0.5, -1.09],
              ],
              0.03,
            ),
          ],
    ),
  ];
}
function bend({ step }: BackBuild): Element[] {
  const b = backAt(step);
  const turn = turnAt(b.bend);
  const all = (l: readonly Vec[]): Vec[] => l.map(onSpine);
  const bones = [
    SACRUM,
    ...BONES.map((l, i) => l.map((p) => carried(p, i + 1, turn))),
  ];
  const discs = JOINTS.map((j, i) => j.disc.map((p) => inDisc(p, i, turn)));
  const press = b.pressure ?? PRESSURE[1].n;
  const tense = clamp((press - 0.1) / 2.2);
  const size = Math.sqrt(gapAt(b.bend));
  // The soft center goes a little toward the side that opens.
  const center = JOINTS.map((j, i) =>
    oval(
      [j.at[0] + 10 + 16 * b.bend, j.at[1] + (10 + 16 * b.bend) * 0.25],
      74,
      21,
      j.tilt,
    ).map((p) => inDisc(p, i, turn)),
  );
  const gaps = JOINTS.map((j, i) =>
    oval(j.gap, 34 * size, 46 * size).map((p) =>
      carried(turned(p, j.at, turn / 2), i, turn),
    ),
  );
  const roots = JOINTS.map((j, i): readonly [number, number, number] => [
    ...onSpine(
      carried(turned([j.gap[0], j.gap[1] + 8], j.at, turn / 2), i, turn),
    ),
    0.062,
  ]);
  const muscle = through(
    [
      [330, -470] as Vec,
      carried([395, -330], 1, turn),
      carried([400, -130], 2, turn),
      carried([372, 110], 3, turn),
      carried([350, 340], 4, turn),
      carried([345, 450], 4, turn),
    ].map(onSpine),
    6,
  );
  const label = (key: string, s: string, y: number, to: Vec): Element[] =>
    pointed(key, s, [-1.75, y], "left", [-1.82, y + 0.08], onSpine(to));
  return [
    group({ key: "behind" }, [
      curve("body", muscle, HUE.muscle, 0.34, { opacity: 0.85 }),
    ]),
    group({ key: "column" }, [
      ...bones.flatMap((l, i) => [
        facets([all(l)], HUE.bone, { key: i === 0 ? "sacrum" : `bone${i}` }),
        rim(`rim${i}`, all(l), HUE.boneEdge, 0.022),
      ]),
    ]),
    group({ key: "discs" }, [
      facets(discs.map(all), HUE.disc, { key: "body" }),
      ...discs.map((l, i) => rim(`rim${i}`, all(l), HUE.discEdge, 0.022)),
      facets(center.map(all), mix(HUE.center, HUE.hard, 0.9 * tense), {
        key: "centers",
      }),
    ]),
    group({ key: "gaps" }, [
      facets(gaps.map(all), HUE.canal, { key: "body", ...BEHIND }),
      ...gaps.map((l, i) => rim(`rim${i}`, all(l), HUE.usual, 0.05)),
    ]),
    group({ key: "nerves" }, [dots(roots, HUE.nerve, { key: "body" })]),
    ...label("discName", "disc", 2.1, carried([-120, 352], 3, turn)),
    ...label("boneName", "vertebra", 1.45, carried([-60, 215], 3, turn)),
    ...label(
      "nerveName",
      "nerve, in its gap",
      0.8,
      carried(turned([-8, 160], JOINTS[2]!.at, turn / 2), 2, turn),
    ),
    ...label("jointName", "joint", 0.15, carried(JOINTS[1]!.facet, 1, turn)),
    ...label("muscleName", "muscles", -0.5, carried([405, -240], 1, turn)),
    ...person(b),
    group({ key: "pressure" }, [
      word("name", "The pressure inside a disc", [1.0, 2.6], 0.29, "left"),
      ...[
        ...(b.pressure === undefined
          ? [
              {
                key: "nowBar",
                name: "in the picture now",
                n: 0,
                hue: HUE.hard,
                said: "not measured here",
              },
            ]
          : [
              {
                key: "nowBar",
                name: "in the picture now",
                n: b.pressure,
                hue: HUE.hard,
                said: b.pressure.toFixed(1),
              },
            ]),
        ...PRESSURE.map((p) => ({
          ...p,
          hue: HUE.usual,
          said: p.n.toFixed(1),
        })),
      ].flatMap((r, i) => {
        const y = 2.0 - i * 0.48;
        return [
          word(`${r.key}Name`, r.name, [1.0, y - 0.09], 0.25, "left"),
          bar(
            r.key,
            [4.0, y - 0.15, 4.0 + Math.max(0.015, r.n * 1.15), y + 0.17],
            r.hue,
          ),
          word(
            `${r.key}N`,
            r.said,
            [4.12 + r.n * 1.15, y - 0.09],
            0.25,
            "left",
            r.hue,
          ),
        ];
      }),
      ...small(
        "whom",
        [
          "In megapascals, in one man of 45 (Wilke 1999):",
          "one person, so only a rough guide.",
        ],
        [1.0, -0.45],
      ),
    ]),
    group({ key: "gapSize" }, [
      word("name", "The gaps for the nerves", [1.0, -1.2], 0.29, "left"),
      bar("whole", [4.4, -1.28, 6.0, -0.96], HUE.track, BEHIND),
      bar("nowGap", [4.4, -1.28, 4.4 + 1.6 * gapAt(b.bend), -0.96], HUE.gap),
      word(
        "nowGapN",
        `${Math.round(100 * gapAt(b.bend))} of 100`,
        [6.3, -1.21],
        0.25,
        "left",
      ),
      ...small(
        "whom",
        ["19 spines from people who had died (Inufusa 1996)."],
        [1.0, -1.62],
      ),
    ]),
    ...small(
      "note",
      [
        "From the left, the front on the left; the top vertebra of the five is left out. Each joint bends about 14 degrees in all, more forward",
        "than back (Pearcy 1984). Runners had healthier discs (Belavý 2017). Even in sciatica, moving may hurt but isn't harmful (NHS).",
      ],
      [-7.45, -2.48],
    ),
    ...titles("How the low back bends", BEND_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "course" ------------------------------------------------------------------------------------------

const COURSE_SAID = [
  "In most people no single cause can be found. That doesn't make the pain less real, and a serious cause is rare.",
  "Most of it eases within weeks. It often comes back, and for some it stays.",
] as const;
function course({ step }: BackBuild): Element[] {
  const [x0, x1, y0, y1] = [-6.9, -0.6, -1.1, 1.95];
  const X = (w: number): number => lerp(x0, x1, w / 52);
  const Y = (n: number): number => lerp(y0, y1, n / 60);
  const counted = FOUND.flatMap((f) =>
    Array.from({ length: f.n }, () => f.key),
  );
  const hue = {
    noOne: HUE.usual,
    aNerve: HUE.nerveFound,
    serious: HUE.serious,
  };
  return [
    ...part(
      "found",
      [
        word(
          "name",
          "Of 100 people who see a doctor about a low back",
          [-7.45, 2.55],
          0.29,
          "left",
        ),
        ...FOUND.map((f) =>
          dots(
            counted.flatMap((key, i) =>
              key === f.key
                ? [
                    [
                      -7.25 + (i % 20) * 0.34,
                      1.95 - Math.floor(i / 20) * 0.34,
                      0.125,
                    ] as const,
                  ]
                : [],
            ),
            hue[f.key],
            { key: f.key },
          ),
        ),
        word(
          "noOneName",
          "90 to 95: no single cause can be found",
          [-7.45, -0.1],
          0.28,
          "left",
          HUE.usual,
        ),
        word(
          "aNerveName",
          "5 to 10: a nerve is pressed, as in sciatica",
          [-7.45, -0.55],
          0.28,
          "left",
          HUE.nerveFound,
        ),
        word(
          "seriousName",
          "under 1: a broken bone, an infection, cancer",
          [-7.45, -1.0],
          0.28,
          "left",
          HUE.serious,
        ),
        ...small(
          "whom",
          ["Bardin 2017. The dots take the middle of each range."],
          [-7.45, -1.45],
        ),
        word("whyName", "Why not?", [0.6, 2.55], 0.3, "left", HUE.usual),
        ...small(
          "why",
          [
            "For nearly everyone, no test can tell which part of the",
            "back it comes from (Hartvigsen 2018). What a scan does",
            "show is often there in people with no pain at all.",
          ],
          [0.6, 2.12],
          "left",
          HUE.said,
          0.26,
        ),
        word(
          "rareName",
          "How rare is a serious cause?",
          [0.6, 0.75],
          0.3,
          "left",
          HUE.serious,
        ),
        ...small(
          "rare",
          [
            "In 1,172 people with new back pain in Sydney it was 11,",
            "and 8 of those were a broken bone (Henschke 2009).",
            "It is why the signs to watch for matter: they pick out",
            "the few who can't wait.",
          ],
          [0.6, 0.32],
          "left",
          HUE.said,
          0.26,
        ),
      ],
      turn(step, 0),
    ),
    ...part(
      "easing",
      [
        word("name", "How bad it is, of 100", [-7.45, 2.55], 0.29, "left"),
        lines(
          [
            [
              [x0, y1],
              [x0, y0],
              [x1, y0],
            ],
            ...COURSE.weeks.map((w): Vec[] => [
              [X(w), y0],
              [X(w), y0 - 0.08],
            ]),
          ],
          0.025,
          { key: "axis", stroke: HUE.said },
        ),
        ...COURSE.weeks.map((w) =>
          word(
            `week${w}`,
            w === 0 ? "start" : w === 52 ? "52 weeks" : `${w}`,
            [X(w), y0 - 0.36],
            0.24,
            "center",
          ),
        ),
        ...(
          [
            ["fresh", "pain that began under 6 weeks ago", HUE.usual, -0.36],
            ["lasting", "pain of 12 weeks or more", HUE.lasting, 0.34],
          ] as const
        ).flatMap(([key, name, h, off]) => [
          curve(
            `${key}Line`,
            COURSE.weeks.map((w, i): Vec => [X(w), Y(COURSE[key][i]!)]),
            h,
            0.06,
          ),
          dots(
            COURSE.weeks.map(
              (w, i) => [X(w), Y(COURSE[key][i]!), 0.085] as const,
            ),
            h,
            { key },
          ),
          word(
            `${key}Name`,
            name,
            [X(12), Y(COURSE[key][2]) + off],
            0.25,
            "left",
            h,
          ),
          ...COURSE.weeks
            .slice(1)
            .map((w, i) =>
              word(
                `${key}N${w}`,
                `${COURSE[key][i + 1]}`,
                [
                  X(w) + (w === 6 ? 0.1 : 0),
                  Y(COURSE[key][i + 1]!) +
                    (w === 6 ? 0.15 : off > 0 ? -0.34 : 0.14),
                ],
                0.25,
                w === 6 ? "left" : "center",
                h,
              ),
            ),
        ]),
        ...small(
          "whom",
          ["Averages of 9,224 people in 47 groups (Wallwork 2024)."],
          [-7.45, -1.95],
        ),
        word(
          "againName",
          "Of 100 who had recovered, within a year",
          [0.6, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          AGAIN.map((a) => ({ ...a, hue: HUE.nerveFound, said: `${a.n}` })),
          [0.6, 1.75],
          0.055,
          0.95,
          100,
        ),
        ...small(
          "againWhom",
          ["250 people in Australia (da Silva 2019)."],
          [0.6, 0.25],
        ),
        word(
          "keptName",
          "What made it come back less",
          [0.6, -0.45],
          0.3,
          "left",
          HUE.usual,
        ),
        ...small(
          "kept",
          [
            "Exercise: about a third fewer new episodes, and with",
            "some teaching about backs, almost half. Back belts and",
            "shoe insoles made no difference (Steffens 2016).",
          ],
          [0.6, -0.87],
          "left",
          HUE.said,
          0.26,
        ),
      ],
      turn(step, 1),
    ),
    ...small(
      "note",
      ["These are averages, and not anyone's own odds."],
      [-7.45, -2.75],
    ),
    ...titles("How back pain goes", COURSE_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "disc" ----------------------------------------------------------------------------------------------

const ABOVE = { at: [-4.75, 0.42] as Vec, k: 0.0044 };
const onDisc = ([x, y]: Vec): Vec => [
  ABOVE.at[0] + x * ABOVE.k,
  ABOVE.at[1] + y * ABOVE.k,
];
/** The disc stands a little clear of the roots, so that what comes through it is seen before it meets one. */
const clear = ([x, y]: Vec): Vec => [x, y + 36];
/** Where the herniation starts, at the edge of the center. */
const BASE: Vec = [70, -25];
const DISC_SAID = [
  "A disc is a tough ring around a soft center. The nerves for the legs run just behind it.",
  "The ring tears, and some of the soft center pushes through. The disc itself hasn't slipped anywhere.",
  "If it presses on a nerve's root, the pain is felt where that nerve goes: down the leg. That is sciatica.",
  "Over months the body often clears the piece away, and the root settles. Many shrink with no operation.",
] as const;
function disc({ step }: BackBuild): Element[] {
  const h = herniatedAt(step);
  const all = (l: readonly Vec[]): Vec[] => l.map(onDisc);
  const pushed = PUSHED.map(([x, y]): Vec => [
    BASE[0] + (x - BASE[0]) * h.out,
    BASE[1] + (y - BASE[1]) * h.out,
  ]);
  const near = mix(HUE.nerve, HUE.sore, h.sore);
  const swollen = 1 + 0.22 * h.sore;
  const [rx, ry] = [115, -270];
  const root = ROOT_NEAR.map(([x, y]): Vec => [
    rx + (x - rx) * swollen,
    ry + (y - ry) * swollen,
  ]);
  return [
    group({ key: "fromAbove" }, [
      facets([all(ARCH)], HUE.bone, { key: "arch" }),
      rim("archRim", all(ARCH), HUE.boneEdge, 0.02),
      facets([all(CANAL)], HUE.canal, { key: "canal", ...BEHIND }),
    ]),
    group({ key: "ring" }, [
      facets([all(RING.map(clear))], HUE.disc, { key: "body" }),
      rim("edge", all(RING.map(clear)), HUE.discEdge, 0.025),
    ]),
    group({ key: "center" }, [
      facets([all(CENTER.map(clear))], HUE.center, { key: "body" }),
      rim("edge", all(CENTER.map(clear)), HUE.centerEdge, 0.022),
    ]),
    group({ key: "roots" }, [
      facets(
        [ROOT_FAR, NEXT_FAR, NEXT_NEAR, TAIL, GONE_NEAR, GONE_FAR].map(all),
        HUE.nerve,
        { key: "body" },
      ),
      ...[ROOT_FAR, NEXT_FAR, NEXT_NEAR, TAIL, GONE_NEAR, GONE_FAR].map(
        (l, i) => rim(`rim${i}`, all(l), HUE.nerveEdge, 0.018),
      ),
    ]),
    group({ key: "pressedRoot" }, [
      facets([all(root)], near, { key: "body" }),
      rim("edge", all(root), h.sore > 0.3 ? "#8c2f2a" : HUE.nerveEdge, 0.02),
    ]),
    ...part(
      "herniation",
      h.out > 0.03
        ? [
            facets([all(pushed)], HUE.center, { key: "body" }),
            rim("edge", all(pushed), HUE.centerEdge, 0.022),
          ]
        : [],
    ),
    ...pointed(
      "ringName",
      "the ring",
      [-7.45, 2.2],
      "left",
      [-6.7, 2.14],
      onDisc([-240, 190]),
    ),
    ...pointed(
      "centerName",
      "the soft center",
      [-3.0, 2.45],
      "left",
      [-3.07, 2.45],
      onDisc([60, 150]),
    ),
    ...pointed(
      "rootName",
      "a leg nerve's root",
      [-1.95, -1.55],
      "left",
      [-2.02, -1.47],
      onDisc([128, -262]),
    ),
    ...pointed(
      "tailName",
      "roots for the bladder, the bowel and between the legs",
      [-7.45, -2.08],
      "left",
      [-4.75, -1.87],
      onDisc([0, -330]),
    ),
    group({ key: "shrank" }, [
      word(
        "name",
        "Of 100, how many got smaller by themselves",
        [0.75, 2.55],
        0.29,
        "left",
      ),
      ...barRows(
        SHRANK.map((s) => ({ ...s, hue: HUE.usual, said: `${s.n}` })),
        [0.75, 1.75],
        0.05,
        0.9,
        100,
      ),
      ...small(
        "whom",
        [
          "9 studies (Chiu 2015). The ones that look worst shrink",
          "most often. Of all kinds, 67 of 100 did (Zhong 2017).",
        ],
        [0.75, -1.5],
      ),
    ]),
    ...small(
      "note",
      [
        "The disc between the last two vertebrae, from above, its back at the bottom. A large one that presses the middle roots as well is",
        "an emergency. Many people have a herniated disc and never know it (NHS).",
      ],
      [-7.45, -2.55],
    ),
    ...titles("A herniated disc", DISC_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "leg" --------------------------------------------------------------------------------------------------

const LEG_K = 0.00265;
/** A right leg's outline, from behind. */
const SKIN: readonly Vec[] = through(
  [
    [-262, 890],
    [-150, 960],
    [40, 990],
    [150, 930],
    [205, 760],
    [200, 560],
    [170, 300],
    [128, 60],
    [112, -80],
    [120, -260],
    [112, -440],
    [88, -680],
    [84, -860],
    [150, -965],
    [130, -1000],
    [-50, -1000],
    [-78, -930],
    [-56, -860],
    [-74, -640],
    [-100, -420],
    [-112, -250],
    [-96, -90],
    [-102, 60],
    [-140, 300],
    [-170, 500],
    [-215, 640],
    [-268, 740],
  ],
  5,
  true,
);
/** Where pain from each root is felt: the fifth lumbar on the outer side, the first sacral down the middle of the back. */
const FELT = {
  five: through(
    [
      [-20, 800],
      [90, 640],
      [110, 400],
      [70, 120],
      [66, -120],
      [78, -400],
      [60, -700],
      [52, -900],
      [110, -968],
    ],
    6,
  ),
  one: through(
    [
      [-40, 800],
      [-10, 600],
      [-15, 300],
      [-8, 0],
      [-8, -300],
      [0, -600],
      [14, -860],
      [70, -965],
    ],
    6,
  ),
} as const;
const LEGS = [
  { key: "itsNerve", name: "the nerve", x: -6.55 },
  { key: "fromFive", name: "pain from L5", x: -4.35 },
  { key: "fromOne", name: "pain from S1", x: -2.15 },
] as const;
const LEG_SAID = [
  "The sciatic nerve is made of roots from the low back. It runs through the buttock and down the back of the leg.",
  "So a root pressed in the back is felt in the leg, often worse than in the back, and as far as the foot.",
] as const;
function leg({ step }: BackBuild): Element[] {
  const runs = ramp(step, 0.1, 0.95);
  const at =
    (x: number) =>
    ([u, v]: Vec): Vec => [x + u * LEG_K, 0.02 + v * LEG_K];
  const nerve = (to: (p: Vec) => Vec, hue: string): Element[] => [
    facets(
      [SCIATIC, TIBIAL, FIBULAR].map((l) => l.map(to)),
      hue,
      { key: "nerve" },
    ),
    ...[SCIATIC, TIBIAL, FIBULAR].map((l, i) =>
      rim(`nerveRim${i}`, l.map(to), HUE.nerveEdge, 0.014),
    ),
  ];
  return [
    ...LEGS.map((g, i) => {
      const to = at(g.x);
      const felt = i === 1 ? FELT.five : FELT.one;
      const hue = i === 1 ? HUE.rootFive : HUE.rootOne;
      const n = Math.max(2, Math.round(lerp(0.06, 1, runs) * felt.length));
      return group({ key: g.key }, [
        facets([SKIN.map(to)], HUE.skin, { key: "body" }),
        rim("skinRim", SKIN.map(to), HUE.skinEdge, 0.02),
        facets(
          [TAILBONE, HIP, THIGH, SHIN, OUTER_SHIN, FOOT].map((l) => l.map(to)),
          HUE.bone,
          { key: "bones", opacity: 0.75, ...BEHIND },
        ),
        ...(i === 0
          ? nerve(to, HUE.nerve)
          : [
              strokes([felt.slice(0, n).map(to)], hue, 0.24, {
                key: "felt",
                opacity: 0.85,
              }),
              dots([[...to(felt[n - 1]!), 0.15]], hue, { key: "front" }),
            ]),
        word(
          "name",
          g.name,
          [g.x - 0.05, -2.98],
          0.24,
          "center",
          i === 0 ? HUE.said : hue,
        ),
      ]);
    }),
    group({ key: "whereFelt" }, [
      word("fiveName", "From L5", [-0.55, 2.55], 0.3, "left", HUE.rootFive),
      ...small(
        "five",
        [
          "The buttock, the outer back of the thigh, the calf and the foot. The",
          "top of the foot can be numb, and the foot hard to lift.",
        ],
        [-0.55, 2.14],
      ),
      word("oneName", "From S1", [-0.55, 1.3], 0.3, "left", HUE.rootOne),
      ...small(
        "one",
        [
          "The buttock and the back of the leg. The outer foot can be numb, and",
          "it can be hard to push off from the toes. (Both: Merck Manual.)",
        ],
        [-0.55, 0.89],
      ),
      word(
        "likeName",
        "What it is like",
        [-0.55, 0.05],
        0.3,
        "left",
        HUE.nerveFound,
      ),
      ...small(
        "like",
        [
          "Sharp or burning, with tingling, numbness or weakness, mostly in one",
          "leg. Coughing can set it off. Pain in the back alone is most likely",
          "something else (NHS).",
        ],
        [-0.55, -0.36],
      ),
      word("goesName", "How it goes", [-0.55, -1.55], 0.3, "left", HUE.usual),
      ...small(
        "goes",
        [
          "Mostly better in weeks to months (NHS), but not for all: of 609",
          "people who saw a family doctor in the UK, 55 of 100 had improved",
          "after a year (Konstantinou 2018).",
        ],
        [-0.55, -1.96],
      ),
    ]),
    ...titles(
      "Sciatica: a root pressed, and a leg that hurts",
      LEG_SAID[saidAt(step)]!,
    ),
    goNow(),
  ];
}

// ----- "scan" --------------------------------------------------------------------------------------------------

const SCAN_SAID = [
  "Scans of people with no back pain at all. At 20, more than a third already have a worn disc.",
  "At 80 almost everyone has a worn disc. Like gray hair, much of this comes with the years, pain or none.",
] as const;
/** Two bones and the disc between them, from the side, with what a scan finds in it. */
function found(key: string, [x, y]: Vec): Element[] {
  const thin = key === "worn" ? 0.09 : 0.17;
  const at = ([u, v]: Vec): Vec => [x + u, y + v];
  const block = (d: 1 | -1): Vec[] =>
    box(
      -0.42,
      d > 0 ? thin : -thin - 0.34,
      0.42,
      d > 0 ? thin + 0.34 : -thin,
    ).map(at);
  const out = key === "bulge" ? 0.13 : 0;
  const shape: Vec[] = [
    ...through(
      [
        [-0.42, thin],
        [-0.42 - out, 0],
        [-0.42, -thin],
      ] as Vec[],
      6,
    ),
    ...through(
      [
        [0.42, -thin],
        [0.42 + out, key === "herniated" ? -0.09 : 0],
        ...(key === "herniated" ? ([[0.68, 0]] as Vec[]) : []),
        ...(key === "herniated" ? ([[0.44, 0.09]] as Vec[]) : []),
        [0.42, thin],
      ],
      6,
    ),
  ];
  return [
    facets([block(1), block(-1)], HUE.bone, { key: `${key}Bones` }),
    facets([shape.map(at)], key === "worn" ? "#6f7f8a" : HUE.disc, {
      key: `${key}Disc`,
    }),
    ...(key === "fissure"
      ? [
          lines(
            [
              (
                [
                  [0.1, 0.02],
                  [0.22, -0.05],
                  [0.3, 0.04],
                  [0.41, -0.02],
                ] as Vec[]
              ).map(at),
            ],
            0.05,
            { key: `${key}Tear`, stroke: HUE.hard },
          ),
        ]
      : []),
  ];
}
function scan({ step }: BackBuild): Element[] {
  const later = comes(step, 1);
  const [x0, per] = [-3.3, 0.047];
  return [
    group({ key: "feelNothing" }, [
      word(
        "name",
        "Of 100 people with no back pain, how many have",
        [-7.45, 2.6],
        0.29,
        "left",
      ),
      ...SCANNED.flatMap((s, i) => {
        const y = 1.8 - i * 1.02;
        return [
          ...found(s.key, [-6.85, y]),
          word(`${s.key}Name`, s.name, [-6.05, y - 0.09], 0.27, "left"),
          bar(
            `${s.key}Whole`,
            [x0, y - 0.34, x0 + 100 * per, y + 0.34],
            HUE.track,
            BEHIND,
          ),
          bar(
            `${s.key}Young`,
            [x0, y + 0.03, x0 + s.at20 * per, y + 0.34],
            HUE.young,
          ),
          word(
            `${s.key}YoungN`,
            `${s.at20} at age 20`,
            [x0 + s.at20 * per + 0.12, y + 0.08],
            0.25,
            "left",
            HUE.young,
          ),
          ...(later > 0.02
            ? [
                bar(
                  `${s.key}Old`,
                  [x0, y - 0.34, x0 + s.at80 * per, y - 0.03],
                  HUE.old,
                  { opacity: later },
                ),
                group({ key: `${s.key}OldSaid`, opacity: later }, [
                  word(
                    "n",
                    `${s.at80} at ${s.at80 > 70 ? "" : "age "}80`,
                    s.at80 > 70
                      ? [x0 + 100 * per + 0.14, y - 0.29]
                      : [x0 + s.at80 * per + 0.12, y - 0.29],
                    0.25,
                    "left",
                    HUE.old,
                  ),
                ]),
              ]
            : []),
        ];
      }),
      ...small(
        "whom",
        ["33 studies of 3,110 people with no pain (Brinjikji 2015)."],
        [-7.45, -2.05],
      ),
    ]),
    group({ key: "soWhat" }, [
      word(
        "name",
        "So what is a scan for?",
        [2.95, 2.6],
        0.3,
        "left",
        HUE.usual,
      ),
      ...small(
        "says",
        [
          "For signs of something serious, or",
          "when an operation is thought about.",
          "In people with neither, an early scan",
          "didn't help them get better: 6 trials",
          "of 1,804 people (Chou 2009).",
        ],
        [2.95, 2.17],
        "left",
        HUE.said,
        0.26,
      ),
      word(
        "realName",
        "If it shows nothing",
        [2.95, -0.1],
        0.3,
        "left",
        HUE.usual,
      ),
      ...small(
        "real",
        [
          "The pain is still real. If it shows worn",
          "discs, they may have been there for",
          "years, and may not be why it hurts.",
          "Whoever examines the back weighs",
          "both.",
        ],
        [2.95, -0.53],
        "left",
        HUE.said,
        0.26,
      ),
    ]),
    ...small(
      "note",
      [
        "The little pictures are from the side and simplified. Worn: thinner and drier.",
      ],
      [-7.45, -2.75],
    ),
    ...titles(
      "What scans show in people with no pain",
      SCAN_SAID[saidAt(step)]!,
    ),
    goNow(),
  ];
}

// ----- "helps" --------------------------------------------------------------------------------------------------

const HELPS_SAID = [
  "Less pain than in those compared. One review took 10 as the least worth having (Machado 2017).",
  "The same, with what each can do wrong beside it: how many more of 100 people had a side effect.",
  "Surgery for sciatica brings relief sooner. By a year, people who waited are about as well.",
] as const;
const HELPS_PER = 0.11;
function helps({ step }: BackBuild): Element[] {
  const first = 1 - ramp(step, 1.05, 1.42);
  const harm = comes(step, 1);
  const [gx, hx] = [0.75, 4.1];
  return [
    ...part(
      "gains",
      [
        word(
          "gainName",
          "points less pain, of 100",
          [gx, 2.68],
          0.26,
          "left",
          HUE.less,
        ),
        ...HELPS.flatMap((h, i) => {
          const y = 2.15 - i * 1.01;
          const worse = h.gain < 0;
          const hue = worse ? HUE.more : h.gain === 0 ? HUE.said : HUE.less;
          const end = gx + Math.max(0.03, Math.abs(h.gain) * HELPS_PER);
          return [
            word(`${h.key}Name`, h.name, [-7.45, y], 0.28, "left"),
            word(`${h.key}Who`, h.who, [-7.45, y - 0.31], 0.24, "left"),
            bar(h.key, [gx, y - 0.24, end, y + 0.12], hue),
            word(
              `${h.key}N`,
              h.gain === 0
                ? "none"
                : worse
                  ? `${Math.round(-h.gain)} more, not less`
                  : `${Math.round(h.gain)}`,
              [end + 0.12, y - 0.16],
              0.27,
              "left",
              hue,
            ),
          ];
        }),
      ],
      first,
    ),
    ...part(
      "harms",
      [
        word(
          "harmName",
          "more with side effects, of 100",
          [hx, 2.68],
          0.26,
          "left",
          HUE.more,
        ),
        ...HELPS.flatMap((h, i) => {
          const y = 2.15 - i * 1.01;
          const end = hx + Math.max(0.03, (h.harm ?? 0) * HELPS_PER);
          return [
            word(
              `${h.key}Harm`,
              `Harm: ${h.said}`,
              [-7.45, y - 0.59],
              0.24,
              "left",
              HUE.more,
            ),
            ...(h.harm === undefined
              ? [
                  word(
                    `${h.key}HarmN`,
                    "not counted this way",
                    [hx, y - 0.16],
                    0.25,
                    "left",
                  ),
                ]
              : [
                  bar(`${h.key}More`, [hx, y - 0.24, end, y + 0.12], HUE.more),
                  word(
                    `${h.key}HarmN`,
                    h.harm === 0 ? "none" : `${h.harm}`,
                    [end + 0.12, y - 0.16],
                    0.27,
                    "left",
                    HUE.more,
                  ),
                ]),
          ];
        }),
      ],
      harm * first,
    ),
    ...part(
      "surgery",
      [
        word(
          "name",
          "Points less leg pain with surgery, of 100",
          [-7.45, 2.55],
          0.29,
          "left",
        ),
        ...barRows(
          SURGERY.map((s) => ({ ...s, hue: HUE.less, said: s.n.toFixed(1) })),
          [-7.45, 1.75],
          0.3,
          0.92,
        ),
        ...small(
          "whom",
          [
            "Trials of 1,711 people with a herniated disc and sciatica",
            "(Liu 2023). The evidence is of low or very low certainty.",
          ],
          [-7.45, -1.5],
        ),
        word(
          "waitName",
          "Waiting first",
          [-0.08, 2.55],
          0.3,
          "left",
          HUE.usual,
        ),
        ...small(
          "wait",
          [
            "In 283 people with 6 to 12 weeks of severe sciatica, 95 of 100",
            "said they had recovered after a year, in both groups. Of those who",
            "waited, 39 of 100 had the operation in the end (Peul 2007).",
          ],
          [-0.08, 2.13],
        ),
        word(
          "restName",
          "Bed rest, or staying active",
          [-0.08, 0.75],
          0.3,
          "left",
          HUE.usual,
        ),
        ...small(
          "rest",
          [
            "For new back pain, staying active did a little better. For sciatica",
            "there was little or no difference (Dahm 2010). Long rest weakens",
            "the muscles of the back (Merck Manual).",
          ],
          [-0.08, 0.33],
        ),
        word(
          "harmsName",
          "What surgery can do wrong",
          [-0.08, -1.05],
          0.3,
          "left",
          HUE.more,
        ),
        ...small(
          "harms",
          [
            "Side effects may be more common with surgery than without, but",
            "the trials couldn't tell for sure (Liu 2023). Weakness that gets",
            "worse, or trouble with the bladder, is a reason not to wait.",
          ],
          [-0.08, -1.47],
        ),
      ],
      ramp(step, 1.4, 1.85),
    ),
    ...small(
      "note",
      [
        "Averages of trials, and not anyone's own odds. Which to try is up to each person, with whoever takes care of them.",
      ],
      [-7.45, -2.82],
    ),
    ...titles("What helps, and what doesn't", HELPS_SAID[saidAt(step)]!),
    goNow(),
  ];
}

// ----- "help" ----------------------------------------------------------------------------------------------------

const TIERS = [
  {
    key: "rightAway",
    name: "1  To an emergency room, now",
    hue: HUE.now,
    says: [
      "Numbness between the legs or around the bottom, or sex that feels different",
      "Can't pass urine, can't tell when you need to, or can't hold urine or stool",
      "Pain, tingling, weakness or numbness in both legs, or in one that is getting weaker",
      "It began with a serious accident or fall, or comes with chest pain or a pulsing belly",
    ],
  },
  {
    key: "sameDay",
    name: "2  Medical help today",
    hue: HUE.soon,
    says: [
      "A fever, shivering, or feeling ill with it",
      "Severe pain that came on suddenly, or pain that is getting worse quickly",
      "You have had cancer, are losing weight without trying, or have a weakened immune system",
    ],
  },
  {
    key: "doctor",
    name: "3  A doctor",
    hue: HUE.see,
    says: [
      "No better after a few weeks, worse at night, or keeping you from your day",
      "A lump, or a back that has changed its shape",
    ],
  },
] as const;
const TIER_Y = [
  [0.94, 2.92],
  [-0.8, 0.84],
  [-2.18, -0.9],
] as const;
function help({ step }: BackBuild): Element[] {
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
        word("name", t.name, [-6.95, y1 - 0.4], 0.32, "left", t.hue),
        ...t.says.map((s, j) =>
          word(`says${j}`, s, [-6.55, y1 - 0.79 - j * 0.35], 0.27, "left", INK),
        ),
      ]);
    }),
    ...small(
      "note",
      [
        "The roots for the bladder, the bowel and the skin between the legs run together at the end of the spine. Pressed for too long, they",
        "may not recover (Hoeritzauer 2020). It is rare. By the lists of the NHS and the Merck Manual.",
      ],
      [-7.45, -2.5],
      "left",
      HUE.said,
      0.24,
    ),
    ...titles(
      "When to get help for a back",
      "The most urgent first. Someone else should drive.",
    ),
    goNow(),
  ];
}

// ----- The component --------------------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<BackView, (b: BackBuild) => readonly Element[]>> = {
  bend,
  course,
  disc,
  leg,
  scan,
  helps,
  help,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID: Readonly<Record<BackView, readonly string[]>> = {
  bend: ["column", "discs"],
  course: ["found", "easing"],
  disc: ["fromAbove", "ring", "center"],
  leg: LEGS.map((l) => l.key),
  scan: ["feelNothing"],
  helps: ["gains", "harms", "surgery"],
  help: TIERS.map((t) => t.key),
};
const INKED = [
  "body",
  "paper",
  "sacrum",
  "arch",
  ...[1, 2, 3, 4].map((i) => `bone${i}`),
  ...FOUND.map((f) => f.key),
  ...AGAIN.map((f) => f.key),
  ...SCANNED.flatMap((s) => [`${s.key}Young`, `${s.key}Old`, `${s.key}Bones`]),
  ...HELPS.flatMap((h) => [h.key, `${h.key}More`]),
  ...SURGERY.map((s) => s.key),
];
export const drawBackPain = (b: BackBuild): Element[] => [
  group(
    { key: "backDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID[b.shows], INKED),
  ),
];
export const BACK_BOUNDS: readonly [number, number, number, number] = [
  -7.65, -3.65, 7.65, 4.25,
];

/** Where a label for each part ends. */
export function backAnchors(b: BackBuild): Record<string, Vec> {
  const turn = turnAt(backAt(b.step).bend);
  const all: Readonly<Record<BackView, Record<string, Vec>>> = {
    bend: {
      column: onSpine(carried([-100, 200], 3, turn)),
      discs: onSpine(carried([-168, 79], 2, turn)),
      gaps: onSpine(carried(JOINTS[1]!.gap, 1, turn)),
      nerves: onSpine(carried(JOINTS[2]!.gap, 2, turn)),
      behind: onSpine(carried([400, -130], 2, turn)),
      person: [-6.6, -0.75],
      pressure: [1.0, 2.7],
      gapSize: [1.0, -1.2],
    },
    course: { found: [-7.25, 1.95], easing: [-6.9, 1.7] },
    disc: {
      fromAbove: onDisc([-420, -180]),
      ring: onDisc([-240, 190]),
      center: onDisc([0, 80]),
      herniation: onDisc([95, -110]),
      roots: onDisc([-115, -270]),
      pressedRoot: onDisc([115, -270]),
      shrank: [0.85, 1.75],
    },
    leg: {
      ...Object.fromEntries(
        LEGS.map((l): [string, Vec] => [l.key, [l.x, 1.5]]),
      ),
      whereFelt: [-0.55, 2.6],
    },
    scan: { feelNothing: [-3.2, 1.9], soWhat: [2.95, 2.65] },
    helps: { gains: [0.85, 2.1], harms: [4.45, 2.1], surgery: [-7.35, 1.75] },
    help: Object.fromEntries(
      TIERS.map((t, i): [string, Vec] => [t.key, [-7.3, TIER_Y[i]![1] - 0.4]]),
    ),
  };
  const here = drawnKeys(drawBackPain({ ...b, outline: undefined }));
  return Object.fromEntries(
    Object.entries(all[b.shows]).filter(([key]) => here.has(key)),
  );
}

const IN = (view: BackView): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  column: `${IN("bend")}, the default`,
  discs: `${IN("bend")}, the default`,
  gaps: `${IN("bend")}, the default`,
  nerves: `${IN("bend")}, the default`,
  behind: `${IN("bend")}, the default`,
  person: `${IN("bend")}, the default`,
  pressure: `${IN("bend")}, the default`,
  gapSize: `${IN("bend")}, the default`,
  found: `${IN("course")} at step 0`,
  easing: `${IN("course")} at step 1`,
  fromAbove: IN("disc"),
  ring: IN("disc"),
  center: IN("disc"),
  herniation: `${IN("disc")} at step 1`,
  roots: IN("disc"),
  pressedRoot: IN("disc"),
  shrank: IN("disc"),
  itsNerve: IN("leg"),
  fromFive: IN("leg"),
  fromOne: IN("leg"),
  whereFelt: IN("leg"),
  feelNothing: IN("scan"),
  soWhat: IN("scan"),
  gains: `${IN("helps")} at step 0`,
  harms: `${IN("helps")} at step 1`,
  surgery: `${IN("helps")} at step 2`,
  rightAway: IN("help"),
  sameDay: IN("help"),
  doctor: IN("help"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "bend" the low back bending and loaded; "course" how seldom one cause is found, and how it goes; "disc" a disc that herniates and shrinks; "leg" sciatica, where a pressed root is felt; "scan" what scans show in people with no pain; "helps" each treatment's gain beside its harm, and surgery; "help" when to get help, the most urgent first. */
  shows: z.enum(BACK_VIEWS).default("bend"),
  /** "bend": 0 standing, 1 bent forward, 2 lifting, 3 leaning back, 4 lying down. "course": 0 what is found, 1 how it goes. "disc": 0 whole, 1 herniated, 2 a root pressed, 3 shrunk. "leg": 0 the nerve, 1 the pain down the leg. "scan": 0 at 20, 1 at 80 too. "helps": 0 the gains, 1 the harms beside them, 2 surgery for sciatica. "help": 0 an emergency, 1 the same day, 2 a doctor. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): BackBuild {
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

export const BackPain = component({
  describe:
    "Back pain and sciatica: the low back bending, how it goes, a herniated disc, where a pressed nerve is felt, scans of people with no pain, what helps and harms, and when to get help.",
  props,
  presets: "asset",
  render: (p: Props) => drawBackPain(buildOf(p)),
  anchors: (p: Props) => backAnchors(buildOf(p)),
  bounds: () => BACK_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawBackPain(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
