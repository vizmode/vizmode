/**
 * Earth's whole time as one strip, in its four eons, under a chart that
 * magnifies a part of it: shared by the drawings of life's history
 * (cambrian.ts, oxygenation.ts, mass-extinctions.ts), so that each says
 * how short or how long its own part is.
 */

import { facets } from "./cell-geom.ts";
import type { Element } from "./draw.ts";
import { path, text } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { lerp } from "./kit.ts";
import * as P from "./path.ts";

/** How old Earth is, in millions of years, as the geologic time scale has it. */
export const EARTH = 4567;

/**
 * The eons and when each began, in millions of years ago, by the
 * International Commission on Stratigraphy's chart (Geologic time scale).
 */
export const EONS = [
  { name: "Hadean", from: EARTH, color: "#c07a5c" },
  { name: "Archean", from: 4031, color: "#c9a266" },
  { name: "Proterozoic", from: 2500, color: "#86ad93" },
  { name: "Phanerozoic", from: 538.8, color: "#6faecb" },
] as const;

/** The gray of axes and their words, which reads on both grounds. */
export const AXIS = RESPONSE.axis;
/** Words written on a color. */
export const INK = "#2f2a26";

export const box = (x0: number, y0: number, x1: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** Straight lines, as one path. */
export const lines = (
  all: readonly (readonly Vec[])[],
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    all.flatMap((l) => P.polyline(l)),
    { fill: null, stroke: AXIS, width, cap: "round", join: "round", ...extra },
  );

/** Words on an axis or beside a chart. */
export const word = (
  key: string,
  s: string,
  at: Vec,
  size: number,
  align: "left" | "center" | "right" = "center",
  fill: string = AXIS,
): Element => text(s, { key, at, size, fill, align });

export interface Strip {
  readonly x0: number;
  readonly x1: number;
  /** Its bottom and top. */
  readonly y0: number;
  readonly y1: number;
}

/** Where a date is along the strip, in millions of years ago. */
export const onStrip = (s: Strip, ma: number): number =>
  lerp(s.x1, s.x0, ma / EARTH);

/** The strip of Earth's time, its eons named, from Earth's start to today. */
export const strip = (s: Strip): Element[] => [
  ...EONS.map((e, i) =>
    facets(
      [box(onStrip(s, e.from), s.y0, onStrip(s, EONS[i + 1]?.from ?? 0), s.y1)],
      e.color,
      { key: e.name },
    ),
  ),
  // The last band is too short for its name, which stands under it.
  ...EONS.slice(0, -1).map((e, i) =>
    word(
      `${e.name} name`,
      e.name,
      [
        (onStrip(s, e.from) + onStrip(s, EONS[i + 1]?.from ?? 0)) / 2,
        (s.y0 + s.y1) / 2 - 0.085,
      ],
      0.265,
      "center",
      INK,
    ),
  ),
  word(
    "start",
    "Earth forms, 4,567 million years ago",
    [s.x0, s.y0 - 0.32],
    0.265,
    "left",
  ),
  word(
    "Phanerozoic name",
    "Phanerozoic: 539 million years ago to today",
    [s.x1, s.y0 - 0.32],
    0.265,
    "right",
  ),
];

/**
 * The strip, and the part of it the chart above magnifies: a mark over
 * the strip, spreading up to the chart's corners.
 */
export function wholeTime(
  s: Strip,
  part: readonly [number, number],
  chart: { readonly x0: number; readonly x1: number; readonly y: number },
): Element[] {
  const [a, b] = [onStrip(s, part[0]), onStrip(s, part[1])];
  return [
    facets(
      [
        [
          [a, s.y1],
          [b, s.y1],
          [chart.x1, chart.y],
          [chart.x0, chart.y],
        ],
      ],
      AXIS,
      { key: "magnified", opacity: 0.16 },
    ),
    ...strip(s),
    facets([box(a, s.y1, b, s.y1 + 0.09)], AXIS, { key: "window" }),
  ];
}
