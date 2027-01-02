/**
 * Galaxies and the universe (notebooks/assets.md, "Galaxies and the Big
 * Bang"), in nine views, by "shows":
 *
 * - "home": the Milky Way from above, from the side, and as a band across
 *   our sky (0 to 2);
 * - "far": a walk outward from the Earth to the edge of what can be seen,
 *   one scale at a time (0 to 7);
 * - "kinds": five kinds of galaxies, Andromeda, and whether it and the
 *   Milky Way will meet (0 to 2);
 * - "grows": how we know that the universe grows, the stretching of light,
 *   why it has no center, and what doesn't grow (0 to 3);
 * - "began": the Big Bang, which was everywhere, and its time line, each
 *   part with how sure it is (0 to 1);
 * - "glow": the light left over from it: a map, its color, and how its
 *   spots became galaxies (0 to 2);
 * - "dark": what calls for dark matter and dark energy, and an argument
 *   about a number (0 to 3);
 * - "unknown": what isn't known (0).
 *
 * The points on the charts, the map of the glow and the galaxies' shapes
 * are measured (cosmos-data.ts, galaxy-art.ts), and the curves are worked
 * out (cosmos-laws.ts).
 */

import { lined } from "./cell-draw.ts";
import { dots, facets, hoops, ramp, strokes } from "./cell-geom.ts";
import { shown } from "./child-side.ts";
import { component, z } from "./component.ts";
import * as D from "./cosmos-data.ts";
import * as L from "./cosmos-laws.ts";
import { AXIS, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, mix, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import { plate } from "./force-art.ts";
import * as G from "./galaxy-art.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";
import { world } from "./world-flat.ts";

export const COSMOS_VIEWS = [
  "home",
  "far",
  "kinds",
  "grows",
  "began",
  "glow",
  "dark",
  "unknown",
] as const;
export type CosmosView = (typeof COSMOS_VIEWS)[number];
export const LAST: Readonly<Record<CosmosView, number>> = {
  home: 2,
  far: 7,
  kinds: 2,
  grows: 3,
  began: 1,
  glow: 2,
  dark: 3,
  unknown: 0,
};

export const HUE = {
  night: "#1c2b45",
  pale: "#e8ecf4",
  dim: "#aab6cf",
  sun: "#ffd25a",
  hubble: "#d1553d",
  now: "#4a86c8",
  mark: "#d1495b",
  plain: "#7f77c0",
  dark: "#6a5fb0",
  matter: "#4f9a5e",
  stars: "#e0942f",
  sure: "#4f9a5e",
  likely: "#d9962f",
  open: "#8a7fb8",
  hot: "#d1553d",
} as const;
const SMALL = 0.25;
const TAU = 2 * Math.PI;
/** On its own ground, the night, so its colors are exact in both themes. */
const OWN = { held: false } as const;
const BEHIND = { container: false } as const;
type Align = "left" | "center" | "right";

// ----- Words ------------------------------------------------------------------------------------------

type Said = readonly [string, string, string];
const SAID: Readonly<Record<CosmosView, readonly Said[]>> = {
  home: [
    [
      "We live in the Milky Way",
      "A galaxy is a great many stars, with gas and dust, held together by their own gravity. This one is ours.",
      "Nobody has ever seen it from outside. This is worked out from within, by measuring how far its stars are.",
    ],
    [
      "From the side it is thin",
      "The same stars, seen from its edge. Nearly all of them keep to a flat disk, with a round, older middle.",
      "The Sun is inside the disk, a little more than halfway out, and goes around with the rest.",
    ],
    [
      "That is why we see a band across the sky",
      "The same stars again, as they stand in the sky of someone by the Sun. This oval is the whole sky at once.",
      "Look along the disk, and there are stars behind stars behind stars. Look up out of it, and there are few.",
    ],
  ],
  far: [
    [
      "The Earth",
      "Start at home. This window is 25,000 kilometers wide, and light crosses it in a twelfth of a second.",
      "Each step from here goes much farther out than the last. Nothing is moved: the window only gets wider.",
    ],
    [
      "As far as people have been",
      "The Moon goes around 384,400 kilometers away. Light takes 1.3 seconds, and the astronauts took three days.",
      "The Earth is the blue dot in the middle, at its true size beside the Moon's path.",
    ],
    [
      "The planets of the Sun",
      "Neptune goes around 30 times as far from the Sun as we do. Its light reaches us after four hours.",
      "The Earth's own path is the small ring close to the middle.",
    ],
    [
      "The nearest stars",
      "Now the whole Solar System is far too small to see. The nearest star to the Sun is 4.2 light-years away.",
      "A light-year is as far as light goes in a year, 9.5 trillion kilometers. Between the stars there's almost nothing.",
    ],
    [
      "Our galaxy",
      "Over 100,000 light-years of stars. All those you can see by eye are in a small patch around the Sun.",
      "The Sun is the ringed dot. There are 100 billion stars or more, and nobody has counted them.",
    ],
    [
      "The galaxies near us",
      "Andromeda is 2.5 million light-years away. Its light set out long before there were people like us.",
      "It is the farthest thing most eyes can see without help. Dozens of small galaxies go along with the two.",
    ],
    [
      "A web of galaxies",
      "Every dot is now a whole galaxy. They gather in clusters and long threads, with great empty spaces between.",
      "The nearest big cluster, in Virgo, is 54 million light-years away. This web is a model of ours, not a map.",
    ],
    [
      "As far as we can see",
      "The oldest light set out 13.8 billion years ago. The places it came from are 46 billion light-years off by now,",
      "since space has grown while the light was coming. It is the edge of our view. We see no sign that it all ends there.",
    ],
  ],
  kinds: [
    [
      "Galaxies come in a few kinds",
      "Astronomers sort them by shape. Here are five to look up, each as flat and as tightly wound as it was measured.",
      "The blue is young, hot stars, which die soon. A galaxy with no gas left makes no new ones, and turns yellow.",
    ],
    [
      "Andromeda, our big neighbor",
      "It is a spiral like ours, seen tilted, 2.5 million light-years away. In a dark sky you can see it by eye.",
      "For their size, galaxies are close together: only some 20 Milky Ways would fit in between.",
    ],
    [
      "Will Andromeda and the Milky Way meet?",
      "They are falling toward each other. If they meet, it looks like this, over billions of years.",
      "Hardly any two stars would hit, since stars are so far apart. But it is about as likely that they never merge.",
    ],
  ],
  grows: [
    [
      "How we know that the universe is growing",
      "The farther a galaxy is, the faster it goes away. Georges Lemaître got this from Einstein's theory in 1927,",
      "and Edwin Hubble showed it in 1929. His distances were wrong, though: the galaxies are some seven times farther.",
    ],
    [
      "Light is stretched on its way: the redshift",
      "Hydrogen gives off light of just these colors, everywhere. From far galaxies they arrive longer, so redder.",
      "The light was stretched along with space. So its color tells how much the universe has grown since it set out.",
    ],
    [
      "It has no center",
      "The same galaxies twice. From ours, all the others go away, the far ones fastest, as if we were the middle.",
      "But someone in any other galaxy sees just the same. Everything gets farther from everything else.",
    ],
    [
      "What grows, and what doesn't",
      "The space between far galaxies grows. Whatever is held together keeps its size: by gravity, or by its own stuff.",
      "So you don't grow with it, nor do rulers, planets or galaxies. There are only ever more gaps between them.",
    ],
  ],
  began: [
    [
      "The Big Bang happened everywhere",
      "Run the growing backward: everything was closer together, thicker and hotter. That is what the Big Bang was.",
      "It wasn't an explosion at some place in empty space. There was no outside, and every place was in it.",
    ],
    [
      "From then until now, and how sure we are",
      "The line goes by powers of ten, so the first instant gets as much room as all the time since.",
      "From the first second on, it is checked by what is still there today. Before that, we know less and less.",
    ],
  ],
  glow: [
    [
      "The oldest light there is",
      "For its first 380,000 years the universe was a glowing fog. Then it cleared, and that light is still arriving.",
      "It comes from all over the sky. This is a real map of it: red is warmer, blue cooler, by 1 part in some 50,000.",
    ],
    [
      "It glows exactly like something hot",
      "Anything warm glows with its own mix of colors, by Planck's law. Here is that law, and the glow as measured.",
      "It fits for one temperature alone, 2.725 degrees above absolute zero. It is the best evidence for a hot beginning.",
    ],
    [
      "From faint spots to galaxies",
      "The spots are places a little thicker than the rest. Their gravity drew more in, and that drew in still more.",
      "So almost perfect evenness became a web, with galaxies along its threads.",
    ],
  ],
  dark: [
    [
      "Andromeda turns too fast for what we can see",
      "Far from its middle there are few stars, so things there should go around slowly, as Neptune does.",
      "They don't. Something unseen must be pulling as well. We call it dark matter, and there's far more of it.",
    ],
    [
      "What the universe is made of",
      "Everything we have ever touched or seen, all stars and gas and people, is the small green part.",
      "Nobody knows what the other two are. Their names are labels for what is missing, and not answers.",
    ],
    [
      "It grows faster and faster",
      "Far supernovae look dimmer than they would if gravity only slowed the growing. So they are farther away.",
      "For about six billion years something has been speeding it up. We call that dark energy.",
    ],
    [
      "An argument that isn't settled",
      "How fast does it grow today? Worked out from the oldest light, and measured with stars, it isn't the same.",
      "Either someone has missed something, or the universe has something in it that we don't know about.",
    ],
  ],
  unknown: [
    [
      "What nobody knows yet",
      "Nearly all we know of this was found in the last hundred years, and the biggest questions are still open.",
      "Some may be answered by people who are in school now.",
    ],
  ],
};
const only = (step: number, k: number, last: number): number =>
  (k === 0 ? 1 : ramp(step, k - 0.35, k - 0.05)) *
  (k === last ? 1 : 1 - ramp(step, k + 0.3, k + 0.6));
const written = ({ shows, step }: CosmosBuild): Element[] =>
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
  size = 0.27,
  align: Align = "left",
  fill: string = AXIS,
): Element =>
  group(
    { key },
    said.flatMap((s, i) =>
      s === ""
        ? []
        : [word(`line${i}`, s, [x, y - i * (size + 0.09)], size, align, fill)],
    ),
  );
const figures = (v: number, places = 0): string =>
  v
    .toLocaleString("en-US", {
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    })
    .replace(/^-0$/, "0");
/** A number to two figures. */
const near = (v: number): number => {
  const p = libm.pow(10, 1 - Math.floor(libm.log10(v)));
  return Math.round(v * p) / p;
};
/** Words on the night. */
const lit = (
  key: string,
  s: string,
  where: Vec,
  size: number = SMALL,
  align: Align = "center",
  fill: string = HUE.pale,
): Element => text(s, { key, at: where, size, fill, align });

// ----- Grounds, charts and arrows ------------------------------------------------------------------------

type Box4 = readonly [x0: number, y0: number, x1: number, y1: number];
/** A piece of the night with faint far galaxies in it, none of them where `clear` says. */
const night = (
  key: string,
  [x0, y0, x1, y1]: Box4,
  many: number,
  seed: number,
  clear: (x: number, y: number) => boolean = () => false,
): Element =>
  group({ key, ...OWN }, [
    plate(
      "sky",
      [box(x0, y0, x1, y1)],
      linear(
        [x0, y1],
        [x1, y0],
        [
          [0, "#22355a"],
          [0.5, HUE.night],
          [1, "#1a2841"],
        ],
      ),
    ),
    dots(
      Array.from(
        { length: many },
        (_, i) =>
          [
            lerp(x0 + 0.06, x1 - 0.06, hashed(i, seed)),
            lerp(y0 + 0.06, y1 - 0.06, hashed(i, seed + 1)),
            0.008 + 0.014 * libm.pow(hashed(i, seed + 2), 4),
          ] as const,
      ).filter(([x, y]) => !clear(x, y)),
      "#c9d5ec",
      { key: "farOnes", opacity: 0.8, ...BEHIND },
    ),
  ]);
/** An arrow along a line, its head at the end. */
const arrow = (
  key: string,
  from: Vec,
  to: Vec,
  color: string,
  width = 0.06,
): Element[] => {
  const d = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (d < 0.05) {
    return [];
  }
  const [u, v] = [(to[0] - from[0]) / d, (to[1] - from[1]) / d];
  const h = Math.min(3 * width, 0.6 * d);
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
      width,
      { key, stroke: color },
    ),
  ];
};
export interface Chart {
  readonly x: readonly [from: number, to: number, at0: number, at1: number];
  readonly y: readonly [from: number, to: number, at0: number, at1: number];
}
export const onX = ({ x: [a, b, p, q] }: Chart, v: number): number =>
  lerp(p, q, (v - a) / (b - a));
export const onY = ({ y: [a, b, p, q] }: Chart, v: number): number =>
  lerp(p, q, (v - a) / (b - a));
