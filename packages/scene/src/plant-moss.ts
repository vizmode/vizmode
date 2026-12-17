/**
 * A moss (plant.ts, `form: "moss"`): a carpet of leafy shoots, the
 * gametophyte, the plant a moss mostly is, and on the female shoots
 * its sporophytes, each a stalk (seta) holding up a capsule full of
 * spores, hooded by its calyptra while it grows. `grow` takes it from
 * a spore (0) to the green threads it sprouts, its protonema (1), the
 * leafy buds on them (2), shoots (3), the carpet grown, the male shoots
 * with their splash cups (4), the sporophytes risen, their capsules
 * hooded (5), and the capsules ripe, their hoods shed (6). Dry
 * (`wilt`), its leaves fold up against their stems.
 *
 * Up close, `organ: "leaf"` lays a leaf flat, its sheathing base and
 * its blade with the lamellae along it; `organ: "spores"` draws the
 * capsules on their setae, hooded, lidded and open with their teeth,
 * and with `grow` 0 to 3 a spore sprouting its protonema, buds and a
 * young shoot. Cut, `organ: "leaf"` shows the lamellae across the
 * leaf's face, their top cells notched; `organ: "spores"` cuts a
 * capsule down its middle.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type { Blade, View } from "./plant-geom.ts";
import {
  bladeOutline,
  DEG,
  hashed,
  lined,
  oval,
  pageOf,
  TAU,
  through,
  viewOf,
} from "./plant-geom.ts";
import { groundFor } from "./plant-ground.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, SOIL, stroked } from "./plant-organs.ts";
import { cell, many, walls } from "./plant-sections.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** A stage's share of the grown shoots' height. */
export function mossHeightAt(g: number): number {
  const stops = [0, 0, 0.02, 0.35, 0.9, 1, 1];
  const i = clamp(Math.floor(g), 0, 5);
  return lerp(stops[i]!, stops[i + 1]!, smoothstep(clamp(g - i)));
}

/** The patch of carpet drawn, over the shoots' height: judged, a clump a plate would show. */
const PATCH = 1.7;

/** Shoots drawn in the patch: as many as read apart at story size. */
const SHOOTS = 44;

/** Leaves drawn on a shoot: as many as read apart; a shoot carries more. */
const LEAVES = 13;

/** A shoot in the patch: where it stands, how tall, which it is. */
interface Shoot {
  readonly at: V3;
  readonly height: number;
  readonly lean: number;
  readonly female: boolean;
  readonly male: boolean;
}

function shootsOf(b: PlantBuild): Shoot[] {
  const W = b.size * PATCH;
  const out: Shoot[] = [];
  for (let i = 0; i < SHOOTS; i++) {
    const r = Math.sqrt(hashed(i, 1));
    const th = hashed(i, 2) * TAU;
    out.push({
      at: [libm.cos(th) * r * W * 0.5, libm.sin(th) * r * W * 0.22, 0],
      height: b.size * lerp(0.62, 1, hashed(i, 3)) * (1 - r * 0.25),
      lean: (hashed(i, 4) - 0.5) * 14 * DEG + libm.cos(th) * r * 10 * DEG,
      female: hashed(i, 5) < 0.45,
      male: hashed(i, 5) > 0.8,
    });
  }
  return out.sort((a, c) => c.at[1] - a.at[1]);
}

/** The carpet's shoots, at a stage and as dry as `wilt`. */
interface CarpetKey {
  readonly b: PlantBuild;
  /** What its stage makes of it: how tall its shoots, how open the male cups. */
  readonly grow: { readonly grown: number; readonly male: number };
  readonly wilt: number;
}

