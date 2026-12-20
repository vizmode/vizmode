/**
 * A kelp's parts up close and cut (plant.ts, `form: "kelp"` with
 * `organ`): a brown alga's, never named as a plant's.
 *
 * Up close: a blade on its pneumatocyst, joined to a piece of its
 * stipe, its surface wrinkled and its margin toothed, a frame
 * magnifying the margin (`organ: "blade"`); the holdfast's branching
 * haptera gripping the rock under the primary stipe and its forks
 * (`"holdfast"`); a sporophyll's branched blades with their sori, a
 * frame magnifying the sporangia releasing zoospores (`"spores"`, and
 * with `grow` 0 to 3 its microscopic life); a frond's growing tip, its
 * apical scimitar blade splitting off new blades (`"apex"`).
 *
 * Cut: a stipe across, its meristoderm, cortex and medulla, the trumpet
 * hyphae (its sieve elements, phloem-like but no phloem) in a ring
 * where the cortex meets the medulla, a frame showing them along their
 * length (`"stipe"`); a blade across, the same tissues in a sheet
 * (`"blade"`). Their shares are schematic: no source measured them.
 */

import { apart, stepOn, tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { hashed, lined, lookAt, oval, pageOf, TAU } from "./plant-geom.ts";
import type { View } from "./plant-geom.ts";
import { basalForks, drawKelpEarly, ROCK, ROCK_TOP } from "./plant-kelp.ts";
import { filled, stroked } from "./plant-organs.ts";
import { many, walls } from "./plant-sections.ts";
import { clipPolyline } from "./plotting.ts";
import { clipToBox } from "./sessile.ts";
import type { Organ, PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  readonly ink?: Vec[];
}

/** The part's largest measure in the drawing, in units. */
const SIZE = 4;

/** A frame's rim and the lines joining it to where it looks: a mid gray that reads on light and dark. */
const RIM = "#8c8c8c";

/** The page's own color. */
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
  // The lines run to the frame's two corners nearer `from`.
  const nearX = Math.abs(from[0] - x0) < Math.abs(from[0] - x1) ? x0 : x1;
  const nearY = Math.abs(from[1] - y0) < Math.abs(from[1] - y1) ? y0 : y1;
  const ends: Vec[] =
    from[0] > x0 && from[0] < x1
      ? [
          [x0, nearY],
          [x1, nearY],
        ]
      : [
          [nearX, y0],
          [nearX, y1],
        ];
  return group({ key }, [
    path(lined(corners, true), PAGE),
    group({ clip: [x0, y0, x1, y1] }, inner),
    path(lined(corners, true), { fill: null, stroke: RIM, width: 0.012 }),
    path(
      ends.flatMap((e) => lined([from, e])),
      { fill: null, stroke: RIM, width: 0.008 },
    ),
    filled(oval(from, 0.03, 0.03, 12), RIM),
  ]);
}

/** What of a shape lies in a frame, so nothing it clips away is drawn. */
const boxed = (
  pts: readonly Vec[],
  [x0, y0, x1, y1]: readonly number[],
): Vec[] => clipToBox(pts, x0!, y0!, x1!, y1!);

/** The pieces of a line in a frame. */
const cutLines = (
  pts: readonly Vec[],
  [x0, y0, x1, y1]: readonly number[],
): Vec[][] => clipPolyline(pts, { u0: x0!, v0: y0!, u1: x1!, v1: y1! });

/** A thin line round a part, darker than it, so it reads on either page. */
const edgeOf = (c: string): string => toned(c, -0.18);

/** A point along a polyline, `u` of its length. */
function onLine(line: readonly Vec[], u: number): { p: Vec; d: Vec } {
  let total = 0;
  const seg: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const l = Math.hypot(
      line[i]![0] - line[i - 1]![0],
      line[i]![1] - line[i - 1]![1],
    );
    seg.push(l);
    total += l;
  }
  let s = clamp(u) * total;
  for (let i = 0; i < seg.length; i++) {
    if (s <= seg[i]! || i === seg.length - 1) {
      const t = seg[i]! > 0 ? clamp(s / seg[i]!) : 0;
      const a = line[i]!;
      const z = line[i + 1]!;
      const d: Vec = [(z[0] - a[0]) / seg[i]!, (z[1] - a[1]) / seg[i]!];
      return { p: [lerp(a[0], z[0], t), lerp(a[1], z[1], t)], d };
    }
    s -= seg[i]!;
  }
  return { p: line.at(-1)!, d: [1, 0] };
}

/**
 * A blade laid along a midline, its half width by the share along it
 * (a lanceolate blade's), its margins toothed every `every` units by
 * teeth `tooth` long where `teeth` is set, each pointing to the tip.
 */
function bladeAlong(
  mid: readonly Vec[],
  half: (u: number) => number,
  tooth: number,
  every: number,
): { outline: Vec[]; left: Vec[]; right: Vec[] } {
  // Eight points a tooth, so each is drawn.
  let total = 0;
  for (let i = 1; i < mid.length; i++) {
    total += Math.hypot(
      mid[i]![0] - mid[i - 1]![0],
      mid[i]![1] - mid[i - 1]![1],
    );
  }
  const n =
    tooth > 0 && every > 0 ? Math.max(64, Math.ceil((total / every) * 8)) : 64;
  const left: Vec[] = [];
  const right: Vec[] = [];
  let run = 0;
  let last: Vec | undefined;
  for (let q = 0; q <= n; q++) {
    const u = q / n;
    const { p, d } = onLine(mid, u);
    if (last !== undefined) {
      run += Math.hypot(p[0] - last[0], p[1] - last[1]);
    }
    last = p;
    const nrm: Vec = [-d[1], d[0]];
    const h = half(u);
    // A tooth where the run passes a multiple of `every`, on both sides.
    const phase = every > 0 ? (run % every) / every : 0;
    const t =
      tooth > 0 && h > tooth && u > 0.04 && u < 0.97 && phase < 0.3
        ? tooth * (1 - phase / 0.3)
        : 0;
    left.push([p[0] + nrm[0] * (h + t), p[1] + nrm[1] * (h + t)]);
    right.push([p[0] - nrm[0] * (h + t), p[1] - nrm[1] * (h + t)]);
  }
  return { outline: [...left, ...right.slice().reverse()], left, right };
}

/** A lanceolate blade's half width along it, `width` at its widest. */
const lanceolate =
  (width: number, base = 0.12) =>
  (u: number): number =>
    (width / 2) *
    lerp(base, 1, smoothstep(clamp(u / 0.3))) *
    (1 - smoothstep(clamp((u - 0.55) / 0.45)) * 0.97);

// ----- A blade on its pneumatocyst ---------------------------------------------------------

/**
 * A blade and its pneumatocyst on a piece of its stipe: the bladder
 * pear-shaped, narrow where it joins the stipe, round under the blade;
 * the blade wrinkled across (corrugations) and toothed at its margins
 * (teeth 2 to 6 mm, up to 9, Flora of South Australia; drawn 4 mm,
 * their spacing judged, 15 mm). A frame magnifies its margin to its teeth.
 */
