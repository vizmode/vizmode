/**
 * From pollen to seed, on a flower cut open (plant-fruit.ts): `pollen`
 * counts the steps, at rest on each. 0 the flower open; 1 pollen on its
 * stigmas, which is pollination; 2 the tubes grown down the styles; 3 a
 * tube in at each ovule, its two sperm cells let out; 4 one of them
 * joined to the egg and the other to the central cell, which is
 * fertilization. From there the fruit's `grow` goes on: the ovule
 * becomes the seed as the ovary becomes the fruit.
 *
 * An egg is far too small to see in a flower drawn whole, so one ovule
 * is drawn again in a lens, a ring round it and two lines to the lens.
 * The pollen, its tubes and every cell are drawn larger than life.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { DEG, hashed, lined, oval, through } from "./plant-geom.ts";
import * as P from "./path.ts";
import { filled, stroked } from "./plant-organs.ts";
import type { PlantBuild } from "./plant-types.ts";
import * as libm from "./libm.ts";

/** The lens: its radius, and where it stands beside the flower. */
export const LENS = { r: 1.95, at: [4.55, 0] as Vec };

/** The lens's rim, the ring and the lines: a gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** Colors that tell one kind of cell from another (judged: the cells have none to speak of). */
const TUBE = "#dc8327";
const SPERM = "#2c6cb4";
const EGG = "#f2ad86";
const EGG_NUCLEUS = "#bf4f2b";
const POLAR = "#9c4a8c";
const CHAMBER = "#e6edc4";

/** Where the pollen goes: the stigmas, where the styles join, and the open end of each ovule drawn. */
export interface Pistil {
  readonly stigmas: readonly Vec[];
  readonly foot: Vec;
  readonly ovules: readonly { readonly mouth: Vec; readonly under: Vec }[];
  readonly k: number;
}

/** A line as far along as `f` of its length. */
function along(line: readonly Vec[], f: number): Vec[] {
  const run = [0];
  for (let i = 1; i < line.length; i++) {
    const [p, q] = [line[i - 1]!, line[i]!];
    run.push(run[i - 1]! + Math.hypot(q[0] - p[0], q[1] - p[1]));
  }
  const d = clamp(f) * run.at(-1)!;
  const out: Vec[] = [line[0]!];
  for (let i = 1; i < line.length; i++) {
    if (run[i]! <= d) {
      out.push(line[i]!);
      continue;
    }
    const t = (d - run[i - 1]!) / (run[i]! - run[i - 1]! || 1);
    const [p, q] = [line[i - 1]!, line[i]!];
    out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]);
    break;
  }
  return out;
}

/** The grains: the stigma each lands on, the ovule its tube makes for, and how far down the style it grows. */
const GRAINS: readonly {
  readonly on: number;
  readonly off: Vec;
  readonly to: 0 | 1;
  readonly far: number;
}[] = [
  { on: 3, off: [0.02, 0.05], to: 1, far: 1 },
  { on: 1, off: [-0.02, 0.05], to: 0, far: 1 },
  { on: 2, off: [0.0, 0.055], to: 1, far: 0.62 },
  { on: 4, off: [0.04, 0.04], to: 1, far: 0.34 },
  { on: 0, off: [-0.03, 0.045], to: 0, far: 0 },
];

