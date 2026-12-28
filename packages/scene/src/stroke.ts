/**
 * What happens in a stroke (notebooks/assets.md, "What happens in a
 * stroke"): the two kinds; where a clot comes from; how what is starved
 * is lost with time; the signs, and why they are on one side; a TIA;
 * what a hospital does; and how a person recovers.
 *
 * One color is one thing in every view: `starved` tissue can still be
 * saved, `lost` tissue can't, and a clot and leaked blood each have
 * their own.
 */

import { lined } from "./cell-draw.ts";
import {
  TAU,
  dots,
  facets,
  hoops,
  rings,
  soft,
  strokes,
  tubes,
} from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { HALF, ORGANS } from "./left-right.ts";
import * as libm from "./libm.ts";
import { LOBES } from "./memory.ts";
import * as P from "./path.ts";
import { through } from "./plant-geom.ts";
import { AREAS, FROM_ABOVE } from "./stroke-shapes.ts";
import { drawnKeys } from "./unseen.ts";

export const STROKE_VIEWS = [
  "kinds",
  "source",
  "minutes",
  "signs",
  "sides",
  "tia",
  "hospital",
  "recovery",
] as const;
export type StrokeView = (typeof STROKE_VIEWS)[number];
export const LAST: Readonly<Record<StrokeView, number>> = {
  kinds: 3,
  source: 3,
  minutes: 4,
  signs: 4,
  sides: 2,
  tia: 3,
  hospital: 3,
  recovery: 2,
};
export interface StrokeBuild {
  readonly shows: StrokeView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- What was measured ------------------------------------------------------------

/** Of 100 new strokes in the world in 2021, those from a blocked artery (65.3%; Feigin and others 2025). */
export const BLOCKED = 65;
/** Of 100 strokes from a blocked artery, by cause, each pooled by itself from 65 studies (Ornello and others 2018). */
export const CAUSES = {
  plaque: 23,
  heart: 22,
  small: 22,
  other: 3,
  unsettled: 26,
} as const;
/** A typical large stroke, worked out by Saver (2006): nerve cells lost in a minute, and the hours it goes on. */
export const TYPICAL = { minute: 1.9e6, hour: 120e6, hours: 10 } as const;
/** Milliliters of brain lost in an hour, measured in 65 people: the middle one and the quarters (Wheeler and others 2015). */
export const GROWTH = [0.7, 3.1, 10.7] as const;
/** The hours "minutes" stops at. */
export const HOURS = [0, 1, 3, 10] as const;
/** Of 100 people with a blocked artery, those a list of signs misses, of 736 (Aroor and others 2017). */
export const MISSED = { without: 14, with: 4 } as const;
/** Of 1,000 people who had a TIA, those who had a stroke within 2 and 90 days (Shahjouei and others 2021). */
export const AFTER_TIA = { all: 1000, two: 24, ninety: 47 } as const;
/** Of 100 whose artery was opened, how many fewer lived independently for each hour later (Saver and others 2016). */
export const EACH_HOUR = 5;

// ----- Colors and words -------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  brain: "#ecc9c0",
  brainShade: "#dcb1a6",
  brainLight: "#f5ddd6",
  brainEdge: "#a97468",
  artery: "#d8433f",
  arteryRim: "#8f1f22",
  empty: "#b9a6a4",
  clot: "#6b35a3",
  clotRim: "#e3d3f3",
  later: "#b38ad8",
  drug: "#1f9e6e",
  leaked: "#981626",
  starved: "#f0a92e",
  lost: "#453f4d",
  plaque: "#f2d66b",
  plaqueRim: "#a98a1f",
  wall: "#e7a79b",
  wallRim: "#a05a50",
  blood: "#f7e3dc",
  skin: "#f3d6c0",
  skinRim: "#b98a6c",
  hair: "#6b5a4d",
  shirt: "#a9bccb",
  shirtRim: "#6c8396",
  heart: "#c65a68",
  heartRim: "#7d2836",
  face: "#2f73c4",
  arm: "#178578",
  speech: "#8352bd",
  balance: "#6d8a1c",
  eyes: "#c2478d",
  bone: "#fbfaf6",
  scan: "#17191d",
  scanBrain: "#8d9299",
  scanDark: "#4b4f56",
  tool: "#5b7086",
  busy: "#2a8fb0",
  quiet: "#c9c4bb",
} as const;
const BEHIND = { container: false } as const;

const shut = (line: readonly Vec[]): P.Path => P.polyline(line, true);
const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.29, "left"),
];
/** Lines of words, one under another; an empty one leaves its room. */
const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  align: "left" | "center" | "right" = "left",
  size = 0.25,
  fill: string = HUE.said,
): Element[] =>
  says.flatMap((s, i) =>
    s === ""
      ? []
      : [word(`${key}${i}`, s, [x, y - i * size * 1.42], size, align, fill)],
  );
/** Words on a pale ground, the same in both themes. */
const on = (
  key: string,
  says: readonly string[],
  at: Vec,
  align: "left" | "center" | "right" = "center",
  size = 0.25,
): Element[] => small(key, says, at, align, size, INK);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** The other way: gone before what comes at this step begins to show. */
const leaves = (step: number, n: number): number =>
  clamp(1 - (step - n + 1) * 5);
const lit = (key: string, k: number, els: readonly Element[]): Element[] =>
  k <= 0.01 || els.length === 0 ? [] : [group({ key, opacity: clamp(k) }, els)];
/** What is said at each step, one in another's place. */
const says = (step: number, all: readonly string[], title: string): Element[] =>
  titles(title, all[Math.min(all.length - 1, Math.round(step))]!);
/** A paragraph for each step so far, one under another. */
const told = (
  step: number,
  all: readonly (readonly string[])[],
  [x, y]: Vec,
  size = 0.25,
): Element[] => {
  let top = y;
  return all.flatMap((ls, n) => {
    const at = top;
    top -= (ls.length + 0.62) * size * 1.42;
    return lit(
      `told${n}`,
      comes(step, n),
      small("t", ls, [x, at], "left", size),
    );
  });
};
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
const paper = ([x0, y0, x1, y1]: Box, fill: string = HUE.card): Element =>
  path(shut(box(x0, y0, x1, y1)), {
    key: "paper",
    fill,
    stroke: null,
    ...BEHIND,
  });
const frame = ([x0, y0, x1, y1]: Box): Element =>
  path(shut(box(x0, y0, x1, y1)), {
    key: "frameRim",
    fill: null,
    stroke: HUE.cardRim,
    width: 0.03,
  });
/** A dark box with a pale rim, for what is lost and for what matters most. */
const block = (key: string, [x0, y0, x1, y1]: Box): Element[] => [
  path(shut(box(x0, y0, x1, y1)), {
    key,
    fill: HUE.lost,
    stroke: null,
    ...BEHIND,
  }),
  path(shut(box(x0, y0, x1, y1)), {
    key: `${key}Rim`,
    fill: null,
    stroke: HUE.said,
    width: 0.025,
  }),
];
/** A line with a head. */
const arrow = (
  key: string,
  line: readonly Vec[],
  stroke: string,
  width = 0.05,
): Element => {
  const [a, b] = [line.at(-2)!, line.at(-1)!];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const head = 0.08 + width * 1.4;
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
/** So many places in rows, from the top left. */
const rows = (n: number, wide: number, [x, y]: Vec, apart: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x + (i % wide) * apart,
    y - Math.floor(i / wide) * apart,
  ]);
const beads = (
  key: string,
  at: readonly Vec[],
  r: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        dots(
          at.map(([x, y]) => [x, y, r] as const),
          fill,
          { key, ...BEHIND },
        ),
      ];
/** Where a line is, a share of its length along. */
const along = (line: readonly Vec[], share: number): Vec => {
  const long = line
    .slice(1)
    .map((p, i) => Math.hypot(p[0] - line[i]![0], p[1] - line[i]![1]));
  let left = clamp(share) * long.reduce((a, b) => a + b, 0);
  for (const [i, l] of long.entries()) {
    if (left <= l) {
      const [a, b] = [line[i]!, line[i + 1]!];
      const t = l === 0 ? 0 : left / l;
      return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
    }
    left -= l;
  }
  return line.at(-1)!;
};
/** What of a shape is where a measure of a place is between two values. */
const between = (
  line: readonly Vec[],
  of: (p: Vec) => number,
  low: number,
  high: number,
): Vec[] =>
  [low, high].reduce<Vec[]>(
    (all, edge, i) => {
      const within = (p: Vec): boolean =>
        i === 0 ? of(p) >= edge : of(p) <= edge;
      return all.flatMap((p, n): Vec[] => {
        const q = all[(n + 1) % all.length]!;
        const t = (edge - of(p)) / (of(q) - of(p) || 1);
        return [
          ...(within(p) ? [p] : []),
          ...(within(p) === within(q)
            ? []
            : [[lerp(p[0], q[0], t), lerp(p[1], q[1], t)] satisfies Vec]),
        ];
      });
    },
    [...line],
  );
/** A clot: a lump of a few bumps, with a light rim that shows on any ground. */
const clotLine = ([x, y]: Vec, r: number): Vec[] =>
  Array.from({ length: 10 }, (_, i): Vec => {
    const a = (i / 10) * TAU;
    const far = r * (i % 2 === 0 ? 1.08 : 0.86);
    return [x + far * libm.cos(a), y + far * libm.sin(a)];
  });
const clots = (key: string, at: readonly Vec[], r: number): Element =>
  group({ key }, [
    soft(
      at.map((p) => clotLine(p, r)),
      HUE.clot,
      { key: "lump", ...BEHIND },
    ),
    rings(
      at.map((p) => clotLine(p, r)),
      HUE.clotRim,
      r * 0.2,
      { key: "lumpRim" },
    ),
  ]);

// ----- The brain from the left ------------------------------------------------------------

const loops = (all: readonly string[]): Vec[][] =>
  all.map((s) => decodeLoop(s));
const SIDE = {
  d: loops(LOBES.flatMap((l) => l.d)),
  shadow: loops(LOBES.flatMap((l) => l.shadow)),
  light: loops(LOBES.flatMap((l) => l.light)),
};
const BALANCE = loops(LOBES.find((l) => l.key === "cerebellum")!.d);
/** `brain_areas` is drawn larger than `brain_lobes`: the cerebellum in both says by how much. */
const fromAreas = ([x, y]: Vec): Vec => [
  557 + (x - 669) * 0.8343,
  590 + (y - 704) * 0.8343,
];
const area = (k: keyof typeof AREAS): Vec[] =>
  decodeLoop(AREAS[k]).map(fromAreas);
