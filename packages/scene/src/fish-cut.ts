/**
 * A cartilaginous fish cut down its middle, as a dogfish is opened in a
 * dissection: what Fish's `section` draws inside the outline of a shark
 * in profile (notebooks/assets.md, "Cartilaginous fish").
 *
 * The cut is the body's midline plane. Its face is the pale muscle,
 * the skin a rim round it. Along the top run the cartilage skeleton,
 * the chondrocranium round the brain and the column of vertebrae, which
 * carries on into the tail fin's upper lobe (a heterocercal tail), and
 * the spinal cord above it. Behind the head the gill arches cross the
 * pharynx, each with its red filaments, the five slits' insides. Below
 * them sits the heart in its own cavity: the sinus venosus, the atrium,
 * the ventricle and the conus arteriosus, in the order the blood takes,
 * sending it forward to the gills by the ventral aorta; the dorsal
 * aorta carries it back from them under the column. Behind the heart
 * the body cavity holds the liver, the largest organ, a quarter of the
 * body's weight and oily, under the J of the stomach; the spiral valve,
 * the intestine whose corkscrew fold slows the food; the rectal gland;
 * the kidneys along the roof; and the cloaca, opening between the
 * pelvic fins. In the snout, the ampullae of Lorenzini: pores in the
 * skin, each the end of a canal of jelly running in to a bulb of
 * sensing cells.
 *
 * Everything is placed by the body's own outline, a share along it (t,
 * 0 at the snout, 1 at the tail's root) and a share of the way from its
 * midline to its back or belly (k, 1 the back, -1 the belly), so it
 * fits any build a shark is drawn in. It reads nothing but the frame.
 */

import type { Element } from "./draw.ts";
import { circle, group, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

/** The body a cut is drawn in, as Fish solves it. */
export interface CutFrame {
  /** Its length, snout to the tail's root, and its greatest half-depth. */
  readonly S: number;
  readonly D: number;
  /** The head's length, as a share of S. */
  readonly hl: number;
  /** A point by its share along (t) and its height (k). */
  readonly at: (t: number, k: number) => Vec;
  /** The cut face: the outline, inset by the skin. */
  readonly face: readonly Vec[];
  /** Where each gill arch is, a share along. */
  readonly slits: readonly number[];
  /** Where the pelvic fins are, a share along. */
  readonly pelvic: number;
  /** The tail fin's root on the column, and its upper lobe's tip. */
  readonly root: Vec;
  readonly tip: Vec;
}

/** The tissues' own colors, kept in both themes as the body's are. */
export const CUT = {
  muscle: "#efd8cd",
  myomere: "#e2c3b5",
  cartilage: "#d3e2e6",
  cartilageEdge: "#a9c0c7",
  brain: "#e7aea0",
  cord: "#f7efdc",
  canal: "#c89c8e",
  pharynx: "#b86f68",
  gill: "#c8434a",
  cavity: "#f6e9e1",
  ventricle: "#a3262c",
  atrium: "#7e2d4c",
  sinus: "#6a3355",
  conus: "#b9434c",
  venous: "#6d3a6a",
  arterial: "#c73a3a",
  liver: "#d2b07a",
  liverFar: "#b8935c",
  stomach: "#dba08f",
  gut: "#e6b993",
  fold: "#b98266",
  lumen: "#8c4f3c",
  spleen: "#7b2836",
  rectal: "#d88fa1",
  kidney: "#8c3438",
  jelly: "#e4cc62",
  bulb: "#b8902e",
  pore: "#2a201c",
  nasal: "#c98d8a",
} as const;

/**
 * A band of width `w(i)` either side of a polyline. This and the
 * shapes after it are a cut's, shared with a crocodilian's up close
 * (reptile-close.ts).
 */
export function tube(pts: readonly Vec[], w: (i: number) => number): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const z = pts[Math.min(pts.length - 1, i + 1)]!;
    const dx = z[0] - a[0];
    const dy = z[1] - a[1];
    const n = Math.hypot(dx, dy) || 1;
    const h = w(i);
    left.push([p[0] - (dy / n) * h, p[1] + (dx / n) * h]);
    right.push([p[0] + (dy / n) * h, p[1] - (dx / n) * h]);
  });
  return [...left, ...right.reverse()];
}

/** Points along a quadratic Bézier, its start included. */
export function bend(a: Vec, c: Vec, z: Vec, n = 16): Vec[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const u = 1 - t;
    return [
      u * u * a[0] + 2 * u * t * c[0] + t * t * z[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * z[1],
    ] as Vec;
  });
}

