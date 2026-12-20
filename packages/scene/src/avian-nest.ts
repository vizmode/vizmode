/**
 * A bird feeding its nestlings (avian.ts; notebooks/assets.md, "How a
 * nestling is fed"): a cup of grass and twigs lined with mud, three
 * naked young in it with their eyes shut, stretching up and gaping, and
 * a parent leaning in with a worm for each. A feeding is one worm handed
 * down into one mouth, which then shuts and sinks back, the rest still
 * begging.
 */

import { add, scaled } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { ellipse, group, mix, path, turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { ribbon } from "./growth.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** How many young are in the nest, and worms brought to them. */
export const NESTLINGS = 3;

/** How far through a feeding the worm is down. */
const SWALLOWED = 0.62;

/** The nest: where its cup is before the parent, and its size. */
const NEST = { x: 1.17, half: 0.55, rim: 0.5 } as const;

/** How far the parent leans in, waiting and handing a worm down. */
const LEAN = { wait: 0.15, give: 0.5 } as const;

/** The lean at which the parent gives, where its beak is lowest. */
export const NEST_LEAN = LEAN.give;

/** A nestling's head's radius, and how far its beak reaches beyond it. */
const HEAD = 0.12;
const REACH = 0.15;

/** The colors of its naked skin and the inside of its mouth. */
export interface Nestlings {
  readonly skin: string;
  readonly gape: string;
}

/** Where one feeding is: whose turn it is, and how far through it. */
function turnOf(feed: number): { readonly i: number; readonly p: number } {
  const i = Math.min(Math.floor(feed), NESTLINGS - 1);
  return { i, p: clamp(feed - i) };
}

/** How far down the parent leans, as a share of its pecking pose. */
export function leanOf(feed: number): number {
  const { p } = turnOf(feed);
  const down = smoothstep(p / 0.35) * (1 - smoothstep((p - 0.62) / 0.38));
  return lerp(LEAN.wait, LEAN.give, down);
}

/** How far the parent's beak opens, to let a worm go. */
export function releaseOf(feed: number): number {
  const { p } = turnOf(feed);
  return (
    0.35 * smoothstep((p - 0.4) / 0.08) * (1 - smoothstep((p - 0.6) / 0.1))
  );
}

/** The right edge of what is drawn, for the box the bird is laid out in. */
export const NEST_REACH = NEST.x + NEST.half + 0.1;

export interface Feeding extends Nestlings {
  /** The young fed so far, 0 to 3; a fraction is one being fed. */
  readonly feed: number;
  /** The parent's beak tip, now and at its lowest. */
  readonly beak: Vec;
  readonly lowest: Vec;
  readonly ground: number;
}

/** A nestling's begging, 1, to fed and settled, 0. */
function hungerOf(feed: number, i: number): number {
  return 1 - smoothstep((feed - i - 0.68) / 0.22);
}

/** Whether a nestling's mouth is more open than shut. */
function gapes(feed: number, i: number): boolean {
  return hungerOf(feed, i) > 0.5;
}

/** Whether any nestling still gapes. */
export function anyGape(feed: number): boolean {
  return Array.from({ length: NESTLINGS }, (_, i) => i).some((i) =>
    gapes(feed, i),
  );
}

/** Where a nestling's mouth is and the way it points, in degrees. */
function mouthOf(
  f: Feeding,
  i: number,
): { readonly base: Vec; readonly head: Vec; readonly angle: number } {
  const x = NEST.x + (i - 1) * 0.27;
  const base: Vec = [x, f.ground + NEST.rim - 0.16];
  const hunger = hungerOf(f.feed, i);
  // It begs up toward the parent's beak, and reaches it as it is fed.
  const to = add(f.lowest, scaled(base, -1));
  const long = Math.hypot(...to);
  const way = libm.atan2(to[1], to[0]);
  const { i: whose, p } = turnOf(f.feed);
  const fed = whose === i ? smoothstep((p - 0.1) / 0.3) : 0;
  const begging = lerp(0.3 + 0.03 * (i % 2), long - HEAD - REACH * 0.5, fed);
  const stretch = lerp(0.2, begging, hunger);
  const up = lerp(way, Math.PI / 2, 0.35 * (1 - fed) * hunger);
  const head = add(base, [stretch * libm.cos(up), stretch * libm.sin(up)]);
  const angle = lerp(160, (up * 180) / Math.PI, hunger);
  return { base, head, angle };
}

/**
 * A nestling: its skinny neck, its bare head, and its mouth held open.
 * Its key is its number, for good. Its mouth is a "gape" while it is more
 * open than shut, and a "shutBeak" after, so "gape" names the open ones.
 */
function nestling(f: Feeding, i: number): Element {
  const { base, head, angle } = mouthOf(f, i);
  const open = hungerOf(f.feed, i);
  const shade = mix(f.skin, "#5a2a30", 0.22);
  // Brightest inside, which is what the parent answers to; its rims are
  // duller.
  const rim = mix(f.gape, f.skin, 0.55);
  const lit = mix(f.gape, "#fff27a", 0.6);
  const half = lerp(3, 40, open);
  const at = (deg: number, r: number): Vec => turn([r, 0], deg);
  const corner: Vec = [0.35 * HEAD, 0];
  const jaw = (side: 1 | -1): Vec =>
    add(corner, at(side * half, lerp(0.15, 0.24, open)));
  return group({ key: `${i + 1}` }, [
    path(
      P.polyline(
        ribbon([base, head], (u) => lerp(0.2, 0.12, u)),
        true,
      ),
      { key: "chickNeck", fill: shade, stroke: null },
    ),
    group({ key: "chickHead", at: head, rotate: angle }, [
      ellipse(HEAD, 0.92 * HEAD, {
        key: "skull",
        fill: f.skin,
        stroke: null,
      }),
      // The eye shut, dark under the skin.
      ellipse(0.4 * HEAD, 0.32 * HEAD, {
        key: "lid",
        at: [0.1 * HEAD, -0.5 * HEAD],
        fill: mix(f.skin, "#3a2c3c", 0.6),
        stroke: null,
      }),
      group({ key: gapes(f.feed, i) ? "gape" : "shutBeak" }, [
        path(
          P.smooth(
            [corner, jaw(1), at(0, lerp(0.15, 0.2, open)), jaw(-1)],
            true,
          ),
          { key: "lining", fill: f.gape, stroke: null },
        ),
        ...(open > 0.02
          ? [
              path(
                P.smooth(
                  [
                    add(corner, [0.035, 0]),
                    add(corner, at(0.72 * half, 0.17)),
                    at(0, 0.185),
                    add(corner, at(-0.72 * half, 0.17)),
                  ],
                  true,
                ),
                { key: "inside", fill: lit, stroke: null },
              ),
            ]
          : []),
        ...([1, -1] as const).map((side) =>
          path(
            P.polyline(
              ribbon([add(corner, [-0.02, side * 0.02]), jaw(side)], (u) =>
                lerp(0.055, 0.016, u),
              ),
              true,
            ),
            {
              key: side === 1 ? "beakUpper" : "beakLower",
              fill: rim,
              stroke: null,
            },
          ),
        ),
      ]),
    ]),
  ]);
}

/** Whether the parent still has a worm, held or on its way down. */
export function hasWorm(feed: number): boolean {
  const { i, p } = turnOf(feed);
  return i < NESTLINGS - 1 || p < SWALLOWED;
}

/** A worm hanging from the beak, its first `gone` already swallowed. */
function worm(f: Feeding, i: number): Element[] {
  const { i: whose, p } = turnOf(f.feed);
  const left = i - whose;
  const mine = left === 0;
  if (left < 0 || (mine && p >= SWALLOWED)) {
    return [];
  }
  const color = "#b5655c";
  const long = 0.26 - 0.03 * i;
  if (mine && p > 0.4) {
    // Let go into the mouth held up to it, and swallowed.
    const { head, angle } = mouthOf(f, i);
    const t = smoothstep((p - 0.4) / 0.22);
    const deep = add(head, turn([0.4 * HEAD, 0], angle));
    const end = add(deep, scaled(add(f.beak, scaled(deep, -1)), 1 - t));
    const pts = [end, add(scaled(add(end, deep), 0.5), [0.02, 0]), deep];
    return t >= 1
      ? []
      : [
          path(P.polyline(ribbon(lineThrough(pts), 0.04), true), {
            key: `worm${i + 1}`,
            fill: color,
            stroke: null,
          }),
        ];
  }
  // Held across the beak's end, hanging to each side.
  const root = add(f.beak, [-0.03 - 0.065 * left, 0.02]);
  const sway = 0.022;
  return [
    path(
      P.polyline(
        ribbon(
          lineThrough([
            root,
            add(root, [sway, -0.35 * long]),
            add(root, [-sway, -0.7 * long]),
            add(root, [0.5 * sway, -long]),
          ]),
          0.04,
        ),
        true,
      ),
      { key: `worm${i + 1}`, fill: color, stroke: null },
    ),
  ];
}

/** A smooth line through points, as points close enough to widen. */
function lineThrough(pts: readonly Vec[]): Vec[] {
  const line = P.smooth([...pts]);
  return Array.from({ length: 13 }, (_, i) => P.pointAt(line, i / 12)!);
}

/** The nest behind its young, them, and its near side over them. */
export function drawNest(f: Feeding): Element {
  const { x, half, rim } = NEST;
  const y = f.ground + rim;
  const straw = "#a58a5c";
  const dark = "#6f5836";
  const lip = P.ellipse(x, y, half, 0.1);
  const bowl = P.smooth(
    [
      [x - half, y],
      [x - 0.9 * half, y - 0.55 * rim],
      [x - 0.5 * half, f.ground + 0.02],
      [x + 0.5 * half, f.ground + 0.02],
      [x + 0.9 * half, y - 0.55 * rim],
      [x + half, y],
      [x + 0.5 * half, y - 0.075],
      [x, y - 0.1],
      [x - 0.5 * half, y - 0.075],
    ],
    true,
  );
  // Grass and twigs laid round the cup, their ends sticking out.
  const blades = Array.from({ length: 22 }, (_, k): Element => {
    const u = ((k * 7) % 22) / 21;
    const row = (k % 5) / 4;
    const wide = half * lerp(0.98, 0.62, row);
    const cx = x + lerp(-wide, wide, u);
    const cy = lerp(y - 0.07, f.ground + 0.06, row);
    const long = 0.17 + 0.05 * (k % 3);
    const slant = 16 * libm.sin(k * 2.4) + 26 * (u - 0.5);
    const d = turn([long, 0], slant);
    const bow: Vec = [cx, cy - 0.03];
    return path(
      P.polyline(
        ribbon(
          lineThrough([add([cx, cy], scaled(d, -1)), bow, add([cx, cy], d)]),
          (v) => 0.022 * (1 - 0.6 * Math.abs(2 * v - 1)),
        ),
        true,
      ),
      {
        key: `grass${k}`,
        fill: k % 3 === 0 ? dark : k % 3 === 1 ? "#c4a872" : "#8b7147",
        stroke: null,
      },
    );
  });
  return group({ key: "nest" }, [
    path(lip, { key: "mud", fill: "#4a3a2a", stroke: null }),
    group(
      { key: "chick" },
      [2, 1, 0].map((i) => nestling(f, i)),
    ),
    path(bowl, { key: "cup", fill: straw, stroke: null }),
    ...blades,
  ]);
}

/** The worms the parent holds, and the one being swallowed. */
export function drawFood(f: Feeding): Element {
  return group(
    { key: "food" },
    Array.from({ length: NESTLINGS }, (_, i) => worm(f, i)).flat(),
  );
}
