/**
 * Food chains and food webs (notebooks/assets.md, "Food chains and food
 * webs"), in five views, by "shows":
 *
 * - "chain": the Serengeti's grass, a zebra and a lion, one arrow at a
 *   time (0 to 2), and which way an arrow points (3);
 * - "web": the same three with their neighbors, link by link (0 to 4);
 * - "energy": a spring's plants, plant-eaters, hunters and top hunters as
 *   squares to one scale (0 to 3), and the rule of ten (4);
 * - "soil": what is left over, who breaks it down, and where it goes
 *   (0 to 3);
 * - "missing": sea otters, urchins and kelp at one island as the otters
 *   went (0 to 3), and how sure that is (4).
 *
 * Every link of the web is one that its study lists. The squares' areas
 * and the numbers written on them come from one table, and so do the
 * otters, urchins and kelp in the water, the lines beside them and the
 * words under them.
 */

import { lined } from "./cell-draw.ts";
import {
  DEG,
  TAU,
  add,
  dist,
  dots,
  facets,
  mid,
  put,
  ramp,
  ribbon,
  soft,
  spoke,
  strokes,
} from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import type { Path } from "./path.ts";
import { hashed, oval, through } from "./plant-geom.ts";
import { Primate } from "./primate.ts";
import { Quadruped } from "./quadruped.ts";
import { SeaOtter } from "./sea-otter.ts";
import { drawnKeys } from "./unseen.ts";

export const WEB_VIEWS = ["chain", "web", "energy", "soil", "missing"] as const;
export type WebView = (typeof WEB_VIEWS)[number];
export const LAST: Readonly<Record<WebView, number>> = {
  chain: 3,
  web: 4,
  energy: 4,
  soil: 3,
  missing: 4,
};

export const HUE = {
  grass: "#7fa650",
  dry: "#c2a35a",
  leaf: "#5f8f46",
  trunk: "#7b5b3e",
  soil: "#8a6a4a",
  sun: "#f2b632",
  green: "#6b9c45",
  lion: "#c98a2f",
  leopard: "#8d63c8",
  cheetah: "#3f8fc4",
  eaten: "#b0703a",
  living: "#d9774a",
  fungus: "#d9cdb8",
  microbe: "#5aa596",
  mineral: "#5b7fc4",
  sea: "#5b9fc0",
  bed: "#8f8577",
  kelp: "#8a7a2e",
  urchin: "#5f9a5a",
  otter: "#8a654c",
  wrong: "#c2453a",
} as const;

const SMALL = 0.25;

// ----- What was measured ------------------------------------------------------------------------------

/**
 * Who eats whom among thirteen of the Serengeti's 161 kinds, food first
 * (Baskerville and others 2011, Table S2), in the order they are drawn,
 * and the step each comes in at. All the links the study lists among the
 * thirteen are here, but for lions that eat lions.
 */
export const LINKS = [
  ["grass", "zebra", 0],
  ["zebra", "lion", 0],
  ["bush", "zebra", 1],
  ["bush", "giraffe", 1],
  ["thornTree", "giraffe", 1],
  ["giraffe", "lion", 1],
  ["grass", "elephant", 1],
  ["bush", "elephant", 1],
  ["thornTree", "elephant", 1],
  ["grass", "wildebeest", 2],
  ["wildebeest", "lion", 2],
  ["grass", "gazelle", 2],
  ["gazelle", "lion", 2],
  ["wildebeest", "cheetah", 3],
  ["gazelle", "cheetah", 3],
  ["zebra", "leopard", 4],
  ["wildebeest", "leopard", 4],
  ["gazelle", "leopard", 4],
  ["cheetah", "leopard", 4],
  ["grass", "baboon", 4],
  ["baboon", "leopard", 4],
  ["grass", "mouse", 4],
  ["mouse", "leopard", 4],
  ["mouse", "lion", 4],
] as const;
export type Kind = (typeof LINKS)[number][0] | "lion" | "leopard" | "elephant";
/** In the whole study. */
export const STUDY = { links: 592, kinds: 161 } as const;

/**
 * Silver Springs, Florida, by what eats what, in kilocalories a square
 * meter a year (Odum 1957, figure 7, in Kemp and Boynton 2004): what each
 * takes in, and what of it goes to living.
 */
export const SPRING = [
  { key: "plants", takes: 20_810, living: 11_977 },
  { key: "plantEaters", takes: 3368, living: 1890 },
  { key: "hunters", takes: 383, living: 316 },
  { key: "topHunters", takes: 21, living: 13 },
] as const;
/** What the decomposers there took in, the same way. */
export const SPRING_DECOMPOSERS = 5060;
/** How much of each one's food the next takes, in 100. */
export const PASSED: readonly number[] = SPRING.slice(1).map(
  (s, i) => (100 * s.takes) / SPRING[i]!.takes,
);
/** Averages of 122 studies, in 100 (Wu and others 2026). */
export const AVERAGES = [
  ["in the sea", 8.13],
  ["in fresh water", 5.53],
  ["on land", 1.52],
] as const;

/**
 * Adak Island, Alaska. Sea otters along a kilometer of shore, by skiff
 * (US Geological Survey, doi 10.5066/P9CZXVMQ); the first is a count of
 * 1991. Urchins and kelp on a square meter of the sea floor at 6 m, the
 * mean of the sites' means, for the sites dived in all five years: 25 for
 * urchins and 26 for kelp (doi 10.5066/P9N9Z1IC).
 */
