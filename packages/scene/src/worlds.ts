/**
 * What each planet, and Pluto, looks like: its ground or cloud tops, its
 * belts, spots and plains where they are, how flat it is, and its rings
 * to their measured radii. Planet draws them shaded, and world-flat.ts flat.
 *
 * Colors are those an eye would see, as near as pictures made to show
 * them come: so Neptune is a pale blue a little deeper than Uranus
 * (Irwin and others 2024), and not the deep blue of Voyager's pictures,
 * whose contrast was raised. Belts are at their usual latitudes; their
 * edges, and the small marks between them, are made up.
 */

import type { Element } from "./draw.ts";
import { path } from "./draw.ts";
import { earth } from "./earth-ground.ts";
import type { Vec } from "./geometry.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

import { RAD } from "./sphere.ts";
import type { Layer } from "./surface.ts";
import { capFrom, patch } from "./surface.ts";

const TAU = 2 * Math.PI;

/** A ring by its inner and outer radius, in the planet's own radii at its equator. */
export interface Ring {
  readonly key: string;
  readonly from: number;
  readonly to: number;
  readonly color: string;
  readonly opacity: number;
}
export interface World {
  readonly ground: string;
  readonly layers: () => readonly Layer[];
  /** How much shorter it is from pole to pole than across. */
  readonly flat: number;
  readonly rings?: readonly Ring[];
  /** The point that faces you in its portrait, and how far its axis leans. */
  readonly longitude: number;
  readonly latitude: number;
  readonly tilt: number;
}

/** Belts from the equator out: each color runs to the pole until the next covers it. */
const belts = (
  key: string,
  all: readonly (readonly [lat: number, color: string])[],
  sway: number,
): Layer[] =>
  all.map(([lat, color], i) => ({
    key: `${key}${i}`,
    color,
    polygons: [[capFrom(lat, sway, i + 1)]],
  }));
const spots = (
  key: string,
  color: string,
  all: readonly (readonly [number, number, number, number, number?])[],
): Layer => ({
  key,
  color,
  polygons: all.map(([lon, lat, rx, ry, turn], i) => [
    patch(lon, lat, rx, ry, i + 1, turn),
  ]),
});
/** A patch's smooth oval, for a storm. */
const oval = (lon: number, lat: number, rx: number, ry: number): Float64Array =>
  Float64Array.from(
    Array.from({ length: 40 }, (_, i) => {
      const t = (i / 40) * TAU;
      return [
        lon + (rx * libm.cos(t)) / libm.cos(lat * RAD),
        lat + ry * libm.sin(t),
      ];
    }).flat(),
  );
/** Small round marks, scattered the same way each time. */
const scatter = (n: number, size: number, seed: number) =>
  Array.from({ length: n }, (_, i): [number, number, number, number] => {
    const a = (i * 137.508 + seed * 53) % 360;
    const lat = libm.asin(1 - (2 * (i + 0.5)) / n) / RAD;
    const r = size * (0.5 + ((i * 7 + seed * 3) % 10) / 10);
    return [a - 180, lat, r, r];
  });

/** The Great Red Spot: where it is, and how wide and tall, in degrees: a little wider than Earth, and shrinking. */
export const RED_SPOT = { lon: 20, lat: -22, wide: 13.1, tall: 9.2 } as const;

