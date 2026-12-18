/**
 * A fungus up close (fungus.ts): what is too small to see in the whole
 * drawing, each in a frame CLOSE_W by CLOSE_H units about the origin. A
 * whole drawing shows one in its lens, and `organ` draws it alone.
 *
 * - basidia: a gill, or the wall of a tube, cut across. Its surface is a
 *   layer of club-shaped cells, each with its four spores on prongs.
 * - sporangium: a bread mold's, cut down its middle.
 * - hypha: the tip of one thread, feeding. A fungus digests its food
 *   outside itself: enzymes go out, and the small molecules they make
 *   come in.
 * - root: a tree's root tip sheathed by the fungus, its hyphae between
 *   the root's outer cells.
 * - thallus: a lichen cut across, its alga in a layer under the skin.
 * - spores: one or two germinating, and their threads meeting.
 *
 * Nothing here is to scale with anything else. Sizes are in the
 * species' cites.
 */

import { lightnessOf, toned, tonesOf } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import type { FungusBuild, FungusDrawing } from "./fungus-types.ts";
import { clamp, lerp, smoothstep, wrap } from "./kit.ts";
import * as libm from "./libm.ts";
import { capsule } from "./limb.ts";
import * as P from "./path.ts";
import { band, hashed, lined, oval, through } from "./plant-geom.ts";
import { filled } from "./plant-organs.ts";

export const CLOSE_W = 4.8;
export const CLOSE_H = 3.6;
const [X, Y] = [CLOSE_W / 2, CLOSE_H / 2];

const CELL = "#f6f0df";
const NUCLEUS = "#a9825a";
export const SUGAR = "#e0a526";
const ENZYME = "#c2476b";
const FOOD = "#8a6f4d";
const MINERAL = "#4f8fc0";
const EARTH = "#5f4631";
const ROOT = "#d9c39a";

/** The frame, filled with what lies round the subject. */
const ground = (fill: string): Element =>
  filled(
    [
      [-X, -Y],
      [X, -Y],
      [X, Y],
      [-X, Y],
    ],
    fill,
  );

const frame: Vec[] = [
  [-X, -Y],
  [X, Y],
];

/** Many shapes of one fill, as one path. */
export const filledAll = (
  shapes: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    shapes.flatMap((s) => lined(s, true)),
    { fill, stroke: null, ...extra },
  );

/** Shapes with corners, which a curve through their points would round off. */
export const cornered = (
  shapes: readonly (readonly Vec[])[],
  fill: string,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    shapes.flatMap((s) => P.polyline(s, true)),
    { fill, stroke: null, ...extra },
  );

const strokedAll = (
  lines: readonly (readonly Vec[])[],
  color: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    lines.flatMap((s) => lined(s)),
    { fill: null, stroke: color, width, cap: "round", join: "round", ...extra },
  );

/**
 * The color spores are drawn in: their own, brought far enough from
 * black and white that grains of it show on either page.
 */
export function shows(color: string): string {
  const L = lightnessOf(color);
  return L > 0.72
    ? toned(color, 0.66 - L)
    : L < 0.55
      ? mix(color, "#b3a48c", 0.5)
      : color;
}

/** How a count's current turn stands, from 0 to 1; 0 on whole numbers. */
export const phaseOf = (n: number | undefined): number => wrap(n ?? 0);

// ----- Where a gill's spores form -------------------------------------------------

