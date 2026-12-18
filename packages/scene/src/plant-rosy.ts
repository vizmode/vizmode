/**
 * An open flower of the rose family (plant.ts): five broad petals apart
 * round a ring of many stamens, its sepals between and behind them, and
 * at its middle either the dome of pistils a strawberry's fruit grows
 * from, or the few styles of an apple's, whose ovary lies below, sunk
 * in the flower's cup.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type * as P from "./path.ts";
import type { View } from "./plant-geom.ts";
import {
  DEG,
  hueMix,
  lined,
  litness,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
} from "./plant-geom.ts";
import type { Drawn } from "./plant-organs.ts";
import { filled, refOf, stroked } from "./plant-organs.ts";
import type { PlantBuild } from "./plant-types.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

const along = (o: V3, d: V3, r: number): V3 => add3(o, scale3(d, r));

/** A petal's half width over its length from its claw: broadest two thirds out, blunt at its end. */
const PETAL: readonly (readonly [number, number])[] = [
  [0.02, 0.1],
  [0.2, 0.3],
  [0.45, 0.46],
  [0.7, 0.5],
  [0.9, 0.36],
  [1, 0.1],
];

/**
 * The flower at `o`, its axis `a`, open from 0 (a bud) to 1, at `k` of
 * its size, `green` while a bud. `fine` draws every pistil.
 */
