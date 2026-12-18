/**
 * Fruits a flower's own parts grow into (plant.ts), whole and cut down
 * the middle, from the flower (0) to the ripe fruit (3). A pome, an
 * apple's kind: the ovary, its five carpels the core, lies inside the
 * flower's cup (the hypanthium), and it is that cup that swells into
 * most of the flesh. An accessory fruit, a strawberry's kind: the dome
 * the pistils stand on (the receptacle) swells, and each pistil ripens
 * on its outside into an achene, a dry fruit with one seed in it. And a
 * berry cut across: the ovary itself grown fleshy, its seeds in its
 * chambers, a tomato's kind.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type * as P from "./path.ts";
import {
  bladeOutline,
  DEG,
  hashed,
  hueMix,
  lined,
  lookAt,
  oval,
  pageOf,
  TAU,
  through,
} from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { drawOvule, drawPollen, inLens, LENS } from "./plant-pollen.ts";
import { drawRosy } from "./plant-rosy.ts";
import { drawRoundBerry } from "./plant-rotate.ts";
import type { PlantBuild } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { norm3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** The largest measure of a close view, in units. */
const SIZE = 4;

/** A fruit cut down the middle stands in a square this far each way from its middle, at every stage. */
const ROOM = 2.15;

const square: Vec[] = [
  [-ROOM, -ROOM],
  [ROOM, -ROOM],
  [ROOM, ROOM],
  [-ROOM, ROOM],
];

/** Half an outline, from the axis at the stalk to the axis at the far end, mirrored into a whole. */
function whole(half: readonly Vec[], per = 5): Vec[] {
  const other = half
    .slice(1, -1)
    .map(([x, y]): Vec => [-x, y])
    .reverse();
  return through([...half, ...other], per, true);
}

const between = (a: readonly Vec[], b: readonly Vec[], t: number): Vec[] =>
  a.map(([x, y], i): Vec => [lerp(x, b[i]![0], t), lerp(y, b[i]![1], t)]);

/** A strawberry's color as it ripens: green, then white, then red over the white. */
const blushed = (green: string, ripe: string, t: number): string =>
  t < 0.4
    ? mix(green, "#f4ead6", t / 0.4)
    : mix("#f4ead6", ripe, (t - 0.4) / 0.6);

/** A round-tipped strap or petal from `o`, pointing `a`, `L` long and `W` wide. */
function petalAt(o: Vec, a: number, L: number, W: number): Vec[] {
  const [c, s] = [libm.cos(a), libm.sin(a)];
  return through(
    [
      [0, 0],
      [L * 0.35, W * 0.36],
      [L * 0.75, W * 0.5],
      [L, W * 0.12],
      [L, -W * 0.12],
      [L * 0.75, -W * 0.5],
      [L * 0.35, -W * 0.36],
    ].map(([x, y]): Vec => [o[0] + x! * c - y! * s, o[1] + x! * s + y! * c]),
    4,
    true,
  );
}

/**
 * What both cuts share at a stage: units a centimeter, growing closer
 * on the small flower; how the fruit has turned from standing on its
 * stalk to hanging from it by its weight.
 */
function staged(
  g: number,
  flower: number,
  fruit: number,
): { k: number; hang: number; set: number; ripe: number } {
  const set = clamp((g - 0.6) / 2.1);
  return {
    k: lerp(SIZE / flower, SIZE / fruit, smoothstep(set)),
    hang: smoothstep(clamp((g - 1.05) / 0.9)),
    set: smoothstep(set),
    ripe: smoothstep(clamp((g - 2.2) / 0.75)),
  };
}

/** The flower's petals and stamens on a cut fruit: whole in flower, the petals down by 1, the stamens withered. */
function flowering(
  b: PlantBuild,
  g: number,
  k: number,
  rim: number,
  top: number,
): Element[] {
  const fl = b.flower;
  const out: Element[] = [];
  const fall = smoothstep(clamp((g - 0.25) / 0.65));
  if (fall < 1) {
    const petals: Element[] = [];
    const edged = (line: Vec[], fill: string): void => {
      petals.push(
        filled(line, fill),
        path(lined(line, true), {
          fill: null,
          stroke: toned(fill, -0.15),
          width: fl.length * k * 0.012,
          join: "round",
        }),
      );
    };
    for (const s of [-1, 1]) {
      // One seen from inside beyond the cut, one cut either side.
      edged(
        petalAt(
          [s * rim * 0.5 * k, (top - fall * 1.2) * k],
          (90 - s * lerp(28, 60, fall)) * DEG,
          fl.length * 0.92 * k,
          fl.width * 0.86 * k,
        ),
        toned(fl.inner, -0.02),
      );
      edged(
        petalAt(
          [s * rim * k, (top - fall * 2) * k],
          (90 - s * lerp(62, 108, fall)) * DEG,
          fl.length * k,
          fl.width * 0.42 * k,
        ),
        fl.color,
      );
    }
    out.push(
      group(
        { key: "petals", ...(fall > 0 ? { opacity: 1 - fall } : {}) },
        petals,
      ),
    );
  }
  const wither = smoothstep(clamp((g - 0.6) / 0.9));
  if (wither < 1) {
    const stamens: Element[] = [];
    const len = (fl.filament + fl.anther) * lerp(1, 0.45, wither);
    for (const s of [-1, 1]) {
      for (const [i, lean] of [12, 25, 39].entries()) {
        const a = (90 - s * lean) * DEG;
        const o: Vec = [s * rim * lerp(0.62, 0.98, i / 2) * k, top * k];
        const tip: Vec = [
          o[0] + libm.cos(a) * len * k,
          o[1] + libm.sin(a) * len * k,
        ];
        stamens.push(
          stroked([o, tip], mix("#f2efd9", "#8a6a3a", wither), 0.03 * k),
          filled(
            oval(
              tip,
              fl.anther * 0.36 * k,
              fl.anther * 0.56 * k,
              9,
              a - 90 * DEG,
            ),
            mix(fl.antherColor, "#7a5a30", wither),
          ),
        );
      }
    }
    out.push(
      group(
        {
          key: "stamens",
          ...(wither > 0.6 ? { opacity: (1 - wither) / 0.4 } : {}),
        },
        stamens,
      ),
    );
  }
  return out;
}