export function drawBasidia(b: FungusBuild): FungusDrawing {
  const els: Element[] = [ground("#2f2a25")];
  const { flesh } = b.colors;
  const wall = toned(flesh, -0.2);
  const edge = -0.55;
  // The gill's middle: hyphae running down it.
  els.push(
    group({ key: "trama" }, [
      filled(
        [
          [-X, -Y],
          [edge, -Y],
          [edge, Y],
          [-X, Y],
        ],
        toned(flesh, -0.07),
      ),
      strokedAll(
        Array.from({ length: 9 }, (_, i) =>
          through(
            Array.from({ length: 6 }, (_, j): Vec => [
              lerp(-X + 0.1, edge - 0.25, i / 8) + 0.09 * libm.sin(j * 1.7 + i),
              lerp(-Y, Y, j / 5),
            ]),
          ),
        ),
        wall,
        0.03,
      ),
    ]),
  );
  // The layer on its face: clubs side by side, some not yet ripe.
  const n = 6;
  const clubs: Vec[][] = [];
  const prongs: Vec[][] = [];
  const spores: Vec[][] = [];
  const nuclei: Vec[][] = [];
  const size = 0.27;
  const ratio = clamp(b.spore.width / b.spore.length, 0.3, 1);
  const t = phaseOf(b.state.release);
  let first: Vec = [0, 0];
  let stalk: Vec = [0, 0];
  for (let i = 0; i < n; i++) {
    const y = lerp(-Y + 0.2, Y - 0.35, i / (n - 1));
    const ripe = i % 2 === 1;
    const len = ripe ? 1.15 : 0.8;
    const tip = edge + len;
    const w = ripe ? 0.22 : 0.17;
    clubs.push(
      through(
        [
          [edge - 0.05, y - 0.09],
          [edge + len * 0.4, y - w * 0.7],
          [tip - 0.14, y - w],
          [tip, y],
          [tip - 0.14, y + w],
          [edge + len * 0.4, y + w * 0.7],
          [edge - 0.05, y + 0.09],
        ],
        5,
        true,
      ),
    );
    if (!ripe) {
      nuclei.push(oval([tip - 0.28, y], 0.08, 0.08, 10));
      continue;
    }
    for (let j = 0; j < 4; j++) {
      const f = (j - 1.5) / 1.5;
      const from: Vec = [tip - 0.05 - Math.abs(f) * 0.07, y + f * w * 0.75];
      const to: Vec = [tip + 0.17 - Math.abs(f) * 0.05, y + f * 0.27];
      prongs.push([from, to]);
      // Each is shot a little way out, then falls between the gills. The
      // next has grown in its place by the turn's end.
      const at = clamp((t - 0.06 * ((i * 3 + j) % 5)) / 0.62);
      const out = smoothstep(clamp(at * 3));
      const fall = clamp((at - 0.25) / 0.75);
      const c: Vec = [
        to[0] + 0.1 + out * (0.7 + 0.5 * hashed(i, j)),
        to[1] - fall * fall * (CLOSE_H + 0.8),
      ];
      const spore = oval(c, size / 2, (size * ratio) / 2, 14, out * 1.2);
      if (at < 1) {
        spores.push(spore);
      }
      if (at > 0.5) {
        const g = smoothstep((t - 0.6) / 0.4);
        spores.push(
          oval(
            [to[0] + 0.1 * g, to[1]],
            (size / 2) * g,
            ((size * ratio) / 2) * g,
            14,
          ),
        );
      }
      if (i === 3 && j === 3) {
        first = [to[0] + 0.1, to[1]];
        stalk = [lerp(from[0], to[0], 0.45), lerp(from[1], to[1], 0.45)];
      }
    }
  }
  const tones = tonesOf(mix(flesh, b.colors.under, 0.4));
  const seen = shows(b.colors.spore);
  els.push(
    group({ key: "basidia" }, [
      filledAll(clubs, tones.base),
      path(
        clubs.flatMap((c) => lined(c, true)),
        { fill: null, stroke: toned(tones.base, -0.18), width: 0.022 },
      ),
      filledAll(nuclei, NUCLEUS),
    ]),
    strokedAll(prongs, tones.base, 0.05, { key: "sterigmata" }),
    group({ key: "spores" }, [filledAll(spores.filter(visible), seen)]),
  );
  return {
    els,
    pts: frame,
    anchors: {
      ...(t === 0 ? { spores: first } : {}),
      sterigmata: stalk,
      trama: [-1.5, 0],
    },
  };
}

const visible = (s: readonly Vec[]): boolean =>
  s.some(([, y]) => y > -Y) && Math.abs(s[0]![0] - s[7]![0]) > 1e-3;

// ----- A mold's sporangium -----------------------------------------------------------

