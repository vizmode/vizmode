/**
 * What dementia is, and Alzheimer's disease, its most common cause
 * (notebooks/assets.md, "Dementia and Alzheimer's disease"): dementia
 * beside its causes; what isn't dementia; the course of Alzheimer's
 * disease, the plaques, the tangles, the links between cells, the brain
 * and the words moved by one count of years; that many people with
 * plaques never get it; what is known of the cause; who gets it; how it
 * is found; what treatments do; how it goes; when to get help; and, for whoever asks, how long people live.
 *
 * The brain and the hippocampus are the anatomy figures' own, as
 * memory.ts holds them. Dots and bars are as many, or as long, as the
 * numbers beside them (`SHARE`, `MIXED`, `BEGINS`, `PLAQUES`, `LIFETIME`,
 * `BY_AGE`, `APOE4`, `RIGHT`, `EASED`, `CLEARED`, `LIVED`).
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, strokes } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp } from "./kit.ts";
import * as libm from "./libm.ts";
import { HIPPOCAMPUS, LOBES, fromDeep } from "./memory.ts";
import { eased } from "./photosynthesis.ts";
import { through } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

export const ALZHEIMERS_VIEWS = [
  "dementia",
  "forgetting",
  "course",
  "plaques",
  "cause",
  "who",
  "found",
  "treated",
  "years",
  "help",
  "lifespan",
] as const;
export type AlzheimersView = (typeof ALZHEIMERS_VIEWS)[number];
export const LAST: Readonly<Record<AlzheimersView, number>> = {
  dementia: 2,
  forgetting: 2,
  course: 5,
  plaques: 1,
  cause: 2,
  who: 2,
  found: 2,
  treated: 3,
  years: 1,
  help: 2,
  lifespan: 1,
};
export interface AlzheimersBuild {
  readonly shows: AlzheimersView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

const HUE = {
  said: "#8a8f98",
  ink: "#4b3a30",
  brain: "#ead9d2",
  brainLine: "#b79d94",
  /** Where the brain was before it got smaller. */
  before: "#c9ccd2",
  hippocampus: "#e2b04a",
  touched: "#c98a80",
  ground: "#f3eee9",
  cell: "#c9a78f",
  nucleus: "#a9826c",
  link: "#8a6f60",
  plaque: "#b8603a",
  tangle: "#5a50b0",
  lewy: "#7350b8",
  poorFlow: "#a8453c",
  alzheimer: "#e2b04a",
  usual: "#3f8f86",
  look: "#c8763a",
  other: "#5a6fb0",
  counted: "#5f7f98",
  gene: "#7350b8",
  without: "#8b95a1",
  withIt: "#3f7f8f",
  harm: "#b3563c",
  right: "#3f8f86",
  help: "#3f8f86",
  track: "#d3d8de",
  none: "#aeb9c4",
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
const head = (says: string, at: Vec): Element =>
  word("head", says, at, 0.29, "left");
