/**
 * Light and color (notebooks/assets.md, "Light and color"): a wave, and
 * the whole spectrum to one scale; why the sky is blue and a sunset red;
 * the rainbow, out of one drop; bending; a mirror; a lens; color added
 * and taken away; and light as it arrives, one photon at a time.
 *
 * Every ray and every color is worked out in light-optics.ts, and none is
 * drawn by eye. Where light itself is shown it is shown in a dark room,
 * in both themes, as light can only be seen against the dark.
 */

import { lined, part } from "./cell-draw.ts";
import { dots, facets, soft } from "./cell-geom.ts";
import { component, random, z } from "./component.ts";
import { INK, box, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as O from "./light-optics.ts";
import * as S from "./light-scene.ts";
import {
  arrow,
  comes,
  fill,
  into,
  listed,
  pen,
  saidAt,
  titles,
} from "./plates.ts";
import { cut } from "./rocks-texture.ts";
import { drawnKeys } from "./unseen.ts";

export const LIGHT_VIEWS = [
  "spectrum",
  "sky",
  "rainbow",
  "bending",
  "mirror",
  "lens",
  "color",
  "photons",
] as const;
export type LightView = (typeof LIGHT_VIEWS)[number];
export const LAST: Readonly<Record<LightView, number>> = {
  spectrum: 2,
  sky: 4,
  rainbow: 5,
  bending: 3,
  mirror: 2,
  lens: 3,
  color: 2,
  photons: 2,
};
export interface LightBuild {
  readonly shows: LightView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  room: "#262b32",
  /** White light, and words in the dark. */
  white: "#f2f1ea",
  pale: "#aeb8c4",
  faint: "#5c6878",
  /** What only seems to be there. */
  seems: "#7f93aa",
  water: "#1f4a66",
  waterTop: "#5f9fc4",
  pane: "#31465a",
  paneRim: "#8fb0cc",
  rain: "#46525f",
  ground: "#3d4a3a",
  sand: "#c9a873",
  moonDust: "#a7a5a0",
  sea: "#1f5f86",
  paper: "#f3f1ec",
  wax: "#e9dfc8",
  flame: "#ffb02e",
  straw: "#e07f93",
  way: "#7fc9a4",
  skin: "#c98f6b",
  coat: "#5f7285",
  left: "#58a6e8",
  right: "#ee9a4d",
  violetBand: "#6a4fc4",
  blueBand: "#3f78d8",
  redBand: "#d6453a",
  plain: "#7b8490",
  black: "#05070b",
  behind: "#37414e",
  long: "#857a6e",
  short: "#6a7686",
} as const;
const BEHIND = { container: false } as const;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];
/** Words that leave are gone before others come in their place. */
export const gone = (g: number): number => clamp(1 - g * 2.2);
export const here = (g: number): number => clamp(g * 2.2 - 1.2);
/** A picture that leaves does so as the next one comes, so that there is always something to see. */
export const leaves = (g: number): number => clamp(1.55 - g * 2);
export const comesIn = (g: number): number => clamp(g * 2 - 0.45);
/** How plain a picture and its words are, which don't share a moment with the next picture's. */
export interface Shown {
  readonly pic: number;
  readonly words: number;
}
/** A picture of the steps from one to another, and the words in it. */
export const during = (t: number, from: number, to = from): Shown => {
  const [a, b] = [from === 0 ? 1 : comes(t, from), comes(t, to + 1)];
  return {
    pic: (from === 0 ? 1 : comesIn(a)) * leaves(b),
    words: (from === 0 ? 1 : here(a)) * gone(b),
  };
};
const dimmed = (els: readonly Element[], { pic, words }: Shown): Element[] =>
  els.flatMap((e): Element[] => {
    if (e.kind === "group") {
      return [{ ...e, children: dimmed(e.children, { pic, words }) }];
    }
    const k = e.kind === "text" ? words : pic;
    return k < 0.004 ? [] : [{ ...e, opacity: (e.opacity ?? 1) * k }];
  });
/** A part whose shapes and words come and go each in their own time. */
export const moving = (
  key: string,
  els: readonly Element[],
  shown: Shown,
): Element[] =>
  Math.max(shown.pic, shown.words) < 0.004 ? [] : part(key, dimmed(els, shown));
const room = (b: Box, hue: string = HUE.room, key = "room"): Element =>
  fill(key, [box(...b)], hue);
const darkRoom = (b: Box): Element[] => part("darkRoom", [room(b)]);
/** Words in the dark. */
const say = (
  key: string,
  text: string,
  at: Vec,
  side: "left" | "center" | "right" = "left",
  hue: string = HUE.white,
): Element => word(key, text, at, 0.25, side, hue);
export const along = (p: Vec, d: Vec, k: number): Vec => [
  p[0] + d[0] * k,
  p[1] + d[1] * k,
];
const DEG = Math.PI / 180;
export const toward = (degrees: number): Vec => [
  libm.cos(degrees * DEG),
  libm.sin(degrees * DEG),
];
/** A line that only seems to be there, in dashes. */
const dashes = (a: Vec, b: Vec, each = 0.13): Vec[][] => {
  const n = Math.max(
    1,
    Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / each / 2),
  );
  const at = (u: number): Vec => [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  return Array.from({ length: n }, (_, i) => [at(i / n), at((i + 0.5) / n)]);
};
export const arc = (c: Vec, r: number, a: number, b: number, n = 40): Vec[] =>
  Array.from({ length: n + 1 }, (_, i) =>
    along(c, toward(lerp(a, b, i / n)), r),
  );
/** Wavelengths for a strip of color, each the middle of its piece. */
const pieces = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n }, (_, i) => lerp(from, to, (i + 0.5) / n));
/** Three things said side by side under a picture. */
const COLUMN = [-7.45, -2.4, 2.65] as const;
const WIDE = 4.7;
export type Said = readonly [
  key: string,
  heading: string,
  says: readonly string[],
  hue: string,
];
export const row = (
  y: number,
  all: readonly Said[],
  plain: number,
): Element[] =>
  all.flatMap(([key, heading, says, hue], i) =>
    listed(key, heading, says, [COLUMN[i]!, y], WIDE, hue, plain),
  );
/** A candle, standing at `at`, its flame's tip `high` above; upside down when that is below 0. */
const candle = (
  key: string,
  [x, y]: Vec,
  high: number,
  plain = 1,
): Element[] => {
  const w = Math.abs(high) * 0.11;
  const up = (u: number): number => y + high * u;
  const flame: Vec[] = Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * 2 * Math.PI;
    const t = (1 - libm.cos(a)) / 2;
    return [x + 0.95 * w * libm.sin(a) * (1 - 0.62 * t), up(0.66 + 0.34 * t)];
  });
  return part(
    key,
    [
      fill(
        "waxBody",
        [
          [
            [x - w, y],
            [x + w, y],
            [x + w, up(0.6)],
            [x - w, up(0.6)],
          ],
        ],
        HUE.wax,
      ),
      fill(
        "wick",
        [
          [
            [x - 0.15 * w, up(0.6)],
            [x + 0.15 * w, up(0.6)],
            [x + 0.15 * w, up(0.7)],
            [x - 0.15 * w, up(0.7)],
          ],
        ],
        HUE.faint,
      ),
      soft([flame], HUE.flame, { key: "flameShape", ...BEHIND }),
    ],
    plain,
  );
};
/** An eye from the side, looking along `d`. */
const eye = (
  key: string,
  at: Vec,
  d: Vec,
  hue: string = HUE.white,
): Element[] => {
  const n: Vec = [-d[1], d[0]];
  const on = (u: number, v: number): Vec => along(along(at, d, u), n, v);
  return part(key, [
    dots([[...at, 0.2]], hue, { key: "eyeball", ...BEHIND }),
    dots([[...on(0.12, 0), 0.09]], HUE.room, { key: "pupil", ...BEHIND }),
  ]);
};

// ----- A wave, and the whole spectrum -----------------------------------------------------------------------------

/** From a picometer up, a doubling of the wavelength to a step, in all of these. */
export const DOUBLINGS = 50;
/** Where a wavelength in meters is, in doublings from a picometer. */
export const doublingOf = (meters: number): number => libm.log2(meters / 1e-12);
/** Where each kind ends, in meters, by NASA's table. */
export const KINDS = [
  { key: "gamma", name: "Gamma rays", to: 1e-11, hue: "#5b4a78" },
  { key: "xrays", name: "X-rays", to: 1e-8, hue: "#6f6196" },
  { key: "ultraviolet", name: "Ultraviolet", to: 4e-7, hue: "#8a7fb5" },
  { key: "visible", name: "", to: 7e-7, hue: HUE.white },
  { key: "infrared", name: "Infrared", to: 1e-3, hue: "#9c6f6a" },
  { key: "microwave", name: "Microwaves", to: 1e-1, hue: "#7d625d" },
  {
    key: "radio",
    name: "Radio waves",
    to: 1e-12 * 1125899906842624,
    hue: "#5f5150",
  },
] as const;
/** The colors by name, and the wavelength each is written at. */
const NAMES = [
  ["violet", 415],
  ["blue", 463],
  ["green", 530],
  ["yellow", 573],
  ["orange", 603],
  ["red", 655],
] as const;
const VISIBLE = [400, 700] as const;
export const SPECTRUM_SAID = [
  "Light is a wave, and its wavelength is its color. Both waves here are drawn to one scale.",
  "We see a thin slice of it. In each of the 50 squares here the wavelength doubles.",
  "Opened up, the slice has every color of the rainbow, always in the same order.",
] as const;
/** How long a nanometer is drawn, for the two waves. */
export const PER_NM = 0.0026;
/** How far the bar of every kind of light has gone up, to make room for the part we see. */
const liftAt = (step: number): number => clamp((into(step, 2) - 0.2) / 0.3);
function spectrum({ step: t }: LightBuild): Element[] {
  const waves = gone(comes(t, 1));
  const strip = here(comes(t, 1));
  const bar = comesIn(comes(t, 1));
  const open = into(t, 2);
  const wave = (
    key: string,
    nm: number,
    y: number,
    says: string,
  ): Element[] => {
    const long = nm * PER_NM;
    const from = -7.1;
    const line = Array.from({ length: 401 }, (_, i): Vec => {
      const x = from + (i / 400) * 10.3;
      return [x, y + 0.55 * libm.sin((2 * Math.PI * (x - from)) / long)];
    });
    const crest = from + long * 1.25;
    return moving(
      key,
      [
        pen([line], O.colorAt(nm), 0.07, "waveLine"),
        pen(
          [
            [
              [crest, y + 0.76],
              [crest + long, y + 0.76],
            ],
            [
              [crest, y + 0.68],
              [crest, y + 0.84],
            ],
            [
              [crest + long, y + 0.68],
              [crest + long, y + 0.84],
            ],
          ],
          HUE.white,
          0.03,
          "oneWave",
        ),
        say("waveSays", says, [3.55, y - 0.08]),
      ],
      during(t, 0),
    );
  };
  const wide = 14.9 / DOUBLINGS;
  const x = (meters: number): number => -7.45 + doublingOf(meters) * wide;
  // First the bar goes up, then the slice comes down out of it, and then it opens.
  const left = clamp(1 - open * 5);
  const lift = liftAt(t);
  const drop = clamp((open - 0.42) / 0.33);
  const spread = clamp((open - 0.65) / 0.35);
  const [y0, y1] = [lerp(0.6, 1.95, lift), lerp(1.75, 2.4, lift)];
  const edges = [1e-12, ...KINDS.map((k) => k.to)];
  const [a, b] = [x(4e-7), x(7e-7)];
  const slice = pieces(...VISIBLE, 90);
  const opened = (u: number): number =>
    lerp(lerp(a, b, u), lerp(-7.1, 7.1, u), spread);
  const S = [lerp(y0, 0.05, drop), lerp(y1, 1.3, drop)] as const;
  return [
    ...darkRoom([-7.45, -1.35, 7.45, 2.9]),
    ...wave("redWave", 700, 1.75, "red: 700 nanometers"),
    ...wave("violetWave", 400, -0.4, "violet: 400 nanometers"),
    ...row(
      -1.95,
      [
        [
          "waveLength",
          "How long?",
          [
            "From one crest to the next. A",
            "nanometer is a billionth of a meter:",
            "1,400 red waves fit in a millimeter.",
          ],
          HUE.plain,
        ],
        [
          "howFast",
          "How fast?",
          [
            "In empty space all light goes 299,792",
            "kilometers each second, whatever its",
            "color. Nothing goes faster.",
          ],
          HUE.plain,
        ],
        [
          "whatWaves",
          "What waves?",
          [
            "Nothing moves up or down. What grows",
            "and shrinks is electric and magnetic,",
            "so light can cross empty space.",
          ],
          HUE.plain,
        ],
      ],
      waves,
    ),
    ...part(
      "wholeSpectrum",
      [
        facets(
          KINDS.flatMap((k, i) =>
            k.key === "visible" ? [] : [box(x(edges[i]!), y0, x(k.to), y1)],
          ).slice(0, 3),
          HUE.short,
          { key: "shorterKinds", ...BEHIND },
        ),
        facets(
          KINDS.slice(4).map((k, i) => box(x(edges[i + 4]!), y0, x(k.to), y1)),
          HUE.long,
          { key: "longerKinds", ...BEHIND },
        ),
        pen(
          Array.from({ length: DOUBLINGS - 1 }, (_, i): Vec[] => [
            [-7.45 + (i + 1) * wide, y0],
            [-7.45 + (i + 1) * wide, y1],
          ]),
          HUE.room,
          0.03,
          "doublings",
        ),
        pen(
          [1e-11, 1e-8, 1e-3, 1e-1].map((m): Vec[] => [
            [x(m), y0 - 0.06],
            [x(m), y1 + 0.06],
          ]),
          HUE.white,
          0.04,
          "kindLimits",
        ),
      ],
      bar,
    ),
    ...part(
      "kindNames",
      [
        ...KINDS.flatMap((k, i) =>
          k.name === ""
            ? []
            : [
                say(
                  `${k.key}Name`,
                  k.name,
                  k.key === "gamma"
                    ? [-7.35, 2.2]
                    : [
                        (x(edges[i]!) + x(k.to)) / 2 +
                          (k.key === "xrays" ? 0.25 : 0),
                        2.2,
                      ],
                  k.key === "gamma" ? "left" : "center",
                ),
              ],
        ),
        ...(
          [
            ["tenTrillionths", "10 trillionths of a meter", 1e-11, "left"],
            ["tenBillionths", "10 billionths", 1e-8, "center"],
            ["oneMillimeter", "1 millimeter", 1e-3, "center"],
            ["tenCentimeters", "10 centimeters", 1e-1, "center"],
            ["oneKilometer", "1 kilometer", 1e3, "right"],
          ] as const
        ).map(([key, text, m, side]) =>
          say(
            key,
            text,
            [side === "left" ? -7.35 : x(m), 0.25],
            side,
            HUE.pale,
          ),
        ),
      ],
      strip * left,
    ),
    ...part(
      "asLongAs",
      [
        say("longSays", "as long as", [-7.35, -0.72], "left", HUE.pale),
        ...(
          [
            ["atomWide", "a gold atom", 3.3e-10],
            ["hairWide", "a hair's width", 9e-5],
            ["personTall", "a person", 1.7],
          ] as const
        ).flatMap(([key, text, m]) => [
          pen(
            [
              [
                [x(m), -0.1],
                [x(m), -0.45],
              ],
            ],
            HUE.pale,
            0.03,
            `${key}Mark`,
          ),
          say(key, text, [x(m), -0.72], "center"),
        ]),
      ],
      strip * left,
    ),
    ...part(
      "visibleSlice",
      [
        ...slice.map((nm, i) =>
          fill(
            `hue${i}`,
            [box(opened(i / 90), S[0], opened((i + 1) / 90) + 0.012, S[1])],
            O.colorAt(nm),
          ),
        ),
        pen(
          S[1] > y0
            ? [
                [
                  [a, y0 - 0.06],
                  [a, y1 + 0.06],
                ],
                [
                  [b, y0 - 0.06],
                  [b, y1 + 0.06],
                ],
              ]
            : [
                [
                  [a, y0],
                  [opened(0), S[1]],
                ],
                [
                  [b, y0],
                  [opened(1), S[1]],
                ],
              ],
          HUE.white,
          0.025,
          "sliceSides",
        ),
      ],
      bar,
    ),
    ...part(
      "colorNames",
      [
        ...NAMES.map(([name, nm]) =>
          say(
            `${name}Name`,
            name,
            [lerp(-7.1, 7.1, (nm - 400) / 300), -0.3],
            "center",
          ),
        ),
        ...[400, 500, 600, 700].map((nm) =>
          say(
            `at${nm}`,
            nm === 700 ? "700 nanometers" : String(nm),
            [lerp(-7.1, 7.1, (nm - 400) / 300), -0.72],
            nm === 400 ? "left" : nm === 700 ? "right" : "center",
            HUE.pale,
          ),
        ),
        say("shorterSays", "← gamma rays", [-7.35, 2.66], "left", HUE.pale),
        say("longerSays", "radio waves →", [7.35, 2.66], "right", HUE.pale),
      ],
      here(open),
    ),
    ...row(
      -1.95,
      [
        [
          "shorterKindsSay",
          "Shorter than we see",
          [
            "Ultraviolet burns skin. X-rays pass",
            "through the body, and show its bones.",
            "Gamma rays come from inside atoms.",
          ],
          HUE.short,
        ],
        [
          "weSee",
          "What we see",
          [
            "From about 400 to 700 nanometers: not",
            "even one doubling. Some people see a",
            "little further, at either end.",
          ],
          HUE.plain,
        ],
        [
          "longerKindsSay",
          "Longer than we see",
          [
            "Infrared we feel as warmth. Microwaves",
            "heat food and carry calls. Radio waves",
            "carry voices, and go on far past here.",
          ],
          HUE.long,
        ],
      ],
      strip * gone(comes(t, 2)),
    ),
    ...row(
      -1.95,
      [
        [
          "noBorders",
          "No borders",
          [
            "One color runs into the next. Where",
            "blue ends and green begins is up to the",
            "eye, and to the words a language has.",
          ],
          HUE.plain,
        ],
        [
          "darkEnds",
          "Dark at both ends",
          [
            "The light doesn't stop there. The eye",
            "responds to it less and less, until it",
            "sees nothing at all.",
          ],
          HUE.plain,
        ],
        [
          "onlyNear",
          "Only nearly these",
          [
            "A screen mixes three lights, and most",
            "pure colors are out of its reach. Real",
            "ones are stronger than any drawn here.",
          ],
          HUE.plain,
        ],
      ],
      here(comes(t, 2)),
    ),
    ...titles("What light is", SPECTRUM_SAID[saidAt(t)]!),
  ];
}