export const on = (c: Chart, x: number, y: number): Vec => [
  onX(c, x),
  onY(c, y),
];
/** A chart's axes, with marks and their words. */
const axes = (
  c: Chart,
  xs: readonly (readonly [number, string])[],
  ys: readonly (readonly [number, string])[],
  xName: string,
  yName: string,
): Element[] => [
  lines(
    ys
      .filter(([v]) => v !== c.y[0])
      .map(([v]): Vec[] => [
        [c.x[2], onY(c, v)],
        [c.x[3], onY(c, v)],
      ]),
    0.014,
    { key: "grid", opacity: 0.55 },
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
          [(c.x[2] + c.x[3]) / 2, c.y[2] - 0.66],
          SMALL,
        ),
      ]),
  ...(yName === ""
    ? []
    : [word("upName", yName, [c.x[2] - 0.6, c.y[3] + 0.2], SMALL, "left")]),
];

export interface CosmosBuild {
  readonly shows: CosmosView;
  readonly step: number;
  readonly t: number;
  readonly out: number;
  readonly stretch: number;
  readonly size: number;
  readonly kelvins: number;
  readonly halo: number;
  readonly outline: string | undefined;
}

// ----- "home" -------------------------------------------------------------------------------------------

const KPC = L.PARSEC * 1000;
const PANEL: Box4 = [-7.45, -2.98, 1.35, 2.82];
/** The Milky Way's picture: its middle, and how long a kiloparsec is. */
export const WAY = { at: [-3.05, 0.02] as Vec, kpc: 0.178 } as const;
const tiltAt = (step: number): number => 90 * ramp(step, 0.15, 0.95);
/** How long a kiloparsec is at a step: the view comes closer as the disk turns its edge to us. */
export const wayScale = (step: number): number =>
  lerp(WAY.kpc, 0.245, ramp(step, 0.15, 0.95));
/** How far the disk is turned about its middle, so that from the side the Sun stands off to one side. */
const spinAt = (step: number): number => 62 * ramp(step, 0.15, 0.95);
/** Where a place on the disk is in the picture at a step. */
export const inWay = ([x, y]: Vec, step: number): Vec => {
  const k = wayScale(step);
  const turn = (spinAt(step) * Math.PI) / 180;
  const [c, s] = [libm.cos(turn), libm.sin(turn)];
  return [
    WAY.at[0] + k * (x * c - y * s),
    WAY.at[1] + k * (x * s + y * c) * libm.cos((tiltAt(step) * Math.PI) / 180),
  ];
};
/** The arms' names, each with how far around from the Sun its line meets the arm, where that was measured. */
const ARM_NAMES = [
  ["Scutum arm", 1, 66],
  ["Sagittarius arm", 2, 62],
  ["Perseus arm", 4, 66],
  ["Outer arm", 0, -296],
] as const;
const onArm = (k: number, turned: number): Vec => {
  const a = G.ARMS[k]!;
  const pitch = turned <= a.bend ? a.before : a.after;
  return G.placed(
    a.out *
      libm.exp(
        ((-(turned - a.bend) * Math.PI) / 180) *
          libm.tan((pitch * Math.PI) / 180),
      ),
    turned,
  );
};
/** How long the Sun takes to go around, in millions of years, at 236 kilometers a second. */
export const SUN_YEAR = ((TAU * G.SUN_OUT) / 236) * 977.79;
const wayFrom = ({ step }: CosmosBuild): Element[] => {
  const tilt = tiltAt(step);
  const sun = inWay(G.placed(G.SUN_OUT, 0), step);
  const k = wayScale(step);
  const named_ = 1 - ramp(step, 0.05, 0.3);
  const side = ramp(step, 0.75, 1);
  return shown("way", step <= 1 ? 1 : only(step, 1, 2), () => [
    night("wayNight", PANEL, 110, 1601),
    group({ key: "theWay", clip: PANEL, ...OWN }, [
      G.galaxy("milkyWay", G.MILKY_WAY, {
        at: WAY.at,
        size: k * G.MILKY_WAY.reach,
        tilt,
        spin: spinAt(step),
      }),
    ]),
    ...shown("armNames", named_, () =>
      ARM_NAMES.flatMap(([s, k, turned], i) => {
        const y = 0.85 - 0.5 * i;
        const to = inWay(onArm(k, turned), 0);
        return [
          lines([[[[-5.8, -5.42, -5.72, -6.02][i]!, y + 0.09], to]], 0.02, {
            key: `armLine${i}`,
            stroke: HUE.pale,
          }),
          dots([[...to, 0.05]], HUE.pale, { key: `armDot${i}` }),
          lit(`arm${i}`, s, [-7.3, y], SMALL, "left"),
        ];
      }),
    ),
    group({ key: "theSun", ...OWN }, [
      hoops([[...sun, 0.13]], HUE.sun, 0.035, { key: "ring" }),
      dots([[...sun, 0.045]], "#ffffff", { key: "dot" }),
      lit(
        "says",
        "the Sun",
        [sun[0] + 0.24, sun[1] - 0.34],
        0.28,
        "left",
        HUE.sun,
      ),
    ]),
    ...shown("thin", side, () => [
      lit("middleSays", "the middle", [WAY.at[0], 1.0], 0.28),
      lit("diskSays", "the disk", [WAY.at[0] - 2.4, 0.42], 0.28),
    ]),
    group({ key: "wayScale", ...OWN }, [
      lines(
        [
          [
            [-7.1, -2.62],
            [-7.1 + (25_000 / KPC) * k, -2.62],
          ],
        ],
        0.045,
        { key: "bar", stroke: HUE.pale },
      ),
      lit("says", "25,000 light-years", [-7.1, -2.5], SMALL, "left"),
    ]),
    ...shown("wayFacts", named_, () => [
      told(
        "facts",
        [
          "Across: over 100,000 light-years.",
          "Stars: 100 billion or more.",
          "",
          "We are 27,000 light-years from the",
          "middle, by a small arm of our own.",
          "We go around it at 236 kilometers a",
          "second, once in some 210 million years.",
          "",
          "The blue arms are where new stars",
          "are made. The yellow bar across the",
          "middle is mostly old ones.",
          "",
          "The far side is the least sure: the",
          "middle is in the way.",
        ],
        [1.7, 2.45],
      ),
    ]),
    ...shown("sideFacts", side, () => [
      told(
        "facts",
        [
          "The disk of old stars is some 2,000",
          "light-years thick, and over 100,000",
          "wide. A pancake that flat and 30",
          "centimeters wide would be about half",
          "a centimeter thick.",
          "",
          "A thin layer of dust lies in the disk",
          "and hides what is behind it. That is",
          "the dark line.",
          "",
          "So to see the middle, telescopes use",
          "infrared and radio, which go through.",
        ],
        [1.7, 2.45],
      ),
    ]),
    note(
      "how",
      "Arms and the Sun's place: Reid 2019. Bar and thickness: Bland-Hawthorn 2016. A dot is for many millions of stars.",
    ),
  ]);
};
export const OVAL = { at: [-2.55, 0.12] as Vec, half: 4.75 } as const;
const ovalAt = (along: number, above: number): Vec => {
  const [x, y] = G.onOval(along, above);
  return [OVAL.at[0] + OVAL.half * x, OVAL.at[1] + OVAL.half * y];
};
const SKY_HUES = {
  old: "#e8c79a",
  pale: "#dfe6f6",
  blue: "#a8c6ff",
  pink: "#f58aa8",
  gold: "#ffdca8",
} as const;
const band = ({ step }: CosmosBuild): Element[] =>
  shown("band", only(step, 2, 2), () => {
    const all = G.skyStars();
    return [
      group({ key: "wholeSky", ...OWN }, [
        path(P.ellipse(OVAL.at[0], OVAL.at[1], OVAL.half, OVAL.half / 2), {
          key: "oval",
          fill: linear(
            [0, OVAL.at[1] + OVAL.half / 2],
            [0, OVAL.at[1] - OVAL.half / 2],
            [
              [0, "#1a2842"],
              [0.38, "#1e2d4b"],
              [0.5, "#35446a"],
              [0.62, "#1e2d4b"],
              [1, "#1a2842"],
            ],
          ),
          stroke: null,
        }),
        // All the stars too faint to be drawn one by one, as a soft light.
        ...[
          [13, 0.07],
          [9, 0.1],
          [6, 0.13],
          [3.5, 0.16],
        ].map(([up, much], i) =>
          plate(
            `soft${i}`,
            [
              [
                ...Array.from({ length: 37 }, (_, n): Vec =>
                  ovalAt(
                    -180 + 10 * n,
                    up! *
                      (0.75 +
                        0.25 * libm.cos(((-180 + 10 * n) * Math.PI) / 180) +
                        0.12 * libm.sin(0.9 * n)),
                  ),
                ),
                ...Array.from({ length: 37 }, (_, n): Vec =>
                  ovalAt(
                    180 - 10 * n,
                    -up! *
                      (0.75 +
                        0.25 * libm.cos(((180 - 10 * n) * Math.PI) / 180) +
                        0.12 * libm.sin(1.3 * n)),
                  ),
                ),
              ],
            ],
            "#c3cdec",
            { opacity: much, ...BEHIND },
          ),
        ),
        group({ key: "middleGlow", at: [...OVAL.at], scale: [1, 0.36] }, [
          path(P.circle(0, 0, 2.3), {
            key: "glow",
            fill: radial([0, 0], 2.3, [
              [0, "#ffe0aacc"],
              [0.3, "#e8c29a66"],
              [1, "#a0a8d000"],
            ]),
            stroke: null,
            ...BEHIND,
          }),
        ]),
        ...(Object.keys(SKY_HUES) as (keyof typeof SKY_HUES)[]).map((kind) =>
          path(
            all
              .filter((s) => s.kind === kind)
              .flatMap(({ at, far }) => {
                // A near star looks brighter, so it is drawn larger.
                const r = 0.011 + 0.014 / (1 + far * far * 0.5);
                const [x, y] = [
                  OVAL.at[0] + OVAL.half * at[0],
                  OVAL.at[1] + OVAL.half * at[1],
                ];
                return G.tiny(x, y, r);
              }),
            { key: kind, fill: SKY_HUES[kind], stroke: null, ...BEHIND },
          ),
        ),
      ]),
      ...[
        ["towardMiddle", "toward the middle", 0, -23],
        ["upOut", "up, out of the disk", 0, 62],
        ["downOut", "down, out of the disk", 0, -62],
      ].map(([k, s, a, b]) =>
        lit(
          String(k),
          String(s),
          [
            ovalAt(Number(a), Number(b))[0],
            ovalAt(Number(a), Number(b))[1] - 0.08,
          ],
          0.27,
        ),
      ),
      told(
        "facts",
        [
          "Nobody placed the band. It is",
          "what this galaxy's stars make",
          "when they are seen from where",
          "the Sun is.",
          "",
          "To see it you need a dark night,",
          "far from city lights. It looks",
          "like spilled milk, and that is",
          "how it got its name.",
          "",
          "From the south of the Earth",
          "the middle is high in the sky.",
        ],
        [2.65, 2.2],
      ),
      note(
        "how",
        "Worked out from the stars in the steps before. Nearer ones are larger. The dust that cuts dark gaps in the real band is left out.",
      ),
    ];
  });

// ----- "far" --------------------------------------------------------------------------------------------

/** How wide the window is at each step, as the power of ten of meters from its middle to its edge, and what is there. */
export const STOPS = [
  { key: "theEarth", out: 7.097, name: "the Earth" },
  { key: "theMoon", out: 8.7, name: "the Moon" },
  { key: "thePlanets", out: 12.75, name: "the planets" },
  { key: "nearStars", out: 17.05, name: "the nearest stars" },
  { key: "homeGalaxy", out: 20.93, name: "our galaxy" },
  { key: "nearGalaxies", out: 22.5, name: "the near galaxies" },
  { key: "theWeb", out: 24.05, name: "a web of galaxies" },
  { key: "theEdge", out: 26.69, name: "the edge of our view" },
] as const;
const PORT: Box4 = [-7.45, -2.98, -1.65, 2.82];
export const MID: Vec = [-4.55, -0.08];
const HALF = 2.9;
export const LY = 9.4607e15;
/** How long something so many meters away is in the picture, in a window so wide. */
export const inWindow = (meters: number, out: number): number =>
  HALF * libm.pow(10, libm.log10(meters) - out);
