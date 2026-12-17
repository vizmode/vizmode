/**
 * A vine's organs up close and cut (plant-vine.ts draws it whole): a
 * pitcher plant's. Its lower pitcher whole beside the same pitcher cut
 * down its middle, front to back: the waxy zone under the rim, the
 * digestive zone below it, the fluid in its foot, the peristome rolled
 * inward over the mouth with its teeth, the lid's nectar glands under
 * it; one frame magnifying the waxy zone's surface, its lunate cells
 * under their wax, and one the digestive zone's, its glands each under
 * a hood. A climbing stem's leaf: its blade on its stalk, the midrib
 * running on as a tendril, coiled, to an upper pitcher. A male flower
 * or a female, by the plant's sex: four tepals, nectar glands on their
 * upper faces, round a column of stamens joined (the androphore) and
 * its head of anthers, or round a superior ovary and its four sessile
 * stigmas. Its capsule, and one split into its four valves, its seeds
 * hanging out. A seed, a thread with its body in its middle. In the
 * lens, the seed germinating on the soil: its root, its seed leaves,
 * then its first leaves, each ending in a pitcher two millimeters tall.
 *
 * Cut, a pitcher's wall in its digestive zone at its true proportions
 * (pitcherWallSection): the fluid over the inner cuticle and
 * epidermis, the glands sunk in pits under their hoods, each at a
 * vascular bundle's end; the mesophyll's packed cells with spirally
 * thickened cells among them; the outer epidermis with its stomata.
 * A frame magnifies one gland's three layers of cells.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { hashed, lined, oval, TAU, through } from "./plant-geom.ts";
import { SOIL, filled, stroked } from "./plant-organs.ts";
import {
  CHLOROPLAST,
  PHLOEM,
  XYLEM,
  cell,
  many,
  walls,
} from "./plant-sections.ts";
import {
  bladeHalf,
  pitcherElements,
  pitcherShape,
  segments,
} from "./plant-vine.ts";
import type {
  Organ,
  PitcherAnatomy,
  PlantBuild,
  PlantState,
} from "./plant-types.ts";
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

/** A magnifying frame: its sky the page's, what it shows clipped to it, its rim, and a line to `from`. */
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
    path(lined(corners, true), {
      fill: "background",
      stroke: null,
      trueColor: false,
    }),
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

/** Whether every point of `shape` lies in `box`: a frame's shapes are drawn only whole inside it, so what it draws is in its box. */
const inBox = (
  box: readonly [number, number, number, number],
  shape: readonly Vec[],
): boolean =>
  shape.every(
    (p) => p[0] >= box[0] && p[0] <= box[2] && p[1] >= box[1] && p[1] <= box[3],
  );

/** A curved body along `line`, `widths` across it at each point. */
function bodyAlong(line: readonly Vec[], widths: readonly number[]): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = line.length - 1;
  for (let i = 0; i <= n; i++) {
    const a = line[Math.max(0, i - 1)]!;
    const c = line[Math.min(n, i + 1)]!;
    const d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
    const nx = -(c[1] - a[1]) / d;
    const ny = (c[0] - a[0]) / d;
    const h = widths[i]! / 2;
    left.push([line[i]![0] + nx * h, line[i]![1] + ny * h]);
    right.push([line[i]![0] - nx * h, line[i]![1] - ny * h]);
  }
  return [...left, ...right.reverse()];
}

/** A pitcher's tissues, its species' or a typical pitcher plant's (Raffles' pitcher plant's, plant.ts). */
function anatomyOf(b: PlantBuild): PitcherAnatomy {
  const a = b.pitcher.anatomy ?? {};
  return {
    wall: a.wall ?? 630,
    waxyWall: a.waxyWall ?? 440,
    outerCuticle: a.outerCuticle ?? 0.005,
    outerEpidermis: a.outerEpidermis ?? 0.028,
    innerEpidermis: a.innerEpidermis ?? 0.033,
    innerCuticle: a.innerCuticle ?? 0.013,
    gland: a.gland ?? 160,
    glandDepth: a.glandDepth ?? 63,
    density: a.density ?? 13.9,
    head: a.head ?? 19.1,
    second: a.second ?? 13,
    third: a.third ?? 9,
    lunate: a.lunate ?? 40,
    wax: a.wax ?? 5,
  };
}

/** A digestive gland's color (judged: dark, purplish red, from photographs of the genus's glands). */
const GLAND = "#7b4a3e";
/** Its three layers of cells, from its face in: judged tones of it, paling inward. */
const GLAND_LAYERS = ["#8a5446", "#b07a62", "#cfa486"] as const;
/** A cut wall's living tissue (judged, a pale green). */
const MESOPHYLL = "#c9d8a4";
/** The wax over the waxy zone, white (its bloom). */
const WAX = "#f4f4ec";

// ----- The pitcher ---------------------------------------------------------------------------

/**
 * A lower pitcher whole, and beside it the same pitcher cut down its
 * middle, front to back, with two frames on the inside of its wall.
 */
