/**
 * What a middle ear infection is (notebooks/assets.md, "An ear
 * infection"): the healthy ear; how an infection comes about, the tube,
 * the fluid, the eardrum and the words moved by one count; why children
 * get it more; what happens next, and when to get help; what treatments
 * do; and how it differs from swimmer's ear.
 *
 * The ear is `Ear`'s own (ear.ts), with its measured shapes. Dots and
 * bars are as many, or as long, as the numbers beside them (`TUBE`,
 * `BY_THREE`, `COLDS`, `BETTER`, `BURST`, `FLUID`, `REVIEW`, `TUBES`).
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, inside, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import {
  CAVITY,
  DRUM_LOW,
  DRUM_TOP,
  FLOOR,
  HUES,
  INWARD,
  LOW,
  MM,
  RIGHT,
  ROOF,
  TOP,
  TUBE_IN,
  TUBE_OUT,
  drawEar,
  earParts,
  tipAt,
} from "./ear.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const EAR_INFECTION_VIEWS = [
  "course",
  "ear",
  "children",
  "next",
  "help",
  "treated",
  "swimmers",
] as const;
export type EarInfectionView = (typeof EAR_INFECTION_VIEWS)[number];
export const LAST: Readonly<Record<EarInfectionView, number>> = {
  course: 5,
  ear: 2,
  children: 3,
  next: 2,
  help: 2,
  treated: 2,
  swimmers: 1,
};
export interface EarInfectionBuild {
  readonly shows: EarInfectionView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  air: "#e3edf2",
  airRim: "#a9bcc8",
  lining: "#e2a19a",
  sore: "#d4443c",
  drum: "#d99089",
  /** The fluid, thin at first and then pus. */
  thin: "#ead9a2",
  pus: "#cdbf55",
  germ: "#3f8a4a",
  immune: "#8a63b8",
  sound: "#3f7fc0",
  fresh: "#3f7fc0",
  ink: "#4b3a30",
  baby: "#c8763a",
  adult: "#5f7f98",
  often: "#a8453c",
  once: "#dd8a62",
  yes: "#3f8f86",
  still: "#c9a94a",
  burst: "#a8453c",
  placebo: "#8b95a1",
  antibiotic: "#3f7f8f",
  insert: "#2f7fa8",
  none: "#aeb9c4",
  /** How soon help is needed. */
  now: "#b3261e",
  soon: "#d9822b",
  later: "#6b8fb0",
} as const;
const BEHIND = { container: false } as const;

const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, align, fill),
  );
/** A heading with lines under it. */
const passage = (
  key: string,
  head: string,
  says: readonly string[],
  [x, y]: Vec,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      word("head", head, [x, y], 0.29, "left"),
      ...small("says", says, [x, y - 0.38]),
    ],
    plain,
  );
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number, a = 0.1, b = 0.9): number =>
  eased(step - n + 1, a, b);
const leader = (key: string, from: Vec, to: Vec, stroke?: string): Element =>
  lines([[from, to]], 0.025, {
    key: `${key}Leader`,
    ...(stroke === undefined ? {} : { stroke }),
  });

/** How far apart the dots of a hundred lie. */
const EACH = 0.145;
/** A hundred as ten rows of ten dots, those of each kind in its color, the rest gray. */
function hundred(
  key: string,
  kinds: readonly { readonly n: number; readonly fill: string }[],
  [x, y]: Vec,
): Element {
  const counted = kinds.reduce((s, k) => s + k.n, 0);
  let at = 0;
  return group(
    { key },
    [...kinds, { n: 100 - counted, fill: HUE.none }].map(({ n, fill }, k) =>
      dots(
        Array.from({ length: n }, () => {
          const i = at++;
          return [
            x + EACH * (i % 10),
            y - EACH * Math.floor(i / 10),
            0.06,
          ] as const;
        }),
        fill,
        { key: k === kinds.length ? "rest" : `kind${k}`, ...BEHIND },
      ),
    ),
  );
}
const bar = (
  key: string,
  [x, y]: Vec,
  long: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + long, y + 0.11)], fill, { key, ...BEHIND }),
  word(`${key}Says`, says, [x + long + 0.1, y - 0.09], 0.25, "left"),
];
const arrow = (
  key: string,
  line: readonly Vec[],
  color: string,
  width = 0.05,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [ux, uy] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  const s = width * 3;
  return group({ key }, [
    strokes([line], color, width, { key: "shaft" }),
    facets(
      [
        [
          [b[0] + ux * s, b[1] + uy * s],
          [b[0] - uy * s * 0.7, b[1] + ux * s * 0.7],
          [b[0] + uy * s * 0.7, b[1] - ux * s * 0.7],
        ],
      ],
      color,
      { key: "tip", ...BEHIND },
    ),
  ]);
};

// ----- The ear, cut through ---------------------------------------------------------------------------------------

/** What an infection changes, each 0 to 1. */
export interface Sick {
  /** How far the tube's lining has swollen: 1 is shut. */
  readonly swell: number;
  /** How much of the space behind the eardrum fluid fills. */
  readonly full: number;
  /** How many germs and immune cells are in it. */
  readonly germs: number;
  /** How far the eardrum is pushed out. */
  readonly bulge: number;
}
export const WELL: Sick = { swell: 0, full: 0, germs: 0, bulge: 0 };
interface Extra {
  /** The eardrum has burst, or has a small tube in it. */
  readonly hole?: boolean;
  readonly insert?: boolean;
  /** The canal's skin is sore, in swimmer's ear. */
  readonly canal?: boolean;
}

