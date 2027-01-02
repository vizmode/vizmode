/**
 * Thunderstorms, tornadoes and hurricanes (notebooks/assets.md, "Storms"),
 * in eight views, by "shows":
 *
 * - "rise": why warm, damp air goes up and makes a cloud, which drives all
 *   the rest (0 to 3);
 * - "thunder": a thunderstorm growing, full grown and dying (0 to 2);
 * - "lightning": how charge parts, lightning, and thunder (0 to 3);
 * - "tornado": air that rolls, a storm that turns, and how few make a
 *   tornado (0 to 3);
 * - "hurricane": a cut through one, over land, from above, its category
 *   and its water (0 to 4);
 * - "forecast": the cone, and how far off forecasts were (0 to 2);
 * - "climate": what is known of storms as it warms (0);
 * - "safety": what to do in each (0 to 2).
 *
 * The rising air and the numbers are worked out in storm-model.ts.
 * Lightning never flashes: it is drawn once, from the cloud down, and
 * stays, and nothing here blinks or jumps in brightness.
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, ramp } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import { linear } from "./gradient.ts";
import { cos, sin } from "./libm.ts";
import { hashed } from "./plant-geom.ts";
import type { Thunderhead } from "./storm-cloud.ts";
import {
  country,
  FAINTEST,
  curtain,
  fromAboveAt,
  gloom,
  onBand,
  openSky,
  outflow,
  patch,
  thunderhead,
} from "./storm-cloud.ts";
import {
  BASE,
  DAMP_WAY,
  DAY,
  DRY_TOP,
  DRY_WAY,
  KM,
  MISSES,
  NAUTICAL,
  PER_MILE,
  TOP,
  around,
  bubbleAt,
  coneAt,
  swollen,
} from "./storm-model.ts";
import { drawnKeys } from "./unseen.ts";

export const STORM_VIEWS = [
  "rise",
  "thunder",
  "lightning",
  "tornado",
  "hurricane",
  "forecast",
  "climate",
  "safety",
] as const;
export type StormView = (typeof STORM_VIEWS)[number];
/** The last step of each view. */
export const LAST: Readonly<Record<StormView, number>> = {
  rise: 3,
  thunder: 2,
  lightning: 3,
  tornado: 3,
  hurricane: 4,
  forecast: 2,
  climate: 0,
  safety: 2,
};

export const HUE = {
  sky: "#c6d8e6",
  warm: "#c9503c",
  cold: "#2f6fa8",
  pale: "#a9c0e6",
  rain: "#4b7fae",
  ground: "#86a06a",
  sea: "#4f8fbf",
  warmSea: "#e39a73",
  bolt: "#f0b323",
  plus: "#c9503c",
  minus: "#3f6fb0",
  hail: "#dfe6ec",
  crystal: "#8fb9d6",
  tube: "#34495f",
  funnel: "#7d8894",
  dust: "#a98c68",
  safe: "#a3cba9",
  house: "#d9c3a0",
  roof: "#9b6a4c",
  cone: "#f2e3bd",
  land: "#b9c79c",
  wind: "#e2b6a4",
  amber: "#e7b43a",
  urgent: "#c22f45",
  onUrgent: "#ffffff",
} as const;
const SMALL = 0.25;
const SAID = 0.28;

// ----- Words ----------------------------------------------------------------------------------------------

type Said = readonly [title: string, one: string, two: string];
const fixed = (n: number, d = 1): string => n.toFixed(d);
const miles = (nautical: number): string =>
  `${Math.round(nautical * NAUTICAL)}`;
/** A °C in °F, whole. */
const inF = (c: number): number => Math.round((c * 9) / 5 + 32);

/** What a view says. Each number is worked out from the model or the records. */
export function saidOf(shows: StormView): readonly Said[] {
  switch (shows) {
    case "rise":
      return [
        [
          "Warm air rises",
          "The sun warms the ground, and the ground warms the air on it. Warm air is lighter than cooler air, so it goes up.",
          "This air is damp too. It carries water as vapor, a gas that can't be seen.",
        ],
        [
          "It cools on the way, and a cloud begins",
          "Air swells as it rises, and that cools it. Once it is cold enough, its vapor starts to turn into tiny drops.",
          `Here that is about ${fixed(BASE, 0)} km up. It is why so many clouds have a flat bottom, all at one height.`,
        ],
        [
          "Making drops gives off heat, and that drives it on",
          "It takes heat to turn water into vapor. The same heat comes out again when the vapor turns into drops.",
          `So this air stays warmer than the air around it, and goes on up to about ${fixed(TOP, 0)} km. That is a storm cloud.`,
        ],
        [
          "Without the vapor there is no storm",
          `The same air, just as warm but dry, stops at about ${fixed(DRY_TOP, 0)} km. By then it is no warmer than the air around it.`,
          "This engine, heat from vapor, drives thunderstorms and hurricanes alike.",
        ],
      ];
    case "thunder":
      return [
        [
          "Growing: the air goes up",
          "Warm, damp air rises and builds a tall cloud.",
          "Little or no rain falls yet, but there can already be lightning.",
        ],
        [
          "Full grown: air goes up and down at once",
          "Rain and hail grow heavy and fall, and cold air comes down with them. The top spreads out flat.",
          "This is when rain, lightning, hail and wind are strongest.",
        ],
        [
          "Dying: the air goes down",
          "Cold air spreads over the ground and cuts the storm off from the warm, damp air that fed it. The rain grows light.",
          "Lightning is still a danger. An ordinary storm lasts about 30 minutes in all.",
        ],
      ];
    case "lightning":
      return [
        [
          "Hail and ice crystals bump, and charge parts",
          "In the cloud, bits of soft hail fall past tiny ice crystals on their way up. As they bump, charge moves over.",
          "Most often the hail ends up negative and the crystals positive. How this works is still being studied.",
        ],
        [
          "The charges end up in layers",
          "Rising air carries the light crystals to the top of the cloud. The heavier hail stays in the middle.",
          "So the top is positive and the middle is negative. The ground under the cloud becomes positive.",
        ],
        [
          "Lightning evens it out",
          "When enough charge has built up, it breaks through the air in a thin, very hot channel. That is lightning.",
          "Most flashes stay in the clouds, 5 to 10 for each one that reaches the ground. Just how one starts is still debated.",
        ],
        [
          "Thunder is the sound of it, and comes later",
          "Lightning heats the air so fast that it bursts outward, and that is the sound. Light arrives at once. Sound doesn't.",
          `Count the seconds from the flash to the thunder. Divide by ${PER_MILE} for miles, or by 3 for km.`,
        ],
      ];
    case "tornado":
      return [
        [
          "Winds that differ can make air roll",
          "Near the ground the wind is slow. Higher up it can be much faster, and from another direction.",
          "Between the two, air can roll like a tube lying on its side. It can't be seen.",
        ],
        [
          "A storm tips it upright, and the storm turns",
          "Rising air lifts the rolling air until it stands. Then the whole rising middle of the storm turns.",
          "A storm like this is called a supercell. Its turning part can be 10 miles (16 km) wide.",
        ],
        [
          "Sometimes a tornado forms under it",
          "A tornado is a narrow, fast-turning column of air from the storm to the ground. Most last less than 10 minutes.",
          "How one forms isn't fully understood.",
        ],
        [
          "Most turning storms never make one",
          "Of ten supercells, as few as two make a tornado. Why one does and the next doesn't is still a question.",
          "So a warning can pass with no tornado. Act on each one all the same.",
        ],
      ];
    case "hurricane":
      return [
        [
          "A hurricane runs on warm water",
          "Damp air flows in over the warm sea, rises in a ring of storms, the eyewall, and gives off heat as rain forms.",
          "In the eye the air sinks, so it is calm and often clear. The strongest wind is right beside it, in the eyewall.",
        ],
        [
          "Over land it loses its fuel",
          "Land gives it little vapor, so the engine runs down and the wind drops.",
          "The rain can go on. It can flood places hundreds of miles from the sea.",
        ],
        [
          "North and south of the equator, it turns opposite ways",
          "Air flows in toward the middle. Because the Earth turns, it bends right in the north, and left in the south.",
          "So the storm turns one way in the north and the other in the south. Typhoons are the same kind of storm.",
        ],
        [
          "The category measures wind, and only wind",
          "The Saffir-Simpson scale goes by a hurricane's strongest steady wind.",
          "It says nothing of how much rain will fall, or how high the sea will rise. Any category can bring a dangerous flood.",
        ],
        [
          "Water does most of the harm",
          "Wind pushes the sea onto the land. In the US this, the storm surge, has been a hurricane's greatest danger.",
          "Floods from rain come second, and can be far inland. The category tells you about neither.",
        ],
      ];
    case "forecast":
      return [
        [
          "The cone shows where the middle may go",
          "The line is the forecast for the storm's middle over five days. The cone widens, since later days are less sure.",
          "The middle stays in the cone about two times in three. One time in three it doesn't.",
        ],
        [
          "The cone isn't the size of the storm",
          "The storm is drawn at an average size. It reaches well past the cone, and so do its wind and rain.",
          "So outside the cone isn't the same as safe. Go by the warnings for the place you are in.",
        ],
        [
          "Forecasts have become much better",
          "How far the storm's middle was from where it was forecast, on average, one, two and three days ahead.",
          `Three days ahead they were ${miles(MISSES[0]!.days[2])} miles off in the 1970s, and ${miles(MISSES.at(-1)!.days[2])} miles off from 2020 to 2025.`,
        ],
      ];
    case "climate":
      return [
        [
          "Storms as the climate warms",
          "What the IPCC found in 2021, with its own words for how sure it is.",
          "Tropical cyclones are hurricanes, typhoons and cyclones, all one kind of storm.",
        ],
      ];
    default:
      return [
        [
          "When it thunders",
          "If you can hear thunder, you are close enough to be struck by lightning.",
          "",
        ],
        [
          "In a tornado warning",
          "A warning means to act now. A watch means to be ready.",
          "",
        ],
        [
          "When a hurricane is coming",
          "Most of the danger is water, and leaving in time gets you away from it.",
          "",
        ],
      ];
  }
}
/** What to do, in the view of each storm at every step. */
export const URGENT: Readonly<Partial<Record<StormView, string>>> = {
  thunder: "When thunder roars, go indoors.",
  lightning: "When thunder roars, go indoors.",
  tornado: "In a tornado warning, go to an inside room on the lowest floor.",
  hurricane: "If you are told to leave, leave at once.",
  forecast: "If you are told to leave, leave at once.",
};

