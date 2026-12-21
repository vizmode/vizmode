/**
 * An earthworm in its burrow: what Annelid's `burrow` draws round a
 * common earthworm (notebooks/assets.md, "An earthworm's burrow"). The
 * soil is cut away through the burrow, which runs straight down, lined
 * with fine earth, deeper than is drawn. At night the worm stretches its
 * front end out over the ground, its tail held in the burrow, seizes a
 * fallen leaf by its tip and draws it down into the mouth of the burrow,
 * where the leaf's stalk is left standing up. Round the mouth lie its
 * castings, the earth it has eaten and passed, mixed with what it pulled
 * down of the leaves.
 *
 * `burrow` runs from 0, the worm out over the ground holding the leaf,
 * to 1, the worm drawn down into its burrow with the leaf after it.
 * Lengths are the drawing's: the worm is 4 long, the ground at y = 0.
 */

import type { Element } from "./draw.ts";
import { ellipse, group, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The soil, the leaf and the castings, the same in both themes. */
const EARTH = {
  topsoil: "#5e4430",
  subsoil: "#87684a",
  ground: "#6f5b3d",
  channel: "#2b1f16",
  lining: "#47342a",
  casting: "#4b3727",
  castingLight: "#6a5040",
  pebble: "#a19a8c",
  leaf: "#b57a33",
  vein: "#7d5020",
  stalk: "#8d5a27",
} as const;

/** How much of the worm lies out over the ground at 0, along its length. */
export const OUT = 1.3;
/** How far below the ground its head is at 1, drawn in with the leaf. */
export const DEEP = 1.0;
/** Over how much of its length the worm bends from the ground down into its burrow. */
export const BEND = 0.32;

/** The leaf's blade and stalk, and the blade's half width. */
const BLADE = 1.1;
const STALK = 0.32;
const HALF = 0.3;

/** How far the soil is drawn to either side of the burrow, and how deep. */
const LEFT = 1.4;
const RIGHT = 3.1;
const BOTTOM = 5.2;
/** How deep the topsoil is, darker with what the worms bring down. */
const TOPSOIL = 0.7;
/** The heap of castings beside the mouth: its middle, half its width and its height. */
const HEAP_X = -0.62;
const HEAP_HALF = 0.42;
const HEAP = 0.36;
/** Where the heap stands on the ground, a little back from its front edge. */
const HEAP_BASE = 0.05;

/** The box the soil, the leaf and the castings take, as Annelid's bounds want it. */
export const BURROW_BOX = [-LEFT - 0.04, -BOTTOM - 0.04, RIGHT + 0.04, 0.9];

/**
 * How much of the worm is out over the ground, along it, `t` of the way
 * from out to drawn in: below 0, how far below the ground its head is.
 */
export const outAt = (t: number): number =>
  lerp(OUT, -DEEP, smoothstep(clamp(t)));

/**
 * How steeply the worm runs down from the head back, degrees, at a
 * length `a` along it from the head's tip: level on the ground, then
 * bending down into the burrow.
 */
export function burrowPitch(a: number, out: number): number {
  return 90 * smoothstep(clamp((a - out) / BEND));
}

/** A burrow's half width, the worm's half width and the fine earth it is lined with. */
export const channelOf = (radius: number): number => 1.18 * radius;

/** The soil cut through the burrow, its lining, and the burrow's dark inside. */
export function drawSoil(radius: number): Element {
  const half = channelOf(radius);
  const lip = 0.12;
  const block = (key: string, top: number, low: number, fill: string) =>
    polygon(
      [
        [-LEFT, top],
        [RIGHT, top],
        [RIGHT, low],
        [-LEFT, low],
      ],
      { key, fill, stroke: null },
    );
  // The burrow straight down, the mouth flared where the worm bends over
  // its rim, open at the bottom: it goes on deeper than is drawn.
  const wall = (side: 1 | -1, grow: number): Vec[] => {
    const w = half + grow;
    const flare = side === 1 ? 0.22 : 0.06;
    const out: Vec[] = [];
    for (let i = 0; i <= 12; i++) {
      const y = -lip * (i / 12) - 0.0001;
      const t = 1 - i / 12;
      out.push([side * (w + flare * t * t), y]);
    }
    out.push([side * w, -BOTTOM]);
    return out;
  };
  const channel = (grow: number): Vec[] => [
    ...wall(-1, grow),
    ...wall(1, grow).toReversed(),
  ];
  const pebbles = PEBBLES.filter(([x]) => Math.abs(x) > half + 0.08).map(
    ([x, y, r], i) =>
      ellipse(r, 0.75 * r, {
        key: `p${i}`,
        at: [x, y],
        fill: EARTH.pebble,
        stroke: null,
      }),
  );
  return group({ key: "soil" }, [
    block("subsoil", -TOPSOIL + 0.02, -BOTTOM, EARTH.subsoil),
    block("topsoil", 0, -TOPSOIL, EARTH.topsoil),
    polygon(
      [
        [-LEFT, 0],
        [RIGHT, 0],
        [RIGHT - 0.25, 0.16],
        [-LEFT + 0.25, 0.16],
      ],
      { key: "ground", fill: EARTH.ground, stroke: null },
    ),
    group({ key: "stones" }, pebbles),
    group({ key: "burrow" }, [
      polygon(channel(0.035), {
        key: "lining",
        fill: EARTH.lining,
        stroke: null,
      }),
      polygon(channel(0), { key: "inside", fill: EARTH.channel, stroke: null }),
    ]),
  ]);
}

/** Stones in the soil, placed once: x, y and size. */
const PEBBLES: readonly (readonly [number, number, number])[] = [
  [-1.05, -0.45, 0.035],
  [-0.62, -1.3, 0.05],
  [-1.1, -2.2, 0.04],
  [-0.5, -3.05, 0.06],
  [-1.0, -3.9, 0.045],
  [-0.7, -4.8, 0.05],
  [0.65, -0.95, 0.04],
  [1.4, -1.6, 0.06],
  [2.3, -0.5, 0.04],
  [2.6, -2.4, 0.05],
  [1.0, -2.9, 0.035],
  [1.9, -3.6, 0.06],
  [2.7, -4.4, 0.04],
  [0.8, -4.9, 0.05],
  [1.6, -5.1, 0.035],
];

/** The outline of the heap of castings, a low mound standing on the ground. */
function heapOutline(): Vec[] {
  const out: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const a = (Math.PI * i) / 24;
    const rise = libm.pow(libm.sin(a), 0.8);
    out.push([HEAP_X + HEAP_HALF * libm.cos(a), HEAP_BASE + HEAP * rise]);
  }
  out.push([HEAP_X - HEAP_HALF * 0.96, HEAP_BASE - 0.03]);
  out.push([HEAP_X + HEAP_HALF * 0.96, HEAP_BASE - 0.03]);
  return out;
}