export const ADAK = [
  { year: 1987, otters: 11.7, urchins: 69, kelp: 39.8 },
  { year: 1997, otters: 2.2, urchins: 117, kelp: 4.2 },
  { year: 2000, otters: 2.3, urchins: 149, kelp: 7.8 },
  { year: 2008, otters: 0.55, urchins: 132, kelp: 0.8 },
] as const;
export type Counted = "otters" | "urchins" | "kelp";
/** The year and the counts at a step: a survey's at a whole one, and between them in between. */
export function adakAt(step: number): Record<Counted | "year", number> {
  const s = Math.min(step, ADAK.length - 1);
  const i = Math.min(Math.floor(s), ADAK.length - 2);
  const [a, b] = [ADAK[i]!, ADAK[i + 1]!];
  const at = (k: Counted | "year"): number => lerp(a[k], b[k], s - i);
  return {
    year: at("year"),
    otters: at("otters"),
    urchins: at("urchins"),
    kelp: at("kelp"),
  };
}

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<WebView, readonly Said[]>> = {
  chain: [
    [
      "It starts with a plant",
      "Grass makes its own food, from sunlight, air and water. No animal can do that.",
      "What makes its own food is called a producer.",
    ],
    [
      "The zebra eats the grass",
      "The arrow goes from the grass to the zebra, since that is the way the food goes.",
      "What eats others is a consumer. One that eats plants is a plant-eater, or herbivore.",
    ],
    [
      "The lion eats the zebra",
      "What the grass made has now fed a zebra, and through it a lion. That is a food chain.",
      "An animal that hunts others is a predator, and what it hunts is its prey.",
    ],
    [
      "Which way the arrow points",
      'An arrow in a food chain means "is eaten by". It points to the one that gets the food.',
      "Many people draw it the other way, as if it showed who chases whom.",
    ],
  ],
  web: [
    [
      "The same chain, at home",
      "Grass, zebra and lion live on the Serengeti, a plain in East Africa.",
      "But zebras eat more than grass, and lions eat more than zebras.",
    ],
    [
      "More plants, more plant-eaters",
      "Giraffes and elephants eat from trees and bushes. Elephants eat grass too.",
      "In this study nothing eats the elephant. A chain can end with a plant-eater.",
    ],
    [
      "The great herds",
      "Wildebeest and gazelles eat grass beside the zebras, and lions hunt them as well.",
      "If one kind is scarce, a lion can turn to another.",
    ],
    [
      "Another hunter, the same prey",
      "Cheetahs hunt wildebeest and gazelles, as lions do.",
      "Two that want the same food are in competition.",
    ],
    [
      "A food web",
      "Many chains joined are a food web. Leopards eat almost anything here, even a cheetah.",
      "Drawn: 24 links between 13 kinds. The study it is from lists 592, and left out birds and insects.",
    ],
  ],
  energy: [
    [
      "All that a spring's plants take in",
      "Silver Springs, Florida, in the 1950s: a clear river where one scientist measured the energy in food.",
      "This square is a year of it, on one square meter. Its plants caught it from sunlight.",
    ],
    [
      "What the plant-eaters get",
      "They took in 16 of every 100. The rest the plants used to live, or it died or washed away uneaten.",
      "The orange part of each square is what its owners used up in living. It ends as heat.",
    ],
    [
      "What the hunters get",
      "Of what the plant-eaters took in, 11 in 100 went on to the animals that eat them.",
      "Moving, keeping warm and growing all take energy, and nobody can eat it again.",
    ],
    [
      "What is left for the top hunters",
      "21 of the 20,810 that the plants began with. That is why food chains are short, and big hunters few.",
      "Each step along the chain is a trophic level.",
    ],
    [
      '"Ten percent" is a rough rule',
      "Many books say that a tenth is passed on at each step. In this spring it was 16, 11 and 5 in 100.",
      "Over 122 studies it averaged about 6, with more passed on in the sea and much less on land.",
    ],
  ],
  soil: [
    [
      "What a food chain leaves out",
      "Most grass is never eaten by a zebra, and no zebra uses all that it eats.",
      "Dead grass, dung, and in the end every plant and animal, fall to the ground.",
    ],
    [
      "The ones that eat what is left",
      "Dung beetles and termites carry it off and eat it. Fungi and bacteria, too small to see, finish it.",
      "The ones that break dead things down are called decomposers.",
    ],
    [
      "Back to the plants",
      "What they don't use is left in the soil as nutrients, such as nitrogen, and roots take it up.",
      "In 24 studies, plants grew about 17% more where dung beetles worked, though not in every trial.",
    ],
    [
      "Matter goes around, energy doesn't",
      "The same atoms go through soil, grass and animal again and again: the carbon and nitrogen cycles.",
      "The energy leaves as heat at every step, so the sun has to keep sending more.",
    ],
  ],
  missing: [
    [
      "Otters, urchins and kelp",
      "Adak Island, Alaska. Kelp grows tall from the sea floor. Sea urchins eat kelp, and otters eat urchins.",
      "With many otters there were fewer urchins, and a forest of kelp.",
    ],
    [
      "The otters go",
      "In the 1990s most of the otters were gone. With fewer of them to eat urchins, there were more urchins,",
      "and the kelp was eaten down. The otter doesn't eat kelp, and yet the kelp went with it.",
    ],
    [
      "Three years later",
      "The otters were still few, and most of the kelp hadn't come back.",
      "A change that runs down a chain like this is called a trophic cascade.",
    ],
    [
      "Two decades later",
      "Hardly any otters, and hardly any kelp: bare rock and urchins, called an urchin barren.",
      "One that so many others depend on is called a keystone species.",
    ],
    [
      "How sure is it?",
      "Fairly: around many of these islands there was kelp where there were otters, and barrens where there weren't.",
      "But at an island off California it was weaker, and why these otters went, likely killer whales, is debated.",
    ],
  ],
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));

const written = (shows: WebView, step: number): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string, y = -3.28): Element =>
  word(key, s, [-7.45, y], SMALL, "left");

// ----- Animals and plants -----------------------------------------------------------------------------

/** A plain shape moved and turned where it lies, so that it can join its neighbors. */
const settled = (e: Element): Element => {
  if (
    e.kind !== "path" ||
    typeof e.d === "string" ||
    typeof e.fill !== "string" ||
    e.at === undefined ||
    e.scale !== undefined
  ) {
    return e;
  }
  const { at, rotate = 0, ...rest } = e;
  return {
    ...rest,
    d: e.d.map((sub) => ({
      ...sub,
      pts: sub.pts.flatMap((v, i) =>
        i % 2 === 0
          ? add(put([v, sub.pts[i + 1]!], [0, 0], rotate * DEG), at)
          : [],
      ),
    })),
  };
};
/** Runs of plain fills of one color drawn as one shape: a cat's hundreds of spots, too small here to be told apart. */
export const asOne = (all: readonly Element[]): Element[] => {
  type Plain = Element & {
    readonly kind: "path";
    readonly d: Path;
    readonly fill: string;
  };
  const plain = (e: Element): e is Plain =>
    e.kind === "path" &&
    typeof e.d !== "string" &&
    typeof e.fill === "string" &&
    e.stroke === null &&
    e.at === undefined &&
    e.rotate === undefined &&
    e.scale === undefined &&
    e.opacity === undefined;
  const els = all.map(settled);

  const out: Element[] = [];
  for (const e of els) {
    if (e.kind === "group") {
      out.push({ ...e, children: asOne(e.children) });
      continue;
    }
    const mate = out.at(-1);
    if (plain(e) && mate !== undefined && plain(mate) && mate.fill === e.fill) {
      out[out.length - 1] = { ...mate, d: [...mate.d, ...e.d] };
    } else {
      out.push(e);
    }
  }
  return out;
};

