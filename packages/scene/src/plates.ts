/**
 * Why the ground moves (notebooks/assets.md, "Plates, earthquakes and
 * volcanoes"): inside the Earth, and how anyone knows; the plates, their
 * borders and measured speeds; one cut from the Pacific to Africa whose
 * plates move; the kinds of border; an earthquake; magnitude; a tsunami;
 * three reasons why rock melts (how a volcano erupts is volcano.ts's); how it was found out; and what to do when
 * the ground shakes.
 *
 * What is measured is drawn from data: coasts, borders and earthquakes
 * (plates-shapes.ts), and the waves' ways through the Earth
 * (plates-waves.ts). Nothing wide in a picture jolts: a slip takes half a
 * step, and only its own two sides move.
 */

import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import { INK, box, lines, word } from "./deep-time.ts";
import type { Element } from "./draw.ts";
import { group, named } from "./draw.ts";
import { decodeLoop } from "./figure.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import { eased } from "./photosynthesis.ts";
import { AFRICA, AMERICA, BORDERS, COASTS, QUAKES } from "./plates-shapes.ts";
import { RADII, type Ray, rayAt, rayOf } from "./plates-waves.ts";
import { fromUnit, rotationAbout, toUnit, viewFrom } from "./sphere.ts";
import { drawnKeys } from "./unseen.ts";

export const PLATE_VIEWS = [
  "plates",
  "inside",
  "moves",
  "borders",
  "quake",
  "magnitude",
  "tsunami",
  "volcano",
  "found",
  "act",
] as const;
export type PlateView = (typeof PLATE_VIEWS)[number];
export const LAST: Readonly<Record<PlateView, number>> = {
  plates: 2,
  inside: 3,
  moves: 2,
  borders: 3,
  quake: 3,
  magnitude: 2,
  tsunami: 2,
  volcano: 2,
  found: 3,
  act: 2,
};
export interface PlatesBuild {
  readonly shows: PlateView;
  readonly step: number;
  readonly outline?: string | undefined;
}

// ----- Colors and words -------------------------------------------------------------------------------------------

export const HUE = {
  said: "#8a8f98",
  land: "#c9bb97",
  landLine: "#9c8f6d",
  ocean: "#d3e4ec",
  apart: "#2f8a6b",
  together: "#c0562f",
  past: "#7a62c8",
  quakes: "#3d4a5c",
  continent: "#c9bb97",
  floor: "#5f7285",
  floorToo: "#8ea0b1",
  plate: "#a3a9a6",
  mantle: "#d9a07a",
  outerCore: "#e0b04a",
  innerCore: "#f1dc9a",
  water: "#8cc0dd",
  melt: "#d8432b",
  pWave: "#2f7fc4",
  sWave: "#a5468f",
  arrow: "#4b5563",
  line: "#64727e",
  plain: "#6b8fb0",
  urgent: "#c22f45",
  onUrgent: "#ffffff",
  plea: "#e0455a",
  card: "#f3f1ec",
  cardRim: "#d8d4ca",
  person: "#4f7f9c",
  table: "#a9865c",
  energy: "#d08a3a",
  solid: "#5f7285",
} as const;
const BEHIND = { container: false } as const;
type Box = readonly [x0: number, y0: number, x1: number, y1: number];

export const titles = (title: string, line: string): Element[] => [
  word("title", title, [-7.45, 3.85], 0.44, "left"),
  word("subtitle", line, [-7.45, 3.35], 0.31, "left"),
];
/** Lines of words, one under another. */
export const small = (
  key: string,
  says: readonly string[],
  [x, y]: Vec,
  fill: string = HUE.said,
): Element[] =>
  says.map((s, i) =>
    word(`${key}${i}`, s, [x, y - i * 0.34], 0.25, "left", fill),
  );
export const head = (says: string, at: Vec): Element =>
  word("head", says, at, 0.29, "left");
/** What is said while a step is on its way is what it is on its way to. */
export const saidAt = (step: number): number => Math.ceil(step - 1e-6);
/** How plain something is that comes with a step: slowly, over most of it. */
export const comes = (step: number, n: number): number =>
  n === 0 ? 1 : clamp((step - n + 0.9) / 0.8);
/** How far a step has got, slowly in and out. */
export const into = (step: number, n: number): number =>
  eased(step - n + 1, 0.05, 0.95);
export const pen = (
  ls: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  key: string,
): Element => lines(ls, width, { key, stroke });
export const fill = (
  key: string,
  ls: readonly (readonly Vec[])[],
  hue: string,
): Element => facets(ls, hue, { key, ...BEHIND });
/** An arrow from one place to another; nothing when it is too short to draw. */
export function arrow(
  key: string,
  a: Vec,
  b: Vec,
  stroke: string = HUE.arrow,
  width = 0.06,
): Element[] {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (d < 0.08) {
    return [];
  }
  const h = Math.min(0.18, d * 0.5);
  const [u, v] = [((b[0] - a[0]) / d) * h, ((b[1] - a[1]) / d) * h];
  return [
    pen(
      [
        [a, b],
        [
          [b[0] - u - v * 0.7, b[1] - v + u * 0.7],
          b,
          [b[0] - u + v * 0.7, b[1] - v - u * 0.7],
        ],
      ],
      stroke,
      width,
      key,
    ),
  ];
}
/** A heading under a colored band, with lines under it. */
export const listed = (
  key: string,
  heading: string,
  says: readonly string[],
  [x, y]: Vec,
  wide: number,
  hue: string,
  plain = 1,
  more: readonly Element[] = [],
): Element[] =>
  part(
    key,
    [
      fill("band", [box(x, y + 0.33, x + wide, y + 0.4)], hue),
      head(heading, [x, y - 0.05]),
      ...small("says", says, [x, y - 0.43]),
      ...more,
    ],
    plain,
  );
/** Said under the pictures of an earthquake and a tsunami. */
export const COVER =
  "If the ground shakes: drop to hands and knees, cover your head and neck, and hold on until it stops.";
export const HIGHER =
  "By the sea, after a long or strong quake: when it stops, go to high ground at once. Don't wait for a warning.";
export const SIGNS =
  "Long or hard shaking, a sea that draws far back, a roar from it: each is a warning. The first wave can be minutes away.";
const plea = (says: string): Element =>
  word("doNow", says, [-7.45, -3.31], 0.27, "left", HUE.plea);

// ----- The plates, on a map ---------------------------------------------------------------------------------------

/** The map's left edge, its size, and the latitude at its top. */
const MAP = {
  west: -25,
  unit: 14.9 / 360,
  x: -7.45,
  y: 2.85,
  north: 76,
} as const;
/** Where a place is on the map, which is cut in the Atlantic. */
export const mapAt = (lon: number, lat: number): Vec => [
  MAP.x + ((lon < MAP.west ? lon + 360 : lon) - MAP.west) * MAP.unit,
  MAP.y - (MAP.north - lat) * MAP.unit,
];
/** A line of data, which is kept in tenths of a degree. */
const degrees = (s: string): Vec[] =>
  decodeLoop(s).map(([x, y]): Vec => [x / 5, y / 5]);
const onMap = (s: string): Vec[] =>
  degrees(s).map(([lon, lat]) => mapAt(lon, lat));
let world:
  | {
      readonly coasts: Vec[][];
      readonly borders: Record<keyof typeof BORDERS, Vec[][]>;
      readonly quakes: Vec[];
    }
  | undefined;
const theWorld = () =>
  (world ??= {
    coasts: COASTS.map(onMap),
    borders: {
      apart: BORDERS.apart.map(onMap),
      together: BORDERS.together.map(onMap),
      past: BORDERS.past.map(onMap),
    },
    quakes: onMap(QUAKES),
  });
/** How fast two plates move at a place, in centimeters a year, from the model PB2002 (Bird 2003); `turn` is which way one of them goes, in degrees from east. */
export const SPEEDS = [
  {
    key: "iceland",
    name: "Iceland",
    lon: -19,
    lat: 65,
    cm: 1.9,
    kind: "apart",
    turn: 0,
    label: [1.0, -0.06],
  },
  {
    key: "atlantic",
    name: "Atlantic",
    lon: -12,
    lat: -21,
    cm: 3.4,
    kind: "apart",
    turn: 12,
    label: [1.0, -0.06],
  },
  {
    key: "himalaya",
    name: "Himalaya",
    lon: 85,
    lat: 27.5,
    cm: 4.9,
    kind: "together",
    turn: 76,
    label: [0.05, 0.5],
  },
  {
    key: "japan",
    name: "Japan",
    lon: 143.7,
    lat: 37.5,
    cm: 9.2,
    kind: "together",
    turn: 155,
    label: [1.2, -0.06],
  },
  {
    key: "california",
    name: "California",
    lon: -120.7,
    lat: 36,
    cm: 4.6,
    kind: "past",
    turn: 126,
    label: [1.2, -0.06],
  },
  {
    key: "pacific",
    name: "East Pacific",
    lon: -112,
    lat: -30,
    cm: 15.1,
    kind: "apart",
    turn: -12,
    label: [-1.2, -0.06],
  },
  {
    key: "chile",
    name: "Chile",
    lon: -71.3,
    lat: -21,
    cm: 6.4,
    kind: "together",
    turn: 12,
    label: [1.3, -0.02],
  },
] as const;
/** On average along every border, by length, and a fingernail (Yaemsiri and others 2010), in centimeters a year. */
export const AVERAGE = { border: 4.0, nail: 4.2 } as const;
/** How long an arrow is for each centimeter a year. */
export const PER_CM = 0.075;
const NAMED: readonly (readonly [string, number, number])[] = [
  ["Eurasia", 70, 60],
  ["Africa", 17, 12],
  ["India", 78, 9],
  ["Australia", 130, -27],
  ["Pacific", -165, 12],
  ["North America", -92, 52],
  ["South America", -50, -6],
  ["Nazca", -93, -12],
  ["Antarctica", 62, -55],
];
export const PLATES_SAID = [
  "The Earth's outer shell is broken into plates. Their borders aren't the coasts.",
  "They move a few centimeters a year, about as fast as fingernails grow.",
  "Most strong earthquakes happen along the borders. They draw the plates on the map.",
] as const;
function plates({ step: t }: PlatesBuild): Element[] {
  const { coasts, borders, quakes } = theWorld();
  const named = 1 - comes(t, 1);
  return [
    ...part("worldMap", [
      fill("ocean", [box(MAP.x, -2.7, -MAP.x, MAP.y)], HUE.ocean),
      fill("landShape", coasts, HUE.land),
    ]),
    ...part("plateBorders", [
      pen(borders.apart, HUE.apart, 0.05, "apart"),
      pen(borders.past, HUE.past, 0.05, "past"),
      pen(borders.together, HUE.together, 0.05, "together"),
      ...(
        [
          ["apart", "apart", 0],
          ["together", "together", 1.55],
          ["past", "past each other", 3.5],
        ] as const
      ).flatMap(([key, says, x]) => [
        pen(
          [
            [
              [-7.4 + x, -2.95],
              [-7.02 + x, -2.95],
            ],
          ],
          HUE[key],
          0.07,
          `${key}Key`,
        ),
        word(`${key}Says`, says, [-6.9 + x, -3.04], 0.25, "left"),
      ]),
    ]),
    ...part(
      "plateNames",
      NAMED.map(([says, lon, lat]) =>
        word(says.split(" ")[0]!, says, mapAt(lon, lat), 0.25, "center", INK),
      ),
      named,
    ),
    ...part(
      "speeds",
      [
        ...SPEEDS.flatMap(({ key, name, lon, lat, cm, turn, label }) => {
          const [x, y] = mapAt(lon, lat);
          const long = cm * PER_CM * comes(t, 1);
          const a = (turn * Math.PI) / 180;
          const far: Vec = [x + long * libm.cos(a), y + long * libm.sin(a)];
          return [
            group({ key }, [
              dots([[x, y, 0.07]], INK, { key: "place", ...BEHIND }),
              ...arrow("goes", [x, y], far, INK, 0.07),
              word(
                "rate",
                `${name} ${cm}`,
                [x + label[0], y + label[1]],
                0.25,
                "center",
                INK,
              ),
            ]),
          ];
        }),
        word(
          "inCm",
          `Numbers: cm a year. On average ${AVERAGE.border.toFixed(1)}, and fingernails ${AVERAGE.nail}.`,
          [-0.35, -3.04],
          0.25,
          "left",
        ),
      ],
      comes(t, 1) * (1 - comes(t, 2)),
    ),
    ...part(
      "strongQuakes",
      [
        dots(
          quakes.map(([x, y]) => [x, y, 0.045] as const),
          HUE.quakes,
          { key: "began", ...BEHIND },
        ),
        dots([[-0.3, -2.95, 0.06]], HUE.quakes, { key: "quakeKey", ...BEHIND }),
        word(
          "quakeSays",
          "where a quake of magnitude 7 or more began, 1976 to 2025",
          [-0.12, -3.04],
          0.25,
          "left",
        ),
      ],
      comes(t, 2),
    ),
    ...titles("The Earth's plates", PLATES_SAID[saidAt(t)]!),
  ];
}

