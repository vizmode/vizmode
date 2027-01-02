/**
 * How living things live together (notebooks/assets.md, "Symbiosis and
 * pollination"): who gains and who pays, and how that line moves; seven
 * pairs, and what each gives; a flower cut open, and its pollen's way to
 * a seed; how flowers pay, and how some flowers and some bees cheat; who
 * pollinates what; what crops need; what is known of the bees; Darwin's
 * orchid and the moth he foretold; and what happens when a partner goes.
 *
 * What is counted is drawn as a count, and each number is one study's.
 */

import { lined } from "./cell-draw.ts";
import { DEG, dots, facets, ribbon, soft, strokes } from "./cell-geom.ts";
import {
  BEHIND,
  PAGE,
  arrow,
  beads,
  blocks,
  cards,
  comes,
  during,
  eased,
  grid,
  keeper,
  leaves,
  lit,
  on,
  paper,
  seeded,
  stood,
  swapped,
  titled,
} from "./cards.ts";
import type { Box } from "./cards.ts";
import { component, z } from "./component.ts";
import { Cnidarian } from "./cnidarian.ts";
import { lines } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { Fish } from "./fish.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { KIN } from "./symbiosis-kin.ts";
import type { Kin, KinKey } from "./symbiosis-kin.ts";
import { drawnKeys } from "./unseen.ts";