function drawBladeClose(b: PlantBuild): Whole {
  const t = b.thallus;
  const k = SIZE / (t.blade + t.bladderLength + 10);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The stipe, a stretch of it up the left.
  const stipe: Vec[] = [
    [-1.95, -1.6],
    [-1.88, -0.4],
    [-1.75, 0.9],
  ];
  const sw = Math.max(t.stipe * k, 0.02);
  els.push(stroked(stipe, t.stipeColor, sw, { key: "stipe" }));
  anchors["stipe"] = stipe[2]!;
  // The pneumatocyst, out from the stipe and up.
  const at: Vec = [-1.88, -0.55];
  const a = 0.42;
  const d: Vec = [libm.cos(a), libm.sin(a)];
  const nrm: Vec = [-d[1], d[0]];
  const L = t.bladderLength * k;
  const Wb = (t.bladderWidth / 2) * k;
  const bl = (x: number, y: number): Vec => [
    at[0] + d[0] * x + nrm[0] * y,
    at[1] + d[1] * x + nrm[1] * y,
  ];
  const bladder: Vec[] = [];
  for (let q = 0; q <= 12; q++) {
    const u = q / 12;
    bladder.push(
      bl(u * L, Wb * Math.sqrt(libm.sin(Math.PI * u)) * (0.35 + 0.65 * u)),
    );
  }
  for (let q = 12; q >= 0; q--) {
    const u = q / 12;
    bladder.push(
      bl(u * L, -Wb * Math.sqrt(libm.sin(Math.PI * u)) * (0.35 + 0.65 * u)),
    );
  }
  const bt = tonesOf(t.stipeColor);
  els.push(
    group({ key: "pneumatocyst" }, [
      path(lined(bladder, true), {
        fill: t.stipeColor,
        stroke: edgeOf(t.stipeColor),
        width: 0.008,
      }),
      filled(
        oval(bl(L * 0.62, Wb * 0.35), L * 0.18, Wb * 0.22, 12, a),
        bt.lit,
        {
          opacity: 0.7,
        },
      ),
    ]),
  );
  anchors["pneumatocyst"] = bl(L * 0.6, -Wb * 0.4);
  // The blade from the bladder's end, along a gentle curve.
  const from = bl(L * 0.98, 0);
  const len = t.blade * k;
  const mid: Vec[] = [];
  for (let q = 0; q <= 8; q++) {
    const u = q / 8;
    const ang = a + 0.12 - 0.2 * u;
    mid.push([
      from[0] + libm.cos(ang) * len * u,
      from[1] + libm.sin(ang) * len * u + libm.sin(u * 3.2) * len * 0.02,
    ]);
  }
  const W = t.bladeWidth * k;
  const tooth = t.tooth * k;
  const shape = bladeAlong(mid, lanceolate(W, 0.06), tooth, 1.5 * k);
  els.push(
    path(lined(shape.outline, true), {
      fill: t.color,
      stroke: edgeOf(t.color),
      width: 0.006,
      key: "blade",
    }),
  );
  // Its corrugations: ridges across it, each a wavy line between its margins.
  const ridges: Vec[][] = [];
  for (let q = 2; q < 46; q++) {
    const u = q / 48;
    const { p, d: dd } = onLine(mid, u);
    const h = lanceolate(W, 0.06)(u) * 0.85;
    const nn: Vec = [-dd[1], dd[0]];
    const line: Vec[] = [];
    for (let r = 0; r <= 4; r++) {
      const v = lerp(-h, h, r / 4);
      const wob = libm.sin(r * 1.7 + q) * W * 0.03;
      line.push([
        p[0] + nn[0] * v + dd[0] * wob,
        p[1] + nn[1] * v + dd[1] * wob,
      ]);
    }
    ridges.push(line);
  }
  els.push(
    path(
      ridges.flatMap((r) => lined(r)),
      {
        fill: null,
        stroke: toned(t.color, -0.07),
        width: 0.007,
        cap: "round",
        key: "corrugations",
      },
    ),
  );
  anchors["blade"] = onLine(mid, 0.45).p;
  anchors["corrugations"] = onLine(mid, 0.3).p;
  // A frame magnifying the margin near its widest, six times.
  const zoom = 6;
  const look = onLine(mid, 0.42);
  const lookN: Vec = [-look.d[1], look.d[0]];
  const edge: Vec = [
    look.p[0] + lookN[0] * lanceolate(W, 0.06)(0.42),
    look.p[1] + lookN[1] * lanceolate(W, 0.06)(0.42),
  ];
  const box: [number, number, number, number] = [0.2, 0.95, 1.95, 1.95];
  const [x0, y0, x1, y1] = box;
  const fc: Vec = [(x0 + x1) / 2, (y0 + y1) / 2];
  const toFrame = (p: Vec): Vec => {
    // About the margin's point, turned so the margin runs across.
    const dx = p[0] - edge[0];
    const dy = p[1] - edge[1];
    const x = dx * look.d[0] + dy * look.d[1];
    const y = -dx * look.d[1] + dy * look.d[0];
    return [fc[0] + x * zoom, fc[1] - 0.15 + y * zoom];
  };
  const inner: Element[] = [
    path(lined(boxed(shape.outline.map(toFrame), box), true), {
      fill: t.color,
      stroke: edgeOf(t.color),
      width: 0.008,
    }),
    path(
      ridges.flatMap((r) =>
        cutLines(r.map(toFrame), box).flatMap((l) => lined(l)),
      ),
      { fill: null, stroke: toned(t.color, -0.07), width: 0.02, cap: "round" },
    ),
  ];
  // The teeth, the margin's own line drawn over them.
  inner.push(
    path(
      cutLines(shape.left.map(toFrame), box).flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(t.color, 0.12),
        width: 0.012,
        key: "marginalTeeth",
      },
    ),
  );
  els.push(frameOf(box, inner, edge, "magnified"));
  anchors["marginalTeeth"] = [fc[0] + 0.35, fc[1] - 0.15 + 0.02];
  const pts: Vec[] = [
    ...stipe,
    ...shape.outline,
    ...bladder,
    [x0, y0],
    [x1, y1],
  ];
  return { els, pts, anchors };
}

// ----- The holdfast -----------------------------------------------------------------------

/** The camera for the holdfast, from a little above the rock. */
const HOLD_LOOK = lookAt(10);

/**
 * The holdfast on the rock: a cone of branching haptera, the outer
 * ones arching from under the primary stipe out and down to grip the
 * rock, each forking once or twice as it nears it; the primary stipe
 * on top and its dichotomies, the fronds' stipes rising out of the
 * frame. Haptera 7 mm thick where they leave the cone, judged.
 */
