/**
 * The solar system (notebooks/assets.md, "The solar system"), in eight
 * views, by "shows":
 *
 * - "sizes": the planets to one scale, the distances to one scale, and the
 *   Sun as a ball in a street (0 to 2);
 * - "orbits": where the planets are on a date, the inner four and all
 *   eight, and whether they line up (0 to 2);
 * - "falling": why they stay up, and how fast they go (0 to 2);
 * - "backward": why Mars goes backward in the sky, and what that told
 *   people (0 to 1);
 * - "made": rock, gas and ice, the disk, and how it is known (0 to 2);
 * - "pluto": why it isn't counted as a planet, and the debate (0 to 1);
 * - "rest": the asteroid belt, a comet, and the edge (0 to 2);
 * - "planet": one planet close up, by "planet".
 *
 * One number, "day", moves the planets: days from 1 January 2027, from
 * 1800 to 2050. Where they are is solar-almanac.ts's, and what they look
 * like is worlds.ts's.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { SPACE, sunDisc } from "./earth-sun.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import type { PlanetName } from "./solar-almanac.ts";
import {
  ELEMENTS,
  FIRST_DAY,
  LAST_DAY,
  PLANET_NAMES,
  bodyAt,
  dateOf,
  fromEarth,
  orbitOf,
  planetOn,
  slice,
} from "./solar-almanac.ts";
import { RAD } from "./sphere.ts";
import { drawnKeys } from "./unseen.ts";
import { world } from "./world-flat.ts";
import type { WorldName } from "./worlds.ts";

export const SOLAR_VIEWS = [
  "sizes",
  "orbits",
  "falling",
  "backward",
  "made",
  "pluto",
  "rest",
  "planet",
] as const;
export type SolarView = (typeof SOLAR_VIEWS)[number];
export const LAST: Readonly<Record<SolarView, number>> = {
  sizes: 2,
  orbits: 2,
  falling: 2,
  backward: 1,
  made: 2,
  pluto: 1,
  rest: 2,
  planet: 0,
};

export const HUE = {
  orbit: "#8f8577",
  sun: SPACE.sun,
  sunRim: SPACE.sunRim,
  rock: "#a8795a",
  iron: "#8b8f98",
  gas: "#e2cba0",
  metal: "#c9a66e",
  ice: "#7fb8d6",
  slush: "#a9d3e6",
  hot: "#e8893c",
  cold: "#5f8fc4",
  street: "#8a8f98",
  mark: "#d1495b",
  sky: "#16243f",
  star: "#e8ecf4",
  belt: "#a08a6c",
  sight: "#e08a2c",
  plate: "#8f8577",
  yes: "#4f9a5e",
  no: "#c2453a",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
const TAU = 2 * Math.PI;

// ----- What is known ----------------------------------------------------------------------------------

export interface Facts {
  readonly said: string;
  /** Across at the equator, in kilometers. */
  readonly wide: number;
  /** From the Sun on average, in millions of kilometers. */
  readonly far: number;
  /** Once around the Sun, in days. */
  readonly year: number;
  /** How fast it goes, in kilometers a second. */
  readonly speed: number;
  /** From one noon to the next, in hours. */
  readonly noon: number;
  readonly moons: number;
  /** Grams in a cubic centimeter: water is 1. */
  readonly dense: number;
  readonly made: "rock" | "gas" | "ice";
  readonly one: string;
  readonly two: string;
}
/** NASA's Planetary Fact Sheet, 13 November 2026. */
export const FACTS: Readonly<Record<WorldName, Facts>> = {
  mercury: {
    said: "Mercury",
    wide: 4879,
    far: 57.9,
    year: 88,
    speed: 47.4,
    noon: 4222.6,
    moons: 0,
    dense: 5.43,
    made: "rock",
    one: "The smallest planet and the nearest to the Sun: gray rock, covered with craters.",
    two: "Its iron core takes up most of it. It turns so slowly that noon to noon is two of its years.",
  },
  venus: {
    said: "Venus",
    wide: 12_104,
    far: 108.2,
    year: 224.7,
    speed: 35,
    noon: 2802,
    moons: 0,
    dense: 5.24,
    made: "rock",
    one: "Almost as big as Earth, and the hottest planet: 464 °C all over, under clouds of acid.",
    two: "The clouds hide the ground, so an eye sees a pale, nearly blank ball. It turns backward.",
  },
  earth: {
    said: "Earth",
    wide: 12_756,
    far: 149.6,
    year: 365.2,
    speed: 29.8,
    noon: 24,
    moons: 1,
    dense: 5.51,
    made: "rock",
    one: "The largest of the four rocky planets, and the densest of all eight.",
    two: "The only place we know with open water on its surface, and with life.",
  },
  mars: {
    said: "Mars",
    wide: 6792,
    far: 228,
    year: 687,
    speed: 24.1,
    noon: 24.7,
    moons: 2,
    dense: 3.93,
    made: "rock",
    one: "Half as wide as Earth, and red because the iron in its dust has rusted.",
    two: "A canyon runs a fifth of the way around it. Its caps are ice, and its day is almost like ours.",
  },
  jupiter: {
    said: "Jupiter",
    wide: 142_984,
    far: 778.5,
    year: 4331,
    speed: 13.1,
    noon: 9.9,
    moons: 95,
    dense: 1.33,
    made: "gas",
    one: "The biggest: more than twice as massive as all the other planets together. It has no ground.",
    two: "Winds stretch its clouds into belts. The Great Red Spot is a storm wider than Earth, and shrinking.",
  },
  saturn: {
    said: "Saturn",
    wide: 120_536,
    far: 1432,
    year: 10_747,
    speed: 9.7,
    noon: 10.7,
    moons: 274,
    dense: 0.69,
    made: "gas",
    one: "Its rings are pieces of ice and rock, most of them smaller than a house, each on its own orbit.",
    two: "The wide gap is the Cassini Division. Saturn spins so fast that it's flattened by a tenth.",
  },
  uranus: {
    said: "Uranus",
    wide: 51_118,
    far: 2867,
    year: 30_589,
    speed: 6.8,
    noon: 17.2,
    moons: 28,
    dense: 1.27,
    made: "ice",
    one: "It lies on its side, so each pole has about 42 years of light and then 42 years of dark.",
    two: "Methane in its air takes out red light, and a haze pales what is left. Its rings are thin and dark.",
  },
  neptune: {
    said: "Neptune",
    wide: 49_528,
    far: 4515,
    year: 59_800,
    speed: 5.4,
    noon: 16.1,
    moons: 16,
    dense: 1.64,
    made: "ice",
    one: "The farthest planet. To an eye it is a pale blue, only a little deeper than Uranus.",
    two: "The dark blue of many pictures is from 1989, when their contrast was raised to show its clouds.",
  },
  pluto: {
    said: "Pluto",
    wide: 2376,
    far: 5906.4,
    year: 90_560,
    speed: 4.7,
    noon: 153.3,
    moons: 5,
    dense: 1.85,
    made: "ice",
    one: "A dwarf planet, narrower than our Moon. Its heart is a plain of ice, some of it frozen nitrogen.",
    two: "One spacecraft has been there, New Horizons, in July 2015. Its moon Charon is half as wide as it is.",
  },
};
export const SUN_WIDE = 1_391_400;
/** Millions of kilometers in an astronomical unit, Earth's distance from the Sun. */
export const AU = 149.598;
export const auOf = (name: WorldName): number => FACTS[name].far / AU;

/** Half a planet's long axis, in astronomical units, and its year, in years, from JPL's elements. */
export const pathOf = (n: PlanetName): readonly [number, number] => [
  ELEMENTS[n][0][0],
  36_000 / ELEMENTS[n][1][3],
];
/** Once around the Sun, in days: by JPL's elements, and for Pluto by the fact sheet. */
export const yearOf = (name: WorldName): number =>
  name === "pluto" ? FACTS.pluto.year : 365.25 * pathOf(name)[1];

/** A soccer ball, 22 centimeters across, for the Sun: meters to a kilometer. */
export const STREET = 0.22 / SUN_WIDE;
/** The nearest star, in light-years, and how many kilometers one is. */
const STAR = 4.25;
const LIGHT_YEAR = 9.461e12;
/** A block, in meters: twenty to a mile. */
export const BLOCK = 80.5;

/** Halley's comet and Pluto and Eris: their orbits (JPL's Small-Body Database). */
export const BODIES = {
  halley: [17.9, 0.968, 162, 0, 59.1 + 112, 59.1],
  pluto: [39.6, 0.252, 17.1, 0, 110 + 114, 110],
  eris: [67.9, 0.438, 43.9, 0, 36 + 151, 36],
  ceres: [2.768, 0.0758, 10.59, 0, 0, 0],
} as const;
/** When each was nearest the Sun, as a day, and how long it takes around, in days. */
const TIMED = {
  halley: { near: 2_446_469.974 - 2_461_406.5, period: 27_700 },
  pluto: { near: 2_447_812.094 - 2_461_406.5, period: 91_000 },
  eris: { near: 2_545_407.717 - 2_461_406.5, period: 205_000 },
} as const;
export const bodyOn = (
  name: keyof typeof TIMED,
  day: number,
): readonly [number, number, number] =>
  bodyAt(BODIES[name], (360 * (day - TIMED[name].near)) / TIMED[name].period);
const bodyOrbit = (name: keyof typeof BODIES, n = 160): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    // Closer steps where it turns sharply, near the Sun.
    const u = (360 * i) / n;
    const e = BODIES[name][1];
    const mean = u - (e / RAD) * libm.sin(u * RAD);
    const [x, y] = bodyAt(BODIES[name], mean);
    return [x, y];
  });