/** The strip that moves the body: the leg at its top, the face at its foot. */
const MOTOR = area("motor");
const upStrip = ([x, y]: Vec): number => x * 0.55 - y * 0.83;
const ARM_AREA = between(MOTOR, upStrip, 22, 190);
const FACE_AREA = between(MOTOR, upStrip, -1000, 22);
const SPEECH = [area("speaking"), area("understanding")];
const SIGHT = area("sight");

/** Up the neck, and back along the groove over the temporal lobe. */
const TRUNK: readonly Vec[] = [
  [322, 800],
  [316, 710],
  [284, 620],
  [262, 545],
  [286, 480],
  [335, 432],
  [392, 384],
];
const PAST: readonly Vec[] = [
  [392, 384],
  [470, 366],
  [560, 362],
  [650, 392],
  [740, 428],
];
const OTHERS: readonly (readonly Vec[])[] = [
  [
    [286, 480],
    [220, 440],
    [150, 430],
  ],
  [
    [335, 432],
    [280, 360],
    [230, 290],
    [215, 220],
  ],
  [
    [335, 432],
    [360, 510],
    [350, 580],
  ],
];
const BRANCHES: readonly (readonly Vec[])[] = [
  [
    [430, 374],
    [410, 290],
    [440, 200],
    [430, 120],
  ],
  [
    [500, 362],
    [520, 270],
    [590, 190],
    [600, 100],
  ],
  [
    [600, 370],
    [670, 300],
    [720, 220],
    [740, 150],
  ],
  [
    [690, 406],
    [780, 350],
    [840, 290],
    [860, 240],
  ],
  [
    [740, 428],
    [810, 430],
    [870, 400],
  ],
  [
    [470, 366],
    [520, 440],
    [570, 520],
  ],
  [
    [620, 380],
    [680, 460],
    [730, 520],
  ],
];
const CLOT_AT: Vec = [404, 381];
/** What the artery past the clot feeds, in this example. */
const FED: readonly Vec[] = [
  [412, 330],
  [404, 240],
  [418, 150],
  [480, 92],
  [580, 70],
  [690, 98],
  [780, 160],
  [848, 236],
  [884, 320],
  [872, 402],
  [810, 470],
  [748, 540],
  [640, 552],
  [550, 520],
  [486, 450],
  [440, 400],
];
/** Where the first cells are lost: in the middle of it. */
const CORE: Vec = [610, 318];
const BREAK: Vec = [548, 236];
const BURST: readonly Vec[] = [
  [-1, 0.1],
  [-0.78, 0.66],
  [-0.2, 0.86],
  [0.34, 1.02],
  [0.86, 0.62],
  [1.06, 0.02],
  [0.74, -0.58],
  [0.2, -0.84],
  [-0.42, -0.94],
  [-0.84, -0.5],
];

interface Placed {
  readonly at: Vec;
  readonly px: number;
}
const MIDDLE: Vec = [500, 406];
const onPage =
  ({ at, px }: Placed) =>
  ([x, y]: Vec): Vec => [
    at[0] + (x - MIDDLE[0]) * px,
    at[1] - (y - MIDDLE[1]) * px,
  ];
interface Harm {
  /** How much of the artery the clot shuts, and how much that starves. */
  readonly shut?: number;
  readonly starved?: number;
  /** The share of what is starved that is lost. */
  readonly lost?: number;
  readonly bleeds?: number;
}
/** What is lost of a starved part, growing from its middle until it is all of it. */
export const lostLine = (share: number): Vec[] => {
  const k = Math.sqrt(clamp(share));
  return FED.map(([x, y]): Vec => [lerp(CORE[0], x, k), lerp(CORE[1], y, k)]);
};
const base = (p: Placed): Element[] => {
  const to = onPage(p);
  const all = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    ls.map((l) => l.map(to));
  return [
    path(
      all(SIDE.d).flatMap((l) => P.polyline(l, true)),
      { key: "brainRim", fill: null, stroke: HUE.brainEdge, width: 0.05 },
    ),
    facets(all(SIDE.d), HUE.brain, { key: "brain", ...BEHIND }),
    facets(all(SIDE.shadow), HUE.brainShade, { key: "shade", ...BEHIND }),
    facets(all(SIDE.light), HUE.brainLight, { key: "light", ...BEHIND }),
  ];
};
const harm = (
  p: Placed,
  { starved = 0, lost = 0 }: Harm,
  key = "harm",
): Element[] => {
  const to = onPage(p);
  return [
    ...lit(key, starved, [
      soft([FED.map(to)], HUE.starved, { key: "starved", ...BEHIND }),
    ]),
    ...(lost <= 0.004
      ? []
      : [soft([lostLine(lost).map(to)], HUE.lost, { key: "lost", ...BEHIND })]),
  ];
};
const vessels = (
  p: Placed,
  { shut: closed = 0, starved = 0, bleeds = 0 }: Harm,
): Element[] => {
  const to = onPage(p);
  const all = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    ls.map((l) => l.map(to));
  const past = mix(HUE.artery, HUE.empty, starved);
  const w = p.px;
  return [
    group({ key: "arteries" }, [
      strokes(all(BRANCHES), past, 10 * w, { key: "branches" }),
      strokes(all([PAST]), past, 15 * w, { key: "past" }),
      strokes(all(OTHERS), HUE.artery, 10 * w, { key: "others" }),
      strokes(all([TRUNK]), HUE.artery, 17 * w, { key: "trunk" }),
    ]),
    ...lit("clot", closed, [clots("shuts", [to(CLOT_AT)], 23 * w)]),
    ...(bleeds <= 0.02
      ? []
      : [
          soft(
            [
              BURST.map(([x, y]): Vec =>
                to([
                  BREAK[0] + 22 + x * 106 * bleeds,
                  BREAK[1] - 8 + y * 84 * bleeds,
                ]),
              ),
            ],
            HUE.leaked,
            { key: "leaked", ...BEHIND },
          ),
        ]),
  ];
};
const brain = (key: string, p: Placed, h: Harm = {}): Element =>
  group({ key }, [...base(p), ...harm(p, h), ...vessels(p, h)]);

// ----- The two kinds ---------------------------------------------------------------------

const PAIR = {
  blocked: { at: [-4.75, 0.28], px: 0.0052 },
  bleed: { at: [4.75, 0.28], px: 0.0052 },
} as const satisfies Record<string, Placed>;
const KINDS_SAID = [
  "Arteries bring the brain oxygen and sugar in the blood, all the time.",
  "Most often a clot blocks an artery, and what is past it is starved of blood.",
  "Or an artery breaks. Blood leaks out and presses on the brain around it.",
  "Of the two kinds, a blocked artery is more common.",
] as const;
/** Outward from the leaked blood, on what it presses. */
const presses = (p: Placed): Element[] => {
  const to = onPage(p);
  return [0.6, 2.3, 3.9, 5.5].map((a, i) => {
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const far = (k: number): Vec =>
      to([BREAK[0] + 22 + c * 112 * k, BREAK[1] - 8 + s * 92 * k]);
    return arrow(`press${i}`, [far(1.14), far(1.6)], INK, 0.05);
  });
};
function kinds({ step: t }: StrokeBuild): Element[] {
  const [one, two, count] = [comes(t, 1), comes(t, 2), comes(t, 3)];
  const grid = rows(100, 10, [-1.26, 1.55], 0.28);
  return [
    brain("blocked", PAIR.blocked, {
      shut: one,
      starved: one,
      lost: one * 0.05,
    }),
    brain("bleed", PAIR.bleed, { bleeds: two }),
    ...lit("pressing", two, presses(PAIR.bleed)),
    ...lit("blockedSaid", one, [
      word("name", "A blocked artery", [-4.75, 2.66], 0.32),
      ...small(
        "said",
        ["an ischemic stroke: too little blood"],
        [-4.75, -2.3],
        "center",
      ),
    ]),
    ...lit("bleedSaid", two, [
      word("name", "A bleed", [4.75, 2.66], 0.32),
      ...small(
        "said",
        ["a hemorrhagic stroke: blood leaks out"],
        [4.75, -2.3],
        "center",
      ),
    ]),
    ...lit(
      "twice",
      leaves(t, 3),
      small(
        "s",
        ["One brain, drawn twice,", "seen from the left"],
        [0, 0.4],
        "center",
      ),
    ),
    ...lit("hundred", count, [
      ...small(
        "of",
        ["Of 100 new strokes", "in the world"],
        [0, 2.4],
        "center",
      ),
      ...beads("byClot", grid.slice(0, BLOCKED), 0.105, HUE.clot),
      ...beads("byBleed", grid.slice(BLOCKED), 0.105, HUE.leaked),
      ...small(
        "are",
        [`about ${BLOCKED} are blocked`, `and ${100 - BLOCKED} are bleeds.`],
        [0, -1.5],
        "center",
      ),
      ...small(
        "here",
        ["In the United States, just under 90 are blocked."],
        [0, -2.85],
        "center",
      ),
    ]),
    ...says(t, KINDS_SAID, "A stroke: part of the brain loses its blood"),
  ];
}

// ----- Where the clot comes from ------------------------------------------------------------