const AU = 1.495_98e11;
const ORBITS = [0.387, 0.723, 1, 1.524, 5.203, 9.537, 19.19, 30.07] as const;
const STARS_NEAR = [
  ["Proxima Centauri", 4.25, 205],
  ["Sirius", 8.6, 328],
] as const;
/** Where we are put in the model web, in steps of its grid from its middle: in a thread, as we are in ours. */
const US = [0, 0] as const;
/** What is at one stop, drawn at its own scale about the middle. */
const stopArt = (i: number): Element[] => {
  const out = STOPS[i]!.out;
  const at = (meters: number): number => inWindow(meters, out);
  const dot = (key: string, c: Vec, r: number, fill: string) =>
    dots([[...c, r]], fill, { key });
  switch (i) {
    case 0:
      return [
        world({ key: "earthHere", name: "earth", at: [0, 0], r: at(6.371e6) }),
      ];
    case 1: {
      const r = at(3.844e8);
      const m: Vec = [0.71 * r, 0.704 * r];
      return [
        hoops([[0, 0, r]], HUE.dim, 0.025, { key: "moonPath" }),
        dot("earthDot", [0, 0], Math.max(0.045, at(6.371e6)), "#5f9fe0"),
        dots([[...m, 0.12]], "#c9c6bf", { key: "moonHere" }),
        dots(
          [
            [m[0] - 0.04, m[1] + 0.03, 0.03],
            [m[0] + 0.03, m[1] - 0.03, 0.022],
          ],
          "#a09c94",
          { key: "moonSeas", ...BEHIND },
        ),
        lit("moonSaid", "the Moon", [m[0] - 0.25, m[1] - 0.1], 0.27, "right"),
        lit("earthSaid", "the Earth", [0.15, -0.1], 0.27, "left"),
      ];
    }
    case 2:
      return [
        hoops(
          ORBITS.map((a) => [0, 0, at(a * AU)] as const),
          HUE.dim,
          0.02,
          { key: "paths" },
        ),
        hoops([[0, 0, at(AU)]], "#5f9fe0", 0.03, { key: "ourPath" }),
        dot("sunHere", [0, 0], 0.05, HUE.sun),
        dots(
          ORBITS.slice(4).map((a, k) => {
            const turn = 1.1 + 1.9 * k;
            return [
              at(a * AU) * libm.cos(turn),
              at(a * AU) * libm.sin(turn),
              0.065,
            ] as const;
          }),
          "#dcc9a6",
          { key: "giants" },
        ),
        lit("neptuneSaid", "Neptune", [0, at(30.07 * AU) + 0.1], 0.27),
        lit("jupiterSaid", "Jupiter", [0, at(5.203 * AU) + 0.09], SMALL),
      ];
    case 3:
      return [
        path(P.circle(0, 0, 0.5), {
          key: "sunGlow",
          fill: radial([0, 0], 0.5, [
            [0, "#ffe9a8cc"],
            [0.3, "#ffd25a44"],
            [1, "#ffd25a00"],
          ]),
          stroke: null,
          ...BEHIND,
        }),
        dot("sunHere", [0, 0], 0.075, HUE.sun),
        lit("sunSaid", "the Sun", [0, 0.24], 0.27),
        ...STARS_NEAR.flatMap(([s, ly, turn], k) => {
          const r = at(ly * LY);
          const c: Vec = [
            r * libm.cos((turn * Math.PI) / 180),
            r * libm.sin((turn * Math.PI) / 180),
          ];
          return [
            dot(
              `star${k}`,
              c,
              k === 0 ? 0.05 : 0.09,
              k === 0 ? "#f2a07a" : "#cfe0ff",
            ),
            lit(`starSaid${k}`, s, [c[0], c[1] - 0.37], 0.27),
          ];
        }),
      ];
    case 4: {
      const k = at(KPC * LY);
      const sun = G.placed(G.SUN_OUT, 0);
      return [
        // The Sun stays in the middle of the window, as it was, and the galaxy is around it.
        G.galaxy("galaxyHere", G.MILKY_WAY, {
          at: [-k * sun[0], -k * sun[1]],
          size: k * G.MILKY_WAY.reach,
          share: 0.75,
          bold: 1.15,
        }),
        hoops([[0, 0, 0.1]], HUE.sun, 0.03, {
          key: "sunRing",
        }),
        lit("sunSaid", "the Sun", [0.2, -0.32], 0.27, "left", HUE.sun),
      ];
    }
    case 5: {
      const big = 5;
      const size = (ly: number): number => big * at((ly / 2) * LY);
      const a: Vec = [at(2.5e6 * LY) * 0.77, at(2.5e6 * LY) * 0.64];
      const m33: Vec = [at(2.9e6 * LY) * 0.93, at(2.9e6 * LY) * 0.22];
      return [
        G.galaxy("usHere", G.MILKY_WAY, {
          at: [0, 0],
          size: size(110_000),
          share: 0.3,
          bold: 2.6,
          tilt: 35,
        }),
        G.galaxy("andromedaHere", G.OTHERS.andromeda, {
          at: a,
          size: size(150_000),
          share: 0.3,
          bold: 2.6,
          tilt: 74,
          turn: 38,
        }),
        G.galaxy("m33Here", G.OTHERS.m101, {
          at: m33,
          size: size(60_000),
          share: 0.15,
          bold: 3.4,
          tilt: 50,
          turn: 20,
        }),
        dots(
          Array.from({ length: 34 }, (_, k) => {
            const host = k % 2 === 0 ? ([0, 0] as const) : a;
            const turn = TAU * hashed(k, 1701);
            const r = 0.24 + 0.75 * hashed(k, 1702);
            return [
              host[0] + r * libm.cos(turn),
              host[1] + r * libm.sin(turn),
              0.016 + 0.014 * hashed(k, 1703),
            ] as const;
          }),
          "#cdd7ee",
          { key: "dwarfs", ...BEHIND },
        ),
        lit("usSaid", "the Milky Way", [0, -0.62], 0.27),
        lit("andromedaSaid", "Andromeda", [a[0] - 0.1, a[1] + 0.52], 0.27),
      ];
    }
    case 6:
    case 7: {
      const { across, up } = L.WEB;
      const all = L.webAt(1);
      const rim = at(46.1e9 * LY);
      // For the widest window, the same web twice, once turned around, so that it fills the circle.
      const fine = i === 7 ? 0.063 : 0.138;
      const more: Vec[] =
        i === 7
          ? all.flatMap(([x, y]): Vec[] => [
              [fine * (x - across / 2), fine * (y - 1)],
              [-fine * (x - across / 2 + 9), -fine * (y - 1)],
            ])
          : all.map(([x, y]): Vec => [
              fine * (x - across / 2 + US[0]),
              fine * (y - up / 2 + US[1]),
            ]);
      return [
        ...(i === 7
          ? [
              path(P.circle(0, 0, rim), {
                key: "view",
                fill: radial([0, 0], rim, [
                  [0, "#26365c"],
                  [0.72, "#1f2d4e"],
                  [0.9, "#44313c"],
                  [0.97, "#a65a34"],
                  [1, "#f0a050"],
                ]),
                stroke: null,
              }),
            ]
          : []),
        path(
          more
            .filter(
              ([x, y], k) =>
                // Cut round, and thinner toward its rim, so that no edge shows while it is small.
                Math.hypot(x, y) <
                (i === 7 ? 0.9 * rim : 4.25 - 0.9 * hashed(k, 1712)),
            )
            .flatMap(([x, y], k) => {
              const r =
                (i === 7 ? 0.007 : 0.014) * (0.6 + 0.9 * hashed(k, 1711));
              return G.tiny(x, y, r);
            }),
          {
            key: "galaxies",
            fill: i === 7 ? "#b9c8ea" : "#d3ddf4",
            stroke: null,
            ...BEHIND,
          },
        ),
        hoops([[0, 0, 0.1]], HUE.sun, 0.03, { key: "usRing" }),
        lit("usSaid", "us", [0.17, -0.1], 0.28, "left", HUE.sun),
      ];
    }
    default:
      return [];
  }
};
/** How long light takes to go from the middle of a window to its edge, in words. */
export const lightTakes = (out: number): string => {
  const s = libm.pow(10, out) / 2.997_924_58e8;
  const say = (v: number, unit: string): string => {
    const n = v.toLocaleString("en-US", { maximumSignificantDigits: 2 });
    return `${n} ${unit}${n === "1" ? "" : "s"}`;
  };
  const year = 3.155_76e7;
  return s < 0.1
    ? say(1000 * s, "thousandth") + " of a second"
    : s < 90
      ? say(s, "second")
      : s < 5400
        ? say(s / 60, "minute")
        : s < 172_800
          ? say(s / 3600, "hour")
          : s < 2 * year
            ? say(s / 86_400, "day")
            : s < 1e6 * year
              ? say(s / year, "year")
              : s < 1e9 * year
                ? say(s / year / 1e6, "million year").replace(
                    /million years?/,
                    "million years",
                  )
                : say(s / year / 1e9, "billion year").replace(
                    /billion years?/,
                    "billion years",
                  );
};
const scaledAt = (at: Vec | readonly number[] | undefined, by: number): Vec => [
  (at?.[0] ?? 0) * by,
  (at?.[1] ?? 0) * by,
];
const walk = ({ out }: CosmosBuild): Element[] => {
  const here = STOPS.reduce(
    (best, s, i) =>
      Math.abs(s.out - out) < Math.abs(STOPS[best]!.out - out) ? i : best,
    0,
  );
  const rung = (i: number): number => 2.35 - 0.52 * i;
  return [
    night("outside", PORT, 90, 1611),
    group({ key: "window", clip: PORT, ...OWN }, [
      // Where we are, all the way.
      ...(out > 8.9 && out < 20.4
        ? [dots([[...MID, 0.035]], HUE.sun, { key: "us", ...BEHIND })]
        : []),
      ...STOPS.flatMap(({ key, out: own }, i) => {
        const scale = libm.pow(10, own - out);
        const u = ramp(scale, 0.05, 0.3) * (1 - ramp(scale, 1.25, 2.6));
        return shown(key, u, () => [
          group(
            { key: "scaled", at: [...MID], scale },
            stopArt(i).filter((e) => e.kind !== "text"),
          ),
          // Its words keep their size, and are only there when it fills the window.
          ...shown(
            "words",
            ramp(scale, 0.62, 0.9) * (1 - ramp(scale, 1.1, 1.5)),
            () => [
              group(
                { key: "placed", at: [...MID] },
                stopArt(i).flatMap((e) =>
                  e.kind === "text"
                    ? [{ ...e, at: scaledAt(e.at, scale) }]
                    : [],
                ),
              ),
            ],
          ),
        ]);
      }),
    ]),
    ...STOPS.map(({ name }, i) =>
      group({ key: `rung${i}` }, [
        dots(
          [[-1.05, rung(i) + 0.09, i === here ? 0.13 : 0.07]],
          i === here ? HUE.mark : AXIS,
          { key: "dot" },
        ),
        word("says", name, [-0.75, rung(i)], i === here ? 0.34 : 0.27, "left"),
      ]),
    ),
    word(
      "widthName",
      "From the middle of the window to its side",
      [-1.15, -2.2],
      0.27,
      "left",
    ),
    word(
      "lightSaid",
      out > 24.6
        ? `${figures(near(libm.pow(10, out) / LY / 1e9))} billion light-years`
        : `light takes ${lightTakes(out)}`,
      [-1.15, -2.62],
      0.34,
      "left",
    ),
    told(
      "facts",
      [
        "To look far is to look back.",
        "We see a thing as it was when",
        "its light set out: the Moon a",
        "second ago, Andromeda 2.5",
        "million years ago, the edge",
        "when everything was young.",
      ],
      [3.7, 2.35],
    ),
    note(
      "how",
      out < 21.6
        ? "Distances by NASA. Paths are to scale; the Moon, planets and stars are drawn too big to be seen at all."
        : out < 23.3
          ? "Distances by NASA. These galaxies are drawn 5 times too big, and where the small ones are is made up."
          : "The web is worked out from a model, and is no map. How far the edge is now: worked out from Planck's numbers.",
    ),
  ];
};

// ----- "kinds" ------------------------------------------------------------------------------------------

const KINDS = [
  {
    key: "elliptical",
    said: "elliptical",
    who: "M87",
    lines: [
      "54 million light-years",
      "Round or oval, mostly",
      "old stars. The biggest",
      "galaxies are like this.",
    ],
  },
  {
    key: "lenticular",
    said: "lenticular",
    who: "M102",
    lines: [
      "44 million light-years",
      "A disk with no arms,",
      "here from the side.",
      "Little gas is left.",
    ],
  },
  {
    key: "spiral",
    said: "spiral",
    who: "M101",
    lines: [
      "25 million light-years",
      "Arms wind out through",
      "a disk. New stars light",
      "them up.",
    ],
  },
  {
    key: "barred",
    said: "barred spiral",
    who: "NGC 1300",
    lines: [
      "69 million light-years",
      "The arms start from a",
      "bar of stars. Ours has",
      "one, too.",
    ],
  },
  {
    key: "irregular",
    said: "irregular",
    who: "NGC 4449",
    lines: [
      "12 million light-years",
      "No clear shape, often",
      "since a neighbor has",
      "pulled at it.",
    ],
  },
] as const;
const kindsArt = (i: number, at: Vec): Element =>
  [
    () =>
      G.galaxy("looks", G.OTHERS.m87, {
        at,
        share: 0.7,
        size: 1.15,
        bold: 1.5,
      }),
    () =>
      G.galaxy("looks", G.OTHERS.m102, {
        at,
        share: 0.7,
        size: 1.25,
        tilt: 86,
        turn: 32,
        bold: 1.5,
      }),
    () =>
      G.galaxy("looks", G.OTHERS.m101, {
        at,
        share: 0.7,
        size: 1.3,
        tilt: 12,
        bold: 1.6,
      }),
    () =>
      G.galaxy("looks", G.OTHERS.n1300, {
        at,
        share: 0.7,
        size: 1.34,
        tilt: 62.6,
        turn: 9,
        bold: 1.6,
      }),
    () =>
      G.galaxy("looks", G.OTHERS.n4449, {
        at,
        share: 0.7,
        size: 1.25,
        tilt: 20,
        bold: 1.8,
      }),
  ][i]!();