function drawPitcherClose(b: PlantBuild): Whole {
  const pt = b.pitcher;
  const an = anatomyOf(b);
  const k = 3.5 / (pt.lower + pt.spur * 0.7);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const line = 0.012;
  // ----- Whole, its front (and wings) toward the cut half.
  const f = pitcherShape(pt, false, [-2.35, -1.8], k, 1, 1, 0.35);
  const a = f.attach;
  const tendril = through(
    [
      [a[0] - 0.95, a[1] + 0.95],
      [a[0] - 0.6, a[1] + 0.2],
      [a[0] - 0.2, a[1] - 0.02],
      [a[0], a[1]],
    ],
    6,
  );
  // A tendril a few millimeters across (judged).
  els.push(
    stroked(tendril, toned(b.leaf.color, -0.05), Math.max(0.02, 0.3 * k), {
      key: "tendril",
    }),
  );
  els.push(group({}, pitcherElements(pt, false, f, line, true)));
  pts.push(...f.pts, ...tendril);
  anchors["pitcher"] = f.at["pitcher"]!;
  anchors["lid"] = f.at["lid"]!;
  anchors["peristome"] = f.at["peristome"]!;
  anchors["column"] = f.at["column"]!;
  anchors["spur"] = f.at["spur"]!;
  anchors["wings"] = f.at["wings"]!;
  anchors["tendril"] = tendril[Math.round(tendril.length * 0.4)]!;
  if (f.fringe.length > 0) {
    anchors["fringe"] = f.fringe[Math.round(f.fringe.length * 0.45)]![1]!;
  }
  // ----- The half, cut front to back, its inside toward us.
  const foot: Vec = [0.45, -1.8];
  const g = pitcherShape(pt, false, foot, k, 1, 1, 0.35);
  const yF = g.mouthAt;
  const yR = g.rear[1] - foot[1];
  const wall = Math.max((an.wall / 10000) * k, 0.02);
  const front = (s: number): Vec => [
    foot[0] + g.half(s * yF),
    foot[1] + s * yF,
  ];
  const rear = (s: number): Vec => [foot[0] - g.half(s * yR), foot[1] + s * yR];
  const inward = (p: Vec, side: number): Vec => [p[0] - side * wall, p[1]];
  const side = (
    from: number,
    to: number,
    at: (s: number) => Vec,
    sgn: number,
  ): Vec[] => {
    const out: Vec[] = [];
    const n = 24;
    for (let i = 0; i <= n; i++) {
      out.push(inward(at(lerp(from, to, i / n)), sgn));
    }
    return out;
  };
  const s0 = wall / Math.max(yF, 1e-6);
  const waxFrom = 1 - pt.waxy;
  // The far wing, beyond the cut, along the front.
  els.push(filled(g.wing, toned(pt.color, -0.06)));
  els.push(segments(g.fringe, toned(pt.color, -0.25), line * 0.7));
  pts.push(...g.wing, ...g.fringe.flat());
  // The inside of the far half: the digestive zone, glossy; the waxy zone over it, its bloom pale.
  const digest = [
    ...side(s0, waxFrom, front, 1),
    ...side(waxFrom, s0, rear, -1),
  ];
  const waxy = [...side(waxFrom, 1, front, 1), ...side(1, waxFrom, rear, -1)];
  const glossy = toned(pt.innerColor, -0.2);
  els.push(
    group({ key: "digestiveZone" }, [
      filled(digest, glossy),
      // Its gloss: a highlight down it (judged).
      filled(
        through(
          [
            inward(front(0.18), 2.6),
            inward(front(waxFrom * 0.95), 3.2),
            inward(front(waxFrom * 0.95), 4.4),
            inward(front(0.2), 3.6),
          ],
          4,
          true,
        ),
        toned(glossy, 0.12),
        { opacity: 0.5 },
      ),
    ]),
  );
  els.push(
    group({ key: "waxyZone" }, [
      filled(waxy, mix(pt.innerColor, WAX, 0.5)),
      stroked(
        [inward(front(waxFrom), 1), inward(rear(waxFrom), -1)],
        toned(pt.innerColor, -0.15),
        line * 0.5,
        { opacity: 0.6 },
      ),
    ]),
  );
  anchors["digestiveZone"] = [
    lerp(
      inward(front(0.75 * waxFrom), 1)[0],
      inward(rear(0.7 * waxFrom), -1)[0],
      0.25,
    ),
    foot[1] + 0.75 * waxFrom * yF,
  ];
  const waxAt: Vec = [
    lerp(
      inward(front(lerp(waxFrom, 1, 0.5)), 1)[0],
      inward(rear(lerp(waxFrom, 1, 0.5)), -1)[0],
      0.75,
    ),
    foot[1] + lerp(waxFrom, 1, 0.5) * lerp(yF, yR, 0.75),
  ];
  anchors["waxyZone"] = waxAt;
  // The fluid in its foot, to `fluid` of the height of its mouth's front.
  const level = pt.fluid;
  const fluid = [
    ...side(s0, level, front, 1),
    ...side((level * yF) / yR, s0 * (yF / yR), rear, -1),
  ];
  els.push(
    group({ key: "fluid" }, [
      filled(fluid, pt.fluidColor, { opacity: 0.8 }),
      stroked(
        [inward(front(level), 1), inward(rear((level * yF) / yR), -1)],
        toned(pt.fluidColor, -0.3),
        line * 1.4,
      ),
    ]),
  );
  anchors["fluid"] = [foot[0], foot[1] + level * yF * 0.5];
  // The cut wall, front and rear, and the column at the rear up to the lid's hinge.
  const band = (at: (s: number) => Vec, sgn: number, to: number): Vec[] => {
    const outer: Vec[] = [];
    const inner: Vec[] = [];
    const n = 30;
    for (let i = 0; i <= n; i++) {
      const p = at(lerp(0, to, i / n));
      outer.push(p);
      inner.push(inward(p, sgn));
    }
    return [...outer, ...inner.reverse()];
  };
  const bottom: Vec[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    const x = lerp(front(0)[0], rear(0)[0], t);
    const dip = libm.sin(Math.PI * t) * Math.min(yF * 0.04, g.half(0) * 0.5);
    bottom.push([x, foot[1] - dip]);
  }
  const floor = [
    ...bottom,
    ...[...bottom].reverse().map((p): Vec => [p[0], p[1] + wall]),
  ];
  const cutColor = toned(pt.color, -0.12);
  const cutWall = [band(front, 1, 1), band(rear, -1, 1), floor];
  els.push(
    group({ key: "cutWall" }, [
      many(cutWall, cutColor),
      walls(cutWall, toned(pt.color, -0.3), line * 0.5),
    ]),
  );
  anchors["cutWall"] = front(0.35);
  pts.push(...cutWall.flat());
  // The peristome cut: rolled out over the wall's outside and in over
  // the mouth, curving down, its teeth at its inner edge (T-shaped in
  // section, the flora's).
  const per = Math.max(pt.peristome * k, 0.06);
  const teeth = Math.max(pt.teeth * k, 0.02);
  const rim = (at: Vec, sgn: number): { shape: Vec[]; teeth: Vec[][] } => {
    const x = (dx: number): number => at[0] + sgn * dx;
    const th = per * 0.32;
    const shape = through(
      [
        [x(per * 0.42), at[1] - per * 0.3],
        [x(per * 0.3), at[1] + th * 0.7],
        [x(-per * 0.1), at[1] + th],
        [x(-per * 0.55), at[1] + th * 0.5],
        [x(-per * 0.8), at[1] - per * 0.25],
        [x(-per * 0.68), at[1] - per * 0.3],
        [x(-per * 0.5), at[1] - th * 0.1],
        [x(-per * 0.1), at[1] - th * 0.4],
        [x(per * 0.2), at[1] - per * 0.1],
      ],
      4,
      true,
    );
    const tip: Vec = [x(-per * 0.74), at[1] - per * 0.28];
    const tt: Vec[][] = [
      [
        [tip[0] - sgn * teeth * 0.15, tip[1]],
        [tip[0] - sgn * teeth * 0.1, tip[1] - teeth],
        [tip[0] + sgn * teeth * 0.15, tip[1]],
      ],
    ];
    return { shape, teeth: tt };
  };
  const rimF = rim(front(1), 1);
  // The column cut: the peristome rising at the rear to the hinge.
  const hinge = g.hinge;
  const cw = Math.max(per * 0.9, wall * 2);
  const colLine = through(
    [
      rear(1),
      [
        lerp(rear(1)[0], hinge[0], 0.6) - cw * 0.3,
        lerp(rear(1)[1], hinge[1], 0.6),
      ],
      hinge,
    ],
    6,
  );
  const colBody = bodyAlong(
    colLine,
    colLine.map((_, i) => cw * lerp(1, 1.5, i / (colLine.length - 1))),
  );
  const rimR = rim([rear(1)[0] + cw * 0.3, rear(1)[1]], -1);
  els.push(
    group({}, [
      filled(colBody, toned(pt.peristomeColor, -0.06)),
      stroked(
        [...colBody, colBody[0]!],
        toned(pt.peristomeColor, -0.3),
        line * 0.6,
      ),
    ]),
  );
  els.push(
    group({}, [
      many([rimF.shape, rimR.shape], pt.peristomeColor),
      walls(
        [rimF.shape, rimR.shape],
        toned(pt.peristomeColor, -0.3),
        line * 0.6,
      ),
      many([...rimF.teeth, ...rimR.teeth], toned(pt.peristomeColor, -0.15)),
    ]),
  );
  pts.push(...colBody, ...rimF.shape, ...rimR.shape);
  // The lid cut: a plate over the mouth from its hinge, its nectar glands in a band round its underside's edge.
  const lidL = pt.lid * k;
  const lt = Math.max(lidL * 0.025, 0.025);
  const la = 14 * (Math.PI / 180);
  const dir: Vec = [libm.cos(la), libm.sin(la)];
  const nrm: Vec = [-dir[1], dir[0]];
  const lidAt = (u: number, v: number): Vec => {
    const dome = libm.sin(Math.PI * u) * lidL * 0.05;
    return [
      hinge[0] + dir[0] * u * lidL + nrm[0] * (v + dome),
      hinge[1] + cw * 0.3 + dir[1] * u * lidL + nrm[1] * (v + dome),
    ];
  };
  const lidUp: Vec[] = [];
  const lidDown: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const th = lt * (u < 0.9 ? 1 : lerp(1, 0.4, (u - 0.9) / 0.1));
    lidUp.push(lidAt(u, th / 2));
    lidDown.push(lidAt(u, -th / 2));
  }
  const lid = [...lidUp, ...lidDown.reverse()];
  els.push(
    group({}, [
      filled(lid, toned(pt.color, 0.02)),
      stroked([...lid, lid[0]!], toned(pt.color, -0.25), line * 0.7),
    ]),
  );
  const gr = Math.max((pt.lidGlands / 2) * k, 0.01);
  const nectar: Vec[][] = [];
  for (let i = 0; i < 18; i++) {
    const u = i < 6 ? lerp(0.08, 0.2, i / 5) : lerp(0.7, 0.95, (i - 6) / 11);
    nectar.push(oval(lidAt(u, -lt / 2 - gr * 0.7), gr, gr * 0.8, 8));
  }
  els.push(many(nectar, "#d6a03c", "nectarGlands"));
  anchors["nectarGlands"] = nectar[12]![0]!;
  // Its spur behind the hinge.
  const sp = pt.spur * k;
  const sFoot: Vec = [hinge[0] - cw * 0.3, hinge[1] + cw * 0.4];
  els.push(
    stroked(
      [sFoot, [sFoot[0] - sp * 0.55, sFoot[1] + sp * 0.8]],
      toned(pt.color, -0.2),
      line * 1.4,
    ),
  );
  pts.push(...lid, sFoot, [sFoot[0] - sp * 0.55, sFoot[1] + sp * 0.8]);
  // ----- The frames: the waxy zone's surface above, the digestive zone's below.
  const waxBox: [number, number, number, number] = [2.3, 0.2, 4.05, 1.85];
  els.push(frameOf(waxBox, waxySurface(b, an, waxBox), waxAt, "waxyFrame"));
  const glandFrom: Vec = anchors["digestiveZone"];
  const glandBox: [number, number, number, number] = [2.3, -1.85, 4.05, -0.2];
  const gs = glandSurface(b, an, glandBox);
  els.push(frameOf(glandBox, gs.els, glandFrom, "glandFrame"));
  Object.assign(anchors, gs.anchors, waxyAnchors(waxBox));
  pts.push(
    [waxBox[0], waxBox[1]],
    [waxBox[2], waxBox[3]],
    [glandBox[0], glandBox[1]],
    [glandBox[2], glandBox[3]],
  );
  return { els, pts, anchors };
}

