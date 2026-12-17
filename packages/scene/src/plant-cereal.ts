/**
 * The small-grain cereals on the grass form (plant-grass.ts): a grass
 * whose flowers and grains are in one head at the top of each culm,
 * not maize's tassel above and ear in an axil. Wheat's head is a spike,
 * its spikelets stalkless in two ranks up a zigzag rachis, each of
 * several florets, awned or not; rice's is a panicle, its spikelets of
 * one floret each on branching stalks, nodding as the grains fill.
 *
 * Here: the head on the whole plant, as it grows, flowers and ripens;
 * up close a spikelet in flower, the ripe head, and the grain, wheat's
 * with its crease, rice's in its hull beside the grain out of it; cut,
 * the hollow culm and its two rings of bundles.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import { DEG, hashed, lined, oval, TAU, through } from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, stroked } from "./plant-organs.ts";
import { many, PHLOEM, walls, XYLEM } from "./plant-sections.ts";
import type { PlantBuild } from "./plant-types.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

/** A ripe head's straw gold, toward which a head turns as it dries. */
const RIPE = "#d6b464";

/** The organ's largest measure in the drawing, in units. */
const SIZE = 4;

/** A direction on the page `a` radians from straight up, toward +x. */
const dir = (a: number): Vec => [libm.sin(a), libm.cos(a)];

const at = (p: Vec, d: Vec, s: number): Vec => [
  p[0] + d[0] * s,
  p[1] + d[1] * s,
];

/** A head's state on the plant: how grown out of its sheath, shedding pollen, filled and dried. */
export interface HeadState {
  readonly grown: number;
  readonly shed: number;
  readonly fill: number;
  readonly dry: number;
}

/**
 * A spike on the page from `p0`, `k` units a centimeter: its spikelets
 * alternate up the rachis in two ranks, broad face to the viewer, each
 * angled out from it and overlapping the next; awns from their tips;
 * anthers hanging from their sides while it flowers. A ripe spike, its
 * grains heavy, leans a little.
 */
function spikeOf(b: PlantBuild, p0: Vec, k: number, s: HeadState): Drawn {
  const fl = b.flower;
  const L = fl.length * s.grown * k;
  const n = Math.max(2, fl.spikelets);
  const sl = fl.width * k * lerp(0.6, 1, s.grown);
  const sw = sl * 0.58;
  const lean = (4 + 10 * s.fill) * DEG;
  const d = dir(lean);
  const color = mix(fl.color, RIPE, s.dry);
  const back: Vec[][] = [];
  const front: Vec[][] = [];
  const awns: Vec[][] = [];
  const anthers: Vec[][] = [];
  const pts: Vec[] = [p0];
  const rachis: Vec[] = [p0, at(p0, d, L)];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const side = i % 2 === 0 ? 1 : -1;
    const f = 0.78 + 0.22 * libm.sin(Math.PI * u);
    const base = at(p0, d, L * u);
    const a = lean + side * 24 * DEG;
    const c = at(base, dir(a), sl * 0.5 * f);
    const shape = oval(c, sw * 0.5 * f, sl * 0.5 * f, 10, -a);
    (side > 0 ? front : back).push(shape);
    pts.push(...shape);
    const tip = at(base, dir(a), sl * f);
    if (fl.awn > 0) {
      for (const da of [-5, 4]) {
        const e = at(
          tip,
          dir(a + side * da * DEG),
          fl.awn * k * s.grown * (da < 0 ? 1 : 0.85),
        );
        awns.push([tip, e]);
        pts.push(e);
      }
    }
    if (s.shed > 0 && hashed(i, 7) < 0.75) {
      const side2 = at(c, dir(a + side * 90 * DEG), sw * 0.45 * f);
      anthers.push([
        side2,
        [side2[0] + side * sw * 0.1, side2[1] - sl * 0.35 * s.shed],
      ]);
    }
  }
  const els: Element[] = [
    stroked(rachis, toned(color, -0.15), Math.max(sw * 0.12, 0.003), {
      key: "rachis",
    }),
  ];
  els.push(
    path(
      back.flatMap((q) => lined(q, true)),
      { fill: toned(color, -0.1), stroke: null },
    ),
    path(
      front.flatMap((q) => lined(q, true)),
      { key: "headSpikelets", fill: color, stroke: null },
    ),
  );
  if (awns.length > 0) {
    els.push(
      path(
        awns.flatMap((q) => lined(q)),
        {
          key: "awns",
          fill: null,
          stroke: toned(color, -0.05),
          width: Math.max(sw * 0.05, 0.002),
          cap: "round",
        },
      ),
    );
  }
  if (anthers.length > 0) {
    els.push(
      path(
        anthers.flatMap((q) => lined(q)),
        {
          key: "anthers",
          fill: null,
          stroke: fl.antherColor,
          width: Math.max(sw * 0.16, 0.003),
          cap: "round",
        },
      ),
    );
  }
  return { els: [group({ key: "spike" }, els)], pts, near: 0 };
}