const FRONT_CARD: Box = [-7.4, -2.62, -2.3, 2.95];
const FRONT = { x: -4.85, y: 0.88, k: 0.0037 } as const;
/** From LeftRight's own body, whose heart and outline these are, to the page. */
const inBody = ([x, y]: Vec): Vec => [
  FRONT.x + x * FRONT.k,
  FRONT.y - y * FRONT.k + 0.18,
];
const HALF_BRAIN: readonly Vec[] = [
  [10, -430],
  [70, -436],
  [128, -404],
  [164, -340],
  [166, -276],
  [132, -238],
  [70, -228],
  [10, -240],
];
const flip = (line: readonly Vec[]): Vec[] => line.map(([x, y]) => [-x, y]);
const NECK: readonly Vec[] = [
  [92, 420],
  [84, 300],
  [72, 160],
  [74, 60],
  [80, -40],
  [70, -150],
  [84, -240],
  [122, -300],
];
const NECK_OTHER: readonly Vec[] = [
  [36, 432],
  [-20, 404],
  [-58, 320],
  [-72, 160],
  [-74, 60],
  [-80, -40],
  [-70, -150],
  [-84, -240],
  [-122, -300],
];
const ARCH: readonly Vec[] = [
  [62, 560],
  [30, 480],
  [30, 420],
  [92, 396],
  [146, 424],
  [160, 500],
];
const FORK: readonly (readonly Vec[])[] = [
  [
    [74, 60],
    [112, -10],
    [130, -90],
  ],
  [
    [-74, 60],
    [-112, -10],
    [-130, -90],
  ],
];
/** A small artery deep in the brain, off the large one. */
const DEEP: readonly Vec[] = [
  [84, -240],
  [56, -290],
  [44, -340],
];
const PLAQUE_AT: Vec = [73, 88];
const POUCH_AT: Vec = [192, 560];
export const FROM_NECK: readonly Vec[] = through(
  [PLAQUE_AT, [74, 40], [80, -40], [70, -150], [84, -240], [122, -300]],
  6,
);
export const FROM_HEART: readonly Vec[] = through(
  [
    POUCH_AT,
    [120, 580],
    [62, 550],
    [30, 480],
    [30, 432],
    [-20, 404],
    [-58, 320],
    [-72, 160],
    [-74, 60],
    [-80, -40],
    [-70, -150],
    [-84, -240],
    [-122, -300],
  ],
  6,
);
const SOURCE_SAID = [
  "The heart sends blood up the arteries of the neck to the brain.",
  "It can form on a plaque, as in the neck, and a piece can go up to the brain.",
  "It can form in the heart, as when its upper rooms quiver (atrial fibrillation).",
  "Or a small artery deep in the brain can thicken and close where it is.",
] as const;
const CARDS = { w: 2.96, apart: 3.16, x: -1.96, y0: -0.45, y1: 2.1 } as const;
const cardBox = (i: number): Box => [
  CARDS.x + i * CARDS.apart,
  CARDS.y0,
  CARDS.x + i * CARDS.apart + CARDS.w,
  CARDS.y1,
];
/** A vessel cut along its length, rising through a card. */
const cutVessel = (
  [x0, y0, x1, y1]: Box,
  half: number,
  wall: number,
): Element[] => {
  const x = (x0 + x1) / 2;
  const up = (w: number): P.Path => shut(box(x - w, y0, x + w, y1));
  return [
    path(up(half + wall), { key: "wall", fill: HUE.wall, stroke: null }),
    path(up(half), { key: "channel", fill: HUE.blood, stroke: null }),
    lines(
      [-half - wall, -half, half, half + wall].map((d): Vec[] => [
        [x + d, y0],
        [x + d, y1],
      ]),
      0.025,
      { key: "wallRim", stroke: HUE.wallRim },
    ),
  ];
};
const bump = (x: number, y: number, w: number, h: number): Vec[] => [
  [x, y - h],
  [x + w * 0.55, y - h * 0.62],
  [x + w, y - h * 0.1],
  [x + w * 0.86, y + h * 0.36],
  [x + w * 0.4, y + h * 0.74],
  [x, y + h],
];
function neckCard(b: Box): Element[] {
  const x = (b[0] + b[2]) / 2;
  const y = (b[1] + b[3]) / 2 - 0.25;
  const fat = bump(x - 0.72, y, 0.86, 0.86);
  return [
    ...cutVessel(b, 0.72, 0.2),
    soft([fat], HUE.plaque, { key: "fat", ...BEHIND }),
    rings([fat], HUE.plaqueRim, 0.03, { key: "fatRim" }),
    clots(
      "onPlaque",
      [
        [x + 0.2, y - 0.04],
        [x + 0.12, y + 0.3],
      ],
      0.17,
    ),
    clots("piece", [[x + 0.3, y + 1.0]], 0.13),
    arrow(
      "goesUp",
      [
        [x + 0.3, y + 1.18],
        [x + 0.3, y + 1.46],
      ],
      INK,
      0.045,
    ),
  ];
}
function heartCard(b: Box): Element[] {
  const [x, y] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const room: Vec[] = [
    [x - 1.1, y - 0.1],
    [x - 0.95, y + 0.55],
    [x - 0.35, y + 0.86],
    [x + 0.22, y + 0.72],
    [x + 0.42, y + 0.4],
    [x + 0.66, y + 0.52],
    [x + 0.98, y + 0.78],
    [x + 1.24, y + 0.6],
    [x + 1.16, y + 0.22],
    [x + 0.8, y + 0.02],
    [x + 0.44, y - 0.06],
    [x + 0.24, y - 0.6],
    [x - 0.4, y - 0.84],
    [x - 0.94, y - 0.62],
  ];
  return [
    soft([room], HUE.blood, { key: "room", ...BEHIND }),
    rings([room], HUE.heart, 0.16, { key: "roomWall" }),
    clots("inPouch", [[x + 0.94, y + 0.42]], 0.2),
    ...on("room", ["left", "atrium"], [x - 0.36, y + 0.12], "center", 0.25),
    ...on("pouch", ["a pouch"], [x + 0.88, y - 0.66], "center", 0.25),
  ];
}
function smallCard(b: Box): Element[] {
  const [x0, y0, x1, y1] = b;
  const x = (x0 + x1) / 2;
  const y = (y0 + y1) / 2;
  const thick = [-1, 1].map((d): Vec[] =>
    bump(0, 0, 0.27, 0.8).map(([u, v]) => [x + d * (0.3 - u), y + v]),
  );
  return [
    path(shut(box(x0, y0, x1, y1)), {
      key: "around",
      fill: HUE.brain,
      stroke: null,
      ...BEHIND,
    }),
    ...cutVessel(b, 0.3, 0.12),
    soft(thick, HUE.wall, { key: "thick", ...BEHIND }),
    clots("closed", [[x, y]], 0.12),
  ];
}
const SOURCES = [
  {
    key: "neck",
    name: "A plaque",
    share: CAUSES.plaque,
    where: ["in a large artery,", "as here in the neck"],
  },
  {
    key: "heartRoom",
    name: "The heart",
    share: CAUSES.heart,
    where: ["often a pouch of", "the left atrium"],
  },
  {
    key: "smallArtery",
    name: "A small artery",
    share: CAUSES.small,
    where: ["deep in the brain,", "shut where it is"],
  },
] as const;
const PICTURE = [neckCard, heartCard, smallCard];
function source({ step: t }: StrokeBuild): Element[] {
  const outline = through(HALF, 3).map(inBody);
  const other = through(flip(HALF), 3).map(inBody);
  const skin = between(
    [...outline, ...other.toReversed()],
    (p) => p[1],
    FRONT_CARD[1],
    100,
  );
  const heartLine = ORGANS.heart.map((p) => inBody([p[0], p[1]]));
  const both = [HALF_BRAIN, flip(HALF_BRAIN)].map((l) => l.map(inBody));
  const wire = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    ls.map((l) => l.map(inBody));
  // Each clot goes up as its step comes, and has lodged when it is there.
  const up = (n: number): number => clamp((t - n + 1) * 1.25 - 0.25);
  const goes = (key: string, n: number, line: readonly Vec[]): Element[] =>
    lit(key, comes(t, n), [
      path(P.polyline(line.map(inBody)), {
        key: "way",
        fill: null,
        stroke: HUE.clotRim,
        width: 0.035,
        dash: [0.08, 0.08],
      }),
      clots("lump", [inBody(along(line, up(n)))], 0.095),
    ]);
  return [
    group({ key: "person" }, [
      paper(FRONT_CARD),
      path(shut(skin), { key: "skin", fill: HUE.skin, stroke: null }),
      path(shut(skin), {
        key: "skinRim",
        fill: null,
        stroke: HUE.skinRim,
        width: 0.03,
        join: "round",
      }),
      soft(both, HUE.brain, { key: "inHead", ...BEHIND }),
      rings(both, HUE.brainEdge, 0.03, { key: "inHeadRim" }),
      soft([heartLine], HUE.heart, { key: "heart", ...BEHIND }),
      rings([heartLine], HUE.heartRim, 0.03, { key: "heartRim" }),
      strokes(wire([ARCH]), HUE.artery, 0.17, { key: "arch" }),
      strokes(wire([NECK, NECK_OTHER]), HUE.artery, 0.09, {
        key: "neckArtery",
      }),
      strokes(wire([...FORK, DEEP, flip(DEEP)]), HUE.artery, 0.05, {
        key: "smaller",
      }),
      frame(FRONT_CARD),
    ]),
    group({ key: "personSaid" }, [
      ...on("brainSaid", ["brain"], [-3.8, 2.4], "left"),
      ...on("neckSaid", ["arteries", "of the neck"], [-3.8, 1.0], "left"),
      ...on("heartSaid", ["heart"], [-4.56, -2.46], "center"),
    ]),
    ...goes("fromNeck", 1, FROM_NECK),
    ...goes("fromHeart", 2, FROM_HEART),
    ...lit("deepClot", comes(t, 3), [
      clots("lump", [inBody(DEEP.at(-1)!)], 0.06),
    ]),
    ...SOURCES.flatMap(({ key, name, share, where }, i) =>
      lit(key, comes(t, i + 1), [
        paper(cardBox(i)),
        ...PICTURE[i]!(cardBox(i)),
        frame(cardBox(i)),
        word(
          "name",
          name,
          [CARDS.x + i * CARDS.apart + CARDS.w / 2, 2.4],
          0.28,
        ),
        word(
          "share",
          `${share} in 100`,
          [CARDS.x + i * CARDS.apart + CARDS.w / 2, -0.98],
          0.34,
        ),
        ...small(
          "where",
          where,
          [CARDS.x + i * CARDS.apart + CARDS.w / 2, -1.36],
          "center",
        ),
      ]),
    ),
    ...lit("noneYet", leaves(t, 1), [
      ...small(
        "s",
        [
          "Most strokes are from a blocked artery. A clot that forms",
          "along this way can be carried up to the brain, and stick",
          "where the arteries get narrow.",
        ],
        [-1.96, 2.2],
        "left",
        0.29,
      ),
    ]),
    ...lit(
      "ofAll",
      comes(t, 1),
      small(
        "s",
        ["Shares of the strokes from a blocked artery:"],
        [-1.96, 2.86],
      ),
    ),
    ...lit(
      "shares",
      comes(t, 3),
      small(
        "s",
        [
          `In about ${CAUSES.unsettled} in 100 the cause isn't settled, and ${CAUSES.other} in 100 have another. Each`,
          "share was worked out by itself from 65 studies, so they don't add up to",
          "100, and they differ from place to place.",
        ],
        [-1.96, -2.25],
      ),
    ),
    ...says(t, SOURCE_SAID, "Where the clot comes from"),
  ];
}

