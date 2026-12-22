/**
 * A squash's flowers (`"type": "cucurbit"`): male and female apart on
 * one plant, each a bell of five petals fused into a corolla over a
 * calyx of five narrow sepals. A male flower stands on a long pedicel,
 * its three stamens' anthers joined into one column; a female on a
 * short thick one over its inferior ovary, a small fruit already, under
 * a short style and three two-lobed stigmas. Both make nectar at their
 * base (rigs/specs/zucchini.json).
 *
 * Up close the two stand side by side on the vine, the near half of
 * each corolla cut away to show inside, with the way a bee flies from
 * the male's anthers to the female's stigma (`flight`) for a bee to
 * ride. `pollen`, 0 to 1, dusts the stigma with grains; `scent` counts
 * puffs of scent drifting up from both.
 */
import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import type { View } from "./plant-geom.ts";
import { lined, oval, pageOf, through } from "./plant-geom.ts";
import type { FlowerSlot } from "./plant-herb.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, stroked } from "./plant-organs.ts";
import type { PlantBuild } from "./plant-types.ts";
import type { V3 } from "./tube.ts";

/** Up close, units a centimeter. */
export const CUCURBIT_K = 0.16;

/**
 * The scale at which a bee `length` millimeters long, drawn 2 units
 * long as Insect draws every insect, is at its true size beside the
 * flowers up close.
 */
export const beeScale = (length: number): number =>
  ((length / 10) * CUCURBIT_K) / 2;

/** Where each flower stands up close, its middle's x in centimeters. */
const MALE_X = -7;
const FEMALE_X = 7;
/** The vine's height under them, and the corolla's mouth, centimeters. */
const VINE_Y = -9;
const MOUTH_Y = 9;

const at = (x: number, y: number): Vec => [x * CUCURBIT_K, y * CUCURBIT_K];

/** The corolla's side, from its base out to a lobe's tip, centimeters from its axis. */
const PROFILE: readonly Vec[] = [
  [1, 0],
  [1.6, 2],
  [2.6, 4.5],
  [3.8, 7],
  [4.8, MOUTH_Y],
  [6.4, 10.6],
];

/** The mouth seen a little from above: its back half's rise. */
const RIM = 1.4;

/**
 * A corolla with its near half cut away: its inside's back, three of its
 * five lobes rising behind the mouth, two flaring at the sides, and the
 * cut edges.
 */
function corolla(cx: number, b: PlantBuild): Element {
  const fl = b.flower;
  const right = through(
    PROFILE.map(([x, y]) => at(cx + x, y)),
    4,
  );
  const left = right.map(([x, y]): Vec => [2 * cx * CUCURBIT_K - x, y]);
  // The back of the mouth, its lobes rising from it: five lobes round
  // the whole rim, three of them behind.
  const back: Vec[] = [];
  const n = 48;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI;
    // Lobes at a fifth of the way round apart, their tips 1.6 cm out.
    const lobe = libm.pow(Math.abs(libm.cos((t - Math.PI / 10) * 2.5)), 3);
    const r = 4.8 + 1.2 * lobe;
    back.push(
      at(cx + r * libm.cos(t), MOUTH_Y + RIM * libm.sin(t) + 1.5 * lobe),
    );
  }
  const inside: Vec[] = [
    ...right.slice(0, -1),
    ...back,
    ...left.slice(0, -1).reverse(),
  ];
  const tone = tonesOf(fl.inner);
  // The throat deepens to the base; veins run from it to each lobe.
  const throat: Vec[] = [...right.slice(0, 7), ...left.slice(0, 7).reverse()];
  const veins = [0.1, 0.3, 0.5, 0.7, 0.9].map((u) => {
    const t = u * Math.PI;
    return lined(
      through(
        [
          at(cx + 0.6 * libm.cos(t), 0.3),
          at(cx + 2.8 * libm.cos(t), 5 + RIM * 0.5 * libm.sin(t)),
          at(cx + 5 * libm.cos(t), MOUTH_Y + RIM * libm.sin(t) + 1.3),
        ],
        5,
      ),
    );
  });
  return group({ key: "corolla" }, [
    filled(inside, tone.base),
    filled(throat, tone.shade, { opacity: 0.55 }),
    path(veins.flat(), {
      fill: null,
      stroke: toned(fl.inner, -0.06),
      width: 0.05 * CUCURBIT_K * 2,
      opacity: 0.6,
    }),
    stroked(right, toned(fl.color, 0.06), 0.25 * CUCURBIT_K),
    stroked(left, toned(fl.color, 0.06), 0.25 * CUCURBIT_K),
  ]);
}