const mm = ([x, y]: Vec): Vec => [x * MM, y * MM];
const plus = (p: Vec, d: Vec, k: number): Vec => [
  p[0] + d[0] * k,
  p[1] + d[1] * k,
];
/** How far the eardrum pushes out at its most, in millimeters. */
export const OUT = 2.6;
/** How far the bones go with it, of what a push moves them. */
const WITH = 1;
/** The eardrum's line from its top to its foot, in millimeters. */
export function drumLine(bulge: number): Vec[] {
  const tip = tipAt(-WITH * bulge);
  const bow = (a: Vec, b: Vec, at: number, out: number): Vec =>
    plus(
      [lerp(a[0], b[0], at), lerp(a[1], b[1], at)],
      INWARD,
      0.35 - out * bulge,
    );
  return through(
    [
      DRUM_TOP,
      bow(DRUM_TOP, tip, 0.35, OUT * 0.8),
      bow(DRUM_TOP, tip, 0.7, OUT * 0.8),
      plus(tip, INWARD, -0.7 * bulge),
      bow(tip, DRUM_LOW, 0.4, OUT),
      bow(tip, DRUM_LOW, 0.75, OUT * 0.8),
      DRUM_LOW,
    ],
    7,
  );
}
/** `line` as `n` points as far apart in height. */
const resampled = (line: readonly Vec[], n: number): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const at = (i / (n - 1)) * (line.length - 1);
    const j = Math.min(line.length - 2, Math.floor(at));
    const [a, b] = [line[j]!, line[j + 1]!];
    return [lerp(a[0], b[0], at - j), lerp(a[1], b[1], at - j)];
  });
const ALONG = 24;
const NEAR = resampled(TUBE_OUT.toReversed(), ALONG);
const FAR = resampled(TUBE_IN, ALONG);
/** The two walls of the tube, their lining swollen by `swell`: each from the outside in. */
export function tubeWalls(swell: number): readonly [Vec[], Vec[]] {
  const thick = (i: number): number => {
    const t = i / (ALONG - 1);
    return lerp(0.09, lerp(0.09, 0.5, smoothstep(clamp(t * 2.4))), swell);
  };
  const inner = (from: readonly Vec[], to: readonly Vec[]): Vec[] =>
    from.map((p, i) => [
      lerp(p[0], to[i]![0], thick(i)),
      lerp(p[1], to[i]![1], thick(i)),
    ]);
  return [inner(NEAR, FAR), inner(FAR, NEAR)];
}
/** The space behind the eardrum with the tube, as one loop. */
const spaceOf = (bulge: number): Vec[] => [
  ...CAVITY,
  ...FAR,
  ...NEAR.toReversed(),
  ...drumLine(bulge).toReversed(),
];
/** The part of a loop below a level. */
function below(loop: readonly Vec[], level: number): Vec[] {
  const out: Vec[] = [];
  loop.forEach((a, i) => {
    const b = loop[(i + 1) % loop.length]!;
    if (a[1] <= level) {
      out.push(a);
    }
    if (a[1] <= level !== b[1] <= level) {
      const t = (level - a[1]) / (b[1] - a[1]);
      out.push([lerp(a[0], b[0], t), level]);
    }
  });
  return out;
}
/** How high fluid stands, in millimeters, for how full the space is. */
export const levelOf = (full: number): number => lerp(-7.4, 10.4, full);
/** Where a small tube goes through the eardrum, so many millimeters in from it. */
const insertAt = (inward: number): Vec =>
  plus(drumLine(0)[31]!, INWARD, inward);
const EDGE = -15;
/** Points spread over the space behind the eardrum. */
const SPREAD: readonly Vec[] = Array.from({ length: 220 }, (_, n): Vec => [
  lerp(-4.5, 6.6, (0.5 + n * 0.7548776662466927) % 1),
  lerp(-6.2, 9.6, (0.5 + n * 0.5698402909980532) % 1),
]);
/** The parts of the healthy ear that an infection leaves as they are. */
const KEPT = [
  "temporalBone",
  "auditoryNerve",
  "balanceNerve",
  "posteriorCanal",
  "anteriorCanal",
  "lateralCanal",
  "vestibule",
  "cochlea",
  "basilarMembrane",
  "roundWindow",
  "ovalWindow",
];
const BONES = ["stapes", "incus", "malleus"];
/** The ear's parts with its bones so far in, 1, or out, -1. */
const earAt = (push: number): readonly Element[] =>
  earParts({
    // The count at which a sound has the bones there.
    sound: push === 0 ? 0 : 2 + libm.acos(push) / Math.PI,
    note: 440,
    uncoil: 0,
    scaleBar: false,
  });
/** At rest, drawn once: most of what is shown is always so. */
let atRest: readonly Element[] | undefined;
const partsAt = (push: number, keys: readonly string[]): Element[] =>
  (push === 0 ? (atRest ??= earAt(0)) : earAt(push)).filter((e) =>
    keys.includes(e.key ?? ""),
  );