export function drawSporangium(b: FungusBuild): FungusDrawing {
  const wall = tonesOf(b.colors.sporangium);
  const thread = toned(b.colors.mycelium, -0.12);
  const c: Vec = [0, 0.35];
  const r = 1.2;
  const t = phaseOf(b.state.release);
  const open = smoothstep(clamp(t / 0.25)) * smoothstep(clamp((1 - t) / 0.12));
  const spores: Vec[][] = [];
  const loose: Vec[][] = [];
  const ratio = clamp(b.spore.width / b.spore.length, 0.4, 1);
  const dome = (v: Vec): boolean =>
    Math.hypot((v[0] - c[0]) / 0.62, (v[1] - (c[1] - 0.72)) / 0.95) < 1.12;
  let k = 0;
  for (let i = -7; i <= 7; i++) {
    for (let j = -7; j <= 7; j++) {
      const p: Vec = [
        c[0] + i * 0.19 + (j % 2 === 0 ? 0 : 0.095) + 0.03 * hashed(k, 1),
        c[1] + j * 0.165 + 0.03 * hashed(k, 2),
      ];
      k++;
      if (Math.hypot(p[0] - c[0], p[1] - c[1]) > r - 0.16 || dome(p)) {
        continue;
      }
      // The wall breaks, and the spores blow away: the top ones first.
      const start = 0.2 + 0.35 * (1 - (p[1] - c[1] + r) / (2 * r));
      const go = t > 0.97 ? 0 : clamp((t - start) / 0.5);
      const at: Vec = [
        p[0] + go * go * (2.2 + hashed(k, 3)),
        p[1] + go * (0.7 + 0.9 * hashed(k, 4)),
      ];
      if (Math.abs(at[0]) < X && Math.abs(at[1]) < Y) {
        (go > 0 ? loose : spores).push(
          oval(at, 0.085, 0.085 * ratio, 10, hashed(k, 5) * 3),
        );
      }
    }
  }
  const shell = oval(c, r, r, 48);
  const stalk = band(
    [
      [0, -Y],
      [0, c[1] - r * 0.6],
    ],
    0.4,
    0.46,
  );
  const columella = oval([c[0], c[1] - 0.72], 0.62, 0.95, 32).map((p): Vec => [
    p[0],
    Math.max(p[1], c[1] - r * 0.86),
  ]);
  const lining = mix(wall.base, "#8f8674", 0.55);
  const els: Element[] = [
    ground("#d9cdb4"),
    filled(stalk, thread, { key: "sporangiophore" }),
    group({ key: "sporangium" }, [
      filled(shell, lining, { opacity: 1 - open * 0.85 }),
      ...(open > 0.6
        ? []
        : [
            path(lined(shell, true), {
              key: "wall",
              fill: null,
              stroke: wall.base,
              width: 0.09,
              opacity: 1 - open / 0.6,
            }),
          ]),
      filled(columella, toned(b.colors.mycelium, -0.05), { key: "columella" }),
    ]),
    group({ key: "spores" }, [
      filledAll([...spores, ...loose], mix(b.colors.spore, "#1d1714", 0.2)),
    ]),
  ];
  return {
    els,
    pts: frame,
    anchors: {
      // Its wall gone, what is left of it is the dome within.
      sporangium:
        open > 0.3
          ? [c[0] + 0.25, c[1] - 0.2]
          : [c[0] + r * 0.72, c[1] + r * 0.7],
      columella: [c[0], c[1] - 0.35],
      sporangiophore: [0, -Y + 0.35],
      ...(t === 0 ? { spores: [c[0], c[1] + 0.72] as Vec } : {}),
    },
  };
}

// ----- A ripe puffball's inside -------------------------------------------------------

/**
 * What fills a ripe puffball: its spores, let go by the cells that bore
 * them, among long branching threads, the capillitium.
 */
export function drawGleba(b: FungusBuild): FungusDrawing {
  const seen = shows(b.colors.spore);
  const thread = mix(seen, "#f3e6c4", 0.5);
  const lines: Vec[][] = [];
  for (let i = 0; i < 9; i++) {
    const y = lerp(-Y, Y, (i + 0.5) / 9);
    const line = through(
      Array.from({ length: 7 }, (_, j): Vec => [
        lerp(-X - 0.1, X + 0.1, j / 6),
        y + 0.32 * libm.sin(j * 1.25 + i * 2.1),
      ]),
      5,
    );
    lines.push(line);
    const m = line[6 + ((i * 5) % 18)]!;
    lines.push(
      through([m, [m[0] + 0.3, m[1] + 0.32], [m[0] + 0.75, m[1] + 0.42]], 5),
    );
  }
  const spores: Vec[][] = [];
  const lit: Vec[][] = [];
  const at: Vec[] = [];
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 8; j++) {
      const p: Vec = [
        lerp(-X + 0.15, X - 0.15, (i + 0.5 * (j % 2)) / 11.5) +
          0.16 * (hashed(i, j) - 0.5),
        lerp(-Y + 0.15, Y - 0.15, j / 7) + 0.16 * (hashed(j, i + 9) - 0.5),
      ];
      if (hashed(i * 8 + j, 3) < 0.2) {
        continue;
      }
      at.push(p);
      spores.push(oval(p, 0.15, 0.15, 14));
      lit.push(oval([p[0] - 0.04, p[1] + 0.045], 0.065, 0.055, 10));
    }
  }
  const mid = at.reduce((a, p) =>
    Math.hypot(...p) < Math.hypot(...a) ? p : a,
  );
  return {
    els: [
      ground("#2f2a25"),
      // Shapes and not strokes, so that Callouts sees the spores over them.
      filledAll(
        lines.map((l) => band(l, 0.075, 0.075)),
        thread,
        { key: "capillitium" },
      ),
      group({ key: "spores" }, [
        filledAll(spores, seen),
        filledAll(lit, toned(seen, 0.14)),
      ]),
    ],
    pts: frame,
    anchors: { spores: mid },
  };
}

// ----- A thread's tip, feeding --------------------------------------------------------

