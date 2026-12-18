/**
 * A stinging cell up close, shut and then fired: what stings on every
 * jellyfish, anemone and hydra (notebooks/assets.md, "Jellyfish: the
 * sting and the life"). Cnidarian draws it for "close": "stingingCell".
 *
 * The cell, a cnidocyte, holds a capsule, the nematocyst, under a lid.
 * In the capsule a hollow thread lies coiled and outside in, its barbs
 * folded within it, in venom. Something brushes the hair beside the lid;
 * the lid springs open, the stiff first length of the thread strikes
 * through the skin of what touched it, and the rest turns inside out
 * through that, its barbs coming to the outside, the venom running out.
 *
 * The thread is one length throughout: what is out has left the capsule.
 */

import { lightnessOf, toned } from "./anatomy.ts";
import type { Element, Opts } from "./draw.ts";
import { circle, ellipse, group, mix, path, turn } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** Where the skin of the tentacle ends and the water begins. */
const SURFACE = 1.3;
/** The capsule: its middle, and half its breadth and its height. */
const MIDDLE = 0.79;
const [RX, RY] = [0.27, 0.45];
/** How far above the surface the stiff first length of the thread reaches. */
const SHAFT = 0.86;
/** How high the skin it touches hangs, before and as it touches the hair. */
const [AWAY, TOUCHING] = [2.16, 1.6];
/** How high that skin goes, out of the picture. */
const TOP = 3.3;
const HALF = 1.62;

export const STING_BOUNDS = [-1.7, -0.08, 1.7, 3.38] as const;

/** Where a count of `sting` stands: what has happened of each act. */
export interface Sting {
  /** The other animal's skin, come to the hair. */
  readonly touch: number;
  /** The lid, open. */
  readonly lid: number;
  /** The stiff first length of the thread, through the skin. */
  readonly shaft: number;
  /** The rest of it, turned inside out beyond. */
  readonly thread: number;
  /** The venom, run out. */
  readonly venom: number;
}

/**
 * The sting at a count from 0 to 3: shut; touched; the lid open and the
 * skin pierced; the thread out. Between 1 and 2 nothing happens for a
 * third of the count and then everything at once, as it does.
 */
export function stingAt(count: number): Sting {
  const c = clamp(count, 0, 3);
  return {
    touch: smoothstep(c / 0.9),
    lid: smoothstep((c - 1.36) / 0.06),
    shaft: smoothstep((c - 1.4) / 0.12),
    thread: smoothstep((c - 2.08) / 0.8),
    venom: smoothstep((c - 2.2) / 0.8),
  };
}

/** What is drawn as a line: the tentacle's color, at a lightness that shows on a light ground and a dark one. */
const inkOf = (color: string): string =>
  toned(color, 0.56 - lightnessOf(color));

const VENOM = "#8fb339";
const THREAD = "#8c3b4a";
const SKIN = "#cf9c80";

const shape = (pts: readonly Vec[]): P.Path => P.smooth(pts, true);
const run = (
  pts: readonly Vec[],
  key: string,
  color: string,
  width: number,
  more: Opts = {},
): Element =>
  path(P.smooth(pts), {
    key,
    fill: null,
    stroke: color,
    width,
    cap: "round",
    join: "round",
    ...more,
  });

/** The coil in a capsule, from the mouth of it down and round. */
function coilIn(rx: number, ry: number): Vec[] {
  const turns = 5;
  return Array.from({ length: turns * 16 + 1 }, (_, i): Vec => {
    const t = i / (turns * 16);
    const y = lerp(0.62, -0.78, t);
    const wide = Math.sqrt(1 - y * y) * 0.8;
    return [
      rx * wide * libm.cos(2 * Math.PI * turns * t),
      ry * (y + 0.07 * libm.sin(2 * Math.PI * turns * t)),
    ];
  });
}

/** The first `share` of a line by its length, or the rest of it. */
function partOf(pts: readonly Vec[], from: number, to: number): Vec[] {
  const at = [0];
  for (let i = 1; i < pts.length; i++) {
    at.push(
      at[i - 1]! +
        Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]),
    );
  }
  const all = at.at(-1)!;
  const where = (d: number): Vec => {
    const i = Math.max(
      1,
      at.findIndex((a) => a >= d - 1e-9),
    );
    const t = (d - at[i - 1]!) / (at[i]! - at[i - 1]! || 1);
    return [
      lerp(pts[i - 1]![0], pts[i]![0], t),
      lerp(pts[i - 1]![1], pts[i]![1], t),
    ];
  };
  return [
    where(from * all),
    ...pts.filter((_, i) => at[i]! > from * all && at[i]! < to * all),
    where(to * all),
  ];
}