/** The calyx's lobes at the end away from the stalk (`below` false) or at it: spread in flower, dry and curled on a pome. */
function sepalsAt(
  b: PlantBuild,
  k: number,
  at: readonly Vec[],
  angles: readonly number[],
  L: number,
  color: string,
): Element {
  return group(
    { key: "calyx" },
    at.map((o, i) =>
      filled(
        petalAt([o[0] * k, o[1] * k], angles[i]! * DEG, L * k, L * 0.42 * k),
        i % 2 === 0 ? tonesOf(color).base : tonesOf(color).shade,
      ),
    ),
  );
}

/** Half a pome's cut outline in its own measures: across from 0 to 1, up from its stalk (0) to its eye (1). */
const CUP_IN_FLOWER: readonly Vec[] = [
  [0, 0],
  [0.22, 0.01],
  [0.52, 0.1],
  [0.8, 0.28],
  [0.95, 0.5],
  [1, 0.72],
  [1.02, 0.9],
  [0.94, 1],
  [0.62, 0.95],
  [0, 0.9],
];
const CUP_RIPE: readonly Vec[] = [
  [0, 0.15],
  [0.16, 0.04],
  [0.46, 0],
  [0.82, 0.14],
  [1, 0.42],
  [0.95, 0.7],
  [0.72, 0.92],
  [0.4, 1],
  [0.17, 0.95],
  [0, 0.86],
];

/**
 * A pome cut down its middle at `grow`, 0 the open flower to 3 the ripe
 * fruit: the flower's cup round the ovary all along, so the same two
 * tissues can be followed from one to the other. `pollen`, where it is
 * given, is followed from its stigmas to an ovule (plant-pollen.ts), the
 * flower drawn larger and one ovule beside it in a lens.
 */
