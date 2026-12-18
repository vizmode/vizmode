/**
 * The inset of a whole plant's first stages. A whole view is one
 * drawing at one scale, its box the grown plant's, so the frame and its
 * labels hold still as it grows and the seed is seen against what it
 * becomes. At that scale a sunflower's seed is a speck and an acorn
 * smaller than a pixel. So while what the plant has grown is too small
 * to read at its true size, the view insets it, as a plate does a
 * detail: a lens in the empty sky above the ground, the seed and its
 * seedling drawn in it at the size the close view draws them, a ring
 * round where the seed lies, and two lines joining the ring to the
 * lens. It fades as the plant grows to a size that reads.
 */

import type { Element } from "./draw.ts";
import { circle, group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, smoothstep } from "./kit.ts";
import * as P from "./path.ts";
import {
  depthOf,
  drawOrgan,
  earlyOrgan,
  seedlingHeight,
} from "./plant-close.ts";
import { cactusHeightAt } from "./plant-cactus.ts";
import { fernHeightAt } from "./plant-fern.ts";
import { WATER } from "./plant-aquatic.ts";
import { grassHeightAt } from "./plant-grass.ts";
import { kelpHeightAt, ROCK, ROCK_TOP } from "./plant-kelp.ts";
import { mossHeightAt } from "./plant-moss.ts";
import { rosetteHeightAt } from "./plant-rosette.ts";
import { BARK, epiphyteHeightAt } from "./plant-epiphyte.ts";
import { vineHeightAt } from "./plant-vine.ts";
import { toned } from "./anatomy.ts";

/** The young plant a spore grows into, its height at stage 3, in centimeters. */
function youngHeight(b: PlantBuild): number {
  // A kelp's young sporophyte is microscopic (133 µm at 24 days, Celis Plá and Alveal 2012).
  return b.form === "kelp"
    ? 0.0133
    : b.form === "moss"
      ? Math.max(b.size * 0.12, 1)
      : Math.max(b.frond.length * 0.06, 3);
}
import { heightAt } from "./plant-herb.ts";
import { SOIL, filled, stroked } from "./plant-organs.ts";
import { heightAt as treeHeightAt } from "./plant-tree.ts";
import { shrubHeightAt } from "./plant-shrub.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The share of the box's height a thing must span to read: about 20 pixels of a story's frame. */
export const LEGIBLE = 0.05;

/**
 * The stage the lens is fitted to at least: the root out and the shoot
 * breaking the ground. It fits on through every stage it shows whole.
 */
const SHOOT = 1.25;

/** The lens's rim, ring and lines: a mid gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** Whether the plant at a stage is too small to read at its true size. */
export function small(
  b: PlantBuild,
  grow: number,
  box: readonly [number, number, number, number],
  k: number,
  roots: boolean,
): boolean {
  const grown = heightOf(b)(grow);
  // What the view shows of it: above ground, the shoot; below, with
  // the soil cut away, the seed or bulb.
  const under = !roots
    ? 0
    : b.form === "kelp"
      ? b.thallus.zoospore / 10000
      : earlyOrgan(b) === "spores"
        ? b.spores.size / 10000
        : b.root.type === "bulb"
          ? b.root.bulb
          : b.root.type === "tuber"
            ? b.root.tuber
            : Math.max(b.seed.length, b.seed.width);
  return (Math.max(grown * b.size, under) * k) / (box[3] - box[1]) < LEGIBLE;
}

/** A stage's share of the grown plant's height, by its form. */
function heightOf(b: PlantBuild): (g: number) => number {
  switch (b.form) {
    case "tree":
      return treeHeightAt;
    case "shrub":
      return shrubHeightAt;
    case "fern":
      return fernHeightAt;
    case "moss":
      return mossHeightAt;
    case "cactus":
      return cactusHeightAt;
    case "grass":
      return grassHeightAt;
    case "rosette":
      return rosetteHeightAt;
    case "epiphyte":
      return epiphyteHeightAt;
    case "vine":
      return vineHeightAt;
    case "kelp":
      return kelpHeightAt;
    default:
      return heightAt;
  }
}

/**
 * How much of the lens is shown: whole at a stage the plant is too
 * small to read at, none at one it reads at, and between two stages
 * eased from the one to the other, so every stage at rest shows it
 * whole or not at all.
 */