const FOUR = { legs: "long", head: "round", modeled: true } as const;
/** As their own drawings build them (rigs/specs); the gazelle and the wildebeest are simplified here. */
const BUILDS = {
  lion: {
    ...FOUR,
    ears: "round",
    tail: "tuft",
    feet: "paws",
    mane: "ruff",
    muzzleEnd: "pad",
    iris: "#c08a35",
    proportions: {
      height: 1.25,
      length: 1.3,
      girth: 1.1,
      neck: 0.95,
      neckWidth: 1.3,
      head: 1.2,
      snout: 0.56,
      jaw: 1.3,
      muzzle: 1.3,
      tail: 1.25,
      limbs: 1.2,
      taper: 0.45,
      belly: -0.1,
      sway: 0.05,
      arch: 0.1,
      profile: -0.12,
      ears: 0.55,
      eyes: 0.8,
      rise: 42,
      tilt: 10,
    },
    color: "#c99a52",
    accent: "#7a4a22",
    belly: "#e6d2a8",
    muzzleColor: "#ead9b4",
    underside: "tapered",
  },
  leopard: {
    ...FOUR,
    ears: "round",
    tail: "brush",
    feet: "paws",
    markings: "rosettes",
    muzzleEnd: "pad",
    iris: "#a9b060",
    proportions: {
      height: 1.12,
      length: 1.32,
      girth: 1.05,
      neck: 0.9,
      neckWidth: 1.1,
      head: 0.98,
      snout: 0.52,
      jaw: 1.1,
      muzzle: 1.1,
      tail: 1.7,
      tailWidth: 0.85,
      limbs: 1.1,
      taper: 0.5,
      belly: -0.12,
      withers: 0.06,
      sway: 0.05,
      arch: 0.1,
      profile: -0.1,
      ears: 0.5,
      rise: 46,
      tilt: 8,
      carriage: 10,
    },
    color: "#dcb368",
    accent: "#2a211a",
    belly: "#f4eee0",
    muzzleColor: "#f0e6d0",
    tailTip: "#f4eee0",
    underside: "tapered",
  },
  cheetah: {
    ...FOUR,
    ears: "round",
    tail: "brush",
    feet: "paws",
    markings: "dots",
    tears: true,
    muzzleEnd: "pad",
    iris: "#c08a35",
    proportions: {
      height: 1.4,
      length: 1.3,
      girth: 0.98,
      neck: 1.0,
      neckWidth: 0.95,
      head: 0.85,
      snout: 0.44,
      jaw: 1.1,
      muzzle: 1.1,
      tail: 1.65,
      tailWidth: 0.68,
      limbs: 0.95,
      taper: 0.5,
      belly: -0.3,
      withers: 0.06,
      sway: 0.05,
      arch: 0.1,
      profile: -0.1,
      ears: 0.55,
      rise: 46,
      tilt: 8,
      carriage: 10,
    },
    color: "#d8b878",
    accent: "#1f1a16",
    belly: "#f2ead8",
    muzzleColor: "#f2ead8",
    tailTip: "#f2ead8",
    underside: "tapered",
  },
  zebra: {
    ...FOUR,
    ears: "pointy",
    tail: "tuft",
    feet: "hooves",
    mane: "upright",
    markings: "bands",
    muzzleEnd: "soft",
    proportions: {
      height: 1.32,
      length: 1.25,
      girth: 1.2,
      neck: 1.25,
      neckWidth: 1.35,
      head: 1.02,
      snout: 1.35,
      jaw: 1.45,
      muzzle: 0.95,
      tail: 1.1,
      limbs: 0.95,
      taper: 0.9,
      withers: 0.05,
      croup: 0.1,
      sway: 0.05,
      belly: 0.02,
      arch: 0.2,
      ears: 0.95,
      rise: 50,
      tilt: 36,
    },
    color: "#f3f0ea",
    accent: "#1c1c1c",
    muzzleColor: "#2b2725",
    tailTip: "#5a5350",
  },
  giraffe: {
    ...FOUR,
    ears: "pointy",
    feet: "cloven",
    tail: "tuft",
    horns: "ossicones",
    markings: "patches",
    mane: "upright",
    muzzleEnd: "soft",
    proportions: {
      height: 2.6,
      hind: 0.9,
      length: 1.02,
      girth: 1.2,
      neck: 2.75,
      neckWidth: 1.15,
      head: 1.1,
      snout: 1.35,
      jaw: 1.3,
      muzzle: 0.85,
      tail: 1.5,
      tailWidth: 0.9,
      limbs: 1.15,
      taper: 0.95,
      withers: 0.2,
      belly: -0.08,
      arch: 0.02,
      profile: -0.1,
      ears: 0.95,
      rise: 58,
      tilt: 30,
      horns: 1,
    },
    color: "#f1dfb8",
    accent: "#a5592b",
    muzzleColor: "#e2cba0",
    tailTip: "#3a2a20",
  },
  elephant: {
    ...FOUR,
    ears: "fan",
    feet: "toes",
    toes: 4,
    tail: "tuft",
    trunk: true,
    tusks: true,
    folds: true,
    proportions: {
      height: 1.75,
      length: 1.35,
      girth: 1.55,
      neck: 0.72,
      neckWidth: 1.9,
      head: 1.75,
      snout: 1.0,
      jaw: 1,
      tail: 1.0,
      tailWidth: 0.8,
      limbs: 2.0,
      taper: 0.05,
      withers: 0.02,
      croup: 0.05,
      sway: 0.1,
      arch: 0.1,
      ears: 0.78,
      eyes: 0.5,
      rise: 52,
      tilt: 8,
    },
    color: "#8d8983",
    accent: "#4a4744",
  },
  mouse: {
    ...FOUR,
    legs: "short",
    ears: "round",
    tail: "thin",
    feet: "paws",
    muzzleEnd: "pad",
    noseColor: "#e8a4a0",
    socks: "#eeb0aa",
    proportions: {
      height: 0.72,
      length: 0.52,
      girth: 0.9,
      neck: 0.7,
      neckWidth: 0.95,
      head: 0.82,
      snout: 0.82,
      jaw: 1.05,
      muzzle: 0.56,
      tail: 2.0,
      tailWidth: 0.8,
      limbs: 0.42,
      taper: 0.3,
      belly: 0.02,
      croup: 0.16,
      withers: -0.12,
      sway: -0.2,
      ears: 1.3,
      eyes: 1.4,
      rise: 34,
      tilt: 10,
      carriage: 48,
    },
    color: "#9a8460",
    belly: "#d8ccb4",
    accent: "#5a4a34",
    underside: "tapered",
  },
  gazelle: {
    ...FOUR,
    ears: "pointy",
    tail: "flag",
    feet: "cloven",
    horns: "scimitar",
    muzzleEnd: "soft",
    proportions: {
      height: 1.2,
      length: 0.92,
      girth: 0.82,
      neck: 1.15,
      neckWidth: 0.9,
      head: 0.72,
      snout: 1.1,
      muzzle: 0.75,
      tail: 0.7,
      limbs: 0.55,
      taper: 1,
      belly: -0.05,
      ears: 1,
      horns: 1,
      rise: 62,
      tilt: 22,
    },
    color: "#c98d4e",
    belly: "#f6efe2",
    accent: "#3a2a20",
    underside: "tapered",
  },
  wildebeest: {
    ...FOUR,
    ears: "pointy",
    tail: "tuft",
    feet: "cloven",
    horns: "short",
    mane: "upright",
    muzzleEnd: "square",
    proportions: {
      height: 1.4,
      length: 1.15,
      girth: 1.12,
      neck: 0.95,
      neckWidth: 1.25,
      head: 1.1,
      snout: 1.5,
      jaw: 1.1,
      muzzle: 0.95,
      tail: 1.5,
      limbs: 0.75,
      taper: 0.9,
      withers: 0.2,
      croup: -0.02,
      ears: 0.9,
      rise: 30,
      tilt: 40,
      horns: 1.1,
    },
    color: "#7a7168",
    accent: "#2b2522",
    faceColor: "#2f2926",
    muzzleColor: "#2f2926",
  },
} as const;
const BABOON = {
  walk: "palms",
  tail: "broken",
  mane: true,
  ears: "round",
  proportions: {
    index: 97,
    legs: 1.381,
    girth: 0.879,
    muzzle: 1.25,
    brow: 0.75,
    ears: 0.6,
    tail: 0.737,
  },
  color: "#7d7a58",
  face: "#2e2b29",
  hands: "#3c3934",
  iris: "#6a4a2a",
} as const;
const OTTER = {
  water: false,
  colors: { body: "#7a5a45", head: "#c2a98c", feet: "#5a4234" },
} as const;

interface Beast {
  readonly from: Component;
  readonly build: Readonly<Record<string, unknown>>;
  /** Its box as its own drawing has it: left, foot, right, top. */
  readonly box: readonly [number, number, number, number];
}
const four = (
  k: keyof typeof BUILDS,
  b: readonly [number, number, number, number],
): Beast => ({ from: Quadruped, build: BUILDS[k], box: b });
const BEASTS = {
  lion: four("lion", [-1.37, -1.14, 1.78, 1.15]),
  leopard: four("leopard", [-2.32, -1.1, 1.56, 0.76]),
  cheetah: four("cheetah", [-2.24, -1.26, 1.51, 0.78]),
  zebra: four("zebra", [-1.97, -1.19, 2.21, 1.16]),
  giraffe: four("giraffe", [-1.45, -2.17, 2.87, 2.39]),
  elephant: four("elephant", [-1.36, -1.53, 2.13, 0.95]),
  mouse: four("mouse", [-2.07, -0.67, 1.55, 0.68]),
  gazelle: four("gazelle", [-1.1, -1.1, 1.66, 1.49]),
  wildebeest: four("wildebeest", [-1.34, -1.25, 2.34, 0.8]),
  baboon: { from: Primate, build: BABOON, box: [-0.95, -0.03, 1.75, 2.11] },
  otter: { from: SeaOtter, build: OTTER, box: [-1.07, -0.23, 0.91, 0.49] },
} as const satisfies Record<string, Beast>;
type Animal = keyof typeof BEASTS;

/** An animal with its foot at a place and centered on it, `size` of its own drawing's units to one. */
const beast = (key: string, a: Animal, [x, y]: Vec, size: number): Element => {
  const { from, build, box: b } = BEASTS[a];
  return group(
    {
      key,
      at: [x - (size * (b[0] + b[2])) / 2, y - size * b[1]],
      scale: size,
    },
    borrowed(`food web ${a}`, from, build, asOne),
  );
};