export function drawPomeCut(
  b: PlantBuild,
  grow: number,
  pollen?: number,
): Whole {
  const g = clamp(grow, 0, 3);
  const fr = b.fruit;
  const fl = b.flower;
  const followed = pollen !== undefined;
  const { k, hang, set, ripe } = staged(
    g,
    fl.length * (followed ? 1.5 : 2.5),
    fr.length * 1.5,
  );
  // The cup of the open flower, 7 mm tall and 5 across (judged).
  const H = lerp(0.8, fr.length, libm.pow(set, 1.2));
  const R = lerp(0.3, fr.width / 2, libm.pow(set, 1.2));
  const t = smoothstep(clamp((g - 0.8) / 1.5));
  const half = between(CUP_IN_FLOWER, CUP_RIPE, t);
  const outline = whole(half).map(([x, y]): Vec => [x * R * k, y * H * k]);
  const skin = hueMix(toned(fr.unripe, 0.02), fr.color, ripe);
  const els: Element[] = [];
  const stalkL = lerp(followed ? 0.75 : 1.1, Math.max(fr.stalk, 1), set);
  const y0 = half[0]![1] * H;
  els.push(
    stroked(
      [
        [0, (y0 + 0.02 * H) * k],
        [0.03 * stalkL * k, (y0 - stalkL * 0.6) * k],
        [0.1 * stalkL * k, (y0 - stalkL) * k],
      ],
      mix(tonesOf(b.leaf.color).base, "#6e5238", set),
      lerp(0.14, 0.3, set) * k,
      { key: "stalk" },
    ),
  );
  els.push(...flowering(b, g, k, R * 0.95, H * 0.96));
  // The calyx stays on as the cup swells, dry in the fruit's eye.
  const eye = half[9]![1] * H;
  const rim = lerp(R * 1.0, R * 0.16, t);
  const L = lerp(0.62, 0.55, t);
  const calyx = sepalsAt(
    b,
    k,
    [
      [-rim, lerp(H * 0.97, eye, t)],
      [rim, lerp(H * 0.97, eye, t)],
      // Two more behind, hidden by the petals until they fall.
      ...(g > 1.05
        ? ([
            [-rim * 0.3, eye],
            [rim * 0.3, eye],
          ] as const)
        : []),
    ],
    [lerp(196, 128, t), lerp(-16, 52, t), 108, 72],
    L,
    mix(fl.sepalColor, "#6b5636", ripe * 0.7),
  );
  els.push(calyx);
  const flesh = mix("#cfdc9c", fr.inner, smoothstep(clamp(g / 2.4)));
  els.push(
    filled(outline, tonesOf(skin).base, { key: "skin" }),
    filled(
      whole(half).map(([x, y]): Vec => [
        x * (R - lerp(0.035, 0.11, set)) * k,
        lerp(0.5, y, 1 - lerp(0.09, 0.035, set)) * H * k,
      ]),
      flesh,
      { key: "hypanthium" },
    ),
  );
  // The ovary: a third of the cup's width ripe, most of it in flower.
  const oR = R * lerp(0.7, 0.4, t);
  const oH = H * lerp(0.62, 0.5, t);
  const mid = H * lerp(0.46, 0.5, t);
  const core = whole([
    [0, -0.5],
    [0.5, -0.44],
    [0.92, -0.14],
    [0.98, 0.14],
    [0.6, 0.4],
    [0, 0.52],
  ]).map(([x, y]): Vec => [x * oR * k, (mid + y * oH) * k]);
  const coreColor = mix("#9fc070", mix(fr.inner, "#b9c76a", 0.42), t);
  els.push(
    filled(core, coreColor, { key: "core" }),
    // The line the bundles mark between the two tissues.
    path(lined(core, true), {
      fill: null,
      stroke: toned(coreColor, -0.12),
      width: Math.max(0.016, 0.05 * k * lerp(0.5, 1, t)),
      // Drawn smaller beside its lens, it needs wider gaps to read.
      dash: followed ? [0.1, 0.08] : [0.06, 0.05],
    }),
  );
  // Two of its carpels either side of the axis, a seed in each.
  const rooms: Element[] = [];
  const seeds: Element[] = [];
  const sd = b.seed;
  const seedL = lerp(oH * 0.34, Math.min(sd.length, oH * 0.5), set);
  const seedW = lerp(oR * 0.3, Math.min(sd.width, oR * 0.42), set);
  const seedColor = mix("#f3f1dc", sd.color, smoothstep(clamp((g - 1.8) / 1)));
  for (const s of [-1, 1]) {
    const room = through(
      (
        [
          [0.1, -0.3],
          [0.4, -0.3],
          [0.72, -0.02],
          [0.42, 0.26],
          [0.12, 0.34],
        ] as const
      ).map(([x, y]): Vec => [s * x * oR * k, (mid + y * oH) * k]),
      5,
      true,
    );
    rooms.push(filled(room, mix("#dfe8b4", "#f1e6b8", t)));
    const c: Vec = [s * oR * 0.36 * k, (mid - oH * 0.04) * k];
    // A pip hangs point down toward the stalk.
    const pip = through(
      (
        [
          [0, -0.5],
          [0.36, -0.12],
          [0.48, 0.2],
          [0.22, 0.48],
          [-0.22, 0.48],
          [-0.48, 0.2],
          [-0.36, -0.12],
        ] as const
      ).map(([x, y]): Vec => [
        c[0] + (x * seedW + s * y * -0.06) * k,
        c[1] + y * seedL * k,
      ]),
      4,
      true,
    );
    seeds.push(
      filled(pip, tonesOf(seedColor).base),
      // Where a tube is followed to it, an ovule has an edge to reach.
      ...(followed
        ? [
            path(lined(pip, true), {
              fill: null,
              stroke: toned(seedColor, -0.3),
              width: 0.02,
            }),
          ]
        : []),
      filled(
        oval(
          [c[0] - seedW * 0.13 * k, c[1] + seedL * 0.1 * k],
          seedW * 0.09 * k,
          seedL * 0.22 * k,
          8,
        ),
        tonesOf(seedColor).lit,
        { opacity: 0.8 },
      ),
    );
  }
  els.push(
    group({ key: "carpels" }, rooms),
    group({ key: g < 1 ? "ovules" : "seeds" }, seeds),
  );
  // Its styles, five joined at their foot, up through the cup's mouth.
  const gone = smoothstep(clamp((g - 1) / 0.7));
  const up = (H * 0.99 + fl.style * lerp(1, 0.5, clamp(g - 0.6))) * k;
  if (gone < 1) {
    const foot: Vec = [0, (mid + oH * 0.46) * k];
    const styles = [-2, -1, 0, 1, 2].flatMap((j) => {
      const tip: Vec = [j * (followed ? 0.13 : 0.07) * k, up];
      return [
        stroked(
          through([foot, [j * 0.015 * k, lerp(foot[1], up, 0.5)], tip], 5),
          fl.pistilColor,
          0.045 * k,
        ),
        filled(oval(tip, 0.05 * k, 0.04 * k, 8), fl.stigmaColor),
      ];
    });
    els.push(
      group(
        { key: "style", ...(gone > 0 ? { opacity: 1 - gone } : {}) },
        styles,
      ),
    );
    if (followed) {
      els.push(
        group(
          gone > 0 ? { opacity: 1 - gone } : {},
          drawPollen(b, pollen, {
            k,
            foot,
            stigmas: [-2, -1, 0, 1, 2].map((j): Vec => [j * 0.13 * k, up]),
            ovules: [-1, 1].map((s) => ({
              under: [s * oR * 0.2 * k, (mid - oH * 0.04 - seedL * 0.68) * k],
              mouth: [s * oR * 0.36 * k, (mid - oH * 0.04 - seedL * 0.4) * k],
            })),
          }),
        ),
      );
    }
  }
  const at = framed(els, k, H, stalkL, hang, {
    hypanthium: [R * lerp(0.86, 0.72, t), mid],
    core: [0, mid + oH * lerp(0.3, 0.42, t)],
    seeds: [oR * 0.36, mid],
    skin: [R * 0.97, H * 0.44],
    stalk: [0.05, y0 - stalkL * 0.6],
    calyx: [rim * 0.8, lerp(H * 1.02, eye + 0.15, t)],
    ...(g < 0.5 ? { petals: [fl.length * 0.75, H + fl.length * 0.5] } : {}),
    ...(followed
      ? {
          ovule: [oR * 0.36, mid - oH * 0.04],
          stigma: [0.26, up / k],
        }
      : {}),
  });
  if (!followed) {
    return at;
  }
  const lens = inLens(
    at.anchors["ovule"]!,
    Math.max(seedL * k * 0.85, 0.2),
    drawOvule(b, pollen, g),
    hang,
  );
  const { ovule: _, stigma, ...anchors } = at.anchors;
  return {
    els: [...at.els, group({ key: "ovuleClose" }, lens.els)],
    // Room for the lens, whatever stage it is at.
    pts: [
      [-2.95, -2.35],
      [LENS.at[0] + LENS.r, 2.35],
    ],
    anchors: {
      ...anchors,
      ...(gone < 1 ? { stigma: stigma! } : {}),
      ...lens.anchors,
    },
  };
}

