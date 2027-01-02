/**
 * Forces, motion and gravity (notebooks/assets.md, "Forces and motion"),
 * in eight views, by "shows":
 *
 * - "keep": things keep going: one puck on rough ground, on ice and in
 *   space, and what a steady speed needs (0 to 2);
 * - "push": one push on three masses, and speed, velocity and
 *   acceleration (0 to 1);
 * - "pairs": forces come in pairs: a swimmer, a rocket, and a book on a
 *   table, whose weight and the table's push are not one (0 to 2);
 * - "fall": a hammer and a feather with air and without, and how fast a
 *   person, a cat and an ant fall at most (0 to 2);
 * - "weight": one mass on three worlds, and why astronauts float (0 to 2);
 * - "gravity": the pull between any two things, by distance, and Newton's
 *   cannon (0 to 2);
 * - "friction": what it is, holding and sliding, and what a wheel needs it
 *   for (0 to 2);
 * - "crash": the same change of momentum in less time or more (0 to 1).
 *
 * Every motion is worked out from the laws in force-laws.ts at the time
 * "t", and every arrow with a number is to the scale its picture gives.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import * as A from "./force-art.ts";
import * as F from "./force-laws.ts";
import type { Vec } from "./geometry.ts";
import { Insect } from "./insect.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { Person } from "./person.ts";
import { hashed } from "./plant-geom.ts";
import { Quadruped } from "./quadruped.ts";
import { drawnKeys } from "./unseen.ts";
import { world } from "./world-flat.ts";

export const FORCE_VIEWS = [
  "keep",
  "push",
  "pairs",
  "fall",
  "weight",
  "gravity",
  "friction",
  "crash",
] as const;
export type ForceView = (typeof FORCE_VIEWS)[number];
export const LAST: Readonly<Record<ForceView, number>> = {
  keep: 2,
  push: 1,
  pairs: 2,
  fall: 2,
  weight: 2,
  gravity: 2,
  friction: 2,
  crash: 1,
};
/** The time each step shows, in seconds, when none is given: minutes for the Space Station. */
export const TIMES: Readonly<Partial<Record<ForceView, readonly number[]>>> = {
  keep: [3, 3, 0],
  push: [2, 1],
  fall: [0.8, 6, 3],
  weight: [0, 0, 12],
};