function drawCarpet(w: View, q: CarpetKey): Drawn {
  const { b } = q;
  const leaf = b.leaf;
  const dry = q.wilt;
  // Moist, a leaf spreads from its stem and arches back; dry, it folds
  // up against it.
  const spread = lerp(62, 10, dry) * DEG;
  const bands: Vec[][][] = [[], [], []];
  const stems: Vec[][] = [];
  const cups: Vec[][] = [];
  const pts: Vec[] = [];
  const shoots = shootsOf(b);
  for (const [n, s] of shoots.entries()) {
    const h = s.height * q.grow.grown;
    if (h * w.k < 0.004) {
      continue;
    }
    const top: V3 = [
      s.at[0] + libm.sin(s.lean) * h,
      s.at[1],
      libm.cos(s.lean) * h,
    ];
    const line = [pageOf(w, s.at), pageOf(w, top)];
    stems.push(line);
    pts.push(...line);
    const band = bands[Math.min(2, Math.floor((n / shoots.length) * 3))]!;
    const L = leaf.length * lerp(0.4, 1, q.grow.grown);
    for (let j = 0; j < LEAVES; j++) {
      const u = 0.12 + (0.88 * j) / LEAVES;
      const az = j * 137.5 * DEG + n;
      const base: V3 = [
        s.at[0] + libm.sin(s.lean) * h * u,
        s.at[1],
        libm.cos(s.lean) * h * u,
      ];
      // Leaves near the tip still young and erect.
      const open = spread * lerp(1, 0.45, smoothstep(clamp((u - 0.8) / 0.2)));
      const len = L * lerp(0.7, 1, u);
      const dir: V3 = [
        libm.sin(open) * libm.cos(az) + libm.sin(s.lean) * libm.cos(open),
        libm.sin(open) * libm.sin(az),
        libm.cos(open) * libm.cos(s.lean),
      ];
      const tip: V3 = [
        base[0] + dir[0] * len,
        base[1] + dir[1] * len,
        base[2] + dir[2] * len - len * 0.18 * (1 - dry),
      ];
      band.push([pageOf(w, base), pageOf(w, tip)]);
    }
    if (s.male && q.grow.male > 0) {
      const r = leaf.length * 0.55 * q.grow.male * w.k;
      cups.push(oval(pageOf(w, top), r, r * 0.45, 12));
    }
  }
  const width = Math.max(leaf.width * w.k * 1.2, 0.006);
  const leafColor =
    dry > 0 ? mix(leaf.color, "#8a7a4a", dry * 0.45) : leaf.color;
  const tones = [toned(leafColor, -0.12), leafColor, toned(leafColor, 0.08)];
  const els: Element[] = [
    path(
      stems.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(b.stem.color, -0.1),
        width: Math.max(b.stem.width * w.k, 0.004),
        cap: "round",
      },
    ),
  ];
  bands.forEach((band, i) => {
    els.push(
      path(
        band.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: tones[i]!,
          width,
          cap: "round",
        },
      ),
    );
  });
  if (cups.length > 0) {
    els.push(many(cups, "#a4553a", "splashCups"));
  }
  return { els: [group({ key: "shoots" }, els)], pts, near: 0 };
}

/**
 * A capsule on its seta's top, pointing `angle`: its neck, the
 * apophysis swollen at its base and set off by a groove, the urn a box
 * with four sharp angles, its mouth; the lid on the mouth, its short
 * beak; and while it grows its calyptra, a hood over the whole of it,
 * pointed, its hairs hanging below. `scale` grows it in.
 */
function capsuleAt(
  w: View,
  b: PlantBuild,
  top: Vec,
  angle: number,
  ripe: number,
  scale: number,
  smooth = true,
): {
  cap: Vec[];
  apophysis: Vec[];
  hood: Vec[] | null;
  lid: Vec[];
  mouth: [Vec, Vec];
} {
  // Rounded up close; as polygons at a whole carpet's scale, where a
  // capsule is a few points across.
  const round = (pts: Vec[]): Vec[] => (smooth ? through(pts, 3, true) : pts);
  const sp = b.spores;
  const L = sp.capsule * w.k * scale;
  const R = sp.capsuleWidth * w.k * scale * 0.5;
  const [c, s] = [libm.cos(angle), libm.sin(angle)];
  const on = ([x, y]: Vec): Vec => [
    top[0] + x * c - y * s,
    top[1] + x * s + y * c,
  ];
  const cap = (
    [
      [L * 0.2, -R * 0.55],
      [L * 0.26, -R],
      [L * 0.9, -R],
      [L, -R * 0.75],
      [L, R * 0.75],
      [L * 0.9, R],
      [L * 0.26, R],
      [L * 0.2, R * 0.55],
    ] as Vec[]
  ).map(on);
  const apophysis = round(
    (
      [
        [0, -R * 0.3],
        [L * 0.08, -R * 0.75],
        [L * 0.17, -R * 0.7],
        [L * 0.21, -R * 0.5],
        [L * 0.21, R * 0.5],
        [L * 0.17, R * 0.7],
        [L * 0.08, R * 0.75],
        [0, R * 0.3],
      ] as Vec[]
    ).map(on),
  );
  const lid = (
    [
      [L, -R * 0.72],
      [L * 1.08, -R * 0.45],
      [L * 1.12, -R * 0.1],
      [L * 1.2, 0],
      [L * 1.12, R * 0.1],
      [L * 1.08, R * 0.45],
      [L, R * 0.72],
    ] as Vec[]
  ).map(on);
  const hood =
    ripe >= 1
      ? null
      : round(
          (
            [
              [-L * 0.18, -R * 1.4],
              [L * 0.45, -R * 1.25],
              [L * 1.05, -R * 0.75],
              [L * 1.45, -R * 0.15],
              [L * 1.4, R * 0.2],
              [L * 1.0, R * 0.95],
              [L * 0.45, R * 1.3],
              [-L * 0.18, R * 1.4],
            ] as Vec[]
          ).map(on),
        );
  return {
    cap,
    apophysis,
    hood,
    lid,
    mouth: [on([L, -R * 0.75]), on([L, R * 0.75])],
  };
}