export function insetShown(
  b: PlantBuild,
  st: PlantState,
  box: readonly [number, number, number, number],
  k: number,
  roots: boolean,
): number {
  const i = Math.floor(st.grow);
  const at = (g: number): number => (small(b, g, box, k, roots) ? 1 : 0);
  const [from, to] = [at(i), at(Math.min(i + 1, 6))];
  return from + (to - from) * smoothstep(st.grow - i);
}

const REACH = new Map<string, readonly [number, number, number, number]>();

/**
 * What the lens shows, in the close view's units: its box over the
 * stages it shows, those before the shoot is up and every one after
 * that it shows whole, the ground and a little sky above it in view.
 * The same at every stage, so the seed holds its size as it grows, and
 * a seedling the lens still shows, a pine's whorl of seed leaves, is in
 * it; the shoot rises out of the top of the frame only as the lens
 * fades, the plant grown to read at its true size.
 */
function reachOf(
  b: PlantBuild,
  st: PlantState,
  box: readonly [number, number, number, number],
  k: number,
  roots: boolean,
): readonly [number, number, number, number] {
  const key = JSON.stringify([b, box, roots]);
  let out = REACH.get(key);
  if (out === undefined) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    // The close view holds at its first leaves, 3.
    for (let g = 0; g <= 3; g += 0.25) {
      const shown =
        g > 0 ? insetShown(b, { ...st, grow: g }, box, k, roots) : 1;
      if (g <= SHOOT ? shown <= 0 : shown < 1) {
        break;
      }
      const drawn = drawOrgan(earlyOrgan(b), b, { ...st, grow: g }, true);
      for (const [x, y] of drawn.ink ?? drawn.pts) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
    }
    const tall = Math.max(y1, 0) - y0;
    const half = Math.max(
      (x1 - x0) / 2,
      Math.abs(x0),
      Math.abs(x1),
      tall * 0.2,
    );
    out = [-half, y0 - tall * 0.12, half, Math.max(y1, 0) + tall * 0.2];
    if (REACH.size > 32) {
      REACH.clear();
    }
    REACH.set(key, out);
  }
  return out;
}

/**
 * The lens, a frame round the detail in the sky above the ground, the
 * ring round where the seed lies and the lines joining them, at `shown`
 * of their strength.
 */