/**
 * A cut fruit set in its square: turned from standing on its stalk to
 * hanging from it, about its middle, its anchors with it.
 */
function framed(
  els: Element[],
  k: number,
  H: number,
  stalk: number,
  hang: number,
  anchors: Record<string, Vec>,
): Whole {
  const a = hang * Math.PI;
  // The middle of what is drawn: the flower's stands higher, its petals above it.
  const cy = lerp(H * 0.5 + 0.55, (H - stalk) * 0.5, hang) * k;
  const [c, s] = [libm.cos(a), libm.sin(a)];
  const at = ([x, y]: Vec): Vec => {
    const [u, v] = [x * k, y * k - cy];
    return [u * c - v * s, u * s + v * c];
  };
  return {
    els: [
      group({ key: "section" }, [
        group({ rotate: hang * 180 }, [group({ at: [0, -cy] }, els)]),
      ]),
    ],
    pts: square,
    anchors: Object.fromEntries(
      Object.entries(anchors).map(([name, p]) => [name, at(p)]),
    ),
  };
}

/** Half a receptacle's cut outline: a low dome in flower, a cone-shaped fruit ripe, up from its stalk. */
const DOME_IN_FLOWER: readonly Vec[] = [
  [0, 0],
  [0.5, 0.02],
  [0.92, 0.12],
  [1, 0.34],
  [0.92, 0.6],
  [0.68, 0.82],
  [0.36, 0.96],
  [0, 1],
];
const DOME_RIPE: readonly Vec[] = [
  [0, 0.05],
  [0.4, 0],
  [0.84, 0.08],
  [1, 0.28],
  [0.86, 0.56],
  [0.56, 0.82],
  [0.26, 0.97],
  [0, 1],
];

/**
 * A strawberry's kind of fruit cut down its middle at `grow`, 0 the
 * open flower to 3 ripe: the receptacle, a dome under the pistils,
 * swells and reddens, its pistils carried apart on its skin and each
 * grown into an achene, a bundle from the core to every one.
 */