// ----- Why minutes matter ---------------------------------------------------------------------

const TIMED: Placed = { at: [-4.6, 0.28], px: 0.0061 };
/** How many hours have gone by without blood. */
export const hoursAt = (step: number): number => {
  const t = clamp(step, 0, 3);
  const i = Math.min(2, Math.floor(t));
  return lerp(HOURS[i]!, HOURS[i + 1]!, t - i);
};
const MINUTES_SAID = [
  "The artery has just closed. What it fed stops working, but isn't lost yet.",
  "After 1 hour: the lost part grows from the middle of the starved part.",
  "After 3 hours: less is left to save.",
  "After 10 hours, if no blood came back: all of it is lost.",
  "If the blood had come back after 1 hour: the rest could be saved.",
] as const;
const millions = (n: number): string =>
  n >= 1e9
    ? `${(n / 1e9).toFixed(1)} billion`
    : `${Math.round(n / 1e6)} million`;
const LOSS = { x: -0.75, w: 7.6, y: 1.22, h: 0.34 } as const;
const GROWN = { x: 2.75, w: 3.3, y: -1.08, h: 0.26, apart: 0.44 } as const;
const GROWN_SAID = [
  "slowest quarter: up to",
  "the middle person",
  "fastest quarter: from",
] as const;
function minutes({ step: t }: StrokeBuild): Element[] {
  const back = comes(t, 4);
  const gone = hoursAt(t) / TYPICAL.hours;
  const end = LOSS.x + LOSS.w * lerp(gone, HOURS[1] / TYPICAL.hours, back);
  const { x, y, w, h } = LOSS;
  const hour = Math.round(t);
  // Once nothing is starved, "lost" moves up to where that was said.
  const lostX = lerp(-3.35, -7.1, clamp((t - 2.7) / 0.3));
  return [
    group({ key: "timed" }, [
      ...base(TIMED),
      ...lit("without", 1 - back, harm(TIMED, { starved: 1, lost: gone })),
      ...lit("again", back, harm(TIMED, { lost: 0.1 })),
      ...vessels(TIMED, { shut: 1 - back, starved: 1 - back }),
    ]),
    group({ key: "key" }, [
      ...lit("starvedSaid", (1 - back) * clamp((2.7 - t) * 4), [
        dots([[-7.1, -2.46, 0.11]], HUE.starved, { key: "dot" }),
        ...small("s", ["starved: can still be saved"], [-6.85, -2.52]),
      ]),
      ...lit("lostSaid", t >= 3.5 ? 1 : clamp(t * 2), [
        dots([[lostX, -2.46, 0.11]], HUE.lost, { key: "dot" }),
        hoops([[lostX, -2.46, 0.11]], HUE.said, 0.025, { key: "dotRim" }),
        ...small("s", ["lost"], [lostX + 0.25, -2.52]),
      ]),
      ...small("example", ["The areas are an example."], [-7.2, -3.0]),
    ]),
    group({ key: "cells" }, [
      ...small(
        "of",
        ["Nerve cells lost, worked out for a typical large stroke:"],
        [x, 2.4],
        "left",
        0.27,
      ),
      path(shut(box(x, y, x + w, y + h)), {
        key: "all",
        fill: null,
        stroke: HUE.said,
        width: 0.025,
      }),
      ...(end - x < 0.01 ? [] : [...block("gone", [x, y, end, y + h])]),
      ...HOURS.slice(1).map((n) =>
        lines(
          [
            [
              [x + (w * n) / 10, y - 0.05],
              [x + (w * n) / 10, y - 0.14],
            ],
          ],
          0.025,
          { key: `tick${n}` },
        ),
      ),
      ...HOURS.slice(1).map((n) =>
        word(
          `hour${n}`,
          n === 1 ? "1 hour" : n === 10 ? "10 hours" : "3 hours",
          [x + (w * n) / 10, y - 0.36],
          0.25,
          n === 10 ? "right" : "center",
        ),
      ),
      word(
        "count",
        hour === 0
          ? "none yet"
          : millions(TYPICAL.hour * (hour === 4 ? 1 : HOURS[hour]!)),
        [x, 1.82],
        0.38,
        "left",
      ),
    ]),
    ...small(
      "minute",
      [
        "On average 1.9 million a minute. That is an estimate, from the size of",
        "such strokes and how long they go on. Nobody counted the cells.",
      ],
      [x, 0.33],
    ),
    ...lit("speeds", comes(t, 2), [
      ...small(
        "of",
        [
          "It isn't the same for everyone. Brain lost in an hour, measured by",
          "scans in 65 people:",
        ],
        [x, -0.5],
      ),
      ...GROWTH.flatMap((v, i) => {
        const at = GROWN.y - 0.12 - i * GROWN.apart;
        const long = (GROWN.w * v) / GROWTH[2];
        return [
          word(
            `who${i}`,
            GROWN_SAID[i]!,
            [GROWN.x - 0.2, at - 0.08],
            0.25,
            "right",
          ),
          ...block(`bar${i}`, [
            GROWN.x,
            at - GROWN.h / 2,
            GROWN.x + long,
            at + GROWN.h / 2,
          ]),
          word(
            `much${i}`,
            `${v} mL`,
            [GROWN.x + long + 0.15, at - 0.08],
            0.25,
            "left",
          ),
        ];
      }),
    ]),
    ...lit(
      "noTime",
      comes(t, 3),
      small(
        "s",
        [
          "Nobody can tell from outside how fast it is going, so there is",
          "no safe time to wait.",
        ],
        [x, -2.65],
      ),
    ),
    ...says(t, MINUTES_SAID, "Why minutes matter"),
  ];
}

// ----- A person ------------------------------------------------------------------------------------

interface Pose {
  /** How far each arm has sunk, and how far each side of the mouth, 0 to 1: the person's own right and left. */
  readonly right?: number;
  readonly left?: number;
  readonly head?: number;
}
/** Facing us, both arms held out: their right is on our left. */
const PERSON = {
  shoulder: [0.56, 0.3],
  upper: 0.62,
  fore: 0.6,
  head: [0, 1.22],
} as const;
export function armLine(side: "right" | "left", sunk: number): Vec[] {
  const d = side === "right" ? -1 : 1;
  const [sx, sy] = PERSON.shoulder;
  const a = lerp(0.1, -0.85, sunk);
  const b = lerp(0.16, -1.25, sunk);
  const elbow: Vec = [
    d * (sx + PERSON.upper * libm.cos(a)),
    sy + PERSON.upper * libm.sin(a),
  ];
  return [
    [d * sx, sy],
    elbow,
    [
      elbow[0] + d * PERSON.fore * libm.cos(b),
      elbow[1] + PERSON.fore * libm.sin(b),
    ],
  ];
}
const TORSO: readonly Vec[] = [
  [-0.3, 0.56],
  [0, 0.52],
  [0.3, 0.56],
  [0.62, 0.42],
  [0.62, 0.1],
  [0.5, -0.3],
  [0.48, -0.78],
  [0.3, -0.9],
  [0, -0.92],
  [-0.3, -0.9],
  [-0.48, -0.78],
  [-0.5, -0.3],
  [-0.62, 0.1],
  [-0.62, 0.42],
];
const HEAD: readonly Vec[] = [
  [0, 0.52],
  [0.28, 0.44],
  [0.42, 0.14],
  [0.4, -0.16],
  [0.26, -0.42],
  [0, -0.54],
  [-0.26, -0.42],
  [-0.4, -0.16],
  [-0.42, 0.14],
  [-0.28, 0.44],
];
/** A face about its own middle, one side of the mouth and an eyelid lower by as much as it droops. */
const faceOf = (
  to: (p: Vec) => Vec,
  k: number,
  { right = 0, left = 0 }: Pose,
  hair = true,
): Element[] => {
  const mouth: Vec[] = [
    [-0.2, lerp(-0.19, -0.31, right)],
    [-0.1, lerp(-0.26, -0.27, right)],
    [0, -0.27],
    [0.1, lerp(-0.26, -0.27, left)],
    [0.2, lerp(-0.19, -0.31, left)],
  ];
  return [
    soft([HEAD.map(to)], HUE.skin, { key: "headSkin", ...BEHIND }),
    rings([HEAD.map(to)], HUE.skinRim, 0.03, { key: "headRim" }),
    ...(hair
      ? [
          soft(
            [
              (
                [
                  [-0.43, 0.08],
                  [-0.42, 0.36],
                  [-0.2, 0.57],
                  [0, 0.6],
                  [0.2, 0.57],
                  [0.42, 0.36],
                  [0.43, 0.08],
                  [0.34, 0.24],
                  [0.1, 0.33],
                  [-0.16, 0.32],
                  [-0.34, 0.24],
                ] satisfies Vec[]
              ).map(to),
            ],
            HUE.hair,
            { key: "hair", ...BEHIND },
          ),
        ]
      : []),
    dots(
      ([-1, 1] as const).map((d): [number, number, number] => {
        const [x, y] = to([d * 0.16, 0.0 - 0.03 * (d < 0 ? right : left)]);
        return [x, y, 0.04 * k];
      }),
      HUE.hair,
      { key: "eyes", ...BEHIND },
    ),
    strokes([mouth.map(to)], HUE.skinRim, 0.045 * k, { key: "mouth" }),
  ];
};
function person(
  key: string,
  [x, y]: Vec,
  k: number,
  pose: Pose = {},
  hair = true,
): Element {
  const to = ([u, v]: Vec): Vec => [x + u * k, y + v * k];
  const big = pose.head ?? 1;
  const inHead = ([u, v]: Vec): Vec =>
    to([PERSON.head[0] + u * big, PERSON.head[1] + (big - 1) * 0.5 + v * big]);
  const arms = (["right", "left"] as const).map((s) =>
    armLine(s, pose[s] ?? 0),
  );
  const line = (ls: readonly (readonly Vec[])[]): P.Path =>
    ls.flatMap((l) => P.polyline(l.map(to)));
  const pen = { fill: null, cap: "round", join: "round" } as const;
  const sleeves = arms.map(([a, b]) => [a!, b!]);
  const fore = arms.map((l) => l.slice(1));
  return group({ key }, [
    path(line(fore), {
      key: "armRim",
      ...pen,
      stroke: HUE.skinRim,
      width: 0.23 * k + 0.05,
    }),
    path(line(fore), {
      key: "arms",
      ...pen,
      stroke: HUE.skin,
      width: 0.23 * k,
    }),
    path(
      line([
        [
          [0, 0.42],
          [0, 0.86],
        ],
      ]),
      { key: "neck", ...pen, stroke: HUE.skin, width: 0.3 * k },
    ),
    path(line(sleeves), {
      key: "sleeveRim",
      ...pen,
      stroke: HUE.shirtRim,
      width: 0.28 * k + 0.05,
    }),
    rings([TORSO.map(to)], HUE.shirtRim, 0.05, { key: "shirtRim" }),
    path(line(sleeves), {
      key: "sleeves",
      ...pen,
      stroke: HUE.shirt,
      width: 0.28 * k,
    }),
    soft([TORSO.map(to)], HUE.shirt, { key: "shirt", ...BEHIND }),
    ...faceOf(inHead, k * big, pose, hair),
  ]);
}

