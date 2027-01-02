/**
 * The Moon (notebooks/assets.md, "The Moon"), in eight views, by "shows":
 *
 * - "phases": the Moon going around Earth, half of it always lit, and its
 *   face as each half of the world sees it, with when it is up;
 * - "shadow": that Earth's shadow makes the phases, and where that shadow
 *   is (0 to 1);
 * - "face": why we see one side, and the far side's day (0 to 1);
 * - "solar": an eclipse of the Sun, partial, total and a ring (0 to 2);
 * - "lunar": an eclipse of the Moon, from none to red (0 to 2);
 * - "level": why there isn't an eclipse each month (0 to 2);
 * - "tides": the pull, two bulges, the Sun's part, and real coasts (0 to 3);
 * - "scale": how far the Moon is.
 *
 * One number, "day", moves the Moon: days from the new moon of 12 August
 * 2026, which covered the Sun, on through the full moon of 28 August,
 * which Earth's shadow almost covered. Where it is, how much is lit and
 * when it rises are worked out in moon-almanac.ts.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, soft } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, text } from "./draw.ts";
import { SPACE, globe, sunDisc } from "./earth-sun.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import type { MoonPlace } from "./moon-almanac.ts";
import {
  EARTH_RADIUS,
  MOON_LEAN,
  MOON_RADIUS,
  covered,
  moonOn,
  moonUp,
  phaseName,
  pullAt,
  shadowsAt,
} from "./moon-almanac.ts";
import { MOON_GROUND, MOON_LAYERS } from "./moon-face.ts";
import { clock, dated } from "./seasons.ts";
import { RAD } from "./sphere.ts";
import { drawnKeys } from "./unseen.ts";

export const MOON_VIEWS = [
  "phases",
  "shadow",
  "face",
  "solar",
  "lunar",
  "level",
  "tides",
  "scale",
] as const;
export type MoonView = (typeof MOON_VIEWS)[number];
export const LAST: Readonly<Record<MoonView, number>> = {
  phases: 0,
  shadow: 1,
  face: 1,
  solar: 2,
  lunar: 2,
  level: 2,
  tides: 3,
  scale: 0,
};

export const HUE = {
  ground: MOON_GROUND,
  facing: "#e08a2c",
  ray: "#f2a024",
  flag: "#d1495b",
  sky: "#a9d2ee",
  dusk: "#26365a",
  space: "#101b30",
  half: "#8796c8",
  full: "#3a4784",
  red: "#a8442a",
  water: "#5fb0dd",
  rock: "#6b8f5a",
  up: "#8fb7dc",
  plate: "#8f8577",
  care: "#ffcf5a",
  boston: "#3f86c4",
  pensacola: "#c0566f",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
const TAU = 2 * Math.PI;

// ----- What is known ----------------------------------------------------------------------------------

/** The new moon of 12 August 2026, 17:37 in Greenwich, as a day of earth-sun.ts's (US Naval Observatory). */
export const NEW_MOON = 224.23403;
/** The next phases after it, as days: 20 August 02:46, 28 August 04:18, 4 September 07:51, and 11 September 03:27. */
export const PHASES = [
  { said: "Aug 12", day: 0, name: "new" },
  { said: "Aug 20", day: 7.381, name: "first quarter" },
  { said: "Aug 28", day: 15.445, name: "full" },
  { said: "Sep 4", day: 22.593, name: "last quarter" },
  { said: "Sep 11", day: 29.41, name: "new" },
] as const;
export const moonAfter = (day: number): MoonPlace => moonOn(NEW_MOON + day);

/** The eclipses of 2026, as the days of the year they fell on (US Naval Observatory; NASA). */
export const ECLIPSES = [
  { day: 48, said: "Feb 17", of: "Sun" },
  { day: 62, said: "Mar 3", of: "Moon" },
  { day: 224, said: "Aug 12", of: "Sun" },
  { day: 240, said: "Aug 28", of: "Moon" },
] as const;
/**
 * How deep each eclipse went (NASA): of the Sun, the Moon's width against
 * the Sun's; of the Moon, how much of its width was in the full shadow.
 */
export const DEPTH = {
  total: 1.039,
  ring: 0.963,
  partial: 0.93,
  red: 1.151,
} as const;

/**
 * How far the water went between its highest and lowest at Boston on each
 * day from 12 August 2026, in meters (NOAA's tide predictions).
 */
export const BOSTON_RANGE: readonly number[] = [
  3.66, 3.74, 3.7, 3.55, 3.29, 3.09, 2.88, 2.66, 2.46, 2.31, 2.26, 2.31, 2.37,
  2.54, 2.72, 2.89, 3.02, 3.1, 3.13, 3.18, 3.23, 3.23, 3.17, 3.07, 2.99, 2.97,
  3.05, 3.12, 3.29, 3.42, 3.46,
];
/** High and low water: hours from midnight in Greenwich on 12 August 2026, and meters over the lowest usual (NOAA). */
export const COASTS = {
  boston: {
    said: "Boston, Massachusetts",
    table: [
      [-9.45, 2.897],
      [-3.48, 0.115],
      [2.78, 3.443],
      [9.25, -0.22],
      [15.48, 3.023],
      [21.45, 0.01],
      [27.72, 3.473],
      [34.12, -0.266],
      [40.35, 3.125],
      [46.35, -0.06],
      [52.6, 3.448],
      [58.92, -0.253],
      [65.17, 3.19],
      [71.2, -0.084],
      [77.47, 3.368],
    ],
  },
  pensacola: {
    said: "Pensacola, Florida",
    table: [
      [-8.33, 0.578],
      [2.9, -0.018],
      [16.62, 0.54],
      [27.48, 0.038],
      [41.57, 0.48],
      [51.88, 0.113],
      [66.53, 0.405],
      [75.97, 0.195],
    ],
  },
} as const;
/** The water's height at an hour: a smooth rise and fall between the table's times. */
export function waterAt(place: keyof typeof COASTS, hour: number): number {
  const t: readonly (readonly [number, number])[] = COASTS[place].table;
  const i = Math.max(
    1,
    t.findIndex(([h]) => h >= hour),
  );
  const [a, b] = [t[i - 1]!, t[i]!];
  const u = clamp((hour - a[0]) / (b[0] - a[0]));
  return lerp(a[1], b[1], (1 - libm.cos(Math.PI * u)) / 2);
}