export const WORLDS = {
  mercury: {
    ground: "#a39a90",
    layers: () => [
      spots("craters", "#857d75", scatter(46, 4.2, 1)),
      spots("plains", "#b8a58c", [
        [160, 31, 20, 19],
        [-20, 62, 26, 11],
      ]),
      spots("bright", "#d3ccc1", scatter(15, 2.2, 5)),
    ],
    flat: 0,
    longitude: 130,
    latitude: 8,
    tilt: 0,
  },
  venus: {
    ground: "#efdfb8",
    layers: () => [
      ...belts(
        "north",
        [
          [24, "#e9d6ab"],
          [47, "#f1e3c2"],
          [66, "#e6d3a9"],
        ],
        5,
      ),
      ...belts(
        "south",
        [
          [-20, "#e8d5a9"],
          [-44, "#f2e5c5"],
          [-64, "#e6d2a7"],
        ],
        5,
      ),
      spots("streaks", "#e3cd9d", [
        [-25, 9, 26, 3, 14],
        [30, -7, 28, 3, -14],
        [70, 12, 22, 2.6, 16],
      ]),
    ],
    flat: 0,
    longitude: 20,
    latitude: 0,
    tilt: -3,
  },
  earth: {
    ground: "#2f72ae",
    layers: () =>
      earth().map((l) => ({
        ...l,
        color: l.key === "ice" ? "#e9eff3" : "#6fa552",
      })),
    flat: 0.0034,
    longitude: 15,
    latitude: 18,
    tilt: -23.4,
  },
  mars: {
    ground: "#c8754a",
    layers: () => [
      spots("pale", "#dba06f", [
        [70, -42, 20, 14],
        [-112, 5, 30, 20],
        [20, 22, 26, 13],
      ]),
      spots("dark", "#7d4a36", [
        [69, 9, 8, 13, -12],
        [-30, 46, 15, 10],
        [-3, -6, 13, 4.5],
        [-35, -26, 24, 7, 8],
        [103, -22, 20, 6],
        [140, -28, 22, 6, 8],
        [-155, -32, 24, 6, -6],
        [-82, -28, 7, 6],
      ]),
      spots("canyon", "#6b3a2a", [
        [-66, -9, 21, 1.6, -7],
        [-88, -7, 7, 1.3, -4],
      ]),
      spots("volcanoes", "#a85a38", [
        [-134, 18, 4.6, 4.6],
        [-121, -9, 2.6, 2.6],
        [-113, 1, 2.6, 2.6],
        [-104, 12, 2.8, 2.8],
      ]),
      {
        key: "ice",
        color: "#f3ece4",
        polygons: [[capFrom(80, 1.4, 1)], [capFrom(-84, 1.2, 4)]],
      },
    ],
    flat: 0.0059,
    longitude: -45,
    latitude: 12,
    tilt: -25.2,
  },
  jupiter: {
    ground: "#ecdcc0",
    layers: () => [
      ...belts(
        "north",
        [
          [7.5, "#ab6f4f"],
          [18, "#ede0c8"],
          [24, "#c39b79"],
          [31, "#dfceb2"],
          [38, "#bda88e"],
          [48, "#a59c91"],
          [62, "#8f9193"],
        ],
        1,
      ),
      ...belts(
        "south",
        [
          [-7.5, "#b47f5c"],
          [-13, "#a56a4b"],
          [-20, "#f0e5d0"],
          [-27, "#c3a487"],
          [-33, "#dccab0"],
          [-42, "#b8a791"],
          [-54, "#9c978f"],
          [-66, "#898b8e"],
        ],
        1,
      ),
      spots("plumes", "#8d9aa8", [
        [-62, 7.4, 7, 1.5, -8],
        [-28, 7.6, 8, 1.5, -8],
        [8, 7.3, 7, 1.4, -8],
        [44, 7.6, 8, 1.5, -8],
        [84, 7.4, 7, 1.5, -8],
      ]),
      {
        key: "hollow",
        color: "#f3e9d6",
        polygons: [
          [
            oval(
              RED_SPOT.lon,
              RED_SPOT.lat + 1.2,
              0.66 * RED_SPOT.wide,
              0.72 * RED_SPOT.tall,
            ),
          ],
        ],
      },
      {
        key: "redSpot",
        color: "#c65f3e",
        polygons: [
          [
            oval(
              RED_SPOT.lon,
              RED_SPOT.lat,
              RED_SPOT.wide / 2,
              RED_SPOT.tall / 2,
            ),
          ],
        ],
      },
      {
        key: "redHeart",
        color: "#d98a66",
        polygons: [
          [
            oval(
              RED_SPOT.lon,
              RED_SPOT.lat,
              RED_SPOT.wide / 4.2,
              RED_SPOT.tall / 5,
            ),
          ],
        ],
      },
      {
        key: "pearls",
        color: "#f4ecdd",
        polygons: [-50, -28, -4, 40, 62].map((lon) => [oval(lon, -37, 2.6, 2)]),
      },
    ],
    flat: 0.0649,
    longitude: 0,
    latitude: 0,
    tilt: -3.1,
  },
  saturn: {
    ground: "#efdcae",
    layers: () => [
      ...belts(
        "north",
        [
          [9, "#e5cb96"],
          [22, "#ddc291"],
          [34, "#e2cc9f"],
          [46, "#cdb78e"],
          [58, "#beb08f"],
          [68, "#a8a68d"],
        ],
        0.3,
      ),
      ...belts(
        "south",
        [
          [-9, "#e3c893"],
          [-24, "#dabf8f"],
          [-38, "#d0b98f"],
          [-54, "#bfb191"],
          [-70, "#a9a78f"],
        ],
        0.3,
      ),
      {
        // The hexagon: six sides of wind about the north pole.
        key: "hexagon",
        color: "#8d9486",
        polygons: [
          [
            Float64Array.from(
              [0, 1, 2, 3, 4, 5].flatMap((i) => [-180 + 60 * i, 76]),
            ),
          ],
        ],
      },
    ],
    flat: 0.098,
    rings: [
      { key: "ringC", from: 1.239, to: 1.526, color: "#877b62", opacity: 1 },
      { key: "ringB", from: 1.526, to: 1.95, color: "#e2cfa4", opacity: 1 },
      { key: "ringA", from: 2.03, to: 2.214, color: "#c4b28d", opacity: 1 },
      {
        key: "ringOuter",
        from: 2.222,
        to: 2.27,
        color: "#bdab88",
        opacity: 1,
      },
    ],
    longitude: 0,
    latitude: 20,
    tilt: -26.7,
  },
  uranus: {
    ground: "#b4dde0",
    layers: () => [
      ...belts(
        "north",
        [
          [30, "#bfe3e4"],
          [50, "#cdebea"],
          [72, "#d8f1ef"],
        ],
        0,
      ),
      ...belts("south", [[-35, "#abd6db"]], 0),
    ],
    flat: 0.0229,
    rings: [
      {
        key: "ringEpsilon",
        from: 1.995,
        to: 2.008,
        color: "#8d979b",
        opacity: 0.8,
      },
    ],
    longitude: 0,
    latitude: 35,
    tilt: 97.8,
  },
  neptune: {
    ground: "#a3cbe2",
    layers: () => [
      ...belts(
        "north",
        [
          [20, "#9bc4de"],
          [45, "#a6cde3"],
        ],
        0.5,
      ),
      ...belts(
        "south",
        [
          [-18, "#9ac3de"],
          [-38, "#a7cee4"],
          [-62, "#96bfdb"],
        ],
        0.5,
      ),
      spots("clouds", "#e4f1f7", [
        [-20, -33, 10, 0.9, 4],
        [14, -38, 8, 0.8, -3],
        [30, 24, 9, 0.8, 5],
        [-42, -45, 6, 0.7, 2],
      ]),
    ],
    flat: 0.0171,
    longitude: 0,
    latitude: -12,
    tilt: -28.3,
  },
  pluto: {
    ground: "#cbb294",
    layers: () => [
      {
        key: "north",
        color: "#dcc196",
        polygons: [[capFrom(56, 5, 2)]],
      },
      spots("dark", "#5c4133", [
        [108, -8, 34, 11, 4],
        [60, -4, 14, 9],
        [-128, -8, 24, 8, -4],
        [-170, -16, 14, 6],
      ]),
      {
        // The heart, of ice: a wide west lobe, a ragged east one, and a point south.
        key: "heart",
        color: "#f2e7d5",
        polygons: [
          [patch(173, 27, 12, 17, 3, 8)],
          [patch(-165, 21, 15, 14, 6, -18)],
          [
            Float64Array.from([
              160, 18, 168, 2, 178, -8, 188, 0, 205, 14, 190, 24, 172, 26,
            ]),
          ],
        ],
      },
    ],
    flat: 0,
    longitude: 178,
    latitude: 12,
    tilt: 0,
  },
} as const satisfies Readonly<Record<string, World>>;
export type WorldName = keyof typeof WORLDS;