/** The pollen on the stigmas and its tubes down the styles, at a step. */
export function drawPollen(
  b: PlantBuild,
  p: number,
  pistil: Pistil,
): Element[] {
  const { k } = pistil;
  const grains: Element[] = [];
  const tubes: Element[] = [];
  const color = b.flower.antherColor;
  for (const [i, g] of GRAINS.entries()) {
    const come = smoothstep(clamp((p - 0.08 - i * 0.1) / 0.46));
    if (come <= 0) {
      continue;
    }
    const tip = pistil.stigmas[g.on]!;
    const at: Vec = [
      tip[0] + (g.off[0] + (1 - come) * (0.75 + 0.1 * i)) * k,
      tip[1] + (g.off[1] + (1 - come) * (0.42 + 0.08 * i)) * k,
    ];
    if (p > 1 && g.far > 0) {
      const end = pistil.ovules[g.to]!;
      const down = through(
        [
          at,
          tip,
          [
            lerp(tip[0], pistil.foot[0], 0.55),
            lerp(tip[1], pistil.foot[1], 0.5),
          ],
          pistil.foot,
        ],
        8,
      );
      const on = through(
        [
          pistil.foot,
          [
            lerp(pistil.foot[0], end.under[0], 0.12),
            lerp(pistil.foot[1], end.under[1], 0.5),
          ],
          end.under,
          end.mouth,
        ],
        8,
      );
      const line = [
        ...along(down, g.far * smoothstep(clamp(p - 1))),
        ...(p > 2 && g.far === 1
          ? along(on, smoothstep(clamp((p - 2) / 0.75))).slice(1)
          : []),
      ];
      tubes.push(stroked(line, TUBE, 0.034 * k));
    }
    grains.push(
      filled(oval(at, 0.052 * k, 0.052 * k, 12), color, {
        opacity: clamp(come * 4),
      }),
      path(lined(oval(at, 0.052 * k, 0.052 * k, 12), true), {
        fill: null,
        stroke: toned(color, -0.22),
        width: 0.012 * k,
        opacity: clamp(come * 4),
      }),
    );
  }
  return [
    ...(tubes.length > 0 ? [group({ key: "pollenTubes" }, tubes)] : []),
    ...(grains.length > 0 ? [group({ key: "pollen" }, grains)] : []),
  ];
}

// ----- One ovule, in the lens ---------------------------------------------------------

type Half = readonly Vec[];

/** Half outlines up from the open end (the micropyle, below) to the far end, in lens radii: an ovule, and a pip. */
const OVULE: Half = [
  [0, -0.7],
  [0.27, -0.6],
  [0.5, -0.2],
  [0.5, 0.26],
  [0.3, 0.62],
  [0, 0.73],
];
const PIP: Half = [
  [0, -0.82],
  [0.2, -0.6],
  [0.44, -0.14],
  [0.47, 0.28],
  [0.3, 0.66],
  [0, 0.77],
];
const SAC: Half = [
  [0, -0.49],
  [0.15, -0.42],
  [0.26, -0.16],
  [0.25, 0.12],
  [0.14, 0.34],
  [0, 0.41],
];
/** The embryo: a ball of cells, then a heart, then two seed leaves with its root toward the opening. */
const BALL: Half = [
  [0, -0.38],
  [0.065, -0.355],
  [0.1, -0.285],
  [0.08, -0.21],
  [0.04, -0.185],
  [0, -0.18],
];
const HEART: Half = [
  [0, -0.47],
  [0.07, -0.37],
  [0.17, -0.14],
  [0.19, 0.08],
  [0.1, 0.14],
  [0, -0.02],
];
const GROWN: Half = [
  [0, -0.67],
  [0.11, -0.5],
  [0.33, -0.08],
  [0.345, 0.3],
  [0.17, 0.57],
  [0, 0.6],
];

const morph = (a: Half, b: Half, t: number): Half =>
  a.map(([x, y], i): Vec => [lerp(x, b[i]![0], t), lerp(y, b[i]![1], t)]);

const shrunk = (a: Half, s: number): Half =>
  a.map(([x, y]): Vec => [x * s, y * s]);

/** How a tube comes to an ovule: down the ovary's wall, round and in at its open end. */
const WAY: readonly Vec[] = [
  [-0.6, 0.755],
  [-0.71, 0.3],
  [-0.71, -0.2],
  [-0.6, -0.58],
  [-0.34, -0.83],
  [-0.08, -0.86],
  [0.005, -0.72],
  [-0.015, -0.56],
  [-0.1, -0.42],
];

const onto = (a: Vec, b: Vec, t: number): Vec => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
];