/** Where a waxy frame's parts are. */
function waxyAnchors(
  box: readonly [number, number, number, number],
): Record<string, Vec> {
  const [x0, y0, x1, y1] = box;
  return {
    lunateCells: [lerp(x0, x1, 0.5), lerp(y0, y1, 0.42)],
    wax: [lerp(x0, x1, 0.2), lerp(y0, y1, 0.85)],
  };
}

/**
 * The waxy zone's surface magnified: its epidermis's cells, the lunate
 * cells among them, crescents whose horns point down the pitcher, and
 * a film of wax crystals over everything; a quarter of a millimeter
 * across (judged), up toward the rim.
 */
function waxySurface(
  b: PlantBuild,
  an: PitcherAnatomy,
  box: readonly [number, number, number, number],
): Element[] {
  const [x0, y0, x1, y1] = box;
  const across = 260;
  const k = (x1 - x0) / across;
  const tone = mix(b.pitcher.innerColor, WAX, 0.3);
  const out: Element[] = [
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      tone,
    ),
  ];
  // Its epidermal cells, about 30 µm (judged), in staggered rows.
  const cw = 30 * k;
  const ch = 22 * k;
  const cells: Vec[][] = [];
  for (let r = 0; r * ch < y1 - y0 + ch; r++) {
    for (let c = -1; c * cw < x1 - x0 + cw; c++) {
      const x = x0 + c * cw + (r % 2) * cw * 0.5;
      const y = y0 + r * ch;
      const c1 = cell(
        x + cw * 0.04,
        y + ch * 0.05,
        cw * 0.92,
        ch * 0.9,
        ch * 0.2,
      );
      if (inBox(box, c1)) {
        cells.push(c1);
      }
    }
  }
  out.push(walls(cells, toned(tone, -0.12), 0.006));
  // Its lunate cells: crescents `lunate` µm across, one about every 80 µm (judged).
  const L = an.lunate * k;
  const moons: Vec[][] = [];
  const slits: Vec[][] = [];
  const gap = 80 * k;
  for (let r = 0; r * gap * 0.8 < y1 - y0 + gap; r++) {
    for (let c = 0; c * gap < x1 - x0 + gap; c++) {
      const cx =
        x0 +
        gap * 0.4 +
        c * gap +
        (r % 2) * gap * 0.5 +
        (hashed(r * 7 + c, 31) - 0.5) * gap * 0.2;
      const cy =
        y0 +
        gap * 0.3 +
        r * gap * 0.8 +
        (hashed(r * 7 + c, 32) - 0.5) * gap * 0.15;
      const arc: Vec[] = [];
      const inner: Vec[] = [];
      for (let i = 0; i <= 12; i++) {
        const a = Math.PI * (i / 12);
        arc.push([
          cx + libm.cos(a) * L * 0.5,
          cy - L * 0.05 + libm.sin(a) * L * 0.42,
        ]);
        inner.push([
          cx + libm.cos(a) * L * 0.36,
          cy - L * 0.18 + libm.sin(a) * L * 0.22,
        ]);
      }
      const moon = [...arc, ...inner.reverse()];
      if (!inBox(box, moon)) {
        continue;
      }
      moons.push(moon);
      slits.push([
        [cx - L * 0.28, cy - L * 0.08],
        [cx, cy - L * 0.02],
        [cx + L * 0.28, cy - L * 0.08],
      ]);
    }
  }
  out.push(
    group({ key: "lunateCells" }, [
      many(moons, toned(tone, 0.06)),
      walls(moons, toned(tone, -0.25), 0.008),
      segments(slits, toned(tone, -0.4), 0.008),
    ]),
  );
  // The wax over it all: a film of crystals, drawn as a pale stipple, its crystals far too small to draw one by one.
  const flakes: Vec[][] = [];
  for (let i = 0; i < 420; i++) {
    const r = 0.012;
    const x = lerp(x0 + r, x1 - r, hashed(i, 41));
    const y = lerp(y0 + r, y1 - r, hashed(i, 42));
    const a = hashed(i, 43) * Math.PI;
    flakes.push([
      [x - libm.cos(a) * r, y - libm.sin(a) * r],
      [x + libm.cos(a) * r, y + libm.sin(a) * r],
    ]);
  }
  out.push(
    group({ key: "wax" }, [
      filled(
        [
          [x0, y0],
          [x1, y0],
          [x1, y1],
          [x0, y1],
        ],
        WAX,
        { opacity: 0.28 },
      ),
      segments(flakes, WAX, 0.006),
    ]),
  );
  return out;
}

/**
 * The digestive zone's surface magnified: its glands `gland` µm across,
 * `density` a square millimeter, each in a pit under a hood of the
 * epidermis overhanging it from above, toward the pitcher's foot.
 */
function glandSurface(
  b: PlantBuild,
  an: PitcherAnatomy,
  box: readonly [number, number, number, number],
): { els: Element[]; anchors: Record<string, Vec> } {
  const [x0, y0, x1, y1] = box;
  const across = 1200;
  const k = (x1 - x0) / across;
  const glossy = toned(b.pitcher.innerColor, -0.08);
  const out: Element[] = [
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      glossy,
    ),
  ];
  const step = Math.sqrt(1 / an.density) * 1000 * k;
  const R = (an.gland / 2) * k;
  const glands: Vec[][] = [];
  const pits: Vec[][] = [];
  const hoods: Vec[][] = [];
  for (let r = 0; r * step * 0.87 < y1 - y0 + step; r++) {
    for (let c = -1; c * step < x1 - x0 + step; c++) {
      const j = r * 13 + c;
      const cx =
        x0 +
        step * 0.3 +
        c * step +
        (r % 2) * step * 0.5 +
        (hashed(j, 51) - 0.5) * step * 0.25;
      const cy =
        y0 + step * 0.35 + r * step * 0.87 + (hashed(j, 52) - 0.5) * step * 0.2;
      const pit = oval([cx, cy + R * 0.1], R * 1.2, R * 1.15, 18);
      // The hood: a crescent of epidermis over the gland's upper part.
      const outer: Vec[] = [];
      const inner: Vec[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = Math.PI * (i / 14);
        outer.push([
          cx + libm.cos(a) * R * 1.25,
          cy + R * 0.15 + libm.sin(a) * R * 1.05,
        ]);
        inner.push([
          cx + libm.cos(a) * R * 1.1,
          cy + R * 0.12 + libm.sin(a) * R * 0.32,
        ]);
      }
      const hood = [...outer, ...inner.reverse()];
      if (!inBox(box, pit) || !inBox(box, hood)) {
        continue;
      }
      pits.push(pit);
      glands.push(oval([cx, cy], R, R * 0.9, 18));
      hoods.push(hood);
    }
  }
  out.push(many(pits, toned(glossy, -0.14)));
  out.push(
    group({ key: "glands" }, [
      many(glands, GLAND),
      walls(glands, toned(GLAND, -0.25), 0.006),
    ]),
  );
  out.push(
    group({ key: "hoods" }, [
      many(hoods, toned(glossy, 0.1)),
      walls(hoods, toned(glossy, -0.25), 0.006),
    ]),
  );
  const mid = Math.floor(glands.length / 2);
  return {
    els: out,
    anchors: {
      glands: glands[mid]![Math.round(18 * 0.75)]!,
      hoods: hoods[mid]![7]!,
    },
  };
}

// ----- The wall cut --------------------------------------------------------------------------

/**
 * A pitcher's wall cut through in its digestive zone, at its true
 * proportions, the inside (the fluid) above, the outside below, the way
 * to the mouth to the right: `wall` µm thick, its layers each the share
 * the anatomy gives; its glands in their pits at the inner face, each
 * at a vascular bundle's end under a hood overhanging it from the
 * mouth's side; the mesophyll's packed cells, with no air spaces, and
 * spirally thickened cells among them; stomata in the outer epidermis.
 * A frame magnifies the middle gland, its three layers of cells.
 */