const sorts = ({ step }: CosmosBuild): Element[] =>
  shown("sorts", only(step, 0, 2), () => [
    ...KINDS.map(({ key, said, who, lines: says }, i) => {
      const x = -7.45 + 3.0 * i;
      const b: Box4 = [x, -0.1, x + 2.9, 2.75];
      return group({ key }, [
        night("sky", b, 26, 1621 + 5 * i),
        group({ key: "clipped", clip: b, ...OWN }, [
          kindsArt(i, [x + 1.45, 1.33]),
        ]),
        word("name", said, [x, -0.55], 0.32, "left"),
        word("who", who, [x + 2.85, 0.05], SMALL, "right", HUE.pale),
        told("says", says, [x, -0.97], SMALL),
      ]);
    }),
    note(
      "how",
      "How flat each is: 2MASS. How its arms wind: Díaz-García 2019. Distances: NASA and ESA. Each star is placed by chance.",
    ),
  ]);
const STRIP: Box4 = [-7.45, -2.98, 7.45, -1.72];
/** How long a million light-years is on the strip with both galaxies to one scale. */
export const MLY = 4.9;
const neighbor = ({ step }: CosmosBuild): Element[] =>
  shown("neighbor", only(step, 1, 2), () => {
    const b: Box4 = [-7.45, -1.5, 1.35, 2.82];
    const ours: Vec = [-6.35, -2.32];
    return [
      night("portraitSky", b, 130, 1651),
      group({ key: "portrait", clip: b, ...OWN }, [
        G.galaxy("andromeda", G.OTHERS.andromeda, {
          at: [-3.05, 0.64],
          size: 3.75,
          tilt: 77,
          turn: 24,
        }),
        G.galaxy("m32", G.OTHERS.m87, {
          at: [-2.5, -0.55],
          size: 0.24,
          share: 0.3,
        }),
        G.galaxy("m110", G.OTHERS.m87, {
          at: [-4.2, 2.05],
          size: 0.34,
          share: 0.3,
        }),
      ]),
      told(
        "facts",
        [
          "It turns like ours, and has a dark",
          "halo and a giant black hole like ours.",
          "",
          "Its light is 2.5 million years old.",
          "So that is how long ago it looked",
          "like this.",
          "",
          "The two small ones beside it, M32",
          "and M110, go around it.",
        ],
        [1.7, 2.45],
      ),
      night("gapSky", STRIP, 60, 1661, (x, y) => y > -2.1 && x > -4),
      group({ key: "gap", clip: STRIP, ...OWN }, [
        G.galaxy("usToScale", G.MILKY_WAY, {
          at: ours,
          size: (0.11 / 2) * MLY,
          tilt: 40,
          share: 0.3,
          bold: 2.4,
        }),
        G.galaxy("themToScale", G.OTHERS.andromeda, {
          at: [ours[0] + 2.5 * MLY, ours[1]],
          size: (0.15 / 2) * MLY,
          tilt: 72,
          turn: 24,
          share: 0.3,
          bold: 2.4,
        }),
        lines(
          [
            [
              [ours[0] + 0.55, ours[1]],
              [ours[0] + 2.5 * MLY - 0.6, ours[1]],
            ],
          ],
          0.02,
          { key: "between", stroke: HUE.dim, dash: [0.12, 0.1] },
        ),
        lit(
          "gapSaid",
          "the gap to scale: 2.5 million light-years",
          [-0.1, -2.16],
          0.27,
        ),
      ]),
      note(
        "how",
        "How tilted it is: Zhang 2024. Its two neighbors: NASA. Where each star and arm is in this picture is not measured.",
      ),
    ];
  });
const MEET: Box4 = [-7.45, -2.98, 1.35, 2.82];
const whether = ({ step, t }: CosmosBuild): Element[] =>
  shown("whether", only(step, 2, 2), () => {
    const { all, apart } = L.metAt(t);
    // The window follows them in, so that both are seen.
    const half = Math.max(95, 0.62 * apart + 60);
    const k = 2.9 / half;
    const mid: Vec = [(all[0]! + all[2]!) / 2, (all[1]! + all[3]!) / 2];
    const c: Vec = [-3.05, -0.08];
    const put = (x: number, y: number): Vec => [
      c[0] + k * (x - mid[0]),
      c[1] + k * (y - mid[1]),
    ];
    const r = 0.0115;
    const some = (from: number, to: number): P.Path =>
      Array.from({ length: to - from }, (_, j) => {
        const i = from + j;
        const [x, y] = put(all[4 + 2 * i]!, all[5 + 2 * i]!);
        return G.tiny(x, y, r);
      }).flat();
    const glow = (key: string, i: 0 | 2, size: number): Element => {
      const at = put(all[i]!, all[i + 1]!);
      const g = Math.max(0.16, k * size);
      return path(P.circle(at[0], at[1], g), {
        key,
        fill: radial(at, g, [
          [0, "#fff3d6ff"],
          [0.3, "#ffdca077"],
          [1, "#c9b0d000"],
        ]),
        stroke: null,
        ...BEHIND,
      });
    };
    const { ours, theirs } = L.MEETING;
    const bar = half > 300 ? 500_000 : half > 130 ? 200_000 : 100_000;
    return [
      night("meetSky", MEET, 120, 1671),
      group({ key: "falling", clip: MEET, ...OWN }, [
        glow("ourMiddle", 0, 15),
        glow("theirMiddle", 2, 19),
        path(some(0, ours.stars), {
          key: "ourStars",
          fill: "#a9c8ff",
          stroke: null,
          ...BEHIND,
        }),
        path(some(ours.stars, ours.stars + theirs.stars), {
          key: "theirStars",
          fill: "#ffd9a6",
          stroke: null,
          ...BEHIND,
        }),
        lit(
          "when",
          t < 0.05 ? "now" : `in ${figures(t, 1)} billion years`,
          [-7.2, 2.38],
          0.34,
          "left",
        ),
        lines(
          [
            [
              [-7.2, -2.68],
              [-7.2 + (k * bar) / KPC, -2.68],
            ],
          ],
          0.045,
          { key: "bar", stroke: HUE.pale },
        ),
        lit(
          "barSaid",
          `${figures(bar)} light-years`,
          [-7.2, -2.55],
          SMALL,
          "left",
        ),
      ]),
      word("oddsName", "Within 10 billion years", [1.7, 2.35], 0.32, "left"),
      group({ key: "odds" }, [
        facets([box(1.7, 1.62, 4.5, 2.02)], HUE.stars, { key: "meet" }),
        facets([box(4.58, 1.62, 7.38, 2.02)], HUE.now, { key: "miss" }),
        word("meetSaid", "they merge: about half", [1.7, 1.28], SMALL, "left"),
        word("missSaid", "they don't: about half", [4.58, 1.28], SMALL, "left"),
      ]),
      told(
        "facts",
        [
          "For years it was told as certain. In",
          "2025 a team worked through all that",
          "isn't known well: how heavy each is,",
          "how it moves sideways, and the pull",
          "of two smaller galaxies nearby.",
          "",
          "Blue is our stars and yellow theirs.",
          "Their pull draws out long tails, and",
          "in the end one round galaxy is left.",
        ],
        [1.7, 0.6],
      ),
      note(
        "how",
        "One way it could go, worked out for 2,000 stars around two soft masses. The odds: Sawala and others 2025.",
      ),
    ];
  });

// ----- "grows" ------------------------------------------------------------------------------------------

export const THEN: Chart = {
  x: [0, 2.2, -6.55, -1.0],
  y: [-400, 1200, -2.1, 2.15],
};
export const SINCE: Chart = {
  x: [0, 460, 1.35, 7.2],
  y: [0, 32_000, -2.1, 2.15],
};
const measured = ({ step }: CosmosBuild): Element[] =>
  shown("measured", only(step, 0, 3), () => [
    group({ key: "hubbles" }, [
      ...axes(
        THEN,
        [
          [0, "0"],
          [1, "1"],
          [2, "2"],
        ],
        [
          [-400, "-400"],
          [0, "0"],
          [400, "400"],
          [800, "800"],
          [1200, "1,200"],
        ],
        "how far he thought, in millions of parsecs",
        "kilometers a second, away",
      ),
      lines([[on(THEN, 0, 0), on(THEN, 2.2, 1100)]], 0.05, {
        key: "line",
        stroke: HUE.hubble,
        opacity: 0.7,
      }),
      dots(
        D.HUBBLE.map(([d, v]) => [...on(THEN, d, v), 0.085] as const),
        HUE.hubble,
        { key: "points" },
      ),
      word("says", "Hubble's 24 galaxies, 1929", [-6.3, 1.72], 0.28, "left"),
    ]),
    group({ key: "todays" }, [
      ...axes(
        SINCE,
        [
          [0, "0"],
          [200, "200"],
          [400, "400"],
        ],
        [
          [10_000, "10,000"],
          [20_000, "20,000"],
          [30_000, "30,000"],
        ],
        "how far, in millions of parsecs",
        "",
      ),
      lines([[on(SINCE, 0, 0), on(SINCE, 457, 32_000)]], 0.05, {
        key: "line",
        stroke: HUE.now,
        opacity: 0.7,
      }),
      dots(
        D.SUPERNOVAE.filter(([d, v]) => d < 460 && v < 32_000).map(
          ([d, v]) => [...on(SINCE, d, v), 0.055] as const,
        ),
        HUE.now,
        { key: "points" },
      ),
      word(
        "says",
        `${D.SUPERNOVAE.length} supernovae, by 2024`,
        [1.6, 1.32],
        0.28,
        "left",
      ),
      // All of his chart, at its own size in this one, is smaller than its mark.
      hoops([[...on(SINCE, 4, 300), 0.15]], HUE.hubble, 0.045, {
        key: "hisChart",
      }),
      word("hisSaid", "all of Hubble's chart", [2.85, -1.9], SMALL, "left"),
      lines([[on(SINCE, 20, 700), [2.75, -1.83]]], 0.025, { key: "hisLeader" }),
    ]),
    note(
      "how",
      "Hubble 1929; the Dark Energy Survey 2024. A million parsecs is 3.3 million light-years. Those below 0 come toward us.",
    ),
  ]);
/** Hydrogen's lines that an eye can see, in nanometers in air: NIST. */
export const LINES = [
  { nm: 656.28, hue: "#e0524a" },
  { nm: 486.13, hue: "#3f9fc4" },
  { nm: 434.05, hue: "#4b63c9" },
  { nm: 410.17, hue: "#6f4bc4" },
] as const;
export const COLORS: Chart = { x: [380, 1000, -7.2, 7.2], y: [0, 1, 0, 1] };
const rainbow: readonly (readonly [number, string])[] = [
  [380, "#3a2a66"],
  [420, "#5b3fb0"],
  [460, "#3f5fd0"],
  [490, "#3aa6c8"],
  [520, "#45b36a"],
  [560, "#a5c64a"],
  [585, "#efd54a"],
  [610, "#f0a040"],
  [650, "#dd4b3c"],
  [700, "#9c2c2c"],
  [750, "#4a2026"],
  [800, "#2c2a30"],
  [1000, "#26262c"],
];
const strip = (key: string, y: number, by: number): Element =>
  group({ key, ...OWN }, [
    plate(
      "colors",
      [box(-7.2, y, 7.2, y + 0.8)],
      linear(
        [-7.2, 0],
        [7.2, 0],
        rainbow.map(([nm, c]): [number, string] => [(nm - 380) / 620, c]),
      ),
    ),
    lines(
      LINES.filter(({ nm }) => nm * by < 1000).map(({ nm }): Vec[] => [
        [onX(COLORS, nm * by), y + 0.02],
        [onX(COLORS, nm * by), y + 0.78],
      ]),
      0.075,
      { key: "lines", stroke: "#ffffff", cap: "butt" },
    ),
  ]);
const wave = (
  key: string,
  x0: number,
  y: number,
  long: number,
  n: number,
  color: string,
): Element =>
  strokes(
    [
      Array.from({ length: n * 12 + 1 }, (_, i): Vec => [
        x0 + (i / 12) * long,
        y + 0.2 * libm.sin((TAU * i) / 12),
      ]),
    ],
    color,
    0.05,
    { key },
  );