// ----- Why the sky is blue ----------------------------------------------------------------------------------------

/** The blue that Smith found to look like the sky, with white in it, in nanometers. */
export const SKY_BLUE = 474;
/** How much of that blue, and how much of an even white, do to the cones what the sky does. */
export const skyMatch = (() => {
  const even = O.conesOf(() => 1);
  const sky = O.conesOf(O.turned);
  const blue = O.conesAt(SKY_BLUE);
  const d = blue[0] * even[2] - even[0] * blue[2];
  return {
    blue: (sky[0] * even[2] - even[0] * sky[2]) / d,
    white: (blue[0] * sky[2] - sky[0] * blue[2]) / d,
    sky,
  };
})();
/** What that mix does to the cones. */
export const matched = (): O.Cones => {
  const even = O.conesOf(() => 1);
  const blue = O.conesAt(SKY_BLUE);
  return [0, 1, 2].map(
    (i) => skyMatch.blue * blue[i]! + skyMatch.white * even[i]!,
  ) as unknown as O.Cones;
};
const CHART = { x: -7.1, y: -0.45, wide: 6.3, high: 2.95, tall: 4 } as const;
const COLUMNS = pieces(400, 700, 30);
const MOST = Math.max(...COLUMNS.map(O.sunlight));
/** How tall a light's column is drawn, where the Sun's brightest is 1. */
export const columnOf = (light: O.Light, nm: number): number =>
  light(nm) / MOST;
