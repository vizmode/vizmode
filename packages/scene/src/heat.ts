/**
 * Heat, temperature and the states of matter (notebooks/assets.md, "Heat
 * and temperature"), in seven views, by "shows":
 *
 * - "states": one box of particles, whose temperature is a number to turn:
 *   solid, liquid and gas (0 to 2);
 * - "melting": water warmed from ice to steam, why its temperature stands
 *   still on the way, and why it boils cooler on a mountain (0 to 2);
 * - "measure": a cup and a lake, where temperature isn't heat, and what a
 *   thermometer does (0 to 1);
 * - "moves": heat along a spoon, in rising water and across empty space,
 *   and why metal feels colder than wood (0 to 3);
 * - "ice": why it floats, and a pond in winter (0 to 1);
 * - "scale": absolute zero, and how cold and hot things are (0 to 1);
 * - "evens": why things cool and don't warm up by themselves (0 to 1).
 *
 * The box and the shared energy are run, not drawn by hand, and the rest
 * is worked out from measured numbers (heat-laws.ts).
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { borrowed } from "./cycle-place.ts";
import { box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { falls, plate } from "./force-art.ts";
import type { Vec } from "./geometry.ts";
import { linear } from "./gradient.ts";
import * as A from "./heat-art.ts";
import * as H from "./heat-laws.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { Person } from "./person.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";
import { world } from "./world-flat.ts";

export const HEAT_VIEWS = [
  "states",
  "melting",
  "measure",
  "moves",
  "ice",
  "scale",
  "evens",
] as const;
export type HeatView = (typeof HEAT_VIEWS)[number];
export const LAST: Readonly<Record<HeatView, number>> = {
  states: 2,
  melting: 2,
  measure: 1,
  moves: 3,
  ice: 1,
  scale: 1,
  evens: 1,
};
/** The time each step shows when none is given: minutes for the spoons, and seconds for the rest. */
export const TIMES: Readonly<Partial<Record<HeatView, readonly number[]>>> = {
  measure: [0, 12],
  moves: [3, 0, 0, 0],
  evens: [10, 0],
};

export const HUE = {
  particle: "#3f7fb5",
  water: "#4a93c4",
  ice: "#9fcbe4",
  steam: "#b88a5a",
  hot: "#d1553d",
  cold: "#3f78b8",
  mark: "#d1495b",
  night: "#1c2b45",
  pale: "#e8ecf4",
  urgent: "#b8323f",
  onUrgent: "#ffffff",
  metal: "#7d8b99",
  wood: "#b5803f",
  many: "#4f9a5e",
} as const;
const INK = "#22333d";
const SMALL = 0.25;
type Align = "left" | "center" | "right";

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [string, string, string];
const SAID: Readonly<Record<HeatView, readonly Said[]>> = {
  states: [
    [
      "Solid, liquid and gas are the same particles",
      "Everything is made of particles too small to see, which never stop moving. They also pull on each other.",
      "Temperature is how hard they jiggle. While it is low, the pull wins: each stays in its place, in a solid.",
    ],
    [
      "Melting: they shake loose, and slip past each other",
      "The same box, warmer. The particles still touch, but they have left their places and can trade neighbors.",
      "So a liquid flows, and takes the shape of whatever holds it. A few on top already get away: evaporation.",
    ],
    [
      "Boiling: they fly apart",
      "Warmer still, they move too fast for the pull to hold. Each goes its own way until it hits something.",
      "So a gas fills whatever it is in. It is mostly empty space, which is why it can be squeezed.",
    ],
  ],
  melting: [
    [
      "The heat goes in, but the thermometer stands still",
      "Warm a kilogram of ice steadily, from 20 degrees below freezing. Its temperature climbs, and stops twice.",
      "While ice melts it stays at 0 °C, and while water boils it stays at 100 °C, until all of it has changed.",
    ],
    [
      "Where the heat goes meanwhile",
      "To warm something, heat makes its particles move faster, and the thermometer shows it.",
      "To melt or boil it, heat pulls them loose from each other instead. They move no faster, so nothing shows.",
    ],
    [
      "On a mountain, water boils cooler",
      "The air presses on the water and holds its particles in. Higher up there is less air above, and less pressure.",
      "So they get away sooner. The water can't get hotter than that, so food takes longer to cook.",
    ],
  ],
  measure: [
    [
      "Temperature isn't heat",
      "Temperature is how hard each particle jiggles, on average. Heat is energy on its way from hot to cold.",
      "The cup is much hotter. But the cool lake took far more heat to warm, since there is so much more of it.",
    ],
    [
      "What a thermometer does",
      "Heat goes from the hot water into the thermometer, until both are equally hot. Then it stops.",
      "So a thermometer shows its own temperature. Give it time, and that is the water's temperature too.",
    ],
  ],
  moves: [
    [
      "Heat moves along a spoon: conduction",
      "In the hot soup, particles jiggle hard and bump their neighbors, which bump theirs, all along the spoon.",
      "In metal, loose electrons carry heat too, so it goes far faster than in wood. So pots have wooden handles.",
    ],
    [
      "Heat moves with what carries it: convection",
      "Water swells a little as it warms, so a liter of it weighs less. The warm water floats up through the cold.",
      "Cold water sinks to take its place, is warmed in its turn, and around it goes. Air does the same.",
    ],
    [
      "Heat crosses empty space: radiation",
      "Everything gives off light. Unless it is glowing hot, this is mostly infrared, which our eyes can't see.",
      "What the light lands on gets warmer. It needs nothing to travel in, so the Sun can warm us from so far away.",
    ],
    [
      "Why metal feels colder than wood",
      "Both blocks have been in the room all day, so both are at 21 °C. A thermometer would show no difference.",
      "But your finger is warmer, and metal draws its heat away fast. You feel your own skin cooling, not the block.",
    ],
  ],
  ice: [
    [
      "Why ice floats",
      "As water freezes, its particles line up in open rings, which take more room than when they are loose.",
      "So a liter of ice weighs less than a liter of water, and floats. Most other solids sink in their own liquid.",
    ],
    [
      "So a pond freezes from the top",
      "Water is heaviest at 4 °C. In winter that water sinks, while colder water stays on top, and freezes there.",
      "The ice then keeps the cold out. Below it the water stays liquid, and fish can live through the winter.",
    ],
  ],
  scale: [
    [
      "How cold can it get?",
      "Cooling something takes motion away from its particles. Once there is none left to take, it can't get colder.",
      "That is absolute zero, at -273.15 °C or -459.67 °F. Nothing has ever reached it, though some came close.",
    ],
    [
      "From empty space to the middle of the Sun",
      "Counted from absolute zero, in kelvins. Each mark is ten times as hot as the one before it.",
      "So absolute zero isn't on this line at all. However far you go to the left, it is still farther.",
    ],
  ],
  evens: [
    [
      "Why things cool, and don't warm up by themselves",
      "A hot block touches a cold one. Here a bit of energy goes to a neighbor, any neighbor, purely by chance.",
      "Nothing tells it to even out, and yet it does. Afterward it only wobbles, and it doesn't go back.",
    ],
    [
      "There are just more ways to be even",
      "Count the ways to share out the energy. Most have about half on each side, and in big blocks nearly all.",
      "So that is where chance leads, and heat goes from hot to cold. The count of ways is what entropy measures.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = ({ shows, step }: HeatBuild): Element[] =>
  SAID[shows].flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word("said", one, [-7.45, 3.46], 0.28, "left"),
      word("saidToo", two, [-7.45, 3.09], 0.28, "left"),
    ]),
  );
const note = (key: string, s: string): Element =>
  word(key, s, [-7.45, -3.28], SMALL, "left");
/** Lines of words, one under the other. */
const told = (
  key: string,
  said: readonly string[],
  [x, y]: Vec,
  size = SMALL,
  align: Align = "left",
  fill?: string,
): Element =>
  group(
    { key },
    said.flatMap((s, i) =>
      s === ""
        ? []
        : [
            word(
              `line${i}`,
              s,
              [x, y - i * (size + 0.1)],
              size,
              align,
              ...(fill === undefined ? [] : [fill]),
            ),
          ],
    ),
  );
const at = <T>(all: readonly T[], step: number): T =>
  all[Math.min(all.length - 1, Math.round(step))]!;
/** A number, with a true minus sign and commas. */
const figures = (v: number, places = 0): string =>
  v
    .toLocaleString("en-US", {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    })
    .replace(/^-0$/, "0");
const celsius = (v: number, places = 0): string => `${figures(v, places)} °C`;
/** A number to so many figures. */
const near = (v: number, n = 2): string =>
  v === 0 ? "0" : v.toLocaleString("en-US", { maximumSignificantDigits: n });
const inked = (
  key: string,
  s: string,
  where: Vec,
  size: number = SMALL,
  align: Align = "center",
  fill: string = INK,
): Element => text(s, { key, at: where, size, fill, align });

// ----- Arrows, charts and the red bar -------------------------------------------------------------------

/** An arrow along a line, its head at the end. */
const arrow = (
  key: string,
  way: readonly Vec[],
  color: string,
  width = 0.085,
): Element => {
  const to = way.at(-1)!;
  const from = way.at(-2)!;
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [u, v] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const h = 3 * width;
  const barb = (side: 1 | -1): Vec => [
    to[0] - h * (u + 0.7 * side * v),
    to[1] - h * (v - 0.7 * side * u),
  ];
  return group({ key }, [
    strokes([way], color, width, { key: "shaft" }),
    lines([[barb(1), to, barb(-1)]], width, { key: "head", stroke: color }),
  ]);
};
interface Chart {
  readonly x: readonly [from: number, to: number, at0: number, at1: number];
  readonly y: readonly [from: number, to: number, at0: number, at1: number];
}
export const onX = ({ x: [a, b, p, q] }: Chart, v: number): number =>
  lerp(p, q, (v - a) / (b - a));