/** How clear step `k`'s own words and marks are. */
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.05, k + 0.35));
const from = (step: number, k: number): number => ramp(step, k - 0.35, k);
/** How clear a scene is that ends after step `k`, or begins at it: one is gone before the next comes. */
const leaves = (step: number, k: number): number =>
  1 - ramp(step, k + 0.25, k + 0.48);
const comes = (step: number, k: number): number =>
  ramp(step, k - 0.48, k - 0.25);
const written = (shows: StormView, step: number): Element[] => [
  ...saidOf(shows).flatMap(([title, one, two], i) =>
    shown(`words${i}`, only(step, i, LAST[shows]), () => [
      word("title", title, [-7.45, 3.88], 0.36, "left"),
      word(
        "said",
        one,
        [-7.45, shows === "safety" ? 2.36 : 3.46],
        SAID,
        "left",
      ),
      ...(two === ""
        ? []
        : [word("saidToo", two, [-7.45, 3.09], SAID, "left")]),
    ]),
  ),
  ...(URGENT[shows] === undefined
    ? []
    : [
        group({ key: "rightNow" }, [
          facets([box(SCENE.x0, -3.08, SCENE.x1, -2.68)], HUE.urgent, {
            key: "bar",
          }),
          word(
            "urgent",
            URGENT[shows],
            [-7.15, -2.98],
            0.32,
            "left",
            HUE.onUrgent,
          ),
        ]),
      ]),
];
/** A line under a step, for as long as its own words are there. */
const notes = (
  shows: StormView,
  step: number,
  all: readonly string[],
): Element[] =>
  all.flatMap((s, i) =>
    shown(`note${i}`, only(step, i, LAST[shows]), () => [
      word("note", s, [-7.45, -3.33], SMALL, "left"),
    ]),
  );

// ----- Shapes ---------------------------------------------------------------------------------------------

/** An arrow along a line, its head at the end: a shaft and a head. */
function arrow(l: readonly Vec[], wide: number, head = 0.3): Vec[][] {
  const [tx, ty] = l.at(-1)!;
  const [px, py] = l.at(-2)!;
  const long = Math.hypot(tx - px, ty - py);
  const [dx, dy] = [(tx - px) / long, (ty - py) / long];
  const neck: Vec = [tx - dx * head, ty - dy * head];
  const way = [...l.slice(0, -1), neck];
  const side = (by: number): Vec[] =>
    way.map(([x, y], i) => {
      const [ax, ay] = way[Math.max(0, i - 1)]!;
      const [bx, by2] = way[Math.min(way.length - 1, i + 1)]!;
      const d = Math.hypot(bx - ax, by2 - ay) || 1;
      return [x - ((by2 - ay) / d) * by, y + ((bx - ax) / d) * by];
    });
  const half = wide / 2 + 0.11;
  return [
    [
      ...side(wide / 2),
      [neck[0] - dy * half, neck[1] + dx * half],
      [tx, ty],
      [neck[0] + dy * half, neck[1] - dx * half],
      ...side(-wide / 2).toReversed(),
    ],
  ];
}
const arrows = (
  all: readonly (readonly Vec[])[],
  wide: number,
  fill: string,
  key: string,
  opacity = 1,
): Element[] =>
  opacity <= 0.03
    ? []
    : [
        facets(
          all.flatMap((l) => arrow(l, wide)),
          fill,
          { key, ...(opacity >= 1 ? {} : { opacity }) },
        ),
      ];
/** A bend of a line through a middle point. */
const bent = (a: Vec, b: Vec, c: Vec, n = 12): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [
      u * u * a[0] + 2 * u * t * b[0] + t * t * c[0],
      u * u * a[1] + 2 * u * t * b[1] + t * t * c[1],
    ];
  });

const SCENE = { x0: -7.35, x1: 7.35, ground: -2.3, foot: -2.62, top: 2.8 };
const SKY = [SCENE.x0, SCENE.ground, SCENE.x1, SCENE.top] as const;
const LAND = [SCENE.x0, SCENE.foot, SCENE.x1, SCENE.ground] as const;
type Puff = readonly [x: number, y: number, r: number];

// ----- "rise" ---------------------------------------------------------------------------------------------

/** How high a km is drawn, and where the ground is. */
export const upAt = (km: number): number => -2.3 + 0.29 * km;
const DROPS = 26;
const RISE_X = { damp: -2.9, dry: -6.1 } as const;
/** Where the bubble is at a step, in km up. */
export const riseAt = (step: number): number =>
  step <= 1 ? step * BASE : lerp(BASE, TOP, clamp(step - 1));
export const RISE_PANEL = { x: [3.1, 7.0], c: [-60, 40] } as const;
export const degreeAt = (c: number): number =>
  lerp(
    RISE_PANEL.x[0],
    RISE_PANEL.x[1],
    (c - RISE_PANEL.c[0]) / (RISE_PANEL.c[1] - RISE_PANEL.c[0]),
  );
const bubble = (
  key: string,
  x: number,
  km: number,
  way: typeof DAMP_WAY,
  damp: boolean,
): Element[] => {
  const l = bubbleAt(way, km);
  const r = 0.34 * swollen(l);
  const y = upAt(l.km) + 0.36;
  const inIt = Array.from({ length: DROPS }, (_, i): Vec => {
    const a = 2.399963 * i;
    const far = 0.84 * r * Math.sqrt((i + 0.5) / DROPS);
    return [x + far * cos(a), y + far * sin(a)];
  });
  const wet = Math.round(l.drops * DROPS);
  return [
    group({ key }, [
      dots([[x, y, r]], HUE.wind, { key: "air" }),
      ...(damp && wet < DROPS
        ? [
            dots(
              inIt.slice(wet).map(([a, b]): Puff => [a, b, 0.026]),
              HUE.minus,
              { key: "vapor" },
            ),
          ]
        : []),
      ...(damp && wet > 0
        ? [
            dots(
              inIt.slice(0, wet).map(([a, b]): Puff => [a, b, 0.055]),
              HUE.rain,
              { key: "drops" },
            ),
          ]
        : []),
    ]),
  ];
};
const rise = (step: number): Element[] => {
  const km = riseAt(step);
  const tall = upAt(km) + 0.36;
  const base = upAt(BASE) + 0.3;
  const grown = clamp((km - BASE) / (TOP - BASE));
  const dryKm = DRY_TOP * ramp(step, 2.3, 3);
  const kept = DAMP_WAY.filter((_, i) => i % 20 === 0);
  const upTo = (way: typeof DAMP_WAY, to: number): Vec[] => [
    ...way
      .filter((l, i) => i % 20 === 0 && l.km < to)
      .map((l): Vec => [degreeAt(l.c), upAt(l.km)]),
    [degreeAt(bubbleAt(way, to).c), upAt(to)],
  ];
  const warmer = kept.filter((l) => l.km >= BASE && l.km <= km);
  const marks = [0, 5, 10] as const;
  return [
    group({ key: "risingAir" }, [
      openSky([-7.35, SCENE.ground, 0.9, SCENE.top]),
      ...country([-7.35, SCENE.foot, 0.9, SCENE.ground]),
      ...(grown > 0.02
        ? thunderhead(
            "newCloud",
            {
              x: RISE_X.damp,
              base,
              top: Math.min(2.5, tall + 0.3 * (1 - grown)),
              half: 0.5 + 0.55 * grown,
              up: 1.7,
              down: 2.8,
              anvil: ramp(grown, 0.4, 1),
              lean: 0.15 * grown,
              young: 1 - grown,
              every: 2,
            },
            1,
          )
        : []),
      ...bubble("dampBubble", RISE_X.damp, km, DAMP_WAY, true),
      ...shown("dryAir", from(step, 2.65), () => [
        ...bubble("dryBubble", RISE_X.dry, dryKm, DRY_WAY, false),
        word(
          "dryIs",
          "dry air",
          [RISE_X.dry, upAt(DRY_TOP) + 0.95],
          SAID,
          "center",
          INK,
        ),
      ]),
      ...shown("vaporKey", 1 - ramp(step, 2.05, 2.35), () => [
        dots([[-6.95, 2.38, 0.045]], HUE.minus, { key: "vaporDot" }),
        word("vaporIs", "vapor", [-6.75, 2.29], SAID, "left", INK),
        ...shown("dropKey", from(step, 1), () => [
          dots([[-6.95, 1.98, 0.075]], HUE.rain, { key: "dropDot" }),
          word("dropIs", "drops", [-6.75, 1.89], SAID, "left", INK),
        ]),
      ]),
    ]),
    group({ key: "warmthByHeight" }, [
      lines(
        [
          [
            [3.1, 2.25],
            [3.1, -2.3],
            [7.0, -2.3],
          ],
          ...marks.map((k): Vec[] => [
            [3.02, upAt(k)],
            [3.1, upAt(k)],
          ]),
          ...[-40, 0, 40].map((c): Vec[] => [
            [degreeAt(c), -2.3],
            [degreeAt(c), -2.38],
          ]),
        ],
        0.025,
        { key: "axes" },
      ),
      ...marks.map((k) =>
        word(`up${k}`, `${k} km`, [2.92, upAt(k) - 0.09], SMALL, "right"),
      ),
      ...[-40, 0, 40].map((c, i) =>
        word(
          `deg${i}`,
          `${c < 0 ? "−" : ""}${Math.abs(c)} °C`,
          [degreeAt(c), -2.66],
          SMALL,
        ),
      ),
      ...(warmer.length < 2
        ? []
        : [
            facets(
              [
                [
                  ...warmer.map((l): Vec => [degreeAt(l.c), upAt(l.km)]),
                  ...warmer
                    .map((l): Vec => [degreeAt(around(l.km)), upAt(l.km)])
                    .toReversed(),
                ],
              ],
              HUE.wind,
              { key: "warmerBy" },
            ),
          ]),
      lines(
        [[0, 12, 14.9].map((k): Vec => [degreeAt(around(k)), upAt(k)])],
        0.05,
        { key: "airAround" },
      ),
      ...(km > 0.05
        ? [
            lines([upTo(DAMP_WAY, km)], 0.07, {
              key: "dampLine",
              stroke: HUE.warm,
            }),
          ]
        : []),
      ...shown("dryLines", from(step, 2.65), () => [
        lines([upTo(DRY_WAY, Math.max(0.05, dryKm))], 0.07, {
          key: "dryLine",
          stroke: HUE.amber,
        }),
      ]),
      dots([[degreeAt(bubbleAt(DAMP_WAY, km).c), upAt(km), 0.1]], HUE.warm, {
        key: "nowDot",
      }),
      word("aroundIs", "the air around it", [3.3, -1.75], SAID, "left"),
      ...shown("thisIs", from(step, 2), () => [
        word("thisAir", "this air", [5.15, 0.75], SAID, "left"),
      ]),
    ]),
    ...notes("rise", step, [
      `A made-up summer day: ${DAY.around} °C (${inF(DAY.around)} °F) around, ${DAY.warmed} °C in the warm bubble. The paths are worked out.`,
      "1 km is 0.6 miles. Dry air cools by 9.8 °C for each km it rises.",
      "14 km is about 9 miles. The cloud's width isn't to scale.",
      "Real air also mixes with the air around it, so real clouds often stop lower.",
    ]),
  ];
};