/**
 * A panicle on the page from `p0`: its axis rising and arching over,
 * the more as its grains fill; its branches off it alternately, hanging
 * the more with it; its spikelets along each branch, single and narrow,
 * pointing along it; anthers hanging from them while it flowers.
 */
function panicleOf(b: PlantBuild, p0: Vec, k: number, s: HeadState): Drawn {
  const fl = b.flower;
  const L = fl.length * s.grown * k;
  const droop = lerp(0.1, 1, s.fill);
  const m = 16;
  const axis: Vec[] = [p0];
  const heading: number[] = [];
  let p = p0;
  for (let j = 0; j < m; j++) {
    const u = (j + 0.5) / m;
    const a = 6 * DEG + droop * 150 * DEG * libm.pow(u, 1.4);
    heading.push(a);
    p = at(p, dir(a), L / m);
    axis.push(p);
  }
  const color = mix(fl.color, RIPE, s.dry);
  const nb = Math.max(2, fl.parts);
  const per = Math.max(1, Math.round(fl.spikelets / nb));
  const sl = fl.width * k * lerp(0.6, 1, s.grown);
  const sw = sl * 0.4;
  const branches: Vec[][] = [];
  const spikelets: Vec[][] = [];
  const anthers: Vec[][] = [];
  const awns: Vec[][] = [];
  const pts: Vec[] = [...axis];
  for (let j = 0; j < nb; j++) {
    const v = nb === 1 ? 0 : j / (nb - 1);
    const i = Math.min(m - 1, Math.floor(lerp(0.04, 0.8, v) * m));
    const from = axis[i]!;
    const side = j % 2 === 0 ? 1 : -1;
    const a0 = heading[i]! + side * 34 * DEG;
    const len = L * lerp(0.42, 0.18, v);
    const line: Vec[] = [from];
    let q = from;
    const steps = 6;
    for (let t = 0; t < steps; t++) {
      const w = (t + 0.5) / steps;
      // Hanging the more toward its tip as the head grows heavy.
      const a = lerp(a0, side > 0 ? 175 * DEG : -175 * DEG, droop * 0.85 * w);
      q = at(q, dir(a), len / steps);
      line.push(q);
    }
    branches.push(line);
    pts.push(...line);
    for (let t = 0; t < per; t++) {
      const w = lerp(0.12, 1, (t + 0.5) / per);
      const idx = Math.min(steps - 1, Math.floor(w * steps));
      const a0b = line[idx]!;
      const a1b = line[idx + 1]!;
      const f = w * steps - idx;
      const base: Vec = [lerp(a0b[0], a1b[0], f), lerp(a0b[1], a1b[1], f)];
      const ha = libm.atan2(a1b[0] - a0b[0], a1b[1] - a0b[1]);
      const off = (t % 2 === 0 ? 1 : -1) * 22 * DEG;
      const c = at(base, dir(ha + off), sl * 0.45);
      const shape = oval(c, sw * 0.5, sl * 0.5, 8, -(ha + off));
      spikelets.push(shape);
      pts.push(...shape);
      if (fl.awn > 0) {
        const tip = at(base, dir(ha + off), sl * 0.95);
        awns.push([tip, at(tip, dir(ha + off), fl.awn * k * s.grown)]);
      }
      if (s.shed > 0 && hashed(j * 31 + t, 9) < 0.5) {
        const tip = at(base, dir(ha + off), sl * 0.8);
        anthers.push([tip, [tip[0], tip[1] - sl * 0.4 * s.shed]]);
      }
    }
  }
  const width = Math.max(sw * 0.14, 0.002);
  const els: Element[] = [
    path([...lined(axis), ...branches.flatMap((q) => lined(q))], {
      key: "branches",
      fill: null,
      stroke: toned(color, -0.12),
      width,
      cap: "round",
      join: "round",
    }),
    many(spikelets, color, "headSpikelets"),
  ];
  if (awns.length > 0) {
    els.push(
      path(
        awns.flatMap((q) => lined(q)),
        {
          key: "awns",
          fill: null,
          stroke: toned(color, -0.05),
          width: width * 0.5,
          cap: "round",
        },
      ),
    );
  }
  if (anthers.length > 0) {
    els.push(
      path(
        anthers.flatMap((q) => lined(q)),
        {
          key: "anthers",
          fill: null,
          stroke: fl.antherColor,
          width: width * 1.2,
          cap: "round",
        },
      ),
    );
  }
  return { els: [group({ key: "panicle" }, els)], pts, near: 0 };
}