/** The sporophytes at a stage, swayed `bend`. */
function drawSporophytes(
  w: View,
  b: PlantBuild,
  rise: number,
  ripe: number,
  grown: number,
  bend: number,
): Drawn {
  const sp = b.spores;
  const setae: Vec[][] = [];
  const caps: Vec[][] = [];
  const hoods: Vec[][] = [];
  const lids: Vec[][] = [];
  const pts: Vec[] = [];
  for (const [n, s] of shootsOf(b).entries()) {
    if (!s.female) {
      continue;
    }
    const h = s.height * grown;
    const top: V3 = [
      s.at[0] + libm.sin(s.lean) * h,
      s.at[1],
      libm.cos(s.lean) * h,
    ];
    const len = sp.seta * rise * lerp(0.85, 1.1, hashed(n, 7));
    const a0 = s.lean * 0.6 + bend * 6 * DEG * lerp(0.6, 1, hashed(n, 8));
    const end: V3 = [
      top[0] + libm.sin(a0) * len,
      top[1],
      top[2] + libm.cos(a0) * len,
    ];
    const from = pageOf(w, top);
    const to = pageOf(w, end);
    setae.push([from, to]);
    pts.push(from, to);
    if (rise > 0.6) {
      // Erect under its hood; leaning out as it ripens and the hood falls.
      const up = Math.PI / 2 - a0;
      const lean = lerp(
        up,
        hashed(n, 9) > 0.5 ? 0.25 : Math.PI - 0.25,
        ripe * 0.85,
      );
      const k = capsuleAt(
        w,
        b,
        to,
        lean,
        ripe,
        smoothstep(clamp((rise - 0.6) / 0.4)),
        false,
      );
      caps.push(k.cap, k.apophysis);
      lids.push(k.lid);
      if (k.hood !== null) {
        hoods.push(k.hood);
      }
      pts.push(...k.cap);
    }
  }
  const els: Element[] = [
    path(
      setae.flatMap((l) => lined(l)),
      {
        key: "setae",
        fill: null,
        stroke: sp.setaColor,
        width: Math.max(0.05 * w.k, 0.005),
        cap: "round",
      },
    ),
  ];
  if (caps.length > 0) {
    els.push(many(caps, mix(sp.capsuleColor, "#7aa04a", 1 - ripe), "capsules"));
    els.push(many(lids, toned(sp.capsuleColor, -0.12), "operculum"));
  }
  if (hoods.length > 0) {
    els.push(many(hoods, sp.calyptra, "calyptra"));
  }
  return { els: [group({ key: "sporophytes" }, els)], pts, near: 0 };
}

/** The carpet's highest shoot tip on the page. */
function topOf(w: View, b: PlantBuild, grown: number): Vec {
  let top: Vec = [0, 0];
  for (const s of shootsOf(b)) {
    const h = s.height * grown;
    const p = pageOf(w, [
      s.at[0] + libm.sin(s.lean) * h,
      s.at[1],
      libm.cos(s.lean) * h,
    ]);
    if (p[1] > top[1]) {
      top = p;
    }
  }
  return top;
}

/** The whole moss at its state. */
export function drawMoss(
  w: View,
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
  ctx: RenderContext | undefined,
): Whole {
  const g = st.grow;
  const pts: Vec[] = [];
  const keep = <Q extends object>(
    name: string,
    q: Q,
    draw: (q: Q) => Drawn,
  ): Element[] => {
    if (ctx === undefined) {
      const d = draw(q);
      pts.push(...d.pts);
      return d.els;
    }
    return keptPart(name, q, ctx, (x) => [group({}, draw(x).els)]);
  };
  const reach = b.size * PATCH * 0.62 * w.k;
  const ground = keep(
    "mossGround",
    {
      b,
      reach,
      roots,
      grow: roots ? smoothstep(clamp((g - 1.5) / 2.5)) : 0,
    },
    (q) => groundFor(viewOf(q.b), q.b, q.reach, q.roots, q.grow, 0.1),
  );
  const grown = mossHeightAt(g);
  const carpet = keep(
    "carpet",
    {
      b,
      grow: { grown, male: smoothstep(clamp((g - 3.6) / 0.6)) },
      wilt: st.wilt,
    },
    (q) => drawCarpet(w, q),
  );
  const rise = smoothstep(clamp((g - 4.2) / 0.8));
  const ripe = smoothstep(clamp(g - 5));
  const els: Element[] = [...ground, ...carpet];
  const anchors: Record<string, Vec> = {
    base: [0, 0],
    top: topOf(w, b, grown),
    shoots: pageOf(w, [b.size * 0.3, 0, b.size * grown * 0.6]),
  };
  if (rise > 0) {
    const s = drawSporophytes(w, b, rise, ripe, grown, st.bend);
    els.push(...s.els);
    pts.push(...s.pts);
    const female = shootsOf(b).find((x) => x.female && x.at[1] < 0)!;
    const h = female.height * grown;
    anchors["seta"] = pageOf(w, [
      female.at[0] + libm.sin(female.lean) * h,
      female.at[1],
      h + b.spores.seta * rise * 0.5,
    ]);
    anchors["capsule"] = pageOf(w, [
      female.at[0] + libm.sin(female.lean) * h,
      female.at[1],
      h + b.spores.seta * rise,
    ]);
    anchors["top"] = s.pts.reduce(
      (t, p) => (p[1] > t[1] ? p : t),
      anchors["top"]!,
    );
  }
  if (roots) {
    anchors["rhizoids"] = [0, -b.root.depth * w.k * 0.4];
  }
  return { els, pts, anchors };
}