export function pitcherWallSection(b: PlantBuild): Whole {
  const an = anatomyOf(b);
  const pt = b.pitcher;
  const x0 = -3.75;
  const x1 = 0.95;
  const across = 1200;
  const k = (x1 - x0) / across;
  const W = an.wall * k;
  const yOut = -1.45;
  const yIn = yOut + W;
  const yTop = yIn + 0.5;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const oc = Math.max(an.outerCuticle * an.wall * k, 0.006);
  const oe = an.outerEpidermis * an.wall * k;
  const ie = an.innerEpidermis * an.wall * k;
  const ic = Math.max(an.innerCuticle * an.wall * k, 0.008);
  const rect = (ya: number, yb: number): Vec[] => [
    [x0, ya],
    [x1, ya],
    [x1, yb],
    [x0, yb],
  ];
  // The fluid over the inner face.
  els.push(
    filled(rect(yIn, yTop), pt.fluidColor, { key: "fluid", opacity: 0.75 }),
  );
  anchors["fluid"] = [lerp(x0, x1, 0.3), lerp(yIn, yTop, 0.6)];
  // The glands' places along the cut: a section meets a gland every
  // 1 / (density × gland) millimeters on average; three, placed evenly.
  const R = (an.gland / 2) * k;
  const depth = an.glandDepth * k;
  const at = [0.2, 0.54, 0.86].map((u) => lerp(x0, x1, u));
  // The mesophyll: packed cells, about 35 µm (judged).
  const yMesoTop = yIn - ie - ic;
  const yMesoBot = yOut + oc + oe;
  els.push(filled(rect(yMesoBot, yMesoTop), MESOPHYLL, { key: "mesophyll" }));
  const size = 35 * k;
  const cells: Vec[][] = [];
  const rows = Math.max(1, Math.round((yMesoTop - yMesoBot) / size));
  const ch = (yMesoTop - yMesoBot) / rows;
  for (let r = 0; r < rows; r++) {
    const cwid = size * lerp(1.15, 0.9, hashed(r, 61));
    for (let c = 0; c * cwid < x1 - x0; c++) {
      const x = x0 + c * cwid + (r % 2) * cwid * 0.5;
      const y = yMesoBot + r * ch;
      if (x + cwid > x1) {
        continue;
      }
      // Not where a gland sits.
      if (
        at.some((g) => Math.abs(x + cwid / 2 - g) < R * 1.1) &&
        y + ch > yIn - depth - R * 1.9
      ) {
        continue;
      }
      cells.push(
        cell(x + cwid * 0.03, y + ch * 0.04, cwid * 0.94, ch * 0.92, ch * 0.25),
      );
    }
  }
  els.push(walls(cells, toned(MESOPHYLL, -0.22), 0.005));
  // Chloroplasts, few: the pitcher's wall is pale (judged).
  const plastids: Vec[][] = [];
  for (let i = 0; i < 70; i++) {
    plastids.push(
      oval(
        [lerp(x0, x1, hashed(i, 62)), lerp(yMesoBot, yMesoTop, hashed(i, 63))],
        0.012,
        0.008,
        6,
        hashed(i, 64) * 3,
      ),
    );
  }
  els.push(many(plastids, mix(CHLOROPLAST, MESOPHYLL, 0.3)));
  anchors["mesophyll"] = [lerp(x0, x1, 0.36), lerp(yMesoBot, yMesoTop, 0.4)];
  // Spirally thickened cells among them (Metcalfe and Chalk's), long, their walls banded (judged size).
  const spirals: Vec[][] = [];
  const bands: Vec[][] = [];
  for (let i = 0; i < 4; i++) {
    const cx = lerp(x0, x1, [0.08, 0.37, 0.7, 0.97][i]!);
    const cy = lerp(yMesoBot, yMesoTop, [0.3, 0.62, 0.25, 0.55][i]!);
    const L = 90 * k;
    const H = 24 * k;
    spirals.push(cell(cx - L / 2, cy - H / 2, L, H, H * 0.45));
    for (let j = 0; j < 7; j++) {
      const x = cx - L * 0.42 + (j * L * 0.84) / 6;
      bands.push([
        [x - H * 0.25, cy - H * 0.45],
        [x + H * 0.25, cy + H * 0.45],
      ]);
    }
  }
  els.push(
    group({ key: "spiralCells" }, [
      many(spirals, "#eef0d8"),
      walls(spirals, "#8f8a5a", 0.008),
      segments(bands, "#8f8a5a", 0.01),
    ]),
  );
  anchors["spiralCells"] = [lerp(x0, x1, 0.37), lerp(yMesoBot, yMesoTop, 0.62)];
  // The vascular bundles: cut across in the mesophyll's middle, each
  // sending a strand up to a gland's foot (the glands sit at the
  // bundles' ends, the flora's).
  const bundles: Vec[][] = [];
  const xy: Vec[][] = [];
  const ph: Vec[][] = [];
  const strands: Vec[][] = [];
  const bR = 30 * k;
  const yB = lerp(yMesoBot, yMesoTop, 0.42);
  for (const [i, g] of at.entries()) {
    const c: Vec = [g + (i - 1) * R * 0.4, yB];
    bundles.push(oval(c, bR * 1.3, bR, 16));
    for (let j = 0; j < 4; j++) {
      xy.push(
        oval(
          [c[0] - bR * 0.6 + j * bR * 0.4, c[1] + bR * 0.25],
          bR * 0.17,
          bR * 0.17,
          8,
        ),
      );
    }
    ph.push(oval([c[0], c[1] - bR * 0.45], bR * 0.8, bR * 0.3, 12));
    strands.push(
      through(
        [
          c,
          [lerp(c[0], g, 0.6), lerp(c[1], yIn - depth - R * 1.6, 0.6)],
          [g, yIn - depth - R * 1.55],
        ],
        5,
      ),
    );
  }
  els.push(
    group({ key: "bundles" }, [
      many(bundles, "#efe8c8"),
      walls(bundles, "#a89a5e", 0.008),
      ...strands.map((s) => stroked(s, XYLEM, 0.03)),
      many(xy, XYLEM),
      many(ph, PHLOEM),
    ]),
  );
  anchors["bundles"] = [at[0]! - R * 0.4 + bR * 1.2, yB];
  // The inner epidermis and its cuticle, broken by the glands' pits,
  // each pit's upper edge (toward the mouth, to the right) drawn out
  // over its gland as a hood.
  const inner: Vec[][] = [];
  const cuticle: Vec[][] = [];
  const pits: Vec[][] = [];
  const hoods: Vec[][] = [];
  const glands: Vec[][] = [];
  const heads: Vec[][] = [];
  const seconds: Vec[][] = [];
  const thirds: Vec[][] = [];
  let x = x0;
  for (const g of [...at, x1 + R * 3]) {
    const left = g - R * 1.25;
    if (left > x) {
      inner.push(
        rect(yIn - ie - ic, yIn - ic).map(([px, py]): Vec => [
          px === x0 ? x : left,
          py,
        ]),
      );
      cuticle.push(
        rect(yIn - ic, yIn).map(([px, py]): Vec => [px === x0 ? x : left, py]),
      );
    }
    x = g + R * 1.25;
    if (g > x1) {
      break;
    }
    // The pit: sunk `glandDepth` under the face, the gland in it.
    const pit: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = Math.PI + (Math.PI * i) / 16;
      pit.push([
        g + libm.cos(a) * R * 1.2,
        yIn - ic - ie * 0.5 + libm.sin(a) * (depth + R * 1.1),
      ]);
    }
    pits.push(pit);
    const gc: Vec = [g, yIn - depth - R * 0.55];
    const gl = oval(gc, R, R * 0.62, 28);
    glands.push(gl);
    const shrink = (t: number): Vec[] =>
      oval(
        gc,
        Math.max(R - t * k, 0.01),
        Math.max(R * 0.62 - t * k, 0.008),
        28,
      );
    heads.push(gl);
    seconds.push(shrink(an.head));
    thirds.push(shrink(an.head + an.second));
    // The hood: the epidermis from the pit's upper side, over the gland toward the foot.
    hoods.push(
      through(
        [
          [g + R * 1.3, yIn],
          [g + R * 0.2, yIn - ic * 0.2],
          [g - R * 0.5, yIn - ie * 1.2],
          [g - R * 0.42, yIn - ie * 2.4],
          [g + R * 0.2, yIn - ie * 1.9],
          [g + R * 1.05, yIn - ie * 1.4 - ic],
        ],
        4,
        true,
      ),
    );
  }
  els.push(many(pits, pt.fluidColor));
  els.push(
    group({ key: "glands" }, [
      many(heads, GLAND_LAYERS[0]),
      many(seconds, GLAND_LAYERS[1]),
      many(thirds, GLAND_LAYERS[2]),
      walls(glands, toned(GLAND, -0.2), 0.008),
    ]),
  );
  els.push(
    group({ key: "innerEpidermis" }, [
      many(inner, "#eef2dc"),
      walls(inner, "#9aa47a", 0.006),
    ]),
  );
  els.push(many(cuticle, "#d9c27a", "cuticle"));
  els.push(
    group({ key: "hoods" }, [
      many(hoods, "#e2ebc4"),
      walls(hoods, "#6f7f4a", 0.012),
    ]),
  );
  anchors["innerEpidermis"] = [lerp(x0, x1, 0.38), yIn - ic - ie * 0.5];
  anchors["cuticle"] = [lerp(x0, x1, 0.7), yIn - ic * 0.5];
  anchors["glands"] = [at[0]!, yIn - depth - R * 0.55];
  anchors["hoods"] = [at[0]! - R * 0.1, yIn - ie];
  // The outer epidermis and cuticle, its stomata.
  const outer = rect(yOut + oc, yOut + oc + oe);
  const ocells: Vec[][] = [];
  const ow = 25 * k;
  for (let c = 0; (c + 1) * ow <= x1 - x0; c++) {
    ocells.push(
      cell(
        x0 + c * ow + ow * 0.04,
        yOut + oc + oe * 0.06,
        ow * 0.92,
        oe * 0.88,
        oe * 0.3,
      ),
    );
  }
  els.push(
    group({ key: "outerEpidermis" }, [
      filled(outer, "#e6ecd0"),
      walls(ocells, "#9aa47a", 0.005),
    ]),
  );
  els.push(filled(rect(yOut, yOut + oc), "#d9c27a"));
  const stomata: Vec[][] = [];
  for (const u of [0.38, 0.72]) {
    const sx = lerp(x0, x1, u);
    for (const s of [-1, 1]) {
      stomata.push(
        oval(
          [sx + s * oe * 0.55, yOut + oc + oe * 0.45],
          oe * 0.42,
          oe * 0.48,
          10,
        ),
      );
    }
  }
  els.push(
    group({ key: "stomata" }, [
      many(stomata, "#b5c98a"),
      walls(stomata, "#6f7f4a", 0.006),
    ]),
  );
  anchors["stomata"] = [lerp(x0, x1, 0.38), yOut + oc + oe * 0.45];
  anchors["outerEpidermis"] = [lerp(x0, x1, 0.15), yOut + oc + oe * 0.5];
  els.push(
    path(
      lined([
        [x0, yIn],
        [x1, yIn],
      ]),
      { fill: null, stroke: "#9aa47a", width: 0.004 },
    ),
  );
  // The frame: the middle gland magnified, its three layers as cells.
  const g = at[1]!;
  const box: [number, number, number, number] = [1.3, -1.45, 3.95, 1.45];
  els.push(
    frameOf(
      box,
      glandCells(b, an, box),
      [g, yIn - depth - R * 0.55],
      "glandFrame",
    ),
  );
  const [bx0, by0, bx1, by1] = box;
  Object.assign(anchors, {
    headCells: [lerp(bx0, bx1, 0.62), lerp(by0, by1, 0.66)] as Vec,
    secondLayer: [lerp(bx0, bx1, 0.5), lerp(by0, by1, 0.5)] as Vec,
    thirdLayer: [lerp(bx0, bx1, 0.5), lerp(by0, by1, 0.38)] as Vec,
  });
  return {
    els,
    pts: [...rect(yOut, yTop), [bx0, by0], [bx1, by1]],
    anchors,
  };
}

