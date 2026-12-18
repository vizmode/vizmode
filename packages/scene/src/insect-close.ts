/**
 * Two things an insect does that are too small to see on it, drawn up
 * close in place of it (notebooks/assets.md, "Five insects, and the one
 * thing each is asked about"): how a firefly's lantern lights, cut
 * through, and the file and the scraper a cricket sings with.
 *
 * Each runs on the count the insect itself runs on, so the close view and
 * the animal, side by side, are at the same moment.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import { fading, linear } from "./gradient.ts";
import { glowAt, wingSongAt } from "./insect-parts.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

export const INSECT_CLOSE = ["lantern", "file"] as const;
export type InsectClose = (typeof INSECT_CLOSE)[number];

export const CLOSE_BOUNDS: Readonly<
  Record<InsectClose, readonly [number, number, number, number]>
> = {
  lantern: [-1.62, -0.86, 1.62, 1.52],
  file: [-1.62, -0.92, 1.62, 1.5],
};

const bar = (
  key: string,
  x0: number,
  x1: number,
  y0: number,
  y1: number,
  fill: string,
): Element =>
  polygon(
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ],
    { key, fill, stroke: null },
  );

const line = (
  pts: readonly Vec[],
  key: string,
  color: string,
  width: number,
): Element =>
  path(P.smooth(pts), {
    key,
    fill: null,
    stroke: color,
    width,
    cap: "round",
    join: "round",
  });

// ----- The lantern, cut through ------------------------------------------------

const HALF = 1.5;
/** The air tubes that come down into the light cells, and the cells between. */
const TUBES = [-1, 0, 1] as const;

/**
 * A lantern cut through, its skin below: the light cells in their layer
 * on it, an air tube branching down among them, and behind them, toward
 * the body, the white layer that throws the light back out.
 *
 * Oxygen is let down the tubes, and the cells it reaches light.
 */
export function drawLantern(lit: string, glow: number): Element[] {
  const g = glowAt(glow);
  const p = cycle(glow).phase;
  // The oxygen goes before the light.
  const down = smoothstep((p - 0.08) / 0.26);
  const cell = mix("#e3d9a4", lit, g);
  const cells = TUBES.flatMap((t, i) =>
    [-0.36, -0.18, 0.18, 0.36].flatMap((dx, j) =>
      [0.16, 0.42, 0.68].map((y, k) =>
        path(
          P.smooth(
            Array.from({ length: 10 }, (_, m): Vec => {
              const a = (2 * Math.PI * m) / 10;
              const bump = 1 + 0.08 * libm.sin(3 * a + i + 2 * j + k);
              return [
                t + dx + 0.082 * bump * libm.cos(a),
                y + 0.112 * bump * libm.sin(a),
              ];
            }),
            true,
          ),
          { key: `cell${i}${j}${k}`, fill: cell, stroke: null },
        ),
      ),
    ),
  );
  const tubes = TUBES.map((t, i) =>
    group({ key: `tube${i}` }, [
      bar("trunk", t - 0.055, t + 0.055, 0.08, 1.42, "#8fb6cc"),
      bar("bore", t - 0.03, t + 0.03, 0.08, 1.42, "#d8ebf4"),
      path(
        [0.29, 0.55].flatMap((y) =>
          ([-1, 1] as const).flatMap((s) => [
            ...P.smooth([
              [t + s * 0.04, y + 0.04],
              [t + s * 0.16, y],
              [t + s * 0.3, y + 0.01],
              [t + s * 0.44, y - 0.03],
            ]),
          ]),
        ),
        {
          key: "branches",
          fill: null,
          stroke: "#8fb6cc",
          width: 0.026,
          cap: "round",
        },
      ),
    ]),
  );
  // Down each tube, then out along a branch to the cells.
  const oxygen = TUBES.flatMap((t, i) =>
    Array.from({ length: 6 }, (_, j) => {
      const s = j % 2 === 0 ? 1 : -1;
      const [y, far] = [
        [0.55, 0.29, 0.29][Math.floor(j / 2)]!,
        0.2 + 0.08 * (j % 3),
      ];
      const go = clamp(down * 1.5 - 0.1 * (j >> 1));
      const fall = clamp(go / 0.6);
      const out = clamp((go - 0.6) / 0.4);
      const start = 1.34 - 0.12 * j;
      return circle(0.027, {
        key: `o${i}${j}`,
        at: [t + s * far * out, lerp(start, Math.min(start, y), fall)],
        fill: "#c8472f",
        stroke: null,
        opacity:
          1 - smoothstep((p - 0.4) / 0.2) + smoothstep((p - 0.86) / 0.14),
      });
    }).map((e, j) =>
      // Back where they began, for the next flash.
      p < 0.86
        ? e
        : circle(0.027, {
            key: `o${i}${j}`,
            at: [t, 1.34 - 0.12 * j],
            fill: "#c8472f",
            stroke: null,
            opacity: smoothstep((p - 0.86) / 0.14),
          }),
    ),
  );
  const rays = Array.from({ length: 9 }, (_, i) => {
    const x = lerp(-1.3, 1.3, i / 8);
    const out = lerp(0.2, 0.56, g);
    return P.polyline([
      [x, -0.2],
      [x * 1.08, -0.2 - out],
    ]);
  }).flat();
  return [
    ...(g > 0
      ? [
          group({ key: "light", opacity: g }, [
            polygon(
              [
                [-HALF, -0.86],
                [HALF, -0.86],
                [HALF, -0.14],
                [-HALF, -0.14],
              ],
              {
                key: "glow",
                fill: linear([0, -0.14], [0, -0.86], fading(lit, 0.9)),
                stroke: null,
              },
            ),
            path(rays, {
              key: "rays",
              fill: null,
              stroke: mix(lit, "#eda200", 0.55),
              width: 0.032,
              cap: "round",
            }),
          ]),
        ]
      : []),
    group({ key: "reflector" }, [
      bar("layer", -HALF, HALF, 0.86, 1.14, mix("#efece2", lit, 0.25 * g)),
      ...Array.from({ length: 46 }, (_, i) =>
        circle(0.024, {
          key: `grain${i}`,
          at: [-1.45 + 0.0644 * i, 0.93 + 0.07 * (i % 3)],
          fill: "#cfcabb",
          stroke: null,
        }),
      ),
    ]),
    group({ key: "lightCells" }, [
      bar("layer", -HALF, HALF, 0, 0.86, mix("#cdbf86", lit, 0.55 * g)),
      ...cells,
    ]),
    group({ key: "airTubes" }, tubes),
    group({ key: "oxygen" }, oxygen),
    group({ key: "bellySkin" }, [
      bar("layer", -HALF, HALF, -0.14, 0, mix("#d8c9a8", lit, 0.3 * g)),
    ]),
  ];
}