// ----- Up close ---------------------------------------------------------------------

const SIZE = 4;

/** A moss leaf laid flat: its pale sheathing base, its toothed blade, its midrib and the lamellae along it. */
export function drawMossLeaf(b: PlantBuild): Whole {
  const leaf = b.leaf;
  const k = SIZE / leaf.length;
  const L = leaf.length;
  const Wd = leaf.width;
  const y0 = -SIZE / 2;
  const sheath = 0.22;
  const els: Element[] = [];
  const t = tonesOf(leaf.color);
  const blade: Blade = {
    length: L * (1 - sheath),
    width: Wd,
    widest: 0.08,
    base: "rounded",
    apex: "acuminate",
    margin: "serrate",
    teeth: Math.max(leaf.teeth, 6),
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
  const on = ([x, y]: Vec): Vec => [y * k, y0 + (L * sheath + x) * k];
  const outline = bladeOutline(blade, 60).map(on);
  // The sheath: broad, pale and thin where it wrapped the stem.
  const sw = Wd * 1.35;
  const sh: Vec[] = through(
    [
      [-Wd * 0.45 * k, y0 + L * sheath * k * 1.05],
      [-sw * 0.5 * k, y0 + L * sheath * k * 0.6],
      [-sw * 0.42 * k, y0],
      [sw * 0.42 * k, y0],
      [sw * 0.5 * k, y0 + L * sheath * k * 0.6],
      [Wd * 0.45 * k, y0 + L * sheath * k * 1.05],
    ],
    5,
  );
  els.push(filled(sh, mix(leaf.color, "#efe9cf", 0.7), { key: "sheath" }));
  els.push(filled(outline, t.base, { key: "blade" }));
  // The lamellae: fine ridges along the blade over the midrib, as many
  // as read apart, the edges of the blade bare.
  const a = leaf.anatomy;
  const count = Math.min(a?.lamellae ?? 30, Math.floor((Wd * 0.7 * k) / 0.03));
  const lines: Vec[][] = [];
  for (let i = 0; i < count; i++) {
    const f = (i + 0.5) / count - 0.5;
    const line: Vec[] = [];
    for (let j = 0; j <= 10; j++) {
      const u = 0.04 + j * 0.088;
      const half =
        Wd * 0.35 * libm.pow(libm.sin(Math.PI * Math.min(1, 0.15 + u)), 0.6);
      line.push(on([u * L * (1 - sheath), f * half * 2 * (1 - u * 0.6)]));
    }
    lines.push(line);
  }
  els.push(
    path(
      lines.flatMap((l) => lined(l)),
      {
        key: "lamellae",
        fill: null,
        stroke: t.shade,
        width: 0.01,
        cap: "round",
      },
    ),
  );
  els.push(
    stroked(
      [
        [0, y0],
        [0, y0 + L * k * 0.97],
      ],
      t.lit,
      0.02,
      { key: "midrib" },
    ),
  );
  return {
    els: [group({ key: "leaf" }, els)],
    pts: [...outline, ...sh],
    anchors: {
      sheath: [sw * 0.3 * k, y0 + L * sheath * k * 0.4],
      blade: outline[18] ?? [0, 0],
      lamellae: [0, y0 + L * k * 0.55],
      midrib: [0, y0 + L * k * 0.8],
      tip: [0, y0 + L * k],
    },
  };
}

/**
 * Three capsules on their setae, the setae running out of the frame
 * below: one still erect under its hairy hood (the calyptra); one bare
 * and inclined, its lid on; one ripe, horizontal, its lid off and the
 * pale teeth of its peristome round its mouth, the membrane (the
 * epiphragm) across them.
 */
export function drawCapsulesClose(b: PlantBuild): Whole {
  const sp = b.spores;
  const L = sp.capsule;
  const k = SIZE / (L * 3.4);
  const w: View = { look: { r: [1, 0, 0], u: [0, 0, 1], v: [0, -1, 0] }, k };
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const green = mix(sp.capsuleColor, "#7aa04a", 0.55);
  const tops: Vec[] = [
    [-1.45, -0.35],
    [-0.15, 0.15],
    [0.85, -0.55],
  ];
  const angles = [Math.PI / 2, Math.PI / 4, 0.12];
  const setae: Vec[][] = tops.map((t) => [[t[0], -SIZE / 2], t]);
  els.push(
    path(
      setae.flatMap((x) => lined(x)),
      {
        key: "setae",
        fill: null,
        stroke: sp.setaColor,
        width: 0.05,
        cap: "round",
      },
    ),
  );
  anchors["seta"] = [tops[1]![0], -1.2];
  // The sporophytes named at the middle one, its seta under its capsule,
  // clear of the open one's teeth.
  anchors["sporophytes"] = [tops[1]![0], tops[1]![1] - 0.45];
  for (let i = 0; i < 3; i++) {
    const c = capsuleAt(w, b, tops[i]!, angles[i]!, i === 0 ? 0 : 1, 1);
    const color = i === 0 ? green : sp.capsuleColor;
    els.push(
      group({ key: i === 1 ? "capsule" : `capsule${i}` }, [
        filled(c.apophysis, toned(color, -0.1)),
        filled(c.cap, color),
      ]),
    );
    pts.push(...c.cap, ...c.apophysis);
    if (i === 0 && c.hood !== null) {
      // The hood and its hairs, hanging below it.
      const hairs: Vec[][] = [];
      for (let j = 0; j < 26; j++) {
        const f = j / 25;
        const x = tops[0]![0] + (f - 0.5) * L * k * 0.62;
        const y0 = tops[0]![1] + L * k * (0.1 + 0.55 * Math.abs(f - 0.5));
        hairs.push([
          [x, y0],
          [
            x + (hashed(j, 3) - 0.5) * 0.06,
            tops[0]![1] - L * k * (0.32 + 0.12 * hashed(j, 4)),
          ],
        ]);
      }
      els.push(
        group({ key: "calyptra" }, [
          filled(c.hood, sp.calyptra),
          path(
            hairs.flatMap((h) => lined(h)),
            {
              fill: null,
              stroke: toned(sp.calyptra, -0.15),
              width: 0.014,
              cap: "round",
            },
          ),
        ]),
      );
      pts.push(...c.hood, ...hairs.flat());
      anchors["calyptra"] = c.hood[8]!;
    }
    if (i === 1) {
      els.push(
        filled(c.lid, toned(sp.capsuleColor, -0.18), { key: "operculum" }),
      );
      anchors["operculum"] = c.lid[3]!;
      anchors["capsule"] = c.cap[2]!;
      anchors["apophysis"] = c.apophysis[4]!;
      pts.push(...c.lid);
    }
    if (i === 2) {
      // Its open mouth: the teeth, short and pale, the membrane over them.
      const [m0, m1] = c.mouth;
      const teeth: Vec[][] = [];
      const n = 12;
      for (let j = 0; j <= n; j++) {
        const f = j / n;
        const p: Vec = [lerp(m0[0], m1[0], f), lerp(m0[1], m1[1], f)];
        teeth.push([
          p,
          [
            p[0] + libm.cos(angles[2]!) * 0.07,
            p[1] + libm.sin(angles[2]!) * 0.07,
          ],
        ]);
      }
      els.push(
        path(
          teeth.flatMap((t) => lined(t)),
          {
            key: "peristome",
            fill: null,
            stroke: "#e6dcc0",
            width: 0.022,
            cap: "round",
          },
        ),
      );
      const mid: Vec = [
        (m0[0] + m1[0]) / 2 + 0.075,
        (m0[1] + m1[1]) / 2 + 0.01,
      ];
      els.push(
        filled(
          oval(
            mid,
            0.025,
            Math.hypot(m1[0] - m0[0], m1[1] - m0[1]) * 0.42,
            12,
            angles[2],
          ),
          "#f2ecd8",
          {
            key: "epiphragm",
          },
        ),
      );
      anchors["peristome"] = teeth[2]![1]!;
      anchors["epiphragm"] = mid;
      pts.push(...teeth.flat());
    }
  }
  pts.push([-2, -SIZE / 2], [2, -SIZE / 2]);
  return { els: [group({ key: "sporophytes" }, els)], pts, anchors };
}

/**
 * A spore sprouting on the soil, `g` from 0 to 3: the spore, in a lens
 * while too small to see; the protonema, branching green threads over
 * the soil; buds on it; young leafy shoots from them.
 */
export function drawMossEarly(b: PlantBuild, g: number): Whole {
  const sp = b.spores;
  const tall = Math.max(b.size * 0.12, 1);
  const k = SIZE / (tall * 1.5);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const soilW = SIZE * 0.55;
  const depth = tall * 0.35 * k;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth],
    [-soilW, -depth],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  const anchors: Record<string, Vec> = {};
  const green = tonesOf(b.leaf.color);
  // The protonema: threads branching out over the soil, seen from a
  // little above, as far as it has grown.
  const spread = smoothstep(clamp((g - 0.4) / 0.9)) * soilW * 0.8;
  if (spread > 0.005) {
    const threads: Vec[][] = [];
    const grow = (
      from: Vec,
      a: number,
      len: number,
      depthLeft: number,
      seed: number,
    ): void => {
      const n = 6;
      const line: Vec[] = [from];
      let [x, y] = from;
      let h = a;
      for (let i = 0; i < n; i++) {
        h += (hashed(i, seed) - 0.5) * 0.5;
        x += (len / n) * libm.cos(h);
        y += (len / n) * libm.sin(h) * 0.25;
        line.push([x, y]);
      }
      threads.push(line);
      if (depthLeft > 0) {
        for (let j = 1; j < 3; j++) {
          const p = line[j * 2]!;
          grow(
            p,
            h + (j % 2 === 0 ? 0.8 : -0.8),
            len * 0.55,
            depthLeft - 1,
            seed * 3 + j,
          );
        }
      }
    };
    for (let i = 0; i < 5; i++) {
      grow([0, 0.01], (i / 5) * TAU + 0.3, spread * 0.6, 2, 7 + i);
    }
    els.push(
      path(
        threads.flatMap((l) => lined(l)),
        {
          key: "protonema",
          fill: null,
          stroke: green.lit,
          width: 0.012,
          cap: "round",
        },
      ),
    );
    for (const t of threads) {
      pts.push(...t);
    }
    anchors["protonema"] = threads[2]!.at(-1)!;
  }
  // Buds on it, then young shoots standing from them.
  const buds = smoothstep(clamp((g - 1.5) / 0.6));
  if (buds > 0) {
    const shoots: Vec[][] = [];
    const leaves: Vec[][] = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1) - 0.5) * spread * 1.1;
      const h =
        tall *
        k *
        lerp(0.08, 0.85, smoothstep(clamp((g - 1.8) / 1.2))) *
        buds *
        lerp(0.7, 1, hashed(i, 2));
      shoots.push([
        [x, 0.01],
        [x + (hashed(i, 3) - 0.5) * h * 0.2, h],
      ]);
      const L = Math.min(b.leaf.length * k * 0.5, h * 0.1);
      for (let j = 0; j < 8; j++) {
        const u = 0.25 + j * 0.09;
        const s = j % 2 === 0 ? 1 : -1;
        const p: Vec = [x, h * u];
        leaves.push([p, [p[0] + s * L * 0.6, p[1] + L * 0.8]]);
      }
    }
    els.push(
      group({ key: "youngShoots" }, [
        path(
          shoots.flatMap((l) => lined(l)),
          {
            fill: null,
            stroke: toned(b.stem.color, -0.1),
            width: 0.016,
            cap: "round",
          },
        ),
        path(
          leaves.flatMap((l) => lined(l)),
          { fill: null, stroke: green.base, width: 0.022, cap: "round" },
        ),
      ]),
    );
    for (const s of shoots) {
      pts.push(...s);
    }
    anchors["youngShoots"] = shoots[2]![1]!;
  }
  const lens = 1 - smoothstep(clamp((g - 0.6) / 0.4));
  if (lens > 0) {
    const R = SIZE * 0.16;
    const c: Vec = [0, tall * k * 0.55];
    const sporeR = R * 0.55;
    const lensEls: Element[] = [
      path(lined(oval(c, R, R, 48), true), {
        fill: "background",
        trueColor: false,
        stroke: "#8c8c8c",
        width: 0.012,
      }),
      filled(oval(c, sporeR, sporeR, 24), sp.color, { key: "spore" }),
    ];
    els.push(
      group({ key: "lens", ...(lens < 1 ? { opacity: lens } : {}) }, [
        path(lined(oval([0, 0.02], 0.06, 0.03, 16), true), {
          fill: null,
          stroke: "#8c8c8c",
          width: 0.01,
        }),
        stroked(
          [
            [0, 0.02],
            [c[0], c[1] - R],
          ],
          "#8c8c8c",
          0.008,
        ),
        ...lensEls,
      ]),
    );
    anchors["spore"] = c;
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  els.push(
    filled(
      [
        [-soilW, 0],
        [soilW, 0],
        [soilW, -0.04],
        [-soilW, -0.04],
      ],
      "#8a6a4a",
      { key: "ground" },
    ),
  );
  const frame: Vec[] = [...soil, [-soilW, tall * k], [soilW, tall * k]];
  return {
    els: [group({ key: "gametophyte" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

// ----- Cut ----------------------------------------------------------------------------

/**
 * A moss leaf cut across, magnified: its blade, thick over the midrib,
 * one cell thin at its edges, the lamellae standing in rows on its
 * upper face, each a few cells tall, its top cell notched.
 */
export function lamellaeSection(b: PlantBuild): Whole {
  const a = b.leaf.anatomy;
  if (a?.lamellae === undefined || a.lamellaCells === undefined) {
    throw new RenderError(
      `this moss's leaf has no measured section (its lamellae counted and their height in cells); leave "section" out to draw the leaf whole`,
      "section",
    );
  }
  const n = a.lamellae;
  const cellsTall = a.lamellaCells;
  const S = 4.4;
  // Across: the lamellae, a lamella's width and a gap each, and the
  // bare edges either side.
  const pitch = S / (n * 1.05 + 6);
  const cw = pitch * 0.72;
  const x0 = -S / 2;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const t = tonesOf(b.leaf.color);
  const bladeT = cw * 1.6;
  const edge = pitch * 3;
  const blade: Vec[] = [
    [x0, -bladeT * 0.25],
    [x0 + edge, -bladeT * 0.5],
    [-x0 - edge, -bladeT * 0.5],
    [-x0, -bladeT * 0.25],
    [-x0, -bladeT * 0.5],
    [-x0 - edge, -bladeT * 1.6],
    [x0 + edge, -bladeT * 1.6],
    [x0, -bladeT * 0.5],
  ];
  els.push(filled(blade, t.base, { key: "blade" }));
  const bladeCells: Vec[][] = [];
  for (let x = x0 + edge; x < -x0 - edge - cw; x += cw * 1.1) {
    bladeCells.push(cell(x, -bladeT * 1.5, cw, bladeT * 0.45, cw * 0.25));
    bladeCells.push(cell(x, -bladeT * 1.02, cw, bladeT * 0.48, cw * 0.25));
  }
  els.push(walls(bladeCells, t.shade, 0.006));
  anchors["blade"] = [-x0 - edge * 0.5, -bladeT * 0.4];
  anchors["midrib"] = [0, -bladeT * 1.3];
  const lamellae: Vec[][] = [];
  const tops: Vec[][] = [];
  const chloro: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const x = x0 + edge + i * pitch * 1.05;
    for (let j = 0; j < cellsTall; j++) {
      const y = -bladeT * 0.5 + j * cw * 1.05;
      const top = j === cellsTall - 1;
      if (top && a.notched === true) {
        // The top cell notched, two shoulders and a groove between.
        tops.push([
          [x, y],
          [x + cw, y],
          [x + cw, y + cw * 0.95],
          [x + cw * 0.72, y + cw * 1.12],
          [x + cw * 0.5, y + cw * 0.78],
          [x + cw * 0.28, y + cw * 1.12],
          [x, y + cw * 0.95],
        ]);
      } else {
        (top ? tops : lamellae).push(cell(x, y, cw, cw, cw * 0.3));
      }
      if (!top) {
        chloro.push(oval([x + cw * 0.5, y + cw * 0.5], cw * 0.1, cw * 0.09, 6));
      }
    }
  }
  els.push(
    group({ key: "lamellae" }, [
      many(lamellae, mix(b.leaf.color, "#ffffff", 0.35)),
      walls(lamellae, t.shade, 0.006),
    ]),
  );
  els.push(
    group({ key: "terminalCells" }, [
      many(tops, mix(b.leaf.color, "#ffffff", 0.55)),
      walls(tops, toned(b.leaf.color, -0.2), 0.012),
    ]),
  );
  els.push(many(chloro, "#2f6a2a", "chloroplasts"));
  const mid = x0 + edge + Math.floor(n / 2) * pitch * 1.05;
  anchors["lamellae"] = [mid + cw / 2, -bladeT * 0.5 + cellsTall * cw * 0.5];
  anchors["terminalCells"] = [
    mid + cw / 2,
    -bladeT * 0.5 + cellsTall * cw * 1.05,
  ];
  const pts: Vec[] = [
    [x0, -bladeT * 1.8],
    [-x0, -bladeT * 0.5 + cellsTall * cw * 1.25],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/**
 * A ripe capsule cut down its middle: its wall, the spore sac round the
 * central column (columella) and the spores in it, the lid on its
 * mouth and under it the peristome's teeth round the membrane that
 * closes the mouth (epiphragm), the neck (apophysis) on the seta.
 */
export function capsuleSection(b: PlantBuild): Whole {
  const sp = b.spores;
  const L = sp.capsule;
  const R = sp.capsuleWidth / 2;
  const k = 4.2 / (L * 1.35);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const y0 = -2.1;
  const wallT = R * 0.12 * k;
  const X = (v: number): number => v * k;
  const outer: Vec[] = [
    [-X(R * 0.25), y0],
    [-X(R * 0.55), y0 + X(L * 0.12)],
    [-X(R), y0 + X(L * 0.22)],
    [-X(R), y0 + X(L * 0.92)],
    [-X(R * 0.6), y0 + X(L)],
    [X(R * 0.6), y0 + X(L)],
    [X(R), y0 + X(L * 0.92)],
    [X(R), y0 + X(L * 0.22)],
    [X(R * 0.55), y0 + X(L * 0.12)],
    [X(R * 0.25), y0],
  ];
  els.push(
    filled(outer, toned(sp.capsuleColor, -0.05), { key: "capsuleWall" }),
  );
  const inner: Vec[] = [
    [-X(R) + wallT, y0 + X(L * 0.24)],
    [-X(R) + wallT, y0 + X(L * 0.9)],
    [X(R) - wallT, y0 + X(L * 0.9)],
    [X(R) - wallT, y0 + X(L * 0.24)],
  ];
  els.push(filled(inner, "#f1ead2", { key: "airSpace" }));
  const sac = (s: number): Vec[] => [
    [s * X(R * 0.25), y0 + X(L * 0.28)],
    [s * X(R * 0.25), y0 + X(L * 0.86)],
    [s * (X(R) - wallT * 2.2), y0 + X(L * 0.86)],
    [s * (X(R) - wallT * 2.2), y0 + X(L * 0.28)],
  ];
  const spores: Vec[][] = [];
  for (const s of [1, -1]) {
    els.push(
      filled(sac(s), toned(sp.color, 0.3), {
        key: s > 0 ? "sporeSac" : undefined,
      }),
    );
    for (let i = 0; i < 60; i++) {
      const fx = hashed(i, s > 0 ? 3 : 5);
      const fy = hashed(i, s > 0 ? 7 : 9);
      spores.push(
        oval(
          [
            s * lerp(X(R * 0.3), X(R) - wallT * 2.4, fx),
            y0 + X(L * lerp(0.3, 0.84, fy)),
          ],
          X(R) * 0.035,
          X(R) * 0.035,
          6,
        ),
      );
    }
  }
  els.push(many(spores, toned(sp.color, -0.15), "spores"));
  els.push(
    filled(
      [
        [-X(R * 0.22), y0 + X(L * 0.25)],
        [-X(R * 0.22), y0 + X(L * 0.88)],
        [X(R * 0.22), y0 + X(L * 0.88)],
        [X(R * 0.22), y0 + X(L * 0.25)],
      ],
      "#e8e0c4",
      { key: "columella" },
    ),
  );
  // The lid, beaked, over the mouth; under it the teeth and membrane.
  const lid: Vec[] = through(
    [
      [-X(R * 0.62), y0 + X(L)],
      [-X(R * 0.4), y0 + X(L * 1.1)],
      [0, y0 + X(L * 1.28)],
      [X(R * 0.4), y0 + X(L * 1.1)],
      [X(R * 0.62), y0 + X(L)],
    ],
    5,
  );
  els.push(filled(lid, toned(sp.capsuleColor, -0.18), { key: "operculum" }));
  const teeth: Vec[][] = [];
  for (let i = 0; i < 9; i++) {
    const x = lerp(-X(R * 0.55), X(R * 0.55), i / 8);
    teeth.push([
      [x, y0 + X(L * 0.93)],
      [x * 0.8, y0 + X(L * 1.01)],
    ]);
  }
  els.push(
    path(
      teeth.flatMap((t) => lined(t)),
      {
        key: "peristome",
        fill: null,
        stroke: "#d9cfae",
        width: X(R * 0.06),
        cap: "round",
      },
    ),
  );
  els.push(
    stroked(
      [
        [-X(R * 0.55), y0 + X(L * 1.0)],
        [X(R * 0.55), y0 + X(L * 1.0)],
      ],
      "#efe8d2",
      X(R * 0.04),
      { key: "epiphragm" },
    ),
  );
  els.push(
    stroked(
      [
        [0, y0 - 0.2],
        [0, y0],
      ],
      sp.setaColor,
      X(R * 0.25),
      { key: "seta" },
    ),
  );
  anchors["capsuleWall"] = [X(R) - wallT / 2, y0 + X(L * 0.6)];
  anchors["sporeSac"] = [X(R * 0.6), y0 + X(L * 0.5)];
  anchors["spores"] = [-X(R * 0.6), y0 + X(L * 0.6)];
  anchors["columella"] = [0, y0 + X(L * 0.5)];
  anchors["operculum"] = [X(R * 0.3), y0 + X(L * 1.12)];
  anchors["peristome"] = [-X(R * 0.4), y0 + X(L * 0.97)];
  anchors["epiphragm"] = [X(R * 0.1), y0 + X(L)];
  anchors["apophysis"] = [X(R * 0.5), y0 + X(L * 0.12)];
  anchors["seta"] = [0, y0 - 0.1];
  const pts: Vec[] = [
    [-X(R) - 0.1, y0 - 0.25],
    [X(R) + 0.1, y0 + X(L * 1.3)],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}
