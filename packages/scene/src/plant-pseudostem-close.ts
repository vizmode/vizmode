/**
 * A pseudostem herb's organs up close and cut (plant.ts, `organ` and
 * `section` on the `"pseudostem"` form).
 *
 * Up close: a leaf laid flat, from the stub of its sheath through its
 * petiole and its lamina, its parallel veins running out from the
 * midrib in a long S and its tears between them; a female and a male
 * flower, each in front of its bract, purple outside and red inside,
 * which `open` lifts away; a hand of fingers in two rows beside one
 * finger; and, for a species that sets them, its seed.
 *
 * Cut: across the pseudostem, its leaf sheaths rolled one inside the
 * next, each with a row of large air chambers, and the peduncle at the
 * middle, a frame magnifying a sheath's chambers, their diaphragms of
 * star-shaped cells and the laticifers that hold its latex; across a
 * finger, its peel (exocarp and mesocarp), its pulp and three locules
 * meeting in a Y at the axis, where its ovules lie aborted (or its
 * seeds, where it sets them); and across the lamina, the generic leaf
 * section, with a hypodermis under each epidermis.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { band, hashed, lined, oval, TAU, through } from "./plant-geom.ts";
import { filled, stroked } from "./plant-organs.ts";
import { laminaHalfWidth } from "./plant-pseudostem.ts";
import {
  cell,
  drawSection,
  many,
  PHLOEM,
  walls,
  XYLEM,
} from "./plant-sections.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

/** A frame's rim and the lines joining it to where it looks: a mid gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** A thin dark line round a pale part, so it reads on a white page. */
const EDGE = "#8a8470";

/** The page's own color, for what is open: an air chamber, a tear. */
const PAGE = { fill: "background", stroke: null, trueColor: false } as const;

/** A magnifying frame: its sky the page's, what it shows clipped to it, its rim, and lines to `from`. */
function frameOf(
  box: readonly [number, number, number, number],
  inner: Element[],
  from: Vec,
  key: string,
): Element {
  const [x0, y0, x1, y1] = box;
  const corners: Vec[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  return group({ key }, [
    path(lined(corners, true), PAGE),
    group({ clip: [x0, y0, x1, y1] }, inner),
    path(lined(corners, true), { fill: null, stroke: RIM, width: 0.012 }),
    path([...lined([from, [x0, y1]]), ...lined([from, [x0, y0]])], {
      fill: null,
      stroke: RIM,
      width: 0.008,
    }),
    filled(oval(from, 0.03, 0.03, 12), RIM),
  ]);
}

const boxOf = (pts: readonly Vec[]): Vec[] => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x);
    y1 = Math.max(y1, y);
  }
  return [
    [x0, y0],
    [x1, y1],
  ];
};

// ----- The leaf up close ------------------------------------------------------------------

/** The stub of the sheath drawn below the petiole, of the lamina's length (judged: enough to show where it rolls round the pseudostem). */
const SHEATH_STUB = 0.12;