export const onY = ({ y: [a, b, p, q] }: Chart, v: number): number =>
  lerp(p, q, (v - a) / (b - a));
const on = (c: Chart, x: number, y: number): Vec => [onX(c, x), onY(c, y)];
/** A chart's axes, with marks and their words. */
const axes = (
  c: Chart,
  xs: readonly (readonly [number, string])[],
  ys: readonly (readonly [number, string])[],
  xName: string,
  yName: string,
): Element[] => [
  lines(
    ys.slice(1).map(([v]): Vec[] => [
      [c.x[2], onY(c, v)],
      [c.x[3], onY(c, v)],
    ]),
    0.014,
    { key: "grid", opacity: 0.6 },
  ),
  lines(
    [
      [
        [c.x[2], c.y[3]],
        [c.x[2], c.y[2]],
        [c.x[3], c.y[2]],
      ],
    ],
    0.028,
    { key: "axes" },
  ),
  ...xs.map(([v, s], i) =>
    word(`across${i}`, s, [onX(c, v), c.y[2] - 0.32], SMALL),
  ),
  ...ys.map(([v, s], i) =>
    word(`up${i}`, s, [c.x[2] - 0.13, onY(c, v) - 0.09], SMALL, "right"),
  ),
  ...(xName === ""
    ? []
    : [
        word(
          "acrossName",
          xName,
          [(c.x[2] + c.x[3]) / 2, c.y[2] - 0.62],
          SMALL,
        ),
      ]),
  ...(yName === ""
    ? []
    : [word("upName", yName, [c.x[2] - 0.5, c.y[3] + 0.17], SMALL, "left")]),
];
/** What to do for a burn, where there is boiling water: the UK's health service and the American Red Cross. */
const burn = (): Element =>
  group({ key: "burnHelp" }, [
    path(P.rect(-7.45, -2.98, 14.9, 0.48, 0.08), {
      key: "bar",
      fill: HUE.urgent,
      stroke: null,
    }),
    text(
      "A burn from hot water or steam? Hold it under cool running water for 20 minutes. No ice. If it is large or deep, get help now.",
      {
        key: "first",
        at: [-7.28, -2.82],
        size: 0.25,
        fill: HUE.onUrgent,
        align: "left",
      },
    ),
  ]);

export interface HeatBuild {
  readonly shows: HeatView;
  readonly step: number;
  readonly t: number;
  readonly temperature: number;
  readonly heat: number;
  readonly height: number;
  readonly outline: string | undefined;
}

// ----- "states" ---------------------------------------------------------------------------------------

/** The temperature of the box at each step, of 100. */
export const SET = [8, 50, 100] as const;
/** About where the box melts and boils, of 100: where its crystal order goes, and where most particles have come loose. */
export const TURNS = { melts: 36, boils: 68 } as const;
const CELL = 0.325;
export const CHAMBER = {
  x0: -7.35,
  x1: -7.35 + H.BOX.wide * CELL,
  y0: -2.85,
  y1: -2.85 + H.BOX.tall * CELL,
} as const;
const STATES = [
  {
    key: "solid",
    name: "a solid",
    says: [
      "Each particle trembles in its",
      "place, held by its neighbors.",
      "",
      "It keeps its own shape, and",
      "can hardly be squeezed.",
    ],
  },
  {
    key: "liquid",
    name: "a liquid",
    says: [
      "The particles still touch, but",
      "they slip past each other.",
      "",
      "It flows to the shape of its",
      "jar, and can hardly be squeezed.",
    ],
  },
  {
    key: "gas",
    name: "a gas",
    says: [
      "The particles are far apart,",
      "and hit whatever is around.",
      "",
      "It fills all of its jar, and",
      "can be squeezed.",
    ],
  },
] as const;
const everyday = (key: string, t: number): Element[] => {
  if (key === "solid") {
    return [
      A.iceCube("cubeBack", [5.75, 0.72], 0.95, 8),
      A.iceCube("cubeFront", [4.75, 0.66], 1.05, -5),
    ];
  }
  const jar = { x0: 4.45, x1: 6.0, y0: 0.15, y1: 1.85 };
  if (key === "liquid") {
    return [A.jarBack(jar), ...A.waterIn(jar, 1.35), ...A.jarFront(jar)];
  }
  return [A.campPot("potOn", [5.2, -0.05], 0.95, t)];
};
const states = (b: HeatBuild): Element[] => {
  const { x0, y0, x1, y1 } = CHAMBER;
  const T = b.temperature;
  const spots = H.boxAt(T, b.t).map(
    ([x, y]) => [x0 + x * CELL, y0 + y * CELL, 0.5 * CELL] as const,
  );
  const melted = ramp(T, TURNS.melts - 4, TURNS.melts + 4);
  const boiled = ramp(T, TURNS.boils - 4, TURNS.boils + 4);
  const much = [1 - melted, melted * (1 - boiled), boiled];
  const [foot, tall] = [-2.1, 4.5];
  const mark = (key: string, v: number, s: string): Element =>
    group({ key }, [
      lines(
        [
          [
            [1.55, foot + (v / 100) * tall],
            [1.75, foot + (v / 100) * tall],
          ],
        ],
        0.03,
        { key: "tick" },
      ),
      word("says", s, [1.85, foot + (v / 100) * tall - 0.09], SMALL, "left"),
    ]);
  return [
    group({ key: "box" }, [
      ...A.chamber(x0, y0, x1, y1),
      ...A.balls("particles", spots, HUE.particle),
    ]),
    A.thermometer("dial", [1.25, foot - 0.36], tall, T / 100, 1.2),
    mark("meltsAt", TURNS.melts, "it melts"),
    mark("boilsAt", TURNS.boils, "it boils"),
    ...STATES.flatMap(({ key, name, says }, i) =>
      shown(key, clamp(2 * much[i]! - 1), () => [
        word("name", name, [3.55, 2.3], 0.34, "left"),
        ...everyday(key, b.t),
        told("says", says, [3.55, -0.6]),
      ]),
    ),
    note(
      "how",
      `A model: ${H.BOX.count} particles that pull and push on each other, in a flat box. No one told them when to melt. Real ones are far smaller.`,
    ),
  ];
};

// ----- "melting" --------------------------------------------------------------------------------------