export function drawHypha(b: FungusBuild): FungusDrawing {
  const wall = tonesOf(b.colors.mycelium);
  const t = phaseOf(b.state.feed);
  const wood = b.form === "bracket";
  const back = wood ? "#6b4d31" : b.form === "mold" ? "#b98d52" : EARTH;
  const els: Element[] = [ground(back)];
  const axis = through(
    [
      [-X - 0.3, 0.5],
      [-1.5, 0.32],
      [-0.6, 0],
      [0.2, -0.12],
    ],
    8,
  );
  const branch = through(
    [
      [-1.75, 0.36],
      [-1.35, 0.95],
      [-0.85, 1.3],
    ],
    6,
  );
  const body = [band(branch, 0.46, 0.4), band(axis, 0.62, 0.56)];
  const inner = [band(branch, 0.34, 0.28), band(axis, 0.5, 0.44)];
  els.push(
    group({ key: "hyphae" }, [
      filledAll(body, toned(wall.base, -0.16), { key: "wall" }),
      filledAll(inner, mix(wall.base, CELL, 0.5)),
    ]),
  );
  if (b.septa) {
    const across = (x: number, y: number, h: number): Vec[][] => [
      [
        [x, y + h],
        [x - 0.02, y + 0.05],
      ],
      [
        [x - 0.02, y - 0.05],
        [x - 0.03, y - h],
      ],
    ];
    els.push(
      strokedAll(
        [...across(-2.05, 0.41, 0.24), ...across(-0.95, 0.13, 0.23)],
        toned(wall.base, -0.2),
        0.06,
        { key: "septa" },
      ),
    );
  }
  els.push(
    filledAll(
      (b.septa
        ? [
            [-1.62, 0.4],
            [-1.42, 0.27],
            [-1.2, 1.05],
            [-0.6, 0.02],
            [-0.38, -0.02],
          ]
        : [-2.15, -1.85, -1.5, -1.2, -0.95, -0.6, -0.35, -0.1].map(
            (x, i): Vec => [x, 0.47 - 0.27 * (x + 2) + (i % 2 ? 0.06 : -0.05)],
          )
      ).map((p) => oval(p as Vec, 0.09, 0.075, 12)),
      NUCLEUS,
      { key: "nuclei" },
    ),
  );
  // What it eats: long chains, too big to go through the wall. Enzymes
  // go out to them and cut them, and the links come in.
  const chains: Vec[][] = [0, 1, 2, 3].map((i) => {
    const a = [1.05, 0.35, -0.5, -1.35][i]!;
    const o: Vec = [
      [-0.1, 0.62, 0.55, -0.75][i]!,
      [0.8, 0.28, -0.55, -0.95][i]!,
    ];
    return Array.from({ length: 6 }, (_, j): Vec => [
      o[0] + j * 0.19 * libm.cos(a * 0.35) + 0.02 * (j % 2),
      o[1] + j * 0.19 * libm.sin(a * 0.35) + 0.05 * (j % 2),
    ]);
  });
  const cut = smoothstep(clamp((t - 0.3) / 0.15));
  const come = smoothstep(clamp((t - 0.45) / 0.35));
  const again = smoothstep(clamp((t - 0.84) / 0.16));
  const tip: Vec = axis.at(-1)!;
  const whole: Vec[][] = [];
  const links: Vec[][] = [];
  const bonds: Vec[][] = [];
  const sugars: Vec[][] = [];
  const enzymes: Vec[][] = [];
  chains.forEach((c) => {
    c.forEach((p, j) => {
      if (come === 0 || again > 0) {
        const s = come === 0 ? 1 : again;
        whole.push(oval(p, 0.085 * s, 0.085 * s, 6));
        if (j > 0 && cut < 1 && s === 1) {
          const q = c[j - 1]!;
          const m = 1 - cut;
          bonds.push([
            [lerp(p[0], q[0], (1 - m) / 2), lerp(p[1], q[1], (1 - m) / 2)],
            [lerp(q[0], p[0], (1 - m) / 2), lerp(q[1], p[1], (1 - m) / 2)],
          ]);
        }
      }
      if (come > 0 && again === 0) {
        // To the nearest of the tip's wall, then on inside it.
        const near = axis.reduce((best, a) =>
          Math.hypot(a[0] - p[0], a[1] - p[1]) <
          Math.hypot(best[0] - p[0], best[1] - p[1])
            ? a
            : best,
        );
        const u = clamp(come * 1.25 - 0.04 * j);
        const at: Vec = [lerp(p[0], near[0], u), lerp(p[1], near[1], u)];
        const r = 0.075 * (u > 0.97 ? 0.6 : 1);
        (u > 0.8 ? sugars : links).push(oval(at, r, r, 6));
      }
    });
    if (t > 0 && t < 0.62) {
      for (let j = 0; j < 3; j++) {
        const u = smoothstep(clamp((t - 0.02 * j) / 0.28));
        const to = c[1 + j * 2]!;
        const at: Vec = [
          lerp(tip[0] - 0.12 * j, to[0], u),
          lerp(tip[1], to[1] + 0.13, u),
        ];
        const gone = 1 - smoothstep(clamp((t - 0.5) / 0.12));
        enzymes.push(
          [0.6, 1.4, 2.2, 3.1, 4, 4.9, 5.7, 6.28].map((a, n): Vec =>
            n === 7
              ? at
              : [
                  at[0] + 0.085 * gone * libm.cos(a),
                  at[1] + 0.085 * gone * libm.sin(a),
                ],
          ),
        );
      }
    }
  });
  els.push(
    ...(whole.length > 0
      ? [
          group({ key: "food" }, [
            strokedAll(bonds, FOOD_LINK, 0.045),
            filledAll(whole, FOOD_BEAD),
          ]),
        ]
      : []),
    ...(links.length + sugars.length > 0
      ? [filledAll([...links, ...sugars], SUGAR, { key: "sugars" })]
      : []),
    ...(enzymes.length > 0
      ? [filledAll(enzymes, ENZYME, { key: "enzymes" })]
      : []),
  );
  return {
    els,
    pts: frame,
    anchors: {
      wall: [-0.75, -0.2],
      tip,
    },
  };
}