/** A leaf laid flat, its upper face up: its sheath's stub, its petiole, its midrib and its lamina, veined and torn. */
function drawLeafClose(b: PlantBuild): Whole {
  const lf = b.leaf;
  const total = lf.length * (1 + SHEATH_STUB) + lf.petiole;
  const k = SIZE / total;
  const x0 = -SIZE / 2;
  const xs = x0 + lf.length * SHEATH_STUB * k;
  const xl = xs + lf.petiole * k;
  const L = lf.length * k;
  const W = lf.width * k;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const tones = tonesOf(lf.color);
  // The sheath's stub: broad and clasping, cut across where it left the
  // pseudostem, narrowing into the petiole.
  const sw = W * 0.16;
  const pw = Math.max(W * 0.035, 0.03);
  const sheath: Vec[] = [
    [x0, -sw / 2],
    [x0, sw / 2],
    ...through(
      [
        [x0, sw / 2],
        [lerp(x0, xs, 0.6), sw * 0.42],
        [xs, pw * 0.8],
      ],
      6,
    ),
    [xs, -pw * 0.8],
    ...through(
      [
        [xs, -pw * 0.8],
        [lerp(x0, xs, 0.6), -sw * 0.42],
        [x0, -sw / 2],
      ],
      6,
    ),
  ];
  els.push(
    group({ key: "sheath" }, [
      filled(sheath, mix(b.stem.color, "#e9edc8", 0.25)),
      filled(
        oval([x0, 0], sw * 0.12, sw / 2, 16),
        mix(b.stem.color, "#f2f0d8", 0.6),
      ),
    ]),
  );
  anchors["sheath"] = [lerp(x0, xs, 0.4), 0];
  // The petiole, a channeled stalk.
  els.push(
    filled(
      [
        [xs, pw * 0.8],
        [xl, pw * 0.9],
        [xl, -pw * 0.9],
        [xs, -pw * 0.8],
      ],
      toned(lf.color, 0.08),
      { key: "petiole" },
    ),
  );
  anchors["petiole"] = [lerp(xs, xl, 0.5), 0];
  // The lamina's two halves, the upper (lit) and the lower a shade
  // darker, as a leaf laid on a table catches the light.
  const n = 64;
  const half = (side: number): Vec[] => {
    const out: Vec[] = [];
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      out.push([xl + s * L, side * laminaHalfWidth(s, W)]);
    }
    return out;
  };
  const up = half(1);
  const down = half(-1);
  const blade: Vec[] = [...up, ...down.slice().reverse()];
  els.push(
    group({ key: "lamina" }, [
      filled([...up, [xl + L, 0], [xl, 0]], tones.base),
      filled([...down, [xl + L, 0], [xl, 0]], tones.shade),
    ]),
  );
  anchors["lamina"] = [xl + L * 0.3, W * 0.3];
  // The veins: from the midrib out to the margin in a long S, parallel
  // and unbranched, slanting toward the apex (judged: a vein runs out
  // over a twentieth of the lamina's length).
  const each = Math.max(4, Math.round(lf.veins / 2));
  const veinLines: Vec[][] = [];
  const veinAt = (s0: number, side: number): Vec[] => {
    const line: Vec[] = [];
    for (let j = 0; j <= 6; j++) {
      const v = j / 6;
      const s = s0 + 0.05 * (v + 0.25 * libm.sin(Math.PI * v));
      if (s > 0.995) {
        break;
      }
      line.push([xl + s * L, side * v * laminaHalfWidth(s, W) * 0.985]);
    }
    return line;
  };
  for (const side of [-1, 1]) {
    for (let i = 0; i < each; i++) {
      const s0 = 0.02 + (0.93 * (i + 0.5)) / each;
      const line = veinAt(s0, side);
      if (line.length > 2) {
        veinLines.push(line);
      }
    }
  }
  els.push(
    path(
      veinLines.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(lf.color, 0.14),
        width: Math.max(0.004, W * 0.004),
        key: "veins",
      },
    ),
  );
  anchors["veins"] = veinLines[Math.round(each * 0.6)]?.[4] ?? [
    xl + L * 0.6,
    -W * 0.3,
  ];
  // The tears: splits along the veins from the margin in, some to the
  // midrib, never across a vein (judged: the species' `tears`, at
  // places hashed along the lamina).
  if (lf.tears > 0) {
    const tears: Vec[][] = [];
    for (let i = 0; i < lf.tears; i++) {
      const side = hashed(i, 51) < 0.5 ? -1 : 1;
      const s0 = 0.12 + 0.7 * hashed(i, 52);
      const deep = 0.35 + 0.65 * hashed(i, 53);
      const line = veinAt(s0, side).filter((_, j) => j / 6 >= 1 - deep);
      if (line.length < 2) {
        continue;
      }
      const gap = W * 0.012;
      const left = line.map(([x, y]): Vec => [
        x - gap * (Math.abs(y) / (W / 2)),
        y,
      ]);
      const right = line.map(([x, y]): Vec => [
        x + gap * (Math.abs(y) / (W / 2)),
        y,
      ]);
      const outer = line.at(-1)!;
      tears.push([
        ...left,
        [outer[0], outer[1] + side * W * 0.01],
        ...right.reverse(),
      ]);
    }
    if (tears.length > 0) {
      els.push(
        path(
          tears.flatMap((t) => lined(t, true)),
          { ...PAGE, key: "tears" },
        ),
      );
      anchors["tears"] = tears[0]!.at(-1)!;
    }
  }
  // The midrib, raised and pale.
  els.push(
    filled(
      [
        [xl, pw * 0.9],
        [xl + L, 0],
        [xl, -pw * 0.9],
      ],
      mix(lf.color, "#e8e4b0", 0.55),
      { key: "midrib" },
    ),
  );
  anchors["midrib"] = [xl + L * 0.5, 0];
  anchors["leaf"] = anchors["lamina"]!;
  const pts = [...blade, ...sheath];
  return { els: [group({ key: "leaf" }, els)], pts, anchors };
}

// ----- The flowers up close ---------------------------------------------------------------

/**
 * A flower's parts by their shares (judged from the wild species'
 * measures, no cultivated one's being found): the compound tepal of
 * five fused 0.42 of a female flower's length, its free tepal 0.47 of
 * the compound one; a male flower's compound tepal 3.2 of its 4.9 cm.
 */
const COMPOUND_FEMALE = 0.42;
const FREE_SHARE = 0.47;
const COMPOUND_MALE = 0.65;
/** A male flower's ovary, aborted, of its length (judged). */
const MALE_OVARY = 0.22;
/** A female flower's staminodes, of its length (judged: short, without anthers). */
const STAMINODE = 0.12;

/** A bract behind a flower: an ovate scoop, its inner face red toward the eye, its purple outside showing at its rim. */
function bractOf(
  foot: Vec,
  L: number,
  Wd: number,
  tilt: number,
  b: PlantBuild,
  key: string,
): { el: Element; pts: Vec[] } {
  const out: Vec[] = [];
  const n = 20;
  const ax: Vec = [libm.sin(tilt), libm.cos(tilt)];
  const ac: Vec = [ax[1], -ax[0]];
  for (let i = 0; i <= 2 * n; i++) {
    const t = i <= n ? i / n : 2 - i / n;
    const side = i <= n ? 1 : -1;
    const hw =
      (Wd / 2) * libm.pow(libm.sin(Math.PI * clamp(t * 0.92 + 0.04)), 0.65);
    out.push([
      foot[0] + ax[0] * L * t + ac[0] * hw * side,
      foot[1] + ax[1] * L * t + ac[1] * hw * side,
    ]);
  }
  const rim = out.map(([x, y]): Vec => [
    foot[0] + (x - foot[0]) * 1.05 + ax[0] * L * 0.01,
    foot[1] + (y - foot[1]) * 1.05 + ax[1] * L * 0.01,
  ]);
  return {
    el: group({ key }, [
      filled(rim, b.flower.bractColor),
      filled(out, b.flower.bractInnerColor),
    ]),
    pts: rim,
  };
}