// ----- Inside the Earth -------------------------------------------------------------------------------------------

/** The cut through the Earth, to scale. */
export const CUT = { at: [-4.45, -0.32], r: 2.92 } as const;
const atRadius = (km: number): number => (km / RADII.earth) * CUT.r;
/** Where the earthquake is, as an angle around the cut. */
const START = 2.35;
const inCut = (angle: number, share: number, side: 1 | -1): Vec => {
  const a = START - side * angle;
  return [
    CUT.at[0] + CUT.r * share * libm.cos(a),
    CUT.at[1] + CUT.r * share * libm.sin(a),
  ];
};
let rays: readonly Ray[] | undefined;
const theRays = (): readonly Ray[] =>
  (rays ??= [
    ...[33, 29, 26, 23, 20, 17.3, 12, 8, 4, 0].map((d) => rayOf("p", d)),
    ...[33, 29, 26, 23, 20, 17.6, 14, 10.5, 7, 3.5].map((d) => rayOf("s", d)),
  ]);
/** The minute each step's waves have come to. */
export const MINUTES = [0, 7, 22, 22] as const;
export const minuteAt = (step: number): number => {
  const i = Math.min(Math.floor(step), MINUTES.length - 2);
  return lerp(MINUTES[i]!, MINUTES[i + 1]!, into(step, i + 1));
};
const ring = ([x, y]: Vec, r: number, from = 0, to = TAU, n = 96): Vec[] =>
  Array.from({ length: n + 1 }, (_, i): Vec => {
    const a = lerp(from, to, i / n);
    return [x + r * libm.cos(a), y + r * libm.sin(a)];
  });
export const INSIDE_SAID = [
  "The Earth in layers, to scale. The crust is thinner here than the line around it.",
  "Nobody has been there. An earthquake's waves go through, and tell.",
  "S waves can't cross a liquid. They go through the mantle, and stop at the outer core.",
  "So the mantle is solid, not a sea of magma. It is hot, and creeps centimeters a year.",
] as const;
const LAYERS = [
  {
    key: "crustSays",
    name: "Crust",
    says: "rock, about 5 km thick under oceans and 30 under continents.",
    km: 6340,
    hue: "said",
  },
  {
    key: "mantleSays",
    name: "Mantle",
    says: "hot rock, solid to 2,890 km. Its stiff top and the crust are plates.",
    km: 5000,
    hue: "mantle",
  },
  {
    key: "outerSays",
    name: "Outer core",
    says: "liquid iron and nickel, down to 5,150 km. It makes the magnetic field.",
    km: 2350,
    hue: "outerCore",
  },
  {
    key: "innerSays",
    name: "Inner core",
    says: "solid iron and nickel, pressed hard. Its middle is 6,370 km down.",
    km: 500,
    hue: "innerCore",
  },
] as const;
function inside({ step: t }: PlatesBuild): Element[] {
  const min = minuteAt(t);
  const waves = comes(t, 1) * (1 - 0.85 * comes(t, 3));
  const ways = theRays().flatMap((ray) =>
    ([1, -1] as const).map((side) => {
      const [a, r] = rayAt(ray, min);
      const seen = ray.at.filter(([, , m]) => m < min);
      return {
        kind: ray.kind,
        done: ray.at.at(-1)![2] <= min,
        arrives: ray.arrives,
        line: [...seen.map(([u, v]) => inCut(u, v, side)), inCut(a, r, side)],
      };
    }),
  );
  const creep = comes(t, 3);
  const X = -0.95;
  return [
    ...part("earthLayers", [
      fill("mantleDisc", [ring(CUT.at, CUT.r)], HUE.mantle),
      fill("outerDisc", [ring(CUT.at, atRadius(RADII.outer))], HUE.outerCore),
      fill("innerDisc", [ring(CUT.at, atRadius(RADII.inner))], HUE.innerCore),
      pen([ring(CUT.at, CUT.r)], HUE.line, 0.022, "crust"),
    ]),
    ...part(
      "quakeWaves",
      [
        ...(["p", "s"] as const).flatMap((kind) => {
          const mine = ways.filter((w) => w.kind === kind);
          const hue = kind === "p" ? HUE.pWave : HUE.sWave;
          return min < 0.05
            ? []
            : [
                pen(
                  mine.map((w) => w.line),
                  hue,
                  0.03,
                  `${kind}Ways`,
                ),
                dots(
                  mine.map((w) => [...w.line.at(-1)!, 0.06] as const),
                  hue,
                  { key: `${kind}Front`, ...BEHIND },
                ),
              ];
        }),
        dots([[...inCut(0, 1, 1), 0.11]], HUE.urgent, {
          key: "start",
          ...BEHIND,
        }),
      ],
      waves,
    ),
    ...part(
      "noS",
      [
        pen(
          [
            ring(
              CUT.at,
              CUT.r + 0.14,
              START - (104 * Math.PI) / 180,
              START - (256 * Math.PI) / 180,
              48,
            ),
          ],
          HUE.sWave,
          0.06,
          "arc",
        ),
      ],
      comes(t, 2) * (1 - comes(t, 3)),
    ),
    ...part(
      "creeps",
      [
        ...[0.25, 1.4, 2.6, 3.7, 4.85].flatMap((a, i) => {
          const r = CUT.r * 0.775;
          const c: Vec = [
            CUT.at[0] + r * libm.cos(a),
            CUT.at[1] + r * libm.sin(a),
          ];
          const way = ring(
            c,
            0.37,
            a + (i % 2 === 0 ? 0.5 : -0.5),
            a + (i % 2 === 0 ? 5.6 : -5.6),
            24,
          );
          return [
            pen([way.slice(0, -1)], HUE.melt, 0.035, `round${i}`),
            ...arrow(`turns${i}`, way.at(-3)!, way.at(-1)!, HUE.melt, 0.045),
          ];
        }),
      ],
      creep,
    ),
    ...part(
      "layerNames",
      LAYERS.flatMap(({ key, name, says, hue }, i) => {
        const y = 2.25 - i * 0.78;
        return [
          dots([[X + 0.09, y + 0.1, 0.1]], HUE[hue], {
            key: `${key}Key`,
            ...BEHIND,
          }),
          word(`${key}Name`, name, [X + 0.32, y], 0.29, "left"),
          word(key, says, [X + 0.32, y - 0.34], 0.25, "left", HUE.said),
        ];
      }),
    ),
    ...part(
      "howKnown",
      [
        fill("band", [box(X, -0.72, 7.45, -0.65)], HUE.pWave),
        dots([[X + 0.09, -1.03, 0.1]], HUE.pWave, { key: "pKey", ...BEHIND }),
        word(
          "pSays",
          "P waves push and pull, and go through everything.",
          [X + 0.32, -1.12],
          0.25,
          "left",
        ),
        dots([[X + 0.09, -1.38, 0.1]], HUE.sWave, { key: "sKey", ...BEHIND }),
        word(
          "sSays",
          "S waves shake from side to side, and only solids carry them.",
          [X + 0.32, -1.47],
          0.25,
          "left",
        ),
        word(
          "minutes",
          `${MINUTES[saidAt(t)]!} minutes after an earthquake. The waves bend as the rock gets stiffer.`,
          [X, -1.84],
          0.25,
          "left",
          HUE.said,
        ),
      ],
      comes(t, 1),
    ),
    ...part(
      "missing",
      small(
        "says",
        [
          "No S wave comes straight up along the colored arc: the core's shadow.",
        ],
        [X, -2.2],
      ),
      comes(t, 2),
    ),
    ...part(
      "solidMantle",
      [
        fill("band", [box(X, -2.48, 7.45, -2.41)], HUE.melt),
        ...small(
          "says",
          [
            "Hot rock can creep and stay solid, as the ice of a glacier does. It melts",
            "only in a few places near the top. The arrows are drawn by hand.",
          ],
          [X, -2.84],
        ),
      ],
      creep,
    ),
    ...titles("Inside the Earth", INSIDE_SAID[saidAt(t)]!),
  ];
}

// ----- One cut, whose plates move ---------------------------------------------------------------------------------