/** One ovule large, at a step of `pollen` and then of the fruit's `grow`: in a lens about the origin. */
export function drawOvule(
  b: PlantBuild,
  p: number,
  g: number,
): { els: Element[]; anchors: Record<string, Vec> } {
  const R = LENS.r;
  const at = ([x, y]: Vec): Vec => [x * R, y * R];
  const full = (h: Half): Vec[] => {
    const other = h
      .slice(1, -1)
      .map(([x, y]): Vec => [-x, y])
      .reverse();
    return through([...h, ...other], 6, true).map(at);
  };
  const edged = (
    line: Vec[],
    fill: string,
    key?: string,
    dark = -0.14,
  ): Element =>
    group(key === undefined ? {} : { key }, [
      filled(line, fill),
      path(lined(line, true), {
        fill: null,
        stroke: toned(fill, dark),
        width: 0.018,
        join: "round",
      }),
    ]);
  const dot = (
    c: Vec,
    rx: number,
    ry: number,
    fill: string,
    tilt = 0,
    dark = -0.16,
  ): Element =>
    edged(oval(at(c), rx * R, ry * R, 18, tilt), fill, undefined, dark);
  const seed = b.seed;
  // Its shape fills out by 2 and its coat browns by 3.
  const t = smoothstep(clamp(g / 2.2));
  const brown = smoothstep(clamp((g - 1.8) / 1));
  const set = smoothstep(clamp(g / 0.45));
  const shape = morph(OVULE, PIP, t);
  const coat = mix("#cfdc9a", seed.color, brown);
  const inner = mix("#e9eec4", toned(seed.color, 0.2), brown);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The chamber it stands in, and the wall it hangs from.
  const rim = oval([0, 0], R, R, 72);
  els.push(filled(rim, mix(CHAMBER, "#f3ead0", t)));
  const wall: Vec[] = Array.from({ length: 13 }, (_, i): Vec => {
    const a = lerp(141, 219, i / 12) * DEG;
    return [libm.cos(a) * R, libm.sin(a) * R];
  });
  els.push(
    filled(wall, mix("#aac579", "#d8cf92", t), { key: "carpelWall" }),
    // Its stalk, from the wall to beside its open end.
    filled(
      through(
        [
          [-0.84, -0.34],
          [-0.55, -0.3],
          [-0.4, -0.34],
          [-0.3, -0.5],
          [-0.5, -0.55],
          [-0.82, -0.58],
        ],
        4,
        true,
      ).map(at),
      mix("#bccf86", toned(seed.color, 0.15), brown),
      { key: "funiculus" },
    ),
  );
  const coatKey = g < 1.5 ? "integuments" : "seedCoat";
  els.push(
    group({ key: coatKey }, [
      edged(full(shape), coat),
      edged(full(shrunk(shape, lerp(0.87, 0.93, t))), inner),
    ]),
  );
  anchors[coatKey] = at([0.45, 0.2]);
  if (t < 1) {
    els.push(
      edged(
        full(shrunk(shape, lerp(0.74, 0.88, t))),
        "#f6f3da",
        "nucellus",
        -0.08,
      ),
    );
    anchors["nucellus"] = at([0.31, 0.3]);
  }
  // The opening, shut as the seed sets.
  if (t < 1) {
    const w = 0.034 * (1 - t);
    els.push(
      filled(
        [
          [-w * 1.3, -0.74],
          [w * 1.3, -0.74],
          [w, -0.47],
          [-w, -0.47],
        ].map(([x, y]) => at([x!, y!])),
        CHAMBER,
        { key: "micropyle", opacity: 1 - t },
      ),
    );
    anchors["micropyle"] = at([0, -0.7]);
  }
  // The sac and what is in it.
  const sac = full(morph(SAC, shrunk(PIP, 0.87), t));
  const fed = g > 0.45;
  const held: Element[] = [
    edged(
      sac,
      mix("#f7e1ea", "#fbf2d6", smoothstep(clamp(g / 0.8))),
      fed ? "endosperm" : "centralCell",
    ),
  ];
  anchors[fed ? "endosperm" : "centralCell"] = at(
    fed ? [0.2, lerp(0.24, 0.47, t)] : [0.15, 0.14],
  );
  const going = 1 - smoothstep(clamp((g - 0.1) / 0.6));
  const faded = (key: string, list: Element[]): Element =>
    group({ key, ...(going < 1 ? { opacity: going } : {}) }, list);
  const entered = smoothstep(clamp((p - 2.6) / 0.35));
  if (going > 0) {
    held.push(
      faded("antipodals", [
        dot([-0.088, 0.265], 0.062, 0.068, "#cfd8bd"),
        dot([0.088, 0.265], 0.062, 0.068, "#cfd8bd"),
        dot([0, 0.315], 0.062, 0.062, "#cfd8bd"),
      ]),
      faded("synergids", [
        // The one the tube goes in by withers.
        dot(
          [-0.088, -0.35],
          lerp(0.068, 0.048, entered),
          lerp(0.115, 0.095, entered),
          mix("#bfd0a6", "#9c9a76", entered),
          -14 * DEG,
        ),
        dot([0.088, -0.35], 0.068, 0.115, "#bfd0a6", 14 * DEG),
      ]),
    );
    anchors["synergids"] = at([0.1, -0.38]);
    anchors["antipodals"] = at([0, 0.32]);
  }
  // The egg, then the embryo it becomes.
  const join = smoothstep(clamp((p - 3.1) / 0.8));
  const eggAt: Vec = [0.01, -0.22];
  const eggKey = join < 1 ? "egg" : "zygote";
  const small = 1 - smoothstep(clamp((g - 0.35) / 0.4));
  if (small > 0) {
    held.push(
      group({ key: eggKey, ...(small < 1 ? { opacity: small } : {}) }, [
        dot([0.005, -0.235], 0.095, 0.125, EGG),
        dot(onto(eggAt, [0, -0.22], set), 0.04, 0.04, EGG_NUCLEUS),
      ]),
    );
    anchors[eggKey] = at([0.055, -0.185]);
  }
  const polar = 1 - smoothstep(clamp((g - 0.2) / 0.4));
  if (polar > 0) {
    held.push(
      group({ key: "polarNuclei", ...(polar < 1 ? { opacity: polar } : {}) }, [
        dot([lerp(-0.046, -0.012, set), 0.05], 0.045, 0.045, POLAR),
        dot([lerp(0.046, 0.012, set), 0.05], 0.045, 0.045, POLAR),
      ]),
    );
    anchors["polarNuclei"] = at([0.046, 0.05]);
  }
  if (fed) {
    // The food store: nuclei first, many, then packed with cells.
    const many = 46;
    const dots: Element[] = [];
    for (let i = 0; i < many; i++) {
      const u = libm.pow((i + 0.5) / many, 0.5);
      const a = i * 2.39996;
      const c: Vec = [
        libm.cos(a) * u * lerp(0.3, 0.37, t),
        0.02 + libm.sin(a) * u * lerp(0.42, 0.52, t),
      ];
      const born = smoothstep(clamp((g - 0.45 - 0.4 * hashed(i, 4)) / 0.15));
      if (born > 0 && !(g < 2 && c[1] < -0.12 && Math.abs(c[0]) < 0.13)) {
        dots.push(
          ...lined(
            oval(at(c), 0.014 * R * born, 0.014 * R * born, 8),
            true,
          ).map((s) =>
            path([s], { fill: toned("#e8d79a", -0.06), stroke: null }),
          ),
        );
      }
    }
    held.push(group({ opacity: 1 - 0.75 * brown }, dots));
  }
  const growing = smoothstep(clamp((g - 0.5) / 0.4));
  if (growing > 0) {
    const second = smoothstep(clamp(g - 1));
    const third = smoothstep(clamp(g - 2));
    const form = morph(morph(BALL, HEART, second), GROWN, third);
    const foot = form[0]!;
    const green = mix("#b9cd7c", "#ead79a", third);
    const body = full(
      growing < 1
        ? form.map(([x, y]): Vec => [
            x * lerp(0.6, 1, growing),
            lerp(-0.28, y, lerp(0.6, 1, growing)),
          ])
        : form,
    );
    held.push(
      // The stalk of cells that holds it in its food, and is used up.
      ...(second < 1
        ? [
            stroked(
              [at([0, -0.5]), at(foot)],
              toned("#b9cd7c", 0.06),
              0.06 * R,
              {
                key: "suspensor",
                opacity: growing * (1 - second),
              },
            ),
          ]
        : []),
      group({ key: "embryo", ...(growing < 1 ? { opacity: growing } : {}) }, [
        edged(body, green, undefined, -0.18),
        ...(third > 0.3
          ? [
              stroked(
                [at([0, lerp(0, -0.16, third)]), at([0, form[5]![1] - 0.02])],
                toned(green, -0.18),
                0.02,
                { key: "cotyledons", opacity: (third - 0.3) / 0.7 },
              ),
            ]
          : []),
      ]),
    );
    anchors["embryo"] = at([lerp(0.03, 0.14, third), lerp(-0.27, 0.1, third)]);
  }
  els.push(group({ key: "embryoSac" }, held));
  // The tube and the two sperm cells it carries.
  if (p > 2) {
    const line = through(WAY, 10);
    const grown = along(line, smoothstep(clamp((p - 2) / 0.8)));
    const left = 1 - smoothstep(clamp((g - 0.2) / 0.7));
    if (left > 0) {
      els.push(
        stroked(grown.map(at), TUBE, 0.052 * R, {
          key: "pollenTube",
          opacity: left,
        }),
      );
      anchors["pollenTube"] = at(grown[Math.round(grown.length * 0.45)]!);
      const out = smoothstep(clamp((p - 2.75) / 0.25));
      const rest: readonly [Vec, Vec] = [
        [-0.165, -0.17],
        [-0.12, -0.045],
      ];
      const goal: readonly [Vec, Vec] = [
        [-0.045, -0.2],
        [0, 0.125],
      ];
      const sperm: Element[] = [];
      for (const i of [0, 1] as const) {
        const u = smoothstep(clamp((p - 2) / 0.8));
        const back = along(line, Math.max(0, u - 0.035 - i * 0.05));
        const ride = back.at(-1)!;
        const prior = back.at(-2) ?? ride;
        const heading = libm.atan2(ride[1] - prior[1], ride[0] - prior[0]);
        const c = onto(onto(ride, rest[i], out), goal[i], join);
        // Let go, each is a cell; joined, only its nucleus is left.
        sperm.push(
          dot(
            onto(c, i === 0 ? [0, -0.22] : [0, 0.06], set),
            lerp(0.036, 0.034, join),
            lerp(lerp(0.017, 0.024, out), 0.034, join),
            SPERM,
            lerp(heading, 0.5, Math.max(out, join)),
            -0.12,
          ),
        );
      }
      const alone = 1 - smoothstep(clamp((g - 0.2) / 0.35));
      if (alone > 0 && p > 2.02) {
        const key = join < 1 ? "spermCells" : "spermNuclei";
        els.push(
          group(
            {
              key,
              ...(alone < 1 ? { opacity: alone } : {}),
            },
            sperm,
          ),
        );
        // The upper, which no line to a label crosses the egg to reach.
        anchors[key] = at(onto(rest[1], goal[1], join));
      }
    }
  }
  return { els, anchors };
}