/** A tepal or a tube: a slender band along a line, `w0` to `w1` wide. */
const tube = (from: Vec, to: Vec, w0: number, w1: number): Vec[] =>
  band(
    [from, [lerp(from[0], to[0], 0.5), lerp(from[1], to[1], 0.5)], to],
    w0,
    w1,
  );

/** A female and a male flower, upright, each before its bract; `open` lifts the bracts away. */
function drawFlowersClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const k = (SIZE * 0.62) / fl.length;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const cream = fl.color;
  const ovaryColor = mix(b.fruit.unripe, cream, 0.3);
  const edge = (pts: Vec[], fill: string, key?: string): Element =>
    path(lined(pts, true), {
      fill,
      stroke: EDGE,
      width: 0.008,
      ...(key === undefined ? {} : { key }),
    });
  // A flower: its ovary, then its compound tepal and its free tepal
  // beside it, and what comes out of them.
  const flower = (
    x: number,
    length: number,
    ovaryShare: number,
    compoundShare: number,
    female: boolean,
  ): Element[] => {
    const y0 = -SIZE * 0.36;
    const L = length * k;
    const ow = fl.width * k * (female ? 1 : 0.7);
    const ovaryTop = y0 + L * ovaryShare;
    const ovary = tube([x, y0], [x, ovaryTop], ow * 0.8, ow);
    const ct = L * compoundShare;
    const compound = tube(
      [x - ow * 0.08, ovaryTop],
      [x - ow * 0.22, ovaryTop + ct],
      ow * 0.95,
      ow * 0.5,
    );
    // Its toothed tip: the five tepals' tips, fused below.
    const teeth: Vec[] = [];
    for (let i = 0; i <= 5; i++) {
      teeth.push([
        x - ow * 0.22 - ow * 0.25 + (ow * 0.5 * i) / 5,
        ovaryTop + ct + (i % 2 === 0 ? 0 : ow * 0.12),
      ]);
    }
    const free = tube(
      [x + ow * 0.35, ovaryTop],
      [x + ow * 0.55, ovaryTop + ct * FREE_SHARE],
      ow * 0.45,
      ow * 0.3,
    );
    const parts: Element[] = [
      edge(ovary, ovaryColor, female ? "inferiorOvary" : "ovary"),
    ];
    pts.push(...ovary, ...compound, ...free);
    const inner: Element[] = [];
    if (female) {
      const st = fl.style * k;
      const style = tube(
        [x - ow * 0.05, ovaryTop],
        [x - ow * 0.1, ovaryTop + st],
        ow * 0.16,
        ow * 0.13,
      );
      const stigma = oval(
        [x - ow * 0.1, ovaryTop + st + fl.stigma * k * 0.4],
        ow * 0.24,
        fl.stigma * k * 0.5,
        14,
      );
      const staminodes: Vec[][] = [];
      for (let i = 0; i < fl.stamens; i++) {
        const dx = (i / Math.max(1, fl.stamens - 1) - 0.5) * ow * 0.7;
        staminodes.push(
          tube(
            [x + dx, ovaryTop],
            [x + dx * 1.3, ovaryTop + L * STAMINODE],
            ow * 0.08,
            ow * 0.06,
          ),
        );
      }
      inner.push(
        edge(style, mix(cream, "#f4ecd2", 0.4), "style"),
        edge(stigma, "#e7d48a", "stigma"),
        many(staminodes, mix(cream, "#c9b98c", 0.4), "staminodes"),
      );
      pts.push(...style, ...stigma);
      anchors["style"] = [x - ow * 0.1, ovaryTop + st * 0.6];
      anchors["stigma"] = [x - ow * 0.1, ovaryTop + st + fl.stigma * k * 0.4];
      anchors["staminodes"] = [x + ow * 0.35, ovaryTop + L * STAMINODE * 0.8];
      anchors["inferiorOvary"] = [x, lerp(y0, ovaryTop, 0.5)];
      anchors["ovary"] = anchors["inferiorOvary"]!;
    } else {
      const stamens: Vec[][] = [];
      const anthers: Vec[][] = [];
      const sl = fl.filament * k;
      for (let i = 0; i < fl.stamens; i++) {
        const dx = (i / Math.max(1, fl.stamens - 1) - 0.5) * ow * 0.8;
        const top: Vec = [x + dx * 1.4, ovaryTop + sl];
        stamens.push(tube([x + dx, ovaryTop], top, ow * 0.07, ow * 0.06));
        anthers.push(
          tube([top[0], top[1] - fl.anther * k], top, ow * 0.17, ow * 0.12),
        );
      }
      inner.push(
        group({ key: "stamens" }, [
          many(stamens, mix(cream, "#f6f0dc", 0.5)),
          many(anthers, fl.antherColor, "anthers"),
        ]),
      );
      for (const a of anthers) {
        pts.push(...a);
      }
      anchors["stamens"] = [x, ovaryTop + sl * 0.5];
      anchors["anthers"] = [x + ow * 0.56, ovaryTop + sl - fl.anther * k * 0.5];
    }
    parts.push(...inner);
    parts.push(
      group({ key: "compoundTepal" }, [
        edge(compound, cream),
        stroked(teeth, toned(cream, -0.18), 0.008),
      ]),
      edge(free, mix(cream, "#fbf8ee", 0.5), "freeTepal"),
    );
    if (female) {
      anchors["compoundTepal"] = [x - ow * 0.4, ovaryTop + ct * 0.5];
      anchors["freeTepal"] = [x + ow * 0.5, ovaryTop + ct * FREE_SHARE * 0.6];
    }
    return parts;
  };
  const xf = -SIZE * 0.24;
  const xm = SIZE * 0.24;
  // The bracts, lifting back and away as the flowers open (judged: to
  // 60 degrees off the flower).
  const tilt = lerp(4, 60, smoothstep(clamp(open))) * (Math.PI / 180);
  const bl = fl.length * k * 1.15;
  const bw = fl.length * k * 0.62;
  const bf = bractOf([xf, -SIZE * 0.38], bl, bw, -tilt, b, "femaleBract");
  const bm = bractOf(
    [xm, -SIZE * 0.38],
    bl * 0.8,
    bw * 0.8,
    tilt,
    b,
    "maleBract",
  );
  pts.push(...bf.pts, ...bm.pts);
  els.push(group({ key: "bracts" }, [bf.el, bm.el]));
  anchors["bracts"] = [
    xf - libm.sin(tilt) * bl * 0.7 - bw * 0.25,
    -SIZE * 0.38 + libm.cos(tilt) * bl * 0.7,
  ];
  els.push(
    group(
      { key: "femaleFlower" },
      flower(xf, fl.length, 1 - COMPOUND_FEMALE, COMPOUND_FEMALE, true),
    ),
  );
  els.push(
    group(
      { key: "maleFlower" },
      flower(xm, fl.maleLength, MALE_OVARY, COMPOUND_MALE, false),
    ),
  );
  anchors["femaleFlower"] = [xf, -SIZE * 0.2];
  anchors["maleFlower"] = [xm, -SIZE * 0.3];
  anchors["flower"] = anchors["femaleFlower"]!;
  return { els: [group({ key: "flower" }, els)], pts, anchors };
}