// ----- Small parts ------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
export const SAID: Readonly<Record<MoonView, readonly Said[]>> = {
  phases: [
    [
      "Why the Moon seems to change its shape",
      "The Sun always lights half of the Moon. As it goes around us, we see more or less of that half.",
      "Orange marks the side that faces Earth. The month has passed: August 12 to September 11, 2026.",
    ],
  ],
  shadow: [
    [
      "It isn't Earth's shadow, though many people think so",
      "Earth's shadow is round and wide. It could only take a bite out of the Moon.",
      "It could never leave a Moon that is more than half lit, with its dark edge curving outward.",
    ],
    [
      "Where Earth's shadow really is",
      "It points straight away from the Sun. At half moon, the Moon is a quarter of the way around from it.",
      "Only a full moon can meet it, and most pass above or below. When one does, that is an eclipse.",
    ],
  ],
  face: [
    [
      "Why we always see the same side",
      "The Moon turns once each time it goes around us. So the flag on its near side always points at Earth.",
      "The far side isn't dark. It has days and nights too: at new moon the Sun shines full on it.",
    ],
    [
      "What if the Moon didn't turn?",
      "Its flag would always point the same way in space, and in a month we would see every side.",
      "The two keep step because Earth's pull slowed the Moon's turning long ago, as it has for other large moons.",
    ],
  ],
  solar: [
    [
      "An eclipse of the Sun: the Moon's shadow falls on Earth",
      "It can happen only at new moon, when the Moon goes between us and the Sun.",
      "From most places that see it, the Moon covers just a part.",
    ],
    [
      "Total: the Moon covers all of the Sun",
      "The Moon is 400 times smaller than the Sun and about 400 times nearer, so they look the same size.",
      "On August 12, 2026, it was total in parts of Greenland, Iceland and Spain, for up to 2 minutes 18 seconds.",
    ],
    [
      "A ring: the Moon is too far away to cover the Sun",
      "When the Moon is at the far part of its path it looks smaller, and its full shadow doesn't reach us.",
      "This is an annular eclipse, as on February 17, 2026, over Antarctica. The Sun is never fully covered.",
    ],
  ],
  lunar: [
    [
      "An eclipse of the Moon: Earth's shadow falls on it",
      "It can happen only at full moon, when Earth is between the Sun and the Moon.",
      "The shadow is about 2.6 times as wide as the Moon out there. Half of the Earth can see it happen.",
    ],
    [
      "Almost covered: August 28, 2026",
      "All but a thin part of the Moon went into the full shadow, whose edge is round because Earth is.",
      "The paler ring is where Earth hides only part of the Sun. It hardly shows.",
    ],
    [
      "Fully covered, and red: March 3, 2026",
      "Some sunlight passes through the air around Earth's edge and is bent onto the Moon.",
      "The air scatters the blue out of it, so what arrives is red, as at sunset. It lasted 58 minutes.",
    ],
  ],
  level: [
    [
      "Why there isn't an eclipse every month",
      "The Moon's path leans 5 degrees from Earth's. In most months it passes above or below the line to the Sun.",
      "So at new moon its shadow misses Earth, and at full moon it misses Earth's shadow.",
    ],
    [
      "Twice a year or so, the three line up",
      "The leaning path keeps pointing almost the same way, so about every six months it crosses the line to the Sun.",
      "A new or full moon near that time makes an eclipse. Often there are two, two weeks apart.",
    ],
    [
      "Every new and full moon of 2026",
      "There were 25. The line is how far the Moon was above or below the Sun's path.",
      "Only four were close enough to level to make an eclipse, two of the Sun and two of the Moon.",
    ],
  ],
  tides: [
    [
      "Tides: the Moon pulls harder on the side near it",
      "A pull weakens with distance. So the nearest water is pulled most, and the farthest least.",
      "Earth itself is pulled too, by about as much as at its middle.",
    ],
    [
      "So there are two bulges, and not one",
      "The near water is pulled more than the Earth is. The far water is pulled less, and is left behind.",
      "Earth turns under both bulges, so most coasts have high water about twice a day.",
    ],
    [
      "The Sun pulls too: spring tides and neap tides",
      "At new and full moon the Sun and the Moon pull along one line, and the tides are biggest: spring tides.",
      "At half moon they pull across each other, and the tides are smallest: neap tides. Boston runs a little late.",
    ],
    [
      "Real coasts aren't like the simple picture",
      "Land is in the way, and each coast and sea has a shape of its own. Boston has two high waters a day.",
      "Pensacola, on the Gulf of Mexico, has one, and it's small. For a real beach, use its own tide table.",
    ],
  ],
  scale: [
    [
      "How far away the Moon is",
      "Here Earth, the Moon and the distance are to one scale. About 30 Earths would fit in between.",
      "Most pictures put the two far too close, and so do the other pictures here.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const DATED: readonly MoonView[] = ["phases", "shadow", "face", "scale"];
const written = ({ shows, step, day }: MoonBuild): Element[] => [
  ...SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  ),
  ...shown(
    "dated",
    DATED.includes(shows) ? 1 : shows === "tides" ? only(step, 2, 3) : 0,
    () => [
      word(
        "date",
        `${dated(Math.floor(NEW_MOON + day + 0.5))}, 2026`,
        [7.45, 3.88],
        0.36,
        "right",
      ),
    ],
  ),
];
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
const at = <T>(all: readonly T[], step: number): T =>
  all[Math.min(all.length - 1, Math.round(step))]!;

const FACE = { ground: MOON_GROUND, layers: MOON_LAYERS };
const PLAIN = { ground: HUE.ground, layers: [] };
/**
 * The Moon as it is seen from Earth, `fromSun` degrees around from the
 * Sun: lit on the right as it grows, for someone in the north, and turned
 * over for someone in the south.
 */
export const moonFace = (
  key: string,
  where: Vec,
  r: number,
  fromSun: number,
  { south = false, longitude = 0 } = {},
): Element => {
  const way = south ? -1 : 1;
  return globe({
    key,
    at: where,
    r,
    longitude,
    latitude: 0,
    tilt: south ? 180 : 0,
    surface: FACE,
    night: 0.84,
    sun: [way * libm.sin(fromSun * RAD), 0, -libm.cos(fromSun * RAD)],
  });
};
/** Something round seen from over the north, the Sun to its left. */
const halfLit = (key: string, where: Vec, r: number, earth = false): Element =>
  globe({
    key,
    at: where,
    r,
    tilt: 0,
    latitude: earth ? 90 : 0,
    longitude: 0,
    sun: [-1, 0, 0],
    ...(earth ? {} : { surface: PLAIN, night: 0.8 }),
  });
/** Sunlight coming from the left. */
const sunlight = (x: number, y: number, tall: number, n = 5): Element =>
  lines(
    Array.from({ length: n }, (_, i): Vec[][] => {
      const v = y + tall * (i / (n - 1) - 0.5);
      return [
        [
          [x, v],
          [x + 0.62, v],
        ],
        [
          [x + 0.5, v + 0.08],
          [x + 0.62, v],
          [x + 0.5, v - 0.08],
        ],
      ];
    }).flat(),
    0.045,
    { key: "sunlight", stroke: HUE.ray },
  );

// ----- The month --------------------------------------------------------------------------------------

const STRIP = -2.62;
/** The month in a row of days, its phases drawn on it, and a mark on the day. */
const days = (day: number): Element => {
  const x = (d: number): number => lerp(-6.9, 6.9, d / 29.41);
  const d = day - 29.41 * Math.floor(day / 29.42);
  return group({ key: "month" }, [
    facets([box(-7.3, STRIP - 0.36, 7.3, STRIP)], HUE.plate, {
      key: "row",
      opacity: 0.2,
    }),
    ...PHASES.map((p, i) =>
      word(
        `phase${i}`,
        p.said,
        [x(p.day) + (i === 0 ? 0.12 : i === 4 ? -0.12 : 0), STRIP - 0.27],
        SMALL,
      ),
    ),
    facets(
      [
        [
          [x(d) - 0.1, STRIP + 0.15],
          [x(d) + 0.1, STRIP + 0.15],
          [x(d), STRIP + 0.01],
        ],
      ],
      AXIS,
      { key: "today" },
    ),
  ]);
};
const MIDDLE: Vec = [-4.15, 0.12];
const AROUND = 2;
/** Where the Moon is as seen from over the north: the Sun to the left, so new moon is there. */
const wayOf = (fromSun: number): number => (180 + fromSun) * RAD;
const orbitAt = (fromSun: number, r = AROUND): Vec => [
  MIDDLE[0] + r * libm.cos(wayOf(fromSun)),
  MIDDLE[1] + r * libm.sin(wayOf(fromSun)),
];
const SMALL_MOON = 0.27;
/** Earth in the middle, the Moon on its way around, and the half of it that faces us in orange. */
const fromAbove = (m: MoonPlace, facing: boolean, ghosts = true): Element[] => {
  const here = orbitAt(m.fromSun);
  const back = wayOf(m.fromSun) + Math.PI;
  return [
    sunlight(-7.45, MIDDLE[1], 2.6),
    hoops([[...MIDDLE, AROUND]], HUE.plate, 0.035, { key: "orbit" }),
    ...(ghosts
      ? [
          group(
            { key: "stillMoons", opacity: 0.45 },
            Array.from({ length: 8 }, (_, i) => i * 45)
              .filter(
                (a) =>
                  Math.hypot(orbitAt(a)[0] - here[0], orbitAt(a)[1] - here[1]) >
                  0.55,
              )
              .map((a) => halfLit(`still${a}`, orbitAt(a), 0.17)),
          ),
        ]
      : []),
    halfLit("earth", MIDDLE, 0.42, true),
    halfLit("moon", here, SMALL_MOON),
    ...(facing
      ? [
          lines(
            [
              Array.from({ length: 25 }, (_, i): Vec => {
                const a = back - Math.PI / 2 + (Math.PI * i) / 24;
                return [
                  here[0] + (SMALL_MOON + 0.07) * libm.cos(a),
                  here[1] + (SMALL_MOON + 0.07) * libm.sin(a),
                ];
              }),
            ],
            0.07,
            { key: "facing", stroke: HUE.facing },
          ),
        ]
      : []),
  ];
};
const percent = (v: number): string => `${Math.round(100 * v)}% lit`;

// ----- The phases -------------------------------------------------------------------------------------

const DAY_X = [1.45, 7.35] as const;
/** When the Moon is up, on a day from midnight to midnight. */
const upRow = (key: string, y: number, lat: number, day: number): Element[] => {
  const up = moonUp(lat, NEW_MOON + day);
  if (up === undefined) {
    return [];
  }
  const x = (h: number): number => lerp(...DAY_X, h / 24);
  const pieces = [-24, 0, 24].flatMap((by) => {
    const [a, b] = [Math.max(0, up.rises + by), Math.min(24, up.sets + by)];
    return b - a > 0.02 ? [box(x(a), y - 0.13, x(b), y + 0.13)] : [];
  });
  return [
    facets([box(DAY_X[0], y - 0.13, DAY_X[1], y + 0.13)], HUE.plate, {
      key: `${key}Day`,
      opacity: 0.22,
    }),
    facets(pieces, HUE.facing, { key: `${key}Up` }),
    word(
      `${key}Times`,
      `up from ${clock(up.rises - 24 * Math.floor(up.rises / 24))} to ${clock(up.sets - 24 * Math.floor(up.sets / 24))}`,
      [DAY_X[1], y + 0.24],
      SMALL,
      "right",
    ),
  ];
};
const phases = ({ day }: MoonBuild): Element[] => {
  const m = moonAfter(day);
  return [
    ...fromAbove(m, true),
    word("phase", phaseName(m.fromSun), [2.55, 2.42], 0.4),
    word("lit", percent(m.lit), [7.35, 2.42], 0.34, "right"),
    moonFace("northFace", [0.75, 1.08], 0.95, m.fromSun),
    moonFace("southFace", [4.35, 1.08], 0.95, m.fromSun, { south: true }),
    word("northSaid", "from the north", [0.75, -0.25], 0.28),
    word("southSaid", "from the south", [4.35, -0.25], 0.28),
    word("northRow", "45° north", [1.3, -0.97], SMALL, "right"),
    ...upRow("north", -0.88, 45, day),
    word("southRow", "45° south", [1.3, -1.63], SMALL, "right"),
    ...upRow("south", -1.54, -45, day),
    ...[
      [0, "midnight"],
      [6, "6 am"],
      [12, "noon"],
      [18, "6 pm"],
      [24, "midnight"],
    ].map(([h, s], i) =>
      word(
        `hour${i}`,
        String(s),
        [
          lerp(...DAY_X, Number(h) / 24) +
            (i === 0 ? 0.25 : i === 4 ? -0.45 : 0),
          -2.02,
        ],
        SMALL,
      ),
    ),
    days(day),
    note(
      "phasesNote",
      "Worked out, in average Sun time. Seen from over the north, Sun to the left. Sizes and distance aren't to scale.",
    ),
  ];
};

// ----- The shadow -------------------------------------------------------------------------------------

/** How many times as wide as the Moon Earth's full shadow is, where the Moon is. */
export const SHADOW_WIDE = shadowsAt(EARTH_RADIUS, 384_400).full / MOON_RADIUS;
const shadow = ({ step, day }: MoonBuild): Element[] => {
  const m = moonAfter(day);
  const r = 0.95;
  const wide = SHADOW_WIDE * r;
  // The bite a shadow would take, if it left as much of the Moon lit.
  const grow = nearWayGrowing(m.fromSun);
  const reach = lerp(wide - r, wide + r, m.lit);
  const bite = covered(r, [-grow * reach, 0], wide);
  const end = MIDDLE[0] + AROUND + 0.75;
  const narrow = 0.42 - 0.06;
  return [
    facets(
      [
        [
          [MIDDLE[0], MIDDLE[1] + 0.42],
          [end, MIDDLE[1] + narrow],
          [end, MIDDLE[1] - narrow],
          [MIDDLE[0], MIDDLE[1] - 0.42],
        ],
      ],
      HUE.full,
      { key: "earthShadow", opacity: lerp(0.6, 0.9, clamp(step)) },
    ),
    ...fromAbove(m, false, false),
    word(
      "shadowSaid",
      "shadow",
      [MIDDLE[0] + 1.08, MIDDLE[1] - 0.09],
      SMALL,
      "center",
      "#ffffff",
    ),
    group({ key: "guess" }, [
      moonFace("whole", [0.9, 0.75], r, 180),
      ...(bite.length === 0
        ? []
        : [
            facets(
              [bite.map(([x, y]): Vec => [0.9 + x, 0.75 + y])],
              SPACE.night,
              { key: "bite", opacity: 0.84 },
            ),
          ]),
      word("guessSaid", "if it were a shadow", [0.9, -0.62], 0.28),
    ]),
    moonFace("northFace", [4.6, 0.75], r, m.fromSun),
    word("realSaid", "what we see", [4.6, -0.62], 0.28),
    word(
      "phase",
      `${phaseName(m.fromSun)}, ${percent(m.lit)}`,
      [2.75, 2.35],
      0.34,
    ),
    ...shown("asked", only(step, 0, 1), () => [
      word(
        "askedOne",
        "Of 78 people training to teach, most had another",
        [-0.4, -1.3],
        0.28,
        "left",
      ),
      word(
        "askedTwo",
        "idea of the cause before they had lessons on it.",
        [-0.4, -1.68],
        0.28,
        "left",
      ),
    ]),
    ...shown("apart", only(step, 1, 1), () => [
      word(
        "apartOne",
        `The Moon is ${Math.round(Math.abs(180 - m.fromSun))}° around`,
        [-0.4, -1.3],
        0.28,
        "left",
      ),
      word(
        "apartTwo",
        "from the middle of the shadow.",
        [-0.4, -1.68],
        0.28,
        "left",
      ),
    ]),
    days(day),
    note(
      "shadowNote",
      at(
        [
          "Trundle and others 2002. Kavanagh and others 2005 call the shadow the most common wrong idea. From the north.",
          "Seen from over the north, Sun to the left. Not to scale: the Moon is far outside this picture, and the shadow smaller.",
        ],
        step,
      ),
    ),
  ];
};
/** 1 while the Moon grows, when its right is lit, and -1 as it shrinks. */
function nearWayGrowing(fromSun: number): 1 | -1 {
  return fromSun < 180 ? 1 : -1;
}

// ----- The face ---------------------------------------------------------------------------------------

const face = ({ step, day }: MoonBuild): Element[] => {
  const m = moonAfter(day);
  const here = orbitAt(m.fromSun);
  // How far the Moon has gone around among the stars since the month began.
  const gone = turnedSince(day);
  const back = wayOf(m.fromSun) + Math.PI - step * gone * RAD;
  const flag = (r: number): Vec => [
    here[0] + r * libm.cos(back),
    here[1] + r * libm.sin(back),
  ];
  // As seen from a Moon that doesn't turn, Earth goes east.
  const side = step * gone;
  const tip = flag(SMALL_MOON + 0.36);
  const across: Vec = [-libm.sin(back) * 0.1, libm.cos(back) * 0.1];
  const neck = flag(SMALL_MOON + 0.12);
  return [
    ...fromAbove(m, false),
    group({ key: "flag" }, [
      lines([[flag(SMALL_MOON - 0.02), tip]], 0.05, {
        key: "pole",
        stroke: HUE.flag,
      }),
      facets(
        [[tip, [neck[0] + across[0] * 1.6, neck[1] + across[1] * 1.6], neck]],
        HUE.flag,
        { key: "cloth" },
      ),
    ]),
    moonFace("towardUs", [1.1, 0.7], 1.25, m.fromSun, { longitude: side }),
    moonFace("awayFromUs", [5.3, 0.7], 1.25, 180 - m.fromSun, {
      longitude: side + 180,
    }),
    word("towardSaid", "the side toward us", [1.1, 2.3], 0.28),
    word("awaySaid", "the side away from us", [5.3, 2.3], 0.28),
    word("towardLit", percent(m.lit), [1.1, -1.05], 0.34),
    word("awayLit", percent(1 - m.lit), [5.3, -1.05], 0.34),
    word(
      "bothSaid",
      "Together they are always one whole lit half.",
      [3.2, -1.75],
      0.28,
    ),
    days(day),
    note(
      "faceNote",
      at(
        [
          "The far side has hardly any dark plains. Both faces are as from the north, the far one from behind the Moon.",
          "Not how it is: a Moon that kept pointing one way among the stars.",
        ],
        step,
      ),
    ),
  ];
};
/** How far around the Moon has gone among the stars since the month began, in degrees. */
export function turnedSince(day: number): number {
  const a = moonAfter(day);
  const b = moonAfter(0);
  const sunMoved = (360 / 365.256) * day;
  const near = a.fromSun + (a.fromSun < 180 && day > 20 ? 360 : 0) + sunMoved;
  const real = a.longitude - b.longitude;
  return real + 360 * Math.round((near - real) / 360);
}

// ----- An eclipse of the Sun --------------------------------------------------------------------------

const VIEW_AT: Vec = [4.05, 0.72];
const SUN_R = 1.12;
/** Where the Moon is across the Sun's face, in the Sun's radii, and which eclipse it is. */
export const crossing = (
  step: number,
): { readonly off: number; readonly ring: boolean } =>
  step <= 1
    ? { off: lerp(-1.25, 0, clamp(step)), ring: false }
    : step < 1.5
      ? { off: 5 * (step - 1), ring: false }
      : { off: 5 * (step - 2), ring: true };
const CARE = [
  "Never look at the Sun without eclipse glasses or a viewer made for the Sun. Sunglasses aren't enough.",
  "Only while the Moon covers all of it, and only where the eclipse is total, is it safe to look without them.",
] as const;
const solar = ({ step }: MoonBuild): Element[] => {
  const { off, ring } = crossing(step);
  const moonR = SUN_R * (ring ? DEPTH.ring : DEPTH.total);
  const hidden =
    1 - clamp((Math.abs(off) * SUN_R - (moonR - SUN_R)) / (0.06 * SUN_R));
  const dark = ring ? 0 : clamp(hidden);
  // The shadows, as straight lines past the Moon from the Sun's edges.
  const y = 0.55;
  const sun = { x: -6.45, r: 0.78 };
  const moon = { x: lerp(-2.6, -3.15, ramp(step, 1.3, 1.7)), r: 0.22 };
  const earth = { x: -0.72, r: 0.5 };
  const gap = moon.x - sun.x;
  const narrowing = (sun.r - moon.r) / gap;
  const widening = (sun.r + moon.r) / gap;
  const fullAt = (x: number): number => moon.r - narrowing * (x - moon.x);
  const halfAt = (x: number): number => moon.r + widening * (x - moon.x);
  const tip = moon.x + moon.r / narrowing;
  const face = earth.x - earth.r + 0.02;
  const ends = Math.min(tip, face);
  const moonAt: Vec = [VIEW_AT[0] + off * SUN_R, VIEW_AT[1]];
  return [
    facets(
      [
        [
          [moon.x, y + moon.r],
          [face + 0.12, y + Math.min(halfAt(face), earth.r * 0.96)],
          [face + 0.12, y - Math.min(halfAt(face), earth.r * 0.96)],
          [moon.x, y - moon.r],
        ],
      ],
      HUE.half,
      { key: "halfShadow", opacity: 0.4 },
    ),
    facets(
      [
        [
          [moon.x, y + moon.r],
          [ends, y + Math.max(0.012, fullAt(ends))],
          [ends, y - Math.max(0.012, fullAt(ends))],
          [moon.x, y - moon.r],
        ],
      ],
      HUE.full,
      { key: "fullShadow" },
    ),
    sunDisc("sun", [sun.x, y], sun.r, false),
    halfLit("moon", [moon.x, y], moon.r),
    halfLit("earth", [earth.x, y], earth.r, true),
    dots([[earth.x - earth.r + 0.03, y, 0.07]], HUE.flag, { key: "spot" }),
    word("sunSaid", "Sun", [sun.x, y - 1.15], 0.28),
    word("moonSaid", "Moon", [moon.x, y + 0.42], 0.28),
    word("earthSaid", "Earth", [earth.x, y - 0.85], 0.28),
    word(
      "fullSaid",
      ring ? "the full shadow ends too soon" : "the full shadow: a small spot",
      [-3.1, y - 1.5],
      SMALL,
    ),
    word(
      "halfSaid",
      "around it, the half shadow: partial",
      [-3.1, y - 1.85],
      SMALL,
    ),
    facets([box(0.75, -1.75, 7.35, 2.75)], mix(HUE.dusk, "#0a1020", dark), {
      key: "viewSky",
    }),
    ...shown("corona", dark, () => [
      soft(
        [
          Array.from({ length: 48 }, (_, i): Vec => {
            const a = (i / 48) * TAU;
            const wide = libm.cos(a) * libm.cos(a);
            const long = 1.3 + 0.4 * wide * wide + 0.04 * libm.sin(7 * a + 1);
            return [
              VIEW_AT[0] + SUN_R * long * libm.cos(a),
              VIEW_AT[1] + SUN_R * long * libm.sin(a),
            ];
          }),
        ],
        "#e9eef7",
        { key: "glow", opacity: 0.35 },
      ),
      soft(
        [
          Array.from({ length: 36 }, (_, i): Vec => {
            const a = (i / 36) * TAU;
            const long = 1.16 + 0.13 * libm.cos(a) * libm.cos(a);
            return [
              VIEW_AT[0] + SUN_R * long * libm.cos(a),
              VIEW_AT[1] + SUN_R * long * libm.sin(a),
            ];
          }),
        ],
        "#f4f7fc",
        { key: "innerGlow", opacity: 0.75 },
      ),
    ]),
    dots([[...VIEW_AT, SUN_R]], HUE.ray, { key: "sunFace" }),
    dots([[...moonAt, moonR]], mix("#1c2740", "#05070d", dark), {
      key: "moonDisc",
    }),
    word(
      "viewSaid",
      dark > 0.5
        ? "fully covered: the Sun's corona shows"
        : ring && Math.abs(off) < 0.05
          ? "through eclipse glasses: a ring"
          : "through eclipse glasses",
      [4.05, -1.55],
      SMALL,
      "center",
      "#e6e4de",
    ),
    facets([box(-7.45, -2.92, 7.45, -2.05)], HUE.care, { key: "carePlate" }),
    word("care", CARE[0], [0, -2.37], 0.27, "center", INK),
    word("careToo", CARE[1], [0, -2.74], 0.27, "center", INK),
    note(
      "solarNote",
      "NASA on viewing safely, and on the eclipses. At right, sizes are true to each eclipse; at left, nothing is to scale.",
    ),
  ];
};

// ----- An eclipse of the Moon -------------------------------------------------------------------------

const SHADE_AT: Vec = [4.05, 0.5];
const SHADE_MOON = 0.43;
const shadeR = (): { full: number; half: number } => {
  const s = shadowsAt(EARTH_RADIUS, 384_400);
  const k = SHADE_MOON / MOON_RADIUS;
  return { full: s.full * k, half: s.half * k };
};
/** Where the Moon is in the shadow, from the shadow's middle. */
export const inShade = (step: number): Vec => {
  const { full } = shadeR();
  const deep = (depth: number): number =>
    full + SHADE_MOON - 2 * SHADE_MOON * depth;
  return step <= 1
    ? [lerp(-2.75, 0, clamp(step)), deep(DEPTH.partial)]
    : step < 1.5
      ? [5.5 * (step - 1), deep(DEPTH.partial)]
      : [5.5 * (step - 2), -deep(DEPTH.red)];
};
const lunar = ({ step }: MoonBuild): Element[] => {
  const { full, half } = shadeR();
  const p = inShade(step);
  const moonAt: Vec = [SHADE_AT[0] + p[0], SHADE_AT[1] + p[1]];
  const dim = covered(SHADE_MOON, [-p[0], -p[1]], full);
  const inside = Math.hypot(...p) + SHADE_MOON - full;
  const red = clamp(1 - inside / 0.1);
  const y = 0.55;
  const earth = { x: -5.1, r: 0.62 };
  const moonX = -1.55;
  const k = earth.r / EARTH_RADIUS;
  const s = shadowsAt(EARTH_RADIUS, 384_400);
  const end = -0.55;
  const along = (v: number): number =>
    lerp(earth.r, v * k, (end - earth.x) / (moonX - earth.x));
  const sideY = y + (p[1] / SHADE_MOON) * MOON_RADIUS * k;
  return [
    sunlight(-7.45, y, 1.9),
    facets(
      [
        [
          [earth.x, y + earth.r],
          [end, y + along(s.half)],
          [end, y - along(s.half)],
          [earth.x, y - earth.r],
        ],
      ],
      HUE.half,
      { key: "halfShadow", opacity: 0.4 },
    ),
    facets(
      [
        [
          [earth.x, y + earth.r],
          [end, y + along(s.full)],
          [end, y - along(s.full)],
          [earth.x, y - earth.r],
        ],
      ],
      HUE.full,
      { key: "fullShadow" },
    ),
    ...shown("redLight", ramp(step, 1.6, 1.95), () => [
      lines(
        ([1, -1] as const).map((way): Vec[] => [
          [-6.6, y + way * (earth.r + 0.05)],
          [earth.x, y + way * (earth.r + 0.05)],
          [moonX - 0.1, sideY + way * 0.08],
        ]),
        0.045,
        { key: "bent", stroke: "#e0683f" },
      ),
    ]),
    halfLit("earth", [earth.x, y], earth.r, true),
    globe({
      key: "moon",
      at: [moonX, sideY],
      r: MOON_RADIUS * k,
      tilt: 0,
      latitude: 0,
      sun: [-1, 0, 0],
      night: 0.8,
      surface: {
        ground: mix(HUE.ground, HUE.red, red),
        layers: [],
      },
    }),
    word("earthSaid", "Earth", [earth.x, y - 1.05], 0.28),
    word("moonSaid", "Moon", [moonX, y + 1.15], 0.28),
    word("fullSaid", "darker: the full shadow", [-3.3, y - 1.5], SMALL),
    word("halfSaid", "paler: the half shadow", [-3.3, y - 1.85], SMALL),
    facets([box(0.75, -2.3, 7.35, 2.75)], HUE.space, { key: "viewSky" }),
    dots([[...SHADE_AT, half]], HUE.half, { key: "halfRound", opacity: 0.35 }),
    dots([[...SHADE_AT, full]], "#2a1712", { key: "fullRound", opacity: 0.9 }),
    moonFace("moonFace", moonAt, SHADE_MOON, 180),
    ...(dim.length === 0
      ? []
      : [
          facets(
            [dim.map(([x, v]): Vec => [moonAt[0] + x, moonAt[1] + v])],
            mix("#2b0f0a", HUE.red, red),
            { key: "dimmed", opacity: lerp(0.86, 0.72, red) },
          ),
        ]),
    word(
      "viewSaid",
      "safe to look at with bare eyes",
      [4.05, -2.1],
      SMALL,
      "center",
      "#e6e4de",
    ),
    note(
      "lunarNote",
      "US National Weather Service, on looking; NASA's eclipse tables. At right the sizes are true; at left the distance isn't.",
    ),
  ];
};

// ----- Why not each month -----------------------------------------------------------------------------

const LINE_Y = 0.35;
const FAR = 6.35;
const YEAR = { x0: -6.6, x1: 7.35, y0: -2.05, y1: 2.35 } as const;
/** Every new and full moon of 2026, worked out: its day of the year, and how far above or below the Sun's path. */
export const SYZYGIES: readonly {
  readonly day: number;
  readonly full: boolean;
  readonly latitude: number;
}[] = (() => {
  const out: { day: number; full: boolean; latitude: number }[] = [];
  let before = moonOn(0.5).fromSun;
  for (let day = 0.5; day < 365.5; day += 0.25) {
    const next = moonOn(day + 0.25).fromSun;
    const wraps = next < before;
    if (wraps || (before < 180 && next >= 180)) {
      const turn = next - before + (wraps ? 360 : 0);
      const when = day + (0.25 * ((wraps ? 360 : 180) - before)) / turn;
      out.push({
        day: when,
        full: !wraps,
        latitude: moonOn(when).latitude,
      });
    }
    before = next;
  }
  return out;
})();
/** How close to level a new or full moon must be for an eclipse, in degrees, about: none of 2026's is near it. */
export const LEVEL = 1.3;
const level = ({ step }: MoonBuild): Element[] => {
  const k = FAR / 384_400;
  const lean = MOON_LEAN * (1 - clamp(step));
  const rise = FAR * libm.sin(lean * RAD);
  const run = FAR * libm.cos(lean * RAD);
  const [fresh, full]: [Vec, Vec] = [
    [-run, LINE_Y - rise],
    [run, LINE_Y + rise],
  ];
  const e = EARTH_RADIUS * k;
  const m = MOON_RADIUS * k;
  const s = shadowsAt(EARTH_RADIUS, 384_400);
  const x = (day: number): number => lerp(YEAR.x0, YEAR.x1, (day - 0.5) / 365);
  const y = (deg: number): number => lerp(YEAR.y0, YEAR.y1, (deg + 6) / 12);
  const isOne = (day: number): (typeof ECLIPSES)[number] | undefined =>
    ECLIPSES.find((c) => Math.abs(c.day - day) < 1.2);
  return [
    ...shown("side", 1 - ramp(step, 1.3, 1.6), () => [
      sunDisc("sun", [-7.2, LINE_Y], 0.17, false),
      lines(
        [
          [
            [-7.4, LINE_Y],
            [7.4, LINE_Y],
          ],
        ],
        0.02,
        { key: "line", opacity: 0.6 },
      ),
      facets(
        [
          [
            [0, LINE_Y + e],
            [7.4, LINE_Y + lerp(e, s.full * k, 7.4 / FAR)],
            [7.4, LINE_Y - lerp(e, s.full * k, 7.4 / FAR)],
            [0, LINE_Y - e],
          ],
        ],
        HUE.half,
        { key: "earthShadow", opacity: 0.75 },
      ),
      facets(
        [
          [
            [fresh[0], fresh[1] + m],
            [0, fresh[1] + 0.006],
            [0, fresh[1] - 0.006],
            [fresh[0], fresh[1] - m],
          ],
        ],
        HUE.half,
        { key: "moonShadow", opacity: 0.75 },
      ),
      lines([[fresh, full]], 0.035, { key: "path", stroke: HUE.facing }),
      halfLit("earth", [0, LINE_Y], e, true),
      dots(
        [
          [...fresh, Math.max(m, 0.045)],
          [...full, Math.max(m, 0.045)],
        ],
        HUE.ground,
        { key: "moons" },
      ),
      hoops(
        [
          [...fresh, 0.2],
          [...full, 0.2],
        ],
        HUE.facing,
        0.04,
        { key: "rings" },
      ),
      word("newSaid", "new moon", [-5.9, fresh[1] - 0.55], 0.28),
      word("fullSaid", "full moon", [5.9, full[1] + 0.37], 0.28),
      word("earthSaid", "Earth", [0, LINE_Y + 0.4], 0.28),
      word(
        "sunSaid",
        "the Sun, far to the left",
        [-7.35, LINE_Y + 0.42],
        SMALL,
        "left",
      ),
      word("shadowSaid", "Earth's shadow", [3.4, LINE_Y - 0.42], SMALL),
      word(
        "leanSaid",
        step < 0.5
          ? "the Moon's path, leaning 5 degrees"
          : "the same path, as its crossing faces the Sun",
        [0, LINE_Y - 1.25],
        0.28,
      ),
    ]),
    ...shown("yearOf", only(step, 2, 2), () => [
      facets([box(YEAR.x0, y(-LEVEL), YEAR.x1, y(LEVEL))], HUE.care, {
        key: "band",
        opacity: 0.3,
      }),
      ...[-5, 0, 5].map((v) =>
        word(
          `tick${v}`,
          v === 0 ? "level" : `${Math.abs(v)}° ${v > 0 ? "above" : "below"}`,
          [
            v === 0 ? YEAR.x0 - 0.12 : YEAR.x0 - 0.12,
            y(v) + (v === 0 ? -0.09 : v > 0 ? 0.3 : -0.47),
          ],
          SMALL,
          v === 0 ? "right" : "left",
        ),
      ),
      lines(
        [
          Array.from({ length: 366 * 2 }, (_, i): Vec => {
            const day = 0.5 + i / 2;
            return [x(day), y(moonOn(day).latitude)];
          }),
        ],
        0.025,
        { key: "wave", opacity: 0.55 },
      ),
      dots(
        SYZYGIES.filter((q) => !q.full).map(
          (q) => [x(q.day), y(q.latitude), 0.1] as const,
        ),
        HUE.dusk,
        { key: "newMoons" },
      ),
      hoops(
        SYZYGIES.filter((q) => !q.full).map(
          (q) => [x(q.day), y(q.latitude), 0.1] as const,
        ),
        HUE.up,
        0.03,
        { key: "newRims" },
      ),
      dots(
        SYZYGIES.filter((q) => q.full).map(
          (q) => [x(q.day), y(q.latitude), 0.11] as const,
        ),
        HUE.ray,
        { key: "fullMoons" },
      ),
      ...SYZYGIES.flatMap((q) => {
        const c = isOne(q.day);
        return c === undefined
          ? []
          : [
              hoops([[x(q.day), y(q.latitude), 0.2]], HUE.flag, 0.05, {
                key: `eclipse${c.said.replace(" ", "")}`,
              }),
              text(c.said, {
                key: `when${c.said.replace(" ", "")}`,
                at: [
                  x(q.day) + (c.of === "Sun" ? -0.28 : 0.28),
                  y(q.latitude) + (q.latitude > 0 ? 0.24 : -0.42),
                ],
                size: SMALL,
                fill: AXIS,
                align: c.of === "Sun" ? "right" : "left",
                halo: true,
              }),
            ];
      }),
      ...Array.from("JFMAMJJASOND", (c, i) =>
        word(`m${i}`, c, [lerp(YEAR.x0, YEAR.x1, (i + 0.5) / 12), -2.5], SMALL),
      ),
      dots([[-6.5, -2.86, 0.1]], HUE.dusk, { key: "newKey" }),
      hoops([[-6.5, -2.86, 0.1]], HUE.up, 0.03, { key: "newKeyRim" }),
      word("newKeySaid", "new moon", [-6.3, -2.95], SMALL, "left"),
      dots([[-4.6, -2.86, 0.11]], HUE.ray, { key: "fullKey" }),
      word("fullKeySaid", "full moon", [-4.4, -2.95], SMALL, "left"),
      hoops([[-2.75, -2.86, 0.14]], HUE.flag, 0.05, { key: "eclipseKey" }),
      word("eclipseKeySaid", "eclipse", [-2.5, -2.95], SMALL, "left"),
    ]),
    note(
      "levelNote",
      at(
        [
          "From the side, with the sizes, the distance and the lean all true: the dots in the rings are the Moon.",
          "From the side, with the sizes and the distance true: the dots in the rings are the Moon.",
          "Worked out, and the same four that the US Naval Observatory and NASA list.",
        ],
        step,
      ),
    ),
  ];
};

// ----- The tides --------------------------------------------------------------------------------------

const GLOBE: Vec = [-2.9, 0.1];
const GLOBE_R = 1.3;
/** How many times over the differences in pull are drawn. */
const EXAGGERATED = 12;
/** The water around Earth: a ring raised toward and away from the Moon, and the Sun. */
const waterLine = (
  c: Vec,
  r: number,
  lift: number,
  moonWay: number,
  moonPart: number,
  sunPart: number,
): Vec[] =>
  Array.from({ length: 72 }, (_, i): Vec => {
    const a = (i / 72) * TAU;
    const up =
      moonPart * libm.cos(2 * (a - moonWay)) + sunPart * libm.cos(2 * a);
    const s = r + lift * (1 + up);
    return [c[0] + s * libm.cos(a), c[1] + s * libm.sin(a)];
  });
const arrow = (from: Vec, long: number, width = 0.07): Vec[] => {
  const way = long < 0 ? -1 : 1;
  const [x, y] = from;
  const end = x + long;
  return [
    [x, y + width / 2],
    [end - way * 0.2, y + width / 2],
    [end - way * 0.2, y + width / 2 + 0.09],
    [end, y],
    [end - way * 0.2, y - width / 2 - 0.09],
    [end - way * 0.2, y - width / 2],
    [x, y - width / 2],
  ];
};
/** How much of the Moon's tide the Sun's is: about half (NOAA). */
export const SUN_TIDE = 0.46;
const tides = ({ step, day }: MoonBuild): Element[] => {
  const points = [-1, 0, 1].map((t): Vec => [GLOBE[0] + t * GLOBE_R, GLOBE[1]]);
  const pulls = [-1, 0, 1].map((t) => pullAt(t));
  const bulge = ramp(step, 0.45, 0.95);
  const pulling = 1 - ramp(step, 0.1, 0.42);
  const m = moonAfter(day);
  const moonWay = wayOf(m.fromSun);
  const C: Vec = [-4.5, 0.25];
  const moonSpot: Vec = [
    C[0] + 1.95 * libm.cos(moonWay),
    C[1] + 1.95 * libm.sin(moonWay),
  ];
  const X = (d: number): number => lerp(0.3, 7.3, d / 31);
  const Y = (v: number): number => lerp(-1.75, 2.1, v / 4);
  const d = day - 29.41 * Math.floor(day / 29.42);
  const coast = (key: keyof typeof COASTS, y0: number): Element[] => {
    const hx = (h: number): number => lerp(-5.9, 7.35, h / 72);
    const hy = (v: number): number => y0 + 0.5 * v;
    const top = Array.from({ length: 217 }, (_, i): Vec => {
      const h = i / 3;
      return [hx(h), hy(waterAt(key, h))];
    });
    return [
      facets([[...top, [7.35, hy(-0.6)], [-5.9, hy(-0.6)]]], HUE[key], {
        key: `${key}Water`,
      }),
      lines(
        [0, 2].map((v): Vec[] => [
          [-5.9, hy(v)],
          [7.35, hy(v)],
        ]),
        0.02,
        { key: `${key}Grid`, opacity: 0.4 },
      ),
      ...[0, 2].map((v) =>
        word(`${key}T${v}`, `${v} m`, [-6.02, hy(v) - 0.09], SMALL, "right"),
      ),
      word(
        `${key}Said`,
        COASTS[key].said,
        [-5.9, hy(key === "boston" ? 4 : 2.35)],
        0.28,
        "left",
        HUE[key],
      ),
    ];
  };
  return [
    ...shown("pulling", 1 - ramp(step, 1.3, 1.6), () => [
      facets([waterLine(GLOBE, GLOBE_R, 0.22, 0, 0.95 * bulge, 0)], HUE.water, {
        key: "water",
      }),
      halfLit("earth", GLOBE, GLOBE_R, true),
      moonFace("moon", [6.55, GLOBE[1]], 0.36, 180),
      word("moonSaid", "the Moon", [6.55, GLOBE[1] - 0.72], 0.28),
      word(
        "earthSaid",
        "Earth, from over the North Pole",
        [GLOBE[0], -2.15],
        SMALL,
      ),
      ...shown("pulls", pulling, () => [
        facets(
          points.map((p, i) =>
            arrow(p, 1.15 * (1 + EXAGGERATED * (pulls[i]! - 1)), 0.1),
          ),
          HUE.facing,
          { key: "arrows" },
        ),
        word(
          "farPull",
          `${(100 * (1 - pulls[0]!)).toFixed(1)}% less`,
          [GLOBE[0] - GLOBE_R - 0.95, GLOBE[1] - 0.09],
          0.28,
        ),
        word(
          "nearPull",
          `${(100 * (pulls[2]! - 1)).toFixed(1)}% more`,
          [GLOBE[0] + GLOBE_R + 2.75, GLOBE[1] - 0.09],
          0.28,
        ),
      ]),
      ...shown("left", bulge, () => [
        facets(
          [
            arrow([GLOBE[0] + GLOBE_R + 0.5, GLOBE[1]], 0.75, 0.1),
            arrow([GLOBE[0] - GLOBE_R - 0.5, GLOBE[1]], -0.75, 0.1),
          ],
          HUE.facing,
          { key: "apart" },
        ),
        word(
          "nearSaid",
          "pulled more",
          [GLOBE[0] + GLOBE_R + 1.2, GLOBE[1] + 0.35],
          0.28,
          "left",
        ),
        word(
          "farSaid",
          "left behind",
          [GLOBE[0] - GLOBE_R - 1.25, GLOBE[1] + 0.35],
          0.28,
        ),
      ]),
    ]),
    ...shown("springNeap", only(step, 2, 3), () => [
      sunlight(-7.45, C[1], 1.7),
      hoops([[...C, 1.95]], HUE.plate, 0.03, { key: "orbit" }),
      facets(
        [waterLine(C, 0.72, 0.19, moonWay, 0.64, 0.64 * SUN_TIDE)],
        HUE.water,
        { key: "water" },
      ),
      halfLit("earth", C, 0.72, true),
      halfLit("moon", moonSpot, 0.22),
      lines(
        [0, 1, 2, 3, 4].map((v): Vec[] => [
          [X(0), Y(v)],
          [X(31), Y(v)],
        ]),
        0.02,
        { key: "grid", opacity: 0.35 },
      ),
      ...[0, 2, 4].map((v) =>
        word(`t${v}`, `${v} m`, [X(0) - 0.12, Y(v) - 0.09], SMALL, "right"),
      ),
      word(
        "rangeSaid",
        "Boston: from low water to high, each day",
        [X(0), 2.5],
        SMALL,
        "left",
      ),
      dots(
        BOSTON_RANGE.map((v, i) => [X(i + 0.5), Y(v), 0.07] as const),
        HUE.boston,
        { key: "ranges" },
      ),
      lines(
        [
          [
            [X(d), Y(0)],
            [X(d), Y(4)],
          ],
        ],
        0.03,
        { key: "todayLine", opacity: 0.6 },
      ),
      ...PHASES.slice(0, 5).map((p, i) =>
        moonFace(`phase${i}`, [X(p.day + 0.27), Y(0) - 0.25], 0.15, 90 * i),
      ),
      word("phaseSaid", phaseName(m.fromSun), [C[0], -2.15], 0.28),
      days(day),
    ]),
    ...shown("coasts", only(step, 3, 3), () => [
      ...coast("boston", 0.55),
      ...coast("pensacola", -2.05),
      ...[0, 1, 2].map((k) =>
        word(
          `day${k}`,
          `August ${12 + k}`,
          [lerp(-5.9, 7.35, (k + 0.5) / 3), -2.72],
          SMALL,
        ),
      ),
      lines(
        [1, 2].map((k): Vec[] => [
          [lerp(-5.9, 7.35, k / 3), -2.75],
          [lerp(-5.9, 7.35, k / 3), 2.1],
        ]),
        0.02,
        { key: "nights", opacity: 0.4 },
      ),
    ]),
    note(
      "tidesNote",
      at(
        [
          "Worked out from the distance. The differences are drawn 12 times over, and the Moon is far too near.",
          "A sketch. Islands in mid-ocean have tides of a meter or less, and the bulges run a little ahead of the Moon.",
          "NOAA's tide predictions for August 12 to September 11, 2026, a month that has passed. The bulges are a sketch.",
          "NOAA's tide predictions for 2026, in Greenwich time, both to one scale, over the lowest usual water.",
        ],
        step,
      ),
    ),
  ];
};

// ----- The scale --------------------------------------------------------------------------------------

const ROW = 0.95;
/** Scene units to a kilometer along the row. */
export const PER_KM = 13 / 384_400;
const scale = ({ day }: MoonBuild): Element[] => {
  const m = moonAfter(day);
  const r = EARTH_RADIUS * PER_KM;
  const x0 = -6.75;
  const moonX = x0 + m.distance * PER_KM;
  const wide = 2 * r;
  const fit = Math.floor(
    (m.distance - EARTH_RADIUS - MOON_RADIUS) / (2 * EARTH_RADIUS),
  );
  const thousands = (v: number): string =>
    (Math.round(v / 1000) * 1000).toLocaleString("en-US");
  const big = 1.0;
  return [
    hoops(
      Array.from(
        { length: fit },
        (_, i) => [x0 + wide * (i + 1), ROW, r * 0.96] as const,
      ),
      HUE.plate,
      0.02,
      { key: "between", opacity: 0.7 },
    ),
    halfLit("earth", [x0, ROW], r, true),
    halfLit("moon", [moonX, ROW], MOON_RADIUS * PER_KM),
    word("earthSaid", "Earth", [x0, ROW + 0.42], 0.28),
    word("moonSaid", "Moon", [moonX, ROW + 0.42], 0.28),
    word(
      "farSaid",
      `that day: ${thousands(m.distance)} kilometers`,
      [0, ROW + 0.42],
      0.34,
    ),
    globe({
      key: "earthBig",
      at: [-5.6, -1.2],
      r: big,
      tilt: 0,
      latitude: 15,
      longitude: 15,
      sun: [0, 0, 1],
      night: 0,
    }),
    moonFace("moonBig", [-3.95, -1.2], (big * MOON_RADIUS) / EARTH_RADIUS, 180),
    word(
      "sizeOne",
      "Side by side, the Moon is a little over a quarter as wide as Earth.",
      [-3.1, -0.75],
      0.28,
      "left",
    ),
    word(
      "sizeTwo",
      "Its distance changes in a month, from about 363,000 to 406,000",
      [-3.1, -1.25],
      0.28,
      "left",
    ),
    word(
      "sizeThree",
      "kilometers on average. Its light takes about 1.3 seconds to reach us.",
      [-3.1, -1.63],
      0.28,
      "left",
    ),
    days(day),
    note(
      "scaleNote",
      "NASA's Moon and Earth fact sheets, from middle to middle. The day's distance is worked out. Below, both are magnified.",
    ),
  ];
};

// ----- The whole --------------------------------------------------------------------------------------

export interface MoonBuild {
  readonly shows: MoonView;
  readonly step: number;
  readonly day: number;
  readonly outline?: string | undefined;
}
const DRAW: Readonly<Record<MoonView, (b: MoonBuild) => Element[]>> = {
  phases,
  shadow,
  face,
  solar,
  lunar,
  level,
  tides,
  scale,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "earth",
  "moon",
  "northFace",
  "southFace",
  "guess",
  "towardUs",
  "awayFromUs",
  "viewSky",
  "pulling",
  "springNeap",
  "coasts",
  "side",
  "yearOf",
  "earthBig",
  "moonBig",
];
const INKED = [
  "ground",
  "ocean",
  "viewSky",
  "water",
  "fullMoons",
  "sunFace",
  "fullKey",
  "bostonWater",
  "pensacolaWater",
];
export const drawMoon = (b: MoonBuild): Element[] => [
  group(
    { key: "moonDrawn", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const MOON_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: MoonView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  moon: VIEW(
    "phases",
    ', the default, and with every view but "level" and "tides" at step 3',
  ),
  earth: VIEW(
    "phases",
    ', the default, and with every view but "level" at step 2 and "tides" at step 3',
  ),
  orbit: VIEW("phases", ', the default, and with "shadow" and "face"'),
  facing: VIEW("phases", ", the default"),
  northFace: VIEW("phases", ', the default, and with "shadow"'),
  southFace: VIEW("phases", ", the default"),
  month: VIEW("phases", ', the default, and with "shadow", "face" and "scale"'),
  earthShadow: VIEW("shadow", ', and with "level" at steps 0 and 1'),
  guess: VIEW("shadow"),
  flag: VIEW("face"),
  towardUs: VIEW("face"),
  awayFromUs: VIEW("face"),
  sunFace: VIEW("solar"),
  moonDisc: VIEW("solar"),
  corona: VIEW("solar", " at step 1"),
  carePlate: VIEW("solar"),
  fullShadow: VIEW("solar", ', and with "lunar"'),
  halfShadow: VIEW("solar", ', and with "lunar"'),
  moonFace: VIEW("lunar"),
  path: VIEW("level", " at steps 0 and 1"),
  wave: VIEW("level", " at step 2"),
  pulls: VIEW("tides", " at step 0"),
  water: VIEW("tides", " from step 0 to 2"),
  ranges: VIEW("tides", " at step 2"),
  coasts: VIEW("tides", " at step 3"),
  between: VIEW("scale"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "phases" the Moon going around, its face from the north and the south, and when it is up; "shadow" that Earth's shadow doesn't make the phases; "face" why we see one side; "solar" an eclipse of the Sun; "lunar" an eclipse of the Moon; "level" why there isn't one each month; "tides" two bulges, spring and neap, and real coasts; "scale" how far it is. */
  shows: z.enum(MOON_VIEWS).default("phases"),
  /** "shadow": 0 the guess, 1 where the shadow is. "face": 0 as it is, 1 a Moon that doesn't turn. "solar": 0 partial, 1 total, 2 a ring. "lunar": 0 before, 1 almost covered, 2 covered and red. "level": 0 most months, 1 lined up, 2 all of 2026. "tides": 0 the pull, 1 two bulges, 2 spring and neap, 3 two coasts. The others have one picture. */
  step: z.number().default(0),
  /** Days from the new moon of August 12, 2026, 0 to 59: 7.4 is first quarter, 15.4 full, 22.6 last quarter, 29.4 new again. It moves "phases", "shadow", "face", "scale" and "tides" at step 2. */
  day: z.number().min(0).max(59).default(4),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): MoonBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      last === 0
        ? `"shows": "${p.shows}" has one picture, so "step" is 0, and not ${p.step}: move "day"`
        : `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    day: p.day,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Moon = component({
  describe:
    "The Moon: its phases through a month from both halves of the world, why we see one side, eclipses of the Sun and the Moon, tides, and how far it is.",
  props,
  presets: "asset",
  render: (p: Props) => drawMoon(buildOf(p)),
  bounds: () => MOON_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawMoon(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