/** A cereal's head at the top of its culm, at `p0` on the page. */
export function drawCerealHead(
  w: View,
  b: PlantBuild,
  p0: Vec,
  s: HeadState,
): Drawn {
  return b.flower.inflorescence === "panicle"
    ? panicleOf(b, p0, w.k, s)
    : spikeOf(b, p0, w.k, s);
}

/** The ripe head up close: every spikelet full, dried to gold. */
export function drawHeadClose(b: PlantBuild): Whole {
  const fl = b.flower;
  const panicle = fl.inflorescence === "panicle";
  const reach = panicle ? fl.length * 0.9 : fl.length + fl.awn;
  const k = SIZE / reach;
  const p0: Vec = panicle ? [-SIZE * 0.3, 0] : [0, -SIZE / 2];
  const ripe: HeadState = { grown: 1, shed: 0, fill: 1, dry: 1 };
  const d = panicle ? panicleOf(b, p0, k, ripe) : spikeOf(b, p0, k, ripe);
  const stalk: Vec[] = [[p0[0], p0[1] - SIZE * 0.12], p0];
  const ps = d.pts;
  return {
    els: [
      group({ key: "fruit" }, [
        stroked(stalk, mix(b.stem.color, RIPE, 0.7), b.stem.width * k * 0.12, {
          key: "stem",
        }),
        ...d.els,
      ]),
    ],
    pts: [...ps, ...stalk],
    anchors: {
      headSpikelets: ps[Math.floor(ps.length * 0.45)]!,
      grain: ps[Math.floor(ps.length * 0.7)]!,
    },
  };
}

/** A feathery stigma from `from`, heading `a`: a stalk branched with fine hairs, to catch pollen in the wind. */
function feather(from: Vec, a: number, len: number): Vec[][] {
  const end = at(from, dir(a), len);
  const out: Vec[][] = [[from, end]];
  for (let i = 1; i < 8; i++) {
    const p = at(from, dir(a), (len * i) / 8);
    for (const s of [-1, 1]) {
      out.push([p, at(p, dir(a + s * 55 * DEG), len * 0.16)]);
    }
  }
  return out;
}

/**
 * A spikelet in flower up close. Wheat's: two glumes at its base, its
 * florets up the short rachilla above them, alternate, each a lemma,
 * awned or not, round its palea, gaping as it flowers to let out three
 * anthers on their filaments and two feathery stigmas. Rice's: a single
 * floret, its lemma and palea the hull, two small sterile lemmas below
 * it, six anthers hanging out as it opens.
 */