/** Five narrow sepals spreading under the corolla. */
function calyx(cx: number, base: number, b: PlantBuild, long: number): Element {
  const lines = [-2, -1, 0, 1, 2].map((j) => {
    const a = (-90 + j * 34) * (Math.PI / 180);
    return lined([
      at(cx + j * 0.35, base + 0.2),
      at(
        cx + j * 0.35 + long * libm.cos(a + Math.PI),
        base + 0.2 + long * libm.sin(a + Math.PI) * -1,
      ),
    ]);
  });
  return path(lines.flat(), {
    key: "calyx",
    fill: null,
    stroke: b.flower.sepalColor,
    width: 0.22 * CUCURBIT_K,
    cap: "round",
  });
}

/**
 * A pollen grain's radius, centimeters: a squash's grain is about a fifth
 * of a millimeter across, drawn a millimeter, five times its size, to be
 * seen, judged; the grains on a bee are drawn as large.
 */
const GRAIN = 0.05;

/** Grains on a part, `n` of them over a box, hashed so they hold still. */
function grains(
  c: Vec,
  rx: number,
  ry: number,
  n: number,
  color: string,
  key?: string,
): Element {
  const els: Element[] = [];
  for (let i = 0; i < n; i++) {
    const u = (i * 0.618034) % 1;
    const v = (i * 0.414214 + 0.27) % 1;
    const a = u * Math.PI * 2;
    const r = Math.sqrt(v);
    els.push(
      filled(
        oval(
          at(c[0] + rx * r * libm.cos(a), c[1] + ry * r * libm.sin(a)),
          GRAIN * CUCURBIT_K,
          GRAIN * CUCURBIT_K,
          8,
        ),
        i % 3 === 0 ? toned(color, 0.1) : color,
      ),
    );
  }
  return group(key === undefined ? {} : { key }, els);
}

/** Nectar pooled at a flower's base, a drop either side. */
function nectar(cx: number, key?: string): Element {
  const drops = [-1.15, 1.15].flatMap((dx) => [
    filled(
      oval(at(cx + dx, 0.55), 0.38 * CUCURBIT_K, 0.3 * CUCURBIT_K, 12),
      "#f3e3a2",
      {
        opacity: 0.9,
      },
    ),
    filled(
      oval(at(cx + dx - 0.12, 0.65), 0.1 * CUCURBIT_K, 0.07 * CUCURBIT_K, 8),
      "#fffbe8",
      { opacity: 0.9 },
    ),
  ]);
  return group(key === undefined ? {} : { key }, drops);
}

/** Puffs of scent rising from a mouth, `phase` 0 to 1 through one. */
function scentFrom(cx: number, phase: number): Element[] {
  if (phase <= 0 || phase >= 1) {
    return [];
  }
  const fade = libm.sin(phase * Math.PI);
  return [-2.2, 0, 2.2].map((dx, j) => {
    const rise = 3 + phase * 7;
    const pts: Vec[] = [];
    for (let i = 0; i <= 10; i++) {
      const u = i / 10;
      pts.push(
        at(
          cx + dx + 0.6 * libm.sin(u * 7 + j * 2 + phase * 4),
          MOUTH_Y + 1.5 + (rise - 3) + u * 3,
        ),
      );
    }
    // A dusky gold, judged, that reads on a dark page and a light one.
    return stroked(pts, "#b09a4e", 0.16 * CUCURBIT_K * 2, {
      opacity: 0.85 * fade,
    });
  });
}