export const WARMING: Chart = {
  x: [0, H.STAGES.all, -6.55, 1.0],
  y: [H.WATER.from, H.WATER.to, -1.5, 2.25],
};
const JAR = { x0: 3.1, x1: 5.5, y0: -1.2, y1: 1.72 } as const;
const curve = ({ heat, t, step }: HeatBuild): Element[] => {
  const s = H.STAGES;
  const now = H.warmed(heat);
  const c = WARMING;
  const piece = (key: string, a: number, z: number, color: string) =>
    lines(
      [[on(c, a, H.warmed(a).degrees), on(c, z, H.warmed(z).degrees)]],
      0.09,
      { key, stroke: color },
    );
  // The jar holds a fixed weight of water, so its level falls as the steam leaves.
  const level = lerp(JAR.y0, 0.9, now.ice + now.water);
  const cubes = [
    [3.75, 0, 0.92, 7],
    [4.85, 0.12, 0.86, -9],
    [4.3, -0.72, 0.8, 4],
  ] as const;
  const boiling = ramp(now.degrees, 97, 100) * (now.water > 0.02 ? 1 : 0);
  return shown("warming", only(step, 0, 2), () => [
    ...axes(
      c,
      [
        [0, "0"],
        [1000, "1,000"],
        [2000, "2,000"],
        [3000, "3,000"],
      ],
      [
        [-20, "-20"],
        [0, "0"],
        [50, "50"],
        [100, "100"],
      ],
      "kilojoules of heat put in",
      "°C",
    ),
    piece("iceWarms", 0, s.iced, HUE.cold),
    piece("iceMelts", s.iced, s.melted, HUE.ice),
    piece("waterWarms", s.melted, s.hot, HUE.water),
    piece("waterBoils", s.hot, s.boiled, HUE.hot),
    piece("steamWarms", s.boiled, s.all, HUE.steam),
    word("melts", "ice melts", [-5.5, onY(c, 0) - 0.33], 0.27, "left"),
    word("boils", "water boils away", [-1.85, onY(c, 100) + 0.23], 0.27),
    word("warms", "water warms", [-4.75, onY(c, 27)], 0.27, "left"),
    dots([[...on(c, heat, now.degrees), 0.13]], HUE.mark, { key: "heatNow" }),
    word(
      "reads",
      `${figures(heat)} kilojoules: ${celsius(now.degrees)}`,
      [2.35, 2.5],
      0.3,
      "left",
    ),
    group({ key: "jar" }, [
      A.burner("stove", 3.5, 5.1, -1.33, t),
      A.jarBack(JAR),
      ...A.waterIn(
        JAR,
        Math.max(
          JAR.y0,
          level * (now.water > 0.01 ? 1 : 0) + (now.water > 0.01 ? 0 : JAR.y0),
        ),
      ),
      ...A.bubbles("bubbles", JAR, level, boiling, 0.4 * t),
      ...cubes.flatMap(([x, y, size, turned], i) => {
        const left = clamp(now.ice * 1.02);
        // Ice floats: it sits at the top of the water, or on the floor while there is none.
        const k = libm.cbrt(left);
        const floats = clamp(3 * now.water);
        const floor = JAR.y0 + 0.47 + (i === 2 ? 0.86 : 0);
        return left < 0.02
          ? []
          : [
              A.iceCube(
                `cube${i}`,
                [x, lerp(floor, 0.64 + y, floats)],
                size * k,
                turned,
              ),
            ];
      }),
      ...A.jarFront(JAR),
      A.thermometer(
        "stands",
        [5.18, -0.85],
        2.3,
        (now.degrees - H.WATER.from) / (H.WATER.to - H.WATER.from),
        0.75,
      ),
    ]),
    ...A.steam("steamUp", [4.0, 1.8], 1.2, 0.42, boiling * 0.9, t),
    told(
      "parts",
      [
        `ice ${figures(100 * now.ice)}%`,
        `water ${figures(100 * now.water)}%`,
        `steam ${figures(100 * now.steam)}%`,
      ],
      [5.95, 0.9],
      0.27,
    ),
    note(
      "how",
      "Worked out for 1 kilogram at the pressure of the air by the sea, from measured heats: NIST, and the IAPWS for ice.",
    ),
  ]);
};
/** What each change takes for a kilogram of water, in kilojoules. */
export const TAKES = [
  { key: "toMelt", said: "melt it, at 0 °C", heat: H.WATER.melts },
  {
    key: "toWarm",
    said: "warm it, from 0 to 100 °C",
    heat: 100 * H.WATER.water,
  },
  { key: "toBoil", said: "boil it away, at 100 °C", heat: H.WATER.boils },
] as const;
const TAKES_BAR = { x: -1.55, long: 7.6 / 2256.5 } as const;
const close = (i: number, [x, y]: Vec): readonly [number, number, number][] => {
  const r = 0.15;
  const six = (k: number, d: number, off = 0): [number, number, number] => [
    x + d * libm.cos(((60 * k + off) * Math.PI) / 180),
    y + d * libm.sin(((60 * k + off) * Math.PI) / 180),
    r,
  ];
  if (i === 0) {
    return [[x, y, r], ...[0, 1, 2, 3, 4, 5].map((k) => six(k, 0.34))];
  }
  if (i === 1) {
    return [
      [x - 0.33, y + 0.18, r],
      [x + 0.02, y + 0.24, r],
      [x + 0.36, y + 0.1, r],
      [x - 0.2, y - 0.14, r],
      [x + 0.14, y - 0.09, r],
      [x - 0.52, y - 0.12, r],
      [x + 0.46, y - 0.22, r],
    ];
  }
  return [
    [x - 0.75, y + 0.3, r],
    [x - 0.1, y + 0.02, r],
    [x + 0.62, y + 0.28, r],
    [x + 0.8, y - 0.3, r],
    [x - 0.58, y - 0.34, r],
  ];
};
const whereTo = ({ step }: HeatBuild): Element[] =>
  shown("whereTo", only(step, 1, 2), () => [
    word(
      "heading",
      "Heat for a kilogram of water, in kilojoules, to",
      [-7.45, 2.42],
      0.28,
      "left",
    ),
    ...TAKES.map(({ key, said, heat }, i) => {
      const y = 1.62 - 1.12 * i;
      const end = TAKES_BAR.x + heat * TAKES_BAR.long;
      return group({ key }, [
        ...A.balls("particles", close(i, [-6.5, y]), HUE.particle),
        word("says", said, [-5.35, y - 0.1], 0.28, "left"),
        facets(
          [box(TAKES_BAR.x, y - 0.27, end, y + 0.27)],
          i === 1 ? HUE.water : HUE.hot,
          { key: "bar" },
        ),
        word("much", figures(heat), [end + 0.13, y - 0.1], 0.3, "left"),
      ]);
    }),
    told(
      "means",
      [
        "To boil water away takes over five times the heat it took to bring it from freezing to a boil.",
        "Steam gives that heat back when it turns to water on your skin. So steam can burn worse than boiling water.",
      ],
      [-7.45, -1.72],
      0.27,
    ),
    note(
      "how",
      "Measured heats: NIST, and the IAPWS for ice. Red is heat the thermometer doesn't show. The particles are a sketch.",
    ),
  ]);
const PEAKS = { x0: -7.45, x1: 0.75, y0: -2.35, y1: 2.72 } as const;
export const CLIMB: Chart = {
  x: [70, 100, 2.15, 6.95],
  y: [0, H.EVEREST.up, -2.0, 1.45],
};
const mountainSide = ({ step, height, t }: HeatBuild): Element[] => {
  const c = CLIMB;
  const top = c.y[3];
  const side = A.slope(PEAKS, top);
  const y = onY(c, height);
  const boils = H.boilsAt(H.airAt(height));
  return shown("climb", only(step, 2, 2), () => [
    group({ key: "upHigh" }, A.mountain(PEAKS, top)),
    A.campPot("potUp", [A.onSlope(side, y) - 0.25, y - 0.02], 0.55, t),
    lines(
      [
        [
          [A.onSlope(side, y) + 0.1, y],
          [PEAKS.x1, y],
        ],
        [
          [c.x[2], y],
          [onX(c, boils), y],
        ],
      ],
      0.025,
      { key: "level", dash: [0.1, 0.1], stroke: HUE.mark },
    ),
    ...axes(
      c,
      [
        [80, "80"],
        [90, "90"],
        [100, "100 °C"],
      ],
      [
        [0, "0"],
        [2000, "2,000"],
        [4000, "4,000"],
        [6000, "6,000"],
        [8000, "8,000"],
      ],
      "",
      "",
    ),
    strokes(
      [
        Array.from({ length: 25 }, (_, i): Vec => {
          const up = (i / 24) * H.EVEREST.up;
          return on(c, H.boilsAt(H.airAt(up)), up);
        }),
      ],
      HUE.water,
      0.08,
      { key: "boilsBy" },
    ),
    dots([[...on(c, boils, height), 0.13]], HUE.mark, { key: "boilsNow" }),
    hoops(
      [[...on(c, H.boilsAt(H.EVEREST.pressure), H.EVEREST.up), 0.1]],
      HUE.mark,
      0.045,
      { key: "everest" },
    ),
    word(
      "everestSaid",
      `on Mount Everest, as measured: ${figures(H.boilsAt(H.EVEREST.pressure))}`,
      [2.62, 1.36],
      SMALL,
      "left",
    ),
    word(
      "reads",
      `${figures(height)} meters up, water boils at ${celsius(boils)}`,
      [1.3, 2.3],
      0.3,
      "left",
    ),
    told(
      "egg",
      ["A 3-minute soft-boiled egg", "may take 5 or 6 high up."],
      [4.35, 0.85],
    ),
    note(
      "how",
      "Worked out for an average day: NASA's model of the air, NIST's boiling points. Everest: West 1999. Egg: New Mexico State.",
    ),
  ]);
};
const melting = (b: HeatBuild): Element[] => [
  ...curve(b),
  ...whereTo(b),
  ...mountainSide(b),
  burn(),
];

// ----- "measure" --------------------------------------------------------------------------------------

/** A cup and a small lake: their weight in kilograms and how warm they are. The lake is 100 meters by 100, and 2 deep. */
export const HELD = {
  cup: { mass: 0.25, degrees: 80, per: 335.1 },
  lake: { mass: 2e7, degrees: 10, per: 42.1 },
} as const;
export const heldIn = ({ mass, per }: { mass: number; per: number }): number =>
  mass * per;
const TEMPERATURE_BAR = 0.042;
const cupAndLake = ({ step, t }: HeatBuild): Element[] =>
  shown("compared", only(step, 0, 1), () => [
    group({ key: "cup" }, [
      plate(
        "wall",
        [box(-7.45, 0.75, -3.05, 2.72)],
        falls(2.72, 0.75, "#e7ddcb", "#d8c8ae"),
        { container: false },
      ),
      plate(
        "table",
        [box(-7.45, 0.1, -3.05, 0.75)],
        falls(0.75, 0.1, "#b98a58", "#94683c"),
        { container: false },
      ),
      A.mug("mug", [-5.35, 0.42], 1.12),
      ...A.steam("steam", [-5.35, 1.92], 0.7, 0.66, 0.85, t),
    ]),
    group(
      { key: "lake" },
      A.lake({ x0: -2.75, x1: 7.45, y0: 0.1, y1: 2.72 }, 1.15),
    ),
    ...(
      [
        ["cup", -7.45, "84 kilojoules"],
        ["lake", -2.75, "840 million kilojoules"],
      ] as const
    ).flatMap(([k, x, much]) => [
      group({ key: `${k}Temperature` }, [
        facets(
          [box(x, -0.72, x + HELD[k].degrees * TEMPERATURE_BAR, -0.4)],
          k === "cup" ? HUE.hot : HUE.cold,
          { key: "bar" },
        ),
        word("name", "temperature", [x, -0.28], SMALL, "left"),
        word(
          "much",
          celsius(HELD[k].degrees),
          [x + HELD[k].degrees * TEMPERATURE_BAR + 0.12, -0.66],
          0.3,
          "left",
        ),
      ]),
      group({ key: `${k}Heat` }, [
        word("name", "heat it took, from 0 °C", [x, -1.3], SMALL, "left"),
        word("much", much, [x, -1.69], 0.33, "left"),
      ]),
    ]),
    word("times", "ten million cups' worth", [1.45, -1.68], 0.28, "left"),
    told(
      "means",
      [
        "Yet pour the cup into the lake, and heat goes from the cup to the lake, never the other way.",
        "Which way it goes depends on temperature alone: from hot to cold.",
      ],
      [-7.45, -2.3],
      0.28,
    ),
    note(
      "how",
      "Worked out for a quarter of a liter, and for a lake of 100 by 100 meters, 2 meters deep. Heat of water: NIST.",
    ),
  ]);