// ----- "thunder" ------------------------------------------------------------------------------------------

/** How high a km is drawn in the storm. */
export const tallAt = (km: number): number => SCENE.ground + 0.375 * km;
/** The storm's cloud at a step: growing, full grown, dying. */
export function stormAt(step: number, x = -0.3): Thunderhead {
  const [g, d] = [clamp(step), clamp(step - 1)];
  return {
    x,
    base: tallAt(lerp(2.1, 5.2, d)),
    top: tallAt(lerp(lerp(7, 12.5, g), 12.1, d)),
    half: lerp(lerp(0.85, 1.5, g), 1.35, d),
    up: lerp(3.3, 2.9, d),
    down: 5.3,
    anvil: ramp(g, 0.28, 1),
    lean: lerp(0.1, 0.35, g),
    young: 1 - g,
    worn: d,
  };
}
const thunder = (step: number): Element[] => {
  const c = stormAt(step);
  const up = 1 - ramp(step, 1.25, 1.75);
  const down = ramp(step, 0.5, 0.9);
  const wet = down * (1 - 0.55 * ramp(step, 1.3, 2));
  const reach = lerp(tallAt(4.6), tallAt(9.6), clamp(step));
  return [
    group({ key: "storm" }, [
      openSky(SKY),
      ...gloom(
        SKY,
        [c.x + 0.4, c.base - 0.6],
        5.2,
        0.3 + 0.7 * ramp(step, 0.3, 1) - 0.5 * ramp(step, 1.2, 2),
      ),
      ...country(LAND),
      ...curtain("rain", c.x, c.x + 1.6, c.base + 0.2, SCENE.ground, -0.2, wet),
      ...thunderhead("stormCloud", c, 1),
      ...arrows(
        [
          [
            [-0.55, SCENE.ground + 0.35],
            [-0.55, reach],
          ],
          bent([-4.6, -2.05], [-1.6, -2.05], [-1.15, -1.35]),
        ],
        0.24,
        HUE.warm,
        "updraft",
        up,
      ),
      ...arrows(
        [
          [
            [0.72, tallAt(7.5)],
            [0.72, SCENE.ground + 0.25],
          ],
          bent([1.35, -1.5], [1.5, -2.05], [3.7, -2.05]),
        ],
        0.24,
        HUE.cold,
        "sinkingAir",
        down,
      ),
      ...arrows(
        [bent([0.0, -1.5], [-0.3, -2.05], [-3.4, -2.05])],
        0.24,
        HUE.cold,
        "coldOut",
        ramp(step, 1.65, 1.95),
      ),
      ...[0, 5, 10].map((k) =>
        word(
          `tall${k}`,
          k === 0
            ? "ground"
            : `${k} km (${k === 5 ? "16,000" : "33,000"} feet)`,
          [-7.2, k === 0 ? SCENE.foot + 0.07 : tallAt(k) - 0.09],
          SMALL,
          "left",
          INK,
        ),
      ),
      ...shown("upIs", up, () => [
        word("upIsToo", "warm, damp air", [-7.2, -1.72], SAID, "left", INK),
      ]),
      ...shown("downIs", down, () => [
        word("downIsToo", "cold air", [4.0, -2.14], SAID, "left", INK),
      ]),
      ...shown("flatIs", from(step, 1), () => [
        word("anvilIs", "the anvil", [4.9, 1.35], SAID, "left", INK),
      ]),
    ]),
    ...notes("thunder", step, [
      "US National Severe Storms Laboratory. Typical heights; a storm is about 15 miles (24 km) wide.",
      "US National Severe Storms Laboratory. Red: air going up. Blue: air coming down.",
      "US National Weather Service. Some storms last for hours, as new ones grow beside the old.",
    ]),
  ];
};

// ----- "lightning" ----------------------------------------------------------------------------------------

const plus = (x: number, y: number, r: number): Vec[][] => [
  [
    [x - r, y],
    [x + r, y],
  ],
  [
    [x, y - r],
    [x, y + r],
  ],
];
const minus = (x: number, y: number, r: number): Vec[][] => [
  [
    [x - r, y],
    [x + r, y],
  ],
];
/** Charges of one kind: dots with their sign. */
const charges = (
  key: string,
  at: readonly Vec[],
  positive: boolean,
  r = 0.13,
): Element[] => [
  group({ key }, [
    dots(
      at.map(([x, y]): Puff => [x, y, r]),
      positive ? HUE.plus : HUE.minus,
      { key: `${key}Dots` },
    ),
    lines(
      at.flatMap(([x, y]) => (positive ? plus : minus)(x, y, 0.55 * r)),
      0.035,
      { key: `${key}Signs`, stroke: "#ffffff" },
    ),
  ]),
];
const hexagon = (x: number, y: number, r: number): Vec[] =>
  Array.from({ length: 6 }, (_, i): Vec => {
    const a = (Math.PI / 3) * i;
    return [x + r * cos(a), y + r * sin(a)];
  });
const HAIL: readonly Vec[] = [
  [-4.6, 1.2],
  [-2.1, 0.2],
  [0.2, 1.5],
  [-4.2, -1.2],
  [0.7, -1.0],
];
const CRYSTALS: readonly Vec[] = [
  [-5.6, 0.1],
  [-3.75, 1.75],
  [-3.2, -0.5],
  [-1.15, 1.45],
  [-1.1, -1.35],
  [-0.4, 0.2],
  [1.5, 0.7],
  [-5.7, -1.7],
  [-2.6, -1.75],
  [1.9, -1.7],
];
const bumping = (): Element[] => [
  ...arrows(
    [
      [
        [-6.75, -1.9],
        [-6.75, 2.2],
      ],
    ],
    0.24,
    HUE.warm,
    "risingAgain",
  ),
  dots(
    HAIL.map(([x, y], i): Puff => [x, y, 0.44 + 0.08 * hashed(i, 3)]),
    HUE.hail,
    { key: "hail" },
  ),
  facets(
    CRYSTALS.map(([x, y]) => hexagon(x, y, 0.23)),
    HUE.crystal,
    { key: "crystals" },
  ),
  ...charges("hailCharge", HAIL, false, 0.17),
  ...charges("crystalCharge", CRYSTALS, true),
  ...[
    ["hailIs", "soft hail, falling", HUE.hail, 1.2],
    ["crystalIs", "ice crystals, rising", HUE.crystal, 0.4],
  ].map(([k, s, fill, y]) =>
    group({ key: `${k as string}Key` }, [
      dots([[3.3, (y as number) + 0.1, 0.15]], fill as string, {
        key: `${k as string}Dot`,
      }),
      word(k as string, s as string, [3.65, y as number], SAID, "left", INK),
    ]),
  ),
  word("upIs", "rising air", [-6.5, 2.3], SAID, "left", INK),
];