function drawHoldfastClose(b: PlantBuild): Whole {
  const t = b.thallus;
  const R = t.holdfast / 2;
  const H = t.holdfastHeight;
  const { forks, tips } = basalForks(t, 1);
  const tall = H + t.primary * 2.6 + 25;
  const k = SIZE / Math.max(t.holdfast * 1.45, tall);
  const w: View = { look: HOLD_LOOK, k };
  const pg = (p: V3): Vec => pageOf(w, p);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const reach = R * 1.3;
  // The rock: its face and its top.
  const rx = reach * 1.15;
  const ry = reach * 0.9;
  const rock: Vec[] = [
    pg([-rx, -ry, -H * 0.35]),
    pg([rx, -ry, -H * 0.35]),
    pg([rx, -ry, 0]),
    pg([rx, ry, 0]),
    pg([-rx, ry, 0]),
    pg([-rx, -ry, 0]),
  ];
  els.push(
    group({ key: "rock" }, [
      filled(rock, ROCK),
      filled(
        [
          pg([-rx, -ry, 0]),
          pg([rx, -ry, 0]),
          pg([rx, ry, 0]),
          pg([-rx, ry, 0]),
        ],
        ROCK_TOP,
      ),
    ]),
  );
  anchors["rock"] = pg([rx * 0.75, -ry, -H * 0.18]);
  // The cone's mass behind the haptera.
  const cone: Vec[] = [];
  for (let q = 0; q <= 20; q++) {
    const a = Math.PI + (Math.PI * q) / 20;
    cone.push(pg([libm.cos(a) * R, libm.sin(a) * R, 0]));
  }
  for (let q = 1; q <= 10; q++) {
    const z = (H * q) / 10;
    const r = R * Math.sqrt(clamp(1 - z / H)) * 0.9 + t.stipe;
    cone.push(pg([r, 0, z]));
  }
  for (let q = 10; q >= 1; q--) {
    const z = (H * q) / 10;
    const r = R * Math.sqrt(clamp(1 - z / H)) * 0.9 + t.stipe;
    cone.push(pg([-r, 0, z]));
  }
  const hold = tonesOf(t.holdfastColor);
  els.push(filled(cone, hold.shade, { key: "holdfast" }));
  anchors["holdfast"] = pg([R * 0.15, -R * 0.4, H * 0.45]);
  // The haptera: in whorls round the cone, each arching out and down
  // from where it leaves it, forking near the rock.
  const back: Vec[][] = [];
  const front: Vec[][] = [];
  const whorls = 4;
  for (let wh = 0; wh < whorls; wh++) {
    const z0 = H * (0.2 + 0.7 * (wh / (whorls - 1)));
    const n = 9 + wh * 2;
    for (let h = 0; h < n; h++) {
      const a = (h / n) * TAU + wh * 0.6 + hashed(h, wh) * 0.3;
      const ca = libm.cos(a);
      const sa = libm.sin(a);
      const r0 = R * Math.sqrt(clamp(1 - z0 / H)) * 0.85 + t.stipe;
      const out = lerp(R * 0.95, reach, hashed(h, wh + 9));
      const line: V3[] = [];
      for (let q = 0; q <= 8; q++) {
        const u = q / 8;
        const r = lerp(r0, out, Math.sqrt(u));
        const z = z0 * (1 - u * u) + H * 0.06 * libm.sin(Math.PI * u);
        line.push([ca * r, sa * r, z]);
      }
      const drawn = line.map(pg);
      const list = sa < 0.15 ? front : back;
      list.push(drawn);
      // Forks near the rock, splaying either side.
      for (const s of [-1, 1]) {
        const fa = a + s * 0.22;
        const fr = out + R * 0.12;
        list.push([drawn[6]!, pg([libm.cos(fa) * fr, libm.sin(fa) * fr, 0])]);
      }
    }
  }
  const hw = t.haptera * k;
  els.push(
    group({ key: "haptera" }, [
      path(
        back.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: hold.shade,
          width: hw * 0.85,
          cap: "round",
          join: "round",
        },
      ),
      path(
        back.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: apart(toned(t.holdfastColor, -0.04), hold.shade),
          width: hw * 0.55,
          cap: "round",
          join: "round",
        },
      ),
      path(
        front.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: stepOn(hold.shade, 0.05),
          width: hw * 1.15,
          cap: "round",
          join: "round",
        },
      ),
      path(
        front.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: hold.lit,
          width: hw * 0.75,
          cap: "round",
          join: "round",
        },
      ),
    ]),
  );
  const f0 = front[Math.floor(front.length * 0.3)]!;
  anchors["haptera"] = f0[Math.floor(f0.length * 0.75)]!;
  // The primary stipe and its forks; the fronds' stipes rising from
  // their tips out of the frame.
  const primary = forks.filter((f) => f.level === 0);
  const arms = forks.filter((f) => f.level > 0);
  const stipeTones = tonesOf(t.stipeColor);
  // A kelp whose one stipe never forks has no primary stipe apart from it.
  if (t.primary > 0) {
    els.push(
      path(
        primary.flatMap((f) => lined([pg(f.from), pg(f.to)])),
        {
          fill: null,
          stroke: t.stipeColor,
          width: Math.max(primary[0]!.r * 2 * k, 0.02),
          cap: "round",
          key: "primaryStipe",
        },
      ),
    );
  }
  if (arms.length > 0) {
    els.push(
      path(
        arms.flatMap((f) => lined([pg(f.from), pg(f.to)])),
        {
          fill: null,
          stroke: stipeTones.base,
          width: Math.max(t.stipe * 0.9 * k * 2 * 0.5, 0.015),
          cap: "round",
          key: "dichotomies",
        },
      ),
    );
  }
  const top = tall * 1.15;
  const ups = tips.map((p, i): Vec[] => {
    const lean = (hashed(i, 3) - 0.5) * 0.25;
    return [pg(p), pg([p[0] * 1.6 + lean * top, p[1] * 1.6, top])];
  });
  els.push(
    path(
      ups.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: t.stipeColor,
        width: Math.max(t.stipe * k, 0.012),
        cap: "round",
        key: "stipe",
      },
    ),
  );
  if (t.primary > 0) {
    anchors["primaryStipe"] = pg(
      primary[0]!.to.map(
        (v, i) => (v + primary[0]!.from[i]!) / 2,
      ) as unknown as V3,
    );
  }
  const arm = arms.find((f) => f.level === 2) ?? arms[0];
  if (arm !== undefined) {
    anchors["dichotomies"] = pg(arm.from);
  }
  anchors["stipe"] = onLine(ups[3] ?? ups[0]!, 0.6).p;
  const pts: Vec[] = [...rock, ...ups.flat(), ...cone];
  return { els, pts, anchors };
}

// ----- A sporophyll and its sori -----------------------------------------------------------

/**
 * Sporophylls on their short stipe, forked into blades near the base,
 * each blade bearing a sorus, a dark patch of sporangia over its
 * middle (Graham: dichotomously branched blades on shorter stipes,
 * bearing sporangia in sori; Brandt: 30 to 61 cm, their teeth longer
 * and further apart than a floating blade's). A frame magnifies a
 * sorus to its sporangia standing on the blade's surface, one
 * releasing its zoospores (32 to a sporangium, Graham).
 */
function drawSporophyllClose(b: PlantBuild): Whole {
  const t = b.thallus;
  const k = SIZE / (t.sporophyll * 1.25);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const base: Vec[] = [
    [-1.3, -1.9],
    [-1.3, -1.4],
  ];
  const fork: Vec = base[1]!;
  const sw = Math.max(t.stipe * k, 0.025);
  // Two forks: four blades.
  const blades: Vec[][] = [];
  const sori: Vec[][] = [];
  const arms: Vec[][] = [base];
  const len = t.sporophyll * k;
  const W = t.sporophyllWidth * k;
  for (let i = 0; i < 4; i++) {
    const side = i < 2 ? -1 : 1;
    const a1 = Math.PI / 2 + side * 0.32;
    const mid1: Vec = [
      fork[0] + libm.cos(a1) * len * 0.08,
      fork[1] + libm.sin(a1) * len * 0.08,
    ];
    if (i % 2 === 0) {
      arms.push([fork, mid1]);
    }
    // Each fork's two blades parting, curving a little outward.
    const a2 = Math.PI / 2 + [-0.45, -0.15, 0.15, 0.45][i]!;
    const mid: Vec[] = [];
    for (let q = 0; q <= 8; q++) {
      const u = q / 8;
      const ang = a2 + (a2 - Math.PI / 2) * 0.3 * u;
      mid.push([
        mid1[0] + libm.cos(ang) * len * u,
        mid1[1] + libm.sin(ang) * len * u,
      ]);
    }
    const shape = bladeAlong(
      mid,
      lanceolate(W, 0.25),
      t.tooth * k * 1.8,
      3 * k,
    );
    blades.push(shape.outline);
    const patch = bladeAlong(
      mid.slice(2, 8),
      (u) => lanceolate(W, 0.25)(0.25 + u * 0.6) * 0.62,
      0,
      0,
    );
    sori.push(patch.outline);
    if (i === 1) {
      anchors["sporophylls"] = onLine(mid, 0.85).p;
    }
    if (i === 2) {
      anchors["sori"] = onLine(mid, 0.5).p;
    }
  }
  els.push(
    path(
      arms.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: t.stipeColor,
        width: sw,
        cap: "round",
        key: "stipe",
      },
    ),
  );
  anchors["stipe"] = [base[0]![0], -1.75];
  const leaf = mix(t.color, t.shade, 0.25);
  els.push(
    path(
      blades.flatMap((s) => lined(s, true)),
      { fill: leaf, stroke: edgeOf(leaf), width: 0.006, key: "sporophylls" },
    ),
  );
  els.push(
    path(
      sori.flatMap((s) => lined(s, true)),
      { fill: t.soriColor, stroke: null, key: "sori" },
    ),
  );
  // A frame magnifying a sorus: sporangia standing close on the
  // blade's surface; one open, its zoospores swimming out.
  const look = anchors["sori"]!;
  const box: [number, number, number, number] = [0.75, -1.9, 2.25, -0.2];
  const [x0, y0, x1, y1] = box;
  const inner: Element[] = [];
  const surf = y0 + 0.45;
  inner.push(
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, surf],
        [x0, surf],
      ],
      leaf,
    ),
  );
  const sporangia: Vec[][] = [];
  const nSp = 11;
  const sw2 = (x1 - x0) / nSp;
  let open: Vec[] | undefined;
  for (let i = 0; i < nSp; i++) {
    const cx = x0 + (i + 0.5) * sw2;
    const h = 0.62 + 0.12 * hashed(i, 4);
    const shape: Vec[] = [];
    for (let q = 0; q <= 8; q++) {
      const u = q / 8;
      shape.push([
        cx + sw2 * 0.4 * (0.3 + 0.7 * Math.sqrt(libm.sin((Math.PI * u) / 2))),
        surf + h * u,
      ]);
    }
    for (let q = 8; q >= 0; q--) {
      const u = q / 8;
      shape.push([
        cx - sw2 * 0.4 * (0.3 + 0.7 * Math.sqrt(libm.sin((Math.PI * u) / 2))),
        surf + h * u,
      ]);
    }
    sporangia.push(shape);
    if (i === 6) {
      open = shape;
    }
  }
  inner.push(
    group({ key: "sporangia" }, [
      many(sporangia, t.soriColor),
      walls(sporangia, stepOn(t.soriColor, 0.12), 0.008),
    ]),
  );
  // The zoospores from the open one.
  const spores: Vec[][] = [];
  const topOpen = open![8]!;
  for (let q = 0; q < 7; q++) {
    const a = 0.6 + q * 0.32;
    const r = 0.12 + 0.07 * q;
    spores.push(
      oval(
        [
          topOpen[0] + libm.cos(a) * r,
          topOpen[1] + 0.05 + libm.sin(a) * r * 0.8,
        ],
        0.035,
        0.022,
        10,
        a,
      ),
    );
  }
  const zc = mix(t.color, t.stipeColor, 0.35);
  inner.push(
    path(
      spores.flatMap((s) => lined(s, true)),
      { fill: zc, stroke: edgeOf(zc), width: 0.004, key: "spores" },
    ),
  );
  els.push(frameOf(box, inner, look, "magnified"));
  anchors["sporangia"] = [x0 + sw2 * 2.5, surf + 0.3];
  anchors["spores"] = [topOpen[0] + 0.25, topOpen[1] + 0.25];
  const pts: Vec[] = [...blades.flat(), ...base, [x0, y0], [x1, y1]];
  return { els, pts, anchors };
}