export function drawAccessoryCut(b: PlantBuild, grow: number): Whole {
  const g = clamp(grow, 0, 3);
  const fr = b.fruit;
  const fl = b.flower;
  const { k, hang, set, ripe } = staged(g, fl.length * 2.6, fr.length * 1.5);
  const H = lerp(fl.ovary, fr.length, libm.pow(set, 1.2));
  const R = lerp(fl.ovaryWidth / 2, fr.width / 2, libm.pow(set, 1.2));
  const t = smoothstep(clamp((g - 0.8) / 1.5));
  const half = between(DOME_IN_FLOWER, DOME_RIPE, t);
  const pages = (pts: readonly Vec[], s = 1, dy = 0): Vec[] =>
    pts.map(([x, y]): Vec => [x * R * s * k, (lerp(0.42, y, s) + dy) * H * k]);
  const full = whole(half);
  const green = "#e4e8b6";
  const skin = blushed(green, fr.color, ripe);
  const cortex = mix(green, mix(fr.color, "#ffffff", 0.16), ripe);
  const pith = mix("#eef0cd", fr.inner, ripe);
  const els: Element[] = [];
  const stalkL = lerp(1, Math.max(fr.stalk, 0.8), set);
  els.push(
    stroked(
      [
        [0, H * 0.06 * k],
        [0.05 * stalkL * k, -stalkL * 0.6 * k],
        [0.12 * stalkL * k, -stalkL * k],
      ],
      tonesOf(fl.sepalColor).base,
      lerp(0.12, 0.2, set) * k,
      { key: "stalk" },
    ),
    ...flowering(b, g, k, R * 1.08, H * 0.1),
    // The calyx, under the flower and over the fruit: the same place.
    sepalsAt(
      b,
      k,
      [
        [-R * 0.12, H * 0.06],
        [-R * 0.04, H * 0.05],
        [R * 0.04, H * 0.05],
        [R * 0.12, H * 0.06],
      ],
      [lerp(172, 160, t), lerp(196, 214, t), lerp(-16, -34, t), lerp(8, 20, t)],
      lerp(1.0, 1.35, set),
      fl.sepalColor,
    ),
    // Every bit of it the flower's receptacle.
    group({ key: "receptacle" }, [
      filled(pages(full), tonesOf(skin).base, { key: "skin" }),
      filled(pages(full, 0.94), cortex, { key: "cortex" }),
      filled(pages(full, 0.46), pith, { key: "pith" }),
    ]),
  );
  // The achenes along its cut edge, each on a bundle from the pith.
  const n = 9;
  const bundles: P.Subpath[] = [];
  const achenes: Element[] = [];
  const sd = b.seed;
  const size = lerp(0.5, 1, set);
  const aColor = mix("#c8cf7a", sd.color, ripe);
  let named: Vec = [0, 0];
  const edge = through(half, 12);
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const u = lerp(0.2, 0.985, (i + (s > 0 ? 0.1 : 0.45)) / n);
      const j = Math.round(u * (edge.length - 1));
      const [x, y] = edge[j]!;
      const p: Vec = [s * x * R, y * H];
      const before = edge[Math.max(0, j - 2)]!;
      const after = edge[Math.min(edge.length - 1, j + 2)]!;
      const d: Vec = [
        s * (after[0] - before[0]) * R,
        (after[1] - before[1]) * H,
      ];
      const len = Math.hypot(d[0], d[1]) || 1;
      // Out of the skin: square to its edge, away from the axis.
      const out: Vec = [(s * d[1]) / len, (-s * d[0]) / len];
      const a = libm.atan2(out[1], out[0]);
      const root: Vec = [
        s * x * R * 0.44,
        lerp(0.42, y, 0.46) * H - 0.02 * H * (y - 0.4),
      ];
      bundles.push(
        ...lined(
          through(
            [
              [root[0] * k, root[1] * k],
              [
                lerp(root[0], p[0], 0.55) * k,
                (lerp(root[1], p[1], 0.55) - 0.03 * H) * k,
              ],
              [(p[0] - out[0] * 0.05) * k, (p[1] - out[1] * 0.05) * k],
            ],
            5,
          ),
        ),
      );
      // Sunk a little into the ripe skin, standing on the flower's dome.
      const sunk = lerp(sd.length * 0.3 * size, -sd.length * 0.05, set);
      const c: Vec = [(p[0] + out[0] * sunk) * k, (p[1] + out[1] * sunk) * k];
      achenes.push(
        filled(
          oval(
            c,
            sd.length * 0.62 * size * k,
            sd.width * 0.6 * size * k,
            12,
            a,
          ),
          tonesOf(aColor).base,
        ),
      );
      // Its style, dry on the ripe fruit.
      const style = fl.style * lerp(1, 0.55, set);
      const tip: Vec = [c[0] + out[0] * style * k, c[1] + out[1] * style * k];
      achenes.push(
        stroked(
          [c, tip],
          mix(fl.stigmaColor, "#8a5a30", ripe),
          lerp(0.04, 0.03, set) * k,
        ),
      );
      if (s > 0 && i === 3) {
        named = [p[0] + out[0] * 0.05, p[1] + out[1] * 0.05];
      }
    }
  }
  els.push(
    path(bundles, {
      key: "bundles",
      fill: null,
      stroke: mix("#cdd59a", mix(fr.inner, "#ffffff", 0.4), ripe),
      width: lerp(0.03, 0.055, set) * k,
      cap: "round",
    }),
    group({ key: g < 1 ? "pistils" : "achenes" }, achenes),
  );
  return framed(els, k, H, stalkL, hang, {
    receptacle: [R * 0.1, H * 0.72],
    pith: [0, H * 0.4],
    cortex: [-R * 0.7, H * 0.36],
    [g < 1 ? "pistils" : "achenes"]: named,
    calyx: [-R * lerp(1.2, 0.9, t), -0.05],
    ...(g < 0.5 ? { petals: [fl.length * 0.8, H * 0.1 + 0.55] } : {}),
  });
}

/**
 * A berry cut across its middle: its wall (the pericarp), the chambers
 * (locules) its walls between divide, the seeds in their jelly on the
 * placenta round the middle.
 */