/** The storm the charge parts in, and where its lightning comes down. */
const CHARGED: Thunderhead = {
  ...stormAt(1, -4.05),
  up: 2.75,
  down: 4.3,
};
export const FOOT: Vec = [-4.15, SCENE.ground];
const TO_GROUND: readonly Vec[] = [
  [-3.95, 0.05],
  [-4.25, -0.35],
  [-3.9, -0.7],
  [-4.3, -1.2],
  [-4.0, -1.6],
  [-4.35, -1.95],
  FOOT,
];
const BRANCH: readonly Vec[] = [
  [-3.9, -0.7],
  [-3.5, -1.05],
  [-3.6, -1.35],
  [-3.2, -1.65],
];
const IN_CLOUD: readonly Vec[] = [
  [-2.8, 0.35],
  [-2.5, 0.75],
  [-2.85, 1.05],
  [-2.45, 1.4],
  [-2.65, 1.8],
];
/** As much of a line as is drawn so far. */
export function soFar(l: readonly Vec[], u: number): Vec[] {
  const at = clamp(u) * (l.length - 1);
  const i = Math.min(l.length - 2, Math.floor(at));
  const [a, b] = [l[i]!, l[i + 1]!];
  return [
    ...l.slice(0, i + 1),
    [lerp(a[0], b[0], at - i), lerp(a[1], b[1], at - i)],
  ];
}
/** Units a mile is drawn as, along the ground from the lightning. */
export const MILE = 3.35;
export const HEARD = 3;
/** Seconds since the lightning, at a step. */
export const sinceAt = (step: number): number =>
  HEARD * PER_MILE * ramp(step, 2.25, 3);
const wave = (r: number): Vec[] =>
  Array.from({ length: 9 }, (_, i): Vec => {
    const y = (i / 8) * Math.min(1.15, 0.9 * r);
    return [
      FOOT[0] + Math.sqrt(Math.max(0, r * r - y * y)),
      SCENE.ground + 0.03 + y,
    ];
  });
const houseAt = (x: number, y: number, k = 1): Element[] => [
  facets([box(x - 0.34 * k, y, x + 0.34 * k, y + 0.45 * k)], HUE.house, {
    key: "walls",
  }),
  facets(
    [
      [
        [x - 0.44 * k, y + 0.45 * k],
        [x + 0.44 * k, y + 0.45 * k],
        [x, y + 0.8 * k],
      ],
    ],
    HUE.roof,
    { key: "roof" },
  ),
];
const high: readonly Vec[] = Array.from({ length: 8 }, (_, i) => [
  -5.95 + 0.56 * i,
  2.08 + 0.1 * (hashed(i, 4) - 0.5),
]);
const middling: readonly Vec[] = Array.from({ length: 7 }, (_, i) => [
  -5.0 + 0.33 * i,
  0.15 + 0.5 * (i % 2) + 0.1 * (hashed(i, 8) - 0.5),
]);
const charged = (step: number): Element[] => {
  const u = ramp(step, 1.25, 1.95);
  const sound = sinceAt(step);
  const before = 1 - ramp(step, 2.05, 2.3);
  return [
    ...gloom(SKY, [CHARGED.x + 0.3, CHARGED.base - 0.6], 4.6, 1),
    ...country(LAND),
    ...thunderhead("stormCloud", CHARGED, 1),
    ...charges("highCharge", high, true),
    ...charges("middleCharge", middling, false),
    ...charges(
      "groundCharge",
      [0, 1, 2, 3, 4].map((i): Vec => [-5.15 + 0.5 * i, SCENE.foot + 0.16]),
      true,
      0.11,
    ),
    ...(u > 0.01
      ? [
          lines(
            [
              soFar(TO_GROUND, u),
              ...(u > 0.45 ? [soFar(BRANCH, (u - 0.45) / 0.55)] : []),
              soFar(IN_CLOUD, u),
            ],
            0.085,
            { key: "bolt", stroke: HUE.bolt },
          ),
        ]
      : []),
    ...shown("layerNames", before, () => [
      word("highIs", "crystals: positive", [1.5, 1.75], SAID, "left", INK),
      word("middleIs", "hail: negative", [1.5, 0.38], SAID, "left", INK),
      word(
        "groundIs",
        "the ground below: positive",
        [1.5, -1.92],
        SAID,
        "left",
        INK,
      ),
    ]),
    ...shown("hearing", from(step, 2.6), () => [
      ...houseAt(FOOT[0] + MILE * HEARD + 0.62, SCENE.ground),
      ...(sound > 0.2
        ? [
            lines(
              [
                ...[1, 2].filter((m) => m * PER_MILE < sound - 0.2),
                sound / PER_MILE,
              ].map((m) => wave(MILE * m)),
              0.055,
              { key: "sound", stroke: HUE.minus },
            ),
          ]
        : []),
      ...[1, 2, 3].flatMap((m) =>
        shown(
          `after${m}`,
          ramp(sound, m * PER_MILE - 1.2, m * PER_MILE),
          () => [
            word(
              `seconds${m}`,
              `${m * PER_MILE} seconds`,
              [FOOT[0] + MILE * m - 0.12, -0.55],
              SAID,
              "center",
              INK,
            ),
            word(
              `miles${m}`,
              `${m} mile${m === 1 ? "" : "s"} (${fixed(m * KM)} km)`,
              [FOOT[0] + MILE * m - 0.12, -0.93],
              SMALL,
              "center",
              INK,
            ),
          ],
        ),
      ),
    ]),
  ];
};
const lightning = (step: number): Element[] => [
  // One sky all through, so that nothing gets darker and lighter again.
  openSky(SKY),
  ...shown("bumping", leaves(step, 0), bumping),
  ...shown("charged", comes(step, 1), () => charged(step)),
  ...notes("lightning", step, [
    "US National Weather Service. Not to scale: the hail is a few mm wide, and the crystals are smaller.",
    "US National Weather Service. Often there is also a little positive charge low in the cloud, not drawn.",
    "US National Severe Storms Laboratory. Drawn here as one line that stays. A real one comes down in less time than a blink.",
    "US National Weather Service. Be indoors when you count.",
  ]),
];

// ----- "tornado" ------------------------------------------------------------------------------------------