/** What is said while a step is on its way is what it is on its way to. */
const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: there once the step is under way. */
const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 1) * 2 - 0.4);
/** How far a step has got, 0 to 1. */
const into = (step: number, n: number): number => eased(step - n + 1, 0.1, 0.9);
const EACH = 0.145;
/** A hundred as ten rows of ten dots, those counted in their color, the rest gray. */
function hundred(key: string, n: number, fill: string, [x, y]: Vec): Element {
  const some = (from: number, to: number, hue: string, k: string): Element =>
    dots(
      Array.from(
        { length: to - from },
        (_, j) =>
          [
            x + EACH * ((from + j) % 10),
            y - EACH * Math.floor((from + j) / 10),
            0.06,
          ] as const,
      ),
      hue,
      { key: k, ...BEHIND },
    );
  return group({ key }, [
    some(0, n, fill, "counted"),
    some(n, 100, HUE.none, "rest"),
  ]);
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
/** A part of a track as long as the whole of a scale, with its number after the track. */
const gauge = (
  key: string,
  [x, y]: Vec,
  whole: number,
  share: number,
  fill: string,
  says: string,
): Element[] => [
  facets([box(x, y - 0.11, x + whole, y + 0.11)], HUE.track, {
    key: `${key}Of`,
    ...BEHIND,
  }),
  facets([box(x, y - 0.11, x + whole * share, y + 0.11)], fill, {
    key,
    ...BEHIND,
  }),
  word(`${key}Says`, says, [x + whole + 0.1, y - 0.09], 0.25, "left"),
];
/** A heading under a colored band, with lines under it. */
const listed = (
  key: string,
  heading: string,
  says: readonly string[],
  [x, y]: Vec,
  wide: number,
  fill: string,
  plain = 1,
): Element[] =>
  part(
    key,
    [
      facets([box(x, y + 0.33, x + wide, y + 0.4)], fill, {
        key: "band",
        ...BEHIND,
      }),
      head(heading, [x, y - 0.05]),
      ...small("says", says, [x, y - 0.43]),
    ],
    plain,
  );

// ----- The brain --------------------------------------------------------------------------------------------------

const MIDDLE: Vec = [500, 420];
const FOLDS = LOBES.map(({ key, d }) => ({
  key,
  loops: d.map((l) => decodeLoop(l)),
}));
const HIPPO = HIPPOCAMPUS.map((l) => decodeLoop(l).map(fromDeep));
const HIPPO_MIDDLE: Vec = [490, 492];
/** The brain from its left side, `k` units to one of the figure's, some of its lobes tinted. */
function brain(
  key: string,
  [x, y]: Vec,
  k: number,
  tint: Readonly<Record<string, string>> = {},
  {
    size = 1,
    hippocampus = 0,
    hue = HUE.hippocampus,
  }: {
    readonly size?: number;
    /** How large the hippocampus is, of its size in health; not drawn at 0. */
    readonly hippocampus?: number;
    readonly hue?: string;
  } = {},
): Element {
  const at = ([px, py]: Vec, s: number): Vec => [
    x + (px - MIDDLE[0]) * k * s,
    y - (py - MIDDLE[1]) * k * s,
  ];
  const all = (s: number): Vec[][] =>
    FOLDS.flatMap((f) => f.loops.map((l) => l.map((p) => at(p, s))));
  return group({ key }, [
    ...(size < 0.999
      ? [facets(all(1), HUE.before, { key: "before", ...BEHIND })]
      : []),
    ...FOLDS.map((f) =>
      facets(
        f.loops.map((l) => l.map((p) => at(p, size))),
        tint[f.key] ?? HUE.brain,
        { key: `${f.key}Fold`, ...BEHIND },
      ),
    ),
    lines(
      all(size).map((l) => [...l, l[0]!]),
      0.018,
      { key: "folds", stroke: HUE.brainLine },
    ),
    ...(hippocampus === 0
      ? []
      : [
          facets(
            HIPPO.map((l) =>
              l.map(([px, py]) =>
                at(
                  [
                    HIPPO_MIDDLE[0] + (px - HIPPO_MIDDLE[0]) * hippocampus,
                    HIPPO_MIDDLE[1] + (py - HIPPO_MIDDLE[1]) * hippocampus,
                  ],
                  size,
                ),
              ),
            ),
            hue,
            { key: "hippocampusShape", ...BEHIND },
          ),
        ]),
  ]);
}

// ----- Dementia, and its causes -----------------------------------------------------------------------------------

/** Of 100 cases of dementia, how many Alzheimer's disease may have a part in, from and to (World Health Organization). */
export const SHARE = { from: 60, to: 70 } as const;
/** What was found in the brains of 50 people who had dementia (Schneider and others 2007). */
export const MIXED = [
  { key: "alone", people: 15, fill: "alzheimer" },
  { key: "mixed", people: 25, fill: "other" },
  { key: "strokes", people: 6, fill: "poorFlow" },
  { key: "elseFound", people: 4, fill: "none" },
] as const;
export const DEMENTIA_SAID = [
  "It is a group of signs that go together, and many diseases can cause it.",
  "Alzheimer's disease is the most common cause. Each cause looks different.",
  "Often there is more than one cause at once.",
] as const;
const CARD_X = [-2.3, 2.75] as const;
const CARD_Y = [2.55, 0.52] as const;
const PATCHES: readonly (readonly [number, number, number])[] = [
  [300, 220, 34],
  [560, 180, 26],
  [690, 330, 40],
  [430, 330, 24],
  [840, 470, 28],
];
const SPECKS: readonly Vec[] = Array.from({ length: 26 }, (_, i): Vec => [
  170 + 640 * ((0.5 + i * 0.6180339887498949) % 1),
  170 + 300 * ((0.5 + i * i * 0.2357) % 1),
]);
function dementia({ step: t }: AlzheimersBuild): Element[] {
  const K = 0.0019;
  const cards = [
    {
      key: "alzheimersCard",
      name: "Alzheimer's disease",
      says: [
        `in ${SHARE.from} to ${SHARE.to} of 100`,
        "cases. Often memory",
        "goes first.",
      ],
      more: (at: Vec): Element[] => [
        brain("brainOf", at, K, {}, { hippocampus: 1, hue: HUE.alzheimer }),
      ],
    },
    {
      key: "vascularCard",
      name: "Vascular dementia",
      says: [
        "Too little blood gets",
        "to parts of the brain,",
        "as after a stroke.",
      ],
      more: (at: Vec): Element[] => [
        brain("brainOf", at, K),
        dots(
          PATCHES.map(([x, y, r]) => [
            at[0] + (x - MIDDLE[0]) * K,
            at[1] - (y - MIDDLE[1]) * K,
            r * K,
          ]),
          HUE.poorFlow,
          { key: "patches", ...BEHIND },
        ),
      ],
    },
    {
      key: "lewyCard",
      name: "Dementia with Lewy bodies",
      says: [
        "Clumps in cells. Seeing",
        "what isn't there, slow",
        "or stiff movement.",
      ],
      more: (at: Vec): Element[] => [
        brain("brainOf", at, K),
        dots(
          SPECKS.map(([x, y]) => [
            at[0] + (x - MIDDLE[0]) * K,
            at[1] - (y - MIDDLE[1]) * K,
            0.022,
          ]),
          HUE.lewy,
          { key: "specks", ...BEHIND },
        ),
      ],
    },
    {
      key: "frontCard",
      name: "Frontotemporal dementia",
      says: ["The front and sides.", "Behavior or language", "goes first."],
      more: (at: Vec): Element[] => [
        brain("brainOf", at, K, {
          frontal_lobe: HUE.touched,
          temporal_lobe: HUE.touched,
        }),
      ],
    },
  ];
  const [mx, my] = [CARD_X[0] + 0.07, -2.15];
  let at = 0;
  return [
    ...part("signsTogether", [
      brain("wholeBrain", [-5.55, 1.35], 0.0038),
      head("A group of signs", [-7.45, -0.55]),
      ...small(
        "says",
        [
          "Trouble with memory, thinking,",
          "language, mood or behavior that gets",
          "worse over time, and gets in the way",
          "of everyday life. It isn't a normal",
          "part of getting older.",
        ],
        [-7.45, -0.93],
      ),
    ]),
    ...part(
      "causes",
      cards.map(({ key, name, says, more }, i) => {
        const [x, y] = [CARD_X[i % 2]!, CARD_Y[Math.floor(i / 2)]!];
        return group({ key }, [
          head(name, [x, y]),
          ...more([x + 0.93, y - 1.0]),
          ...small("says", says, [x + 2.1, y - 0.7]),
        ]);
      }),
      comes(t, 1),
    ),
    ...part(
      "oftenMixed",
      [
        head("Fifty people with dementia, studied after death", [
          CARD_X[0],
          -1.62,
        ]),
        ...MIXED.map(({ key, people, fill }) =>
          dots(
            Array.from({ length: people }, () => {
              const i = at++;
              return [
                mx + EACH * (i % 25),
                my - EACH * Math.floor(i / 25),
                0.06,
              ] as const;
            }),
            HUE[fill],
            { key, ...BEHIND },
          ),
        ),
        ...small(
          "says",
          [
            "A 2007 study: 15 had the changes of Alzheimer's disease alone (gold), 25 had them",
            "with strokes or Lewy bodies (blue), 6 had only the harm of strokes (red), 4 neither.",
          ],
          [CARD_X[0], -2.7],
        ),
      ],
      comes(t, 2),
    ),
    ...titles("Dementia isn't one disease", DEMENTIA_SAID[saidAt(t)]!),
  ];
}

// ----- What isn't dementia ----------------------------------------------------------------------------------------

export const FORGETTING_SAID = [
  "Most people forget things now and then. Thinking slows a little with age.",
  "It is different when it gets in the way of everyday life.",
  "Other things can look like dementia, and many of them can be treated.",
] as const;
const THREE = [-7.45, -2.4, 2.65] as const;
function forgetting({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...listed(
      "usual",
      "Usual as people get older",
      [
        "• being slower to think, or to",
        "   remember something",
        "• forgetting a thing now and then",
        "How much differs from person",
        "to person.",
      ],
      [THREE[0], 2.4],
      4.5,
      HUE.usual,
    ),
    ...listed(
      "notUsual",
      "Not usual: a reason for a doctor",
      [
        "• forgetting recent conversations or",
        "   events, again and again",
        "• getting lost on a familiar route",
        "• trouble with things that used to",
        "   be easy, or with common words",
      ],
      [THREE[1], 2.4],
      4.5,
      HUE.look,
      comes(t, 1),
    ),
    ...listed(
      "canBeTreated",
      "It can also be something else",
      [
        "• depression or anxiety",
        "• poor sleep, stress or being ill",
        "• a medicine",
        "• the thyroid, blood sugar, too little",
        "   of a vitamin, or alcohol",
      ],
      [THREE[2], 2.4],
      4.5,
      HUE.other,
      comes(t, 2),
    ),
    ...part("notATest", [
      ...small(
        "notATestSays",
        [
          "This isn't a test. Only a doctor can find out what is behind it, and it is often nothing serious.",
        ],
        [-7.45, -0.45],
      ),
    ]),
    ...listed(
      "suddenly",
      "Confusion that comes on over hours or days isn't Alzheimer's disease",
      [
        "Call the emergency number. It can come from an infection, a stroke, low blood sugar, a medicine or a head injury,",
        "and can be a danger to life. Many of the causes can be treated.",
      ],
      [THREE[0], -1.45],
      14.6,
      HUE.now,
    ),
    ...titles("What isn't dementia", FORGETTING_SAID[saidAt(t)]!),
  ];
}

// ----- The course -------------------------------------------------------------------------------------------------

/**
 * How many years before Alzheimer's disease was found each change was
 * first seen, on average, in 648 people in China compared with 648 who stayed
 * well (Jia and others 2024).
 */
export const BEGINS = {
  plaques: -18,
  tangles: -11,
  links: -9,
  hippocampus: -8,
  thinking: -6,
} as const;
/** The year at each whole step, from when it is found. */
export const YEAR = [-20, -13, -9.5, -6.5, 0, 6] as const;
export const yearAt = (step: number): number =>
  YEAR.reduce<number>(
    (y, _, n) => (n === 0 ? y : y + (YEAR[n]! - YEAR[n - 1]!) * into(step, n)),
    YEAR[0],
  );
/** What a year has brought, each 0 to 1. */
export interface Changed {
  readonly plaques: number;
  readonly tangles: number;
  /** How many of the links between cells are lost. */
  readonly links: number;
  /** How much smaller the hippocampus, and then the brain, has become. */
  readonly smaller: number;
  readonly thinking: number;
}
const since = (year: number, from: number, whole: number): number => {
  const t = clamp((year - from) / (whole - from));
  return t * (2 - t);
};
export const changedAt = (year: number): Changed => ({
  plaques: since(year, BEGINS.plaques, 2),
  tangles: since(year, BEGINS.tangles, 8),
  links: since(year, BEGINS.links, 12),
  smaller: since(year, BEGINS.hippocampus, 14),
  thinking: since(year, BEGINS.thinking, 16),
});
/** The words for a state, read from the same numbers that draw it. */
export const wordsFor = (c: Changed) => ({
  plaques: c.plaques < 0.02 ? "none" : c.plaques < 0.7 ? "some" : "many",
  tangles: c.tangles < 0.02 ? "none" : c.tangles < 0.5 ? "a few" : "many",
  links:
    c.links < 0.02
      ? "all there"
      : c.links < 0.5
        ? "some are lost"
        : "many are lost",
  hippocampus:
    c.smaller < 0.02
      ? "its usual size"
      : c.smaller < 0.5
        ? "a little smaller"
        : "much smaller",
  thinking:
    c.thinking < 0.02
      ? "as usual"
      : c.thinking < 0.6
        ? "trouble with memory"
        : "needs help every day",
});
export const COURSE_SAID = [
  "In a healthy brain, nerve cells are linked to one another.",
  "Plaques begin outside the cells, about 18 years before the disease is found.",
  "Tangles begin inside the cells, about 11 years before.",
  "Links between cells are lost, and the hippocampus, which helps make memories, shrinks.",
  "Trouble with memory comes about 6 years before it is found. Now it is found.",
  "Years later more of the brain is smaller, and everyday things need help.",
] as const;
const CELLS: readonly Vec[] = [
  [0.75, 2.2],
  [2.15, 2.35],
  [3.3, 1.75],
  [0.55, 0.85],
  [1.85, 1.25],
  [3.15, 0.55],
  [1.6, 0.3],
];
/** Which cells are linked, in the order the links are lost. */
const LINKS: readonly (readonly [number, number])[] = [
  [0, 4],
  [2, 5],
  [3, 6],
  [1, 4],
  [4, 5],
  [0, 1],
  [3, 4],
  [1, 2],
  [5, 6],
  [0, 3],
  [2, 4],
  [4, 6],
];
export const LINK_COUNT = LINKS.length;
const PLAQUE_AT: readonly (readonly [number, number, number])[] = [
  [1.42, 1.78, 0.2],
  [2.72, 1.12, 0.22],
  [0.95, 1.52, 0.16],
  [2.42, 0.42, 0.19],
  [2.75, 2.2, 0.17],
  [1.12, 0.52, 0.18],
  [3.55, 1.12, 0.17],
];
export const PLAQUE_COUNT = PLAQUE_AT.length;
/** A cell's body, with three stubs. */
const cellAt = ([x, y]: Vec, turn: number): Vec[] =>
  through(
    Array.from({ length: 12 }, (_, i): Vec => {
      const a = turn + (i * Math.PI) / 6;
      const r = i % 4 === 0 ? 0.33 : 0.2;
      return [x + r * libm.cos(a), y + r * libm.sin(a)];
    }),
    4,
    true,
  );
/** A plaque: a clump with a ragged edge. */
const clump = (
  [x, y, r]: readonly [number, number, number],
  s: number,
): Vec[] =>
  Array.from({ length: 22 }, (_, i): Vec => {
    const a = (i * Math.PI) / 11;
    const q = r * s * (i % 2 === 0 ? 1 : 0.72);
    return [x + q * libm.cos(a), y + q * libm.sin(a)];
  });
/** A tangle: a twisted thread in a cell. */
const tangle = ([x, y]: Vec, turn: number): Vec[] =>
  Array.from({ length: 19 }, (_, i): Vec => {
    const u = i / 18 - 0.5;
    const w = 0.055 * libm.sin(i * 1.9);
    const [c, s] = [libm.cos(turn), libm.sin(turn)];
    return [x + 0.28 * u * c - w * s, y + 0.28 * u * s + w * c];
  });
/** The cells and what is among them, its lower left corner at `at`. */
function cells(key: string, [ax, ay]: Vec, c: Changed): Element {
  const to = ([x, y]: Vec): Vec => [ax + x, ay + y];
  const kept = LINK_COUNT - Math.round(LINK_COUNT * 0.8 * c.links);
  return group({ key }, [
    facets([box(ax, ay, ax + 3.9, ay + 2.75)], HUE.ground, {
      key: "ground",
      ...BEHIND,
    }),
    lines(
      LINKS.slice(LINK_COUNT - kept).map(([a, b]) => [
        to(CELLS[a]!),
        to(CELLS[b]!),
      ]),
      0.05,
      { key: "links", stroke: HUE.link },
    ),
    facets(
      CELLS.map((p, i) => cellAt(to(p), i * 1.3)),
      HUE.cell,
      { key: "bodies", ...BEHIND },
    ),
    dots(
      CELLS.map((p) => [...to(p), 0.075] as const),
      HUE.nucleus,
      { key: "nuclei", ...BEHIND },
    ),
    ...(c.plaques < 0.02
      ? []
      : [
          facets(
            PLAQUE_AT.slice(
              0,
              Math.max(1, Math.round(PLAQUE_COUNT * c.plaques)),
            ).map(([x, y, r]) => clump([ax + x, ay + y, r], 1)),
            HUE.plaque,
            { key: "plaquesDrawn", ...BEHIND },
          ),
        ]),
    ...(c.tangles < 0.02
      ? []
      : [
          strokes(
            CELLS.slice(
              0,
              Math.max(1, Math.round(CELLS.length * c.tangles)),
            ).map((p, i) => tangle(to(p), i * 1.1)),
            HUE.tangle,
            0.045,
            { key: "tanglesDrawn" },
          ),
        ]),
  ]);
}
const TRACKS = [
  ["plaques", "plaques", HUE.plaque],
  ["tangles", "tangles", HUE.tangle],
  ["links", "harm to nerve cells", HUE.link],
  ["hippocampus", "a smaller hippocampus", HUE.hippocampus],
  ["thinking", "trouble with memory", HUE.counted],
] as const;
const YEARS_FROM = -20;
const YEARS_TO = 8;
/** Where a year is along the time line. */
export const yearX = (year: number): number =>
  -7.45 + (8.4 * (year - YEARS_FROM)) / (YEARS_TO - YEARS_FROM);
function course({ step: t }: AlzheimersBuild): Element[] {
  const year = yearAt(t);
  const c = changedAt(year);
  const now = wordsFor(changedAt(yearAt(saidAt(t))));
  const rows = [
    ["plaques", "Plaques"],
    ["tangles", "Tangles"],
    ["links", "Links"],
    ["hippocampus", "Hippocampus"],
    ["thinking", "Day to day"],
  ] as const;
  const top = -0.92;
  return [
    brain(
      "brainNow",
      [-5.5, 0.98],
      0.004,
      {},
      {
        size: 1 - 0.09 * c.smaller,
        hippocampus: 1 - 0.38 * c.smaller,
      },
    ),
    word("hippocampusName", "hippocampus (gold)", [-7.45, 2.63], 0.25, "left"),
    cells("closeUp", [-2.85, -0.25], c),
    ...small("closeSays", ["plaques (rust), tangles (blue)"], [-2.85, 2.63]),
    group({ key: "now" }, [
      word("head", "What is happening", [1.6, 2.55], 0.29, "left"),
      ...rows.flatMap(([key, says], i) => [
        word(`${key}Row`, says, [1.6, 2.12 - 0.4 * i], 0.25, "left"),
        word(`${key}Now`, now[key], [3.45, 2.12 - 0.4 * i], 0.27, "left"),
      ]),
    ]),
    group({ key: "timeline" }, [
      word("head", "When each begins", [-7.45, top], 0.29, "left"),
      ...TRACKS.flatMap(([key, says, fill], i) => {
        const y = top - 0.42 - 0.33 * i;
        return [
          facets(
            [box(yearX(BEGINS[key]), y - 0.09, yearX(YEARS_TO), y + 0.09)],
            fill,
            { key: `${key}Track`, ...BEHIND },
          ),
          word(
            `${key}TrackSays`,
            `${says}: ${-BEGINS[key]} years before`,
            [yearX(YEARS_TO) + 0.15, y - 0.09],
            0.25,
            "left",
          ),
        ];
      }),
      lines(
        [
          [
            [yearX(0), top - 0.2],
            [yearX(0), top - 1.98],
          ],
        ],
        0.025,
        {
          key: "foundLine",
          dash: [0.08, 0.08],
        },
      ),
      word("foundName", "found", [yearX(0), top - 2.24], 0.25, "center"),
      word("startName", "20 years before", [-7.45, top - 2.24], 0.25, "left"),
      lines(
        [
          [
            [yearX(year), top - 0.12],
            [yearX(year), top - 1.98],
          ],
        ],
        0.06,
        {
          key: "marker",
          stroke: HUE.said,
        },
      ),
    ]),
    ...small(
      "from",
      [
        "On average, in 648 people in China who got the",
        "disease, compared with 648 who stayed well",
        "(2024). Many people with plaques never get it.",
      ],
      [1.6, 0.08],
    ),
    ...titles(
      "What changes in Alzheimer's disease, and when",
      COURSE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Plaques without dementia -----------------------------------------------------------------------------------

/** Of 100 people whose thinking was as usual, how many had amyloid in the brain, by age (Jansen and others 2015). */
export const PLAQUES = { fifty: 10, ninety: 44 } as const;
/** Of 100 women with amyloid and no other sign, how many get Alzheimer's dementia in their lifetime, by a model (Brookmeyer and Abdalla 2018). */
export const LIFETIME = { sixtyFive: 29, ninety: 8 } as const;
export const PLAQUES_SAID = [
  "Many older people have plaques, and think as well as ever.",
  "By one model, most people with plaques and no other sign never get dementia.",
] as const;
function plaques({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...part("thinkingWell", [
      head(
        "Had amyloid, the stuff of plaques, and usual thinking",
        [-7.45, 2.55],
      ),
      hundred("atFifty", PLAQUES.fifty, HUE.plaque, [-7.38, 2.1]),
      ...small(
        "atFiftySays",
        ["at 50 years old:", `${PLAQUES.fifty} of 100`],
        [-5.85, 1.65],
      ),
      hundred("atNinety", PLAQUES.ninety, HUE.plaque, [-3.6, 2.1]),
      ...small(
        "atNinetySays",
        ["at 90 years old:", `${PLAQUES.ninety} of 100`],
        [-2.05, 1.65],
      ),
      ...small(
        "says",
        [
          "2,914 people with usual thinking, in many studies",
          "taken together (2015), by scans or spinal fluid.",
        ],
        [-7.45, 0.3],
      ),
    ]),
    ...part(
      "inALifetime",
      [
        head(
          "Women with amyloid only: dementia in their lifetime",
          [-7.45, -0.6],
        ),
        hundred(
          "fromSixtyFive",
          LIFETIME.sixtyFive,
          HUE.counted,
          [-7.38, -1.05],
        ),
        ...small(
          "fromSixtyFiveSays",
          ["from 65 on:", `${LIFETIME.sixtyFive} of 100`],
          [-5.85, -1.5],
        ),
        hundred("fromNinety", LIFETIME.ninety, HUE.counted, [-3.6, -1.05]),
        ...small(
          "fromNinetySays",
          ["from 90 on:", `${LIFETIME.ninety} of 100`],
          [-2.05, -1.5],
        ),
        ...small(
          "modelSays",
          ["Alzheimer's dementia, worked out by a model (2018)."],
          [-7.45, -2.85],
        ),
        ...listed(
          "means",
          "What this means",
          [
            "Plaques raise the chance of Alzheimer's disease.",
            "They aren't the disease by themselves, and they",
            "say little about what will happen to one person.",
            "Some people with plaques die at a great age of",
            "something else, with a clear mind.",
          ],
          [1.6, 0.4],
          5.8,
          HUE.usual,
        ),
      ],
      comes(t, 1),
    ),
    ...titles("Plaques don't always mean dementia", PLAQUES_SAID[saidAt(t)]!),
  ];
}

// ----- The cause --------------------------------------------------------------------------------------------------

export const CAUSE_SAID = [
  "What goes wrong can be seen. Why it starts can't, yet.",
  "Whether amyloid drives the disease is debated.",
  "Most of all, nobody knows yet what sets it off.",
] as const;
function cause({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...listed(
      "known",
      "Known",
      [
        "• plaques of amyloid lie outside the",
        "   cells, and tangles of tau inside",
        "• links and cells are lost, and the",
        "   brain gets smaller",
        "• in a few families one changed gene",
        "   causes it, mostly before 65",
      ],
      [THREE[0], 2.4],
      4.6,
      HUE.usual,
    ),
    ...listed(
      "reasonsFor",
      "Amyloid drives it: reasons for",
      [
        "• the changed genes in those families",
        "   lead to more amyloid",
        "• a rare gene change in Iceland leads",
        "   to less, and protects (2012)",
        "• plaques come first, many years",
        "   ahead (2024)",
      ],
      [THREE[1], 2.4],
      4.6,
      HUE.plaque,
      comes(t, 1),
    ),
    ...listed(
      "reasonsAgainst",
      "And reasons for doubt",
      [
        "• at 90, 44 of 100 people who think",
        "   well have amyloid (2015)",
        "• trouble with thinking goes with",
        "   tangles more than plaques (2012)",
        "• clearing amyloid has done little for",
        "   thinking (a 2026 review)",
      ],
      [THREE[2], 2.4],
      4.6,
      HUE.tangle,
      comes(t, 1),
    ),
    ...listed(
      "notKnown",
      "Not known",
      [
        "What starts it. Why some people with many plaques stay well. Whether plaques are the cause, one of several, or partly",
        "a trace of something else. How amyloid and tau work on each other. Why it takes so many years.",
      ],
      [THREE[0], -0.9],
      14.6,
      HUE.none,
      comes(t, 2),
    ),
    ...titles(
      "What is known of the cause, and what isn't",
      CAUSE_SAID[saidAt(t)]!,
    ),
  ];
}

// ----- Who gets it ------------------------------------------------------------------------------------------------

/** Of 100 people in the UK, how many have dementia of any kind, worked out from 1 in 14 and 1 in 6 (NHS). */
export const BY_AGE = { over65: 7, over80: 17 } as const;
/** How many times the odds of Alzheimer's disease with one copy of APOE4 and one of APOE3, against two of APOE3, by group (Belloy and others 2023). */
export const APOE4 = [
  { key: "eastAsian", says: "East Asian", odds: 4.54 },
  { key: "white", says: "White", odds: 3.46 },
  { key: "black", says: "Black", odds: 2.18 },
  { key: "hispanic", says: "Hispanic", odds: 1.9 },
] as const;
export const PER_ODDS = 0.42;
export const WHO_SAID = [
  "Age matters most. Even so, most people over 80 don't have dementia.",
  "Some genes raise the odds. They don't decide it.",
  "Some things that raise the odds can be changed. Nobody brings it on.",
] as const;
function who({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...part("byAge", [
      head("Dementia of any kind, by age", [-7.45, 2.55]),
      hundred("over65", BY_AGE.over65, HUE.counted, [-7.38, 2.1]),
      ...small(
        "over65Says",
        ["over 65:", `about ${BY_AGE.over65}`, "of 100"],
        [-5.85, 1.75],
      ),
      hundred("over80", BY_AGE.over80, HUE.counted, [-4.45, 2.1]),
      ...small(
        "over80Says",
        ["over 80:", `about ${BY_AGE.over80}`, "of 100"],
        [-2.92, 1.75],
      ),
      ...small(
        "says",
        [
          "From the UK health service, worked out",
          "from 1 in 14 and 1 in 6. After 65, the",
          "chance of Alzheimer's disease doubles",
          "about every 5 years. It can come before",
          "65, but that is rare.",
        ],
        [-7.45, 0.3],
      ),
    ]),
    ...part(
      "genes",
      [
        head("One copy of the gene APOE4", [0.4, 2.55]),
        ...APOE4.flatMap(({ key, says, odds }, i) => {
          const y = 2.1 - 0.42 * i;
          return [
            word(`${key}Name`, says, [0.4, y - 0.09], 0.25, "left"),
            ...bar(
              key,
              [1.85, y],
              odds * PER_ODDS,
              HUE.gene,
              `${odds.toFixed(1)} times`,
            ),
          ];
        }),
        ...small(
          "says",
          [
            "How many times the odds of Alzheimer's disease, compared",
            "with people without it, by the groups of a 2023 study of",
            "68,756 people. Many people with APOE4 never get the",
            "disease, and many people with the disease don't have it.",
          ],
          [0.4, 0.3],
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "canChange",
      "What raises the odds and can be changed",
      [
        "High blood pressure or blood sugar, smoking, heavy drinking, little exercise, being overweight, hearing or sight loss,",
        "being alone, depression, poor sleep, head injuries, dirty air and little schooling (World Health Organization). Much of",
        "this isn't up to one person, and changing it lowers the odds without a promise. Nobody who has it brought it on.",
      ],
      [THREE[0], -1.95],
      14.6,
      HUE.usual,
      comes(t, 2),
    ),
    ...titles("Who gets it", WHO_SAID[saidAt(t)]!),
  ];
}

// ----- How it is found --------------------------------------------------------------------------------------------

/** Of 100 people with signs, for how many the answer was right about whether Alzheimer's disease was behind them (Palmqvist and others 2024). */
export const RIGHT = { doctor: 61, specialist: 73, blood: 91 } as const;
const WHOLE = 4.6;
export const FOUND_SAID = [
  "No single test shows it. Doctors put several things together.",
  "Blood tests can now show the brain's changes well, in people who have signs.",
  "A blood test can't tell a healthy person what will come.",
] as const;
function found({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...listed(
      "together",
      "Put together",
      [
        "• what the person and those close to",
        "   them have noticed, and since when",
        "• tasks for memory and thinking",
        "• blood tests for other causes",
        "• a scan, to look for strokes and for",
        "   where the brain is smaller",
        "• sometimes a scan or spinal fluid",
        "   that shows amyloid and tau",
      ],
      [THREE[0], 2.4],
      4.6,
      HUE.usual,
    ),
    ...part(
      "bloodTest",
      [
        facets([box(-2.4, 2.73, 7.2, 2.8)], HUE.right, {
          key: "band",
          ...BEHIND,
        }),
        head(
          "Right about whether it was Alzheimer's disease, of 100 people",
          [-2.4, 2.35],
        ),
        ...small(
          "doctorName",
          ["a family doctor, without the blood test"],
          [-2.4, 1.92],
        ),
        ...gauge(
          "doctor",
          [-2.4, 1.6],
          WHOLE,
          RIGHT.doctor / 100,
          HUE.without,
          `${RIGHT.doctor}`,
        ),
        ...small("specialistName", ["a specialist, without it"], [-2.4, 1.14]),
        ...gauge(
          "specialist",
          [-2.4, 0.82],
          WHOLE,
          RIGHT.specialist / 100,
          HUE.without,
          `${RIGHT.specialist}`,
        ),
        ...small("bloodName", ["the blood test"], [-2.4, 0.36]),
        ...gauge(
          "blood",
          [-2.4, 0.04],
          WHOLE,
          RIGHT.blood / 100,
          HUE.right,
          `${RIGHT.blood}`,
        ),
        ...small(
          "says",
          ["1,213 people in Sweden with signs (2024)."],
          [-2.4, -0.42],
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "can",
      "What a blood test can say",
      [
        "In someone who has signs: whether the changes",
        "of Alzheimer's disease are likely in the brain.",
      ],
      [THREE[0], -1.55],
      6.9,
      HUE.right,
      comes(t, 2),
    ),
    ...listed(
      "cannot",
      "What it can't say",
      [
        "By itself, why someone is forgetful: there may be other",
        "causes too. Or whether a healthy person will get it: by one",
        "model, most with amyloid and no signs never do (2018).",
      ],
      [0.25, -1.55],
      6.9,
      HUE.harm,
      comes(t, 2),
    ),
    ...titles("How it is found", FOUND_SAID[saidAt(t)]!),
  ];
}

// ----- What treatments do -----------------------------------------------------------------------------------------

/** Medicines that ease the signs, against a placebo: points gained of 70, and how many of 100 stopped because of side effects (Birks 2006). */
export const EASED = {
  points: 2.7,
  of: 70,
  stopped: 29,
  stoppedWithout: 18,
} as const;
/** An antibody that clears plaque, against a placebo: how much worse after 18 months on a scale to 18, and how many of 100 had swelling in the brain on a scan (Sims and others 2023). */
export const CLEARED = {
  of: 18,
  worse: 1.72,
  worseWithout: 2.42,
  swelling: 24.0,
  swellingWithout: 2.1,
} as const;
export const TREATED_SAID = [
  "Some medicines ease the signs a little, for a while.",
  "In one trial, antibodies that clear plaque slowed it a little, and in some people the brain swelled.",
  "Whether that gain is large enough to notice is debated.",
  "Much that helps isn't a medicine.",
] as const;
const PANEL = [-2.4, 2.65] as const;
function treated({ step: t }: AlzheimersBuild): Element[] {
  const W = 3.7;
  return [
    ...part("easing", [
      facets([box(THREE[0], 2.73, THREE[0] + 4.6, 2.8)], HUE.withIt, {
        key: "band",
        ...BEHIND,
      }),
      head("Easing the signs", [THREE[0], 2.35]),
      ...small(
        "pointsName",
        ["better at thinking, of 70 points"],
        [THREE[0], 1.92],
      ),
      ...gauge(
        "points",
        [THREE[0], 1.6],
        W,
        EASED.points / EASED.of,
        HUE.withIt,
        EASED.points.toFixed(1),
      ),
      ...small(
        "stoppedName",
        ["stopped for side effects, of 100"],
        [THREE[0], 1.14],
      ),
      ...gauge(
        "stopped",
        [THREE[0], 0.82],
        W,
        EASED.stopped / 100,
        HUE.harm,
        `${EASED.stopped}`,
      ),
      ...small("stoppedWithoutName", ["with a placebo"], [THREE[0], 0.36]),
      ...gauge(
        "stoppedWithout",
        [THREE[0], 0.04],
        W,
        EASED.stoppedWithout / 100,
        HUE.without,
        `${EASED.stoppedWithout}`,
      ),
      ...small("says", ["13 trials, up to a year (2006)."], [THREE[0], -0.42]),
    ]),
    ...part(
      "gain",
      [
        facets([box(PANEL[0], 2.73, PANEL[0] + 4.6, 2.8)], HUE.withIt, {
          key: "band",
          ...BEHIND,
        }),
        head("Clearing plaque: the gain", [PANEL[0], 2.35]),
        ...small("worseName", ["got worse by, of 18 points"], [PANEL[0], 1.92]),
        ...gauge(
          "worse",
          [PANEL[0], 1.6],
          W,
          CLEARED.worse / CLEARED.of,
          HUE.withIt,
          CLEARED.worse.toFixed(1),
        ),
        ...small("worseWithoutName", ["with a placebo"], [PANEL[0], 1.14]),
        ...gauge(
          "worseWithout",
          [PANEL[0], 0.82],
          W,
          CLEARED.worseWithout / CLEARED.of,
          HUE.without,
          CLEARED.worseWithout.toFixed(1),
        ),
        ...small(
          "says",
          [
            "After 18 months, 1,736 people with",
            "early disease (2023). It doesn't bring",
            "back what is lost.",
          ],
          [PANEL[0], 0.36],
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "harm",
      [
        facets([box(PANEL[1], 2.73, PANEL[1] + 4.6, 2.8)], HUE.harm, {
          key: "band",
          ...BEHIND,
        }),
        head("Clearing plaque: the harm", [PANEL[1], 2.35]),
        ...small(
          "swellingName",
          ["swelling in the brain, of 100"],
          [PANEL[1], 1.92],
        ),
        ...gauge(
          "swelling",
          [PANEL[1], 1.6],
          W,
          CLEARED.swelling / 100,
          HUE.harm,
          `${CLEARED.swelling}`,
        ),
        ...small("swellingWithoutName", ["with a placebo"], [PANEL[1], 1.14]),
        ...gauge(
          "swellingWithout",
          [PANEL[1], 0.82],
          W,
          CLEARED.swellingWithout / 100,
          HUE.without,
          `${Math.round(CLEARED.swellingWithout)}`,
        ),
        ...small(
          "says",
          [
            "The same trial, on scans; most felt",
            "nothing. Three deaths were linked",
            "to the antibody, one to the placebo.",
            "Small bleeds happen too.",
          ],
          [PANEL[1], 0.36],
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "debate",
      "Is it enough to notice?",
      [
        "A 2026 review of 17 trials of 7 such medicines: little",
        "or no difference in thinking. Others answer that four of",
        "the 7 cleared little plaque. For the two in use the gain",
        "is larger, and still below the 1 to 2 points that people",
        "are thought to notice.",
      ],
      [THREE[0], -1.35],
      6.9,
      HUE.none,
      comes(t, 2),
    ),
    ...listed(
      "beyond",
      "What helps besides medicines",
      [
        "Doing things together in a group, with talk, music and",
        "games: 2 points better of 30 on a test of thinking, and",
        "a little better mood and quality of life (a 2023 review",
        "of 37 trials). Also keeping active, seeing people, and a",
        "home that is easy to find one's way in.",
      ],
      [0.25, -1.35],
      6.9,
      HUE.help,
      comes(t, 3),
    ),
    ...titles("What treatments do", TREATED_SAID[saidAt(t)]!),
  ];
}

// ----- Over the years ---------------------------------------------------------------------------------------------

export const YEARS_SAID = [
  "It goes slowly, and differently in each person.",
  "The person stays a person. Much helps them, and those who care for them.",
] as const;
function years({ step: t }: AlzheimersBuild): Element[] {
  const stage = (
    key: string,
    heading: string,
    says: readonly string[],
    i: number,
  ): Element =>
    group({ key }, [
      facets(
        [
          [
            [THREE[i]!, 2.62 + 0.05 * i],
            [THREE[i]! + 4.85, 2.62 + 0.05 * (i + 1)],
            [THREE[i]! + 4.85, 2.58 - 0.05 * (i + 1)],
            [THREE[i]!, 2.58 - 0.05 * i],
          ],
        ],
        HUE.counted,
        { key: "stageBand", ...BEHIND },
      ),
      head(heading, [THREE[i]!, 2.05]),
      ...small("says", says, [THREE[i]!, 1.67]),
    ]);
  return [
    ...part("stages", [
      stage(
        "early",
        "Early",
        [
          "Forgetting recent conversations and",
          "names, losing things, looking for",
          "words. Most things still go well.",
        ],
        0,
      ),
      stage(
        "middle",
        "Middle",
        [
          "More confusion, mixed-up days and",
          "places, changes in mood and sleep.",
          "Help with some everyday things.",
        ],
        1,
      ),
      stage(
        "late",
        "Late",
        [
          "Few words, trouble with walking,",
          "eating and swallowing. Help with",
          "everything.",
        ],
        2,
      ),
    ]),
    ...listed(
      "helpsPerson",
      "What helps the person",
      [
        "• a daily routine, and things they enjoy",
        "• friends, family, music and moving",
        "• notes, and a clock that is easy to read",
        "• a calm home, simple words and short sentences",
        "• making plans early, while they can say what they want",
      ],
      [THREE[0], -0.15],
      6.9,
      HUE.help,
      comes(t, 1),
    ),
    ...listed(
      "helpsCarer",
      "What helps whoever cares for them",
      [
        "• regular breaks, and people to share the care with",
        "• others who know what it is like, and training",
        "• taking care of their own health",
        "• knowing that the person isn't being difficult",
        "   on purpose",
      ],
      [0.25, -0.15],
      6.9,
      HUE.help,
      comes(t, 1),
    ),
    ...titles("How it goes, and what helps", YEARS_SAID[saidAt(t)]!),
  ];
}

// ----- When to get help -------------------------------------------------------------------------------------------

export const HELP_SAID = [
  "Confusion that comes on suddenly isn't Alzheimer's disease. It needs help now.",
  "When things get worse quickly, there may be a cause that can be treated.",
  "For slow changes in memory, an appointment with a doctor is worth it.",
] as const;
export const HELP = [
  {
    key: "atOnce",
    head: "Call the emergency number",
    fill: "now",
    says: [
      "Sudden confusion, over hours or days:",
      "• not thinking or speaking clearly",
      "• not knowing where they are",
      "• seeing or hearing what isn't there",
      "Also in someone who has dementia.",
      "It can come from an infection, a stroke,",
      "low blood sugar, a medicine, or a head",
      "injury, and can be a danger to life.",
    ],
  },
  {
    key: "quickly",
    head: "See a doctor soon",
    fill: "soon",
    says: [
      "In someone with Alzheimer's disease:",
      "• signs that quickly get worse",
      "• care at home that is no longer",
      "   possible",
    ],
  },
  {
    key: "slowly",
    head: "Make an appointment",
    fill: "later",
    says: [
      "Memory problems that affect everyday",
      "life, or worry someone or their family.",
      "It is often nothing serious, and some",
      "causes can be treated.",
      "It helps to bring someone who knows",
      "the person well.",
    ],
  },
] as const;
function help({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...HELP.flatMap(({ key, head: heading, fill, says }, i) =>
      listed(key, heading, says, [THREE[i]!, 2.4], 4.7, HUE[fill], comes(t, i)),
    ),
    ...small(
      "source",
      [
        "From the pages of the UK health service on sudden confusion, memory loss and Alzheimer's disease, and from MedlinePlus.",
      ],
      [-7.45, -1.6],
    ),
    ...titles("When to get help", HELP_SAID[saidAt(t)]!),
  ];
}

// ----- How long -------------------------------------------------------------------------------------------------

/** How many years people lived on average after any dementia was found, by the age it was found (Brück and others 2025). */
export const LIVED = [
  { key: "women65", age: 65, who: "women", years: 8.0 },
  { key: "men65", age: 65, who: "men", years: 5.7 },
  { key: "women85", age: 85, who: "women", years: 4.5 },
  { key: "men85", age: 85, who: "men", years: 2.2 },
] as const;
export const PER_LIVED = 0.55;
export const LIFESPAN_SAID = [
  "Nobody can say how long it will be for one person.",
  "Nobody can say it for one person. These are averages, by the age it was found.",
] as const;
/** Only for someone who asks: no other view shows this, or says that it is here. */
function lifespan({ step: t }: AlzheimersBuild): Element[] {
  return [
    ...listed(
      "dependsOn",
      "What it depends on",
      [
        "Most of all on a person's age, and also on their health and on what causes the dementia. Many people live with",
        "it for years, and much can help them through those years.",
      ],
      [THREE[0], 2.4],
      14.6,
      HUE.usual,
    ),
    ...part(
      "averages",
      [
        head("Years lived after it was found, on average", [-7.45, 0.75]),
        ...LIVED.flatMap(({ key, age, who: whose, years: lived }, i) => {
          const y = 0.25 - 0.42 * i - (i > 1 ? 0.25 : 0);
          return [
            word(
              `${key}Name`,
              `found at ${age}, ${whose}`,
              [-7.45, y - 0.09],
              0.25,
              "left",
            ),
            ...bar(
              key,
              [-4.9, y],
              lived * PER_LIVED,
              HUE.counted,
              lived.toFixed(1),
            ),
          ];
        }),
        ...small(
          "says",
          [
            "People with any dementia, from 235 studies",
            "taken together (a 2025 review). With",
            "Alzheimer's disease it was about a year",
            "longer than with other kinds. These are",
            "averages: many people lived longer, and",
            "many not as long.",
          ],
          [1.6, 0.35],
        ),
      ],
      comes(t, 1),
    ),
    ...titles("How long people live with dementia", LIFESPAN_SAID[saidAt(t)]!),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<AlzheimersView, (b: AlzheimersBuild) => readonly Element[]>
> = {
  dementia,
  forgetting,
  course,
  plaques,
  cause,
  who,
  found,
  treated,
  years,
  help,
  lifespan,
};
const SILHOUETTE: Readonly<Record<AlzheimersView, readonly string[]>> = {
  dementia: ["signsTogether"],
  forgetting: ["usual"],
  course: ["brainNow", "closeUp"],
  plaques: ["thinkingWell"],
  cause: ["known"],
  who: ["byAge"],
  found: ["together"],
  treated: ["easing"],
  years: ["stages"],
  help: ["atOnce"],
  lifespan: ["dependsOn"],
};
const INKED = [
  "frontal_lobeFold",
  "band",
  "ground",
  "counted",
  "stageBand",
] as const;
export const drawAlzheimers = (b: AlzheimersBuild): Element[] => [
  group(
    { key: "alzheimersDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const ALZHEIMERS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function alzheimersAnchors(b: AlzheimersBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "dementia":
      return {
        signsTogether: [-5.6, 1.9],
        ...from(1, { causes: [CARD_X[0] + 0.8, CARD_Y[0] - 0.8] }),
        ...from(2, { oftenMixed: [CARD_X[0] + 0.07, -2.15] }),
      };
    case "forgetting":
      return {
        usual: [-7.0, 2.76],
        notATest: [-7.35, -0.37],
        suddenly: [-7.0, -1.09],
        ...from(1, { notUsual: [-2.0, 2.76] }),
        ...from(2, { canBeTreated: [3.0, 2.76] }),
      };
    case "course":
      return {
        brainNow: [-5.6, 1.9],
        closeUp: [-2.6, 0.1],
        now: [1.7, 2.63],
        timeline: [-5.0, -1.34],
      };
    case "plaques":
      return {
        thinkingWell: [-7.38, 2.1],
        ...from(1, { inALifetime: [-7.38, -1.05] }),
      };
    case "cause":
      return {
        known: [-7.0, 2.76],
        ...from(1, { reasonsFor: [-2.0, 2.76], reasonsAgainst: [3.0, 2.76] }),
        ...from(2, { notKnown: [-7.0, -0.54] }),
      };
    case "who":
      return {
        byAge: [-7.38, 2.1],
        ...from(1, { genes: [2.2, 2.1] }),
        ...from(2, { canChange: [-7.0, -1.59] }),
      };
    case "found":
      return {
        together: [-7.0, 2.76],
        ...from(1, { bloodTest: [-2.0, 1.6] }),
        ...from(2, { can: [-7.0, -1.19], cannot: [0.7, -1.19] }),
      };
    case "treated":
      return {
        easing: [-7.0, 1.6],
        ...from(1, { gain: [-2.0, 1.6], harm: [3.0, 1.6] }),
        ...from(2, { debate: [-7.0, -0.99] }),
        ...from(3, { beyond: [0.7, -0.99] }),
      };
    case "years":
      return {
        stages: [-5.0, 2.6],
        ...from(1, { helpsPerson: [-7.0, 0.21], helpsCarer: [0.7, 0.21] }),
      };
    case "lifespan":
      return {
        dependsOn: [-7.0, 2.76],
        ...from(1, { averages: [-4.5, 0.25] }),
      };
    default:
      return {
        atOnce: [-7.0, 2.76],
        ...from(1, { quickly: [-2.0, 2.76] }),
        ...from(2, { slowly: [3.0, 2.76] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("dementia")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  signsTogether: MAIN,
  causes: `${MAIN}, from step 1`,
  usual: IN("forgetting"),
  notATest: IN("forgetting"),
  suddenly: IN("forgetting"),
  notUsual: `${IN("forgetting")} from step 1`,
  canBeTreated: `${IN("forgetting")} at step 2`,
  brainNow: IN("course"),
  closeUp: IN("course"),
  now: IN("course"),
  timeline: IN("course"),
  thinkingWell: IN("plaques"),
  inALifetime: `${IN("plaques")} at step 1`,
  known: IN("cause"),
  reasonsFor: `${IN("cause")} from step 1`,
  reasonsAgainst: `${IN("cause")} from step 1`,
  notKnown: `${IN("cause")} at step 2`,
  byAge: IN("who"),
  genes: `${IN("who")} from step 1`,
  canChange: `${IN("who")} at step 2`,
  oftenMixed: `${IN("dementia")} at step 2`,
  together: IN("found"),
  bloodTest: `${IN("found")} from step 1`,
  can: `${IN("found")} at step 2`,
  cannot: `${IN("found")} at step 2`,
  easing: IN("treated"),
  gain: `${IN("treated")} from step 1`,
  harm: `${IN("treated")} from step 1`,
  debate: `${IN("treated")} from step 2`,
  beyond: `${IN("treated")} at step 3`,
  stages: IN("years"),
  helpsPerson: `${IN("years")} at step 1`,
  helpsCarer: `${IN("years")} at step 1`,
  atOnce: IN("help"),
  quickly: `${IN("help")} from step 1`,
  slowly: `${IN("help")} at step 2`,
  dependsOn: IN("lifespan"),
  averages: `${IN("lifespan")} at step 1`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "dementia" what dementia is, and its causes side by side; "forgetting" what isn't dementia; "course" what changes in Alzheimer's disease and when, the plaques, the tangles, the links, the brain and the words moving together; "plaques" that many people with plaques never get it; "cause" what is known, what is debated and what isn't known; "who" by age, genes, and what can be changed; "found" how it is found, and what a blood test can say; "treated" what treatments gain and harm; "years" how it goes, and what helps; "help" when to get help, the most urgent first; "lifespan" how long people live with dementia, only for someone who asks how long. */
  shows: z.enum(ALZHEIMERS_VIEWS).default("dementia"),
  /** "dementia": 0 a group of signs, 1 its causes, 2 more than one at once. "forgetting": 0 usual with age, 1 not usual, 2 other causes. "course": 0 healthy, 1 plaques, 2 tangles, 3 the hippocampus smaller, 4 when it is found, 5 years later. "plaques": 0 people who think as usual, 1 in a lifetime. "cause": 0 known, 1 debated, 2 not known. "who": 0 age, 1 genes, 2 what can be changed. "found": 0 what is put together, 1 a blood test, 2 what it can and can't say. "treated": 0 easing the signs, 1 clearing plaque, its gain and its harm, 2 whether it is enough, 3 besides medicines. "years": 0 early to late, 1 what helps. "help": 0 the emergency number, 1 soon, 2 an appointment. "lifespan": 0 that nobody can say for one person, 1 averages by age. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): AlzheimersBuild {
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

export const Alzheimers = component({
  describe:
    "What dementia is, and Alzheimer's disease, its most common cause: what changes in the brain and when, who gets it, how it is found, what treatments do, how it goes, and when to get help.",
  props,
  presets: "asset",
  render: (p: Props) => drawAlzheimers(buildOf(p)),
  anchors: (p: Props) => alzheimersAnchors(buildOf(p)),
  bounds: () => ALZHEIMERS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawAlzheimers(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