// ----- The fruit up close -----------------------------------------------------------------

/** A finger's midline on the page: from its foot, out along its stalk, curving up toward its tip. */
function fingerPage(
  foot: Vec,
  out: number,
  b: PlantBuild,
  k: number,
  turn = 0,
): Vec[] {
  const fr = b.fruit;
  const line: Vec[] = [foot];
  let a = out + turn;
  let p: Vec = [
    foot[0] + libm.cos(a) * fr.stalk * k,
    foot[1] + libm.sin(a) * fr.stalk * k,
  ];
  line.push(p);
  const n = 8;
  // It curves up along its length (judged: 50 degrees over it).
  const bend = (50 * Math.PI) / 180;
  const sign = libm.cos(a) >= 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    a += (sign * bend) / n;
    p = [
      p[0] + (libm.cos(a) * fr.length * k) / n,
      p[1] + (libm.sin(a) * fr.length * k) / n,
    ];
    line.push(p);
  }
  return line;
}

/** A finger's outline about its midline: its stalk narrow, its body full, its tip blunt. */
function fingerShape(line: readonly Vec[], Wd: number): Vec[] {
  const widths = [0.28, 0.32, 0.75, 0.95, 1, 1, 0.98, 0.9, 0.7, 0.36];
  const n = line.length - 1;
  const left: Vec[] = [];
  const right: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const hw = (widths[Math.min(widths.length - 1, i)]! * Wd) / 2;
    left.push([line[i]![0] + nx * hw, line[i]![1] + ny * hw]);
    right.push([line[i]![0] - nx * hw, line[i]![1] - ny * hw]);
  }
  return [...left, ...right.reverse()];
}