/** How far the rolling air has been tipped up, in degrees. */
export const tippedAt = (step: number): number => 90 * ramp(step, 0.15, 0.95);
const TURNS = 6;
const coil = (c: Vec, long: number, r: number, degrees: number): Vec[] => {
  const a = (degrees * Math.PI) / 180;
  const [ux, uy] = [cos(a), sin(a)];
  return Array.from({ length: TURNS * 24 + 1 }, (_, i): Vec => {
    const t = i / (TURNS * 24) - 0.5;
    const w = 2 * Math.PI * TURNS * (t + 0.5);
    const along = long * t + 0.3 * sin(w);
    const off = r * cos(w);
    return [c[0] + ux * along - uy * off, c[1] + uy * along + ux * off];
  });
};
const WINDS = [
  [-1.75, 0.7],
  [-1.05, 1.3],
  [-0.35, 2.0],
  [0.35, 2.8],
  [1.05, 3.6],
] as const;
/** The turning storm: the same cloud, leaning, twisted, with a wall cloud under its foot. */
export const supercellAt = (step: number): Thunderhead => ({
  x: 0.2,
  base: -0.62,
  top: 2.35,
  half: 1.55,
  up: 2.6,
  down: 5.4,
  anvil: 1,
  lean: 0.8,
  twist: ramp(step, 0.5, 1),
});
/** A funnel from a cloud's foot down, as far as it has come. */
export const funnelOf = (
  x: number,
  top: number,
  foot: number,
  k: number,
  u: number,
): Vec[] => {
  const half = (t: number): number => k * (0.14 + 0.52 * (1 - t) * (1 - t));
  const down = Array.from({ length: 11 }, (_, i) => (i / 10) * clamp(u));
  const at = (t: number, s: 1 | -1): Vec => [
    x +
      0.16 * k * sin(3 * t) +
      s * half(t) * (1 - 0.9 * ramp(t, u - 0.4, u) * (1 - ramp(u, 0.75, 1))),
    lerp(top, foot, t),
  ];
  return [
    ...down.map((t) => at(t, -1)),
    ...down.toReversed().map((t) => at(t, 1)),
  ];
};
const TEN = Array.from({ length: 10 }, (_, i): Vec => [
  -5.7 + 2.85 * (i % 5),
  i < 5 ? 0.33 : SCENE.ground,
]);
export const WITH_ONE: readonly number[] = [3, 5];
const tornado = (step: number): Element[] => {
  const tip = tippedAt(step);
  const t = tip / 90;
  const storm = supercellAt(step);
  const mouth = storm.base - 0.12 * (storm.top - storm.base);
  const funnel = ramp(step, 1.25, 1.95);
  return [
    openSky(SKY),
    ...gloom(SKY, [0.4, -1.4], 5.2, ramp(step, 0.35, 0.85) * leaves(step, 2)),
    ...country(LAND),
    ...shown("turning", leaves(step, 2), () => [
      ...shown("stormOver", ramp(step, 0.35, 0.85), () => [
        ...curtain("farRain", 1.25, 2.5, -0.4, SCENE.ground, -0.15, 0.9),
        ...thunderhead("supercell", storm, 3),
      ]),
      ...shown("windsByHeight", 1 - ramp(step, 0.3, 0.6), () => [
        ...arrows(
          WINDS.map(([y, long]): Vec[] => [
            [-7.0, y],
            [-7.0 + long, y],
          ]),
          0.16,
          HUE.cold,
          "winds",
        ),
        word("fastIs", "faster wind", [-7.0, 1.45], SAID, "left", INK),
        word("slowIs", "slow wind", [-5.9, -1.85], SAID, "left", INK),
      ]),
      ...(funnel > 0.02
        ? [
            patch(
              [funnelOf(storm.x, mouth, SCENE.ground, 0.8, funnel)],
              linear(
                [storm.x - 0.5, 0],
                [storm.x + 0.5, 0],
                ["#a9b5c1", "#6d7c8d", "#465567"],
              ),
              { key: "funnel" },
            ),
            ...(funnel > 0.9
              ? [
                  dots(
                    Array.from({ length: 14 }, (_, i): Puff => [
                      storm.x + 0.1 + 1.2 * (hashed(i, 61) - 0.5),
                      SCENE.ground + 0.07 + 0.2 * hashed(i, 62),
                      0.03 + 0.03 * hashed(i, 63),
                    ]),
                    HUE.dust,
                    { key: "dust" },
                  ),
                ]
              : []),
          ]
        : []),
      ...(step >= 1.74
        ? []
        : [
            lines(
              [
                coil(
                  [lerp(1.6, storm.x + 0.12, t), lerp(-1.1, 0.35, t)],
                  lerp(5.2, 2.3, t),
                  lerp(0.5, 0.9, t),
                  tip,
                ),
              ],
              0.055,
              {
                key: "rollingAir",
                stroke: HUE.tube,
                ...(step > 1.15 ? { opacity: 1 - ramp(step, 1.15, 1.75) } : {}),
              },
            ),
          ]),
      ...arrows(
        [
          bent([-3.4, -2.0], [-1.5, -2.0], [-1.3, -1.1]),
          bent([4.6, -2.0], [3.0, -2.0], [2.75, -1.1]),
        ],
        0.2,
        HUE.warm,
        "liftingAir",
        ramp(step, 0.55, 0.95) * (1 - ramp(step, 1.1, 1.35)),
      ),
      ...shown("rollIs", 1 - ramp(step, 0.05, 0.3), () => [
        word("rollName", "rolling air", [1.6, -0.3], SAID, "center", INK),
      ]),
      ...shown("turnIs", from(step, 1), () => [
        word("turnName", "the storm turns", [3.0, 0.55], SAID, "left", INK),
      ]),
      ...shown("funnelIs", from(step, 2), () => [
        word("funnelName", "a tornado", [-2.6, -1.75], SAID, "left", INK),
      ]),
    ]),
    ...shown("ofTen", comes(step, 3), () => [
      ...country([SCENE.x0, 0.13, SCENE.x1, 0.33]),
      ...TEN.flatMap(([x, y], i) => {
        const one: Thunderhead = {
          x: x - 0.1,
          base: y + 0.72,
          top: y + 2.1,
          half: 0.52,
          up: 0.8,
          down: 1.5,
          anvil: 1,
          lean: 0.18,
          twist: 1,
          every: 4,
        };
        return [
          ...(WITH_ONE.includes(i)
            ? [
                facets(
                  [funnelOf(one.x, one.base - 0.16, y, 0.36, 1)],
                  HUE.funnel,
                  { key: `funnel${i}` },
                ),
              ]
            : []),
          ...thunderhead(`supercell${i}`, one, i),
        ];
      }),
    ]),
    ...notes("tornado", step, [
      "US National Severe Storms Laboratory. There are many ideas about how the turning begins. This is one.",
      "US National Severe Storms Laboratory. Not to scale: a real storm is far wider than it looks here.",
      "US National Severe Storms Laboratory; Storm Prediction Center. Tornadoes also form in storms that don't turn like this.",
      "US National Severe Storms Laboratory: “as few as 20 percent” of supercells.",
    ]),
  ];
};

// ----- "hurricane" ----------------------------------------------------------------------------------------

const SEA = -1.75;
/** The rain bands a cut through a hurricane meets: how far out, how tall, how wide. */
const BANDS = [
  { key: "farBand", x: 5.55, top: 0.3, half: 0.5 },
  { key: "nearBand", x: 3.75, top: 0.85, half: 0.55 },
] as const;
const FOOT_Y = -1.15;
const cutThrough = (step: number): Element[] => {
  const over = ramp(step, 0.35, 0.95);
  const fed = 1 - ramp(step, 0.3, 0.85);
  const top = lerp(2.15, 1.0, over);
  const both = [-1, 1] as const;
  const rim = (y: number): Vec[] => [
    [-1.75, top - 0.16 - y],
    [-0.9, top - 0.3 - y],
    [0, top - 0.35 - y],
    [0.9, top - 0.3 - y],
    [1.75, top - 0.16 - y],
  ];
  return [
    facets([box(SCENE.x0, SCENE.foot, SCENE.x1, SEA)], HUE.sea, { key: "sea" }),
    facets([box(SCENE.x0, SEA - 0.5, SCENE.x1, SEA)], HUE.warmSea, {
      key: "warmSea",
    }),
    ...(over > 0.01
      ? [
          facets(
            [
              box(
                SCENE.x0,
                SCENE.foot,
                lerp(SCENE.x0, SCENE.x1, over),
                SEA + 0.04,
              ),
            ],
            HUE.ground,
            { key: "land" },
          ),
        ]
      : []),
    // The far side of the eyewall, seen across the eye.
    patch(
      [
        [
          [-0.5, FOOT_Y],
          [-0.85, lerp(FOOT_Y, top, 0.45)],
          ...rim(0),
          [0.85, lerp(FOOT_Y, top, 0.45)],
          [0.5, FOOT_Y],
        ],
      ],
      linear([0, top], [0, FOOT_Y], ["#f1f5f7", "#ccd8e2", "#9aabbc"]),
      { key: "farWall" },
    ),
    facets([[...rim(0), ...rim(0.07).toReversed()]], "#fdfcf8", {
      key: "farRim",
    }),
    ...both.flatMap((side) =>
      BANDS.flatMap((w, k) => [
        ...curtain(
          `${w.key}Rain${side}`,
          side * w.x - 0.5,
          side * w.x + 0.5,
          FOOT_Y + 0.1,
          SEA,
          0.08,
          0.9,
        ),
        ...thunderhead(
          `${w.key}${side < 0 ? "Left" : "Right"}`,
          {
            x: side * w.x,
            base: FOOT_Y,
            top: lerp(w.top, lerp(FOOT_Y, w.top, 0.6), over),
            half: w.half,
            up: 0,
            down: 0,
            anvil: 0,
            lean: 0.12 * side,
            every: 4,
            worn: 0.3 * over,
          },
          k + (side > 0 ? 6 : 4),
        ),
      ]),
    ),
    ...both.flatMap((side) => [
      ...curtain(
        `eyewallRain${side}`,
        side * 1.2 - 0.55,
        side * 1.2 + 0.55,
        FOOT_Y + 0.1,
        SEA,
        0.06,
        1,
      ),
      ...thunderhead(
        `eyewall${side < 0 ? "Left" : "Right"}`,
        {
          x: 1.15 * side,
          base: FOOT_Y,
          top: top - 0.1,
          half: 0.52,
          up: 0,
          down: 0,
          anvil: 0,
          // It leans outward with height, as real ones do.
          lean: 0.95 * side,
          every: 2,
          worn: 0.25 * over,
        },
        side > 0 ? 2 : 5,
        outflow(
          `sheet${side < 0 ? "Left" : "Right"}`,
          side,
          1.1,
          lerp(7.2, 5.4, over),
          top,
          lerp(0.8, 0.5, over),
        ),
      ),
    ]),
    ...arrows(
      both.map((s): Vec[] => [
        [s * 7.0, SEA + 0.24],
        [s * 2.25, SEA + 0.24],
      ]),
      0.16,
      HUE.warm,
      "dampAirIn",
      fed,
    ),
    ...arrows(
      both.map((s): Vec[] => [
        [s * 1.25, -0.85],
        [s * lerp(1.85, 1.5, over), lerp(1.25, 0.15, over)],
      ]),
      lerp(0.24, 0.1, over),
      HUE.warm,
      "risingInWall",
    ),
    ...arrows(
      both.map((s): Vec[] => [
        [s * 2.5, top - 0.14],
        [s * lerp(6.3, 4.6, over), top - 0.14],
      ]),
      0.1,
      HUE.cold,
      "airOut",
      fed,
    ),
    ...arrows(
      [
        [
          [0, lerp(1.45, 0.5, over)],
          [0, -0.95],
        ],
      ],
      0.14,
      HUE.cold,
      "sinkingInEye",
      fed,
    ),
    word("eyeIs", "eye", [0, 2.45], SAID, "center", INK),
    word("wallIs", "eyewall", [1.25, 2.45], SAID, "center", INK),
    word("bandIs", "rain bands", [4.7, 2.45], SAID, "center", INK),
    ...shown("warmIs", 1 - ramp(step, 0.08, 0.33), () => [
      word(
        "warmSeaIs",
        "warm sea: 26.5 °C (80 °F) or more, 50 m (160 feet) down",
        [0, SEA - 0.34],
        SAID,
        "center",
        INK,
      ),
    ]),
    ...shown("landIs", from(step, 1), () => [
      word("landName", "land", [0, SEA - 0.5], SAID, "center", INK),
    ]),
  ];
};
/** The air flowing in, as three arrows along the storm's own bands. */
const flowingIn = (key: string, x: number, y: number, way: 1 | -1): Element[] =>
  arrows(
    [0, 1, 2].map((k) =>
      Array.from({ length: 29 }, (_, i): Vec => {
        const [dx, dy] = onBand(
          way,
          0.48,
          (2 * Math.PI * k) / 3,
          lerp(3.9, 1.9, i / 28),
        );
        return [x + 2.15 * dx, y + 2.15 * dy];
      }),
    ),
    0.1,
    HUE.warm,
    key,
  );
