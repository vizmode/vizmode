/**
 * A leech at its meal: what Annelid's `feed` draws round a feeding
 * leech, and its mouth up close (notebooks/assets.md, "How a leech
 * feeds"). Both suckers hold the skin; three jaws set like an upside
 * down Y cut through it under the front one; its saliva keeps the blood
 * from clotting; and the blood fills the crop, a long sac with pockets
 * down either side, until the leech is many times its weight.
 */

import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The host's skin and the blood, the same in both themes. */
const SKIN = {
  epidermis: "#e8b79b",
  dermis: "#f0cdb8",
  under: "#f3dfae",
  vessel: "#c03a3f",
  blood: "#a3161f",
  emptyCrop: "#8c5a4c",
  saliva: "#e9f3c8",
} as const;

/** How many times its weight a leech takes in: ten, over its own. */
export const FILLS = 10;

/**
 * How much wider and deeper a leech's body is, `feed` of the way through
 * its meal, at a share `u` along it: its volume grows by what it drinks
 * and its length is kept, so its section grows as much, and rounder.
 */
export function swelling(
  feed: number,
  u: number,
  depth: number,
): { readonly wide: number; readonly deep: number } {
  const along =
    smoothstep(clamp((u - 0.1) / 0.28)) *
    (1 - 0.85 * smoothstep(clamp((u - 0.72) / 0.25)));
  const area = 1 + FILLS * clamp(feed) * along;
  const round = lerp(depth, 0.86, smoothstep(clamp((area - 1) / FILLS)));
  const wide = Math.sqrt((area * depth) / round);
  return { wide, deep: (wide * round) / depth };
}

/** Where the front sucker holds, and how wide it is. */
export interface Bite {
  readonly at: number;
  readonly r: number;
}

/** How deep the skin is drawn, and how far past the leech. */
const DEEP = 0.62;
export const SKIN_BOX = { deep: DEEP, past: 0.35 };

/** The skin the leech stands on, cut to show the bite under the front sucker. */
export function drawHost(x0: number, x1: number, bite: Bite): Element {
  const layer = (key: string, top: number, low: number, fill: string) =>
    polygon(
      [
        [x0, top],
        [x1, top],
        [x1, low],
        [x0, low],
      ],
      { key, fill, stroke: null },
    );
  // Capillaries looping up under the surface, joined below.
  const loops: P.Path[] = [];
  const step = 0.3;
  const n = Math.max(3, Math.round((x1 - x0 - 0.2) / step));
  for (let i = 0; i < n; i++) {
    const x = lerp(x0 + 0.15, x1 - 0.15, (i + 0.5) / n);
    loops.push(
      P.smooth([
        [x - 0.05, -0.36],
        [x - 0.045, -0.2],
        [x, -0.15],
        [x + 0.045, -0.2],
        [x + 0.05, -0.36],
      ]),
    );
  }
  const { at, r } = bite;
  const saliva = Array.from({ length: 7 }, (_, i): Vec => {
    const t = (i + 0.5) / 7;
    return [at + 0.5 * r * libm.sin(i * 2.4) * (1 - 0.6 * t), -0.02 - 0.22 * t];
  });
  return group({ key: "host" }, [
    layer("fat", -0.36, -DEEP, SKIN.under),
    layer("dermis", -0.08, -0.4, SKIN.dermis),
    layer("epidermis", 0, -0.09, SKIN.epidermis),
    group({ key: "vessels" }, [
      path(loops.flat(), {
        key: "loops",
        color: SKIN.vessel,
        width: 0.022,
        cap: "round",
        fill: null,
      }),
      path(
        P.polyline([
          [x0, -0.37],
          [x1, -0.37],
        ]),
        {
          key: "trunk",
          color: SKIN.vessel,
          width: 0.04,
          cap: "butt",
          fill: null,
        },
      ),
    ]),
    group({ key: "wound" }, [
      polygon(
        [
          [at - 0.62 * r, 0],
          [at - 0.3 * r, -0.17],
          [at, -0.28],
          [at + 0.3 * r, -0.17],
          [at + 0.62 * r, 0],
        ],
        { key: "blood", fill: SKIN.blood, stroke: null },
      ),
    ]),
    group(
      { key: "saliva" },
      saliva.map((p, i) =>
        circle(0.016, {
          key: `d${i}`,
          at: p,
          fill: SKIN.saliva,
          stroke: null,
        }),
      ),
    ),
  ]);
}