export const SYMBIOSIS_VIEWS = [
  "ways",
  "slide",
  "pairs",
  "flower",
  "pay",
  "who",
  "crops",
  "bees",
  "darwin",
  "gone",
] as const;
export type SymbiosisView = (typeof SYMBIOSIS_VIEWS)[number];
export const LAST: Readonly<Record<SymbiosisView, number>> = {
  ways: 2,
  slide: 1,
  pairs: 6,
  flower: 4,
  pay: 2,
  who: 4,
  crops: 2,
  bees: 3,
  darwin: 3,
  gone: 2,
};
export interface SymbiosisBuild {
  readonly shows: SymbiosisView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and the library's own ---------------------------------------------------------------

const HUE = {
  gain: "#137f7b",
  pays: "#c5386c",
  none: "#cfc9bc",
  /** A dot that stands for one that none of it holds for: dark enough to be counted in either theme. */
  noneDot: "#aea695",
  axis: "#8d8a83",
  sea: "#a9d3dd",
  deep: "#7fb6c6",
  sky: "#dcebf3",
  night: "#26324a",
  soil: "#8a6d4c",
  leaf: "#4d8a3f",
  stem: "#6d9a4a",
  trunk: "#7a5c3e",
  pollen: "#e5a81e",
  nectar: "#e8c95a",
  petal: "#d86a9a",
  petalPale: "#f0b9cf",
  ovary: "#8fb56a",
  ovule: "#f4efd9",
  alga: "#a98a2c",
} as const;
const LEFT_PICTURE: Box = [-7.1, -2.45, -0.42, 2.65];
/** A picture kept in its frame. */
const framed = (key: string, at: Box, els: readonly Element[]): Element =>
  group({ key, clip: at }, els);
const kept = keeper("symbiosis");
const figure = (who: KinKey): Element[] => {
  const kin: Kin = KIN[who];
  return kept(who, kin.from, kin.build);
};
const beast = (
  key: string,
  who: KinKey,
  at: Vec,
  wide: number,
  flip = false,
): Element => stood(key, figure(who), KIN[who].box, at, wide, flip);
/** A sea anemone with long tentacles, as anemonefish live in. */
const ANEMONE = {
  form: "anemone",
  rows: 4,
  tentacles: 110,
  proportions: { width: 1.15, tentacles: 0.52, thickness: 0.05 },
  color: "#8c5a86",
  tentacleColor: "#d9b9a8",
  discColor: "#c79aa0",
} as const;
const ANEMONE_BOX = [-1.9, -0.4, 1.9, 1.9] as const;
const anemone = (key: string, at: Vec, wide: number): Element =>
  stood(key, kept("anemone", Cnidarian, ANEMONE), ANEMONE_BOX, at, wide);
/** A cleaner wrasse: small and slim, blue, with a dark stripe. */
const WRASSE = {
  body: "fusiform",
  tail: "truncate",
  markings: "stripes",
  marks: 1,
  lateralLine: false,
  proportions: { length: 1.15, depth: 0.55, eye: 0.9 },
  color: "#5fa8dc",
  back: false,
  belly: false,
  fins: "#7fbde6",
  accent: "#16202e",
  iris: "#2a2a2a",
} as const;
const WRASSE_BOX = [-1.8, -0.4, 1.6, 0.5] as const;
const wrasse = (key: string, at: Vec, wide: number, flip = false): Element =>
  stood(key, kept("wrasse", Fish, WRASSE), WRASSE_BOX, at, wide, flip);

// ----- Who gains, and who pays ------------------------------------------------------------------------

/** What living together does for each, from -1, a heavy cost, to 1, a large gain, at the steps of "ways". */
export const WAYS = [
  { guest: 0.8, host: 0.75 },
  { guest: 0.8, host: 0 },
  { guest: 0.8, host: -0.7 },
] as const;
const between = (all: readonly number[], t: number): number => {
  const i = Math.min(all.length - 1, Math.floor(t));
  return lerp(all[i]!, all[Math.min(all.length - 1, i + 1)]!, eased(t - i));
};
const ZERO = -0.15;
const TALL = 1.75;
/** A bar up for a gain and down for a cost, from a line that is neither. */
const gauge = (key: string, x: number, value: number): Element[] => [
  ...blocks(
    `${key}Track`,
    [[x - 0.45, ZERO - TALL, x + 0.45, ZERO + TALL]],
    HUE.none,
  ),
  ...(Math.abs(value) < 0.012
    ? []
    : blocks(
        `${key}Level`,
        [
          value > 0
            ? [x - 0.45, ZERO, x + 0.45, ZERO + value * TALL]
            : [x - 0.45, ZERO + value * TALL, x + 0.45, ZERO],
        ],
        value > 0 ? HUE.gain : HUE.pays,
      )),
];
const scale = (from: number, to: number): Element[] => [
  lines(
    [
      [
        [from, ZERO],
        [to, ZERO],
      ],
    ],
    0.05,
    { key: "neither", stroke: HUE.axis },
  ),
  ...on(
    "gainsSaid",
    ["gains"],
    [from, ZERO + TALL - 0.1],
    "left",
    0.27,
    HUE.gain,
  ),
  ...on("neitherSaid", ["neither"], [from, ZERO + 0.24], "left", 0.25),
  ...on(
    "paysSaid",
    ["pays"],
    [from, ZERO - TALL + 0.1],
    "left",
    0.27,
    HUE.pays,
  ),
];
const WAYS_SAID = [
  "Both gain. That is mutualism. Each does better with the other than without.",
  "One gains, and the other isn't troubled. That is commensalism.",
  "One gains, and the other pays. That is parasitism.",
] as const;
const PARTNERS = [
  ["clownfish", "anemone"],
  ["barnacles", "whale"],
  ["fleas", "cat"],
] as const;
/** Barnacles in a patch: small cones with a mouth on top. */
const barnacles = (key: string, at: readonly Vec[], r: number): Element =>
  group({ key }, [
    facets(
      at.map(([x, y]): Vec[] => [
        [x - r, y - r * 0.55],
        [x - r * 0.45, y + r * 0.6],
        [x + r * 0.45, y + r * 0.6],
        [x + r, y - r * 0.55],
      ]),
      "#d9d4c6",
      { key: "shells" },
    ),
    dots(
      at.map(([x, y]) => [x, y + r * 0.5, r * 0.3] as const),
      "#6b6458",
      { key: "mouths" },
    ),
  ]);
function ways({ step: t }: SymbiosisBuild): Element[] {
  const shown = (i: number): number =>
    i === 0 ? leaves(t, 1) : i === 1 ? during(t, 1, 2) : comes(t, 2);
  return [
    ...titled(t, WAYS_SAID, "Three ways to live together"),
    ...cards(),
    ...lit("bothGain", shown(0), [
      framed("fishFrame", LEFT_PICTURE, [
        ...blocks("seaWater", [LEFT_PICTURE], HUE.sea),
        ...blocks("seaFloor", [[-7.1, -2.45, -0.42, -2.0]], "#cbb98f"),
        anemone("anemoneHome", [-3.76, -2.2], 5.0),
        beast("fishHome", "clownfish", [-4.5, 0.15], 2.1),
        beast("fishMate", "clownfish", [-2.5, 0.75], 1.4, true),
      ]),
    ]),
    ...lit("oneGains", shown(1), [
      framed("whaleFrame", LEFT_PICTURE, [
        ...blocks("openSea", [LEFT_PICTURE], HUE.deep),
        beast("whale", "whale", [-3.76, -0.35], 6.3),
        barnacles(
          "barnaclesOn",
          [
            [-1.5, 1.12],
            [-1.36, 1.2],
            [-1.22, 1.1],
            [-1.08, 1.22],
            [-1.3, 1.0],
            [-2.75, 0.3],
            [-2.88, 0.2],
          ],
          0.07,
        ),
        dots([[-5.5, -1.3, 0.98]], "#3b4148", { key: "closeSkin" }),
        barnacles(
          "barnacles",
          [
            [-5.95, -1.05],
            [-5.3, -0.95],
            [-5.65, -1.6],
            [-4.98, -1.5],
          ],
          0.3,
        ),
        ...on(
          "closeSaid",
          ["barnacles, up close"],
          [-4.3, -1.35],
          "left",
          0.25,
        ),
      ]),
    ]),
    ...lit("onePays", shown(2), [
      framed("catFrame", LEFT_PICTURE, [
        ...blocks("rug", [LEFT_PICTURE], "#e4dccb"),
        beast("cat", "cat", [-3.76, -2.1], 5.6),
        beast("fleaNear", "flea", [-5.4, 0.9], 1.5),
        ...on(
          "fleaSaid",
          ["a flea, drawn far too big"],
          [-4.5, 1.9],
          "left",
          0.25,
        ),
        ...beads(
          "fleasOn",
          [
            [-4.6, -0.55],
            [-4.1, -0.3],
            [-3.5, -0.5],
            [-3.0, -0.25],
            [-4.3, -0.8],
          ],
          0.045,
          "#3a2416",
        ),
      ]),
    ]),
    ...[
      "The fish is safe there, and its waste feeds its host.",
      "A barnacle gets a home that moves through its food.",
      "Fleas drink its blood, and can give it a tapeworm.",
    ].flatMap((says, i) =>
      lit(
        `captionOf${i}`,
        shown(i),
        on("captionSaid", [says], [-7.1, -2.86], "left", 0.26),
      ),
    ),
    ...scale(0.47, 7.0),
    ...gauge(
      "guest",
      3.05,
      between(
        WAYS.map((w) => w.guest),
        t,
      ),
    ),
    ...gauge(
      "host",
      5.55,
      between(
        WAYS.map((w) => w.host),
        t,
      ),
    ),
    ...PARTNERS.flatMap(([a, b], i) =>
      lit(`names${i}`, shown(i), [
        ...on("guestSaid", [a], [3.05, -2.2], "center", 0.3),
        ...on("hostSaid", [b], [5.55, -2.2], "center", 0.3),
      ]),
    ),
    ...on(
      "waySaid",
      ["what living together does for each"],
      [0.47, 2.5],
      "left",
      0.3,
    ),
    ...on(
      "howFarSaid",
      ["How far each bar goes shows which way, not how much."],
      [0.47, -2.8],
      "left",
      0.24,
    ),
  ];
}

// ----- The line between them moves ---------------------------------------------------------------------

/** Aphids on a pair of bean plants after a week, on average (Oliver and others 2012). */
export const APHIDS = { alone: 147, calm: 146, hungry: 119 } as const;
const SLIDE_SAID = [
  "Ants drink the sweet honeydew that aphids let fall, and keep aphid hunters away.",
  "But with young to feed in the nest, ants cost the aphids. The line moves.",
] as const;
const APHID_GREEN = "#7fa63c";
function slide({ step: t }: SymbiosisBuild): Element[] {
  const count = (key: string, n: number, y: number, fill: string): Element[] =>
    beads(key, grid(n, 30, [0.55, y], 0.212, 0.2), 0.08, fill);
  const k = comes(t, 1);
  return [
    ...titled(t, SLIDE_SAID, "The same pair, and the line moves"),
    ...cards(),
    framed("beanFrame", LEFT_PICTURE, [
      ...blocks("leafShade", [LEFT_PICTURE], "#e2ead2"),
      facets(
        [
          ribbon(
            [
              [-7.6, -1.5],
              [-5, -1.25],
              [-2.6, -1.3],
              [0.1, -1.05],
            ],
            () => 0.2,
          ),
        ],
        HUE.stem,
        { key: "beanStem" },
      ),
    ]),
    beast("aphidOne", "aphid", [-5.95, -1.1], 1.7),
    beast("aphidTwo", "aphid", [-4.25, -1.12], 1.5),
    dots(
      [
        [-6.8, -0.5, 0.13],
        [-3.3, -0.35, 0.16],
      ],
      HUE.nectar,
      { key: "honeydew" },
    ),
    beast("antHere", "ant", [-1.85, -1.1], 2.5, true),
    ...on("aphidSaid", ["aphids"], [-5.2, 0.45], "center", 0.28),
    ...on("dewSaid", ["honeydew"], [-3.4, 0.25], "center", 0.26),
    ...on("antSaid", ["ant"], [-1.75, 0.45], "center", 0.28),
    ...lit("brood", k, [
      soft(
        [
          [
            [-5.3, 1.45],
            [-5.05, 1.85],
            [-4.4, 2.05],
            [-3.7, 2.1],
            [-2.95, 2.02],
            [-2.4, 1.8],
            [-2.2, 1.42],
            [-2.55, 1.1],
            [-3.3, 0.96],
            [-4.1, 0.95],
            [-4.9, 1.06],
          ],
        ],
        "#8a6d4c",
        { key: "nestHole" },
      ),
      soft(
        [
          [-4.65, 1.62],
          [-3.85, 1.8],
          [-3.05, 1.65],
          [-4.25, 1.25],
          [-3.35, 1.25],
        ].map(([x, y]): Vec[] =>
          Array.from({ length: 8 }, (_, k): Vec => {
            const c = (k / 8) * 360 * DEG;
            return [
              x! + libm.cos(c) * 0.27,
              y! + libm.sin(c) * (k < 4 ? 0.13 : 0.15),
            ];
          }),
        ),
        "#f3ead2",
        { key: "young" },
      ),
      ...on(
        "youngSaid",
        ["ant young in the nest, hungry"],
        [-3.76, 2.38],
        "center",
        0.26,
      ),
    ]),
    ...on(
      "stemSaid",
      ["black garden ants and bean aphids, in a lab"],
      [-7.1, -2.86],
      "left",
      0.26,
    ),
    ...on("weekName", ["aphids after a week"], [0.47, 2.5], "left", 0.3),
    ...on("aloneSaid", [`no ants: ${APHIDS.alone}`], [0.47, 2.0], "left", 0.27),
    ...count("aloneDots", APHIDS.alone, 1.68, HUE.axis),
    ...on(
      "calmSaid",
      [`ants with no young to feed: ${APHIDS.calm}`],
      [0.47, 0.42],
      "left",
      0.27,
    ),
    ...count("calmDots", APHIDS.calm, 0.1, APHID_GREEN),
    ...lit("hungryAnts", k, [
      ...on(
        "hungrySaid",
        [`ants with young to feed: ${APHIDS.hungry}`],
        [0.47, -1.16],
        "left",
        0.27,
        HUE.pays,
      ),
      ...count("hungryDots", APHIDS.hungry, -1.48, HUE.pays),
    ]),
    ...on(
      "labSaid",
      ["Nothing hunted them here, so guards were no help."],
      [0.47, -2.72],
      "left",
      0.25,
    ),
  ];
}
/** Ant young: pale, legless and curved. */

// ----- Seven pairs ----------------------------------------------------------------------------------------

interface Pair {
  /** What the two make together, when it has a name. */
  readonly both?: string;
  readonly key: string;
  readonly title: string;
  readonly a: string;
  readonly b: string;
  /** What the first gives the second, and the second the first. */
  readonly gives: readonly string[];
  readonly gets: readonly string[];
  readonly fact: string;
}
export const PAIRS: readonly Pair[] = [
  {
    key: "stingHome",
    title:
      "Clownfish and anemones. The fish lives where others would be stung.",
    a: "clownfish",
    b: "sea anemone",
    gives: ["its waste, which feeds the anemone,", "and a guard"],
    gets: ["a safe home among the stings"],
    fact: "Over three years, anemones with such a fish grew three times as fast.",
  },
  {
    key: "lichenBody",
    both: "lichen",
    title: "A lichen is two living things, or more, in one body.",
    a: "fungus",
    b: "green alga",
    gives: ["shelter, and minerals"],
    gets: ["food it makes from light"],
    fact: "Other fungi, algae and bacteria often live in it too.",
  },
  {
    key: "coralBody",
    title:
      "Corals keep tiny algae in their flesh, and live on what these make.",
    a: "coral",
    b: "algae inside it",
    gives: ["a safe place, and what they", "need to make food from light"],
    gets: ["up to 90 of every 100 parts", "of the food they make"],
    fact: "When the water is too warm, corals drive them out. Without them they can die.",
  },
  {
    key: "thornGuards",
    title:
      "Whistling thorn trees in East Africa house and feed their own guards.",
    a: "whistling thorn",
    b: "ants",
    gives: ["nectar, and hollow thorns", "to live in"],
    gets: ["bites for whatever eats the tree"],
    fact: "Elephants leave trees with ants alone, and eat those without.",
  },
  {
    key: "cleaning",
    title: "Reef fish come to the cleaner wrasse, which keeps to its own spot.",
    a: "cleaner wrasse",
    b: "a fish with parasites",
    gives: ["its skin picked clean"],
    gets: ["a meal of parasites"],
    fact: "It likes the slime on their skin better, and may cheat. Then they often leave.",
  },
  {
    key: "rootTrade",
    title: "Under most plants, roots and fungi trade.",
    a: "pine",
    b: "fungus on its roots",
    gives: ["sugar it makes from light"],
    gets: ["water, and nutrients such as", "phosphate and nitrogen"],
    fact: "Of every 100 kinds of vascular plant, about 85 have a root fungus.",
  },
  {
    key: "insideUs",
    title: "And us: most of our microbes live in the gut.",
    a: "a person",
    b: "gut bacteria",
    gives: ["food, and a warm place to live"],
    gets: ["useful acids, from fiber", "we can't digest"],
    fact: "About 38 trillion of them, beside some 30 trillion cells of our own.",
  },
];
const A_BOX: Box = [-7.1, -1.45, -2.95, 2.65];
const B_BOX: Box = [2.95, -1.45, 7.1, 2.65];
/** What each of a pair looks like, in its frame. */
const PICTURES: readonly (() => Element[])[] = [
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], HUE.sea),
    beast("pairFish", "clownfish", [-5.02, -0.2], 3.3),
    anemone("pairAnemone", [5.02, -1.4], 3.5),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], "#e9e4d6"),
    threads("hyphae", 21, A_BOX),
    ...algae("greenCells", 9, B_BOX, "#5f9a3c", 26, 0.24),
    beast("wholeLichen", "lichen", [0, -1.45], 1.6),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], HUE.sea),
    ...polyp("polyp", [-5.02, -1.1]),
    ...algae("goldCells", 15, B_BOX, HUE.alga, 30, 0.2),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], "#eadfb8"),
    ...thorn("thornTreeHere", [-5.1, -1.3], 0.92),
    beast("guard", "ant", [5.02, 0.1], 3.5, true),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], HUE.sea),
    wrasse("cleaner", [-5.02, 0.2], 3.1),
    beast("client", "porcupinefish", [5.02, -0.2], 3.6, true),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], HUE.sky),
    ...blocks("frameSoil", [[-7.1, -1.45, -2.95, -0.7]], HUE.soil),
    beast("pineHere", "pine", [-5.02, -0.75], 1.15),
    strokes(
      [
        [
          [-5.02, -0.68],
          [-5.35, -0.92],
          [-5.95, -1.02],
          [-6.5, -1.2],
        ],
        [
          [-5.02, -0.68],
          [-5.2, -1.05],
          [-5.45, -1.35],
        ],
        [
          [-5.02, -0.68],
          [-4.9, -1.0],
          [-4.75, -1.38],
        ],
        [
          [-5.02, -0.68],
          [-4.6, -0.95],
          [-4.1, -1.0],
          [-3.55, -1.2],
        ],
      ],
      "#d8c29c",
      0.07,
      { key: "pineRoots" },
    ),
    beast("capHere", "mushroom", [5.02, -1.35], 3.6),
  ],
  () => [
    ...blocks("frameA", [A_BOX, B_BOX], "#f0dfd2"),
    ...gut("gut", [-5.02, 0.6]),
    beast("gutBacterium", "bacterium", [5.02, -0.4], 3.4),
  ],
];
/** Fungal threads, or roots, wandering over a box. */
const threads = (
  key: string,
  seed: number,
  [x0, y0, x1, y1]: Box,
  color = "#b98a4a",
  n = 26,
): Element => {
  const r = seeded(seed);
  return group({ key, clip: [x0, y0, x1, y1] }, [
    strokes(
      Array.from({ length: n }, (): Vec[] => {
        let [x, y] = [lerp(x0, x1, r()), lerp(y0, y1, r())];
        let a = r() * 360;
        return Array.from({ length: 6 }, (): Vec => {
          a += (r() - 0.5) * 80;
          x += libm.cos(a * DEG) * 0.42;
          y += libm.sin(a * DEG) * 0.42;
          return [x, y];
        });
      }),
      color,
      0.07,
      { key: "threads" },
    ),
  ]);
};
/** Round cells scattered over a box, apart from each other. */
const algae = (
  key: string,
  seed: number,
  [x0, y0, x1, y1]: Box,
  color: string,
  n: number,
  size: number,
): Element[] => {
  const r = seeded(seed);
  const at: Vec[] = [];
  for (let tries = 0; at.length < n && tries < 2000; tries++) {
    const q: Vec = [
      lerp(x0 + size * 1.3, x1 - size * 1.3, r()),
      lerp(y0 + size * 1.3, y1 - size * 1.3, r()),
    ];
    if (at.every((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) > size * 2.25)) {
      at.push(q);
    }
  }
  return [
    group({ key }, [
      ...beads("cells", at, size, color),
      ...beads(
        "cores",
        at.map(([x, y]): Vec => [x + size * 0.2, y]),
        size * 0.45,
        mix(color, "#ffffff", 0.4),
      ),
    ]),
  ];
};
/** A coral animal, cut to show its algae: a cup, a mouth and a ring of tentacles. */
const polyp = (key: string, [x, y]: Vec): Element[] => {
  const arms = [-62, -40, -18, 4, 26, 48, 66].map((a, i) => {
    const turn = (90 - a + 2) * DEG;
    const root: Vec = [x + (i - 3) * 0.3, y + 1.9];
    return ribbon(
      [0, 0.4, 0.8, 1.25].map((u): Vec => [
        root[0] + libm.cos(turn) * u,
        root[1] + libm.sin(turn) * u,
      ]),
      (u) => 0.15 * (1 - u * 0.45),
    );
  });
  const inside: Vec[] = [
    [x - 0.85, y + 0.5],
    [x - 0.8, y + 0.95],
    [x - 0.75, y + 1.4],
    [x + 0.85, y + 0.5],
    [x + 0.8, y + 0.95],
    [x + 0.75, y + 1.4],
    [x - 0.45, y + 0.12],
    [x + 0.45, y + 0.12],
    [x, y + 0.1],
    [x - 0.95, y + 2.25],
    [x + 0.95, y + 2.25],
    [x - 0.35, y + 2.5],
    [x + 0.35, y + 2.5],
  ];
  return [
    group({ key }, [
      ...blocks("cup", [[x - 1.5, y - 0.35, x + 1.5, y - 0.05]], "#e9e3d2"),
      soft(arms, "#e0a98c", { key: "arms" }),
      soft(
        [
          [
            [x - 1.1, y - 0.1],
            [x - 1.15, y + 0.9],
            [x - 1.0, y + 1.8],
            [x, y + 2.05],
            [x + 1.0, y + 1.8],
            [x + 1.15, y + 0.9],
            [x + 1.1, y - 0.1],
            [x, y - 0.18],
          ],
        ],
        "#e0a98c",
        { key: "wall" },
      ),
      soft(
        [
          [
            [x - 0.55, y + 0.35],
            [x - 0.55, y + 1.2],
            [x - 0.16, y + 2.0],
            [x + 0.16, y + 2.0],
            [x + 0.55, y + 1.2],
            [x + 0.55, y + 0.35],
            [x, y + 0.2],
          ],
        ],
        "#b9705c",
        { key: "hollow" },
      ),
      ...beads("insideAlgae", inside, 0.085, HUE.alga),
    ]),
  ];
};
/** A whistling thorn: a low tree with swollen thorns for ants to live in. */
const thorn = (key: string, [x, y]: Vec, s: number, homes = 6): Element[] => {
  const p = (a: number, b: number): Vec => [x + a * s, y + b * s];
  const galls: Vec[] = [
    p(-1.15, 1.75),
    p(-0.3, 2.05),
    p(0.47, 1.95),
    p(1.35, 2.15),
    p(-0.75, 2.6),
    p(0.35, 2.75),
  ].slice(0, homes);
  return [
    group({ key }, [
      strokes(
        [
          [p(0, 0), p(0.02, 0.7), p(-0.1, 1.3)],
          [p(0, 0.7), p(-0.6, 1.3), p(-1.4, 1.9)],
          [p(-0.1, 1.2), p(-0.3, 2.0), p(-0.8, 2.8)],
          [p(0, 0.9), p(0.5, 1.5), p(0.4, 2.9)],
          [p(0.02, 0.75), p(0.8, 1.4), p(1.6, 2.3)],
        ],
        HUE.trunk,
        0.14 * s,
        { key: "limbs" },
      ),
      soft(
        [
          [-1.5, 2.2],
          [-1.3, 2.62],
          [-0.95, 2.95],
          [-0.15, 3.1],
          [0.55, 3.15],
          [1.1, 2.65],
          [1.55, 2.5],
        ].map(([a, b], i): Vec[] =>
          Array.from({ length: 8 }, (_, k): Vec => {
            const c = (k / 8) * 360 * DEG;
            const d = 0.36 + ((i * 3 + k * 5) % 4) * 0.05;
            return p(a! + libm.cos(c) * d * 1.25, b! + libm.sin(c) * d * 0.7);
          }),
        ),
        "#7c9a4e",
        { key: "leafTufts" },
      ),
      ...beads("hollowThorns", galls, 0.17 * s, "#5b4030"),
      ...beads(
        "doors",
        galls.map(([a, b]): Vec => [a + 0.04, b]),
        0.05 * s,
        "#1f1612",
      ),
    ]),
  ];
};
/** A gut, as a doctor draws one: the large bowel around the small. */
const gut = (key: string, [x, y]: Vec): Element[] => {
  const at = (all: readonly Vec[]): Vec[] =>
    all.map(([a, b]): Vec => [x + a, y + b]);
  return [
    group({ key }, [
      strokes(
        [
          at([
            [-1.2, -1.1],
            [-1.3, -0.2],
            [-1.2, 1.0],
            [0, 0.95],
            [1.25, 1.1],
            [1.3, -0.2],
            [1.05, -1.0],
            [0.25, -1.5],
          ]),
        ],
        "#d98f7c",
        0.5,
        { key: "largeBowel" },
      ),
      strokes(
        [
          at([
            [-0.7, 0.45],
            [0.75, 0.45],
            [0.7, 0.1],
            [-0.7, 0.05],
            [-0.7, -0.3],
            [0.7, -0.3],
            [0.65, -0.65],
            [-0.65, -0.7],
          ]),
        ],
        "#eab7a5",
        0.26,
        { key: "smallBowel" },
      ),
    ]),
  ];
};
function pairs({ step: t }: SymbiosisBuild): Element[] {
  return [
    ...titled(
      t,
      PAIRS.map((p) => p.title),
      "What each gives, and what it gets",
    ),
    paper("card", PAGE),
    ...PAIRS.flatMap((p, i) =>
      lit(
        p.key,
        i === 0
          ? leaves(t, 1)
          : i === PAIRS.length - 1
            ? comes(t, i)
            : during(t, i, i + 1),
        [
          framed("pictures", [-7.1, -1.45, 7.1, 2.65], PICTURES[i]!()),
          ...(p.both === undefined
            ? []
            : on("nameBoth", [p.both], [0, -1.85], "center", 0.3)),
          ...on("nameA", [p.a], [-5.02, -1.85], "center", 0.3),
          ...on("nameB", [p.b], [5.02, -1.85], "center", 0.3),
          arrow(
            "givesArrow",
            [
              [-2.55, 1.3],
              [2.55, 1.3],
            ],
            HUE.gain,
            0.09,
          ),
          ...on(
            "givesSaid",
            p.gives,
            [0, 1.72 + (p.gives.length - 1) * 0.38],
            "center",
            0.27,
          ),
          arrow(
            "getsArrow",
            [
              [2.55, 0.05 - (p.gets.length - 1) * 0.36],
              [-2.55, 0.05 - (p.gets.length - 1) * 0.36],
            ],
            HUE.gain,
            0.09,
          ),
          ...on("getsSaid", p.gets, [0, 0.47], "center", 0.27),
          ...on("pairFact", [p.fact], [0, -2.6], "center", 0.29),
        ],
      ),
    ),
  ];
}