const fromAbove = (): Element[] => [
  patch(
    [box(SCENE.x0, SCENE.foot, SCENE.x1, SCENE.top)],
    linear([0, SCENE.top], [0, SCENE.foot], ["#44789f", "#315f83"]),
    { key: "seaFromAbove" },
  ),
  lines(
    [
      [
        [0, -2.5],
        [0, 2.7],
      ],
    ],
    0.03,
    { key: "between", stroke: "#ffffff", opacity: 0.5 },
  ),
  ...fromAboveAt("northern", [-3.7, 0.42], 2.15, 1),
  ...fromAboveAt("southern", [3.7, 0.42], 2.15, -1),
  ...flowingIn("northernAir", -3.7, 0.42, 1),
  ...flowingIn("southernAir", 3.7, 0.42, -1),
  word(
    "northIs",
    "north of the equator: counterclockwise",
    [-3.7, -2.42],
    SAID,
    "center",
    "#ffffff",
  ),
  word(
    "southIs",
    "south of the equator: clockwise",
    [3.7, -2.42],
    SAID,
    "center",
    "#ffffff",
  ),
];
/** The Saffir-Simpson scale: steady wind in mph and km/h. */
export const CATEGORIES = [
  { n: 1, mph: [74, 95], kmh: [119, 153], hue: "#e7c35a" },
  { n: 2, mph: [96, 110], kmh: [154, 177], hue: "#e0a24a" },
  { n: 3, mph: [111, 129], kmh: [178, 208], hue: "#d27f48" },
  { n: 4, mph: [130, 156], kmh: [209, 251], hue: "#b95f5c" },
  { n: 5, mph: [157, null], kmh: [252, null], hue: "#8f5377" },
] as const;
export const WIND_PANEL = { x: [-6.3, 2.9], mph: [60, 180] } as const;
export const windAt = (mph: number): number =>
  lerp(
    WIND_PANEL.x[0],
    WIND_PANEL.x[1],
    (mph - WIND_PANEL.mph[0]) / (WIND_PANEL.mph[1] - WIND_PANEL.mph[0]),
  );
const categories = (): Element[] => [
  lines(
    [
      [
        [WIND_PANEL.x[0], -2.05],
        [WIND_PANEL.x[1], -2.05],
      ],
      ...[80, 100, 120, 140, 160].map((n): Vec[] => [
        [windAt(n), -2.05],
        [windAt(n), -2.13],
      ]),
    ],
    0.025,
    { key: "windAxis" },
  ),
  ...[80, 100, 120, 140, 160].map((n) =>
    word(`mph${n}`, `${n} mph`, [windAt(n), -2.45], SMALL),
  ),
  ...CATEGORIES.flatMap(({ n, mph, kmh, hue }, i) => {
    const y = 2.0 - 0.83 * i;
    const [a, b] = [windAt(mph[0]), windAt(mph[1] === null ? 176 : mph[1] + 1)];
    return [
      facets(
        mph[1] === null
          ? [
              [
                [a, y - 0.27],
                [b - 0.3, y - 0.27],
                [b, y],
                [b - 0.3, y + 0.27],
                [a, y + 0.27],
              ],
            ]
          : [box(a, y - 0.27, b, y + 0.27)],
        hue,
        { key: `category${n}` },
      ),
      word(`category${n}Is`, `${n}`, [-6.75, y - 0.13], 0.36),
      word(
        `wind${n}`,
        mph[1] === null
          ? `${mph[0]} mph (${kmh[0]} km/h) or more`
          : `${mph[0]} to ${mph[1]} mph (${kmh[0]} to ${kmh[1]} km/h)`,
        [3.3, y - 0.1],
        SMALL,
        "left",
      ),
    ];
  }),
];
/** The sea's usual height, and how high the storm pushes it. */
export const USUAL = -1.75;
export const PUSHED = -0.95;
const surge = (step: number): Element[] => {
  const level = lerp(USUAL, PUSHED, ramp(step, 3.7, 3.9));
  return [
    openSky([SCENE.x0, SCENE.foot, SCENE.x1, SCENE.top]),
    ...gloom([SCENE.x0, SCENE.foot, SCENE.x1, SCENE.top], [4.9, 0.6], 4, 0.8),
    facets([box(SCENE.x0, SCENE.foot, 3.2, level)], HUE.sea, {
      key: "pushedSea",
    }),
    facets(
      [
        [
          [-4.6, SCENE.foot],
          [-0.6, -1.9],
          [1.8, -1.2],
          [3.2, -0.75],
          [5.2, -0.3],
          [SCENE.x1, -0.1],
          [SCENE.x1, SCENE.foot],
        ],
      ],
      HUE.ground,
      { key: "shore" },
    ),
    lines(
      Array.from({ length: 21 }, (_, i): Vec[] => [
        [-7.2 + 0.33 * i, USUAL],
        [-7.04 + 0.33 * i, USUAL],
      ]),
      0.035,
      { key: "usualLevel", stroke: "#ffffff" },
    ),
    ...curtain("rain", 3.9, 6.1, 1.25, -0.25, -0.12, 1),
    ...thunderhead(
      "rainCloud",
      {
        x: 4.95,
        base: 1.05,
        top: 2.5,
        half: 1.3,
        up: 0,
        down: 0,
        anvil: 0,
        lean: 0,
        young: 1,
        every: 2,
      },
      6,
    ),
    ...arrows(
      [
        [
          [-7.0, 0.35],
          [-2.9, 0.35],
        ],
        [
          [-6.2, -0.25],
          [-2.1, -0.25],
        ],
      ],
      0.16,
      HUE.cold,
      "windToLand",
    ),
    word("windIs", "wind", [-6.9, 0.75], SAID, "left", INK),
    word(
      "usualIs",
      "the usual height of the sea",
      [-7.1, USUAL - 0.4],
      SAID,
      "left",
      INK,
    ),
    ...shown("surgeName", ramp(step, 3.84, 4), () => [
      word("surgeIs", "storm surge", [-7.1, -1.47], 0.32, "left", INK),
    ]),
    word("rainIs", "rain, far inland", [1.3, 0.55], SAID, "left", INK),
  ];
};
const hurricane = (step: number): Element[] => [
  ...shown("backdrop", leaves(step, 2), () => [
    openSky([SCENE.x0, SCENE.foot, SCENE.x1, SCENE.top]),
  ]),
  ...shown("cutThrough", leaves(step, 1), () => cutThrough(step)),
  ...shown("fromAbove", comes(step, 2) * leaves(step, 2), fromAbove),
  ...shown("categories", comes(step, 3) * leaves(step, 3), categories),
  ...shown("surge", comes(step, 4), () => surge(step)),
  ...notes("hurricane", step, [
    "NOAA; NCAR. Drawn far too tall for its width: an average one is 340 miles (547 km) across.",
    "US National Weather Service; NCAR.",
    "NOAA. Red: air flowing in. The one on the left is called a hurricane, a typhoon or a cyclone by where it is.",
    "US National Hurricane Center. Steady wind is the average over one minute.",
    "US National Weather Service. Heights aren't to scale.",
  ]),
];

// ----- "forecast" -----------------------------------------------------------------------------------------