/**
 * The castings heaped beside the mouth of the burrow: a mound of the
 * earth the worm has passed, in coiled pellets laid one on another, as
 * a worm voids them at the surface.
 */
export function drawCastings(): Element {
  const mound = heapOutline();
  // Rows of coils across the mound, each a rope of earth turned in loops.
  const coils: Vec[][] = [];
  const rows = 4;
  for (let row = 0; row < rows; row++) {
    const h = (row + 0.5) / rows;
    const y = HEAP_BASE + HEAP * h * 0.92;
    const reach = HEAP_HALF * libm.pow(1 - h * h, 0.5) * 0.95;
    const turns = Math.max(2, Math.round((2 * reach) / 0.13));
    const r = 0.045;
    coils.push(
      Array.from({ length: turns * 12 + 1 }, (_, i): Vec => {
        const s = i / (turns * 12);
        const a = 2 * Math.PI * turns * s + row;
        return [
          HEAP_X - reach + 2 * reach * s + r * libm.cos(a),
          y + 0.8 * r * libm.sin(a),
        ];
      }),
    );
  }
  return group({ key: "castings" }, [
    polygon(mound, { key: "heap", fill: EARTH.casting, stroke: null }),
    group({ key: "coils", clip: mound }, [
      path(coils.map((c) => P.polyline(c)).flat(), {
        key: "pellets",
        color: EARTH.castingLight,
        width: 0.03,
        cap: "round",
        fill: null,
      }),
    ]),
  ]);
}

/**
 * The leaf's midrib: a point a length `d` from its tip, the way across
 * it there, and whether it is down the burrow; and how upright what is
 * out of the burrow stands. `mouth` and `out` as drawLeaf takes them.
 */