// ----- A flower cut open -----------------------------------------------------------------------------------

const arc = (at: Vec, all: readonly Vec[], s: number): Vec[] =>
  all.map(([x, y]): Vec => [at[0] + x * s, at[1] + y * s]);
const ANTHERS: readonly Vec[] = [
  [-0.78, 1.5],
  [-0.48, 1.72],
  [0.48, 1.72],
  [0.78, 1.5],
];
const STIGMA: Vec = [0, 1.98];
const OVULES: readonly Vec[] = [
  [-0.13, 0.28],
  [0.13, 0.28],
  [-0.13, 0.55],
  [0.13, 0.55],
];
const NECTARY: readonly Vec[] = [
  [-0.4, 0.12],
  [0.4, 0.12],
];
interface Bloom {
  /** How much of its petals is left, 1 to 0. */
  readonly petals?: number;
  /** How far its ovary has swollen into a fruit, 0 to 1. */
  readonly fruit?: number;
  /** How far the pollen tube has grown, 0 to 1. */
  readonly tube?: number;
  /** Pollen on its stigma. */
  readonly pollen?: number;
  readonly color?: string;
}
/** A flower cut down the middle: petals, stamens, and the pistil with its ovules. */
const cutFlower = (key: string, at: Vec, s: number, b: Bloom = {}): Element => {
  const { petals = 1, fruit = 0, tube = 0, pollen = 0 } = b;
  const color = b.color ?? HUE.petal;
  const q = (x: number, y: number): Vec => [at[0] + x * s, at[1] + y * s];
  const swell = 1 + fruit * 1.1;
  const middle = 0.42;
  const grown = (o: Vec): Vec =>
    q(o[0] * swell, middle + (o[1] - middle) * swell);
  const side = (k: number): Vec[] =>
    arc(
      at,
      [
        [0.2, 0.0],
        [0.75, 0.25],
        [1.3, 0.95],
        [1.55, 1.8],
        [1.35, 2.25],
        [1.05, 1.9],
        [0.85, 1.15],
        [0.4, 0.45],
      ].map(([x, y]): Vec => [x! * k, y!]),
      s,
    );
  // A tube to each egg.
  const ways = OVULES.map(([x, y], i): Vec[] => [
    q(STIGMA[0] + (i - 1.5) * 0.06, STIGMA[1] + 0.1),
    q((i - 1.5) * 0.025, 1.5),
    q((i - 1.5) * 0.025, 1.05),
    grown([x * 0.3, 0.74]),
    grown([x * (y < 0.4 ? 0.35 : 1), y < 0.4 ? 0.5 : y]),
    grown([x, y]),
  ]);
  return group({ key }, [
    strokes([[q(0, 0.05), q(0.04, -0.6), q(0, -1.15)]], HUE.stem, 0.16 * s, {
      key: "stalk",
    }),
    ...lit("petals", petals, [
      soft([side(1), side(-1)], color, { key: "petalSides" }),
      soft(
        [
          arc(
            at,
            [
              [-0.35, 0.15],
              [-0.95, 1.1],
              [-0.75, 2.2],
              [0, 2.5],
              [0.75, 2.2],
              [0.95, 1.1],
              [0.35, 0.15],
            ],
            s,
          ),
        ],
        mix(color, "#ffffff", 0.5),
        { key: "petalBack" },
      ),
    ]),
    ...lit("stamens", petals, [
      strokes(
        ANTHERS.map(([x, y]) => [
          q(x * 0.3, 0.1),
          q(x * 0.85, y * 0.55),
          q(x, y),
        ]),
        "#e9e6c8",
        0.06 * s,
        { key: "filaments" },
      ),
      soft(
        ANTHERS.map(([x, y]): Vec[] =>
          arc(
            q(x, y),
            [
              [-0.1, -0.08],
              [-0.11, 0.12],
              [0, 0.19],
              [0.11, 0.12],
              [0.1, -0.08],
              [0, -0.13],
            ],
            s,
          ),
        ),
        HUE.pollen,
        { key: "anthers" },
      ),
    ]),
    soft(
      [
        [
          grown([-0.3, 0.2]),
          grown([-0.33, 0.5]),
          grown([-0.17, 0.8]),
          q(-0.07, 1.1 + fruit * 0.25),
          q(-0.06, 1.85),
          q(0.06, 1.85),
          q(0.07, 1.1 + fruit * 0.25),
          grown([0.17, 0.8]),
          grown([0.33, 0.5]),
          grown([0.3, 0.2]),
          grown([0, 0.05]),
        ],
      ],
      mix(HUE.ovary, "#d2573f", fruit),
      { key: "pistil" },
    ),
    soft(
      [
        arc(
          q(STIGMA[0], STIGMA[1]),
          [
            [-0.17, -0.08],
            [-0.15, 0.07],
            [0, 0.12],
            [0.15, 0.07],
            [0.17, -0.08],
            [0, -0.13],
          ],
          s,
        ),
      ],
      mix(HUE.ovary, "#4d7a34", 0.5),
      { key: "stigma" },
    ),
    ...beads(
      "ovules",
      OVULES.map(grown),
      0.085 * s * (1 + fruit * 0.5),
      mix(HUE.ovule, "#5a3a22", fruit),
    ),
    ...lit("nectar", petals, [
      ...beads(
        "drops",
        NECTARY.map(([x, y]) => q(x, y)),
        0.09 * s,
        HUE.nectar,
      ),
    ]),
    ...(tube <= 0.01
      ? []
      : [
          strokes(
            ways.map((w) => along(w, tube)),
            HUE.pollen,
            0.035 * s,
            { key: "tube" },
          ),
        ]),
    ...lit("landed", pollen, [
      ...beads(
        "grains",
        [-0.12, -0.04, 0.04, 0.12].map((d) =>
          q(STIGMA[0] + d, STIGMA[1] + 0.15 - Math.abs(d) * 0.3),
        ),
        0.055 * s,
        HUE.pollen,
      ),
    ]),
  ]);
};
/** The first of a line, up to a share of its length. */
const along = (line: readonly Vec[], share: number): Vec[] => {
  const far = line
    .slice(1)
    .map((b, i) => Math.hypot(b[0] - line[i]![0], b[1] - line[i]![1]));
  let left = far.reduce((a, b) => a + b, 0) * clamp(share);
  const out: Vec[] = [line[0]!];
  for (const [i, d] of far.entries()) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const u = Math.min(1, left / d);
    out.push([lerp(a[0], b[0], u), lerp(a[1], b[1], u)]);
    left -= d;
    if (left <= 1e-9) {
      break;
    }
  }
  return out;
};
/** A bee with pollen in its hair, its head at a place. */
const bee = (
  key: string,
  head: Vec,
  wide: number,
  dusted: number,
  flip = false,
): Element =>
  group({ key }, [
    beast(
      "beeBody",
      "honeybee",
      [head[0] - (flip ? -1 : 1) * wide * 0.36, head[1] - wide * 0.24],
      wide,
      flip,
    ),
    ...lit("dust", dusted, [
      ...beads(
        "dustGrains",
        [
          [-0.55, 0.02],
          [-0.42, 0.1],
          [-0.3, 0.02],
          [-0.47, -0.09],
          [-0.66, -0.06],
          [-0.35, -0.12],
        ].map(([x, y]): Vec => [
          head[0] + (flip ? -1 : 1) * x! * wide,
          head[1] + y! * wide,
        ]),
        0.045 * wide,
        HUE.pollen,
      ),
    ]),
  ]);