/** A stinging cell shut, at its own size: the two that are not touched. */
function shutCell(color: string, k: number, key: string, x: number): Element {
  const ink = inkOf(color);
  return group({ key, at: [x, SURFACE - 0.03 - 1.28 * k], scale: k }, [
    ...cellOf(color),
    group({ key: "capsule", at: [0, MIDDLE] }, [
      ellipse(RX, RY, { key: "wall", fill: toned(VENOM, 0.16), stroke: null }),
      run(coilIn(RX, RY), "coil", THREAD, 0.034),
    ]),
    run(
      [
        [0.33, 1.27],
        [0.36, 1.5],
        [0.42, 1.72],
      ],
      "hair",
      ink,
      0.035,
    ),
  ]);
}

/** A stinging cell's body, a flask open to the water, and its nucleus. */
function cellOf(color: string): Element[] {
  return [
    path(
      shape([
        [-0.3, 1.25],
        [-0.43, 1.02],
        [-0.45, 0.6],
        [-0.32, 0.2],
        [0, 0.05],
        [0.32, 0.2],
        [0.45, 0.6],
        [0.45, 1.02],
        [0.4, 1.25],
        [0.05, 1.27],
      ]),
      { key: "cell", fill: toned(color, 0.07), stroke: null },
    ),
    group({ key: "nucleus", at: [0, 0.21] }, [
      ellipse(0.17, 0.085, {
        key: "body",
        fill: toned(color, -0.24),
        stroke: null,
      }),
    ]),
  ];
}

/** The skin of the tentacle the cells stand in: cells side by side. */
function tentacleSkin(color: string): Element {
  const edge = toned(color, -0.22);
  const seams = [-1.38, -0.52, 0.52, 1.38];
  return group({ key: "tentacleSkin" }, [
    path(
      P.polyline(
        [
          [-HALF, 0],
          [HALF, 0],
          // Each cell a little domed at the water.
          ...Array.from({ length: 49 }, (_, i): Vec => {
            const x = lerp(HALF, -HALF, i / 48);
            return [
              x,
              SURFACE - 0.015 * (1 + libm.cos((4 * Math.PI * x) / 0.86)),
            ];
          }),
        ],
        true,
      ),
      { key: "cells", fill: color, stroke: null },
    ),
    ...seams.map((x, i) =>
      run(
        [
          [x, 0.03],
          [x + 0.03 * (i % 2 === 0 ? 1 : -1), 0.6],
          [x, 1.27],
        ],
        `seam${i + 1}`,
        edge,
        0.018,
      ),
    ),
  ]);
}

/** The edge of the other animal's skin, bowed toward the cell. */
const skinEdge = (x: number, y: number): number =>
  y + 0.4 * ((x * x) / (HALF * HALF));

/** What touched the hair: its skin, an outer layer over a deeper one. */
function victim(y: number): Element {
  const xs = Array.from({ length: 25 }, (_, i) => lerp(-HALF, HALF, i / 24));
  const band = (lo: number, hi: number | undefined): P.Path =>
    P.polyline(
      [
        ...xs.map((x): Vec => [x, Math.min(TOP, skinEdge(x, y) + lo)]),
        ...xs
          .toReversed()
          .map((x): Vec => [
            x,
            hi === undefined ? TOP : Math.min(TOP, skinEdge(x, y) + hi),
          ]),
      ],
      true,
    );
  return group({ key: "victim" }, [
    path(band(0, undefined), {
      key: "flesh",
      fill: toned(SKIN, 0.1),
      stroke: null,
    }),
    path(band(0, 0.26), { key: "outer", fill: SKIN, stroke: null }),
    ...Array.from({ length: 9 }, (_, i) => {
      const x = lerp(-1.45, 1.45, i / 8) + (i === 4 ? 0.14 : 0);
      return ellipse(0.075, 0.035, {
        key: `nucleus${i + 1}`,
        at: [x, skinEdge(x, y) + 0.13],
        fill: toned(SKIN, -0.2),
        stroke: null,
      });
    }),
  ]);
}

/** The way the thread takes beyond the shaft's tip, in the flesh. */
const BEYOND: readonly Vec[] = Array.from({ length: 97 }, (_, i): Vec => {
  // Loose loops, as a thread pushed out of its own end falls.
  const t = i / 96;
  const a = 2 * Math.PI * 2.4 * t;
  return [
    0.36 * libm.sin(a) + 0.22 * libm.sin(2.9 * t),
    SURFACE + SHAFT + 0.56 * t + 0.17 * (1 - libm.cos(a)),
  ];
});

/** Barbs along a thread, pointing back the way it came. */
function barbsOn(
  pts: readonly Vec[],
  every: number,
  long: number,
): readonly (readonly Vec[])[] {
  const out: Vec[][] = [];
  let run0 = every / 2;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    run0 += d;
    if (d > 1e-9 && run0 >= every) {
      run0 = 0;
      const along: Vec = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
      for (const side of [140, -140]) {
        const w = turn(along, side);
        out.push([b, [b[0] + long * w[0], b[1] + long * w[1]]]);
      }
    }
  }
  return out;
}

