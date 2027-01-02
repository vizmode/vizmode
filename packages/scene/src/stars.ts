/**
 * The stars (notebooks/assets.md, "The stars"), in nine views, by "shows":
 *
 * - "shine": why a star shines: weight and pressure, hydrogen to helium,
 *   and what its mass decides (0 to 2);
 * - "color": color is heat, why, and how large stars get (0 to 2);
 * - "chart": real stars by heat and brightness, the crowds they make, and
 *   the Sun's life as a path across them (0 to 2);
 * - "sun": the Sun's life: getting brighter, a red giant, a white dwarf
 *   (0 to 2);
 * - "massive": a great star's end: its shells, the fall of its core, a
 *   supernova, and what is left (0 to 3);
 * - "atoms": where each element was made, and what people are made of
 *   (0 to 1);
 * - "hole": what a black hole is, the Sun swapped for one, and what isn't
 *   known (0 to 2);
 * - "seen": how black holes are found: a star's orbit, two pictures, and
 *   waves (0 to 2);
 * - "far": how old starlight is, and the stars an eye can see (0 to 2).
 *
 * "mass" makes the star of "shine", "age" the Sun of "chart" and "sun",
 * and "year" moves the star S2 in "seen" and Earth in "hole". Nothing
 * flashes: a supernova is a curve.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { ORIGINS, PLACES, type Origin } from "./star-atoms.ts";
import {
  SKY_TO,
  SUN_LIFE,
  SUPERNOVA,
  WAVE,
  nearStars,
  skyStars,
} from "./star-data.ts";
import { lightOf } from "./star-colors.ts";
import { SUN_HEAT, starOf, sunAt } from "./star-light.ts";
import { s2At, S2, S2_YEARS } from "./star-orbit.ts";
import { RAD } from "./sphere.ts";
import { drawnKeys } from "./unseen.ts";
import { world } from "./world-flat.ts";

export const STAR_VIEWS = [
  "shine",
  "color",
  "chart",
  "sun",
  "massive",
  "atoms",
  "hole",
  "seen",
  "far",
] as const;
export type StarView = (typeof STAR_VIEWS)[number];
export const LAST: Readonly<Record<StarView, number>> = {
  shine: 2,
  color: 2,
  chart: 2,
  sun: 2,
  massive: 3,
  atoms: 1,
  hole: 2,
  seen: 2,
  far: 2,
};

export const HUE = {
  night: "#1c2b45",
  dim: "#3a4668",
  pale: "#e8ecf4",
  faint: "#a3adc4",
  weight: "#6fa3dc",
  push: "#f0a04a",
  proton: "#e0735c",
  neutron: "#9aa3b5",
  path: "#f0a04a",
  mark: "#e0566a",
  hydrogen: "#e9c46a",
  helium: "#e0a458",
  carbon: "#c97f5a",
  neon: "#b0657a",
  oxygen: "#7d6bb0",
  silicon: "#5b82bd",
  iron: "#9aa0a8",
  hole: "#04060b",
  glow: "#f09a4a",
  bar: "#8f8577",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
const TAU = 2 * Math.PI;
/** On its own ground, the night, so its colors are exact in both themes: a white star stays white, and a hole black. */
const OWN = { held: false } as const;
type Align = "left" | "center" | "right";

// ----- What is known ----------------------------------------------------------------------------------

/** Kelvins in degrees Celsius, to two figures of what is known. */
export const celsius = (kelvins: number): string =>
  `${figures(Math.round((kelvins - 273) / 100) * 100)} °C`;
const figures = (v: number, places = 0): string =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
/** A number to so many figures. */
const near = (v: number, n: number): number => {
  if (v === 0) {
    return 0;
  }
  const p = libm.pow(10, n - 1 - Math.floor(libm.log10(Math.abs(v)) + 1e-9));
  return Math.round(v * p) / p;
};
/** A value beside the Sun's own, or that it is the same. */
const beside = (v: number, more: string, same: string): string =>
  Math.abs(v - 1) < 0.03 ? same : `${counted(v)} ${more}`;
const counted = (v: number, n = 2): string => {
  const w = near(v, n);
  return w.toLocaleString("en-US", { maximumSignificantDigits: n });
};
/** Millions of years, in words, to one figure. */
export const lastsSaid = (my: number): string => {
  const w = near(my, 1);
  return w >= 1e6
    ? `${figures(w / 1e6)} trillion years`
    : w >= 1000
      ? `${figures(w / 1000)} billion years`
      : `${figures(w)} million years`;
};

export interface Known {
  readonly said: string;
  /** Kelvins. */
  readonly heat: number;
  /** Across, where the Sun is 1. */
  readonly wide: number;
}
/** Stars people know, as measured (sources.ts has the paper for each). */
export const KNOWN = {
  proxima: { said: "Proxima Centauri", heat: 3050, wide: 0.141 },
  betelgeuse: { said: "Betelgeuse", heat: 3600, wide: 764 },
  arcturus: { said: "Arcturus", heat: 4286, wide: 25.4 },
  sun: { said: "the Sun", heat: SUN_HEAT, wide: 1 },
  sirius: { said: "Sirius", heat: 9845, wide: 1.7144 },
  rigel: { said: "Rigel", heat: 12_000, wide: 109 },
} as const satisfies Readonly<Record<string, Known>>;
type KnownName = keyof typeof KNOWN;
const KNOWN_NAMES = Object.keys(KNOWN) as KnownName[];
/** All a star's light, where the Sun's is 1. */
export const brightOf = ({ heat, wide }: Known): number => {
  const t = heat / SUN_HEAT;
  return wide * wide * t * t * t * t;
};

/** The stages of a star born with 15 Suns of matter: Woosley and Janka 2005, table 1. */
export const STAGES = [
  { key: "hydrogenShell", said: "hydrogen", takes: "11 million years" },
  { key: "heliumShell", said: "helium", takes: "2 million years" },
  { key: "carbonShell", said: "carbon", takes: "2,000 years" },
  { key: "neonShell", said: "neon", takes: "8 months" },
  { key: "oxygenShell", said: "oxygen", takes: "2.6 years" },
  { key: "siliconShell", said: "silicon", takes: "18 days" },
] as const;

/** Kilometers from the middle of a black hole of a mass, in Suns, to where nothing gets out. */
export const holeRadius = (suns: number): number => 2.9532 * suns;
/** How bright the star that blew up in 1987 had been, in magnitudes: Sanduleak -69 202. */
const BEFORE = 12.24;
/** Supernova 1987A on each day, in times as bright as the star had been. */
export const brightened = (): readonly Vec[] =>
  SUPERNOVA.map(([day, m]): Vec => [day, libm.pow(10, 0.4 * (BEFORE - m))]);

/** How far, in light-years, and what it is. */
export const FAR = [
  { key: "proximaFar", said: "Proxima Centauri", ly: 4.25, left: "2022" },
  { key: "siriusFar", said: "Sirius", ly: 8.6, left: "2018" },
  { key: "arcturusFar", said: "Arcturus", ly: 37, left: "1990" },
  { key: "betelgeuseFar", said: "Betelgeuse", ly: 550, left: "about 1480" },
  {
    key: "middleFar",
    said: "the middle of our galaxy",
    ly: 27_000,
    left: "27,000 years ago",
  },
  {
    key: "andromedaFar",
    said: "the Andromeda galaxy",
    ly: 2_500_000,
    left: "2.5 million years ago",
  },
] as const;