export function drawBerryCut(b: PlantBuild): Whole {
  const fr = b.fruit;
  const R = SIZE / 2;
  const n = Math.max(2, fr.locules);
  const t = tonesOf(fr.color);
  const wall = 0.15;
  const ring = (r: number, m = 60): Vec[] =>
    Array.from({ length: m }, (_, i) => {
      const a = (i / m) * TAU;
      // A little fuller over each chamber.
      const s = 1 + 0.007 * libm.cos(n * (a - 90 * DEG));
      return [r * R * s * libm.cos(a), r * R * s * libm.sin(a)];
    });
  const flesh = mix(fr.color, fr.inner, 0.55);
  const els: Element[] = [
    filled(ring(1), t.base, { key: "skin" }),
    filled(ring(0.975), flesh, { key: "pericarp" }),
  ];
  const rooms: Element[] = [];
  const jelly: Element[] = [];
  const seeds: Element[] = [];
  const half = Math.PI / n - 0.1;
  const sd = b.seed;
  const each = Math.max(3, Math.min(9, Math.round(26 / n)));
  const seedL = Math.min((sd.length / fr.width) * SIZE * 0.95, R * 0.17);
  for (let i = 0; i < n; i++) {
    const mid = 90 * DEG + (i / n) * TAU;
    const at = (r: number, a: number): Vec => [
      r * R * libm.cos(mid + a),
      r * R * libm.sin(mid + a),
    ];
    const [r0, r1] = [0.22, 1 - wall - 0.025];
    const room = through(
      [
        at(r0 + 0.04, 0),
        at(r0 + 0.12, half * 0.75),
        at(0.55, half),
        at(r1 - 0.06, half * 0.94),
        at(r1, half * 0.5),
        at(r1 + 0.012, 0),
        at(r1, -half * 0.5),
        at(r1 - 0.06, -half * 0.94),
        at(0.55, -half),
        at(r0 + 0.12, -half * 0.75),
      ],
      5,
      true,
    );
    rooms.push(filled(room, mix(fr.color, "#f3d27a", 0.5)));
    const gel = mix(fr.inner, "#d8d06a", 0.55);
    jelly.push(
      filled(
        room.map(([x, y]): Vec => {
          const c = at(0.6, 0);
          return [lerp(c[0], x, 0.9), lerp(c[1], y, 0.9)];
        }),
        gel,
        { opacity: 0.85 },
      ),
    );
    for (let j = 0; j < each; j++) {
      const u = (j + 0.5) / each - 0.5;
      const r = lerp(0.5, 0.71, j % 2 === 0 ? 1 : 0) + hashed(j, i) * 0.035;
      const a = u * 2 * half * 0.78;
      const c = at(r, a);
      seeds.push(
        filled(
          oval(c, seedL * 0.5, seedL * 0.36, 12, mid + a),
          tonesOf(sd.color).base,
        ),
        filled(
          oval(c, seedL * 0.26, seedL * 0.16, 8, mid + a),
          tonesOf(sd.color).lit,
        ),
      );
    }
  }
  els.push(
    group({ key: "locules" }, rooms),
    group({ key: "gel" }, jelly),
    filled(ring(0.2, 24), mix(flesh, "#ffffff", 0.22), { key: "columella" }),
    group({ key: "seeds" }, seeds),
  );
  const a0 = 90 * DEG;
  return {
    els: [group({ key: "section" }, els)],
    pts: ring(1),
    anchors: {
      pericarp: [
        R * 0.93 * libm.cos(a0 + 0.35),
        R * 0.93 * libm.sin(a0 + 0.35),
      ],
      septa: [
        R * 0.58 * libm.cos(a0 + Math.PI / n),
        R * 0.58 * libm.sin(a0 + Math.PI / n),
      ],
      locules: [0, R * 0.77],
      columella: [0, 0],
    },
  };
}

/** A round berry whole, on its stalk, its calyx spread at its top. */
export function drawBerryWhole(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / (Math.max(fr.length, fr.width) * 1.3);
  const top: Vec = [0, (fr.length / 2) * k];
  const stalk = through(
    [
      [top[0], top[1] - 0.03 * k],
      [0.05 * fr.width * k, top[1] + fr.length * 0.14 * k],
      [0.16 * fr.width * k, top[1] + fr.length * 0.24 * k],
    ],
    5,
  );
  const d = drawRoundBerry(b, top, -90 * DEG, 1, k);
  return {
    els: [
      group({ key: "fruit" }, [
        ...d.els,
        stroked(stalk, tonesOf(b.stem.color).base, fr.width * 0.06 * k, {
          key: "stalk",
        }),
      ]),
    ],
    pts: [...d.pts, ...stalk],
    anchors: { berry: [0, 0], calyx: top },
  };
}