const reddened = ({ step, stretch }: CosmosBuild): Element[] =>
  shown("redder", only(step, 1, 3), () => {
    const by = 1 + stretch;
    const a = 1 / by;
    const back = L.ageAt(1) - L.ageAt(a);
    return [
      word(
        "hereName",
        "Hydrogen in a lab on the Earth",
        [-7.2, 2.45],
        0.28,
        "left",
      ),
      strip("here", 1.55, 1),
      word(
        "farName",
        "Hydrogen in a far galaxy, as its light arrives",
        [-7.2, -2.1],
        0.28,
        "left",
      ),
      strip("there", -1.32, by),
      lines(
        LINES.filter(({ nm }) => nm * by < 1000).map(({ nm }): Vec[] => [
          [onX(COLORS, nm), 1.5],
          [onX(COLORS, nm * by), -0.47],
        ]),
        0.03,
        { key: "shifts", dash: [0.1, 0.09] },
      ),
      ...[400, 500, 600, 700, 800, 900, 1000].map((v) =>
        word(
          `nm${v}`,
          v === 1000 ? "1,000" : `${v}`,
          [Math.min(7.0, onX(COLORS, v)), -1.64],
          SMALL,
        ),
      ),
      word(
        "nmName",
        "nanometers from crest to crest; past 750 or so, none we can see",
        [7.2, -2.1],
        SMALL,
        "right",
      ),
      wave("waveHere", 3.55, 0.95, 0.3, 6, HUE.now),
      wave("waveThere", 3.55, 0.2, 0.3 * by, 6, HUE.hot),
      word(
        "reads",
        `stretched by ${figures(100 * stretch, stretch < 0.1 ? 1 : 0)}%: the universe was ${figures(100 * a)}% of today's size`,
        [-7.2, -2.84],
        0.3,
        "left",
      ),
      word(
        "ago",
        `and the light set out ${figures(back, back < 10 ? 1 : 0)} billion years ago`,
        [7.2, -2.84],
        0.3,
        "right",
      ),
      note(
        "how",
        "Hydrogen's colors: NIST. How long ago: worked out from Planck's numbers. Astronomers call the stretching z: here it is " +
          figures(stretch, 2) +
          ".",
      ),
    ];
  });
/** Galaxies on a small map, in steps of the map, and which two look. */
export const FIELD: readonly Vec[] = Array.from({ length: 23 }, (_, i): Vec => [
  ((i % 6) - 2.5) * 1.05 +
    0.5 * (hashed(i, 1721) - 0.5) +
    (Math.floor(i / 6) % 2) * 0.3,
  (Math.floor(i / 6) - 1.5) * 1.1 + 0.5 * (hashed(i, 1722) - 0.5),
]);
export const LOOKERS = [8, 16] as const;
const seenFrom = (
  key: string,
  c: Vec,
  who: number,
  size: number,
  says: string,
): Element => {
  const me = FIELD[who]!;
  const b: Box4 = [c[0] - 3.6, c[1] - 2.3, c[0] + 3.6, c[1] + 2.3];
  const k = 0.84 * size;
  const at = ([x, y]: Vec): Vec => [
    c[0] + k * (x - me[0]) + 0.84 * me[0],
    c[1] + k * (y - me[1]) + 0.84 * me[1],
  ];
  const inside = ([x, y]: Vec, by = 0.2): boolean =>
    x > b[0] + by && x < b[2] - by && y > b[1] + by && y < b[3] - by;
  return group({ key }, [
    night("sky", b, 40, 1731 + who),
    group({ key: "map", clip: b, ...OWN }, [
      ...FIELD.flatMap((g, i) => {
        const from = at(g);
        const d: Vec = [g[0] - me[0], g[1] - me[1]];
        const to: Vec = [from[0] + 0.2 * k * d[0], from[1] + 0.2 * k * d[1]];
        return i === who || !inside(from)
          ? []
          : arrow(`goes${i}`, from, to, "#f2a07a", 0.04);
      }),
      ...FIELD.flatMap((g, i) => {
        const p = at(g);
        return inside(p, 0.1)
          ? [
              group(
                {
                  key: `galaxy${i}`,
                  at: [...p],
                  rotate: 180 * hashed(i, 1741),
                  scale: [1, 0.45 + 0.5 * hashed(i, 1742)],
                },
                [
                  path(P.circle(0, 0, 0.19), {
                    key: "glow",
                    fill: radial([0, 0], 0.19, [
                      [0, "#fff6dfff"],
                      [0.3, i % 3 === 0 ? "#ffd59acc" : "#b9cdf8cc"],
                      [1, "#8fa8e000"],
                    ]),
                    stroke: null,
                    ...BEHIND,
                  }),
                ],
              ),
            ]
          : [];
      }),
      hoops([[...at(me), 0.26]], HUE.sun, 0.045, { key: "looker" }),
    ]),
    word("says", says, [b[0], b[3] + 0.13], 0.28, "left"),
  ]);
};
const noCenter = ({ step, size }: CosmosBuild): Element[] =>
  shown("noCenter", only(step, 2, 3), () => [
    seenFrom("fromOne", [-3.85, 0.1], LOOKERS[0], size, "seen from one galaxy"),
    seenFrom("fromOther", [3.85, 0.1], LOOKERS[1], size, "seen from another"),
    told(
      "facts",
      [
        "The ring is who is looking, and an arrow is how fast each goes away: twice as far, twice as fast.",
        "It is like raisins in rising dough. But the dough has a middle and a crust, and as far as we know space has neither.",
      ],
      [-7.45, -2.56],
    ),
    note(
      "how",
      "Both are the same 23 galaxies, made up, with each arrow worked out from how far it is.",
    ),
  ]);
const HELD_TOGETHER = [
  ["you, and a ruler", "held by the forces between atoms"],
  ["the Earth and the Sun", "held by gravity"],
  ["the Milky Way", "held by gravity"],
  ["the Milky Way and Andromeda", "falling together, and not apart"],
] as const;
const cluster = (key: string, c: Vec, seed: number): Element =>
  group({ key }, [
    ...[0, 1, 2].map((i) =>
      G.galaxy(
        `one${i}`,
        i === 1 ? G.OTHERS.m87 : i === 0 ? G.OTHERS.m101 : G.OTHERS.andromeda,
        {
          at: [c[0] + [-0.3, 0.16, 0.3][i]!, c[1] + [0.16, -0.24, 0.27][i]!],
          size: [0.33, 0.24, 0.3][i]!,
          tilt: [30, 0, 65][i]!,
          turn: 60 * hashed(i, seed),
          share: 0.22,
          bold: 2.6,
        },
      ),
    ),
  ]);
export const GROUPS: readonly Vec[] = [
  [-0.95, -0.55],
  [0.9, -0.75],
  [0.05, 0.85],
];
const whatGrows = ({ step, size }: CosmosBuild): Element[] =>
  shown("whatGrows", only(step, 3, 3), () => {
    const b: Box4 = [-7.45, -2.98, -0.35, 2.82];
    const c: Vec = [-3.9, 0.1];
    const put = ([x, y]: Vec): Vec => [
      c[0] + 1.02 * size * x,
      c[1] + 1.02 * size * y,
    ];
    return [
      night("growSky", b, 70, 1751),
      group({ key: "growing", clip: b, ...OWN }, [
        ...GROUPS.map((g, i) =>
          lines([[put(g), put(GROUPS[(i + 1) % 3]!)]], 0.025, {
            key: `gap${i}`,
            stroke: HUE.dim,
            dash: [0.12, 0.1],
          }),
        ),
        ...GROUPS.map((g, i) => cluster(`held${i}`, put(g), 1761 + i)),
        lit(
          "sizeSaid",
          `the universe at ${figures(size, 1)} of today's size`,
          [-7.2, 2.42],
          0.3,
          "left",
        ),
      ]),
      word("growsName", "It grows", [0, 2.35], 0.32, "left", HUE.now),
      told(
        "growsSaid",
        [
          "the gaps between groups of galaxies,",
          "and the waves of light crossing them",
        ],
        [0, 1.95],
      ),
      word(
        "keepsName",
        "It keeps its size",
        [0, 0.95],
        0.32,
        "left",
        HUE.stars,
      ),
      ...HELD_TOGETHER.map(([what, why], i) =>
        told(`kept${i}`, [what, why], [0, 0.5 - 0.78 * i]),
      ),
      note(
        "how",
        "The galaxies are drawn far too big for the gaps. Davis and Lineweaver 2004 clear up this and other mix-ups.",
      ),
    ];
  });

// ----- "began" ------------------------------------------------------------------------------------------

const PATCHES = [
  {
    key: "patchNow",
    said: "today",
    kelvins: "2.7 kelvins",
    much: 1,
    hue: "#1e2d4b",
  },
  {
    key: "patchThen",
    said: "half the size",
    kelvins: "5 kelvins",
    much: 2,
    hue: "#38325a",
  },
  {
    key: "patchEarly",
    said: "a tenth",
    kelvins: "27 kelvins",
    much: 4,
    hue: "#5a3247",
  },
  {
    key: "patchFog",
    said: "1/1,100",
    kelvins: "3,000 kelvins",
    much: 9,
    hue: "#e08a3c",
  },
] as const;
/** Where the stuff in a window is: spread evenly, and a little by chance. */
const stuffAt = (i: number, n: number, [x0, y0, x1, y1]: Box4): Vec[] =>
  Array.from({ length: n * n }, (_, k): Vec => [
    x0 + ((k % n) + 0.5 + 0.55 * (hashed(k, 1771 + i) - 0.5)) * ((x1 - x0) / n),
    y0 +
      (Math.floor(k / n) + 0.5 + 0.55 * (hashed(k, 1781 + i) - 0.5)) *
        ((y1 - y0) / n),
  ]);
const everywhere = ({ step }: CosmosBuild): Element[] =>
  shown("everywhere", only(step, 0, 1), () => [
    ...PATCHES.map(({ key, said, kelvins, much, hue }, i) => {
      const x = 4.5 - 3.9 * i;
      const b: Box4 = [x, -0.45, x + 2.95, 2.5];
      const n = 3 * much;
      return group({ key }, [
        group({ key: "patch", ...OWN }, [
          plate(
            "sky",
            [box(...b)],
            i === 3
              ? linear(
                  [x, 2.5],
                  [x + 2.95, -0.45],
                  [
                    [0, "#f6b25c"],
                    [0.5, "#ee9a45"],
                    [1, "#d97a33"],
                  ],
                )
              : hue,
          ),
          group(
            { key: "stuff", clip: b },
            i === 3
              ? [
                  dots(
                    stuffAt(i, n, b).map(
                      ([px, py]) => [px, py, 0.035] as const,
                    ),
                    "#fff0c4",
                    { key: "gas", opacity: 0.6, ...BEHIND },
                  ),
                ]
              : stuffAt(i, n, b).map(([px, py], k) => {
                  const r = [0.3, 0.2, 0.13][i]!;
                  return path(P.circle(0, 0, r), {
                    key: `lump${k}`,
                    at: [px, py],
                    rotate: 180 * hashed(k, 1776 + i),
                    scale: [1, 0.5 + 0.45 * hashed(k, 1786 + i)],
                    fill: radial([0, 0], r, [
                      [0, "#fff6dfff"],
                      [0.3, k % 4 === 0 ? "#ffd59acc" : "#b9cdf8cc"],
                      [1, "#8fa8e000"],
                    ]),
                    stroke: null,
                    ...BEHIND,
                  });
                }),
          ),
        ]),
        word("says", said, [x + 1.47, -0.86], 0.3),
        word("heat", kelvins, [x + 1.47, -1.22], SMALL),
        ...(i === 0
          ? []
          : arrow("back", [x + 3.83, 1.02], [x + 3.07, 1.02], AXIS, 0.06)),
      ]);
    }),
    word("backSaid", "back in time", [-0.02, 2.62], SMALL),
    told(
      "facts",
      [
        "Each window shows a piece of the same width, full to its edges, and beyond them it goes on the same.",
        "When it was one second old, all that we can see today filled a ball only some 20 light-years across.",
        "But the whole may have had no end even then. How big it is altogether isn't known.",
      ],
      [-7.45, -1.72],
    ),
    note(
      "how",
      "Heat goes as one over the size: 2.725 kelvins today. Before the fog cleared there were no galaxies, only thin hot gas.",
    ),
  ]);