// ----- The signs -------------------------------------------------------------------------------------

const MAPPED: Placed = { at: [-4.85, 0.36], px: 0.0053 };
interface Sign {
  readonly key: string;
  readonly name: string;
  readonly line: string;
  readonly hue: string;
  readonly from: number;
  readonly areas: readonly (readonly Vec[])[];
  /** Where its line leaves the brain, where that ends, and its words. */
  readonly spot: Vec;
  readonly to: Vec;
  readonly said: string;
}
export const SIGNS: readonly Sign[] = [
  {
    key: "faceSign",
    name: "Face",
    line: "One side droops or is numb. Ask for a smile.",
    hue: HUE.face,
    from: 0,
    areas: [FACE_AREA],
    spot: [440, 300],
    to: [280, -8],
    said: "moves the face",
  },
  {
    key: "armSign",
    name: "Arm",
    line: "One arm is weak or numb. Ask them to raise both.",
    hue: HUE.arm,
    from: 1,
    areas: [ARM_AREA],
    spot: [500, 180],
    to: [760, -8],
    said: "moves the arm",
  },
  {
    key: "speechSign",
    name: "Speech",
    line: "Slurred, strange or missing words. Ask for a sentence.",
    hue: HUE.speech,
    from: 2,
    areas: SPEECH,
    spot: [250, 410],
    to: [150, 590],
    said: "speech",
  },
  {
    key: "balanceSign",
    name: "Balance",
    line: "Sudden dizziness, or trouble walking.",
    hue: HUE.balance,
    from: 3,
    areas: BALANCE,
    spot: [760, 720],
    to: [820, 830],
    said: "balance",
  },
  {
    key: "eyesSign",
    name: "Eyes",
    line: "Sudden loss of sight, in one eye or both.",
    hue: HUE.eyes,
    from: 3,
    areas: [SIGHT],
    spot: [905, 560],
    to: [925, 700],
    said: "sight",
  },
];
const SIGNS_SAID = [
  "They come suddenly. Which ones a person has depends on where the blood is missing.",
  "They come suddenly. Which ones a person has depends on where the blood is missing.",
  "They come suddenly. Which ones a person has depends on where the blood is missing.",
  "They come suddenly. Which ones a person has depends on where the blood is missing.",
  "Any one of them is enough to call. A sudden, severe headache can be a sign too.",
] as const;
const signRow = (i: number): number => 2.42 - i * 0.93;
const ICON = { x: -0.95, w: 0.72, h: 0.39 } as const;
/** A tile with round corners. */
const tile = (y: number): Vec[] =>
  Array.from({ length: 24 }, (_, i): Vec => {
    const [c, n] = [libm.cos((i / 24) * TAU), libm.sin((i / 24) * TAU)];
    const far = Math.sqrt(Math.sqrt(1 / (c * c * c * c + n * n * n * n)));
    return [ICON.x + ICON.w * c * far, y + ICON.h * n * far];
  });
const icon = (i: number, y: number): Element[] => {
  const at = (p: Vec): Vec => [ICON.x + p[0], y + p[1]];
  switch (i) {
    case 0:
      return faceOf(([u, v]) => at([u * 0.55, v * 0.55 - 0.01]), 0.55, {
        right: 1,
      });
    case 1:
      return [person("both", at([0, -0.09]), 0.235, { right: 1 })];
    case 2: {
      const bubble = (
        [
          [-0.36, 0.06],
          [-0.26, 0.28],
          [0, 0.33],
          [0.26, 0.28],
          [0.36, 0.06],
          [0.26, -0.15],
          [0.02, -0.2],
          [-0.22, -0.34],
          [-0.2, -0.17],
        ] satisfies Vec[]
      ).map(at);
      return [
        soft([bubble], HUE.bone, { key: "bubble", ...BEHIND }),
        rings([bubble], HUE.speech, 0.035, { key: "bubbleRim" }),
        strokes(
          [
            (
              [
                [-0.22, 0.08],
                [-0.14, 0.15],
                [-0.06, 0.0],
                [0.03, 0.17],
                [0.1, 0.02],
                [0.16, 0.1],
                [0.23, 0.05],
              ] satisfies Vec[]
            ).map(at),
          ],
          HUE.speech,
          0.045,
          { key: "scrawl" },
        ),
      ];
    }
    case 3:
      return [
        group({ key: "sways", at: at([0.06, -0.08]), rotate: -18 }, [
          person("tips", [0, 0], 0.22, {}),
        ]),
        strokes(
          [
            [at([-0.42, 0.14]), at([-0.36, 0.23]), at([-0.26, 0.28])],
            [at([0.36, 0.27]), at([0.46, 0.21]), at([0.51, 0.11])],
          ],
          HUE.balance,
          0.04,
          { key: "swing" },
        ),
      ];
    default: {
      const eye = (
        [
          [-0.38, 0],
          [-0.2, 0.18],
          [0, 0.23],
          [0.2, 0.18],
          [0.38, 0],
          [0.2, -0.18],
          [0, -0.23],
          [-0.2, -0.18],
        ] satisfies Vec[]
      ).map(at);
      return [
        soft([eye], HUE.bone, { key: "white", ...BEHIND }),
        dots([[...at([0, 0]), 0.16]], HUE.eyes, { key: "iris", ...BEHIND }),
        dots([[...at([0, 0]), 0.075]], INK, { key: "pupil", ...BEHIND }),
        rings([eye], HUE.skinRim, 0.035, { key: "lids" }),
      ];
    }
  }
};
function signs({ step: t }: StrokeBuild): Element[] {
  const to = onPage(MAPPED);
  return [
    group({ key: "map" }, [
      ...base(MAPPED),
      ...SIGNS.flatMap((s) =>
        lit(`${s.key}Area`, comes(t, s.from), [
          facets(
            s.areas.map((l) => l.map(to)),
            s.hue,
            { key: "area", ...BEHIND },
          ),
        ]),
      ),
      ...SIGNS.flatMap((s) =>
        lit(`${s.key}Leads`, comes(t, s.from), [
          lines([[to(s.spot), to(s.to)]], 0.03, {
            key: "leads",
            stroke: s.hue,
          }),
          dots([[...to(s.spot), 0.06]], HUE.bone, { key: "spot", ...BEHIND }),
        ]),
      ),
    ]),
    ...SIGNS.flatMap((s) => {
      const [x, y] = to(s.to);
      const above = s.to[1] < 0;
      return lit(`${s.key}Said`, comes(t, s.from), [
        word("said", s.said, [x, above ? y + 0.2 : y - 0.22], 0.25),
      ]);
    }),
    ...SIGNS.flatMap((s, i) => {
      const y = signRow(i);
      return lit(s.key, comes(t, s.from), [
        soft([tile(y)], HUE.card, { key: "tile", ...BEHIND }),
        ...icon(i, y),
        rings([tile(y)], s.hue, 0.06, { key: "ring" }),
        word("name", s.name, [0.02, y + 0.13], 0.31, "left"),
        ...small("line", [s.line], [0.02, y - 0.27]),
      ]);
    }),
    ...lit(
      "missed",
      comes(t, 3),
      small(
        "s",
        [
          `Of 736 people with a blocked artery, ${MISSED.without} in 100 had`,
          "no sign in the face, arm or speech. Looking at",
          `balance and eyes too, ${MISSED.with} in 100 had none.`,
        ],
        [-7.4, -2.58],
      ),
    ),
    ...lit("call", comes(t, 4), [
      ...block("ground", [-1.0, -3.2, 7.4, -2.0]),
      word(
        "say",
        "Call the emergency number at once,",
        [3.2, -2.5],
        0.36,
        "center",
        HUE.bone,
      ),
      word(
        "even",
        "even if the signs go away.",
        [3.2, -2.98],
        0.36,
        "center",
        HUE.bone,
      ),
    ]),
    ...says(
      t,
      SIGNS_SAID,
      "The signs, and which part of the brain they come from",
    ),
  ];
}

// ----- Why one side ----------------------------------------------------------------------------------------

const FACING_CARD: Box = [-7.4, -3.2, 0.45, 2.95];
const FACING = { at: [-3.475, -1.34], k: 1.85, head: 1.42 } as const;
const inFacing = ([u, v]: Vec): Vec => [
  FACING.at[0] + u * FACING.k,
  FACING.at[1] + v * FACING.k,
];
const HEAD_AT: Vec = [0, PERSON.head[1] + (FACING.head - 1) * 0.5];
/** A place in the head, in the face's own measure. */
const inHead = ([u, v]: Vec): Vec =>
  inFacing([HEAD_AT[0] + u * FACING.head, HEAD_AT[1] + v * FACING.head]);