/** Units a nautical mile is drawn as on the map. */
export const MAP = 0.0082;
/** How far an average hurricane reaches from its middle, in nautical miles: half of 340 miles across (NCAR). */
export const WIDE_STORM = 170 / NAUTICAL;
const WAY = bent([5.9, -1.55], [0.9, -1.35], [-3.6, 1.05], 60);
const WAY_SUMS = WAY.reduce<number[]>(
  (out, p, i) =>
    i === 0
      ? [0]
      : [
          ...out,
          out.at(-1)! +
            Math.hypot(p[0] - WAY[i - 1]![0], p[1] - WAY[i - 1]![1]),
        ],
  [],
);
/** Where the storm's middle is forecast to be, so many hours ahead. */
export function middleAt(hours: number): Vec {
  const far = (hours / 120) * WAY_SUMS.at(-1)!;
  const i = Math.max(
    1,
    WAY_SUMS.findIndex((s) => s >= far - 1e-9),
  );
  const t = (far - WAY_SUMS[i - 1]!) / (WAY_SUMS[i]! - WAY_SUMS[i - 1]!);
  return [
    lerp(WAY[i - 1]![0], WAY[i]![0], t),
    lerp(WAY[i - 1]![1], WAY[i]![1], t),
  ];
}
const COAST: readonly Vec[] = [
  [SCENE.x0, -1.6],
  [-6.5, -1.3],
  [-6.1, -0.5],
  [-5.3, -0.1],
  [-5.0, 0.7],
  [-4.1, 1.2],
  [-3.7, 2.0],
  [-2.8, 2.35],
  [-2.3, SCENE.top],
  [SCENE.x0, SCENE.top],
];
const map = (step: number): Element[] => [
  facets([box(SCENE.x0, SCENE.foot, SCENE.x1, SCENE.top)], "#a5c3d9", {
    key: "mapSea",
  }),
  facets([COAST], HUE.land, { key: "coast" }),
  dots(
    Array.from({ length: 81 }, (_, i): Puff => {
      const h = 1.5 * i;
      return [...middleAt(h), Math.max(0.02, coneAt(h) * MAP)];
    }),
    HUE.cone,
    { key: "mayGo" },
  ),
  // As wide as an average storm is, on the map's own scale.
  ...shown("stormSize", from(step, 1), () =>
    fromAboveAt("averageStorm", middleAt(48), (WIDE_STORM * MAP) / FAINTEST, 1),
  ),
  lines([WAY], 0.045, { key: "forecastWay", stroke: INK }),
  dots(
    [0, 24, 48, 72, 96, 120].map((h): Puff => [...middleAt(h), 0.1]),
    INK,
    { key: "forecastDots" },
  ),
  word("landIs", "land", [-6.9, 1.9], SAID, "left", INK),
  word("nowIs", "now", [6.2, -1.3], SAID, "left", INK),
  ...shown("dayNames", 1 - ramp(step, 0.3, 0.6), () =>
    [1, 2, 3, 4, 5].map((d) => {
      const [x, y] = middleAt(24 * d);
      const r = coneAt(24 * d) * MAP;
      return word(
        `day${d}`,
        d === 1 ? "1 day" : `${d} days`,
        [x - 0.25 * r, y - 1.12 * r - 0.42],
        SAID,
        "center",
        INK,
      );
    }),
  ),
  ...shown("reachIs", from(step, 1), () => [
    word(
      "stormSizeIs",
      "the storm on day 2",
      [middleAt(48)[0], middleAt(48)[1] + WIDE_STORM * MAP + 0.14],
      SAID,
      "center",
      INK,
    ),
  ]),
];
export const MISS_PANEL = { x: [-6.3, 4.6], y: [-2.1, 2.2], up: 500 } as const;
export const missAt = (i: number, nautical: number): Vec => [
  lerp(MISS_PANEL.x[0] + 0.7, MISS_PANEL.x[1] - 0.4, i / (MISSES.length - 1)),
  lerp(MISS_PANEL.y[0], MISS_PANEL.y[1], (nautical * NAUTICAL) / MISS_PANEL.up),
];
const DAY_HUES = [HUE.safe, HUE.amber, HUE.warm] as const;
const misses = (): Element[] => [
  lines(
    [
      [
        [MISS_PANEL.x[0], MISS_PANEL.y[1] + 0.1],
        [MISS_PANEL.x[0], MISS_PANEL.y[0]],
        [MISS_PANEL.x[1] - 0.25, MISS_PANEL.y[0]],
      ],
      ...[0, 100, 200, 300, 400].map((n): Vec[] => {
        const y = missAt(0, n / NAUTICAL)[1];
        return [
          [MISS_PANEL.x[0] - 0.08, y],
          [MISS_PANEL.x[0], y],
        ];
      }),
    ],
    0.025,
    { key: "missAxes" },
  ),
  ...[0, 100, 200, 300, 400].map((n) =>
    word(
      `off${n}`,
      `${n}`,
      [MISS_PANEL.x[0] - 0.15, missAt(0, n / NAUTICAL)[1] - 0.09],
      SMALL,
      "right",
    ),
  ),
  word("offIs", "miles off", [MISS_PANEL.x[0], 2.55], SMALL, "left"),
  ...MISSES.map((m, i) =>
    word(
      `from${m.from}`,
      i === MISSES.length - 1 ? "2020 to 2025" : `${m.from}s`,
      [missAt(i, 0)[0], MISS_PANEL.y[0] - 0.38],
      SMALL,
    ),
  ),
  ...[0, 1, 2].flatMap((d) => {
    const at = MISSES.map((m, i) => missAt(i, m.days[d as 0 | 1 | 2]));
    return [
      lines([at], 0.06, { key: `ahead${d + 1}Line`, stroke: DAY_HUES[d] }),
      dots(
        at.map(([x, y]): Puff => [x, y, 0.1]),
        DAY_HUES[d]!,
        { key: `ahead${d + 1}Dots` },
      ),
      word(
        `first${d + 1}`,
        miles(MISSES[0]!.days[d as 0 | 1 | 2]),
        [at[0]![0], at[0]![1] + 0.2],
        SMALL,
      ),
      word(
        `ahead${d + 1}Is`,
        `${d + 1} day${d === 0 ? "" : "s"} ahead: ${miles(MISSES.at(-1)!.days[d as 0 | 1 | 2])}`,
        [at.at(-1)![0] + 0.25, at.at(-1)![1] + [-0.27, -0.09, 0.03][d]!],
        SAID,
        "left",
      ),
    ];
  }),
];
const forecast = (step: number): Element[] => [
  ...shown("map", leaves(step, 1), () => map(step)),
  ...shown("misses", comes(step, 2), misses),
  ...notes("forecast", step, [
    "US National Hurricane Center: the Atlantic's cone for 2026, on a made-up map. A cone is as wide as past forecasts were off.",
    "US National Hurricane Center; NCAR. The average is 340 miles (547 km) across, and storms differ a great deal.",
    "Worked out from the US National Hurricane Center's own record of its Atlantic forecasts, 1970 to 2025.",
  ]),
];

// ----- "climate" ------------------------------------------------------------------------------------------

/** What the IPCC said in 2021, by how sure it was. */
export const KNOWN = [
  {
    key: "heavierRain",
    sure: "high confidence",
    hue: HUE.safe,
    one: "Warming caused by people makes the rain of tropical cyclones heavier.",
  },
  {
    key: "strongerStorms",
    sure: "high confidence",
    hue: HUE.safe,
    one: "As it warms, a larger share is expected to be very strong, and the strongest windier.",
  },
  {
    key: "moreMajor",
    sure: "likely",
    hue: HUE.cone,
    one: "The share of them that reach category 3 or more has grown over the last 40 years.",
  },
  {
    key: "howMany",
    sure: "low confidence",
    hue: HUE.pale,
    one: "How the number of them in all has changed over the long term.",
  },
  {
    key: "hailAndWind",
    sure: "low confidence",
    hue: HUE.pale,
    one: "How hail and strong wind in thunderstorms have changed.",
  },
] as const;
const climate = (step: number): Element[] => [
  group(
    { key: "howSure" },
    KNOWN.flatMap((k, i) => {
      const y = 1.95 - 0.98 * i;
      return [
        facets([box(-7.35, y - 0.32, -4.55, y + 0.38)], k.hue, { key: k.key }),
        word(`${k.key}Sure`, k.sure, [-5.95, y - 0.07], SAID, "center", INK),
        word(`${k.key}Is`, k.one, [-4.25, y - 0.07], SAID, "left"),
      ];
    }),
  ),
  ...notes("climate", step, [
    "IPCC 2021, Summary for Policymakers and chapter 11. Low confidence means the evidence can't yet say.",
  ]),
];

// ----- "safety" -------------------------------------------------------------------------------------------