/** A pome whole, hanging on its stalk: the dent the stalk stands in above, the dry calyx in the dent below. */
export function drawPomeWhole(b: PlantBuild): Whole {
  const fr = b.fruit;
  const stalk = Math.max(fr.stalk, 1);
  const k = SIZE / (fr.length + stalk);
  const [R, H] = [fr.width / 2, fr.length];
  const t = tonesOf(fr.color);
  // Hanging: its stalk end up, seen whole from a little above.
  const outline = whole([
    [0, 0.92],
    [0.2, 0.985],
    [0.5, 1],
    [0.84, 0.86],
    [1, 0.57],
    [0.94, 0.3],
    [0.7, 0.07],
    [0.36, 0],
    [0.14, 0.02],
    [0, 0.045],
  ]).map(([x, y]): Vec => [x * R * k, (y - 0.5) * H * k]);
  const dent = oval([0, 0.43 * H * k], R * 0.3 * k, H * 0.045 * k, 18);
  const blush = through(
    [
      [0.25, 0.4],
      [0.82, 0.3],
      [0.93, 0],
      [0.7, -0.32],
      [0.3, -0.42],
      [0.5, 0],
    ].map(([x, y]): Vec => [x! * R * k, y! * H * k]),
    5,
    true,
  );
  const line = through(
    [
      [0, 0.41 * H * k],
      [0.06 * R * k, (0.5 * H + stalk * 0.45) * k],
      [0.22 * R * k, (0.5 * H + stalk) * k],
    ],
    6,
  );
  const flecks: P.Subpath[] = [];
  for (let i = 0; i < 46; i++) {
    const x = (hashed(i, 3) * 2 - 1) * 0.84;
    const y = (hashed(i, 4) * 2 - 1) * 0.42 * Math.sqrt(1 - x * x * 0.9);
    flecks.push(...lined(oval([x * R * k, y * H * k], 0.011, 0.011, 5), true));
  }
  const lobes = [-2, -1, 0, 1, 2].map((i) =>
    filled(
      petalAt(
        [i * 0.04 * R * k, -0.475 * H * k],
        (-90 + i * 30) * DEG,
        0.42 * k,
        0.2 * k,
      ),
      mix(b.flower.sepalColor, "#6b5636", 0.6),
    ),
  );
  return {
    els: [
      group({ key: "fruit" }, [
        group({ key: "calyx" }, lobes),
        filled(outline, t.base, { key: "skin" }),
        filled(blush, t.shade, { opacity: 0.5 }),
        filled(
          oval(
            [-R * 0.42 * k, H * 0.17 * k],
            R * 0.17 * k,
            H * 0.15 * k,
            14,
            0.3,
          ),
          t.lit,
          { opacity: 0.85 },
        ),
        path(flecks, {
          key: "lenticels",
          fill: mix(fr.color, "#f4e3b0", 0.6),
          stroke: null,
        }),
        filled(dent, toned(t.shade, -0.07)),
        stroked(line, "#6e5238", 0.28 * k, { key: "stalk" }),
      ]),
    ],
    pts: [...outline, ...line, [0, (-0.5 * H - 0.35) * k]],
    anchors: {
      skin: [-R * 0.5 * k, -H * 0.1 * k],
      stalk: line[Math.round(line.length * 0.6)]!,
      calyx: [0, (-0.5 * H - 0.08) * k],
    },
  };
}

/**
 * A strawberry's kind of fruit on the page, hanging from `top`, `grown`
 * of its size from a flower just over: the receptacle, its achenes set
 * in spirals over it, its calyx its cap.
 */
export function drawAccessory(
  b: PlantBuild,
  top: Vec,
  grown: number,
  k: number,
  fine = false,
): { els: Element[]; pts: Vec[] } {
  const fr = b.fruit;
  const size = lerp(0.24, 1, smoothstep(clamp(grown / 0.8)));
  const [R, H] = [(fr.width / 2) * size * k, fr.length * size * k];
  const ripe = smoothstep(clamp((grown - 0.66) / 0.32));
  const t = tonesOf(blushed("#dfe5b0", fr.color, ripe));
  const at = ([x, y]: Vec): Vec => [top[0] + x * R, top[1] - y * H];
  const outline = whole(DOME_RIPE).map(at);
  const els: Element[] = [
    filled(outline, t.base, { key: "receptacle" }),
    filled(
      through(
        [
          [0.35, 0.1],
          [0.93, 0.18],
          [0.96, 0.36],
          [0.5, 0.84],
          [0.08, 0.98],
          [0.4, 0.5],
        ].map((p) => at(p as unknown as Vec)),
        4,
        true,
      ),
      t.shade,
      { opacity: 0.55 },
    ),
  ];
  // The achenes it shows, on the spiral they were set in.
  const n = fine ? 120 : 64;
  const dots: P.Subpath[] = [];
  const s = fine
    ? b.seed.length * 0.55 * k
    : Math.max(b.seed.length * 0.5 * k, 0.009);
  const half = through(DOME_RIPE, 8);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const y = lerp(0.06, 0.96, libm.pow(u, 0.9));
    const a = i * 137.508 * DEG;
    const face = libm.cos(a);
    if (face < 0.1) {
      continue;
    }
    const wide = half.reduce((p, q) =>
      Math.abs(q[1] - y) < Math.abs(p[1] - y) ? q : p,
    )[0];
    const p = at([wide * libm.sin(a) * 0.95, y]);
    dots.push(
      ...lined(
        oval(p, s * 0.62 * Math.max(0.5, face), s * Math.sqrt(size), 7),
        true,
      ),
    );
  }
  els.push(
    path(dots, {
      key: "achenes",
      fill: mix("#b9bd62", b.seed.color, ripe),
      stroke: null,
    }),
  );
  const cap = tonesOf(b.flower.sepalColor);
  els.push(
    group(
      { key: "calyx" },
      [-172, -146, -112, -68, -34, -8].map((a, i) =>
        filled(
          petalAt(
            [top[0], top[1] + 0.02 * H],
            a * DEG,
            R * (i === 2 || i === 3 ? 0.62 : 0.98),
            R * 0.42,
          ),
          i % 2 === 0 ? cap.base : cap.lit,
        ),
      ),
    ),
  );
  return { els, pts: [...outline, [top[0], top[1] + R * 0.3]] };
}