/** The cut runs along 21 degrees south. Speeds there in centimeters a year, from the same model. */
export const ALONG = {
  west: -125,
  east: 20,
  kmPerDegree: 103.8,
  /** How fast the two sides of each ridge part, and the Nazca Plate comes to the trench. */
  pacificRidge: 14.9,
  trench: 6.4,
  atlanticRidge: 3.4,
} as const;
const LEFT = -7.45;
const PER_DEGREE = 14.9 / (ALONG.east - ALONG.west);
const PER_KM = PER_DEGREE / ALONG.kmPerDegree;
const alongX = (lon: number): number => LEFT + (lon - ALONG.west) * PER_DEGREE;
/** How far something goes in so many million years, in the picture's units. */
export const goes = (cm: number, millions: number): number =>
  cm * 10 * millions * PER_KM;
export const MILLIONS = [0, 5, 10] as const;
export const millionsAt = (step: number): number => {
  const i = Math.min(Math.floor(step), MILLIONS.length - 2);
  return lerp(MILLIONS[i]!, MILLIONS[i + 1]!, eased(step - i, 0.02, 0.98));
};
const PLACES = {
  ridge: -114,
  trench: -71.4,
  coast: -70.2,
  volcano: -67.8,
  eastCoast: -40.9,
  atlantic: -12,
  africa: 13.5,
} as const;
/** Where each ridge is after so many million years, with South America held still. */
export const ridgeAt = (millions: number): number =>
  alongX(PLACES.ridge) + goes(ALONG.trench - ALONG.pacificRidge / 2, millions);
export const atlanticAt = (millions: number): number =>
  alongX(PLACES.atlantic) + goes(ALONG.atlanticRidge / 2, millions);
const DEEP = {
  sea: 1.55,
  floor: 1.22,
  thick: 0.34,
  crust: 0.1,
  bottom: -2.62,
} as const;
/** The way of the sinking plate's top, by how far along it is past the trench. */
const SINK = { bend: 0.45, angle: 1.05, long: 2.35 } as const;
function sinkAt(s: number): { at: Vec; down: number } {
  const turned = Math.min(s, SINK.bend);
  const a = (turned / SINK.bend) * SINK.angle;
  const k = SINK.bend / SINK.angle;
  const x = alongX(PLACES.trench) + k * libm.sin(a);
  const y = DEEP.floor - k * (1 - libm.cos(a));
  const rest = Math.max(0, s - SINK.bend);
  return {
    at: [x + rest * libm.cos(SINK.angle), y - rest * libm.sin(SINK.angle)],
    down: a,
  };
}
/** A strip of the floor from one place to another along it, so deep under its top, past the trench too. */
function strip(
  from: number,
  to: number,
  top: number,
  under: number,
  sinks = true,
): Vec[] {
  const edge = alongX(PLACES.trench);
  const place = (x: number, d: number): Vec => {
    if (!sinks || x <= edge) {
      return [x, DEEP.floor - d];
    }
    const { at, down } = sinkAt(x - edge);
    return [at[0] - d * libm.sin(down), at[1] - d * libm.cos(down)];
  };
  const n = Math.max(1, Math.ceil((to - from) / 0.06));
  const xs = Array.from({ length: n + 1 }, (_, i) => lerp(from, to, i / n));
  return [
    ...xs.map((x) => place(x, top)),
    ...xs.toReversed().map((x) => place(x, under)),
  ];
}
/** Bands of floor, each made in five million years, by the age it has now at its near side. */
const BAND = 5;
function floorBands(
  ridge: number,
  half: number,
  way: 1 | -1,
  end: number,
  millions: number,
): { odd: Vec[][]; even: Vec[][] } {
  const out: { odd: Vec[][]; even: Vec[][] } = { odd: [], even: [] };
  const each = goes(half, 1);
  for (let k = -Math.ceil(millions / BAND) - 1; ; k++) {
    const [young, old] = [
      Math.max(0, k * BAND + millions),
      (k + 1) * BAND + millions,
    ];
    if (old <= 0) {
      continue;
    }
    const a = ridge + way * young * each;
    if (way > 0 ? a >= end : a <= end) {
      return out;
    }
    const b = ridge + way * old * each;
    const [x0, x1] = way > 0 ? [a, Math.min(b, end)] : [Math.max(b, end), a];
    (Math.abs(k) % 2 === 0 ? out.even : out.odd).push(
      strip(x0, x1, 0, DEEP.crust, ridge < 0),
    );
  }
}
export const MOVES_SAID = [
  "From the Pacific to Africa, along 21 degrees south. New floor is made at the ridges.",
  "In 5 million years, if it goes on as now: the old floor sinks back under South America.",
  "In 10 million years the Atlantic is 340 km wider, and the Pacific floor has slid 640 km under.",
] as const;
function moves({ step: t }: PlatesBuild): Element[] {
  const now = millionsAt(t);
  const east = goes(ALONG.atlanticRidge, now);
  const [ridge, mid] = [ridgeAt(now), atlanticAt(now)];
  const trench = alongX(PLACES.trench);
  const [coast, eastCoast] = [alongX(PLACES.coast), alongX(PLACES.eastCoast)];
  const africa = alongX(PLACES.africa) + east;
  const right = LEFT + 14.9;
  const sunk = trench + SINK.long;
  const bands = [
    floorBands(ridge, ALONG.pacificRidge / 2, -1, LEFT, now),
    floorBands(ridge, ALONG.pacificRidge / 2, 1, sunk, now),
    floorBands(mid, ALONG.atlanticRidge / 2, -1, eastCoast, now),
    floorBands(mid, ALONG.atlanticRidge / 2, 1, africa, now),
  ];
  const thin = (x: number, gap: number): number =>
    lerp(DEEP.crust, DEEP.thick, clamp(Math.abs(x - gap) / 1.3));
  const slab = (from: number, to: number, gap: number): Vec[] => {
    const xs = Array.from({ length: 41 }, (_, i) => lerp(from, to, i / 40));
    return [
      ...xs.map((x): Vec => [x, DEEP.floor]),
      ...xs.toReversed().map((x): Vec => [x, DEEP.floor - thin(x, gap)]),
    ];
  };
  const volcano = alongX(PLACES.volcano);
  const source = sinkAt(0.7).at;
  const pins = [
    {
      key: "pacificPin",
      x: alongX(-121) + goes(ALONG.trench - ALONG.pacificRidge, now),
    },
    { key: "nazcaPin", x: alongX(-95) + goes(ALONG.trench, now) },
    { key: "atlanticPin", x: alongX(-26) },
    { key: "africaPin", x: alongX(0) + east },
  ].filter((p) => p.x > LEFT + 0.05);
  const names: readonly (readonly [string, string, number])[] = [
    ["ridgeName", "East Pacific Rise", ridge],
    ["trenchName", "Peru–Chile Trench", trench - 1.0],
    ["andesName", "Andes", volcano + 0.28],
    ["southName", "South America", lerp(volcano, eastCoast, 0.62)],
    ["midName", "Mid-Atlantic Ridge", mid],
    ["africaName", "Africa", (africa + right) / 2],
  ];
  return [
    ...part("mantleBelow", [
      fill("warm", [box(LEFT, DEEP.bottom, right, DEEP.floor)], HUE.mantle),
    ]),
    ...part("overFloor", [
      fill(
        "water",
        [
          [
            [LEFT, DEEP.sea],
            [coast, DEEP.sea],
            [coast, DEEP.floor],
            [LEFT, DEEP.floor],
          ],
          [
            [eastCoast, DEEP.sea],
            [africa, DEEP.sea],
            [africa, DEEP.floor],
            [eastCoast, DEEP.floor],
          ],
        ],
        HUE.water,
      ),
    ]),
    ...part("movingPlates", [
      fill(
        "stiff",
        [
          slab(LEFT, ridge, ridge),
          slab(ridge, trench, ridge),
          strip(trench, sunk, DEEP.crust, DEEP.thick),
          slab(eastCoast, mid, mid),
          slab(mid, africa, mid),
          [
            [coast - 0.06, DEEP.floor],
            [eastCoast, DEEP.floor],
            [eastCoast, DEEP.floor - DEEP.thick],
            [coast + 0.32, DEEP.floor - DEEP.thick - 0.06],
          ],
          [
            [africa, DEEP.floor],
            [right, DEEP.floor],
            [right, DEEP.floor - DEEP.thick],
            [africa, DEEP.floor - DEEP.thick],
          ],
        ],
        HUE.plate,
      ),
      fill(
        "evenFloor",
        bands.flatMap((b) => b.even),
        HUE.floor,
      ),
      fill(
        "oddFloor",
        bands.flatMap((b) => b.odd),
        HUE.floorToo,
      ),
      fill(
        "continents",
        [
          [
            [coast - 0.05, DEEP.floor],
            [coast, DEEP.sea + 0.02],
            [volcano - 0.12, DEEP.sea + 0.3],
            [volcano, DEEP.sea + 0.44],
            [volcano + 0.12, DEEP.sea + 0.3],
            [volcano + 0.5, DEEP.sea + 0.26],
            [volcano + 0.8, DEEP.sea + 0.07],
            [eastCoast - 0.1, DEEP.sea + 0.05],
            [eastCoast, DEEP.sea - 0.02],
            [eastCoast + 0.05, DEEP.floor],
            [eastCoast, DEEP.floor - 0.06],
            [volcano + 0.8, DEEP.floor - 0.06],
            [volcano + 0.2, DEEP.floor - 0.2],
            [coast + 0.1, DEEP.floor - 0.08],
          ],
          [
            [africa - 0.05, DEEP.floor],
            [africa, DEEP.sea],
            [africa + 0.15, DEEP.sea + 0.08],
            [right, DEEP.sea + 0.1],
            [right, DEEP.floor - 0.06],
            [africa, DEEP.floor - 0.06],
          ],
        ],
        HUE.continent,
      ),
    ]),
    ...part("meltRises", [
      fill(
        "ridgeMelt",
        [ridge, mid].map((x): Vec[] => [
          [x, DEEP.floor + 0.03],
          [x + 0.13, DEEP.floor - DEEP.crust - 0.06],
          [x + 0.24, DEEP.floor - 0.62],
          [x - 0.24, DEEP.floor - 0.62],
          [x - 0.13, DEEP.floor - DEEP.crust - 0.06],
        ]),
        HUE.melt,
      ),
      pen(
        [
          [
            [source[0] + 0.02, source[1] + 0.05],
            [volcano, DEEP.floor - 0.3],
            [volcano, DEEP.sea + 0.42],
          ],
        ],
        HUE.melt,
        0.05,
        "arcMelt",
      ),
    ]),
    ...part(
      "markers",
      pins.flatMap(({ key, x }) => [
        pen(
          [
            [
              [x, DEEP.floor],
              [x, DEEP.floor + 0.2],
            ],
          ],
          INK,
          0.04,
          key,
        ),
        dots([[x, DEEP.floor + 0.22, 0.07]], INK, {
          key: `${key}Head`,
          ...BEHIND,
        }),
      ]),
    ),
    ...part(
      "placeNames",
      names.map(([key, says, x]) =>
        word(
          key,
          says,
          [clamp((x - LEFT - 1) / 12.9) * 12.9 + LEFT + 1, 2.3],
          0.25,
          "center",
        ),
      ),
    ),
    ...part("perYear", [
      word(
        "pacificRate",
        `parts ${ALONG.pacificRidge} cm a year`,
        [-6.1, -0.05],
        0.25,
        "center",
        INK,
      ),
      word(
        "trenchRate",
        `sinks ${ALONG.trench} cm a year`,
        [trench - 1.15, -1.2],
        0.25,
        "center",
        INK,
      ),
      word(
        "midRate",
        `parts ${ALONG.atlanticRidge} cm a year`,
        [alongX(PLACES.atlantic) + 0.15, -0.05],
        0.25,
        "center",
        INK,
      ),
      word(
        "solidStill",
        "the mantle: hot, solid, slowly creeping",
        [3.3, -2.2],
        0.25,
        "center",
        INK,
      ),
    ]),
    ...small(
      "scale",
      [
        "Each light or dark piece of floor was made in 5 million years. The pins ride on their plates; South America is held still.",
        "Depths are drawn about four times too deep, and the mountains and the sea more. One number, the years, moves it all.",
      ],
      [-7.45, -2.94],
    ),
    ...titles("How the plates move", MOVES_SAID[saidAt(t)]!),
  ];
}