/** A clump of tall grass, its foot at a place. */
const tuft = (
  key: string,
  [x, y]: Vec,
  tall: number,
  n = 13,
  color: string = HUE.grass,
): Element => {
  const blades = Array.from({ length: n }, (_, i): Vec[] => {
    const u = n === 1 ? 0 : (2 * i) / (n - 1) - 1;
    const h = tall * (0.72 + 0.28 * hashed(i, 31)) * (1 - 0.25 * Math.abs(u));
    const lean = 0.34 * tall * u;
    return [
      [x + 0.13 * tall * u, y],
      [x + 0.13 * tall * u + 0.35 * lean, y + 0.6 * h],
      [x + 0.13 * tall * u + lean, y + h],
    ];
  });
  return group({ key }, [
    strokes(blades, color, 0.045 * tall, { key: "blades" }),
    facets(
      blades.flatMap((b, i) =>
        i % 2 === 0
          ? [
              oval(
                b[2]!,
                0.035 * tall,
                0.1 * tall,
                10,
                -0.5 * ((2 * i) / (n - 1) - 1),
              ),
            ]
          : [],
      ),
      HUE.dry,
      { key: "seeds" },
    ),
  ]);
};
/** A flat-topped thorn tree. */
const thornTree = (key: string, [x, y]: Vec, tall: number): Element =>
  group({ key }, [
    strokes(
      [
        [
          [x, y],
          [x + 0.03 * tall, y + 0.4 * tall],
          [x - 0.02 * tall, y + 0.6 * tall],
        ],
        [
          [x + 0.02 * tall, y + 0.35 * tall],
          [x + 0.2 * tall, y + 0.55 * tall],
          [x + 0.4 * tall, y + 0.74 * tall],
        ],
        [
          [x, y + 0.45 * tall],
          [x - 0.2 * tall, y + 0.6 * tall],
          [x - 0.42 * tall, y + 0.74 * tall],
        ],
      ],
      HUE.trunk,
      0.06 * tall,
      { key: "trunk" },
    ),
    soft(
      [
        [
          [x - 0.75 * tall, y + 0.74 * tall],
          [x - 0.5 * tall, y + 0.88 * tall],
          [x - 0.1 * tall, y + tall],
          [x + 0.35 * tall, y + 0.94 * tall],
          [x + 0.75 * tall, y + 0.76 * tall],
          [x + 0.3 * tall, y + 0.68 * tall],
          [x - 0.3 * tall, y + 0.69 * tall],
        ],
      ],
      HUE.leaf,
      { key: "canopy" },
    ),
  ]);
const bush = (key: string, [x, y]: Vec, tall: number): Element =>
  group({ key }, [
    facets(
      [
        oval([x - 0.4 * tall, y + 0.42 * tall], 0.42 * tall, 0.4 * tall, 22),
        oval([x + 0.4 * tall, y + 0.4 * tall], 0.42 * tall, 0.38 * tall, 22),
        oval([x, y + 0.6 * tall], 0.46 * tall, 0.42 * tall, 22),
      ],
      mix(HUE.leaf, HUE.grass, 0.45),
      { key: "leaves" },
    ),
    dots(
      Array.from(
        { length: 9 },
        (_, i) =>
          [
            x + tall * 1.1 * (hashed(i, 41) - 0.5),
            y + tall * (0.3 + 0.5 * hashed(i, 42)),
            0.055 * tall,
          ] as const,
      ),
      HUE.eaten,
      { key: "berries" },
    ),
  ]);
const sunAt = (key: string, c: Vec, r: number): Element =>
  group({ key }, [
    dots([[c[0], c[1], r]], HUE.sun, { key: "disk" }),
    strokes(
      Array.from({ length: 12 }, (_, i): Vec[] => [
        spoke(c, 1.28 * r, (i / 12) * TAU),
        spoke(c, 1.65 * r, (i / 12) * TAU),
      ]),
      HUE.sun,
      0.16 * r,
      { key: "rays" },
    ),
  ]);

/** An arrow along a line, its head at the end, as far as `u` of the way. */
const arrow = (
  key: string,
  along: readonly Vec[],
  half: number,
  color: string,
  u = 1,
): Element[] => {
  if (u <= 0.02) {
    return [];
  }
  const all = along.length > 2 ? through(along, 10) : along;
  const total = all.slice(1).reduce((t, p, i) => t + dist(all[i]!, p), 0);
  const head = Math.min(5.4 * half, 0.6 * total * u);
  // Walked as far as it has come, less its head.
  const cut = (far: number): Vec[] => {
    const out: Vec[] = [all[0]!];
    let left = far;
    for (let i = 1; i < all.length && left > 1e-9; i++) {
      const d = dist(all[i - 1]!, all[i]!);
      out.push(d <= left ? all[i]! : mid(all[i - 1]!, all[i]!, left / d));
      left -= d;
    }
    return out;
  };
  const tip = cut(total * u).at(-1)!;
  const shaft = cut(total * u - head);
  const root = shaft.at(-1)!;
  const d = dist(root, tip) || 1;
  const n: Vec = [-(tip[1] - root[1]) / d, (tip[0] - root[0]) / d];
  const at = (k: number): Vec => add(root, [n[0] * k, n[1] * k]);
  return [
    group({ key }, [
      facets(
        [
          ...(shaft.length > 1 ? [ribbon(shaft, () => half)] : []),
          [at(3 * half), tip, at(-3 * half)],
        ],
        color,
        { key: "shaft" },
      ),
    ]),
  ];
};

// ----- "chain" ----------------------------------------------------------------------------------------

const CHAIN_Y = -1.55;
const CHAIN_X = { grass: -5.6, zebra: -0.75, lion: 5.1 } as const;
const role = (key: string, x: number, name: string, is: string): Element[] => [
  word(`${key}Name`, name, [x, CHAIN_Y - 0.72], 0.32),
  word(`${key}Role`, is, [x, CHAIN_Y - 1.1], SMALL),
];
const chain = (step: number): Element[] => {
  const zebra = ramp(step, 0.05, 0.45);
  const lion = ramp(step, 1.05, 1.45);
  const rule = ramp(step, 2.3, 2.8);
  return [
    soft(
      [
        [
          [-7.4, CHAIN_Y - 0.12],
          [-7.2, CHAIN_Y + 0.05],
          [-3, CHAIN_Y + 0.08],
          [3, CHAIN_Y + 0.05],
          [7.2, CHAIN_Y + 0.05],
          [7.4, CHAIN_Y - 0.12],
          [7.1, CHAIN_Y - 0.26],
          [-7.1, CHAIN_Y - 0.26],
        ],
      ],
      HUE.soil,
      { key: "ground" },
    ),
    sunAt("sun", [-6.75, 2.1], 0.32),
    ...arrow(
      "sunlight",
      [
        [-6.45, 1.6],
        [-5.95, 0.75],
      ],
      0.05,
      HUE.sun,
    ),
    tuft("grass", [CHAIN_X.grass, CHAIN_Y], 1.85),
    ...role("grass", CHAIN_X.grass, "grass", "producer: makes its food"),
    ...shown("zebraIn", zebra, () => [
      beast("zebra", "zebra", [CHAIN_X.zebra, CHAIN_Y], 1.05),
      ...role("zebra", CHAIN_X.zebra, "zebra", "consumer: eats plants"),
    ]),
    ...arrow(
      "grassToZebra",
      [
        [-4.55, -0.45],
        [-3.15, -0.45],
      ],
      0.09,
      HUE.green,
      ramp(step, 0.45, 0.9),
    ),
    ...shown("lionIn", lion, () => [
      beast("lion", "lion", [CHAIN_X.lion, CHAIN_Y], 1.2),
      ...role("lion", CHAIN_X.lion, "lion", "consumer: eats animals"),
    ]),
    ...arrow(
      "zebraToLion",
      [
        [1.75, -0.45],
        [3.05, -0.45],
      ],
      0.09,
      HUE.lion,
      ramp(step, 1.45, 1.9),
    ),
    ...shown("eatenBy", ramp(step, 0.8, 0.95), () => [
      word("isEaten", "is eaten by", [-3.85, -0.1], SMALL),
    ]),
    ...shown("eatenByToo", ramp(step, 1.8, 1.95), () => [
      word("isEatenToo", "is eaten by", [2.4, -0.1], SMALL),
    ]),
    ...shown("rule", rule, () => [
      ...arrow(
        "wrongWay",
        [
          [1.05, 2.12],
          [-0.35, 2.12],
        ],
        0.07,
        AXIS,
      ),
      lines(
        [
          [
            [0.1, 2.4],
            [0.6, 1.84],
          ],
          [
            [0.6, 2.4],
            [0.1, 1.84],
          ],
        ],
        0.08,
        {
          key: "cross",
          stroke: HUE.wrong,
        },
      ),
      word("wrongFrom", "zebra", [-0.55, 2.03], 0.28, "right"),
      word("wrongTo", "lion", [1.25, 2.03], 0.28, "left"),
      word(
        "wrongSaid",
        "This would say that the zebra eats the lion.",
        [2.1, 2.04],
        SMALL,
        "left",
      ),
    ]),
    note(
      "chainNote",
      "One chain of the Serengeti, in East Africa. Sizes aren't to scale.",
    ),
  ];
};