const HALF_SEEN: readonly Vec[] = [
  [0.015, 0.47],
  [0.12, 0.49],
  [0.26, 0.41],
  [0.36, 0.25],
  [0.35, 0.12],
  [0.22, 0.07],
  [0.06, 0.09],
  [0.015, 0.12],
];
const GYRI: readonly (readonly Vec[])[] = [
  [
    [0.07, 0.42],
    [0.12, 0.34],
    [0.06, 0.26],
    [0.1, 0.17],
  ],
  [
    [0.18, 0.43],
    [0.19, 0.33],
    [0.26, 0.28],
  ],
  [
    [0.17, 0.25],
    [0.22, 0.17],
    [0.31, 0.17],
  ],
];
const STRUCK: readonly Vec[] = [
  [0.1, 0.4],
  [0.2, 0.42],
  [0.29, 0.33],
  [0.31, 0.21],
  [0.23, 0.15],
  [0.13, 0.19],
  [0.09, 0.29],
];
/** From one half of the brain, across at its base, to the other side's hand and mouth. */
const crossing = (
  from: "left" | "right",
  sunk: number,
): { arm: Vec[]; face: Vec[] } => {
  const d = from === "left" ? 1 : -1;
  const [shoulder, elbow, hand] = armLine(
    from === "left" ? "right" : "left",
    sunk,
  );
  return {
    arm: through(
      [
        inHead([d * 0.2, 0.32]),
        inHead([d * 0.08, 0.1]),
        inHead([d * 0.05, -0.36]),
        inFacing([d * 0.04, 0.6]),
        inFacing([-d * 0.1, 0.38]),
        inFacing([shoulder![0], shoulder![1]]),
        inFacing(elbow!),
        inFacing([
          lerp(elbow![0], hand![0], 0.94),
          lerp(elbow![1], hand![1], 0.94),
        ]),
      ],
      6,
    ),
    face: through(
      [
        inHead([d * 0.25, 0.22]),
        inHead([d * 0.06, 0.03]),
        inHead([-d * 0.08, -0.1]),
        inHead([-d * 0.19, lerp(-0.17, -0.28, sunk)]),
      ],
      6,
    ),
  };
};
const SIDES_SAID = [
  "Each half of the brain moves the other side of the body.",
  "A stroke in the left half weakens the right side.",
  "A stroke in the right half weakens the left side.",
] as const;
function sides({ step: t }: StrokeBuild): Element[] {
  // The first lets go before the second takes hold.
  const left = t <= 1 ? comes(t, 1) : 1 - clamp((t - 1) * 2);
  const right = clamp((t - 1.5) * 2);
  const both = [HALF_SEEN, flip(HALF_SEEN)].map((l) => l.map(inHead));
  const ways = [crossing("left", left), crossing("right", right)] as const;
  const works = [1 - left, 1 - right] as const;
  const wire = (
    key: string,
    line: Vec[],
    hue: string,
    k: number,
  ): Element[] => [
    path(P.polyline(line), {
      key,
      fill: null,
      stroke: mix("#b9b2aa", hue, k),
      width: 0.075,
      cap: "round",
      join: "round",
    }),
  ];
  return [
    group({ key: "facing" }, [
      paper(FACING_CARD),
      person(
        "body",
        [FACING.at[0], FACING.at[1]],
        FACING.k,
        { right: left, left: right, head: FACING.head },
        false,
      ),
      soft(both, HUE.brain, { key: "halves", ...BEHIND }),
      rings(both, HUE.brainEdge, 0.035, { key: "halvesRim" }),
      strokes(
        [...GYRI, ...GYRI.map(flip)].map((l) => l.map(inHead)),
        HUE.brainShade,
        0.05,
        { key: "gyri" },
      ),
      ...lit("leftStroke", left, [
        soft([STRUCK.map(inHead)], HUE.starved, { key: "hit", ...BEHIND }),
      ]),
      ...lit("rightStroke", right, [
        soft([flip(STRUCK).map(inHead)], HUE.starved, {
          key: "hit",
          ...BEHIND,
        }),
      ]),
      ...wire("rightArmWay", ways[0].arm, HUE.arm, works[0]),
      ...wire("leftArmWay", ways[1].arm, HUE.arm, works[1]),
      ...wire("rightFaceWay", ways[0].face, HUE.face, works[0]),
      ...wire("leftFaceWay", ways[1].face, HUE.face, works[1]),
      frame(FACING_CARD),
    ]),
    group({ key: "facingSaid" }, [
      ...on("theirRight", ["their right"], [-7.15, 2.6], "left"),
      ...on("theirLeft", ["their left"], [0.2, 2.6], "right"),
      ...on("rightHalf", ["right half"], [-4.8, 1.95], "right"),
      ...on("leftHalf", ["left half"], [-2.15, 1.95], "left"),
    ]),
    group({ key: "wires" }, [
      lines(
        [
          [
            [0.85, 2.56],
            [1.3, 2.56],
          ],
        ],
        0.075,
        { key: "armLine", stroke: HUE.arm },
      ),
      ...small("armSaid", ["nerve fibers to an arm"], [1.45, 2.48]),
      lines(
        [
          [
            [0.85, 2.16],
            [1.3, 2.16],
          ],
        ],
        0.075,
        { key: "faceLine", stroke: HUE.face },
      ),
      ...small("faceSaid", ["to one side of the face"], [1.45, 2.08]),
    ]),
    ...told(
      t,
      [
        [
          "Most of the fibers that move the body cross over",
          "where the brain meets the spinal cord. So what",
          "each half sends goes to the other side.",
        ],
        [
          "With part of the left half starved, the right arm",
          "sinks and the right side of the face droops.",
          "Speech can go too. It was mostly on the left in 96",
          "of 100 strongly right-handed people who were",
          "tested, and in 73 of 100 strongly left-handed ones.",
        ],
        [
          "With part of the right half starved, it is the left",
          "arm and the left side of the face.",
        ],
      ],
      [0.85, 1.35],
    ),
    ...says(t, SIDES_SAID, "Why the signs are on one side"),
  ];
}

// ----- A TIA --------------------------------------------------------------------------------------------------

const BRIEF: Placed = { at: [-5.35, 0.62], px: 0.0042 };
const TIA_SAID = [
  "Blood reaches the whole brain.",
  "A clot blocks an artery, and the signs of a stroke come on.",
  "The clot breaks up, blood comes back, and the signs go away, often within minutes.",
  "It is a warning: a stroke can follow, and soon.",
] as const;
const FIELD = { x: 0.62, y: 2.12, wide: 50, apart: 0.135, r: 0.052 } as const;
function tia({ step: t }: StrokeBuild): Element[] {
  const starved = t <= 1 ? comes(t, 1) : 1 - clamp((t - 1) * 1.6 - 0.2);
  const broken = t > 1 ? 1 - starved : 0;
  const to = onPage(BRIEF);
  const people = rows(
    AFTER_TIA.all,
    FIELD.wide,
    [FIELD.x, FIELD.y],
    FIELD.apart,
  );
  const late = comes(t, 3);
  return [
    group({ key: "brief" }, [
      ...base(BRIEF),
      ...harm(BRIEF, { starved }),
      ...vessels(BRIEF, { shut: starved, starved }),
      ...(broken > 0.02 && broken < 0.98
        ? [
            group({ key: "bits", opacity: 1 - broken }, [
              clots(
                "bit",
                [0.3, 0.55, 0.85].map((s) => to(along(PAST, s * broken))),
                0.05,
              ),
            ]),
          ]
        : []),
    ]),
    group({ key: "signsNow" }, [
      person("them", [-1.62, 0.45], 0.8, { right: starved }),
    ]),
    ...small(
      "now",
      [
        Math.round(t) === 1
          ? "signs of a stroke"
          : t < 1
            ? "no signs"
            : "the signs are gone",
      ],
      [-1.62, -0.85],
      "center",
    ),
    ...told(
      t < 2.3 ? Math.min(t, 2) : 2,
      [
        [],
        ["While it lasts, nobody can tell it from a stroke. So call at once."],
        [
          "A TIA (transient ischemic attack) comes from a short blockage, with no lasting damage",
          "seen on a scan. The signs are gone, but the risk of a stroke is not.",
        ],
      ],
      [-7.4, -1.6],
    ),
    ...lit("after", late, [
      ...small(
        "of",
        [`Of ${AFTER_TIA.all.toLocaleString("en-US")} people who had a TIA`],
        [FIELD.x - 0.06, 2.6],
        "left",
        0.28,
      ),
      ...beads("within2", people.slice(0, AFTER_TIA.two), FIELD.r, HUE.clot),
      ...beads(
        "within90",
        people.slice(AFTER_TIA.two, AFTER_TIA.ninety),
        FIELD.r,
        HUE.later,
      ),
      ...beads("without", people.slice(AFTER_TIA.ninety), FIELD.r, HUE.quiet),
      dots([[FIELD.x + 0.05, -0.84, 0.1]], HUE.clot, { key: "dot2" }),
      ...small(
        "s2",
        [`${AFTER_TIA.two} had a stroke within 2 days,`],
        [FIELD.x + 0.3, -0.9],
      ),
      dots([[FIELD.x + 0.05, -1.24, 0.1]], HUE.later, { key: "dot90" }),
      ...small(
        "s90",
        [`and ${AFTER_TIA.ninety - AFTER_TIA.two} more within 90 days.`],
        [FIELD.x + 0.3, -1.3],
      ),
    ]),
    ...says(t, TIA_SAID, "A TIA: blocked for a short time"),
  ];
}

// ----- In the hospital -----------------------------------------------------------------------------------------