/** What a body is made of, in percent of its weight: Arizona State University. */
export const BODY = [
  { said: "oxygen", part: 65, from: "great" },
  { said: "carbon", part: 18.5, from: "small" },
  { said: "hydrogen", part: 9.5, from: "bang" },
  { said: "nitrogen", part: 3.2, from: "small" },
  { said: "calcium", part: 1.5, from: "great", too: "dwarf" },
  { said: "phosphorus", part: 1, from: "great" },
] as const satisfies readonly {
  said: string;
  part: number;
  from: Origin;
  too?: Origin;
}[];

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [string, string, string];
const SAID: Readonly<Record<StarView, readonly Said[]>> = {
  shine: [
    [
      "Why a star shines",
      "A star's own weight squeezes it, and squeezing makes the middle very hot.",
      "There hydrogen turns into helium and gives off light. The heat pushes back, and the two sides balance.",
    ],
    [
      "How hydrogen becomes helium",
      "Two at a time, in steps: this is the main way in the Sun. Of six hydrogens that go in, two come back out.",
      "The helium has 0.7% less mass than the four it took. That bit becomes the light.",
    ],
    [
      "A star's mass decides the rest",
      "More mass squeezes harder, so the star burns hotter, bluer and far brighter.",
      "It has more hydrogen, but goes through it much faster. So the largest stars live the shortest.",
    ],
  ],
  color: [
    [
      "Color is heat, and blue is the hotter",
      "Taps have it backward. The coolest stars are orange, hotter ones are white, and the hottest are blue.",
      "These are their colors from space, each drawn the same size. No star is yellow or green.",
    ],
    [
      "Why hotter means bluer",
      "Everything hot gives off every color. The hotter it is, the more of its light is at the blue end.",
      "The Sun gives off all of them nearly evenly, so from space it is white. Our air makes it look yellow.",
    ],
    [
      "How big stars get",
      "Each side is to one scale, and Arcturus is in both. The Sun is 109 Earths across.",
      "In the Sun's place, Betelgeuse would reach out past Mars. It was born with some 20 Suns of matter.",
    ],
  ],
  chart: [
    [
      "Every star has a place on one chart",
      "Each dot is a real star near us. Up is brighter, each line by 100 times, and left is hotter.",
      "Most are small, cool and dim. Of the four named, Rigel and Betelgeuse are much farther off than the rest.",
    ],
    [
      "Three crowds",
      "The long band is stars turning hydrogen to helium, as most of a star's life goes. Its mass sets its place.",
      "Above are giants, old and swollen. Below are white dwarfs, the cores of stars that have finished.",
    ],
    [
      "A star's life is a path across it",
      "The Sun has hardly moved in 4.6 billion years. Later it goes up to the giants, and then down to the dwarfs.",
      "Few dots are on the way up because stars pass through it fast.",
    ],
  ],
  sun: [
    [
      "The Sun is halfway through",
      "It has shone for 4.6 billion years, and has hydrogen for about 5 billion more.",
      "It slowly brightens, by a tenth in the next billion years. That will likely make Earth too warm for oceans.",
    ],
    [
      "A red giant, in about 7.6 billion years",
      "With its middle used up, the Sun swells to some 250 times its width. It takes in Mercury and Venus.",
      "One careful study has it take in Earth too, but it is close. All this is farther off than Earth is old.",
    ],
    [
      "Then a white dwarf",
      "The outer gas drifts away as a glowing shell. What's left is the core, about the size of Earth.",
      "It has half the Sun's mass, burns nothing, and cools for billions of years.",
    ],
  ],
  massive: [
    [
      "A great star makes shells",
      "A star born with over 8 Suns of matter goes on past helium. Each ash is the next fuel, and each is hotter.",
      "They go by faster and faster: here are the times for 15 Suns. It ends at iron, which gives no energy when it fuses.",
    ],
    [
      "The core falls in",
      "With nothing to hold it up, an iron core the size of Earth falls in at up to a quarter of the speed of light.",
      "In about a second it is a ball some 60 kilometers across, and then it shrinks to 20.",
    ],
    [
      "A supernova brightens over weeks",
      "The rest of the star is thrown out. This one, in 1987, was measured night by night, and seen with no telescope.",
      "It became 5,000 times as bright as the star had been, took 12 weeks to peak, and faded over years.",
    ],
    [
      "What is left",
      "It depends on how much matter the star was born with. The two on the right are to one scale.",
      "Where neutron stars end and black holes begin isn't settled: estimates run from 15 Suns to 30.",
    ],
  ],
  atoms: [
    [
      "Where atoms come from",
      "The Big Bang made hydrogen and helium. Nearly all the rest was made by stars, living, dying or colliding.",
      "Each box has the color of its main source. Two colors mean two that are about equal.",
    ],
    [
      "What people are made of",
      "By weight, two thirds of a person was made in great stars, and over a fifth in smaller ones, before the Sun.",
      "The hydrogen, nearly a tenth, is older than any star.",
    ],
  ],
  hole: [
    [
      "What a black hole is",
      "So much matter in so small a space that, close to it, nothing gets out, not even light.",
      "The black is not a surface. It is the line of no return. Far outside, its pull is like that of anything else.",
    ],
    [
      "A black hole doesn't suck things in",
      "Swap the Sun for a black hole of the same mass: the pull out here is the same, so every orbit stays.",
      "Earth would go around in the same 365 days. It would be dark and cold, but it wouldn't fall in.",
    ],
    [
      "What isn't known",
      "The equations for the outside work very well. Inside, they break down.",
      "These are open questions, and people are working on all of them.",
    ],
  ],
  seen: [
    [
      "A star that goes around nothing",
      "At the middle of our galaxy a star called S2 goes around a dark point every 16 years. This is its orbit.",
      "To swing it so, the point must have 4.3 million times the Sun's mass, all in less room than the orbit leaves.",
    ],
    [
      "Two pictures",
      "Radio telescopes around the Earth, working as one, made these in 2019 and 2022. Here they are drawn again.",
      "The ring is hot gas and bent light. The dark middle is the shadow. The colors stand for radio waves.",
    ],
    [
      "Waves from two that met",
      "In 2015 two black holes, of 36 and 29 Suns, circled faster and faster and became one of 62.",
      "The missing 3 Suns went out as waves in space itself. This is what came past Earth, in a fifth of a second.",
    ],
  ],
  far: [
    [
      "Starlight is old",
      "Light is the fastest thing there is, and it still takes years. So we see each star as it was when it left.",
      "Each step to the right is ten times as far. A light-year is how far light goes in a year.",
    ],
    [
      "The stars you can see, from a town",
      "The whole sky, in two halves. Town lights hide all but the brightest: here are the 174 of magnitude 3 or under.",
      "You only ever see half of the sky at a time.",
    ],
    [
      "The stars you can see, far from any light",
      "All 5,080 that an eye can make out, each where it is. So you have some 2,500 above you at a time.",
      "Our galaxy has at least 100 billion. Most stars, and nearly all small ones, are too dim to see.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = ({ shows, step }: StarBuild): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
const at = <T>(all: readonly T[], step: number): T =>
  all[Math.min(all.length - 1, Math.round(step))]!;
/** Words on the night. */
const lit = (
  key: string,
  s: string,
  where: Vec,
  size: number = SMALL,
  align: Align = "center",
  fill: string = HUE.pale,
): Element => text(s, { key, at: where, size, fill, align });
/** A piece of night sky to draw stars on, in both themes: their own colors are near white. */
const night = (
  key: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): Element => facets([box(x0, y0, x1, y1)], HUE.night, { key, ...OWN });
const disc = (key: string, c: Vec, r: number, fill: string): Element =>
  group({ key, at: [...c] }, [circle(r, { key: "face", fill, stroke: null })]);
/** A star: its own light, a little dimmer to its rim. */
const star = (key: string, c: Vec, r: number, kelvins: number): Element => {
  const light = lightOf(kelvins);
  return group({ key, at: [...c], ...OWN }, [
    circle(r, { key: "face", fill: light, stroke: null }),
  ]);
};
const log = (v: number): number => libm.log10(v);
/** A straight arrow, its head two short strokes. */
const arrow = (
  from: Vec,
  to: Vec,
  {
    key,
    stroke,
    width,
  }: {
    readonly key: string;
    readonly stroke: string;
    readonly width: number;
  },
): Element => {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [u, v] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const h = 3.1 * width;
  const barb = (side: 1 | -1): Vec => [
    to[0] - h * (u + 0.75 * side * v),
    to[1] - h * (v - 0.75 * side * u),
  ];
  return lines(
    [
      [from, to],
      [barb(1), to, barb(-1)],
    ],
    width,
    { key, stroke },
  );
};
const closed = (pts: readonly Vec[]): Vec[] => [...pts, pts[0]!];

// ----- Why a star shines ------------------------------------------------------------------------------

const balance = (): Element[] => {
  const c: Vec = [-3.55, -0.1];
  const out = (a: number, r: number): Vec => [
    c[0] + r * libm.cos(a),
    c[1] + r * libm.sin(a),
  ];
  const ways = Array.from({ length: 8 }, (_, i) => (i / 8) * TAU + 0.2);
  return [
    night("starNight", -7.45, -2.85, 0.35, 2.75),
    group({ key: "cutStar", at: [...c], ...OWN }, [
      circle(2.35, { key: "face", fill: lightOf(SUN_HEAT), stroke: null }),
      circle(2.2, { key: "outside", fill: "#f7cf8b", stroke: null }),
      circle(1.55, { key: "inside", fill: "#f4b565", stroke: null }),
      circle(0.58, { key: "core", fill: "#fff3d6", stroke: null }),
    ]),
    group(
      { key: "weight" },
      ways.map((a, i) =>
        arrow(out(a, 2.1), out(a, 1.45), {
          key: `in${i}`,
          stroke: "#2f6db0",
          width: 0.075,
        }),
      ),
    ),
    group(
      { key: "push" },
      ways.map((a, i) =>
        arrow(out(a + TAU / 16, 0.72), out(a + TAU / 16, 1.37), {
          key: `out${i}`,
          stroke: "#b5432f",
          width: 0.075,
        }),
      ),
    ),
    text("core", {
      align: "center",
      key: "coreSaid",
      at: [c[0], c[1] - 0.09],
      size: 0.27,
      fill: INK,
    }),
    lines(
      [
        [
          [0.95, 2.28],
          [1.55, 2.28],
        ],
      ],
      0.09,
      { key: "weightKey", stroke: "#4a86c8" },
    ),
    word(
      "weightSaid",
      "its own weight, pulling in",
      [1.75, 2.19],
      0.28,
      "left",
    ),
    lines(
      [
        [
          [0.95, 1.73],
          [1.55, 1.73],
        ],
      ],
      0.09,
      { key: "pushKey", stroke: "#c8553d" },
    ),
    word(
      "pushSaid",
      "hot gas and light, pushing out",
      [1.75, 1.64],
      0.28,
      "left",
    ),
    word(
      "heatOne",
      "In the Sun's core it is 15 million °C.",
      [0.95, 0.85],
      0.28,
      "left",
    ),
    word(
      "heatTwo",
      "Only there is it hot enough to fuse.",
      [0.95, 0.45],
      0.28,
      "left",
    ),
    word(
      "keepOne",
      "It keeps itself steady. If the core cooled,",
      [0.95, -0.3],
      0.28,
      "left",
    ),
    word(
      "keepTwo",
      "the weight would win and squeeze it, and",
      [0.95, -0.7],
      0.28,
      "left",
    ),
    word(
      "keepThree",
      "squeezing would heat it up again.",
      [0.95, -1.1],
      0.28,
      "left",
    ),
    word(
      "useOne",
      "Every second the Sun turns 600 million",
      [0.95, -1.85],
      0.28,
      "left",
    ),
    word(
      "useTwo",
      "tons of hydrogen to helium, and 4 million",
      [0.95, -2.25],
      0.28,
      "left",
    ),
    word("useThree", "tons of that become light.", [0.95, -2.65], 0.28, "left"),
  ];
};
/** Protons and neutrons stuck together. */
const nucleus = (
  key: string,
  c: Vec,
  protons: number,
  neutrons: number,
): Element => {
  const r = 0.2;
  const n = protons + neutrons;
  const spots: readonly Vec[] =
    n === 1
      ? [[0, 0]]
      : n === 2
        ? [
            [-0.17, 0],
            [0.17, 0],
          ]
        : n === 3
          ? [
              [-0.18, -0.11],
              [0.18, -0.11],
              [0, 0.2],
            ]
          : [
              [-0.19, 0.19],
              [0.19, -0.19],
              [0.19, 0.19],
              [-0.19, -0.19],
            ];
  const of = (from: number, to: number) =>
    spots.slice(from, to).map(([x, y]) => [c[0] + x, c[1] + y, r] as const);
  return group({ key }, [
    dots(of(0, protons), HUE.proton, { key: "protons" }),
    ...(neutrons > 0
      ? [dots(of(protons, n), HUE.neutron, { key: "neutrons" })]
      : []),
  ]);
};
const fusing = (): Element[] => {
  const X = [-6.6, -3.9, -0.9, 2.3] as const;
  const row = (y: number, k: string): Element[] => [
    nucleus(`${k}One`, [X[0], y + 0.34], 1, 0),
    nucleus(`${k}Two`, [X[0], y - 0.34], 1, 0),
    nucleus(`${k}Heavy`, [X[1], y + 0.34], 1, 1),
    nucleus(`${k}Three`, [X[1], y - 0.34], 1, 0),
    nucleus(`${k}Light`, [X[2], y], 2, 1),
    arrow([X[0] + 0.45, y + 0.34], [X[1] - 0.6, y + 0.34], {
      key: `${k}First`,
      stroke: AXIS,
      width: 0.045,
    }),
    arrow([X[1] + 0.6, y], [X[2] - 0.6, y], {
      key: `${k}Second`,
      stroke: AXIS,
      width: 0.045,
    }),
  ];
  return [
    group({ key: "chainAbove" }, row(1.25, "up")),
    group({ key: "chainBelow" }, row(-1.25, "down")),
    arrow([X[2] + 0.5, 1.1], [X[3] - 0.55, 0.28], {
      key: "joinUp",
      stroke: AXIS,
      width: 0.045,
    }),
    arrow([X[2] + 0.5, -1.1], [X[3] - 0.55, -0.28], {
      key: "joinDown",
      stroke: AXIS,
      width: 0.045,
    }),
    nucleus("heliumMade", [X[3], 0], 2, 2),
    nucleus("backUp", [X[3], 1.5], 1, 0),
    nucleus("backDown", [X[3], -1.5], 1, 0),
    word("heliumSaid", "helium", [X[3] + 0.6, -0.1], 0.3, "left"),
    word(
      "backSaid",
      "back out, to be used again",
      [X[3] + 0.45, 1.41],
      SMALL,
      "left",
    ),
    word(
      "backToo",
      "back out, to be used again",
      [X[3] + 0.45, -1.59],
      SMALL,
      "left",
    ),
    word("stageOne", "two hydrogens meet", [-5.3, 2.3], SMALL),
    word("stageTwo", "a third joins", [-2.4, 2.3], SMALL),
    word("stageThree", "two of those meet", [0.9, 2.3], SMALL),
    dots([[-6.9, -2.52, 0.13]], HUE.proton, { key: "protonKey" }),
    word(
      "protonSaid",
      "proton: a hydrogen's middle",
      [-6.65, -2.61],
      SMALL,
      "left",
    ),
    dots([[-2.75, -2.52, 0.13]], HUE.neutron, { key: "neutronKey" }),
    word(
      "neutronSaid",
      "neutron: a proton that changed on the way",
      [-2.5, -2.61],
      SMALL,
      "left",
    ),
  ];
};
/** The chart of how long a star lasts by its mass: steps of ten. */
const LIFE = { x0: 1.65, x1: 7.05, y0: -2.22, y1: -0.1 } as const;
const onLife = (mass: number, my: number): Vec => [
  lerp(LIFE.x0, LIFE.x1, (log(mass) - log(0.2)) / (log(30) - log(0.2))),
  lerp(LIFE.y0, LIFE.y1, (log(my) - 0.6) / (6.1 - 0.6)),
];
/** Scene units to the Sun's radius, in the picture of one star by its mass. */
export const STAR_SCALE = 0.235;
const byMass = ({ mass }: StarBuild): Element[] => {
  const s = starOf(mass);
  const rows: readonly (readonly [string, string])[] = [
    ["Mass", mass === 1 ? "1 Sun" : `${counted(mass)} Suns`],
    ["Surface", `about ${celsius(s.heat)}`],
    ["Across", beside(s.wide, "times the Sun", "as wide as the Sun")],
    ["Light", beside(s.bright, "times the Sun's", "as much as the Sun")],
    ["Lasts", `about ${lastsSaid(s.lasts)}`],
  ];
  const c: Vec = [-2.65, -0.1];
  return [
    night("starNight", -7.45, -2.85, 0.35, 2.75),
    star("massStar", c, STAR_SCALE * s.wide, s.heat),
    star("sunBeside", [-6.5, -0.1], STAR_SCALE, SUN_HEAT),
    lit("besideSaid", "the Sun", [-6.5, -0.75], 0.27),
    lit(
      "massSaid",
      mass === 1 ? "1 Sun" : `${counted(mass)} Suns`,
      [-2.65, -2.65],
      0.27,
    ),
    ...rows.flatMap(([k, v], i) => [
      word(`row${i}`, k, [0.95, 2.35 - 0.45 * i], 0.28, "left"),
      word(`value${i}`, v, [2.45, 2.35 - 0.45 * i], 0.28, "left"),
    ]),
    lines(
      [
        ...[10, 1000, 1e5].map((v): Vec[] => [
          [LIFE.x0, onLife(1, v)[1]],
          [LIFE.x1, onLife(1, v)[1]],
        ]),
      ],
      0.014,
      { key: "lifeGrid", opacity: 0.5 },
    ),
    strokes(
      [
        Array.from({ length: 40 }, (_, i): Vec => {
          const m = 0.2 * libm.pow(150, i / 39);
          return onLife(m, starOf(m).lasts);
        }),
      ],
      HUE.path,
      0.06,
      { key: "lifeLine" },
    ),
    dots([[...onLife(mass, s.lasts), 0.11]], HUE.mark, { key: "lifeHere" }),
    ...(
      [
        [10, "10 million"],
        [1000, "1 billion"],
        [1e5, "100 billion"],
      ] as const
    ).map(([v, t]) =>
      word(
        `life${v}`,
        t,
        [LIFE.x0 - 0.1, onLife(1, v)[1] - 0.09],
        0.24,
        "right",
      ),
    ),
    ...[0.2, 1, 5, 30].map((m) =>
      word(`mass${m}`, String(m), [onLife(m, 10)[0], LIFE.y0 - 0.25], 0.24),
    ),
    word(
      "lifeSaid",
      "years it lasts, by its mass in Suns",
      [4.35, LIFE.y0 - 0.6],
      0.24,
    ),
  ];
};
const shine = (b: StarBuild): Element[] => [
  ...shown("balance", only(b.step, 0, 2), balance),
  ...shown("fusing", only(b.step, 1, 2), fusing),
  ...shown("byMass", only(b.step, 2, 2), () => byMass(b)),
  note(
    "shineNote",
    at(
      [
        "NASA on the Sun. The layers' colors are a sketch: inside, a star has no colors to see.",
        "The proton-proton chain, as Adelberger and others 2011 give it. Small particles that fly off aren't drawn.",
        "Measured stars, by Eker and others 2018. How long they last is by Hurley and others 2000: models differ by a quarter.",
      ],
      b.step,
    ),
  ),
];

// ----- Color ------------------------------------------------------------------------------------------

const HEAT_X = { x0: -7.0, x1: 7.0 } as const;
/** Where a surface's heat is along the strip: cool at the left. */
const alongHeat = (kelvins: number): number =>
  lerp(
    HEAT_X.x0,
    HEAT_X.x1,
    (log(kelvins) - log(2800)) / (log(21_000) - log(2800)),
  );
const byHeat = (): Element[] => {
  const y = 1.0;
  const marks = [3273, 4273, 6273, 10_273, 15_273];
  return [
    night("starNight", -7.45, -2.75, 7.45, 2.75),
    facets([box(HEAT_X.x0, -1.35, HEAT_X.x1, -0.85)], "#ffffff", {
      key: "heatStrip",
      ...OWN,
      fill: linear(
        [HEAT_X.x0, 0],
        [HEAT_X.x1, 0],
        Array.from({ length: 25 }, (_, i): [number, string] => [
          i / 24,
          lightOf(2800 * libm.pow(21_000 / 2800, i / 24)),
        ]),
      ),
    }),
    ...KNOWN_NAMES.map((n) =>
      star(n, [alongHeat(KNOWN[n].heat), y], 0.5, KNOWN[n].heat),
    ),
    lines(
      KNOWN_NAMES.map((n): Vec[] => [
        [alongHeat(KNOWN[n].heat), y - 0.62],
        [alongHeat(KNOWN[n].heat), -0.78],
      ]),
      0.02,
      { key: "leaders", stroke: HUE.faint },
    ),
    ...KNOWN_NAMES.flatMap((n, i) => {
      const x = alongHeat(KNOWN[n].heat);
      const up = i % 2 === 1;
      return [
        lit(
          `${n}Said`,
          i === 0 ? "Proxima" : KNOWN[n].said,
          [x, y + (up ? 1.2 : 0.95) - (up ? 0 : 0.27)],
          0.28,
        ),
      ];
    }),
    ...marks.map((k) =>
      lit(`heat${k}`, celsius(k), [alongHeat(k), -1.75], SMALL),
    ),
    lit("coolSaid", "cooler", [HEAT_X.x0, -2.35], 0.3, "left"),
    lit("hotSaid", "hotter", [HEAT_X.x1, -2.35], 0.3, "right"),
  ];
};
/** Light of a color, in nanometers, from something of a heat: Planck's law, in no unit. */
export const glows = (nm: number, kelvins: number): number =>
  libm.pow(500 / nm, 5) / (libm.exp(1.43878e7 / (nm * kelvins)) - 1);
const RAINBOW: readonly (readonly [number, string])[] = [
  [400, "#6a3fb0"],
  [440, "#3f55d6"],
  [480, "#2f9ad0"],
  [510, "#35b06a"],
  [550, "#8cc63f"],
  [580, "#f0d23c"],
  [610, "#f09a35"],
  [650, "#dd4a36"],
  [700, "#a5302c"],
];
const why = (): Element[] => {
  const W = 4.3;
  const x0 = [-7.15, -2.15, 2.85];
  const names = ["betelgeuse", "sun", "sirius"] as const;
  const [lo, hi] = [-1.6, 1.35];
  return [
    night("starNight", -7.45, -2.75, 7.45, 2.75),
    ...names.map((n, i) => {
      const x = (nm: number): number =>
        lerp(x0[i]!, x0[i]! + W, (nm - 400) / 300);
      const k = KNOWN[n].heat;
      const top = Math.max(
        ...Array.from({ length: 31 }, (_, j) => glows(400 + 10 * j, k)),
      );
      const curve = Array.from({ length: 31 }, (_, j): Vec => {
        const nm = 400 + 10 * j;
        return [x(nm), lerp(lo, hi, glows(nm, k) / top)];
      });
      return group({ key: `${n}Light` }, [
        facets([[[x(400), lo], ...curve, [x(700), lo]]], "#ffffff", {
          key: "rainbow",
          fill: linear(
            [x(400), 0],
            [x(700), 0],
            RAINBOW.map(([nm, c]): [number, string] => [(nm - 400) / 300, c]),
          ),
        }),
        strokes([curve], HUE.pale, 0.05, { key: "curve" }),
        circle(0.3, {
          key: "face",
          ...OWN,
          at: [x0[i]! + 0.35, 2.15],
          fill: lightOf(k),
          stroke: null,
        }),
        lit(
          "said",
          `${n === "sun" ? "the Sun" : KNOWN[n].said}, ${celsius(k)}`,
          [x0[i]! + 0.8, 2.05],
          0.28,
          "left",
        ),
        lit("blueEnd", "blue", [x(400), lo - 0.35], SMALL, "left"),
        lit("redEnd", "red", [x(700), lo - 0.35], SMALL, "right"),
      ]);
    }),
    lit(
      "adds",
      "The light of all the colors, added up, is the color of the disc.",
      [0, -2.45],
      0.28,
    ),
  ];
};
/** Scene units to the Sun's radius, on the left and on the right of "How big stars get". */
export const SIZE_LEFT = 2.15 / KNOWN.arcturus.wide;
export const SIZE_RIGHT = 2.45 / KNOWN.betelgeuse.wide;
const howBig = (): Element[] => {
  const left = (n: KnownName, c: Vec): Element =>
    star(n, c, SIZE_LEFT * KNOWN[n].wide, KNOWN[n].heat);
  const right = (key: string, n: KnownName, c: Vec): Element =>
    star(key, c, SIZE_RIGHT * KNOWN[n].wide, KNOWN[n].heat);
  return [
    night("leftNight", -7.45, -2.85, -0.1, 2.75),
    night("rightNight", 0.1, -2.85, 7.45, 2.75),
    left("arcturus", [-4.9, 0.1]),
    left("sirius", [-1.55, 1.3]),
    left("sun", [-1.55, 0.1]),
    left("proxima", [-1.55, -1.1]),
    lit("arcturusSaid", "Arcturus: 25 Suns", [-4.9, -2.65], 0.27),
    lit("siriusSaid", "Sirius", [-1.55, 0.85], SMALL),
    lit("sunSaid", "the Sun", [-1.55, -0.35], SMALL),
    lit("proximaSaid", "Proxima", [-1.55, -1.5], SMALL),
    right("betelgeuse", "betelgeuse", [2.85, 0.15]),
    right("rigel", "rigel", [6.3, 0.95]),
    right("arcturusAgain", "arcturus", [6.3, -0.85]),
    lit("betelgeuseSaid", "Betelgeuse: 760 Suns", [2.85, -2.75], 0.27),
    lit("rigelSaid", "Rigel: 110", [6.3, 0.25], SMALL),
    lit("againSaid", "Arcturus: 25", [6.3, -1.3], SMALL),
  ];
};
const color = ({ step }: StarBuild): Element[] => [
  ...shown("byHeat", only(step, 0, 2), byHeat),
  ...shown("whyBlue", only(step, 1, 2), why),
  ...shown("howBig", only(step, 2, 2), howBig),
  note(
    "colorNote",
    at(
      [
        "Colors worked out from model starlight and the eye's response, by Harre and Heller 2021. Each star's heat is measured.",
        "Planck's law, worked out for each heat. The height of each is its own: Sirius gives off far more of every color.",
        "Joyce and others 2020; Przybilla and others 2006; Ramírez and Allende Prieto 2011. Betelgeuse's width is uncertain by a tenth.",
      ],
      step,
    ),
  ),
];

// ----- The chart --------------------------------------------------------------------------------------

const CHART = { x0: -7.45, x1: 2.55, y0: -2.5, y1: 2.75 } as const;
const PLOT = { x0: -5.95, x1: 2.3, y0: -2.3, y1: 2.55 } as const;
/** Where a star is on the chart, by its heat in kelvins and its light in Suns. */
export const onChart = (kelvins: number, bright: number): Vec => [
  lerp(PLOT.x0, PLOT.x1, (4.72 - log(kelvins)) / (4.72 - 3.36)),
  lerp(PLOT.y0, PLOT.y1, (log(bright) + 4.8) / (6.1 + 4.8)),
];
const HEATS = [2000, 3600, 4600, 5600, 6700, 8500, 1e6] as const;
let crowd:
  | readonly (readonly (readonly [number, number, number])[])[]
  | undefined;
/** The near stars as dots, in groups of like heat, placed the first time they are drawn. */
const crowds = (): readonly (readonly (readonly [
  number,
  number,
  number,
])[])[] =>
  (crowd ??= HEATS.slice(1).map((to, i) =>
    nearStars()
      .map(([t, l]) => [libm.pow(10, t), libm.pow(10, l)] as const)
      .filter(([t]) => t >= HEATS[i]! && t < to)
      .map(([t, l]) => [...onChart(t, l), 0.026] as const),
  ));
const CROWD_HEAT = [3200, 4100, 5100, 6100, 7500, 11_000] as const;
const chart = ({ step, age }: StarBuild): Element[] => {
  const life = ramp(step, 1.45, 1.9);
  const now = sunAt(age ?? 4.58);
  const fields = ramp(step, 0.7, 0.95) * (1 - ramp(step, 1.25, 1.45));
  const places: readonly (readonly [KnownName, Vec, Align])[] = [
    ["rigel", [0.18, -0.08], "left"],
    ["betelgeuse", [0, 0.17], "center"],
    ["arcturus", [0.05, 0.16], "center"],
    ["sirius", [-0.16, 0.02], "right"],
  ];
  // Past 50,000 degrees it runs off the left side, and comes back in lower.
  const off = SUN_LIFE.findIndex(([a, , t]) => a > 12.3 && t > 48_000);
  const way = (from: number, to?: number): Vec[] =>
    SUN_LIFE.slice(from, to).map(([, l, t]) => onChart(t, l));
  const back = way(off + 1);
  const paths = [
    [...way(0, off), [PLOT.x0, way(off - 1, off)[0]![1]] as Vec],
    [[PLOT.x0, back[0]![1]] as Vec, ...back],
  ];
  return [
    night("chartNight", CHART.x0, CHART.y0, CHART.x1, CHART.y1),
    lines(
      [-4, -2, 0, 2, 4, 6].map((e): Vec[] => [
        [PLOT.x0, onChart(6000, libm.pow(10, e))[1]],
        [PLOT.x1, onChart(6000, libm.pow(10, e))[1]],
      ]),
      0.012,
      { key: "grid", stroke: HUE.dim },
    ),
    ...(
      [
        [-4, "1/10,000"],
        [-2, "1/100"],
        [0, "the Sun"],
        [2, "100 Suns"],
        [4, "10,000"],
        [6, "1 million"],
      ] as const
    ).map(([e, s]) =>
      lit(
        `bright${e}`,
        s,
        [PLOT.x0 - 0.1, onChart(6000, libm.pow(10, e))[1] - 0.09],
        0.24,
        "right",
        HUE.faint,
      ),
    ),
    group(
      { key: "nearStars", opacity: lerp(1, 0.55, life), ...OWN },
      crowds().map((at_, i) =>
        dots(at_, lightOf(CROWD_HEAT[i]!), { key: `crowd${i}` }),
      ),
    ),
    ...[3273, 5273, 10_273, 30_273].map((k) =>
      word(`heat${k}`, celsius(k), [onChart(k, 1)[0], CHART.y0 - 0.33], SMALL),
    ),
    ...shown("brightNames", 1 - ramp(step, 0.4, 0.7), () => [
      dots(
        places.map(
          ([n]) =>
            [...onChart(KNOWN[n].heat, brightOf(KNOWN[n])), 0.07] as const,
        ),
        HUE.path,
        { key: "brightOnes" },
      ),
      ...places.map(([n, [dx, dy], align]) => {
        const p = onChart(KNOWN[n].heat, brightOf(KNOWN[n]));
        return lit(
          `${n}Name`,
          KNOWN[n].said,
          [p[0] + dx, p[1] + dy],
          0.24,
          align,
          HUE.path,
        );
      }),
    ]),
    ...shown("fields", fields, () => [
      lit("giantsSaid", "giants", [0.3, 1.2], 0.3),
      lit("bandSaid", "main sequence", [-1.9, -0.45], 0.3),
      lit("dwarfsSaid", "white dwarfs", [-3.0, -1.95], 0.3),
    ]),
    ...shown("lifePath", life, () => [
      lines(paths, 0.05, { key: "sunPath", stroke: HUE.path }),
    ]),
    hoops([[...onChart(now.heat, now.bright), 0.12]], HUE.mark, 0.05, {
      key: "sunHere",
    }),
    ...shown("chartRead", only(step, 0, 2), () => [
      word("readOne", "The ring is the Sun.", [2.95, 2.25], 0.28, "left"),
      word(
        "readTwo",
        "Of 2,437 stars here, 8 in 10",
        [2.95, 1.45],
        0.28,
        "left",
      ),
      word("readThree", "are cooler than the Sun.", [2.95, 1.05], 0.28, "left"),
      word("readFour", "Giants look common in the", [2.95, 0.25], 0.28, "left"),
      word(
        "readFive",
        "sky only because they can",
        [2.95, -0.15],
        0.28,
        "left",
      ),
      word("readSix", "be seen from so far away.", [2.95, -0.55], 0.28, "left"),
      word(
        "readSeven",
        "Drawn first by Hertzsprung",
        [2.95, -1.35],
        0.28,
        "left",
      ),
      word("readEight", "and by Russell, over a", [2.95, -1.75], 0.28, "left"),
      word("readNine", "hundred years ago.", [2.95, -2.15], 0.28, "left"),
    ]),
    ...shown("chartCrowds", only(step, 1, 2), () => [
      word("massOne", "Along the band, from the", [2.95, 2.25], 0.28, "left"),
      word(
        "massTwo",
        "lower right to the upper left:",
        [2.95, 1.85],
        0.28,
        "left",
      ),
      ...([0.2, 0.5, 1, 2, 5, 15] as const).flatMap((m, i) => {
        const s = starOf(m);
        return [
          disc(`band${i}`, [3.15, 1.3 - 0.5 * i], 0.14, lightOf(s.heat)),
          word(
            `bandMass${i}`,
            m === 1 ? "1 Sun" : `${m} Suns`,
            [3.5, 1.21 - 0.5 * i],
            0.28,
            "left",
          ),
          word(
            `bandLight${i}`,
            `${counted(s.bright, 1)}×`,
            [6.3, 1.21 - 0.5 * i],
            0.28,
            "right",
          ),
        ];
      }),
      word(
        "massThree",
        "of matter, and how much light",
        [2.95, -1.85],
        0.28,
        "left",
      ),
    ]),
    ...shown("chartLife", only(step, 2, 2), () => [
      word(
        "ageOne",
        `At ${figures(age ?? 4.58, 2)} billion years`,
        [2.95, 2.25],
        0.3,
        "left",
      ),
      word(
        "ageTwo",
        beside(now.bright, "times today's light", "as bright as today"),
        [2.95, 1.7],
        0.28,
        "left",
      ),
      word(
        "ageThree",
        beside(now.wide, "times as wide", "as wide as today"),
        [2.95, 1.3],
        0.28,
        "left",
      ),
      word(
        "ageFour",
        `about ${celsius(now.heat)} outside`,
        [2.95, 0.9],
        0.28,
        "left",
      ),
      word(
        "waysOne",
        "10 billion years on the band,",
        [2.95, 0.05],
        0.28,
        "left",
      ),
      word("waysTwo", "2 billion going up,", [2.95, -0.35], 0.28, "left"),
      word(
        "waysThree",
        "0.1 billion as a giant again,",
        [2.95, -0.75],
        0.28,
        "left",
      ),
      word(
        "waysFour",
        "then down, off the left side",
        [2.95, -1.15],
        0.28,
        "left",
      ),
      word(
        "waysFive",
        "and back, as it sheds its gas.",
        [2.95, -1.55],
        0.28,
        "left",
      ),
    ]),
    note(
      "chartNote",
      step > 1.5
        ? "Ages by Schröder and Smith 2008, and the way between by Hurley and others 2000. Stars: Gliese and Jahreiss 1991."
        : "Gliese and Jahreiss 1991: stars within 82 light-years whose color and distance are known. Heat and light worked out.",
    ),
  ];
};

// ----- The Sun's life ---------------------------------------------------------------------------------

const TIME = { x0: 0.75, x1: 7.2, y0: -2.2, y1: 1.35 } as const;
const onTime = (age: number, bright: number): Vec => [
  lerp(TIME.x0, TIME.x1, age / 13),
  lerp(TIME.y0, TIME.y1, (log(bright) + 0.3) / (3.7 + 0.3)),
];
/** The age the Sun has in each step, when none is given. */
const SUN_AGES = [4.58, 12.17, 12.42] as const;
/** Scene units to the Sun's radius today: in the first step, and beside the orbits. */
export const SUN_SCALE = 1.35;
export const ORBIT_SCALE = 1.98 / 215;
const lightThrough = (age: number): Element[] => {
  const s = sunAt(age);
  const line = SUN_LIFE.filter(([a]) => a <= 12.3 + 1e-9).map(([a, l]) =>
    onTime(a, l),
  );
  return [
    lines(
      [
        [
          [TIME.x0, TIME.y0],
          [TIME.x1, TIME.y0],
        ],
        ...[1, 10, 100, 1000].map((v): Vec[] => [
          [TIME.x0, onTime(0, v)[1]],
          [TIME.x1, onTime(0, v)[1]],
        ]),
      ],
      0.014,
      { key: "timeGrid", opacity: 0.5 },
    ),
    lines([line], 0.06, { key: "lightLine", stroke: HUE.path }),
    dots([[...onTime(age, clamp(s.bright, 0.5, 5000)), 0.12]], HUE.mark, {
      key: "ageHere",
    }),
    ...[1, 10, 100, 1000].map((v) =>
      word(
        `times${v}`,
        `${figures(v)}×`,
        [TIME.x0 + 0.05, onTime(0, v)[1] + 0.08],
        SMALL,
        "left",
      ),
    ),
    ...[0, 5, 10].map((v) =>
      word(`age${v}`, String(v), [onTime(v, 1)[0], TIME.y0 - 0.33], SMALL),
    ),
    word(
      "timeSaid",
      "the Sun's age, in billions of years",
      [4.0, TIME.y0 - 0.7],
      SMALL,
    ),
    word(
      "lightSaid",
      `At ${figures(age, 2)} billion years, ${beside(s.bright, "times today's light", "today's light")},`,
      [0.75, 2.25],
      0.28,
      "left",
    ),
    word(
      "wideSaid",
      `${beside(s.wide, "times today's width", "today's width")}, and about ${celsius(s.heat)}`,
      [0.75, 1.85],
      0.28,
      "left",
    ),
  ];
};
const sun = ({ step, age }: StarBuild): Element[] => {
  const c: Vec = [-3.6, -0.1];
  const agesAt = (k: 0 | 1 | 2): number => age ?? SUN_AGES[k];
  return [
    night("starNight", -7.45, -2.85, 0.25, 2.75),
    ...shown("sunToday", only(step, 0, 2), () => {
      const s = sunAt(Math.min(10, agesAt(0)));
      return [
        star("sunNow", c, SUN_SCALE * s.wide, s.heat),
        hoops([[...c, SUN_SCALE]], "#c8553d", 0.035, { key: "todayRing" }),
        lit("ringSaid", "the ring is its size today", [c[0], -2.65], 0.27),
        ...lightThrough(agesAt(0)),
      ];
    }),
    ...shown("sunGiant", only(step, 1, 2), () => {
      const s = sunAt(agesAt(1));
      const r = Math.max(0.02, ORBIT_SCALE * s.wide);
      const o: Vec = [c[0], 0.22];
      return [
        star("giant", o, r, s.heat),
        ...(
          [
            ["mercuryPath", "Mercury", 0.387],
            ["venusPath", "Venus", 0.723],
            ["earthPath", "Earth", 1],
          ] as const
        ).flatMap(([key, said, au]) => {
          const out = 215 * au * ORBIT_SCALE;
          const ink = s.wide > 215 * au ? "#7a4a28" : HUE.faint;
          return [
            hoops([[...o, out]], ink, 0.03, { key }),
            // A name waits while the giant's rim passes it.
            ...shown(
              `${key}Name`,
              ramp(Math.max(out - 0.5 - r, r - out + 0.12), 0, 0.08),
              () => [
                lit(
                  "said",
                  said,
                  [o[0], o[1] + out - (au < 0.5 ? 0.43 : 0.3)],
                  SMALL,
                  "center",
                  ink,
                ),
              ],
            ),
          ];
        }),
        lit(
          "orbitsSaid",
          "the orbits are as they are today",
          [c[0], -2.65],
          SMALL,
        ),
        ...lightThrough(agesAt(1)),
      ];
    }),
    ...shown("sunDwarf", only(step, 2, 2), () => [
      circle(2.55, {
        key: "shell",
        at: [...c],
        ...OWN,
        fill: radial([0, 0], 2.55, [
          [0, HUE.night],
          [0.55, "#22406a"],
          [0.8, "#3f7f8f"],
          [0.93, "#8a5a6a"],
          [1, HUE.night],
        ]),
        stroke: null,
      }),
      star("whiteDwarf", [c[0], c[1] + 0.25], 0.62, 14_000),
      world({
        key: "earthBeside",
        name: "earth",
        at: [c[0] + 1.55, c[1] + 0.25],
        r: 0.43,
      }),
      lit("dwarfSaid", "white dwarf", [c[0], c[1] - 0.72], SMALL),
      lit("earthSaid", "Earth", [c[0] + 1.55, c[1] - 0.55], SMALL),
      word("endOne", "These two are to one scale.", [0.75, 2.25], 0.28, "left"),
      word(
        "endTwo",
        "The shell grows light-years across, and is",
        [0.75, 1.5],
        0.28,
        "left",
      ),
      word(
        "endThree",
        "seen for only some 20,000 years.",
        [0.75, 1.1],
        0.28,
        "left",
      ),
      word(
        "endFour",
        "A white dwarf is held up by its electrons,",
        [0.75, 0.35],
        0.28,
        "left",
      ),
      word(
        "endFive",
        "which can be squeezed only so close.",
        [0.75, -0.05],
        0.28,
        "left",
      ),
      word(
        "endSix",
        "A spoonful would weigh about a ton.",
        [0.75, -0.45],
        0.28,
        "left",
      ),
      word(
        "endSeven",
        "The Sun can't explode as a supernova.",
        [0.75, -1.2],
        0.28,
        "left",
      ),
      word(
        "endEight",
        "It has far too little mass for that.",
        [0.75, -1.6],
        0.28,
        "left",
      ),
    ]),
    note(
      "sunNote",
      at(
        [
          "Worked out by Schröder and Smith 2008. The dates are good to some hundreds of millions of years.",
          "Schröder and Smith 2008; the way up by Hurley and others 2000. Sizes and orbits to one scale.",
          "NASA on white dwarfs; Schröder and Smith 2008; Jacob and others 2013 on the shell, which is a sketch, not to scale.",
        ],
        step,
      ),
    ),
  ];
};

// ----- A great star's end -----------------------------------------------------------------------------

const SHELL_HUES = [
  HUE.hydrogen,
  HUE.helium,
  HUE.carbon,
  HUE.neon,
  HUE.oxygen,
  HUE.silicon,
] as const;
const onion = (): Element[] => {
  const c: Vec = [-3.6, -0.1];
  const r = [2.6, 2.15, 1.72, 1.34, 1.0, 0.68];
  return [
    night("starNight", -7.45, -2.85, 0.25, 2.75),
    group({ key: "onion", at: [...c] }, [
      ...STAGES.map((s, i) =>
        circle(r[i]!, { key: s.key, fill: SHELL_HUES[i]!, stroke: null }),
      ),
      circle(0.4, { key: "ironCore", fill: HUE.iron, stroke: null }),
    ]),
    text("iron", {
      align: "center",
      key: "ironSaid",
      at: [c[0], c[1] - 0.08],
      size: 0.24,
      fill: INK,
    }),
    word("fuelHead", "what it fuses", [1.35, 2.2], 0.28, "left"),
    word("takesHead", "and for how long", [4.2, 2.2], 0.28, "left"),
    ...STAGES.flatMap((s, i) => [
      dots([[1.0, 1.68 - 0.55 * i, 0.15]], SHELL_HUES[i]!, { key: `chip${i}` }),
      word(`fuel${i}`, s.said, [1.35, 1.58 - 0.55 * i], 0.28, "left"),
      word(`takes${i}`, s.takes, [4.2, 1.58 - 0.55 * i], 0.28, "left"),
    ]),
    dots([[1.0, 1.68 - 3.3, 0.15]], HUE.iron, { key: "chipIron" }),
    word("fuelIron", "iron", [1.35, 1.58 - 3.3], 0.28, "left"),
    word("takesIron", "nothing: the end", [4.2, 1.58 - 3.3], 0.28, "left"),
    word(
      "besideSun",
      "The Sun stops after helium.",
      [0.85, -2.5],
      0.28,
      "left",
    ),
  ];
};
const fall = (): Element[] => {
  const y = 0.55;
  const r = 1.75;
  const T = { x0: -6.9, x1: 6.9, y: -2.05 };
  return [
    night("starNight", -7.45, -1.55, 7.45, 2.75),
    world({ key: "earthBeside", name: "earth", at: [-5.2, y], r }),
    disc("coreBefore", [-0.6, y], r, HUE.iron),
    arrow([1.5, y], [3.4, y], { key: "falls", stroke: HUE.faint, width: 0.06 }),
    dots([[4.35, y, 0.03]], HUE.pale, { key: "coreAfter" }),
    lit("earthSaid", "Earth, for its size", [-5.2, -1.42], SMALL),
    lit("beforeSaid", "the iron core, before", [-0.6, -1.42], SMALL),
    lit("afterSaid", "the same core, a second later", [5.2, y - 0.5], SMALL),
    lit("afterToo", "and this dot is drawn too big", [5.2, y - 0.85], SMALL),
    lines(
      [
        [
          [T.x0, T.y],
          [T.x1, T.y],
        ],
      ],
      0.04,
      { key: "clockLine" },
    ),
    dots(
      [0, 1, 2, 3].map(
        (i) =>
          [i === 3 ? T.x1 - 0.1 : T.x0 + 0.1 + i * 4.1, T.y, 0.09] as const,
      ),
      HUE.mark,
      { key: "clockMarks" },
    ),
    ...(
      [
        ["0", "the core gives way"],
        ["about 1 second", "it stops, and bounces"],
        ["the next seconds", "neutrinos pour out"],
        ["hours", "the blast gets outside"],
      ] as const
    ).flatMap(([t, s], i) => {
      const x = i === 3 ? T.x1 : T.x0 + i * 4.1;
      const align: Align = i === 3 ? "right" : "left";
      return [
        word(`when${i}`, t, [x, T.y - 0.4], 0.27, align),
        word(`what${i}`, s, [x, T.y - 0.78], SMALL, align),
      ];
    }),
  ];
};
const BLAST = { x0: -5.9, x1: 7.2, y0: -2.28, y1: 2.45 } as const;
/** Where a day and a brightness are on the supernova's chart: days evenly, light in steps of ten. */
export const onBlast = (day: number, times: number): Vec => [
  lerp(BLAST.x0, BLAST.x1, day / 420),
  lerp(BLAST.y0, BLAST.y1, log(times) / 4),
];
const blast = (): Element[] => {
  const pts = brightened().map(([d, v]) => onBlast(d, v));
  const seen = libm.pow(10, 0.4 * (BEFORE - 6));
  return [
    lines(
      [
        ...[1, 10, 100, 1000, 10_000].map((v): Vec[] => [
          onBlast(0, v),
          onBlast(420, v),
        ]),
      ],
      0.014,
      { key: "blastGrid", opacity: 0.5 },
    ),
    facets(
      [
        [
          onBlast(0, seen),
          ...pts.filter(([, y]) => y >= onBlast(0, seen)[1]),
          onBlast(293, seen),
        ],
      ],
      HUE.path,
      { key: "byEye", opacity: 0.25 },
    ),
    lines([[onBlast(0, 1), ...pts]], 0.05, {
      key: "blastLine",
      stroke: HUE.path,
    }),
    dots(
      pts.map(([x, y]) => [x, y, 0.055] as const),
      HUE.path,
      { key: "nights" },
    ),
    ...(
      [
        [1, "the star before"],
        [10, "10×"],
        [100, "100×"],
        [1000, "1,000×"],
        [10_000, "10,000×"],
      ] as const
    ).map(([v, s]) =>
      word(
        `light${v}`,
        v === 1 ? "1×" : s,
        [BLAST.x0 - 0.12, onBlast(0, v)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...[0, 100, 200, 300, 400].map((d) =>
      word(`day${d}`, String(d), [onBlast(d, 1)[0], BLAST.y0 - 0.33], SMALL),
    ),
    word(
      "daysSaid",
      "days since the core fell in",
      [0.65, BLAST.y0 - 0.33 - 0.27],
      0.24,
    ),
    word(
      "eyeSaid",
      "in the shade: bright enough for an eye to see",
      [-5.4, 0.27],
      SMALL,
      "left",
    ),
    word("peakSaid", "12 weeks", [onBlast(80, 1)[0], 1.55], SMALL),
    word(
      "farOne",
      "It was in a small galaxy beside ours, and its",
      [1.5, 2.02],
      SMALL,
      "left",
    ),
    word(
      "farTwo",
      "light had been on the way for 170,000 years.",
      [1.5, 1.66],
      SMALL,
      "left",
    ),
    word(
      "farThree",
      "Most supernovas are brighter than this one.",
      [1.5, -0.54],
      SMALL,
      "left",
    ),
    word(
      "firstOne",
      "Its neutrinos came first, straight from the core.",
      [-5.4, -1.42],
      SMALL,
      "left",
    ),
    word(
      "firstTwo",
      "Light had to wait for the blast to get outside:",
      [-5.4, -1.75],
      SMALL,
      "left",
    ),
    word(
      "firstThree",
      "the first of it was caught three hours later.",
      [-5.4, -2.08],
      SMALL,
      "left",
    ),
  ];
};
const remains = (): Element[] => {
  const X = [-4.95, 0, 4.95] as const;
  const y = 0.15;
  const heads: readonly (readonly [string, string, string, string])[] = [
    [
      "dwarfLeft",
      "born with under 8 Suns",
      "a white dwarf",
      "about as wide as Earth",
    ],
    [
      "neutronLeft",
      "with 8 to about 20",
      "a neutron star",
      "about 20 km across",
    ],
    ["holeLeft", "with more", "a black hole", "60 km across, for 10 Suns"],
  ];
  return [
    ...X.map((x, i) => night(`night${i}`, x - 2.4, -1.5, x + 2.4, 1.85)),
    star("whiteDwarf", [X[0] - 0.6, y], 0.85, 14_000),
    world({ key: "earthBeside", name: "earth", at: [X[0] + 1.35, y], r: 0.6 }),
    star("neutronStar", [X[1], y], 0.42, 40_000),
    circle(1.34, {
      key: "holeRim",
      at: [X[2], y],
      fill: HUE.dim,
      stroke: null,
    }),
    circle(1.27, {
      key: "holeDisc",
      at: [X[2], y],
      fill: HUE.hole,
      stroke: null,
      ...OWN,
    }),
    ...X.flatMap((x, i) => {
      const [key, born, what, wide] = heads[i]!;
      return [
        word(`${key}Born`, born, [x, 2.2], 0.3),
        word(`${key}Said`, what, [x, -1.95], 0.3),
        word(`${key}Wide`, wide, [x, -2.35], SMALL),
      ];
    }),
    word(
      "denseSaid",
      "A sugar cube of a neutron star would weigh as much as a mountain, about a billion tons.",
      [0, -2.85],
      SMALL,
    ),
  ];
};
const massive = ({ step }: StarBuild): Element[] => [
  ...shown("shells", only(step, 0, 3), onion),
  ...shown("falling", only(step, 1, 3), fall),
  ...shown("blast", only(step, 2, 3), blast),
  ...shown("remains", only(step, 3, 3), remains),
  note(
    "massiveNote",
    at(
      [
        "Woosley and Janka 2005, by models. The shells are in order and not to scale: the iron core is no wider than Earth.",
        "Woosley and Janka 2005, by models. Neutrinos from a supernova were caught once, in 1987.",
        "Supernova 1987A, as measured in South Africa and Chile by Catchpole, Whitelock, Suntzeff and others, 1987 to 1989.",
        "NASA on white dwarfs and neutron stars; Woosley and Janka 2005. Earth and the white dwarf are to their own scale.",
      ],
      step,
    ),
  ),
];

// ----- Where atoms come from --------------------------------------------------------------------------

export const ORIGIN_HUES: Readonly<Record<Origin, string>> = {
  bang: "#8fa9d8",
  great: "#e8a04c",
  small: "#7fb58a",
  dwarf: "#d98aa0",
  merge: "#b39ad0",
  rays: "#6fc0c9",
  decay: "#c9b27c",
  people: "#b9bcc2",
};
const ORIGIN_SAID: Readonly<Record<Origin, string>> = {
  bang: "the Big Bang",
  great: "great stars, dying",
  small: "smaller stars, dying",
  dwarf: "white dwarfs, exploding",
  merge: "neutron stars, colliding",
  rays: "cosmic rays, hitting atoms",
  decay: "heavier atoms, falling apart",
  people: "people, in laboratories",
};
/** The key of the boxes one source made. */
const ORIGIN_KEYS: Readonly<Record<Origin, string>> = {
  bang: "fromBigBang",
  great: "fromGreatStars",
  small: "fromSmallStars",
  dwarf: "fromWhiteDwarfs",
  merge: "fromNeutronStars",
  rays: "fromCosmicRays",
  decay: "fromDecay",
  people: "madeByPeople",
};
const CELL = { w: 0.605, h: 0.545 } as const;
const cellAt = (column: number, row: number): Vec => [
  -7.45 + (column - 1) * CELL.w,
  2.7 - (row - 1) * CELL.h - (row > 7 ? 0.15 : 0),
];
const ORIGIN_NAMES = Object.keys(ORIGIN_HUES) as Origin[];
/** The firsts of a pair, "great" and "merge", go over the seconds. */
const DRAWN_IN: readonly Origin[] = [
  ...ORIGIN_NAMES.filter((o) => o !== "great" && o !== "merge"),
  "great",
  "merge",
];
const table = (): Element[] => [
  ...DRAWN_IN.map((o) =>
    facets(
      PLACES.flatMap(({ symbol, column, row }) => {
        const from = ORIGINS[symbol]!;
        const k = from.indexOf(o);
        if (k < 0) {
          return [];
        }
        const [x, y] = cellAt(column, row);
        const [l, r, t, b] = [
          x + 0.02,
          x + CELL.w - 0.02,
          y - 0.02,
          y - CELL.h + 0.02,
        ];
        // One of two fills its box, and the other lies over half of it.
        return from.length === 2 && k === 0
          ? [
              [
                [l, b + 0.07],
                [r - 0.07, t],
                [l, t],
              ] as Vec[],
            ]
          : [box(l, b, r, t)];
      }),
      ORIGIN_HUES[o],
      { key: ORIGIN_KEYS[o] },
    ),
  ),
  group(
    { key: "symbols" },
    PLACES.map(({ symbol, column, row }) => {
      const [x, y] = cellAt(column, row);
      return text(symbol, {
        align: "center",
        key: symbol,
        at: [x + CELL.w / 2, y - CELL.h / 2 - 0.09],
        size: 0.27,
        fill: INK,
      });
    }),
  ),
  ...ORIGIN_NAMES.flatMap((o, i) => [
    dots([[3.95, 2.35 - 0.48 * i, 0.15]], ORIGIN_HUES[o], { key: `chip${i}` }),
    word(`origin${i}`, ORIGIN_SAID[o], [4.25, 2.26 - 0.48 * i], 0.26, "left"),
  ]),
  word("tellOne", "Oxygen: great stars.", [3.8, -1.75], 0.26, "left"),
  word("tellTwo", "Iron: white dwarfs, mostly.", [3.8, -2.12], 0.26, "left"),
  word("tellThree", "Gold: thought to be from", [3.8, -2.49], 0.26, "left"),
  word("tellFour", "neutron stars that collide.", [3.8, -2.86], 0.26, "left"),
];
const people = (): Element[] => {
  const x = (v: number): number => lerp(-5.4, 2.9, v / 65);
  return [
    ...BODY.flatMap((b, i) => {
      const y = 2.15 - 0.78 * i;
      const [l, r] = [x(0), x(b.part)];
      return [
        facets([box(l, y - 0.24, r, y + 0.24)], ORIGIN_HUES[b.from], {
          key: `${b.said}Bar`,
        }),
        ...("too" in b
          ? [
              facets(
                [box((l + r) / 2, y - 0.24, r, y + 0.24)],
                ORIGIN_HUES[b.too],
                {
                  key: `${b.said}Too`,
                },
              ),
            ]
          : []),
        word(`${b.said}Said`, b.said, [l - 0.15, y - 0.1], 0.28, "right"),
        word(`${b.said}Part`, `${b.part}%`, [r + 0.15, y - 0.1], 0.28, "left"),
      ];
    }),
    ...(["great", "small", "bang", "dwarf"] as const).flatMap((o, i) => [
      dots([[4.15, 1.4 - 0.5 * i, 0.15]], ORIGIN_HUES[o], { key: `chip${i}` }),
      word(`origin${i}`, ORIGIN_SAID[o], [4.45, 1.31 - 0.5 * i], 0.26, "left"),
    ]),
    word(
      "restSaid",
      "The last 1.3% is potassium, sodium, chlorine, magnesium, iron and others.",
      [-7.3, -2.75],
      0.26,
      "left",
    ),
  ];
};
const atoms = ({ step }: StarBuild): Element[] => [
  ...shown("table", only(step, 0, 1), table),
  ...shown("people", only(step, 1, 1), people),
  note(
    "atomsNote",
    at(
      [
        "NASA's table, from data by Jennifer Johnson. Some are still debated, especially those from neutron stars.",
        "Weights: Arizona State University. Sources: NASA's table, by the main one for each, so the sums are round.",
      ],
      step,
    ),
  ),
];

// ----- Black holes ------------------------------------------------------------------------------------

const what = (): Element[] => {
  const c: Vec = [-3.6, -0.1];
  const r = 0.72;
  return [
    night("starNight", -7.45, -2.85, 0.25, 2.75),
    circle(3 * r, {
      key: "noOrbit",
      at: [...c],
      fill: HUE.dim,
      stroke: null,
      opacity: 0.45,
    }),
    hoops([[...c, 3 * r]], HUE.faint, 0.03, { key: "lastOrbit" }),
    circle(r + 0.06, {
      key: "holeRim",
      at: [...c],
      fill: HUE.glow,
      stroke: null,
    }),
    circle(r, {
      key: "horizon",
      at: [...c],
      fill: HUE.hole,
      stroke: null,
      ...OWN,
    }),
    lit("horizonSaid", "no return", [c[0], c[1] - 0.09], SMALL),
    lit("fallSaid", "things spiral in", [c[0], c[1] + 1.2], SMALL),
    lit(
      "orbitSaid",
      "outside this, things can orbit for good",
      [c[0], -2.62],
      SMALL,
    ),
    word(
      "smallOne",
      "How small it must be to make one of",
      [0.75, 2.2],
      0.28,
      "left",
    ),
    ...(
      [
        ["the Earth", "18 millimeters wide"],
        ["the Sun", "6 kilometers"],
        ["ten Suns", "60 kilometers"],
        ["our galaxy's own", "25 million kilometers"],
      ] as const
    ).flatMap(([a, b], i) => [
      word(`size${i}`, a, [0.75, 1.6 - 0.45 * i], 0.28, "left"),
      word(`sizeOf${i}`, b, [3.4, 1.6 - 0.45 * i], 0.28, "left"),
    ]),
    word(
      "tellOne",
      "Neither Earth nor the Sun will become one.",
      [0.75, -0.55],
      0.28,
      "left",
    ),
    word(
      "tellTwo",
      "They don't have the weight to fall in so far.",
      [0.75, -0.95],
      0.28,
      "left",
    ),
    word(
      "tellThree",
      "The black holes we know of are the cores of",
      [0.75, -1.7],
      0.28,
      "left",
    ),
    word(
      "tellFour",
      "great stars, and giants in the middle of",
      [0.75, -2.1],
      0.28,
      "left",
    ),
    word(
      "tellFive",
      "galaxies, which grew by means still studied.",
      [0.75, -2.5],
      0.28,
      "left",
    ),
  ];
};
/** Scene units to Earth's distance from the Sun, where the Sun is swapped. */
export const SWAP_SCALE = 2.05;
const swapped = ({ year }: StarBuild): Element[] => {
  const turn = (au: number): number =>
    TAU * ((year - 2027) / libm.pow(au * au * au, 0.5) + 0.1);
  const side = (key: string, x: number, hole: boolean): Element => {
    const c: Vec = [x, 0.15];
    const put = (au: number): Vec => [
      c[0] + SWAP_SCALE * au * libm.cos(turn(au)),
      c[1] + SWAP_SCALE * au * libm.sin(turn(au)),
    ];
    return group({ key }, [
      night("panel", x - 3.6, -2.35, x + 3.6, 2.75),
      hoops(
        [0.387, 0.723, 1].map((au) => [...c, SWAP_SCALE * au] as const),
        HUE.faint,
        0.025,
        { key: "paths" },
      ),
      hole
        ? dots([[...c, 0.045]], HUE.glow, { key: "middle" })
        : star("middle", c, 0.16, SUN_HEAT),
      ...(
        [
          ["mercury", 0.387, 0.07],
          ["venus", 0.723, 0.11],
          ["earth", 1, 0.13],
        ] as const
      ).map(([n, au, r]) =>
        world({
          key: n,
          name: n,
          at: put(au),
          r,
          ...(hole ? { night: 0.6, sun: [0, 0, -1] as const } : {}),
        }),
      ),
      lit(
        "said",
        hole ? "a black hole of the same mass" : "the Sun",
        [x, -2.22],
        0.27,
      ),
    ]);
  };
  return [
    side("withSun", -3.75, false),
    side("withHole", 3.75, true),
    word(
      "swapSaid",
      "Its point of no return would be 3 kilometers from the middle. Earth is 150 million kilometers away.",
      [0, -2.8],
      0.27,
    ),
  ];
};
const open = (): Element[] => {
  const rows: readonly (readonly [string, string, string])[] = [
    [
      "What is in the middle?",
      "The equations say a point with no size, where they break down. It may be really there, or it",
      "may only be a sign that something is missing from them. No one knows which.",
    ],
    [
      "Does what falls in leave any trace?",
      "Black holes should give off a faint glow and slowly shrink. No one has seen it. Whether",
      "the glow carries out what fell in has been debated for some 50 years.",
    ],
    [
      "How did the giants get so big so soon?",
      "Some had over a billion Suns of matter when the universe was under a billion years old.",
      "Ordinary growth from dead stars seems too slow.",
    ],
  ];
  return [
    ...rows.flatMap(([head, one, two], i) => {
      const y = 2.15 - 1.75 * i;
      return [
        circle(0.36, {
          key: `dark${i}Rim`,
          at: [-6.75, y - 0.42],
          fill: HUE.glow,
          stroke: null,
        }),
        circle(0.31, {
          key: `dark${i}`,
          at: [-6.75, y - 0.42],
          fill: HUE.hole,
          stroke: null,
          ...OWN,
        }),
        text("?", {
          align: "center",
          key: `ask${i}`,
          at: [-6.75, y - 0.53],
          size: 0.34,
          fill: HUE.pale,
        }),
        word(`head${i}`, head, [-6.05, y], 0.34, "left"),
        word(`one${i}`, one, [-6.05, y - 0.5], 0.28, "left"),
        word(`two${i}`, two, [-6.05, y - 0.9], 0.28, "left"),
      ];
    }),
  ];
};
const hole = (b: StarBuild): Element[] => [
  ...shown("whatIs", only(b.step, 0, 2), what),
  ...shown("swap", only(b.step, 1, 2), () => swapped(b)),
  ...shown("open", only(b.step, 2, 2), open),
  note(
    "holeNote",
    at(
      [
        "Sizes worked out from the mass, for one that doesn't spin. The ring at three times the width is for the same.",
        "NASA. Orbits to one scale; the Sun, the planets and the black hole are drawn far too big to be seen at all.",
        "NASA on black holes. The glow was worked out by Stephen Hawking in 1974.",
      ],
      b.step,
    ),
  ),
];

// ----- How black holes are seen -----------------------------------------------------------------------

const SKY_AT: Vec = [-3.35, 1.72];
const SKY_K = 0.0215;
/** Where a place in the sky is on the picture of S2: east is to the left, as on any chart of the sky. */
export const onSky = ([east, north]: Vec): Vec => [
  SKY_AT[0] - SKY_K * east,
  SKY_AT[1] - 4.35 + SKY_K * (north + 30),
];
const circling = ({ year }: StarBuild): Element[] => {
  const now = s2At(year);
  const all = Array.from({ length: 181 }, (_, i) => {
    // Closer together where it is fast.
    const u = (i / 180) * 2 - 1;
    return onSky(s2At(S2.at + (S2_YEARS / 2) * u * u * u * 0.999_99).sky);
  });
  return [
    night("starNight", -7.45, -2.85, 0.25, 2.75),
    lines([closed(all)], 0.03, { key: "orbitLine", stroke: HUE.faint }),
    circle(0.11, {
      key: "darkPoint",
      at: [...onSky([0, 0])],
      fill: HUE.glow,
      stroke: null,
    }),
    circle(0.08, {
      key: "holeDisc",
      at: [...onSky([0, 0])],
      fill: HUE.hole,
      stroke: null,
      ...OWN,
    }),
    star("starS2", onSky(now.sky), 0.13, 25_000),
    lit(
      "holeSaid",
      "the dark point",
      [onSky([0, 0])[0] - 0.95, onSky([0, 0])[1] - 0.09],
      SMALL,
      "right",
    ),
    dots(
      Array.from(
        { length: 16 },
        (_, i) => [...onSky(s2At(S2.at + 0.5 + i).sky), 0.04] as const,
      ),
      HUE.faint,
      { key: "yearMarks" },
    ),
    lit("marksSaid", "a dot for each year", [-5.1, 2.2], SMALL),
    word(
      "yearSaid",
      `In ${figures(Math.floor(year)).replace(",", "")}`,
      [0.75, 2.2],
      0.32,
      "left",
    ),
    word(
      "fastSaid",
      `it goes ${figures(near(now.fast, 2))} kilometers a second`,
      [0.75, 1.7],
      0.28,
      "left",
    ),
    word(
      "farSaid",
      `${figures(near(now.far, 2))} times as far out as Earth is from the Sun`,
      [0.75, 1.3],
      0.28,
      "left",
    ),
    word(
      "nearOne",
      "In May 2018 it came within 120, just four",
      [0.75, 0.5],
      0.28,
      "left",
    ),
    word(
      "nearTwo",
      "times as far as Neptune is from the Sun,",
      [0.75, 0.1],
      0.28,
      "left",
    ),
    word(
      "nearThree",
      "at 7,700 kilometers a second.",
      [0.75, -0.3],
      0.28,
      "left",
    ),
    word(
      "prizeOne",
      "Two teams followed it for over 25 years.",
      [0.75, -1.1],
      0.28,
      "left",
    ),
    word(
      "prizeTwo",
      "Reinhard Genzel and Andrea Ghez shared",
      [0.75, -1.5],
      0.28,
      "left",
    ),
    word(
      "prizeThree",
      "the Nobel Prize in Physics for it in 2020.",
      [0.75, -1.9],
      0.28,
      "left",
    ),
  ];
};
/** A ring of glow around a shadow, brighter to one side. */
const ring = (key: string, c: Vec, r: number, turn: number): Element => {
  const n = 72;
  const shades = ["#5f2c16", "#a24f1f", "#d67c2c", "#f2a64a", "#fbd08a"];
  const glow = (a: number): string => {
    const u = (0.5 + 0.5 * libm.cos(a - turn)) * (shades.length - 1);
    const k = Math.min(shades.length - 2, Math.floor(u));
    return mix(shades[k]!, shades[k + 1]!, u - k);
  };
  const out = (a: number, k: number): Vec => [
    k * r * libm.cos(a),
    k * r * libm.sin(a),
  ];
  const clear = `${HUE.night}00`;
  return group({ key, at: [...c], ...OWN }, [
    ...Array.from({ length: n }, (_, i) => {
      // Each slice reaches under the next, so no line shows between them.
      const [a, b] = [(i / n) * TAU, ((i + 1.5) / n) * TAU];
      return facets(
        [[out(a, 0.5), out(a, 1.6), out(b, 1.6), out(b, 0.5)]],
        glow((i / n) * TAU),
        { key: `slice${i}` },
      );
    }),
    circle(1.64 * r, {
      key: "haze",
      fill: radial([0, 0], 1.64 * r, [
        [0, HUE.hole],
        [0.36, HUE.hole],
        [0.56, `${HUE.hole}00`],
        [0.64, clear],
        [0.94, HUE.night],
        [1, HUE.night],
      ]),
      stroke: null,
    }),
  ]);
};
/** Scene units to a millionth of an arcsecond, in the two pictures. */
export const RING_SCALE = 2.2 / 51.8;
const pictures = (): Element[] => {
  const X = [-3.75, 3.75] as const;
  return [
    night("leftNight", -7.45, -1.25, -0.1, 2.75),
    night("rightNight", 0.1, -1.25, 7.45, 2.75),
    ring("ringM87", [X[0], 0.85], (42 / 2) * RING_SCALE, -1.75),
    ring("ringOurs", [X[1], 0.85], (51.8 / 2) * RING_SCALE, -2.6),
    lit("firstYear", "2019", [-7.2, 2.35], 0.3, "left"),
    lit("secondYear", "2022", [0.35, 2.35], 0.3, "left"),
    word("m87Said", "M87's: 6.5 billion Suns", [X[0], -1.65], 0.3),
    word("oursSaid", "our own galaxy's: 4 million Suns", [X[1], -1.65], 0.3),
    word("m87Far", "55 million light-years away", [X[0], -2.05], SMALL),
    word("oursFar", "27,000 light-years away", [X[1], -2.05], SMALL),
    word(
      "sameSaid",
      "They look nearly the same size. The first is some 1,500 times as wide, and 2,000 times as far.",
      [0, -2.6],
      0.27,
    ),
  ];
};
const WAVES = { x0: -7.0, x1: 7.0, y: -0.95 } as const;
/** Where a moment and a stretch of space are on the picture of the wave. */
export const onWave = (seconds: number, stretch: number): Vec => [
  lerp(WAVES.x0, WAVES.x1, (seconds + 0.14) / 0.17),
  WAVES.y + 0.84 * stretch,
];
const waves = (): Element[] => {
  const pair = (
    x: number,
    apart: number,
    turn: number,
    key: string,
  ): Element => {
    const [c, s] = [libm.cos(turn), libm.sin(turn)];
    const [a, b] = [0.33, 0.27];
    const two: readonly (readonly [number, number, number])[] = [
      [x - 0.45 * apart * c, 1.6 - 0.45 * apart * s, a],
      [x + 0.55 * apart * c, 1.6 + 0.55 * apart * s, b],
    ];
    return group({ key }, [
      dots(
        two.map(([u, v, r]) => [u, v, r + 0.05] as const),
        HUE.glow,
        { key: "rims" },
      ),
      dots(two, HUE.hole, { key: "holes", ...OWN }),
    ]);
  };
  return [
    night("starNight", -7.45, -2.08, 7.45, 2.75),
    pair(-5.2, 1.7, 0.5, "farApart"),
    pair(-0.8, 1.05, -0.5, "closer"),
    group({ key: "oneHole" }, [
      dots([[4.9, 1.6, 0.6]], HUE.glow, { key: "rims" }),
      dots([[4.9, 1.6, 0.55]], HUE.hole, { key: "holes", ...OWN }),
    ]),
    lit("apartSaid", "circling", [-5.2, 0.45], SMALL),
    lit("closerSaid", "faster", [-0.8, 0.45], SMALL),
    lit("oneSaid", "one", [4.9, 0.45], SMALL),
    lines([WAVE.map(([t, s]) => onWave(t, s))], 0.05, {
      key: "waveLine",
      stroke: HUE.weight,
    }),
    word(
      "stretchOne",
      "It changed the length of the detector's 4-kilometer arms by far less than the width of a proton.",
      [0, -2.45],
      0.27,
    ),
    word(
      "stretchTwo",
      "It had been on the way for 1.3 billion years.",
      [0, -2.85],
      0.27,
    ),
  ];
};
const seen = (b: StarBuild): Element[] => [
  ...shown("circling", only(b.step, 0, 2), () => circling(b)),
  ...shown("pictures", only(b.step, 1, 2), pictures),
  ...shown("waves", only(b.step, 2, 2), waves),
  note(
    "seenNote",
    at(
      [
        "Worked out from the orbit the GRAVITY Collaboration measured, 2020. The star and the dark point are drawn too big.",
        "Event Horizon Telescope Collaboration 2019 and 2022. The rings are to one scale, as wide as they look from Earth.",
        "LIGO and Virgo, 2016: the wave as worked out to fit what the detector at Hanford caught. The holes are a sketch.",
      ],
      b.step,
    ),
  ),
];

// ----- How far ----------------------------------------------------------------------------------------

const ROAD = { x0: -6.9, x1: 6.6, y: -0.4 } as const;
/** Where a distance in light-years is along the row, each step ten times as far. */
export const outTo = (ly: number): number =>
  lerp(ROAD.x0, ROAD.x1, log(ly) / 6.6);
const old = (): Element[] => [
  night("starNight", -7.45, -2.85, 7.45, 2.75),
  lines(
    [
      [
        [ROAD.x0, ROAD.y],
        [ROAD.x1 + 0.5, ROAD.y],
      ],
    ],
    0.035,
    { key: "road", stroke: HUE.faint },
  ),
  lines(
    FAR.map((f, i): Vec[] => [
      [outTo(f.ly), ROAD.y],
      [outTo(f.ly), ROAD.y + (i === 0 ? 1.8 : i % 2 === 0 ? 0.55 : -0.5)],
    ]),
    0.02,
    { key: "stems", stroke: HUE.faint },
  ),
  dots(
    FAR.map((f) => [outTo(f.ly), ROAD.y, 0.1] as const),
    HUE.path,
    { key: "farMarks" },
  ),
  ...FAR.map((f, i) => {
    const up = i % 2 === 0;
    const x = outTo(f.ly);
    const y = ROAD.y + (i === 0 ? 2.7 : up ? 1.45 : -0.8);
    const align: Align = i === 0 ? "left" : i === 5 ? "right" : "center";
    const dx = i === 0 ? -0.6 : i === 5 ? 0.75 : 0;
    return group({ key: f.key }, [
      lit("said", f.said, [x + dx, y], 0.28, align),
      lit(
        "away",
        `${figures(f.ly, f.ly < 5 ? 2 : f.ly < 10 ? 1 : 0)} light-years`,
        [x + dx, y - 0.37],
        SMALL,
        align,
        HUE.faint,
      ),
      lit(
        "left",
        `its light left ${f.left.includes("ago") ? "" : "in "}${f.left}`.replace(
          "in about",
          "about",
        ),
        [x + dx, y - 0.74],
        SMALL,
        align,
        HUE.path,
      ),
    ]);
  }),
  lit(
    "goneSaid",
    "Nearly every star you can see is still there. Stars last millions of years, and these are thousands of light-years off at most.",
    [0, -2.6],
    SMALL,
  ),
];
const DOMES = [
  [-3.75, -0.12],
  [3.75, -0.12],
] as const satisfies readonly Vec[];
const DOME_R = 2.72;
/** Where a star is on the two halves of the sky: north at the left, its pole in the middle. */
export const onDome = ([turn, up]: readonly [number, number]): Vec => {
  const north = up >= 0;
  const c = DOMES[north ? 0 : 1];
  const r = DOME_R * (1 - Math.abs(up) / 90);
  const a = (north ? 90 + turn : 90 - turn) * RAD;
  return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)];
};
const DOT_R = [0.062, 0.05, 0.04, 0.03, 0.022, 0.015] as const;
let domes:
  | readonly (readonly (readonly [number, number, number])[])[]
  | undefined;
const skyDots = (): readonly (readonly (readonly [
  number,
  number,
  number,
])[])[] =>
  (domes ??= SKY_TO.map((to, i) =>
    skyStars()
      .slice(i === 0 ? 0 : SKY_TO[i - 1], to)
      .map((s) => [...onDome(s), DOT_R[i]!] as const),
  ));
const sky = ({ step }: StarBuild): Element[] => [
  dots(
    DOMES.map(([x, y]) => [x, y, DOME_R + 0.08] as const),
    HUE.night,
    { key: "domes", ...OWN },
  ),
  ...skyDots().flatMap((d, i) =>
    shown(
      `magnitude${i + 1}`,
      i < 3 ? 1 : ramp(step, 1.3 + 0.1 * i, 1.6 + 0.1 * i) * 0.95,
      () => [dots(d, HUE.pale, { key: "starDots", ...OWN })],
    ),
  ),
  word("northSaid", "the north", [-7.35, 2.35], 0.28, "left"),
  word("southSaid", "the south", [7.35, 2.35], 0.28, "right"),
];
const far = (b: StarBuild): Element[] => [
  ...shown("oldLight", only(b.step, 0, 2), old),
  ...shown("wholeSky", ramp(b.step, 0.65, 0.95), () => sky(b)),
  note(
    "farNote",
    at(
      [
        "As seen from Earth in 2027. NASA; Joyce and others 2020 for Betelgeuse, whose distance is uncertain by a sixth.",
        "The Bright Star Catalogue, 5th edition. Larger dots are brighter stars, and not wider ones.",
        "The Bright Star Catalogue, 5th edition: magnitude 6 or under, which takes good eyes and a dark place.",
      ],
      b.step,
    ),
  ),
];

// ----- The whole --------------------------------------------------------------------------------------

export interface StarBuild {
  readonly shows: StarView;
  readonly step: number;
  readonly mass: number;
  readonly age?: number | undefined;
  readonly year: number;
  readonly outline?: string | undefined;
}
const DRAW: Readonly<Record<StarView, (b: StarBuild) => Element[]>> = {
  shine,
  color,
  chart,
  sun,
  massive,
  atoms,
  hole,
  seen,
  far,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "balance",
  "fusing",
  "byMass",
  "byHeat",
  "whyBlue",
  "howBig",
  "chartNight",
  "starNight",
  "shells",
  "falling",
  "blast",
  "remains",
  "table",
  "people",
  "whatIs",
  "swap",
  "open",
  "circling",
  "pictures",
  "waves",
  "oldLight",
  "wholeSky",
];
const INKED = [
  "starNight",
  "chartNight",
  "leftNight",
  "rightNight",
  "night0",
  "night1",
  "night2",
  "panel",
  "face",
  "protons",
  "byEye",
  "oxygenBar",
  "fromGreatStars",
  "dark0",
  "domes",
];
export const drawStars = (b: StarBuild): Element[] => [
  group(
    { key: "stars", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const STAR_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: StarView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  cutStar: VIEW("shine", ", the default, at step 0"),
  core: VIEW("shine", ", the default, at step 0"),
  weight: VIEW("shine", ", the default, at step 0"),
  push: VIEW("shine", ", the default, at step 0"),
  heliumMade: VIEW("shine", ", the default, at step 1"),
  massStar: VIEW("shine", ", the default, at step 2"),
  lifeLine: VIEW("shine", ", the default, at step 2"),
  ...Object.fromEntries(
    KNOWN_NAMES.map((n) => [n, VIEW("color", " at steps 0 and 2")]),
  ),
  nearStars: VIEW("chart"),
  sunPath: VIEW("chart", " at step 2"),
  sunHere: VIEW("chart"),
  sunNow: VIEW("sun", " at step 0"),
  giant: VIEW("sun", " at step 1"),
  whiteDwarf: VIEW("sun", ' at step 2, and with "massive" at step 3'),
  onion: VIEW("massive", " at step 0"),
  coreBefore: VIEW("massive", " at step 1"),
  blastLine: VIEW("massive", " at step 2"),
  neutronStar: VIEW("massive", " at step 3"),
  ...Object.fromEntries(
    ORIGIN_NAMES.map((o) => [ORIGIN_KEYS[o], VIEW("atoms", " at step 0")]),
  ),
  horizon: VIEW("hole", " at step 0"),
  lastOrbit: VIEW("hole", " at step 0"),
  withSun: VIEW("hole", " at step 1"),
  withHole: VIEW("hole", " at step 1"),
  starS2: VIEW("seen", " at step 0"),
  darkPoint: VIEW("seen", " at step 0"),
  ringM87: VIEW("seen", " at step 1"),
  ringOurs: VIEW("seen", " at step 1"),
  waveLine: VIEW("seen", " at step 2"),
  domes: VIEW("far", " at steps 1 and 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "shine" why a star shines; "color" color is heat; "chart" real stars by heat and brightness; "sun" the Sun's life; "massive" a great star's end; "atoms" where the elements were made; "hole" what a black hole is; "seen" how they are found; "far" how old starlight is, and the stars an eye can see. */
  shows: z.enum(STAR_VIEWS).default("shine"),
  /** "shine": 0 weight and pressure, 1 hydrogen to helium, 2 what mass decides. "color": 0 stars by heat, 1 why, 2 how big. "chart": 0 near stars, 1 three crowds, 2 the Sun's life. "sun": 0 now, 1 a red giant, 2 a white dwarf. "massive": 0 shells, 1 the core falls, 2 a supernova, 3 what is left. "atoms": 0 the table, 1 people. "hole": 0 what it is, 1 in the Sun's place, 2 what isn't known. "seen": 0 a star's orbit, 1 two pictures, 2 waves. "far": 0 old light, 1 the sky from a town, 2 from a dark place. */
  step: z.number().default(0),
  /** The star's mass in "shine" at step 2, where the Sun's is 1. */
  mass: z.number().min(0.2).max(30).default(1),
  /** The Sun's age in "chart" at step 2 and in "sun", in billions of years: 4.58 is now, 10 the end of its hydrogen, 12.17 its largest. Each step has its own unless given. */
  age: z.number().min(0).max(13).optional(),
  /** The date in "seen" at step 0, as 2018.4, and in "hole" at step 1. */
  year: z.number().min(1990).max(2060).default(2027),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): StarBuild {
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
    mass: p.mass,
    age: p.age,
    year: p.year,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Stars = component({
  describe:
    "The stars: why they shine, color and heat, real stars on a chart, the Sun's life, supernovas, where atoms come from, black holes and how they are seen, and how old starlight is.",
  props,
  presets: "asset",
  render: (p: Props) => drawStars(buildOf(p)),
  bounds: () => STAR_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawStars(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