// ----- The kinds of border ----------------------------------------------------------------------------------------

export const BORDERS_SAID = [
  "Apart: hot rock rises into the gap, and makes new ocean floor.",
  "Together, an ocean plate under another: a deep trench, and a row of volcanoes.",
  "Together, two continents: neither sinks far. They crumple into mountains.",
  "Past each other: a long fault. Nothing is made there, and nothing sinks.",
] as const;
interface Panel {
  readonly key: string;
  readonly heading: string;
  readonly says: readonly string[];
  readonly hue: string;
  readonly draw: (at: Vec, moved: number) => Element[];
}
const PANEL = { wide: 2.95, tall: 1.55 } as const;
const PANELS: readonly Panel[] = [
  {
    key: "platesApart",
    heading: "Apart: Iceland",
    says: [
      "1.9 cm a year. Apart makes a",
      "ridge: mountains 50,000 km long",
      "around the Earth, mostly under",
      "the sea. Iceland stands on them.",
    ],
    hue: HUE.apart,
    draw: ([x, y], m) => {
      const gap = 0.08 + 0.3 * m;
      const c = x + PANEL.wide / 2;
      const half = (s: 1 | -1): Vec[] => [
        [c + s * gap * 0.35, y + 1.22],
        [c + s * (gap * 0.35 + 0.35), y + 1.06],
        [c + (s * PANEL.wide) / 2, y + 0.95],
        [c + (s * PANEL.wide) / 2, y + 0.5],
        [c + s * (gap + 0.2), y + 0.75],
      ];
      return [
        fill("warm", [box(x, y, x + PANEL.wide, y + 0.95)], HUE.mantle),
        fill(
          "risen",
          [
            [
              [c - gap * 0.4, y + 1.22],
              [c + gap * 0.4, y + 1.22],
              [c + gap + 0.24, y + 0.8],
              [c + gap + 0.25, y + 0.55],
              [c + 0.28, y],
              [c - 0.28, y],
              [c - gap - 0.25, y + 0.55],
              [c - gap - 0.24, y + 0.8],
            ],
          ],
          HUE.melt,
        ),
        fill("crusts", [half(-1), half(1)], HUE.floor),
        ...arrow("west", [c - 0.75, y + 1.42], [c - 1.45, y + 1.42]),
        ...arrow("east", [c + 0.75, y + 1.42], [c + 1.45, y + 1.42]),
      ];
    },
  },
  {
    key: "plateSinks",
    heading: "Together: Chile",
    says: [
      "6.4 cm a year. The ocean plate",
      "is heavier, and sinks. It makes",
      "a trench up to 8 km deep, the",
      "Andes with their volcanoes, and",
      "the strongest earthquakes.",
    ],
    hue: HUE.together,
    draw: ([x, y], m) => {
      const k = 0.35 * m;
      const bend = x + 1.25;
      return [
        fill("warm", [box(x, y, x + PANEL.wide, y + 1.0)], HUE.mantle),
        fill(
          "crusts",
          [
            [
              [x, y + 1.0],
              [bend - 0.2, y + 0.98],
              [bend + 0.15, y + 0.8],
              [bend + 0.65 + k * 0.7, y + 0.12 - k * 0.05 + 0.12 * (1 - m)],
              [bend + 0.42 + k * 0.7, y + 0.02 + 0.1 * (1 - m)],
              [bend - 0.05, y + 0.6],
              [bend - 0.35, y + 0.72],
              [x, y + 0.72],
            ],
          ],
          HUE.floor,
        ),
        fill(
          "land",
          [
            [
              [bend + 0.02, y + 0.94],
              [bend + 0.3, y + 1.1],
              [bend + 0.72, y + 1.22 + 0.1 * m],
              [bend + 0.88, y + 1.38 + 0.14 * m],
              [bend + 1.04, y + 1.22 + 0.1 * m],
              [bend + 1.5, y + 1.12],
              [x + PANEL.wide, y + 1.1],
              [x + PANEL.wide, y + 0.72],
              [bend + 0.7, y + 0.66],
              [bend + 0.25, y + 0.78],
            ],
          ],
          HUE.continent,
        ),
        pen(
          [
            [
              [bend + 0.72, y + 0.36],
              [bend + 0.88, y + 0.7],
              [bend + 0.88, y + 1.34 + 0.14 * m],
            ],
          ],
          HUE.melt,
          0.07,
          "risen",
        ),
        ...arrow("east", [x + 0.1, y + 1.22], [x + 0.8, y + 1.22]),
      ];
    },
  },
  {
    key: "platesCrumple",
    heading: "Together: the Himalaya",
    says: [
      "4.9 cm a year. India has pushed",
      "into Asia for some 50 million",
      "years. The crust folds and is",
      "stacked thick, and makes the",
      "highest mountains on Earth.",
    ],
    hue: HUE.together,
    draw: ([x, y], m) => {
      const c = x + PANEL.wide / 2 + 0.1;
      const up = 0.12 + 0.34 * m;
      const push = 0.16 * (1 - m);
      return [
        fill("warm", [box(x, y, x + PANEL.wide, y + 0.95)], HUE.mantle),
        fill(
          "land",
          [
            [
              [x, y + 1.0],
              [c - 0.75 - push, y + 1.0],
              [c - 0.45, y + 1.02 + up * 0.55],
              [c - 0.28, y + 1.0 + up * 0.4],
              [c - 0.05, y + 1.02 + up],
              [c + 0.12, y + 1.0 + up * 0.66],
              [c + 0.3, y + 1.02 + up * 0.82],
              [c + 0.62, y + 1.0 + up * 0.5],
              [c + 1.1 + push, y + 1.0 + up * 0.42],
              [x + PANEL.wide, y + 1.02 + up * 0.3],
              [x + PANEL.wide, y + 0.66],
              [c + 0.6, y + 0.62 - up * 0.55],
              [c + 0.05, y + 0.62 - up],
              [c - 0.6, y + 0.66],
              [x, y + 0.66],
            ],
          ],
          HUE.continent,
        ),
        pen(
          [
            [
              [c - 0.5, y + 1.0 + up * 0.5],
              [c - 0.1, y + 0.9],
              [c + 0.45, y + 0.72 - up * 0.4],
            ],
            [
              [c - 0.08, y + 1.0 + up * 0.9],
              [c + 0.25, y + 0.95],
              [c + 0.75, y + 0.76 - up * 0.2],
            ],
          ],
          HUE.landLine,
          0.03,
          "faults",
        ),
        ...arrow("north", [x + 0.1, y + 1.3], [x + 0.8, y + 1.3]),
      ];
    },
  },
  {
    key: "platesPast",
    heading: "Past each other: California",
    says: [
      "4.6 cm a year, seen from above.",
      "The San Andreas Fault takes up",
      "most of it. A stream across it is",
      "carried to one side. Strong",
      "quakes, and no volcanoes.",
    ],
    hue: HUE.past,
    draw: ([x, y], m) => {
      const c = y + 0.72;
      const s = 0.42 * m;
      const mid = x + PANEL.wide / 2;
      return [
        fill("upper", [box(x, c, x + PANEL.wide, y + 1.5)], HUE.continent),
        fill("lower", [box(x, y, x + PANEL.wide, c)], HUE.plate),
        pen(
          [
            [
              [mid - 0.18, y + 1.5],
              [mid - 0.05, y + 1.2],
              [mid - 0.1, y + 0.95],
              [mid, c],
              [mid - s, c],
              [mid - s + 0.08, y + 0.45],
              [mid - s - 0.03, y + 0.2],
              [mid - s + 0.05, y],
            ],
          ],
          HUE.water,
          0.08,
          "stream",
        ),
        pen(
          [
            [
              [x, c],
              [x + PANEL.wide, c],
            ],
          ],
          HUE.past,
          0.05,
          "fault",
        ),
        ...arrow("one", [x + 2.05, y + 1.2], [x + 2.7, y + 1.2]),
        ...arrow("other", [x + 0.95, y + 0.3], [x + 0.3, y + 0.3]),
      ];
    },
  },
];
function borders({ step: t }: PlatesBuild): Element[] {
  return [
    ...PANELS.flatMap(({ key, heading, says, hue, draw }, i) => {
      const at: Vec = [i % 2 === 0 ? -7.45 : 0.25, i < 2 ? 2.35 : -0.6];
      return part(
        key,
        [
          fill(
            "band",
            [box(at[0], at[1] + 0.33, at[0] + 7.2, at[1] + 0.4)],
            hue,
          ),
          head(heading, [at[0], at[1] - 0.05]),
          ...draw([at[0], at[1] - 1.95], i === 0 ? 1 : into(t, i)),
          ...small("says", says, [at[0] + PANEL.wide + 0.18, at[1] - 0.52]),
        ],
        comes(t, i),
      );
    }),
    ...small(
      "handDrawn",
      [
        "Cuts through the ground but the last, which is seen from above. Drawn by hand, and far too tall for their width.",
      ],
      [-7.45, -3.2],
    ),
    ...titles("Where plates meet", BORDERS_SAID[saidAt(t)]!),
  ];
}

// ----- An earthquake ----------------------------------------------------------------------------------------------