/** What the chart shows at each step: the Sun's light, what air turns aside, and what is left at sunset. */
/** How much air, and how much of the ozone layer, the light of a setting Sun comes through. */
export const SUNSET_AIR = O.airAt(0);
export const SUNSET_OZONE = O.SUNSET[1];
export function skyColumns(step: number): number[] {
  const at = (n: number, nm: number): number =>
    n === 0
      ? columnOf(O.sunlight, nm)
      : CHART.tall *
        columnOf(n < 3 ? O.turned : O.passed(SUNSET_AIR, SUNSET_OZONE), nm);
  const n = Math.min(saidAt(step), 3);
  const g = n === 0 ? 1 : into(Math.min(step, 3), n);
  return COLUMNS.map((nm) => lerp(at(Math.max(n - 1, 0), nm), at(n, nm), g));
}
export const SKY_SAID = [
  "Sunlight holds every color, and together they look white. Without air, the sky would be black.",
  "Air turns some sunlight aside, and far more of the blue than of the red. That light is the sky.",
  "Violet is turned aside even more. But the eye adds everything up, and the sum is a pale blue.",
  "At sunset the light comes through 38 times as much air. The blue has been turned aside on the way.",
  "The sky doesn't get its blue from the sea. It is blue over deserts too, and black on the Moon.",
] as const;
/** A picture in the dark room, with a rim of the room around it: a black sky would be lost on a dark page. */
const SCENE: Box = [0.15, -1.02, 7.37, 2.82];
const skyBlue = O.colorOf(O.turned);
/** Where the ground meets the sky in the pictures beside the chart. */
const HORIZON = -0.42;
/** A picture's sky, from its ground line up. */
const over = ([x0, , x1, y1]: Box): Box => [x0, HORIZON, x1, y1];
function sky({ step: t }: LightBuild): Element[] {
  const chart = gone(comes(t, 4));
  const columns = skyColumns(t);
  const each = CHART.wide / COLUMNS.length;
  const x = (i: number): number => CHART.x + i * each;
  const [sunX, sunY]: Vec = [1.9, 2.0];
  const day = comes(t, 1);
  const seen = skyMatch.sky;
  const same = matched();
  const coneHues = [O.colorAt(620), O.colorAt(535), O.colorAt(450)] as const;
  const top = Math.max(...seen);
  const bars = (x0: number, c: O.Cones): Vec[][] =>
    c.map((v, i) =>
      box(x0 + i * 0.62, -0.05, x0 + i * 0.62 + 0.44, -0.05 + (1.75 * v) / top),
    );
  const below = (
    key: string,
    n: number,
    all: readonly Said[],
    until = n + 1,
  ): Element[] =>
    part(
      key,
      row(-1.75, all, 1),
      (n === 0 ? 1 : here(comes(t, n))) * gone(comes(t, until)),
    );
  const places: readonly (readonly [
    key: string,
    heading: string,
    says: readonly string[],
    sun: string,
    land: (at: Box, sunX: number) => Element[],
  ])[] = [
    [
      "desert",
      "Far from any sea",
      [
        "The sky over a desert is as blue. It is",
        "the air itself that sends the blue.",
      ],
      "#fffdf4",
      (at) => S.dunes(at, HORIZON),
    ],
    [
      "moonSky",
      "On the Moon",
      [
        "There is no air to turn sunlight aside.",
        "The sky is black by day, beside a",
        "blazing Sun.",
      ],
      "#ffffff",
      (at) => S.moonGround(at, HORIZON),
    ],
    [
      "seaToo",
      "And the sea's own blue",
      [
        "Water takes in red light and leaves the",
        "blue. The sea also mirrors the sky, and",
        "so it is gray under clouds.",
      ],
      "#fffdf4",
      (at, sun) => S.openSea(at, HORIZON, sun),
    ],
  ];
  return [
    ...darkRoom([-7.45, -1.1, 7.45, 2.9]),
    ...part(
      "lightChart",
      [
        ...part(
          "ofTheSun",
          [
            facets(
              COLUMNS.map((nm, i) =>
                box(
                  x(i),
                  CHART.y,
                  x(i + 1) - 0.03,
                  CHART.y + CHART.high * columnOf(O.sunlight, nm),
                ),
              ),
              "#414c5a",
              { key: "sunColumns", ...BEHIND },
            ),
          ],
          comes(t, 1),
        ),
        ...part(
          "ofThisLight",
          COLUMNS.map((nm, i) =>
            fill(
              `column${i}`,
              [
                box(
                  x(i),
                  CHART.y,
                  x(i + 1) - 0.03,
                  CHART.y + CHART.high * columns[i]!,
                ),
              ],
              O.colorAt(nm),
            ),
          ),
        ),
        ...[400, 500, 600].map((nm) =>
          say(
            `at${nm}`,
            String(nm),
            [CHART.x + ((nm - 400) / 300) * CHART.wide, -0.83],
            "center",
            HUE.pale,
          ),
        ),
        say("at700", "700 nanometers", [-0.3, -0.83], "right", HUE.pale),
      ],
      chart,
    ),
    ...part(
      "sayChart",
      [say("sunSays", "sunlight, as measured above the air", [-7.1, 2.62])],
      gone(comes(t, 1)),
    ),
    ...part(
      "sayTurned",
      [
        say(
          "turnedSays",
          "what air turns aside, drawn 4 times as tall",
          [-7.1, 2.62],
          "left",
          HUE.white,
        ),
      ],
      here(comes(t, 1)) * gone(comes(t, 3)),
    ),
    ...part(
      "saySunset",
      [
        say(
          "leftSays",
          "what is left at sunset, drawn 4 times as tall",
          [-7.1, 2.62],
          "left",
          HUE.white,
        ),
      ],
      here(comes(t, 3)) * chart,
    ),
    ...moving(
      "theSky",
      [
        fill("airless", [box(...over(SCENE))], HUE.black),
        ...(day > 0
          ? part("blueSky", [
              {
                ...S.clearSky("airAbove", over(SCENE), S.dayShades()),
                opacity: day,
              },
            ])
          : []),
        ...S.sunIn(
          "theSun",
          over(SCENE),
          [sunX, sunY],
          0.26,
          "#fffdf4",
          "#fffbe8",
          1.5 * day,
        ),
        ...S.country(SCENE, HORIZON),
      ],
      during(t, 0, 1),
    ),
    ...moving(
      "eyesSum",
      [
        facets([bars(1.15, seen)[0]!, bars(4.85, same)[0]!], coneHues[0], {
          key: "longCones",
          ...BEHIND,
        }),
        facets([bars(1.15, seen)[1]!, bars(4.85, same)[1]!], coneHues[1], {
          key: "middleCones",
          ...BEHIND,
        }),
        facets([bars(1.15, seen)[2]!, bars(4.85, same)[2]!], coneHues[2], {
          key: "shortCones",
          ...BEHIND,
        }),
        fill("skyPatch", [box(1.15, 2.1, 2.83, 2.5)], skyBlue),
        fill("bluePatch", [box(4.85, 2.1, 5.55, 2.5)], O.colorAt(SKY_BLUE)),
        fill("whitePatch", [box(5.83, 2.1, 6.53, 2.5)], HUE.white),
        say("plusSays", "+", [5.69, 2.3], "center"),
        say("skySays", "the sky's light", [1.99, -0.42], "center"),
        say("mixSays", "pure blue and white", [5.69, -0.42], "center"),
        say(
          "conesSay",
          "how strongly each of the eye's three cones answers",
          [3.8, -0.83],
          "center",
          HUE.pale,
        ),
      ],
      during(t, 2),
    ),
    ...moving(
      "redSunset",
      [
        S.clearSky("duskSky", over(SCENE), S.duskShades()),
        ...S.sunIn(
          "lowSun",
          over(SCENE),
          [3.5, HORIZON + 0.2],
          0.26,
          O.colorOf(O.passed(SUNSET_AIR, SUNSET_OZONE)),
          "#ffb057",
          2.2,
        ),
        ...S.duskLand(SCENE, HORIZON),
      ],
      during(t, 3),
    ),
    ...below("sunlightSays", 0, [
      [
        "allColors",
        "White is all of them",
        [
          "Each column is the light of one color.",
          "The Sun sends a little less violet than",
          "blue, and plenty of green and red.",
        ],
        HUE.plain,
      ],
      [
        "noAir",
        "No air, no light from above",
        [
          "Light goes straight on until something",
          "is in its way. Look past the Sun, and",
          "nothing would send you any.",
        ],
        HUE.plain,
      ],
      [
        "airToo",
        "But there is air",
        [
          "Its molecules are far smaller than a",
          "wave of light. Each one turns a little",
          "of it aside, every way.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("turnedSay", 1, [
      [
        "fourTimes",
        "Blue 4½ times red",
        [
          "Of blue light of 450 nm, air turns 4½",
          "times as much aside as of red, 650 nm.",
          "At half the wavelength: 16 times.",
        ],
        HUE.blueBand,
      ],
      [
        "fromAbove",
        "So the whole sky shines",
        [
          "Wherever you look, air is sending you",
          "sunlight that was going elsewhere, and",
          "most of it from the blue side.",
        ],
        HUE.blueBand,
      ],
      [
        "workedOut",
        "The color is worked out",
        [
          "High up the sky is as the columns give.",
          "Low down there is so much air that all",
          "colors are turned, and it is pale.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("whyNotViolet", 2, [
      [
        "lessViolet",
        "Why not violet?",
        [
          "The Sun sends less violet, and the eye",
          "answers to it weakly. And it never",
          "comes alone: green and red come too.",
        ],
        HUE.violetBand,
      ],
      [
        "threeCones",
        "The eye has three sums",
        [
          "It has three kinds of cones, and can",
          "only tell how strongly each answers.",
          "All that it knows of a color is that.",
        ],
        HUE.plain,
      ],
      [
        "sameSums",
        "The same as pale blue",
        [
          "A pure blue of 474 nm with white in it",
          "moves all three just as the sky does.",
          "So the two look the same.",
        ],
        HUE.blueBand,
      ],
    ]),
    ...below("sunsetSay", 3, [
      [
        "longWay",
        "A longer way",
        [
          "Overhead, light takes the shortest way",
          "through the air. From the horizon, it",
          "comes through 38 times as much.",
        ],
        HUE.redBand,
      ],
      [
        "blueGone",
        "What is left is red",
        [
          "About a quarter of the deep red still",
          "gets through, and one part in 4,400 of",
          "the blue at 450 nm.",
        ],
        HUE.redBand,
      ],
      [
        "cleanAir",
        "No dust needed",
        [
          "These colors are worked out for clean",
          "air, with its ozone high up. Haze from a",
          "great eruption can add a purple glow.",
        ],
        HUE.plain,
      ],
    ]),
    ...part(
      "notTheSea",
      places.flatMap(([key, heading, says, sun, land], i) => {
        const x0 = COLUMN[i]!;
        const b: Box = [x0 + 0.08, -1.02, x0 + WIDE - 0.02, 2.82];
        const at: Vec = [x0 + 1.0, 2.1];
        const airless = key === "moonSky";
        return [
          ...moving(
            key,
            [
              airless
                ? fill("skyAbove", [box(...over(b))], HUE.black)
                : S.clearSky("skyAbove", over(b), S.dayShades()),
              ...S.sunIn(
                "sunThere",
                over(b),
                at,
                0.22,
                sun,
                "#fffbe8",
                airless ? 0 : 1.2,
              ),
              ...land(b, at[0]),
            ],
            during(t, 4),
          ),
          ...listed(
            `${key}Says`,
            heading,
            says,
            [x0, -1.75],
            WIDE,
            HUE.plain,
            here(comes(t, 4)),
          ),
        ];
      }),
    ),
    ...titles("Why the sky is blue, and a sunset red", SKY_SAID[saidAt(t)]!),
  ];
}

// ----- The rainbow ------------------------------------------------------------------------------------------------

/** Colors of a bow, by wavelength. */
const BOW = pieces(405, 680, 16);
const [RED, VIOLET] = [650, 410] as const;
/** The rays through one drop that are drawn in "rainbow", step 1, by how high they meet it. */
export const MEETS = Array.from({ length: 22 }, (_, i) => 0.04 + i * 0.0455);
export const RAINBOW_SAID = [
  "With the Sun behind you and rain ahead, each drop sends a little sunlight back, color by color.",
  "A ray of sunlight in a drop of rain bends going in, bounces off the back, and bends going out.",
  "Rays meet the drop all over, and come back at every angle up to 42°. There they crowd together.",
  "Each color crowds at an angle of its own: red at 42°, violet at 41°. So each drop sends you one color.",
  "So a rainbow is no thing in a place. Each person has one of their own, from drops of their own.",
  "Light that bounces twice makes a second bow, outside the first, with its colors turned over.",
] as const;
const RAIN_ROOM: Box = [-7.45, -1.35, 7.45, 2.9];
/** A drop, and a ray through it, where the drop's middle is `c` and its radius `r`. */
function rayIn(
  nm: number,
  high: number,
  bounces: 1 | 2,
  c: Vec,
  r: number,
  far: number,
): { way: Vec[]; out: Vec; end: Vec } {
  const ray = O.throughDrop(high, nm, bounces);
  const way = ray.at.map((p): Vec => [c[0] + p[0] * r, c[1] + p[1] * r]);
  const last = way[way.length - 1]!;
  return { way, out: ray.out, end: along(last, ray.out, far) };
}
const ONE_DROP = { at: [3.3, 1.35], r: 1.3 } as const;
/** How far a ray goes before it leaves the room through its floor. */
const toFloor = (p: Vec, d: Vec, floor: number, left: number): number =>
  Math.min(
    d[1] < 0 ? (floor - p[1]) / d[1] : Infinity,
    d[0] < 0 ? (left - p[0]) / d[0] : Infinity,
  );
/** Which drops of the rain in "rainbow", step 2, and from how far, by where they are seen from the eye. */
export const LOOK = { eye: [-6.3, -1.0], rain: [-4.0, 6.9] } as const;
/** The whole scene, with the Sun 24 degrees up behind you. */
const GROUND = -0.72;
const WIDE_BOW: S.BowView = {
  box: RAIN_ROOM,
  ground: GROUND,
  middle: [0, GROUND - 24 * 0.105],
  degree: 0.105,
};
/** The same, with room beside it. */
const LESS_BOW: S.BowView = {
  box: [-7.45, -1.35, 1.75, 2.9],
  ground: GROUND,
  middle: [-2.85, GROUND - 24 * 0.078],
  degree: 0.078,
};
export const BOW_VIEWS = { wide: WIDE_BOW, less: LESS_BOW } as const;
function rainbow({ step: t }: LightBuild): Element[] {
  const [c, r] = [ONE_DROP.at as Vec, ONE_DROP.r];
  const wayOut = (nm: number, high: number): Vec[] => {
    const { way, out } = rayIn(nm, high, 1, c, r, 0);
    const last = way[way.length - 1]!;
    return [last, along(last, out, toFloor(last, out, -1.35, -7.45))];
  };
  const high = O.crowdAt(RED, 1);
  const sunIn = (h: number): Vec[] => [
    [-7.45, c[1] + h * r],
    [c[0] - r * Math.sqrt(1 - h * h), c[1] + h * r],
  ];
  const E = LOOK.eye as Vec;
  const seen = (d: Vec): number => libm.atan2(d[1] - E[1], d[0] - E[0]) / DEG;
  const next = random(9);
  const drops = Array.from({ length: 520 }, (): Vec => [
    lerp(LOOK.rain[0], LOOK.rain[1], next()),
    lerp(-0.45, 2.7, next()),
  ]);
  const bows = BOW.map((nm) => O.bowAt(nm, 1));
  // And some where the bow is, for every color of it.
  for (let i = 0; i < 2 * BOW.length; i++) {
    drops.push(
      along(E, toward(bows[(i * 7) % BOW.length]!), lerp(3.1, 5.4, next())),
    );
  }
  /** The color a drop sends the eye, when it sends one. */
  const sends = (d: Vec): string | undefined => {
    const a = seen(d);
    const i = bows.findIndex(
      (b, k) =>
        Math.abs(a - b) <
        Math.abs((bows[k + 1] ?? b) - (bows[k - 1] ?? b)) / 2 + 0.03,
    );
    return i < 0 ? undefined : O.colorAt(BOW[i]!);
  };
  const line = (from: Vec, degrees: number, far: number): Vec[] => [
    from,
    along(from, toward(degrees), far),
  ];
  const below = (key: string, n: number, all: readonly Said[]): Element[] =>
    part(
      key,
      row(-1.95, all, 1),
      (n === 0 ? 1 : here(comes(t, n))) *
        (n === LAST.rainbow ? 1 : gone(comes(t, n + 1))),
    );
  // One drop, out of the sky and back into the rain.
  const [near, far] = [
    clamp(into(t, 1) / 0.6),
    clamp((into(t, 3) - 0.35) / 0.65),
  ];
  const spots = [
    along(WIDE_BOW.middle, toward(58), 41.8 * WIDE_BOW.degree),
    along(E, toward(O.bowAt(550, 1)), 4.3),
  ] as const;
  const mid = (a: Vec, b: Vec, u: number): Vec => [
    lerp(a[0], b[0], u),
    lerp(a[1], b[1], u),
  ];
  const dropNow: Vec = mid(mid(spots[0], c, near), spots[1], far);
  const dropWide = lerp(lerp(0.03, r, near), 0.055, far);
  const fromAbove = (key: string, x: number): Element[] => {
    const at: Vec = [x, -0.75];
    const farRain = 3.1;
    const reach = (a: number): Vec => [
      x + farRain * libm.tan(a * DEG),
      at[1] + farRain,
    ];
    return part(key, [
      ...BOW.flatMap((nm, i) =>
        [-1, 1].map((side) =>
          pen(
            [[at, [x + side * (reach(bows[i]!)[0] - x), reach(0)[1]]]],
            O.colorAt(nm),
            0.022,
            `look${i}${side < 0 ? "a" : "b"}`,
          ),
        ),
      ),
      soft(
        [
          arc(at, 0.3, 0, 360, 24)
            .slice(0, -1)
            .map(([u, v]): Vec => [u, lerp(at[1], v, 0.5)]),
        ],
        HUE.coat,
        { key: "shoulders", ...BEHIND },
      ),
      dots([[...at, 0.16]], HUE.skin, { key: "headAbove", ...BEHIND }),
    ]);
  };
  const D2: Vec = [4.95, 1.05];
  const double = rayIn(RED, -O.crowdAt(RED, 2), 2, D2, 1.15, 0);
  const doubleV = rayIn(VIOLET, -O.crowdAt(VIOLET, 2), 2, D2, 1.15, 0);
  const outOf = (q: typeof double): Vec[] => {
    const last = q.way[q.way.length - 1]!;
    return [last, along(last, q.out, toFloor(last, q.out, -1.35, 1.95))];
  };
  const under = (v: S.BowView, angle: number): number =>
    v.middle[1] + angle * v.degree;
  /** Both bows over their land, and the words on them. */
  const landscape = (
    view: S.BowView,
    words: readonly (readonly [key: string, says: string, angle: number])[],
    shown: Shown,
  ): Element[] => {
    const x = view.middle[0];
    const clear = words.map(([, says, angle]): Box => {
      const [wide, y] = [0.07 * says.length, under(view, angle)];
      return [x - wide, y - 0.2, x + wide, y + 0.2];
    });
    const { sky: above, first, second, land } = S.bowLand(view, clear);
    return moving(
      "twoBows",
      [
        ...above,
        ...part("secondBow", [second]),
        ...part("firstBow", [first]),
        ...land,
        ...words.map(([key, says, angle]) =>
          say(key, says, [x, under(view, angle)], "center"),
        ),
      ],
      shown,
    );
  };
  return [
    ...darkRoom(RAIN_ROOM),
    ...landscape(
      WIDE_BOW,
      [
        [
          "secondSays",
          "a second bow, fainter, with its colors turned over",
          56,
        ],
        ["insideSays", "brighter inside", 35],
      ],
      during(t, 0),
    ),
    ...(t > 0.02 && t < 3
      ? part(
          "theDrop",
          [
            S.lit(
              "dropBody",
              arc(dropNow, dropWide, 0, 360, 40).slice(0, -1),
              along(dropNow, toward(125), 0.45 * dropWide),
              1.6 * dropWide,
              "#2b6688",
            ),
          ],
          comesIn(comes(t, 1)),
        )
      : []),
    ...moving(
      "oneRay",
      [
        pen([sunIn(high)], HUE.white, 0.06, "sunRay"),
        ...BOW.map((nm, i) =>
          pen(
            [rayIn(nm, high, 1, c, r, 0).way],
            O.colorAt(nm),
            0.03,
            `inside${i}`,
          ),
        ),
        ...BOW.map((nm, i) =>
          pen([wayOut(nm, high)], O.colorAt(nm), 0.035, `out${i}`),
        ),
        say("sunSays", "sunlight", [-7.1, c[1] + high * r - 0.3]),
        say("inSays", "1  bends", [c[0] - 1.4, c[1] + 0.62], "right"),
        say("backSays", "2  bounces", [c[0] + 1.45, c[1] + 0.35]),
        say("outSays", "3  bends again", [c[0] + 0.5, c[1] - 1.45]),
        say(
          "spreadSays",
          "violet bends more, red less",
          [0.55, -1.05],
          "right",
        ),
      ],
      {
        pic: here(comes(t, 1)) * leaves(comes(t, 2)),
        words: during(t, 1).words,
      },
    ),
    ...moving(
      "manyRays",
      [
        pen(MEETS.map(sunIn), HUE.faint, 0.02, "sunRays"),
        pen(
          MEETS.map((h) => rayIn(RED, h, 1, c, r, 0).way),
          "#c0564a",
          0.018,
          "raysInside",
        ),
        pen(
          MEETS.map((h) => wayOut(RED, h)),
          O.colorAt(RED),
          0.03,
          "raysOut",
        ),
        ...(() => {
          const [p, q] = wayOut(RED, high) as [Vec, Vec];
          const back: Vec = [p[0] - 1.6, p[1]];
          const a = (p[1] - q[1]) / (p[0] - q[0]);
          return [
            pen(dashes(p, back), HUE.white, 0.03, "backToSun"),
            pen(
              [arc(p, 1.25, 180, 180 + libm.atan(a) / DEG)],
              HUE.white,
              0.035,
              "angleArc",
            ),
            say("angleSays", "42° from straight back,", [
              p[0] + 0.25,
              p[1] - 0.55,
            ]),
            say("noMore", "and never more", [p[0] + 0.25, p[1] - 0.89]),
          ];
        })(),
        say(
          "redOnly",
          "only red light is drawn",
          [7.1, 2.66],
          "right",
          HUE.pale,
        ),
      ],
      {
        pic: comesIn(comes(t, 2)) * gone(comes(t, 3)),
        words: during(t, 2).words,
      },
    ),
    ...moving(
      "lookingUp",
      [
        pen(
          Array.from({ length: 7 }, (_, i): Vec[] => [
            [-7.45, 2.3 - i * 0.42],
            [-5.3, 2.3 - i * 0.42],
          ]),
          HUE.faint,
          0.022,
          "sunRays",
        ),
        dots(
          drops
            .filter((d) => sends(d) === undefined)
            .map((d) => [...d, 0.035] as const),
          "#51697f",
          { key: "rainDrops", ...BEHIND },
        ),
        pen(
          [[E, [7.0, E[1]]]].flatMap(([a, b]) => dashes(a as Vec, b as Vec)),
          HUE.pale,
          0.025,
          "backToSun",
        ),
        ...BOW.map((nm, i) =>
          pen(
            [line(E, bows[i]!, 3.7 / libm.sin(bows[i]! * DEG))],
            O.colorAt(nm),
            0.022,
            `sight${i}`,
          ),
        ),
        ...drops.flatMap((d, i) => {
          const hue = sends(d);
          return hue === undefined
            ? []
            : [dots([[...d, 0.06]], hue, { key: `litDrop${i}`, ...BEHIND })];
        }),
        pen(
          [arc(E, 2.0, 0, bows[bows.length - 1]!)],
          HUE.white,
          0.03,
          "angleArc",
        ),
        say("angleSays", "42°", [E[0] + 2.2, E[1] + 0.62]),
        say(
          "sunSays",
          "sunlight, from behind you",
          [-7.1, 2.68],
          "left",
          HUE.pale,
        ),
        say(
          "awaySays",
          "straight away from the Sun",
          [6.9, E[1] + 0.24],
          "right",
          HUE.pale,
        ),
        ...eye("yourEye", E, toward(41)),
      ],
      during(t, 3),
    ),
    ...moving(
      "eachTheirOwn",
      [
        fill("rainFar", [box(-7.3, 2.2, 7.3, 2.75)], HUE.water),
        ...fromAbove("onePerson", -3.35),
        ...fromAbove("otherPerson", 3.35),
        say("rainSays", "rain, seen from above", [0, 2.48], "center"),
        say("yourSays", "your bow", [-3.35, 0.9], "center"),
        say("theirSays", "your friend's bow", [3.35, 0.9], "center"),
        say(
          "lowSun",
          "the Sun is low, behind you both",
          [0, -1.1],
          "center",
          HUE.pale,
        ),
      ],
      during(t, 4),
    ),
    ...landscape(
      LESS_BOW,
      [
        ["secondSays", "second: 50° to 53°", 58],
        ["firstSays", "first: 41° to 42°", 36],
      ],
      during(t, 5),
    ),
    ...moving(
      "twoBounces",
      [
        dots([[...D2, 1.15]], HUE.water, { key: "dropToo", ...BEHIND }),
        pen(
          [[[1.95, double.way[0]![1]], double.way[0]!]],
          HUE.white,
          0.055,
          "sunRay",
        ),
        pen(
          [doubleV.way, outOf(doubleV)],
          O.colorAt(VIOLET),
          0.04,
          "violetTwice",
        ),
        pen([double.way, outOf(double)], O.colorAt(RED), 0.04, "redTwice"),
        say("twiceSays", "two bounces inside", [7.25, 2.6], "right"),
      ],
      during(t, 5),
    ),
    ...below("bowSays", 0, [
      [
        "whereSun",
        "The Sun is behind you",
        [
          "It lights the field and the rain ahead.",
          "Look for a bow when a low Sun comes",
          "out while it still rains ahead.",
        ],
        HUE.plain,
      ],
      [
        "redOutside",
        "Red is always outside",
        [
          "From red to violet, the order of the",
          "colors never changes. Only the second",
          "bow has it turned over.",
        ],
        HUE.plain,
      ],
      [
        "nextDrop",
        "Nothing paints it",
        [
          "These colors were worked out from rays",
          "through drops, as the next steps show.",
          "They start with one drop.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("oneRaySays", 1, [
      [
        "whyBends",
        "Why it bends",
        [
          "Light goes a quarter slower in water than",
          "in air, and that turns it at the edge of",
          "the drop.",
        ],
        HUE.plain,
      ],
      [
        "whySpreads",
        "Why it spreads",
        [
          "Violet is slowed a little more than red,",
          "so it bends a little more. White goes in,",
          "and every color comes out.",
        ],
        HUE.plain,
      ],
      [
        "someOnly",
        "Only some of it",
        [
          "At each edge some light goes through,",
          "and some bounces. Only the way that",
          "makes the bow is drawn.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("crowdTells", 2, [
      [
        "turnsBack",
        "42° is a turning point",
        [
          "Meet the drop higher, and the ray comes",
          "back at a wider angle, up to 42°. Higher",
          "still, and the angle shrinks.",
        ],
        HUE.redBand,
      ],
      [
        "whyCrowd",
        "So they crowd there",
        [
          "Near a turning point, many rays leave",
          "almost the same way. That makes this",
          "one direction bright.",
        ],
        HUE.redBand,
      ],
      [
        "insideBow",
        "And inside it?",
        [
          "The rest leave at less than 42°. They",
          "make the sky inside a rainbow brighter",
          "than the sky outside it.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("lookTells", 3, [
      [
        "everyDrop",
        "Every drop makes them all",
        [
          "But each color leaves it its own way.",
          "Only one of them meets your eye. The",
          "others pass over it or under it.",
        ],
        HUE.plain,
      ],
      [
        "whyArc",
        "Why it is round",
        [
          "Drops at 42° all around the point",
          "straight away from the Sun make a",
          "circle. The ground hides its lower part.",
        ],
        HUE.plain,
      ],
      [
        "whenToLook",
        "When to look",
        [
          "With the Sun behind you and rain before",
          "you. With the Sun more than 42° up, the",
          "whole bow is below the horizon.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("ownTells", 4, [
      [
        "itsCenter",
        "Its middle is your shadow",
        [
          "The bow is always centered on your own",
          "head's shadow. Move, and it moves with",
          "you.",
        ],
        HUE.plain,
      ],
      [
        "noEnd",
        "No one reaches its end",
        [
          "Walk toward it, and other drops send",
          "you the colors. It stays 42° from your",
          "shadow.",
        ],
        HUE.plain,
      ],
      [
        "alsoClose",
        "Make one yourself",
        [
          "Stand with a low Sun behind you, and",
          "spray a garden hose in front of you. The",
          "drops needn't be far away.",
        ],
        HUE.plain,
      ],
    ]),
    ...below("twoTells", 5, [
      [
        "turnedOver",
        "Red is inside now",
        [
          "The second bounce turns the order over.",
          "Red is on the inside of the outer bow,",
          "and on the outside of the inner one.",
        ],
        HUE.plain,
      ],
      [
        "darkBetween",
        "Darker between",
        [
          "No drop there sends you light that has",
          "bounced once or twice. So the sky looks",
          "darker there.",
        ],
        HUE.plain,
      ],
      [
        "whyFaint",
        "Why it is faint",
        [
          "Some light leaves the drop at every",
          "bounce, and what is left is spread over",
          "a wider band.",
        ],
        HUE.plain,
      ],
    ]),
    ...titles("How a rainbow forms", RAINBOW_SAID[saidAt(t)]!),
  ];
}

// ----- Bending ----------------------------------------------------------------------------------------------------

/** The speed of light in empty space, in kilometers a second. */
export const SPEED = 299792;
/** The steepest a ray can come up through water, from straight up, and still get out. */
export const CRITICAL = libm.asin(1 / O.water(589)) / DEG;
export const BENDING_SAID = [
  "A straw looks broken where it enters water, as the light from it bends on its way to your eye.",
  "It bends because light is slower in water, and the side that enters first falls behind first.",
  "Coming out of water, light bends away from straight up. Past 49° none of it gets out.",
  "A prism bends light twice, each color by its own amount, and so it lays the colors side by side.",
] as const;
const TANK: Box = [-7.45, -3.3, 2.25, 2.9];
const LEVEL = 0.35;
/** The eye and the straw's foot in "bending", step 0. */
export const STRAW = {
  eye: [1.55, 2.2],
  foot: [-3.9, -2.55],
  top: [-1.15, 2.35],
} as const;
/** Where a place on the straw under water seems to be, from the eye. */
export const strawSeems = ([x, y]: Vec): Vec => {
  const [far, deep] = [STRAW.eye[0] - x, LEVEL - y];
  if (deep < 1e-6) {
    return [x, y];
  }
  const [over, seems] = O.seemsAt(deep, far, STRAW.eye[1] - LEVEL);
  return [x + over, LEVEL - seems];
};
/** The angles from straight up of the rays in "bending", step 2. */
export const RISES = [0, 15, 30, 42, 47, 56, 68] as const;
/** The prism's corner angle, and how the white ray meets its first face, from straight on. */
export const PRISM = { corner: 60, meets: 64 } as const;
const PRISM_AT: Vec = [-2.75, -0.35];
const PRISM_SIDE = 3.9;
/** A color's way through the prism: where it goes in, where it comes out, and its way out. */
export function throughPrism(nm: number): { into: Vec; from: Vec; out: Vec } {
  const n = O.flint(nm);
  const tall = PRISM_SIDE * libm.cos(30 * DEG);
  const apex: Vec = [PRISM_AT[0], PRISM_AT[1] + (tall * 2) / 3];
  // The left face runs down to the left from the top, and faces up to the left.
  const faceL = toward(240);
  const faceR = toward(300);
  const nL = toward(150);
  const nR = toward(30);
  const entry = along(apex, faceL, PRISM_SIDE * 0.42);
  const d0 = toward(150 + 180 + PRISM.meets);
  const d1 = O.bend(d0, nL, 1 / n)!;
  // Where the ray inside meets the right face.
  const w: Vec = [apex[0] - entry[0], apex[1] - entry[1]];
  const k =
    (w[0] * faceR[1] - w[1] * faceR[0]) / (d1[0] * faceR[1] - d1[1] * faceR[0]);
  const from = along(entry, d1, k);
  return { into: entry, from, out: O.bend(d1, [-nR[0], -nR[1]], n)! };
}
function bending({ step: t }: LightBuild): Element[] {
  const at0 = gone(comes(t, 1));
  const at = (n: number): number => during(t, n).words;
  const E = STRAW.eye as Vec;
  const foot = STRAW.foot as Vec;
  const top = STRAW.top as Vec;
  const cross = (LEVEL - foot[1]) / (top[1] - foot[1]);
  const enters: Vec = [lerp(foot[0], top[0], cross), LEVEL];
  const under = Array.from({ length: 25 }, (_, i): Vec => [
    lerp(foot[0], enters[0], i / 24),
    lerp(foot[1], enters[1], i / 24),
  ]);
  const surfaces: Vec = [
    foot[0] + O.leavesAt(LEVEL - foot[1], E[0] - foot[0], E[1] - LEVEL),
    LEVEL,
  ];
  const seems = strawSeems(foot);
  const text = (key: string, plain: number, all: readonly Said[]): Element[] =>
    part(
      key,
      all.flatMap(([k, heading, says, hue], i) =>
        listed(k, heading, says, [2.65, 2.35 - i * 2.02], 4.8, hue),
      ),
      plain,
    );
  // Waves that come down on the water from the upper left.
  const SLANT = 48;
  const d0 = toward(-SLANT);
  const d1 = O.bend(d0, [0, 1], 1 / O.water(589))!;
  const crests = Array.from({ length: 13 }, (_, i) => {
    // Each crest crosses the surface a wave's length of the water's edge further on.
    const gap = 0.62 / d0[0];
    const x = -9.2 + i * gap;
    const wide = 2.3;
    const P: Vec = [x, LEVEL];
    const u: Vec = [-d0[1], d0[0]];
    const w: Vec = [-d1[1], d1[0]];
    return { P, up: along(P, u, wide), down: along(P, w, -wide), x };
  }).filter(
    ({ up, down }) =>
      up[0] > -7.3 && up[0] < 2.1 && down[0] > -7.3 && down[0] < 2.1,
  );
  const lamp: Vec = [-5.9, -2.75];
  const risen = RISES.map((a) => {
    const d = toward(90 - a);
    const hit = along(lamp, d, (LEVEL - lamp[1]) / d[1]);
    const out = O.bend(d, [0, -1], O.water(589));
    const go = out ?? O.bounce(d, [0, -1]);
    const far = Math.min(
      go[0] > 0 ? (TANK[2] - hit[0]) / go[0] : Infinity,
      go[1] > 0 ? (TANK[3] - hit[1]) / go[1] : (TANK[1] - hit[1]) / go[1],
    );
    return { a, hit, out, end: along(hit, go, far) };
  }).filter(({ hit }) => hit[0] < TANK[2]);
  const prism = (() => {
    const tall = PRISM_SIDE * libm.cos(30 * DEG);
    const apex: Vec = [PRISM_AT[0], PRISM_AT[1] + (tall * 2) / 3];
    return [
      apex,
      along(apex, toward(240), PRISM_SIDE),
      along(apex, toward(300), PRISM_SIDE),
    ];
  })();
  const hues = pieces(405, 690, 18);
  const sent = hues.map((nm) => ({ nm, ...throughPrism(nm) }));
  const first = sent[0]!.into;
  const before = toward(150 + 180 + PRISM.meets);
  const back = (first[0] - TANK[0]) / before[0];
  const wall = 2.0;
  return [
    ...darkRoom(TANK),
    // The same water for three steps.
    ...moving(
      "waterBody",
      [
        fill("water", [box(TANK[0], TANK[1], TANK[2], LEVEL)], HUE.water),
        pen(
          [
            [
              [TANK[0], LEVEL],
              [TANK[2], LEVEL],
            ],
          ],
          HUE.waterTop,
          0.04,
          "waterTop",
        ),
        say("airSays", "air", [2.05, LEVEL + 0.3], "right", HUE.pale),
        say("waterSays", "water", [2.05, LEVEL - 0.35], "right", HUE.pale),
      ],
      { pic: leaves(comes(t, 3)), words: gone(comes(t, 1)) },
    ),
    ...moving(
      "brokenStraw",
      [
        pen([[enters, top]], HUE.straw, 0.16, "strawAbove"),
        pen(dashes(enters, foot, 0.16), HUE.seems, 0.06, "strawReal"),
        pen([under.map(strawSeems)], HUE.straw, 0.16, "strawSeen"),
        pen([[foot, surfaces, E]], HUE.white, 0.045, "itsLight"),
        pen(dashes(surfaces, seems), HUE.white, 0.03, "backToWhere"),
        ...eye(
          "eyeAbove",
          E,
          [-(E[0] - surfaces[0]) / 3, -(E[1] - surfaces[1]) / 3].map(
            (v) =>
              v /
              Math.hypot((E[0] - surfaces[0]) / 3, (E[1] - surfaces[1]) / 3),
          ) as unknown as Vec,
        ),
        say(
          "seenSays",
          "where you see its foot",
          [seems[0] - 0.35, seems[1] + 0.05],
          "right",
        ),
        say(
          "realSays",
          "where it is",
          [foot[0] + 0.35, foot[1] - 0.1],
          "left",
          HUE.pale,
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "slowerWaves",
      [
        pen(
          crests.map(({ P, up }) => [P, up]),
          HUE.white,
          0.05,
          "crestsAbove",
        ),
        pen(
          crests.map(({ P, down }) => [P, down]),
          HUE.waterTop,
          0.05,
          "crestsBelow",
        ),
        ...(() => {
          const mid = crests[Math.floor(crests.length / 2)]!;
          const a = along(along(mid.P, [-d0[1], d0[0]], 1.15), d0, -1.6);
          const b = along(along(mid.P, [-d1[1], d1[0]], -1.15), d1, 1.6);
          return [
            ...arrow("wayAbove", a, along(a, d0, 1.6), HUE.way, 0.07),
            ...arrow("wayBelow", along(b, d1, -1.6), b, HUE.way, 0.07),
          ];
        })(),
        say("airSpeed", "in air: 299,700 kilometers a second", [-7.2, 2.6]),
        say(
          "waterSpeed",
          "in water: 224,800 kilometers a second",
          [-7.2, -3.0],
        ),
      ],
      during(t, 1),
    ),
    ...moving(
      "noWayOut",
      [
        pen(
          risen
            .filter((q) => q.out !== undefined)
            .map((q) => [lamp, q.hit, q.end]),
          HUE.white,
          0.045,
          "getsOut",
        ),
        pen(
          risen
            .filter((q) => q.out === undefined)
            .map((q) => [lamp, q.hit, q.end]),
          HUE.flame,
          0.045,
          "staysIn",
        ),
        dots([[...lamp, 0.16]], HUE.white, { key: "underLamp", ...BEHIND }),
        say(
          "lampSays",
          "a lamp under water",
          [lamp[0] + 0.35, -3.0],
          "left",
          HUE.pale,
        ),
        say("outSays", "gets out", [-7.2, 2.6]),
        say(
          "allSays",
          "all of it comes back",
          [2.05, LEVEL + 0.3],
          "right",
          HUE.flame,
        ),
      ],
      during(t, 2),
    ),
    ...moving(
      "thePrism",
      [
        fill("prismBody", [prism], HUE.pane),
        pen([[along(first, before, -back), first]], HUE.white, 0.07, "whiteIn"),
        ...sent.map(({ nm, into: p, from, out }, i) => {
          const end = along(from, out, (wall - from[0]) / out[0]);
          return pen([[p, from, end]], O.colorAt(nm), 0.045, `ray${i}`);
        }),
        pen(
          [
            [
              [wall + 0.03, TANK[1] + 0.1],
              [wall + 0.03, TANK[3] - 0.1],
            ],
          ],
          HUE.pale,
          0.05,
          "theWall",
        ),
        say("whiteSays", "white light", [
          -7.2,
          along(first, before, -back)[1] + 1.1,
        ]),
        say(
          "glassSays",
          "heavy glass",
          [PRISM_AT[0], prism[1]![1] - 0.3],
          "center",
          HUE.pale,
        ),
        say("redSays", "red bends least", [1.75, -0.4], "right"),
        say("violetSays", "violet most", [0.6, -3.0], "right"),
      ],
      during(t, 3),
    ),
    ...text("strawTells", at0, [
      [
        "eyeStraight",
        "Your eye believes in straight",
        [
          "The ray turns where it leaves the water.",
          "You see its end along the last stretch,",
          "carried straight back.",
        ],
        HUE.plain,
      ],
      [
        "shallower",
        "Water looks shallower",
        [
          "From right above, a pool seems three",
          "quarters as deep as it is. From the",
          "side it seems shallower still.",
        ],
        HUE.plain,
      ],
      [
        "calledRefraction",
        "It is called refraction",
        ["The straw itself is as straight as ever."],
        HUE.plain,
      ],
    ]),
    ...text("slowerTells", at(1), [
      [
        "closerTogether",
        "Slower, so closer together",
        [
          "Each line is the crest of a wave. In",
          "water the crests go a quarter slower,",
          "and bunch up. Their number stays.",
        ],
        HUE.plain,
      ],
      [
        "oneEndFirst",
        "One end gets there first",
        [
          "It slows while the other end still goes",
          "fast. So the crest swings around, like a",
          "row of people who step onto sand.",
        ],
        HUE.plain,
      ],
      [
        "straightOn",
        "Straight on, no bend",
        [
          "Light that comes straight down slows",
          "all along at once, and goes on straight.",
        ],
        HUE.plain,
      ],
    ]),
    ...text("noWayTells", at(2), [
      [
        "flatter",
        "Flatter and flatter",
        [
          "The more a ray slants, the more it is",
          "bent on leaving. At 48.6° from straight",
          "up it would run along the surface.",
        ],
        HUE.plain,
      ],
      [
        "thenMirror",
        "Then it is a mirror",
        [
          "Past that angle there is no way out, and",
          "all of the light goes back in. No metal",
          "mirror does as well.",
        ],
        HUE.flame,
      ],
      [
        "carriesCalls",
        "It carries the internet",
        [
          "Light in an optical fiber is kept in",
          "this way, around bends and for many",
          "kilometers.",
        ],
        HUE.plain,
      ],
    ]),
    ...text("prismTells", at(3), [
      [
        "ownAmount",
        "Each by its own amount",
        [
          "Violet goes slowest in this glass, and",
          "red fastest. So violet bends most.",
        ],
        HUE.plain,
      ],
      [
        "notMade",
        "The prism adds no color",
        [
          "They were all in the white light. Newton",
          "showed it in 1672: one color alone goes",
          "through a second prism unchanged.",
        ],
        HUE.plain,
      ],
      [
        "alikeBow",
        "Like a rainbow",
        [
          "Drops of rain do the same. But water",
          "spreads the colors far less.",
        ],
        HUE.plain,
      ],
    ]),
    ...titles("Why light bends", BENDING_SAID[saidAt(t)]!),
  ];
}

// ----- A mirror ---------------------------------------------------------------------------------------------------

export const MIRROR_SAID = [
  "A mirror sends each ray back at the angle it came. So a thing seems to stand as far behind it.",
  "A mirror doesn't swap left and right. It swaps front and back.",
  "Paper sends light back too, but every way at once. So it shows no picture, and looks white.",
] as const;
const MIRROR_X = 0;
/** The candle, and the eye, in "mirror", step 0. */
export const LOOKS = {
  foot: [-3.0, -0.9],
  tall: 1.9,
  eye: [-5.9, 2.15],
} as const;
/** Where a ray from a place meets the mirror on its way to the eye. */
export const meets = ([x, y]: Vec): Vec => {
  const [u, v] = LOOKS.eye;
  const behind = 2 * MIRROR_X - x;
  return [MIRROR_X, v + ((y - v) * (MIRROR_X - u)) / (behind - u)];
};
/** The bumps of a rough surface: each little piece tilted its own way, in degrees. */
export const TILTS = (() => {
  const next = random(12);
  return Array.from({ length: 13 }, () => (next() - 0.5) * 50);
})();
function mirror({ step: t }: LightBuild): Element[] {
  const at0 = gone(comes(t, 1));
  const at1 = here(comes(t, 1)) * gone(comes(t, 2));
  const at2 = here(comes(t, 2));
  const E = LOOKS.eye as Vec;
  const foot = LOOKS.foot as Vec;
  const tip: Vec = [foot[0], foot[1] + LOOKS.tall];
  const low: Vec = [foot[0], foot[1] + 0.35];
  const flip = ([x, y]: Vec): Vec => [2 * MIRROR_X - x, y];
  const person = (
    key: string,
    c: Vec,
    way: 1 | -1,
    plain: number,
  ): Element[] => {
    // From above, facing `way`; each hand on the side it is drawn on.
    const q = (u: number, v: number): Vec => [c[0] + u * way, c[1] + v];
    return part(
      key,
      [
        soft(
          [
            arc([0, 0], 1, 0, 360, 28)
              .slice(0, -1)
              .map(([u, v]): Vec => q(u * 0.34, v * 0.78)),
          ],
          HUE.coat,
          { key: "shoulders", ...BEHIND },
        ),
        fill("nose", [[q(0.3, 0.12), q(0.62, 0), q(0.3, -0.12)]], HUE.skin),
        dots([[...q(0.06, 0), 0.34]], HUE.skin, {
          key: "headAbove",
          ...BEHIND,
        }),
        dots([[...q(0.55, 0.95), 0.19]], HUE.left, {
          key: "upperHand",
          ...BEHIND,
        }),
        dots([[...q(0.55, -0.95), 0.19]], HUE.right, {
          key: "lowerHand",
          ...BEHIND,
        }),
      ],
      plain,
    );
  };
  const P: Vec = [-2.6, 0.75];
  const piece = 0.36;
  const rough = TILTS.map((a, i) => {
    const c: Vec = [2.1 + (i - 6) * piece + 1.75, -0.35];
    const u = toward(a);
    return {
      a,
      c,
      from: along(c, u, -piece / 2),
      to: along(c, u, piece / 2),
      n: toward(a + 90),
    };
  });
  const down = toward(-52);
  const falls = (c: Vec): Vec[] => [along(c, down, -2.9), c];
  const smooth = Array.from({ length: 7 }, (_, i): Vec => [
    -5.1 + i * 0.58,
    -0.35,
  ]);
  const box0: Box = [-7.45, -1.35, 7.45, 2.9];
  return [
    ...darkRoom(box0),
    // One mirror for two steps.
    ...moving(
      "theMirror",
      [
        fill("behindGlass", [box(MIRROR_X, -1.35, 7.45, 2.9)], HUE.behind),
        pen(
          [
            [
              [MIRROR_X, -1.2],
              [MIRROR_X, 2.75],
            ],
          ],
          HUE.paneRim,
          0.09,
          "mirrorGlass",
        ),
      ],
      during(t, 0, 1),
    ),
    ...moving(
      "candleSeen",
      [
        ...candle("theCandle", foot, LOOKS.tall),
        ...candle("itsImage", flip(foot), LOOKS.tall, 0.45),
        pen(
          [tip, low].map((p) => [p, meets(p), E]),
          HUE.white,
          0.045,
          "raysToEye",
        ),
        pen(
          [tip, low].flatMap((p) => dashes(meets(p), flip(p))),
          HUE.seems,
          0.035,
          "seemToCome",
        ),
        pen(
          dashes([-1.5, meets(tip)[1]], [0, meets(tip)[1]], 0.08),
          HUE.pale,
          0.025,
          "straightOut",
        ),
        ...eye("eyeThere", E, [0.94, -0.34]),
        say(
          "awaySays",
          "this far away",
          [foot[0] / 2, -1.1],
          "center",
          HUE.pale,
        ),
        say(
          "behindSays",
          "and as far behind",
          [-foot[0] / 2, -1.1],
          "center",
          HUE.pale,
        ),
        say("imageSays", "nothing is here", [flip(foot)[0] + 0.55, 0.0]),
        say(
          "angleSays",
          "the same angle in and out",
          [-0.2, 2.62],
          "right",
          HUE.pale,
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "frontAndBack",
      [
        ...person("personAbove", P, 1, 1),
        ...person("personInMirror", flip(P), -1, 0.6),
        ...arrow("wayFacing", [-1.75, P[1]], [-0.45, P[1]], HUE.white, 0.06),
        ...arrow("wayBack", [1.75, P[1]], [0.45, P[1]], HUE.white, 0.06),
        say("leftSays", "left hand", [-3.1, 2.25], "right", HUE.left),
        say("rightSays", "right hand", [-3.1, -0.75], "right", HUE.right),
        say("aboveSays", "seen from above", [-7.1, 2.6], "left", HUE.pale),
        say("stillSays", "still on this side", [3.1, 2.25], "left", HUE.left),
        say("alsoSays", "and on this", [3.1, -0.75], "left", HUE.right),
      ],
      during(t, 1),
    ),
    ...moving(
      "smoothAndRough",
      [
        pen(
          [
            [
              [-6.9, -0.35],
              [-0.9, -0.35],
            ],
          ],
          HUE.paneRim,
          0.09,
          "smoothTop",
        ),
        pen(smooth.map(falls), HUE.faint, 0.03, "fallsSmooth"),
        pen(
          smooth.map((c) => [c, along(c, O.bounce(down, [0, 1]), 2.6)]),
          HUE.white,
          0.04,
          "leavesSmooth",
        ),
        pen(
          rough.map(({ from, to }) => [from, to]),
          HUE.wax,
          0.09,
          "roughTop",
        ),
        pen(
          rough.map(({ c }) => falls(c)).filter(([p]) => p![0] > 0.3),
          HUE.faint,
          0.03,
          "fallsRough",
        ),
        pen(
          rough.map(({ c, n }) => {
            const d = O.bounce(down, n);
            return [c, along(c, d, 1.5)];
          }),
          HUE.white,
          0.04,
          "leavesRough",
        ),
        say("smoothSays", "a mirror, smooth", [-3.9, -0.85], "center"),
        say("roughSays", "paper, much enlarged", [3.9, -0.85], "center"),
      ],
      during(t, 2),
    ),
    ...part(
      "mirrorTells",
      row(
        -1.95,
        [
          [
            "sameAngle",
            "The one rule",
            [
              "The angle out is the angle in, on either",
              "side of straight out. Every ray obeys",
              "it, and all else follows.",
            ],
            HUE.plain,
          ],
          [
            "seemsBehind",
            "Why it seems behind",
            [
              "The eye takes light to have come",
              "straight. Carry the rays back, and they",
              "meet as far behind the glass.",
            ],
            HUE.plain,
          ],
          [
            "halfAsTall",
            "Half as tall will do",
            [
              "To see all of yourself a mirror needs",
              "only half your height, however far away",
              "you stand.",
            ],
            HUE.plain,
          ],
        ],
        1,
      ),
      at0,
    ),
    ...part(
      "sideTells",
      row(
        -1.95,
        [
          [
            "eachStays",
            "Each hand stays put",
            [
              "The hand on the left is still on the",
              "left. Up is up. Only toward the mirror",
              "has become away from it.",
            ],
            HUE.plain,
          ],
          [
            "whoTurned",
            "Who turned around?",
            [
              "You compare it with a person who has",
              "walked around to face you. Their right",
              "hand would be on your left.",
            ],
            HUE.plain,
          ],
          [
            "writing",
            "And writing?",
            [
              "You turned the page around to show it.",
              "Write on clear film, hold it up, and in",
              "the mirror it reads the right way.",
            ],
            HUE.plain,
          ],
        ],
        1,
      ),
      at1,
    ),
    ...part(
      "paperTells",
      row(
        -1.95,
        [
          [
            "sameRule",
            "The same rule",
            [
              "Each tiny piece of paper sends its ray",
              "by the same rule. But the pieces face",
              "every way.",
            ],
            HUE.plain,
          ],
          [
            "howWeSee",
            "How we see most things",
            [
              "Light from a lamp or the Sun lands on",
              "them, leaves every way, and some of it",
              "comes to your eye.",
            ],
            HUE.plain,
          ],
          [
            "stillWater",
            "Water can do both",
            [
              "Still water is a mirror. Wind makes",
              "ripples, and the picture breaks into",
              "glitter.",
            ],
            HUE.plain,
          ],
        ],
        1,
      ),
      at2,
    ),
    ...titles("How a mirror works", MIRROR_SAID[saidAt(t)]!),
  ];
}

// ----- A lens -----------------------------------------------------------------------------------------------------

/** How far behind it the lens brings light from far away together. */
export const FOCUS = 2.0;
/** How far before the lens the candle stands, at each step of "lens". */
export const STANDS = [undefined, 5.2, 3.3, 1.15] as const;
const CANDLE = 1.0;
const LENS_Y = 0.85;
/** How far the candle stands at a step between. */
export const standsAt = (step: number): number =>
  step <= 1 ? 5.2 : step <= 2 ? lerp(5.2, 3.3, into(step, 2)) : 1.15;
export const LENS_SAID = [
  "A lens is thicker in its middle, and bends rays that come side by side to meet at one point: its focus.",
  "All light from the flame's tip that enters the lens meets again in one place. That makes an image.",
  "Bring the candle nearer, and its image moves back and grows. That is why a camera must focus.",
  "Nearer than the focus, the rays never meet. You see the candle large and upright, as in a magnifier.",
] as const;
function lens({ step: t }: LightBuild): Element[] {
  const L: Vec = [0, LENS_Y];
  const half = 1.35;
  const at0 = gone(comes(t, 1));
  const image = during(t, 1, 2);
  const close = here(comes(t, 3));
  const lensShape = (() => {
    // Both faces alike, of common glass.
    const R = 2 * FOCUS * 0.5168;
    const bulge = R - Math.sqrt(R * R - half * half);
    const face = (side: 1 | -1): Vec[] =>
      Array.from({ length: 25 }, (_, i): Vec => {
        const v = lerp(-half, half, i / 24) * side;
        return [
          L[0] + side * (Math.sqrt(R * R - v * v) - R + bulge + 0.03),
          L[1] - v,
        ];
      });
    return [...face(1), ...face(-1)];
  })();
  const away = standsAt(Math.min(t, 2));
  const back = O.imageAt(away, FOCUS);
  const grown = back / away;
  // The candle waits until its rays have gone, and then comes on.
  const candleAt = lerp(away, STANDS[3], clamp(into(t, 3) * 2 - 1));
  const tip: Vec = [-away, LENS_Y + CANDLE * 0.5];
  const foot: Vec = [-away, LENS_Y - CANDLE * 0.5];
  const meet = (p: Vec): Vec => [back, LENS_Y - (p[1] - LENS_Y) * grown];
  const hits = [1.2, 0.72, 0.24, -0.24, -0.72, -1.2];
  const fan = (p: Vec, on: number): Vec[][] =>
    hits.map((v): Vec[] => {
      const h: Vec = [0, LENS_Y + v];
      const q = meet(p);
      return [p, h, along(h, [q[0] - h[0], q[1] - h[1]], on)];
    });
  const nearAway = STANDS[3];
  const nearBack = O.imageAt(nearAway, FOCUS);
  const big = -nearBack / nearAway;
  const nearTip: Vec = [-nearAway, LENS_Y + 0.5];
  const seemsTip: Vec = [nearBack, LENS_Y + 0.5 * big];
  const nearHits = [0.98, 0.72, 0.46];
  const box0: Box = [-7.45, -1.35, 7.45, 2.9];
  const axis = pen(
    dashes([-7.3, LENS_Y], [7.3, LENS_Y], 0.1),
    HUE.faint,
    0.02,
    "axisLine",
  );
  const said = (key: string, plain: number, all: readonly Said[]): Element[] =>
    part(key, row(-1.95, all, 1), plain);
  return [
    ...darkRoom(box0),
    ...part("lensItself", [axis, fill("lensBody", [lensShape], HUE.pane)]),
    ...moving(
      "candleBefore",
      [
        ...candle("candleBody", [-candleAt, foot[1]], CANDLE),
        say(
          "candleSays",
          "a candle",
          [-candleAt, LENS_Y - 0.85],
          "center",
          HUE.pale,
        ),
      ],
      {
        pic: comesIn(comes(t, 1)),
        words: here(comes(t, 1)) * Math.abs(2 * clamp(t - 2) - 1),
      },
    ),
    ...moving(
      "toFocus",
      [
        pen(
          hits.map((v): Vec[] => {
            const h: Vec = [0, LENS_Y + v];
            return [[-7.45, h[1]], h, along(h, [FOCUS, -v], 2.1)];
          }),
          HUE.white,
          0.045,
          "besideRays",
        ),
        dots([[FOCUS, LENS_Y, 0.11]], HUE.flame, {
          key: "focusPoint",
          ...BEHIND,
        }),
        say("farSays", "light from something far away", [-7.1, 2.6]),
        say(
          "focusSays",
          "the focus",
          [FOCUS, LENS_Y - 0.75],
          "center",
          HUE.flame,
        ),
      ],
      during(t, 0),
    ),
    ...moving(
      "makesImage",
      [
        pen(fan(tip, 1), HUE.flame, 0.03, "fromTip"),
        pen(fan(foot, 1), HUE.pale, 0.02, "fromFoot"),
        ...candle("candleImage", meet(foot), -CANDLE * grown),
        pen(
          [
            [
              [back + 0.02, LENS_Y - 1.5],
              [back + 0.02, LENS_Y + 1.5],
            ],
          ],
          HUE.pale,
          0.05,
          "theCard",
        ),
        dots(
          [
            [FOCUS, LENS_Y, 0.07],
            [-FOCUS, LENS_Y, 0.07],
          ],
          HUE.white,
          { key: "bothFocuses", ...BEHIND },
        ),
        say(
          "cardSays",
          "a card, with the image on it",
          [Math.max(back - 1.2, 3.2), 2.66],
          "left",
          HUE.pale,
        ),
      ],
      image,
    ),
    ...moving(
      "magnifies",
      [
        ...candle(
          "bigCandle",
          [nearBack, LENS_Y - 0.5 * big],
          CANDLE * big,
          0.45,
        ),
        pen(
          nearHits.map((v): Vec[] => {
            const h: Vec = [0, LENS_Y + v];
            return [
              nearTip,
              h,
              along(
                h,
                [h[0] - seemsTip[0], h[1] - seemsTip[1]],
                6.0 / -nearBack,
              ),
            ];
          }),
          HUE.flame,
          0.04,
          "raysSpread",
        ),
        pen(
          nearHits.flatMap((v) => dashes(seemsTip, [0, LENS_Y + v])),
          HUE.seems,
          0.03,
          "raysBack",
        ),
        ...eye("eyeBehind", [6.3, LENS_Y - 0.15], [-1, 0]),
        say(
          "seemSays",
          "what you see",
          [nearBack - 0.55, 2.3],
          "right",
          HUE.pale,
        ),
      ],
      {
        pic: clamp(comes(t, 3) * 3 - 2),
        words: clamp(comes(t, 3) * 3 - 2),
      },
    ),
    ...said("focusTells", at0, [
      [
        "twiceBent",
        "Bent twice",
        [
          "Glass slows light, so each ray turns",
          "going in and coming out. Here both turns",
          "are drawn as one.",
        ],
        HUE.plain,
      ],
      [
        "edgeMore",
        "More toward the edge",
        [
          "The faces slant more there, and bend",
          "light more. In the middle it goes",
          "straight on.",
        ],
        HUE.plain,
      ],
      [
        "sunFocus",
        "Never at the Sun",
        [
          "All the sunlight on a lens meets at its",
          "focus. It can start a fire there, and",
          "harm an eye for good.",
        ],
        HUE.redBand,
      ],
    ]),
    ...said("imageTells", here(comes(t, 1)) * gone(comes(t, 2)), [
      [
        "pointToPoint",
        "Point for point",
        [
          "The tip's light meets at one point, and",
          "the foot's at another. So it is with",
          "every point between.",
        ],
        HUE.plain,
      ],
      [
        "upsideDown",
        "Upside down",
        [
          "Rays through the middle go straight on,",
          "so above ends below. Left and right",
          "change places too.",
        ],
        HUE.plain,
      ],
      [
        "eyesToo",
        "Your eye does this",
        [
          "It makes such an image at its back, and",
          "a camera does on its sensor. The brain",
          "makes sense of it as it is.",
        ],
        HUE.plain,
      ],
    ]),
    ...said("nearerTells", here(comes(t, 2)) * gone(comes(t, 3)), [
      [
        "moveLens",
        "A camera moves its lens",
        [
          "For something near, the lens goes a",
          "little forward, until the image falls on",
          "the sensor again.",
        ],
        HUE.plain,
      ],
      [
        "eyeBulges",
        "An eye changes its lens",
        [
          "It can't move the lens, so it lets it",
          "bulge. A rounder lens bends light more.",
        ],
        HUE.plain,
      ],
      [
        "theRule",
        "The rule",
        [
          "One over the distance before the lens,",
          "plus one over the distance behind, is",
          "always one over the focus's distance.",
        ],
        HUE.plain,
      ],
    ]),
    ...said("magnifierTells", close, [
      [
        "spreadStill",
        "Still spreading",
        [
          "So near, the light spreads too much for",
          "the lens to gather. It only spreads less",
          "than it did.",
        ],
        HUE.plain,
      ],
      [
        "fartherOff",
        "As if from farther off",
        [
          "Carried straight back, the rays come",
          "from a larger candle behind this one.",
          "Nothing is there, and no card shows it.",
        ],
        HUE.plain,
      ],
      [
        "toTry",
        "Try it",
        [
          "Hold a magnifier over this page, and lift",
          "it slowly. The letters grow, blur, and",
          "turn over once you are far off.",
        ],
        HUE.plain,
      ],
    ]),
    ...titles("How a lens makes an image", LENS_SAID[saidAt(t)]!),
  ];
}

// ----- Color, added and taken away --------------------------------------------------------------------------------

/** The light of a lamp, or the line of a laser, with most of it near one wavelength. */
export const lampOf =
  (nm: number, wide: number): O.Light =>
  (at) =>
    libm.exp((-(at - nm) * (at - nm)) / (2 * wide * wide));
/** What share of each wavelength a thing sends back: a simple red, and a simple green. */
export const redThing = (nm: number): number =>
  0.04 + 0.85 / (1 + libm.exp((598 - nm) / 8));
export const greenThing = (nm: number): number =>
  0.03 + 0.42 * libm.exp((-(nm - 545) * (nm - 545)) / (2 * 27 * 27));
/** The lamps in "color", step 1. */
export const LAMPS = [
  { key: "whiteLamp", says: "in white light", looks: "red", light: O.sunlight },
  {
    key: "redLamp",
    says: "in red light",
    looks: "as bright as the wall",
    light: lampOf(635, 12),
  },
  {
    key: "greenLamp",
    says: "in green light",
    looks: "almost black",
    light: lampOf(535, 12),
  },
  {
    key: "blueLamp",
    says: "in blue light",
    looks: "almost black",
    light: lampOf(455, 12),
  },
] as const;
/** The red, green and blue that a thing shows in a lamp's light, where white paper beside it is as bright as can be. */
export function shownIn(
  light: O.Light,
  sends: (nm: number) => number,
): [number, number, number] {
  const white = O.screenOf(O.conesOf(O.sunlight));
  const paper = O.screenOf(O.conesOf(light)).map((v, i) => v / white[i]!);
  const top = Math.max(...paper);
  return O.screenOf(O.conesOf((nm) => light(nm) * sends(nm))).map((v, i) =>
    clamp(v / white[i]! / top),
  ) as [number, number, number];
}
/** A red light of 640 nm and a green one of 540 that together look like one pure light, and how much of each to one of it. */
export const mixFor = (
  nm: number,
): {
  pure: O.Cones;
  red: number;
  green: number;
  mixed: (by: number, gy: number) => O.Cones;
} => {
  const [y, r, g] = [nm, 640, 540].map((nm) => O.conesAt(nm)) as [
    O.Cones,
    O.Cones,
    O.Cones,
  ];
  const d = r[0] * g[1] - g[0] * r[1];
  return {
    pure: y,
    red: (y[0] * g[1] - g[0] * y[1]) / d,
    green: (r[0] * y[1] - y[0] * r[1]) / d,
    mixed: (by: number, gy: number): O.Cones =>
      [0, 1, 2].map((i) => by * r[i]! + gy * g[i]!) as unknown as O.Cones,
  };
};
/** The pure yellow of "color", step 2, in nanometers, and what looks the same. */
export const PURE = 572;
export const YELLOW = mixFor(PURE);
export const COLOR_SAID = [
  "Lights add up, toward white. Inks take light away, toward black. So they mix in opposite ways.",
  "A thing has the color of the light it sends back. In light with none of its color, it looks dark.",
  "A screen shows yellow with no yellow light: red and green together do the same to your eye.",
] as const;
/** What of one round shape lies in another. */
const within = (a: readonly Vec[], b: readonly Vec[], c: Vec): Vec[] =>
  b.reduce<Vec[]>(
    (left, p, i) => {
      const q = b[(i + 1) % b.length]!;
      const m: Vec = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      return cut(left, m, [m[0] - c[0], m[1] - c[1]]);
    },
    [...a],
  );
/** Three round patches, and what lies in two of them and in all. */
const overlaps = (
  c: Vec,
  r: number,
  apart: number,
  hues: { one: readonly string[]; two: readonly string[]; all: string },
): Element[] => {
  const mids = [90, 210, 330].map((a) => along(c, toward(a), apart));
  const rounds = mids.map((m) => arc(m, r, 0, 360, 90).slice(0, -1));
  const pairs = [
    [0, 1],
    [1, 2],
    [2, 0],
  ] as const;
  return [
    ...rounds.map((o, i) => fill(`one${i}`, [o], hues.one[i]!)),
    ...pairs.map(([i, j], k) =>
      fill(`two${k}`, [within(rounds[i]!, rounds[j]!, mids[j]!)], hues.two[k]!),
    ),
    fill(
      "allThree",
      [within(within(rounds[0]!, rounds[1]!, mids[1]!), rounds[2]!, mids[2]!)],
      hues.all,
    ),
  ];
};
const SCREEN = { red: "#ff0000", green: "#00ff00", blue: "#0000ff" } as const;
const apple = (
  c: Vec,
  k: number,
  red: string,
  green: string,
  dark: string,
  shine: string,
): Element[] => {
  const appleShine = arc(
    [c[0] - 0.42 * k, c[1] + 0.42 * k],
    0.34 * k,
    0,
    360,
    24,
  );
  const body = Array.from({ length: 48 }, (_, i): Vec => {
    const a = (i / 48) * 2 * Math.PI;
    const dent =
      1 -
      0.16 * libm.exp(-8 * (1 - libm.sin(a))) -
      0.07 * libm.exp(-9 * (1 + libm.sin(a)));
    return [
      c[0] + k * 1.03 * libm.cos(a) * dent,
      c[1] + k * libm.sin(a) * dent,
    ];
  });
  const leaf = Array.from({ length: 21 }, (_, i): Vec => {
    const u = i <= 10 ? i / 10 : 2 - i / 10;
    const v = (i <= 10 ? 1 : -1) * 0.19 * libm.sin(Math.PI * u);
    const d = toward(32);
    return [
      c[0] + k * (0.06 + 0.72 * u * d[0] - v * d[1]),
      c[1] + k * (1.0 + 0.72 * u * d[1] + v * d[0]),
    ];
  });
  return [
    pen(
      [
        [
          [c[0], c[1] + k * 0.8],
          [c[0] + k * 0.07, c[1] + k * 1.16],
        ],
      ],
      dark,
      0.06,
      "stalk",
    ),
    S.lit("appleBody", body, [c[0] - 0.35 * k, c[1] + 0.35 * k], 1.5 * k, red),
    S.lit(
      "appleShine",
      appleShine,
      [c[0] - 0.42 * k, c[1] + 0.42 * k],
      0.34 * k,
      shine,
      true,
    ),
    S.lit("leafShape", leaf, leaf[5]!, 0.8 * k, green),
  ];
};
function color({ step: t }: LightBuild): Element[] {
  const at0 = gone(comes(t, 1));
  const at1 = here(comes(t, 1)) * gone(comes(t, 2));
  const at2 = here(comes(t, 2));
  const L: Vec = [-3.78, 0.55];
  const R: Vec = [3.78, 0.55];
  const said = (key: string, plain: number, all: readonly Said[]): Element[] =>
    part(key, row(-1.95, all, 1), plain);
  const hueIn = (light: O.Light, sends: (nm: number) => number): string =>
    O.hueOf(shownIn(light, sends));
  const wide = 14.9 / 4;
  const yellow = O.colorAt(PURE);
  const conesMost = Math.max(...YELLOW.pure);
  const bars = (x: number, c: O.Cones): Vec[][] =>
    c.map((v, i) =>
      box(
        x + i * 0.55,
        -0.62,
        x + i * 0.55 + 0.4,
        -0.62 + 0.02 + (1.25 * v) / conesMost,
      ),
    );
  const coneHues = [O.colorAt(620), O.colorAt(535), O.colorAt(450)] as const;
  const mixed = YELLOW.mixed(YELLOW.red, YELLOW.green);
  /** A strip of the spectrum, with how much light is at each place in it. */
  const lines = (
    key: string,
    x0: number,
    all: readonly (readonly [nm: number, much: number])[],
  ): Element[] => {
    const at = (nm: number): number => x0 + ((nm - 400) / 300) * 2.4;
    return part(key, [
      ...pieces(400, 700, 24).map((nm, i) =>
        fill(
          `hue${i}`,
          [box(x0 + i * 0.1, 0.95, x0 + (i + 1) * 0.1 + 0.005, 1.05)],
          O.colorAt(nm),
        ),
      ),
      ...all.map(([nm, much]) =>
        fill(
          `line${nm}`,
          [box(at(nm) - 0.06, 1.1, at(nm) + 0.06, 1.1 + 0.57 * much)],
          O.colorAt(nm),
        ),
      ),
    ]);
  };
  return [
    ...darkRoom([-7.45, -1.35, 7.45, 2.9]),
    ...moving(
      "addingLight",
      [
        ...overlaps(L, 1.15, 0.68, {
          one: [SCREEN.red, SCREEN.green, SCREEN.blue],
          two: ["#ffff00", "#00ffff", "#ff00ff"],
          all: "#ffffff",
        }),
        say("addSays", "three lamps on a dark wall", [-7.1, 2.6]),
        say("yellowSays", "yellow", [L[0] - 1.35, 1.35], "right"),
        say("cyanSays", "cyan", [L[0], -1.14], "center"),
        say("magentaSays", "magenta", [L[0] + 1.35, 1.35], "left"),
      ],
      during(t, 0),
    ),
    ...moving(
      "mixingInk",
      [
        fill("whitePaper", [box(0.1, -1.27, 7.37, 2.82)], HUE.paper),
        ...overlaps(R, 1.15, 0.68, {
          one: ["#00ffff", "#ff00ff", "#ffff00"],
          two: ["#0000ff", "#ff0000", "#00ff00"],
          all: "#14110f",
        }),
        word(
          "inkSays",
          "three inks on white paper",
          [0.45, 2.6],
          0.25,
          "left",
          INK,
        ),
        word("blueSays", "blue", [R[0] - 1.35, 1.35], 0.25, "right", INK),
        word("redSays", "red", [R[0], -1.14], 0.25, "center", INK),
        word("greenSays", "green", [R[0] + 1.35, 1.35], 0.25, "left", INK),
      ],
      during(t, 0),
    ),
    ...moving(
      "sameApple",
      LAMPS.flatMap(({ key, says, looks, light }, i) => {
        const x0 = -7.45 + i * wide;
        const c: Vec = [x0 + wide / 2, 0.55];
        const wall = hueIn(light, () => 0.9);
        return part(key, [
          dots([[c[0], c[1] + 0.15, 1.5]], wall, { key: "litWall", ...BEHIND }),
          ...apple(
            c,
            0.95,
            hueIn(light, redThing),
            hueIn(light, greenThing),
            hueIn(light, () => 0.05),
            hueIn(light, () => 1),
          ),
          say("lampSays", says, [c[0], 2.62], "center"),
          say("looksSays", looks, [c[0], -1.14], "center", HUE.pale),
        ]);
      }),
      during(t, 1),
    ),
    ...moving(
      "yellowTwice",
      [
        fill("pureYellow", [box(-6.9, 0.95, -5.3, 2.05)], yellow),
        fill("mixedYellow", [box(0.6, 0.95, 2.2, 2.05)], yellow),
        ...lines("pureLines", -4.8, [[PURE, 1]]),
        ...lines("screenLines", 2.7, [
          [540, YELLOW.green],
          [640, YELLOW.red],
        ]),
        ...[0, 1, 2, 3, 4, 5].map((i) =>
          facets(
            [0, 1, 2].map((j) =>
              box(
                5.65 + i * 0.25,
                0.97 + j * 0.37,
                5.65 + i * 0.25 + 0.2,
                0.97 + j * 0.37 + 0.32,
              ),
            ),
            [SCREEN.red, SCREEN.green, "#15181d"][i % 3]!,
            { key: `dot${i}`, ...BEHIND },
          ),
        ),
        say("pureSays", "pure yellow light", [-6.9, 2.5]),
        say("screenSays", "a screen: red and green light", [0.6, 2.5]),
        say("closeSays", "up close", [5.65, 2.5], "left", HUE.pale),
        facets(
          [bars(-6.75, YELLOW.pure)[0]!, bars(0.75, mixed)[0]!],
          coneHues[0],
          { key: "longCones", ...BEHIND },
        ),
        facets(
          [bars(-6.75, YELLOW.pure)[1]!, bars(0.75, mixed)[1]!],
          coneHues[1],
          { key: "middleCones", ...BEHIND },
        ),
        facets(
          [bars(-6.75, YELLOW.pure)[2]!, bars(0.75, mixed)[2]!],
          coneHues[2],
          { key: "shortCones", ...BEHIND },
        ),
        say(
          "conesSay",
          "how strongly the three kinds of cones answer",
          [-2.0, -1.03],
          "center",
          HUE.pale,
        ),
        say("sameSays", "both move the cones alike", [-2.0, 0.0], "center"),
      ],
      during(t, 2),
    ),
    ...said("addTells", at0, [
      [
        "lightsAdd",
        "Lights add",
        [
          "Red, green and blue are enough for most",
          "colors, as the eye has three kinds of",
          "cones. All three together look white.",
        ],
        HUE.plain,
      ],
      [
        "inksTake",
        "Inks take away",
        [
          "Cyan ink takes out red light, magenta",
          "takes out green, yellow takes out blue.",
          "Where all lie, nearly nothing is left.",
        ],
        HUE.plain,
      ],
      [
        "realPaint",
        "Real paint is duller",
        [
          "These inks are perfect ones. Real ones",
          "take a little of everything, so printers",
          "add black.",
        ],
        HUE.plain,
      ],
    ]),
    ...said("appleTells", at1, [
      [
        "whatRedIs",
        "What makes it red",
        [
          "White light lands on the apple. It takes",
          "in most of the colors, and sends mainly",
          "the red back.",
        ],
        HUE.plain,
      ],
      [
        "asTheWall",
        "In red light",
        [
          "In red light it is as bright as the wall.",
          "All there is is red, and both send it",
          "back. Only its shadows show it.",
        ],
        HUE.plain,
      ],
      [
        "nothingToSend",
        "Nothing to send",
        [
          "Green light has no red in it. The apple",
          "takes it in, and looks almost black,",
          "while its leaf is bright.",
        ],
        HUE.plain,
      ],
    ]),
    ...said("screenTells", at2, [
      [
        "twoWays",
        "Two lights, one answer",
        [
          "The cones answer alike to both, and the",
          "brain is told nothing more. So both are",
          "the same yellow.",
        ],
        HUE.plain,
      ],
      [
        "onYourScreen",
        "On your own screen too",
        [
          "If you read this on a screen, neither",
          "yellow here has yellow light in it.",
          "Look closely, with a magnifier.",
        ],
        HUE.plain,
      ],
      [
        "notEveryone",
        "Not the same for all",
        [
          "Some people's cones differ. They see",
          "fewer colors, or match them in another",
          "way. A screen suits most eyes.",
        ],
        HUE.plain,
      ],
    ]),
    ...titles("How colors mix", COLOR_SAID[saidAt(t)]!),
  ];
}

// ----- One photon at a time ---------------------------------------------------------------------------------------

/** How many photons have landed at each step of "photons". */
export const landedAt = (step: number): number =>
  Math.round(20 * libm.exp(Math.LN10 * step));
const BANDS = { wide: 0.78, spread: 4 } as const;
const PLATE: Box = [-4.1, -1.35, 1.95, 2.35];
/** Where each photon lands, in the order they come: by chance, and more likely where the two slits' waves agree. */
export const LANDS: readonly Vec[] = (() => {
  const next = random(31);
  const out: Vec[] = [];
  const mid = (PLATE[0] + PLATE[2]) / 2;
  while (out.length < landedAt(LAST.photons)) {
    const x = lerp(PLATE[0] + 0.1, PLATE[2] - 0.1, next());
    const y = lerp(PLATE[1] + 0.1, PLATE[3] - 0.1, next());
    if (next() < O.bandsAt((x - mid) / BANDS.wide, BANDS.spread)) {
      out.push([x, y]);
    }
  }
  return out;
})();
export const PHOTONS_SAID = [
  "Send light so faint that it comes one photon at a time. Each lands whole, in one place.",
  "No one can say where the next will land. But they don't land evenly.",
  "In the end they have drawn the bands of a wave that went through both slits.",
] as const;
function photons({ step: t }: LightBuild): Element[] {
  const count = landedAt(t);
  const waves = here(comes(t, 2));
  const mid = (PLATE[0] + PLATE[2]) / 2;
  const slits: readonly Vec[] = [
    [-6.15, -0.75],
    [-5.45, -0.75],
  ];
  const curve = Array.from({ length: 161 }, (_, i): Vec => {
    const x = lerp(PLATE[0], PLATE[2], i / 160);
    return [x, -2.95 + 1.05 * O.bandsAt((x - mid) / BANDS.wide, BANDS.spread)];
  });
  const source: Vec = [-5.8, -2.55];
  const blocks: readonly (readonly [Said, number])[] = [
    [
      [
        "landsWhole",
        "Each lands whole",
        [
          "Half a photon is never found. That is",
          "like a particle. A green light of 1 watt",
          "sends about 3 billion billion a second,",
          "so we see a smooth glow.",
        ],
        HUE.plain,
      ],
      1,
    ],
    [
      [
        "byChance",
        "By chance, but not evenly",
        [
          "Some places get many, and the places",
          "between them hardly any. Close one slit,",
          "and these bands are gone.",
        ],
        HUE.plain,
      ],
      comes(t, 1),
    ],
    [
      [
        "bothSlits",
        "As a wave, through both",
        [
          "Waves from the two slits add up in some",
          "places, and cancel in others. That sets",
          "how likely each place is.",
        ],
        HUE.plain,
      ],
      comes(t, 2),
    ],
  ];
  const tops = [2.35, 0.1, -1.8];
  return [
    ...darkRoom([-7.45, -3.3, 2.25, 2.9]),
    ...part("slitsAbove", [
      pen(
        [
          [
            [-7.2, slits[0]![1]],
            [slits[0]![0] - 0.07, slits[0]![1]],
          ],
          [
            [slits[0]![0] + 0.07, slits[0]![1]],
            [slits[1]![0] - 0.07, slits[1]![1]],
          ],
          [
            [slits[1]![0] + 0.07, slits[1]![1]],
            [-4.4, slits[1]![1]],
          ],
        ],
        HUE.pale,
        0.08,
        "slitWall",
      ),
      dots([[...source, 0.15]], HUE.flame, { key: "faintLamp", ...BEHIND }),
      pen(
        [
          [
            [-7.2, 2.0],
            [-4.4, 2.0],
          ],
        ],
        HUE.white,
        0.07,
        "screenAbove",
      ),
      say("lampSays", "a faint lamp", [source[0], -3.02], "center", HUE.pale),
      say("slitSays", "two slits", [-7.2, -1.1], "left", HUE.pale),
      say("screenSays", "a screen", [-5.8, 2.28], "center", HUE.pale),
    ]),
    ...part(
      "wavesMeet",
      [
        pen(
          slits.flatMap((s) =>
            Array.from({ length: 6 }, (_, i) => {
              const r = 0.4 * (i + 1);
              // As far round as there is room, on either side.
              const from = libm.acos(clamp((-4.35 - s[0]) / r, -1, 0.99)) / DEG;
              const to = libm.acos(clamp((-7.25 - s[0]) / r, -0.99, 1)) / DEG;
              return arc(s, r, from, to);
            }),
          ),
          HUE.seems,
          0.025,
          "waveCrests",
        ),
      ],
      waves,
    ),
    ...part("landed", [
      fill("plate", [box(...PLATE)], "#1f242b"),
      dots(
        LANDS.slice(0, count).map((p) => [...p, 0.028] as const),
        HUE.flame,
        { key: "photonDots", ...BEHIND },
      ),
      say(
        "plateSays",
        "the screen, from the front",
        [PLATE[0], 2.6],
        "left",
        HUE.pale,
      ),
    ]),
    ...part("countSays", [
      say(
        "countNow",
        `${String(landedAt(saidAt(t))).replace("2000", "2,000")} photons`,
        [PLATE[2], 2.6],
        "right",
      ),
    ]),
    ...part(
      "waveSays",
      [
        pen([curve], HUE.white, 0.05, "likelyCurve"),
        say("curveSays", "how likely, by the wave", [mid, -1.65], "center"),
      ],
      waves,
    ),
    ...blocks.flatMap(([[key, heading, says, hue], plain], i) =>
      listed(key, heading, says, [2.65, tops[i]!], 4.8, hue, plain),
    ),
    ...titles("Is light a wave, or particles?", PHOTONS_SAID[saidAt(t)]!),
  ];
}

// ----- All of it --------------------------------------------------------------------------------------------------

const VIEW: Readonly<Record<LightView, (b: LightBuild) => readonly Element[]>> =
  { spectrum, sky, rainbow, bending, mirror, lens, color, photons };
/** Behind every step there is the same dark room, so that nothing flashes between two. */
const SILHOUETTE = ["darkRoom"] as const;
const INKED = ["room"] as const;
/**
 * The colors are what this is about, and each is shown on a ground of its
 * own, so they are as written in both themes (`held: false`): held off the
 * light page, white light would be gray, and off the dark one the Moon's
 * sky would be.
 */
export const drawLight = (b: LightBuild): Element[] => [
  group({ trueColor: true, scaleWidth: true }, [
    group(
      { key: "lightDrawn", held: false },
      lined(VIEW[b.shows](b), b.outline, SILHOUETTE, INKED),
    ),
  ]),
];
export const LIGHT_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function lightAnchors(b: LightBuild): Record<string, Vec> {
  const { step: t } = b;
  const near = (n: number): boolean => Math.abs(t - n) < 0.05;
  const since = (n: number): boolean => t > n - 0.05;
  const when = (yes: boolean, to: Record<string, Vec>): Record<string, Vec> =>
    yes ? to : {};
  switch (b.shows) {
    case "spectrum":
      return {
        ...when(near(0), { redWave: [-7.1, 1.75], violetWave: [-7.1, -0.4] }),
        ...when(since(1), {
          wholeSpectrum: [-7.0, lerp(1.2, 2.2, liftAt(t))],
          ...when(near(1) || near(2), {
            visibleSlice: near(1) ? [-1.8, 1.2] : [0, 0.7],
          }),
        }),
      };
    case "sky":
      return {
        ...when(t < 3.05, { lightChart: [-3.6, -0.2] }),
        ...when(t < 1.05, { theSky: [5, 1.5] }),
        ...when(near(1), { blueSky: [5, 1.2] }),
        ...when(near(2), { eyesSum: [1.3, 0.0] }),
        ...when(near(3), { redSunset: [3.8, -0.1] }),
        ...when(near(4), {
          desert: [-5, 1.5],
          moonSky: [0.5, 1.5],
          seaToo: [5.5, 1.5],
        }),
      };
    case "rainbow":
      return {
        ...when(near(0), {
          twoBows: [-6.6, 1.8],
          firstBow: along(WIDE_BOW.middle, toward(90), 41.9 * WIDE_BOW.degree),
          secondBow: along(WIDE_BOW.middle, toward(90), 51 * WIDE_BOW.degree),
        }),
        ...when(near(1) || near(2), { theDrop: [3.3, 0.4] }),
        ...when(near(1), {
          oneRay: [-7.3, ONE_DROP.at[1] + ONE_DROP.r * O.crowdAt(RED, 1)],
        }),
        ...when(near(2), {
          manyRays: [-7.3, ONE_DROP.at[1] + 0.04 * ONE_DROP.r],
        }),
        ...when(near(3), { lookingUp: [-6.3, -1.0] }),
        ...when(near(4), {
          onePerson: [-3.35, -0.75],
          otherPerson: [3.35, -0.75],
        }),
        ...when(near(5), {
          twoBows: [-7.1, 2.4],
          firstBow: along(LESS_BOW.middle, toward(90), 41.9 * LESS_BOW.degree),
          secondBow: along(LESS_BOW.middle, toward(90), 51 * LESS_BOW.degree),
          twoBounces: [4.95, 1.3],
        }),
      };
    case "bending":
      return {
        ...when(near(0), {
          brokenStraw: STRAW.top,
          waterBody: [-6.5, -2],
        }),
        ...when(near(1), {
          slowerWaves: [-9.2 + 6 * (0.62 / libm.cos(48 * DEG)), LEVEL],
        }),
        ...when(near(2), { noWayOut: [-5.9, -2.75] }),
        ...when(near(3), { thePrism: [-2.75, 0] }),
      };
    case "mirror":
      return {
        ...when(near(0), {
          candleSeen: [0, 0.5],
          theCandle: [-3, -0.3],
          itsImage: [3, -0.3],
        }),
        ...when(near(1), {
          frontAndBack: [-1.2, 0.75],
          personAbove: [-2.6, 0.75],
          personInMirror: [2.6, 0.75],
        }),
        ...when(near(2), { smoothAndRough: [-3.9, -0.35] }),
      };
    case "lens":
      return {
        lensItself: [0, LENS_Y],
        ...when(near(0), { toFocus: [FOCUS, LENS_Y] }),
        ...when(near(1) || near(2), {
          candleBefore: [-standsAt(t), LENS_Y - 0.3],
          candleImage: [
            O.imageAt(standsAt(t), FOCUS),
            LENS_Y + (0.3 * O.imageAt(standsAt(t), FOCUS)) / standsAt(t),
          ],
        }),
        ...when(near(3), {
          candleBefore: [-STANDS[3], LENS_Y - 0.3],
          magnifies: [-2.7, LENS_Y - 0.5],
          bigCandle: [-2.7, LENS_Y - 0.5],
        }),
      };
    case "color":
      return {
        ...when(near(0), {
          addingLight: [-3.78, 0.55],
          mixingInk: [3.78, 0.55],
        }),
        ...when(near(1), {
          sameApple: [-5.6, 0.4],
          whiteLamp: [-5.6, 0.4],
          greenLamp: [1.8, 0.4],
        }),
        ...when(near(2), { yellowTwice: [-5.5, 1.5] }),
      };
    default:
      return {
        slitsAbove: [-5.8, -0.75],
        landed: [0, 2.2],
        ...when(near(2), { waveSays: [-1.07, -1.9] }),
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("spectrum")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  redWave: `${MAIN}, at step 0`,
  violetWave: `${MAIN}, at step 0`,
  wholeSpectrum: `${MAIN}, from step 1`,
  visibleSlice: `${MAIN}, from step 1`,
  lightChart: `${IN("sky")} at step 1`,
  theSky: `${IN("sky")} at step 1`,
  blueSky: `${IN("sky")} at step 1`,
  eyesSum: `${IN("sky")} at step 2`,
  redSunset: `${IN("sky")} at step 3`,
  notTheSea: `${IN("sky")} at step 4`,
  desert: `${IN("sky")} at step 4`,
  moonSky: `${IN("sky")} at step 4`,
  seaToo: `${IN("sky")} at step 4`,
  theDrop: `${IN("rainbow")} at step 1`,
  oneRay: `${IN("rainbow")} at step 1`,
  manyRays: `${IN("rainbow")} at step 2`,
  lookingUp: `${IN("rainbow")} at step 3`,
  eachTheirOwn: `${IN("rainbow")} at step 4`,
  onePerson: `${IN("rainbow")} at step 4`,
  otherPerson: `${IN("rainbow")} at step 4`,
  twoBows: `${IN("rainbow")} at step 0`,
  firstBow: `${IN("rainbow")} at step 0`,
  secondBow: `${IN("rainbow")} at step 0`,
  twoBounces: `${IN("rainbow")} at step 5`,
  waterBody: `${IN("bending")} at step 0`,
  brokenStraw: `${IN("bending")} at step 0`,
  slowerWaves: `${IN("bending")} at step 1`,
  noWayOut: `${IN("bending")} at step 2`,
  thePrism: `${IN("bending")} at step 3`,
  theMirror: `${IN("mirror")} at step 0`,
  candleSeen: `${IN("mirror")} at step 0`,
  theCandle: `${IN("mirror")} at step 0`,
  itsImage: `${IN("mirror")} at step 0`,
  frontAndBack: `${IN("mirror")} at step 1`,
  personAbove: `${IN("mirror")} at step 1`,
  personInMirror: `${IN("mirror")} at step 1`,
  smoothAndRough: `${IN("mirror")} at step 2`,
  lensItself: IN("lens"),
  toFocus: `${IN("lens")} at step 0`,
  candleBefore: `${IN("lens")} at step 1`,
  candleImage: `${IN("lens")} at step 1`,
  magnifies: `${IN("lens")} at step 3`,
  bigCandle: `${IN("lens")} at step 3`,
  addingLight: `${IN("color")} at step 0`,
  mixingInk: `${IN("color")} at step 0`,
  sameApple: `${IN("color")} at step 1`,
  whiteLamp: `${IN("color")} at step 1`,
  greenLamp: `${IN("color")} at step 1`,
  yellowTwice: `${IN("color")} at step 2`,
  slitsAbove: IN("photons"),
  landed: IN("photons"),
  wavesMeet: `${IN("photons")} at step 2`,
  waveSays: `${IN("photons")} at step 2`,
};

const props = z.object({
  asset: z.string().optional(),
  /** "spectrum" light as a wave, and all its kinds from gamma rays to radio; "sky" why the sky is blue and a sunset red; "rainbow" from one drop to two bows; "bending" a straw in water, why light bends, light that can't get out, a prism; "mirror" what a mirror does, and what paper does; "lens" its focus, its image, and a magnifier; "color" lights added, inks mixed, an apple under four lamps, and a screen's yellow; "photons" light one photon at a time. */
  shows: z.enum(LIGHT_VIEWS).default("spectrum"),
  /** "spectrum": 0 two waves, 1 every kind of light, 2 the part we see. "sky": 0 sunlight, 1 what air turns aside, 2 why not violet, 3 sunset, 4 not the sea. "rainbow": 0 the bow as you see it, 1 one ray, 2 many, 3 what you see, 4 each their own, 5 the second bow. "bending": 0 a straw, 1 why, 2 no way out, 3 a prism. "mirror": 0 a candle, 1 left and right, 2 paper. "lens": 0 the focus, 1 an image, 2 nearer, 3 a magnifier. "color": 0 lights and inks, 1 an apple, 2 a screen. "photons": 0 20 of them, 1 200, 2 2,000. Animate it a step at a time; the last as it comes. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): LightBuild {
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

export const Light = component({
  describe:
    "Light: its waves and spectrum, the blue sky, rainbows, bending, mirrors, lenses, mixing colors, and photons.",
  props,
  presets: "asset",
  render: (p: Props) => drawLight(buildOf(p)),
  anchors: (p: Props) => lightAnchors(buildOf(p)),
  bounds: () => LIGHT_BOUNDS,
  absent: (p: Props) => {
    const drawn = drawnKeys(drawLight(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !drawn.has(k)),
    );
  },
});