/** The time line: seconds after the start, and how sure each is, from 0, sure, to 2, not known. */
export const MOMENTS = [
  {
    key: "atStart",
    at: 1e-36,
    sure: 2,
    up: 1,
    says: ["inflation?", "a sudden huge growth"],
  },
  {
    key: "atQuarks",
    at: 1e-11,
    sure: 1,
    up: 0,
    says: ["hot as in the largest", "particle colliders"],
  },
  {
    key: "atHelium",
    at: 180,
    sure: 0,
    up: 1,
    says: ["3 minutes", "the first helium"],
  },
  {
    key: "atGlow",
    at: 380_000 * 3.156e7,
    sure: 0,
    up: 0,
    says: ["380,000 years", "the fog clears"],
  },
  {
    key: "atGalaxies",
    at: 2.8e8 * 3.156e7,
    sure: 0,
    up: 1,
    says: ["280 million years", "oldest galaxy seen"],
  },
  {
    key: "atToday",
    at: 13.79e9 * 3.156e7,
    sure: 0,
    up: 0,
    says: ["13.8 billion years", "today"],
  },
] as const;
const SPAN = { x0: -6.6, x1: 7.0, from: -40, to: 18, y: 0.62 } as const;
export const onSpan = (seconds: number): number =>
  lerp(
    SPAN.x0,
    SPAN.x1,
    (libm.log10(seconds) - SPAN.from) / (SPAN.to - SPAN.from),
  );
const SURE = [HUE.sure, HUE.likely, HUE.open] as const;
const timeLine = ({ step }: CosmosBuild): Element[] =>
  shown("timeLine", only(step, 1, 1), () => [
    path(P.rect(SPAN.x0, SPAN.y - 0.17, SPAN.x1 - SPAN.x0, 0.34, 0.1), {
      key: "span",
      fill: linear(
        [SPAN.x0, 0],
        [SPAN.x1, 0],
        (
          [
            [SPAN.x0, HUE.open],
            [onSpan(1e-22), HUE.open],
            [onSpan(1e-10), HUE.likely],
            [onSpan(1e-3), HUE.likely],
            [onSpan(10), HUE.sure],
            [SPAN.x1, HUE.sure],
          ] as const
        ).map(([x, c]): [number, string] => [
          (x - SPAN.x0) / (SPAN.x1 - SPAN.x0),
          c,
        ]),
      ),
      stroke: null,
    }),
    ...MOMENTS.map(({ key, at, sure, up, says }) => {
      const x = onSpan(at);
      const over = up === 1;
      const align: Align =
        key === "atToday" || key === "atGlow" || key === "atGalaxies"
          ? "right"
          : "center";
      const where =
        key === "atToday"
          ? 7.4
          : key === "atGalaxies"
            ? 7.4
            : key === "atGlow"
              ? 4.98
              : key === "atStart"
                ? x + 0.4
                : x;
      return group({ key }, [
        lines(
          [
            [
              [x, SPAN.y + (over ? 0.17 : -0.17)],
              [x, SPAN.y + (over ? 0.55 : -0.55)],
            ],
          ],
          0.03,
          { key: "leader" },
        ),
        dots([[x, SPAN.y, 0.11]], "#ffffff", { key: "dot" }),
        word(
          "says",
          says[0],
          [where, SPAN.y + (over ? 1.05 : -0.85)],
          0.29,
          align,
          SURE[sure],
        ),
        word(
          "what",
          says[1],
          [where, SPAN.y + (over ? 0.69 : -1.19)],
          SMALL,
          align,
        ),
      ]);
    }),
    word("sureHead", "How sure?", [-7.45, -1.08], 0.32, "left"),
    ...(
      [
        [
          "sureKey",
          HUE.sure,
          "Well tested",
          [
            "from the first second on. The helium made then, a quarter of all ordinary",
            "matter, is as much as the theory says, and the glow fits it too.",
          ],
        ],
        [
          "likelyKey",
          HUE.likely,
          "Worked out",
          [
            "from what particles do in machines on the Earth, but never seen there.",
          ],
        ],
        [
          "openKey",
          HUE.open,
          "Not known",
          [
            "Inflation would explain why all is so even, and it is only an idea. What came",
            "before, if anything did, nobody knows.",
          ],
        ],
      ] as const
    ).map(([key, color, name, says], i) =>
      group({ key }, [
        dots([[-7.3, -1.4 - 0.62 * i, 0.1]], color, { key: "dot" }),
        word("name", name, [-7.05, -1.5 - 0.62 * i], 0.28, "left"),
        ...says.map((s, k) =>
          word(
            `says${k}`,
            s,
            [
              -5.3,
              -1.42 - 0.62 * i - 0.3 * k + (says.length === 1 ? -0.08 : 0),
            ],
            SMALL,
            "left",
          ),
        ),
      ]),
    ),
    note(
      "how",
      "NASA; the Particle Data Group; Planck 2018; the oldest galaxy so far: Naidu and others 2025. The line is by powers of ten.",
    ),
  ]);

// ----- "glow" -------------------------------------------------------------------------------------------

export const GLOBE = { at: [-2.45, 0.05] as Vec, half: 4.95 } as const;
const LEVELS = [-9, -6.5, -4.4, -2.6, -1, 0.6, 2.2, 4, 6, 8.4] as const;
const SPOT_HUES = [
  "#1d3f8f",
  "#2f5fb5",
  "#4b86cd",
  "#7fb0da",
  "#b5d2de",
  "#e3dfc6",
  "#f0c98c",
  "#ea9f5c",
  "#d96d3c",
  "#b53c2c",
  "#8a2222",
] as const;
/** The map's value at a place, in levels from the average, between the cells around it. */
const skyAt = (i: number, j: number): number | undefined => {
  const c = D.SKY[j]?.[i];
  return c === undefined || c === "."
    ? undefined
    : Number.parseInt(c, 36) - 17.5;
};
/** The map as patches, each level laid over the one below it, by walking its cells. */
let spots: readonly P.Path[] | undefined;
const spotsOf = (): readonly P.Path[] => {
  if (spots !== undefined) {
    return spots;
  }
  const [nx, ny] = [D.SKY[0]!.length, D.SKY.length];
  const w = (2 * GLOBE.half) / nx;
  const h = GLOBE.half / ny;
  // A cell outside the oval takes the value of the nearest inside it, and the oval is cut out after.
  const grid = Array.from({ length: ny }, (_, j) => {
    const row = Array.from({ length: nx }, (__, i) => skyAt(i, j));
    const first = row.findIndex((v) => v !== undefined);
    const last = row.findLastIndex((v) => v !== undefined);
    return row.map((v, i) => v ?? row[i < first ? first : last] ?? 0);
  });
  const at = (i: number, j: number): Vec => [
    GLOBE.at[0] - GLOBE.half + (i + 0.5) * w,
    // The first and last rows reach the oval's very top and bottom.
    GLOBE.at[1] -
      GLOBE.half / 2 +
      (j === 0 ? 0 : j === ny - 1 ? ny : j + 0.5) * h,
  ];
  // Each level's edge is walked from cell to cell until it comes back to where it began.
  const value = (i: number, j: number): number =>
    i < 0 || j < 0 || i >= nx || j >= ny ? -99 : grid[j]![i]!;
  spots = LEVELS.map((level) => {
    const next = new Map<string, readonly [string, Vec]>();
    const cross = (a: Vec, b: Vec): readonly [string, Vec] => {
      const [v, w_] = [value(...a), value(...b)];
      const u = v < -90 ? 0.999 : w_ < -90 ? 0.001 : (level - v) / (w_ - v);
      const [p, q] = [at(...a), at(...b)];
      const ends = [`${a[0]},${a[1]}`, `${b[0]},${b[1]}`].toSorted();
      return [
        ends.join(" "),
        [G.fine(lerp(p[0], q[0], u)), G.fine(lerp(p[1], q[1], u))],
      ];
    };
    for (let j = -1; j < ny; j++) {
      for (let i = -1; i < nx; i++) {
        const corner: readonly Vec[] = [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
        ];
        const over = corner.map((c) => value(...c) >= level);
        const outs: (readonly [string, Vec])[] = [];
        const ins: (readonly [string, Vec])[] = [];
        for (let k = 0; k < 4; k++) {
          const m = (k + 1) % 4;
          if (over[k] !== over[m]) {
            (over[k] === true ? outs : ins).push(cross(corner[k]!, corner[m]!));
          }
        }
        // Going around a cell, the edge leaves where it stops being warmer and comes in where it starts.
        outs.forEach((o, n) => {
          const to =
            ins[outs.length === 2 && over[0] === true ? (n + 1) % 2 : n]!;
          next.set(o[0], to);
        });
      }
    }
    const loops: Vec[][] = [];
    while (next.size > 0) {
      const [start] = next.keys();
      const loop: Vec[] = [];
      let here = start!;
      for (;;) {
        const to = next.get(here);
        if (to === undefined) {
          break;
        }
        next.delete(here);
        loop.push(to[1]);
        here = to[0];
      }
      if (loop.length > 2) {
        loops.push(loop);
      }
    }
    return loops.flatMap((l) => P.polyline(l, true));
  });
  return spots;
};
const oldest = ({ step }: CosmosBuild): Element[] =>
  shown("oldest", only(step, 0, 2), () => [
    group(
      {
        key: "glowMap",
        ...OWN,
        clip: P.ellipse(GLOBE.at[0], GLOBE.at[1], GLOBE.half, GLOBE.half / 2),
      },
      [
        path(P.ellipse(GLOBE.at[0], GLOBE.at[1], GLOBE.half, GLOBE.half / 2), {
          key: "coolest",
          fill: SPOT_HUES[0],
          stroke: null,
        }),
        ...spotsOf().map((p, i) =>
          path(p, {
            key: `warmer${i}`,
            fill: SPOT_HUES[i + 1]!,
            stroke: null,
            ...BEHIND,
          }),
        ),
      ],
    ),
    told(
      "facts",
      [
        "The whole sky, as an oval. You are",
        "in the middle, looking out.",
        "",
        "Once it was as bright as the face of",
        "a dim red star. It has been stretched",
        "1,100 times, and is now microwaves.",
        "Our eyes can't see those.",
        "",
        "Two astronomers found it in 1965 as a",
        "hiss that came from everywhere.",
        "",
        "The spots are not stars. They are",
        "what the universe looked like then.",
      ],
      [2.75, 2.35],
    ),
    word("coolSaid", "cooler", [-5.05, -2.79], SMALL, "right"),
    facets([box(-4.9, -2.85, 0, -2.57)], "#e3dfc6", { key: "scale0" }),
    ...SPOT_HUES.map((c, i) => {
      const w = 4.9 / SPOT_HUES.length;
      return facets([box(-4.9 + i * w, -2.85, -4.9 + (i + 1) * w, -2.57)], c, {
        key: `scale${i + 1}`,
        ...OWN,
      });
    }),
    word("warmSaid", "warmer", [0.15, -2.79], SMALL, "left"),
    note(
      "how",
      "NASA's WMAP, nine years, our own galaxy's light taken away. The colors run over 360 millionths of a degree.",
    ),
  ]);
export const MIX: Chart = { x: [0, 22, -6.35, 1.2], y: [0, 480, -2.1, 2.2] };
const fitted = ({ step, kelvins }: CosmosBuild): Element[] =>
  shown("fitted", only(step, 1, 2), () => [
    ...axes(
      MIX,
      [
        [0, "0"],
        [5, "5"],
        [10, "10"],
        [15, "15"],
        [20, "20"],
      ],
      [
        [0, "0"],
        [100, "100"],
        [200, "200"],
        [300, "300"],
        [400, "400"],
      ],
      "waves in each centimeter",
      "how bright, in megajanskys",
    ),
    group(
      {
        key: "law",
        clip: [MIX.x[2], MIX.y[2] - 0.05, MIX.x[3], MIX.y[3] + 0.06],
      },
      [
        strokes(
          [
            Array.from({ length: 67 }, (_, i): Vec => {
              const v = 0.25 + (21.75 * i) / 66;
              return on(MIX, v, L.glows(v, kelvins));
            }),
          ],
          HUE.now,
          0.07,
          { key: "curve" },
        ),
      ],
    ),
    dots(
      D.GLOW.map(([v, b]) => [...on(MIX, v, b), 0.075] as const),
      HUE.hot,
      { key: "glowPoints" },
    ),
    word(
      "reads",
      `Planck's law for ${figures(kelvins, 3)} kelvins`,
      [1.7, 2.4],
      0.3,
      "left",
      HUE.now,
    ),
    word(
      "pointsSaid",
      `${D.GLOW.length} measured points`,
      [1.7, 2.0],
      0.3,
      "left",
      HUE.hot,
    ),
    told(
      "facts",
      [
        "The blue line is drawn by the law",
        "alone, and the red points are what",
        "NASA's COBE measured. They are far",
        "surer than they are wide: their error",
        "would be thinner than the line.",
        "",
        "At 2.6 or 2.9 kelvins, the line would",
        "miss the points.",
        "",
        "Nothing else we know of would glow",
        "with so exact a mix. It means that all",
        "was once one hot, even fog.",
      ],
      [1.7, 1.5],
    ),
    note(
      "how",
      "COBE's FIRAS: Fixsen and others 1996, from NASA's archive. Planck's law is from 1900, long before anyone looked for this.",
    ),
  ]);