/** A thermometer taken from a room into hot water: how warm it is after so many seconds. It takes 6 seconds to get most of the way, which is chosen. */
export const DIPPED = { from: 20, into: 60, within: 6 } as const;
export const dippedAt = (t: number): number =>
  DIPPED.into -
  (DIPPED.into - DIPPED.from) * libm.exp(-Math.max(0, t) / DIPPED.within);
const DIP = { x: -5.1, foot: -1.72, zero: -0.45, per: 0.0275 } as const;
export const READING: Chart = {
  x: [0, 30, -1.55, 2.95],
  y: [0, 80, -1.75, 1.75],
};
const thermometers = ({ step, t }: HeatBuild): Element[] => {
  const jar = { x0: -6.4, x1: -3.8, y0: -2.6, y1: -0.85 };
  const now = dippedAt(t);
  const y = (v: number): number => DIP.zero + v * DIP.per;
  const tall = y(100) + 0.1 - DIP.foot;
  const c = READING;
  const after = Math.min(t, 30);
  return shown("dipped", only(step, 1, 1), () => [
    group({ key: "bath" }, [
      A.jarBack(jar),
      ...A.waterIn(jar, -1.15, "#5b9fc4"),
      ...A.jarFront(jar),
    ]),
    A.thermometer(
      "reader",
      [DIP.x, DIP.foot - 0.3],
      tall,
      (y(now) - DIP.foot) / tall,
      1,
    ),
    lines(
      [0, 20, 40, 60, 80, 100].flatMap((v): Vec[][] => [
        [
          [DIP.x - 0.38, y(v)],
          [DIP.x - 0.2, y(v)],
        ],
        [
          [DIP.x + 0.2, y(v)],
          [DIP.x + 0.38, y(v)],
        ],
      ]),
      0.03,
      { key: "ticks" },
    ),
    ...[0, 20, 40, 60, 80, 100].flatMap((v) => [
      word(`c${v}`, `${v}`, [DIP.x - 0.48, y(v) - 0.09], SMALL, "right"),
      word(
        `f${v}`,
        figures(v * 1.8 + 32),
        [DIP.x + 0.48, y(v) - 0.09],
        SMALL,
        "left",
      ),
    ]),
    word("celsius", "°C", [DIP.x - 0.48, y(100) + 0.24], 0.28, "right"),
    word("fahrenheit", "°F", [DIP.x + 0.48, y(100) + 0.24], 0.28, "left"),
    group({ key: "chart" }, [
      ...axes(
        c,
        [
          [0, "0"],
          [10, "10"],
          [20, "20"],
          [30, "30"],
        ],
        [
          [0, "0"],
          [20, "20"],
          [40, "40"],
          [60, "60"],
          [80, "80"],
        ],
        "seconds in the water",
        "",
      ),
      lines([[on(c, 0, DIPPED.into), on(c, 30, DIPPED.into)]], 0.05, {
        key: "waterIs",
        stroke: HUE.water,
      }),
      strokes(
        [Array.from({ length: 31 }, (_, i): Vec => on(c, i, dippedAt(i)))],
        HUE.hot,
        0.07,
        { key: "itReads" },
      ),
      dots([[...on(c, after, dippedAt(after)), 0.12]], HUE.mark, {
        key: "readsNow",
      }),
      word("waterSaid", "the water, 60 °C", [0.7, 1.05], SMALL),
      word("itSaid", "the thermometer", [0.15, -0.25], SMALL, "left"),
    ]),
    word(
      "reads",
      `After ${figures(t, t % 1 === 0 ? 0 : 1)} seconds it reads ${celsius(now)}`,
      [-2.05, 2.35],
      0.3,
      "left",
    ),
    told(
      "means",
      [
        "The red liquid swells as it",
        "warms, more than glass does.",
        "With nowhere else to go, it",
        "climbs the thin tube.",
        "",
        "The Celsius scale puts 0",
        "where ice melts and 100",
        "where water boils.",
        "Fahrenheit has 32 and 212.",
      ],
      [3.75, 1.65],
      0.27,
    ),
    note(
      "how",
      "An example: the water is at 60 °C, and how fast the thermometer follows is chosen. Some take longer.",
    ),
  ]);
};

// ----- "moves" ----------------------------------------------------------------------------------------

/** The spoons, 20 centimeters long, in soup at 80 °C, in a room at 20. */
export const SOUP = { hot: 80, room: 20, long: 0.2 } as const;
export type Made = "aluminum" | "pine";
/** How hot a spoon is at a share of its length, after so many minutes. */
export const spoonAt = (of: Made, x: number, minutes: number): number =>
  lerp(
    SOUP.room,
    SOUP.hot,
    H.alongRod(
      x,
      (minutes * 60 * H.spreads(H.TOUCH.carries[of], H.TOUCH[of])) /
        (SOUP.long * SOUP.long),
    ),
  );
export const ALONG: Chart = {
  x: [0, 20, -1.05, 2.95],
  y: [0, 80, -1.75, 1.75],
};
const spoons = ({ step, t }: HeatBuild): Element[] => {
  const pot = { x0: -6.75, x1: -3.05, y0: -2.55, y1: -1.0 };
  const c = ALONG;
  const line = (of: Made): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec =>
      on(c, (i / 40) * 20, spoonAt(of, i / 40, t)),
    );
  const tint = (of: Made) => (u: number) =>
    A.warmth(
      // The bowl is in the soup, so it is as hot as the soup all through.
      (spoonAt(of, clamp((u - 0.24) / 0.76), t) - SOUP.room) /
        (SOUP.hot - SOUP.room),
    );
  return shown("conducts", only(step, 0, 3), () => [
    group({ key: "soupPot" }, [
      ...A.potBack(pot),
      path(P.rect(pot.x0, pot.y0, pot.x1 - pot.x0, 1.25, 0.06), {
        key: "soup",
        fill: falls(-1.3, pot.y0, "#e0a04e", "#b86f2c"),
        stroke: null,
        container: false,
      }),
    ]),
    A.spoon("metalSpoon", [-5.65, -2.0], 4.05, tint("aluminum")),
    A.spoon("woodSpoon", [-4.15, -2.0], 4.05, tint("pine")),
    word("metalSaid", "aluminum", [-5.72, 2.2], 0.27),
    word("woodSaid", "pine wood", [-4.15, 2.2], 0.27),
    ...axes(
      c,
      [
        [0, "0"],
        [10, "10"],
        [20, "20"],
      ],
      [
        [0, "0"],
        [20, "20"],
        [40, "40"],
        [60, "60"],
        [80, "80"],
      ],
      "centimeters up from the soup",
      "",
    ),
    strokes([line("aluminum")], HUE.metal, 0.085, { key: "metalLine" }),
    strokes([line("pine")], HUE.wood, 0.085, { key: "woodLine" }),
    word(
      "reads",
      `After ${near(t, 2)} ${t === 1 ? "minute" : "minutes"}, in °C`,
      [-1.55, 2.2],
      0.3,
      "left",
    ),
    told(
      "means",
      [
        "At the top of the handle:",
        `aluminum, ${celsius(spoonAt("aluminum", 1, t))}`,
        `pine, ${celsius(spoonAt("pine", 1, t))}`,
        "",
        "Cloth, feathers and foam keep",
        "you warm because they hold",
        "still air, which passes heat on",
        "even less than wood does.",
      ],
      [3.55, 1.65],
      0.27,
    ),
    note(
      "how",
      "Worked out for spoons of 20 centimeters, in soup at 80 °C, that lose no heat on the way. A real metal one stays cooler.",
    ),
  ]);
};
const ROLL = {
  x0: -6.75,
  x1: -0.95,
  y0: -1.75,
  y1: 1.95,
  level: 1.55,
} as const;
/** Where a bit of water is on its way around, for a share of a turn: up in the middle, out along the top and down the side. */
const rolls = (side: 1 | -1, u: number, r: number): Vec => {
  const mid = (ROLL.x0 + ROLL.x1) / 2;
  const a = 2 * Math.PI * u;
  // A circle pressed out toward a box.
  const press = (v: number): number => v * (1.32 - 0.32 * v * v);
  return [
    mid + side * (1.45 - 1.32 * r * press(libm.cos(a))),
    (ROLL.y0 + ROLL.level) / 2 + 1.45 * r * press(libm.sin(a)),
  ];
};
const rising = ({ step, t }: HeatBuild): Element[] =>
  shown("convects", only(step, 1, 3), () => [
    A.burner("stove", -4.75, -2.95, ROLL.y0 - 0.17, t),
    group({ key: "waterPot" }, [
      ...A.potBack(ROLL),
      plate(
        "water",
        [box(ROLL.x0, ROLL.y0, ROLL.x1, ROLL.level)],
        falls(ROLL.level, ROLL.y0, "#b9dcec", "#8fc2dc"),
        { container: false },
      ),
      plate(
        "warmWater",
        [
          [
            [-4.55, ROLL.y0],
            [-3.15, ROLL.y0],
            [-3.5, 0.3],
            [-3.2, ROLL.level],
            [-4.5, ROLL.level],
            [-4.2, 0.3],
          ],
        ],
        falls(ROLL.level, ROLL.y0, "#f3c69a55", "#e8834acc"),
        { container: false },
      ),
    ]),
    ...([1, -1] as const).flatMap((side) =>
      [0.86, 0.42].map((r, k) => {
        const spots = Array.from({ length: k === 0 ? 14 : 8 }, (_, i) => {
          const u = (i / (k === 0 ? 14 : 8) + 0.06 * t) % 1;
          // Warmest as it leaves the floor in the middle, and coolest as it comes back down.
          const warm = 0.5 + 0.5 * libm.cos(2 * Math.PI * (u + 0.06));
          return { at: rolls(side, u, r), warm };
        });
        return group(
          { key: `loop${side === 1 ? "Right" : "Left"}${k}` },
          spots.map(({ at: p, warm }, i) =>
            path(P.circle(p[0], p[1], 0.105), {
              key: `bit${i}`,
              fill: A.warmth(0.12 + 0.8 * warm),
              stroke: null,
            }),
          ),
        );
      }),
    ),
    arrow(
      "warmUp",
      [
        [-3.85, -1.0],
        [-3.85, 0.7],
      ],
      HUE.hot,
      0.13,
    ),
    arrow(
      "sinksLeft",
      [
        [-6.15, 0.6],
        [-6.15, -0.75],
      ],
      HUE.cold,
      0.1,
    ),
    arrow(
      "sinksRight",
      [
        [-1.55, 0.6],
        [-1.55, -0.75],
      ],
      HUE.cold,
      0.1,
    ),
    told(
      "weighs",
      [
        "A liter of water weighs",
        "998 grams at 20 °C,",
        "and 972 grams at 80 °C.",
      ],
      [0.35, 2.15],
      0.3,
    ),
    told(
      "also",
      [
        "The same turning, in air and water:",
        "",
        "a radiator warming a whole room;",
        "the breeze from the sea on a hot day;",
        "warm, damp air building a thundercloud;",
        "slow currents in the deep ocean.",
      ],
      [0.35, 0.45],
      0.28,
    ),
    told(
      "lid",
      [
        "So heat a pot from below. Warmed from",
        "above, the warm water would stay on top.",
      ],
      [0.35, -1.95],
      0.28,
    ),
    note(
      "how",
      "Weights from NIST. How the water goes around is a sketch: a real pot is less tidy. Color stands for heat you can't see.",
    ),
  ]);