const SKULL: readonly Vec[] = [
  [0, 1.12],
  [0.5, 1.0],
  [0.82, 0.55],
  [0.9, -0.1],
  [0.76, -0.72],
  [0.4, -1.08],
  [0, -1.16],
  [-0.4, -1.08],
  [-0.76, -0.72],
  [-0.9, -0.1],
  [-0.82, 0.55],
  [-0.5, 1.0],
];
/** The fluid in the middle of the brain, dark in a scan. */
const FLUID: readonly (readonly Vec[])[] = [
  [
    [0.05, 0.36],
    [0.2, 0.46],
    [0.24, 0.3],
    [0.12, 0.08],
    [0.16, -0.18],
    [0.3, -0.42],
    [0.18, -0.4],
    [0.06, -0.14],
  ],
];
const FURROWS: readonly (readonly Vec[])[] = [
  [
    [0.03, 0.92],
    [0.02, 0.62],
  ],
  [
    [0.03, -0.62],
    [0.02, -0.94],
  ],
  [
    [0.72, 0.36],
    [0.5, 0.24],
    [0.4, 0.06],
  ],
  [
    [0.44, 0.84],
    [0.36, 0.66],
  ],
  [
    [0.76, -0.28],
    [0.6, -0.3],
  ],
  [
    [0.5, -0.84],
    [0.42, -0.66],
  ],
];
const scan = (
  key: string,
  [x, y]: Vec,
  k: number,
  bleeds: boolean,
): Element => {
  const to =
    (grow = 1) =>
    ([u, v]: Vec): Vec => [x + u * k * grow, y + v * k * grow];
  const two = (ls: readonly (readonly Vec[])[]): Vec[][] =>
    [...ls, ...ls.map(flip)].map((l) => l.map(to()));
  return group({ key }, [
    paper([x - 1.3 * k, y - 1.36 * k, x + 1.3 * k, y + 1.36 * k], HUE.scan),
    soft([SKULL.map(to(1.08))], HUE.bone, { key: "skull", ...BEHIND }),
    soft([SKULL.map(to(0.97))], HUE.scanBrain, { key: "slice", ...BEHIND }),
    strokes(two(FURROWS), HUE.scanDark, 0.04 * k, { key: "furrows" }),
    soft(two(FLUID), HUE.scanDark, { key: "fluid", ...BEHIND }),
    ...(bleeds
      ? [
          soft(
            [
              BURST.map(([u, v]): Vec =>
                to()([0.47 + u * 0.25, 0.0 + v * 0.3]),
              ),
            ],
            HUE.bone,
            { key: "bright", ...BEHIND },
          ),
        ]
      : []),
    frame([x - 1.3 * k, y - 1.36 * k, x + 1.3 * k, y + 1.36 * k]),
  ]);
};
const HOSPITAL_SAID = [
  "First a scan. The two kinds look alike from outside, and need opposite care.",
  "A blocked artery: a drug that helps to dissolve the clot.",
  "In some people, a thin tube goes up the artery and pulls the clot out.",
  "A bleed: help to stop it, and to ease the pressure.",
] as const;
const TREAT = [
  [-4.55, 0.35, -1.75, 2.3],
  [-1.35, 0.35, 1.45, 2.3],
] as const satisfies readonly Box[];
const across = ([x0, y0, x1, y1]: Box, half: number): Element[] => {
  const y = (y0 + y1) / 2;
  const w = half + 0.17;
  return [
    path(shut(box(x0, y - w, x1, y + w)), {
      key: "wall",
      fill: HUE.wall,
      stroke: null,
    }),
    path(shut(box(x0, y - half, x1, y + half)), {
      key: "channel",
      fill: HUE.blood,
      stroke: null,
    }),
    lines(
      [-w, -half, half, w].map((d): Vec[] => [
        [x0, y + d],
        [x1, y + d],
      ]),
      0.025,
      { key: "wallRim", stroke: HUE.wallRim },
    ),
  ];
};
function drugCard(b: Box): Element[] {
  const y = (b[1] + b[3]) / 2;
  const x = b[0] + 1.75;
  const drug: Vec[] = [
    [-1.45, 0.2],
    [-1.2, -0.12],
    [-0.95, 0.26],
    [-0.75, -0.24],
    [-0.62, 0.08],
    [-0.42, 0.36],
    [-0.4, -0.32],
  ].map(([u, v]): Vec => [x + u!, y + v!]);
  return [
    ...across(b, 0.48),
    clots("frays", [[x, y]], 0.32),
    clots(
      "crumbs",
      [
        [x + 0.5, y + 0.2],
        [x + 0.62, y - 0.16],
        [x + 0.82, y + 0.05],
      ],
      0.07,
    ),
    dots(
      drug.map(([u, v]) => [u, v, 0.07] as const),
      HUE.drug,
      { key: "drug", ...BEHIND },
    ),
  ];
}
function tubeCard(b: Box): Element[] {
  const y = (b[1] + b[3]) / 2;
  const x = b[0] + 1.75;
  const mesh: Vec[][] = [-1, 1].map((d) =>
    Array.from({ length: 13 }, (_, i): Vec => [
      x - 0.5 + i * 0.083,
      y + d * 0.24 * libm.sin((i / 12) * TAU * 1.5),
    ]),
  );
  return [
    ...across(b, 0.48),
    clots("caught", [[x, y]], 0.3),
    strokes(mesh, HUE.tool, 0.045, { key: "mesh" }),
    strokes(
      [
        [
          [x - 0.9, y],
          [x - 0.5, y],
        ],
      ],
      HUE.tool,
      0.045,
      { key: "wire" },
    ),
    ...tubes(
      [
        [
          [b[0], y],
          [x - 0.85, y],
        ],
      ],
      0.3,
      0.05,
      { membrane: HUE.tool, lumen: HUE.bone },
      { cap: "butt" },
    ),
    arrow(
      "pulls",
      [
        [x + 0.55, y + 0.37],
        [x - 0.55, y + 0.37],
      ],
      INK,
      0.045,
    ),
  ];
}
function hospital({ step: t }: StrokeBuild): Element[] {
  const [drug, tube, bleedCare] = [comes(t, 1), comes(t, 2), comes(t, 3)];
  const mid = (b: Box): number => (b[0] + b[2]) / 2;
  return [
    scan("scanBlocked", [-6.15, 1.32], 0.72, false),
    scan("scanBleed", [3.15, 1.32], 0.72, true),
    word("blockedName", "Blocked", [-6.15, 2.6], 0.3),
    word("bleedName", "Bleed", [3.15, 2.6], 0.3),
    lines(
      [
        [
          [1.83, 2.75],
          [1.83, -3.1],
        ],
      ],
      0.025,
      { key: "between" },
    ),
    ...small(
      "looks",
      ["Early on, a CT", "scan can look", "almost as usual."],
      [-7.1, 0.0],
    ),
    ...small(
      "shows",
      ["Fresh blood", "shows up bright", "at once."],
      [4.3, 2.0],
    ),
    ...lit("dissolves", drug, [
      paper(TREAT[0]),
      ...drugCard(TREAT[0]),
      frame(TREAT[0]),
      word("name", "The drug", [mid(TREAT[0]), 2.6], 0.3),
    ]),
    ...lit("pullsOut", tube, [
      paper(TREAT[1]),
      ...tubeCard(TREAT[1]),
      frame(TREAT[1]),
      word("name", "The tube", [mid(TREAT[1]), 2.6], 0.3),
    ]),
    ...lit(
      "drugSaid",
      drug,
      small(
        "s",
        [
          "Given into a vein. It can",
          "cause bleeding, so a",
          "bleed is ruled out first.",
        ],
        [-4.55, 0.0],
      ),
    ),
    ...lit(
      "meshSaid",
      tube,
      small(
        "s",
        ["A wire mesh catches", "the clot, and both", "are pulled out."],
        [-1.35, 0.0],
      ),
    ),
    ...lit(
      "tubeSaid",
      tube,
      small(
        "s",
        [
          `Sooner is better: of 100 people whose artery was opened this way,`,
          `about ${EACH_HOUR} fewer were living independently 3 months later for`,
          "each hour it had taken.",
        ],
        [-7.1, -1.7],
      ),
    ),
    ...lit(
      "bleedCare",
      bleedCare,
      small(
        "s",
        [
          "Drugs lower the blood pressure.",
          "If a blood thinner was taken, it is stopped,",
          "and its effect may be reversed.",
          "",
          "Surgery, in some people, stops the bleed",
          "or takes out the blood.",
          "",
          "A drug that dissolves clots could make",
          "a bleed worse.",
        ],
        [2.2, -0.15],
      ),
    ),
    ...says(t, HOSPITAL_SAID, "What the hospital does"),
  ];
}

// ----- Afterwards --------------------------------------------------------------------------------------------------

const ABOVE = {
  left: { d: loops(FROM_ABOVE.left.d), shadow: loops(FROM_ABOVE.left.shadow) },
  right: {
    d: loops(FROM_ABOVE.right.d),
    shadow: loops(FROM_ABOVE.right.shadow),
  },
};
const UPPER = { at: [-4.95, 0.18], px: 0.0043 } as const;
const upper = ([x, y]: Vec): Vec => [
  UPPER.at[0] + (x - 500) * UPPER.px,
  UPPER.at[1] - (y - 610) * UPPER.px,
];
const SCAR: readonly Vec[] = [
  [150, 560],
  [190, 500],
  [262, 500],
  [306, 560],
  [292, 640],
  [230, 676],
  [168, 640],
];
/** Places that take on some of the work: beside what was lost, and across from it. */
const HELPS = {
  near: [
    [236, 420, 62],
    [372, 610, 58],
    [226, 772, 60],
  ],
  far: [[764, 590, 84]],
} as const satisfies Record<
  string,
  readonly (readonly [number, number, number])[]
>;
const RECOVERY_SAID = [
  "What was lost doesn't grow back, but the rest of the brain can change.",
  "Most of what comes back does so in the first weeks.",
  "After about 3 months it slows down. How much comes back differs from person to person.",
] as const;
const WAY = { x0: -0.9, x1: 7.1, y0: -0.6, y1: 2.0, months: 6 } as const;
/** The usual shape of getting better, drawn by hand: fast at first, then slower. */
export const betterAt = (months: number): number =>
  1 - libm.exp(-Math.max(0, months) / 1.1);
