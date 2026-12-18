/**
 * A nightshade's flowers and fruit (plant.ts): a wheel-shaped (rotate)
 * corolla of petals joined at their base, its anthers standing in a
 * cone round the style, and the round berry its ovary grows into, its
 * calyx still at its stalk; alone at the stem's top, or several on one
 * stalk, a truss. A tomato's berry ripens red, the truss's lowest
 * first; a potato's stays small and green.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hashed,
  hueMix,
  litness,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
} from "./plant-geom.ts";
import type { FlowerSlot } from "./plant-herb.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, refOf, shadeOf, stroked } from "./plant-organs.ts";
import type { Flower, PlantBuild } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

/** How far a wheel's petal reaches from its middle at `u` across it, -1 to 1, over its length. */
function reach(fl: Flower, u: number): number {
  const notch = lerp(0.34, 0.95, fl.fused);
  // A petal free almost to its base is a point; one joined most of the
  // way, a blunt corner of the wheel.
  const t = 1 - Math.abs(u);
  return lerp(notch, 1, libm.pow(t, lerp(1.2, 0.75, fl.fused)));
}

/**
 * A wheel-shaped flower at `o`, its axis `a`, open from 0 (a bud, its
 * petals shut into a point) to 1, at `k` of its grown size.
 */
export function drawRotate(
  w: View,
  o: V3,
  a: V3,
  fl: Flower,
  open: number,
  k: number,
  green = 0,
): Drawn {
  const axis = norm3(a);
  const r1 = refOf(axis);
  const r2 = norm3(cross3(axis, r1));
  const radial = (psi: number): V3 =>
    add3(scale3(r1, libm.cos(psi)), scale3(r2, libm.sin(psi)));
  const n = Math.max(3, fl.parts);
  const L = fl.length * k;
  const flat = fl.spread > 0 ? fl.spread : 84;
  // A point of the wheel: `r` out from its middle along its lifted face.
  const lift = (90 - lerp(6, flat, smoothstep(open))) * DEG;
  const at = (psi: number, r: number): V3 =>
    add3(
      o,
      add3(
        scale3(radial(psi), r * libm.cos(lift)),
        scale3(axis, r * libm.sin(lift)),
      ),
    );
  const tint = (c: string) => (green > 0 ? hueMix(c, "#8fa84a", green) : c);
  const pts: Vec[] = [];
  const petals: { near: number; el: Element }[] = [];
  for (let i = 0; i < n; i++) {
    const psi = (i / n) * TAU + 0.3;
    const half = Math.PI / n;
    const edge: V3[] = [];
    for (let j = -5; j <= 5; j++) {
      const u = j / 5;
      edge.push(at(psi + u * half, L * reach(fl, u)));
    }
    const line = [o, ...edge].map((p) => pageOf(w, p));
    const side = norm3(cross3(radial(psi), axis));
    const out = norm3(add3(at(psi, 1), scale3(o, -1)));
    const nm = norm3(cross3(side, out));
    const seen = dot3(nm, w.look.v) >= 0 ? nm : scale3(nm, -1);
    const inside = dot3(axis, seen) >= 0;
    const fill = shadeOf(
      tint(inside ? fl.color : fl.inner),
      Math.max(0, litness(seen)),
    );
    const mid = [pageOf(w, at(psi, L * 0.18)), pageOf(w, at(psi, L * 0.9))];
    petals.push({
      near: nearOf(w, at(psi, L * 0.6)),
      el: group({}, [
        filled(line, fill, { key: "petal" }),
        stroked(mid, toned(fill, -0.05), L * w.k * 0.035, { opacity: 0.7 }),
      ]),
    });
    pts.push(...line);
  }
  petals.sort((p, q) => p.near - q.near);
  const corolla = (): Element =>
    group(
      { key: "corolla" },
      petals.map((p) => p.el),
    );
  if (fl.blotch !== "" && open > 0.2) {
    // The paler star at its middle.
    const star: Vec[] = [];
    for (let i = 0; i < n * 2; i++) {
      const psi = (i / (n * 2)) * TAU + 0.3;
      star.push(pageOf(w, at(psi, L * (i % 2 === 0 ? 0.42 : 0.2))));
    }
    petals.push({
      near: Infinity,
      el: filled(star, fl.blotch, { key: "throat" }),
    });
  }
  // Its sepals, green, behind the wheel and as long as a bud.
  const sepals: Element[] = [];
  const sl = L * 0.62;
  for (let i = 0; i < fl.sepals; i++) {
    const psi = ((i + 0.5) / fl.sepals) * TAU + 0.3;
    const up = lerp(66, 12, open) * DEG;
    const dir = add3(
      scale3(radial(psi), libm.cos(up)),
      scale3(axis, libm.sin(up)),
    );
    const side = scale3(norm3(cross3(dir, axis)), sl * 0.16);
    const base = add3(o, scale3(axis, -L * 0.06));
    const mid = add3(base, scale3(dir, sl * 0.45));
    const line = [base, add3(mid, side), add3(base, scale3(dir, sl))]
      .concat([add3(mid, scale3(side, -1))])
      .map((p) => pageOf(w, p));
    sepals.push(filled(line, tonesOf(fl.sepalColor).base));
    pts.push(...line);
  }
  // The cone of anthers, the style's tip out at its point.
  const cone: Element[] = [];
  const ch = fl.anther * k * lerp(0.6, 1, open);
  const cr = Math.max(fl.anther * 0.3, 0.1) * k;
  if (open > 0.15) {
    const c0 = pageOf(w, add3(o, scale3(axis, L * 0.02)));
    const c1 = pageOf(w, add3(o, scale3(axis, ch)));
    const d: Vec = [c1[0] - c0[0], c1[1] - c0[1]];
    const len = Math.hypot(d[0], d[1]);
    const r = cr * w.k;
    // Seen end on, a cone is a round: never drawn thinner than that.
    const [ux, uy] = len > 1e-6 ? [d[0] / len, d[1] / len] : [0, 1];
    const p = (x: number, y: number): Vec => [
      c0[0] + ux * y - uy * x,
      c0[1] + uy * y + ux * x,
    ];
    const tall = Math.max(len, r * 0.6);
    const t = tonesOf(fl.antherColor);
    cone.push(
      filled(
        through(
          [
            p(-r, 0),
            p(-r * 0.85, tall * 0.55),
            p(-r * 0.3, tall),
            p(r * 0.3, tall),
            p(r * 0.85, tall * 0.55),
            p(r, 0),
            p(0, -r * 0.6),
          ],
          3,
          true,
        ),
        t.base,
        { key: "anthers" },
      ),
      stroked([p(-r * 0.35, 0), p(-r * 0.12, tall * 0.92)], t.shade, r * 0.14),
      stroked([p(r * 0.35, 0), p(r * 0.12, tall * 0.92)], t.shade, r * 0.14),
      filled(
        oval(p(0, tall + r * 0.2), r * 0.24, r * 0.24, 8),
        fl.stigmaColor,
        {
          key: "stigma",
        },
      ),
    );
    pts.push(p(-r, 0), p(r, 0), p(0, tall + r * 0.5));
  }
  const facing = dot3(axis, w.look.v) > -0.05;
  const calyx = group({ key: "calyx" }, sepals);
  return {
    els: facing ? [calyx, corolla(), ...cone] : [...cone, corolla(), calyx],
    pts,
    near: nearOf(w, o),
  };
}