/** What to do in each storm, the most urgent first. */
export const TO_DO: readonly {
  /** The most urgent, in the red bar. */
  readonly first: string;
  readonly then: readonly (readonly string[])[];
}[] = [
  {
    first:
      "When thunder roars, go indoors: into a building, or a car with a hard roof.",
    then: [
      [
        "Don't shelter in a tent, a shed or an open",
        "shelter, or under a tree.",
      ],
      [
        "Indoors, keep away from windows, water pipes",
        "and anything plugged in.",
      ],
      ["Stay in until 30 minutes after the last thunder."],
    ],
  },
  {
    first:
      "Go now to a basement, or an inside room on the lowest floor, away from windows.",
    then: [
      ["Cover your head and neck with your arms."],
      [
        "Get out of a mobile home or a car, and into a",
        "sturdy building, if there is time.",
      ],
    ],
  },
  {
    first: "If you are told to leave, leave at once.",
    then: [
      ["Never walk, swim or drive through flood water."],
      [
        "If you weren't told to leave, stay in a small",
        "inside room, away from windows.",
      ],
      [
        "Before the season, find out if you live in an",
        "evacuation zone, and plan your way out.",
      ],
    ],
  },
];
const PICTURE = { x0: -7.35, x1: -2.35 } as const;
const picture = (fill: string = HUE.ground): Element[] => [
  openSky([PICTURE.x0, SCENE.ground, PICTURE.x1, 2.1]),
  facets([box(PICTURE.x0, SCENE.foot, PICTURE.x1, SCENE.ground)], fill, {
    key: "ground",
  }),
];
const PICTURES: readonly (() => Element[])[] = [
  () => [
    ...picture(),
    ...houseAt(-6.35, SCENE.ground, 1.7),
    facets(
      [
        [
          [-5.15, -2.18],
          [-5.15, -1.85],
          [-4.95, -1.8],
          [-4.8, -1.5],
          [-4.15, -1.5],
          [-4.0, -1.8],
          [-3.8, -1.85],
          [-3.8, -2.18],
        ],
      ],
      HUE.cold,
      { key: "car" },
    ),
    dots(
      [
        [-4.85, -2.17, 0.13],
        [-4.1, -2.17, 0.13],
      ],
      INK,
      { key: "wheels" },
    ),
    facets([box(-2.98, SCENE.ground, -2.84, -1.35)], HUE.roof, {
      key: "trunk",
    }),
    dots([[-2.91, -1.0, 0.42]], "#6f9159", { key: "crown" }),
    word("goHere", "here", [-6.35, -0.72], 0.32, "center", INK),
    word("orHere", "or here", [-4.48, -1.3], 0.32, "center", INK),
    word("notHere", "not here", [-3.12, -0.4], 0.32, "center", INK),
  ],
  () => [
    ...picture(),
    facets([box(-6.6, SCENE.ground, -3.1, 1.0)], HUE.house, { key: "walls" }),
    facets(
      [
        [
          [-6.9, 1.0],
          [-2.8, 1.0],
          [-4.85, 2.05],
        ],
      ],
      HUE.roof,
      { key: "roof" },
    ),
    facets(
      [
        box(-6.35, -0.5, -5.05, 0.75),
        box(-4.65, -0.5, -3.35, 0.75),
        box(-6.35, SCENE.ground + 0.12, -5.65, -0.8),
        box(-4.05, SCENE.ground + 0.12, -3.35, -0.8),
      ],
      "#f1e7d2",
      { key: "otherRooms" },
    ),
    facets([box(-5.5, SCENE.ground + 0.12, -4.2, -0.8)], HUE.safe, {
      key: "insideRoom",
    }),
    word("goHere", "here", [-4.85, -1.6], 0.32, "center", INK),
  ],
  () => [
    ...picture(HUE.sea),
    facets(
      [
        [
          [-6.3, SCENE.foot],
          [-5.6, -1.75],
          [-4.4, -1.1],
          [-3.5, 0.1],
          [PICTURE.x1, 0.3],
          [PICTURE.x1, SCENE.foot],
        ],
      ],
      HUE.ground,
      { key: "hill" },
    ),
    group({ key: "houseOnHill" }, houseAt(-2.95, 0.2, 0.95)),
    ...arrows(
      [bent([-5.5, -1.15], [-4.75, -0.75], [-3.75, 0.65])],
      0.16,
      HUE.warm,
      "wayUp",
    ),
    word("upHere", "inland and up", [-7.1, 0.25], 0.32, "left", INK),
  ],
];
const safety = (step: number): Element[] => [
  ...TO_DO.flatMap(({ first, then }, k) =>
    shown(
      ["indoors", "insideRoomPlan", "leaveInTime"][k]!,
      only(step, k, LAST.safety),
      () => {
        let y = 1.55;
        return [
          facets([box(SCENE.x0, 2.78, SCENE.x1, 3.44)], HUE.urgent, {
            key: "bar",
          }),
          word("first", first, [-7.15, 3.0], 0.33, "left", HUE.onUrgent),
          ...PICTURES[k]!(),
          ...then.flatMap((said, i) => {
            const top = y;
            y -= 0.45 * said.length + 0.6;
            return [
              dots([[-1.75, top + 0.11, 0.13]], HUE.pale, { key: `dot${i}` }),
              ...said.map((line, l) =>
                word(
                  `do${i}Line${l}`,
                  line,
                  [-1.4, top - 0.45 * l],
                  0.36,
                  "left",
                ),
              ),
            ];
          }),
        ];
      },
    ),
  ),
  ...notes("safety", step, [
    "US National Weather Service and Ready.gov, 2026. Elsewhere, go by your own country's advice.",
    "US National Weather Service and Ready.gov, 2026. Elsewhere, go by your own country's advice.",
    "US National Weather Service and Ready.gov, 2026. Elsewhere, go by your own country's advice.",
  ]),
];

// ----- The whole ------------------------------------------------------------------------------------------

export interface StormBuild {
  readonly shows: StormView;
  readonly step: number;
  readonly outline?: string | undefined;
}
const VIEWS: Readonly<Record<StormView, (step: number) => Element[]>> = {
  rise,
  thunder,
  lightning,
  tornado,
  hurricane,
  forecast,
  climate,
  safety,
};
/** Under an outline, what is solid, and the fills inked inside it. */
const SOLID = [
  "sky",
  "ground",
  "backdrop",
  "risingAir",
  "warmthByHeight",
  "storm",
  "bumping",
  "charged",
  "turning",
  "ofTen",
  "cutThrough",
  "fromAbove",
  "categories",
  "surge",
  "map",
  "misses",
  "howSure",
  "indoors",
  "insideRoomPlan",
  "leaveInTime",
];
const INKED = [
  "sky",
  "ground",
  "sea",
  "warmSea",
  "land",
  "shore",
  "pushedSea",
  "mapSea",
  "coast",
  "stormSize",
  "hail",
  "crystals",
  "funnel",
  "walls",
  "roof",
  "car",
  "wheels",
  "trunk",
  "crown",
  "insideRoom",
  "otherRooms",
  "hill",
  "nowDot",
  ...CATEGORIES.map((c) => `category${c.n}`),
  ...[1, 2, 3].map((d) => `ahead${d}Dots`),
  ...KNOWN.map((k) => k.key),
  ...WITH_ONE.map((i) => `funnel${i}`),
];
export const drawStorms = (b: StormBuild): Element[] => [
  group(
    { key: "storms", trueColor: true, scaleWidth: true },
    lined(
      [...VIEWS[b.shows](b.step), ...written(b.shows, b.step)],
      b.outline,
      SOLID,
      INKED,
    ),
  ),
];
export const STORM_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.5, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function stormAnchors({ shows, step }: StormBuild): Record<string, Vec> {
  if (shows === "lightning" && step >= 2) {
    return { struck: FOOT };
  }
  if (shows === "hurricane" && step < 1.3) {
    return { calmMiddle: [0, 0.3] };
  }
  if (shows === "forecast" && step < 1.3) {
    return { inFiveDays: middleAt(120) };
  }
  return {};
}

const VIEW = (v: StormView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
/** When each part that comes and goes is drawn. */
const DRAWN: Readonly<Record<string, string>> = {
  risingAir: VIEW("rise", ", the default"),
  dampBubble: VIEW("rise", ", the default"),
  dryBubble: VIEW("rise", ", the default, at step 3"),
  newCloud: VIEW("rise", ", the default, from step 2"),
  warmthByHeight: VIEW("rise", ", the default"),
  stormCloud: VIEW("thunder", ', and "lightning" from step 1'),
  updraft: VIEW("thunder", " at steps 0 and 1"),
  sinkingAir: VIEW("thunder", " from step 1"),
  rain: VIEW("thunder", ' from step 1, and "hurricane" at step 4'),
  bumping: VIEW("lightning", " at step 0"),
  hail: VIEW("lightning", " at step 0"),
  crystals: VIEW("lightning", " at step 0"),
  highCharge: VIEW("lightning", " from step 1"),
  middleCharge: VIEW("lightning", " from step 1"),
  groundCharge: VIEW("lightning", " from step 1"),
  bolt: VIEW("lightning", " from step 2"),
  sound: VIEW("lightning", " at step 3"),
  winds: VIEW("tornado", " at step 0"),
  rollingAir: VIEW("tornado", " to step 1"),
  supercell: VIEW("tornado", " at steps 1 and 2"),
  funnel: VIEW("tornado", " at step 2"),
  ofTen: VIEW("tornado", " at step 3"),
  cutThrough: VIEW("hurricane", " at steps 0 and 1"),
  warmSea: VIEW("hurricane", " at step 0"),
  dampAirIn: VIEW("hurricane", " at step 0"),
  sinkingInEye: VIEW("hurricane", " at step 0"),
  fromAbove: VIEW("hurricane", " at step 2"),
  categories: VIEW("hurricane", " at step 3"),
  surge: VIEW("hurricane", " at step 4"),
  map: VIEW("forecast", " at steps 0 and 1"),
  mayGo: VIEW("forecast", " at steps 0 and 1"),
  stormSize: VIEW("forecast", " at step 1"),
  misses: VIEW("forecast", " at step 2"),
  howSure: VIEW("climate"),
  indoors: VIEW("safety", " at step 0"),
  insideRoomPlan: VIEW("safety", " at step 1"),
  leaveInTime: VIEW("safety", " at step 2"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "rise" why warm, damp air goes up and makes a storm cloud; "thunder" a thunderstorm's three stages; "lightning" how charge parts, lightning, and thunder; "tornado" a storm that turns, and how few make one; "hurricane" a cut through one, over land, from above, its category and its water; "forecast" the cone, and how far off forecasts were; "climate" what is known as it warms; "safety" what to do in each. */
  shows: z.enum(STORM_VIEWS).default("rise"),
  /** "rise": 0 warm air, 1 a cloud begins, 2 the storm cloud, 3 the same air dry. "thunder": 0 growing, 1 full grown, 2 dying. "lightning": 0 hail and crystals bump, 1 charge in layers, 2 lightning, 3 thunder and its distance. "tornado": 0 rolling air, 1 the storm turns, 2 a tornado, 3 two of ten. "hurricane": 0 cut through, 1 over land, 2 from above, 3 categories, 4 surge. "forecast": 0 the cone, 1 how wide the storm is, 2 past misses. "climate": 0. "safety": 0 thunder, 1 tornado, 2 hurricane. The first unless given. */
  step: z.number().default(0),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): StormBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" ${last === 0 ? "is only 0" : `goes from 0 to ${last}`}, and not ${p.step}`,
      "step",
    );
  }
  return {
    shows: p.shows,
    step: p.step,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Storms = component({
  describe:
    "Thunderstorms, lightning, tornadoes and hurricanes: why air rises, a storm's three stages, how charge parts, a hurricane cut through, the forecast cone, and what to do.",
  props,
  presets: "asset",
  render: (p: Props) => drawStorms(buildOf(p)),
  anchors: (p: Props) => stormAnchors(buildOf(p)),
  bounds: () => STORM_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawStorms(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