/**
 * One gland magnified, cut through its middle: its head cells, columnar,
 * their outer walls thick, in its outer layer; its second layer and its
 * third, smaller, under them; the hood over it; the bundle's end under it.
 */
function glandCells(
  b: PlantBuild,
  an: PitcherAnatomy,
  box: readonly [number, number, number, number],
): Element[] {
  const [x0, y0, x1, y1] = box;
  const k = ((x1 - x0) * 0.8) / an.gland;
  const R = (an.gland / 2) * k;
  const H = R * 0.62;
  const c: Vec = [lerp(x0, x1, 0.47), lerp(y0, y1, 0.46)];
  const out: Element[] = [];
  const yFace = c[1] + H + an.glandDepth * k * 0.45;
  out.push(
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
      MESOPHYLL,
    ),
  );
  out.push(
    filled(
      [
        [x0, yFace],
        [x1, yFace],
        [x1, y1],
        [x0, y1],
      ],
      b.pitcher.fluidColor,
      { opacity: 0.75 },
    ),
  );
  // The pit round it.
  const pit = oval([c[0], c[1] + H * 0.25], R * 1.18, H * 1.35, 36);
  out.push(filled(pit, b.pitcher.fluidColor));
  // Its layers, each a ring of cells: the head cells, `head` µm, columnar.
  const ring = (
    r0: number,
    r1: number,
    n: number,
    tone: string,
    key: string,
  ): Element => {
    const cellsOf: Vec[][] = [];
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU;
      const a1 = ((i + 1) / n) * TAU;
      const q: Vec[] = [];
      for (let j = 0; j <= 3; j++) {
        const a = lerp(a0, a1, j / 3);
        q.push([
          c[0] + libm.cos(a) * (R - r0),
          c[1] + libm.sin(a) * (H - r0 * 0.9),
        ]);
      }
      for (let j = 3; j >= 0; j--) {
        const a = lerp(a0, a1, j / 3);
        q.push([
          c[0] + libm.cos(a) * (R - r1),
          c[1] + libm.sin(a) * (H - r1 * 0.9),
        ]);
      }
      cellsOf.push(q);
    }
    return group({ key }, [
      many(cellsOf, tone),
      walls(cellsOf, toned(GLAND, -0.2), 0.008),
    ]);
  };
  const h = an.head * k;
  const s = an.second * k;
  const t = an.third * k;
  out.push(ring(0, h, 36, GLAND_LAYERS[0], "headCells"));
  out.push(ring(h, h + s, 26, GLAND_LAYERS[1], "secondLayer"));
  // The third layer, and inside it the gland's foot over the bundle's end.
  out.push(ring(h + s, h + s + t, 18, GLAND_LAYERS[2], "thirdLayer"));
  out.push(
    filled(
      oval(
        c,
        Math.max(R - h - s - t, 0.01),
        Math.max(H - (h + s + t) * 0.9, 0.01),
        24,
      ),
      "#e7d6b8",
    ),
  );
  // The head cells' thick outer walls.
  out.push(
    stroked(
      [...oval(c, R, H, 48), oval(c, R, H, 48)[0]!],
      toned(GLAND, -0.3),
      0.02,
    ),
  );
  // The bundle's end: tracheids, spirally thickened, from below up to its foot.
  const tr: Vec[][] = [];
  for (let i = -1; i <= 1; i++) {
    const xx = c[0] + i * R * 0.12;
    for (let j = 0; j < 10; j++) {
      const yy = lerp(y0, c[1] - H * 0.75, j / 10);
      tr.push([
        [xx - R * 0.04, yy],
        [xx + R * 0.04, yy + (c[1] - H * 0.75 - y0) / 20],
      ]);
    }
  }
  out.push(
    group({ key: "bundleEnd" }, [
      filled(
        [
          [c[0] - R * 0.2, y0],
          [c[0] + R * 0.2, y0],
          [c[0] + R * 0.16, c[1] - H * 0.7],
          [c[0] - R * 0.16, c[1] - H * 0.7],
        ],
        "#efe8c8",
      ),
      segments(tr, XYLEM, 0.012),
    ]),
  );
  // Mesophyll cells round it.
  const mc: Vec[][] = [];
  const m = 35 * k;
  for (let r = 0; r * m < y1 - y0; r++) {
    for (let col = 0; col * m < x1 - x0; col++) {
      const cx = x0 + col * m + (r % 2) * m * 0.5;
      const cy = y0 + r * m;
      const dx = (cx + m / 2 - c[0]) / (R * 1.25);
      const dy = (cy + m / 2 - c[1]) / (H * 1.5);
      if (
        dx * dx + dy * dy < 1 ||
        cy + m > yFace - 20 * k ||
        Math.abs(cx + m / 2 - c[0]) < R * 0.25
      ) {
        continue;
      }
      const c1 = cell(
        cx + m * 0.04,
        cy + m * 0.04,
        m * 0.92,
        m * 0.92,
        m * 0.25,
      );
      if (inBox(box, c1)) {
        mc.push(c1);
      }
    }
  }
  out.push(walls(mc, toned(MESOPHYLL, -0.22), 0.007));
  // The epidermis at the face, and the hood from the mouth's side over the gland.
  const ep = an.innerEpidermis * an.wall * k;
  out.push(
    many(
      [
        [
          [x0, yFace - ep],
          [c[0] - R * 1.18, yFace - ep],
          [c[0] - R * 1.1, yFace],
          [x0, yFace],
        ],
        [
          [c[0] + R * 1.1, yFace - ep],
          [x1, yFace - ep],
          [x1, yFace],
          [c[0] + R * 1.18, yFace],
        ],
      ],
      "#eef2dc",
    ),
  );
  out.push(
    filled(
      through(
        [
          [c[0] + R * 1.25, yFace],
          [c[0] + R * 0.2, yFace + ep * 0.1],
          [c[0] - R * 0.5, yFace - ep * 0.6],
          [c[0] - R * 0.42, yFace - ep * 1.2],
          [c[0] + R * 0.25, yFace - ep * 0.9],
          [c[0] + R * 1.15, yFace - ep],
        ],
        5,
        true,
      ),
      "#e2ebc4",
      { key: "hood" },
    ),
  );
  return out;
}

// ----- The leaf ------------------------------------------------------------------------------

/**
 * A climbing stem's leaf: its stalk from the stem, its blade, the
 * midrib running on from its tip as a tendril, coiled once, down to an
 * upper pitcher hanging upright, its mouth away from the stem.
 */