export const HUE = {
  pull: "#4a86c8",
  push: "#d1553d",
  grip: "#4f9a5e",
  speed: "#e08a2c",
  /** The same two on a picture of a place, where they need more strength. */
  speedOn: "#e0761a",
  gripOn: "#2f8a4a",
  seconds: "#d9641a",
  puck: "#6d7684",
  rough: "#a39a8c",
  ice: "#a9cfe6",
  night: "#1c2b45",
  pale: "#e8ecf4",
  wall: "#b9a88c",
  wood: "#b98a58",
  cover: "#8c5a9e",
  cart: "#6d8fb5",
  block: "#c9a46a",
  steel: "#9aa3b0",
  tire: "#4d535d",
  flame: "#f0a04a",
  stopped: "#dd8573",
  mark: "#d1495b",
  plate: "#8f9aa8",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
const TAU = 2 * Math.PI;
type Align = "left" | "center" | "right";

// ----- What is known ----------------------------------------------------------------------------------

/** How hard rubber grips as it slides, as a share of the weight on it: the University of California, San Diego, and Physics World for ice. */
export const GRIP = { dry: 0.8, wet: 0.25, ice: 0.1, holds: 1 } as const;
/** The puck, in kilograms, and what it is let go at, in meters a second. */
export const PUCK = { mass: 0.2, speed: 10 } as const;
/** A person in all of these, in kilograms. */
export const BODY = 70;
/** What a hammer and a feather weigh and how they meet the air: NASA on Apollo 15, and its shape of a flat plate. */
export const DROPPED = {
  hammer: F.mostSpeed(1.32, 0.008, 1.28),
  feather: F.mostSpeed(0.001, 0.006, 1.28),
} as const;
export const DROP = 5;
/** How fast each falls at most, in meters a second: Pidokrajt, Bischoff and Tschinkel. */
export const MOST = {
  person: 200 / 3.6,
  cat: F.mostSpeed(4, 0.075, 0.8),
  ant: 0.53,
} as const;
/** Surface gravity: NASA's fact sheets, Jupiter's at its cloud tops. */
export const WORLDS_PULL = { earth: 9.8, moon: 1.62, jupiter: 25.9 } as const;
/** How hard a swimmer pushes off a wall at most, in newtons: David and others 2022, both groups near this. */
export const WALL_PUSH = 1050;
/** NASA's Space Launch System at launch, in newtons: 8.8 and 5.75 million pounds. */
export const ROCKET = {
  thrust: 8.8e6 * 4.448_22,
  weight: 5.75e6 * 4.448_22,
} as const;
/** The Space Station's height, in kilometers. */
export const STATION = 420;
/** A crash test, as an example: from 50 kilometers an hour, the car's front giving way by 60 centimeters, and a stop in 5. */
export const CRASH = { speed: 50 / 3.6, front: 0.6, hard: 0.05 } as const;

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [string, string, string];
const SAID: Readonly<Record<ForceView, readonly Said[]>> = {
  keep: [
    [
      "Things keep going until something stops them",
      "One rubber puck, let go three times at the same speed. Nothing pushes it along after that.",
      "The ground stops it by friction, and ice by less. In space nothing does, so it goes on and on.",
    ],
    [
      "A push changes motion. It isn't what keeps it going",
      "Each line is a puck's speed. It falls only as fast as friction pushes back, and with none it stays level.",
      "This is Newton's first law, or inertia. Most people expect the opposite, since here there's always friction.",
    ],
    [
      "Why a car needs its engine, then",
      "At a steady speed the road pushes the car forward just as hard as the air and the tires hold it back.",
      "So no force is left over, just as for a car that is parked. Left alone, a thing keeps its speed, or stays still.",
    ],
  ],
  push: [
    [
      "One push, three masses",
      "The same push gives twice the mass half the acceleration: force = mass × acceleration.",
      "Acceleration is how much speed is gained each second. This is Newton's second law.",
    ],
    [
      "Speed, velocity and acceleration",
      "This car is seen from above. Its speed never changes, but its velocity does, since that includes the way it goes.",
      "Any change of velocity is acceleration: speeding up, slowing down, or turning. All three take a force.",
    ],
  ],
  pairs: [
    [
      "Every push is a pair of pushes",
      "The swimmer pushes the wall. The wall pushes the swimmer just as hard, the other way, and off they go.",
      "The two don't cancel, because they are on different things. Only forces on one thing can cancel.",
    ],
    [
      "A rocket pushes gas, and gas pushes the rocket",
      "It throws hot gas down very fast, and the gas pushes the rocket up just as hard.",
      "It needs no ground or air to push against, so it works in space too.",
    ],
    [
      "A book on a table: which forces are a pair?",
      "The book's weight and the table's push are equal, but they aren't a pair: both are on the book.",
      "A pair is one pull or push seen from both ends. The other half of the book's weight is its pull on the Earth.",
    ],
  ],
  fall: [
    [
      "A hammer and a feather",
      "With no air, heavy and light fall alike: the Earth pulls harder on more mass, but more mass is harder to move.",
      "In air the feather is held up, since its weight is so little beside the air's push. The hammer hardly notices.",
    ],
    [
      "How fast things fall at most",
      "The air pushes back harder the faster you fall, until it holds you to one speed: your terminal velocity.",
      "Small things have more surface for their weight, so they fall slowly. An ant can land from any height unhurt.",
    ],
    [
      "Why the speed stops growing",
      "At first there is only weight. As the skydiver speeds up, the air's push grows, until it equals the weight.",
      "Then no force is left over, and the speed stays the same. Falling at a steady speed is balance, too.",
    ],
  ],
  weight: [
    [
      "Mass stays the same. Weight depends on where you are",
      "Mass is how much of you there is, and how hard you are to move. Weight is how hard a world pulls on you.",
      "So a person of 70 kilograms is 70 kilograms anywhere, but is pulled hardest on Jupiter and least on the Moon.",
    ],
    [
      "There is gravity at the Space Station",
      "It is 420 kilometers up. The Earth's pull there is still nearly nine tenths of what it is on the ground.",
      "So astronauts don't float because gravity is gone. To get away from most of it takes thousands of kilometers.",
    ],
    [
      "Astronauts float because they are falling",
      "The Station goes sideways so fast that as it falls, the round Earth curves away under it. It never lands.",
      "Everything inside falls with it, so nothing presses on a floor. A scale would read zero, though they have weight.",
    ],
  ],
  gravity: [
    [
      "Everything pulls on everything",
      "Two people a meter apart do pull on each other, but far too little to feel. It takes a mass like the Earth's.",
      "And the pull goes both ways: you pull the Earth up just as hard as it pulls you down.",
    ],
    [
      "Twice as far, a quarter of the pull",
      "The pull goes down with the distance times itself, counted from the middle of the Earth.",
      "It gets weaker and weaker, but it never stops. At the Moon it is 1/3,600, and that holds the Moon.",
    ],
    [
      "Newton's cannon: falling all the way around",
      "Fire a ball from very high up, with no air. Faster, and it lands farther off, as the Earth curves away.",
      "Fast enough, and it falls around the Earth and never lands. That is what an orbit is.",
    ],
  ],
  friction: [
    [
      "What friction is",
      "Even smooth things touch only at their highest points. There they press, catch and stick a little.",
      "To slide, they must drag and break free, over and over. That push back is friction, and it makes heat.",
    ],
    [
      "It holds, and then it slides",
      "Pull a little, and friction pulls back just as hard, so nothing moves. It gives only as much as it must.",
      "Past the most it can hold, the block slides, and sliding friction is less. So starting is the hard part.",
    ],
    [
      "A wheel needs friction",
      "The tire pushes the road back, and the road pushes the car forward. With no grip the wheel only spins.",
      "Brakes need it too. When tires slide, here is how far a car goes before it stops, from 50 kilometers an hour.",
    ],
  ],
  crash: [
    [
      "The same stop, in less time or more",
      "Momentum is mass times speed. To stop takes away all of it, and a force does that over time.",
      "The colored box is always the same size: twice the time, half the force. That is why soft landings are soft.",
    ],
    [
      "What a seat belt does",
      "The car's front folds, so the car takes longer to stop. A belt ties you to the car, so you take as long as it does.",
      "Without one you keep going, at the same speed, until something in front stops you in a few centimeters.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = ({ shows, step }: ForceBuild): Element[] =>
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
const figures = (v: number, places = 0): string =>
  v.toLocaleString("en-US", {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  });
/** A number to so many figures. */
const near = (v: number, n = 2): string => {
  if (v === 0) {
    return "0";
  }
  const p = libm.pow(10, n - 1 - Math.floor(libm.log10(Math.abs(v)) + 1e-9));
  return (Math.round(v * p) / p).toLocaleString("en-US", {
    maximumSignificantDigits: n,
  });
};
/** Words on the night. */
const lit = (
  key: string,
  s: string,
  where: Vec,
  size: number = SMALL,
  align: Align = "center",
): Element => text(s, { key, at: where, size, fill: HUE.pale, align });

// ----- Arrows, people and things -----------------------------------------------------------------------

/** An arrow from a point, so long a way: its head within its length, and nothing where there is no force. */
const arrow = (
  key: string,
  from: Vec,
  way: Vec,
  long: number,
  color: string,
  width = 0.085,
): Element[] => {
  if (long < 0.015) {
    return [];
  }
  const d = Math.hypot(way[0], way[1]) || 1;
  const [u, v] = [way[0] / d, way[1] / d];
  const to: Vec = [from[0] + long * u, from[1] + long * v];
  const h = Math.min(3 * width, 0.75 * long);
  const barb = (side: 1 | -1): Vec => [
    to[0] - h * (u + 0.7 * side * v),
    to[1] - h * (v - 0.7 * side * u),
  ];
  return [
    lines(
      [
        [from, to],
        [barb(1), to, barb(-1)],
      ],
      Math.min(width, 0.5 * long),
      { key, stroke: color },
    ),
  ];
};
/** The length that stands for an amount, said. */
const scaleBar = (
  key: string,
  where: Vec,
  long: number,
  said: string,
): Element =>
  group({ key }, [
    lines(
      [
        [where, [where[0] + long, where[1]]],
        [
          [where[0], where[1] - 0.07],
          [where[0], where[1] + 0.07],
        ],
        [
          [where[0] + long, where[1] - 0.07],
          [where[0] + long, where[1] + 0.07],
        ],
      ],
      0.03,
      { key: "bar" },
    ),
    word(
      "said",
      said,
      [where[0] + long + 0.15, where[1] - 0.09],
      SMALL,
      "left",
    ),
  ]);
const SHIRTS = { one: "#4f8fa8", two: "#b5683f" } as const;
/** A person, their middle at a point, `tall` high, turned so many degrees. */
const body = (
  key: string,
  where: Vec,
  tall: number,
  build: Readonly<Record<string, unknown>> = {},
  turned = 0,
): Element =>
  group(
    { key, at: [...where], rotate: turned, scale: tall / 3.2 },
    borrowed(`forces ${JSON.stringify(build)}`, Person, {
      color: SHIRTS.one,
      skin: "tan",
      hair: "short",
      hairColor: "brown",
      ...build,
    }),
  );
const CAT = {
  legs: "long",
  head: "round",
  ears: "pointy",
  tail: "brush",
  feet: "paws",
  whiskers: true,
  markings: "stripes",
  modeled: true,
  muzzleEnd: "pad",
  pupil: "slit",
  iris: "#b9b445",
  proportions: {
    height: 0.72,
    length: 0.92,
    girth: 0.74,
    neck: 0.8,
    neckWidth: 0.75,
    head: 0.86,
    snout: 0.36,
    jaw: 1,
    muzzle: 0.72,
    tail: 1.15,
    tailWidth: 0.62,
    limbs: 0.72,
    taper: 0.5,
    belly: -0.06,
    ears: 0.9,
    eyes: 1.25,
    rise: 52,
    tilt: 4,
  },
  pose: "run",
  runs: "rotary",
  color: "#9a8b78",
  accent: "#4a3f35",
  belly: "#d9cfc0",
  muzzleColor: "#e6dccd",
} as const;
const ANT = {
  antennae: "elbowed",
  mouth: "mandibles",
  wings: "none",
  waist: "node",
  abdomen: "oval",
  color: "#a2401f",
  abdomenColor: "#5a3a2c",
  legs: "#8a3b20",
  view: "above",
} as const;
/** Drawn once, before any scene is: an insect keeps its parts by the scene it is in. */
const ANT_DRAWN = borrowed("forces ant", Insect, ANT);
/** A car from the side, its wheels on a line, facing right. `folds` is how far its front has given way, and `open` shows the inside. */
const car = (
  key: string,
  [x, y]: Vec,
  k: number,
  { folds = 0, open = false }: { folds?: number; open?: boolean } = {},
): Element => {
  const nose = 2.0 - folds;
  const q = (px: number, py: number): Vec => [x + k * px, y + k * py];
  return group({ key }, [
    facets(
      [
        [
          q(-2, 0.38),
          q(-1.98, 0.95),
          q(-1.25, 1.02),
          q(-0.8, 1.55),
          q(0.45, 1.55),
          q(1.02, 1.0),
          q(nose - 0.15, 0.88),
          q(nose, 0.62),
          q(nose, 0.38),
        ],
      ],
      "#c4605a",
      { key: "shell" },
    ),
    facets(
      [[q(-1.02, 1.04), q(-0.68, 1.44), q(0.38, 1.44), q(0.78, 1.04)]],
      open ? "#eef1f4" : "#b9d4e2",
      { key: "glass" },
    ),
    dots(
      [
        [...q(-1.2, 0.36), 0.36 * k],
        [...q(Math.min(1.2, nose - 0.42), 0.36), 0.36 * k],
      ],
      HUE.tire,
      { key: "tires" },
    ),
    dots(
      [
        [...q(-1.2, 0.36), 0.17 * k],
        [...q(Math.min(1.2, nose - 0.42), 0.36), 0.17 * k],
      ],
      HUE.steel,
      { key: "hubs" },
    ),
  ]);
};

// ----- Things keep going ------------------------------------------------------------------------------

const TRACK = { x0: -5.7, x1: 7.25, long: 60 } as const;
/** Where a distance in meters is along the pucks' tracks. */
export const onTrack = (m: number): number =>
  lerp(TRACK.x0, TRACK.x1, m / TRACK.long);
export const GROUNDS = [
  {
    key: "onGround",
    said: "on concrete",
    grip: GRIP.dry,
    place: { x0: -7.45, x1: 7.45, y0: 0.76, y1: 2.24 },
  },
  {
    key: "onIce",
    said: "on ice",
    grip: GRIP.ice,
    place: { x0: -7.45, x1: 7.45, y0: -0.8, y1: 0.68 },
  },
  {
    key: "inSpace",
    said: "in space",
    grip: 0,
    place: { x0: -7.45, x1: 7.45, y0: -2.36, y1: -0.88 },
  },
] as const;
/** Newtons to a scene unit, for the puck's friction; and meters a second, for its speed. */
export const PUCK_FORCE = 1.25;
export const PUCK_SPEED = 8;
const pucks = (t: number): Element[] => [
  ...GROUNDS.map(({ key, said, grip, place }, row) => {
    const now = F.slide(PUCK.speed, grip, t);
    const y = place.y0 + (row === 2 ? 0.66 : 0.56);
    const x = onTrack(now.far);
    const gone = clamp((TRACK.long - 6 - now.far) / 2);
    const stops = grip === 0 ? Infinity : F.stopsIn(PUCK.speed, grip);
    const moving = now.fast > 0.01;
    const marks = Array.from(
      { length: Math.floor(t + 1e-9) + 1 },
      (_, s) => F.slide(PUCK.speed, grip, s).far,
    ).filter((m, i, all) => m <= 58 && (i === 0 || m > all[i - 1]! + 0.01));
    const ink = row === 2 ? HUE.pale : INK;
    const written = (k: string, what: string, at_: Vec, align: Align) =>
      text(what, { key: k, at: at_, size: 0.28, fill: ink, align });
    return group({ key }, [
      group(
        { key: "place" },
        row === 0
          ? A.yard(place)
          : row === 1
            ? A.rink(place)
            : A.openSpace(place, HUE.night),
      ),
      dots(
        marks.map((m) => [onTrack(m), place.y0 + 0.17, 0.05] as const),
        HUE.seconds,
        { key: "seconds" },
      ),
      ...shown("puckNow", gone, () => [
        A.hockeyPuck(
          "puck",
          [x, y],
          ["#6f6a60", "#7fa6bf", undefined][row],
          row === 2 ? 13 : 0,
        ),
        ...arrow(
          "friction",
          [x - 0.4, y],
          [-1, 0],
          moving ? (grip * PUCK.mass * F.G) / PUCK_FORCE : 0,
          HUE.gripOn,
          0.1,
        ),
        ...arrow(
          "speed",
          [x + 0.4, y],
          [1, 0],
          now.fast / PUCK_SPEED,
          HUE.speedOn,
          0.1,
        ),
      ]),
      written("said", said, [-7.25, place.y1 - 0.34], "left"),
      written(
        "goes",
        moving
          ? `${near(now.far)} meters off, at ${figures(now.fast, 1)} meters a second`
          : `stopped, after ${near(stops)} meters`,
        [7.25, place.y1 - 0.34],
        "right",
      ),
    ]);
  }),
  word(
    "timeSaid",
    `After ${figures(t, 1)} seconds`,
    [-7.45, 2.5],
    0.32,
    "left",
  ),
  scaleBar(
    "speedScale",
    [-7.35, -2.72],
    1,
    "speed (orange): 8 meters a second",
  ),
  scaleBar("forceScale", [-1.6, -2.72], 0.8, "friction (green): 1 newton"),
  word("markSaid", "a dot for each second", [4.4, -2.81], SMALL, "left"),
];
const SPEEDS = { x0: -6.35, x1: 1.2, y0: -2.15, y1: 2.3 } as const;
/** Where a time and a speed are on the pucks' chart. */
export const onSpeeds = (t: number, fast: number): Vec => [
  lerp(SPEEDS.x0, SPEEDS.x1, t / 12),
  lerp(SPEEDS.y0, SPEEDS.y1, fast / 11),
];
const SPEED_HUES = ["#8a7f6e", "#5f9fc4", "#8f7fc4"] as const;
const speeds = (t: number): Element[] => [
  lines(
    [
      [onSpeeds(0, 0), onSpeeds(12, 0)],
      [onSpeeds(0, 0), onSpeeds(0, 11)],
      ...[5, 10].map((v): Vec[] => [onSpeeds(0, v), onSpeeds(12, v)]),
    ],
    0.014,
    { key: "speedGrid", opacity: 0.55 },
  ),
  ...GROUNDS.map(({ key, grip }, i) => {
    const stops = grip === 0 ? 12 : PUCK.speed / (grip * F.G);
    return lines(
      [
        [
          onSpeeds(0, PUCK.speed),
          onSpeeds(Math.min(12, stops), F.slide(PUCK.speed, grip, stops).fast),
        ],
      ],
      0.07,
      { key: `${key}Line`, stroke: SPEED_HUES[i]! },
    );
  }),
  dots(
    GROUNDS.map(
      ({ grip }) =>
        [
          ...onSpeeds(
            Math.min(t, 12),
            F.slide(PUCK.speed, grip, Math.min(t, 12)).fast,
          ),
          0.1,
        ] as const,
    ),
    HUE.mark,
    { key: "speedNow" },
  ),
  word(
    "lineGround",
    "concrete",
    [onSpeeds(1.15, 0)[0], onSpeeds(0, 3.6)[1]],
    0.27,
    "left",
  ),
  word(
    "lineIce",
    "ice",
    [onSpeeds(7.1, 0)[0], onSpeeds(0, 3.9)[1]],
    0.27,
    "left",
  ),
  word(
    "lineSpace",
    "space",
    [onSpeeds(8.6, 0)[0], onSpeeds(0, 10.3)[1]],
    0.27,
    "left",
  ),
  ...[0, 5, 10].map((v) =>
    word(
      `fast${v}`,
      String(v),
      [SPEEDS.x0 - 0.12, onSpeeds(0, v)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  ...[0, 4, 8, 12].map((v) =>
    word(`at${v}`, String(v), [onSpeeds(v, 0)[0], SPEEDS.y0 - 0.34], SMALL),
  ),
  word("fastAxis", "meters a second", [SPEEDS.x0 - 0.35, 2.48], SMALL, "left"),
  word("timeAxis", "seconds", [-2.6, SPEEDS.y0 - 0.62], SMALL),
  word("sayOne", "With no force on it, a thing", [1.9, 2.05], 0.28, "left"),
  word("sayTwo", "at rest stays at rest, and a", [1.9, 1.65], 0.28, "left"),
  word("sayThree", "thing that moves goes on,", [1.9, 1.25], 0.28, "left"),
  word("sayFour", "straight, at the same speed.", [1.9, 0.85], 0.28, "left"),
  word(
    "spaceOne",
    "Voyager 1 left the Earth in 1977.",
    [1.9, 0.05],
    0.28,
    "left",
  ),
  word("spaceTwo", "It is still going, by some", [1.9, -0.35], 0.28, "left"),
  word(
    "spaceThree",
    "60,000 kilometers each hour.",
    [1.9, -0.75],
    0.28,
    "left",
  ),
  word(
    "massOne",
    "More mass has more inertia: it is",
    [1.9, -1.55],
    0.28,
    "left",
  ),
  word("massTwo", "harder to start, stop or turn.", [1.9, -1.95], 0.28, "left"),
];
const steady = (): Element[] => {
  const y = -1.3;
  return [
    facets([box(-7.45, y - 0.3, 7.45, y)], HUE.rough, { key: "road" }),
    car("steadyCar", [-3.6, y], 0.95),
    car("parkedCar", [4.5, y], 0.95),
    ...arrow("forward", [-1.5, y + 0.6], [1, 0], 1.25, HUE.grip, 0.11),
    ...arrow("holds", [-5.7, y + 0.6], [-1, 0], 1.25, HUE.push, 0.11),
    word("steadySaid", "at a steady 100 kilometers an hour", [-3.6, 1.35], 0.3),
    word("forwardSaid", "the road, pushing", [-0.9, y + 1.45], SMALL),
    word("forwardToo", "on the tires", [-0.9, y + 1.12], SMALL),
    word("holdsSaid", "the air,", [-6.35, y + 1.45], SMALL),
    word("holdsToo", "mostly", [-6.35, y + 1.12], SMALL),
    word("parkedSaid", "parked", [4.5, 1.35], 0.3),
    word(
      "equalOne",
      "The two arrows are equal. To go faster, the engine must make the green one longer,",
      [0, -2.1],
      0.28,
    ),
    word(
      "equalTwo",
      "until the air, which pushes harder on a faster car, has caught up with it again.",
      [0, -2.5],
      0.28,
    ),
  ];
};
const keep = ({ step, t }: ForceBuild): Element[] => [
  ...shown("pucks", only(step, 0, 2), () => pucks(t)),
  ...shown("speeds", only(step, 1, 2), () => speeds(t)),
  ...shown("steady", only(step, 2, 2), steady),
  note(
    "keepNote",
    at(
      [
        "Worked out for 200 grams of rubber: grip on concrete by UC San Diego, on ice by Physics World. Air is left out.",
        "Worked out as before. Most people's first idea: Clement 1982. Voyager 1: NASA. Far from the Sun, it hardly slows.",
        "How the forces balance is exact. The arrows have no number, since that depends on the car.",
      ],
      step,
    ),
  ),
];

// ----- Force, mass and acceleration -------------------------------------------------------------------

export const CARTS = [1, 2, 4] as const;
const PULLED = { x0: -5.4, x1: 2.6, long: 20 } as const;
/** Where a distance in meters is along the carts' tracks. */
export const onRail = (m: number): number =>
  lerp(PULLED.x0, PULLED.x1, m / PULLED.long);
/** Newtons, and meters a second, to a scene unit. */
export const CART_FORCE = 5;
export const CART_SPEED = 8;
const carts = ({ t, push }: ForceBuild): Element[] => [
  ...CARTS.map((mass, row) => {
    const y = 1.35 - 1.5 * row;
    const now = F.pushed(push, mass, t);
    const x = onRail(now.far);
    const here = clamp(PULLED.long - 5.5 - now.far);
    return group({ key: `cart${mass}` }, [
      lines(
        [
          [
            [PULLED.x0 - 1.1, y - 0.24],
            [PULLED.x1 + 0.35, y - 0.24],
          ],
        ],
        0.03,
        { key: "rail" },
      ),
      ...shown("cartNow", here, () => [
        facets([box(x - 0.42, y - 0.1, x + 0.42, y + 0.06)], HUE.cart, {
          key: "bed",
        }),
        dots(
          [
            [x - 0.27, y - 0.14, 0.1],
            [x + 0.27, y - 0.14, 0.1],
          ],
          HUE.tire,
          { key: "tires" },
        ),
        facets(
          Array.from({ length: mass }, (_, i): Vec[] => {
            const [c, r] = [i % 2, Math.floor(i / 2)];
            const bx = mass === 1 ? x - 0.16 : x - 0.34 + 0.35 * c;
            return box(bx, y + 0.08 + 0.35 * r, bx + 0.32, y + 0.4 + 0.35 * r);
          }),
          HUE.block,
          { key: "blocks" },
        ),
        ...arrow(
          "pushes",
          [x - 0.47 - push / CART_FORCE, y + 0.02],
          [1, 0],
          push / CART_FORCE,
          HUE.push,
        ),
        ...arrow(
          "speed",
          [x + 0.47, y + 0.02],
          [1, 0],
          now.fast / CART_SPEED,
          HUE.speed,
        ),
      ]),
      word(
        "sum",
        `${near(push)} N ÷ ${mass} kg = ${near(push / mass)} m/s²`,
        [3.35, y + 0.22],
        0.29,
        "left",
      ),
      word(
        "goes",
        `now ${near(now.fast)} m/s, after ${near(now.far)} m`,
        [3.35, y - 0.2],
        0.27,
        "left",
      ),
    ]);
  }),
  word(
    "timeSaid",
    `After ${figures(t, 1)} seconds`,
    [-7.45, 2.45],
    0.32,
    "left",
  ),
  word("blockSaid", "Each block is 1 kilogram.", [3.35, 2.45], 0.27, "left"),
  scaleBar("pushScale", [-7.35, -2.55], 1, "push (red): 5 newtons"),
  scaleBar("speedScale", [-2.3, -2.55], 1, "speed (orange): 8 meters a second"),
];
/** The bend: meters across half of it, and the car's speed. */
export const BEND = { half: 20, speed: 10 } as const;
const bend = ({ t }: ForceBuild): Element[] => {
  const c: Vec = [-4.1, -0.15];
  const r = 1.95;
  const a = 0.35 + (BEND.speed / BEND.half) * t;
  const [x, y] = [libm.cos(a), libm.sin(a)];
  const p: Vec = [c[0] + r * x, c[1] + r * y];
  const q = (u: number, v: number): Vec => [
    p[0] - u * y + v * x,
    p[1] + u * x + v * y,
  ];
  return [
    hoops([[...c, r]], HUE.rough, 0.62, { key: "bendRoad" }),
    hoops([[...c, r]], "#f1efe8", 0.025, { key: "lane" }),
    facets(
      [
        [
          q(-0.36, -0.17),
          q(0.3, -0.17),
          q(0.38, 0),
          q(0.3, 0.17),
          q(-0.36, 0.17),
        ],
      ],
      "#c4605a",
      { key: "carAbove" },
    ),
    facets(
      [[q(-0.12, -0.13), q(0.14, -0.13), q(0.14, 0.13), q(-0.12, 0.13)]],
      "#b9d4e2",
      {
        key: "roof",
      },
    ),
    ...arrow("velocity", q(0.4, 0), [-y, x], 1.15, HUE.speed),
    ...arrow("turning", q(0, -0.2), [-x, -y], 1.0, HUE.push),
    word("speedHead", "Speed: how fast", [0.55, 2.2], 0.3, "left"),
    word(
      "speedSaid",
      "10 meters a second, all the way around.",
      [0.55, 1.78],
      0.28,
      "left",
    ),
    word(
      "velocityHead",
      "Velocity: how fast, and which way",
      [0.55, 1.05],
      0.3,
      "left",
    ),
    word(
      "velocitySaid",
      "The orange arrow. It turns all the time.",
      [0.55, 0.63],
      0.28,
      "left",
    ),
    word(
      "changeHead",
      "Acceleration: how fast velocity changes",
      [0.55, -0.1],
      0.3,
      "left",
    ),
    word(
      "changeSaid",
      "The red arrow: 5 meters a second, each second,",
      [0.55, -0.52],
      0.28,
      "left",
    ),
    word(
      "changeToo",
      "toward the middle of the bend.",
      [0.55, -0.92],
      0.28,
      "left",
    ),
    word(
      "gripOne",
      "The road's grip on the tires gives that push. On ice",
      [0.55, -1.7],
      0.28,
      "left",
    ),
    word(
      "gripTwo",
      "there isn't enough, and the car goes straight on.",
      [0.55, -2.1],
      0.28,
      "left",
    ),
  ];
};
const push = (b: ForceBuild): Element[] => [
  ...shown("carts", only(b.step, 0, 1), () => carts(b)),
  ...shown("bend", only(b.step, 1, 1), () => bend(b)),
  note(
    "pushNote",
    at(
      [
        "Worked out from the law, with no friction. A newton (N) gives 1 kilogram 1 meter a second more, each second.",
        "Worked out for a bend 40 meters across: speed times speed, over half its width. The arrows only show which way.",
      ],
      b.step,
    ),
  ),
];

// ----- Pairs ------------------------------------------------------------------------------------------

/** Newtons to a scene unit for the swimmer and the wall. */
export const WALL_FORCE = 600;
const swimmer = (): Element[] => {
  const long = WALL_PUSH / WALL_FORCE;
  return [
    group(
      { key: "pool" },
      A.pool({ x0: -7.45, x1: 7.45, y0: -2.05, y1: 1.75 }, -5.2),
    ),
    A.swimmerOff("swimmer", [-5.2, -0.45], 1.5),
    ...arrow("onWall", [-5.35, -0.4], [-1, 0], long, HUE.push, 0.12),
    ...arrow("onSwimmer", [-2.6, 0.72], [1, 0], long, HUE.push, 0.12),
    text("on the wall", {
      key: "wallSaid",
      at: [-6.3, 0.05],
      size: 0.27,
      fill: INK,
      align: "center",
    }),
    text("on the swimmer", {
      key: "swimmerSaid",
      at: [-1.7, 1.08],
      size: 0.27,
      fill: INK,
      align: "center",
    }),
    text("1,050 newtons each, at most:", {
      key: "muchOne",
      at: [2.2, 0.0],
      size: 0.28,
      fill: INK,
      align: "left",
    }),
    text("one and a half times the", {
      key: "muchTwo",
      at: [2.2, -0.4],
      size: 0.28,
      fill: INK,
      align: "left",
    }),
    text("swimmer's own weight", {
      key: "muchThree",
      at: [2.2, -0.8],
      size: 0.28,
      fill: INK,
      align: "left",
    }),
    scaleBar("wallScale", [-7.35, -2.5], 500 / WALL_FORCE, "500 newtons"),
    word(
      "stillSaid",
      "The wall hardly moves, since the whole Earth is behind it.",
      [-4.2, -2.59],
      0.28,
      "left",
    ),
  ];
};
/** Newtons to a scene unit for the rocket. */
export const ROCKET_FORCE = 2e7;
const rocket = (): Element[] => {
  const x = -4.3;
  const up = ROCKET.thrust / ROCKET_FORCE;
  return [
    facets([box(-7.45, -2.95, -0.9, 2.75)], HUE.night, { key: "rocketNight" }),
    facets(
      [
        [
          [x - 0.2, 0.05],
          [x + 0.2, 0.05],
          [x + 0.48, -2.75],
          [x - 0.48, -2.75],
        ],
      ],
      HUE.flame,
      { key: "gas", opacity: 0.85 },
    ),
    facets(
      [box(x - 0.42, 0.05, x - 0.24, 1.3), box(x + 0.24, 0.05, x + 0.42, 1.3)],
      "#e9e6df",
      { key: "boosters" },
    ),
    facets(
      [
        [
          [x - 0.22, 0.12],
          [x + 0.22, 0.12],
          [x + 0.22, 1.7],
          [x + 0.14, 2.0],
          [x + 0.05, 2.45],
          [x - 0.05, 2.45],
          [x - 0.14, 2.0],
          [x - 0.22, 1.7],
        ],
      ],
      "#d98a4e",
      { key: "rocket" },
    ),
    ...arrow("onRocket", [x + 1.0, 0.2], [0, 1], up, HUE.push, 0.11),
    ...arrow("onGas", [x + 1.0, -0.35], [0, -1], up, HUE.push, 0.11),
    ...arrow(
      "rocketWeight",
      [x - 1.0, 1.25],
      [0, -1],
      ROCKET.weight / ROCKET_FORCE,
      HUE.pull,
      0.11,
    ),
    lit("rocketSaid", "on the rocket", [x + 1.2, 1.1], SMALL, "left"),
    lit("gasSaid", "on the gas", [x + 1.2, -1.4], SMALL, "left"),
    lit("heavySaid", "its weight", [x - 1.2, 0.55], SMALL, "right"),
    word(
      "bigHead",
      "NASA's Space Launch System, at launch",
      [-0.45, 2.3],
      0.3,
      "left",
    ),
    word(
      "bigOne",
      "The pair: 39 million newtons each.",
      [-0.45, 1.75],
      0.28,
      "left",
    ),
    word(
      "bigTwo",
      "The rocket's weight: 26 million newtons.",
      [-0.45, 1.35],
      0.28,
      "left",
    ),
    word(
      "bigThree",
      "Left over, up: 13 to 14 million. So it rises, slowly",
      [-0.45, 0.95],
      0.28,
      "left",
    ),
    word(
      "bigFour",
      "at first, gaining 5 meters a second each second.",
      [-0.45, 0.55],
      0.28,
      "left",
    ),
    word(
      "bigFive",
      "As it burns its fuel it gets lighter, and gains faster.",
      [-0.45, 0.15],
      0.28,
      "left",
    ),
    word("sameHead", "The same pair moves", [-0.45, -0.75], 0.3, "left"),
    word(
      "sameOne",
      "a balloon let go, which throws out air;",
      [-0.45, -1.2],
      0.28,
      "left",
    ),
    word(
      "sameTwo",
      "a squid, which throws water;",
      [-0.45, -1.6],
      0.28,
      "left",
    ),
    word(
      "sameThree",
      "and you, when you walk: you push the ground back.",
      [-0.45, -2.0],
      0.28,
      "left",
    ),
    scaleBar(
      "rocketScale",
      [-0.35, -2.65],
      1e7 / ROCKET_FORCE,
      "10 million newtons",
    ),
  ];
};
/** Newtons to a scene unit for a book of one kilogram. */
export const BOOK_FORCE = 9;
const book = (): Element[] => {
  const w = F.G / BOOK_FORCE;
  const L = -4.9;
  const [A, B] = [1.45, 5.35];
  const tome = (key: string, x: number, y: number): Element =>
    group({ key }, [
      facets([box(x - 0.75, y, x + 0.75, y + 0.34)], HUE.cover, {
        key: "cover",
      }),
      facets([box(x - 0.68, y + 0.07, x + 0.76, y + 0.27)], "#efe8d8", {
        key: "pages",
      }),
    ]);
  const top = (key: string, x: number, y: number, half = 1.25): Element =>
    facets(
      [
        box(x - half, y - 0.2, x + half, y),
        box(x - half + 0.12, y - 0.75, x - half + 0.28, y - 0.2),
        box(x + half - 0.28, y - 0.75, x + half - 0.12, y - 0.2),
      ],
      HUE.wood,
      { key },
    );
  return [
    word("leftHead", "On the book: two forces, in balance", [L, 2.35], 0.3),
    tome("book", L, 0.2),
    top("table", L, 0.2),
    ...arrow("tablePush", [L - 0.35, 0.58], [0, 1], w, HUE.push, 0.1),
    ...arrow("bookWeight", [L + 0.35, 0.15], [0, -1], w, HUE.pull, 0.1),
    word("upSaid", "the table pushes up", [L - 0.35, 1.8], SMALL),
    word("downSaid", "the Earth pulls down", [L + 0.35, -1.3], SMALL),
    word(
      "whyOne",
      "Equal, so the book stays still. Take the",
      [L, -1.85],
      0.27,
    ),
    word("whyTwo", "table away, and only its push is gone.", [L, -2.2], 0.27),
    lines(
      [
        [
          [-2.0, 2.55],
          [-2.0, -2.4],
        ],
      ],
      0.02,
      { key: "between", opacity: 0.6 },
    ),
    word(
      "rightHead",
      "The pairs: each force and its other half",
      [3.35, 2.35],
      0.3,
    ),
    tome("pulledBook", A, 1.1),
    ...arrow("onBook", [A, 1.05], [0, -1], w, HUE.pull, 0.1),
    world({ key: "pulledEarth", name: "earth", at: [A, -1.95], r: 0.55 }),
    ...arrow("onEarth", [A, -1.35], [0, 1], w, HUE.pull, 0.1),
    word("pullOne", "the Earth pulls", [A - 0.38, 0.55], SMALL, "right"),
    word("pullTwo", "the book", [A - 0.38, 0.22], SMALL, "right"),
    word("pullThree", "the book pulls", [A - 0.38, -0.75], SMALL, "right"),
    word("pullFour", "the Earth", [A - 0.38, -1.08], SMALL, "right"),
    tome("pushedBook", B, 0.42),
    ...arrow("upOnBook", [B, 0.8], [0, 1], w, HUE.push, 0.1),
    top("pushedTable", B, -0.75, 1.1),
    ...arrow("downOnTable", [B, -0.98], [0, -1], w, HUE.push, 0.1),
    word("pushOne", "the table pushes", [B - 0.38, 1.55], SMALL, "right"),
    word("pushTwo", "the book", [B - 0.38, 1.22], SMALL, "right"),
    word("pushThree", "the book pushes", [B - 0.38, -1.78], SMALL, "right"),
    word("pushFour", "the table", [B - 0.38, -2.1], SMALL, "right"),
    scaleBar("bookScale", [-7.35, -2.75], 5 / BOOK_FORCE, "5 newtons"),
    word(
      "fewSaid",
      "Fewer than one in ten new physics students could name the other half of an object's weight.",
      [-4.6, -2.84],
      SMALL,
      "left",
    ),
  ];
};
const pairs = ({ step }: ForceBuild): Element[] => [
  ...shown("swimming", only(step, 0, 2), swimmer),
  ...shown("launch", only(step, 1, 2), rocket),
  ...shown("resting", only(step, 2, 2), book),
  note(
    "pairsNote",
    at(
      [
        "The push of 18 national swimmers of 69 kilograms on average, as measured in a turn: David and others 2022.",
        "NASA's figures for the Space Launch System, turned to newtons. The rocket is a sketch.",
        "Worked out for a book of 1 kilogram. Students across Australia: Low and Wilson 2017. The Earth isn't to scale.",
      ],
      step,
    ),
  ),
];

// ----- Falling ----------------------------------------------------------------------------------------

const DROP_Y = { top: 2.15, floor: -2.35 } as const;
/** How high something is drawn that has fallen so many meters of the five. */
export const onDrop = (far: number): number =>
  lerp(DROP_Y.top, DROP_Y.floor + 0.22, clamp(far / DROP));
const hammer = (key: string, [x, y]: Vec): Element =>
  group({ key }, [
    facets([box(x - 0.05, y - 0.2, x + 0.05, y + 0.42)], HUE.wood, {
      key: "handle",
    }),
    facets([box(x - 0.27, y - 0.2, x + 0.27, y + 0.02)], HUE.steel, {
      key: "head",
    }),
  ]);
const plume = (key: string, [x, y]: Vec): Element =>
  group({ key }, [
    facets(
      [
        [
          [x - 0.42, y - 0.06],
          [x - 0.25, y + 0.07],
          [x + 0.1, y + 0.12],
          [x + 0.4, y + 0.06],
          [x + 0.48, y - 0.02],
          [x + 0.25, y - 0.1],
          [x - 0.15, y - 0.13],
        ],
      ],
      "#8fa9c4",
      { key: "vane" },
    ),
    strokes(
      [
        [
          [x - 0.62, y - 0.1],
          [x - 0.1, y - 0.01],
          [x + 0.46, y - 0.01],
        ],
      ],
      "#e6e0d2",
      0.035,
      { key: "shaft" },
    ),
  ]);
const drops = (t: number): Element[] => {
  const side = (key: string, x: number, air: boolean): Element => {
    const most = (n: keyof typeof DROPPED): number =>
      air ? DROPPED[n] : Infinity;
    const y = (n: keyof typeof DROPPED, s: number): number =>
      onDrop(F.falling(most(n), s).far);
    const marks = (n: keyof typeof DROPPED, at_: number) =>
      Array.from(
        {
          length:
            Math.floor(Math.min(t, F.fallsBy(most(n), DROP)) / 0.2 + 1e-9) + 1,
        },
        (_, i) => [at_, y(n, 0.2 * i), 0.04] as const,
      );
    return group({ key }, [
      A.plate(
        "tube",
        [box(x - 1.55, DROP_Y.floor, x + 1.55, 2.7)],
        air ? A.falls(2.7, DROP_Y.floor, "#a9c8dd", "#dfe8ea") : HUE.night,
      ),
      facets(
        [box(x - 1.55, DROP_Y.floor - 0.16, x + 1.55, DROP_Y.floor)],
        HUE.rough,
        { key: "floor" },
      ),
      dots(
        [...marks("hammer", x - 1.2), ...marks("feather", x + 1.35)],
        HUE.speed,
        { key: "marks" },
      ),
      hammer("hammer", [x - 0.72, y("hammer", t)]),
      plume("feather", [x + 0.68, y("feather", t)]),
    ]);
  };
  const lands = (most: number): string => figures(F.fallsBy(most, DROP), 1);
  return [
    side("inAir", -5.8, true),
    side("noAir", -2.2, false),
    word("airSaid", "in air", [-5.8, -2.82], 0.28),
    word("noAirSaid", "with no air", [-2.2, -2.82], 0.28),
    word(
      "timeSaid",
      `After ${figures(t, 1)} seconds`,
      [0.1, 2.3],
      0.32,
      "left",
    ),
    word(
      "dropSaid",
      `A drop of ${DROP} meters, a dot each fifth of a second.`,
      [0.1, 1.85],
      0.28,
      "left",
    ),
    word("airHead", "In air", [0.1, 1.1], 0.3, "left"),
    word(
      "airHammer",
      `the hammer lands after ${lands(DROPPED.hammer)} seconds,`,
      [0.1, 0.68],
      0.28,
      "left",
    ),
    word(
      "airFeather",
      `and the feather after ${lands(DROPPED.feather)}.`,
      [0.1, 0.28],
      0.28,
      "left",
    ),
    word("noneHead", "With no air", [0.1, -0.45], 0.3, "left"),
    word(
      "noneSaid",
      `both land after ${lands(Infinity)} seconds.`,
      [0.1, -0.87],
      0.28,
      "left",
    ),
    word(
      "moonOne",
      "David Scott of Apollo 15 tried it on the Moon,",
      [0.1, -1.65],
      0.28,
      "left",
    ),
    word(
      "moonTwo",
      "where there is no air. They landed together.",
      [0.1, -2.05],
      0.28,
      "left",
    ),
  ];
};
const MOSTS = { x0: -6.35, x1: -0.2, y0: -2.2, y1: 2.35 } as const;
/** Where a time and a speed of falling are on the chart. */
export const onMost = (t: number, fast: number): Vec => [
  lerp(MOSTS.x0, MOSTS.x1, t / 15),
  lerp(MOSTS.y0, MOSTS.y1, fast / 62),
];
const FALLERS = [
  { key: "person", said: "a person, arms and legs spread", line: "#4f8fa8" },
  { key: "cat", said: "a cat", line: "#a07a4c" },
  { key: "ant", said: "a very small ant", line: "#b5502f" },
] as const;
const mosts = (t: number): Element[] => [
  lines(
    [
      [onMost(0, 0), onMost(15, 0)],
      [onMost(0, 0), onMost(0, 62)],
      ...[20, 40, 60].map((v): Vec[] => [onMost(0, v), onMost(15, v)]),
    ],
    0.014,
    { key: "mostGrid", opacity: 0.55 },
  ),
  lines([[onMost(0, 0), onMost(6.2, 6.2 * F.G)]], 0.03, {
    key: "noAirLine",
    opacity: 0.8,
  }),
  ...FALLERS.map(({ key, line }) =>
    lines(
      [
        Array.from({ length: 61 }, (_, i): Vec => {
          const s = (15 * i * i) / 3600;
          return onMost(s, F.falling(MOST[key], s).fast);
        }),
      ],
      0.06,
      { key: `${key}Line`, stroke: line },
    ),
  ),
  dots(
    FALLERS.map(({ key }) => {
      const s = Math.min(t, 15);
      return [...onMost(s, F.falling(MOST[key], s).fast), 0.1] as const;
    }),
    HUE.mark,
    { key: "fallNow" },
  ),
  word(
    "noAirSaid",
    "with no air",
    [onMost(6.0, 0)[0] + 0.1, onMost(0, 54.5)[1]],
    SMALL,
    "left",
  ),
  ...[0, 20, 40, 60].map((v) =>
    word(
      `most${v}`,
      String(v),
      [MOSTS.x0 - 0.12, onMost(0, v)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  ...[0, 5, 10, 15].map((v) =>
    word(`fallAt${v}`, String(v), [onMost(v, 0)[0], MOSTS.y0 - 0.34], SMALL),
  ),
  word("mostAxis", "meters a second", [MOSTS.x0 - 0.35, 2.52], SMALL, "left"),
  word("fallAxis", "seconds", [-3.3, MOSTS.y0 - 0.62], SMALL),
  A.skydiver("fallingPerson", [1.45, 1.5], 0.58),
  group(
    { key: "fallingCat", at: [1.3, 0.0], scale: 0.42 },
    borrowed("forces cat", Quadruped, CAT),
  ),
  group({ key: "fallingAnt", at: [1.3, -1.5], scale: 0.3 }, ANT_DRAWN),
  ...FALLERS.flatMap(({ key, said }, i) => {
    const y = 1.7 - 1.6 * i;
    return [
      word(`${key}Said`, said, [2.75, y], 0.28, "left"),
      word(
        `${key}Most`,
        `${near(MOST[key])} meters a second, or ${near(3.6 * MOST[key])} km/h`,
        [2.75, y - 0.4],
        0.28,
        "left",
      ),
    ];
  }),
  word(
    "antOne",
    "The ant is there in a tenth of a second.",
    [2.75, -2.25],
    0.26,
    "left",
  ),
];
/** Newtons to a scene unit for the skydiver. */
export const SKY_FORCE = 450;
const DIVE = { x0: 1.0, x1: 7.1, y0: -1.9, y1: 1.1 } as const;
const onDive = (t: number, n: number): Vec => [
  lerp(DIVE.x0, DIVE.x1, t / 15),
  lerp(DIVE.y0, DIVE.y1, n / 750),
];
const diver = (t: number): Element[] => {
  const weight = BODY * F.G;
  const now = F.falling(MOST.person, t);
  const c: Vec = [-4.0, 0.15];
  return [
    group(
      { key: "air" },
      A.daylight({ x0: -7.45, x1: -0.55, y0: -2.6, y1: 2.7 }),
    ),
    A.skydiver("diver", c, 1.05),
    ...arrow(
      "diverWeight",
      [c[0], c[1] - 0.45],
      [0, -1],
      weight / SKY_FORCE,
      HUE.pull,
      0.12,
    ),
    ...arrow(
      "airPush",
      [c[0], c[1] + 0.5],
      [0, 1],
      (weight * now.drag) / SKY_FORCE,
      HUE.push,
      0.12,
    ),
    text("weight", {
      key: "weightSaid",
      at: [c[0] + 0.25, c[1] - 1.45],
      size: 0.27,
      fill: INK,
      align: "left",
    }),
    ...shown("pushed", ramp(now.drag, 0.12, 0.25), () => [
      text("the air's push", {
        key: "airSaid",
        at: [c[0] + 0.42, c[1] + 0.72],
        size: 0.27,
        fill: INK,
        align: "left",
      }),
    ]),
    scaleBar("skyScale", [-7.35, -2.85], 300 / SKY_FORCE, "300 newtons"),
    word(
      "timeSaid",
      `After ${figures(t, 1)} seconds: ${near(3.6 * now.fast)} kilometers an hour`,
      [0.3, 2.3],
      0.3,
      "left",
    ),
    word(
      "forceSaid",
      `weight ${near(weight)} newtons, the air's push ${near(weight * now.drag)}`,
      [0.3, 1.85],
      0.28,
      "left",
    ),
    lines(
      [
        [onDive(0, 0), onDive(15, 0)],
        [onDive(0, 0), onDive(0, 750)],
      ],
      0.02,
      { key: "diveAxes" },
    ),
    lines([[onDive(0, weight), onDive(15, weight)]], 0.05, {
      key: "weightLine",
      stroke: HUE.pull,
    }),
    lines(
      [
        Array.from({ length: 51 }, (_, i): Vec => {
          const s = (15 * i) / 50;
          return onDive(s, weight * F.falling(MOST.person, s).drag);
        }),
      ],
      0.05,
      { key: "airLine", stroke: HUE.push },
    ),
    dots(
      [
        [
          ...onDive(
            Math.min(15, t),
            weight * F.falling(MOST.person, Math.min(15, t)).drag,
          ),
          0.1,
        ],
      ],
      HUE.mark,
      {
        key: "diveNow",
      },
    ),
    word(
      "weightLineSaid",
      "weight",
      [onDive(0.6, 0)[0], onDive(0, 715)[1]],
      SMALL,
      "left",
    ),
    word(
      "airLineSaid",
      "the air's push",
      [onDive(5.9, 0)[0], onDive(0, 250)[1]],
      SMALL,
      "left",
    ),
    ...[0, 5, 10, 15].map((v) =>
      word(`diveAt${v}`, String(v), [onDive(v, 0)[0], DIVE.y0 - 0.34], SMALL),
    ),
    word("diveAxis", "seconds", [4.05, DIVE.y0 - 0.62], SMALL),
  ];
};
const fall = ({ step, t }: ForceBuild): Element[] => [
  ...shown("drops", only(step, 0, 2), () => drops(t)),
  ...shown("mosts", only(step, 1, 2), () => mosts(t)),
  ...shown("dive", only(step, 2, 2), () => diver(t)),
  note(
    "fallNote",
    at(
      [
        "Worked out, as flat plates: a hammer of 1.32 kilograms, as NASA gives it, and a feather of 1 gram, 20 by 3 cm.",
        "Person: Pidokrajt 2021. Cat, worked out: Bischoff, in Scientific American. Ant, measured: Tschinkel 2023.",
        "Worked out for 70 kilograms and a most of 200 kilometers an hour. The air's push goes as speed times speed.",
      ],
      step,
    ),
  ),
];

// ----- Mass and weight --------------------------------------------------------------------------------

/** Newtons to a scene unit for a person's weight. */
export const WEIGHT_FORCE = 560;
const three = (): Element[] =>
  (
    [
      ["earth", "on the Earth", -5.0, "#7f9a5e"],
      ["moon", "on the Moon", 0, "#a8a59c"],
      ["jupiter", "at Jupiter's cloud tops", 5.0, "#c9a684"],
    ] as const
  ).map(([w, said, x, ground]) => {
    const n = BODY * WORLDS_PULL[w];
    const y = -1.25;
    return group({ key: `${w}Weight` }, [
      facets([box(x - 2.35, y - 0.28, x + 2.35, y)], ground, { key: "ground" }),
      body("stands", [x - 0.55, y + 1.15], 2.3),
      ...arrow(
        "weighs",
        [x + 0.75, y + 3.27],
        [0, -1],
        n / WEIGHT_FORCE,
        HUE.pull,
        0.12,
      ),
      word("where", said, [x, 2.35], 0.3),
      word("mass", "mass: 70 kilograms", [x, y - 0.75], 0.28),
      word("heavy", `weight: ${near(n, 2)} newtons`, [x, y - 1.15], 0.28),
    ]);
  });
const PULLS = { x0: 1.15, x1: 7.1, y0: -1.75, y1: 1.5 } as const;
/** Where a height in kilometers and a share of the pull are on the chart. */
export const onPulls = (height: number, share: number): Vec => [
  lerp(PULLS.x0, PULLS.x1, height / 20_000),
  lerp(PULLS.y0, PULLS.y1, share),
];
/** Kilometers to a scene unit beside the curve of the Earth. */
export const HEIGHT_SCALE = 230;
const stationIcon = (key: string, [x, y]: Vec, k: number): Element =>
  group({ key }, [
    facets(
      [
        box(x - 0.95 * k, y - 0.28 * k, x - 0.35 * k, y + 0.28 * k),
        box(x + 0.35 * k, y - 0.28 * k, x + 0.95 * k, y + 0.28 * k),
      ],
      "#d9a441",
      { key: "panels" },
    ),
    facets(
      [
        box(x - 0.35 * k, y - 0.05 * k, x + 0.35 * k, y + 0.05 * k),
        box(x - 0.18 * k, y - 0.15 * k, x + 0.18 * k, y + 0.15 * k),
      ],
      "#dfe3e8",
      { key: "hull" },
    ),
  ]);
const upThere = ({ height }: ForceBuild): Element[] => {
  const r = F.EARTH.radius / HEIGHT_SCALE;
  const c: Vec = [-3.9, -1.55 - r];
  const half = libm.asin(3.55 / r);
  const rim = Array.from({ length: 31 }, (_, i): Vec => {
    const a = lerp(-half, half, i / 30);
    return [c[0] + r * libm.sin(a), c[1] + r * libm.cos(a)];
  });
  const at_ = onPulls(height, F.pullAt(height));
  const w = BODY * F.G;
  const station = -1.55 + STATION / HEIGHT_SCALE;
  return [
    facets([box(-7.45, -2.95, -0.35, 2.75)], HUE.night, { key: "spaceNight" }),
    facets([[...rim, [-0.35, -2.95], [-7.45, -2.95]]], "#4f8a5e", {
      key: "earthCurve",
    }),
    stationIcon("station", [-3.9, station], 0.95),
    lines(
      [
        [
          [-6.55, -1.68],
          [-6.55, station - 0.13],
        ],
      ],
      0.03,
      { key: "heightLine", stroke: HUE.pale },
    ),
    lit("heightSaid", "420 km", [-6.4, -0.75], SMALL, "left"),
    ...arrow(
      "pullThere",
      [-2.05, station],
      [0, -1],
      (w * F.pullAt(STATION)) / WEIGHT_FORCE,
      HUE.pull,
      0.11,
    ),
    ...arrow(
      "pullHere",
      [-0.95, -0.35],
      [0, -1],
      w / WEIGHT_FORCE,
      HUE.pull,
      0.11,
    ),
    lit("thereSaid", "its pull there", [-2.05, station + 0.2], SMALL),
    lit("hereSaid", "and here", [-0.98, -0.2], SMALL),
    word(
      "heightHead",
      `At ${near(height, 3)} kilometers up`,
      [0.35, 2.3],
      0.32,
      "left",
    ),
    word(
      "heightPull",
      `the pull is ${figures(100 * F.pullAt(height))}% of what it is on the ground.`,
      [0.35, 1.87],
      0.28,
      "left",
    ),
    lines(
      [
        [onPulls(0, 0), onPulls(20_000, 0)],
        [onPulls(0, 0), onPulls(0, 1)],
        ...[0.5, 1].map((v): Vec[] => [onPulls(0, v), onPulls(20_000, v)]),
      ],
      0.014,
      { key: "pullGrid", opacity: 0.6 },
    ),
    lines(
      [
        Array.from({ length: 51 }, (_, i): Vec =>
          onPulls(400 * i, F.pullAt(400 * i)),
        ),
      ],
      0.06,
      { key: "pullLine", stroke: HUE.pull },
    ),
    dots([[...onPulls(STATION, F.pullAt(STATION)), 0.08]], HUE.speed, {
      key: "stationDot",
    }),
    dots([[...at_, 0.11]], HUE.mark, { key: "pullNow" }),
    ...[0, 50, 100].map((v) =>
      word(
        `share${v}`,
        `${v}%`,
        [PULLS.x0 - 0.1, onPulls(0, v / 100)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...[0, 10_000, 20_000].map((v) =>
      word(`up${v}`, figures(v), [onPulls(v, 0)[0], PULLS.y0 - 0.34], SMALL),
    ),
    word(
      "upAxis",
      "kilometers above the ground",
      [4.1, PULLS.y0 - 0.66],
      SMALL,
    ),
  ];
};
/** Once around for the Space Station, in minutes. */
export const ROUND =
  (TAU * (F.EARTH.radius + STATION)) / F.aroundAt(STATION) / 60;
const floating = ({ t }: ForceBuild): Element[] => {
  const c: Vec = [-4.75, -0.1];
  const r = 1.75;
  const out = (r * (F.EARTH.radius + STATION)) / F.EARTH.radius;
  const a = Math.PI / 2 - (TAU * t) / ROUND;
  const p: Vec = [c[0] + out * libm.cos(a), c[1] + out * libm.sin(a)];
  const [x, y] = [libm.cos(a), libm.sin(a)];
  const room = { x0: -1.0, x1: 3.3, y0: -2.1, y1: 1.9 };
  const down = 0.7;
  return [
    facets([box(-7.45, -2.95, -1.75, 2.75)], HUE.night, { key: "spaceNight" }),
    world({ key: "earthBelow", name: "earth", at: [...c], r }),
    hoops([[...c, out]], "#8f9ab5", 0.02, { key: "orbitRing" }),
    ...arrow("sideways", p, [y, -x], 0.95, HUE.speed, 0.07),
    ...arrow("stationFalls", p, [-x, -y], 0.7, HUE.pull, 0.07),
    dots([[...p, 0.09]], "#dfe3e8", { key: "stationNow" }),
    facets([box(room.x0, room.y0, room.x1, room.y1)], "#dfe5ec", {
      key: "room",
    }),
    lines(
      [[...box(room.x0, room.y0, room.x1, room.y1), [room.x0, room.y0]]],
      0.09,
      {
        key: "roomWall",
        stroke: HUE.plate,
      },
    ),
    body(
      "floater",
      [0.65, 0.15],
      2.3,
      {
        mood: "happy",
        color: "#4a6fa5",
        pants: "#4a6fa5",
        joints: {
          armL: 62,
          armR: 75,
          elbowL: 30,
          elbowR: -25,
          legL: 14,
          legR: 22,
          kneeL: -28,
          kneeR: -40,
        },
      },
      24,
    ),
    dots([[2.55, 0.9, 0.2]], "#c4483c", { key: "appleBall" }),
    facets(
      [
        [
          [2.05, -0.95],
          [2.75, -0.72],
          [2.78, -0.8],
          [2.08, -1.03],
        ],
      ],
      "#3f6f8f",
      { key: "pen" },
    ),
    ...arrow("floaterFalls", [-0.55, 0.3], [0, -1], down, HUE.pull),
    ...arrow("appleFalls", [2.95, 0.9], [0, -1], down, HUE.pull),
    ...arrow("penFalls", [1.75, -0.75], [0, -1], down, HUE.pull),
    ...arrow("roomFalls", [3.75, -0.1], [0, -1], down, HUE.pull),
    word("fallOne", "All gain 8.6 meters", [4.15, 1.45], 0.28, "left"),
    word("fallTwo", "a second, each second:", [4.15, 1.05], 0.28, "left"),
    word("fallThree", "the room, the astronaut,", [4.15, 0.65], 0.28, "left"),
    word("fallFour", "the apple and the pen.", [4.15, 0.25], 0.28, "left"),
    word("liftOne", "You would float too, in an", [4.15, -0.75], 0.28, "left"),
    word("liftTwo", "elevator that fell freely.", [4.15, -1.15], 0.28, "left"),
    word(
      "roundSaid",
      `once around: ${figures(ROUND)} minutes, at 7.7 kilometers a second`,
      [-1.0, -2.6],
      0.28,
      "left",
    ),
  ];
};
const weight = (b: ForceBuild): Element[] => [
  ...shown("worlds", only(b.step, 0, 2), () => [
    ...three(),
    scaleBar("weightScale", [-7.35, -2.85], 500 / WEIGHT_FORCE, "500 newtons"),
  ]),
  ...shown("upThere", only(b.step, 1, 2), () => upThere(b)),
  ...shown("floating", only(b.step, 2, 2), () => floating(b)),
  note(
    "weightNote",
    at(
      [
        "NASA's fact sheets. Jupiter has no ground: picture a platform. In daily life weight is given in kilograms or pounds.",
        "Worked out from Newton's law of gravity. The height and the Earth's curve are to scale; the Station is drawn too big.",
        "Worked out for 420 kilometers up; NASA on microgravity. The Station's height is to scale. The arrows have no scale.",
      ],
      b.step,
    ),
  ),
];

// ----- Gravity ----------------------------------------------------------------------------------------

const everything = (): Element[] => {
  const w = BODY * F.G;
  const long = w / WEIGHT_FORCE;
  const E: Vec = [3.0, -2.0];
  return [
    facets([box(-7.3, -1.6, -1.9, -1.35)], HUE.rough, { key: "floorTwo" }),
    body("oneOfTwo", [-5.6, -0.2], 2.3, { facing: "right" }),
    body("twoOfTwo", [-3.6, -0.2], 2.3, {
      facing: "left",
      color: SHIRTS.two,
      hair: "long",
    }),
    lines(
      [
        [
          [-5.6, 1.3],
          [-3.6, 1.3],
        ],
        [
          [-5.6, 1.2],
          [-5.6, 1.4],
        ],
        [
          [-3.6, 1.2],
          [-3.6, 1.4],
        ],
      ],
      0.03,
      { key: "apart" },
    ),
    word("apartSaid", "1 meter", [-4.6, 1.45], SMALL),
    word("twoHead", "Two people", [-4.6, 2.3], 0.3),
    word("twoOne", "0.0000003 newtons each: the weight", [-4.6, -2.05], 0.28),
    word("twoTwo", "of 0.03 milligrams, a speck of dust", [-4.6, -2.45], 0.28),
    word("earthHead", "You and the Earth", [3.6, 2.3], 0.3),
    world({ key: "earthPulled", name: "earth", at: E, r: 0.95 }),
    body("you", [3.0, 1.3], 1.4),
    ...arrow("earthPullsYou", [3.95, 1.7], [0, -1], long, HUE.pull, 0.12),
    ...arrow("youPullEarth", [3.95, -1.0], [0, 1], long, HUE.pull, 0.12),
    word("youOne", "on you: 690 newtons", [4.35, 1.15], 0.28, "left"),
    word("youTwo", "on the Earth: 690", [4.35, -0.5], 0.28, "left"),
    word("youThree", "newtons, too. But with", [4.35, -0.9], 0.28, "left"),
    word("youFour", "all its mass, it doesn't", [4.35, -1.3], 0.28, "left"),
    word("youFive", "budge.", [4.35, -1.7], 0.28, "left"),
    scaleBar("everyScale", [-0.9, -2.75], 500 / WEIGHT_FORCE, "500 newtons"),
  ];
};
/** Scene units to the Earth's radius, where the pull is by distance. */
export const FAR_SCALE = 1.55;
const FAR = { x: -5.5, y: -1.1, tall: 3.2 } as const;
/** Where a distance from the Earth's middle, in Earth's radii, and a share of its pull are. */
export const onFar = (radii: number, share: number): Vec => [
  FAR.x + FAR_SCALE * radii,
  FAR.y + FAR.tall * share,
];
const farther = ({ far }: ForceBuild): Element[] => {
  const share = 1 / (far * far);
  const p = onFar(far, share);
  return [
    lines(
      [
        [onFar(0, 0), onFar(8, 0)],
        ...[1, 2, 3, 4, 5, 6, 7].map((r): Vec[] => [
          [onFar(r, 0)[0], FAR.y - 0.07],
          [onFar(r, 0)[0], FAR.y + 0.07],
        ]),
      ],
      0.025,
      { key: "farRoad" },
    ),
    world({
      key: "earthFrom",
      name: "earth",
      at: [FAR.x, FAR.y],
      r: FAR_SCALE,
    }),
    lines(
      [
        Array.from({ length: 71 }, (_, i): Vec => {
          const r = 1 + i / 10;
          return onFar(r, 1 / (r * r));
        }),
      ],
      0.06,
      { key: "farLine", stroke: HUE.pull },
    ),
    lines([[onFar(far, 0), p]], 0.03, { key: "farStem", opacity: 0.8 }),
    dots([[...p, 0.11]], HUE.mark, { key: "farNow" }),
    dots([[...onFar(far, 0), 0.13]], HUE.block, { key: "farThing" }),
    word(
      "farTwo",
      "twice as far: 1/4",
      [onFar(2, 0)[0] + 0.2, onFar(0, 0.25)[1] + 0.35],
      0.27,
      "left",
    ),
    word(
      "farThree",
      "3 times: 1/9",
      [onFar(3, 0)[0] + 0.3, onFar(0, 0.11)[1] + 0.3],
      0.27,
      "left",
    ),
    word(
      "farFive",
      "5 times: 1/25",
      [onFar(5, 0)[0] + 0.1, onFar(0, 0.04)[1] + 0.3],
      0.27,
      "left",
    ),
    word(
      "farSaid",
      `At ${figures(far, 1)} times the Earth's radius from its middle,`,
      [-0.4, 2.35],
      0.3,
      "left",
    ),
    word(
      "farWeighs",
      `70 kilograms weigh ${near(BODY * F.G * share)} newtons`,
      [-0.4, 1.93],
      0.28,
      "left",
    ),
    ...[1, 2, 3, 4, 5, 6, 7].map((r) =>
      word(
        `radii${r}`,
        String(r),
        [onFar(r, 0)[0] + (r === 1 ? 0.14 : 0), FAR.y - 0.42],
        SMALL,
      ),
    ),
    word(
      "farAxis",
      "distance from the Earth's middle, in Earth's radii",
      [2.4, FAR.y - 0.8],
      SMALL,
    ),
    word(
      "lawSaid",
      "pull = G × mass × mass ÷ (distance × distance)",
      [2.4, -2.55],
      0.3,
    ),
  ];
};
/** Kilometers to a scene unit for the cannon. */
export const CANNON_SCALE = F.EARTH.radius / 1.45;
const EARTH_AT: Vec = [-4.0, 0.15];
/** Where a place in kilometers from the Earth's middle is beside the cannon. */
export const onCannon = ([x, y]: Vec): Vec => [
  EARTH_AT[0] + x / CANNON_SCALE,
  EARTH_AT[1] + y / CANNON_SCALE,
];
/** How high the cannon stands, in kilometers: far taller than any mountain, so that its paths show. */
export const PEAK = 2500;
const TRIED = [2, 3.5, 4.7, 5.6] as const;
const PANEL = { x0: -7.45, x1: -0.55, y0: -2.95, y1: 2.75 } as const;
const inPanel = ([x, y]: Vec): boolean =>
  x > PANEL.x0 + 0.05 &&
  x < PANEL.x1 - 0.05 &&
  y > PANEL.y0 + 0.05 &&
  y < PANEL.y1 - 0.05;
/** A path as far as it stays in the picture, in as many pieces as it must. */
const within = (pts: readonly Vec[]): Vec[][] => {
  const out: Vec[][] = [[]];
  for (const p of pts) {
    if (inPanel(p)) {
      out.at(-1)!.push(p);
    } else if (out.at(-1)!.length > 0) {
      out.push([]);
    }
  }
  return out.filter((l) => l.length > 1);
};
const cannon = ({ speed }: ForceBuild): Element[] => {
  const now = F.shot(PEAK, speed);
  const path = now.path.map(onCannon);
  const top = onCannon([0, F.EARTH.radius + PEAK]);
  const most = Math.max(...now.path.map(([x, y]) => Math.hypot(x, y)));
  const says: readonly [string, string] =
    now.ends === "lands"
      ? [
          "It lands,",
          `${near(((now.turns * Math.PI) / 180) * F.EARTH.radius)} kilometers away.`,
        ]
      : now.ends === "away"
        ? ["It never comes back.", "It slows down, but not enough to stop."]
        : Math.abs(speed - F.aroundAt(PEAK)) < 0.06
          ? [
              "It goes around, and around.",
              "It is in orbit, like the Space Station.",
            ]
          : [
              "It goes around, in a long loop,",
              `out to ${near(most - F.EARTH.radius)} kilometers up.`,
            ];
  return [
    facets([box(PANEL.x0, PANEL.y0, PANEL.x1, PANEL.y1)], HUE.night, {
      key: "cannonNight",
    }),
    world({ key: "earthFired", name: "earth", at: EARTH_AT, r: 1.45 }),
    lines(
      TRIED.map((v) => F.shot(PEAK, v).path.map(onCannon)),
      0.022,
      { key: "tried", stroke: "#8f9ab5" },
    ),
    lines(within(path), 0.05, { key: "shotLine", stroke: HUE.speed }),
    facets(
      [
        [
          [top[0] - 0.3, EARTH_AT[1] + 1.41],
          [top[0] - 0.05, top[1] - 0.01],
          [top[0] + 0.05, top[1] - 0.01],
          [top[0] + 0.3, EARTH_AT[1] + 1.41],
        ],
      ],
      "#8a8073",
      { key: "mountain" },
    ),
    facets(
      [
        [
          [top[0] - 0.16, top[1] - 0.03],
          [top[0] + 0.12, top[1] - 0.03],
          [top[0] + 0.12, top[1] + 0.05],
          [top[0] - 0.16, top[1] + 0.07],
        ],
      ],
      HUE.steel,
      { key: "gun" },
    ),
    ...(now.ends === "lands"
      ? [dots([[...path.at(-1)!, 0.08]], HUE.mark, { key: "landing" })]
      : []),
    word(
      "speedHead",
      `Fired at ${figures(speed, 1)} kilometers a second`,
      [-0.1, 2.25],
      0.32,
      "left",
    ),
    word("speedOne", says[0], [-0.1, 1.75], 0.28, "left"),
    word("speedTwo", says[1], [-0.1, 1.35], 0.28, "left"),
    word(
      "roundOne",
      "6.7 kilometers a second takes it around, in a circle.",
      [-0.1, 0.45],
      0.28,
      "left",
    ),
    word("roundTwo", "9.5 takes it away for good.", [-0.1, 0.05], 0.28, "left"),
    word(
      "thinkOne",
      "Newton thought of this over 300 years ago, long before",
      [-0.1, -0.85],
      0.28,
      "left",
    ),
    word(
      "thinkTwo",
      "anyone could do it: the fall of an apple and the",
      [-0.1, -1.25],
      0.28,
      "left",
    ),
    word(
      "thinkThree",
      "path of the Moon are one thing.",
      [-0.1, -1.65],
      0.28,
      "left",
    ),
  ];
};
const gravity = (b: ForceBuild): Element[] => [
  ...shown("everything", only(b.step, 0, 2), everything),
  ...shown("farther", only(b.step, 1, 2), () => farther(b)),
  ...shown("cannon", only(b.step, 2, 2), () => cannon(b)),
  note(
    "gravityNote",
    at(
      [
        "Worked out from Newton's law of gravity for people of 70 kilograms, with G as NIST gives it.",
        "Worked out from Newton's law. Distances are to scale, and the thing that is pulled is far too big.",
        "Worked out from 2,500 kilometers up, so the paths show. Lower down it takes more: 7.7 at the Space Station. Thin: 2 to 5.6.",
      ],
      b.step,
    ),
  ),
];

// ----- Friction ---------------------------------------------------------------------------------------

/** The two surfaces close up: how high each is along them, the upper one's from its own line. */
const ROUGH = 46;
const roughs = (seed: number, tall: number): number[] => {
  const knots = Array.from({ length: 17 }, (_, i) => hashed(i, seed));
  return Array.from({ length: ROUGH + 1 }, (_, i) => {
    const u = (i / ROUGH) * 16;
    const k = Math.min(15, Math.floor(u));
    const s = u - k;
    const e = s * s * (3 - 2 * s);
    return tall * lerp(knots[k]!, knots[k + 1]!, e);
  });
};
const closeUp = (): Element[] => {
  const [x0, x1] = [-7.1, -0.5];
  const low = roughs(21, 0.75);
  const high = roughs(43, 0.75);
  // The upper comes down until it touches, and a little more.
  const gaps = low.map((l, i) => l + high[i]!);
  const sorted = gaps.toSorted((a, b) => b - a);
  const rest = sorted[3]! - 0.01;
  const x = (i: number): number => lerp(x0, x1, i / ROUGH);
  const base = -0.55;
  const touch = gaps.flatMap((g, i) => (g >= rest ? [i] : []));
  return [
    facets(
      [[[x0, -1.9], ...low.map((l, i): Vec => [x(i), base + l]), [x1, -1.9]]],
      HUE.rough,
      { key: "lower" },
    ),
    facets(
      [
        [
          [x0, 1.9],
          ...high.map((h, i): Vec => [
            x(i),
            Math.max(base + rest - h, base + low[i]!),
          ]),
          [x1, 1.9],
        ],
      ],
      HUE.cart,
      { key: "upper" },
    ),
    dots(
      touch.map((i) => [x(i), base + low[i]!, 0.1] as const),
      HUE.mark,
      { key: "touches" },
    ),
    ...arrow("slides", [-4.5, 2.2], [1, 0], 1.4, HUE.speed, 0.1),
    ...arrow("dragsBack", [-3.1, -2.2], [-1, 0], 1.4, HUE.grip, 0.1),
    word("slideSaid", "sliding this way", [-2.9, 2.12], 0.27, "left"),
    word(
      "dragSaid",
      "friction on the upper one",
      [-3.1 + 0.15, -2.29],
      0.27,
      "left",
    ),
    word("touchSaid", "the red dots are where they touch", [-3.8, -2.75], 0.27),
    word("helpHead", "You need it to", [0.35, 2.25], 0.3, "left"),
    ...[
      "walk, without your feet sliding away;",
      "hold a pencil, and leave a line with it;",
      "keep a nail in a wall, and a knot tied;",
      "stop a bicycle, and turn it.",
    ].map((s, i) => word(`help${i}`, s, [0.35, 1.78 - 0.4 * i], 0.28, "left")),
    word("lessHead", "It gets less", [0.35, -0.35], 0.3, "left"),
    ...[
      "with oil or water between, which keeps",
      "the two apart;",
      "with wheels, which roll instead of sliding;",
      "with less weight pressing down.",
    ].map((s, i) => word(`less${i}`, s, [0.35, -0.82 - 0.4 * i], 0.28, "left")),
  ];
};
/** A block of rubber on dry concrete, in kilograms: what it holds, and how it slides. */
export const BLOCK = 5;
export const HOLDS = GRIP.holds * BLOCK * F.G;
export const SLIDES = GRIP.dry * BLOCK * F.G;
/** The friction on the block when it is pulled so hard, in newtons. */
export const gripOn = (pulled: number): number =>
  pulled <= HOLDS ? pulled : SLIDES;
const GRIPS = { x0: 1.1, x1: 7.0, y0: -1.9, y1: 1.5 } as const;
export const onGrips = (pulled: number, back: number): Vec => [
  lerp(GRIPS.x0, GRIPS.x1, pulled / 80),
  lerp(GRIPS.y0, GRIPS.y1, back / 60),
];
/** Newtons to a scene unit for the block. */
export const BLOCK_FORCE = 35;
const holding = ({ pull }: ForceBuild): Element[] => {
  const back = gripOn(pull);
  const moves = pull > HOLDS;
  const [x, y] = [-3.9, -0.55];
  return [
    facets([box(-7.45, y - 0.3, 0.0, y)], HUE.rough, { key: "concrete" }),
    facets([box(x - 0.65, y, x + 0.65, y + 0.9)], HUE.puck, { key: "rubber" }),
    text("5 kg", {
      key: "kiloSaid",
      at: [x, y + 0.36],
      size: 0.28,
      fill: HUE.pale,
      align: "center",
    }),
    ...arrow(
      "pulled",
      [x + 0.7, y + 0.5],
      [1, 0],
      pull / BLOCK_FORCE,
      HUE.push,
      0.12,
    ),
    ...arrow(
      "gripped",
      [x - 0.7, y + 0.12],
      [-1, 0],
      back / BLOCK_FORCE,
      HUE.grip,
      0.12,
    ),
    word("pulledSaid", "your pull", [x + 0.75, y + 0.95], 0.27, "left"),
    word("grippedSaid", "friction", [x - 0.75, y + 0.45], 0.27, "right"),
    word(
      "pullHead",
      `You pull with ${near(pull)} newtons`,
      [-7.45, 2.2],
      0.32,
      "left",
    ),
    word(
      "pullSaid",
      moves
        ? `friction gives ${near(back)}, so it speeds up by ${near((pull - back) / BLOCK)} m/s each second`
        : `friction gives ${near(back)} back, and it stays still`,
      [-7.45, 1.75],
      0.28,
      "left",
    ),
    scaleBar("blockScale", [-7.35, -1.45], 20 / BLOCK_FORCE, "20 newtons"),
    word(
      "whoOne",
      "To push a heavy box, get it going",
      [-7.45, -2.2],
      0.28,
      "left",
    ),
    word("whoTwo", "and then don't let it stop.", [-7.45, -2.6], 0.28, "left"),
    lines(
      [
        [onGrips(0, 0), onGrips(80, 0)],
        [onGrips(0, 0), onGrips(0, 60)],
      ],
      0.02,
      { key: "gripAxes" },
    ),
    lines(
      [
        [
          onGrips(0, 0),
          onGrips(HOLDS, HOLDS),
          onGrips(HOLDS, SLIDES),
          onGrips(80, SLIDES),
        ],
      ],
      0.06,
      { key: "gripLine", stroke: HUE.grip },
    ),
    dots([[...onGrips(pull, back), 0.11]], HUE.mark, { key: "gripNow" }),
    word(
      "holdsSaid",
      "it holds",
      [onGrips(21, 0)[0], onGrips(0, 33)[1]],
      0.27,
      "right",
    ),
    word(
      "slidesSaid",
      "it slides",
      [onGrips(65, 0)[0], onGrips(0, 43)[1]],
      0.27,
    ),
    ...[0, 20, 40, 60].map((v) =>
      word(
        `grip${v}`,
        String(v),
        [GRIPS.x0 - 0.12, onGrips(0, v)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...[0, 20, 40, 60, 80].map((v) =>
      word(`tug${v}`, String(v), [onGrips(v, 0)[0], GRIPS.y0 - 0.34], SMALL),
    ),
    word(
      "gripAxis",
      "friction, in newtons",
      [GRIPS.x0 - 0.45, 1.75],
      SMALL,
      "left",
    ),
    word("tugAxis", "your pull, in newtons", [4.05, GRIPS.y0 - 0.66], SMALL),
  ];
};
export const ROADS = [
  { key: "dryStop", said: "dry concrete", grip: GRIP.dry, hue: HUE.rough },
  { key: "wetStop", said: "wet concrete", grip: GRIP.wet, hue: "#7fa3b5" },
  { key: "iceStop", said: "ice", grip: GRIP.ice, hue: HUE.ice },
] as const;
/** Scene units to a meter of stopping. */
export const STOP_SCALE = 5.6 / 100;
const wheel = (): Element[] => {
  const c: Vec = [-5.3, 0.25];
  const r = 1.45;
  const y = c[1] - r;
  const X = -1.1;
  return [
    facets([box(-7.45, y - 0.35, -2.3, y)], HUE.rough, { key: "roadUnder" }),
    dots([[...c, r]], HUE.tire, { key: "tire" }),
    dots([[...c, 0.95]], HUE.steel, { key: "rim" }),
    lines(
      Array.from({ length: 5 }, (_, i): Vec[] => {
        const a = (TAU * i) / 5 + 0.3;
        return [
          [c[0] + 0.2 * libm.cos(a), c[1] + 0.2 * libm.sin(a)],
          [c[0] + 0.85 * libm.cos(a), c[1] + 0.85 * libm.sin(a)],
        ];
      }),
      0.13,
      { key: "spokes", stroke: HUE.tire },
    ),
    strokes(
      [
        Array.from({ length: 13 }, (_, i): Vec => {
          const a = lerp(2.5, 0.75, i / 12);
          return [c[0] + 1.75 * libm.cos(a), c[1] + 1.75 * libm.sin(a)];
        }),
      ],
      HUE.speed,
      0.07,
      { key: "turns" },
    ),
    ...arrow(
      "turnHead",
      [c[0] + 1.2, c[1] + 1.27],
      [1, -1.05],
      0.28,
      HUE.speed,
      0.07,
    ),
    ...arrow("onTire", [c[0] + 0.1, y + 0.14], [1, 0], 1.5, HUE.grip, 0.11),
    ...arrow("onRoad", [c[0] - 0.1, y - 0.18], [-1, 0], 1.5, HUE.push, 0.11),
    word("tireSaid", "on the tire", [c[0] + 1.7, y + 0.28], SMALL, "left"),
    word("roadSaid", "on the road", [c[0] - 0.95, y - 0.72], SMALL),
    word(
      "gripOne",
      "As it rolls, the tire doesn't",
      [-7.3, -2.35],
      0.27,
      "left",
    ),
    word(
      "gripTwo",
      "slide: it holds, like a foot.",
      [-7.3, -2.72],
      0.27,
      "left",
    ),
    word(
      "stopHead",
      "Sliding to a stop from 50 kilometers an hour",
      [X, 2.25],
      0.3,
      "left",
    ),
    ...ROADS.flatMap(({ key, said, grip, hue }, i) => {
      const v = 1.15 - 1.3 * i;
      const far = F.stopsIn(CRASH.speed, grip);
      return [
        word(
          `${key}Said`,
          `${said}: ${near(far)} meters`,
          [X, v + 0.38],
          0.28,
          "left",
        ),
        facets([box(X, v - 0.14, X + STOP_SCALE * far, v + 0.16)], hue, {
          key,
        }),
      ];
    }),
    word(
      "slowOne",
      "Half the speed stops in a quarter of the distance.",
      [X, -2.2],
      0.28,
      "left",
    ),
    word(
      "slowTwo",
      "So on ice, go slowly and leave plenty of room.",
      [X, -2.6],
      0.28,
      "left",
    ),
  ];
};
const friction = (b: ForceBuild): Element[] => [
  ...shown("closeUp", only(b.step, 0, 2), closeUp),
  ...shown("holding", only(b.step, 1, 2), () => holding(b)),
  ...shown("rolling", only(b.step, 2, 2), wheel),
  note(
    "frictionNote",
    at(
      [
        "A sketch, far taller than life; its arrows have no scale. How this makes friction is still being worked out: Urbakh 2004.",
        "Worked out for rubber on dry concrete, with the grip UC San Diego gives: 1.0 of its weight holding, 0.8 sliding.",
        "Worked out from sliding rubber's grip: 0.8, 0.25 and 0.1 of the weight. Real tires vary. The wheel's arrows have no scale.",
      ],
      b.step,
    ),
  ),
];

// ----- A crash ----------------------------------------------------------------------------------------

const STOPS = { x0: -6.2, x1: 1.0, y0: -2.15, y1: 2.2 } as const;
/** Where a time in seconds and a force in kilonewtons are on the chart. */
export const onStops = (s: number, kn: number): Vec => [
  lerp(STOPS.x0, STOPS.x1, s / 0.2),
  lerp(STOPS.y0, STOPS.y1, kn / 50),
];
const momentum = ({ stop }: ForceBuild): Element[] => {
  const now = F.brought(BODY, CRASH.speed, stop);
  const [a, b] = [onStops(0, 0), onStops(stop, now.force / 1000)];
  return [
    lines(
      [
        [onStops(0, 0), onStops(0.2, 0)],
        [onStops(0, 0), onStops(0, 50)],
        ...[20, 40].map((v): Vec[] => [onStops(0, v), onStops(0.2, v)]),
      ],
      0.016,
      { key: "stopGrid", opacity: 0.6 },
    ),
    lines(
      [
        Array.from({ length: 46 }, (_, i): Vec => {
          const s = lerp(0.0197, 0.2, (i / 45) * (i / 45));
          return onStops(s, F.brought(BODY, CRASH.speed, s).force / 1000);
        }),
      ],
      0.03,
      { key: "stopCurve", opacity: 0.9 },
    ),
    facets([box(a[0], a[1], b[0], b[1])], HUE.stopped, { key: "change" }),
    ...[0, 20, 40].map((v) =>
      word(
        `kilo${v}`,
        v === 0 ? "0" : `${v},000`,
        [STOPS.x0 - 0.12, onStops(0, v)[1] - 0.09],
        SMALL,
        "right",
      ),
    ),
    ...[0, 0.05, 0.1, 0.15, 0.2].map((v) =>
      word(
        `stopAt${Math.round(v * 100)}`,
        v === 0 ? "0" : String(v),
        [onStops(v, 0)[0], STOPS.y0 - 0.34],
        SMALL,
      ),
    ),
    word("kiloAxis", "newtons", [STOPS.x0 - 1.0, 2.42], SMALL, "left"),
    word("stopAxis", "seconds to stop", [-2.6, STOPS.y0 - 0.66], SMALL),
    word("stopHead", "A test dummy of 70 kilograms,", [1.75, 2.2], 0.3, "left"),
    word(
      "stopToo",
      "stopped from 50 kilometers an hour",
      [1.75, 1.8],
      0.3,
      "left",
    ),
    word(
      "stopIn",
      `in ${figures(stop, 2)} seconds: ${near(now.force)} newtons,`,
      [1.75, 1.15],
      0.28,
      "left",
    ),
    word(
      "stopTimes",
      `${near(now.force / (BODY * F.G))} times its weight,`,
      [1.75, 0.75],
      0.28,
      "left",
    ),
    word(
      "stopOver",
      `over ${near(100 * now.far)} centimeters`,
      [1.75, 0.35],
      0.28,
      "left",
    ),
    word("sumOne", "70 kg × 14 m/s = 970 kg m/s", [1.75, -0.5], 0.3, "left"),
    word(
      "sumTwo",
      "of momentum to take away, each time",
      [1.75, -0.9],
      0.28,
      "left",
    ),
    word(
      "likeOne",
      "An egg caught in a moving hand, bent knees,",
      [1.75, -1.7],
      0.27,
      "left",
    ),
    word(
      "likeTwo",
      "a helmet and a mat all add time.",
      [1.75, -2.08],
      0.27,
      "left",
    ),
  ];
};
/** Newtons to a scene unit for the two stops. */
export const CRASH_FORCE = 20_000;
/** How long each stop takes, and its force. */
export const BELTED = F.brought(
  BODY,
  CRASH.speed,
  (2 * CRASH.front) / CRASH.speed,
);
export const UNBELTED = F.brought(
  BODY,
  CRASH.speed,
  (2 * CRASH.hard) / CRASH.speed,
);
const dummy = (key: string, [x, y]: Vec, k: number, belt: boolean): Element =>
  group({ key }, [
    strokes(
      [
        [
          [x - 0.12 * k, y],
          [x + 0.5 * k, y + 0.06 * k],
          [x + 0.72 * k, y - 0.42 * k],
        ],
        [
          [x - 0.12 * k, y + 0.02 * k],
          [x - 0.2 * k, y + 0.72 * k],
        ],
        [
          [x - 0.18 * k, y + 0.62 * k],
          [x + 0.14 * k, y + 0.34 * k],
          [x + 0.55 * k, y + 0.44 * k],
        ],
      ],
      "#c9a227",
      0.19 * k,
      { key: "limbs" },
    ),
    dots([[x - 0.17 * k, y + 1.0 * k, 0.2 * k]], "#c9a227", { key: "head" }),
    dots([[x - 0.1 * k, y + 1.0 * k, 0.055 * k]], INK, { key: "target" }),
    ...(belt
      ? [
          strokes(
            [
              [
                [x - 0.3 * k, y + 0.78 * k],
                [x - 0.02 * k, y + 0.06 * k],
              ],
            ],
            "#33506b",
            0.08 * k,
            { key: "belt" },
          ),
        ]
      : []),
  ]);
const belts = (): Element[] => {
  const row = (key: string, y: number, belt: boolean): Element => {
    const f = belt ? BELTED : UNBELTED;
    return group({ key }, [
      facets([box(-7.45, y - 0.14, -2.9, y)], HUE.rough, { key: "road" }),
      facets([box(-3.35, y, -2.9, y + 1.45)], HUE.wall, { key: "block" }),
      car("testCar", [-4.95, y], 0.92, { folds: 0.42, open: true }),
      dummy("dummy", [belt ? -5.35 : -4.72, y + 0.62], 0.72, belt),
      ...arrow(
        "stopForce",
        [-2.45, y + 0.24],
        [1, 0],
        f.force / CRASH_FORCE,
        HUE.push,
        0.14,
      ),
      word(
        "head",
        belt ? "with a belt" : "without one",
        [-2.45, y + 1.5],
        0.3,
        "left",
      ),
      word(
        "how",
        belt
          ? "stops with the car, over 60 centimeters, in 0.09 seconds"
          : "keeps going at 50, then stops over 5 centimeters, in 0.007 seconds",
        [-2.45, y + 1.1],
        0.28,
        "left",
      ),
      word(
        "force",
        `${near(f.force, belt ? 2 : 3)} newtons`,
        [-2.45, y + 0.72],
        0.28,
        "left",
      ),
    ]);
  };
  return [
    row("withBelt", 0.95, true),
    row("withoutBelt", -1.3, false),
    scaleBar(
      "crashScale",
      [-7.35, -2.0],
      20_000 / CRASH_FORCE,
      "20,000 newtons",
    ),
    word(
      "lifeOne",
      "In the front seat of a car, a lap and shoulder belt cuts the risk of dying in a crash by 45%.",
      [-7.45, -2.7],
      0.28,
      "left",
    ),
  ];
};
const crash = (b: ForceBuild): Element[] => [
  ...shown("momentum", only(b.step, 0, 1), () => momentum(b)),
  ...shown("belts", only(b.step, 1, 1), belts),
  note(
    "crashNote",
    at(
      [
        "Worked out for a steady force: mass times speed, over time. In life the force rises and falls, and its peak is higher.",
        "An example with a test dummy, worked out for steady forces; the two distances are chosen. What belts save: IIHS.",
      ],
      b.step,
    ),
  ),
];

// ----- The whole --------------------------------------------------------------------------------------

export interface ForceBuild {
  readonly shows: ForceView;
  readonly step: number;
  /** Seconds, or minutes for the Space Station. */
  readonly t: number;
  readonly push: number;
  readonly pull: number;
  readonly height: number;
  readonly far: number;
  readonly speed: number;
  readonly stop: number;
  readonly outline?: string | undefined;
}
const DRAW: Readonly<Record<ForceView, (b: ForceBuild) => Element[]>> = {
  keep,
  push,
  pairs,
  fall,
  weight,
  gravity,
  friction,
  crash,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "pucks",
  "speeds",
  "steady",
  "carts",
  "bend",
  "swimming",
  "launch",
  "resting",
  "drops",
  "mosts",
  "dive",
  "worlds",
  "upThere",
  "floating",
  "everything",
  "farther",
  "cannon",
  "closeUp",
  "holding",
  "rolling",
  "momentum",
  "belts",
];
const INKED = [
  "concrete",
  "ice",
  "space",
  "top",
  "speedNow",
  "shell",
  "bed",
  "blocks",
  "carAbove",
  "wall",
  "rocket",
  "cover",
  "tube",
  "fallNow",
  "sky",
  "ground",
  "earthCurve",
  "room",
  "floorTwo",
  "farThing",
  "mountain",
  "lower",
  "rubber",
  "tire",
  "change",
];
export const drawForces = (b: ForceBuild): Element[] => [
  group(
    { key: "forces", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const FORCE_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: ForceView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  onGround: VIEW("keep", ", the default, at step 0"),
  onIce: VIEW("keep", ", the default, at step 0"),
  inSpace: VIEW("keep", ", the default, at step 0"),
  speedNow: VIEW("keep", ", the default, at step 1"),
  steadyCar: VIEW("keep", ", the default, at step 2"),
  cart1: VIEW("push", " at step 0"),
  cart2: VIEW("push", " at step 0"),
  cart4: VIEW("push", " at step 0"),
  velocity: VIEW("push", " at step 1"),
  turning: VIEW("push", " at step 1"),
  swimmer: VIEW("pairs", " at step 0"),
  onWall: VIEW("pairs", " at step 0"),
  onSwimmer: VIEW("pairs", " at step 0"),
  rocket: VIEW("pairs", " at step 1"),
  gas: VIEW("pairs", " at step 1"),
  book: VIEW("pairs", " at step 2"),
  tablePush: VIEW("pairs", " at step 2"),
  bookWeight: VIEW("pairs", " at step 2"),
  onEarth: VIEW("pairs", " at step 2"),
  inAir: VIEW("fall", " at step 0"),
  noAir: VIEW("fall", " at step 0"),
  fallingPerson: VIEW("fall", " at step 1"),
  fallingCat: VIEW("fall", " at step 1"),
  fallingAnt: VIEW("fall", " at step 1"),
  diver: VIEW("fall", " at step 2"),
  airPush: VIEW("fall", " at step 2, once it is falling"),
  earthWeight: VIEW("weight", " at step 0"),
  moonWeight: VIEW("weight", " at step 0"),
  jupiterWeight: VIEW("weight", " at step 0"),
  station: VIEW("weight", " at step 1"),
  pullNow: VIEW("weight", " at step 1"),
  floater: VIEW("weight", " at step 2"),
  earthPullsYou: VIEW("gravity", " at step 0"),
  youPullEarth: VIEW("gravity", " at step 0"),
  farNow: VIEW("gravity", " at step 1"),
  shotLine: VIEW("gravity", " at step 2"),
  touches: VIEW("friction", " at step 0"),
  rubber: VIEW("friction", " at step 1"),
  gripLine: VIEW("friction", " at step 1"),
  tire: VIEW("friction", " at step 2"),
  dryStop: VIEW("friction", " at step 2"),
  iceStop: VIEW("friction", " at step 2"),
  change: VIEW("crash", " at step 0"),
  withBelt: VIEW("crash", " at step 1"),
  withoutBelt: VIEW("crash", " at step 1"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "keep" things keep going; "push" force, mass and acceleration; "pairs" forces come in pairs; "fall" falling, with air and without; "weight" mass and weight, and why astronauts float; "gravity" the pull between things, and orbits; "friction" what it is and what it is for; "crash" a stop in less time or more. */
  shows: z.enum(FORCE_VIEWS).default("keep"),
  /** "keep": 0 three pucks, 1 their speeds, 2 a car at a steady speed. "push": 0 one push on three masses, 1 speed, velocity and acceleration. "pairs": 0 a swimmer, 1 a rocket, 2 a book on a table. "fall": 0 a hammer and a feather, 1 how fast at most, 2 why. "weight": 0 three worlds, 1 gravity at the Space Station, 2 why astronauts float. "gravity": 0 any two things, 1 by distance, 2 Newton's cannon. "friction": 0 close up, 1 holding and sliding, 2 a wheel. "crash": 0 momentum and time, 1 a seat belt. */
  step: z.number().default(0),
  /** Seconds since it began, in "keep" at steps 0 and 1 (to 12), "push" (to 3 at step 0) and "fall" (to 4 at step 0, and 15); minutes in "weight" at step 2, where 93 is once around. Each step has its own unless given. */
  t: z.number().min(0).max(200).optional(),
  /** The push on the carts in "push" at step 0, in newtons. */
  push: z.number().min(0.5).max(8).default(4),
  /** The pull on the block in "friction" at step 1, in newtons: past 49 it slides. */
  pull: z.number().min(0).max(80).default(30),
  /** Kilometers above the ground in "weight" at step 1. */
  height: z.number().min(0).max(20_000).default(STATION),
  /** How far from the Earth's middle in "gravity" at step 1, in Earth's radii: 1 is the ground. */
  far: z.number().min(1).max(8).default(2),
  /** What the cannon fires at in "gravity" at step 2, in kilometers a second: 6.7 goes around, and 9.5 away. */
  speed: z.number().min(0.5).max(12).default(6.7),
  /** How long the stop takes in "crash" at step 0, in seconds. */
  stop: z.number().min(0.02).max(0.2).default(0.1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): ForceBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  const times = TIMES[p.shows];
  return {
    shows: p.shows,
    step: p.step,
    t: p.t ?? (times === undefined ? 0 : at(times, p.step)),
    push: p.push,
    pull: p.pull,
    height: p.height,
    far: p.far,
    speed: p.speed,
    stop: p.stop,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Forces = component({
  describe: "Forces, motion and gravity, worked out from Newton's laws.",
  props,
  presets: "asset",
  render: (p: Props) => drawForces(buildOf(p)),
  bounds: () => FORCE_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawForces(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