/** The lens on the page, its ring round `of` and the lines between them. `hang` turns it with the fruit. */
export function inLens(
  of: Vec,
  ring: number,
  drawn: { els: Element[]; anchors: Record<string, Vec> },
  turn: number,
): { els: Element[]; anchors: Record<string, Vec> } {
  const { r, at } = LENS;
  const d = Math.hypot(at[0] - of[0], at[1] - of[1]);
  const a = libm.atan2(at[1] - of[1], at[0] - of[0]);
  // The two lines that touch both circles on the outside.
  const b = libm.acos((ring - r) / d);
  const els: Element[] = [];
  for (const s of [1, -1]) {
    const u: Vec = [libm.cos(a + s * b), libm.sin(a + s * b)];
    els.push(
      stroked(
        [
          [of[0] + u[0] * ring, of[1] + u[1] * ring],
          [at[0] + u[0] * r, at[1] + u[1] * r],
        ],
        RIM,
        0.018,
      ),
    );
  }
  els.push(
    path(P.circle(of[0], of[1], ring), {
      fill: null,
      stroke: RIM,
      width: 0.024,
    }),
    group({ at }, [group({ rotate: turn * 180 }, drawn.els)]),
    path(P.circle(at[0], at[1], r), { fill: null, stroke: RIM, width: 0.045 }),
  );
  const [c, s] = [libm.cos(turn * Math.PI), libm.sin(turn * Math.PI)];
  return {
    els,
    anchors: Object.fromEntries(
      Object.entries(drawn.anchors).map(([name, [x, y]]) => [
        name,
        [at[0] + x * c - y * s, at[1] + x * s + y * c] as Vec,
      ]),
    ),
  };
}