function drawLeafClose(b: PlantBuild): Whole {
  const lf = b.leaf;
  const pt = b.pitcher;
  const P = lf.petiole * 0.8;
  const L = lf.climbing;
  const Wd = lf.climbingWidth;
  // The pitcher hangs beside the blade's tip, its rim below it: the
  // tendril drops that far, coiling on the way (its 25 cm reach allows it).
  const drop = Math.min(pt.upper + 8, pt.upperTendril * 0.95);
  const k =
    SIZE / Math.max(P + L + pt.upperWidth * 2, drop + pt.upper * 0.2 + Wd);
  const o: Vec = [-((P + L) * k) / 2, 1.6];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const at = (u: number): Vec => [
    o[0] + u * k,
    o[1] - libm.sin((u / (P + L)) * Math.PI) * -0.04 * (P + L) * k,
  ];
  const stalk = [at(0), at(P)];
  els.push(
    stroked(stalk, toned(lf.color, -0.08), Math.max(0.03, 0.5 * k), {
      key: "petiole",
    }),
  );
  anchors["petiole"] = at(P * 0.5);
  const n = 30;
  const top: Vec[] = [];
  const bot: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = at(P + L * t);
    const h = bladeHalf(t, Wd) * k;
    top.push([p[0], p[1] + h]);
    bot.push([p[0], p[1] - h]);
  }
  const blade = [...top, ...bot.reverse()];
  els.push(
    group({ key: "blade" }, [
      filled(blade, lf.color),
      filled(
        [
          ...top,
          ...top.map((p): Vec => [p[0], at(p[0] / k - o[0] / k)[1]]).reverse(),
        ],
        toned(lf.color, 0.06),
        { opacity: 0.6 },
      ),
      stroked([...blade, blade[0]!], toned(lf.color, -0.2), 0.012),
    ]),
  );
  const tip = at(P + L);
  els.push(
    stroked([at(P), tip], toned(lf.color, -0.16), 0.025, { key: "midrib" }),
  );
  anchors["blade"] = [
    at(P + L * 0.45)[0],
    at(P + L * 0.45)[1] + bladeHalf(0.45, Wd) * k * 0.5,
  ];
  anchors["midrib"] = at(P + L * 0.7);
  pts.push(...blade, ...stalk);
  // The tendril, out from the tip, down to a coil, on down to the pitcher's hind wall.
  const r = Math.max((pt.coil / 2) * k, 0.06);
  const coilC: Vec = [tip[0] + 0.3, tip[1] - drop * k * 0.3];
  const loop: Vec[] = [];
  for (let j = 0; j <= 28; j++) {
    const a = (j / 28) * 2 * TAU;
    loop.push([
      coilC[0] + libm.sin(a) * r + (j / 28) * r * 0.6,
      coilC[1] + libm.cos(a) * r - (j / 28) * r * 0.8,
    ]);
  }
  const f0 = pitcherShape(pt, true, [0, 0], k, 1);
  const end: Vec = [tip[0] + 0.22, tip[1] - drop * k];
  const foot: Vec = [end[0] - f0.attach[0], end[1] - f0.attach[1]];
  const f = pitcherShape(pt, true, foot, k, 1, 1, 0.3);
  const t1 = through(
    [tip, [tip[0] + 0.12, lerp(tip[1], loop[0]![1], 0.5)], loop[0]!],
    5,
  );
  const t2 = through(
    [
      loop.at(-1)!,
      [end[0] - 0.12, lerp(loop.at(-1)![1], end[1], 0.6)],
      [end[0] - 0.04, end[1] - 0.05],
      f.attach,
    ],
    5,
  );
  const tw = Math.max(0.02, 0.25 * k);
  els.push(
    stroked([...t1, ...t2.slice(1)], toned(lf.color, -0.05), tw, {
      key: "tendril",
    }),
  );
  els.push(stroked(loop, toned(lf.color, -0.05), tw, { key: "coil" }));
  anchors["tendril"] = t2[Math.round(t2.length * 0.4)]!;
  anchors["coil"] = loop[7]!;
  pts.push(...t1, ...t2, ...loop);
  els.push(group({}, pitcherElements(pt, true, f, 0.012, true)));
  pts.push(...f.pts);
  anchors["pitcher"] = f.at["pitcher"]!;
  anchors["lid"] = f.at["lid"]!;
  anchors["peristome"] = f.at["peristome"]!;
  anchors["column"] = f.at["column"]!;
  anchors["spur"] = f.at["spur"]!;
  anchors["wings"] = f.at["wings"]!;
  return { els, pts, anchors };
}

// ----- The flower ----------------------------------------------------------------------------

/** A point of the flower's world on the page, seen from 30° above (judged, to show the tepals' upper faces). */
const EYE = (30 * Math.PI) / 180;
const flat = (p: readonly [number, number, number], c: Vec, k: number): Vec => [
  c[0] + p[0] * k,
  c[1] + (p[1] * libm.sin(EYE) + p[2] * libm.cos(EYE)) * k,
];

/**
 * A flower, male or female by the plant's sex, `open` from bud to
 * open: four tepals, elliptic, their upper faces dotted with nectar
 * glands; a male's androphore and anther head at its middle, a
 * female's ovary and its four stigmas.
 */
function drawFlowerClose(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const male = b.sex === "male";
  const k = SIZE / (fl.length * 2.6);
  const c: Vec = [0, -0.6];
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const tilt = lerp(78, -12, smoothstep(clamp(open))) * (Math.PI / 180);
  // Its pedicel, down from under it.
  const ped = through(
    [c, [c[0] - 0.08, c[1] - 0.6], [c[0] - 0.05, c[1] - 1.3]],
    5,
  );
  els.push(
    stroked(ped, b.stem.color, Math.max(0.04, 0.07 * k), { key: "pedicel" }),
  );
  anchors["pedicel"] = ped[Math.round(ped.length * 0.6)]!;
  pts.push(...ped);
  const tepals: { pts: Vec[]; near: number; dots: Vec[][] }[] = [];
  for (let i = 0; i < 4; i++) {
    const a = ((45 + i * 90) * Math.PI) / 180;
    const d: [number, number, number] = [
      libm.cos(a) * libm.cos(tilt),
      libm.sin(a) * libm.cos(tilt),
      libm.sin(tilt),
    ];
    const u: [number, number, number] = [-libm.sin(a), libm.cos(a), 0];
    const at = (s: number, v: number): Vec => {
      const h = (fl.width / 2) * libm.sin(Math.PI * clamp(s * 0.95 + 0.04)) * v;
      return flat(
        [
          d[0] * s * fl.length + u[0] * h,
          d[1] * s * fl.length + u[1] * h,
          d[2] * s * fl.length,
        ],
        c,
        k,
      );
    };
    const side1: Vec[] = [];
    const side2: Vec[] = [];
    for (let j = 0; j <= 14; j++) {
      side1.push(at(j / 14, 1));
      side2.push(at(j / 14, -1));
    }
    const outline = [...side1, ...side2.reverse()];
    const dots: Vec[][] = [];
    // Nectar glands over at least half its upper face (the flora's): dots on its inner part (judged size).
    for (let j = 0; j < 22; j++) {
      const s = lerp(0.12, 0.7, hashed(i * 31 + j, 71));
      const v = lerp(-0.6, 0.6, hashed(i * 31 + j, 72));
      dots.push(oval(at(s, v), 0.022, 0.016, 6));
    }
    tepals.push({ pts: outline, near: -libm.sin(a), dots });
    pts.push(...outline);
  }
  tepals.sort((x, y) => x.near - y.near);
  const far = tepals.filter((t) => t.near < 0);
  const near = tepals.filter((t) => t.near >= 0);
  const tepalEls = (ts: typeof tepals): Element[] => [
    many(
      ts.map((t) => t.pts),
      fl.color,
    ),
    walls(
      ts.map((t) => t.pts),
      toned(fl.color, -0.25),
      0.012,
    ),
  ];
  const showDots = open > 0.4;
  els.push(group({ key: "tepals" }, tepalEls(far)));
  if (showDots) {
    els.push(
      many(
        far.flatMap((t) => t.dots),
        toned(fl.inner, 0.15),
        "nectarGlands",
      ),
    );
  }
  // Its middle, hidden in the bud until the tepals part.
  if (open <= 0.3) {
    // Nothing shows of it.
  } else if (male) {
    const h = fl.androphore * k;
    const w = Math.max(0.05 * k, 0.04);
    const top: Vec = [c[0], c[1] + h * libm.cos(EYE)];
    const column: Vec[] = [
      [c[0] - w / 2, c[1]],
      [c[0] + w / 2, c[1]],
      [top[0] + w * 0.4, top[1]],
      [top[0] - w * 0.4, top[1]],
    ];
    els.push(
      filled(column, mix(fl.color, "#d08a7a", 0.5), { key: "androphore" }),
    );
    anchors["androphore"] = [c[0] + w * 0.6, lerp(c[1], top[1], 0.45)];
    const hw = (fl.antherHeadWidth / 2) * k;
    const hh = (fl.antherHead / 2) * k;
    const lobes: Vec[][] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      lobes.push(
        oval(
          [
            top[0] + libm.cos(a) * hw * 0.55,
            top[1] + hh + libm.sin(a) * hh * 0.45,
          ],
          hw * 0.42,
          hh * 0.6,
          10,
        ),
      );
    }
    lobes.push(oval([top[0], top[1] + hh * 1.1], hw * 0.45, hh * 0.6, 10));
    els.push(
      group({ key: "antherHead" }, [
        many(lobes, fl.antherColor),
        walls(lobes, toned(fl.antherColor, -0.3), 0.01),
      ]),
    );
    anchors["antherHead"] = [top[0] + hw, top[1] + hh];
    pts.push(...column, ...lobes.flat());
  } else {
    const oh = fl.ovary * k;
    const ow = (fl.ovaryWidth / 2) * k;
    const oc: Vec = [c[0], c[1] + oh * 0.5 * libm.cos(EYE)];
    const body = oval(oc, ow, oh * 0.5 * libm.cos(EYE), 28);
    const grooves: Vec[][] = [-0.5, 0, 0.5].map((v) => {
      const q: Vec[] = [];
      for (let j = 0; j <= 10; j++) {
        const t = j / 10;
        q.push([
          oc[0] + v * ow * libm.sin(Math.PI * t),
          oc[1] - oh * 0.5 * libm.cos(EYE) + t * oh * libm.cos(EYE),
        ]);
      }
      return q;
    });
    // Its indumentum: short white hairs over it (the flora's), judged length.
    const hairs: Vec[][] = [];
    for (let i = 0; i < 40; i++) {
      const p = body[Math.floor(hashed(i, 73) * body.length)]!;
      const a = libm.atan2(p[1] - oc[1], p[0] - oc[0]);
      hairs.push([p, [p[0] + libm.cos(a) * 0.05, p[1] + libm.sin(a) * 0.05]]);
    }
    els.push(
      group({ key: "ovary" }, [
        filled(body, fl.pistilColor),
        segments(grooves, toned(fl.pistilColor, -0.25), 0.012),
        segments(hairs, "#f2eee2", 0.008),
        stroked([...body, body[0]!], toned(fl.pistilColor, -0.3), 0.012),
      ]),
    );
    anchors["ovary"] = [oc[0] + ow * 0.6, oc[1]];
    const sc: Vec = [oc[0], oc[1] + oh * 0.5 * libm.cos(EYE)];
    const st: Vec[][] = [0, 1, 2, 3].map((i) => {
      const a = (i / 4) * TAU + 0.4;
      return oval(
        [
          sc[0] + libm.cos(a) * ow * 0.45,
          sc[1] + libm.sin(a) * ow * 0.45 * libm.sin(EYE),
        ],
        ow * 0.5,
        ow * 0.5 * libm.sin(EYE) + 0.02,
        12,
        a,
      );
    });
    els.push(
      group({ key: "stigmas" }, [
        many(st, fl.stigmaColor),
        walls(st, toned(fl.stigmaColor, -0.3), 0.01),
      ]),
    );
    anchors["stigmas"] = [sc[0] + ow * 0.7, sc[1] + 0.03];
    pts.push(...body, ...st.flat());
  }
  els.push(group({ key: "tepalsNear" }, tepalEls(near)));
  if (showDots) {
    els.push(
      many(
        near.flatMap((t) => t.dots),
        toned(fl.inner, 0.15),
        "nectarGlandsNear",
      ),
    );
    anchors["nectarGlands"] = near[0]!.dots[3]![0]!;
  }
  anchors["tepals"] = near[0]!.pts[10]!;
  return { els, pts, anchors };
}