/** Two plates from above, the fault between them, and lines that were straight across it. */
const FIELD = {
  x0: -7.45,
  x1: 0.35,
  y0: -2.62,
  y1: 2.7,
  fault: -3.55,
} as const;
/** How far the plates have gone past each other when the fault slips, in the picture's units. */
export const SLIP = 1.1;
/** How wide the part is that bends, on each side. */
const SOFT = 0.75;
const LINES_AT = [-1.9, -0.9, 0.1, 1.1, 2.1] as const;
export interface Strain {
  /** How far the plates have moved far from the fault, 0 to 1. */
  readonly moved: number;
  /** How much of that the fault has caught up with, 0 to 1. */
  readonly slipped: number;
}
export const strainAt = (step: number): Strain => ({
  moved: into(Math.min(step, 1), 1),
  slipped: eased(step - 1, 0.15, 0.65),
});
/** How far a place so far from the fault has gone: the fault's own elastic bend, and what the slip sets free. */
export function shiftAt(away: number, { moved, slipped }: Strain): number {
  const side = away < 0 ? -1 : 1;
  const bent = (SLIP / Math.PI) * libm.atan(away / (SOFT * 0.5));
  return moved * lerp(bent, (side * SLIP) / 2, slipped);
}
export const QUAKE_SAID = [
  "Two plates, seen from above. Friction holds them fast at the fault between them.",
  "The plates go on, over many years. The rock at the fault sticks, and bends.",
  "When the strain is too much the fault slips, and the rock springs straight again.",
  "The slip sends out waves. They are the shaking that people feel.",
] as const;
/** How far the waves have come, as P and S go in rock: S at about six tenths of P's speed. */
export const wavesAt = (step: number): { p: number; s: number } => {
  const p = 3.75 * clamp((step - 1.75) / 1.25);
  return { p, s: p * 0.58 };
};
/** A ring round the start, kept inside the field. */
function wave(r: number): Vec[][] {
  const at: Vec = [FIELD.fault, 0.15];
  const out: Vec[][] = [];
  let run: Vec[] = [];
  for (const q of ring(at, r, 0, TAU, 120)) {
    const within =
      q[0] > FIELD.x0 + 0.04 &&
      q[0] < FIELD.x1 - 0.04 &&
      q[1] > FIELD.y0 + 0.04 &&
      q[1] < FIELD.y1 - 0.04;
    if (within) {
      run.push(q);
    } else if (run.length > 0) {
      out.push(run);
      run = [];
    }
  }
  if (run.length > 0) {
    out.push(run);
  }
  return out.filter((l) => l.length > 1);
}
function quake({ step: t }: PlatesBuild): Element[] {
  const strain = strainAt(t);
  const { p, s } = wavesAt(t);
  const across = LINES_AT.map((y) => [
    ...Array.from({ length: 25 }, (_, i): Vec => {
      const x = lerp(FIELD.x0, FIELD.fault, i / 24);
      const away = Math.min(-1e-4, x - FIELD.fault);
      return [x, y + shiftAt(away, strain)];
    }),
    ...Array.from({ length: 25 }, (_, i): Vec => {
      const x = lerp(FIELD.fault, FIELD.x1, i / 24);
      const away = Math.max(1e-4, x - FIELD.fault);
      return [x, y + shiftAt(away, strain)];
    }),
  ]);
  const X = 0.85;
  const said = saidAt(t);
  return [
    ...part("bothSides", [
      fill(
        "leftPlate",
        [box(FIELD.x0, FIELD.y0, FIELD.fault, FIELD.y1)],
        HUE.continent,
      ),
      fill(
        "rightPlate",
        [box(FIELD.fault, FIELD.y0, FIELD.x1, FIELD.y1)],
        HUE.plate,
      ),
      ...arrow("down", [-6.95, 0.55], [-6.95, -0.35], INK, 0.09),
      ...arrow("up", [-0.15, -0.35], [-0.15, 0.55], INK, 0.09),
    ]),
    ...part("straightLines", [pen(across, INK, 0.045, "wereStraight")]),
    ...part("faultLine", [
      pen(
        [
          [
            [FIELD.fault, FIELD.y0],
            [FIELD.fault, FIELD.y1],
          ],
        ],
        HUE.past,
        0.07,
        "fault",
      ),
    ]),
    ...part(
      "spreading",
      p < 0.05
        ? []
        : [
            pen(wave(p), HUE.pWave, 0.07, "pRing"),
            pen(wave(s), HUE.sWave, 0.09, "sRing"),
          ],
      clamp((t - 1.75) / 0.25),
    ),
    ...listed(
      "whatHappens",
      ["Stuck", "Bent", "It slips", "Waves"][said]!,
      (
        [
          [
            "The plates never stop moving. At the fault the",
            "rock is pressed together so hard that it can't.",
            "The black lines run straight across it, as a fence",
            "or a road would.",
          ],
          [
            "Ten, a hundred or many hundred years of plate",
            "movement are stored in the bent rock, as in a",
            "drawn bow. In some places a fault creeps along",
            "instead, and little is stored.",
          ],
          [
            "In seconds to minutes the fault catches up. In the",
            "strongest quakes it moves many meters, along",
            "hundreds of kilometers. The lines are straight",
            "again, and broken where they cross the fault.",
          ],
          [
            "P waves come first, and S waves after them, often",
            "stronger. Smaller quakes, aftershocks, can follow for",
            "days to years. And the rock begins to bend again.",
          ],
        ] as const
      )[said]!,
      [X, 2.4],
      6.6,
      HUE.past,
    ),
    ...part(
      "waveKey",
      [
        pen(
          [
            [
              [X, 0.33],
              [X + 0.4, 0.33],
            ],
          ],
          HUE.pWave,
          0.07,
          "pKey",
        ),
        word(
          "pSays",
          "P waves, about 6 km a second in the crust",
          [X + 0.55, 0.24],
          0.25,
          "left",
        ),
        pen(
          [
            [
              [X, -0.04],
              [X + 0.4, -0.04],
            ],
          ],
          HUE.sWave,
          0.09,
          "sKey",
        ),
        word(
          "sSays",
          "S waves, about 3.5 km a second",
          [X + 0.55, -0.13],
          0.25,
          "left",
        ),
      ],
      comes(t, 3),
    ),
    ...listed(
      "noDay",
      "Can anyone say when?",
      [
        "No. Nobody has ever predicted the day of a strong",
        "earthquake, and nobody knows how to. What can be",
        "said is how likely one is in a place over many years.",
        "Warnings by phone come from a quake that has begun,",
        "some seconds ahead of its S waves.",
      ],
      [X, -0.75],
      6.6,
      HUE.plain,
    ),
    plea(COVER),
    ...titles("Why an earthquake happens", QUAKE_SAID[said]!),
  ];
}

// ----- Magnitude --------------------------------------------------------------------------------------------------

/** How many times the energy one step of magnitude is, and the movement on a recorder. */
export const STEP = { energy: 32, swing: 10 } as const;
/** How many times as much energy a magnitude has as magnitude 5: a thousandfold in two steps. */
export const energyOf = (magnitude: number): number =>
  libm.pow(1000, (magnitude - 5) / 2);
/** The side of the square that stands for magnitude 5. */
export const SIDE = 0.118;
/** Earthquakes a year of at least that magnitude, in the US Geological Survey's catalog: 2016 to 2025 for 5 and 6, and 1976 to 2025 for 7 and 8. */
export const EACH_YEAR = [
  { m: 5, n: "1,760" },
  { m: 6, n: "130" },
  { m: 7, n: "14" },
  { m: 8, n: "about 1" },
] as const;
export const MAGNITUDE_SAID = [
  "One step up in magnitude is about 32 times the energy.",
  "Two steps are about 1,000 times: 32 times 32.",
  "The stronger, the rarer. And nobody can say the day of the next one.",
] as const;
function magnitude({ step: t }: PlatesBuild): Element[] {
  const y = -2.35;
  const sizes = [
    { key: "asFive", m: 5, x: -7.1, n: 0 },
    { key: "asSix", m: 6, x: -6.35, n: 0 },
    { key: "asSeven", m: 7, x: -5.0, n: 1 },
  ] as const;
  return [
    ...sizes.flatMap(({ key, m, x, n }) => {
      const a = SIDE * Math.sqrt(energyOf(m));
      return part(
        key,
        [
          fill("square", [box(x, y, x + a, y + a)], HUE.energy),
          word("of", String(m), [x + a / 2, y - 0.36], 0.29, "center"),
        ],
        comes(t, n),
      );
    }),
    word(
      "areas",
      "Each square's area is the energy that goes out as waves.",
      [-7.45, 2.35],
      0.25,
      "left",
      HUE.said,
    ),
    ...listed(
      "whatItSays",
      "What magnitude says",
      [
        "How big the earthquake itself was: one number for",
        "the whole quake, from how far the fault slipped and",
        "how much of it. On a recorder one step is 10 times",
        "the swing; in energy, about 32 times.",
      ],
      [0.85, 2.4],
      6.6,
      HUE.energy,
    ),
    ...listed(
      "whatItDoesNot",
      "What it doesn't",
      [
        "How hard the ground shakes where someone is. That",
        "is less far away, and more on soft ground. Another",
        "scale, intensity, tells it place by place.",
      ],
      [0.85, 0.2],
      6.6,
      HUE.plain,
      comes(t, 1),
    ),
    ...listed(
      "howMany",
      "How many a year, in the world",
      [],
      [0.85, -1.65],
      6.6,
      HUE.quakes,
      comes(t, 2),
      EACH_YEAR.flatMap(({ m, n }, i) => [
        word(`n${m}`, n, [0.85 + i * 1.65, -2.15], 0.33, "left"),
        word(
          `of${m}`,
          `of ${m} or more`,
          [0.85 + i * 1.65, -2.5],
          0.25,
          "left",
          HUE.said,
        ),
      ]),
    ),
    plea(COVER),
    ...titles("What magnitude means", MAGNITUDE_SAID[saidAt(t)]!),
  ];
}

// ----- A tsunami --------------------------------------------------------------------------------------------------

/** A long wave's speed in water so deep, in kilometers an hour: the square root of gravity times depth. */
export const tsunamiSpeed = (meters: number): number =>
  Math.sqrt(9.8 * meters) * 3.6;
const SEA = { x0: -7.45, x1: 7.45, top: 1.0, deep: -2.05, coast: 5.6 } as const;
/** How deep the sea is along the picture, in meters. */
export function depthAt(x: number): number {
  if (x < 2.2) {
    return 4600;
  }
  if (x < 4.2) {
    return lerp(4600, 150, eased((x - 2.2) / 2, 0, 1));
  }
  return lerp(150, 0, clamp((x - 4.2) / (SEA.coast - 4.2)));
}
const floorY = (x: number): number =>
  x >= SEA.coast
    ? SEA.top + Math.min(0.75, (x - SEA.coast) * 0.42)
    : SEA.top - (depthAt(x) / 4600) * (SEA.top - SEA.deep);