const FOOD_BEAD = mix(FOOD, "#f0e2c4", 0.62);
const FOOD_LINK = mix(FOOD, "#f0e2c4", 0.35);

// ----- A root sheathed by the fungus ---------------------------------------------------

export function drawMycorrhiza(b: FungusBuild): FungusDrawing {
  const els: Element[] = [ground(EARTH)];
  const thread = tonesOf(b.colors.mycelium);
  const t = phaseOf(b.state.exchange);
  // The root comes in from the left, its tip to the right.
  const half = 0.92;
  const end = 1.25;
  const shape = (d: number): Vec[] => {
    const h = half + d;
    const out: Vec[] = [[-X, h]];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI / 2 - (i / 16) * Math.PI;
      out.push([end - half + h * 1.15 * libm.cos(a), h * libm.sin(a)]);
    }
    out.push([-X, -h]);
    return out;
  };
  // Hyphae out into the soil from the sheath.
  const out: Vec[][] = [];
  const ends: { line: Vec[] }[] = [];
  for (let i = 0; i < 11; i++) {
    const up = i % 2 === 0 ? 1 : -1;
    const x = lerp(-1.9, 1.5, i / 10);
    const from: Vec = [x, up * (half + 0.1) * (x > 0.9 ? 0.75 : 1)];
    const a = up * (1.2 - 0.5 * (x / X)) + (hashed(i, 2) - 0.5) * 0.5;
    const line = through(
      [0, 1, 2, 3].map((j): Vec => [
        from[0] + j * 0.33 * libm.cos(a) + 0.07 * libm.sin(j * 2 + i),
        from[1] + j * 0.33 * libm.sin(a) + 0.05 * libm.cos(j * 2 + i),
      ]),
      5,
    );
    out.push(line);
    ends.push({ line });
    const m = line[Math.floor(line.length * 0.55)]!;
    out.push(
      through(
        [m, [m[0] + 0.2, m[1] + up * 0.12], [m[0] + 0.36, m[1] + up * 0.32]],
        5,
      ),
    );
  }
  els.push(strokedAll(out, thread.base, 0.05, { key: "hyphae" }));
  els.push(
    group({ key: "mantle" }, [
      cornered([shape(0.17)], toned(thread.base, -0.05)),
      strokedAll(
        [0.035, 0.085, 0.135].map((d) => shape(d).slice(1, -1)),
        toned(thread.base, -0.17),
        0.02,
      ),
    ]),
  );
  // The root's cells: an outer row and two of cortex, the vessels within.
  const cells: Vec[][] = [];
  const net: Vec[][] = [];
  const rows = [0.74, 0.46];
  for (const up of [1, -1]) {
    rows.forEach((r, ri) => {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const x0 = -X - 0.1 + i * 0.4 + ri * 0.15;
        const x1 = x0 + 0.34;
        if (x1 > end - 0.3 - ri * 0.06) {
          continue;
        }
        const shrink = ri === 0 && x1 > end - 0.55 ? 0.1 : 0;
        cells.push(
          through(
            [
              [x0, up * (r - 0.11)],
              [x1, up * (r - 0.11)],
              [x1, up * (r + 0.11 - shrink)],
              [x0, up * (r + 0.11 - shrink)],
            ],
            4,
            true,
          ),
        );
        // Between the cells of the two outer rows, never into them.
        net.push([
          [x1 + 0.03, up * (half + 0.02 - shrink * 2)],
          [x1 + 0.03, up * (r - 0.14)],
        ]);
        net.push([
          [x0 - 0.03, up * (r - 0.14)],
          [x1 + 0.03, up * (r - 0.14)],
        ]);
      }
    });
  }
  const stele: Vec[] = [
    [-X, 0.2],
    [0.35, 0.18],
    [0.72, 0],
    [0.35, -0.18],
    [-X, -0.2],
  ];
  els.push(
    group({ key: "root" }, [
      cornered([shape(0)], toned(ROOT, -0.12)),
      filledAll(cells, mix(ROOT, "#fff6e0", 0.45), { key: "cortex" }),
      filled(through(stele, 5, false), mix(ROOT, "#b4546a", 0.35), {
        key: "stele",
      }),
    ]),
    // A shape and not strokes, so that Callouts sees it over the cortex.
    path(
      net.flatMap(([p, q]) => capsule(p!, q!, 0.03, 0.03, 6)),
      { key: "hartigNet", fill: toned(thread.base, 0.02), stroke: null },
    ),
  );
  // Sugar from the root's vessels out to the fungus; water and minerals
  // from the soil in along the hyphae to the vessels.
  if (b.state.exchange !== undefined && t > 0) {
    const sugar: Vec[][] = [];
    const salts: Vec[][] = [];
    const ease = (v: number): number => smoothstep(clamp(v));
    const size = (u: number): number => 0.07 * Math.min(1, u * 8, (1 - u) * 8);
    for (let i = 0; i < 8; i++) {
      const up = i % 2 === 0 ? 1 : -1;
      const x = -1.75 + Math.floor(i / 2) * 0.8;
      const u = clamp(t * 1.25 - 0.06 * (i % 4));
      const gap = x + 0.36;
      const s = size(u);
      if (s > 0) {
        sugar.push(
          oval(
            [
              lerp(x, gap, ease(u * 3)),
              up * lerp(0.1, half + 0.08, ease((u - 0.2) * 1.3)),
            ],
            s,
            s,
            6,
          ),
        );
      }
    }
    for (const [i, { line }] of ends.entries()) {
      const u = clamp(t * 1.2 - 0.05 * (i % 4));
      const s = size(u);
      if (s <= 0) {
        continue;
      }
      const back = [...line].reverse();
      const on = u < 0.6;
      const p =
        back[
          Math.min(back.length - 1, Math.floor((u / 0.6) * (back.length - 1)))
        ]!;
      const root: Vec = line[0]!;
      const at: Vec = on
        ? p
        : [
            lerp(root[0], Math.min(root[0], 0.2), ease((u - 0.6) / 0.4)),
            root[1] * (1 - ease((u - 0.6) / 0.4) * 0.95),
          ];
      salts.push(oval(at, s, s, 10));
    }
    els.push(
      ...(sugar.length > 0 ? [filledAll(sugar, SUGAR, { key: "sugars" })] : []),
      ...(salts.length > 0
        ? [filledAll(salts, MINERAL, { key: "minerals" })]
        : []),
    );
  }
  return {
    els,
    pts: frame,
    anchors: {
      root: [-0.2, 0],
      mantle: [-0.6, half + 0.1],
      hartigNet: [net[8]![0]![0], 0.68],
      hyphae: out[4]![Math.floor(out[4]!.length * 0.7)]!,
    },
  };
}