/** A hand of ripe fingers in two rows on its cushion, and one finger beside it, its stalk and its floral relic. */
function drawFruitClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = (SIZE * 0.42) / (fr.length + fr.stalk);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const tones = tonesOf(fr.color);
  const line = toned(fr.color, -0.25);
  const relic = "#4a3424";
  const Wd = fr.width * k;
  // The hand: its cushion, the stub of the rachis it grew on, its
  // fingers fanned, the back row a shade darker.
  const hx = -SIZE * 0.22;
  const cushion: Vec = [hx - SIZE * 0.2, -SIZE * 0.2];
  const hand: Element[] = [];
  const m = fr.fingers;
  const rows = [Math.floor(m / 2), Math.ceil(m / 2)];
  rows.forEach((count, row) => {
    const shapes: Vec[][] = [];
    const tips: Vec[][] = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const foot: Vec = [
        cushion[0] + (t - 0.5) * Wd * 0.8,
        cushion[1] + row * Wd * 0.3,
      ];
      const fline = fingerPage(
        foot,
        lerp(-0.15, 0.55, t) - row * 0.12,
        b,
        k * (row === 0 ? 0.94 : 1),
      );
      const shape = fingerShape(fline, Wd * (row === 0 ? 0.92 : 1));
      shapes.push(shape);
      pts.push(...shape);
      const end = fline.at(-1)!;
      const dir = [end[0] - fline.at(-2)![0], end[1] - fline.at(-2)![1]];
      const d = Math.hypot(dir[0]!, dir[1]!) || 1;
      tips.push([
        end,
        [end[0] + (dir[0]! / d) * Wd * 0.3, end[1] + (dir[1]! / d) * Wd * 0.3],
      ]);
    }
    hand.push(
      path(
        shapes.flatMap((s) => lined(s, true)),
        {
          fill: row === 0 ? tones.shade : tones.base,
          stroke: line,
          width: 0.01,
        },
      ),
      path(
        tips.flatMap((t) => lined(t)),
        { fill: null, stroke: relic, width: Wd * 0.22, cap: "round" },
      ),
    );
  });
  const crown = oval(cushion, Wd * 0.75, Wd * 0.45, 16);
  // The stub of the rachis it was cut from.
  const stub = band(
    [
      [cushion[0] - Wd * 0.9, cushion[1] - Wd * 0.2],
      [cushion[0] - Wd * 0.2, cushion[1] - Wd * 0.05],
    ],
    Wd * 0.7,
    Wd * 0.8,
  );
  hand.unshift(filled(stub, mix(b.stem.color, "#c8b285", 0.5)));
  pts.push(...stub);
  hand.push(filled(crown, mix(fr.unripe, fr.color, 0.4)));
  pts.push(...crown);
  els.push(group({ key: "hand" }, hand));
  anchors["hand"] = [cushion[0] + SIZE * 0.12, cushion[1] + SIZE * 0.12];
  // The finger alone, larger, laid on its side.
  const fx = SIZE * 0.08;
  const fk = k * 1.15;
  const fline = fingerPage([fx, -SIZE * 0.08], -0.25, b, fk);
  const shape = fingerShape(fline, fr.width * fk);
  const stalkEnd = fline[1]!;
  const stalk = band(
    [fline[0]!, stalkEnd],
    fr.width * fk * 0.3,
    fr.width * fk * 0.32,
  );
  const end = fline.at(-1)!;
  const prev = fline.at(-2)!;
  const d = Math.hypot(end[0] - prev[0], end[1] - prev[1]) || 1;
  const tip: Vec = [
    end[0] + ((end[0] - prev[0]) / d) * fr.width * fk * 0.3,
    end[1] + ((end[1] - prev[1]) / d) * fr.width * fk * 0.3,
  ];
  // Its ridges: a finger is angled, four or five faces round.
  const ridge = fline
    .slice(2, -1)
    .map(([x, y]): Vec => [x, y + fr.width * fk * 0.12]);
  els.push(
    group({ key: "finger" }, [
      filled(shape, tones.base, { key: "peel" }),
      filled(
        fingerShape(
          fline.map(([x, y]): Vec => [x, y + fr.width * fk * 0.18]),
          fr.width * fk * 0.45,
        ),
        tones.lit,
        { opacity: 0.6 },
      ),
      stroked(ridge, toned(fr.color, -0.12), 0.008),
      path(lined(shape, true), { fill: null, stroke: line, width: 0.01 }),
      filled(stalk, mix(fr.unripe, "#8a7a3a", 0.4), { key: "pedicel" }),
      stroked([end, tip], relic, fr.width * fk * 0.3, { key: "floralRelic" }),
    ]),
  );
  pts.push(...shape, tip);
  anchors["finger"] = fline[5]!;
  anchors["peel"] = fline[6]!;
  anchors["pedicel"] = [
    (fline[0]![0] + stalkEnd[0]) / 2,
    (fline[0]![1] + stalkEnd[1]) / 2,
  ];
  anchors["floralRelic"] = tip;
  anchors["fruit"] = anchors["finger"]!;
  return { els: [group({ key: "fruit" }, els)], pts, anchors };
}

/** An angular seed, its hard, wrinkled coat (for a species that sets seed). */
function drawSeedClose(b: PlantBuild): Whole {
  const s = b.seed;
  const k = (SIZE * 0.5) / Math.max(s.length, s.width);
  const pts: Vec[] = [];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + 0.3;
    const r = 0.5 + 0.12 * hashed(i, 61);
    pts.push([libm.cos(a) * s.width * k * r, libm.sin(a) * s.length * k * r]);
  }
  const tones = tonesOf(s.color);
  const wrinkles: Vec[][] = [0, 1, 2].map((i) => [
    [-s.width * k * 0.25, (i - 1) * s.length * k * 0.18],
    [0, (i - 1) * s.length * k * 0.18 + s.length * k * 0.05],
    [s.width * k * 0.25, (i - 1) * s.length * k * 0.18],
  ]);
  return {
    els: [
      group({ key: "seed" }, [
        filled(pts, tones.base),
        path(
          wrinkles.flatMap((l) => lined(l)),
          { fill: null, stroke: tones.shade, width: 0.02 },
        ),
        filled(
          oval(
            [0, -s.length * k * 0.42],
            s.width * k * 0.12,
            s.length * k * 0.06,
            10,
          ),
          "#d8c8a0",
          { key: "hilum" },
        ),
      ]),
    ],
    pts,
    anchors: { seed: [s.width * k * 0.2, 0], hilum: [0, -s.length * k * 0.42] },
  };
}