// ----- The file and the scraper --------------------------------------------------

/** How many teeth of the file are drawn, of a hundred and more, and how far apart. */
const TEETH = 20;
const PITCH = 0.095;
/** How far the file slides in a stroke. */
const SLIDE = 1;

/**
 * The file under one forewing, cut along its row of teeth, and the edge
 * of the other that scrapes it, seen end on. The wings shut: the teeth
 * run over the scraper, which bends to each and springs back, and the
 * thin skin beside the file sounds.
 */
export function drawFile(wing: string, vein: string, chirp: number): Element[] {
  const s = wingSongAt(chirp);
  const x = lerp(0.5, 0.5 - SLIDE, s.parted);
  // The tip is carried along by a tooth, then slips to the next.
  const over = cycle(-x / PITCH).phase;
  const bent = s.sound > 0 ? 0.6 * PITCH * over : 0;
  const ring = s.sound * libm.sin(2 * Math.PI * (x / PITCH));
  const start = -(TEETH * PITCH) / 2;
  const teeth = Array.from({ length: TEETH }, (_, i): Vec[] => {
    const a = start + i * PITCH;
    return [
      [a, 0],
      [a + 0.018, -0.13],
      [a + 0.05, -0.13],
      [a + PITCH, 0],
    ];
  });
  const membrane = (dy: number): Vec[] =>
    Array.from({ length: 17 }, (_, i): Vec => {
      const t = i / 16;
      const bow = 4 * t * (1 - t);
      return [lerp(-1, 1, t), 0.3 + 0.18 * bow + dy * bow];
    });
  const dark = toned(vein, -0.12);
  return [
    // The other wing, its edge turned up to the teeth.
    group({ key: "forewingFar" }, [
      path(
        P.smooth(
          [
            [1.5, -0.86],
            [0.7, -0.78],
            [0.16, -0.62],
            [-0.06, -0.44],
            [0.1, -0.42],
            [0.3, -0.52],
            [0.8, -0.64],
            [1.5, -0.7],
          ],
          true,
        ),
        { key: "wing", fill: toned(wing, -0.08), stroke: null },
      ),
    ]),
    group({ key: "scraper" }, [
      path(
        P.smooth(
          [
            [-0.06, -0.46],
            [-0.045 + 0.4 * bent, -0.28],
            [-0.012 + bent, -0.1],
            [0.018 + bent, -0.1],
            [0.05 + 0.4 * bent, -0.28],
            [0.11, -0.46],
          ],
          true,
        ),
        { key: "edge", fill: "#c8472f", stroke: null },
      ),
    ]),
    group({ key: "forewing", at: [x, 0] }, [
      group({ key: "harp" }, [
        path(
          P.smooth(
            [
              ...membrane(0.05 * ring),
              ...membrane(0.05 * ring)
                .map(([a, b]): Vec => [a, b - 0.07])
                .reverse(),
            ],
            true,
          ),
          { key: "skin", fill: wing, stroke: null },
        ),
      ]),
      group({ key: "file" }, [
        polygon(
          [
            [start - 0.06, 0],
            [-start + 0.06, 0],
            [-start, 0.26],
            [start, 0.26],
          ],
          { key: "vein", fill: vein, stroke: null },
        ),
        path(
          teeth.flatMap((t) => P.polyline(t, true)),
          { key: "teeth", fill: dark, stroke: null },
        ),
      ]),
    ]),
    ...(s.sound > 0.02
      ? [
          group(
            { key: "sound", opacity: clamp(1.6 * s.sound) },
            [0, 1, 2].map((i) => {
              const go = cycle(cycle(chirp).phase * 12 + i / 3).phase;
              const r = lerp(0.35, 0.95, go);
              return {
                ...line(
                  Array.from({ length: 13 }, (_, m): Vec => {
                    const a = ((60 + 5 * m) * Math.PI) / 180;
                    return [r * libm.cos(a), 0.46 + r * libm.sin(a)];
                  }),
                  `ring${i}`,
                  "#8a94a0",
                  0.035,
                ),
                opacity: Math.min(1, 5 * go) * (1 - go),
              };
            }),
          ),
        ]
      : []),
  ];
}