const onWay = (m: number): Vec => [
  lerp(WAY.x0, WAY.x1, m / WAY.months),
  lerp(WAY.y0 + 0.25, WAY.y1 - 0.15, betterAt(m) * 0.82),
];
const MONTHS_AT = [0.08, 1, 4.6] as const;
function recovery({ step: t }: StrokeBuild): Element[] {
  const near = comes(t, 1);
  // The far side is busiest in the first weeks, and then less so.
  const far = 1 - 0.5 * comes(t, 2);
  const now =
    t <= 1
      ? lerp(MONTHS_AT[0], MONTHS_AT[1], t)
      : lerp(MONTHS_AT[1], MONTHS_AT[2], t - 1);
  const curve = Array.from({ length: 49 }, (_, i) =>
    onWay((i / 48) * WAY.months),
  );
  const so = Array.from({ length: 49 }, (_, i) => onWay((i / 48) * now));
  const spots = (all: readonly (readonly [number, number, number])[]) =>
    all.map(([x, y, r]) => [...upper([x, y]), r * UPPER.px] as const);
  return [
    group({ key: "fromAbove" }, [
      ...([ABOVE.left, ABOVE.right] as const).flatMap((h, i) => [
        path(
          h.d.flatMap((l) => P.polyline(l.map(upper), true)),
          {
            key: `halfRim${i}`,
            fill: null,
            stroke: HUE.brainEdge,
            width: 0.05,
          },
        ),
        facets(
          h.d.map((l) => l.map(upper)),
          HUE.brain,
          { key: `half${i}`, ...BEHIND },
        ),
        facets(
          h.shadow.map((l) => l.map(upper)),
          HUE.brainShade,
          { key: `halfShade${i}`, ...BEHIND },
        ),
      ]),
      ...lit("near", near * 0.8, [
        dots(spots(HELPS.near), HUE.busy, { key: "spots", ...BEHIND }),
      ]),
      ...lit("far", near * 0.8, [
        dots(
          spots(HELPS.far).map(([x, y, r]) => [x, y, r * far] as const),
          HUE.busy,
          { key: "spots", ...BEHIND },
        ),
      ]),
      soft([SCAR.map(upper)], HUE.lost, { key: "scar", ...BEHIND }),
    ]),
    group({ key: "keyAfter" }, [
      dots([[-7.25, -2.92, 0.11]], HUE.lost, { key: "dot" }),
      hoops([[-7.25, -2.92, 0.11]], HUE.said, 0.025, { key: "dotRim" }),
      ...small("s", ["lost"], [-7.0, -2.98]),
      ...lit("busySaid", near, [
        dots([[-6.05, -2.92, 0.11]], HUE.busy, { key: "dot" }),
        ...small("busier", ["busier than before"], [-5.8, -2.98]),
      ]),
    ]),
    group({ key: "way" }, [
      lines(
        [
          [
            [WAY.x0, WAY.y1],
            [WAY.x0, WAY.y0],
            [WAY.x1, WAY.y0],
          ],
        ],
        0.03,
        { key: "axes" },
      ),
      lines([curve], 0.035, { key: "rest", stroke: HUE.quiet }),
      lines([so], 0.08, { key: "soFar", stroke: HUE.said }),
      dots([[...onWay(now), 0.12]], HUE.said, { key: "here", ...BEHIND }),
      ...[1, 3, 6].map((m) =>
        word(
          `month${m}`,
          m === 1 ? "1 month" : `${m} months`,
          [onWay(m)[0], WAY.y0 - 0.32],
          0.25,
          m === 6 ? "right" : "center",
        ),
      ),
      ...small("does", ["what the person can do again"], [WAY.x0, 2.3]),
      ...small(
        "shape",
        ["the usual shape, not one person's"],
        [WAY.x1, -0.25],
        "right",
      ),
    ]),
    ...told(
      t,
      [
        [],
        [
          "In scans, places near the lost part and in the other half are busier.",
          "Whether the other half helps or gets in the way isn't settled.",
        ],
        [
          "In people who recover well, the work mostly goes back to the half that",
          "was damaged. Practicing tasks, in rehabilitation, helps.",
        ],
      ],
      [-0.9, -1.35],
    ),
    ...says(
      t,
      RECOVERY_SAID,
      "Getting better: other parts take on some of the work",
    ),
  ];
}

// ----- The component --------------------------------------------------------------------

const VIEW: Readonly<
  Record<StrokeView, (b: StrokeBuild) => readonly Element[]>
> = { kinds, source, minutes, signs, sides, tia, hospital, recovery };
const SILHOUETTE: Readonly<Record<StrokeView, readonly string[]>> = {
  kinds: ["blocked", "bleed"],
  source: ["person", "neck", "heartRoom", "smallArtery"],
  minutes: ["timed"],
  signs: ["map"],
  sides: ["facing"],
  tia: ["brief", "signsNow"],
  hospital: ["scanBlocked", "scanBleed", "dissolves", "pullsOut"],
  recovery: ["fromAbove"],
};
const INKED = ["brain", "skin", "shirt", "skull", "half0", "half1"] as const;
export const drawStroke = (b: StrokeBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const STROKE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function strokeAnchors(b: StrokeBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const top = (i: number): Vec => [
    CARDS.x + i * CARDS.apart + CARDS.w / 2,
    CARDS.y1,
  ];
  switch (b.shows) {
    case "kinds": {
      const [l, r] = [onPage(PAIR.blocked), onPage(PAIR.bleed)];
      return {
        blocked: l([520, 42]),
        bleed: r([520, 42]),
        ...from(1, { clot: l(CLOT_AT), starved: l([780, 300]) }),
        ...from(2, { leaked: r([BREAK[0] + 22, BREAK[1] - 8]) }),
        ...from(3, { hundred: [0, 0.3] }),
      };
    }
    case "source":
      return {
        person: inBody([0, -470]),
        heart: inBody([60, 690]),
        ...from(1, { neck: top(0) }),
        ...from(2, { heartRoom: top(1) }),
        ...from(3, { smallArtery: top(2) }),
      };
    case "minutes": {
      const to = onPage(TIMED);
      return {
        timed: to([520, 42]),
        cells: [LOSS.x + LOSS.w / 2, LOSS.y + LOSS.h],
        ...(t < 3.7 ? { clot: to(CLOT_AT), starved: to([800, 220]) } : {}),
        ...from(1, { lost: to(CORE) }),
        ...from(2, { speeds: [GROWN.x + 0.2, GROWN.y] }),
      };
    }
    case "signs":
      return {
        map: onPage(MAPPED)([520, 42]),
        ...Object.fromEntries(
          SIGNS.flatMap((s, i) =>
            Object.entries(
              from(s.from, { [s.key]: [ICON.x - ICON.w, signRow(i)] }),
            ),
          ),
        ),
        ...from(4, { call: [3.2, -2.0] }),
      };
    case "sides":
      return {
        facing: inHead([0, 0.5]),
        ...(t > 0.3 && t < 1.4 ? { leftStroke: inHead([0.2, 0.3]) } : {}),
        ...(t > 1.6 ? { rightStroke: inHead([-0.2, 0.3]) } : {}),
      };
    case "tia":
      return {
        brief: onPage(BRIEF)([520, 42]),
        signsNow: [-1.62, 0.45 + 1.78 * 0.8],
        ...(t > 0.3 && t < 1.4
          ? {
              clot: onPage(BRIEF)(CLOT_AT),
              starved: onPage(BRIEF)([780, 300]),
            }
          : {}),
        ...from(3, { after: [FIELD.x + 3, FIELD.y] }),
      };
    case "hospital":
      return {
        scanBlocked: [-6.15, 1.32 + 0.98],
        scanBleed: [3.15, 1.32 + 0.98],
        ...from(1, { dissolves: [-3.15, 2.3] }),
        ...from(2, { pullsOut: [0.05, 2.3] }),
        ...from(3, { bleedCare: [2.2, 0.05] }),
      };
    default:
      return {
        fromAbove: upper([500, 42]),
        scar: upper([228, 590]),
        way: [WAY.x0, WAY.y1],
        ...from(1, { near: upper([372, 610]), far: upper([764, 590]) }),
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const DRAWN: Readonly<Record<string, string>> = {
  blocked: `${WITH("kinds")}, the default`,
  bleed: `${WITH("kinds")}, the default`,
  hundred: `${WITH("kinds")}, the default, at step 3`,
  leaked: `${WITH("kinds")}, the default, from step 2`,
  clot: `${WITH("kinds")}, the default, from step 1, and with "minutes" and "tia" while the artery is blocked`,
  starved: `${WITH("kinds")}, the default, from step 1, and with "minutes" and "tia" while the artery is blocked`,
  person: WITH("source"),
  heart: WITH("source"),
  neck: `${WITH("source")} from step 1`,
  heartRoom: `${WITH("source")} from step 2`,
  smallArtery: `${WITH("source")} at step 3`,
  timed: WITH("minutes"),
  cells: WITH("minutes"),
  lost: `${WITH("minutes")} from step 1`,
  speeds: `${WITH("minutes")} from step 2`,
  map: WITH("signs"),
  faceSign: WITH("signs"),
  armSign: `${WITH("signs")} from step 1`,
  speechSign: `${WITH("signs")} from step 2`,
  balanceSign: `${WITH("signs")} from step 3`,
  eyesSign: `${WITH("signs")} from step 3`,
  call: `${WITH("signs")} at step 4`,
  facing: WITH("sides"),
  leftStroke: `${WITH("sides")} at step 1`,
  rightStroke: `${WITH("sides")} at step 2`,
  brief: WITH("tia"),
  signsNow: WITH("tia"),
  after: `${WITH("tia")} at step 3`,
  scanBlocked: WITH("hospital"),
  scanBleed: WITH("hospital"),
  dissolves: `${WITH("hospital")} from step 1`,
  pullsOut: `${WITH("hospital")} from step 2`,
  bleedCare: `${WITH("hospital")} at step 3`,
  fromAbove: WITH("recovery"),
  scar: WITH("recovery"),
  way: WITH("recovery"),
  near: `${WITH("recovery")} from step 1`,
  far: `${WITH("recovery")} from step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "kinds" a blocked artery and a bleed; "source" where the clot comes from; "minutes" what is starved and what is lost, by the hour; "signs" the signs and the part of the brain behind each; "sides" why they are on one side; "tia" blocked for a short time, and a warning; "hospital" the scan, then the care for each kind; "recovery" how other parts take on some of the work. */
  shows: z.enum(STROKE_VIEWS).default("kinds"),
  /** "kinds": 0 blood reaches it all, 1 blocked, 2 a bleed, 3 of 100. "source": 0 from the heart to the brain, 1 a plaque in the neck, 2 the heart, 3 a small artery. "minutes": 0 just closed, 1 an hour, 2 three hours, 3 ten hours, 4 the blood back after an hour instead. "signs": 0 face, 1 arm, 2 speech, 3 balance and eyes, 4 call. "sides": 0 the crossing, 1 a stroke in the left half, 2 in the right half. "tia": 0 before, 1 blocked, 2 gone, 3 what can follow. "hospital": 0 the scan, 1 the drug, 2 the tube, 3 care for a bleed. "recovery": 0 the first days, 1 the first weeks, 2 later. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): StrokeBuild {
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

export const Stroke = component({
  describe:
    "What happens in a stroke: a blocked artery or a bleed, where the clot comes from, why minutes matter, the signs and why they are on one side, a TIA, what a hospital does, and recovery.",
  props,
  presets: "asset",
  render: (p: Props) => drawStroke(buildOf(p)),
  anchors: (p: Props) => strokeAnchors(buildOf(p)),
  bounds: () => STROKE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawStroke(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