export function drawSpikeletClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const florets = Math.max(1, fl.florets);
  const one = florets === 1;
  const sl = fl.width;
  // Awns many times the spikelet's length are cut short at the
  // drawing's edge, as a botanical plate draws them: the ripe head up
  // close shows them whole.
  const awn = Math.min(fl.awn, sl * 0.9);
  const reach = sl * (one ? 1.6 : 1.5) + awn;
  const k = SIZE / reach;
  const S = sl * k;
  const y0 = -SIZE * 0.42;
  const color = fl.color;
  const t = tonesOf(color);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  const awns: Vec[][] = [];
  const filaments: Vec[][] = [];
  const anthers: Vec[][] = [];
  const stigmas: Vec[][] = [];
  const stamens = Math.max(1, fl.stamens);
  // A floret's boat: its lemma (or a glume) seen from the side, base at `p`.
  const boat = (p: Vec, a: number, L: number, W: number): Vec[] =>
    through(
      [
        [0, 0],
        [W * 0.5, L * 0.25],
        [W * 0.42, L * 0.7],
        [W * 0.08, L],
        [-W * 0.3, L * 0.72],
        [-W * 0.45, L * 0.3],
      ].map(([x, y]) => {
        const [c, s] = [libm.cos(-a), libm.sin(-a)];
        return [p[0] + x! * c - y! * s, p[1] + x! * s + y! * c] as Vec;
      }),
      4,
      true,
    );
  const flower = (base: Vec, a: number, L: number, out: number): void => {
    // Anthers on their filaments out of the gape, hanging; the stigmas
    // out at its sides.
    if (open <= 0) {
      return;
    }
    const gape = at(base, dir(a), L * 0.75);
    for (let i = 0; i < stamens; i++) {
      const sp = (i - (stamens - 1) / 2) / Math.max(1, stamens - 1);
      // Out of the gape and hanging, spread either side of it.
      const fe: Vec = [
        gape[0] + out * S * 0.25 + sp * S * 1.1,
        gape[1] - S * (0.1 + 0.25 * open) - Math.abs(sp) * S * 0.15,
      ];
      filaments.push([gape, fe]);
      const al = fl.anther * k;
      anthers.push(oval([fe[0], fe[1] - al * 0.5], al * 0.16, al * 0.5, 10));
    }
    for (const s of [-1, 1]) {
      stigmas.push(
        ...feather(
          at(base, dir(a), L * 0.45),
          a + s * 70 * DEG,
          S * 0.28 * open,
        ),
      );
    }
  };
  if (one) {
    // Rice: the sterile lemmas, then the hull.
    const base: Vec = [0, y0];
    const sterile = [-1, 1].map((s) =>
      boat([s * S * 0.08, y0 - S * 0.02], s * 14 * DEG, S * 0.28, S * 0.1),
    );
    els.push(many(sterile, toned(color, -0.08), "sterileLemmas"));
    const gap = open * 14 * DEG;
    const palea = boat(base, -gap, S, S * 0.34);
    const lemma = boat(base, gap * 0.4, S, S * 0.42);
    els.push(filled(palea, toned(color, -0.1), { key: "palea" }));
    els.push(filled(lemma, color, { key: "lemma" }));
    const ribs: Vec[][] = [-0.12, 0, 0.12].map((x) => [
      at(base, dir(gap * 0.4), S * 0.08),
      [base[0] + x * S + gap * 0.4 * S * 0.9, base[1] + S * 0.92],
    ]);
    els.push(
      path(
        ribs.flatMap((r) => lined(r)),
        { fill: null, stroke: t.shade, width: S * 0.012, cap: "round" },
      ),
    );
    if (fl.awn > 0) {
      awns.push([
        at(base, dir(gap * 0.4), S),
        at(base, dir(gap * 0.4), S + fl.awn * k),
      ]);
    }
    flower(base, 0, S, 1);
    pts.push(...palea, ...lemma, ...sterile.flat());
    anchors["lemma"] = at(base, dir(gap * 0.4 + 10 * DEG), S * 0.5);
    anchors["palea"] = at(base, dir(-gap - 14 * DEG), S * 0.55);
    anchors["sterileLemmas"] = sterile[0]![3]!;
  } else {
    // Wheat: two glumes, the florets above them.
    const glumes = [-1, 1].map((s) =>
      boat([s * S * 0.12, y0], s * 12 * DEG, S * 0.78, S * 0.42),
    );
    const shown = Math.min(florets, 4);
    const fls: { base: Vec; a: number; L: number }[] = [];
    for (let i = 0; i < shown; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const L = S * lerp(0.82, 0.6, i / Math.max(1, shown - 1));
      const base: Vec = [side * S * 0.06, y0 + S * 0.12 * i];
      const a = side * (14 + 6 * i) * DEG + (i < 2 ? side * open * 8 * DEG : 0);
      fls.push({ base, a, L });
    }
    // The upper florets first, behind.
    const lemmas: Vec[][] = [];
    for (const f of fls.slice().reverse()) {
      const lem = boat(f.base, f.a, f.L, f.L * 0.5);
      lemmas.push(lem);
      pts.push(...lem);
      if (fl.awn > 0) {
        const tip = at(f.base, dir(f.a), f.L);
        awns.push([tip, at(tip, dir(f.a * 0.6), awn * k)]);
      }
    }
    els.push(
      group({ key: "lemmas" }, [
        many(lemmas, color, "lemma"),
        walls(lemmas, t.shade, S * 0.01),
      ]),
    );
    els.push(
      group({ key: "glumes" }, [
        many(glumes, mix(color, b.leaf.color, 0.35), undefined),
        walls(glumes, t.shade, S * 0.012),
      ]),
    );
    pts.push(...glumes.flat());
    // The lower two florets in flower.
    for (const [i, f] of fls.slice(0, 2).entries()) {
      flower(f.base, f.a, f.L, i === 0 ? -1 : 1);
    }
    anchors["glumes"] = glumes[0]![4]!;
    anchors["lemma"] = at(
      fls[2 % shown]!.base,
      dir(fls[2 % shown]!.a),
      fls[2 % shown]!.L * 0.7,
    );
  }
  if (awns.length > 0) {
    els.push(
      path(
        awns.flatMap((q) => lined(q)),
        {
          key: "awn",
          fill: null,
          stroke: t.shade,
          width: S * 0.014,
          cap: "round",
        },
      ),
    );
    pts.push(...awns.flat());
    anchors["awn"] = awns[0]![1]!;
  }
  if (filaments.length > 0) {
    els.push(
      path(
        filaments.flatMap((f) => lined(f)),
        {
          key: "filaments",
          fill: null,
          stroke: "#ece4c4",
          width: S * 0.012,
          cap: "round",
        },
      ),
    );
    els.push(many(anthers, fl.antherColor, "anthers"));
    els.push(
      path(
        stigmas.flatMap((f) => lined(f)),
        {
          key: "stigma",
          fill: null,
          stroke: fl.stigmaColor,
          width: S * 0.008,
          cap: "round",
        },
      ),
    );
    pts.push(...anthers.flat(), ...stigmas.flat());
    anchors["anthers"] = anthers[0]![3]!;
    anchors["filaments"] = filaments[0]![1]!;
    anchors["stigma"] = stigmas[0]![1]!;
  }
  return { els: [group({ key: "spikelet" }, els)], pts, anchors };
}