/** Where the first wave is, and how high and how long it is drawn: higher and shorter as the sea gets shallow. */
export const WAVE_AT = [-4.6, 0.2, 4.75] as const;
export function waveOf(step: number): {
  at: number;
  high: number;
  long: number;
} {
  const i = Math.min(Math.floor(step), 1);
  const at = lerp(WAVE_AT[i]!, WAVE_AT[i + 1]!, into(step, i + 1));
  const share = Math.max(depthAt(at), 12) / 4600;
  return {
    at,
    high: 0.09 / Math.sqrt(Math.sqrt(share)),
    long: Math.max(0.42, 1.9 * Math.sqrt(share)),
  };
}
export const TSUNAMI_SAID = [
  "A quake under the sea lifts the floor, and all the water above it.",
  "Out at sea the waves are low and very long, and as fast as a jet plane.",
  "Near the coast they slow down, and pile up. Often there are several.",
] as const;
function tsunami({ step: t }: PlatesBuild): Element[] {
  const { at, high, long } = waveOf(t);
  const xs = Array.from({ length: 241 }, (_, i) =>
    lerp(SEA.x0, SEA.x1, i / 240),
  );
  const bump = (x: number, c: number, w: number, h: number): number => {
    const u = (x - c) / w;
    return Math.abs(u) >= 1 ? 0 : (h * (1 + libm.cos(Math.PI * u))) / 2;
  };
  const gone = comes(t, 1);
  const wet = (x: number): number =>
    Math.max(
      floorY(x),
      SEA.top +
        bump(x, at, long, high) +
        gone * bump(x, at - long * 2.1, long, high * 0.8),
    );
  const sea = xs.filter((x) => wet(x) - floorY(x) > 1e-4 || x < SEA.coast);
  const lift = 0.2 * into(Math.min(t + 1, 1), 1);
  const shown = [WAVE_AT[0], WAVE_AT[1], WAVE_AT[2]];
  const rates = [
    { key: "deepRate", x: 0.1, m: 4600, n: 1 },
    { key: "shelfRate", x: 4.35, m: 150, n: 2 },
  ] as const;
  return [
    ...part("tsunamiWaves", [
      fill(
        "water",
        [
          [
            ...sea.map((x): Vec => [x, wet(x)]),
            ...sea.toReversed().map((x): Vec => [x, floorY(x)]),
          ],
        ],
        HUE.water,
      ),
    ]),
    ...part("seaBed", [
      fill(
        "ground",
        [
          [
            ...xs.map((x): Vec => [
              x,
              floorY(x) + bump(x, shown[0]! + 0.15, 1.0, lift),
            ]),
            [SEA.x1, -2.36],
            [SEA.x0, -2.36],
          ],
        ],
        HUE.continent,
      ),
      pen(
        [
          [
            [shown[0]! - 1.1, -2.32],
            [shown[0]! - 0.35, SEA.deep + 0.14],
          ],
        ],
        HUE.past,
        0.07,
        "seaFault",
      ),
      ...arrow(
        "lifts",
        [shown[0]! + 0.15, -2.3],
        [shown[0]! + 0.15, -1.9],
        INK,
        0.07,
      ),
    ]),
    ...part("waveWords", [
      ...small(
        "liftSays",
        ["the floor rises a few", "meters, along hundreds", "of kilometers"],
        [-7.35, 2.6],
      ),
    ]),
    ...rates.flatMap(({ key, x, m, n }) =>
      part(
        key,
        [
          word(
            "fast",
            `${Math.round(tsunamiSpeed(m) / 10) * 10} km an hour`,
            [x, 2.55],
            0.29,
            "center",
          ),
          word(
            "under",
            `in ${m.toLocaleString("en-US")} m of water`,
            [x, 2.2],
            0.25,
            "center",
            HUE.said,
          ),
        ],
        comes(t, n),
      ),
    ),
    ...part(
      "highGround",
      [
        ...arrow("goUp", [6.5, 1.55], [7.25, 1.95], HUE.urgent, 0.09),
        word("upSays", "up", [6.55, 1.95], 0.29, "center", HUE.plea),
      ],
      1,
    ),
    ...small(
      "scale",
      [
        "Out at sea a wave is a few meters high at most, and tens to hundreds of kilometers long. Here it is drawn far too high and short.",
      ],
      [-7.45, -2.65],
    ),
    word("higher", HIGHER, [-7.45, -2.98], 0.27, "left", HUE.plea),
    word("signs", SIGNS, [-7.45, -3.31], 0.25, "left", HUE.plea),
    ...titles("What a tsunami is", TSUNAMI_SAID[saidAt(t)]!),
  ];
}

// ----- Why rock melts ---------------------------------------------------------------------------------------------

/** At what temperature dry mantle rock begins to melt, in degrees Celsius, by pressure in gigapascals (Katz and others 2003). */
export const meltsAt = (gpa: number): number =>
  1085.7 + 132.9 * gpa - 5.1 * gpa * gpa;
/** How much lower that is with so much water in the melt, in parts of 100 by weight, by the same. */
export const waterLowers = (water: number): number =>
  43 * libm.pow(water, 0.75);
/** Kilometers of rock for each gigapascal, about. */
const KM_PER_GPA = 31;
/** Each reason as a way in temperature and depth. */
export const REASONS = {
  ridge: { from: [1410, 130], to: [1365, 20], water: 0 },
  sinking: { from: [1290, 100], to: [1290, 100], water: 8 },
  hotSpot: { from: [1620, 190], to: [1570, 80], water: 0 },
} as const;
const CHART = {
  wide: 3.55,
  tall: 1.85,
  t0: 1000,
  t1: 1750,
  deep: 200,
} as const;
export const VOLCANO_SAID = [
  "At a ridge: rock rises, the weight on it is less, and it melts. No extra heat is needed.",
  "Over a sinking plate: water comes out of it, and wet rock melts sooner.",
  "At a hot spot: rock from deep down comes up hotter, and melts deeper than at a ridge.",
] as const;
function chartOf(key: keyof typeof REASONS, [x, y]: Vec, m: number): Element[] {
  const at = (deg: number, km: number): Vec => [
    x + ((deg - CHART.t0) / (CHART.t1 - CHART.t0)) * CHART.wide,
    y - (km / CHART.deep) * CHART.tall,
  ];
  const { from, to, water } = REASONS[key];
  const curve = (lower: number): Vec[] =>
    Array.from({ length: 41 }, (_, i) => (i / 40) * CHART.deep)
      .map((km): Vec => [meltsAt(km / KM_PER_GPA) - lower, km])
      .filter(([deg]) => deg >= CHART.t0 && deg <= CHART.t1)
      .map(([deg, km]) => at(deg, km));
  const here = at(lerp(from[0], to[0], m), lerp(from[1], to[1], m));
  const dry = curve(0);
  const wet = curve(waterLowers(water) * m);
  const edge = water === 0 ? dry : wet;
  const molten =
    meltsAt(lerp(from[1], to[1], m) / KM_PER_GPA) -
      waterLowers(water) * (water === 0 ? 0 : m) <=
    lerp(from[0], to[0], m);
  return [
    fill("solidRock", [box(x, y - CHART.tall, x + CHART.wide, y)], HUE.mantle),
    fill(
      "someMelt",
      [
        [
          ...edge,
          [x + CHART.wide, edge.at(-1)![1]],
          [x + CHART.wide, y],
          ...(edge[0]![1] < y - 1e-6 ? [[x, y] as Vec] : []),
        ],
      ],
      HUE.card,
    ),
    ...(water === 0 ? [] : [pen([dry], HUE.line, 0.025, "dryCurve")]),
    pen([edge], HUE.melt, 0.05, "melting"),
    ...(water === 0
      ? [pen([[at(from[0], from[1]), here]], INK, 0.05, "way")]
      : []),
    dots([[...here, 0.1]], molten ? HUE.melt : HUE.solid, {
      key: molten ? "melted" : "stillSolid",
      ...BEHIND,
    }),
    word(
      "solidSays",
      "solid",
      [x + 0.12, y - CHART.tall + 0.12],
      0.25,
      "left",
      INK,
    ),
    word(
      "meltSays",
      "melting",
      [x + CHART.wide - 0.1, y - 0.32],
      0.25,
      "right",
      INK,
    ),
    word(
      "hotter",
      "hotter →",
      [x + CHART.wide, y - CHART.tall - 0.3],
      0.25,
      "right",
      HUE.said,
    ),
    word(
      "deeper",
      `↓ to ${CHART.deep} km deep`,
      [x, y - CHART.tall - 0.3],
      0.25,
      "left",
      HUE.said,
    ),
  ];
}
function volcano({ step: t }: PlatesBuild): Element[] {
  const cols = [
    {
      key: "atRidge",
      reason: "ridge",
      heading: "A ridge: less weight",
      says: [
        "Plates part, and solid mantle rises",
        "to fill the gap. Near the top the",
        "pressure is low, and some of it melts.",
        "Iceland, and the floor of the sea.",
      ],
      hue: HUE.apart,
    },
    {
      key: "overSinking",
      reason: "sinking",
      heading: "A sinking plate: water",
      says: [
        "At about 100 km the sinking plate",
        "sweats out water. The rock above it",
        "is no hotter, but wet it melts at a",
        "lower heat. The Andes, Japan.",
      ],
      hue: HUE.together,
    },
    {
      key: "atHotSpot",
      reason: "hotSpot",
      heading: "A hot spot: more heat",
      says: [
        "Rock about 200 degrees hotter",
        "comes up in one place, even in the",
        "middle of a plate. The plate moves",
        "over it, and volcanoes line up, as",
        "the islands of Hawaii do.",
      ],
      hue: HUE.melt,
    },
  ] as const;
  return [
    ...cols.flatMap(({ key, reason, heading, says, hue }, i) => {
      const x = -7.45 + i * 5.05;
      return listed(
        key,
        heading,
        says,
        [x, 2.4],
        4.7,
        hue,
        comes(t, i),
        chartOf(reason, [x, 0.25], i === 0 ? 1 : into(t, i)),
      );
    }),
    ...small(
      "scale",
      [
        "The dot is a piece of mantle rock, and the red line the heat at which it begins to melt. Molten rock is called magma; it is lighter",
        "than the rock around it, and rises. Where it comes out it is lava. Only a part of the rock melts, and all around it is solid.",
      ],
      [-7.45, -2.62],
    ),
    ...titles("Why there are volcanoes", VOLCANO_SAID[saidAt(t)]!),
  ];
}