// ----- "web" ------------------------------------------------------------------------------------------

const ROWS = { hunters: 1.62, eaters: -0.72, plants: -2.64 } as const;
interface Spot {
  readonly x: number;
  readonly row: keyof typeof ROWS;
  readonly size: number;
  readonly name: string;
}
export const SPOTS: Readonly<Record<Kind, Spot>> = {
  leopard: { x: -4.6, row: "hunters", size: 0.44, name: "leopard" },
  cheetah: { x: -0.9, row: "hunters", size: 0.44, name: "cheetah" },
  lion: { x: 3.4, row: "hunters", size: 0.44, name: "lion" },
  mouse: { x: -6.55, row: "eaters", size: 0.33, name: "grass mouse" },
  baboon: { x: -4.55, row: "eaters", size: 0.36, name: "baboon" },
  gazelle: { x: -2.55, row: "eaters", size: 0.33, name: "gazelle" },
  wildebeest: { x: -0.4, row: "eaters", size: 0.42, name: "wildebeest" },
  zebra: { x: 1.8, row: "eaters", size: 0.41, name: "zebra" },
  elephant: { x: 4.1, row: "eaters", size: 0.44, name: "elephant" },
  giraffe: { x: 6.5, row: "eaters", size: 0.25, name: "giraffe" },
  grass: { x: -2.6, row: "plants", size: 0.8, name: "grass" },
  bush: { x: 2.9, row: "plants", size: 0.62, name: "bush" },
  thornTree: { x: 5.6, row: "plants", size: 0.8, name: "thorn tree" },
};
const KINDS = Object.keys(SPOTS) as Kind[];
/** The hue of what one eats: a plant-eater's green, and a hue for each hunter. */
const HUNTER: Partial<Record<Kind, string>> = {
  lion: HUE.lion,
  leopard: HUE.leopard,
  cheetah: HUE.cheetah,
};
/** How far each link has been drawn: one after another through its step. */
export const linkAt = (i: number, step: number): number => {
  const at = LINKS[i]![2];
  if (at === 0) {
    return 1;
  }
  const mates = LINKS.map(([, , s], k) => (s === at ? k : -1)).filter(
    (k) => k >= 0,
  );
  const [n, k] = [mates.length, mates.indexOf(i)];
  const from = at - 1 + 0.1 + (0.8 * k) / n;
  return ramp(step, from, from + 0.8 / n);
};
/** When a kind first has a link. */
const hereAt = (k: Kind, step: number): number => {
  const first = LINKS.findIndex(([a, b]) => a === k || b === k);
  const at = LINKS[first]![2];
  if (at === 0) {
    return 1;
  }
  const mates = LINKS.filter(([, , s]) => s === at);
  const from =
    at - 1 + 0.1 + (0.8 * mates.indexOf(LINKS[first]!)) / mates.length;
  return ramp(step, from - 0.1, from);
};
const topOf = (k: Kind): number => {
  const { row, size } = SPOTS[k];
  const tall =
    k in BEASTS ? BEASTS[k as Animal].box[3] - BEASTS[k as Animal].box[1] : 1;
  return ROWS[row] + size * tall;
};
/** Where each link starts, over its food, and ends, under its eater's name. */
export const WAYS: readonly (readonly [Vec, Vec])[] = LINKS.map(
  ([food, eater]) => {
    const [f, e] = [SPOTS[food], SPOTS[eater]];
    if (f.row === e.row) {
      // The one hunter that hunts another: straight across.
      return [
        [f.x - 0.95, ROWS.hunters + 0.42],
        [e.x + 0.95, ROWS.hunters + 0.42],
      ];
    }
    const spread = (all: readonly Kind[], one: Kind, wide: number): number => {
      const sorted = all.toSorted((a, b) => SPOTS[a].x - SPOTS[b].x);
      const n = sorted.length;
      return n === 1 ? 0 : wide * ((2 * sorted.indexOf(one)) / (n - 1) - 1);
    };
    const foods = LINKS.filter(
      ([a, b]) => b === eater && SPOTS[a].row !== e.row,
    ).map(([a]) => a);
    const eaters = LINKS.filter(
      ([a, b]) => a === food && SPOTS[b].row !== f.row,
    ).map(([, b]) => b);
    return [
      [f.x + spread(eaters, eater, 0.12 * eaters.length), topOf(food) + 0.1],
      [e.x + spread(foods, food, 0.17 * foods.length), ROWS[e.row] - 0.4],
    ];
  },
);
const web = (step: number): Element[] => {
  const drawn = LINKS.filter((_, i) => linkAt(i, step) >= 0.5).length;
  return [
    group(
      { key: "links" },
      LINKS.flatMap(([food, eater], i) =>
        arrow(
          `${food}To${eater[0]!.toUpperCase()}${eater.slice(1)}`,
          WAYS[i]!,
          0.028,
          HUNTER[eater] ?? HUE.green,
          linkAt(i, step),
        ),
      ),
    ),
    ...KINDS.flatMap((k) => {
      const { x, row, size, name } = SPOTS[k];
      const at: Vec = [x, ROWS[row]];
      return shown(`${k}In`, hereAt(k, step), () => [
        k === "grass"
          ? tuft("grass", at, size)
          : k === "bush"
            ? bush("bush", at, size)
            : k === "thornTree"
              ? thornTree("thornTree", at, size)
              : beast(k, k, at, size),
        word(`${k}Name`, name, add(at, [0, -0.27]), SMALL),
      ]);
    }),

    word(
      "linkCount",
      `${drawn} links`,
      [-7.4, ROWS.plants + 0.1],
      0.32,
      "left",
    ),
    note(
      "webNote",
      "Each arrow points to the one that eats. Every one is from a study of the Serengeti. Sizes aren't to scale.",
      // Clear of the plants' names.
      -3.34,
    ),
  ];
};

// ----- "energy" ---------------------------------------------------------------------------------------

/** A side of one unit of area is this long: the whole view has one scale. */
export const SIDE = 4.35 / Math.sqrt(SPRING[0].takes);
const FLOOR = -2.55;
const SQUARES = [
  { x: -7.4, name: "plants" },
  { x: -1.95, name: "plant-eaters" },
  { x: 1.55, name: "hunters" },
  { x: 4.3, name: "top hunters" },
] as const;
const thousands = (n: number): string =>
  n < 1000
    ? `${n}`
    : `${Math.floor(n / 1000)},${`${n % 1000}`.padStart(3, "0")}`;