// ----- A bulb and its blades ---------------------------------------------------------------

/** A ruffled margin's wavelength, cm (judged: no source measured it). */
const RUFFLE_WAVE = 4;

/**
 * A margin's waves for a ruffle index (its length over the blade's): a
 * wave of amplitude A and wavelength λ lengthens a margin by about
 * (πA/λ)², so A = λ√(index − 1)/π.
 */
const ruffleOf = (index: number): number =>
  (RUFFLE_WAVE * Math.sqrt(Math.max(0, index - 1))) / Math.PI;

/** A strap of a blade along a midline: narrow at its foot, full width a share `foot` along, its margins waving by `amp` every `wave` units. */
function strapAlong(
  mid: readonly Vec[],
  half: number,
  foot: number,
  amp: number,
  wave: number,
): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  let run = 0;
  let last: Vec | undefined;
  const n = 64;
  for (let q = 0; q <= n; q++) {
    const u = q / n;
    const { p, d } = onLine(mid, u);
    if (last !== undefined) {
      run += Math.hypot(p[0] - last[0], p[1] - last[1]);
    }
    last = p;
    const nrm: Vec = [-d[1], d[0]];
    const h = half * lerp(0.15, 1, smoothstep(clamp(u / foot)));
    const ripple = wave > 0 ? amp * libm.sin((run / wave) * TAU) : 0;
    left.push([p[0] + nrm[0] * (h + ripple), p[1] + nrm[1] * (h + ripple)]);
    right.push([p[0] - nrm[0] * (h - ripple), p[1] - nrm[1] * (h - ripple)]);
  }
  return [...left, ...right.reverse()];
}

/**
 * The top of a stipe that ends in one bulb: its hollow upper stipe (the
 * apophysis) widening into the bulb, the pneumatocyst, a sphere a little
 * longer than wide; on opposite sides of its top the blades' short
 * forked bases (0.5 cm, eFlora's dichotomous branches), a cluster on
 * each, and the blades streaming from them, narrow at their feet, full
 * width some 15 cm out (judged), smooth, their margins waving by their
 * ruffle index; they run out of the picture.
 */
function drawBulbClose(b: PlantBuild): Whole {
  const t = b.thallus;
  // Some 80 cm across: the bulb, its blades' first stretch.
  const k = SIZE / 80;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const box: [number, number, number, number] = [-2, -2, 2, 2];
  // The bulb, low in the middle; the apophysis below it to the frame's foot.
  const R = (t.bladderWidth / 2) * k;
  const Lb = t.bladderLength * k;
  const c: Vec = [0, 0.2];
  const bulb = oval(c, R, Lb / 2, 32, 0);
  const wide = Math.max(t.stipe, t.apophysis) * k;
  const narrow = lerp(t.stipe, Math.max(t.stipe, t.apophysis), 0.7) * k;
  const neck = c[1] - Lb * 0.38;
  const stipe: Vec[] = [
    [-narrow / 2, -2],
    [narrow / 2, -2],
    [wide / 2, neck - 0.25],
    [wide * 0.62, neck],
    [-wide * 0.62, neck],
    [-wide / 2, neck - 0.25],
  ];
  if (t.hollow > 0) {
    els.push(
      path(lined(stipe, true), {
        fill: toned(t.stipeColor, -0.06),
        stroke: edgeOf(t.stipeColor),
        width: 0.008,
        key: "apophysis",
      }),
    );
    anchors["apophysis"] = [wide * 0.35, -1.55];
  } else {
    els.push(
      stroked(
        [
          [0, -2],
          [0, neck],
        ],
        t.stipeColor,
        t.stipe * k,
        { key: "stipe" },
      ),
    );
    anchors["stipe"] = [0, -1.55];
  }
  // The blades' bases: a cluster on each side of the bulb's top, each a
  // short stalk forking twice, a blade from each tip.
  const top: Vec = [c[0], c[1] + Lb / 2];
  const fork = 0.5 * k;
  const bases: Vec[][] = [];
  const blades: Vec[][] = [];
  const shaded: Vec[][] = [];
  // A few of each cluster's blades, so each reads apart.
  const per = Math.min(4, Math.max(1, Math.round(t.blades / t.clusters)));
  const amp = ruffleOf(t.ruffle) * k;
  const wave = RUFFLE_WAVE * k;
  for (let cl = 0; cl < Math.min(2, t.clusters); cl++) {
    const sgn = cl === 0 ? 1 : -1;
    const a0 = Math.PI / 2 - sgn * 0.55;
    const foot: Vec = [top[0] + sgn * R * 0.32, top[1] - R * 0.08];
    const stem: Vec = [
      foot[0] + libm.cos(a0) * fork,
      foot[1] + libm.sin(a0) * fork,
    ];
    bases.push([foot, stem]);
    for (let j = 0; j < per; j++) {
      // Forked twice: each blade's own short branch off the stalk.
      const u = (j + 0.5) / per;
      const a1 = a0 - sgn * lerp(-0.45, 0.75, u);
      const tip: Vec = [
        stem[0] + libm.cos(a1) * fork * 0.8,
        stem[1] + libm.sin(a1) * fork * 0.8,
      ];
      bases.push([stem, tip]);
      // The blade, curving outward and over as it streams away.
      const len = 6;
      const mid: Vec[] = [tip];
      let ang = a1;
      let p = tip;
      for (let q = 1; q <= 10; q++) {
        ang -= sgn * (0.16 + 0.05 * hashed(j, cl + 3));
        p = [
          p[0] + (libm.cos(ang) * len) / 10,
          p[1] + (libm.sin(ang) * len) / 10,
        ];
        mid.push(p);
      }
      const half = (t.bladeWidth / 2) * k * lerp(0.75, 1, hashed(j, cl + 7));
      const strap = strapAlong(mid, half, (15 * k) / len, amp, wave);
      (j % 2 === 0 ? blades : shaded).push(boxed(strap, box));
      if (cl === 0 && j === Math.floor(per / 2)) {
        anchors["blades"] = onLine(mid, 0.18).p;
      }
    }
  }
  els.push(
    group({ key: "blades", clip: box }, [
      path(
        shaded.flatMap((s) => lined(s, true)),
        { fill: t.shade, stroke: edgeOf(t.shade), width: 0.006 },
      ),
      path(
        blades.flatMap((s) => lined(s, true)),
        { fill: t.color, stroke: edgeOf(t.color), width: 0.006 },
      ),
    ]),
  );
  const bt = tonesOf(t.stipeColor);
  els.push(
    group({ key: "pneumatocyst" }, [
      path(lined(bulb, true), {
        fill: t.stipeColor,
        stroke: edgeOf(t.stipeColor),
        width: 0.01,
      }),
      filled(
        oval([c[0] - R * 0.35, c[1] + Lb * 0.18], R * 0.32, Lb * 0.2, 16, 0.5),
        bt.lit,
        {
          opacity: 0.6,
        },
      ),
    ]),
  );
  anchors["pneumatocyst"] = [c[0] + R * 0.55, c[1] - Lb * 0.15];
  els.push(
    path(
      bases.flatMap((l) => lined(l)),
      {
        fill: null,
        stroke: toned(t.stipeColor, -0.1),
        width: 0.045,
        cap: "round",
        key: "bladeBases",
      },
    ),
  );
  anchors["bladeBases"] = bases[0]![1]!;
  const pts: Vec[] = [
    [box[0], box[1]],
    [box[2], box[3]],
  ];
  return { els, pts, anchors };
}