// ----- How it was found out ---------------------------------------------------------------------------------------

/** About which pole, in degrees east and north, and how far South America turns to fit Africa (Bullard and others 1965). */
export const FIT = { pole: [-30.6, 44.0], turn: 57 } as const;
/** Where Mesosaurus is found, in degrees east and north. */
export const FOSSILS = {
  america: [
    [-49, -24],
    [-51, -28],
    [-55, -31],
  ],
  africa: [
    [18, -26],
    [21, -29],
    [24, -28.5],
  ],
} as const;
const VIEW_AT = { lon: -14, lat: -12, x: -4.3, y: 0.0, r: 3.55 } as const;
const seen = viewFrom(VIEW_AT.lon, VIEW_AT.lat);
const placed = ([lon, lat]: Vec): Vec => {
  const [u, v] = seen(lon, lat);
  return [VIEW_AT.x + u * VIEW_AT.r, VIEW_AT.y + v * VIEW_AT.r];
};
/** A place of South America once the continent has turned so far back. */
export const turnedBack = ([lon, lat]: Vec, share: number): Vec =>
  fromUnit(rotationAbout(FIT.pole, FIT.turn * share)(toUnit(lon, lat)));
export const FOUND_SAID = [
  "People saw it early: the coasts of Africa and South America look alike.",
  "In 1912 Alfred Wegener said they had been one, and had the same fossils to show.",
  "Few believed him. He couldn't say what would move a continent, and his guess was wrong.",
  "From 1963 stripes on the sea floor showed it: the floor itself is moving apart.",
] as const;
/** When the Earth's magnetic field turned over, in millions of years ago (Cande and Kent 1995). */
export const TURNS = [0.78, 2.58, 3.58, 4.18] as const;
function found({ step: t }: PlatesBuild): Element[] {
  const back = into(Math.min(t, 1), 1);
  const america = degrees(AMERICA).map((p) => placed(turnedBack(p, back)));
  const africa = degrees(AFRICA).map(placed);
  const bones = (
    at: readonly (readonly [number, number])[],
    turned: number,
  ): Vec[] => at.map((p) => placed(turned === 0 ? p : turnedBack(p, turned)));
  const X = 0.15;
  const stripes = comes(t, 3);
  const S = { x: 3.8, y: -2.2, half: 3.5, tall: 0.55 } as const;
  const per = S.half / 5;
  const grown = into(t, 3);
  // Floor made while the field pointed as today is dark, and the rest light.
  const marks = [0, ...TURNS, 5];
  const kept = (dark: boolean): Vec[][] =>
    marks.slice(0, -1).flatMap((a, i) => {
      if ((i % 2 === 0) !== dark) {
        return [];
      }
      const [u, v] = [a * per * grown, marks[i + 1]! * per * grown];
      return [
        box(S.x + u, S.y, S.x + v, S.y + S.tall),
        box(S.x - v, S.y, S.x - u, S.y + S.tall),
      ];
    });
  return [
    ...part("fittedCoasts", [
      fill("africaShape", [africa], HUE.continent),
      fill("americaShape", [america], HUE.landLine),
      word("africaName", "Africa", placed([20, 5]), 0.29, "center", INK),
      word(
        "americaName",
        "South America",
        ((at: Vec): Vec => [Math.max(-6.5, at[0]), at[1]])(
          placed(turnedBack([-58, -8], back)),
        ),
        0.25,
        "center",
        INK,
      ),
    ]),
    ...part(
      "sameFossils",
      [
        dots(
          [...bones(FOSSILS.america, back), ...bones(FOSSILS.africa, 0)].map(
            ([x, y]) => [x, y, 0.1] as const,
          ),
          HUE.melt,
          { key: "bones", ...BEHIND },
        ),
      ],
      comes(t, 1),
    ),
    ...listed(
      "theFit",
      "The coasts fit",
      [
        "A map maker, Abraham Ortelius, wrote of it in 1596. They fit",
        "best not at the beach but at the foot of the shelf, under water.",
      ],
      [X, 2.4],
      7.3,
      HUE.continent,
    ),
    ...listed(
      "theFossils",
      "The same fossils",
      [
        "The red dots: Mesosaurus, a small reptile of shallow water,",
        "found in both places. It could hardly have swum an ocean.",
      ],
      [X, 1.1],
      7.3,
      HUE.melt,
      comes(t, 1),
    ),
    ...listed(
      "notBelieved",
      "Why he wasn't believed",
      [
        "He thought that continents plowed through the sea floor. Rock",
        "would break, others said. And no one had mapped that floor.",
      ],
      [X, -0.2],
      7.3,
      HUE.plain,
      comes(t, 2),
    ),
    ...part(
      "floorStripes",
      [
        fill("band", [box(X, -1.17, X + 7.3, -1.1)], HUE.floor),
        fill("darkStripes", kept(true), HUE.floor),
        fill("lightStripes", kept(false), HUE.floorToo),
        pen(
          [
            [
              [S.x, S.y - 0.06],
              [S.x, S.y + S.tall + 0.06],
            ],
          ],
          HUE.melt,
          0.06,
          "ridgeLine",
        ),
        word(
          "headToo",
          "Stripes on the sea floor, the same on both sides of a ridge",
          [X, -1.47],
          0.25,
          "left",
        ),
        ...[1, 3, 5].flatMap((age) => [
          word(
            `age${age}`,
            String(age),
            [S.x + age * per - (age === 5 ? 0.06 : 0), S.y - 0.32],
            0.25,
            "center",
            HUE.said,
          ),
        ]),
        word(
          "years",
          "million years old",
          [S.x - 1.9, S.y - 0.32],
          0.25,
          "center",
          HUE.said,
        ),
        ...small(
          "says",
          [
            "As new floor cools it keeps the way the magnetic field points.",
            "The field has turned over often, and both sides record it.",
          ],
          [X, -2.84],
        ),
      ],
      stripes,
    ),
    ...titles("How it was found out", FOUND_SAID[saidAt(t)]!),
  ];
}

// ----- What to do -------------------------------------------------------------------------------------------------

export const CARDS = [
  {
    key: "dropDown",
    name: "1  Drop",
    says: [
      "Get down on your hands and knees",
      "where you are, before the shaking",
      "throws you down.",
    ],
  },
  {
    key: "takeCover",
    name: "2  Cover",
    says: [
      "Cover your head and neck with an",
      "arm. Get under a sturdy table if one",
      "is near, or beside an inside wall.",
    ],
  },
  {
    key: "holdOn",
    name: "3  Hold on",
    says: [
      "Hold on to the table, and move with",
      "it, until the shaking stops. No table?",
      "Hold your head with both arms.",
    ],
  },
] as const;
const CARD = { x: -7.45, w: 4.82, apart: 5.04, y0: -0.72, y1: 2.62 } as const;
/** How much larger the people and the table are drawn than their own numbers. */
const BIG = 1.22;
/** Someone on hands and knees, one arm over the head if they cover it. */
function crouching([x, y]: Vec, cover: boolean, holds: boolean): Element[] {
  const limb = (
    key: string,
    ls: readonly (readonly Vec[])[],
    w: number,
  ): Element =>
    pen(
      ls.map((l) => l.map(([u, v]): Vec => [x + u * BIG, y + v * BIG])),
      HUE.person,
      w * BIG,
      key,
    );
  return [
    limb(
      "legs",
      [
        [
          [0.52, 0.5],
          [0.44, 0.09],
          [0.98, 0.07],
        ],
      ],
      0.17,
    ),
    limb(
      "back",
      [
        [
          [-0.3, cover ? 0.44 : 0.56],
          [0.5, 0.56],
        ],
      ],
      0.28,
    ),
    dots(
      [[x - 0.66 * BIG, y + (cover ? 0.36 : 0.62) * BIG, 0.17 * BIG]],
      HUE.person,
      {
        key: "face",
      },
    ),
    limb(
      "armDown",
      [
        holds
          ? [
              [-0.32, 0.44],
              [-0.62, 0.02 + 0.06],
              [-1.02, 0.34],
            ]
          : [
              [-0.3, 0.5],
              [-0.36, 0.07],
            ],
      ],
      0.13,
    ),
    ...(cover
      ? [
          limb(
            "armOver",
            [
              [
                [-0.24, 0.5],
                [-0.46, 0.68],
                [-0.86, 0.56],
              ],
            ],
            0.13,
          ),
        ]
      : []),
  ];
}
const table = ([x, y]: Vec): Element =>
  pen(
    [
      [
        [x - 1.3 * BIG, y + 1.06 * BIG],
        [x + 1.3 * BIG, y + 1.06 * BIG],
      ],
      [
        [x - 1.08 * BIG, y + 1.06 * BIG],
        [x - 1.08 * BIG, y + 0.04 * BIG],
      ],
      [
        [x + 1.12 * BIG, y + 1.06 * BIG],
        [x + 1.12 * BIG, y + 0.04 * BIG],
      ],
    ],
    HUE.table,
    0.11,
    "table",
  );
// Only a card's picture waits for its step. Its words are always at full
// strength, for whoever needs a later one now.
const lit = (step: number, i: number): number =>
  lerp(0.4, 1, clamp(step - i + 1));
function act({ step: t }: PlatesBuild): Element[] {
  return [
    word(
      "title",
      "When the ground shakes: what to do",
      [-7.45, 3.85],
      0.42,
      "left",
    ),
    group({ key: "rightNow" }, [
      facets([box(-7.45, 2.82, 7.45, 3.48)], HUE.urgent, { key: "bar" }),
      word(
        "first",
        "Is it shaking now? Drop, cover, and hold on. Don't run outside.",
        [-7.25, 3.04],
        0.33,
        "left",
        HUE.onUrgent,
      ),
    ]),
    ...CARDS.map(({ key, name, says }, i) => {
      const x = CARD.x + i * CARD.apart;
      const at: Box = [x, CARD.y0, x + CARD.w, CARD.y1];
      const foot: Vec = [x + CARD.w / 2 + 0.1, 0.62];
      return group({ key }, [
        facets([box(...at)], HUE.card, { key: "paper", ...BEHIND }),
        pen([[...box(...at), [at[0], at[1]]]], HUE.cardRim, 0.03, "paperRim"),
        word("name", name, [x + 0.2, CARD.y1 - 0.46], 0.34, "left", INK),
        group({ key: "art", opacity: lit(t, i) }, [
          ...crouching(foot, i > 0, i === 2),
          ...(i > 0 ? [table(foot)] : []),
        ]),
        ...small("says", says, [x + 0.2, 0.22], INK),
      ]);
    }),
    ...part("whereYouAre", [
      word("head", "Somewhere else?", [-7.45, -1.15], 0.29, "left"),
      ...small(
        "left",
        [
          "• In bed: stay, face down, and cover your head with a pillow.",
          "• In a car: stop away from bridges, and stay in it.",
          "• Outside: stay out, away from buildings, trees and wires.",
        ],
        [-7.45, -1.53],
      ),
      ...small(
        "right",
        [
          "• In a wheelchair: lock it, bend over, cover head and neck.",
          "• Indoors: stay in. Keep away from windows and doorways.",
          "• When it stops: more shaking can follow. Do the same again.",
        ],
        [0.35, -1.53],
      ),
      word("bySea", HIGHER, [-7.45, -2.68], 0.27, "left", HUE.plea),
    ]),
    word(
      "source",
      "From Ready.gov, the US Geological Survey and the US National Weather Service. Where local advice differs, follow that.",
      [-7.45, -3.08],
      0.25,
      "left",
      HUE.said,
    ),
  ];
}