/**
 * A wheat grain, front and back: on its front the crease down its
 * length, where it was joined to the spikelet; on its back the embryo
 * at its base and the brush of fine hairs at its tip. Or a rice grain
 * in its hull, lemma and palea, the sterile lemmas at its base, beside
 * the grain out of it (brown rice), its embryo at the base.
 */
export function drawCerealGrain(b: PlantBuild): Whole {
  const sd = b.seed;
  const fl = b.flower;
  const hulled = sd.hulled;
  const big = hulled ? Math.max(fl.width, sd.length) : sd.length;
  const k = SIZE / (big * 1.25);
  const L = sd.length * k;
  const W = sd.width * k;
  const t = tonesOf(sd.color);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const pts: Vec[] = [];
  const grain = (cx: number): Vec[] =>
    through(
      [
        [cx, -L / 2],
        [cx + W * 0.4, -L * 0.38],
        [cx + W * 0.5, 0],
        [cx + W * 0.38, L * 0.4],
        [cx, L / 2],
        [cx - W * 0.38, L * 0.4],
        [cx - W * 0.5, 0],
        [cx - W * 0.4, -L * 0.38],
      ],
      5,
      true,
    );
  if (!hulled) {
    const gap = W * 0.75;
    const xf = -(W + gap) / 2;
    const xb = (W + gap) / 2;
    const front = grain(xf);
    const back = grain(xb);
    const crease = [
      [xf, -L * 0.44],
      [xf + W * 0.03, 0],
      [xf, L * 0.44],
    ] as Vec[];
    const embryo = oval([xb, -L * 0.36], W * 0.22, L * 0.13, 16);
    const brush: Vec[][] = Array.from({ length: 9 }, (_, i) => {
      const a = (i - 4) * 14 * DEG;
      const p: Vec = [xb + (i - 4) * W * 0.03, L * 0.49];
      return [p, at(p, dir(a), L * 0.05)];
    });
    els.push(
      group({ key: "front" }, [
        filled(front, t.base, { key: "pericarp" }),
        filled(
          through(
            [
              [xf - W * 0.1, -L * 0.45],
              [xf - W * 0.12, 0],
              [xf - W * 0.1, L * 0.45],
              [xf + W * 0.1, L * 0.45],
              [xf + W * 0.12, 0],
              [xf + W * 0.1, -L * 0.45],
            ],
            4,
            true,
          ),
          t.shade,
          { opacity: 0.5 },
        ),
        stroked(crease, toned(sd.color, -0.35), W * 0.05, { key: "crease" }),
      ]),
      group({ key: "back" }, [
        filled(back, t.base, {}),
        filled(oval([xb - W * 0.15, L * 0.05], W * 0.12, L * 0.25, 12), t.lit, {
          opacity: 0.6,
        }),
        filled(embryo, mix(sd.color, "#f2e6c0", 0.5), { key: "embryo" }),
        path(
          brush.flatMap((q) => lined(q)),
          {
            key: "brush",
            fill: null,
            stroke: "#efe4c4",
            width: W * 0.02,
            cap: "round",
          },
        ),
      ]),
    );
    pts.push(...front, ...back, ...brush.flat());
    anchors["crease"] = [xf, L * 0.15];
    anchors["embryo"] = [xb, -L * 0.36];
    anchors["brush"] = brush[2]![1]!;
    anchors["pericarp"] = [xf + W * 0.4, -L * 0.2];
  } else {
    // The hull: lemma and palea, ribbed, round the grain, as long as the spikelet.
    const HL = fl.width * k;
    const HW = Math.max(W * 1.2, HL * 0.38);
    const gap = HW * 0.6;
    const xh = -(HW + gap) / 2;
    const xg = (HW + gap) / 2;
    const hull = through(
      [
        [xh, -HL / 2],
        [xh + HW * 0.42, -HL * 0.36],
        [xh + HW * 0.5, 0],
        [xh + HW * 0.36, HL * 0.38],
        [xh + HW * 0.06, HL / 2],
        [xh - HW * 0.36, HL * 0.38],
        [xh - HW * 0.5, 0],
        [xh - HW * 0.42, -HL * 0.36],
      ],
      5,
      true,
    );
    const ribs: Vec[][] = [-0.3, -0.1, 0.1, 0.3].map((x) => [
      [xh + x * HW, -HL * 0.4],
      [xh + x * HW * 1.25, 0],
      [xh + x * HW * 0.8, HL * 0.42],
    ]);
    const seam: Vec[] = [
      [xh + HW * 0.22, -HL * 0.46],
      [xh + HW * 0.3, 0],
      [xh + HW * 0.18, HL * 0.44],
    ];
    const sterile = [-1, 1].map((s) =>
      oval([xh + s * HW * 0.12, -HL / 2 - HL * 0.05], HW * 0.07, HL * 0.07, 8),
    );
    const husk = mix(fl.color, RIPE, 1);
    els.push(
      group({ key: "paddyHull" }, [
        filled(hull, husk, { key: "lemma" }),
        path(
          [
            ...ribs.flatMap((r) => lined(through(r, 3))),
            ...lined(through(seam, 3)),
          ],
          {
            fill: null,
            stroke: toned(husk, -0.18),
            width: HW * 0.02,
            cap: "round",
          },
        ),
        many(sterile, toned(husk, -0.1), "sterileLemmas"),
      ]),
    );
    const bare = grain(xg);
    const embryo = oval([xg - W * 0.22, -L * 0.36], W * 0.18, L * 0.12, 14);
    els.push(
      group({ key: "grain" }, [
        filled(bare, t.base, { key: "pericarp" }),
        filled(oval([xg + W * 0.12, L * 0.05], W * 0.1, L * 0.25, 12), t.lit, {
          opacity: 0.6,
        }),
        filled(embryo, mix(sd.color, "#f2e6c0", 0.45), { key: "embryo" }),
      ]),
    );
    pts.push(...hull, ...bare, ...sterile.flat());
    anchors["paddyHull"] = [xh - HW * 0.3, HL * 0.1];
    anchors["sterileLemmas"] = sterile[0]![4]!;
    anchors["pericarp"] = [xg + W * 0.4, L * 0.1];
    anchors["embryo"] = [xg - W * 0.22, -L * 0.36];
  }
  return { els: [group({ key: "seed" }, els)], pts, anchors };
}