/** An oval about `c`, `rx` along x and `ry` up, turned `deg`. */
export function oval(c: Vec, rx: number, ry: number, deg = 0, n = 24): Vec[] {
  const a = (deg * Math.PI) / 180;
  const ca = libm.cos(a);
  const sa = libm.sin(a);
  return Array.from({ length: n }, (_, i) => {
    const u = (2 * Math.PI * i) / n;
    const x = rx * libm.cos(u);
    const y = ry * libm.sin(u);
    return [c[0] + x * ca - y * sa, c[1] + x * sa + y * ca] as Vec;
  });
}

export const flat = (key: string, pts: readonly Vec[], fill: string): Element =>
  polygon(pts, { key, fill, stroke: null });

export const smooth = (
  key: string,
  pts: readonly Vec[],
  fill: string,
): Element => path(P.smooth(pts, true), { key, fill, stroke: null });

export const stroke = (
  key: string,
  pts: readonly Vec[],
  color: string,
  pen: number,
): Element =>
  path(P.smooth(pts, false), {
    key,
    color,
    width: 0,
    pen,
    cap: "round",
    join: "round",
  });

/**
 * A column of cartilage along a line: one band `h(i)` either side of
 * it, parted into centra by a line across it at every other point.
 */
function columnOf(
  line: readonly Vec[],
  h: (i: number) => number,
  key: string,
): Element[] {
  const parts: Vec[][] = [];
  for (let i = 2; i < line.length - 1; i += 2) {
    const a = line[i - 1]!;
    const z = line[i + 1]!;
    const dx = z[0] - a[0];
    const dy = z[1] - a[1];
    const n = Math.hypot(dx, dy) || 1;
    const p = line[i]!;
    const w = h(i);
    parts.push([
      [p[0] - (dy / n) * w, p[1] + (dx / n) * w],
      [p[0] + (dy / n) * w, p[1] - (dx / n) * w],
    ]);
  }
  return [
    flat(`${key}Band`, tube(line, h), CUT.cartilage),
    path(
      parts.flatMap((q) => P.polyline(q)),
      { key: `${key}Joints`, color: CUT.cartilageEdge, width: 0, pen: 0.01 },
    ),
  ];
}

/** The column's line: under the back, then up into the tail's upper lobe. */
function columnLine(f: CutFrame, t0: number): Vec[] {
  const n = 40;
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = t0 + ((1 - t0) * i) / n;
    return f.at(t, 0.3 - 0.22 * t);
  });
}

/**
 * What the cut draws: `inside`, clipped to the body, and `tail`, the
 * column carried on into the tail fin, drawn over the fin and under the
 * body.
 */