// ----- The component ----------------------------------------------------------------------------------------------

const VIEW: Readonly<
  Record<PlateView, (b: PlatesBuild) => readonly Element[]>
> = {
  plates,
  inside,
  moves,
  borders,
  quake,
  magnitude,
  tsunami,
  volcano,
  found,
  act,
};
const SILHOUETTE: Readonly<Record<PlateView, readonly string[]>> = {
  plates: ["worldMap"],
  inside: ["earthLayers"],
  moves: ["movingPlates"],
  borders: ["platesApart"],
  quake: ["bothSides"],
  magnitude: ["asSix"],
  tsunami: ["seaBed"],
  volcano: ["atRidge"],
  found: ["fittedCoasts"],
  act: CARDS.map((c) => c.key),
};
const INKED = [
  "landShape",
  "mantleDisc",
  "stiff",
  "band",
  "leftPlate",
  "square",
  "ground",
  "africaShape",
  "paper",
] as const;
export const drawPlates = (b: PlatesBuild): Element[] => [
  group(
    { key: "platesDrawn", trueColor: true, scaleWidth: true },
    lined(VIEW[b.shows](b), b.outline, SILHOUETTE[b.shows], INKED),
  ),
];
export const PLATES_BOUNDS: readonly [number, number, number, number] = [
  -7.6, -3.45, 7.6, 4.25,
];

/** Where a label for each part ends. */
export function platesAnchors(b: PlatesBuild): Record<string, Vec> {
  const { step: t } = b;
  const from = (n: number, to: Record<string, Vec>): Record<string, Vec> =>
    comes(t, n) > 0.3 ? to : {};
  switch (b.shows) {
    case "plates":
      return {
        worldMap: mapAt(20, 5),
        plateBorders: mapAt(-71.3, -21),
        ...(comes(t, 1) * (1 - comes(t, 2)) > 0.3
          ? { speeds: mapAt(-112, -30) }
          : {}),
        ...from(2, { strongQuakes: [-0.3, -2.95] }),
      };
    case "inside":
      return {
        earthLayers: [CUT.at[0], CUT.at[1] - 2.3],
        layerNames: [-0.86, 2.35],
        ...from(1, { howKnown: [-0.86, -1.03] }),
        ...(comes(t, 1) > 0.3 && comes(t, 3) < 0.3
          ? { quakeWaves: inCut(0, 1, 1) }
          : {}),
        ...from(3, { solidMantle: [0, -2.45] }),
      };
    case "moves":
      return {
        movingPlates: [alongX(-95), DEEP.floor - 0.05],
        meltRises: [atlanticAt(millionsAt(t)), DEEP.floor - 0.4],
        mantleBelow: [0, -1.8],
        overFloor: [alongX(-100), 1.4],
      };
    case "borders":
      return {
        platesApart: [-7.0, 2.72],
        ...from(1, { plateSinks: [0.7, 2.72] }),
        ...from(2, { platesCrumple: [-7.0, -0.23] }),
        ...from(3, { platesPast: [0.7, -0.23] }),
      };
    case "quake":
      return {
        bothSides: [-5.5, 2.5],
        faultLine: [FIELD.fault, 1.9],
        whatHappens: [1.3, 2.76],
        noDay: [1.3, -0.39],
        ...(wavesAt(t).p > 1
          ? { spreading: [FIELD.fault + wavesAt(t).s, 0.15] as Vec }
          : {}),
      };
    case "magnitude":
      return {
        asFive: [-7.05, -2.3],
        asSix: [-6.1, -2.1],
        whatItSays: [1.3, 2.76],
        ...from(1, { asSeven: [-3.5, -1.2], whatItDoesNot: [1.3, 0.56] }),
        ...from(2, { howMany: [1.3, -1.29] }),
      };
    case "tsunami":
      return {
        tsunamiWaves: [0, 0],
        seaBed: [0, -2.2],
        highGround: [6.9, 1.76],
      };
    case "volcano":
      return {
        atRidge: [-7.0, 2.76],
        ...from(1, { overSinking: [-1.95, 2.76] }),
        ...from(2, { atHotSpot: [3.1, 2.76] }),
      };
    case "found":
      return {
        fittedCoasts: placed([15, 15]),
        theFit: [0.6, 2.76],
        ...from(1, { theFossils: [0.6, 1.46], sameFossils: placed([21, -29]) }),
        ...from(2, { notBelieved: [0.6, 0.16] }),
        ...from(3, { floorStripes: [0.6, -1.14] }),
      };
    default:
      return {
        rightNow: [0, 3.4],
        ...Object.fromEntries(
          CARDS.map(({ key }, i): [string, Vec] => [
            key,
            [CARD.x + i * CARD.apart + 2.4, CARD.y1 - 0.1],
          ]),
        ),
        whereYouAre: [-7.3, -1.05],
      };
  }
}

const IN = (view: string): string => `is drawn with "shows": "${view}"`;
const MAIN = `${IN("plates")}, the default`;
const DRAWN: Readonly<Record<string, string>> = {
  worldMap: MAIN,
  plateBorders: MAIN,
  plateNames: `${MAIN}, at step 0`,
  speeds: `${MAIN}, at step 1`,
  strongQuakes: `${MAIN}, at step 2`,
  earthLayers: IN("inside"),
  layerNames: IN("inside"),
  quakeWaves: `${IN("inside")} from step 1`,
  howKnown: `${IN("inside")} from step 1`,
  noS: `${IN("inside")} at step 2`,
  missing: `${IN("inside")} from step 2`,
  creeps: `${IN("inside")} at step 3`,
  solidMantle: `${IN("inside")} at step 3`,
  mantleBelow: IN("moves"),
  overFloor: IN("moves"),
  movingPlates: IN("moves"),
  meltRises: IN("moves"),
  markers: IN("moves"),
  placeNames: IN("moves"),
  perYear: IN("moves"),
  platesApart: IN("borders"),
  plateSinks: `${IN("borders")} from step 1`,
  platesCrumple: `${IN("borders")} from step 2`,
  platesPast: `${IN("borders")} at step 3`,
  bothSides: IN("quake"),
  straightLines: IN("quake"),
  faultLine: IN("quake"),
  whatHappens: IN("quake"),
  noDay: IN("quake"),
  spreading: `${IN("quake")} at step 3`,
  waveKey: `${IN("quake")} at step 3`,
  asFive: IN("magnitude"),
  asSix: IN("magnitude"),
  asSeven: `${IN("magnitude")} from step 1`,
  whatItSays: IN("magnitude"),
  whatItDoesNot: `${IN("magnitude")} from step 1`,
  howMany: `${IN("magnitude")} at step 2`,
  tsunamiWaves: IN("tsunami"),
  seaBed: IN("tsunami"),
  waveWords: IN("tsunami"),
  highGround: IN("tsunami"),
  deepRate: `${IN("tsunami")} from step 1`,
  shelfRate: `${IN("tsunami")} at step 2`,
  atRidge: IN("volcano"),
  overSinking: `${IN("volcano")} from step 1`,
  atHotSpot: `${IN("volcano")} at step 2`,
  fittedCoasts: IN("found"),
  theFit: IN("found"),
  sameFossils: `${IN("found")} from step 1`,
  theFossils: `${IN("found")} from step 1`,
  notBelieved: `${IN("found")} from step 2`,
  floorStripes: `${IN("found")} at step 3`,
  rightNow: IN("act"),
  ...Object.fromEntries(CARDS.map(({ key }) => [key, IN("act")])),
  whereYouAre: IN("act"),
};

const props = z.object({
  asset: z.string().optional(),
  /** "plates" the plates on a map, their measured speeds, and where strong earthquakes begin; "inside" the Earth's layers to scale, how earthquake waves tell of them, and that the mantle is solid; "moves" one cut from the Pacific to Africa, whose plates move by the years; "borders" apart, together and past each other, each at a real place; "quake" a fault that sticks, bends and slips, and its waves; "magnitude" what a step of it means; "tsunami" from the sea floor to the coast; "volcano" three reasons why rock melts; "found" how it was found out; "act" what to do when the ground shakes. */
  shows: z.enum(PLATE_VIEWS).default("plates"),
  /** "plates": 0 the borders, 1 speeds, 2 earthquakes. "inside": 0 the layers, 1 waves after 7 minutes, 2 after 22, 3 the mantle creeps. "moves": 0 now, 1 in 5 million years, 2 in 10. "borders": 0 apart, 1 an ocean plate sinks, 2 two continents, 3 past each other. "quake": 0 stuck, 1 bent, 2 slipped, 3 waves. "magnitude": 0 one step, 1 two, 2 how many a year. "tsunami": 0 the floor lifts, 1 out at sea, 2 at the coast. "volcano": 0 a ridge, 1 a sinking plate, 2 a hot spot. "found": 0 the coasts, 1 fossils, 2 why it wasn't believed, 3 stripes. "act": 0 to 2 lights the picture of each card, with every word there throughout. The last unless given. */
  step: z.number().optional(),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;
function buildOf(p: Props): PlatesBuild {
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

export const Plates = component({
  describe:
    "Why the ground moves: the Earth's plates and layers, earthquakes, magnitude, tsunamis and volcanoes, how it was found out, and what to do when the ground shakes.",
  props,
  presets: "asset",
  render: (p: Props) => drawPlates(buildOf(p)),
  anchors: (p: Props) => platesAnchors(buildOf(p)),
  bounds: () => PLATES_BOUNDS,
  absent: (p: Props) => {
    const here = drawnKeys(drawPlates(buildOf({ ...p, outline: undefined })));
    return Object.fromEntries(
      Object.entries(DRAWN).filter(([k]) => !here.has(k)),
    );
  },
});