const FLOWER_SAID = [
  "A flower cut open. Pollen is made in the anthers, and eggs wait in the ovary.",
  "A bee comes for the nectar. Pollen from the anthers sticks to its hair.",
  "At the next flower some of it rubs off on the stigma. That is pollination.",
  "Each grain grows a tube down to an egg, and joins it. That is fertilization.",
  "The petals fall. Each egg becomes a seed, and the ovary swells into a fruit.",
] as const;
const FIRST: Vec = [-4.3, -0.85];
const SECOND: Vec = [3.2, -0.85];
const BLOOM = 1.28;
/** Where the bee's head is, by the step: away, at the first flower, at the second, and gone. */
export function beeAt(t: number): Vec {
  const stops: readonly Vec[] = [
    [-5.9, 2.35],
    [FIRST[0] - 0.72, FIRST[1] + 0.52],
    [SECOND[0] - 0.42, SECOND[1] + 2.35],
    [1.0, 2.55],
  ];
  const i = Math.min(stops.length - 2, Math.floor(t));
  const u = eased(t - i);
  const [a, b] = [stops[i]!, stops[i + 1]!];
  return [
    lerp(a[0], b[0], u),
    lerp(a[1], b[1], u) + (i === 1 ? 1.1 : 0) * 4 * u * (1 - u) * 0.35,
  ];
}
function flower({ step: t }: SymbiosisBuild): Element[] {
  const named0 = leaves(t, 1);
  const grow = eased(t - 2);
  const ripe = eased(t - 3);
  const q = ([x, y]: Vec): Vec => [FIRST[0] + x * BLOOM, FIRST[1] + y * BLOOM];
  const label = (key: string, says: string, from: Vec, to: Vec): Element[] => [
    lines([[from, to]], 0.03, { key: `${key}Line`, stroke: HUE.axis }),
    ...on(
      `${key}Said`,
      [says],
      [to[0] + (to[0] > from[0] ? 0.1 : -0.1), to[1]],
      to[0] > from[0] ? "left" : "right",
      0.27,
    ),
  ];
  return [
    ...titled(t, FLOWER_SAID, "How a flower makes seeds"),
    paper("card", PAGE),
    cutFlower("firstBloom", FIRST, BLOOM, {}),
    cutFlower("nextBloom", SECOND, BLOOM, {
      petals: 1 - ripe,
      fruit: ripe,
      tube: grow * (1 - ripe),
      pollen: clamp((t - 1.75) * 4) * (1 - ripe),
      color: HUE.petal,
    }),
    ...lit("flowerParts", named0, [
      ...label("anther", "anther, with pollen", q([0.85, 1.55]), [-1.6, 1.55]),
      ...label("stigma", "stigma", q([0.17, 1.98]), [-1.6, 2.35]),
      ...label("ovary", "ovary", q([0.3, 0.5]), [-1.6, -0.1]),
      ...label("egg", "egg, in its ovule", q([0.17, 0.28]), [-1.6, -0.75]),
      ...label("nectar", "nectar", q([-0.48, 0.12]), [-6.1, -1.1]),
    ]),
    ...(t > 0.02 && t < 2.98
      ? lit("beeVisit", Math.min(clamp(t * 5), clamp((2.95 - t) * 3)), [
          bee("beeHere", beeAt(t), 1.75, clamp((t - 0.75) * 4)),
        ])
      : []),
    // Once the petals have gone from under it.
    ...lit("seedsSaid", comes(t * 2 - 4, 4), [
      ...on("fruitSaid", ["a fruit, with seeds"], [4.55, -0.2], "left", 0.28),
    ]),
    ...lit("tubeSaid", during(t, 3, 4), [
      ...on("tubeName", ["pollen tube"], [5.3, 0.4], "left", 0.28),
      lines(
        [
          [
            [5.2, 0.4],
            [SECOND[0] + 0.06, 0.4],
          ],
        ],
        0.03,
        { key: "tubeLine", stroke: HUE.axis },
      ),
    ]),
    ...on(
      "flowerNote",
      ["Two flowers of one kind. Pollen must reach its own kind to work."],
      [0, -2.9],
      "center",
      0.27,
    ),
  ];
}

// ----- How flowers pay, and who cheats ------------------------------------------------------------------------

const PAY_SAID = [
  "A flower pays for the ride: nectar to drink, and pollen to eat.",
  "Some flowers cheat. They look or smell as if they pay, and have nothing.",
  "Some bees cheat. They bite a hole, drink, and never touch the pollen.",
] as const;
/** A flower with a long tube, from the side. */
const tubeFlower = (
  key: string,
  [x, y]: Vec,
  s: number,
  color: string,
): Element => {
  const q = (a: number, b: number): Vec => [x + a * s, y + b * s];
  return group({ key }, [
    strokes(
      [[q(-1.5, -0.1), q(-2.1, -0.5), q(-2.4, -1.2)]],
      HUE.stem,
      0.12 * s,
      {
        key: "tubeStalk",
      },
    ),
    soft(
      [
        [
          q(-1.6, -0.2),
          q(-0.4, -0.18),
          q(0.5, -0.32),
          q(1.0, -0.95),
          q(1.2, -0.75),
          q(0.95, -0.2),
          q(1.05, 0.0),
          q(0.95, 0.25),
          q(1.25, 0.85),
          q(1.0, 1.0),
          q(0.5, 0.38),
          q(-0.4, 0.22),
          q(-1.6, 0.2),
          q(-1.75, 0),
        ],
      ],
      color,
      { key: "tubeBody" },
    ),
    soft(
      [
        [
          q(-1.85, -0.2),
          q(-1.4, -0.27),
          q(-1.1, 0),
          q(-1.4, 0.27),
          q(-1.85, 0.2),
        ],
      ],
      HUE.leaf,
      { key: "tubeCup" },
    ),
    ...beads(
      "tubeAnthers",
      [q(1.25, 0.12), q(1.35, -0.08)],
      0.09 * s,
      HUE.pollen,
    ),
    strokes(
      [
        [q(0.3, 0.05), q(0.9, 0.08), q(1.25, 0.12)],
        [q(0.3, -0.02), q(0.9, -0.05), q(1.35, -0.08)],
      ],
      "#f3edd2",
      0.05 * s,
      { key: "tubeThreads" },
    ),
  ]);
};
/** An orchid's flower from in front: three narrow parts, two broad, and a lip. */
const orchid = (key: string, [x, y]: Vec, s: number): Element => {
  const petal = (a: number, long: number, wide: number): Vec[] =>
    [
      [0.05, 0],
      [0.35, wide * 0.8],
      [0.75, wide],
      [1, wide * 0.3],
      [1, -wide * 0.3],
      [0.75, -wide],
      [0.35, -wide * 0.8],
    ].map(([u, v]): Vec => {
      const [c, d] = [libm.cos(a * DEG), libm.sin(a * DEG)];
      return [
        x + s * (c * u! * long - d * v!),
        y + s * (d * u! * long + c * v!),
      ];
    });
  return group({ key }, [
    soft(
      [90, 215, 325].map((a) => petal(a, 1, 0.22)),
      "#8d5aa8",
      {
        key: "sepals",
        ...BEHIND,
      },
    ),
    soft(
      [20, 160].map((a) => petal(a, 0.95, 0.36)),
      "#b184c8",
      {
        key: "wide",
        ...BEHIND,
      },
    ),
    soft([petal(270, 0.85, 0.34)], "#f0e3f4", { key: "lip" }),
    dots(
      [
        [x - 0.12 * s, y - 0.35 * s, 0.05 * s],
        [x + 0.12 * s, y - 0.35 * s, 0.05 * s],
        [x, y - 0.52 * s, 0.05 * s],
      ],
      "#7a3f92",
      { key: "lipSpots" },
    ),
  ]);
};
function pay({ step: t }: SymbiosisBuild): Element[] {
  return [
    ...titled(t, PAY_SAID, "How flowers pay, and who cheats"),
    ...cards(),
    ...[
      "A flower cut open, and a honey bee with pollen on it",
      "An orchid with no nectar, and a bee",
      "A bumblebee at the hole it bit",
    ].flatMap((says, i) =>
      lit(
        `payCaption${i}`,
        i === 0 ? leaves(t, 1) : i === 1 ? during(t, 1, 2) : comes(t, 2),
        on("captionSaid", [says], [-7.1, -2.86], "left", 0.26),
      ),
    ),
    ...lit("honest", leaves(t, 1), [
      framed("payFrame", LEFT_PICTURE, [
        ...blocks("meadowAir", [LEFT_PICTURE], HUE.sky),
        cutFlower("payingFlower", [-3.3, -1.0], 1.3),
        bee("payingBee", [-3.95, 0.25], 1.9, 1),
      ]),
      ...on("payName", ["what each gets"], [0.47, 2.5], "left", 0.32),
      ...on(
        "paySaid",
        [
          "The bee: nectar, which is sugar, and",
          "pollen, which has protein for its young.",
        ],
        [0.47, 1.8],
        "left",
        0.28,
      ),
      ...on(
        "gainSaid",
        [
          "The flower: its pollen carried to",
          "another of its kind, and the other's",
          "brought to it.",
        ],
        [0.47, 0.6],
        "left",
        0.28,
      ),
      ...on(
        "payNote",
        [
          "Neither means to help. Each takes what",
          "it needs, and the other gains by it.",
        ],
        [0.47, -1.5],
        "left",
        0.28,
        HUE.gain,
      ),
    ]),
    ...lit("falseBloom", during(t, 1, 2), [
      framed("cheatFrame", LEFT_PICTURE, [
        ...blocks("shadeAir", [LEFT_PICTURE], "#dfe8d6"),
        orchid("orchidHere", [-3.0, 0.3], 1.75),
        bee("fooledBee", [-4.55, 0.1], 1.7, 0.6),
      ]),
      ...on("cheatName", ["a flower that cheats"], [0.47, 2.5], "left", 0.32),
      ...on(
        "cheatSaid",
        [
          "Many orchids have no nectar. Some look",
          "like flowers that do. Some smell like a",
          "female insect, and males come to mate.",
        ],
        [0.47, 1.8],
        "left",
        0.28,
      ),
      ...on(
        "cheatSure",
        [
          "Books say a third of orchids cheat.",
          "In 2020 a check found little behind",
          "that number, though it is common.",
        ],
        [0.47, -0.6],
        "left",
        0.28,
      ),
    ]),
    ...lit("robber", comes(t, 2), [
      framed("robFrame", LEFT_PICTURE, [
        ...blocks("robAir", [LEFT_PICTURE], HUE.sky),
        tubeFlower("robbedFlower", [-3.5, 0.3], 1.55, "#8f79c9"),
        beast("robberBee", "bumblebee", [-5.15, 0.55], 1.7),
        dots([[-4.3, 0.62, 0.1]], "#3a2f52", { key: "hole" }),
      ]),
      ...on("robName", ["a bee that cheats"], [0.47, 2.5], "left", 0.32),
      ...on(
        "robSaid",
        [
          "Some bumblebees bite through the base",
          "of a deep flower to reach its nectar.",
          "They carry no pollen for it.",
        ],
        [0.47, 1.8],
        "left",
        0.28,
      ),
      ...on(
        "robSure",
        [
          "Does it cost the plant? In 2001 the studies",
          "together said yes, in seeds. In 2025 they",
          "said it costs nectar, and no seeds on average.",
        ],
        [0.47, -0.6],
        "left",
        0.28,
      ),
    ]),
  ];
}