// ----- The fruit and the seed ---------------------------------------------------------------

/** A seed: a thread, its body in its middle, its two ends drawn out fine (judged: the body a fifth of its length). */
function seedThread(
  c: Vec,
  L: number,
  W: number,
  bend: number,
): { body: Vec[]; thread: Vec[] } {
  const n = 40;
  const top: Vec[] = [];
  const bot: Vec[] = [];
  const bodyTop: Vec[] = [];
  const bodyBot: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = c[0] + (t - 0.5) * L;
    const y = c[1] + libm.sin(Math.PI * t) * bend;
    const u = Math.abs(t - 0.5) / 0.5;
    const thread = W * 0.22 * (1 - u * 0.85);
    const body = W * 0.5 * Math.max(0, 1 - libm.pow(u / 0.2, 2));
    const h = Math.max(thread, body);
    top.push([x, y + h]);
    bot.push([x, y - h]);
    if (u <= 0.2) {
      bodyTop.push([x, y + body]);
      bodyBot.push([x, y - body]);
    }
  }
  return {
    thread: [...top, ...bot.reverse()],
    body: [...bodyTop, ...bodyBot.reverse()],
  };
}

/** Its capsule, ripe, on its stalk, and one split into its four valves, its thread-like seeds out of it. */
function drawCapsuleClose(b: PlantBuild): Whole {
  const fr = b.fruit;
  const k = SIZE / ((fr.length + fr.stalk) * 1.1);
  const L = fr.length * k;
  const W = fr.width * k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  // The closed capsule, upright on its stalk.
  const c1: Vec = [-1.1, -1.6 + fr.stalk * k];
  const stalk1: Vec[] = [
    [c1[0], -1.6 - 0.1],
    [c1[0], c1[1]],
  ];
  const body: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    body.push([
      c1[0] + (W / 2) * libm.sin(Math.PI * t) * (1 - t * 0.25),
      c1[1] + L * t,
    ]);
  }
  for (let i = 24; i >= 0; i--) {
    const t = i / 24;
    body.push([
      c1[0] - (W / 2) * libm.sin(Math.PI * t) * (1 - t * 0.25),
      c1[1] + L * t,
    ]);
  }
  const seams: Vec[][] = [-0.45, 0.45].map((v) => {
    const q: Vec[] = [];
    for (let i = 1; i < 24; i++) {
      const t = i / 24;
      q.push([
        c1[0] + v * (W / 2) * libm.sin(Math.PI * t) * (1 - t * 0.25),
        c1[1] + L * t,
      ]);
    }
    return q;
  });
  els.push(
    stroked(stalk1, b.stem.color, Math.max(0.04, 0.1 * k), { key: "pedicel" }),
  );
  els.push(
    group({ key: "capsule" }, [
      filled(body, fr.color),
      segments(seams, toned(fr.color, -0.3), 0.012),
      stroked([...body, body[0]!], toned(fr.color, -0.3), 0.014),
    ]),
  );
  anchors["capsule"] = [c1[0] + W * 0.3, c1[1] + L * 0.5];
  anchors["pedicel"] = stalk1[0]!;
  pts.push(...body, ...stalk1);
  // The split one: its four valves spread from its foot, seeds hanging out between them.
  const c2: Vec = [1.0, -1.6 + fr.stalk * k];
  const stalk2: Vec[] = [
    [c2[0], -1.6 - 0.1],
    [c2[0], c2[1]],
  ];
  els.push(
    stroked(stalk2, b.stem.color, Math.max(0.04, 0.1 * k), {
      key: "pedicelSplit",
    }),
  );
  const valves: Vec[][] = [];
  const order = [-1.5, 1.5, -0.5, 0.5];
  for (const v of order) {
    const a = v * 0.2;
    const q: Vec[] = [];
    for (let i = 0; i <= 16; i++) {
      const t = i / 16;
      const r = L * t;
      const curl = a + v * 0.12 * t * t;
      q.push([c2[0] + libm.sin(curl) * r, c2[1] + libm.cos(curl) * r]);
    }
    valves.push(
      bodyAlong(
        q,
        q.map(
          (_, i) =>
            W * 0.42 * libm.sin(Math.PI * clamp((i / 16) * 0.95 + 0.04)),
        ),
      ),
    );
  }
  const seeds: Vec[][] = [];
  for (let i = 0; i < 7; i++) {
    const s = seedThread(
      [0, 0],
      b.seed.length * k,
      Math.max(b.seed.width * k, 0.025),
      0.05,
    );
    const a = lerp(-0.5, 0.5, i / 6) + Math.PI / 2;
    const base: Vec = [
      c2[0] + libm.cos(a) * W * 0.2,
      c2[1] + L * lerp(0.35, 0.75, hashed(i, 81)),
    ];
    const turn = a - Math.PI / 2 + (hashed(i, 82) - 0.5) * 0.8 - Math.PI / 2;
    seeds.push(
      s.thread.map(([x, y]): Vec => {
        const xx = x + (b.seed.length * k) / 2;
        return [
          base[0] + xx * libm.cos(turn) - y * libm.sin(turn),
          base[1] + xx * libm.sin(turn) + y * libm.cos(turn),
        ];
      }),
    );
  }
  els.push(
    group({ key: "valves" }, [
      many(valves.slice(0, 2), toned(fr.color, -0.1)),
      many(valves.slice(2), fr.color),
      walls(valves, toned(fr.color, -0.35), 0.012),
    ]),
  );
  els.push(
    group({ key: "seeds" }, [
      many(seeds, b.seed.color),
      walls(seeds, toned(b.seed.color, -0.3), 0.005),
    ]),
  );
  anchors["valves"] = valves[1]![8]!;
  anchors["seeds"] = seeds[5]![30]!;
  pts.push(...valves.flat(), ...seeds.flat(), ...stalk2);
  return { els, pts, anchors };
}