// ----- Sori on a blade ----------------------------------------------------------------------

/**
 * A stretch of a floating blade bearing its sori, where a kelp bears
 * them on its blades and has no sporophylls: dark patches nearly the
 * blade's width, `sorus` long, the ripest toward its tip; nearest the
 * tip one has dropped whole from the blade, leaving a hole, and sinks
 * releasing its zoospores (Springer 2010: ripe sori abscise from the
 * blade and release virtually all their spores within 1 to 4 hours).
 * A frame magnifies a sorus to its sporangia, one open, its zoospores
 * swimming out.
 */
function drawSoriClose(b: PlantBuild): Whole {
  const t = b.thallus;
  const span = t.sorus * 3.4;
  const k = SIZE / span;
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The blade across the top, its foot off the left edge, toward its tip at the right.
  const y = 1.15;
  const mid: Vec[] = [];
  for (let q = 0; q <= 12; q++) {
    const x = lerp(-2.05, 2.05, q / 12);
    mid.push([x, y + libm.sin(q * 0.5) * 0.06]);
  }
  const half = (t.bladeWidth / 2) * k;
  const amp = ruffleOf(t.ruffle) * k;
  const strap = strapAlong(mid, half, 0.001, amp, RUFFLE_WAVE * k);
  // Two sori: one still on the blade; one, nearer the tip, dropped.
  const L = t.sorus * k;
  const patch = (x0: number): Vec[] => {
    const out: Vec[] = [];
    const h = half * 0.78;
    for (let q = 0; q <= 6; q++) {
      const p = onLine(mid, clamp((x0 + (L * q) / 6 + 2.05) / 4.1)).p;
      out.push([p[0], p[1] + h]);
    }
    for (let q = 6; q >= 0; q--) {
      const p = onLine(mid, clamp((x0 + (L * q) / 6 + 2.05) / 4.1)).p;
      out.push([p[0], p[1] - h]);
    }
    return out;
  };
  const kept = patch(-1.75);
  const gone = patch(0.45);
  els.push(
    path([...lined(strap, true), ...lined(gone.slice().reverse(), true)], {
      fill: t.color,
      stroke: edgeOf(t.color),
      width: 0.008,
      key: "blade",
    }),
  );
  anchors["blade"] = onLine(mid, 0.38).p;
  els.push(
    path(lined(kept, true), {
      fill: t.soriColor,
      stroke: null,
      key: "sori",
    }),
  );
  anchors["sori"] = [kept[3]![0], kept[3]![1]];
  // The dropped sorus, sinking below its hole, turned a little.
  const drop = 1.25;
  const turn = -0.22;
  const cx = -1.75 + 0.45 + 1.75 + L / 2;
  const fallen = gone.map(([px, py]): Vec => {
    const dx = px - cx;
    const dy = py - y;
    return [
      cx + dx * libm.cos(turn) - dy * libm.sin(turn) + 0.15,
      y - drop + dx * libm.sin(turn) + dy * libm.cos(turn),
    ];
  });
  els.push(
    path(lined(fallen, true), {
      fill: t.soriColor,
      stroke: edgeOf(t.soriColor),
      width: 0.008,
      key: "fallingSorus",
    }),
  );
  anchors["fallingSorus"] = blobMid(fallen);
  // Its zoospores leaving it as it sinks.
  const spores: Vec[][] = [];
  const zc = mix(t.color, t.stipeColor, 0.35);
  for (let q = 0; q < 12; q++) {
    const a = -Math.PI * (0.1 + 0.8 * hashed(q, 2));
    const r = 0.18 + 0.35 * hashed(q, 3);
    const at = fallen[Math.floor(hashed(q, 4) * fallen.length)]!;
    spores.push(
      oval(
        [at[0] + libm.cos(a) * r, at[1] + libm.sin(a) * r],
        0.03,
        0.02,
        10,
        a,
      ),
    );
  }
  els.push(
    path(
      spores.flatMap((s) => lined(s, true)),
      { fill: zc, stroke: edgeOf(zc), width: 0.004, key: "spores" },
    ),
  );
  anchors["spores"] = blobMid(spores[2]!);
  // A frame magnifying the sorus still on the blade: its sporangia, one open.
  const look = kept[3]!;
  const box: [number, number, number, number] = [-2.0, -1.95, -0.35, -0.2];
  const [x0, y0, x1] = box;
  const inner: Element[] = [];
  const surf = y0 + 0.45;
  const blade = mix(t.color, t.shade, 0.25);
  inner.push(
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, surf],
        [x0, surf],
      ],
      blade,
    ),
  );
  const sporangia: Vec[][] = [];
  const nSp = 11;
  const sw = (x1 - x0) / nSp;
  let open: Vec[] | undefined;
  for (let i = 0; i < nSp; i++) {
    const sx = x0 + (i + 0.5) * sw;
    const h = 0.62 + 0.12 * hashed(i, 4);
    const shape: Vec[] = [];
    for (let q = 0; q <= 8; q++) {
      const u = q / 8;
      shape.push([
        sx + sw * 0.4 * (0.3 + 0.7 * Math.sqrt(libm.sin((Math.PI * u) / 2))),
        surf + h * u,
      ]);
    }
    for (let q = 8; q >= 0; q--) {
      const u = q / 8;
      shape.push([
        sx - sw * 0.4 * (0.3 + 0.7 * Math.sqrt(libm.sin((Math.PI * u) / 2))),
        surf + h * u,
      ]);
    }
    sporangia.push(shape);
    if (i === 6) {
      open = shape;
    }
  }
  inner.push(
    group({ key: "sporangia" }, [
      many(sporangia, t.soriColor),
      walls(sporangia, stepOn(t.soriColor, 0.12), 0.008),
    ]),
  );
  const freed: Vec[][] = [];
  const topOpen = open![8]!;
  for (let q = 0; q < 7; q++) {
    const a = 0.6 + q * 0.32;
    const r = 0.12 + 0.07 * q;
    freed.push(
      oval(
        [
          topOpen[0] + libm.cos(a) * r,
          topOpen[1] + 0.05 + libm.sin(a) * r * 0.8,
        ],
        0.035,
        0.022,
        10,
        a,
      ),
    );
  }
  inner.push(
    path(
      freed.flatMap((s) => lined(s, true)),
      { fill: zc, stroke: edgeOf(zc), width: 0.004 },
    ),
  );
  els.push(frameOf(box, inner, look, "magnified"));
  anchors["sporangia"] = [x0 + sw * 2.5, surf + 0.3];
  const pts: Vec[] = [...strap, ...fallen, [x0, y0], [2.05, 2.0]];
  return { els, pts, anchors };
}

// ----- A frond's growing tip ---------------------------------------------------------------

/**
 * A frond's growing tip: the stipe ending in the apical scimitar blade,
 * curved like a scimitar; along its inner margin the young blades it
 * splits off, each still joined to it at its tip, the youngest
 * narrowest and still part of it, a pneumatocyst swelling at each
 * one's foot (North: the apical meristem, the outer blade of each split
 * the frond's initial; Brandt: up to 20 laterals attached by their tips
 * to the terminal blade, torn from its inner margin). Older blades,
 * free on their bladders, lower on the stipe.
 */