const radiant = ({ step, t }: HeatBuild): Element[] => {
  const [l, r] = [
    { x0: -7.45, x1: -0.2, y0: -1.3, y1: 2.72 },
    { x0: 0.2, x1: 7.45, y0: -1.3, y1: 2.72 },
  ];
  const sun: Vec = [-7.1, 0.75];
  return shown("radiates", only(step, 2, 3), () => [
    group({ key: "emptySpace" }, [
      plate("night", [box(l.x0, l.y0, l.x1, l.y1)], HUE.night),
      dots(
        Array.from(
          { length: 46 },
          (_, i) =>
            [
              lerp(l.x0 + 0.1, l.x1 - 0.1, hashed(i, 701)),
              lerp(l.y0 + 0.1, l.y1 - 0.1, hashed(i, 702)),
              0.012 + 0.014 * hashed(i, 703),
            ] as const,
          // None behind the words.
        ).filter(([, y]) => y > l.y0 + 0.5 && y < l.y1 - 0.5),
        "#d5deee",
        { key: "stars" },
      ),
      plate(
        "sun",
        [
          Array.from({ length: 33 }, (_, i): Vec => {
            const a = ((i / 32 - 0.5) * Math.PI * 148) / 180;
            return [
              sun[0] - 0.9 + 1.55 * libm.cos(a),
              sun[1] + 1.55 * libm.sin(a),
            ];
          }).map(([x, y]): Vec => [Math.max(l.x0, x), y]),
        ],
        linear(
          [l.x0, 0],
          [-6.4, 0],
          [
            [0, "#fff0b8"],
            [0.6, "#fbd05c"],
            [1, "#f0a035"],
          ],
        ),
        { container: false },
      ),
      A.rays(
        "sunlight",
        [-0.5, 0, 0.5].map((d): [Vec, Vec] => [
          [-6.25, sun[1] + d],
          [-2.05, sun[1] + 0.55 * d],
        ]),
        9,
        "#f8cf62",
        t,
        0.045,
      ),
      world({ key: "warmedEarth", name: "earth", at: [-1.35, 0.75], r: 0.55 }),
      inked("sunSaid", "the Sun", [-7.25, 2.4], SMALL, "left", HUE.pale),
      inked(
        "earthSaid",
        "the Earth",
        [-1.35, -0.12],
        SMALL,
        "center",
        HUE.pale,
      ),
      inked(
        "nothing",
        "150 million kilometers of almost nothing",
        [-3.85, -1.05],
        SMALL,
        "center",
        HUE.pale,
      ),
    ]),
    group({ key: "byFire" }, [
      plate(
        "dusk",
        [box(r.x0, r.y0, r.x1, r.y1)],
        falls(r.y1, -0.6, "#1c2b45", "#3c4a66"),
      ),
      ...A.firs(
        "woods",
        [0.75, 1.25, 1.75, 4.3, 4.85, 5.4, 6.0, 6.5, 6.95].map(
          (x, i) => [x, -0.5, 1.1 + 0.8 * hashed(i, 711)] as const,
        ),
      ),
      plate(
        "ground",
        [box(r.x0, r.y0, r.x1, -0.5)],
        falls(-0.5, r.y0, "#5a5546", "#3f3d36"),
        { container: false },
      ),
      A.glow("firelight", [2.3, 0.15], 1.42),
      A.campfire("fire", [2.3, -0.85], 0.95, t),
      group(
        { key: "warmed", at: [5.6, 0.42], scale: 0.88 },
        borrowed("heat person by a fire", Person, {
          color: "#b5683f",
          skin: "tan",
          hair: "short",
          hairColor: "brown",
          facing: "left",
        }),
      ),
      A.rays(
        "infrared",
        [0.35, 0.8, 1.25].map((y): [Vec, Vec] => [
          [3.05, 0.25 + 0.35 * y],
          [5.0, 0.1 + 0.95 * y],
        ]),
        5,
        "#f2975a",
        t,
        0.045,
      ),
    ]),
    told(
      "sunMeans",
      [
        "Sunlight crosses it in about 8 minutes,",
        "and warms the ground it lands on.",
        "No air or water could carry it here.",
      ],
      [-7.45, -1.75],
      0.28,
    ),
    told(
      "fireMeans",
      [
        "The fire's hot air goes up, and not to you.",
        "What warms your face is its light, most of it",
        "infrared. You shine with infrared, too.",
      ],
      [0.2, -1.75],
      0.28,
    ),
    note(
      "how",
      "NASA on light and on the Sun. Nothing here is to scale, and the waves are drawn far too long.",
    ),
  ]);
};
/** A finger at 32 °C, as an example, and a room at 21. */
export const FELT = { finger: 32, room: 21 } as const;
export const feltAt = (of: Made): number =>
  H.meetsAt(FELT.finger, H.TOUCH.finger, FELT.room, H.TOUCH[of]);
/** How much faster metal takes heat from a finger than wood does, just after it touches. */
export const TAKEN =
  ((feltAt("aluminum") - FELT.room) * H.TOUCH.aluminum) /
  ((feltAt("pine") - FELT.room) * H.TOUCH.pine);
export const SKIN: Chart = { x: [0, 1, 0, 1], y: [20, 34, -2.0, 1.95] };
const touching = ({ step }: HeatBuild): Element[] => {
  const y = (v: number): number => onY(SKIN, v);
  return shown("touches", only(step, 3, 3), () => [
    ...(
      [
        ["metalBlock", -7.2, "metal", "aluminum", "aluminum"],
        ["woodBlock", -3.75, "wood", "pine", "pine wood"],
      ] as const
    ).map(([key, x, of, made, said]) => {
      return group({ key }, [
        A.block("block", { x0: x, x1: x + 3.0, y0: -2.1, y1: -0.05 }, of),
        A.finger("finger", [x + 1.5, -0.05], 1.14),
        // An arrow for each share of heat that wood takes.
        group(
          { key: "takes" },
          Array.from(
            { length: made === "pine" ? 1 : Math.round(TAKEN) },
            (_, i) => {
              const many = made === "pine" ? 1 : Math.round(TAKEN);
              const ax = x + 1.5 + 0.44 * (i - (many - 1) / 2);
              return arrow(
                `share${i}`,
                [
                  [ax, -0.28],
                  [ax, -1.25],
                ],
                HUE.hot,
                0.08,
              );
            },
          ),
        ),
        inked("is", `${said}, 21 °C`, [x + 1.5, -1.9], 0.27),
      ]);
    }),
    word(
      "arrows",
      "each arrow: as much heat from your skin, in as long",
      [-3.95, -2.52],
      SMALL,
    ),
    group({ key: "skinScale" }, [
      path(P.rect(1.0, y(20), 0.26, y(34) - y(20), 0.08), {
        key: "bar",
        fill: linear(
          [0, y(20)],
          [0, y(34)],
          A.WARMTH.map((c, i): [number, string] => [i / 4, c]),
        ),
        stroke: null,
      }),
      ...(
        [
          ["fingerIs", FELT.finger, "your finger"],
          ["woodFeels", feltAt("pine"), "skin on the wood"],
          ["metalFeels", feltAt("aluminum"), "skin on the metal"],
          ["roomIs", FELT.room, "both blocks"],
        ] as const
      ).map(([key, v, said], i) => {
        const at_ = y(v) + [0, 0, 0.13, -0.17][i]!;
        return group({ key }, [
          lines(
            [
              [
                [0.92, y(v)],
                [1.34, y(v)],
                [1.6, at_],
              ],
            ],
            0.035,
            { key: "tick" },
          ),
          word(
            "says",
            `${said}, ${celsius(v)}`,
            [1.7, at_ - 0.1],
            0.28,
            "left",
          ),
        ]);
      }),
    ]),
    word("first", "Just after you touch", [0.92, 2.25], 0.3, "left"),
    told(
      "test",
      [
        "In a test, wood was cooled until it",
        "should feel like metal. People took",
        "it for metal 94 times in 100.",
      ],
      [1.7, 0.22],
      0.27,
    ),
    note(
      "how",
      "Worked out for a finger at 32 °C, from how strongly each draws heat; the test: Bhattacharjee and others 2020.",
    ),
  ]);
};