function leafAlong(
  mouth: Vec,
  out: number,
): {
  readonly down: number;
  readonly up: number;
  readonly along: (d: number) => { at: Vec; across: Vec; inside: boolean };
} {
  // How far down the burrow the leaf's tip is, and how upright what
  // is left out of it stands.
  const down = Math.max(0, -out);
  const up = smoothstep(clamp(down / DEEP));
  const angle = (lerp(4, 84, up) * Math.PI) / 180;
  const dir: Vec = [libm.cos(angle), libm.sin(angle)];
  const along = (d: number): { at: Vec; across: Vec; inside: boolean } => {
    if (down > 0 && d < down) {
      return {
        at: [lerp(mouth[0], 0, d / down), mouth[1] + d],
        across: [-1, 0],
        inside: true,
      };
    }
    const rest = d - down;
    const from: Vec = down > 0 ? [0, 0] : mouth;
    return {
      at: [from[0] + dir[0] * rest, from[1] + dir[1] * rest],
      across: [-dir[1], dir[0]],
      inside: false,
    };
  };
  return { down, up, along };
}

/**
 * The leaf the worm draws in, held by its tip at the worm's mouth:
 * lying on the ground while the worm is out, then drawn tip first down
 * the burrow, rolled to fit it, until only its stalk stands up from the
 * mouth. `mouth` is where the worm holds it; `out`, as outAt says.
 */
export function drawLeaf(mouth: Vec, out: number, radius: number): Element {
  const half = channelOf(radius);
  const { down, up, along } = leafAlong(mouth, out);
  // Lying flat, the leaf is seen from a little above, foreshortened.
  const flat = lerp(0.32, 1, up);
  const width = (d: number, inside: boolean): number => {
    const t = clamp(d / BLADE);
    const w =
      HALF * libm.pow(libm.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.75);
    // Rolled to fit the burrow, it keeps its shape, narrowing to the tip.
    const rolled = (w / HALF) * 0.8 * half;
    if (inside) {
      return rolled;
    }
    // Out of the mouth it opens again over a short length.
    return down > 0
      ? lerp(rolled, w * flat, smoothstep(clamp((d - down) / 0.25)))
      : w * flat;
  };
  const steps = 40;
  const left: Vec[] = [];
  const right: Vec[] = [];
  const rib: Vec[] = [];
  for (let i = 0; i <= steps; i++) {
    const d = (BLADE * i) / steps;
    const { at, across, inside } = along(d);
    const w = width(d, inside);
    left.push([at[0] + across[0] * w, at[1] + across[1] * w]);
    right.push([at[0] - across[0] * w, at[1] - across[1] * w]);
    rib.push(at);
  }
  const s0 = along(BLADE).at;
  const s1 = along(BLADE + STALK).at;
  // Where it is rolled, the edge that overlaps shows down its length.
  const roll = left.filter((_, i) => along((BLADE * i) / steps).inside);
  return group({ key: "leaf" }, [
    polygon([...left, ...right.toReversed()], {
      key: "blade",
      fill: EARTH.leaf,
      stroke: null,
    }),
    ...(roll.length > 1
      ? [
          path(P.polyline(roll.map(([x, y]): Vec => [x * 0.45, y])), {
            key: "rolled",
            color: EARTH.vein,
            width: 0.012,
            fill: null,
            cap: "round",
          }),
        ]
      : []),
    path(P.polyline(rib), {
      key: "midrib",
      color: EARTH.vein,
      width: 0.018,
      fill: null,
      cap: "round",
    }),
    path(P.polyline([s0, s1]), {
      key: "stalk",
      color: EARTH.stalk,
      width: 0.03,
      fill: null,
      cap: "round",
    }),
  ]);
}

/**
 * Where the burrow, the castings and the leaf are, for anchors: the
 * burrow in its empty part below the worm's tail (`tail`, how high the
 * tail's tip is), the castings in
 * the middle of their heap, the leaf on its blade or, drawn in, on what
 * of it stands out of the mouth.
 */
export function burrowPlaces(
  mouth: Vec,
  out: number,
  radius: number,
  tail: number,
): { readonly burrow: Vec; readonly castings: Vec; readonly leaf: Vec } {
  const { down, along } = leafAlong(mouth, out);
  return {
    burrow: [0, (tail - radius - BOTTOM) / 2],
    castings: [HEAP_X, HEAP_BASE + 0.4 * HEAP],
    leaf: along(
      down > 0 ? down + Math.max(0.05, BLADE - down) * 0.5 : 0.55 * BLADE,
    ).at,
  };
}