function drawApexClose(b: PlantBuild): Whole {
  const t = b.thallus;
  const k = SIZE / (t.apex * 1.75);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  // The stipe up from the bottom left to the scimitar's foot.
  const foot: Vec = [-1.2, -0.65];
  const stipe: Vec[] = [[-1.55, -2.0], [-1.38, -1.3], foot];
  const sw = Math.max(t.stipe * k, 0.03);
  // The scimitar's midline: up from its foot, curving right.
  const L = t.apex * k;
  const mid: Vec[] = [];
  for (let q = 0; q <= 12; q++) {
    const u = q / 12;
    const ang = Math.PI / 2 - 1.25 * u * u - 0.15 * u;
    const prev = mid.at(-1) ?? foot;
    mid.push(
      q === 0
        ? foot
        : [
            prev[0] + (libm.cos(ang) * L) / 12,
            prev[1] + (libm.sin(ang) * L) / 12,
          ],
    );
  }
  const W = t.bladeWidth * k * 1.1;
  // Wider on its outer (upper-left) side than its inner, where it splits.
  const outer: Vec[] = [];
  const innerM: Vec[] = [];
  for (let q = 0; q <= 40; q++) {
    const u = q / 40;
    const { p, d } = onLine(mid, u);
    const n: Vec = [-d[1], d[0]];
    const h = W * 0.5 * Math.sqrt(libm.sin(Math.PI * clamp(u * 0.96 + 0.02)));
    outer.push([p[0] + n[0] * h, p[1] + n[1] * h]);
    innerM.push([p[0] - n[0] * h * 0.55, p[1] - n[1] * h * 0.55]);
  }
  const scimitar = [...outer, ...innerM.slice().reverse()];
  const young = mix(t.color, t.stipeColor, 0.3);
  // The laterals: strips beside its inner margin, each joined to it at
  // its tip and to the stipe at its foot, older ones (nearer the foot)
  // longer, wider and parted further from it.
  const n = t.laterals;
  const strips: Vec[][] = [];
  const bladders: Vec[][] = [];
  for (let i = 0; i < n; i++) {
    const age = 1 - i / Math.max(1, n);
    const tipU = lerp(0.1, 0.85, i / Math.max(1, n - 1));
    const tip = innerM[Math.round(tipU * 40)]!;
    const gap = 0.04 + age * 0.12;
    const from: Vec = [foot[0] + 0.02 + gap * 0.3, foot[1] - 0.02 * i];
    const mline: Vec[] = [];
    for (let q = 0; q <= 8; q++) {
      const u = q / 8;
      // Bowed away from the scimitar by its age.
      const bow = libm.sin(Math.PI * u) * gap * (1.2 + i * 0.12);
      const p: Vec = [lerp(from[0], tip[0], u), lerp(from[1], tip[1], u)];
      const dx = tip[0] - from[0];
      const dy = tip[1] - from[1];
      const dl = Math.hypot(dx, dy) || 1;
      mline.push([p[0] + (dy / dl) * bow, p[1] - (dx / dl) * bow]);
    }
    const width = W * (0.12 + 0.18 * age);
    const s = bladeAlong(
      mline,
      (u) => (width / 2) * Math.sqrt(libm.sin(Math.PI * clamp(u * 0.9 + 0.05))),
      0,
      0,
    );
    strips.push(s.outline);
    // A bladder swelling at its foot, larger the older it is.
    const bs = 0.02 + 0.06 * age;
    const b0 = onLine(mline, 0.06).p;
    bladders.push(
      oval(
        b0,
        bs * 1.6,
        bs,
        12,
        libm.atan2(tip[1] - from[1], tip[0] - from[0]),
      ),
    );
  }
  // Older blades, free on their bladders, lower down the stipe.
  const older: Vec[][] = [];
  const olderBladders: Vec[][] = [];
  for (let i = 0; i < 3; i++) {
    const at = onLine(stipe, 0.25 + i * 0.25).p;
    const side = i % 2 === 0 ? 1 : -1;
    const ang = Math.PI / 2 - side * 0.55;
    const bd: Vec = [libm.cos(ang), libm.sin(ang)];
    const bl = t.bladderLength * k;
    olderBladders.push(
      oval(
        [at[0] + bd[0] * bl * 0.5, at[1] + bd[1] * bl * 0.5],
        bl * 0.5,
        t.bladderWidth * k * 0.5,
        14,
        ang,
      ),
    );
    const start: Vec = [at[0] + bd[0] * bl, at[1] + bd[1] * bl];
    const line: Vec[] = [];
    for (let q = 0; q <= 6; q++) {
      const u = q / 6;
      const ang2 = ang - side * 0.15 * u;
      line.push([
        start[0] + libm.cos(ang2) * t.blade * k * 0.9 * u,
        start[1] + libm.sin(ang2) * t.blade * k * 0.9 * u,
      ]);
    }
    older.push(
      bladeAlong(line, lanceolate(t.bladeWidth * k, 0.06), t.tooth * k, 1.5 * k)
        .outline,
    );
  }
  els.push(
    path(
      older.flatMap((s) => lined(s, true)),
      { fill: t.color, stroke: edgeOf(t.color), width: 0.006, key: "blades" },
    ),
  );
  els.push(stroked(stipe, t.stipeColor, sw, { key: "stipe" }));
  // The scimitar, then the young blades split from its inner margin
  // over it, each parted from the next by its split, then the bladders.
  els.push(
    path(lined(scimitar, true), {
      fill: mix(t.color, t.stipeColor, 0.2),
      stroke: edgeOf(t.color),
      width: 0.007,
      key: "apicalBlade",
    }),
  );
  els.push(
    path(
      strips.flatMap((s) => lined(s, true)),
      {
        fill: young,
        stroke: edgeOf(young),
        width: 0.006,
        key: "splitting",
      },
    ),
  );
  els.push(
    path(
      [...olderBladders, ...bladders].flatMap((s) => lined(s, true)),
      {
        fill: t.stipeColor,
        stroke: edgeOf(t.stipeColor),
        width: 0.005,
        key: "pneumatocysts",
      },
    ),
  );
  anchors["apicalBlade"] = onLine(mid, 0.55).p;
  anchors["stipe"] = onLine(stipe, 0.15).p;
  anchors["splitting"] = onLine(strips[Math.floor(n / 2)] ?? scimitar, 0.25).p;
  anchors["pneumatocysts"] = blobMid(bladders[0] ?? olderBladders[0]!);
  anchors["blades"] = onLine(older[1]!.slice(0, 20), 0.5).p;
  const pts: Vec[] = [...stipe, ...scimitar, ...older.flat(), ...strips.flat()];
  return { els, pts, anchors };
}

function blobMid(pts: readonly Vec[]): Vec {
  let [x, y] = [0, 0];
  for (const p of pts) {
    x += p[0];
    y += p[1];
  }
  return [x / pts.length, y / pts.length];
}

// ----- Cut --------------------------------------------------------------------------------

/** The tissues' colors: the meristoderm dark and pigmented, the cortex paling inward, the medulla's filaments in their pale matrix (judged). */
const MERISTODERM = "#5d4a22";
const CORTEX_OUTER = "#b39554";
const CORTEX_INNER = "#dcc792";
const MEDULLA = "#efe5c8";
const HYPHA = "#b8a06a";
const TRUMPET = "#f6eed6";
const TRUMPET_WALL = "#8f733a";

/**
 * A stipe cut across: its meristoderm, a thin band of small pigmented
 * cells that can still divide; its cortex, cells larger inward; the
 * trumpet hyphae, its sieve elements, in a ring where the cortex meets
 * the medulla (Parker, after North 1978; Graham 2007); the medulla, a
 * loose web of filaments. The shares of the radius are schematic
 * (`anatomy`: the meristoderm 2.5%, the medulla 35%, judged): no source
 * measured them. A frame shows the trumpet hyphae along their length,
 * swollen where each meets the next, as the name says.
 */
/**
 * A stipe's disc cut across, at `c`, `R` across: meristoderm, cortex,
 * medulla and the trumpet hyphae ring where the cortex meets the
 * medulla; round a gas-filled cavity where `cavity` (a share of the
 * radius) is more than 0, the medulla then a thin lining round it.
 * Its tissues keyed when `keyed`.
 */