/** A strawberry's kind of fruit whole, large, on its stalk. */
export function drawAccessoryWhole(b: PlantBuild): Whole {
  const fr = b.fruit;
  const stalk = Math.max(fr.stalk, 0.8);
  const k = SIZE / (fr.length + stalk);
  const top: Vec = [0, (fr.length / 2) * k];
  const line = through(
    [top, [0.06 * k, top[1] + stalk * 0.55 * k], [0.3 * k, top[1] + stalk * k]],
    6,
  );
  const d = drawAccessory(b, top, 1, k, true);
  return {
    els: [
      group({ key: "fruit" }, [
        stroked(line, tonesOf(b.flower.sepalColor).base, 0.2 * k, {
          key: "stalk",
        }),
        ...d.els,
      ]),
    ],
    pts: [...d.pts, ...line],
    anchors: {
      receptacle: [-fr.width * 0.28 * k, 0],
      achenes: [0, -fr.length * 0.12 * k],
      calyx: top,
    },
  };
}

/**
 * An apple's flowers up close, the cluster at the end of a short spur
 * among its first leaves: the middle one, the king bloom, opens first
 * and stands highest, the rest round it a little behind.
 */
export function drawPomeFlowers(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const n = Math.max(1, fl.count);
  const wide = fl.length * 2 + fl.pedicel * 2.2;
  const w = { look: lookAt(18), k: SIZE / (wide * 1.15) };
  const els: Element[] = [];
  const pts: Vec[] = [];
  const spur: V3 = [0, 0, 0];
  const branch = through(
    [
      pageOf(w, [-fl.pedicel * 0.5, 0, -fl.pedicel * 1.9]),
      pageOf(w, [-fl.pedicel * 0.1, 0, -fl.pedicel * 0.9]),
      pageOf(w, spur),
    ],
    5,
  );
  pts.push(...branch);
  const wood = stroked(branch, tonesOf(b.trunk.color).base, 0.45 * w.k, {
    key: "spur",
  });
  const leaves: Element[] = [];
  for (const [i, a] of [196, 222, -14, -44].entries()) {
    const l = leafOn(
      b,
      pageOf(w, [0, 0, -0.2]),
      a * DEG,
      w.k,
      [0.42, 0.34, 0.45, 0.3][i]!,
      toned(b.leaf.color, 0.05),
    );
    leaves.push(group({ key: `leaf${i}` }, l.els));
    pts.push(...l.pts);
  }
  els.push(group({ key: "leaves" }, leaves), wood);
  const anchors: Record<string, Vec> = {};
  for (let i = n - 1; i >= 0; i--) {
    const king = i === 0;
    const az = (i / Math.max(1, n - 1)) * TAU + 0.5;
    const out = king ? 0 : 0.92;
    const axis = norm3([
      libm.cos(az) * out + 0.05,
      libm.sin(az) * out * 0.55 - 0.72,
      king ? 0.75 : 0.42 + 0.15 * libm.cos(az * 2),
    ]);
    const at: V3 = [
      libm.cos(az) * out * (fl.pedicel + fl.length * 0.72),
      libm.sin(az) * out * 0.8 - (king ? 0.6 : 0),
      king ? fl.pedicel * 1.35 : fl.pedicel * (0.55 + 0.5 * hashed(i, 8)),
    ];
    const own = open * clamp(1.15 - (king ? 0 : 0.12 * i));
    const d = drawRosy(w, at, axis, b, own, king ? 1.06 : 0.92, 0, true);
    const stalk = through(
      [
        pageOf(w, spur),
        pageOf(w, [at[0] * 0.45, at[1] * 0.4, at[2] * 0.62]),
        pageOf(w, at),
      ],
      5,
    );
    els.push(
      group({ key: king ? "kingBloom" : `flower${i}` }, [
        stroked(stalk, tonesOf(b.leaf.color).lit, 0.16 * w.k, {
          key: "pedicel",
        }),
        ...d.els,
      ]),
    );
    pts.push(...d.pts, ...stalk);
    if (king) {
      anchors["kingBloom"] = pageOf(w, [at[0], at[1], at[2] + 0.5]);
    }
  }
  return { els: [group({ key: "flowers" }, els)], pts, anchors };
}

/** A toothed leaf on the page, for a spur beside its flowers: its outline, its midrib. */
function leafOn(
  b: PlantBuild,
  o: Vec,
  a: number,
  k: number,
  size: number,
  color: string,
): { els: Element[]; pts: Vec[] } {
  const [c, s] = [libm.cos(a), libm.sin(a)];
  const at = ([x, y]: Vec): Vec => [
    o[0] + (x * c - y * s) * k,
    o[1] + (x * s + y * c) * k,
  ];
  const pet = b.leaf.petiole * size;
  const blade = {
    ...b.leaf,
    length: b.leaf.length * size,
    width: b.leaf.width * size,
  };
  const line = bladeOutline(blade, 48).map(([x, y]) => at([x + pet, y]));
  const tone = tonesOf(color);
  return {
    els: [
      stroked([o, at([pet, 0])], tone.shade, 0.16 * k * size),
      filled(line, tone.base),
      stroked(
        [at([pet, 0]), at([pet + blade.length * 0.95, 0])],
        tone.lit,
        0.07 * k * size,
      ),
    ],
    pts: line,
  };
}