const energy = (step: number): Element[] => {
  const tenth = ramp(step, 3.2, 3.7);
  const BAR = { x: 3.55, y: 2.35, long: 3.5 / 20 };
  const rows: readonly (readonly [string, string, number, number])[] = [
    ["toPlantEaters", "to plant-eaters", PASSED[0]!, ramp(step, 0.6, 0.95)],
    ["toHunters", "to hunters", PASSED[1]!, ramp(step, 1.6, 1.95)],
    ["toTop", "to top hunters", PASSED[2]!, ramp(step, 2.6, 2.95)],
    ...AVERAGES.map(
      ([s, v], i) => [`average${i}`, `average ${s}`, v, tenth] as const,
    ),
  ];
  return [
    ...SPRING.flatMap(({ key, takes, living }, i) => {
      const side = SIDE * Math.sqrt(takes);
      const { x, name } = SQUARES[i]!;
      const up = (side * living) / takes;
      return shown(
        `${key}In`,
        i === 0 ? 1 : ramp(step, i - 0.7, i - 0.2),
        () => [
          group({ key }, [
            facets([box(x, FLOOR + up, x + side, FLOOR + side)], HUE.green, {
              key: "passedOn",
            }),
            facets([box(x, FLOOR, x + side, FLOOR + up)], HUE.living, {
              key: "usedUp",
            }),
          ]),
          word(`${key}Name`, name, [x, FLOOR + side + 0.42], 0.28, "left"),
          word(
            `${key}Takes`,
            `${thousands(takes)} kcal`,
            [x, FLOOR + side + 0.1],
            SMALL,
            "left",
          ),
        ],
      );
    }),
    ...[0, 1, 2].flatMap((i) => {
      const [a, b] = [SQUARES[i]!, SQUARES[i + 1]!];
      const from = a.x + SIDE * Math.sqrt(SPRING[i]!.takes);
      return arrow(
        `on${i}`,
        [
          [from + 0.15, FLOOR + 0.07],
          [b.x - 0.15, FLOOR + 0.07],
        ],
        0.035,
        AXIS,
        ramp(step, i + 0.1, i + 0.4),
      );
    }),
    ...shown("rowsHead", ramp(step, 0.6, 0.95), () => [
      word(
        "passedSaid",
        "Passed on, of every 100:",
        [0.55, BAR.y + 0.36],
        SMALL,
        "left",
      ),
    ]),
    ...rows.flatMap(([key, s, v, u], i) => {
      const y = BAR.y - 0.4 * i - (i > 2 ? 0.12 : 0);
      return shown(`${key}Row`, u, () => [
        word(`${key}Said`, s, [BAR.x - 0.12, y - 0.08], SMALL, "right"),
        facets(
          [box(BAR.x, y - 0.12, BAR.x + BAR.long * v, y + 0.12)],
          i > 2 ? HUE.mineral : HUE.green,
          { key },
        ),
        word(
          `${key}Value`,
          i > 2 ? v.toFixed(1) : `${Math.round(v)}`,
          [7.35, y - 0.08],
          SMALL,
          "right",
        ),
      ]);
    }),
    ...shown("tenLine", tenth, () => [
      lines(
        [
          [
            [BAR.x + BAR.long * 10, BAR.y + 0.2],
            [BAR.x + BAR.long * 10, BAR.y - 2.35],
          ],
        ],
        0.03,
        {
          key: "ten",
          dash: [0.1, 0.08],
        },
      ),
      word(
        "tenSaid",
        "10, the rough rule",
        [BAR.x + BAR.long * 10, BAR.y - 2.6],
        SMALL,
      ),
    ]),
    note(
      "energyNote",
      "Areas are to one scale: kilocalories taken in on a square meter in a year. Orange: used in living. Green: what is left.",
    ),
  ];
};

// ----- "soil" -----------------------------------------------------------------------------------------

const TURF = -0.35;
const DEEP = -2.95;
const soil = (step: number): Element[] => {
  const eat = ramp(step, 0.2, 0.7);
  const back = ramp(step, 1.2, 1.8);
  const heat = ramp(step, 2.2, 2.8);
  const threads = Array.from({ length: 7 }, (_, i): Vec[] => {
    const a = (-160 + 23 * i) * DEG;
    const c: Vec = [1.15, TURF - 0.2];
    return through(
      [
        c,
        add(spoke(c, 0.5, a), [0.08 * (hashed(i, 51) - 0.5), 0]),
        spoke(c, 0.85 + 0.2 * hashed(i, 52), a + 0.25 * (hashed(i, 53) - 0.5)),
      ],
      5,
    );
  });
  const wave = (x: number, y: number): Vec[] =>
    Array.from({ length: 13 }, (_, i): Vec => [
      x + 0.09 * libm.sin(i * 1.05),
      y + 0.07 * i,
    ]);
  return [
    facets([box(-7.4, DEEP, 7.4, TURF)], HUE.soil, { key: "earth" }),
    strokes(
      [
        [
          [-7.4, TURF],
          [0, TURF],
          [7.4, TURF],
        ],
      ],
      HUE.grass,
      0.09,
      { key: "turf" },
    ),
    sunAt("sun", [6.75, 2.3], 0.28),
    ...arrow(
      "sunlight",
      [
        [6.35, 1.85],
        [5.95, 1.3],
      ],
      0.05,
      HUE.sun,
    ),
    tuft("grass", [5.4, TURF], 1.45),
    tuft("grassToo", [4.35, TURF], 1.1, 9),
    strokes(
      [-0.32, -0.12, 0.1, 0.3].map((d, i): Vec[] => [
        [5.4 + 0.3 * d, TURF],
        [5.4 + d, TURF - 0.5],
        [5.4 + 1.6 * d, TURF - 0.95 - 0.2 * (i % 2)],
      ]),
      HUE.dry,
      0.04,
      { key: "roots" },
    ),
    beast("zebra", "zebra", [-5.4, TURF], 0.62),
    beast("lion", "lion", [-1.9, TURF], 0.62),
    group({ key: "dung" }, [
      soft(
        [
          oval([-6.9, TURF + 0.09], 0.24, 0.12, 14),
          oval([-6.72, TURF + 0.2], 0.16, 0.1, 14),
          oval([-3.55, TURF + 0.09], 0.22, 0.11, 14),
        ],
        "#5a4330",
        { key: "droppings" },
      ),
    ]),
    group({ key: "deadGrass" }, [
      strokes(
        Array.from({ length: 11 }, (_, i): Vec[] => {
          const x = 0.55 + 0.13 * i;
          const r = 0.25 + 0.15 * hashed(i, 55);
          const a = (hashed(i, 56) - 0.5) * 0.9;
          return [
            [x - r * libm.cos(a), TURF + 0.1 - r * 0.3 * libm.sin(a)],
            [x, TURF + 0.14 + 0.06 * hashed(i, 57)],
            [x + r * libm.cos(a), TURF + 0.1 + r * 0.3 * libm.sin(a)],
          ];
        }),
        HUE.dry,
        0.05,
        { key: "straw" },
      ),
    ]),
    word("dungSaid", "dung", [-7.38, TURF + 0.45], SMALL, "left"),
    word("deadSaid", "dead grass", [1.2, TURF + 0.45], SMALL),
    ...shown("eaters", eat, () => [
      group({ key: "dungBeetle" }, [
        strokes(
          [-0.16, 0, 0.16].map((d): Vec[] => [
            [-6.3 + d, -1.0],
            [-6.3 + 1.5 * d, -1.12],
            [-6.3 + 1.9 * d, -1.2],
          ]),
          "#2b2622",
          0.045,
          { key: "legs" },
        ),
        facets(
          [
            oval([-6.3, -0.98], 0.29, 0.17, 20),
            oval([-6.0, -1.02], 0.12, 0.1, 14),
          ],
          "#3a332d",
          { key: "shell" },
        ),
      ]),
      group({ key: "dungBall" }, [
        dots([[-5.65, -0.98, 0.21]], "#5a4330", { key: "ball" }),
      ]),
      group({ key: "termites" }, [
        dots(
          Array.from({ length: 7 }, (_, i) => {
            const c: Vec = [-2.75 + 0.36 * i, -1.02 - 0.16 * (i % 2)];
            return [
              [c[0], c[1], 0.1],
              [c[0] + 0.15, c[1] + 0.01, 0.07],
              [c[0] + 0.26, c[1] + 0.02, 0.055],
            ] as const;
          }).flat(),
          "#ead9b0",
          { key: "termiteBodies" },
        ),
      ]),
      group({ key: "fungi" }, [
        strokes(threads, HUE.fungus, 0.03, { key: "threads" }),
      ]),
      group({ key: "bacteria" }, [
        dots(
          Array.from(
            { length: 16 },
            (_, i) =>
              [
                2.65 + 0.95 * hashed(i, 61),
                -0.72 - 0.5 * hashed(i, 62),
                0.045,
              ] as const,
          ),
          HUE.microbe,
          { key: "cells" },
        ),
      ]),
      ...(
        [
          ["beetleSaid", "dung beetle", -6.0],
          ["termiteSaid", "termites", -1.6],
          ["fungusSaid", "fungi", 1.15],
          ["bacteriaSaid", "bacteria", 3.1],
        ] as const
      ).map(([k, s, x]) => word(k, s, [x, -1.86], SMALL, "center", "#f6efe2")),
    ]),
    ...shown("nutrients", back, () => [
      dots(
        Array.from({ length: 30 }, (_, i) => {
          const u = (i + 0.5) / 30;
          return [
            lerp(-6.6, 5.1, u),
            -2.12 + 0.24 * (hashed(i, 71) - 0.5) + 0.35 * ramp(u, 0.85, 1),
            0.045,
          ] as const;
        }),
        "#a9c3f0",
        { key: "nutrientDots" },
      ),
    ]),
    ...arrow(
      "toRoots",
      [
        [-6.6, -2.42],
        [0, -2.45],
        [4.2, -2.4],
        [5.35, -1.75],
      ],
      0.05,
      "#a9c3f0",
      back,
    ),
    ...shown("nutrientsSaid", back, () => [
      word(
        "nutrientSaid",
        "nutrients, back to the roots",
        [-1, -2.8],
        SMALL,
        "center",
        "#f6efe2",
      ),
    ]),
    ...shown("heat", heat, () => [
      strokes(
        [
          wave(-5.6, 1.35),
          wave(-5.1, 1.35),
          wave(-2.1, 1.35),
          wave(-1.6, 1.35),
          wave(1.0, 0.55),
          wave(1.4, 0.55),
        ],
        HUE.living,
        0.05,
        { key: "waves" },
      ),
      word("heatSaid", "heat", [-3.6, 1.7], SMALL),
    ]),
    note(
      "soilNote",
      "A sketch: who is drawn, how many and how large are not to scale.",
    ),
  ];
};