/**
 * A hollow culm cut across, a small-grain cereal's: its wall a ring
 * round the hollow; under the epidermis a band of fibers with the small
 * bundles of the outer ring in it, green strands between them; the
 * larger bundles of the inner ring in the pale ground tissue, each a
 * face of two large vessels either side, its phloem outward, in a
 * sheath of fibers.
 */
export function hollowCulmSection(b: PlantBuild): Whole {
  const a = b.stem.anatomy;
  if (
    a?.count === undefined ||
    a.diameter === undefined ||
    a.pith === undefined
  ) {
    throw new RenderError(
      `this grass's culm has no measured section (its bundles counted, its diameter and its hollow's share)`,
      "section",
    );
  }
  const R = 2.0;
  const k = R / (a.diameter / 2);
  const hollow = R * a.pith;
  const wall = R - hollow;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const t = tonesOf(b.stem.color);
  const ring = (r: number, fill: string, key: string): Element =>
    path(
      [
        ...lined(oval([0, 0], r, r, 96), true),
        ...lined(oval([0, 0], hollow, hollow, 96).reverse(), true),
      ],
      { fill, stroke: null, key },
    );
  const rind = Math.min(
    a.rind !== undefined ? (a.rind / 1000) * k : wall * 0.3,
    wall * 0.45,
  );
  els.push(ring(R, t.base, "epidermis"));
  els.push(ring(R * 0.99 - wall * 0.02, "#e2dcb4", "rind"));
  els.push(ring(R - rind, "#f3f1e2", "groundTissue"));
  const cells: Vec[][] = [];
  const cs = Math.max(wall * 0.12, 0.035);
  for (let r = hollow + cs; r < R - rind - cs * 0.5; r += cs * 1.8) {
    const m = Math.max(1, Math.floor((TAU * r) / (cs * 2)));
    for (let i = 0; i < m; i++) {
      const th = (i + hashed(i, Math.round(r * 100)) * 0.5) * (TAU / m);
      cells.push(
        oval([r * libm.cos(th), r * libm.sin(th)], cs * 0.9, cs * 0.8, 8, th),
      );
    }
  }
  if (cells.length > 0) {
    els.push(walls(cells, "#dcdac4", 0.006));
  }
  const outer = Math.round(a.count * 0.55);
  const inner = a.count - outer;
  const sheaths: Vec[][] = [];
  const vessels: Vec[][] = [];
  const phloem: Vec[][] = [];
  const green: Vec[][] = [];
  const bundle = (c: Vec, th: number, size: number): void => {
    const out: Vec = [libm.cos(th), libm.sin(th)];
    const p = (u: number, v: number): Vec => [
      c[0] + out[0] * u - out[1] * v,
      c[1] + out[1] * u + out[0] * v,
    ];
    sheaths.push(oval(c, size * 1.15, size, 12, th + Math.PI / 2));
    phloem.push(
      oval(p(size * 0.42, 0), size * 0.36, size * 0.28, 10, th + Math.PI / 2),
    );
    vessels.push(
      oval(p(-size * 0.1, size * 0.48), size * 0.24, size * 0.24, 8),
    );
    vessels.push(
      oval(p(-size * 0.1, -size * 0.48), size * 0.24, size * 0.24, 8),
    );
  };
  const so = Math.min(rind * 0.42, ((Math.PI * R) / outer) * 0.3);
  for (let i = 0; i < outer; i++) {
    const th = (i / outer) * TAU;
    const r = R - rind * 0.55;
    bundle([r * libm.cos(th), r * libm.sin(th)], th, so);
    // A green strand of chlorenchyma between each two, under the epidermis.
    const tg = th + Math.PI / outer;
    green.push(
      oval(
        [(R - rind * 0.45) * libm.cos(tg), (R - rind * 0.45) * libm.sin(tg)],
        so * 0.9,
        rind * 0.32,
        10,
        tg + Math.PI / 2,
      ),
    );
    if (i === 1) {
      anchors["bundle"] = [r * libm.cos(th), r * libm.sin(th)];
    }
  }
  const si = Math.min(
    (wall - rind) * 0.36,
    ((Math.PI * (hollow + wall * 0.5)) / Math.max(inner, 1)) * 0.32,
  );
  for (let i = 0; i < inner; i++) {
    const th = ((i + 0.5) / inner) * TAU;
    const r = R - rind - (wall - rind) * 0.48;
    bundle([r * libm.cos(th), r * libm.sin(th)], th, si);
    if (i === Math.floor(inner * 0.6)) {
      const out: Vec = [libm.cos(th), libm.sin(th)];
      anchors["xylem"] = [
        r * out[0] + out[1] * si * 0.48,
        r * out[1] - out[0] * si * 0.48,
      ];
      anchors["phloem"] = [(r + si * 0.42) * out[0], (r + si * 0.42) * out[1]];
      anchors["bundleSheath"] = [
        (r - si * 1.05) * out[0],
        (r - si * 1.05) * out[1],
      ];
    }
  }
  els.push(many(green, mix(b.leaf.color, "#ffffff", 0.2), "chlorenchyma"));
  els.push(
    group({ key: "bundles" }, [
      many(sheaths, "#d9c98e", "bundleSheath"),
      many(phloem, PHLOEM, "phloem"),
      many(vessels, XYLEM, "xylem"),
    ]),
  );
  anchors["epidermis"] = [R * 0.71, R * 0.71];
  anchors["rind"] = [-(R - rind * 0.2) * 0.71, -(R - rind * 0.2) * 0.71];
  anchors["groundTissue"] = [0, -(R - rind - (wall - rind) * 0.85)];
  anchors["hollow"] = [0, 0];
  // The hollow itself draws nothing: what lies behind the cut shows through it.
  els.push(
    stroked(
      [...oval([0, 0], hollow, hollow, 96), [hollow, 0]],
      "#c9c6b0",
      R * 0.012,
      { key: "hollow" },
    ),
  );
  return {
    els: [group({ key: "section" }, els)],
    pts: [
      [-R - 0.1, -R - 0.1],
      [R + 0.1, R + 0.1],
    ],
    anchors,
  };
}
