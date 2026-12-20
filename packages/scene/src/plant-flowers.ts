/**
 * Plant's flowers and fruits besides the cup (plant-organs.ts), and the
 * seedling's first parts: a sunflower's head of florets ringed by rays,
 * a pea's flower and its pod, a tulip's capsule, the cotyledons and the
 * seed in the soil, and the cane a climber is grown up.
 */

import { apart, tonesOf, toned } from "./anatomy.ts";
import type { RenderContext } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import { keptPart } from "./memo.ts";
import type * as P from "./path.ts";
import type { Blade, View } from "./plant-geom.ts";
import {
  about,
  DEG,
  halfWidth,
  hueMix,
  lined,
  litness,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
} from "./plant-geom.ts";
import type { FlowerSlot, HerbLayout } from "./plant-herb.ts";
import type { Drawn } from "./plant-organs.ts";
import {
  bladeFrame,
  drawBlade,
  filled,
  refOf,
  shadeOf,
  stroked,
} from "./plant-organs.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** A ray's outline: a strap, widest past its middle, its tip notched-acute. */
function rayBlade(length: number, width: number): Blade {
  return {
    length,
    width,
    widest: 0.55,
    base: "cuneate",
    apex: "acute",
    margin: "entire",
    teeth: 0,
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
}

/** The golden angle, at which a head's florets are set one after another. */
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * A sunflower's head: a disc of florets set in the golden angle's
 * spirals, opening from its rim inward, ringed by its rays, an
 * involucre of green bracts behind. Its seeds fill the disc in fruit,
 * the rays withered. `detail` draws each floret, for a head seen close.
 */
export function drawHead(
  w: View,
  f: FlowerSlot,
  b: PlantBuild,
  st: PlantState,
  detail = false,
  ctx?: RenderContext,
): Drawn {
  const fl = b.flower;
  const a = norm3(f.axis);
  const r1 = refOf(a);
  const r2 = norm3(cross3(a, r1));
  const k = f.size;
  const R = (fl.disc / 2) * k;
  const radial = (psi: number): V3 =>
    add3(scale3(r1, libm.cos(psi)), scale3(r2, libm.sin(psi)));
  // The head sits on its stalk: its back a shallow dome below the disc.
  const c = add3(f.at, scale3(a, R * 0.32));
  const ring = (r: number, lift: number, n = 40): Vec[] =>
    Array.from({ length: n }, (_, i) =>
      pageOf(
        w,
        add3(add3(c, scale3(a, lift)), scale3(radial((i / n) * TAU), r)),
      ),
    );
  const facing = dot3(a, w.look.v);
  const front = facing > 0;
  const fruit = f.fruit;
  const open = f.open * (1 - fruit);
  const layers: { near: number; els: Element[] }[] = [];
  const pts: Vec[] = [];
  // The involucre: the head's back and its bracts' tips round the rim.
  const back: Element[] = [];
  const backRing = ring(R * 1.02, -R * 0.3);
  const rimRing = ring(R * 1.04, 0);
  const bractTone = tonesOf(fl.bractColor);
  const hull = hullOf([...backRing, ...rimRing]);
  back.push(filled(hull, bractTone.shade, { key: "involucre" }));
  const bracts: Element[] = [];
  const nb = Math.round(fl.parts * 1.6);
  for (let i = 0; i < nb; i++) {
    const psi = (i / nb) * TAU + 0.11;
    const d = radial(psi);
    const base = add3(c, add3(scale3(d, R * 0.9), scale3(a, -R * 0.18)));
    const tipDir = norm3(add3(d, scale3(a, -0.25)));
    const len = R * 0.42;
    const bl = rayBlade(len, len * 0.42);
    const side = norm3(cross3(a, d));
    const outline: Vec[] = [];
    for (let j = 0; j <= 8; j++) {
      const s = j / 8;
      outline.push(
        pageOf(
          w,
          add3(
            add3(base, scale3(tipDir, s * len)),
            scale3(side, halfWidth(bl, s)),
          ),
        ),
      );
    }
    for (let j = 8; j >= 0; j--) {
      const s = j / 8;
      outline.push(
        pageOf(
          w,
          add3(
            add3(base, scale3(tipDir, s * len)),
            scale3(side, -halfWidth(bl, s)),
          ),
        ),
      );
    }
    bracts.push(filled(outline, bractTone.base));
    pts.push(...outline);
  }
  back.push(group({ key: "bracts" }, bracts));
  pts.push(...hull);
  layers.push({ near: front ? -1e9 : 1e9, els: back });
  // The rays: spread round the rim, folded over the disc in bud,
  // withering back in fruit.
  const rays: { near: number; el: Element }[] = [];
  const n = fl.parts;
  const lift = lerp(78, 12, open) * DEG - fruit * 70 * DEG;
  const rayColor =
    fruit > 0
      ? mix(fl.color, "#8a6a2e", fruit)
      : f.green > 0
        ? hueMix(fl.color, "#8fae4a", f.green)
        : fl.color;
  const L = fl.length * k * (1 - fruit * 0.35);
  for (let i = 0; i < n; i++) {
    const psi = (i / n) * TAU + 0.07 * libm.sin(i * 2.3);
    const d = radial(psi);
    const side = norm3(cross3(a, d));
    const out = norm3(
      add3(scale3(d, libm.cos(lift)), scale3(a, libm.sin(lift))),
    );
    const base = add3(c, scale3(d, R * 0.96));
    const bl = rayBlade(L, fl.width * k * (1 - fruit * 0.5));
    const left: Vec[] = [];
    const right: Vec[] = [];
    const curl = (s: number) => scale3(a, -s * s * L * 0.12);
    for (let j = 0; j <= 10; j++) {
      const s = j / 10;
      const m = add3(add3(base, scale3(out, s * L)), curl(s));
      const h = halfWidth(bl, s);
      left.push(pageOf(w, add3(m, scale3(side, -h))));
      right.push(pageOf(w, add3(m, scale3(side, h))));
    }
    const outline = [...left, ...right.reverse()];
    const normal = norm3(cross3(out, side));
    const seen = dot3(normal, w.look.v) >= 0 ? normal : scale3(normal, -1);
    const fill = shadeOf(rayColor, litness(seen) * 0.7);
    const vein = Array.from({ length: 6 }, (_, j) =>
      pageOf(w, add3(base, scale3(out, (0.12 + j * 0.15) * L))),
    );
    rays.push({
      near: nearOf(w, add3(base, scale3(out, L * 0.5))),
      el: group({}, [
        filled(outline, fill, { key: `ray${i}` }),
        stroked(vein, toned(fill, -0.06), fl.width * k * w.k * 0.05, {
          opacity: 0.7,
        }),
      ]),
    });
    pts.push(...outline);
  }
  // The disc: its florets dark, a ring of open ones near the rim in
  // flower, its seeds in fruit.
  const disc: Element[] = [];
  const discRing = ring(R, R * 0.06);
  const discTone = tonesOf(fl.discColor);
  if (front || Math.abs(facing) < 0.25) {
    const discFill = fruit > 0.5 ? toned(fl.discColor, -0.12) : discTone.base;
    disc.push(filled(discRing, discFill, { key: "disc" }));
    if (open > 0 && fruit < 0.5) {
      const r0 = R * lerp(0.95, 0.55, open);
      const inner = ring(r0, R * 0.08);
      disc.push(
        path([...lined(discRing, true), ...lined([...inner].reverse(), true)], {
          fill: mix(fl.discColor, fl.pollenColor, 0.45),
          stroke: null,
          key: "openFlorets",
        }),
      );
    }
    const centre = ring(R * 0.22, R * 0.1, 20);
    // The middle, between the disc and its darkest florets, kept apart
    // from each where the dark ground's floor would meet them.
    disc.push(
      filled(centre, apart(apart(discTone.shade, discFill), floretsOf(fl))),
    );
    if (detail) {
      disc.push(florets(w, c, a, r1, r2, R, b, open, fruit, ctx));
    }
  }
  pts.push(...discRing);
  // Draw the rays behind the disc first, then the disc, then the near rays.
  const behind = rays.filter((r) =>
    front ? r.near < nearOf(w, c) : r.near >= nearOf(w, c),
  );
  const before = rays.filter((r) => !behind.includes(r));
  const sorted = (list: typeof rays) =>
    [...list].sort((p, q) => p.near - q.near).map((r) => r.el);
  const all: Element[] = front
    ? [
        ...back,
        group({ key: "rays" }, sorted(behind)),
        group({ key: "head" }, disc),
        group({ key: "raysNear" }, sorted(before)),
      ]
    : [
        group({ key: "rays" }, sorted(behind)),
        group({ key: "head" }, disc),
        ...back,
        group({ key: "raysNear" }, sorted(before)),
      ];
  return { els: all, pts, near: nearOf(w, c) };
}

/** The convex hull of points on the page, for a shape seen round. */
export function hullOf(pts: readonly Vec[]): Vec[] {
  const s = [...pts].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: Vec, a: Vec, b: Vec) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Vec[] = [];
  for (const p of s) {
    while (lower.length >= 2 && cross(lower.at(-2)!, lower.at(-1)!, p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }
  const upper: Vec[] = [];
  for (const p of [...s].reverse()) {
    while (upper.length >= 2 && cross(upper.at(-2)!, upper.at(-1)!, p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** How many rings the florets are drawn in, each kept apart. */
const BANDS = 16;

/**
 * The disc's florets on Vogel's spiral, each `GOLDEN` radians round
 * from the last and the n-th at the square root of n out, as they are
 * packed (Vogel 1979): dark in bud at the middle, open in rings from
 * the rim in, seeds in fruit. They are drawn in rings of florets kept
 * apart, each drawn again only when the whole number of its florets
 * open changes, so opening a head draws one ring a frame.
 */
/** The disc's florets before they open: its color, darker. */
function floretsOf(fl: { readonly discColor: string }): string {
  return toned(fl.discColor, -0.1);
}

function florets(
  w: View,
  c: V3,
  a: V3,
  r1: V3,
  r2: V3,
  R: number,
  b: PlantBuild,
  open: number,
  fruit: number,
  ctx: RenderContext | undefined,
): Element {
  const fl = b.flower;
  const n = Math.min(fl.florets, 1400);
  const r0 = lerp(1, 0.55, open);
  // The florets out past r0 are open: those numbered past n r0^2.
  const shut = Math.ceil(n * libm.pow(r0 / 0.97, 2));
  const per = Math.ceil(n / BANDS);
  const bands: Element[] = [];
  for (let j = 0; j < BANDS; j++) {
    const from = j * per + 1;
    const to = Math.min(n, (j + 1) * per);
    if (from > to) {
      break;
    }
    const props = {
      b,
      at: [c, a, r1, r2, R, w.k] as const,
      look: w.look,
      from,
      to,
      lit: clamp(to - Math.max(shut, from - 1), 0, to - from + 1),
      seeds: fruit > 0.5,
    };
    // The ring reads all it draws from its props, so it is kept only
    // while they hold.
    const draw = (q: typeof props): Element => {
      const [c, a, r1, r2, R, k] = q.at;
      const fl = q.b.flower;
      const n = Math.min(fl.florets, 1400);
      const dark: number[] = [];
      const lit: number[] = [];
      const seeds: number[] = [];
      for (let i = q.from; i <= q.to; i++) {
        const r = R * Math.sqrt(i / n) * 0.97;
        const t = i * GOLDEN;
        const p = add3(
          add3(c, scale3(a, R * 0.07 + R * 0.03 * (1 - libm.pow(r / R, 2)))),
          add3(scale3(r1, r * libm.cos(t)), scale3(r2, r * libm.sin(t))),
        );
        const page = pageOf({ look: q.look, k }, p);
        const list = q.seeds ? seeds : i > q.to - q.lit ? lit : dark;
        list.push(page[0], page[1]);
      }
      const dot = (R / Math.sqrt(n)) * 0.62;
      const marks = (
        xs: number[],
        fill: string,
        key: string,
        size = 1,
      ): Element => {
        const d: P.Subpath[] = [];
        const s = dot * k * size;
        for (let i = 0; i < xs.length; i += 2) {
          d.push(...lined(oval([xs[i]!, xs[i + 1]!], s, s, 6), true));
        }
        return path(d, { fill, stroke: null, key });
      };
      return group({ key: `ring${j}` }, [
        marks(dark, floretsOf(fl), "discFlorets"),
        marks(
          lit,
          mix(fl.pollenColor, fl.discColor, 0.25),
          "openFlorets",
          1.15,
        ),
        marks(seeds, q.b.seed.color, "seeds", 1.2),
      ]);
    };
    bands.push(
      ctx === undefined
        ? draw(props)
        : keptPart(`florets${j}`, props, ctx, draw),
    );
  }
  return group({ key: "florets" }, bands);
}

/** A flower's page frame: where it is, the way it points, and units a centimeter. */
function pageFrame(w: View, at: V3, axis: V3): { o: Vec; x: Vec; y: Vec } {
  const o = pageOf(w, at);
  const t = pageOf(w, add3(at, axis));
  let x: Vec = [t[0] - o[0], t[1] - o[1]];
  const n = Math.hypot(x[0], x[1]) || 1;
  x = [x[0] / n, x[1] / n];
  // The flower's up on the page: square to its axis, toward the sky.
  let y: Vec = [-x[1], x[0]];
  if (y[1] < 0) {
    y = [-y[0], -y[1]];
  }
  return { o, x, y };
}

const placed =
  (fr: { o: Vec; x: Vec; y: Vec }, s: number) =>
  (pts: readonly Vec[]): Vec[] =>
    pts.map(([u, v]) => [
      fr.o[0] + (fr.x[0] * u + fr.y[0] * v) * s,
      fr.o[1] + (fr.x[1] * u + fr.y[1] * v) * s,
    ]);

/** Where an axillary flower or fruit hangs: out from its node on its stalk, and the way it points. */
function onStalk(
  f: FlowerSlot,
  stalk: number,
  droop: number,
): { at: V3; axis: V3 } {
  const out = norm3([f.axis[0], f.axis[1], 0]);
  const dir = norm3(about(out, norm3(cross3([0, 0, 1], out)), droop));
  return { at: add3(f.at, scale3(norm3(f.axis), stalk)), axis: dir };
}

/**
 * A pea's flower, seen from the side: the standard (banner) raised at
 * the back, the two wings either side of the keel, which holds the
 * stamens and pistil, in a green calyx of five teeth.
 */
export function drawPeaFlower(
  w: View,
  f: FlowerSlot,
  b: PlantBuild,
  close = false,
): Drawn {
  const fl = b.flower;
  const L = fl.length * f.size;
  const { at, axis } = onStalk(f, fl.pedicel * f.size + L * 0.3, 15 * DEG);
  const fr = pageFrame(w, at, axis);
  const on = placed(fr, L * w.k);
  const open = f.open;
  const green = f.green;
  const tint = (c: string) => (green > 0 ? hueMix(c, "#8fae4a", green) : c);
  const stalk = [pageOf(w, f.at), pageOf(w, at)];
  // In local units of the flower's length: x forward, y up.
  const calyx = on(
    through(
      [
        [-0.02, 0.0],
        [0.12, 0.13],
        [0.34, 0.17],
        [0.4, 0.06],
        [0.34, -0.1],
        [0.12, -0.12],
      ],
      4,
      true,
    ),
  );
  const teeth = on([
    [0.3, 0.15],
    [0.46, 0.2],
    [0.36, 0.09],
    [0.48, 0.02],
    [0.36, -0.04],
    [0.46, -0.13],
    [0.32, -0.08],
  ]);
  const rise = lerp(0.35, 1, open);
  const standardL: Vec[] = [
    [0.28, 0.02],
    [0.3 - 0.12 * rise, 0.28 * rise + 0.12],
    [0.32 - 0.18 * rise, 0.62 * rise + 0.12],
    [0.48 - 0.06 * rise, 0.78 * rise + 0.12],
    [0.66, 0.6 * rise + 0.14],
    [0.62, 0.3 * rise + 0.1],
    [0.42, 0.06],
  ];
  const standard = on(through(standardL, 5, true));
  const wingL: Vec[] = [
    [0.36, 0.02],
    [0.52, 0.2],
    [0.82, 0.22],
    [0.98, 0.08],
    [0.86, -0.08],
    [0.56, -0.06],
  ];
  const wing = on(through(wingL, 5, true));
  const keel = on(
    through(
      [
        [0.38, -0.02],
        [0.6, -0.12],
        [0.86, -0.1],
        [1.0, 0.04],
        [0.9, 0.0],
        [0.62, -0.02],
      ],
      5,
      true,
    ),
  );
  const els: Element[] = [
    stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * 0.25 * w.k, {
      key: "pedicel",
    }),
    // A pale petal's shading reads only up close; whole, its edge does.
    ...petal(
      standard,
      tint(fl.color),
      "standard",
      !close
        ? []
        : [
            // In the fold where the standard turns back from its claw.
            on(
              through(
                [
                  [0.27, 0.03],
                  [0.28 - 0.1 * rise, 0.24 * rise + 0.12],
                  [0.36 - 0.06 * rise, 0.3 * rise + 0.12],
                  [0.5, 0.14],
                  [0.42, 0.05],
                ],
                3,
                true,
              ),
            ),
          ],
    ),
    ...petal(keel, tint(toned(fl.keelColor, -0.04)), "keel", []),
    ...petal(
      wing,
      tint(fl.wingColor),
      "wings",
      !close
        ? []
        : [
            // The wing's lower half, turned down round the keel.
            on(
              through(
                [
                  [0.4, -0.01],
                  [0.62, 0.04],
                  [0.9, 0.03],
                  [0.97, 0.06],
                  [0.86, -0.08],
                  [0.56, -0.06],
                ],
                3,
                true,
              ),
            ),
          ],
    ),
    filled(calyx, tonesOf(fl.sepalColor).base, { key: "calyx" }),
    filled(teeth, tonesOf(fl.sepalColor).base),
  ];
  if (close && isPale(fl.color)) {
    // The standard's veins, fanning from its claw, as a plate draws a
    // white petal's.
    const base: Vec = [0.3, 0.06];
    const top = standardL.slice(1, 5);
    const veins = top.flatMap((q, i) => {
      const r = top[i + 1];
      const ends =
        r === undefined
          ? [q]
          : [q, [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2] as Vec];
      return ends.map((e): Vec[] =>
        on([
          base,
          [base[0] + (e[0] - base[0]) * 0.45, base[1] + (e[1] - base[1]) * 0.5],
          [
            base[0] + (e[0] - base[0]) * 0.86,
            base[1] + (e[1] - base[1]) * 0.86,
          ],
        ]),
      );
    });
    els.splice(
      2,
      0,
      path(
        veins.flatMap((l) => lined(l)),
        {
          fill: null,
          stroke: edgeOf(fl.color, 0.35),
          width: 0,
          pen: PETAL_EDGE * 0.5,
          cap: "round",
        },
      ),
    );
  }
  return {
    els,
    pts: [...standard, ...wing, ...keel, ...calyx, ...stalk],
    near: nearOf(w, at),
  };
}

/** How wide a pale petal's edge is drawn, in the frame's units: a pen, as a plate's line is. */
const PETAL_EDGE = 0.02;

/** Whether a petal is pale enough to need the edge a plate gives a white one. */
function isPale(color: string): boolean {
  return luminance(color) > 0.75;
}

function luminance(color: string): number {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (m === null) {
    return 0;
  }
  const [r, g, b] = [m[1]!, m[2]!, m[3]!].map((h) => parseInt(h, 16) / 255);
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** A gray-green shade of a pale petal's color, `t` of the way. */
function edgeOf(color: string, t: number): string {
  return mix(color, "#5f6e55", t);
}

/**
 * A petal filled in its color; a pale one shaded where it turns from
 * the light (`shades`) and edged in a gray-green line, so a white petal
 * reads on a white page as on a dark one.
 */
function petal(
  outline: Vec[],
  color: string,
  key: string,
  shades: Vec[][],
): Element[] {
  if (!isPale(color)) {
    return [filled(outline, color, { key })];
  }
  return [
    group({ key }, [
      filled(outline, color),
      ...shades.map((s) => filled(s, edgeOf(color, 0.16))),
      path(lined(outline, true), {
        fill: null,
        stroke: edgeOf(color, 0.6),
        width: 0,
        pen: PETAL_EDGE,
        join: "round",
      }),
    ]),
  ];
}

/**
 * A pea's pod, hanging from its node: a flattened green legume, the
 * seeds swelling it in a row, a short beak at its tip, the calyx at its
 * stalk.
 */
export function drawPod(
  w: View,
  f: FlowerSlot,
  b: PlantBuild,
  droop = 60 * DEG,
): Drawn {
  const fr0 = b.fruit;
  const grown = smoothstep(clamp((f.fruit - 0.3) / 0.7));
  const L = fr0.length * lerp(0.35, 1, grown);
  const W = fr0.width * lerp(0.4, 1, grown);
  const { at, axis } = onStalk(f, b.flower.pedicel + 0.5, droop);
  const fr = pageFrame(w, at, axis);
  const on = placed(fr, w.k);
  const n = Math.max(2, Math.min(fr0.seeds, 10));
  const top: Vec[] = [];
  const bot: Vec[] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24;
    const x = s * L;
    const bend = -libm.sin(s * Math.PI) * L * 0.06;
    const swell =
      1 + 0.08 * grown * libm.cos(s * n * TAU) * libm.sin(s * Math.PI);
    const h =
      (W / 2) *
      libm.pow(libm.sin(Math.PI * clamp(s * 0.95 + 0.04)), 0.45) *
      swell;
    top.push([x, bend + h]);
    bot.push([x, bend - h]);
  }
  const outline = on([...top, [L * 1.05, -L * 0.01], ...bot.reverse()]);
  const tone = tonesOf(fr0.color);
  const seam = on(top.map(([x, y]) => [x, y - W * 0.12]));
  const calyx = on(oval([0, 0], W * 0.35, W * 0.42, 12));
  const stalk = [pageOf(w, f.at), pageOf(w, at)];
  return {
    els: [
      stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * 0.25 * w.k, {
        key: "pedicel",
      }),
      filled(outline, tone.base, { key: "pod" }),
      stroked(seam, tone.lit, W * w.k * 0.08, { opacity: 0.8 }),
      filled(calyx, tonesOf(b.flower.sepalColor).shade, { key: "calyx" }),
    ],
    pts: [...outline, ...calyx, ...stalk],
    near: nearOf(w, at),
  };
}

/**
 * A tulip's capsule, the ovary grown on at the stem's top after the
 * tepals fall: an erect, three-angled oblong, the stigma's lobes
 * withered at its top.
 */
export function drawCapsule(w: View, f: FlowerSlot, b: PlantBuild): Drawn {
  const fr0 = b.fruit;
  const grown = smoothstep(clamp((f.fruit - 0.35) / 0.65));
  const L = lerp(b.flower.ovary, fr0.length, grown);
  const W = lerp(b.flower.ovaryWidth, fr0.width, grown);
  const fr = pageFrame(w, f.at, f.axis);
  const on = placed(fr, w.k);
  // In the frame x runs up the capsule.
  const side = through(
    [
      [0, 0],
      [L * 0.08, W * 0.4],
      [L * 0.5, W * 0.52],
      [L * 0.92, W * 0.42],
      [L, W * 0.12],
      [L, -W * 0.12],
      [L * 0.92, -W * 0.42],
      [L * 0.5, -W * 0.52],
      [L * 0.08, -W * 0.4],
    ],
    5,
    true,
  );
  const outline = on(side);
  const tone = tonesOf(fr0.color);
  const ridge = on([
    [L * 0.05, W * 0.08],
    [L * 0.5, W * 0.12],
    [L * 0.96, W * 0.04],
  ]);
  const lit = on(
    through(
      [
        [L * 0.12, -W * 0.38],
        [L * 0.5, -W * 0.46],
        [L * 0.88, -W * 0.36],
        [L * 0.5, -W * 0.2],
      ],
      4,
      true,
    ),
  );
  const stigma = on(oval([L * 1.02, 0], W * 0.12, W * 0.3, 10));
  return {
    els: [
      filled(outline, tone.base, {
        key: fr0.type === "berry" ? "berry" : "capsule",
      }),
      filled(lit, tone.lit, { opacity: 0.7 }),
      stroked(ridge, tone.shade, W * w.k * 0.06),
      filled(stigma, toned(b.flower.stigmaColor, -0.25), { key: "stigma" }),
    ],
    pts: [...outline, ...stigma],
    near: nearOf(w, f.at),
  };
}

/** The cane a climber is grown up, pushed into the soil beside it. */
export function drawSupport(w: View, b: PlantBuild, roots: boolean): Drawn {
  const k = w.k;
  const x = b.leaf.length * 0.25;
  // Into the soil where the soil is cut away; else from the ground.
  const bottom = pageOf(w, [x, 3, roots ? -b.size * 0.08 : 0]);
  const top = pageOf(w, [x, 3, b.size * 1.02]);
  const line = [bottom, top];
  return {
    els: [
      stroked(line, "#b08a58", Math.max(b.stem.width * 1.2, 0.7) * k, {
        key: "cane",
      }),
    ],
    pts: line,
    near: -3,
  };
}

/**
 * The seed leaves, cotyledons, of a seedling that raises them above the
 * ground (epigeal): a pair at the top of its first stem while it is
 * young, falling away as its true leaves grow.
 */
export function drawCotyledons(w: View, b: PlantBuild, lay: HerbLayout): Drawn {
  const g = lay.cotyledons;
  if (g <= 0 || b.seed.germination !== "epigeal" || lay.stem.length < 2) {
    return { els: [], pts: [], near: 0 };
  }
  // On the stem at the hypocotyl's height, its top until the stem grows past.
  const hyp = b.seed.length * 9;
  const s = clamp(hyp / Math.max(lay.standing, 1e-6));
  const n = lay.stem.length - 1;
  const i = Math.round(s * n);
  const node = lay.stem[i]!;
  const L = b.seed.length * 2.8 * g;
  const blade: Blade = {
    length: L,
    width: L * 0.42,
    widest: 0.5,
    base: "cuneate",
    apex: "obtuse",
    margin: "entire",
    teeth: 0,
    lobes: 0,
    sinus: 0,
    ears: 0,
  };
  const els: Element[] = [];
  const pts: Vec[] = [];
  for (const side of [1, -1]) {
    const dir = norm3([side * 0.94, 0.1, 0.34]);
    const f = bladeFrame(node, dir, 0);
    const d = drawBlade(
      w,
      f,
      b.leaf,
      blade,
      18 * DEG,
      0.1,
      `cotyledon${side > 0 ? "a" : "b"}`,
      toned(b.leaf.color, 0.08),
      false,
    );
    els.push(...d.els);
    pts.push(...d.pts);
  }
  return { els: [group({ key: "cotyledons" }, els)], pts, near: 0 };
}

/**
 * The seed in the soil while it shows: swelling, its root (the radicle)
 * breaking out and down, and its shoot climbing to the surface. A seed
 * whose cotyledons stay below (hypogeal) stays there as the plant grows.
 */
export function drawSeedling(w: View, b: PlantBuild, lay: HerbLayout): Drawn {
  const sd = b.seed;
  const k = w.k;
  const depth = Math.max(sd.length * 2.5, 2);
  const c: Vec = [0, -depth * k];
  const swell = 1 + 0.15 * clamp(lay.radicle);
  const rx = (sd.length / 2) * k * swell;
  const ry = (sd.width / 2) * k * swell;
  const els: Element[] = [];
  const pts: Vec[] = [];
  if (lay.radicle > 0) {
    const len = sd.length * 3.5 * lay.radicle * k;
    const line = through(
      [
        [c[0] + rx * 0.6, c[1] - ry * 0.3],
        [c[0] + rx * 0.9, c[1] - ry - len * 0.4],
        [c[0] + rx * 0.7, c[1] - ry - len],
      ],
      6,
    );
    els.push(
      stroked(line, b.root.color, sd.width * 0.28 * k, { key: "radicle" }),
    );
    pts.push(...line);
  }
  if (lay.standing > 0) {
    const shoot = through(
      [
        [c[0] + rx * 0.5, c[1] + ry * 0.4],
        [c[0] + rx * 0.4, c[1] * 0.4],
        [0, 0],
      ],
      6,
    );
    els.push(
      stroked(shoot, tonesOf(b.stem.color).lit, sd.width * 0.22 * k, {
        key: "shoot",
      }),
    );
  }
  const coat = oval(c, rx, ry, 20, -0.3);
  const tone = tonesOf(sd.color);
  els.push(filled(coat, tone.base, { key: "seed" }));
  els.push(
    filled(
      oval(
        [c[0] - rx * 0.25, c[1] + ry * 0.25],
        rx * 0.35,
        ry * 0.25,
        10,
        -0.3,
      ),
      tone.lit,
      { opacity: 0.6 },
    ),
  );
  pts.push(...coat);
  return { els: [group({ key: "seedling" }, els)], pts, near: 0 };
}