// ----- Who pollinates what ----------------------------------------------------------------------------------------

interface Visitor {
  readonly key: string;
  readonly name: string;
  /** What the picture shows. */
  readonly seen: string;
  readonly says: readonly string[];
}
export const VISITORS: readonly Visitor[] = [
  {
    key: "byBee",
    name: "for bees",
    seen: "A honey bee at a blue flower, cut open",
    says: [
      "bright white, yellow or blue, or ultraviolet",
      "a fresh, mild scent",
      "a place to land",
      "marks that lead to the nectar",
    ],
  },
  {
    key: "byMoth",
    name: "for moths",
    seen: "A hawkmoth hovers at a white flower",
    says: [
      "white, or pale pink or purple",
      "a strong, sweet scent at night",
      "a tube, and no lip to land on",
      "plenty of nectar, deep inside",
    ],
  },
  {
    key: "byBird",
    name: "for birds",
    seen: "A ruby-throated hummingbird at a red flower",
    says: [
      "scarlet, orange, red or white",
      "no scent",
      "a large funnel",
      "plenty of nectar, deep inside",
    ],
  },
  {
    key: "byBat",
    name: "for bats",
    seen: "A bat comes up to a flower that hangs",
    says: [
      "white, green or purple",
      "a strong, musty scent at night",
      "a bowl, closed by day",
      "a lot of nectar, and of pollen",
    ],
  },
  {
    key: "byWind",
    name: "for the wind",
    seen: "Corn. Its pollen blows from the tassel on top",
    says: [
      "pale green or brown, and small",
      "no scent, and no marks",
      "no nectar",
      "a great deal of small, smooth pollen",
    ],
  },
];
const WHO_SAID = [
  "Bees. They come by day, for nectar and for pollen.",
  "Hawkmoths. They fly in the dark, hover, and drink with a long tongue.",
  "Hummingbirds. Bees see red poorly, so red flowers are left mostly to the birds.",
  "Bats. They serve some 500 kinds of flowering plant, mostly in the tropics.",
  "No animal at all: about 1 flowering plant in 10 uses wind or water.",
] as const;
/** A hawkmoth from the side, hovering, its tongue out to a point. */
const hawkmoth = (
  key: string,
  [x, y]: Vec,
  s: number,
  tongue: readonly Vec[],
): Element => {
  const q = (a: number, b: number): Vec => [x + a * s, y + b * s];
  return group({ key }, [
    ...(tongue.length < 2
      ? []
      : [strokes([tongue], "#d9a86c", 0.045, { key: "tongue" })]),
    soft(
      [
        [
          q(-0.1, 0.25),
          q(-0.2, 0.9),
          q(-0.55, 1.6),
          q(-1.0, 1.95),
          q(-1.0, 1.55),
          q(-0.75, 0.9),
          q(-0.5, 0.25),
        ],
      ],
      "#84694f",
      { key: "farWing" },
    ),
    soft(
      [
        [
          q(-0.5, 0.2),
          q(-0.75, 0.7),
          q(-1.25, 0.95),
          q(-1.5, 0.75),
          q(-1.2, 0.35),
          q(-0.8, 0.05),
        ],
      ],
      "#c98f63",
      { key: "hindWing" },
    ),
    soft(
      [
        [
          q(0.28, 0.12),
          q(0.18, -0.06),
          q(-0.2, -0.2),
          q(-0.8, -0.32),
          q(-1.4, -0.48),
          q(-1.85, -0.5),
          q(-1.45, -0.18),
          q(-0.85, 0.16),
          q(-0.25, 0.34),
          q(0.12, 0.3),
        ],
      ],
      "#a98a68",
      { key: "mothBody" },
    ),
    strokes(
      [
        [q(-0.7, 0.16), q(-0.66, -0.22)],
        [q(-0.95, 0.04), q(-0.9, -0.28)],
        [q(-1.2, -0.1), q(-1.15, -0.34)],
        [q(-1.42, -0.24), q(-1.4, -0.4)],
      ],
      "#6f573f",
      0.07 * s,
      { key: "bodyBands" },
    ),
    soft(
      [
        [
          q(0.05, 0.25),
          q(-0.25, 0.75),
          q(-0.85, 1.4),
          q(-1.6, 1.85),
          q(-1.72, 1.65),
          q(-1.3, 1.05),
          q(-0.8, 0.45),
          q(-0.4, 0.12),
        ],
      ],
      "#bfa280",
      { key: "nearWing" },
    ),
    strokes(
      [
        [q(-0.62, 1.1), q(-0.72, 0.75), q(-0.92, 0.6)],
        [q(-1.05, 1.5), q(-1.12, 1.25), q(-1.34, 1.1)],
      ],
      "#7d6248",
      0.045 * s,
      { key: "wingBars" },
    ),
    dots([[...q(0.13, 0.14), 0.065 * s]], "#1f1612", { key: "mothEye" }),
    strokes(
      [
        [q(0.14, 0.26), q(0.32, 0.52), q(0.36, 0.82)],
        [q(0.08, 0.28), q(0.16, 0.58), q(0.12, 0.86)],
      ],
      "#d9c3a0",
      0.045 * s,
      { key: "antennae" },
    ),
  ]);
};
const starflower = (
  key: string,
  [x, y]: Vec,
  s: number,
  color: string,
  turn = 0,
): Element =>
  soft(
    Array.from({ length: 6 }, (_, i): Vec[] => {
      const a = (i * 60 + turn) * DEG;
      const [c, d] = [libm.cos(a), libm.sin(a)];
      return [
        [0, 0.05],
        [0.35, 0.15],
        [0.7, 0.12],
        [1, 0],
        [0.7, -0.12],
        [0.35, -0.15],
        [0, -0.05],
      ].map(([u, v]): Vec => [
        x + s * (c * u! - d * v!),
        y + s * (d * u! + c * v!),
      ]);
    }),
    color,
    { key },
  );
const WHO_PICTURES: readonly (() => Element[])[] = [
  () => [
    ...blocks("dayAir", [LEFT_PICTURE], HUE.sky),
    cutFlower("beeFlower", [-2.9, -1.0], 1.25, { color: "#6d78d6" }),
    bee("beeComes", [-3.6, 0.2], 2.0, 1),
  ],
  () => [
    ...blocks("nightAir", [LEFT_PICTURE], HUE.night),
    tubeFlowerPale("mothFlower", [-2.3, -0.9]),
    hawkmoth("mothComes", [-4.1, 0.5], 1.05, [
      [-3.95, 0.72],
      [-3.4, 1.05],
      [-2.8, 1.05],
      [-2.38, 0.75],
      [-2.3, -0.4],
    ]),
  ],
  () => [
    ...blocks("birdAir", [LEFT_PICTURE], HUE.sky),
    // A twig of the same plant, which the flower's stalk comes from, and its leaves.
    strokes(
      [
        [
          [-0.1, -0.78],
          [-1.6, -0.6],
          [-3.3, -0.42],
          [-4.9, -0.37],
          [-6.1, -0.28],
        ],
      ],
      HUE.stem,
      0.13,
      { key: "perchTwig" },
    ),
    soft(
      [
        [
          [-2.5, -0.52],
          [-2.75, -0.95],
          [-3.25, -1.25],
          [-3.2, -0.8],
        ],
        [
          [-6.05, -0.28],
          [-6.35, 0.02],
          [-6.85, 0.08],
          [-6.55, -0.28],
        ],
        [
          [-1.5, -0.6],
          [-1.5, -1.05],
          [-1.15, -1.45],
          [-1.05, -0.95],
        ],
      ],
      HUE.leaf,
      { key: "perchLeaves" },
    ),
    group({ key: "birdFlower", at: [-2.62, 0.55], scale: [-1, 1] }, [
      tubeFlower("redTube", [0, 0], 1.0, "#d23b2e"),
    ]),
    beast("birdComes", "hummingbird", [-4.55, -0.75], 2.9),
  ],
  () => [
    ...blocks("batAir", [LEFT_PICTURE], HUE.night),
    strokes(
      [
        [
          [0.1, 2.5],
          [-1.8, 2.35],
          [-3.2, 2.2],
          [-3.76, 1.5],
        ],
      ],
      "#6b5a48",
      0.13,
      { key: "batBranch" },
    ),
    soft(
      [
        [
          [-3.95, 1.55],
          [-4.75, 1.15],
          [-5.0, 0.35],
          [-4.35, 0.6],
          [-3.76, 0.4],
          [-3.17, 0.6],
          [-2.52, 0.35],
          [-2.77, 1.15],
          [-3.57, 1.55],
        ],
      ],
      "#efe6c6",
      { key: "batFlower" },
    ),
    dots(
      Array.from({ length: 14 }, (_, i) => {
        const x = -4.3 + (i % 7) * 0.18;
        return [
          x,
          0.3 - Math.floor(i / 7) * 0.2 - ((i * 5) % 3) * 0.05,
          0.06,
        ] as const;
      }),
      HUE.pollen,
      { key: "batStamens" },
    ),
    beast("batComes", "bat", [-3.76, -1.75], 4.6),
  ],
  () => [
    ...blocks("windAir", [LEFT_PICTURE], HUE.sky),
    beast("cornPlant", "corn", [-5.3, -2.4], 3.2),
    dots(
      (() => {
        const r = seeded(51);
        return Array.from(
          { length: 90 },
          () =>
            [
              -5.2 + r() * 4.6,
              2.35 - r() * r() * 2.6,
              0.03 + r() * 0.02,
            ] as const,
        );
      })(),
      HUE.pollen,
      { key: "windPollen" },
    ),
    arrow(
      "windWay",
      [
        [-3.4, -0.9],
        [-1.1, -0.9],
      ],
      HUE.axis,
      0.08,
    ),
  ],
];
/** A white flower that hangs its long tube below it. */
const tubeFlowerPale = (key: string, [x, y]: Vec): Element =>
  group({ key }, [
    strokes(
      [
        [
          [x, y - 0.1],
          [x + 0.03, y - 0.9],
          [x, y - 1.5],
        ],
      ],
      "#6f8a5a",
      0.15,
      { key: "paleStalk" },
    ),
    soft(
      [
        [
          [x - 0.1, y - 0.1],
          [x - 0.1, y + 1.3],
          [x - 0.3, y + 1.6],
          [x + 0.3, y + 1.6],
          [x + 0.1, y + 1.3],
          [x + 0.1, y - 0.1],
        ],
      ],
      "#e9ecd8",
      { key: "paleTube" },
    ),
    starflower("paleStar", [x, y + 1.68], 0.85, "#f7f6ea", 15),
  ]);