// ----- "ice" ------------------------------------------------------------------------------------------

const GLASS = { x0: -7.1, x1: -4.3, y0: -2.55, y1: 2.15 } as const;
export const FLOATS = { level: 1.25, size: 1.75 } as const;
const SQUARE = 2.55;
/** Water's particles in ice, seen along its rings, and loose: the same square holds fewer of them as ice. */
const ringed = ([x, y]: Vec): { spots: Vec[]; bonds: Vec[][] } => {
  const d = SQUARE / 7.5;
  const spots: Vec[] = [];
  for (let r = -1; r < 7; r++) {
    for (let c = -1; c < 7; c++) {
      const cx = (c + (r % 2) / 2) * Math.sqrt(3) * d;
      const cy = r * 1.5 * d;
      spots.push([x + cx, y + cy + d / 2], [x + cx, y + cy - d / 2]);
    }
  }
  const m = 0.12;
  const in_ = spots.filter(
    ([a, b]) =>
      a > x + m && a < x + SQUARE - m && b > y + m && b < y + SQUARE - m,
  );
  const bonds = in_.flatMap((p, i) =>
    in_
      .slice(i + 1)
      .filter((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.1 * d)
      .map((q): Vec[] => [p, q]),
  );
  return { spots: in_, bonds };
};
/** As many loose ones as would be in the same square of water, pushed apart until none overlap. */
const loose = ([x, y]: Vec, count: number): Vec[] => {
  const all: [number, number][] = Array.from({ length: count }, (_, i) => [
    x + 0.2 + (SQUARE - 0.4) * hashed(i, 721),
    y + 0.2 + (SQUARE - 0.4) * hashed(i, 722),
  ]);
  for (let round = 0; round < 90; round++) {
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const [p, q] = [all[i]!, all[j]!];
        const [u, v] = [q[0] - p[0], q[1] - p[1]];
        const d = Math.sqrt(u * u + v * v) || 0.01;
        const need = 0.395;
        if (d < need) {
          const k = (0.5 * (need - d)) / d;
          p[0] -= k * u;
          p[1] -= k * v;
          q[0] += k * u;
          q[1] += k * v;
        }
      }
    }
    for (const p of all) {
      p[0] = clamp(p[0], x + 0.15, x + SQUARE - 0.15);
      p[1] = clamp(p[1], y + 0.15, y + SQUARE - 0.15);
    }
  }
  return all;
};
const ICE_AT: Vec = [-3.35, -0.6];
const WATER_AT: Vec = [-0.15, -0.6];
export const RINGED = ringed(ICE_AT);
export const LOOSE = loose(WATER_AT, Math.round(RINGED.spots.length / H.UNDER));
const card = (key: string, [x, y]: Vec, fill: string): Element =>
  path(P.rect(x - 0.04, y - 0.04, SQUARE + 0.08, SQUARE + 0.08, 0.08), {
    key,
    fill,
    stroke: null,
  });
const floating = ({ step }: HeatBuild): Element[] =>
  shown("floats", only(step, 0, 1), () => [
    group({ key: "glassOfWater" }, [
      A.jarBack(GLASS),
      ...A.waterIn(GLASS, FLOATS.level),
      A.iceCube(
        "floatingIce",
        [-5.7, FLOATS.level + FLOATS.size * (0.5 - H.UNDER)],
        FLOATS.size,
        0,
        false,
      ),
      ...A.jarFront(GLASS),
      inked("under", "92% of it", [-5.7, 0.28], 0.27),
      inked("underToo", "is under", [-5.7, -0.05], 0.27),
    ]),
    group({ key: "asIce" }, [
      card("square", ICE_AT, "#e4f1f8"),
      lines(RINGED.bonds, 0.05, { key: "bonds", stroke: "#8fb6cc" }),
      ...A.balls(
        "particles",
        RINGED.spots.map(([x, y]) => [x, y, 0.13] as const),
        HUE.particle,
      ),
    ]),
    group({ key: "asWater" }, [
      card("square", WATER_AT, "#cfe5f0"),
      ...A.balls(
        "particles",
        LOOSE.map(([x, y]) => [x, y, 0.13] as const),
        HUE.particle,
      ),
    ]),
    word("iceName", "in ice", [ICE_AT[0] + SQUARE / 2, 2.12], 0.3),
    word("waterName", "in water", [WATER_AT[0] + SQUARE / 2, 2.12], 0.3),
    told(
      "iceWeighs",
      [`${RINGED.spots.length} in this space`, "917 grams a liter"],
      [ICE_AT[0] + SQUARE / 2, -1.02],
      0.27,
      "center",
    ),
    told(
      "waterWeighs",
      [`${LOOSE.length} in the same space`, "1,000 grams a liter"],
      [WATER_AT[0] + SQUARE / 2, -1.02],
      0.27,
      "center",
    ),
    told(
      "means",
      [
        "Ice takes up 9% more room",
        "than the water it came from.",
        "",
        "So a full bottle can burst in",
        "the freezer.",
      ],
      [3.2, 1.7],
      0.28,
    ),
    told(
      "melted",
      [
        "When floating ice melts, the glass doesn't run over: the water it turns into",
        "fits exactly in the hole that the ice made.",
      ],
      [-3.35, -2.1],
      0.28,
    ),
    note(
      "how",
      "Weights: NIST, and the IAPWS for ice. Why: the US Geological Survey. The particles are a flat sketch of a structure with depth.",
    ),
  ]);
const POND = { x0: -7.45, x1: 1.95, y0: -2.8, y1: 2.72 } as const;
const SHORE = 0.75;
export const HEAVIEST: Chart = {
  x: [0, 12, 3.3, 7.1],
  y: [999.4, 1000, -1.55, 1.5],
};
const winter = ({ step, t }: HeatBuild): Element[] => {
  const c = HEAVIEST;
  const swim = 0.25 * libm.sin(0.6 * t);
  return shown("winter", only(step, 1, 1), () => [
    group({ key: "pond" }, [
      ...A.pond(POND, SHORE, 0.4),
      A.fish("fishOne", [-3.6 + swim, -1.25], 1.0),
      A.fish("fishTwo", [-1.9 - swim, -1.75], 0.75, false),
      inked("airIs", "the air, -10 °C", [-2.75, 1.55], 0.28),
      inked("iceIs", "ice", [-2.75, 0.47], SMALL),
      inked("topIs", "just under the ice, 0 °C", [-2.75, 0.05], 0.27),
      inked(
        "deepIs",
        "at the bottom, 4 °C",
        [-2.75, -2.25],
        0.27,
        "center",
        HUE.onUrgent,
      ),
    ]),
    group({ key: "heaviest" }, [
      ...axes(
        c,
        [
          [0, "0"],
          [4, "4"],
          [8, "8"],
          [12, "12 °C"],
        ],
        [
          [999.4, "999.4"],
          [999.7, "999.7"],
          [1000, "1,000"],
        ],
        "",
        "",
      ),
      strokes(
        [H.HEAVY.water.map(([v, g]): Vec => on(c, v, g))],
        HUE.water,
        0.08,
        { key: "weighs" },
      ),
      dots([[...on(c, 4, 999.97), 0.12]], HUE.mark, { key: "most" }),
      word("mostSaid", "heaviest at 4 °C", [4.8, 0.42], SMALL),
    ]),
    word("liter", "grams in a liter of water", [2.6, 2.1], 0.28, "left"),
    told(
      "means",
      ["Ice at 0 °C has only 917 grams:", "far below this chart."],
      [2.6, -2.3],
      0.27,
    ),
    note(
      "how",
      "Weights from NIST, for water with no salt in it; why it matters, from the US Geological Survey. The pond is an example.",
    ),
  ]);
};

// ----- "scale" ----------------------------------------------------------------------------------------

/** How cold and how warm things are, in °C and °F as their sources give them or as worked out from one. */
export const COLDS = [
  { key: "waterBoils", said: "water boils", c: 100, f: 212 },
  { key: "hottestAir", said: "the hottest air measured", c: 56.7, f: 134 },
  { key: "bodyHeat", said: "the inside of your body", c: 37, f: 98.6 },
  { key: "iceMeltsAt", said: "ice melts", c: 0, f: 32 },
  { key: "coldestAir", said: "the coldest air measured", c: -89.2, f: -128.6 },
  { key: "nitrogenBoils", said: "liquid nitrogen boils", c: -196, f: -321 },
  {
    key: "emptySpaceIs",
    said: "the glow of empty space",
    c: -270.4,
    f: -454.8,
  },
  { key: "absoluteZero", said: "absolute zero", c: -273.15, f: -459.67 },
] as const;
const COLD_AT = { x: -2.1, y0: -2.72, y1: 2.35 } as const;
export const coldY = (c: number): number =>
  lerp(COLD_AT.y0, COLD_AT.y1, (c + 273.15) / (273.15 + 110));
const LABEL_Y = [2.14, 1.66, 1.18, 0.68, -0.34, -1.72, -2.28, -2.74] as const;
const degrees = (v: number): string =>
  figures(v, v % 1 === 0 ? 0 : Math.abs((v * 10) % 1) < 1e-6 ? 1 : 2);