function stipeDisc(
  c: Vec,
  R: number,
  mShare: number,
  medShare: number,
  cavity: number,
  keyed: boolean,
): { els: Element[]; anchors: Record<string, Vec>; rmed: number } {
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const rm = R * (1 - mShare);
  const rc = R * cavity;
  // A hollow stipe's medulla lines its cavity, 0.15 of its wall (judged).
  const rmed = rc > 0 ? rc + (R - rc) * 0.15 : R * medShare;
  const ring = (r0: number, r1: number, fill: string, key?: string): Element =>
    path(
      [
        ...lined(oval(c, r1, r1, 96), true),
        ...lined(oval(c, r0, r0, 96).reverse(), true),
      ],
      { fill, stroke: null, ...(key === undefined ? {} : { key }) },
    );
  // The cortex: rings of cells, small and darker outside, large and
  // paler inside.
  const cortexCells: { shape: Vec[]; t: number }[] = [];
  let r = rm;
  while (r > rmed * 1.12) {
    const tt = clamp((rm - r) / (rm - rmed));
    const size = lerp(0.045, 0.1, tt);
    const n = Math.max(12, Math.floor((TAU * r) / size));
    for (let i = 0; i < n; i++) {
      const ang = ((i + (Math.round(r * 100) % 2) * 0.5) / n) * TAU;
      cortexCells.push({
        shape: oval(
          [
            c[0] + libm.cos(ang) * (r - size / 2),
            c[1] + libm.sin(ang) * (r - size / 2),
          ],
          size * 0.46,
          size * 0.46,
          8,
          ang,
        ),
        t: tt,
      });
    }
    r -= size;
  }
  const outerCells = cortexCells.filter((x) => x.t < 0.5).map((x) => x.shape);
  const innerCells = cortexCells.filter((x) => x.t >= 0.5).map((x) => x.shape);
  els.push(
    group(keyed ? { key: "cortex" } : {}, [
      ring(rmed, rm, mix(CORTEX_OUTER, CORTEX_INNER, 0.5)),
      many(outerCells, CORTEX_OUTER),
      many(innerCells, CORTEX_INNER),
    ]),
  );
  anchors["cortex"] = [c[0] + R * 0.5, c[1] + R * 0.5];
  // The meristoderm: a band of small, radially long cells.
  const merCells: Vec[][] = [];
  const nm = Math.floor((TAU * R) / 0.028);
  for (let i = 0; i < nm; i++) {
    const ang = (i / nm) * TAU;
    merCells.push(
      oval(
        [
          c[0] + libm.cos(ang) * (R - (R - rm) / 2),
          c[1] + libm.sin(ang) * (R - (R - rm) / 2),
        ],
        Math.max((R - rm) * 0.48, 0.012),
        0.011,
        8,
        ang,
      ),
    );
  }
  els.push(
    group(keyed ? { key: "meristoderm" } : {}, [
      ring(rm, R, toned(MERISTODERM, 0.05)),
      many(merCells, MERISTODERM),
    ]),
  );
  anchors["meristoderm"] = [c[0] - R * 0.71, c[1] + R * 0.7];
  // The medulla: a loose web of filaments in a pale matrix.
  const web: Vec[][] = [];
  for (let i = 0; i < 70; i++) {
    const a0 = hashed(i, 1) * TAU;
    const r0 =
      rc > 0
        ? lerp(rc * 1.06, rmed * 0.92, hashed(i, 2))
        : rmed * 0.92 * Math.sqrt(hashed(i, 2));
    const p0: Vec = [c[0] + libm.cos(a0) * r0, c[1] + libm.sin(a0) * r0];
    const dir = hashed(i, 3) * TAU;
    const line: Vec[] = [p0];
    for (let q = 1; q <= 4; q++) {
      const dd = dir + libm.sin(q * 1.3 + i) * 0.6;
      const prev = line.at(-1)!;
      const next: Vec = [
        prev[0] + libm.cos(dd) * rmed * 0.12,
        prev[1] + libm.sin(dd) * rmed * 0.12,
      ];
      const far = Math.hypot(next[0] - c[0], next[1] - c[1]);
      if (far > rmed * 0.93 || (rc > 0 && far < rc * 1.04)) {
        break;
      }
      line.push(next);
    }
    if (line.length > 1) {
      web.push(line);
    }
  }
  els.push(
    group(keyed ? { key: "medulla" } : {}, [
      rc > 0
        ? ring(rc, rmed, MEDULLA)
        : filled(oval(c, rmed, rmed, 72), MEDULLA),
      path(
        web.flatMap((l) => lined(l)),
        { fill: null, stroke: HYPHA, width: 0.01, cap: "round", join: "round" },
      ),
    ]),
  );
  anchors["medulla"] =
    rc > 0
      ? [c[0] + (rc + rmed) * 0.5 * 0.6, c[1] - (rc + rmed) * 0.5 * 0.8]
      : [c[0] + rmed * 0.15, c[1] - rmed * 0.25];
  // A hollow stipe's cavity, gas-filled: drawn as the page.
  if (rc > 0) {
    els.push(
      path(lined(oval(c, rc, rc, 72), true), {
        ...PAGE,
        ...(keyed ? { key: "lumen" } : {}),
      }),
    );
    anchors["lumen"] = [c[0] - rc * 0.2, c[1] + rc * 0.25];
  }
  // The trumpet hyphae, cut across: a ring of round, thick-walled cells
  // where the cortex meets the medulla.
  const trumpets: Vec[][] = [];
  const nt = Math.floor((TAU * rmed) / 0.075);
  for (let i = 0; i < nt; i++) {
    const ang = (i / nt) * TAU;
    const rr = rmed * (1.03 + 0.04 * hashed(i, 6));
    trumpets.push(
      oval(
        [c[0] + libm.cos(ang) * rr, c[1] + libm.sin(ang) * rr],
        0.03,
        0.03,
        10,
      ),
    );
  }
  els.push(
    group(keyed ? { key: "trumpetHyphae" } : {}, [
      many(trumpets, TRUMPET),
      walls(trumpets, TRUMPET_WALL, 0.01),
    ]),
  );
  anchors["trumpetHyphae"] = [
    c[0] - rmed * 1.05 * 0.7,
    c[1] - rmed * 1.05 * 0.7,
  ];
  return { els, anchors, rmed };
}