function who({ step: t }: SymbiosisBuild): Element[] {
  const n = VISITORS.length;
  return [
    ...titled(t, WHO_SAID, "Who pollinates what"),
    ...cards(),
    ...VISITORS.flatMap((v, i) =>
      lit(
        v.key,
        i === 0
          ? leaves(t, 1)
          : i === n - 1
            ? comes(t, i)
            : during(t, i, i + 1),
        [
          framed("visit", LEFT_PICTURE, WHO_PICTURES[i]!()),
          ...on("seenSaid", [v.seen], [-7.1, -2.86], "left", 0.26),
          ...on("fitName", [`flowers ${v.name}`], [0.47, 2.5], "left", 0.32),
          ...v.says.flatMap((s, j) => [
            ...beads(`fitDot${j}`, [[0.58, 1.79 - j * 0.58]], 0.08, HUE.gain),
            ...on(`fitSaid${j}`, [s], [0.85, 1.7 - j * 0.58], "left", 0.28),
          ]),
        ],
      ),
    ),
    ...on(
      "ruleSaid",
      [
        "Do the signs hold? A test in six places (2009)",
        "missed the main visitor of 2 plants in 3. A",
        "review of 417 kinds (2014) found they do point",
        "to the best one. Take them as a rough guide.",
      ],
      [0.47, -1.3],
      "left",
      0.26,
    ),
  ];
}

// ----- What crops need ------------------------------------------------------------------------------------------