const coldest = ({ step }: HeatBuild): Element[] =>
  shown("colds", only(step, 0, 1), () => [
    path(
      P.rect(COLD_AT.x - 0.19, COLD_AT.y0, 0.38, COLD_AT.y1 - COLD_AT.y0, 0.1),
      {
        key: "coldBar",
        fill: linear(
          [0, COLD_AT.y0],
          [0, COLD_AT.y1],
          [
            [0, "#31457e"],
            [0.35, "#4a78b8"],
            [0.7, "#8fc4de"],
            [0.82, "#e0b070"],
            [1, "#d4552f"],
          ],
        ),
        stroke: null,
      },
    ),
    word("inCelsius", "°C", [5.55, 2.52], 0.27, "right"),
    word("inFahrenheit", "°F", [7.35, 2.52], 0.27, "right"),
    ...COLDS.map(({ key, said, c, f }, i) => {
      const y = coldY(c);
      const at_ = LABEL_Y[i]!;
      return group({ key }, [
        lines(
          [
            [
              [COLD_AT.x - 0.27, y],
              [COLD_AT.x + 0.3, y],
              [COLD_AT.x + 0.72, at_ + 0.1],
              [COLD_AT.x + 0.9, at_ + 0.1],
            ],
          ],
          0.03,
          { key: "leader" },
        ),
        word("says", said, [COLD_AT.x + 1.02, at_], 0.28, "left"),
        word("c", degrees(c), [5.55, at_], 0.28, "right"),
        word("f", degrees(f), [7.35, at_], 0.28, "right"),
      ]);
    }),
    told(
      "means",
      [
        "Among the coldest ever made,",
        "in a lab, for a moment:",
        "38 trillionths of a degree",
        "above absolute zero.",
        "",
        "Even at absolute zero a trace",
        "of motion is left, which can't",
        "be taken away. That comes",
        "from quantum mechanics.",
        "",
        "Kelvins count from there:",
        "0 K is absolute zero, and",
        "a kelvin is as big a step",
        "as a degree Celsius.",
      ],
      [-7.45, 2.2],
      0.27,
    ),
    note(
      "how",
      "NIST; the World Meteorological Organization, for the air; NASA, for space; the lab: Deppner and others 2021.",
    ),
  ]);
interface HeatOf {
  readonly key: string;
  readonly lines: readonly [string, string];
  readonly k: number;
  /** How far its words stand above the line, or under it. */
  readonly up: number;
  readonly aside?: number;
}
/** From cold to hot by tens, in kelvins. */
export const HEATS: readonly HeatOf[] = [
  { key: "spaceIs", lines: ["empty space", "2.7 K"], k: 2.7, up: 0.75 },
  {
    key: "nitrogenIs",
    lines: ["nitrogen boils", "-196 °C, -321 °F"],
    k: 77,
    up: -0.95,
  },
  {
    key: "youAre",
    lines: ["you", "37 °C, 98.6 °F"],
    k: 310,
    up: 0.75,
  },
  {
    key: "lavaIs",
    lines: ["lava in Hawaii", "1,170 °C, 2,140 °F"],
    k: 1443,
    up: -0.95,
  },
  {
    key: "sunTop",
    lines: ["the Sun's surface", "5,500 °C, 10,000 °F"],
    k: 5773,
    up: 0.75,
  },
  {
    key: "lightningIs",
    lines: ["the air in lightning", "28,000 °C, 50,000 °F"],
    k: 28_000,
    up: -0.95,
    aside: 0.2,
  },
  {
    key: "sunCore",
    lines: ["the middle of the Sun", "15 million °C, 27 million °F"],
    k: 1.5e7,
    up: 0.75,
  },
];
const TENS = { x0: -6.95, per: 1.72, y: 0.15 } as const;
export const tensX = (k: number): number => TENS.x0 + TENS.per * libm.log10(k);
const hotter = ({ step }: HeatBuild): Element[] =>
  shown("heats", only(step, 1, 1), () => [
    path(P.rect(TENS.x0, TENS.y - 0.19, 8.3 * TENS.per, 0.38, 0.1), {
      key: "tensBar",
      fill: linear(
        [TENS.x0, 0],
        [TENS.x0 + 8.3 * TENS.per, 0],
        [
          [0, "#31457e"],
          [0.22, "#5b93c8"],
          [0.33, "#e0b070"],
          [0.42, "#d4552f"],
          [0.5, "#f0a040"],
          [0.62, "#fbe7a8"],
          [1, "#dfe8ff"],
        ],
      ),
      stroke: null,
    }),
    lines(
      Array.from({ length: 9 }, (_, i): Vec[] => [
        [TENS.x0 + i * TENS.per, TENS.y - 0.19],
        [TENS.x0 + i * TENS.per, TENS.y - 0.34],
      ]),
      0.03,
      { key: "tensMarks" },
    ),
    ...[1, 10, 100, 1000, 10_000, 100_000, 1e6, 1e7, 1e8].map((v, i) =>
      word(
        `tens${i}`,
        v >= 1e6
          ? `${figures(v / 1e6)} million`
          : `${figures(v)}${i === 0 ? " K" : ""}`,
        [TENS.x0 + i * TENS.per, TENS.y - 0.6],
        SMALL,
      ),
    ),
    ...HEATS.map((item: HeatOf) => {
      const { key, lines: said, k, up } = item;
      const x = tensX(k);
      const over = up > 0;
      const y = TENS.y + up;
      const align: Align = k < 10 ? "left" : "center";
      const name = align === "left" ? x - 0.6 : x + (item.aside ?? 0);
      return group({ key }, [
        lines(
          over
            ? [
                [
                  [x, TENS.y + 0.19],
                  [x, y - 0.12],
                ],
              ]
            : [
                [
                  [x, TENS.y - 0.19],
                  [x, TENS.y - 0.38],
                ],
                [
                  [x, TENS.y - 0.68],
                  [x, y - 0.06],
                ],
              ],
          0.03,
          { key: "leader" },
        ),
        dots([[x, TENS.y, 0.1]], "#ffffff", { key: "dot" }),
        word("says", said[0], [name, over ? y + 0.33 : y - 0.32], 0.28, align),
        word("much", said[1], [name, over ? y : y - 0.65], SMALL, align),
        A.porthole(
          key,
          [align === "left" ? x : name, over ? y + 1.08 : y - 1.3],
          0.44,
        ),
      ]);
    }),
    note(
      "how",
      "Space and the Sun: NASA. Nitrogen: NIST. Lava: the US Geological Survey. Lightning: the US National Weather Service.",
    ),
  ]);

// ----- "evens" ----------------------------------------------------------------------------------------

const ATOMS = { x: -7.0, y: -0.75, d: 0.52, gap: 0.3 } as const;
/** How much of the energy is in the left block at a time from 0 to 100. */
export const onLeft = (t: number): number =>
  H.sharedAt(t).reduce(
    (sum, v, i) => sum + (i % (2 * H.SHARED.across) < H.SHARED.across ? v : 0),
    0,
  );