/** A seed, a thread `length` long, its body in its middle (judged a fifth of it), seen from the side. */
function drawSeedClose(b: PlantBuild): Whole {
  const sd = b.seed;
  const k = SIZE / (sd.length * 1.05);
  const L = sd.length * k;
  const W = Math.max(sd.width * k, 0.05);
  const s = seedThread([0, 0], L, W, L * 0.03);
  const lines: Vec[][] = [-0.25, 0, 0.25].map((v) => {
    const q: Vec[] = [];
    for (let i = 0; i <= 8; i++) {
      const t = lerp(0.42, 0.58, i / 8);
      q.push([
        (t - 0.5) * L,
        libm.sin(Math.PI * t) * L * 0.03 +
          v * W * 0.5 * Math.max(0, 1 - libm.pow((t - 0.5) / 0.1, 2)),
      ]);
    }
    return q;
  });
  return {
    els: [
      group({ key: "appendages" }, [
        filled(s.thread, mix(sd.color, "#efe4cc", 0.35)),
        stroked([...s.thread, s.thread[0]!], toned(sd.color, -0.25), 0.006),
      ]),
      group({ key: "seedBody" }, [
        filled(s.body, toned(sd.color, -0.12)),
        segments(lines, toned(sd.color, -0.3), 0.005),
      ]),
    ],
    pts: s.thread,
    anchors: {
      seed: [0, L * 0.03],
      seedBody: [0, L * 0.03 + W * 0.3],
      appendages: [L * 0.32, L * 0.02],
    },
  };
}

// ----- The seedling, in the lens -----------------------------------------------------------

/**
 * The seed germinating on the soil, `g` from 0 to 3: its root down from
 * its body (1), its hypocotyl lifting two small seed leaves (2), then
 * its first leaves, each a narrow stalk whose tip is a pitcher two
 * millimeters tall (3; of seedlings of the genus, the Mechanical
 * Ecology Lab's). The seedling's other sizes are judged.
 */
function drawEarly(b: PlantBuild, g: number): Whole {
  const sd = b.seed;
  const pt = b.pitcher;
  const tall = 1.1;
  const k = SIZE / (Math.max(sd.length, tall * 1.4) * 1.1);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const anchors: Record<string, Vec> = {};
  const soilW = SIZE * 0.52;
  const depth = 0.55 * k;
  const soil: Vec[] = [
    [-soilW, 0],
    [soilW, 0],
    [soilW, -depth],
    [-soilW, -depth],
  ];
  els.push(filled(soil, SOIL, { key: "soil" }));
  const L = sd.length * k;
  const W = Math.max(sd.width * k, 0.05);
  const root = smoothstep(clamp(g - 0.3));
  const cot = smoothstep(clamp(g - 1.2));
  const first = smoothstep(clamp((g - 2.1) / 0.9));
  // Its body, where the root and shoot come from, a little off the soil's middle.
  const bx = -L * 0.12;
  if (root > 0) {
    const len = depth * 0.75 * root;
    const r = through(
      [
        [bx, W * 0.2],
        [bx + 0.05, -len * 0.5],
        [bx - 0.03, -len],
      ],
      5,
    );
    els.push(
      stroked(r, b.root.color, Math.max(W * 0.5, 0.025), { key: "radicle" }),
    );
    anchors["radicle"] = r.at(-1)!;
    pts.push(...r);
    if (g > 2) {
      const lat: Vec[][] = [];
      const grown = smoothstep(clamp(g - 2));
      for (let i = 0; i < 4; i++) {
        const p = r[Math.round((0.35 + i * 0.15) * (r.length - 1))]!;
        const s = i % 2 === 0 ? 1 : -1;
        const l = 0.12 * k * grown * (1 - i * 0.15);
        lat.push([p, [p[0] + s * l, p[1] - l * 0.5]]);
      }
      els.push(segments(lat, b.root.color, Math.max(W * 0.25, 0.012), "roots"));
      anchors["roots"] = lat[1]![1]!;
      pts.push(...lat.flat());
    }
  }
  // The seed's coat on the soil: the thread lying flat, its body split as the seedling leaves it.
  const s = seedThread([0, W * 0.35], L, W, 0);
  els.push(
    group({ key: "seed" }, [
      filled(s.thread, mix(sd.color, "#efe4cc", 0.35), {
        opacity: 1 - 0.4 * cot,
      }),
      filled(s.body, toned(sd.color, -0.12)),
    ]),
  );
  anchors["seed"] = [L * 0.3, W * 0.4];
  pts.push(...s.thread);
  const stemColor = mix(b.leaf.color, "#a0763a", 0.25);
  let top: Vec = [bx, W];
  if (cot > 0) {
    // The hypocotyl, rising from the body, bent at first.
    const h = 0.3 * k * cot + 0.25 * k * first;
    const bend = 1 - smoothstep(clamp((g - 1.6) / 0.5));
    const line = through(
      [
        [bx, W * 0.5],
        [bx + bend * 0.1, h * 0.55],
        [bx + bend * 0.25, h * (1 - bend * 0.35)],
      ],
      6,
    );
    els.push(
      stroked(line, stemColor, Math.max(0.04, 0.05 * k), { key: "hypocotyl" }),
    );
    anchors["hypocotyl"] = line[Math.round(line.length * 0.45)]!;
    pts.push(...line);
    top = line.at(-1)!;
    // Its two seed leaves, oblong, about 3 by 1 mm (judged).
    const cl = 0.3 * k * cot;
    const cw = 0.12 * k * cot;
    const leaves: Vec[][] = [-1, 1].map((sg) => {
      const a = sg * lerp(0.2, 1.15, smoothstep(clamp((g - 1.6) / 0.6)));
      return oval(
        [top[0] + libm.sin(a) * cl * 0.5, top[1] + libm.cos(a) * cl * 0.5],
        cw / 2,
        cl / 2,
        16,
        -a,
      );
    });
    els.push(
      group({ key: "cotyledons" }, [
        many(leaves, toned(b.leaf.color, 0.08)),
        walls(leaves, toned(b.leaf.color, -0.2), 0.01),
      ]),
    );
    anchors["cotyledons"] = leaves[1]![0]!;
    pts.push(...leaves.flat());
  }
  if (first > 0) {
    // Its first leaves: a narrow stalk, its tip a pitcher 2 mm tall (the stalk judged, the pitcher measured).
    const blades: Vec[][] = [];
    const pitchers: Element[] = [];
    const ph = 0.2 * k * first;
    for (const [i, sg] of [-1, 1].entries()) {
      const a = sg * 0.5;
      const len = 0.25 * k * first;
      const q: Vec[] = through(
        [
          top,
          [top[0] + libm.sin(a) * len * 0.5, top[1] + libm.cos(a) * len * 0.5],
          [
            top[0] + libm.sin(a * 1.4) * len,
            top[1] + libm.cos(a * 1.4) * len * 0.85,
          ],
        ],
        6,
      );
      blades.push(
        bodyAlong(
          q,
          q.map(
            (_, j) =>
              0.07 *
              k *
              first *
              libm.sin(Math.PI * clamp((j / (q.length - 1)) * 0.9 + 0.05)),
          ),
        ),
      );
      const tip = q.at(-1)!;
      // The pitcher: a lower pitcher's shape, drawn to `ph` tall, upright on the leaf's tip.
      const scale = ph / (pt.lower * k);
      const shape = pitcherShape(
        pt,
        false,
        [tip[0], tip[1]],
        k,
        sg,
        scale,
        0.35,
      );
      pitchers.push(
        group(
          {},
          pitcherElements(
            pt,
            false,
            { ...shape, blotches: [], fringe: [] },
            0.006,
            false,
            0.6,
          ),
        ),
      );
      pts.push(...shape.pts);
      if (i === 1) {
        anchors["firstPitchers"] = shape.at["pitcher"]!;
      }
    }
    els.push(
      group({ key: "firstLeaves" }, [
        many(blades, b.leaf.color),
        walls(blades, toned(b.leaf.color, -0.2), 0.01),
      ]),
    );
    els.push(group({ key: "firstPitchers" }, pitchers));
    anchors["firstLeaves"] = blades[0]![4]!;
    pts.push(...blades.flat());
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
    els: [group({ key: "seedling" }, els)],
    pts: [...pts, ...frame],
    anchors,
    ink: pts,
  };
}

/** A vine's organ up close. */
export function drawVineOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  growing: boolean,
): Whole {
  switch (organ) {
    case "leaf":
      return drawLeafClose(b);
    case "flower":
      return drawFlowerClose(b, st.open);
    case "fruit":
      return drawCapsuleClose(b);
    case "seed":
      return growing ? drawEarly(b, clamp(st.grow, 0, 3)) : drawSeedClose(b);
    case "pitcher":
      return drawPitcherClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}