export function sectionOf(f: CutFrame): { inside: Element[]; tail: Element } {
  const { S, D, hl, at } = f;
  const pen = 0.016;
  const inside: Element[] = [];
  inside.push(flat("muscle", f.face, CUT.muscle));
  // The myomeres: the muscle's blocks, each a chevron pointing forward.
  const myo: Element[] = [];
  for (let i = 0, t = hl * 1.08; t < 0.97; i++, t += 0.045) {
    myo.push(
      stroke(
        `m${i}`,
        [at(t + 0.025, 0.95), at(t, 0.22), at(t + 0.025, -0.95)],
        CUT.myomere,
        pen * 0.7,
      ),
    );
  }
  inside.push(group({ key: "myomeres" }, myo));

  // The body cavity, from the heart's back wall to the cloaca, under
  // the kidneys and over the belly's wall. Its organs are placed by a
  // share u along it.
  const front = hl * 1.42;
  const back = f.pelvic + 0.01;
  const c = (u: number): number => lerp(front, back, u);
  const cavity: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    cavity.push(at(c(i / 24), 0.12 - 0.08 * (i / 24)));
  }
  for (let i = 24; i >= 0; i--) {
    cavity.push(at(c(i / 24), -0.88));
  }
  inside.push(smooth("bodyCavity", cavity, CUT.cavity));

  // The pharynx: the mouth's cavity running back to the esophagus,
  // crossed by the gill arches.
  const ph0 = hl * 0.5;
  const ph1 = hl * 1.48;
  const pharynx: Vec[] = [];
  for (let i = 0; i <= 16; i++) {
    pharynx.push(at(lerp(ph0, ph1, i / 16), lerp(-0.12, -0.04, i / 16)));
  }
  for (let i = 16; i >= 0; i--) {
    const u = i / 16;
    pharynx.push(
      at(lerp(ph0, ph1, u), lerp(-0.5, -0.36, u) + 0.2 * libm.pow(u, 4)),
    );
  }
  inside.push(smooth("pharynx", pharynx, CUT.pharynx));

  // The gill arches: a cartilage bar bowed forward at each slit, its
  // filaments behind it in a red comb.
  const arches: Element[] = [];
  const filaments: Element[] = [];
  f.slits.forEach((t, i) => {
    const bar = bend(
      at(t + 0.006, 0.02),
      at(t - 0.035 * hl, -0.24),
      at(t + 0.006, -0.52),
      12,
    );
    const comb: Vec[][] = [];
    bar.forEach((p, j) => {
      if (j > 0 && j < bar.length - 1) {
        const L = 0.12 * D * (1 - 1.2 * Math.abs(j / (bar.length - 1) - 0.5));
        comb.push([p, [p[0] - L, p[1] - 0.15 * L]]);
      }
    });
    filaments.push(
      path(
        comb.flatMap((q) => P.polyline(q)),
        {
          key: `gill${i}`,
          color: CUT.gill,
          width: 0,
          pen: pen * 1.2,
          cap: "round",
        },
      ),
    );
    arches.push(stroke(`arch${i}`, bar, CUT.cartilage, pen * 1.8));
  });
  inside.push(group({ key: "gillFilaments" }, filaments));
  inside.push(group({ key: "gillArches" }, arches));

  // The heart in its cavity, under the gills, in the blood's order:
  // the sinus venosus at the back, the atrium over the ventricle, out
  // by the conus arteriosus and forward under the gills by the ventral
  // aorta, a branch up to each arch.
  const h0 = hl * 0.96;
  const h1 = hl * 1.4;
  const peri: Vec[] = [];
  for (let i = 0; i <= 12; i++) {
    peri.push(at(lerp(h0, h1, i / 12), -0.46));
  }
  for (let i = 12; i >= 0; i--) {
    peri.push(at(lerp(h0, h1, i / 12), -0.9));
  }
  inside.push(smooth("pericardium", peri, CUT.cavity));
  const hx = (u: number): number => lerp(h0, h1, u);
  const ventricle = at(hx(0.42), -0.72);
  const conusEnd = at(hx(0.02), -0.64);
  const r = 0.17 * D;
  const aorta = bend(
    conusEnd,
    at(hl * 0.82, -0.58),
    at(f.slits[0]! - 0.05 * hl, -0.52),
    8,
  );
  inside.push(
    group({ key: "ventralAorta" }, [
      stroke("trunk", aorta, CUT.venous, pen * 1.8),
      path(
        f.slits.flatMap((t) =>
          P.polyline([
            at(Math.min(t, hx(0.05)), -0.6),
            at(t - 0.02 * hl, -0.47),
          ]),
        ),
        {
          key: "branches",
          color: CUT.venous,
          width: 0,
          pen: pen * 1.1,
          cap: "round",
        },
      ),
    ]),
  );
  inside.push(
    group({ key: "heart" }, [
      smooth(
        "sinusVenosus",
        oval(at(hx(0.88), -0.6), 0.5 * r, 0.42 * r, -35),
        CUT.sinus,
      ),
      smooth(
        "atrium",
        oval(at(hx(0.62), -0.56), 0.95 * r, 0.55 * r, 6),
        CUT.atrium,
      ),
      smooth(
        "ventricle",
        oval(ventricle, 0.95 * r, 0.72 * r, -10),
        CUT.ventricle,
      ),
      flat(
        "conusArteriosus",
        tube(
          bend(ventricle, at(hx(0.2), -0.76), conusEnd, 8),
          (i) => lerp(0.38, 0.26, i / 8) * r,
        ),
        CUT.conus,
      ),
    ]),
  );

  // The liver: two long lobes along the cavity's floor, the far one
  // showing below and behind the near; a quarter of the body's weight.
  const lobe = (u1: number, dk: number): Vec[] => {
    const pts: Vec[] = [];
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      pts.push(at(c(0.01 + u1 * u), lerp(-0.2, -0.64, libm.pow(u, 0.8)) + dk));
    }
    for (let i = 20; i >= 0; i--) {
      const u = i / 20;
      pts.push(at(c(0.01 + u1 * u), lerp(-0.84, -0.72, u) + dk));
    }
    return pts;
  };
  inside.push(
    group({ key: "liver" }, [
      smooth("far", lobe(0.8, -0.04), CUT.liverFar),
      smooth("near", lobe(0.68, 0.02), CUT.liver),
    ]),
  );

  // The esophagus, from the pharynx back into the stomach, which runs
  // back, turns down and comes forward: a J.
  const gullet = bend(
    at(ph1 - 0.01, -0.2),
    at(c(0.0), -0.08),
    at(c(0.08), -0.04),
    10,
  );
  const cardiac = bend(
    at(c(0.08), -0.04),
    at(c(0.52), 0.02),
    at(c(0.56), -0.24),
    14,
  );
  const pyloric = bend(
    at(c(0.56), -0.24),
    at(c(0.58), -0.5),
    at(c(0.42), -0.44),
    10,
  );
  const sw = (i: number): number =>
    i < cardiac.length
      ? 0.17 * D
      : lerp(0.17, 0.08, (i - cardiac.length) / 10) * D;
  inside.push(
    flat(
      "esophagus",
      tube(gullet, () => 0.07 * D),
      CUT.stomach,
    ),
    flat("stomach", tube([...cardiac, ...pyloric.slice(1)], sw), CUT.stomach),
  );
  // The spleen, by the stomach's bend.
  inside.push(
    smooth(
      "spleen",
      oval(at(c(0.62), -0.12), 0.06 * D, 0.1 * D, 55),
      CUT.spleen,
    ),
  );

  // The spiral valve: the intestine a thick roll, its fold a corkscrew
  // seen through its wall as slanting turns; the duodenum leads in.
  const v0 = 0.62;
  const v1 = 0.9;
  const valve: Vec[] = Array.from({ length: 13 }, (_, i) =>
    at(c(lerp(v0, v1, i / 12)), lerp(-0.38, -0.46, i / 12)),
  );
  const vr = 0.2 * D;
  const n = 8;
  const turns: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / n;
    const p = at(c(lerp(v0, v1, u)), lerp(-0.38, -0.46, u));
    const w = (0.38 * (back - front) * (v1 - v0) * S) / n;
    turns.push([
      [p[0] + w, p[1] + vr * 0.85],
      [p[0] - w, p[1] - vr * 0.85],
    ]);
  }
  inside.push(
    flat(
      "duodenum",
      tube(
        bend(at(c(0.42), -0.44), at(c(0.5), -0.62), valve[0]!, 8),
        () => 0.055 * D,
      ),
      CUT.gut,
    ),
    group({ key: "spiralValve" }, [
      flat(
        "wall",
        tube(valve, (i) => vr * (i === 0 || i === 12 ? 0.7 : 1)),
        CUT.gut,
      ),
      path(
        turns.flatMap((q) => P.polyline(q)),
        {
          key: "fold",
          color: CUT.fold,
          width: 0,
          pen: pen * 1.5,
          cap: "round",
        },
      ),
    ]),
  );
  // The colon, short, down to the cloaca; the rectal gland on it.
  const cl = at(f.pelvic, -0.99);
  const end = valve[12]!;
  inside.push(
    flat(
      "rectalGland",
      tube(
        bend(at(c(0.93), -0.38), at(c(0.95), -0.16), at(c(1.0), -0.1), 8),
        (i) => lerp(0.065, 0.04, i / 8) * D,
      ),
      CUT.rectal,
    ),
    flat(
      "colon",
      tube(
        bend(end, at(c(0.98), -0.55), cl, 8),
        (i) => lerp(0.1, 0.05, i / 8) * D,
      ),
      CUT.gut,
    ),
    smooth("cloaca", oval(cl, 0.016 * S, 0.035 * D), CUT.lumen),
  );

  // The kidneys, along the cavity's roof, over the gut that reaches
  // up to it.
  const kid = Array.from({ length: 21 }, (_, i) =>
    at(c(lerp(0.12, 0.97, i / 20)), 0.07 - 0.06 * (i / 20)),
  );
  inside.push(
    flat(
      "kidney",
      tube(kid, (i) => 0.05 * D * Math.min(1, 0.4 + i / 5, 0.4 + (20 - i) / 5)),
      CUT.kidney,
    ),
  );

  // The column: cartilage centra under the spinal cord, the dorsal
  // aorta beneath, from the back of the skull to the tail.
  const t0 = hl * 0.8;
  const spine = columnLine(f, t0);
  const h = (i: number): number => 0.085 * D * (1 - 0.45 * lerp(t0, 1, i / 40));
  const centra = columnOf(spine, h, "c");
  inside.push(
    stroke(
      "dorsalAorta",
      spine.map(
        (p, i) => [p[0], p[1] - 0.12 * D * (1 - 0.4 * (i / 40))] as Vec,
      ),
      CUT.arterial,
      pen * 1.4,
    ),
    group({ key: "vertebralColumn" }, centra),
    stroke(
      "spinalCord",
      spine.map(
        (p, i) => [p[0], p[1] + 0.11 * D * (1 - 0.45 * (i / 40))] as Vec,
      ),
      CUT.cord,
      pen * 1.6,
    ),
  );

  // The chondrocranium: one case of cartilage round the brain, its
  // rostrum running out into the snout, and the brain inside it.
  const s0 = 0.03;
  const s1 = hl * 0.82;
  const skull: Vec[] = [];
  for (let i = 0; i <= 18; i++) {
    const t = lerp(s0, s1, i / 18);
    skull.push(at(t, 0.6 + 0.16 * libm.sin((Math.PI * i) / 18)));
  }
  skull.push(at(s1 + 0.012, 0.2), at(s1 - 0.01, -0.1));
  for (let i = 18; i >= 0; i--) {
    skull.push(
      at(lerp(s0 + 0.04, s1 - 0.03, i / 18), lerp(0.28, -0.1, i / 18)),
    );
  }
  inside.push(
    group({ key: "chondrocranium" }, [smooth("case", skull, CUT.cartilage)]),
  );
  const brain: Vec[] = [];
  const b0 = hl * 0.24;
  const b1 = s1 - 0.012;
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    // The olfactory bulbs, the forebrain, the optic lobes, the
    // cerebellum and the medulla, swelling and narrowing in turn.
    const swell = 0.08 + 0.1 * Math.abs(libm.sin(2.5 * Math.PI * u));
    brain.push(at(lerp(b0, b1, u), 0.4 + swell));
  }
  for (let i = 20; i >= 0; i--) {
    brain.push(at(lerp(b0, b1, i / 20), 0.3 - 0.06 * (i / 20)));
  }
  inside.push(smooth("brain", brain, CUT.brain));

  // The ampullae of Lorenzini: pores on the snout's skin, each a canal
  // of jelly running in to a bulb, the bulbs in clusters.
  const clusters: { hub: Vec; pores: Vec[] }[] = [
    { hub: at(hl * 0.3, 0.1), pores: [] },
    { hub: at(hl * 0.34, -0.3), pores: [] },
  ];
  for (let i = 0; i < 20; i++) {
    const u = (0.5 + i * 0.6180339887) % 1;
    const up = i % 2 === 0;
    clusters[up ? 0 : 1]!.pores.push(
      at(lerp(0.01, hl * 0.5, u), up ? 0.92 : -0.9),
    );
  }
  const canals: Vec[][] = [];
  const bulbs: Element[] = [];
  const pores: Element[] = [];
  for (const { hub, pores: ps } of clusters) {
    for (const q of ps) {
      const line = bend(
        q,
        [lerp(q[0], hub[0], 0.3), lerp(q[1], hub[1], 0.7)],
        hub,
        8,
      );
      canals.push(line.slice(0, -1));
      const k = pores.length;
      bulbs.push(
        circle(0.022 * D, {
          key: `bulb${k}`,
          at: line[line.length - 2]!,
          fill: CUT.bulb,
          stroke: null,
        }),
      );
      pores.push(
        circle(0.0035 * S, {
          key: `pore${k}`,
          at: q,
          fill: CUT.pore,
          stroke: null,
        }),
      );
    }
  }
  inside.push(
    group({ key: "ampullae" }, [
      path(
        canals.flatMap((q) => P.smooth(q)),
        {
          key: "canals",
          color: CUT.jelly,
          width: 0,
          pen: pen * 0.9,
          cap: "round",
        },
      ),
      group({ key: "bulbs" }, bulbs),
      group({ key: "pores" }, pores),
    ]),
  );
  // The olfactory sac over the canals that pass it, which would
  // otherwise hide it.
  inside.push(
    smooth(
      "olfactorySac",
      oval(at(hl * 0.14, -0.4), 0.02 * S, 0.1 * D, -20),
      CUT.nasal,
    ),
  );

  // The column carried on into the tail fin's upper lobe, smaller
  // toward its tip: a shark's tail is heterocercal inside, whatever its
  // shape outside.
  const lobe2 = bend(
    f.root,
    [lerp(f.root[0], f.tip[0], 0.5), lerp(f.root[1], f.tip[1], 0.25)],
    [lerp(f.root[0], f.tip[0], 0.86), lerp(f.root[1], f.tip[1], 0.86)],
    24,
  );
  const tailCentra = columnOf(lobe2, (i) => 0.045 * D * (1 - i / 30), "c");
  return { inside, tail: group({ key: "tailColumn" }, tailCentra) };
}