const WEB_BOX: Box4 = [-7.45, -2.98, 1.35, 2.82];
const seeds = ({ step, size }: CosmosBuild): Element[] =>
  shown("seeds", only(step, 2, 2), () => {
    const much = L.grown(size);
    const cell = 0.1;
    const { across, up } = L.WEB;
    const all = L.webAt(1.08 * much);
    return [
      night("webSky", WEB_BOX, 0, 1791),
      group({ key: "web", clip: WEB_BOX, ...OWN }, [
        path(
          all.flatMap(([x, y], i) => {
            const r = 0.011 + 0.008 * hashed(i, 1792);
            const [a, b] = [
              -3.05 + cell * (x - across / 2 + 0.5),
              -0.08 + cell * 1.02 * (y - up / 2 + 0.5),
            ];
            return G.tiny(a, b, r);
          }),
          { key: "matter", fill: "#c6d4f6", stroke: null, ...BEHIND },
        ),
      ]),
      word(
        "reads",
        `${figures(L.ageAt(size), size < 0.25 ? 2 : 1)} billion years old`,
        [1.7, 2.35],
        0.34,
        "left",
      ),
      word(
        "sized",
        `${figures(100 * size, size < 0.1 ? 1 : 0)}% of today's size`,
        [1.7, 1.93],
        0.28,
        "left",
      ),
      told(
        "facts",
        [
          "Each dot is a lot of matter, most of it",
          "dark. All of them start almost evenly",
          "spread, and go the way they are drawn.",
          "",
          "The window grows along with space, so",
          "what you see moving is only gravity's",
          "work.",
          "",
          "We are made of it, too: our galaxy was",
          "once a faint spot like those on the map.",
        ],
        [1.7, 1.3],
      ),
      note(
        "how",
        "Worked out by Zel'dovich's rule of 1970 from a made-up start. It is a good sketch of the web, and no map of ours.",
      ),
    ];
  });

// ----- "dark" -------------------------------------------------------------------------------------------

export const SPIN: Chart = { x: [0, 130, -6.35, 1.2], y: [0, 300, -2.1, 2.2] };
const spinning = ({ step, halo }: CosmosBuild): Element[] =>
  shown("spinning", only(step, 0, 3), () => {
    const line = (of: (r: number) => number): Vec[] =>
      Array.from({ length: 60 }, (_, i): Vec => {
        const r = 1 + 129 * libm.pow(i / 59, 1.6);
        return on(SPIN, r, of(r));
      });
    return [
      ...axes(
        SPIN,
        [
          [0, "0"],
          [30.66, "100,000"],
          [61.3, "200,000"],
          [92, "300,000"],
          [122.6, "400,000"],
        ],
        [
          [0, "0"],
          [100, "100"],
          [200, "200"],
          [300, "300"],
        ],
        "light-years from the middle",
        "kilometers a second",
      ),
      lines(
        D.TURNING.map(([r, v, e]): Vec[] => [
          on(SPIN, r, v - e),
          on(SPIN, r, v + e),
        ]),
        0.022,
        { key: "unsure", stroke: HUE.hot, opacity: 0.55 },
      ),
      strokes([line(L.byStars)], HUE.stars, 0.07, { key: "starsOnly" }),
      strokes([line((r) => L.turns(r, halo))], HUE.dark, 0.085, {
        key: "withHalo",
      }),
      dots(
        D.TURNING.map(([r, v]) => [...on(SPIN, r, v), 0.075] as const),
        HUE.hot,
        { key: "turning" },
      ),
      word(
        "starsSaid",
        "by its stars alone",
        [-1.5, -1.66],
        0.28,
        "left",
        HUE.stars,
      ),
      word(
        "haloSaid",
        halo > 0.985
          ? "with the dark matter too"
          : `with ${figures(100 * halo)}% of the dark matter`,
        [-3.4, 1.82],
        0.28,
        "left",
        HUE.dark,
      ),
      told(
        "facts",
        [
          "The red points are measured. The dark",
          "halo needed to hold them is far bigger",
          "than the galaxy we see, and outweighs",
          "its stars about ten to one.",
          "",
          "Vera Rubin and Kent Ford saw this in",
          "Andromeda in 1970, and then in one",
          "galaxy after another.",
          "",
          "Where clusters of galaxies crashed,",
          "most of the pull left the gas behind.",
          "",
          "A few think that gravity itself is",
          "different. It fits galaxies well, and",
          "clusters and the old glow badly.",
        ],
        [1.7, 2.45],
      ),
      note(
        "how",
        "Points and masses: Zhang and others 2024, for Andromeda. Clusters: NASA's Chandra on the Bullet Cluster, 2006.",
      ),
    ];
  });
export const PARTS = [
  {
    key: "ordinary",
    said: "ordinary matter",
    share: 5,
    hue: HUE.matter,
    says: ["atoms: stars, gas, planets, us"],
  },
  {
    key: "darkMatter",
    said: "dark matter",
    share: 27,
    hue: HUE.dark,
    says: [
      "pulls like matter, and gives no light;",
      "very likely some particle nobody has caught",
    ],
  },
  {
    key: "darkEnergy",
    said: "dark energy",
    share: 68,
    hue: "#3f6fa8",
    says: [
      "makes the growing speed up;",
      "perhaps a property of empty space itself",
    ],
  },
] as const;
const madeOf = ({ step }: CosmosBuild): Element[] =>
  shown("madeOf", only(step, 1, 3), () => {
    const c: Vec = [-4.75, -0.05];
    const r = 2.55;
    let from = 0.25;
    return [
      ...PARTS.map(({ key, said, share, hue, says }, i) => {
        const [a, b] = [from, from - share / 100];
        from = b;
        const arc = Array.from({ length: 41 }, (_, k): Vec => {
          const t = TAU * lerp(a, b, k / 40);
          return [c[0] + r * libm.cos(t), c[1] + r * libm.sin(t)];
        });
        const y = 1.95 - 1.45 * i;
        return group({ key }, [
          plate(
            "slice",
            [[c, ...arc]],
            radial(c, r, [
              [0, mix(hue, "#ffffff", 0.25)],
              [1, hue],
            ]),
          ),
          facets([box(-1.55, y - 0.13, -1.2, y + 0.22)], hue, {
            key: "swatch",
          }),
          word("says", `${said}: ${share}%`, [-1.0, y - 0.07], 0.36, "left"),
          told("more", says, [-1.0, y - 0.47]),
        ]);
      }),
      lines(
        [
          Array.from({ length: 3 }, (_, i): Vec[] => {
            const t = TAU * (0.25 - [0, 0.05, 0.32][i]!);
            return [c, [c[0] + r * libm.cos(t), c[1] + r * libm.sin(t)]];
          }),
        ].flat(),
        0.05,
        { key: "cuts", stroke: "#ffffff" },
      ),
      told(
        "facts",
        [
          "People have looked for the dark matter's particles for decades, in quiet",
          "tanks deep underground and in colliders. So far they have found none.",
        ],
        [-1.55, -2.45],
      ),
      note(
        "how",
        "Shares of today's energy: NASA, from Planck's map. The search: the LZ experiment 2024, which found no sign in 280 days.",
      ),
    ];
  });
export const DIM: Chart = {
  x: [0, 1.15, -6.35, 1.2],
  y: [-0.15, 0.9, -2.1, 2.2],
};
/** What is added to the survey's magnitudes, which take a growth of 70, so that its nearest third agree with the line: nothing but a shift. */
export const SET = (() => {
  const near = D.DIMMED.slice(0, 3);
  return near.reduce((s, [z_, m]) => s + m - L.dimAt(z_), 0) / near.length;
})();
const faster = ({ step }: CosmosBuild): Element[] =>
  shown("faster", only(step, 2, 3), () => {
    const line = (of: (z_: number) => number): Vec[] =>
      Array.from({ length: 40 }, (_, i): Vec => {
        const v = 0.02 + (1.1 * i) / 39;
        return on(DIM, v, of(v));
      });
    const flat = (v: number): number => L.dimAt(v, L.MODELS.noDark);
    return [
      ...axes(
        DIM,
        [
          [0, "0"],
          [0.25, "25%"],
          [0.5, "50%"],
          [0.75, "75%"],
          [1, "100%"],
        ],
        [
          [0, "0"],
          [0.2, "0.2"],
          [0.4, "0.4"],
          [0.6, "0.6"],
          [0.8, "0.8"],
        ],
        "how much the light was stretched on its way",
        "how much dimmer, in magnitudes",
      ),
      strokes([line(() => 0)], HUE.stars, 0.06, { key: "slowing" }),
      strokes([line((v) => L.dimAt(v) - flat(v))], HUE.now, 0.075, {
        key: "speeding",
      }),
      lines(
        D.DIMMED.map(([v, m, e]): Vec[] => [
          on(DIM, v, m - SET - flat(v) - e),
          on(DIM, v, m - SET - flat(v) + e),
        ]),
        0.03,
        { key: "unsure", stroke: HUE.hot },
      ),
      dots(
        D.DIMMED.map(
          ([v, m]) => [...on(DIM, v, m - SET - flat(v)), 0.075] as const,
        ),
        HUE.hot,
        { key: "supernovae" },
      ),
      word(
        "slowSaid",
        "if there were only matter",
        [-2.2, -1.8],
        0.28,
        "left",
        HUE.stars,
      ),
      word(
        "fastSaid",
        "with dark energy, 68%",
        [-5.9, 0.75],
        0.28,
        "left",
        HUE.now,
      ),
      told(
        "facts",
        [
          "These stars all explode with about the",
          "same brightness, so how dim one looks",
          "says how far it is. Two teams found",
          "this in 1998.",
          "",
          "Is dark energy always the same? Maps",
          "of 14 million galaxies hinted in 2025",
          "that it is getting weaker. Since then",
          "some of the numbers were checked",
          "again, and the hint shrank. It isn't",
          "strong enough yet to be a finding.",
        ],
        [1.7, 2.2],
      ),
      note(
        "how",
        "The Dark Energy Survey 2024: 1,754 supernovae, averaged by 73. The hint: DESI 2025; checked again: Popovic 2026.",
      ),
    ];
  });
/** How fast it grows today, by several teams: kilometers a second for each million parsecs, and how unsure. */
export const ARGUED = [
  {
    key: "byGlow",
    said: "from the oldest light",
    who: "Planck 2018",
    v: 67.4,
    by: 0.5,
    hue: HUE.now,
  },
  {
    key: "byGiants",
    said: "from red giant stars",
    who: "Freedman 2024",
    v: 70.39,
    by: 1.94,
    hue: HUE.likely,
  },
  {
    key: "byCepheids",
    said: "from stars that pulse",
    who: "Riess 2022",
    v: 73.04,
    by: 1.04,
    hue: HUE.hot,
  },
  {
    key: "byMany",
    said: "from many ways at once",
    who: "Distance Network 2026",
    v: 73.5,
    by: 0.81,
    hue: HUE.hot,
  },
] as const;
export const RATE: Chart = { x: [64, 78, -3.35, 4.55], y: [0, 1, 0, 1] };
const argued = ({ step }: CosmosBuild): Element[] =>
  shown("argued", only(step, 3, 3), () => [
    lines(
      [64, 66, 68, 70, 72, 74, 76, 78].map((v): Vec[] => [
        [onX(RATE, v), -1.0],
        [onX(RATE, v), 2.45],
      ]),
      0.014,
      { key: "grid", opacity: 0.55 },
    ),
    ...[64, 66, 68, 70, 72, 74, 76, 78].map((v) =>
      word(`rate${v}`, String(v), [onX(RATE, v), -1.32], SMALL),
    ),
    word(
      "rateName",
      "kilometers a second, for each million parsecs",
      [onX(RATE, 71), -1.68],
      SMALL,
    ),
    ...ARGUED.map(({ key, said, who, v, by, hue }, i) => {
      const y = 2.05 - 0.86 * i;
      return group({ key }, [
        facets(
          [box(onX(RATE, v - by), y - 0.13, onX(RATE, v + by), y + 0.13)],
          hue,
          { key: "range", opacity: 1 },
        ),
        dots([[onX(RATE, v), y, 0.11]], "#ffffff", { key: "best" }),
        word("says", said, [-3.55, y + 0.05], 0.28, "right"),
        word("who", who, [-3.55, y - 0.27], SMALL, "right"),
        word(
          "value",
          figures(v, v === 67.4 || v === 73.5 ? 1 : 2),
          [4.85, y - 0.1],
          0.32,
          "left",
        ),
      ]);
    }),
    told(
      "facts",
      [
        "The bars are how unsure each team says it is. The first and the last are too far apart for it to be chance.",
        "The red giants fall between, and agree with either, more or less. More stars and new telescopes are being put to it.",
        "It doesn't put the Big Bang in doubt: all of these agree that the universe grows, and began hot and dense.",
      ],
      [-7.45, -2.15],
      0.26,
    ),
    note(
      "how",
      "The glow's number is worked out with the standard theory. The others measure distances step by step, each step from the last.",
    ),
  ]);