// ----- "missing" --------------------------------------------------------------------------------------

const SEA = { x0: -7.4, x1: 0.05, far: 2.72, top: 1.95, bed: -2.35, y0: -2.95 };
/** Each thing in the water stands for so many. */
export const EACH: Readonly<Record<Counted, number>> = {
  otters: 1,
  urchins: 5,
  kelp: 2,
};
const across = (i: number, n: number, salt: number): number =>
  lerp(
    SEA.x0 + 0.45,
    SEA.x1 - 0.45,
    (i + 0.5 + 0.3 * (hashed(i, salt) - 0.5)) / n,
  );
/** In an order that thins them evenly. */
const thin = (n: number): number[] =>
  Array.from({ length: n }, (_, i) => i).toSorted(
    (a, b) => ((a * 0.618) % 1) - ((b * 0.618) % 1),
  );
const urchin = (c: Vec, r: number, turn: number): Vec[] =>
  Array.from({ length: 28 }, (_, i): Vec =>
    spoke(c, i % 2 === 0 ? r : 0.62 * r, turn + (i / 28) * TAU),
  );
const PLOTS: readonly {
  readonly key: Counted;
  readonly said: string;
  readonly unit: string;
  readonly most: number;
  readonly color: string;
}[] = [
  {
    key: "otters",
    said: "sea otters",
    unit: "along a kilometer of shore",
    most: 12,
    color: HUE.otter,
  },
  {
    key: "urchins",
    said: "urchins",
    unit: "on a square meter",
    most: 150,
    color: HUE.urchin,
  },
  {
    key: "kelp",
    said: "kelp plants",
    unit: "on a square meter",
    most: 40,
    color: HUE.kelp,
  },
];
const PLOT = { x0: 1.15, x1: 6.55, tall: 0.95, gap: 1.72, top: 1.3 };
export const plotted = (key: Counted, year: number, v: number): Vec => {
  const i = PLOTS.findIndex((p) => p.key === key);
  const y0 = PLOT.top - PLOT.gap * i;
  return [
    lerp(PLOT.x0, PLOT.x1, (year - 1987) / (2008 - 1987)),
    y0 + (PLOT.tall * v) / PLOTS[i]!.most,
  ];
};
/** A count in words: to a whole one, or under one. */
export const countSaid = (v: number): string =>
  v < 1 ? "under 1" : `${Math.round(v)}`;
/** On the surface, in a near row and a far one. */
const otterAt = (i: number): Vec => [
  lerp(SEA.x0, SEA.x1, ((i % 6) + (i < 6 ? 0.4 : 0.6)) / 6),
  i < 6 ? SEA.top + 0.02 : SEA.top + 0.38,
];
const missing = (step: number): Element[] => {
  const now = adakAt(step);
  const some = (key: Counted, n: number): number =>
    ramp(now[key] / EACH[key] - n + 1, 0.4, 0.6);
  const seats = (n: number, key: Counted): (readonly [number, number])[] =>
    thin(n).map((at, k) => [at, some(key, k + 1)] as const);
  const kelps = seats(20, "kelp").filter(([, u]) => u > 0.02);
  const urchins = seats(30, "urchins").filter(([, u]) => u > 0.02);
  const otters = seats(12, "otters").filter(([, u]) => u > 0.02);
  return [
    group({ key: "sea" }, [
      facets([box(SEA.x0, SEA.y0, SEA.x1, SEA.top)], HUE.sea, {
        key: "water",
        opacity: 0.45,
      }),
      facets([box(SEA.x0, SEA.top, SEA.x1, SEA.far)], HUE.sea, {
        key: "surface",
        opacity: 0.75,
      }),
      facets(
        [
          [
            [SEA.x0, SEA.y0],
            [SEA.x0, SEA.bed],
            [-5.5, SEA.bed + 0.08],
            [-3.2, SEA.bed - 0.05],
            [-1.2, SEA.bed + 0.06],
            [SEA.x1, SEA.bed],
            [SEA.x1, SEA.y0],
          ],
        ],
        HUE.bed,
        { key: "bed" },
      ),
    ]),
    ...(kelps.length > 0
      ? [
          group({ key: "kelp" }, [
            strokes(
              kelps.map(([at, u]): Vec[] => {
                const x = across(at, 20, 81);
                const h =
                  u * (SEA.top - SEA.bed) * (0.82 + 0.14 * hashed(at, 82));
                return [0, 0.25, 0.5, 0.75, 1].map((t): Vec => [
                  x + 0.1 * u * libm.sin(5 * t + at),
                  SEA.bed + 0.03 + h * t,
                ]);
              }),
              HUE.kelp,
              0.055,
              { key: "stipes" },
            ),
            facets(
              kelps.flatMap(([at, u]) => {
                const x = across(at, 20, 81);
                const h =
                  u * (SEA.top - SEA.bed) * (0.82 + 0.14 * hashed(at, 82));
                return Array.from({ length: 7 }, (_, i): Vec[] => {
                  const t = 0.22 + 0.12 * i;
                  const side = i % 2 === 0 ? 1 : -1;
                  const c: Vec = [
                    x + 0.1 * u * libm.sin(5 * t + at) + side * 0.15 * u,
                    SEA.bed + 0.03 + h * t + 0.05,
                  ];
                  return oval(c, 0.17 * u, 0.05 * u, 12, side * 0.5);
                });
              }),
              mix(HUE.kelp, HUE.leaf, 0.25),
              { key: "blades" },
            ),
          ]),
        ]
      : []),
    group({ key: "urchins" }, [
      facets(
        urchins.map(([at, u]) =>
          urchin(
            [across(at, 30, 83), SEA.bed - 0.02 - 0.17 * (at % 3)],
            0.17 * u,
            at,
          ),
        ),
        HUE.urchin,
        { key: "tests" },
      ),
    ]),
    ...(otters.length > 0
      ? [
          group(
            { key: "otters" },
            otters.map(([at, u]) =>
              beast(`otter${at}`, "otter", otterAt(at), 0.44 * u),
            ),
          ),
        ]
      : []),
    ...PLOTS.flatMap(({ key, said, unit, color }) => {
      const line = ADAK.map((a) => plotted(key, a.year, a[key]));
      const [hx, hy] = plotted(key, now.year, now[key]);
      const zero = plotted(key, 1987, 0);
      return [
        lines(
          [
            [
              [PLOT.x0, zero[1]],
              [PLOT.x1, zero[1]],
            ],
          ],
          0.025,
          { key: `${key}Base` },
        ),

        lines([line], 0.05, { key: `${key}Line`, stroke: color }),
        dots(
          line.map(([x, y]) => [x, y, 0.07] as const),
          color,
          { key: `${key}Surveys` },
        ),
        dots([[hx, hy, 0.13]], color, { key: `${key}Here` }),
        word(
          `${key}Said`,
          `${said}: ${countSaid(now[key])}`,
          [PLOT.x0, zero[1] + PLOT.tall + 0.24],
          0.28,
          "left",
        ),
        word(
          `${key}Unit`,
          unit,
          [PLOT.x1 + 0.6, zero[1] + PLOT.tall + 0.24],
          SMALL,
          "right",
        ),
      ];
    }),
    ...ADAK.map(({ year }) =>
      word(
        `y${year}`,
        `${year}`,
        [plotted("kelp", year, 0)[0], plotted("kelp", year, 0)[1] - 0.33],
        SMALL,
      ),
    ),
    note(
      "missingNote",
      "Drawn from US surveys: each otter for 1, each urchin for 5, each kelp for 2. The first otter count is from 1991.",
    ),
  ];
};