/** A berry's color at `t` of its way: green while it grows, then through orange to ripe. */
export function ripeness(b: PlantBuild, t: number): string {
  return hueMix(
    b.fruit.unripe,
    b.fruit.color,
    smoothstep(clamp((t - 0.62) / 0.34)),
  );
}

/**
 * A round berry on the page, hanging from `top` the way `hang` points
 * (radians), `grown` of its size, its calyx's lobes spread on it at its
 * stalk; `k` units a centimeter.
 */
export function drawRoundBerry(
  b: PlantBuild,
  top: Vec,
  hang: number,
  grown: number,
  k: number,
): Drawn {
  const fr = b.fruit;
  const size = lerp(0.16, 1, smoothstep(clamp(grown / 0.7)));
  const R = (fr.width / 2) * size * k;
  const H = (fr.length / 2) * size * k;
  const [cx, sx] = [libm.cos(hang), libm.sin(hang)];
  const p = (x: number, y: number): Vec => [
    top[0] + cx * y - sx * x,
    top[1] + sx * y + cx * x,
  ];
  const t = tonesOf(ripeness(b, grown));
  // A little squat, its shoulders round the dent its stalk stands in.
  const round = (a: number, r = 1): Vec => {
    const s = libm.sin(a);
    const c = libm.cos(a);
    // The dent at its stalk, a fifth of a radian or so across.
    const dent = c > 0 ? 0.12 * libm.pow(c, 14) : 0;
    return p(R * r * s, H * (1 - c * r * (1 - dent)));
  };
  const outline = Array.from({ length: 30 }, (_, i) => round((i / 30) * TAU));
  const c = p(0, H);
  const shine = oval([c[0] - R * 0.36, c[1] + R * 0.34], R * 0.2, R * 0.14, 10);
  const lobes = Array.from({ length: 5 }, (_, i): Vec[] => {
    const a = (i - 2) * 38 * DEG;
    const s = libm.sin(a);
    const l = R * lerp(0.72, 0.5, Math.abs(i - 2) / 2);
    return [
      p(s * R * 0.1 - R * 0.1, H * 0.08),
      p(s * l, H * 0.1 + libm.cos(a) * l * 0.42),
      p(s * R * 0.1 + R * 0.1, H * 0.08),
    ];
  });
  return {
    els: [
      filled(outline, t.base, { key: "berry" }),
      filled(
        [
          ...Array.from({ length: 12 }, (_, i) =>
            round((100 + (i / 11) * 150) * DEG * -1 + TAU),
          ),
          ...Array.from({ length: 12 }, (_, i): Vec => {
            const u = (11 - i) / 11;
            return round(
              TAU - (100 + u * 150) * DEG,
              1 - 0.24 * libm.sin(Math.PI * u),
            );
          }),
        ],
        t.shade,
        { opacity: 0.6 },
      ),
      filled(shine, t.lit, { opacity: 0.9 }),
      group(
        { key: "calyx" },
        lobes.map((l) => filled(l, tonesOf(b.flower.sepalColor).base)),
      ),
    ],
    pts: outline,
    near: 0,
  };
}