/** An organ up close. */
export function drawPseudostemOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
): Whole {
  switch (organ) {
    case "leaf":
      return drawLeafClose(b);
    case "flower":
      return drawFlowersClose(b, st.open);
    case "fruit":
      return drawFruitClose(b);
    case "seed":
      return drawSeedClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

// ----- Cut --------------------------------------------------------------------------------

/**
 * The colors of the sheaths across a pseudostem, outer to inner: the
 * outer green, the middle pale yellow-brown, the inner paler, and the
 * core white (after the measured cultivar's sheaths, their colors
 * judged from its words).
 */
const SHEATH_OUTER = "#7f9a4a";
const SHEATH_MIDDLE = "#d9cc9a";
const SHEATH_INNER = "#ece6c8";
const CORE = "#f4f1e2";
/** A partition's color between air chambers, and a laticifer's latex (judged: its sap clear to milky, browning in air). */
const PARTITION = "#cfc69a";
const LATEX = "#8a5a3a";

/** The pseudostem cut across: its sheaths, their air chambers, the peduncle at the middle; a frame magnifying a sheath. */
function stemCut(b: PlantBuild): Whole {
  const n = b.stem.sheaths;
  const R = SIZE * 0.32;
  const c: Vec = [-SIZE * 0.22, 0];
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The peduncle's share of the radius at the middle (judged: the
  // flowering stem inside the youngest sheaths).
  const core = 0.16;
  const ring = (1 - core) / n;
  const sheaths: Element[] = [];
  const chambers: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const t = i / Math.max(1, n - 1);
    const r1 = R * (1 - i * ring);
    const r0 = R * (1 - (i + 1) * ring);
    const color =
      t < 0.4
        ? mix(SHEATH_OUTER, SHEATH_MIDDLE, smoothstep(t / 0.4))
        : mix(SHEATH_MIDDLE, SHEATH_INNER, smoothstep((t - 0.4) / 0.6));
    // Each sheath wraps round the next, its two margins overlapping on
    // one side: drawn as a ring whose seam turns with each sheath.
    const seam = i * 2.4;
    const outer = oval(c, r1, r1, 72, seam);
    const inner = oval(c, r0 + R * ring * 0.08, r0 + R * ring * 0.08, 72, seam);
    sheaths.push(
      path([...lined(outer, true), ...lined(inner.slice().reverse(), true)], {
        fill: color,
        stroke: null,
      }),
    );
    // Its row of air chambers between its two faces, parted by walls.
    const mid = (r0 + r1) / 2;
    const h = (r1 - r0) * 0.62;
    const count = Math.max(6, Math.round((TAU * mid) / (h * 2.6)));
    for (let j = 0; j < count; j++) {
      const a0 = seam + (j / count) * TAU;
      const a1 = seam + ((j + 0.78) / count) * TAU;
      if (j === 0) {
        continue;
      }
      const shape: Vec[] = [];
      for (let q = 0; q <= 4; q++) {
        const a = lerp(a0, a1, q / 4);
        shape.push([
          c[0] + libm.cos(a) * (mid + h / 2),
          c[1] + libm.sin(a) * (mid + h / 2),
        ]);
      }
      for (let q = 4; q >= 0; q--) {
        const a = lerp(a0, a1, q / 4);
        shape.push([
          c[0] + libm.cos(a) * (mid - h / 2),
          c[1] + libm.sin(a) * (mid - h / 2),
        ]);
      }
      chambers.push(shape);
    }
  }
  els.push(group({ key: "sheaths" }, sheaths));
  els.push(
    path(
      chambers.flatMap((s) => lined(s, true)),
      { ...PAGE, key: "airChambers" },
    ),
  );
  anchors["sheaths"] = [c[0] - R * 0.92, c[1] + R * 0.25];
  anchors["sheath"] = anchors["sheaths"]!;
  anchors["airChambers"] = [c[0] + R * 0.6, c[1] - R * 0.5];
  // The peduncle at the middle, its bundles scattered.
  const rc = R * core;
  const bundles: Vec[][] = [];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39996;
    const r = rc * 0.85 * Math.sqrt((i + 0.5) / 26);
    bundles.push(
      oval(
        [c[0] + libm.cos(a) * r, c[1] + libm.sin(a) * r],
        rc * 0.07,
        rc * 0.07,
        8,
      ),
    );
  }
  els.push(
    group({ key: "peduncle" }, [
      filled(oval(c, rc, rc, 40), CORE),
      many(bundles, toned(PARTITION, -0.25)),
    ]),
  );
  anchors["peduncle"] = c;
  // A frame magnifying a piece of an outer sheath: its outer and inner
  // epidermis, the bundles under its outer face, its air chambers, some
  // crossed by a diaphragm of star-shaped cells, and laticifers in the
  // walls between them.
  const from: Vec = [
    c[0] + R * (1 - ring * 2.5) * 0.7,
    c[1] + R * (1 - ring * 2.5) * 0.7,
  ];
  const box: [number, number, number, number] = [
    SIZE * 0.2,
    -SIZE * 0.26,
    SIZE * 0.72,
    SIZE * 0.26,
  ];
  const [x0, y0, x1, y1] = box;
  const inner: Element[] = [];
  const bw = x1 - x0;
  const top = y1 - bw * 0.06;
  const bottom = y0 + bw * 0.06;
  inner.push(
    filled(
      [
        [x0, bottom],
        [x1, bottom],
        [x1, top],
        [x0, top],
      ],
      mix(SHEATH_OUTER, SHEATH_MIDDLE, 0.5),
    ),
  );
  // Epidermis rows on both faces.
  const epi = (yy: number, h: number): Vec[][] => {
    const cells: Vec[][] = [];
    for (let x = x0; x < x1; x += h * 1.4) {
      cells.push(cell(x, yy, h * 1.3, h, h * 0.25));
    }
    return cells;
  };
  const eh = bw * 0.035;
  const epiCells = [...epi(top - eh, eh), ...epi(bottom, eh)];
  inner.push(
    group({ key: "epidermis" }, [
      many(epiCells, mix(SHEATH_OUTER, "#f0f2e0", 0.5)),
      walls(epiCells, toned(SHEATH_OUTER, -0.1), 0.006),
    ]),
  );
  // The chambers: four across, walls between, a diaphragm in two.
  const cw = bw / 4;
  const ct = top - eh - bw * 0.1;
  const cb = bottom + eh + bw * 0.04;
  const air: Vec[][] = [];
  const diaphragms: Element[] = [];
  const lat: Vec[][] = [];
  for (let j = 0; j < 4; j++) {
    const ax0 = x0 + j * cw + cw * 0.08;
    const ax1 = x0 + (j + 1) * cw - cw * 0.08;
    air.push(cell(ax0, cb, ax1 - ax0, ct - cb, cw * 0.18));
    if (j % 2 === 1) {
      // A diaphragm: star-shaped cells, their arms touching, air between.
      const stars: Vec[][] = [];
      const ys = (ct + cb) / 2;
      const rs = cw * 0.11;
      for (let q = 0; q < 3; q++) {
        const sx = lerp(ax0, ax1, (q + 0.5) / 3);
        const star: Vec[] = [];
        for (let a = 0; a < 12; a++) {
          const rr = a % 2 === 0 ? rs : rs * 0.38;
          const an = (a / 12) * TAU + q * 0.4;
          star.push([sx + libm.cos(an) * rr, ys + libm.sin(an) * rr * 1.2]);
        }
        stars.push(star);
      }
      diaphragms.push(
        group({}, [
          many(stars, mix(SHEATH_MIDDLE, "#f4f0dc", 0.5)),
          walls(stars, toned(PARTITION, -0.2), 0.005),
        ]),
      );
    }
    // A laticifer in the wall after this chamber: a row of dark cells.
    if (j < 3) {
      const lx = x0 + (j + 1) * cw;
      lat.push(
        cell(
          lx - cw * 0.04,
          lerp(cb, ct, 0.25),
          cw * 0.08,
          (ct - cb) * 0.5,
          cw * 0.03,
        ),
      );
    }
  }
  inner.push(
    path(
      air.flatMap((s) => lined(s, true)),
      { ...PAGE, key: "airChambers" },
    ),
  );
  inner.push(group({ key: "diaphragms" }, diaphragms));
  inner.push(many(lat, LATEX, "laticifers"));
  // Bundles under the outer face: xylem over phloem, a cap of fibers.
  const bundleEls: Element[] = [];
  for (let j = 0; j < 4; j++) {
    const bx = x0 + (j + 0.5) * cw;
    const by = top - eh - bw * 0.05;
    const r = bw * 0.03;
    bundleEls.push(
      filled(
        oval([bx, by + r * 0.6], r * 1.2, r * 0.7, 12),
        toned(PARTITION, -0.15),
      ),
      filled(oval([bx, by], r * 0.55, r * 0.45, 10), XYLEM),
      filled(oval([bx, by - r * 0.55], r * 0.6, r * 0.4, 10), PHLOEM),
    );
  }
  inner.push(group({ key: "bundles" }, bundleEls));
  els.push(frameOf(box, inner, from, "magnified"));
  anchors["epidermis"] = [x0 + bw * 0.15, top - eh / 2];
  anchors["diaphragms"] = [x0 + cw * 1.5, (ct + cb) / 2];
  anchors["laticifers"] = [x0 + cw * 2, lerp(cb, ct, 0.5)];
  anchors["bundles"] = [x0 + cw * 2.5, top - eh - bw * 0.05];
  anchors["stem"] = c;
  anchors["pseudostem"] = c;
  const pts: Vec[] = [
    [c[0] - R, c[1] - R],
    [c[0] + R, c[1] + R],
    [x0, y0],
    [x1, y1],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/** Specks along the axis where the ovules aborted, or the seeds where they set (judged: their size and their places). */
const SPECK = "#7a5634";

/** A finger cut across: its peel, its pulp, three locules meeting in a Y, its aborted ovules (or its seeds); a frame magnifying the peel. */
function fruitCut(b: PlantBuild): Whole {
  const fr = b.fruit;
  const R = SIZE * 0.3;
  const k = R / (fr.width / 2);
  const c: Vec = [-SIZE * 0.2, 0];
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // A rounded five-angled outline: a finger has four or five faces.
  const outline = (r: number): Vec[] => {
    const out: Vec[] = [];
    for (let i = 0; i < 80; i++) {
      const a = (i / 80) * TAU + Math.PI / 2;
      const f = 1 - 0.045 * libm.cos(5 * (a - Math.PI / 2)) * -1;
      out.push([c[0] + libm.cos(a) * r * f, c[1] + libm.sin(a) * r * f]);
    }
    return out;
  };
  const ripe = fr.color;
  const peel = Math.max(fr.peel * k, 0.04);
  const exo = peel * 0.15;
  els.push(
    group({ key: "peel" }, [
      filled(outline(R), ripe, { key: "exocarp" }),
      filled(outline(R - exo), mix(ripe, "#f4ecd0", 0.65), { key: "mesocarp" }),
    ]),
  );
  els.push(filled(outline(R - peel), fr.inner, { key: "pulp" }));
  anchors["exocarp"] = [c[0] + R * 0.99, c[1]];
  anchors["mesocarp"] = [
    c[0] - (R - peel * 0.5) * 0.7,
    c[1] + (R - peel * 0.5) * 0.7,
  ];
  anchors["peel"] = [
    c[0] - (R - peel * 0.5) * 0.7,
    c[1] - (R - peel * 0.5) * 0.7,
  ];
  anchors["pulp"] = [c[0] + R * 0.35, c[1] + R * 0.3];
  // Bundles in the peel's mesocarp, a ring of them.
  const pb: Vec[][] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU;
    const r = R - peel * 0.55;
    pb.push(
      oval(
        [c[0] + libm.cos(a) * r, c[1] + libm.sin(a) * r],
        peel * 0.12,
        peel * 0.12,
        8,
      ),
    );
  }
  els.push(many(pb, toned(ripe, -0.2)));
  // The three locules: thin lines from the axis, a Y, the pulp grown
  // into them from their walls.
  const arms: Vec[][] = [0, 1, 2].map((i) => {
    const a = Math.PI / 2 + (i * TAU) / 3;
    return [c, [c[0] + libm.cos(a) * R * 0.28, c[1] + libm.sin(a) * R * 0.28]];
  });
  els.push(
    path(
      arms.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(fr.inner, -0.18),
        width: 0.018,
        cap: "round",
        key: "locules",
      },
    ),
  );
  anchors["locules"] = arms[1]![1]!;
  // The ovules along each locule's inner angle: aborted, dark specks;
  // or seeds where the species sets them.
  const seeded = fr.seeds > 0;
  const specks: Vec[][] = [];
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * TAU) / 3 + Math.PI / 3;
    for (let j = 0; j < 2; j++) {
      const r = R * (0.08 + j * 0.09);
      const p: Vec = [
        c[0] + libm.cos(a + (j - 0.5) * 0.4) * r,
        c[1] + libm.sin(a + (j - 0.5) * 0.4) * r,
      ];
      const s = seeded ? (b.seed.length * k) / 2 : R * 0.025;
      specks.push(oval(p, s, s * (seeded ? 0.8 : 0.7), 10, a));
    }
  }
  els.push(
    many(
      specks,
      seeded ? b.seed.color : SPECK,
      seeded ? "seeds" : "abortedOvules",
    ),
  );
  anchors[seeded ? "seeds" : "abortedOvules"] = specks[0]![0]!;
  // A frame magnifying the peel: the epidermis outside, the exocarp's
  // small cells, the mesocarp's larger ones with a bundle and a
  // laticifer, and the pulp's starchy cells inside.
  const from: Vec = [c[0] + R - peel * 0.5, c[1]];
  const box: [number, number, number, number] = [
    SIZE * 0.22,
    -SIZE * 0.24,
    SIZE * 0.74,
    SIZE * 0.24,
  ];
  const [x0, y0, x1, y1] = box;
  const fw = x1 - x0;
  const fh = y1 - y0;
  const inner: Element[] = [];
  const outerY = y1 - fh * 0.06;
  const exoH = fh * 0.12;
  const mesoH = fh * 0.5;
  const rows = (
    yTop: number,
    h: number,
    size: number,
    fill: string,
    key: string,
  ): Element => {
    const cells: Vec[][] = [];
    for (let y = yTop - size; y > yTop - h - size * 0.3; y -= size) {
      for (
        let x = x0 + (Math.round((yTop - y) / size) % 2) * size * 0.4;
        x < x1;
        x += size * 1.1
      ) {
        cells.push(cell(x, y, size * 1.02, size * 0.94, size * 0.25));
      }
    }
    return group({ key }, [
      many(cells, fill),
      walls(cells, toned(fill, -0.18), 0.005),
    ]);
  };
  inner.push(
    rows(outerY, exoH, fh * 0.035, mix(ripe, "#fff6c8", 0.2), "exocarp"),
  );
  inner.push(
    rows(
      outerY - exoH,
      mesoH,
      fh * 0.07,
      mix(ripe, "#f4ecd0", 0.65),
      "mesocarp",
    ),
  );
  inner.push(rows(outerY - exoH - mesoH, fh, fh * 0.1, fr.inner, "pulp"));
  const bx = x0 + fw * 0.6;
  const by = outerY - exoH - mesoH * 0.5;
  inner.push(
    group({ key: "bundles" }, [
      filled(oval([bx, by], fw * 0.06, fh * 0.06, 14), toned(ripe, -0.1)),
      filled(oval([bx, by + fh * 0.015], fw * 0.03, fh * 0.025, 10), XYLEM),
      filled(oval([bx, by - fh * 0.025], fw * 0.035, fh * 0.02, 10), PHLOEM),
    ]),
  );
  inner.push(
    filled(
      cell(x0 + fw * 0.25, by - fh * 0.03, fw * 0.15, fh * 0.035, fh * 0.015),
      LATEX,
      { key: "laticifers" },
    ),
  );
  inner.push(
    stroked(
      [
        [x0, outerY],
        [x1, outerY],
      ],
      toned(ripe, -0.3),
      fh * 0.012,
    ),
  );
  els.push(frameOf(box, inner, from, "magnified"));
  anchors["laticifers"] = [x0 + fw * 0.32, by - fh * 0.012];
  anchors["bundles"] = [bx, by];
  anchors["fruit"] = c;
  anchors["finger"] = c;
  const pts: Vec[] = [...boxOf(outline(R * 1.05)), [x0, y0], [x1, y1]];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/** An organ of a pseudostem herb cut across. */
export function pseudostemCut(organ: Organ, b: PlantBuild): Whole {
  switch (organ) {
    case "stem":
      return stemCut(b);
    case "fruit":
      return fruitCut(b);
    case "leaf":
      return drawSection("leaf", b);
    default:
      throw new RenderError(
        `a pseudostem herb's ${organ} is not cut here`,
        "section",
      );
  }
}