export const EVENING: Chart = {
  x: [0, 100, 1.1, 7.1],
  y: [0, 100, -0.95, 2.05],
};
const evening = ({ step, t }: HeatBuild): Element[] => {
  const w = 2 * H.SHARED.across;
  const has = H.sharedAt(t);
  const spot = (i: number): Vec => [
    ATOMS.x +
      0.5 * ATOMS.d +
      (i % w) * ATOMS.d +
      (i % w >= H.SHARED.across ? ATOMS.gap : 0),
    ATOMS.y + (Math.floor(i / w) + 0.5) * ATOMS.d,
  ];
  const wide = H.SHARED.across * ATOMS.d;
  const c = EVENING;
  const left = onLeft(t);
  const share = (v: number): number => (100 * v) / H.SHARED.bits;
  return shown("sharing", only(step, 0, 1), () => [
    ...[0, 1].map((k) => {
      const x = ATOMS.x + k * (wide + ATOMS.gap);
      const mine = k === 0 ? left : H.SHARED.bits - left;
      return group({ key: k === 0 ? "hotBlock" : "coolerBlock" }, [
        path(
          P.rect(
            x - 0.1,
            ATOMS.y - 0.1,
            wide + 0.2,
            H.SHARED.down * ATOMS.d + 0.2,
            0.12,
          ),
          {
            key: "block",
            fill: mix("#dfe7ee", "#f3d3c0", clamp(share(mine) / 100)),
            stroke: null,
          },
        ),
        ...has.flatMap((v, i) =>
          (i % w >= H.SHARED.across ? 1 : 0) === k
            ? [
                path(P.circle(...spot(i), 0.2), {
                  key: `atom${i}`,
                  fill: A.warmth(v / 5),
                  stroke: null,
                }),
              ]
            : [],
        ),
        word(
          "has",
          `${figures(share(mine))}% of the energy`,
          [x + wide / 2, ATOMS.y - 0.5],
          0.28,
        ),
      ]);
    }),
    word("hotName", "began hot", [ATOMS.x + wide / 2, 2.58], 0.28),
    word(
      "coldName",
      "began cold",
      [ATOMS.x + wide * 1.5 + ATOMS.gap, 2.58],
      0.28,
    ),
    group({ key: "chart" }, [
      ...axes(
        c,
        [
          [9, "the start"],
          [100, "later"],
        ],
        [
          [0, "0"],
          [50, "50%"],
          [100, "100%"],
        ],
        "",
        "",
      ),
      lines(
        [
          Array.from({ length: 101 }, (_, i): Vec =>
            on(c, i, share(onLeft(i))),
          ),
        ],
        0.055,
        { key: "leftLine", stroke: HUE.hot },
      ),
      dots([[...on(c, t, share(left)), 0.12]], HUE.mark, { key: "leftNow" }),
      word("leftSaid", "the left block's share", [2.6, 1.55], SMALL, "left"),
    ]),
    told(
      "means",
      [
        "So coffee cools until it is as warm as the room, and never draws heat back from it.",
        "To move heat from cold to hot takes work from outside. A refrigerator does that,",
        "and so its back is warm.",
      ],
      [-7.45, -1.95],
      0.28,
    ),
    note(
      "how",
      `A model: ${2 * H.SHARED.across * H.SHARED.down} atoms and ${H.SHARED.bits} equal bits of energy, passed on by chance. Red atoms have the most, and blue the least.`,
    ),
  ]);
};
/** The small count: two blocks of 10 atoms, with 20 bits of energy between them. */
export const COUNT = { atoms: 10, bits: 20 } as const;
export const COUNTED: Chart = {
  x: [0, 1, -6.55, 0.75],
  y: [0, 1, -1.55, 2.15],
};
const counted = ({ step }: HeatBuild): Element[] => {
  const c = COUNTED;
  const { atoms, bits } = COUNT;
  const all = Array.from({ length: bits + 1 }, (_, i) =>
    H.shareOfWays(atoms, bits, i),
  );
  const most = Math.max(...all);
  const big = Array.from({ length: 101 }, (_, i) =>
    H.shareOfWays(100 * atoms, 100 * bits, i * bits),
  );
  const bigMost = Math.max(...big);
  const w = 0.42 * ((c.x[3] - c.x[2]) / (bits + 1));
  const x = (i: number): number => onX(c, 0.03 + (0.94 * i) / bits);
  return shown("counting", only(step, 1, 1), () => [
    lines(
      [
        [
          [c.x[2], c.y[2]],
          [c.x[3], c.y[2]],
        ],
      ],
      0.028,
      { key: "axis" },
    ),
    facets(
      all.map((v, i) => box(x(i) - w, c.y[2], x(i) + w, onY(c, v / most))),
      HUE.water,
      { key: "waysBars" },
    ),
    lines(
      [
        big.flatMap((v, i): Vec[] =>
          v / bigMost < 1e-3
            ? []
            : [[onX(c, 0.03 + 0.94 * (i / 100)), onY(c, v / bigMost)]],
        ),
      ],
      0.06,
      { key: "waysMany", stroke: HUE.many },
    ),
    word("waysSaid", "how many ways there are", [-7.0, 2.42], 0.28, "left"),
    ...[
      [0, "none"],
      [5, "a quarter"],
      [10, "half"],
      [15, "three quarters"],
      [20, "all"],
    ].map(([i, s]) =>
      word(`share${i}`, String(s), [x(Number(i)), c.y[2] - 0.32], SMALL),
    ),
    word(
      "shareName",
      "of the energy in the left block",
      [(c.x[2] + c.x[3]) / 2, c.y[2] - 0.7],
      SMALL,
    ),
    group({ key: "few" }, [
      facets([box(1.5, 1.83, 1.72, 2.05)], HUE.water, { key: "swatch" }),
      told(
        "says",
        [
          "Blue: two blocks of 10 atoms.",
          "All the energy is back on the left",
          `in 1 of every ${figures(1 / all[bits]!)} ways.`,
        ],
        [1.9, 1.85],
        0.28,
      ),
    ]),
    group({ key: "many" }, [
      facets([box(1.5, 0.3, 1.72, 0.52)], HUE.many, { key: "swatch" }),
      told(
        "says",
        [
          "Green: two blocks of 1,000 atoms.",
          "Almost every way is close to half,",
          "and the rest hardly count.",
        ],
        [1.9, 0.32],
        0.28,
      ),
    ]),
    told(
      "means",
      [
        "A spoonful of water has more than",
        "100,000,000,000,000,000,000,000",
        "particles. So it isn't forbidden for it",
        "to warm up by itself. It is only so",
        "unlikely that it never happens.",
      ],
      [1.5, -1.1],
      0.28,
    ),
    note(
      "how",
      "Counted exactly, for atoms that share equal bits of energy. Both are drawn as tall as each other. This is the second law.",
    ),
  ]);
};

// ----- The whole --------------------------------------------------------------------------------------

const DRAW: Readonly<Record<HeatView, (b: HeatBuild) => Element[]>> = {
  states,
  melting,
  measure: (b) => [...cupAndLake(b), ...thermometers(b)],
  moves: (b) => [...spoons(b), ...rising(b), ...radiant(b), ...touching(b)],
  ice: (b) => [...floating(b), ...winter(b)],
  scale: (b) => [...coldest(b), ...hotter(b)],
  evens: (b) => [...evening(b), ...counted(b)],
};
const SOLID = [
  "box",
  "dial",
  "warming",
  "whereTo",
  "climb",
  "compared",
  "dipped",
  "conducts",
  "convects",
  "radiates",
  "touches",
  "floats",
  "winter",
  "colds",
  "heats",
  "sharing",
  "counting",
];
const INKED = [
  "walls",
  "steel",
  "bar",
  "rock",
  "wall",
  "water",
  "glass",
  "night",
  "dusk",
  "side",
  "square",
  "ground",
  "coldBar",
  "tensBar",
  "block",
  "waysBars",
  "swatch",
];
export const drawHeat = (b: HeatBuild): Element[] => [
  group(
    { key: "heat", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const HEAT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: HeatView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  box: VIEW("states", ", the default"),
  dial: VIEW("states", ", the default"),
  solid: VIEW("states", ", the default, while it is cold"),
  liquid: VIEW("states", ", the default, at step 1"),
  gas: VIEW("states", ", the default, at step 2"),
  heatNow: VIEW("melting", " at step 0"),
  iceMelts: VIEW("melting", " at step 0"),
  waterBoils: VIEW("melting", " at step 0"),
  jar: VIEW("melting", " at step 0"),
  toMelt: VIEW("melting", " at step 1"),
  toBoil: VIEW("melting", " at step 1"),
  upHigh: VIEW("melting", " at step 2"),
  boilsNow: VIEW("melting", " at step 2"),
  burnHelp: VIEW("melting"),
  cup: VIEW("measure", " at step 0"),
  lake: VIEW("measure", " at step 0"),
  reader: VIEW("measure", " at step 1"),
  metalSpoon: VIEW("moves", " at step 0"),
  woodSpoon: VIEW("moves", " at step 0"),
  warmUp: VIEW("moves", " at step 1"),
  sinksLeft: VIEW("moves", " at step 1"),
  sunlight: VIEW("moves", " at step 2"),
  infrared: VIEW("moves", " at step 2"),
  metalBlock: VIEW("moves", " at step 3"),
  woodBlock: VIEW("moves", " at step 3"),
  floatingIce: VIEW("ice", " at step 0"),
  asIce: VIEW("ice", " at step 0"),
  asWater: VIEW("ice", " at step 0"),
  pond: VIEW("ice", " at step 1"),
  heaviest: VIEW("ice", " at step 1"),
  absoluteZero: VIEW("scale", " at step 0"),
  coldestAir: VIEW("scale", " at step 0"),
  lavaIs: VIEW("scale", " at step 1"),
  lightningIs: VIEW("scale", " at step 1"),
  sunCore: VIEW("scale", " at step 1"),
  hotBlock: VIEW("evens", " at step 0"),
  coolerBlock: VIEW("evens", " at step 0"),
  waysBars: VIEW("evens", " at step 1"),
};

export const props = z.object({
  asset: z.string().optional(),
  /** "states" solid, liquid and gas; "melting" water warmed from ice to steam, and boiling on a mountain; "measure" temperature and heat, and a thermometer; "moves" conduction, convection and radiation, and why metal feels cold; "ice" why it floats; "scale" absolute zero, and how cold and hot things are; "evens" why heat goes from hot to cold. */
  shows: z.enum(HEAT_VIEWS).default("states"),
  /** "states": 0 solid, 1 liquid, 2 gas. "melting": 0 the heating curve, 1 where the heat goes, 2 on a mountain. "measure": 0 a cup and a lake, 1 a thermometer. "moves": 0 a spoon, 1 rising water, 2 across space, 3 metal and wood. "ice": 0 why it floats, 1 a pond in winter. "scale": 0 absolute zero, 1 the hot end. "evens": 0 two blocks, 1 counting the ways. */
  step: z.number().default(0),
  /** How hot the box is in "states", from 0 to 100 on its own scale: it melts near 36 and boils near 68. Each step has its own unless given. */
  temperature: z.number().min(0).max(100).optional(),
  /** Time. In "states" the particles run on for up to 10. In "moves" at step 0, minutes in the soup; in "measure" at step 1, seconds in the water; in "evens" at step 0, 0 to 100. Elsewhere seconds, for flames, steam and the turning water. Each step has its own unless given. */
  t: z.number().min(0).max(200).optional(),
  /** Kilojoules put into a kilogram of ice at -20 °C, in "melting" at step 0: it melts from 42 to 375, and boils from 794 to 3,051. */
  heat: z.number().min(0).max(H.STAGES.all).default(1400),
  /** Meters above the sea, in "melting" at step 2. */
  height: z.number().min(0).max(H.EVEREST.up).default(3000),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
export function buildOf(p: Props): HeatBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  const times = TIMES[p.shows];
  const t = p.t ?? (times === undefined ? 0 : at(times, p.step));
  const most =
    p.shows === "states" ? H.BOX_GOES : p.shows === "evens" ? 100 : 200;
  if (t > most) {
    throw new RenderError(
      `with "shows": "${p.shows}", "t" goes from 0 to ${most}, and not ${t}`,
      "t",
    );
  }
  const k = clamp(p.step, 0, 2);
  const i = Math.min(1, Math.floor(k));
  return {
    shows: p.shows,
    step: p.step,
    t,
    temperature: p.temperature ?? lerp(SET[i]!, SET[i + 1]!, k - i),
    heat: p.heat,
    height: p.height,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Heat = component({
  describe:
    "Heat, temperature and the states of matter: particles that melt and boil, heat on the move, and absolute zero.",
  props,
  presets: "asset",
  render: (p: Props) => drawHeat(buildOf(p)),
  bounds: () => HEAT_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawHeat(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