export function drawRosy(
  w: View,
  o: V3,
  a: V3,
  b: PlantBuild,
  open: number,
  k: number,
  green = 0,
  fine = false,
): Drawn {
  const fl = b.flower;
  const axis = norm3(a);
  const r1 = refOf(axis);
  const r2 = norm3(cross3(axis, r1));
  const at = (psi: number, tilt: number): V3 =>
    add3(
      scale3(axis, libm.cos(tilt)),
      scale3(
        add3(scale3(r1, libm.cos(psi)), scale3(r2, libm.sin(psi))),
        libm.sin(tilt),
      ),
    );
  const pts: Vec[] = [];
  const blade = (
    psi: number,
    from: number,
    to: number,
    L: number,
    W: number,
    sharp: boolean,
  ): Vec[] => {
    const base = along(o, at(psi, 90 * DEG), L * 0.07);
    const side = norm3(cross3(at(psi, 90 * DEG), axis));
    const mid = (s: number): V3 =>
      along(
        along(base, at(psi, from), L * s * (1 - s * 0.5)),
        at(psi, to),
        L * s * s * 0.5,
      );
    const line: V3[] = [];
    const out = PETAL.map(
      ([s, h]) => [s, sharp ? h * (1 - s * 0.8) : h] as const,
    );
    for (const [s, h] of out) {
      line.push(along(mid(s), side, h * W));
    }
    for (const [s, h] of [...out].reverse()) {
      line.push(along(mid(s), side, -h * W));
    }
    return through(
      line.map((p) => pageOf(w, p)),
      3,
      true,
    );
  };
  const tilt = lerp(3, fl.spread > 0 ? fl.spread : 78, smoothstep(open));
  const n = Math.max(3, fl.parts);
  const petals: { near: number; el: Element }[] = [];
  const faces = dot3(axis, w.look.v) > 0;
  for (let i = 0; i < n; i++) {
    const psi = (i / n) * TAU + 0.3;
    const line = blade(
      psi,
      tilt * DEG,
      (tilt - lerp(34, 8, open)) * DEG,
      fl.length * k,
      fl.width * k,
      false,
    );
    const out = at(psi, tilt * DEG);
    const nm = norm3(cross3(norm3(cross3(out, axis)), out));
    const seesInside = dot3(nm, w.look.v) >= 0;
    const face = seesInside ? fl.inner : fl.color;
    const lit = litness(seesInside ? nm : scale3(nm, -1));
    // Its own color, however pale: the edge tells it from the page.
    const base = green > 0 ? hueMix(face, "#8fae5a", green) : face;
    const fill = toned(base, lit > 0.35 ? 0 : lit < 0 ? -0.035 : -0.012);
    petals.push({
      near: nearOf(w, along(o, out, fl.length * 0.6 * k)),
      el: group({ key: `petal${i}` }, [
        filled(line, fill, { key: "petal" }),
        // Its edge, so petals as pale as the page stand apart.
        path(lined(line, true), {
          fill: null,
          stroke: toned(base, -0.16),
          width: Math.max(0.006, fl.length * k * w.k * 0.012),
          join: "round",
        }),
        stroked(
          [0.12, 0.45, 0.8].map((s) =>
            pageOf(
              w,
              along(
                along(o, at(psi, 90 * DEG), fl.length * k * 0.07),
                out,
                fl.length * k * s,
              ),
            ),
          ),
          toned(base, -0.05),
          fl.length * k * w.k * 0.014,
        ),
      ]),
    });
    pts.push(...line);
  }
  const sepals: Element[] = [];
  const green0 = tonesOf(fl.sepalColor);
  for (let i = 0; i < fl.sepals; i++) {
    const psi = ((i + 0.5) / fl.sepals) * TAU + 0.3;
    const st = lerp(6, tilt + 8, open) * DEG;
    const line = blade(
      psi,
      st,
      st,
      fl.length * k * lerp(0.95, 0.72, open),
      fl.length * k * 0.5,
      true,
    );
    sepals.push(filled(line, i % 2 === 0 ? green0.base : green0.shade));
    pts.push(...line);
  }
  petals.sort((p, q) => p.near - q.near);
  const corolla = petals.map((p) => p.el);
  const calyx = group({ key: "calyx" }, sepals);
  if (open < 0.25 || !faces) {
    return {
      els: open < 0.25 ? [...corolla, calyx] : [calyx, ...corolla],
      pts,
      near: nearOf(w, o),
    };
  }
  // The stamens in a ring round the middle, the far ones behind it.
  const domed = b.fruit.type === "accessory";
  const ring = (domed ? fl.ovaryWidth * 0.52 : fl.length * 0.1) * k;
  const behind: Element[] = [];
  const before: Element[] = [];
  const thread = fl.anther * k * w.k * 0.14;
  for (let i = 0; i < fl.stamens; i++) {
    const psi = (i / fl.stamens) * TAU;
    const lean = (domed ? 34 : lerp(22, 46, (i * 0.618) % 1)) * DEG;
    const foot = along(o, at(psi, 90 * DEG), ring);
    const d = at(psi, lean * clamp(open * 1.2));
    const tip = along(foot, d, fl.filament * k);
    const [p0, p1] = [pageOf(w, foot), pageOf(w, tip)];
    const el = group({}, [
      stroked([p0, p1], toned("#efe9c8", -0.06), thread, { key: "filament" }),
      filled(
        oval(
          p1,
          fl.anther * k * w.k * 0.34,
          fl.anther * k * w.k * 0.5,
          9,
          libm.atan2(p1[1] - p0[1], p1[0] - p0[0]) - 90 * DEG,
        ),
        tonesOf(fl.antherColor).base,
        { key: "anther" },
      ),
    ]);
    (dot3(at(psi, 90 * DEG), w.look.v) < 0 ? behind : before).push(el);
  }
  const middle: Element[] = [];
  if (domed) {
    const c = pageOf(w, along(o, axis, fl.ovary * 0.45 * k));
    const rx = (fl.ovaryWidth / 2) * k * w.k;
    const ry = rx * lerp(0.86, 1, Math.abs(dot3(axis, w.look.v)));
    const t = tonesOf(fl.pistilColor);
    const dots: P.Subpath[] = [];
    const many = fine ? 90 : 18;
    for (let i = 0; i < many; i++) {
      const r = Math.sqrt((i + 0.5) / many) * 0.94;
      const s = rx * (fine ? 0.058 : 0.12);
      const psi = i * 137.508 * DEG;
      dots.push(
        ...lined(
          oval(
            [c[0] + rx * r * libm.cos(psi), c[1] + ry * r * libm.sin(psi)],
            s,
            s,
            6,
          ),
          true,
        ),
      );
    }
    middle.push(
      filled(oval(c, rx, ry, 22), t.base, { key: "dome" }),
      path(dots, { key: "pistils", fill: fl.stigmaColor, stroke: null }),
    );
  } else {
    const foot = pageOf(w, o);
    for (let i = 0; i < 5; i++) {
      const tip = pageOf(
        w,
        along(o, at((i / 5) * TAU + 0.5, 9 * DEG), fl.style * k),
      );
      middle.push(
        stroked([foot, tip], fl.pistilColor, thread * 1.5),
        filled(
          oval(tip, thread * 1.5, thread * 1.3, 8),
          tonesOf(fl.stigmaColor).base,
        ),
      );
    }
  }
  return {
    els: [
      calyx,
      ...corolla,
      group({ key: "stamens" }, behind),
      group({ key: domed ? "receptacle" : "style" }, middle),
      group({ key: "stamensNear" }, before),
    ],
    pts,
    near: nearOf(w, o),
  };
}