// ----- A lichen cut across --------------------------------------------------------------

export function drawThallus(b: FungusBuild): FungusDrawing {
  const skin = tonesOf(b.colors.cap);
  const thread = tonesOf(b.colors.mycelium);
  const green = tonesOf(b.colors.algae);
  const t = phaseOf(b.state.exchange);
  const top = 0.55;
  const els: Element[] = [];
  const rock: Vec[] = [
    [-X, -Y],
    [X, -Y],
    ...through(
      [
        [X, -1.32],
        [1.2, -1.2],
        [0, -1.34],
        [-1.2, -1.22],
        [-X, -1.3],
      ],
      4,
    ),
  ];
  els.push(cornered([rock], "#8b8b87", { key: "rock" }));
  // The cup, at the right, rising from the top.
  const cx = 1.15;
  const rise = (x: number): number =>
    0.5 *
    smoothstep(clamp((x - 0.2) / 0.35)) *
    smoothstep(clamp((2.1 - x) / 0.35));
  const dip = (x: number): number =>
    0.2 * Math.max(0, 1 - libm.pow((x - cx) / 0.62, 2));
  const topAt = (x: number): number => top + rise(x) - dip(x);
  const xs = Array.from({ length: 49 }, (_, i) => lerp(-X, X, i / 48));
  const strip = (
    hi: (x: number) => number,
    lo: (x: number) => number,
  ): Vec[] => [
    ...xs.map((x): Vec => [x, hi(x)]),
    ...[...xs].reverse().map((x): Vec => [x, lo(x)]),
  ];
  const low = -0.82;
  // The fungus's threads: a loose web in the middle.
  const web: Vec[][] = [];
  for (let i = 0; i < 30; i++) {
    const x = lerp(-X, X, hashed(i, 1));
    const y = lerp(low + 0.2, 0.02, hashed(i, 2));
    const a = hashed(i, 3) * 3;
    web.push(
      through(
        [-1.5, -0.5, 0.5, 1.5].map((j): Vec => [
          clamp(x + j * 0.3 * libm.cos(a), -X, X),
          clamp(
            y + j * 0.22 * libm.sin(a) + 0.05 * libm.sin(j * 3 + i),
            low + 0.1,
            top - 0.42,
          ),
        ]),
        4,
      ),
    );
  }
  const rhizines = [-1.9, -0.75, 0.5, 1.7].map((x) =>
    band(
      [
        [x, low - 0.05],
        [x + 0.04, -1.08],
        [x - 0.03, -1.36],
      ],
      0.14,
      0.2,
    ),
  );
  const packed = (
    y: (x: number) => number,
    rows: number,
    from = -X,
    to = X,
    skip: (x: number) => boolean = () => false,
  ): Vec[][] => {
    const out: Vec[][] = [];
    const n = Math.round((to - from) / 0.165);
    for (let r = 0; r < rows; r++) {
      for (let i = 0; i <= n; i++) {
        const x = lerp(from, to, i / n) + (r % 2) * 0.08;
        if (!skip(x) && x < X && x > -X) {
          out.push(oval([x, y(x) - 0.08 - r * 0.145], 0.066, 0.056, 8));
        }
      }
    }
    return out;
  };
  const inCup = (x: number): boolean => Math.abs(x - cx) < 0.62;
  const algae: Vec[][] = [];
  const wraps: Vec[][] = [];
  const spots: Vec[] = [];
  for (let i = 0; i < 22; i++) {
    for (let r = 0; r < 2; r++) {
      const x = lerp(-X + 0.12, X - 0.12, (i + r * 0.5) / 21.5);
      const y = topAt(x) - (inCup(x) ? 0.72 : 0.47) - r * 0.2;
      if (r === 1 && i % 3 === 0) {
        continue;
      }
      const c: Vec = [x, y + 0.04 * (hashed(i, r) - 0.5)];
      spots.push(c);
      algae.push(oval(c, 0.092, 0.092, 12));
      const a = hashed(i, 7 + r) * 6;
      wraps.push(
        Array.from({ length: 6 }, (_, j): Vec => [
          c[0] + 0.11 * libm.cos(a + j * 0.75),
          c[1] + 0.11 * libm.sin(a + j * 0.75),
        ]),
      );
    }
  }
  els.push(
    group({ key: "thallus" }, [
      group({ key: "fungus" }, [
        filledAll(rhizines, toned(thread.base, -0.14), { key: "rhizines" }),
        cornered(
          [strip(topAt, () => low - 0.06)],
          mix(thread.base, "#8b7f68", 0.28),
        ),
        strokedAll(web, thread.lit, 0.045, { key: "medulla" }),
        strokedAll(wraps, thread.lit, 0.035),
        group({ key: "upperCortex" }, [
          cornered([strip(topAt, (x) => topAt(x) - 0.3)], skin.base),
          filledAll(packed(topAt, 2, -X, X, inCup), toned(skin.base, 0.07)),
        ]),
        group({ key: "lowerCortex" }, [
          cornered(
            [
              strip(
                () => low + 0.18,
                () => low - 0.06,
              ),
            ],
            toned(thread.base, -0.1),
          ),
          filledAll(
            packed(() => low + 0.2, 1),
            toned(thread.base, -0.02),
          ),
        ]),
      ]),
      filledAll(algae, green.base, { key: "algae" }),
    ]),
  );
  // In the cup, sacs of eight spores among sterile threads.
  const sacs: Vec[][] = [];
  const spores: Vec[][] = [];
  const cup = tonesOf(b.colors.cups);
  const between: Vec[][] = [];
  for (let i = 0; i < 9; i++) {
    const x = cx + (i - 4) * 0.135;
    const y = topAt(x);
    if (i % 2 === 0) {
      between.push([
        [x, y - 0.5],
        [x, y - 0.02],
      ]);
      continue;
    }
    sacs.push(
      through(
        [
          [x, y - 0.56],
          [x + 0.075, y - 0.3],
          [x + 0.06, y - 0.03],
          [x - 0.06, y - 0.03],
          [x - 0.075, y - 0.3],
        ],
        4,
        true,
      ),
    );
    for (let j = 0; j < 8; j++) {
      spores.push(
        oval(
          [x + (j % 2 ? 0.026 : -0.026), y - 0.08 - j * 0.05],
          0.027,
          0.021,
          8,
        ),
      );
    }
  }
  els.push(
    group({ key: "apothecia" }, [
      cornered(
        [
          [
            ...xs.filter(inCup).map((x): Vec => [x, topAt(x)]),
            ...xs
              .filter(inCup)
              .reverse()
              .map((x): Vec => [x, topAt(x) - 0.58]),
          ],
        ],
        cup.base,
      ),
      strokedAll(between, cup.shade, 0.04),
      filledAll(sacs, mix(cup.base, "#fff3d6", 0.7), { key: "asci" }),
      filledAll(spores, "#7a5a34", { key: "spores" }),
    ]),
  );
  if (b.state.exchange !== undefined && t > 0) {
    const s = 0.06 * Math.min(1, t * 8, (1 - t) * 8);
    if (s > 0) {
      els.push(
        filledAll(
          spots
            .filter((_, i) => i % 3 === 0)
            .map(([x, y], i) =>
              oval(
                [
                  x + 0.12 * libm.sin(i * 2) * t,
                  lerp(y - 0.06, low + 0.35 + 0.2 * hashed(i, 4), t),
                ],
                s,
                s,
                6,
              ),
            ),
          SUGAR,
          { key: "sugars" },
        ),
      );
    }
  }
  return {
    els,
    pts: frame,
    anchors: {
      algae: spots[11]!,
      upperCortex: [-1.5, top - 0.12],
      lowerCortex: [-1.35, low + 0.06],
      rhizines: [-0.75, -1.1],
      apothecia: [cx, topAt(cx) - 0.05],
    },
  };
}