/** One place along the crop on the page: its middle, the way across it, and its half depth. */
export interface CropStation {
  readonly at: Vec;
  readonly up: Vec;
  readonly half: number;
}

/**
 * The crop through the body: a sac with eleven pairs of pockets, filling
 * from the head end as the leech drinks.
 */
export function drawCrop(st: readonly CropStation[], feed: number): Element {
  const n = st.length - 1;
  const edge = (from: number, to: number, k: (u: number) => number): Vec[] => {
    const run = (side: 1 | -1): Vec[] => {
      const out: Vec[] = [];
      const steps = 132;
      for (let i = 0; i <= steps; i++) {
        const u = lerp(from, to, i / steps);
        const x = u * n;
        const j = Math.min(n - 1, Math.floor(x));
        const t = x - j;
        const [a, c] = [st[j]!, st[j + 1]!];
        const h = side * lerp(a.half, c.half, t) * k(u);
        const end = Math.sqrt(
          clamp(Math.min((u - from) / 0.03, (to - u) / 0.03)),
        );
        out.push([
          lerp(a.at[0], c.at[0], t) + lerp(a.up[0], c.up[0], t) * h * end,
          lerp(a.at[1], c.at[1], t) + lerp(a.up[1], c.up[1], t) * h * end,
        ]);
      }
      return out;
    };
    return [...run(1), ...run(-1).toReversed()];
  };
  // Eleven pockets down each side.
  const pockets = (u: number): number =>
    0.62 + 0.14 * Math.abs(libm.sin(Math.PI * 11 * u));
  const full = clamp(feed);
  const els: Element[] = [
    polygon(edge(0, 1, pockets), {
      key: "sac",
      fill: mix(SKIN.emptyCrop, SKIN.blood, 0.15),
      stroke: null,
    }),
  ];
  if (full > 0.01) {
    els.push(
      polygon(
        edge(
          0,
          Math.max(0.06, smoothstep(clamp(full / 0.75))),
          (u) => 0.86 * pockets(u),
        ),
        { key: "blood", fill: SKIN.blood, stroke: null },
      ),
    );
  }
  return group({ key: "crop" }, els);
}

// ----- The mouth up close ----------------------------------------------------

export const MOUTH_BOX = [-1.15, -1.15, 1.15, 1.15] as const;

/**
 * The front sucker from the skin's side: a cup round the mouth, and in it
 * three jaws, each a half disc edged with fine teeth, set at the arms of
 * an upside down Y, so the bite is one.
 */
export function drawMouth(belly: string, feed: number): Element[] {
  const ring = (r: number, key: string, fill: string): Element =>
    circle(r, { key, fill, stroke: null });
  const jaws = [90, 210, 330].map((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const [c, s] = [libm.cos(a), libm.sin(a)];
    const on = (along: number, across: number): Vec => [
      c * along - s * across,
      s * along + c * across,
    ];
    const half = (along: number): number => {
      const t = (along - 0.39) / 0.31;
      return 0.125 * Math.sqrt(clamp(1 - t * t));
    };
    const xs = Array.from({ length: 25 }, (_, k) => lerp(0.08, 0.7, k / 24));
    const teeth = Array.from({ length: 30 }, (_, k) => {
      const x = lerp(0.12, 0.66, k / 29);
      return P.polyline([on(x, -0.032), on(x, 0.032)]);
    });
    return group({ key: `jaw${i}` }, [
      polygon(
        [
          ...xs.map((x) => on(x, half(x))),
          ...xs.toReversed().map((x) => on(x, -half(x))),
        ],
        { key: "ridge", fill: "#f2e3cf", stroke: null },
      ),
      path(teeth.flat(), {
        key: "teeth",
        color: "#6f5a45",
        width: 0.0085,
        cap: "butt",
        fill: null,
      }),
    ]);
  });
  const well = smoothstep(clamp(feed * 4));
  return [
    group({ key: "anteriorSucker" }, [
      ring(1.08, "rim", mix(belly, "#1a140e", 0.35)),
      ring(0.95, "cup", mix(belly, "#e9c9a8", 0.3)),
    ]),
    group({ key: "mouth" }, [
      ring(0.8, "inside", "#8f3f43"),
      ...(well > 0.02 ? [ring(0.8 * well, "blood", SKIN.blood)] : []),
    ]),
    group({ key: "jaws" }, jaws),
  ];
}