export interface CucurbitClose {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/**
 * A male and a female flower up close on their vine, the near half of
 * each corolla cut away, and the bee's way between them.
 */
export function drawCucurbitClose(
  b: PlantBuild,
  pollen: number,
  scent: number,
): CucurbitClose {
  const fl = b.flower;
  const stem = tonesOf(b.stem.color);
  const els: Element[] = [];
  // The vine they rise from, a tendril coiling from it.
  const vine = through(
    [at(-15, VINE_Y + 0.6), at(0, VINE_Y - 0.3), at(15, VINE_Y + 0.4)],
    6,
  );
  els.push(stroked(vine, stem.base, 1.1 * CUCURBIT_K, { key: "stem" }));
  const coil: Vec[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    const a = u * Math.PI * 5;
    const r = lerp(1.6, 0.4, u);
    coil.push(
      at(
        0.5 + u * 3 + r * libm.cos(a),
        VINE_Y - 1.2 - r * libm.sin(a) - u * 1.5,
      ),
    );
  }
  els.push(stroked(coil, stem.lit, 0.18 * CUCURBIT_K, { key: "tendrils" }));

  // The male flower: a long pedicel, the calyx, the corolla, and inside
  // it the column of anthers on its stalk of filaments, dusted with
  // pollen, nectar at its foot.
  const m = MALE_X;
  const pedicel = through(
    [at(m - 1.6, VINE_Y), at(m - 0.7, -4.5), at(m, 0)],
    5,
  );
  const anthers: Vec[] = [
    ...through([at(m + 0.85, 3), at(m + 0.95, 5.2), at(m + 0.7, 6.9)], 4),
    ...oval(at(m, 6.9), 0.7 * CUCURBIT_K, 0.45 * CUCURBIT_K, 12).filter(
      (p) => p[1] >= 6.9 * CUCURBIT_K,
    ),
    ...through([at(m - 0.7, 6.9), at(m - 0.95, 5.2), at(m - 0.85, 3)], 4),
  ];
  const folds = [3.7, 4.5, 5.3, 6.1].map((y) =>
    lined(
      through(
        [
          at(m - 0.85, y),
          at(m - 0.3, y + 0.35),
          at(m + 0.3, y - 0.2),
          at(m + 0.85, y + 0.15),
        ],
        3,
      ),
    ),
  );
  els.push(
    group({ key: "maleFlower" }, [
      stroked(pedicel, stem.base, 0.5 * CUCURBIT_K, { key: "pedicel" }),
      calyx(m, 0, b, 1.6),
      corolla(m, b),
      nectar(m, "nectar"),
      stroked(
        [at(m, 0.1), at(m, 3.1)],
        toned(fl.antherColor, 0.25),
        0.9 * CUCURBIT_K,
        {
          key: "filament",
        },
      ),
      group({ key: "anthers" }, [
        // A shade deeper than the corolla round it, and outlined, so the
        // column reads against its own yellow on either page, judged.
        filled(anthers, toned(fl.antherColor, -0.1), {
          stroke: toned(fl.antherColor, -0.32),
          width: 0.14 * CUCURBIT_K,
        }),
        path(folds.flat(), {
          fill: null,
          stroke: toned(fl.antherColor, -0.1),
          width: 0.08 * CUCURBIT_K,
        }),
        grains([m, 5.2], 0.75, 1.75, 70, fl.pollenColor),
      ]),
    ]),
  );

  // The female flower: its ovary, a small fruit, under the corolla on a
  // short thick pedicel; the style and its stigmas inside, nectar round
  // the style's foot.
  const f = FEMALE_X;
  const ovary = oval(at(f, -3.2), 1.25 * CUCURBIT_K, 3.3 * CUCURBIT_K, 24);
  const fruit = tonesOf(b.fruit.color);
  const stripes = [-0.6, 0, 0.6].map((dx) =>
    lined(
      through(
        [
          at(f + dx * 0.9, -6.2),
          at(f + dx * 1.3, -3.2),
          at(f + dx * 0.9, -0.2),
        ],
        4,
      ),
    ),
  );
  const lobes: Element[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI;
    const c = at(
      f + 1.05 * libm.cos(a),
      3.2 + 0.55 * libm.sin(a) + (i % 2) * 0.25,
    );
    lobes.push(
      filled(
        oval(c, 0.62 * CUCURBIT_K, 0.5 * CUCURBIT_K, 12),
        i % 2 === 0 ? fl.stigmaColor : toned(fl.stigmaColor, -0.05),
      ),
    );
  }
  const n = Math.round(clamp(pollen) * 40);
  els.push(
    group({ key: "femaleFlower" }, [
      stroked(
        [at(f, VINE_Y + 0.1), at(f + 0.1, -6.2)],
        stem.base,
        1.1 * CUCURBIT_K,
        {
          key: "pedicel",
        },
      ),
      group({ key: "ovary" }, [
        filled(ovary, fruit.base),
        path(stripes.flat(), {
          fill: null,
          stroke: fruit.shade,
          width: 0.15 * CUCURBIT_K,
          opacity: 0.7,
        }),
      ]),
      calyx(f, 0, b, 1),
      corolla(f, b),
      nectar(f, "nectar"),
      stroked(
        [at(f, 0.1), at(f, 2.7)],
        toned(fl.stigmaColor, 0.25),
        0.8 * CUCURBIT_K,
        {
          key: "style",
        },
      ),
      group({ key: "stigma" }, [
        ...lobes,
        ...(n > 0
          ? [grains([f, 3.5], 1.3, 0.6, n, fl.pollenColor, "pollen")]
          : []),
      ]),
    ]),
  );
  // Scent rising from both, a puff a count.
  const phase = scent - Math.floor(scent);
  const puffs = [...scentFrom(m, phase), ...scentFrom(f, phase)];
  if (puffs.length > 0) {
    els.push(group({ key: "scent" }, puffs));
  }
  // The way a bee takes: out of the male flower over its anthers, across
  // and down into the female onto her stigma. Drawn unseen, to ride.
  const flight = through(
    [at(m, 7.6), at(m + 1, 13), at(0, 15.5), at(f - 1, 13), at(f, 4.2)],
    10,
  );
  els.push(stroked(flight, "#ffffff", 0.02, { key: "flight", opacity: 0 }));
  const pts: Vec[] = [
    at(-15, VINE_Y - 4),
    at(15, VINE_Y - 4),
    at(-13, 13.5),
    at(13, 13.5),
    at(0, 16),
    // The scent's puffs at their highest.
    at(-10.5, 21),
    at(10.5, 21),
  ];
  return {
    els,
    pts,
    anchors: {
      maleFlower: at(m - 3, 8),
      femaleFlower: at(f + 3, 8),
      corolla: at(m - 3.5, 8.5),
      anthers: at(m, 5),
      filament: at(m, 1.8),
      nectar: at(m - 1.15, 0.55),
      ...(n > 0 ? { pollen: at(f + 1.1, 3.9) } : {}),
      ...(puffs.length > 0 ? { scent: at(m + 2.2, 12 + phase * 7) } : {}),
      ovary: at(f + 1.2, -3.2),
      style: at(f, 1.5),
      stigma: at(f + 1.3, 3.4),
      pedicel: at(m - 1.2, -4.5),
      calyx: at(m - 1.6, -0.6),
      stem: at(-12, VINE_Y + 0.4),
    },
  };
}

/**
 * A flower on the whole plant, small: a bell along its axis, a male on
 * its long stalk, or a female over her ovary, which swells into the
 * fruit as `fruit` goes from 0 to 1.
 */
export function drawCucurbitSmall(
  w: View,
  f: FlowerSlot,
  b: PlantBuild,
  female: boolean,
): Drawn {
  const fl = b.flower;
  const L = fl.length * f.size * w.k;
  const o = pageOf(w, f.at);
  const tip = pageOf(w, [
    f.at[0] + f.axis[0],
    f.at[1] + f.axis[1],
    f.at[2] + f.axis[2],
  ] as V3);
  let ax: Vec = [tip[0] - o[0], tip[1] - o[1]];
  const d = Math.hypot(ax[0], ax[1]) || 1;
  ax = [ax[0] / d, ax[1] / d];
  // Flowers face up and out: the axis is turned at most 50 degrees off up.
  const up = libm.atan2(ax[1], ax[0]);
  const a = clamp(up, Math.PI / 2 - 0.9, Math.PI / 2 + 0.9);
  const u: Vec = [libm.cos(a), libm.sin(a)];
  const v: Vec = [-u[1], u[0]];
  const p = (s: number, t: number): Vec => [
    o[0] + u[0] * s + v[0] * t,
    o[1] + u[1] * s + v[1] * t,
  ];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const grown = smoothstep(clamp(f.fruit));
  if (female) {
    // Her ovary below the bell, swelling into the fruit.
    const fr = b.fruit;
    const len = lerp(L * 0.6, fr.length * w.k, grown);
    const wid = lerp(L * 0.22, fr.width * w.k, grown);
    const c = p(-len * 0.5, 0);
    const body = oval(c, len * 0.5, wid * 0.5, 20, a);
    els.push(filled(body, tonesOf(fr.color).base, { key: "fruit" }));
    pts.push(...body);
    if (grown > 0.6) {
      return { els, pts, near: 0 };
    }
  }
  const open = clamp(f.open);
  const mouth = L * lerp(0.25, 0.5, open);
  const bell: Vec[] = through(
    [
      p(0, -L * 0.1),
      p(L * 0.5, -L * 0.2),
      p(L * 0.95, -mouth),
      p(L * 1.05, 0),
      p(L * 0.95, mouth),
      p(L * 0.5, L * 0.2),
      p(0, L * 0.1),
    ],
    4,
  );
  const fade = female ? 1 - smoothstep(clamp(grown / 0.6)) : 1;
  els.push(
    // A thin edge a shade deeper, so bells that overlap stay apart.
    filled(bell, f.green > 0 ? toned(fl.color, -0.1) : fl.color, {
      key: "flower",
      opacity: fade,
      stroke: toned(fl.color, -0.3),
      width: L * 0.025,
      join: "round",
    }),
  );
  pts.push(...bell);
  return {
    els: [group({ key: female ? "femaleFlower" : "maleFlower" }, els)],
    pts,
    near: 0,
  };
}