function stipeCut(b: PlantBuild): Whole {
  const t = b.thallus;
  const a = t.anatomy ?? {};
  const mShare = a.meristoderm ?? 0.025;
  const medShare = a.medulla ?? 0.35;
  const R = SIZE * 0.36;
  const c: Vec = [-SIZE * 0.2, 0];
  const hollow = t.hollow > 0;
  const disc = stipeDisc(
    c,
    R,
    mShare,
    medShare,
    hollow ? 1 - (a.wall ?? 0.45) : 0,
    true,
  );
  const els = disc.els;
  const anchors = disc.anchors;
  const rmed = disc.rmed;
  // A frame: the trumpet hyphae along their length, between the cortex
  // and the medulla's filaments.
  const box: [number, number, number, number] = [
    SIZE * 0.2,
    -SIZE * 0.24,
    SIZE * 0.6,
    SIZE * 0.24,
  ];
  const [x0, y0, x1, y1] = box;
  const inner: Element[] = [];
  const bw = x1 - x0;
  // The cortex at the top, the medulla below.
  inner.push(
    filled(
      [
        [x0, y1],
        [x1, y1],
        [x1, y1 - (y1 - y0) * 0.3],
        [x0, y1 - (y1 - y0) * 0.3],
      ],
      CORTEX_INNER,
    ),
    filled(
      [
        [x0, y0],
        [x1, y0],
        [x1, y1 - (y1 - y0) * 0.3],
        [x0, y1 - (y1 - y0) * 0.3],
      ],
      MEDULLA,
    ),
  );
  const cells: Vec[][] = [];
  for (let col = 0; col < 5; col++) {
    for (let row = 0; row < 2; row++) {
      const cw = bw / 5;
      const ch = (y1 - y0) * 0.15;
      cells.push(
        oval(
          [x0 + (col + 0.5 + (row % 2) * 0.5) * cw, y1 - ch * (row + 0.5)],
          cw * 0.46,
          ch * 0.44,
          10,
        ),
      );
    }
  }
  const kept = cells.map((c) => boxed(c, box)).filter((c) => c.length > 2);
  inner.push(
    many(kept, CORTEX_INNER),
    walls(kept, toned(CORTEX_INNER, -0.15), 0.008),
  );
  // Three trumpet hyphae running across, each a chain of long cells
  // swollen at their ends where they meet.
  const tubes: Vec[][] = [];
  for (let row = 0; row < 3; row++) {
    const y = y1 - (y1 - y0) * (0.36 + row * 0.1);
    const segs = 3;
    for (let s = 0; s < segs; s++) {
      const sx0 = x0 + (s / segs) * bw - bw * 0.04 + row * bw * 0.06;
      const sx1 = sx0 + bw / segs;
      const shape: Vec[] = [];
      for (let q = 0; q <= 12; q++) {
        const u = q / 12;
        const e = Math.abs(u * 2 - 1);
        const flare = 0.012 + 0.03 * e * e * e;
        shape.push([lerp(sx0, sx1, u), y + flare]);
      }
      for (let q = 12; q >= 0; q--) {
        const u = q / 12;
        const e = Math.abs(u * 2 - 1);
        const flare = 0.012 + 0.03 * e * e * e;
        shape.push([lerp(sx0, sx1, u), y - flare]);
      }
      tubes.push(shape);
    }
  }
  const tubesIn = tubes.map((c) => boxed(c, box)).filter((c) => c.length > 2);
  inner.push(many(tubesIn, TRUMPET), walls(tubesIn, TRUMPET_WALL, 0.01));
  // The medulla's filaments below them.
  const fil: Vec[][] = [];
  for (let i = 0; i < 9; i++) {
    const y = y0 + (y1 - y0) * (0.08 + 0.035 * i);
    const line: Vec[] = [];
    for (let q = 0; q <= 8; q++) {
      line.push([x0 + (bw * q) / 8, y + libm.sin(q * 1.1 + i * 2) * 0.03]);
    }
    fil.push(line);
  }
  inner.push(
    path(
      fil.flatMap((l) => lined(l)),
      { fill: null, stroke: HYPHA, width: 0.012, cap: "round" },
    ),
  );
  const from: Vec = [c[0] + rmed * 1.05 * 0.7, c[1] + rmed * 1.05 * 0.7];
  els.push(frameOf(box, inner, from, "magnified"));
  const pts: Vec[] = [
    [c[0] - R, c[1] - R],
    [c[0] + R, c[1] + R],
    [x0, y0],
    [x1, y1],
  ];
  // A hollow stipe is cut under its bulb; beside it, at the same scale,
  // the solid lower stipe, slim, its medulla whole.
  if (hollow) {
    const R2 = (R * t.stipe) / Math.max(t.stipe, t.apophysis);
    const c2: Vec = [(x0 + x1) / 2, y0 - R2 - SIZE * 0.08];
    const low = stipeDisc(c2, R2, mShare, medShare, 0, false);
    els.push(group({ key: "lowerStipe" }, low.els));
    anchors["lowerStipe"] = [c2[0] + R2 * 0.7, c2[1] - R2 * 0.7];
    pts.push([c2[0] - R2, c2[1] - R2], [c2[0] + R2, c2[1] + R2]);
  }
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

/**
 * A blade cut across: a sheet some 1 mm thick (judged: Strong-Wright
 * and Taylor assume 1 mm, unmeasured), wrinkled into its corrugations
 * where its face is corrugated and flat where smooth (a bull kelp's,
 * 0.6 mm, Coleman 2020), the meristoderm on both faces, cortex inside each, the medulla's
 * filaments between. The shares are judged, unmeasured:
 * the meristoderm 8% of the thickness a face, the medulla 22%.
 */
function bladeCut(corrugated: boolean): Whole {
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const x0 = -SIZE * 0.48;
  const x1 = SIZE * 0.48;
  const T = 0.75;
  const amp = corrugated ? T * 0.3 : 0;
  const wave = (x: number): number =>
    amp * libm.sin(((x - x0) / (x1 - x0)) * TAU * 2.5);
  // The sheet's layers, each a band between two offsets from its midline.
  const band = (f0: number, f1: number): Vec[] => {
    const top: Vec[] = [];
    const bot: Vec[] = [];
    for (let q = 0; q <= 80; q++) {
      const x = lerp(x0, x1, q / 80);
      top.push([x, wave(x) + T * (f1 - 0.5)]);
      bot.push([x, wave(x) + T * (f0 - 0.5)]);
    }
    return [...top, ...bot.reverse()];
  };
  const m = 0.08;
  const med = 0.22;
  const c0 = m;
  const c1 = 0.5 - med / 2;
  els.push(
    group({ key: "cortex" }, [
      filled(band(c0, c1), mix(CORTEX_OUTER, CORTEX_INNER, 0.4)),
      filled(band(1 - c1, 1 - c0), mix(CORTEX_OUTER, CORTEX_INNER, 0.4)),
    ]),
  );
  // Cortex cells.
  const cells: Vec[][] = [];
  for (const [f0, f1] of [
    [c0, c1],
    [1 - c1, 1 - c0],
  ] as const) {
    const rows = 3;
    for (let r = 0; r < rows; r++) {
      const f = lerp(f0, f1, (r + 0.5) / rows);
      const h = (T * (f1 - f0)) / rows;
      for (let x = x0 + h * 0.6 * (r % 2); x < x1; x += h * 1.15) {
        cells.push(oval([x, wave(x) + T * (f - 0.5)], h * 0.55, h * 0.45, 8));
      }
    }
  }
  els.push(
    group({}, [
      many(cells, CORTEX_INNER),
      walls(cells, toned(CORTEX_OUTER, -0.05), 0.006),
    ]),
  );
  // The medulla.
  const fil: Vec[][] = [];
  for (let i = 0; i < 4; i++) {
    const f = 0.5 - med / 2 + (med * (i + 0.5)) / 4;
    const line: Vec[] = [];
    for (let q = 0; q <= 60; q++) {
      const x = lerp(x0, x1, q / 60);
      line.push([
        x,
        wave(x) + T * (f - 0.5) + libm.sin(q * 0.9 + i) * T * 0.015,
      ]);
    }
    fil.push(line);
  }
  els.push(
    group({ key: "medulla" }, [
      filled(band(c1, 1 - c1), MEDULLA),
      path(
        fil.flatMap((l) => lined(l)),
        { fill: null, stroke: HYPHA, width: 0.01, cap: "round" },
      ),
    ]),
  );
  // The meristoderm on both faces.
  const mer: Vec[][] = [];
  for (const f of [m / 2, 1 - m / 2]) {
    for (let x = x0; x < x1; x += 0.035) {
      mer.push(
        oval([x, wave(x) + T * (f - 0.5)], 0.016, ((T * m) / 2) * 0.9, 8),
      );
    }
  }
  els.push(
    group({ key: "meristoderm" }, [
      filled(band(0, m), toned(MERISTODERM, 0.05)),
      filled(band(1 - m, 1), toned(MERISTODERM, 0.05)),
      many(mer, MERISTODERM),
    ]),
  );
  const xa = lerp(x0, x1, 0.3);
  anchors["meristoderm"] = [xa, wave(xa) + T * (0.5 - m / 2)];
  const xb = lerp(x0, x1, 0.55);
  anchors["cortex"] = [xb, wave(xb) + T * ((c0 + c1) / 2 - 0.5)];
  const xc = lerp(x0, x1, 0.75);
  anchors["medulla"] = [xc, wave(xc)];
  if (corrugated) {
    const xd = lerp(x0, x1, 0.1);
    anchors["corrugations"] = [xd, wave(xd) + T * 0.5];
  }
  const pts: Vec[] = [
    [x0, -amp - T / 2 - 0.1],
    [x1, amp + T / 2 + 0.1],
  ];
  return { els: [group({ key: "section" }, els)], pts, anchors };
}

// ----- Its parts ---------------------------------------------------------------------------

/** A kelp's part up close; `growing` with `grow` given, its microscopic life. */
export function drawKelpOrgan(
  organ: Organ,
  b: PlantBuild,
  st: PlantState,
  growing: boolean,
): Whole {
  switch (organ) {
    case "blade":
      return b.thallus.bladder === "terminal"
        ? drawBulbClose(b)
        : drawBladeClose(b);
    case "holdfast":
      return drawHoldfastClose(b);
    case "apex":
      return drawApexClose(b);
    case "spores":
      return growing
        ? drawKelpEarly(b, clamp(st.grow, 0, 3))
        : b.thallus.sporophylls > 0
          ? drawSporophyllClose(b)
          : drawSoriClose(b);
    default:
      return { els: [], pts: [], anchors: {} };
  }
}

/** What of a kelp is not cut here, and why. */
const UNCUT: Readonly<Partial<Record<Organ, string>>> = {
  holdfast: `a kelp's holdfast is not cut here: its tissues are unmeasured; leave "section" out to see its haptera`,
  apex: `a kelp's growing tip is not cut here: its tissues are unmeasured; leave "section" out to see its apical scimitar blade splitting`,
  spores: `a kelp's sorus is not cut here: its sporangia's tissues are unmeasured; leave "section" out to see the sori, a frame magnifying their sporangia`,
};

/** A kelp's part cut. */
export function kelpCut(organ: Organ, b: PlantBuild): Whole {
  switch (organ) {
    case "stipe":
      return stipeCut(b);
    case "blade":
      return bladeCut(b.thallus.surface === "corrugated");
    default:
      throw new RenderError(
        UNCUT[organ] ?? `a kelp's ${organ} is not cut here`,
        "section",
      );
  }
}