/** The ear from the canal in, the middle of its eardrum at `c`, `k` units to a millimeter. */
function section(
  key: string,
  c: Vec,
  k: number,
  sick: Sick,
  { hole = false, insert = false, canal = false }: Extra = {},
): Element {
  const { swell, full, germs, bulge } = sick;
  const space = spaceOf(bulge);
  const wet = below(space, levelOf(full));
  const drum = drumLine(bulge);
  const [near, far] = tubeWalls(swell);
  const sore = Math.max(swell * 0.8, germs);
  const pink = mix(HUE.lining, HUE.sore, sore);
  const within = SPREAD.filter(
    (p) =>
      full > 0.02 &&
      inside(wet, p) &&
      drum.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.7),
  );
  const cells = within.filter((_, i) => i % 5 === 0);
  const bugs = within.filter((_, i) => i % 5 !== 0);
  const some = (all: readonly Vec[]): readonly Vec[] =>
    all.slice(0, Math.round(all.length * germs));
  const [torn, mended] = [
    drum.slice(0, Math.round(drum.length * 0.62)),
    drum.slice(Math.round(drum.length * 0.8)),
  ];
  const canalWalls = [
    ROOF.filter(([x]) => x > EDGE),
    FLOOR.filter(([x]) => x > EDGE),
  ];
  const edges = box(EDGE * MM, LOW * MM, RIGHT * MM, TOP * MM);
  return group({ key, at: c, scale: k / MM }, [
    // What the outline goes round, since what is cut to it has none.
    facets([edges], HUES.bone, { key: "plate", ...BEHIND }),
    group({ key: "cut", clip: edges }, [
      ...partsAt(0, KEPT),
      group({ key: "canalAir" }, [
        facets(
          [[...ROOF, ...drumLine(bulge), ...FLOOR.toReversed()].map(mm)],
          HUE.air,
          {
            key: "air",
            ...BEHIND,
          },
        ),
        strokes(
          canalWalls.map((l) => l.map(mm)),
          canal ? HUE.sore : HUE.airRim,
          canal ? 0.2 : 0.05,
          { key: "walls" },
        ),
      ]),
      facets([space.map(mm)], HUE.air, { key: "space", ...BEHIND }),
      ...(full <= 0.02
        ? []
        : [
            facets([wet.map(mm)], mix(HUE.thin, HUE.pus, germs), {
              key: "trapped",
              ...BEHIND,
            }),
          ]),
      facets(
        [
          [...NEAR, ...near.toReversed()].map(mm),
          [...FAR, ...far.toReversed()].map(mm),
        ],
        pink,
        { key: "tubeLining", ...BEHIND },
      ),
      strokes([CAVITY.map(mm)], pink, lerp(0.06, 0.12, sore), {
        key: "spaceLining",
      }),
      ...(germs <= 0.02
        ? []
        : [
            dots(
              some(cells).map((p) => [...mm(p), 0.062] as const),
              HUE.immune,
              { key: "immune", ...BEHIND },
            ),
            dots(
              some(bugs).map((p) => [...mm(p), 0.032] as const),
              HUE.germ,
              { key: "bugs", ...BEHIND },
            ),
          ]),
      ...partsAt(-WITH * bulge, BONES),
      strokes(
        hole ? [torn.map(mm), mended.map(mm)] : [drum.map(mm)],
        mix(HUE.drum, HUE.sore, germs),
        lerp(0.075, 0.11, germs),
        { key: "drum" },
      ),
      ...(hole
        ? [
            dots(
              (
                [
                  [0.3, -2.6, 0.5],
                  [-1.3, -2.5, 0.42],
                  [-3, -2.3, 0.46],
                  [-5, -2.3, 0.4],
                ] as const
              ).map(([x, y, r]) => [...mm([x, y]), r * MM] as const),
              HUE.pus,
              { key: "drops", ...BEHIND },
            ),
          ]
        : []),
      ...(insert
        ? [
            strokes(
              [[insertAt(-1.3), insertAt(1.3)].map(mm)],
              HUE.insert,
              0.22,
              {
                key: "insert",
              },
            ),
            strokes([[insertAt(-1.5), insertAt(1.5)].map(mm)], HUE.air, 0.1, {
              key: "bore",
            }),
          ]
        : []),
    ]),
  ]);
}
/** Where a point of the ear, in millimeters, is in a section. */
const inEar =
  (c: Vec, k: number) =>
  ([x, y]: Vec): Vec => [c[0] + x * k, c[1] + y * k];

// ----- How it goes ------------------------------------------------------------------------------------------------