/** How many asteroids in the belt are wider than a kilometer, between 1.1 and 1.9 million (NASA). */
export const BELT = { count: 1.5e6, from: 2.1, to: 3.3, thick: 1 } as const;
/** How far apart they are, on average, in millions of kilometers: the cube of room that each one has. */
export const BELT_APART =
  AU *
  libm.cbrt(
    (Math.PI * (BELT.to * BELT.to - BELT.from * BELT.from) * BELT.thick) /
      BELT.count,
  );
/** Voyager 1 on 2 January 2027, in astronomical units from the Sun (JPL Horizons). */
export const VOYAGER = 172.82;
/** The narrowest slice that held all eight, from 1800 to 2050: 9 June 1817. */
export const TIGHTEST = { day: -76_542, wide: 83.15 } as const;
/** Regulus, a bright star that Mars passes, along the Sun's path and above it, in degrees. */
const REGULUS: Vec = [150.2, 0.46];

// ----- Small parts ------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<
  Record<Exclude<SolarView, "planet">, readonly Said[]>
> = {
  sizes: [
    [
      "How big the planets are",
      "All eight are to one scale, beside the edge of the Sun. The distances between them are not.",
      "The Sun is 109 Earths across, and Jupiter 11. Jupiter has more room in it than the other seven together.",
    ],
    [
      "How far apart they are",
      "Now the distances are to one scale, and the planets are far too big: at this scale even the Sun is a speck.",
      "The four rocky planets crowd in at the left. Neptune is 30 times as far from the Sun as Earth is.",
    ],
    [
      "If the Sun were a soccer ball in a street",
      "Earth would be a mustard seed 24 meters away, and Neptune a pea 710 meters away, nine blocks along.",
      "That's why no picture holds both. For Earth to be a dot of one millimeter, it would be 350 meters wide.",
    ],
  ],
  orbits: [
    [
      "The four inner planets, where they are",
      "From over the Sun's north, all the planets go around the same way, and the nearer ones get around sooner.",
      "The orbits are to scale, and the planets are drawn far too big.",
    ],
    [
      "All eight, where they are",
      "The inner four are the tight rings in the middle. Neptune has been around once since it was found, in 1846.",
      "The orbits are to scale, and the planets are drawn far too big.",
    ],
    [
      "Do they ever line up?",
      "The wedge is the narrowest slice that holds all eight on this date.",
      "From 1800 to 2050 it is never under 83 degrees. A line of planets in our sky is the plane they share.",
    ],
  ],
  falling: [
    [
      "Why the planets don't fall into the Sun",
      "They do fall, all the time. But each is going sideways so fast that it keeps missing.",
      "In one second Earth goes 30 kilometers along, and falls 3 millimeters toward the Sun.",
    ],
    [
      "The nearer, the faster",
      "The Sun's pull is stronger close in, so a planet there has to go faster to keep missing.",
      "It also has less far to go. So Mercury's year is 88 days, and Neptune's is 165 of ours.",
    ],
    [
      "One rule for everything that goes around the Sun",
      "Each step along or up this chart is ten times more. On it, all eight planets are on one straight line.",
      "It is Kepler's third law: the time, squared, goes with the distance, cubed. Comets and asteroids keep it too.",
    ],
  ],
  backward: [
    [
      "Why Mars sometimes goes backward in the sky",
      "Earth is on the inside and goes faster. As we pass Mars, it seems to slip back against the stars.",
      "Neither planet ever turns around. This loop is from January 11 to April 2, 2027.",
    ],
    [
      "How the loops showed that Earth moves",
      "With Earth in the middle, Mars needs a wheel on a wheel. It works, and it was used for some 1,400 years.",
      "But the small wheel is Earth's own orbit. In 1543 Copernicus let Earth move, and every planet's loops followed.",
    ],
  ],
  made: [
    [
      "What the planets are made of",
      "Four are rock around a core of iron. Jupiter and Saturn are mostly hydrogen and helium.",
      "Uranus and Neptune are called ice giants, for water, ammonia and methane, which are hot and dense in there.",
    ],
    [
      "Why the small rocky ones are close in",
      "The planets grew in a disk of gas and dust around the young Sun. Close in, only rock and metal stayed solid.",
      "Farther out there was ice too, so there was more to build with. Cores grew big enough to pull in gas.",
    ],
    [
      "How we know, and what is still open",
      "Meteorites are leftovers, and can be dated. Time runs to the right, from the oldest solids found.",
      "Two kinds were kept apart, from 1 to about 4 million years in. The best guess is that Jupiter stood between.",
    ],
  ],
  pluto: [
    [
      "Why Pluto isn't counted as a planet",
      "In 2006 astronomers voted for three tests. Pluto passes two of them.",
      "It shares its part of space with many icy bodies, and one of them, Eris, is almost as wide and has more mass.",
    ],
    [
      "What people still debate",
      'Nothing about Pluto changed in 2006. What changed is what the word "planet" covers.',
      "The vote stands, and not all scientists use it. Both sides agree on what Pluto is.",
    ],
  ],
  rest: [
    [
      "The asteroid belt is nearly empty",
      "It has over a million rocks wider than a kilometer, and so much room that they are far apart.",
      "All of it together has less mass than our Moon. A picture as full as a film's would be wrong.",
    ],
    [
      "Comets: ice on a long way around",
      "Halley's comet comes in from beyond Neptune about every 76 years. It is next due in 2061.",
      "Near the Sun its ice turns to gas and carries dust off. The tail points away from the Sun, coming or going.",
    ],
    [
      "Where is the edge?",
      "It depends on what you mean by it. Here each step to the right is ten times as far.",
      "Voyager 1, the farthest thing we have sent, was 173 times as far from the Sun as Earth is, on January 2, 2027.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
export const dated = (day: number): string => {
  const { y, m, d } = dateOf(day);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
};
/** The steps at which the day moves what is drawn. */
const DATED: Readonly<Partial<Record<SolarView, readonly number[]>>> = {
  orbits: [0, 1, 2],
  backward: [0, 1],
  rest: [1],
};
const written = ({ shows, step, day, planet }: SolarBuild): Element[] => {
  const f = FACTS[planet];
  const all: readonly Said[] =
    shows === "planet" ? [[f.said, f.one, f.two]] : SAID[shows];
  return [
    ...all.flatMap(([title, one, two], i) =>
      shown(`words${i}`, only(step, i, LAST[shows]), () => [
        word("title", title, [-7.45, 3.88], 0.36, "left"),
        word("said", one, [-7.45, 3.46], 0.28, "left"),
        word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
      ]),
    ),
    ...shown(
      "dated",
      (DATED[shows] ?? []).reduce(
        (sum, k) => Math.min(1, sum + only(step, k, LAST[shows])),
        0,
      ),
      () => [word("date", dated(day), [7.45, 3.88], 0.36, "right")],
    ),
  ];
};
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
const at = <T>(all: readonly T[], step: number): T =>
  all[Math.min(all.length - 1, Math.round(step))]!;
const yearSaid = (days: number): string =>
  days < 700 ? `${figures(days)} days` : `${figures(days / 365.25)} years`;
const figures = (v: number, places = 0): string =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });

/** A name that may lie across a thin line. */
const over = (
  key: string,
  s: string,
  where: Vec,
  align: "left" | "center" | "right" = "center",
): Element =>
  text(s, { key, at: where, size: SMALL, fill: AXIS, align, halo: true });
/** A planet as a small ball, its lit side to the Sun. */
const little = (
  key: string,
  name: WorldName,
  where: Vec,
  r: number,
  sun: Vec,
): Element => {
  const [dx, dy] = [sun[0] - where[0], sun[1] - where[1]];
  const d = Math.hypot(dx, dy) || 1;
  return world({
    key,
    name,
    at: where,
    r,
    sun: [(0.86 * dx) / d, (0.86 * dy) / d, 0.51],
    night: 0.55,
    rings: name !== "uranus",
  });
};

// ----- Sizes and distances ----------------------------------------------------------------------------

/** Scene units to a kilometer, for the sizes. */
export const SIZE = 2.55 / FACTS.jupiter.wide;
const GAPS: Readonly<Record<PlanetName, number>> = {
  mercury: -6.15,
  venus: -5.65,
  earth: -5.1,
  mars: -4.55,
  jupiter: -2.75,
  saturn: 1.5,
  uranus: 5.0,
  neptune: 6.6,
};
const ROW = 0.1;
const sizesNow = (): Element[] => {
  const sunR = (SUN_WIDE / 2) * SIZE;
  const edge = -6.85;
  const tall = 2.55;
  const half = libm.asin(tall / sunR);
  const limb = Array.from({ length: 25 }, (_, i): Vec => {
    const a = lerp(-half, half, i / 24);
    return [edge - sunR + sunR * libm.cos(a), ROW + sunR * libm.sin(a)];
  });
  return [
    facets([[...limb, [-7.45, ROW + tall], [-7.45, ROW - tall]]], HUE.sun, {
      key: "sunSide",
    }),
    ...PLANET_NAMES.map((n) =>
      world({
        key: n,
        name: n,
        at: [GAPS[n], ROW],
        r: (FACTS[n].wide / 2) * SIZE,
        ...(n === "uranus" ? { rings: false } : {}),
      }),
    ),
    ...PLANET_NAMES.map((n, i) =>
      word(
        `${n}Said`,
        FACTS[n].said,
        [GAPS[n], i < 4 ? ROW + [0.45, 0.85, 1.25, 1.65][i]! : ROW - 1.85],
        0.28,
      ),
    ),
    ...(["jupiter", "saturn", "uranus", "neptune"] as const).map((n) =>
      word(
        `${n}Wide`,
        `${(FACTS[n].wide / FACTS.earth.wide).toFixed(0)} Earths`,
        [GAPS[n], ROW - 2.2],
        SMALL,
      ),
    ),
  ];
};
const LINE = { x0: -7.1, x1: 6.95, y: 0.35 } as const;
/** Where a distance in astronomical units is along the row. */
export const along = (au: number): number =>
  lerp(LINE.x0, LINE.x1, au / auOf("neptune"));
const distances = (): Element[] => {
  const up: Readonly<Record<PlanetName, number>> = {
    mercury: 1.9,
    venus: 1.5,
    earth: 1.1,
    mars: 0.7,
    jupiter: 0.55,
    saturn: 0.55,
    uranus: 0.55,
    neptune: 0.55,
  };
  return [
    lines(
      [
        [
          [LINE.x0, LINE.y],
          [LINE.x1, LINE.y],
        ],
      ],
      0.03,
      { key: "row" },
    ),
    facets(
      [box(along(BELT.from), LINE.y - 0.16, along(BELT.to), LINE.y + 0.16)],
      HUE.belt,
      { key: "beltBand", opacity: 0.45 },
    ),
    lines(
      PLANET_NAMES.slice(0, 4).map((n): Vec[] => [
        [along(auOf(n)), LINE.y + 0.14],
        [along(auOf(n)), LINE.y + up[n] - 0.08],
        [along(auOf(n)) + 0.1, LINE.y + up[n] + 0.08],
      ]),
      0.02,
      { key: "leaders" },
    ),
    dots([[LINE.x0, LINE.y, 0.09]], HUE.sunRim, { key: "sunDot" }),
    ...PLANET_NAMES.map((n) =>
      little(
        n,
        n,
        [along(auOf(n)), LINE.y],
        n === "jupiter" || n === "saturn" ? 0.13 : 0.09,
        [LINE.x0 - 1, LINE.y],
      ),
    ),
    ...PLANET_NAMES.map((n, i) =>
      word(
        `${n}Said`,
        FACTS[n].said,
        [along(auOf(n)) + (i < 4 ? 0.15 : 0), LINE.y + up[n]],
        0.28,
        i < 4 ? "left" : "center",
      ),
    ),
    word("sunSaid", "Sun", [LINE.x0, LINE.y - 0.45], 0.28),
    ...([5, 10, 20, 30] as const).map((v) =>
      word(`au${v}`, String(v), [along(v), LINE.y - 0.5], SMALL),
    ),
    word(
      "auSaid",
      "times as far from the Sun as Earth",
      [along(15), LINE.y - 0.95],
      SMALL,
    ),
    word("beltSaid", "asteroids", [along(2.7), LINE.y - 0.95], SMALL),
    word(
      "lightSaid",
      "Light takes 8 minutes from the Sun to Earth, and 4 hours to Neptune.",
      [0, -1.75],
      0.28,
    ),
  ];
};
const SEEDS: Readonly<Record<PlanetName, string>> = {
  mercury: "a grain of sand",
  venus: "a mustard seed",
  earth: "a mustard seed",
  mars: "a poppy seed",
  jupiter: "a grape",
  saturn: "a small grape",
  uranus: "a pea",
  neptune: "a pea",
};
const STREET_X = { x0: -7.1, x1: 7.2 } as const;
/** Where a distance in meters is along the street. */
const walked = (m: number): number =>
  lerp(STREET_X.x0, STREET_X.x1, m / (9 * BLOCK));
/** How far along the street a planet is, in meters, and how wide, in millimeters. */
export const inStreet = (n: PlanetName): { far: number; wide: number } => ({
  far: FACTS[n].far * 1e6 * STREET,
  wide: FACTS[n].wide * STREET * 1000,
});
const street = (): Element[] => {
  const y = 1.45;
  return [
    facets([box(-7.45, y - 0.32, 7.45, y + 0.02)], HUE.street, { key: "road" }),
    lines(
      Array.from({ length: 24 }, (_, i): Vec[] => [
        [-7.3 + i * 0.63, y - 0.15],
        [-7.05 + i * 0.63, y - 0.15],
      ]),
      0.03,
      { key: "lane", stroke: "#f1efe8" },
    ),
    facets(
      Array.from({ length: 9 }, (_, i) => {
        const [a, b] = [
          walked(i * BLOCK) + 0.14,
          walked((i + 1) * BLOCK) - 0.14,
        ];
        return [0, 1, 2, 3].map((k) => {
          const [l, r] = [
            lerp(a, b, k / 4) + 0.03,
            lerp(a, b, (k + 1) / 4) - 0.03,
          ];
          const tall = 0.45 + 0.5 * hashed(i * 4 + k, 7);
          return box(l, y + 0.1, r, y + 0.1 + tall);
        });
      }).flat(),
      HUE.plate,
      { key: "houses", opacity: 0.55 },
    ),
    dots([[STREET_X.x0, y - 0.15, 0.17]], HUE.sunRim, { key: "ball" }),
    dots(
      PLANET_NAMES.map(
        (n) => [walked(inStreet(n).far), y - 0.15, 0.085] as const,
      ),
      HUE.mark,
      { key: "stops" },
    ),
    ...(["jupiter", "saturn", "uranus", "neptune"] as const).map((n) =>
      word(
        `${n}Pin`,
        FACTS[n].said,
        [walked(inStreet(n).far) - (n === "neptune" ? 0.12 : 0), y - 0.66],
        SMALL,
      ),
    ),
    word("innerPin", "the four", [walked(22) + 0.25, y - 0.66], SMALL),
    ...PLANET_NAMES.flatMap((n, i) => {
      const { far, wide } = inStreet(n);
      const [x, v] = [i < 4 ? -7.3 : 0.35, 0.18 - 0.5 * (i % 4)];
      return [
        word(`${n}Row`, FACTS[n].said, [x, v], 0.28, "left"),
        word(
          `${n}Seed`,
          `${SEEDS[n]}, ${wide.toFixed(wide < 10 ? 1 : 0)} mm`,
          [x + 1.5, v],
          0.28,
          "left",
        ),
        word(`${n}Far`, `${figures(far)} m`, [x + 6.55, v], 0.28, "right"),
      ];
    }),
    word(
      "starSaid",
      `The nearest star would be another ball, ${figures(Math.round((STAR * LIGHT_YEAR * STREET) / 1e5) * 100)} kilometers away.`,
      [0, -2.3],
      0.28,
    ),
  ];
};
const sizes = ({ step }: SolarBuild): Element[] => [
  ...shown("row0", only(step, 0, 2), sizesNow),
  ...shown("row1", only(step, 1, 2), distances),
  ...shown("row2", only(step, 2, 2), street),
  note(
    "sizesNote",
    at(
      [
        "NASA's Planetary Fact Sheet. Their colors are what an eye would see, as near as pictures come.",
        "NASA's Planetary Fact Sheet. Average distances, each dot drawn hundreds of times too wide.",
        "Worked out for a ball 22 centimeters wide, and blocks of 80 meters, twenty to a mile.",
      ],
      step,
    ),
  ),
];

// ----- The orbits -------------------------------------------------------------------------------------

const HERE: Vec = [-3.0, -0.12];
const HERE_R = 2.6;
/** How much of the system is in view, from the Sun to the rim, in astronomical units. */
export const inView = (step: number): number =>
  1.75 * libm.pow(31.5 / 1.75, clamp(step));
let spreadLine: readonly Vec[] | undefined;
/** How wide the slice is through the years, worked out the first time it is drawn. */
const spreads = (): readonly Vec[] =>
  (spreadLine ??= Array.from({ length: 501 }, (_, i): Vec => {
    const day = lerp(FIRST_DAY, LAST_DAY, i / 500);
    return [day, slice(day).wide];
  }));
/** Where a planet's name goes: outward of it, or beside it low down, clear of the words below. */
const nameBy = (
  p: Vec,
  size: number,
): { readonly at: Vec; readonly align: "left" | "center" | "right" } => {
  const a = libm.atan2(p[1] - HERE[1], p[0] - HERE[0]);
  const [x, y] = [libm.cos(a), libm.sin(a)];
  if (y < -0.72) {
    return { at: [p[0] + size + 0.12, p[1] - 0.09], align: "left" };
  }
  const r = size + 0.24;
  return {
    at: [p[0] + 0.9 * r * x, p[1] + r * y - 0.09],
    align: x > 0.3 ? "left" : x < -0.3 ? "right" : "center",
  };
};
const orbits = ({ step, day }: SolarBuild): Element[] => {
  const k = HERE_R / inView(step);
  const put = ([x, y]: readonly [number, number, ...number[]]): Vec => [
    HERE[0] + k * x,
    HERE[1] + k * y,
  ];
  const inner = 1 - ramp(step, 0.55, 0.9);
  const spread = slice(day);
  const wedge = ramp(step, 1.5, 1.95);
  const sizeOf = (i: number): number =>
    i < 4 ? lerp(0.16, 0.05, clamp(step)) : i === 5 ? 0.1 : 0.17;
  /** How far its name keeps from it: past its rings. */
  const roomOf = (i: number): number => (i === 5 ? 0.21 : sizeOf(i));
  const inside = (p: Vec): number =>
    clamp((1.06 * HERE_R - Math.hypot(p[0] - HERE[0], p[1] - HERE[1])) / 0.1);
  return [
    ...shown("wedge", wedge, () => [
      facets(
        [
          [
            HERE,
            ...Array.from({ length: 61 }, (_, i): Vec => {
              const a = (spread.from + (spread.wide * i) / 60) * RAD;
              return [
                HERE[0] + (HERE_R + 0.05) * libm.cos(a),
                HERE[1] + (HERE_R + 0.05) * libm.sin(a),
              ];
            }),
          ],
        ],
        HUE.sight,
        { key: "slice", opacity: 0.3 },
      ),
    ]),
    group(
      { key: "orbitLines" },
      PLANET_NAMES.filter((n) => auOf(n) * k < HERE_R + 0.06 || step > 0.4).map(
        (n) =>
          strokes([orbitOf(n, 90).map(put)], HUE.orbit, 0.03, {
            key: `${n}Orbit`,
            opacity: clamp((1.25 * HERE_R - auOf(n) * k) / 0.5),
          }),
      ),
    ),
    sunDisc("sun", HERE, lerp(0.22, 0.1, clamp(step)), step < 0.6),
    ...PLANET_NAMES.flatMap((n, i) => {
      const p = put(planetOn(n, day));
      const r = sizeOf(i);
      return shown(`${n}Here`, inside(p), () => [little(n, n, p, r, HERE)]);
    }),
    ...PLANET_NAMES.flatMap((n, i) => {
      const p = put(planetOn(n, day));
      const { at: where, align } = nameBy(p, roomOf(i));
      // A name makes way while another planet, or its name, goes by.
      const wide = 0.14 * FACTS[n].said.length;
      const mid: Vec = [
        where[0] +
          (align === "left" ? 0.5 : align === "right" ? -0.5 : 0) * wide,
        where[1] + 0.09,
      ];
      const clear = PLANET_NAMES.reduce((least, o, k) => {
        if (o === n || step > 0.5 !== k > 3) {
          return least;
        }
        const q = put(planetOn(o, day));
        const gap = (c: Vec, half: number): number =>
          Math.max(
            Math.abs(c[0] - mid[0]) - wide / 2 - half,
            Math.abs(c[1] - mid[1]) - 0.16,
          );
        const b = nameBy(q, roomOf(k));
        const other = 0.14 * FACTS[o].said.length;
        const c: Vec = [
          b.at[0] +
            (b.align === "left" ? 0.5 : b.align === "right" ? -0.5 : 0) * other,
          b.at[1] + 0.09,
        ];
        return Math.min(
          least,
          gap(q, roomOf(k)),
          k < i ? gap(c, other / 2) : 9,
        );
      }, 9);
      return shown(
        `${n}Name`,
        (i < 4 ? inner : inside(p) * ramp(step, 0.6, 0.95)) *
          ramp(clear, 0.06, 0.22),
        () => [over(`${n}Said`, FACTS[n].said, where, align)],
      );
    }),
    ...shown("years", 1 - ramp(step, 1.3, 1.6), () => [
      word("yearsSaid", "Once around the Sun", [1.55, 2.2], 0.28, "left"),
      ...PLANET_NAMES.flatMap((n, i) => {
        const y = 1.7 - 0.47 * i;
        const year = yearOf(n);
        return [
          world({
            key: `${n}Key`,
            name: n,
            at: [1.75, y + 0.09],
            r: n === "saturn" ? 0.11 : 0.16,
            rings: n !== "uranus",
          }),
          word(`${n}Row`, FACTS[n].said, [2.2, y], 0.28, "left"),
          word(`${n}Year`, yearSaid(year), [6.2, y], 0.28, "right"),
        ];
      }),
    ]),
    ...shown("lining", wedge, () => {
      const C = { x0: 1.9, x1: 7.2, y0: -1.9, y1: 0.95 };
      const X = (d: number): number =>
        lerp(C.x0, C.x1, (d - FIRST_DAY) / (LAST_DAY - FIRST_DAY));
      const Y = (v: number): number => lerp(C.y0, C.y1, v / 360);
      return [
        word(
          "sliceSaid",
          `The slice on this date: ${Math.round(spread.wide)} degrees`,
          [1.3, 2.2],
          0.34,
          "left",
        ),
        word(
          "rowsSaid",
          "how wide it was, 1800 to 2050",
          [C.x0, 1.25],
          SMALL,
          "left",
        ),
        lines(
          [0, 90, 180, 270, 360].map((v): Vec[] => [
            [C.x0, Y(v)],
            [C.x1, Y(v)],
          ]),
          0.02,
          { key: "grid", opacity: 0.35 },
        ),
        ...[0, 90, 180, 360].map((v) =>
          word(`t${v}`, `${v}°`, [C.x0 - 0.1, Y(v) - 0.09], SMALL, "right"),
        ),
        ...[1800, 1900, 2000, 2050].map((y) =>
          word(
            `y${y}`,
            String(y),
            [X((y - 2027) * 365.2425), C.y0 - 0.33],
            SMALL,
          ),
        ),
        lines([spreads().map(([d, v]): Vec => [X(d), Y(v)])], 0.03, {
          key: "spreads",
          stroke: HUE.sight,
        }),
        hoops([[X(TIGHTEST.day), Y(TIGHTEST.wide), 0.13]], HUE.mark, 0.045, {
          key: "tightest",
        }),
        word(
          "tightestSaid",
          "83°, June 1817",
          [X(TIGHTEST.day) + 0.22, Y(40) - 0.09],
          SMALL,
          "left",
        ),
        dots([[X(day), Y(spread.wide), 0.09]], HUE.mark, { key: "nowDot" }),
      ];
    }),
    note(
      "orbitsNote",
      "Worked out from the formula of NASA's Jet Propulsion Laboratory for 1800 to 2050, good to a fifth of a degree.",
    ),
  ];
};

// ----- Falling around ---------------------------------------------------------------------------------

/** How far something on a circle falls toward the Sun in a second, in millimeters. */
export const fallOf = (n: PlanetName): number => {
  const { speed, far } = FACTS[n];
  return (1e6 * speed * speed) / (2 * far * 1e6);
};
const CHART = { x0: -5.7, x1: 3.2, y0: -2.21, y1: 2.35 } as const;
/** Where a distance and a time are on the chart whose steps are tens. */
export const onRule = (au: number, years: number): Vec => [
  lerp(CHART.x0, CHART.x1, (libm.log10(au) + 0.6) / 2.6),
  lerp(CHART.y0, CHART.y1, (libm.log10(years) + 0.9) / 3.6),
];
const falling = ({ step }: SolarBuild): Element[] => {
  const S: Vec = [-3.6, -6.3];
  const R = 6.6;
  const on = (deg: number): Vec => [
    S[0] + R * libm.cos(deg * RAD),
    S[1] + R * libm.sin(deg * RAD),
  ];
  const e: Vec = on(97);
  const reach = 4.6;
  const way: Vec = [libm.sin(97 * RAD), -libm.cos(97 * RAD)];
  const straight: Vec = [e[0] + reach * way[0], e[1] + reach * way[1]];
  const turned = 97 - libm.atan(reach / R) / RAD;
  const there = on(turned);
  const pull = (p: Vec, long: number): Vec[] => {
    const d = Math.hypot(S[0] - p[0], S[1] - p[1]);
    const [x, y] = [(S[0] - p[0]) / d, (S[1] - p[1]) / d];
    return [
      [p[0] + 0.3 * x, p[1] + 0.3 * y],
      [p[0] + long * x, p[1] + long * y],
    ];
  };
  const arrow = ([a, b]: readonly Vec[], size = 0.16): Vec[][] => {
    const t = libm.atan2(b![1] - a![1], b![0] - a![0]);
    return [
      [a!, b!],
      [
        [b![0] - size * libm.cos(t - 0.5), b![1] - size * libm.sin(t - 0.5)],
        b!,
        [b![0] - size * libm.cos(t + 0.5), b![1] - size * libm.sin(t + 0.5)],
      ],
    ];
  };
  const X = (v: number): number => lerp(-5.4, 3.0, v / 50);
  return [
    ...shown("missing", only(step, 0, 2), () => [
      facets(
        [
          Array.from({ length: 25 }, (_, i): Vec => {
            const a = lerp(61, 119, i / 24) * RAD;
            return [S[0] + 3.85 * libm.cos(a), S[1] + 3.85 * libm.sin(a)];
          }),
        ],
        HUE.sun,
        { key: "sunTop" },
      ),
      strokes(
        [Array.from({ length: 41 }, (_, i) => on(lerp(124, 42, i / 40)))],
        HUE.orbit,
        0.04,
        { key: "arc" },
      ),
      lines(arrow([e, straight]), 0.05, { key: "straight", stroke: HUE.sight }),
      lines(
        arrow([
          straight,
          [
            there[0] + 0.12 * (straight[0] - there[0]),
            there[1] + 0.12 * (straight[1] - there[1]),
          ],
        ]),
        0.07,
        {
          key: "fall",
          stroke: HUE.mark,
        },
      ),
      lines(arrow(pull(e, 1.5)), 0.07, { key: "pull", stroke: HUE.mark }),
      world({ key: "earth", name: "earth", at: e, r: 0.27 }),
      dots([[...there, 0.1]], HUE.orbit, { key: "next" }),
      word("sunSaid", "Sun", [S[0], -2.8], 0.28, "center", INK),
      word(
        "pullSaid",
        "the Sun's pull",
        [e[0] + 0.25, e[1] - 1.05],
        0.28,
        "left",
      ),
      word(
        "straightSaid",
        "where it would go if nothing pulled",
        [-2.2, 1.35],
        0.28,
      ),
      word(
        "fallSaid",
        "how far it has fallen",
        [there[0] + 0.85, there[1] + 0.55],
        0.28,
        "left",
      ),
      word(
        "nextSaid",
        "where it is",
        [there[0] + 0.35, there[1] - 0.05],
        0.28,
        "left",
      ),
      ...(["earth", "jupiter", "neptune"] as const).flatMap((n, i) => [
        word(
          `${n}Fall`,
          `${FACTS[n].said} falls ${fallOf(n) < 0.1 ? "0.003" : fallOf(n).toFixed(fallOf(n) < 1 ? 1 : 0)} mm in a second`,
          [2.5, -1.5 - 0.42 * i],
          0.28,
          "left",
        ),
      ]),
    ]),
    ...shown("speeds", only(step, 1, 2), () => [
      ...PLANET_NAMES.flatMap((n, i) => {
        const y = 2.05 - 0.58 * i;
        const { speed, far } = FACTS[n];
        return [
          facets([box(X(0), y - 0.16, X(speed) - 0.2, y + 0.16)], HUE.plate, {
            key: `${n}Bar`,
            opacity: 0.35,
          }),
          world({
            key: n,
            name: n,
            at: [X(speed), y],
            r: n === "saturn" ? 0.13 : 0.21,
            rings: n !== "uranus",
          }),
          word(
            `${n}Said`,
            FACTS[n].said,
            [X(0) - 0.15, y - 0.09],
            0.28,
            "right",
          ),
          word(
            `${n}Speed`,
            `${speed.toFixed(0)} km a second`,
            [X(speed) + 0.42, y - 0.09],
            0.28,
            "left",
          ),
          word(`${n}Far`, figures(far), [7.3, y - 0.09], 0.28, "right"),
        ];
      }),
      word("farHead", "million km from the Sun", [7.3, 2.5], SMALL, "right"),
    ]),
    ...shown("rule", only(step, 2, 2), () => [
      lines(
        [
          ...[1, 10, 100].map((v): Vec[] => [
            [onRule(v, 1)[0], CHART.y0],
            [onRule(v, 1)[0], CHART.y1],
          ]),
          ...[1, 10, 100].map((v): Vec[] => [
            [CHART.x0, onRule(1, v)[1]],
            [CHART.x1, onRule(1, v)[1]],
          ]),
        ],
        0.02,
        { key: "grid", opacity: 0.4 },
      ),
      lines(
        [[onRule(0.3, libm.pow(0.3, 1.5)), onRule(62, libm.pow(62, 1.5))]],
        0.05,
        {
          key: "line",
          stroke: HUE.sight,
        },
      ),
      ...PLANET_NAMES.map((n) =>
        world({
          key: n,
          name: n,
          at: onRule(...pathOf(n)),
          r: n === "saturn" ? 0.11 : 0.16,
          rings: n !== "uranus",
        }),
      ),
      dots(
        [
          [...onRule(2.768, 4.6), 0.085],
          [...onRule(17.9, 27_700 / 365.25), 0.085],
          [...onRule(39.6, 91_000 / 365.25), 0.085],
        ],
        HUE.mark,
        { key: "others" },
      ),
      ...PLANET_NAMES.map((n) => {
        const p = onRule(...pathOf(n));
        return over(
          `${n}Said`,
          FACTS[n].said,
          [p[0] + 0.3, p[1] - 0.24],
          "left",
        );
      }),
      ...(
        [
          ["ceres", "Ceres, an asteroid", 2.768, 4.6],
          ["halley", "Halley's comet", 17.9, 27_700 / 365.25],
          ["pluto", "Pluto", 39.6, 91_000 / 365.25],
        ] as const
      ).map(([k, s, a, y]) => {
        const p = onRule(a, y);
        return over(`${k}Said`, s, [p[0] - 0.2, p[1] + 0.06], "right");
      }),
      ...[1, 10, 100].flatMap((v) => [
        word(`x${v}`, String(v), [onRule(v, 1)[0], CHART.y0 - 0.3], SMALL),
        word(
          `y${v}`,
          `${v} ${v === 1 ? "year" : "years"}`,
          [CHART.x0 - 0.12, onRule(1, v)[1] - 0.09],
          SMALL,
          "right",
        ),
      ]),
      word(
        "xSaid",
        "times as far from the Sun as Earth",
        [-1.1, CHART.y0 - 0.62],
        SMALL,
      ),
      word("trySaid", "Try it: Saturn is", [3.85, 1.5], 0.28, "left"),
      word("tryOne", "9.54 times as far.", [3.85, 1.1], 0.28, "left"),
      word("tryTwo", "9.54 × 9.54 × 9.54 = 868", [3.85, 0.5], 0.28, "left"),
      word("tryThree", "29.45 × 29.45 = 867", [3.85, 0.1], 0.28, "left"),
      word("tryFour", "and its year is 29.45", [3.85, -0.5], 0.28, "left"),
      word("tryFive", "of ours. They match.", [3.85, -0.9], 0.28, "left"),
    ]),
    note(
      "fallingNote",
      at(
        [
          "Worked out from each planet's speed and distance. The picture is a sketch, with the fall drawn far too long.",
          "NASA's Planetary Fact Sheet: average speeds and distances.",
          "Distances are half of each orbit's long way across. JPL's planet formula, and its Small-Body Database.",
        ],
        step,
      ),
    ),
  ];
};

// ----- Backward ---------------------------------------------------------------------------------------

const SKY = { x0: 0.55, x1: 7.35, y0: -1.75, y1: 2.5 } as const;
/** Where a place in the sky is in the window: east, where the planets usually go, is to the left. */
const inSky = ([along_, above]: Vec): Vec => [
  lerp(SKY.x0, SKY.x1, (176 - along_) / 50),
  lerp(SKY.y0, SKY.y1, (above + 1.2) / 7.2),
];
/** Small stars, clear of the one that has a name. */
const STARS: readonly (readonly [number, number, number])[] = Array.from(
  { length: 46 },
  (_, i) =>
    [
      lerp(SKY.x0 + 0.12, SKY.x1 - 0.12, hashed(i, 41)),
      lerp(SKY.y0 + 0.5, SKY.y1 - 0.12, hashed(i, 42)),
      0.012 + 0.02 * hashed(i, 43),
    ] as const,
).filter(
  ([x, y]) =>
    Math.abs(x - inSky(REGULUS)[0]) > 0.75 ||
    Math.abs(y - inSky(REGULUS)[1] + 0.15) > 0.4,
);
/** When the trail in the sky begins, as a day. */
const TRAIL = -110;
/** The days on which Mars turns in the sky, in 2027. */
export const TURNS = [10, 91] as const;
const backward = ({ step, day }: SolarBuild): Element[] => {
  const C: Vec = [-4.1, 0.1];
  const k = 1.42;
  const old = ramp(step, 0.5, 0.85);
  const put = ([x, y]: readonly [number, number, ...number[]]): Vec => [
    C[0] + k * x,
    C[1] + k * y,
  ];
  const e = planetOn("earth", day);
  const m = planetOn("mars", day);
  const [E, M] = [put(e), put(m)];
  const sky = fromEarth("mars", day);
  const sight = (from: Vec, to: Vec): Vec[] => {
    const a = libm.atan2(to[1] - from[1], to[0] - from[0]);
    // On past it to the stars, as far as there is room.
    const [x, y] = [libm.cos(a), libm.sin(a)];
    const room = Math.min(
      2.95,
      x < 0 ? (from[0] + 7.45) / -x : (0.3 - from[0]) / Math.max(x, 1e-6),
      y > 0 ? (2.75 - from[1]) / y : (from[1] + 2.1) / Math.max(-y, 1e-6),
    );
    return [from, [from[0] + room * x, from[1] + room * y]];
  };
  // The loop of 2027: on other dates Mars is somewhere else in the sky.
  const since = Math.max(TRAIL, day - 240);
  const days = Math.max(2, Math.ceil((day - since) / 3) + 1);
  const trail = Array.from({ length: days }, (_, i): Vec => {
    const d = lerp(since, Math.max(since + 0.01, day), i / (days - 1));
    const f = fromEarth("mars", d);
    return inSky([f.along, f.above]);
  }).filter(([x]) => x > SKY.x0 && x < SKY.x1);
  const now = inSky([sky.along, sky.above]);
  const seen =
    day >= TRAIL &&
    day < 200 &&
    now[0] > SKY.x0 + 0.14 &&
    now[0] < SKY.x1 - 0.14;
  const back =
    ((fromEarth("mars", day + 1).along - sky.along + 540) % 360) - 180 < 0;
  // Earth in the middle: Mars's orbit about it, and Earth's own upon that.
  const hub: Vec = [C[0] + k * m[0] * 0.7, C[1] + k * m[1] * 0.7];
  const rim: Vec = [hub[0] - k * e[0] * 0.7, hub[1] - k * e[1] * 0.7];
  return [
    ...shown("fromAbove", 1 - ramp(step, 0.2, 0.45), () => [
      strokes([orbitOf("earth", 90).map(put)], HUE.orbit, 0.03, {
        key: "earthOrbit",
      }),
      strokes([orbitOf("mars", 90).map(put)], HUE.orbit, 0.03, {
        key: "marsOrbit",
      }),
      lines([sight(E, M)], 0.04, { key: "sight", stroke: HUE.sight }),
      sunDisc("sun", C, 0.17),
      little("earth", "earth", E, 0.17, C),
      little("mars", "mars", M, 0.15, C),
      word("aboveSaid", "from over the Sun", [C[0], -2.75], 0.28),
    ]),
    ...shown("wheels", old, () => [
      hoops([[...C, k * 1.52 * 0.7]], HUE.orbit, 0.03, { key: "bigWheel" }),
      hoops([[...hub, k * 0.7]], HUE.sight, 0.04, { key: "smallWheel" }),
      lines([[C, hub, rim]], 0.03, { key: "spokes", opacity: 0.6 }),
      lines([sight(C, rim)], 0.04, { key: "sight", stroke: HUE.sight }),
      dots([[...hub, 0.06]], HUE.orbit, { key: "hub" }),
      world({ key: "earth", name: "earth", at: C, r: 0.19 }),
      world({ key: "mars", name: "mars", at: rim, r: 0.15 }),
      word(
        "wheelSaid",
        "the old answer: Earth in the middle",
        [C[0], -2.75],
        0.28,
      ),
    ]),
    facets([box(SKY.x0, SKY.y0, SKY.x1, SKY.y1)], HUE.sky, {
      key: "skyWindow",
    }),
    dots(STARS, HUE.star, { key: "stars" }),
    dots([[...inSky(REGULUS), 0.07]], HUE.star, { key: "regulus" }),
    word(
      "regulusSaid",
      "Regulus",
      [inSky(REGULUS)[0], inSky(REGULUS)[1] - 0.36],
      SMALL,
      "center",
      HUE.star,
    ),
    ...(!seen || trail.length < 2
      ? []
      : [
          lines([trail], 0.05, { key: "trail", stroke: "#e58a5f" }),
          world({ key: "marsInSky", name: "mars", at: now, r: 0.13, night: 0 }),
        ]),
    word(
      "eastSaid",
      "east",
      [SKY.x0 + 0.15, SKY.y0 + 0.14],
      SMALL,
      "left",
      HUE.star,
    ),
    word(
      "westSaid",
      "west",
      [SKY.x1 - 0.15, SKY.y0 + 0.14],
      SMALL,
      "right",
      HUE.star,
    ),
    word(
      "skySaid",
      seen
        ? `in our sky: going ${back ? "backward, to the west" : "forward, to the east"}`
        : "Mars is in another part of the sky on this date",
      [(SKY.x0 + SKY.x1) / 2, SKY.y0 - 0.38],
      0.28,
    ),
    note(
      "backwardNote",
      at(
        [
          "Worked out from JPL's formula, both at once. In the window, up and down is stretched, and the small stars are made up.",
          "The same day and sky as before. The wheels are the two real orbits, added up. Copernicus 1543; NASA on the history.",
        ],
        step,
      ),
    ),
  ];
};

// ----- What they are made of --------------------------------------------------------------------------

/** Half a ball cut open: layers from the outside in, as shares of its radius. */
const cutOpen = (
  key: string,
  c: Vec,
  r: number,
  layers: readonly (readonly [number, string])[],
): Element =>
  group(
    { key },
    layers.map(([share, color], i) =>
      dots([[...c, r * share]], color, { key: `layer${i}` }),
    ),
  );
/** When things happened, in millions of years after the oldest solids in meteorites. */
export const AGES = {
  solids: 4567.3,
  apart: [1, 4],
  grains: 3,
} as const;
const made = ({ step }: SolarBuild): Element[] => [
  ...shown("cuts", only(step, 0, 2), () => [
    cutOpen("rocky", [-5.2, 0.6], 1.05, [
      [1, "#7d93a8"],
      [0.99, HUE.rock],
      [0.55, HUE.metal],
      [0.19, HUE.iron],
    ]),
    cutOpen("gassy", [0, 0.6], 1.5, [
      [1, HUE.gas],
      [0.85, "#d4b27c"],
      [0.6, "#bd9a70"],
      [0.42, "#a88a6c"],
    ]),
    cutOpen("icy", [5.1, 0.6], 1.2, [
      [1, HUE.slush],
      [0.82, HUE.ice],
      [0.3, HUE.rock],
    ]),
    word("rockSaid", "Earth: rock around iron", [-5.2, -1.15], 0.28),
    word("gasSaid", "Jupiter: hydrogen and helium", [0, -1.35], 0.28),
    word("iceSaid", 'Neptune: "ices" and a rocky core', [5.1, -1.15], 0.28),
    word("rockAll", "like it: Mercury, Venus, Mars", [-5.2, -1.55], SMALL),
    word("gasAll", "like it: Saturn", [0, -1.75], SMALL),
    word("iceAll", "like it: Uranus", [5.1, -1.55], SMALL),
    word("gasCore", "its core is fuzzy, not a hard ball", [0, -2.15], SMALL),
    word("iceOpen", "how much is rock is still open", [5.1, -1.95], SMALL),
  ]),
  ...shown("disk", only(step, 1, 2), () => {
    const y = 0.35;
    const edge = (x: number): number => 0.16 + 0.1 * (x + 6.2);
    const top = Array.from({ length: 30 }, (_, i): Vec => {
      const x = lerp(-5.7, 7.3, i / 29);
      return [x, y + edge(x)];
    });
    const line = -2.1;
    const bit = (i: number): readonly [number, number, number] => {
      const x = lerp(-5.5, 7.2, hashed(i, 51));
      return [
        x,
        y + (hashed(i, 52) - 0.5) * 1.7 * edge(x),
        0.025 + 0.02 * hashed(i, 53),
      ];
    };
    const bits = Array.from({ length: 260 }, (_, i) => bit(i));
    return [
      facets(
        [
          [
            ...top.filter(([x]) => x < line),
            [line, y + edge(line)],
            [line, y - edge(line)],
            ...top
              .filter(([x]) => x < line)
              .map(([x, v]): Vec => [x, 2 * y - v])
              .toReversed(),
          ],
        ],
        HUE.hot,
        { key: "hotGas", opacity: 0.4 },
      ),
      facets(
        [
          [
            [line, y + edge(line)],
            ...top.filter(([x]) => x > line),
            ...top
              .filter(([x]) => x > line)
              .map(([x, v]): Vec => [x, 2 * y - v])
              .toReversed(),
            [line, y - edge(line)],
          ],
        ],
        HUE.cold,
        { key: "coldGas", opacity: 0.4 },
      ),
      dots(
        bits.filter((_, i) => i % 3 === 0),
        HUE.rock,
        { key: "dust" },
      ),
      dots(
        bits.filter(([x], i) => i % 3 !== 0 && x > line + 0.1),
        "#e6f2f8",
        { key: "frost" },
      ),
      sunDisc("sun", [-6.6, y], 0.5),
      ...(
        [
          ["mercury", -5.0, 0.07],
          ["venus", -4.4, 0.1],
          ["earth", -3.7, 0.1],
          ["mars", -3.0, 0.08],
          ["jupiter", -0.6, 0.42],
          ["saturn", 2.0, 0.34],
          ["uranus", 4.4, 0.22],
          ["neptune", 6.3, 0.22],
        ] as const
      ).map(([n, x, r]) => little(n, n, [x, y], r, [-6.6, y])),
      lines(
        [
          [
            [line, y - 1.15],
            [line, y + 1.35],
          ],
        ],
        0.045,
        { key: "iceLine", stroke: HUE.cold },
      ),
      word("lineSaid", "the ice line", [line, y + 1.5], 0.28),
      word(
        "hotSaid",
        "hot: only rock and metal are solid",
        [-4.9, -1.35],
        0.28,
      ),
      word(
        "coldSaid",
        "cold: ice is solid too, and there is more of it",
        [2.6, -1.35],
        0.28,
      ),
      word(
        "gasGoes",
        "The gas was gone within some 10 million years, so a giant had to grow fast.",
        [0, -2.15],
        0.28,
      ),
    ];
  }),
  ...shown("clock", only(step, 2, 2), () => {
    const X = (my: number): number => lerp(-6.9, 6.6, my / 10);
    const y = 1.35;
    return [
      facets([box(X(0), y - 0.12, X(10), y + 0.12)], HUE.plate, {
        key: "timeRow",
        opacity: 0.3,
      }),
      facets([box(X(0), y + 0.74, X(AGES.grains), y + 0.98)], HUE.hot, {
        key: "grains",
      }),
      facets([box(X(1), y + 0.28, X(4), y + 0.52)], HUE.cold, { key: "apart" }),
      dots([[X(0), y, 0.17]], HUE.mark, { key: "first" }),
      ...[0, 1, 2, 3, 4, 5, 10].map((v) =>
        word(`my${v}`, String(v), [X(v), y - 0.45], SMALL),
      ),
      word(
        "mySaid",
        "million years after the oldest solids, which are 4,567 million years old",
        [X(5), y - 0.82],
        SMALL,
      ),
      word(
        "apartSaid",
        "two kinds of meteorite kept apart: Jupiter?",
        [X(4) + 0.15, y + 0.32],
        0.28,
        "left",
      ),
      word(
        "grainsSaid",
        "melted grains still forming",
        [X(3) + 0.15, y + 0.78],
        0.28,
        "left",
      ),
      word("openHead", "Still open", [-7.1, -0.35], 0.34, "left"),
      ...[
        "How far did the giants move? Uranus and Neptune likely formed nearer in, and drifted out.",
        "Was the asteroid belt ever full? One model has it lose nearly all of its mass, another has it start empty.",
        "Are the ice giants mostly ice? What is measured fits much more rock as well.",
      ].map((s, i) =>
        word(`open${i}`, s, [-7.1, -0.85 - 0.5 * i], 0.28, "left"),
      ),
    ];
  }),
  note(
    "madeNote",
    at(
      [
        "NASA on each planet. Not to one scale, and the depths are approximate. Jupiter's core: Militzer and others 2022.",
        "NASA on how the solar system formed. A sketch from the side: the planets weren't all there while the gas was.",
        "Connelly and others 2012; Kruijer and others 2017; Chambers and Wetherill 2001; Raymond and Izidoro 2017; Teanby 2020.",
      ],
      step,
    ),
  ),
];

// ----- Pluto ------------------------------------------------------------------------------------------

const ERIS_WIDE = 2326;
const MOON_WIDE = 3475;
const TESTS = [
  ["It orbits the Sun", true],
  ["It is big enough to be round", true],
  ["It has cleared its path of other bodies", false],
] as const;
const pluto = ({ step }: SolarBuild): Element[] => {
  const C: Vec = [-4.75, 0.3];
  const k = 2.3 / 50;
  const put = ([x, y]: readonly [number, number, ...number[]]): Vec => [
    C[0] + k * x,
    C[1] + k * y,
  ];
  const size = 0.95 / MOON_WIDE;
  return [
    ...shown("tests", only(step, 0, 1), () => [
      dots(
        Array.from({ length: 300 }, (_, i) => {
          const a = TAU * hashed(i, 61);
          const r = k * lerp(39, 48.5, hashed(i, 62));
          return [
            C[0] + r * libm.cos(a),
            C[1] + r * libm.sin(a),
            0.018,
          ] as const;
        }),
        HUE.ice,
        { key: "icy" },
      ),
      strokes([orbitOf("neptune", 90).map(put)], HUE.orbit, 0.035, {
        key: "neptuneOrbit",
      }),
      strokes([bodyOrbit("pluto").map(put)], HUE.mark, 0.04, {
        key: "plutoOrbit",
      }),
      sunDisc("sun", C, 0.09, false),
      little("neptune", "neptune", put(planetOn("neptune", 0)), 0.11, C),
      little("plutoHere", "pluto", put(bodyOn("pluto", 0)), 0.1, C),
      word("neptuneSaid", "Neptune's orbit", [C[0], C[1] + 0.62], SMALL),
      word("plutoSaid", "Pluto's, in red, among others", [C[0], -2.45], SMALL),
      ...TESTS.flatMap(([s, pass], i) => {
        const y = 2.05 - 0.55 * i;
        return [
          dots([[-0.85, y + 0.1, 0.17]], pass ? HUE.yes : HUE.no, {
            key: `mark${i}`,
          }),
          lines(
            pass
              ? [
                  [
                    [-0.94, y + 0.1],
                    [-0.87, y + 0.02],
                    [-0.75, y + 0.19],
                  ],
                ]
              : [
                  [
                    [-0.92, y + 0.03],
                    [-0.78, y + 0.17],
                  ],
                  [
                    [-0.92, y + 0.17],
                    [-0.78, y + 0.03],
                  ],
                ],
            0.045,
            { key: `sign${i}`, stroke: "#ffffff" },
          ),
          word(`test${i}`, s, [-0.5, y], 0.28, "left"),
        ];
      }),
      world({
        key: "plutoBall",
        name: "pluto",
        at: [1.0, -1.05],
        r: (FACTS.pluto.wide / 2) * size,
      }),
      dots([[3.2, -1.05, (ERIS_WIDE / 2) * size]], "#dcdde0", { key: "eris" }),
      dots([[5.6, -1.05, (MOON_WIDE / 2) * size]], "#b8b3a9", { key: "moon" }),
      word("plutoWide", "Pluto", [1.0, -1.85], 0.28),
      word("erisWide", "Eris", [3.2, -1.85], 0.28),
      word("moonWide", "our Moon", [5.6, -1.85], 0.28),
      word("plutoKm", "2,376 km", [1.0, -2.2], SMALL),
      word("erisKm", "2,326 km", [3.2, -2.2], SMALL),
      word("moonKm", "3,475 km", [5.6, -2.2], SMALL),
    ]),
    ...shown("sides", only(step, 1, 1), () => [
      world({ key: "plutoBig", name: "pluto", at: [-5.35, -0.1], r: 1.75 }),
      word("bigSaid", "Pluto, as New Horizons saw it", [-5.35, -2.3], SMALL),
      word("forHead", "For the 2006 meaning", [-2.9, 2.1], 0.34, "left"),
      ...[
        "A planet rules its path, and that says how it formed.",
        "Without that test there would be many more planets,",
        "with Ceres, Eris and others like them.",
      ].map((s, i) => word(`for${i}`, s, [-2.9, 1.6 - 0.42 * i], 0.28, "left")),
      word("againstHead", "Against it", [-2.9, 0.05], 0.34, "left"),
      ...[
        "A world is what it is made of and does, wherever it is:",
        "Pluto has mountains, glaciers and a thin air.",
        '"Cleared" has no set number, and no planet\'s path is empty.',
        "For centuries, scientists called round moons planets too.",
      ].map((s, i) =>
        word(`against${i}`, s, [-2.9, -0.45 - 0.42 * i], 0.28, "left"),
      ),
    ]),
    note(
      "plutoNote",
      at(
        [
          "International Astronomical Union, 2006, as NASA gives it. Eris, Sicardy and others 2011. Sizes to scale; the icy dots a sketch.",
          'NASA, "What Is a Planet?"; Metzger and others 2022, who argue against the 2006 meaning.',
        ],
        step,
      ),
    ),
  ];
};

// ----- The rest ---------------------------------------------------------------------------------------

/** Places on the way out, in astronomical units. */
export const EDGES = [
  { key: "earth", said: "Earth", au: 1 },
  { key: "neptune", said: "Neptune, the last planet", au: 30.2 },
  { key: "kuiper", said: "the Kuiper Belt's outer edge", au: 50 },
  { key: "wind", said: "the end of the Sun's wind", au: 122 },
  { key: "voyager", said: "Voyager 1, January 2, 2027", au: VOYAGER },
  { key: "oort", said: "the Oort Cloud begins, we think", au: 2000 },
  { key: "oortEnd", said: "and may end about here", au: 100_000 },
  { key: "star", said: "the nearest star", au: 268_800 },
] as const;
const outTo = (au: number): number => lerp(-6.9, 7.0, libm.log10(au) / 5.5);
const rest = ({ step, day }: SolarBuild): Element[] => {
  const C: Vec = [-4.1, 0.1];
  const k = 2.45 / 5.5;
  const near =
    (scale: number, c: Vec) =>
    ([x, y]: readonly [number, number, ...number[]]): Vec => [
      c[0] + scale * x,
      c[1] + scale * y,
    ];
  const put = near(k, C);
  const wide = 2.62 / 30.4;
  const H: Vec = [4.3, -0.15];
  const far = near(wide, H);
  const comet = bodyOn("halley", day);
  const sunward = Math.hypot(...comet);
  const spot = far(comet);
  const tail = clamp(1.9 * (1 - sunward / 6)) * 0.95;
  const away = libm.atan2(comet[1], comet[0]);
  return [
    ...shown("beltView", only(step, 0, 2), () => [
      dots(
        Array.from({ length: 900 }, (_, i) => {
          const a = TAU * hashed(i, 71);
          const r = k * lerp(BELT.from, BELT.to, hashed(i, 72));
          return [
            C[0] + r * libm.cos(a),
            C[1] + r * libm.sin(a),
            0.014,
          ] as const;
        }),
        HUE.belt,
        { key: "rocks" },
      ),
      ...(["earth", "mars", "jupiter"] as const).map((n) =>
        strokes([orbitOf(n, 90).map(put)], HUE.orbit, 0.03, {
          key: `${n}Orbit`,
        }),
      ),
      sunDisc("sun", C, 0.13, false),
      ...(["earth", "mars", "jupiter"] as const).map((n) =>
        little(n, n, put(planetOn(n, 0)), n === "jupiter" ? 0.2 : 0.09, C),
      ),
      over("marsSaid", "Mars", [C[0], C[1] - 0.57]),
      word("jupiterSaid", "Jupiter", [C[0], C[1] + 2.5], SMALL),
      word(
        "beltHead",
        "How far from one to the next?",
        [0.1, 1.9],
        0.34,
        "left",
      ),
      word(
        "apartSaid",
        `Rocks wider than a kilometer: some ${BELT_APART.toFixed(0)} million kilometers.`,
        [0.1, 1.35],
        0.28,
        "left",
      ),
      word(
        "moonsSaid",
        `That is ${Math.round(BELT_APART / 0.3844)} times as far as from here to the Moon.`,
        [0.1, 0.95],
        0.28,
        "left",
      ),
      dots(
        [
          [0.45, 0.05, 0.06],
          [7.1, 0.05, 0.06],
        ],
        HUE.belt,
        { key: "twoRocks" },
      ),
      lines(
        [
          [
            [0.65, 0.05],
            [6.9, 0.05],
          ],
        ],
        0.025,
        { key: "gap" },
      ),
      word(
        "gapSaid",
        `about ${BELT_APART.toFixed(0)} million km`,
        [3.8, 0.2],
        SMALL,
      ),
      word(
        "dotSaid",
        "On this line, a rock would be too small to draw:",
        [0.1, -0.7],
        0.28,
        "left",
      ),
      word(
        "dotToo",
        "a millionth of the distance, or less.",
        [0.1, -1.1],
        0.28,
        "left",
      ),
      word(
        "ceresSaid",
        "The largest, Ceres, is 940 kilometers wide, and is round.",
        [0.1, -1.75],
        0.28,
        "left",
      ),
      word(
        "ceresToo",
        "It counts as a dwarf planet.",
        [0.1, -2.15],
        0.28,
        "left",
      ),
    ]),
    ...shown("cometView", only(step, 1, 2), () => [
      ...(["jupiter", "saturn", "uranus", "neptune"] as const).map((n) =>
        strokes([orbitOf(n, 90).map(far)], HUE.orbit, 0.025, {
          key: `${n}Orbit`,
          opacity: 0.7,
        }),
      ),
      strokes([bodyOrbit("halley").map(far)], HUE.ice, 0.045, {
        key: "halleyOrbit",
      }),
      sunDisc("sun", H, 0.09, false),
      ...(tail > 0.05
        ? [
            facets(
              [
                [
                  [
                    spot[0] + 0.05 * libm.sin(away),
                    spot[1] - 0.05 * libm.cos(away),
                  ],
                  [
                    spot[0] + tail * libm.cos(away) + 0.14 * libm.sin(away),
                    spot[1] + tail * libm.sin(away) - 0.14 * libm.cos(away),
                  ],
                  [
                    spot[0] + tail * libm.cos(away) - 0.14 * libm.sin(away),
                    spot[1] + tail * libm.sin(away) + 0.14 * libm.cos(away),
                  ],
                  [
                    spot[0] - 0.05 * libm.sin(away),
                    spot[1] + 0.05 * libm.cos(away),
                  ],
                ],
              ],
              HUE.slush,
              { key: "tail", opacity: 0.7 },
            ),
          ]
        : []),
      dots([[...spot, 0.085]], HUE.mark, { key: "comet" }),
      over("neptuneSaid", "Neptune's orbit", [
        H[0] + 0.9,
        H[1] + wide * 30.1 - 0.5,
      ]),
      word("cometHead", "Halley's comet", [-7.1, 1.9], 0.34, "left"),
      ...[
        `That day it was ${sunward.toFixed(sunward < 10 ? 1 : 0)} times as far`,
        "from the Sun as Earth is.",
        "It is a lump of ice and dust",
        "15 kilometers long, and it goes",
        "around the other way from the",
        "planets, far out of their plane.",
      ].map((s, i) =>
        word(
          `comet${i}`,
          s,
          [-7.1, 1.35 - 0.42 * i - (i > 1 ? 0.25 : 0)],
          0.28,
          "left",
        ),
      ),
      word(
        "turnSaid",
        "Last near the Sun in February 1986.",
        [-7.1, -1.9],
        0.28,
        "left",
      ),
    ]),
    ...shown("edgeView", only(step, 2, 2), () => {
      const y = -0.1;
      return [
        lines(
          [
            [
              [-7.3, y],
              [7.4, y],
            ],
          ],
          0.04,
          { key: "road" },
        ),
        facets([box(outTo(30.2), y - 0.13, outTo(50), y + 0.13)], HUE.ice, {
          key: "kuiperBelt",
        }),
        facets(
          [box(outTo(2000), y - 0.13, outTo(100_000), y + 0.13)],
          HUE.slush,
          {
            key: "oortCloud",
            opacity: 0.7,
          },
        ),
        ...EDGES.map((e, i) => {
          const [tall, align] = (
            [
              [0.5, "center"],
              [0.5, "right"],
              [-0.5, "right"],
              [1.35, "right"],
              [-1.2, "left"],
              [0.5, "left"],
              [-0.5, "right"],
              [1.35, "right"],
            ] as const
          )[i]!;
          const up = tall > 0;
          const x = outTo(e.au);
          const from =
            x + (align === "left" ? -0.05 : align === "right" ? 0.05 : 0);
          return group({ key: `${e.key}Mark` }, [
            lines(
              [
                [
                  [x, y],
                  [x, y + tall],
                ],
              ],
              0.025,
              { key: "stem" },
            ),
            dots(
              [[x, y, e.key === "voyager" ? 0.12 : 0.09]],
              e.key === "voyager" ? HUE.mark : HUE.orbit,
              {
                key: "spot",
              },
            ),
            word(
              "said",
              e.said,
              [from, y + tall + (up ? 0.1 : -0.3)],
              0.28,
              align,
            ),
            word(
              "au",
              figures(e.au),
              [from, y + tall + (up ? 0.45 : -0.62)],
              SMALL,
              align,
            ),
          ]);
        }),
      ];
    }),
    note(
      "restNote",
      at(
        [
          "Worked out from NASA's count, 1.1 to 1.9 million, and the belt's room. The dots are a sketch, far too big.",
          "JPL's Small-Body Database, with its orbit held still, so a date can be months out. Distances to scale; the comet isn't.",
          "From the Sun, where Earth is 1. JPL Horizons; NASA on the Kuiper Belt, the Sun's wind and the Oort Cloud.",
        ],
        step,
      ),
    ),
  ];
};

// ----- One planet -------------------------------------------------------------------------------------

const lengthSaid = (hours: number): string =>
  hours < 48 ? `${figures(hours, 1)} hours` : `${figures(hours / 24)} days`;
const planetView = ({ planet }: SolarBuild): Element[] => {
  const f = FACTS[planet];
  const r = planet === "saturn" ? 1.42 : planet === "uranus" ? 1.3 : 2.35;
  const rows: readonly (readonly [string, string])[] = [
    ["Across", `${figures(f.wide)} kilometers`],
    [
      "Beside Earth",
      planet === "earth"
        ? "the same"
        : f.wide > FACTS.earth.wide
          ? `${(f.wide / FACTS.earth.wide).toFixed(1)} times as wide`
          : `${(f.wide / FACTS.earth.wide).toFixed(2)} as wide`,
    ],
    ["From the Sun", `${figures(f.far)} million kilometers`],
    ["Its year", yearSaid(yearOf(planet))],
    ["Noon to noon", lengthSaid(f.noon)],
    ["Known moons", figures(f.moons)],
    [
      "Mostly",
      f.made === "rock"
        ? "rock and iron"
        : f.made === "gas"
          ? "hydrogen and helium"
          : planet === "pluto"
            ? "rock and ice"
            : "water, ammonia, methane, rock",
    ],
  ];
  return [
    world({ key: "portrait", name: planet, at: [-3.75, -0.15], r }),
    ...rows.flatMap(([k, v], i) => [
      word(`row${i}`, k, [0.55, 1.95 - 0.56 * i], 0.28, "left"),
      word(`value${i}`, v, [3.0, 1.95 - 0.56 * i], 0.28, "left"),
    ]),
    note(
      "planetNote",
      planet === "neptune" || planet === "uranus"
        ? "NASA's Planetary Fact Sheet, November 2026. Colors after Irwin and others 2024."
        : planet === "saturn"
          ? "NASA's Planetary Fact Sheet, November 2026. The rings' widths and gaps are as measured."
          : "NASA's Planetary Fact Sheet, November 2026. Its marks are where they are, with their edges made up.",
    ),
  ];
};

// ----- The whole --------------------------------------------------------------------------------------

export interface SolarBuild {
  readonly shows: SolarView;
  readonly step: number;
  readonly day: number;
  readonly planet: WorldName;
  readonly outline?: string | undefined;
}
const DRAW: Readonly<Record<SolarView, (b: SolarBuild) => Element[]>> = {
  sizes,
  orbits,
  falling,
  backward,
  made,
  pluto,
  rest,
  planet: planetView,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "row0",
  "row1",
  "row2",
  "sun",
  "missing",
  "speeds",
  "rule",
  "skyWindow",
  "cuts",
  "disk",
  "clock",
  "tests",
  "sides",
  "beltView",
  "cometView",
  "edgeView",
  "portrait",
];
const INKED = [
  "ground",
  "sunSide",
  "sunTop",
  "road",
  "skyWindow",
  "face",
  "layer0",
  "grains",
  "kuiperBelt",
];
export const drawSolar = (b: SolarBuild): Element[] => [
  group(
    { key: "solar", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const SOLAR_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: SolarView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  ...Object.fromEntries(
    PLANET_NAMES.map((n) => [
      n,
      VIEW(
        "sizes",
        ', the default, at steps 0 and 1, and with "orbits" and "falling"',
      ),
    ]),
  ),
  sunSide: VIEW("sizes", ", the default, at step 0"),
  ball: VIEW("sizes", ", the default, at step 2"),
  stops: VIEW("sizes", ", the default, at step 2"),
  sun: VIEW("orbits", ', and with "backward", "made", "pluto" and "rest"'),
  orbitLines: VIEW("orbits"),
  wedge: VIEW("orbits", " at step 2"),
  spreads: VIEW("orbits", " at step 2"),
  pull: VIEW("falling", " at step 0"),
  line: VIEW("falling", " at step 2"),
  sight: VIEW("backward"),
  trail: VIEW("backward"),
  smallWheel: VIEW("backward", " at step 1"),
  rocky: VIEW("made", " at step 0"),
  gassy: VIEW("made", " at step 0"),
  icy: VIEW("made", " at step 0"),
  disk: VIEW("made", " at step 1"),
  iceLine: VIEW("made", " at step 1"),
  clock: VIEW("made", " at step 2"),
  plutoOrbit: VIEW("pluto", " at step 0"),
  eris: VIEW("pluto", " at step 0"),
  rocks: VIEW("rest", " at step 0"),
  comet: VIEW("rest", " at step 1"),
  voyagerMark: VIEW("rest", " at step 2"),
  oortCloud: VIEW("rest", " at step 2"),
  portrait: VIEW("planet"),
  redSpot: VIEW("planet", ' and "planet": "jupiter"'),
  ringB: VIEW("planet", ' and "planet": "saturn"'),
};

const props = z.object({
  asset: z.string().optional(),
  /** "sizes" how big and how far; "orbits" where the planets are on a date; "falling" why they stay up; "backward" why Mars goes backward in the sky; "made" rock, gas and ice, and how it formed; "pluto" why it isn't counted as a planet; "rest" asteroids, a comet and the edge; "planet" one close up. */
  shows: z.enum(SOLAR_VIEWS).default("sizes"),
  /** "sizes": 0 sizes, 1 distances, 2 a ball in a street. "orbits": 0 the inner four, 1 all eight, 2 whether they line up. "falling": 0 falling and missing, 1 speeds, 2 Kepler's third law. "backward": 0 why, 1 what it showed. "made": 0 rock, gas and ice, 1 the disk, 2 how it is known. "pluto": 0 the three tests, 1 the debate. "rest": 0 the asteroid belt, 1 Halley's comet, 2 the edge. "planet" has one picture. */
  step: z.number().default(0),
  /** Days from January 1, 2027, from 1800 (-82910) to 2050 (8400). It moves the planets in "orbits" and "backward", and the comet in "rest". */
  day: z.number().min(FIRST_DAY).max(LAST_DAY).default(0),
  /** Which planet "planet" shows. */
  planet: z
    .enum([
      "mercury",
      "venus",
      "earth",
      "mars",
      "jupiter",
      "saturn",
      "uranus",
      "neptune",
      "pluto",
    ])
    .default("jupiter"),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): SolarBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      last === 0
        ? `"shows": "${p.shows}" has one picture, so "step" is 0, and not ${p.step}: change "planet"`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    day: p.day,
    planet: p.planet,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const SolarSystem = component({
  describe:
    "The solar system: how big and how far the planets are, where they are on any date, why they stay up, what they're made of, Pluto, asteroids, comets and the edge, and each planet close up.",
  props,
  presets: "asset",
  render: (p: Props) => drawSolar(buildOf(p)),
  bounds: () => SOLAR_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawSolar(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