// ----- The whole ------------------------------------------------------------------------------------------

export interface FoodWebBuild {
  readonly shows: WebView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const drawing = ({ shows, step }: FoodWebBuild): Element[] => {
  switch (shows) {
    case "chain":
      return chain(step);
    case "web":
      return web(step);
    case "energy":
      return energy(step);
    case "soil":
      return soil(step);
    default:
      return missing(step);
  }
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "ground",
  "sun",
  "zebraIn",
  "lionIn",
  ...KINDS.map((k) => `${k}In`),
  ...SPRING.map((s) => `${s.key}In`),
  "zebra",
  "lion",
  "otters",
  "sea",
];
const INKED = [
  "ground",
  "disk",
  "canopy",
  "leaves",
  "seeds",
  "passedOn",
  "usedUp",
  "bed",
  "droppings",
  "tests",
];
export const drawFoodWeb = (b: FoodWebBuild): Element[] => [
  group(
    { key: "foodWeb", trueColor: true, scaleWidth: true },
    lined(
      [...drawing(b), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const WEB_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function webAnchors({ shows, step }: FoodWebBuild): Record<string, Vec> {
  switch (shows) {
    case "chain":
      return {
        sun: [-6.75, 2.1],
        grass: [CHAIN_X.grass, CHAIN_Y + 0.7],
        ...(step >= 0.4
          ? { zebra: [CHAIN_X.zebra - 0.3, CHAIN_Y + 1.35] as Vec }
          : {}),
        ...(step >= 1.4
          ? { lion: [CHAIN_X.lion - 0.5, CHAIN_Y + 1.4] as Vec }
          : {}),
      };
    case "web":
      return Object.fromEntries(
        KINDS.filter((k) => hereAt(k, step) >= 1).map((k) => {
          const { x, row } = SPOTS[k];
          return [k, [x, lerp(ROWS[row], topOf(k), 0.6)] as Vec];
        }),
      );
    case "energy":
      return Object.fromEntries(
        SPRING.flatMap(({ key, takes }, i) => {
          const half = (SIDE * Math.sqrt(takes)) / 2;
          return i === 0 || step >= i - 0.2
            ? [[key, [SQUARES[i]!.x + half, FLOOR + half] as Vec]]
            : [];
        }),
      );
    case "soil":
      return {
        dung: [-6.9, TURF + 0.09],
        deadGrass: [1.2, TURF + 0.14],
        ...(step >= 0.7
          ? {
              dungBeetle: [-6.35, -1.0] as Vec,
              termites: [-1.67, -1.02] as Vec,
              fungi: [1.15, TURF - 0.2] as Vec,
              bacteria: [3.1, -0.95] as Vec,
            }
          : {}),
      };
    default:
      return {
        ...(adakAt(step).kelp / EACH.kelp > 0.6
          ? { kelp: [across(0, 20, 81), 0] as Vec }
          : {}),
        urchins: [across(0, 30, 83), SEA.bed - 0.02],
        otters: add(otterAt(0), [0, 0.18]),
      };
  }
}

/** When each part that comes and goes is drawn. */
const VIEW = (v: WebView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  grass: VIEW("chain", ', the default, and with "web" and "soil"'),
  zebra: VIEW("chain", ', the default, from step 1, and with "web" and "soil"'),
  lion: VIEW("chain", ', the default, from step 2, and with "web" and "soil"'),
  sun: VIEW("chain", ', the default, and with "soil"'),
  grassToZebra: VIEW("chain", ', the default, from step 1, and with "web"'),
  zebraToLion: VIEW("chain", ', the default, from step 2, and with "web"'),
  rule: VIEW("chain", " at step 3"),
  bush: VIEW("web", " from step 1"),
  thornTree: VIEW("web", " from step 1"),
  giraffe: VIEW("web", " from step 1"),
  elephant: VIEW("web", " from step 1"),
  wildebeest: VIEW("web", " from step 2"),
  gazelle: VIEW("web", " from step 2"),
  cheetah: VIEW("web", " from step 3"),
  leopard: VIEW("web", " at step 4"),
  baboon: VIEW("web", " at step 4"),
  mouse: VIEW("web", " at step 4"),
  plants: VIEW("energy"),
  plantEaters: VIEW("energy", " from step 1"),
  hunters: VIEW("energy", " from step 2"),
  topHunters: VIEW("energy", " from step 3"),
  ten: VIEW("energy", " at step 4"),
  dung: VIEW("soil"),
  deadGrass: VIEW("soil"),
  dungBeetle: VIEW("soil", " from step 1"),
  termites: VIEW("soil", " from step 1"),
  fungi: VIEW("soil", " from step 1"),
  bacteria: VIEW("soil", " from step 1"),
  nutrients: VIEW("soil", " from step 2"),
  heat: VIEW("soil", " at step 3"),
  otters: VIEW("missing"),
  urchins: VIEW("missing"),
  kelp: VIEW("missing"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "chain" grass, a zebra and a lion, and which way an arrow points; "web" the same with their neighbors, link by link; "energy" how little is passed on at each step; "soil" the decomposers, and what goes back; "missing" sea otters, urchins and kelp as the otters go. */
  shows: z.enum(WEB_VIEWS).default("chain"),
  /** "chain": 0 the plant, 1 its eater, 2 the hunter, 3 the arrow. "web": 0 the chain, 1 giraffe and elephant, 2 the herds, 3 the cheetah, 4 the leopard and all 24 links. "energy": 0 plants, 1 plant-eaters, 2 hunters, 3 top hunters, 4 the rule of ten. "soil": 0 what is left, 1 who eats it, 2 back to the roots, 3 heat. "missing": 0 1987, 1 1997, 2 2000, 3 2008, 4 how sure. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): FoodWebBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const FoodWeb = component({
  describe:
    "Food chains and food webs: who eats whom on the Serengeti, link by link, why chains are short, what decomposers do, and what happened when sea otters went.",
  props,
  presets: "asset",
  render: (p: Props) => drawFoodWeb(buildOf(p)),
  anchors: (p: Props) => webAnchors(buildOf(p)),
  bounds: () => WEB_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawFoodWeb(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