// ----- "unknown" ----------------------------------------------------------------------------------------

const OPEN = [
  {
    key: "askMatter",
    says: [
      "What is dark matter?",
      "We know how much there is and where,",
      "and not what it is.",
    ],
  },
  {
    key: "askEnergy",
    says: [
      "What is dark energy?",
      "Is it always the same? What it does",
      "decides how everything ends.",
    ],
  },
  {
    key: "askStart",
    says: [
      "What started it?",
      "Was there anything before? Our laws",
      "stop working that far back.",
    ],
  },
  {
    key: "askSize",
    says: [
      "How big is it all?",
      "We see 46 billion light-years each way.",
      "Beyond may be much more, or no end.",
    ],
  },
  {
    key: "askAnti",
    says: [
      "Why is there anything?",
      "Matter and antimatter should have",
      "undone each other. A little was left.",
    ],
  },
  {
    key: "askLife",
    says: [
      "Is anyone else there?",
      "So many stars with planets, and so far",
      "no sign at all.",
    ],
  },
] as const;
/** A small round picture for each question. */
const askArt = (i: number, [x, y]: Vec): Element => {
  const r = 0.62;
  const on_ = (
    key: string,
    p: Vec,
    size: number,
    color: string,
    much = 1,
  ): Element =>
    path(P.circle(p[0], p[1], size), {
      key,
      fill: radial(p, size, [
        [0, color],
        [0.4, `${color}${much > 0.5 ? "88" : "44"}`],
        [1, `${color}00`],
      ]),
      stroke: null,
      ...BEHIND,
    });
  const parts: readonly (() => Element[])[] = [
    () => [
      on_("halo", [0, 0], 0.6, "#8d80d8"),
      G.galaxy("inIt", G.OTHERS.andromeda, {
        at: [0, 0],
        size: 0.25,
        tilt: 65,
        turn: 25,
        share: 0.15,
        bold: 2.4,
      }),
    ],
    () => [
      ...[0, 1, 2, 3, 4, 5].flatMap((k) => {
        const t = (TAU * k) / 6 + 0.3;
        return [
          ...arrow(
            `push${k}`,
            [0.16 * libm.cos(t), 0.16 * libm.sin(t)],
            [0.46 * libm.cos(t), 0.46 * libm.sin(t)],
            "#8fb4e8",
            0.045,
          ),
        ];
      }),
      on_("middle", [0, 0], 0.16, "#fff0cc"),
    ],
    () => [
      on_("flash", [0, 0], 0.6, "#ffb050"),
      on_("heart", [0, 0], 0.26, "#ffffff"),
    ],
    () => [
      hoops([[0, 0, 0.27]], HUE.sun, 0.03, { key: "view" }),
      dots(
        Array.from({ length: 70 }, (_, k) => {
          const t = TAU * hashed(k, 1801);
          const d = 0.58 * Math.sqrt(hashed(k, 1802));
          return [d * libm.cos(t), d * libm.sin(t), 0.012] as const;
        }),
        "#c9d5ec",
        { key: "on", ...BEHIND },
      ),
    ],
    () => [
      on_("one", [-0.17, 0.05], 0.24, "#8fc0ff"),
      on_("other", [0.17, 0.05], 0.24, "#ff9aa6"),
      on_("between", [0, 0.05], 0.18, "#ffffff"),
      dots([[0, -0.36, 0.045]], "#8fc0ff", { key: "left" }),
    ],
    () => [
      dots(
        Array.from(
          { length: 26 },
          (_, k) =>
            [
              1.1 * (hashed(k, 1811) - 0.5),
              0.1 + 0.9 * (hashed(k, 1812) - 0.35),
              0.01 + 0.014 * hashed(k, 1813),
            ] as const,
        ),
        "#dbe5f8",
        { key: "stars", ...BEHIND },
      ),
      plate(
        "hill",
        [
          [
            [-0.62, -0.62],
            [-0.62, -0.26],
            [-0.2, -0.16],
            [0.25, -0.24],
            [0.62, -0.34],
            [0.62, -0.62],
          ],
        ],
        "#20304a",
        BEHIND,
      ),
      strokes(
        [
          [
            [0.02, -0.18],
            [0.02, -0.02],
          ],
          [
            [-0.17, 0.12],
            [-0.02, -0.03],
            [0.16, 0.02],
          ],
        ],
        "#dbe5f8",
        0.035,
        { key: "dish" },
      ),
    ],
  ];
  return group({ key: "art", at: [x, y], ...OWN }, [
    path(P.circle(0, 0, r), { key: "disk", fill: HUE.night, stroke: null }),
    group({ key: "inside", clip: P.circle(0, 0, r) }, parts[i]!()),
  ]);
};
const asked = (): Element[] => [
  ...OPEN.map(({ key, says }, i) => {
    const x = i % 2 === 0 ? -7.45 : 0.2;
    const y = 1.95 - 1.72 * Math.floor(i / 2);
    return group({ key }, [
      askArt(i, [x + 0.66, y - 0.1]),
      word("asks", says[0], [x + 1.55, y + 0.2], 0.34, "left"),
      told("says", says.slice(1), [x + 1.55, y - 0.22]),
    ]);
  }),
  note(
    "how",
    "Each is being worked on now, with telescopes, colliders and sums. That the universe is old, was hot and grows is firm.",
  ),
];

// ----- The whole ----------------------------------------------------------------------------------------

const DRAW: Readonly<Record<CosmosView, (b: CosmosBuild) => Element[]>> = {
  home: (b) => [...wayFrom(b), ...band(b)],
  far: walk,
  kinds: (b) => [...sorts(b), ...neighbor(b), ...whether(b)],
  grows: (b) => [
    ...measured(b),
    ...reddened(b),
    ...noCenter(b),
    ...whatGrows(b),
  ],
  began: (b) => [...everywhere(b), ...timeLine(b)],
  glow: (b) => [...oldest(b), ...fitted(b), ...seeds(b)],
  dark: (b) => [...spinning(b), ...madeOf(b), ...faster(b), ...argued(b)],
  unknown: asked,
};
const SOLID = [
  "way",
  "band",
  "outside",
  "sorts",
  "neighbor",
  "whether",
  "measured",
  "redder",
  "noCenter",
  "whatGrows",
  "everywhere",
  "timeLine",
  "oldest",
  "fitted",
  "seeds",
  "spinning",
  "madeOf",
  "faster",
  "argued",
  ...OPEN.map((o) => o.key),
];
const INKED = [
  "sky",
  "oval",
  "points",
  "colors",
  "span",
  "coolest",
  "scale0",
  "glowPoints",
  "turning",
  "slice",
  "supernovae",
  "range",
  "disk",
];
export const drawCosmos = (b: CosmosBuild): Element[] => [
  group(
    { key: "cosmos", trueColor: true, scaleWidth: true },
    lined([...DRAW[b.shows](b), ...written(b)], b.outline, SOLID, INKED),
  ),
];
export const COSMOS_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** When each part that comes and goes is drawn. */
const VIEW = (v: CosmosView, more = ""): string =>
  `is drawn with "shows": "${v}"${more}`;
const DRAWN: Readonly<Record<string, string>> = {
  milkyWay: VIEW("home", ", the default, at steps 0 and 1"),
  theSun: VIEW("home", ", the default, at steps 0 and 1"),
  armNames: VIEW("home", ", the default, at step 0"),
  wholeSky: VIEW("home", ", the default, at step 2"),
  ...Object.fromEntries(
    STOPS.map(({ key }, i) => [key, VIEW("far", ` at step ${i}`)]),
  ),
  ...Object.fromEntries(
    KINDS.map(({ key }) => [key, VIEW("kinds", " at step 0")]),
  ),
  andromeda: VIEW("kinds", " at step 1"),
  falling: VIEW("kinds", " at step 2"),
  odds: VIEW("kinds", " at step 2"),
  hubbles: VIEW("grows", " at step 0"),
  todays: VIEW("grows", " at step 0"),
  there: VIEW("grows", " at step 1"),
  fromOne: VIEW("grows", " at step 2"),
  fromOther: VIEW("grows", " at step 2"),
  growing: VIEW("grows", " at step 3"),
  patchNow: VIEW("began", " at step 0"),
  patchFog: VIEW("began", " at step 0"),
  ...Object.fromEntries(
    MOMENTS.map(({ key }) => [key, VIEW("began", " at step 1")]),
  ),
  glowMap: VIEW("glow", " at step 0"),
  law: VIEW("glow", " at step 1"),
  glowPoints: VIEW("glow", " at step 1"),
  web: VIEW("glow", " at step 2"),
  turning: VIEW("dark", " at step 0"),
  starsOnly: VIEW("dark", " at step 0"),
  withHalo: VIEW("dark", " at step 0"),
  ...Object.fromEntries(
    PARTS.map(({ key }) => [key, VIEW("dark", " at step 1")]),
  ),
  supernovae: VIEW("dark", " at step 2"),
  speeding: VIEW("dark", " at step 2"),
  ...Object.fromEntries(
    ARGUED.map(({ key }) => [key, VIEW("dark", " at step 3")]),
  ),
  ...Object.fromEntries(OPEN.map(({ key }) => [key, VIEW("unknown")])),
};

export const props = z.object({
  asset: z.string().optional(),
  /** "home" the Milky Way; "far" a walk outward by powers of ten; "kinds" of galaxies, Andromeda, and whether they will meet; "grows" how we know the universe grows, redshift, and why it has no center; "began" the Big Bang and its time line; "glow" the cosmic microwave background; "dark" dark matter and dark energy; "unknown" what isn't known. */
  shows: z.enum(COSMOS_VIEWS).default("home"),
  /** "home": 0 from above, 1 from the side, 2 the band in our sky. "far": 0 the Earth, 1 the Moon, 2 the planets, 3 the nearest stars, 4 our galaxy, 5 the near galaxies, 6 a web of them, 7 the edge. "kinds": 0 five kinds, 1 Andromeda, 2 a meeting. "grows": 0 Hubble's points and today's, 1 redshift, 2 no center, 3 what doesn't grow. "began": 0 everywhere, 1 the time line. "glow": 0 the map, 1 its color, 2 from spots to a web. "dark": 0 Andromeda's turning, 1 what there is, 2 growing faster, 3 an argument. */
  step: z.number().default(0),
  /** Billions of years from now in "kinds" at step 2, to 10. */
  t: z.number().min(0).max(10).default(4.9),
  /** How wide the window is in "far", as the power of ten of meters from its middle to its side: 7.1 the Earth, 20.9 our galaxy, 26.7 all we can see. Each step has its own unless given. */
  out: z.number().min(7).max(26.7).optional(),
  /** How much light was stretched on its way, in "grows" at step 1: 0 not at all, 1 to twice as long. Astronomers call it z. */
  stretch: z.number().min(0).max(1.3).default(0.16),
  /** How big the universe is, where today is 1: in "grows" at steps 2 and 3, 0.5 to 2, and in "glow" at step 2, 0.01 to 1. */
  size: z.number().min(0.01).max(2).default(1),
  /** The heat Planck's law is drawn for in "glow" at step 1. */
  kelvins: z.number().min(2).max(3.5).default(2.725),
  /** How much of its dark matter Andromeda is given in "dark" at step 0, from 0 to 1. */
  halo: z.number().min(0).max(1).default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
/** Which stop a window is at, or how far between two. */
export const stopAt = (out: number): number => {
  const i = STOPS.findLastIndex((s) => s.out <= out);
  if (i < 0) {
    return 0;
  }
  return i === STOPS.length - 1
    ? i
    : i + (out - STOPS[i]!.out) / (STOPS[i + 1]!.out - STOPS[i]!.out);
};
export function buildOf(p: Props): CosmosBuild {
  const last = LAST[p.shows];
  if (p.step < 0 || p.step > last) {
    throw new RenderError(
      `with "shows": "${p.shows}", "step" goes from 0 to ${last}, and not ${p.step}`,
      "step",
    );
  }
  if (p.shows === "glow" && p.size > 1) {
    throw new RenderError(
      `with "shows": "glow", "size" goes from 0.01 to 1, which is today, and not ${p.size}`,
      "size",
    );
  }
  const k = clamp(p.step, 0, STOPS.length - 1);
  const i = Math.min(STOPS.length - 2, Math.floor(k));
  const out = p.out ?? lerp(STOPS[i]!.out, STOPS[i + 1]!.out, k - i);
  return {
    shows: p.shows,
    // In the walk, what is written goes by where the window is.
    step: p.shows === "far" ? stopAt(out) : p.step,
    t: p.t,
    out,
    stretch: p.stretch,
    size: p.size,
    kelvins: p.kelvins,
    halo: p.halo,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}
export const Cosmos = component({
  describe:
    "Galaxies and the universe: the Milky Way, how far things are, the Big Bang, and what is dark.",
  props,
  presets: "asset",
  render: (p: Props) => drawCosmos(buildOf(p)),
  bounds: () => COSMOS_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawCosmos(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