/** Of the leading food crops, how many give more with animal pollination, and how many don't need it (Klein and others 2007). */
export const CROPS = { gain: 87, none: 28 } as const;
/** The same crops by weight, of every hundred parts grown. */
export const BY_WEIGHT = { gain: 35, none: 60, unknown: 5 } as const;
/** How much less would be grown with no pollinators at all, of every hundred parts (Aizen and others 2009). */
export const WOULD_LOSE = [3, 8] as const;
const CROPS_SAID = [
  "Count the kinds: 3 in 4 leading food crops give more when animals visit.",
  "Weigh them: most of what we grow is from crops that need no animals.",
  "With no pollinators at all, the world would grow 3 to 8 percent less.",
] as const;
function crops({ step: t }: SymbiosisBuild): Element[] {
  const all = CROPS.gain + CROPS.none;
  const kinds = grid(all, 12, [-6.85, 1.8], 0.54, 0.35);
  const parts = grid(100, 10, [0.62, 1.8], 0.54, 0.35);
  const lost = comes(t, 2);
  return [
    ...titled(t, CROPS_SAID, "What our food owes to pollinators"),
    ...cards(),
    ...on(
      "kindsName",
      [`${all} leading food crops`],
      [-7.05, 2.45],
      "left",
      0.3,
    ),
    ...beads("cropsGain", kinds.slice(0, CROPS.gain), 0.15, HUE.gain),
    ...beads("cropsNone", kinds.slice(CROPS.gain), 0.15, HUE.noneDot),
    ...beads("gainKey", [[-6.9, -2.25]], 0.13, HUE.gain),
    ...on(
      "gainSaid",
      [`${CROPS.gain} give more with animal visits`],
      [-6.62, -2.33],
      "left",
      0.27,
    ),
    ...beads("noneKey", [[-6.9, -2.7]], 0.13, HUE.noneDot),
    ...on(
      "noneSaid",
      [`${CROPS.none} don't need them`],
      [-6.62, -2.78],
      "left",
      0.27,
    ),
    ...on("weightName", ["of every 100 tons grown"], [0.47, 2.45], "left", 0.3),
    ...lit("unweighed", leaves(t, 1), [
      lines(
        parts.map(([x, y]): Vec[] =>
          Array.from({ length: 17 }, (_, k): Vec => {
            const c = (k / 16) * 360 * DEG;
            return [x + libm.cos(c) * 0.135, y + libm.sin(c) * 0.135];
          }),
        ),
        0.03,
        { key: "tonsEmpty", stroke: HUE.noneDot },
      ),
      ...on(
        "countedSaid",
        [
          "A count of kinds doesn't say how much of each",
          "we grow. So it isn't 3 bites in every 4. How",
          "many of these tons are from the green ones?",
        ],
        [0.47, -2.08],
        "left",
        0.27,
      ),
    ]),
    ...lit("weighed", comes(t, 1), [
      ...beads("tonsGain", parts.slice(0, BY_WEIGHT.gain), 0.15, HUE.gain),
      ...beads(
        "tonsUnknown",
        parts.slice(BY_WEIGHT.gain, BY_WEIGHT.gain + BY_WEIGHT.unknown),
        0.15,
        "#9fc7c4",
      ),
      ...beads(
        "tonsNone",
        parts.slice(BY_WEIGHT.gain + BY_WEIGHT.unknown),
        0.15,
        HUE.noneDot,
      ),
    ]),
    ...lit("weightSaid", during(t, 1, 2), [
      ...on(
        "weightSays",
        [
          `${BY_WEIGHT.gain} are from crops that gain by visits,`,
          `${BY_WEIGHT.none} from crops that don't, and for ${BY_WEIGHT.unknown}`,
          "nobody had checked.",
        ],
        [0.47, -2.08],
        "left",
        0.27,
      ),
    ]),
    ...lit("lost", lost, [
      ...beads("lostSure", parts.slice(0, WOULD_LOSE[0]), 0.16, HUE.pays),
      ...beads(
        "lostMaybe",
        parts.slice(WOULD_LOSE[0], WOULD_LOSE[1]),
        0.16,
        "#eb9dbb",
      ),
      ...on(
        "lostSaid",
        [
          "Red: what would be lost, 3 to 8. Most such",
          "crops would give less, and not nothing. But",
          "many are our fruits, vegetables and seeds.",
        ],
        [0.47, -2.08],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- What is known of the bees ------------------------------------------------------------------------------------

export const BEES = {
  /** Managed honey bee colonies in 2017, where 1961 is 100 (Phiri and others 2022). */
  hives: 185,
  /** Of eight kinds of US bumblebee followed, how many fell steeply (Cameron and others 2011). */
  bumble: [4, 8],
  /** What is left of the places Britain's wild bees are found in, 1980 to 2013, of a hundred (Powney and others 2019). */
  britain: 75,
} as const;
const BEES_NAMED = [
  "Honey bee hives, the world",
  "Bumblebees, the United States",
  "139 kinds of wild bee, Britain",
  "Kinds of bee recorded, the world",
] as const;
const BEES_SAID = [
  "Which bees? Honey bees in hives are farm animals, and their number has grown.",
  "Wild bees are another matter. In the US, 4 of 8 bumblebees followed fell steeply.",
  "In Britain, wild bees are found in fewer places than in 1980.",
  "Across the world fewer kinds are being reported. That hints at a fall, and isn't proof.",
] as const;
function bees({ step: t }: SymbiosisBuild): Element[] {
  const x0 = -7.0;
  const unit = 2.9 / 100;
  const row = (i: number): number => 2.35 - i * 1.34;
  const said = (i: number, says: readonly [string, string]): Element[] => [
    ...on("where", [says[0]], [-1.15, row(i) - 0.42], "left", 0.25),
    ...on("sure", [says[1]], [-1.15, row(i) - 0.8], "left", 0.25, "#6f6a63"),
  ];
  const bar = (i: number, now: number, fill: string): Element[] => [
    ...blocks(
      "was",
      [[x0, row(i) - 0.3, x0 + 100 * unit, row(i) + 0.12]],
      HUE.none,
    ),
    ...blocks(
      "now",
      [[x0, row(i) - 0.3, x0 + now * unit, row(i) + 0.12]],
      fill,
    ),
    ...(now > 100
      ? [
          lines(
            [
              [
                [x0 + 100 * unit, row(i) - 0.38],
                [x0 + 100 * unit, row(i) + 0.2],
              ],
            ],
            0.05,
            { key: "then", stroke: "#f6f2e8" },
          ),
        ]
      : []),
  ];
  return [
    ...titled(t, BEES_SAID, "Are the bees dying out?"),
    paper("card", PAGE),
    // All four are named from the start, so that it shows how many answers there are.
    ...BEES_NAMED.map((says, i) =>
      group({ key: `named${i}`, opacity: lerp(0.45, 1, comes(t, i)) }, [
        ...on("what", [says], [-1.15, row(i)], "left", 0.3),
      ]),
    ),
    ...lit("hives", 1, [
      ...bar(0, BEES.hives, HUE.gain),
      ...on(
        "count",
        ["100 in 1961, 185 in 2017"],
        [x0, row(0) - 0.66],
        "left",
        0.25,
      ),
      ...said(0, [
        "kept by people, 1961 to 2017",
        "Counts sent in by countries. For each person there are fewer.",
      ]),
    ]),
    ...lit("bumblebees", comes(t, 1), [
      ...Array.from({ length: BEES.bumble[1] }, (_, i) =>
        group({ key: `kind${i}` }, [
          ...beads(
            "kindDot",
            [[x0 + 0.25 + i * 0.66, row(1) - 0.1]],
            0.24,
            i < BEES.bumble[0] ? HUE.pays : HUE.noneDot,
          ),
        ]),
      ),
      ...on(
        "count",
        ["4 of 8 kinds, by up to 96 percent"],
        [x0, row(1) - 0.66],
        "left",
        0.25,
      ),
      ...said(1, [
        "16,000 caught, compared with 73,000 old museum records",
        "Strong. But 4 held steady, and most bees aren't followed.",
      ]),
    ]),
    ...lit("britishBees", comes(t, 2), [
      ...bar(2, BEES.britain, HUE.pays),
      ...on(
        "count",
        ["places, now 75 of every 100"],
        [x0, row(2) - 0.66],
        "left",
        0.25,
      ),
      ...said(2, [
        "1980 to 2013, mostly after 2007",
        "From volunteers' records. Bees that visit crops rose by 12 percent.",
      ]),
    ]),
    ...lit("worldBees", comes(t, 3), [
      arrow(
        "fewer",
        [
          [x0 + 0.1, row(3) + 0.1],
          [x0 + 2.8, row(3) - 0.24],
        ],
        HUE.pays,
        0.1,
      ),
      ...on("count", ["fewer kinds a year"], [x0, row(3) - 0.66], "left", 0.25),
      ...said(3, [
        "1946 to 2015, and falling since the 1990s",
        "Least sure. Its authors ask us not to fix on a number.",
      ]),
    ]),
  ];
}

// ----- Darwin's orchid ------------------------------------------------------------------------------------------------

const DARWIN_SAID = [
  "1862. Darwin writes of an orchid that keeps its nectar at the foot of a very long tube.",
  "1903. Such a moth is found in Madagascar, with a tongue 22 centimeters long.",
  "1997. It is shown at last that this moth drinks there, and carries the pollen.",
  "How do two come to fit so well? There are two ideas, and both may be true.",
] as const;
/** The orchid's face, where its tube begins. */
const STAR: Vec = [-2.3, 1.2];
const SPUR: readonly Vec[] = [
  [STAR[0] + 0.02, STAR[1] - 0.2],
  [STAR[0] + 0.5, STAR[1] - 1.1],
  [STAR[0] + 0.62, STAR[1] - 2.2],
  [STAR[0] + 0.35, STAR[1] - 3.3],
];
const madagascar = (key: string): Element =>
  group({ key }, [
    strokes([SPUR], "#9fb77c", 0.17, { key: "spur" }),
    strokes(
      [
        SPUR.slice(2).map(([x, y], i): Vec =>
          i === 0
            ? [lerp(x, SPUR[3]![0], 0.45), lerp(y, SPUR[3]![1], 0.45)]
            : [x, y],
        ),
      ],
      HUE.nectar,
      0.1,
      {
        key: "spurNectar",
      },
    ),
    starflower("orchidStar", STAR, 1.25, "#f4f3e2", 30),
    dots([[...STAR, 0.16]], "#d6dcb4", { key: "orchidMouth" }),
  ]);
function darwin({ step: t }: SymbiosisBuild): Element[] {
  const drink = eased(t - 1);
  const moth = comes(t, 1);
  const story = leaves(t, 3);
  const at: Vec = [lerp(-5.2, -4.15, drink), lerp(0.6, 0.75, drink)];
  const mouth: Vec = [at[0] + 0.2, at[1] + 0.2];
  // Held out at first, and then down the tube to its foot.
  const out: Vec[] = [
    mouth,
    [mouth[0] + 1.1, mouth[1] - 0.5],
    [mouth[0] + 1.7, mouth[1] - 1.6],
    [mouth[0] + 1.6, mouth[1] - 2.7],
    [mouth[0] + 1.2, mouth[1] - 3.1],
  ];
  const into: Vec[] = [
    mouth,
    [STAR[0] - 0.7, STAR[1] + 0.2],
    SPUR[0]!,
    SPUR[1]!,
    [SPUR[2]![0], SPUR[2]![1] - 0.3],
  ];
  const tongue = out.map((a, i): Vec => [
    lerp(a[0], into[i]![0], drink),
    lerp(a[1], into[i]![1], drink),
  ]);
  const dates = [
    [
      "1862",
      [
        "Darwin says a moth must exist whose",
        "tongue can reach it. None so long was known.",
      ],
    ],
    [
      "1903",
      ["A hawkmoth is found in Madagascar", "with a tongue that could."],
    ],
    [
      "1997",
      [
        "Filmed in the dark, and caught with the",
        "orchid's pollen on it. He was right.",
      ],
    ],
  ] as const;
  const pairAt = (i: number): number => -5.9 + i * 2.15;
  return [
    ...titled(t, DARWIN_SAID, "Darwin's orchid, and a moth foretold"),
    ...cards(),
    ...lit("orchidNight", story, [
      framed("nightFrame", LEFT_PICTURE, [
        ...blocks("nightAir", [LEFT_PICTURE], HUE.night),
        madagascar("starOrchid"),
        ...lit("longMoth", moth, [hawkmoth("mothHere", at, 0.9, tongue)]),
      ]),
      ...on(
        "orchidSaid",
        ["comet orchid, Madagascar. Not to scale."],
        [-7.1, -2.86],
        "left",
        0.26,
      ),
    ]),
    ...lit("dates", story, [
      ...dates.flatMap(([year, says], i) =>
        lit(`year${i}`, comes(t, i), [
          ...on(
            "yearName",
            [year],
            [0.47, 2.42 - i * 1.62],
            "left",
            0.36,
            HUE.gain,
          ),
          ...on("yearSaid", says, [0.47, 1.96 - i * 1.62], "left", 0.27),
        ]),
      ),
      ...on(
        "foretold",
        ["A flower's shape told him of an animal", "that no one had seen."],
        [0.47, -2.46],
        "left",
        0.28,
      ),
    ]),
    ...lit("race", comes(t, 3), [
      ...on("raceName", ["a race"], [-7.05, 2.45], "left", 0.32),
      ...[0.9, 1.5, 2.2].flatMap((long, i) => {
        const x = pairAt(i);
        return [
          group({ key: `tube${i}` }, [
            strokes(
              [
                [
                  [x, 1.5],
                  [x + 0.06, 1.5 - long * 0.5],
                  [x, 1.5 - long],
                ],
              ],
              "#9fb77c",
              0.16,
              { key: "spurGrown" },
            ),
            starflower("starGrown", [x, 1.6], 0.5, "#e3dfc4", 30),
          ]),
          strokes(
            [
              [
                [x + 0.75, 1.7],
                [x + 0.82, 1.6 - long * 0.5],
                [x + 0.75, 1.6 - long],
              ],
            ],
            "#6a4a34",
            0.06,
            { key: `tongueGrown${i}` },
          ),
        ];
      }),
      ...on(
        "raceSaid",
        [
          "A tube a little too long presses the moth",
          "against the pollen. A tongue a little longer",
          "gets more nectar. Each pushes the other on.",
          "This was Darwin's idea.",
        ],
        [-7.05, -1.35],
        "left",
        0.27,
      ),
      ...on(
        "shiftName",
        ["or a change of visitor"],
        [0.47, 2.45],
        "left",
        0.32,
      ),
      ...(
        [
          [0.55, "bee"],
          [1.2, "hummingbird"],
          [1.95, "hawkmoth"],
        ] as const
      ).flatMap(([long, who], i) => {
        const x = 1.5 + i * 2.2;
        return [
          group({ key: `shift${i}` }, [
            strokes(
              [
                [
                  [x, 1.5],
                  [x + 0.06, 1.5 - long * 0.5],
                  [x, 1.5 - long],
                ],
              ],
              "#8f79c9",
              0.16,
              { key: "spurShift" },
            ),
            starflower("starShift", [x, 1.6], 0.5, "#b7a6e0", 30),
          ]),
          ...on(`shiftSaid${i}`, [who], [x, -1.0], "center", 0.25),
        ];
      }),
      ...on(
        "shiftSays",
        [
          "Columbines got longer tubes in jumps, each",
          "time they changed to a visitor whose tongue",
          "was longer already (2007).",
        ],
        [0.47, -1.55],
        "left",
        0.27,
      ),
    ]),
  ];
}

// ----- When a partner goes -----------------------------------------------------------------------------------------------

/** Young visiting fish to a reef, on average, after 8.5 years with cleaner wrasses and without (Waldie and others 2011). */
export const YOUNG = { kept: 33, gone: 12 } as const;
/** Kinds of fish living on a reef, on average, the same. */
export const KINDS = { kept: 20, gone: 16 } as const;
const GONE_SAID = [
  "A test on 18 small reefs in Australia. From 9 of them the cleaner wrasses were taken.",
  "After 8.5 years, the reefs without cleaners had fewer fish, and fewer kinds.",
  "And on land: fence the elephants out, and the thorn trees lose their guards.",
] as const;
/** Small fish, as shapes: each a body and a tail. */
const fry = (
  key: string,
  at: readonly Vec[],
  s: number,
  fill: string,
): Element[] =>
  at.length === 0
    ? []
    : [
        facets(
          at.flatMap(([x, y]): Vec[][] => [
            [
              [x + 0.5 * s, y],
              [x + 0.42 * s, y + 0.1 * s],
              [x + 0.28 * s, y + 0.17 * s],
              [x + 0.1 * s, y + 0.2 * s],
              [x - 0.1 * s, y + 0.15 * s],
              [x - 0.33 * s, y + 0.04 * s],
              [x - 0.33 * s, y - 0.04 * s],
              [x - 0.1 * s, y - 0.15 * s],
              [x + 0.1 * s, y - 0.2 * s],
              [x + 0.28 * s, y - 0.17 * s],
              [x + 0.42 * s, y - 0.1 * s],
            ],
            [
              [x - 0.25 * s, y],
              [x - 0.55 * s, y + 0.2 * s],
              [x - 0.55 * s, y - 0.2 * s],
            ],
          ]),
          fill,
          { key },
        ),
      ];
const reef = (key: string, x0: number, x1: number): Element[] => [
  framed(
    `${key}Frame`,
    [x0, -1.35, x1, 2.0],
    [
      ...blocks(`${key}Sea`, [[x0, -1.35, x1, 2.0]], HUE.sea),
      soft(
        [0.1, 0.3, 0.52, 0.75, 0.92].map((u, i): Vec[] => {
          const x = lerp(x0 + 0.3, x1 - 0.3, u);
          const h = 0.35 + (i % 3) * 0.16;
          return [
            [x - 0.62, -1.33],
            [x - 0.5, -1.33 + h],
            [x, -1.33 + h * 1.35],
            [x + 0.5, -1.33 + h],
            [x + 0.62, -1.33],
          ];
        }),
        "#c48f7e",
        { key: `${key}Coral` },
      ),
    ],
  ),
];
const swimmers = (x0: number, n: number): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    x0 + 0.5 + (i % 7) * 0.92 + (Math.floor(i / 7) % 2) * 0.26,
    1.65 - Math.floor(i / 7) * 0.46,
  ]);
function gone({ step: t }: SymbiosisBuild): Element[] {
  const reefs = leaves(t, 2);
  const after = comes(t, 1);
  const start = leaves(t, 1);
  const side = (
    key: string,
    x0: number,
    name: string,
    n: number,
    kinds: number,
    cleaner: boolean,
  ): Element[] => [
    ...on(`${key}Name`, [name], [x0, 2.45], "left", 0.3),
    ...reef(key, x0, x0 + 6.68),
    ...lit(
      `${key}Before`,
      start,
      fry(`${key}Fry`, swimmers(x0, YOUNG.kept), 0.5, "#3f6f9a"),
    ),
    ...lit(
      `${key}After`,
      after,
      fry(`${key}Young`, swimmers(x0, n), 0.5, "#3f6f9a"),
    ),
    ...(cleaner ? [wrasse(`${key}Cleaner`, [x0 + 5.4, -0.72], 1.1, true)] : []),
    ...lit(`${key}Counted`, after, [
      ...on(
        `${key}Said`,
        [
          `young visiting fish on a reef: ${n}`,
          `kinds that live there: ${kinds}`,
        ],
        [x0, -1.8],
        "left",
        0.28,
      ),
    ]),
  ];
  return [
    ...titled(t, GONE_SAID, "When one partner goes"),
    ...swapped(t, 2, cards(), cards()),
    ...lit("cleanerTest", reefs, [
      ...side(
        "kept",
        -7.1,
        "cleaners left in place",
        YOUNG.kept,
        KINDS.kept,
        true,
      ),
      ...side(
        "taken",
        0.42,
        "cleaners taken out",
        YOUNG.gone,
        KINDS.gone,
        false,
      ),
      ...lit("testNote", start, [
        ...on(
          "beforeSaid",
          ["Drawn alike at the start, as the reefs were", "picked by chance."],
          [-7.1, -1.8],
          "left",
          0.28,
        ),
        ...on(
          "whoSaid",
          [
            "One to five adult cleaners were taken from",
            "each, and any that came back.",
          ],
          [0.42, -1.8],
          "left",
          0.28,
        ),
      ]),
      ...lit("afterNote", after, [
        ...on(
          "averageSaid",
          ["Averages, to the nearest whole fish."],
          [-7.1, -2.75],
          "left",
          0.25,
        ),
        ...on(
          "resideSaid",
          ["Fish that live there were 37 percent fewer."],
          [0.42, -2.75],
          "left",
          0.25,
        ),
      ]),
    ]),
    ...lit("savanna", comes(t, 2), [
      ...on(
        "withName",
        ["with elephants and giraffes"],
        [-7.1, 2.45],
        "left",
        0.3,
      ),
      framed(
        "plainFrame",
        [-7.1, -1.35, -0.42, 2.0],
        [
          ...blocks("plainA", [[-7.1, -1.35, -0.42, 2.0]], "#eadfb8"),
          beast("browser", "elephant", [-5.6, -1.25], 2.7),
          ...thorn("guardedTree", [-2.5, -1.25], 0.88),
          ...beads(
            "guards",
            [
              [-3.14, -0.01],
              [-2.72, 0.27],
              [-2.11, -0.03],
              [-2.91, 0.8],
              [-1.67, 0.22],
              [-2.5, -0.76],
              [-2.11, 0.8],
            ],
            0.07,
            "#1f1612",
          ),
        ],
      ),
      ...on(
        "withSaid",
        [
          "The trees pay ants well: nectar and",
          "hollow thorns. The ants fight for them.",
        ],
        [-7.1, -1.8],
        "left",
        0.28,
      ),
      ...on(
        "fenceName",
        ["fenced out for 10 years"],
        [0.42, 2.45],
        "left",
        0.3,
      ),
      ...blocks("plainB", [[0.42, -1.35, 7.1, 2.0]], "#eadfb8"),
      lines(
        [1.0, 2.0, 3.0].map((x): Vec[] => [
          [x, -1.3],
          [x, 0.1],
        ]),
        0.07,
        { key: "posts", stroke: "#6b5a48" },
      ),
      lines(
        [-0.9, -0.45, 0.0].map((y): Vec[] => [
          [0.6, y],
          [3.4, y],
        ]),
        0.035,
        { key: "wires", stroke: "#6b5a48" },
      ),
      ...thorn("unguardedTree", [5.1, -1.25], 0.78, 3),
      ...on(
        "fenceSaid",
        [
          "They grow fewer homes and less nectar. Worse",
          "guards move in, beetles bore in, and those",
          "trees grow more slowly and die twice as often.",
        ],
        [0.42, -1.8],
        "left",
        0.28,
      ),
    ]),
  ];
}

// ----- Putting it together ---------------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<SymbiosisView, (b: SymbiosisBuild) => readonly Element[]>
> = { ways, slide, pairs, flower, pay, who, crops, bees, darwin, gone };
const SOLID = ["cardsIn", "card", "leftCard", "rightCard"];
const INKED = ["paper"];
export const drawSymbiosis = (b: SymbiosisBuild): Element[] => [
  group(
    { key: "whole", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SOLID, INKED),
  ),
];
export const SYMBIOSIS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function symbiosisAnchors(b: SymbiosisBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t > n - 0.7 ? all : {};
  const until = (n: number, all: Record<string, Vec>): Record<string, Vec> =>
    t < n - 0.82 ? all : {};
  switch (b.shows) {
    case "ways":
      return {
        guestTrack: [3.05, ZERO + 1.0],
        hostTrack: [5.55, ZERO + 1.0],
        ...until(1, { bothGain: [-4.3, 0.7] }),
        ...(t > 0.3 && t < 1.18 ? { oneGains: [-3.8, 0.2] as Vec } : {}),
        ...from(2, { onePays: [-3.8, -0.8] }),
      };
    case "slide":
      return {
        honeydew: [-3.3, -0.35],
        antHere: [-1.9, -0.6],
        calmDots: [0.62, 0.1],
        ...from(1, { brood: [-3.9, 1.95], hungryAnts: [0.62, -1.48] }),
      };
    case "pairs": {
      const i = Math.round(t);
      return Math.abs(t - i) < 0.15 ? { [PAIRS[i]!.key]: [0, 1.3] } : {};
    }
    case "flower":
      return {
        firstBloom: [FIRST[0], FIRST[1] + 1.4],
        nextBloom: [SECOND[0], SECOND[1] + 0.5],
        ...(t > 0.3 && t < 2.5
          ? { beeHere: [beeAt(t)[0] - 0.5, beeAt(t)[1] - 0.1] as Vec }
          : {}),
      };
    case "pay":
      return {
        ...until(1, { honest: [-3.3, 0.6] }),
        ...(t > 0.3 && t < 1.18 ? { falseBloom: [-3.0, 0.3] as Vec } : {}),
        ...from(2, { robber: [-3.5, 0.4] }),
      };
    case "who": {
      const i = Math.round(t);
      return Math.abs(t - i) < 0.15 ? { [VISITORS[i]!.key]: [0.58, 1.72] } : {};
    }
    case "crops":
      return {
        cropsGain: [-6.85, 1.8],
        cropsNone: grid(115, 12, [-6.85, 1.8], 0.54, 0.35)[100]!,
        ...from(1, { weighed: [0.62, 1.8] }),
        ...from(2, { lost: [0.62, 1.8] }),
      };
    case "bees":
      return {
        hives: [-6.8, 2.25],
        ...from(1, { bumblebees: [-6.75, 0.91] }),
        ...from(2, { britishBees: [-6.8, -0.4] }),
        ...from(3, { worldBees: [-6.8, -1.75] }),
      };
    case "darwin":
      return {
        ...until(3, { starOrchid: STAR, dates: [0.6, 2.25] }),
        ...(t > 0.3 && t < 2.18
          ? {
              longMoth: [
                lerp(-5.2, -4.15, eased(t - 1)) - 0.5,
                lerp(0.6, 0.75, eased(t - 1)),
              ] as Vec,
            }
          : {}),
        ...from(3, { race: [-5.9, 1.6] }),
      };
    default:
      return {
        ...until(2, { cleanerTest: [-6.6, 1.65] }),
        ...from(2, { savanna: [-5.6, -0.3] }),
      };
  }
}

const WITH = (view: string): string => `is drawn with "shows": "${view}"`;
const SHOWN: Readonly<Record<string, string>> = {
  guestTrack: WITH("ways"),
  hostTrack: WITH("ways"),
  bothGain: `${WITH("ways")} at step 0`,
  oneGains: `${WITH("ways")} at step 1`,
  onePays: `${WITH("ways")} at step 2`,
  honeydew: WITH("slide"),
  antHere: WITH("slide"),
  calmDots: WITH("slide"),
  brood: `${WITH("slide")} at step 1`,
  hungryAnts: `${WITH("slide")} at step 1`,
  ...Object.fromEntries(
    PAIRS.map((p, i) => [p.key, `${WITH("pairs")} at step ${i}`]),
  ),
  firstBloom: WITH("flower"),
  nextBloom: WITH("flower"),
  beeHere: `${WITH("flower")} at step 1`,
  honest: `${WITH("pay")} at step 0`,
  falseBloom: `${WITH("pay")} at step 1`,
  robber: `${WITH("pay")} at step 2`,
  ...Object.fromEntries(
    VISITORS.map((v, i) => [v.key, `${WITH("who")} at step ${i}`]),
  ),
  cropsGain: WITH("crops"),
  cropsNone: WITH("crops"),
  weighed: `${WITH("crops")} from step 1`,
  lost: `${WITH("crops")} at step 2`,
  hives: WITH("bees"),
  bumblebees: `${WITH("bees")} from step 1`,
  britishBees: `${WITH("bees")} from step 2`,
  worldBees: `${WITH("bees")} at step 3`,
  starOrchid: `${WITH("darwin")} at step 0`,
  dates: `${WITH("darwin")} at step 0`,
  longMoth: `${WITH("darwin")} at step 1`,
  race: `${WITH("darwin")} at step 3`,
  cleanerTest: `${WITH("gone")} at step 0`,
  savanna: `${WITH("gone")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "ways" who gains and who pays; "slide" ants and aphids, as that changes; "pairs" seven pairs, and what each gives; "flower" pollen's way to a seed; "pay" how flowers pay, and who cheats; "who" which visitor suits which flower; "crops" what food owes to pollinators; "bees" what is known of their decline; "darwin" the orchid and the moth he foretold; "gone" what happens when a partner goes. */
  shows: z.enum(SYMBIOSIS_VIEWS).default("ways"),
  /** "ways": 0 both gain, 1 one gains, 2 one pays. "slide": 0 calm, 1 young to feed. "pairs": 0 clownfish, 1 lichen, 2 coral, 3 thorn tree and ants, 4 cleaner fish, 5 roots and fungi, 6 our gut. "flower": 0 its parts, 1 a bee, 2 pollination, 3 fertilization, 4 seeds. "pay": 0 honest, 1 a flower cheats, 2 a bee cheats. "who": 0 bee, 1 hawkmoth, 2 hummingbird, 3 bat, 4 wind. "crops": 0 by kind, 1 by weight, 2 with none. "bees": one more at each, 0 to 3. "darwin": 0 1862, 1 1903, 2 1997, 3 how they fit. "gone": 0 the test, 1 after, 2 elephants and ants. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SymbiosisBuild {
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
export const Symbiosis = component({
  describe:
    "Symbiosis and pollination. Who gains and who pays when two kinds live together, what each gives the other, how a flower makes seeds, who pollinates what, and what is known of the bees.",
  props,
  presets: "asset",
  render: (p: Props) => drawSymbiosis(buildOf(p)),
  anchors: (p: Props) => symbiosisAnchors(buildOf(p)),
  bounds: () => SYMBIOSIS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(
      drawSymbiosis(buildOf({ ...p, outline: undefined })),
    );
    return Object.fromEntries(
      Object.entries(SHOWN).filter(([k]) => !here.has(k)),
    );
  },
});