/** Of 1,295 colds in 294 children in Galveston, Texas, the share followed by an ear infection (Chonmaitree and others 2008), of 100. */
export const COLDS = { children: 294, colds: 1295, infected: 37 } as const;
/** How sick the ear is at a step: one count that moves the tube, the fluid, the germs and the eardrum. */
export const sickAt = (t: number): Sick => ({
  swell: 0.5 * into(t, 1) + 0.5 * into(t, 2),
  full:
    0.18 * into(t, 2) +
    0.44 * into(t, 3) +
    0.2 * into(t, 4) +
    0.18 * into(t, 5),
  germs: 0.55 * into(t, 4) + 0.45 * into(t, 5),
  bulge: into(t, 5),
});
/** The words for a state, read from the same numbers that draw it. */
export const wordsFor = ({ swell, full, germs, bulge }: Sick) => ({
  tube:
    swell < 0.05
      ? "lets air in and fluid out"
      : swell < 0.95
        ? "swelling"
        : "swollen shut",
  behind:
    full < 0.05
      ? "air"
      : germs > 0.5
        ? bulge > 0.5
          ? "pus, pressing outward"
          : "pus"
        : full < 0.3
          ? "air, and a little fluid"
          : "fluid",
  eardrum:
    bulge > 0.5
      ? "red, and bulging"
      : germs > 0.5
        ? "red, and moves less"
        : full >= 0.3
          ? "moves less"
          : "moves freely",
  sounds: full >= 0.3 ? "dull" : "clear",
});
export const COURSE_SAID = [
  "Behind the eardrum is a small space full of air, with three tiny bones in it.",
  "A cold can swell the lining of the tube that joins the ear to the back of the nose.",
  "When the tube is shut, air can't get in and fluid can't drain.",
  "Fluid builds up behind the eardrum. Sounds come through dull.",
  "Germs grow in the fluid, and pus forms. The eardrum turns red.",
  "The pus presses on the eardrum, and it bulges. That hurts.",
] as const;
const C_AT: Vec = [-4.3, -0.36];
const C_K = 0.21;
const ROWS = [
  ["tube", "The tube"],
  ["behind", "Behind the eardrum"],
  ["eardrum", "The eardrum"],
  ["sounds", "Sounds"],
] as const;
const onC = inEar(C_AT, C_K);
function course({ step: t }: EarInfectionBuild): Element[] {
  const sick = sickAt(t);
  const now = wordsFor(sickAt(saidAt(t)));
  const drumAt = drumLine(sick.bulge)[31]!;
  return [
    section("inside", C_AT, C_K, sick),
    word("canalName", "ear canal", onC([-11.2, 0.3]), 0.25, "center", HUE.ink),
    word("innerName", "inner ear", onC([13.2, -9.6]), 0.25, "center", HUE.ink),
    word("drumName", "eardrum", onC([-9.6, -7.6]), 0.25, "center", HUE.ink),
    leader("drum", onC([-6.6, -6.9]), onC(drumAt), HUE.ink),
    word("tubeName", "tube", onC([1.6, -10.4]), 0.25, "center", HUE.ink),
    leader("tube", onC([3.4, -10]), onC([6.3, -9.6]), HUE.ink),
    word(
      "bonesName",
      "three tiny bones",
      onC([-9.2, 11.4]),
      0.25,
      "center",
      HUE.ink,
    ),
    leader("bones", onC([-4.4, 11]), onC([-0.6, 8.3]), HUE.ink),
    ...small(
      "toNose",
      ["to the back of the nose"],
      [onC([8.6, 0])[0], -3.3],
      "center",
    ),
    ...part(
      "inPus",
      [
        dots([[-7.1, -3.21, 0.05]], HUE.germ, { key: "germ", ...BEHIND }),
        word("germName", "germs", [-6.95, -3.3], 0.25, "left"),
        dots([[-6.0, -3.21, 0.09]], HUE.immune, { key: "cell", ...BEHIND }),
        word("cellName", "immune cells", [-5.82, -3.3], 0.25, "left"),
      ],
      comes(t, 4),
    ),
    group({ key: "now" }, [
      word("head", "What is happening", [0.45, 2.55], 0.29, "left"),
      ...ROWS.flatMap(([key, says], i) => [
        word(`${key}Row`, says, [0.45, 2.1 - 0.38 * i], 0.25, "left"),
        word(`${key}Now`, now[key], [3.1, 2.1 - 0.38 * i], 0.27, "left"),
      ]),
    ]),
    ...passage(
      "colds",
      "Often after a cold",
      [
        "In 294 young children in Texas, 37 of 100 colds",
        "were followed by an ear infection (a 2008 study).",
      ],
      [0.45, 0.35],
      comes(t, 1),
    ),
    ...passage(
      "dull",
      "Why sounds are dull",
      [
        "An eardrum with fluid behind it moves less easily",
        "than one with air, so less sound is passed on.",
      ],
      [0.45, -0.85],
      comes(t, 3),
    ),
    ...passage(
      "hurts",
      "Why it hurts",
      [
        "The space is swollen, and fluid trapped in it",
        "presses on the eardrum. A fever may come too.",
      ],
      [0.45, -2.05],
      comes(t, 5),
    ),
    ...titles(
      "How a middle ear infection comes about",
      COURSE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- The healthy ear --------------------------------------------------------------------------------------------

export const EAR_SAID = [
  "The ear has three parts. The middle one is a small space behind the eardrum.",
  "Three tiny bones there pass sound on, from the eardrum to the inner ear.",
  "A tube joins that space to the back of the nose.",
] as const;
const E_AT: Vec = [-1.55, 0.35];
const E_K = 0.165;
const onE = inEar(E_AT, E_K);
/** Where the bones are drawn again, and how large. */
const Z_AT: Vec = [3.75, 0.45];
const Z_K = 0.19;
const onZ = inEar(Z_AT, Z_K);
function ear({ step: t }: EarInfectionBuild): Element[] {
  const z = Z_K / MM;
  return [
    group({ key: "wholeEar", at: E_AT, scale: E_K / MM }, [
      ...drawEar({ sound: 0, note: 440, uncoil: 0, scaleBar: false }),
    ]),
    lines(
      [
        [onE([-30, -13.3]), onE([-5.6, -13.3])],
        [onE([-4.6, -13.3]), onE([5.6, -13.3])],
        [onE([6.6, -13.3]), onE([18.5, -13.3])],
      ],
      0.03,
      { key: "spans" },
    ),
    ...small("outerName", ["outer ear"], onE([-18, -15.4]), "center"),
    ...small("middleName", ["middle ear"], onE([0.4, -15.4]), "center"),
    ...small("innerName", ["inner ear"], onE([12.6, -15.4]), "center"),
    word("eardrumName", "eardrum", onE([-10.4, -8.6]), 0.25, "center", HUE.ink),
    leader("eardrum", onE([-6.8, -7.8]), onE(DRUM_LOW), HUE.ink),
    word("tubeName", "tube", onE([0.8, -10.6]), 0.25, "center", HUE.ink),
    leader("tube", onE([2.9, -10.1]), onE([6.2, -9.6]), HUE.ink),
    ...part(
      "threeBones",
      [
        word("head", "The three bones, enlarged", [2.0, 2.55], 0.29, "left"),
        group({ key: "bonesClose", at: Z_AT, scale: z }, [
          ...partsAt(0, BONES),
          strokes([drumLine(0).map(mm)], HUE.drum, 0.075, { key: "drum" }),
        ]),
        ...small("hammer", ["hammer"], [2.0, 1.6]),
        leader("hammer", [3.06, 1.68], onZ([-0.6, 7.8])),
        ...small("stirrup", ["stirrup"], [5.3, 0.75]),
        leader("stirrup", [5.2, 0.83], onZ([4.7, 4])),
        ...small("anvil", ["anvil"], [5.3, 1.6]),
        leader("anvil", [5.2, 1.68], onZ([2.5, 7])),
        ...small(
          "bonesSay",
          [
            "The eardrum is about 9 mm across,",
            "and the stirrup about 3 mm long.",
          ],
          [2.0, -0.55],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "tubeJob",
      [
        arrow(
          "airIn",
          [onE([9.4, -12.2]), onE([7.4, -8.6]), onE([5.0, -5.4])],
          HUE.fresh,
        ),
        word("tubeHead", "What the tube does", [2.0, -1.5], 0.29, "left"),
        ...small(
          "tubeSays",
          [
            "It lets fresh air in, lets fluid drain to the",
            "back of the nose, and keeps the pressure",
            "even on both sides of the eardrum.",
          ],
          [2.0, -1.88],
        ),
      ],
      comes(t, 2),
    ),
    ...titles(
      "The ear, and the space behind the eardrum",
      EAR_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Why children -----------------------------------------------------------------------------------------------

/**
 * How long the tube is, in millimeters, at 3 months and in adults
 * (Ishijima and others 2000), and how steeply it slopes, in degrees, in
 * children and in adults (Takasaki and others 2007).
 */
export const TUBE = {
  long: { baby: 21.2, adult: 37.0 },
  slope: { child: 20, adult: 27.3 },
} as const;
export const PER_TUBE = 0.1;
/** Of 100 children, how many had an ear infection by the age of 3, and how many of those three or more. */
export const BY_THREE = [
  {
    key: "boston",
    had: 83,
    often: 46,
    says: ["Boston, 698", "children (1989):", "83 of 100; 46", "had 3 or more"],
  },
  {
    key: "rochester",
    had: 60,
    often: 24,
    says: [
      "Rochester, NY, 615",
      "(2006 to 2016):",
      "60 of 100; 24",
      "had 3 or more",
    ],
  },
] as const;
export const CHILDREN_SAID = [
  "A baby's tube is little more than half as long as an adult's.",
  "It is also more level, which makes it harder for fluid to drain.",
  "Young children also catch many colds, and their defenses are still developing.",
  "Most children have had one by the age of 3.",
] as const;
function children({ step: t }: EarInfectionBuild): Element[] {
  const x = -7.45;
  const tubeAt = (
    key: string,
    from: Vec,
    long: number,
    degrees: number,
    fill: string,
  ): Element => {
    const a = (degrees * Math.PI) / 180;
    /** A pill so wide, from end to end of the length. */
    const pill = (wide: number, inset: number): Vec[] =>
      Array.from({ length: 26 }, (_, i): Vec => {
        const t = ((i < 13 ? i : i - 1) / 12 - 0.5) * Math.PI;
        // The far end's half circle, and then the near end's.
        const middle = i < 13 ? long - inset - wide / 2 : inset + wide / 2;
        const d = middle + (wide / 2) * libm.cos(t);
        const up = (wide / 2) * libm.sin(t);
        return [
          from[0] + d * libm.cos(a) + up * libm.sin(a),
          from[1] - d * libm.sin(a) + up * libm.cos(a),
        ];
      });
    return group({ key }, [
      facets([pill(0.2, 0)], fill, { key: "wall", ...BEHIND }),
      facets([pill(0.08, 0.06)], HUE.air, { key: "bore", ...BEHIND }),
    ]);
  };
  const { long, slope } = TUBE;
  const S = 3.0;
  const wedge = (
    key: string,
    from: Vec,
    degrees: number,
    fill: string,
  ): Element[] => {
    const a = (degrees * Math.PI) / 180;
    return [
      lines([[from, [from[0] + S, from[1]]]], 0.025, {
        key: `${key}Level`,
        dash: [0.1, 0.1],
      }),
      tubeAt(`${key}Slope`, from, S / libm.cos(a), degrees, fill),
    ];
  };
  return [
    ...part("length", [
      word("head", "How long the tube is", [-7.45, 2.55], 0.29, "left"),
      tubeAt("babyTube", [x, 2.15], long.baby * PER_TUBE, 0, HUE.baby),
      ...small("babySays", ["at 3 months: 21 mm"], [-7.45, 1.72]),
      tubeAt("adultTube", [x, 1.35], long.adult * PER_TUBE, 0, HUE.adult),
      ...small("adultSays", ["adults: 37 mm on average"], [-7.45, 0.92]),
      ...small(
        "from",
        [
          "Measured in 11 people from 3 months to 88 years old",
          "(a 2000 study in Pittsburgh).",
        ],
        [-7.45, 0.45],
      ),
    ]),
    ...part(
      "slope",
      [
        word("head", "How steeply it slopes", [-7.45, -0.45], 0.29, "left"),
        ...wedge("child", [x, -0.85], slope.child, HUE.baby),
        ...wedge("grown", [x + 3.75, -0.85], slope.adult, HUE.adult),
        ...small("childSays", ["children: 20°"], [x, -2.0]),
        ...small("grownSays", ["adults: 27°"], [x + 3.75, -2.0]),
        ...small(
          "slopeFrom",
          [
            "From the ear, at the left, down to the nose, on scans in",
            "Japan (a 2007 study). Slope isn't the whole reason: it was",
            "the same in children with fluid in the ear and without.",
          ],
          [-7.45, -2.6],
        ),
      ],
      comes(t, 1),
    ),
    ...passage(
      "others",
      "Other reasons",
      [
        "Colds: about 5 a year for each of 294 children in",
        "Texas, 6 months to 3 years old (a 2008 study).",
        "An immune system that is still developing.",
        "The adenoids, by the end of the tube: germs caught",
        "there can spread to it. Also smoke, and day care.",
      ],
      [0.25, 2.55],
      comes(t, 2),
    ),
    ...part(
      "byThree",
      [
        word(
          "head",
          "Had one by the age of 3 (darker: 3 or more)",
          [0.25, 0.25],
          0.29,
          "left",
        ),
        ...BY_THREE.flatMap((s, i) => {
          const at = 0.32 + 3.55 * i;
          return [
            hundred(
              s.key,
              [
                { n: s.often, fill: HUE.often },
                { n: s.had - s.often, fill: HUE.once },
              ],
              [at, -0.15],
            ),
            ...small(`${s.key}Says`, s.says, [at + 1.48, -0.38]),
          ];
        }),
        ...small(
          "caution",
          [
            "These two can't be compared directly: the later one",
            "tested the fluid to be sure, so it counted fewer.",
            "Vaccines against one of the germs, which came in",
            "between, are one reason for the drop, not all of it.",
          ],
          [0.25, -2.0],
        ),
      ],
      comes(t, 3),
    ),
    ...titles(
      "Why children get ear infections more",
      CHILDREN_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- What happens next ------------------------------------------------------------------------------------------

/** Of 100 children not given antibiotics, how many felt better (Rosenfeld and Kay 2003). */
export const BETTER = { day: 61, days: 80 } as const;
/** Of 271 children with an ear infection at a hospital in Israel, how many eardrums burst, and of 100 of those how many had closed within a month (Berger 1989). */
export const BURST = { children: 271, burst: 80, closed: 94 } as const;
/** Of 100 whose infection had passed untreated, how many still had fluid (Rosenfeld and Kay 2003). */
export const FLUID = { month: 41, threeMonths: 26 } as const;
export const NEXT_SAID = [
  "Most children feel better within a few days, even without antibiotics.",
  "Some eardrums burst and let the pus out. Most close again by themselves.",
  "Fluid can stay for weeks after the infection is over.",
] as const;
const N_X = [-7.45, -2.4, 2.65] as const;
function next({ step: t }: EarInfectionBuild): Element[] {
  const y = 2.05;
  const [a, b, c] = N_X;
  const burst = Math.round((100 * BURST.burst) / BURST.children);
  const pair = (
    key: string,
    x: number,
    n: number,
    fill: string,
    says: readonly string[],
    second: 0 | 1,
  ): Element[] => [
    hundred(key, [{ n, fill }], [x + 0.07, y - 1.75 * second]),
    ...small(`${key}Says`, says, [x + 1.55, y - 0.55 - 1.75 * second]),
  ];
  return [
    ...part("better", [
      word("head", "Feeling better", [a, 2.55], 0.29, "left"),
      ...pair(
        "inDay",
        a,
        BETTER.day,
        HUE.yes,
        ["within a day:", "61 of 100"],
        0,
      ),
      ...pair(
        "inDays",
        a,
        BETTER.days,
        HUE.yes,
        ["within 2 to 3 days:", "80 of 100"],
        1,
      ),
      ...small(
        "betterFrom",
        [
          "Children not given antibiotics, in",
          "many studies taken together (a",
          "2003 review).",
        ],
        [a, -1.6],
      ),
    ]),
    ...part(
      "bursting",
      [
        word("head", "A burst eardrum", [b, 2.55], 0.29, "left"),
        ...pair("didBurst", b, burst, HUE.burst, ["burst:", "30 of 100"], 0),
        ...pair(
          "closed",
          b,
          BURST.closed,
          HUE.yes,
          ["of those, closed", "within a month:", "94 of 100"],
          1,
        ),
        ...small(
          "burstFrom",
          [
            "271 children at a hospital in Israel",
            "(a 1989 study). A hospital may see",
            "the worse ones: in the trials of a",
            "2023 review, about 5 of 100 burst",
            "without antibiotics (worked out).",
          ],
          [b, -1.6],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "lingers",
      [
        word("head", "Fluid that stays", [c, 2.55], 0.29, "left"),
        ...pair(
          "month",
          c,
          FLUID.month,
          HUE.still,
          ["after a month:", "41 of 100"],
          0,
        ),
        ...pair(
          "threeMonths",
          c,
          FLUID.threeMonths,
          HUE.still,
          ["after 3 months:", "26 of 100"],
          1,
        ),
        ...small(
          "fluidFrom",
          [
            "After an infection not treated with",
            "antibiotics (worked out from the",
            "2003 review). Sounds can be dull",
            "for as long as the fluid stays.",
          ],
          [c, -1.6],
        ),
      ],
      comes(t, 2),
    ),
    ...titles("What happens next", NEXT_SAID[saidAt(t)]!),
  ];
}

// ----- When to get help -------------------------------------------------------------------------------------------

export const HELP_SAID = [
  "With a fever, some signs in a child need an ambulance.",
  "Others need a doctor the same day.",
  "Some signs can't wait. For others, a visit to a doctor is soon enough.",
] as const;
/** The UK health service's lists, the most urgent first. */
export const HELP = [
  {
    key: "ambulance",
    fill: HUE.now,
    head: "An ambulance",
    says: [
      "For a child with a fever who:",
      "• has a stiff neck",
      "• has a rash that doesn't fade",
      "• is bothered by light",
      "• has a first seizure",
      "• has unusually cold hands and feet",
      "• has blue, gray, blotchy or very pale",
      "   skin or lips",
      "• is hard to wake, or confused",
      "• doesn't stop crying",
      "• has trouble breathing",
      "• doesn't respond or feed as usual",
    ],
  },
  {
    key: "urgent",
    fill: HUE.soon,
    head: "Urgent help",
    says: [
      "For a baby with a fever at or above:",
      "• under 3 months, 38 °C (100.4 °F)",
      "• 3 to 6 months, 39 °C (102.2 °F)",
      "For an ear infection with:",
      "• a very high fever, or feeling very sick",
      "• swelling around the ear",
      "• fluid coming out of the ear",
      "• a change in hearing",
      "• vomiting, dizziness, a very sore throat",
      "• earache in both ears, under age 2",
      "• diabetes, another long illness or",
      "   a weak immune system",
    ],
  },
  {
    key: "visit",
    fill: HUE.later,
    head: "A doctor's visit",
    says: [
      "For an ear infection:",
      "• in a baby under 12 months",
      "• that isn't better after 3 days",
      "• that keeps coming back",
    ],
  },
] as const;
function help({ step: t }: EarInfectionBuild): Element[] {
  return [
    ...HELP.flatMap(({ key, fill, head, says }, i) => {
      const x = N_X[i]!;
      return part(
        key,
        [
          facets([box(x, 2.9, x + 4.6, 2.97)], fill, {
            key: "band",
            ...BEHIND,
          }),
          word("head", head, [x, 2.5], 0.29, "left"),
          ...small("says", says, [x, 2.12]),
        ],
        comes(t, i),
      );
    }),
    ...small(
      "source",
      [
        "From the pages of the UK health service on ear infections, earache and fever in children.",
      ],
      [-7.45, -2.6],
    ),
    ...titles("When to get help", HELP_SAID[saidAt(t)]!),
  ];
}

// ----- Treatment --------------------------------------------------------------------------------------------------

/**
 * Of 100 children, how many with a dummy medicine and with antibiotics,
 * worked out from what a review of 13 trials gives, the ratio and how
 * many must be treated for one to gain or be harmed (Venekamp and
 * others 2023).
 */
export const REVIEW = [
  {
    key: "painful",
    says: "still in pain after 2 to 3 days",
    ratio: 0.71,
    one: 20,
  },
  { key: "bursts", says: "a burst eardrum", ratio: 0.43, one: 33 },
  { key: "upset", says: "vomiting, diarrhea or a rash", ratio: 1.38, one: 14 },
] as const;
/** The two shares, of 100, that a ratio and "one in so many" stand for. */
export const sharesOf = ({
  ratio,
  one,
}: {
  readonly ratio: number;
  readonly one: number;
}): readonly [number, number] => {
  const without = 100 / one / Math.abs(1 - ratio);
  return [Math.round(without), Math.round(without * ratio)];
};
export const PER_SHARE = 0.09;
/** Infections a year in children under 3 who kept getting them, with small tubes and without (Hoberman and others 2021). */
export const TUBES = { with: 1.48, without: 1.56 } as const;
/** How much better children with fluid that stayed heard with small tubes than without, in decibels (Browning and others 2010). */
export const HEARD = { threeMonths: 12, sixMonths: 4 } as const;
export const TREATED_SAID = [
  "Many children are watched first, since most get better by themselves.",
  "Antibiotics help some children, and upset the stomach or skin of others.",
  "Small tubes in the eardrum are for ears that keep filling.",
] as const;
const T_AT: Vec = [5.3, 0.85];
const T_K = 0.115;
function treated({ step: t }: EarInfectionBuild): Element[] {
  const onT = inEar(T_AT, T_K);
  return [
    ...part("watching", [
      word("head", "Watching and waiting", [-7.45, 2.55], 0.29, "left"),
      ...small(
        "says",
        [
          "Pain is eased, and the child is watched for",
          "2 to 3 days. If it doesn't get better, or gets",
          "worse, antibiotics can follow. Babies, and",
          "children who are very sick, get them sooner.",
        ],
        [-7.45, 2.17],
      ),
      hundred("byThen", [{ n: BETTER.days, fill: HUE.yes }], [-1.58, 2.55]),
      ...small(
        "byThenSays",
        [
          `${BETTER.days} of 100 better`,
          "by then, without",
          "antibiotics",
          "(2003 review)",
        ],
        [-1.65, 0.85],
      ),
    ]),
    ...part(
      "antibiotics",
      [
        word(
          "head",
          "Antibiotics or a placebo: of 100 children",
          [-7.45, 0.55],
          0.29,
          "left",
        ),
        ...REVIEW.flatMap((r, i) => {
          const [without, withIt] = sharesOf(r);
          const y = 0.12 - 0.92 * i;
          return [
            word(`${r.key}Name`, r.says, [-7.45, y], 0.25, "left"),
            ...bar(
              `${r.key}Without`,
              [-7.45, y - 0.24],
              without * PER_SHARE,
              HUE.placebo,
              `${without}`,
            ),
            ...bar(
              `${r.key}With`,
              [-7.45, y - 0.49],
              withIt * PER_SHARE,
              HUE.antibiotic,
              `${withIt}`,
            ),
          ];
        }),
        facets([box(-3.4, 0.02, -3.2, 0.22)], HUE.placebo, {
          key: "withoutKey",
          ...BEHIND,
        }),
        word("withoutName", "placebo", [-3.1, 0.03], 0.25, "left"),
        facets([box(-3.4, -0.32, -3.2, -0.12)], HUE.antibiotic, {
          key: "withKey",
          ...BEHIND,
        }),
        word("withName", "antibiotics", [-3.1, -0.31], 0.25, "left"),
        ...small(
          "from",
          [
            "A 2023 review of 13 trials, 3,401 children; the counts are",
            "worked out from it. Pain after one day was the same with both.",
          ],
          [-7.45, -2.85],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "smallTubes",
      [
        word("head", "Small tubes", [0.6, 2.55], 0.29, "left"),
        ...small(
          "tubeSays",
          [
            "A small tube is put",
            "through the eardrum.",
            "It lets air in and",
            "fluid out, and most",
            "often falls out within",
            "6 to 12 months.",
          ],
          [0.6, 2.17],
        ),
        section(
          "withTube",
          T_AT,
          T_K,
          { swell: 0.45, full: 0.06, germs: 0, bulge: 0 },
          { insert: true },
        ),
        word(
          "insertName",
          "small tube",
          onT([-8.8, -9.4]),
          0.25,
          "center",
          HUE.ink,
        ),
        leader("insert", onT([-7, -7.3]), onT(insertAt(-1.5)), HUE.ink),
        word(
          "againHead",
          "Ears that kept getting infected",
          [0.6, -1.1],
          0.27,
          "left",
        ),
        ...small(
          "againSays",
          [
            "In a US trial (2021), children under 3 with tubes had 1.5",
            "infections a year, about as many as those without, 1.6.",
          ],
          [0.6, -1.45],
        ),
        word(
          "stayedHead",
          "Ears where fluid stayed",
          [0.6, -2.35],
          0.27,
          "left",
        ),
        ...small(
          "stayedSays",
          [
            "In a 2010 review, hearing was 12 decibels better with tubes",
            "at 3 months, 4 at 6 to 9 months, and no better after a year.",
          ],
          [0.6, -2.7],
        ),
      ],
      comes(t, 2),
    ),
    ...titles("What treatments do", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- Swimmer's ear ----------------------------------------------------------------------------------------------

export const SWIMMERS_SAID = [
  "A middle ear infection is behind the eardrum.",
  "Swimmer's ear is in front of it, in the skin of the ear canal.",
] as const;
const W_K = 0.15;
const W_AT = [
  [-5.2, 0.1],
  [2.25, 0.1],
] as const satisfies readonly Vec[];
function swimmers({ step: t }: EarInfectionBuild): Element[] {
  return [
    ...part("behindDrum", [
      word("head", "Middle ear infection", [-7.45, 2.55], 0.29, "left"),
      section("behindEar", W_AT[0], W_K, sickAt(5)),
      ...small(
        "says",
        [
          "Pus, with germs (green) and immune cells (purple),",
          "behind the eardrum. Most often it comes after a cold,",
          "and in young children.",
        ],
        [-7.45, -2.25],
      ),
    ]),
    ...part(
      "inCanal",
      [
        word(
          "head",
          "Swimmer's ear, or outer ear infection",
          [0, 2.55],
          0.29,
          "left",
        ),
        section("canalEar", W_AT[1], W_K, WELL, {
          canal: true,
        }),
        ...small(
          "says",
          [
            "Sore, swollen skin in the canal, from water that stays",
            "in it, scratches or skin trouble such as eczema. It is",
            "more common in teenagers and young adults.",
          ],
          [0, -2.25],
        ),
      ],
      comes(t, 1),
    ),
    ...titles("Two kinds of ear infection", SWIMMERS_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<EarInfectionView, (b: EarInfectionBuild) => readonly Element[]>
> = { course, ear, children, next, help, treated, swimmers };
const SILHOUETTE: Readonly<Record<EarInfectionView, readonly string[]>> = {
  course: ["inside"],
  ear: ["wholeEar"],
  children: ["length"],
  next: ["better"],
  help: ["ambulance"],
  treated: ["watching"],
  swimmers: ["behindDrum"],
};
const INKED = ["bed", "flesh", "bone", "kind0", "wall", "band"] as const;
export const drawEarInfection = (b: EarInfectionBuild): Element[] => [
  group(
    { key: "earInfectionDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const EAR_INFECTION_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function earInfectionAnchors(b: EarInfectionBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "course":
      return {
        inside: onC([-12, 8]),
        now: [0.55, 2.63],
        ...from(1, { colds: [0.55, 0.43] }),
        ...from(4, { inPus: [-5.9, -3.21] }),
        ...from(3, { dull: [0.55, -0.77] }),
        ...from(5, { hurts: [0.55, -1.97] }),
      };
    case "ear":
      return {
        wholeEar: onE([12, 11]),
        ...from(1, { threeBones: [2.35, 2.43] }),
        ...from(2, { tubeJob: onE([7.4, -8.6]) }),
      };
    case "children":
      return {
        length: [-6.5, 1.95],
        ...from(1, { slope: [-7.3, -0.67] }),
        ...from(2, { others: [0.35, 2.63] }),
        ...from(3, { byThree: [0.32, -0.48] }),
      };
    case "next":
      return {
        better: [N_X[0] + 0.07, 2.1],
        ...from(1, { bursting: [N_X[1] + 0.07, 2.1] }),
        ...from(2, { lingers: [N_X[2] + 0.07, 2.05] }),
      };
    case "help":
      return {
        ambulance: [-7.35, 2.93],
        ...from(1, { urgent: [N_X[1] + 0.1, 2.93] }),
        ...from(2, { visit: [N_X[2] + 0.1, 2.93] }),
      };
    case "treated":
      return {
        watching: [-7.35, 2.63],
        ...from(1, { antibiotics: [-7.0, -0.12] }),
        ...from(2, { smallTubes: [T_AT[0] + 1.2, T_AT[1] + 1] }),
      };
    default:
      return {
        behindDrum: [W_AT[0][0] + 1.8, 1.9],
        ...from(1, { inCanal: [W_AT[1][0] + 1.8, 1.9] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const COURSE = `${IN("course")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  inside: COURSE,
  now: COURSE,
  colds: `${COURSE}, from step 1`,
  dull: `${COURSE}, from step 3`,
  inPus: `${COURSE}, from step 4`,
  hurts: `${COURSE}, at step 5`,
  wholeEar: IN("ear"),
  threeBones: `${IN("ear")} from step 1`,
  tubeJob: `${IN("ear")} at step 2`,
  length: IN("children"),
  slope: `${IN("children")} from step 1`,
  others: `${IN("children")} from step 2`,
  byThree: `${IN("children")} at step 3`,
  better: IN("next"),
  bursting: `${IN("next")} from step 1`,
  lingers: `${IN("next")} at step 2`,
  ambulance: IN("help"),
  urgent: `${IN("help")} from step 1`,
  visit: `${IN("help")} at step 2`,
  watching: IN("treated"),
  antibiotics: `${IN("treated")} from step 1`,
  smallTubes: `${IN("treated")} at step 2`,
  behindDrum: IN("swimmers"),
  inCanal: `${IN("swimmers")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "course" how a middle ear infection comes about, the tube, the fluid, the eardrum and the words moving together; "ear" the healthy ear, its three bones and the tube; "children" why children get it more, and how many do; "next" how soon it gets better, burst eardrums and fluid that stays; "help" when to get help, the most urgent first; "treated" watching, antibiotics and small tubes; "swimmers" beside swimmer's ear. */
  shows: z.enum(EAR_INFECTION_VIEWS).default("course"),
  /** "course": 0 healthy, 1 a cold swells the tube, 2 it is shut, 3 fluid, 4 germs and pus, 5 the eardrum bulges. "ear": 0 its parts, 1 the three bones, 2 what the tube does. "children": 0 how long the tube is, 1 how it slopes, 2 other reasons, 3 how many by the age of 3. "next": 0 better in days, 1 a burst eardrum, 2 fluid that stays. "help": 0 an ambulance, 1 urgent help, 2 a doctor's visit. "treated": 0 watching, 1 antibiotics, 2 small tubes. "swimmers": 0 a middle ear infection, 1 swimmer's ear beside it. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): EarInfectionBuild {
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

export const EarInfection = component({
  describe:
    "What a middle ear infection is: how it comes about behind the eardrum, why children get it more, how soon it gets better, what treatments do, and when to get help.",
  props,
  presets: "asset",
  render: (p: Props) => drawEarInfection(buildOf(p)),
  anchors: (p: Props) => earInfectionAnchors(buildOf(p)),
  bounds: () => EAR_INFECTION_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawEarInfection(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