export function drawInset(
  b: PlantBuild,
  st: PlantState,
  box: readonly [number, number, number, number],
  k: number,
  roots: boolean,
  shown: number,
): Whole {
  const [x0, y0, x1, y1] = box;
  const H = y1 - y0;
  const rim = H * 0.004;
  // Where the seed lies, at the plant's true size: the seed at its
  // sowing depth, and the seedling it grows into.
  // A spore lies on the soil, a seed is sown in it.
  const spore = earlyOrgan(b) === "spores";
  const sown = spore ? 0 : depthOf(b);
  const young = spore ? youngHeight(b) : seedlingHeight(b);
  const depth = sown * k;
  const rr = clamp(((young + sown * 2) * k) / 2, H * 0.02, H * 0.06);
  const ring: Vec = [0, Math.max(-depth, y0 + rr + rim)];
  // The frame: what the lens shows, as large as the box allows: in the
  // sky above the ground, over the soil below it, or beside the seed,
  // whichever room shows it largest.
  const [c0, d0, c1, d1] = reachOf(b, st, box, k, roots);
  const m = H * 0.02;
  const rooms: [number, number, number, number][] = [
    [x0 + m, Math.max(y1 * 0.1, ring[1] + rr * 3), x1 - m, y1 - m],
    [x0 + m, y0 + m, x1 - m, ring[1] - rr * 3],
    [ring[0] + rr * 3, y0 + m, x1 - m, y1 - m],
    [x0 + m, y0 + m, ring[0] - rr * 3, y1 - m],
  ];
  const fit = (r: [number, number, number, number]): number =>
    r[2] <= r[0] || r[3] <= r[1]
      ? 0
      : Math.min((r[2] - r[0]) / (c1 - c0), (r[3] - r[1]) / (d1 - d0));
  const room = rooms.reduce((best, r) =>
    fit(r) > fit(best) * 1.05 ? r : best,
  );
  const z = fit(room);
  const [fw, fh] = [(c1 - c0) * z, (d1 - d0) * z];
  const fx = clamp(0, room[0] + fw / 2, room[2] - fw / 2);
  const fy = clamp(ring[1], room[1] + fh / 2, room[3] - fh / 2);
  const frame: [number, number, number, number] = [
    fx - fw / 2,
    fy - fh / 2,
    fx + fw / 2,
    fy + fh / 2,
  ];
  // In it, the close view of the seed germinating, its stage held at
  // its first leaves, over soil across the whole frame so it reads as a
  // window cut into the ground.
  const close = drawOrgan(
    earlyOrgan(b),
    b,
    { ...st, grow: Math.min(st.grow, 3) },
    true,
  );
  // A kelp's starts on the rock under the sea, the rest on the soil.
  const sea = b.form === "kelp";
  const back: Element[] = [
    filled(
      [
        [c0, 0],
        [c1, 0],
        [c1, d0],
        [c0, d0],
      ],
      sea ? ROCK : b.form === "epiphyte" ? BARK : SOIL,
    ),
    filled(
      [
        [c0, 0],
        [c1, 0],
        [c1, -0.04],
        [c0, -0.04],
      ],
      sea ? ROCK_TOP : b.form === "epiphyte" ? toned(BARK, 0.1) : "#8a6a4a",
    ),
    ...(sea
      ? [
          filled(
            [
              [c0, 0],
              [c1, 0],
              [c1, d1],
              [c0, d1],
            ],
            WATER,
            { opacity: 0.12 },
          ),
        ]
      : []),
  ];
  // The lens closes in on what there is to see at the stage: the seed
  // alone fills a third of it, and it draws back as the root and shoot
  // grow, until at the shoot's stage it shows all its frame holds.
  const ink = close.ink ?? close.pts;
  const [a0, b0, a1, b1] = [
    Math.min(...ink.map((p) => p[0])),
    Math.min(...ink.map((p) => p[1])),
    Math.max(...ink.map((p) => p[0])),
    Math.max(...ink.map((p) => p[1])),
  ];
  const span = Math.max((a1 - a0) / (c1 - c0), (b1 - b0) / (d1 - d0), 0.001);
  const zc = z / clamp(span * 1.25, 0.34, 1);
  const half: Vec = [fw / zc / 2, fh / zc / 2];
  const mid: Vec = [
    clamp((a0 + a1) / 2, c0 + half[0], c1 - half[0]),
    clamp((b0 + b1) / 2, d0 + half[1], d1 - half[1]),
  ];
  const at = (p: Vec): Vec => [
    fx + (p[0] - mid[0]) * zc,
    fy + (p[1] - mid[1]) * zc,
  ];
  const lens = group({ key: "inset", clip: frame }, [
    group({ at: at([0, 0]), scale: zc }, [...back, ...close.els]),
  ]);
  // The lines from the ring to the frame's nearer corners.
  const near: Vec[] =
    frame[0] > ring[0]
      ? [
          [frame[0], frame[1]],
          [frame[0], frame[3]],
        ]
      : frame[2] < ring[0]
        ? [
            [frame[2], frame[1]],
            [frame[2], frame[3]],
          ]
        : [frame[0], frame[2]].map((x): Vec => [
            x,
            frame[1] > ring[1] ? frame[1] : frame[3],
          ]);
  const lines = near.map((to) => {
    const d = Math.hypot(to[0] - ring[0], to[1] - ring[1]);
    const from: Vec = [
      ring[0] + ((to[0] - ring[0]) / d) * rr,
      ring[1] + ((to[1] - ring[1]) / d) * rr,
    ];
    return stroked([from, to], RIM, rim);
  });
  const els: Element[] = [
    group({ key: "lens", ...(shown < 1 ? { opacity: shown } : {}) }, [
      // The frame's sky is the page's, over whatever it covers.
      path(P.polyline(corners(frame), true), {
        fill: "background",
        stroke: null,
        trueColor: false,
      }),
      lens,
      path(P.polyline(corners(frame), true), {
        fill: null,
        stroke: RIM,
        width: rim * 1.5,
      }),
      circle(rr, { at: ring, fill: null, stroke: RIM, width: rim }),
      ...lines,
    ]),
  ];
  // A point the frame clips away is on nothing drawn.
  const anchors: Record<string, Vec> = { inset: [fx, fy] };
  for (const [name, p] of Object.entries(close.anchors)) {
    const [x, y] = at(p);
    if (x >= frame[0] && x <= frame[2] && y >= frame[1] && y <= frame[3]) {
      anchors[name] = [x, y];
    }
  }
  return {
    els,
    pts: [...corners(frame), [ring[0] - rr, ring[1] - rr]],
    anchors,
  };
}

function corners([x0, y0, x1, y1]: readonly [
  number,
  number,
  number,
  number,
]): Vec[] {
  return [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
}