/**
 * A truss from a node of the stem: its stalk, and its flowers along it
 * on stalks of their own, left and right by turns, the nearest the stem
 * first to open, to set and to ripen; it sags as they fill.
 */
export function drawTruss(w: View, f: FlowerSlot, b: PlantBuild): Drawn {
  const fl = b.flower;
  const m = Math.max(1, fl.truss);
  const out = norm3([f.axis[0], f.axis[1], 0]);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const each = Math.max(fl.length * 1.5, b.fruit.width * 0.74);
  const reachOut = each * (m * 0.5 + 0.8) * f.size;
  // The stalk, out and up in flower, bowed down by the fruit's weight.
  const sag = lerp(0.1, 1, smoothstep(clamp(f.fruit * 1.6)));
  const line: V3[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const x = reachOut * t * lerp(1, 0.62, sag);
    const z = reachOut * (0.42 * t - sag * t * t * 1.15);
    line.push(add3(f.at, add3(scale3(out, x), [0, 0, z])));
  }
  const page = line.map((p) => pageOf(w, p));
  const stem = tonesOf(b.stem.color);
  const parts: Element[] = [];
  for (let j = 0; j < m; j++) {
    const t = (j + 1) / m;
    const at = line[Math.round(t * 12)]!;
    const late = j / m;
    const side = j % 2 === 0 ? 1 : -1;
    const across = norm3(cross3(out, [0, 0, 1]));
    const own = clamp(f.fruit * 1.35 - late * 0.35);
    const stalk = each * 0.42;
    // Either side of the truss, as a plate shows them.
    const aside = own > 0.12 ? b.fruit.width * 0.4 : 0;
    if (own > 0.12) {
      // The berry hangs from its stalk, to one side of the truss.
      const tip = add3(
        at,
        add3(scale3(across, side * stalk * 0.9), [0, 0, -stalk * 0.35]),
      );
      const p = pageOf(w, at);
      const base = pageOf(w, tip);
      const d = drawRoundBerry(
        b,
        [base[0] + side * aside * w.k, base[1]],
        -90 * DEG + side * 9 * DEG * hashed(j, 5),
        own,
        w.k,
      );
      parts.push(
        group({}, [
          stroked(
            [p, [base[0] + side * aside * w.k, base[1]]],
            stem.base,
            b.stem.width * w.k * 0.24,
            { key: "pedicel" },
          ),
          group({ key: `fruit${f.index}-${j}` }, d.els),
        ]),
      );
      pts.push(...d.pts);
      continue;
    }
    const open = clamp(f.open * 1.6 - late * 0.6);
    const tip = add3(
      at,
      add3(scale3(across, side * stalk * 0.8), [0, 0, stalk * 0.15]),
    );
    // A tomato's flowers nod, their faces out and a little down.
    const axis = norm3(
      add3(
        add3(scale3(out, 0.4), scale3(across, side * 0.35)),
        [0, -0.75, -0.2],
      ),
    );
    const d = drawRotate(
      w,
      tip,
      axis,
      fl,
      open,
      f.size * lerp(0.75, 1, open),
      clamp(1 - open * 1.4),
    );
    const faded = own > 0 ? { opacity: 1 - own / 0.12 } : {};
    parts.push(
      group({}, [
        stroked(
          [pageOf(w, at), pageOf(w, tip)],
          stem.base,
          b.stem.width * w.k * 0.2,
          { key: "pedicel" },
        ),
        group({ ...faded }, d.els),
      ]),
    );
    pts.push(...d.pts);
  }
  els.push(
    stroked(page, stem.base, b.stem.width * w.k * 0.36, { key: "peduncle" }),
    ...parts,
  );
  pts.push(...page);
  return { els, pts, near: nearOf(w, f.at) };
}