// ----- A spore germinating ----------------------------------------------------------------

/**
 * Spores on what they landed on, `g` from 0, landed, to 2, threads
 * branching through it. A mushroom's fungus needs two spores of
 * different kinds, whose threads meet and join; a mold's spore grows
 * alone; a lichen's must meet its alga.
 */
export function drawSpores(b: FungusBuild, g: number): FungusDrawing {
  const back =
    b.form === "lichen"
      ? "#77776f"
      : b.form === "mold"
        ? "#b98d52"
        : b.form === "bracket"
          ? "#6b4d31"
          : EARTH;
  const thread = tonesOf(b.colors.mycelium);
  const ratio = clamp(b.spore.width / b.spore.length, 0.35, 1);
  const pair = b.septa && b.form !== "lichen";
  const homes: { c: Vec; a: number }[] = pair
    ? [
        { c: [-1.15, 0.55], a: -0.45 },
        { c: [1.15, 0.45], a: Math.PI + 0.45 },
      ]
    : [{ c: [b.form === "lichen" ? -1.1 : 0, 0.5], a: -0.5 }];
  const lines: Vec[][] = [];
  const grown = (from: Vec, a: number, len: number, t: number, s: number) => {
    if (t <= 0) {
      return;
    }
    const pts: Vec[] = [from];
    const n = 8;
    for (let i = 1; i <= n; i++) {
      const p = pts.at(-1)!;
      const h = a + 0.28 * libm.sin(i * 1.1 + s);
      pts.push([
        p[0] + (len / n) * libm.cos(h),
        p[1] + (len / n) * libm.sin(h),
      ]);
    }
    const line = through(pts, 3);
    const upto = Math.max(2, Math.round(line.length * Math.min(1, t)));
    lines.push(line.slice(0, upto));
    if (t > 0.5 && len > 0.5) {
      for (const [k, f] of [0.35, 0.6, 0.85].entries()) {
        grown(
          line[Math.floor(f * (line.length - 1))]!,
          a + (k % 2 === 0 ? -0.85 : 0.75),
          len * 0.55,
          (t - 0.5) * 2 - k * 0.2,
          s + k + 1,
        );
      }
    }
  };
  for (const [i, h] of homes.entries()) {
    grown(
      [h.c[0] + 0.2 * libm.cos(h.a), h.c[1] + 0.2 * libm.sin(h.a)],
      h.a,
      pair ? 1.35 : 1.9,
      g,
      i * 2,
    );
    if (!pair && b.form !== "lichen") {
      grown([h.c[0] - 0.2, h.c[1] - 0.1], Math.PI + 0.7, 1.5, g - 0.45, 5);
    }
  }
  const els: Element[] = [ground(back)];
  if (b.form === "lichen") {
    const green = tonesOf(b.colors.algae);
    els.push(
      filledAll(
        (
          [
            [-0.1, 0],
            [0.25, 0.3],
            [0.35, -0.2],
            [0.75, 0.05],
            [0.05, -0.45],
            [0.65, -0.5],
            [1.1, -0.25],
          ] as Vec[]
        ).map((p) => oval(p, 0.19, 0.19, 16)),
        green.base,
        { key: "algae" },
      ),
    );
  }
  if (lines.length > 0) {
    els.push(strokedAll(lines, thread.base, 0.1, { key: "hyphae" }));
  }
  const coat = tonesOf(shows(b.colors.spore));
  els.push(
    group(
      { key: "spores" },
      homes.map(({ c, a }) =>
        group({}, [
          filled(oval(c, 0.34, 0.34 * ratio, 24, a), coat.base),
          filled(
            oval([c[0] - 0.05, c[1] + 0.05], 0.2, 0.2 * ratio, 18, a),
            coat.lit,
          ),
        ]),
      ),
    ),
  );
  return {
    els,
    pts: frame,
    anchors: {
      spores: homes[0]!.c,
      ...(lines.length > 0
        ? { hyphae: lines[0]![Math.floor(lines[0]!.length * 0.6)]! }
        : {}),
      ...(b.form === "lichen" ? { algae: [0.35, -0.2] as Vec } : {}),
    },
  };
}