/** The stinging cell at a count, in the color of the tentacle it stands in. */
export function drawSting(count: number, color: string): Element[] {
  const s = stingAt(count);
  const ink = inkOf(color);
  const y = lerp(AWAY, TOUCHING, s.touch);
  // Water rushes in and the capsule swells; emptied, it is slack.
  const rx = RX * (1 + 0.12 * s.lid - 0.3 * s.thread);
  const ry = RY * (1 + 0.04 * s.lid - 0.05 * s.thread);
  const mouth: Vec = [0, MIDDLE + ry - 0.02];
  const tip: Vec = [0, lerp(mouth[1], SURFACE + SHAFT, s.shaft)];
  const coil = coilIn(rx, ry);
  const left = 1 - s.thread;
  const out = partOf(BEYOND, 0, Math.max(0.001, s.thread));
  const bend = s.touch * 46;
  const hair: Vec[] = [0, 0.25, 0.5, 0.75, 1].map((t): Vec => {
    const v = turn([0.1 * t, 0.62 * t], -bend * t);
    return [0.34 + v[0], SURFACE - 0.02 + v[1]];
  });
  const barbs = [
    ...(s.shaft > 0.6
      ? [0, 0.13, 0.26].flatMap((d) =>
          [1, -1].map((side): readonly Vec[] => [
            [0, tip[1] - 0.06 - d],
            [side * 0.16 * s.shaft, tip[1] - 0.21 - d],
          ]),
        )
      : []),
    ...(s.thread > 0.02 ? barbsOn(out, 0.2, 0.085) : []),
  ];
  const end = out.at(-1)!;
  return [
    group({ key: "sting", trueColor: true, scaleWidth: true }, [
      victim(y),
      tentacleSkin(color),
      group({ key: "stingingCells" }, [
        shutCell(color, 0.74, "left", -0.95),
        shutCell(color, 0.74, "right", 0.95),
        group({ key: "fired" }, cellOf(color)),
      ]),
      group({ key: "nematocysts", at: [0, MIDDLE] }, [
        ellipse(rx, ry, {
          key: "wall",
          fill: toned(VENOM, 0.16 - 0.02),
          stroke: null,
        }),
        ellipse(rx * 0.84, ry * 0.88, {
          key: "inside",
          fill: mix(toned(VENOM, 0.26), toned(color, 0.1), 0.8 * s.venom),
          stroke: null,
        }),
      ]),
      ...(s.venom > 0
        ? [
            group(
              { key: "venom", at: end },
              Array.from({ length: 9 }, (_, i) => {
                const a = 40 * i + 11;
                const far = s.venom * lerp(0.1, 0.3, (i * 0.618) % 1);
                return circle(0.034 + 0.016 * (i % 3), {
                  key: `drop${i + 1}`,
                  at: [
                    far * libm.cos((a * Math.PI) / 180),
                    far * 0.8 * libm.sin((a * Math.PI) / 180),
                  ],
                  fill: VENOM,
                  stroke: null,
                });
              }),
            ),
          ]
        : []),
      group({ key: "thread" }, [
        ...(left > 0.01
          ? [
              run(
                partOf(coil, 0, left).map((p): Vec => [p[0], p[1] + MIDDLE]),
                "coil",
                THREAD,
                0.036,
              ),
            ]
          : []),
        // The stiff first length: in the capsule's middle, then out of it.
        run(
          [
            [0, lerp(MIDDLE - 0.1, mouth[1] - 0.22, s.shaft)],
            [0, (tip[1] + MIDDLE) / 2],
            tip,
          ],
          "shaft",
          toned(THREAD, -0.06),
          0.07,
        ),
        ...(s.thread > 0.002 ? [run(out, "tube", THREAD, 0.042)] : []),
      ]),
      ...(barbs.length === 0
        ? []
        : [
            group(
              { key: "barbs" },
              barbs.map((b, i) =>
                run(b, `barb${i + 1}`, toned(THREAD, -0.1), 0.026),
              ),
            ),
          ]),
      group(
        {
          key: "lid",
          at: [-0.13, SURFACE + 0.01],
          rotate: 118 * s.lid,
        },
        [
          path(
            shape([
              [0, -0.03],
              [0.13, -0.045],
              [0.27, -0.03],
              [0.27, 0.02],
              [0.13, 0.05],
              [0, 0.02],
            ]),
            { key: "cap", fill: ink, stroke: null },
          ),
        ],
      ),
      group({ key: "trigger" }, [run(hair, "hair", ink, 0.045)]),
    ]),
  ];
}