/** A ring, or the half of it on one side of its middle, as an ellipse `open` as tall as it is wide. */
function ringPath(
  r: number,
  { from, to }: Pick<Ring, "from" | "to">,
  open: number,
  half?: 1 | -1,
): P.Path {
  const n = half === undefined ? 96 : 48;
  const turn = (half === undefined ? 2 : half) * Math.PI;
  const arc = (k: number, back: boolean): Vec[] =>
    Array.from({ length: n + 1 }, (_, i): Vec => {
      const t = (turn * (back ? n - i : i)) / n;
      return [r * k * libm.cos(t), r * k * libm.sin(t) * open];
    });
  return P.polyline([...arc(to, false), ...arc(from, true)], true);
}
/**
 * A planet's rings, in a frame whose y is its axis, seen from over a
 * latitude: what goes behind it, and what goes in front.
 */
export function ringsOf(
  rings: readonly Ring[],
  r: number,
  latitude: number,
): { readonly behind: Element[]; readonly front: Element[] } {
  const open = Math.max(Math.abs(libm.sin(latitude * RAD)), 0.004);
  const near: 1 | -1 = latitude >= 0 ? -1 : 1;
  const all = (side: string, half?: 1 | -1): Element[] =>
    rings.map((ring) =>
      path(ringPath(r, ring, open, half), {
        key: `${ring.key}${side}`,
        fill: ring.color,
        stroke: null,
        opacity: ring.opacity,
      }),
    );
  // Whole behind, so no seam shows where the near half crosses the ball.
  return { behind: all("Behind"), front: all("", near) };
}
