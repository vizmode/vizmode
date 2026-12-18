/**
 * A scapose herb (plant.ts, `form` "scapose"): no stem stands above the
 * ground. Its leaves rise from a crown at the soil, and its flowers on
 * leafless stalks (scapes) from among them. Two kinds are drawn.
 *
 * A `ligulate` head's plant, a dandelion's: rosette leaves, a taproot,
 * and on each hollow scape one head, which is many flowers, every one a
 * strap. It opens by day, closes to ripen, and opens again as a ball of
 * fruits, each held up by a parachute of hairs (its pappus) on a stalk
 * (its beak). `scatter` sends them away on the wind.
 *
 * A strawberry's: leaves of three leaflets, flowers in a cyme, the
 * first the largest and the first to ripen, and runners: stems that
 * creep out over the ground and root a new plant at their second node.
 * `runner` counts that out.
 */

import { tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp, smoothstep } from "./kit.ts";
import type * as P from "./path.ts";
import { drawCotyledons, drawSeedling } from "./plant-flowers.ts";
import { drawAccessory } from "./plant-fruit.ts";
import type { View } from "./plant-geom.ts";
import {
  about,
  DEG,
  evenly,
  facing,
  hashed,
  HEIGHT,
  levelFrame,
  lined,
  lookAt,
  nearOf,
  oval,
  pageOf,
  TAU,
  through,
  viewOf,
} from "./plant-geom.ts";
import { layoutHerb } from "./plant-herb.ts";
import type { Drawn } from "./plant-organs.ts";
import {
  bladeFrame,
  drawBlade,
  drawRoots,
  filled,
  leafletBlade,
  refOf,
  SOIL,
  stroked,
} from "./plant-organs.ts";
import { drawRosy } from "./plant-rosy.ts";
import type { PlantBuild, PlantState } from "./plant-types.ts";
import type { Way } from "./plant-water.ts";
import type { V3 } from "./tube.ts";
import { add3, cross3, dot3, norm3, scale3 } from "./tube.ts";
import * as libm from "./libm.ts";

interface Whole {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
  /** The way water takes up it, where it has leaves to take it to. */
  readonly way?: Way;
}

/** The largest measure of a close view, in units. */
const SIZE = 4;

/** The golden angle, at which leaves and florets are set. */
const SPIRAL = 137.508 * DEG;

/** Whether its flowers are heads of straps, a dandelion's kind. */
export const ligulate = (b: PlantBuild): boolean =>
  b.flower.type === "ligulate";

const along = (o: V3, d: V3, r: number): V3 => add3(o, scale3(d, r));

/** A direction part way from one to another. */
const toward = (a: V3, b: V3, t: number): V3 =>
  norm3(add3(scale3(a, 1 - t), scale3(b, t)));

/** A ring of directions round an axis. */
function frameOf(a: V3): (psi: number, tilt: number) => V3 {
  const r1 = refOf(a);
  const r2 = norm3(cross3(a, r1));
  return (psi, tilt) =>
    add3(
      scale3(a, libm.cos(tilt)),
      scale3(
        add3(scale3(r1, libm.cos(psi)), scale3(r2, libm.sin(psi))),
        libm.sin(tilt),
      ),
    );
}

/** A closed outline turned counterclockwise, so shapes laid over one another in one path fill as one. */
function wound(pts: Vec[]): Vec[] {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i]!;
    const b = pts[(i + 1) % pts.length]!;
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s < 0 ? pts.reverse() : pts;
}

// ----- A head of straps, and the ball of fruits it becomes -----------------------------

/** Each fruit's place in the order they leave the ball in, of `many`. */
function departures(many: number): number[] {
  const order = Array.from({ length: many }, (_, i) => i).sort(
    (p, q) => hashed(p, 17) - hashed(q, 17),
  );
  const rank: number[] = [];
  for (const [n, i] of order.entries()) {
    rank[i] = n;
  }
  return rank;
}

/** When the fruit `u` of the way down that order leaves, in counts of `scatter`: a few by 1, half by 2, nearly all by 3, the last before 4. Evenly through each count, so they follow one another on the wind. */
function leaves(u: number): number {
  return u < 0.1
    ? lerp(0.15, 0.95, u / 0.1)
    : u < 0.5
      ? lerp(1.05, 1.95, (u - 0.1) / 0.4)
      : u < 0.92
        ? lerp(2.05, 2.95, (u - 0.5) / 0.42)
        : lerp(3.05, 3.6, (u - 0.92) / 0.08);
}

/** How many fruits are followed on the wind at once: few enough that each is seen apart from the rest. */
const ALOFT = 9;

/** The golden ratio's fraction: heights stepped by it keep those that leave one after another far apart. */
const GOLDEN = 0.618034;

/** One fruit with its parachute, as lines on the page. */
interface Parachute {
  readonly body: Vec[];
  readonly beak: Vec[];
  readonly hairs: Vec[][];
}

function parachute(
  w: View,
  o: V3,
  d: V3,
  b: PlantBuild,
  k: number,
  hairs: number,
  opened: number,
): Parachute {
  const fr = b.fruit;
  const L = fr.length * k;
  const side = norm3(cross3(d, w.look.v));
  const wide = (fr.width / 2) * k;
  const tip = along(o, d, L + fr.beak * k);
  const body = [
    o,
    add3(along(o, d, L * 0.6), scale3(side, wide)),
    along(o, d, L),
    add3(along(o, d, L * 0.6), scale3(side, -wide)),
  ].map((p) => pageOf(w, p));
  const at = frameOf(d);
  const top = pageOf(w, tip);
  const lines: Vec[][] = [];
  for (let j = 0; j < hairs; j++) {
    const a = at((j / hairs) * TAU + 0.4, lerp(6, 68, opened) * DEG);
    lines.push([top, pageOf(w, along(tip, a, fr.pappus * k))]);
  }
  return { body, beak: [pageOf(w, along(o, d, L * 0.9)), top], hairs: lines };
}

/**
 * A head at `o`, its axis `a`, at `t` of its life: 0 a bud, 1 in flower,
 * 2 closed to ripen, 3 the ball of fruits. `open` closes the flower at
 * night, `scatter` takes the fruits away, `reach` how far each is
 * followed, cm.
 */
function drawStraps(
  w: View,
  o: V3,
  a: V3,
  b: PlantBuild,
  t: number,
  open: number,
  scatter: number,
  reach: number,
  fine: boolean,
  size = 1,
): Drawn {
  const fl = b.flower;
  const axis = norm3(a);
  const at = frameOf(axis);
  const els: Element[] = [];
  const pts: Vec[] = [];
  const R = (fl.disc / 2) * size;
  const flowering =
    smoothstep(clamp(t)) * (1 - smoothstep(clamp(t - 1))) * open;
  const ball = smoothstep(clamp(t - 2));
  // The bracts of its cup: shut round a bud, spread under the flower,
  // shut again, and bent right back as the ball opens.
  const lean = (lerp(-3, 82, flowering) + 130 * ball) * DEG;
  // Under an open flower they lie shorter than its outer straps.
  const bractL =
    fl.bract * size * lerp(0.75, 1, clamp(t)) * lerp(1, 0.66, flowering);
  const far: P.Subpath[] = [];
  const near: P.Subpath[] = [];
  const seat = along(o, axis, R * 0.35);
  const bract = (psi: number, tilt: number, L: number, wide: number): void => {
    const rim = along(seat, at(psi, 90 * DEG), R * 0.62);
    const d = at(psi, tilt);
    const side = scale3(norm3(cross3(d, axis)), wide);
    const mid = along(rim, d, L * 0.4);
    const line = wound(
      [rim, add3(mid, side), along(rim, d, L), add3(mid, scale3(side, -1))].map(
        (p) => pageOf(w, p),
      ),
    );
    (nearOf(w, along(rim, d, L * 0.5)) >= nearOf(w, seat) ? near : far).push(
      ...lined(line, true),
    );
    pts.push(...line);
  };
  const n = Math.max(6, fl.bracts);
  for (let i = 0; i < n; i++) {
    bract((i / n) * TAU, lean, bractL, R * 0.3);
  }
  // An outer row, short and always curling back.
  for (let i = 0; i < n; i++) {
    bract(((i + 0.5) / n) * TAU, 128 * DEG, bractL * 0.42, R * 0.16);
  }
  const green = tonesOf(fl.bractColor);
  const cup = filled(
    through(
      [
        pageOf(w, along(o, axis, -R * 0.1)),
        pageOf(w, along(seat, at(0, 90 * DEG), R * 0.75)),
        pageOf(w, along(seat, axis, R * 0.35)),
        pageOf(w, along(seat, at(Math.PI, 90 * DEG), R * 0.75)),
      ],
      5,
      true,
    ),
    green.base,
  );
  const back = path(far, { fill: green.shade, stroke: null });
  const front = path(near, { fill: green.base, stroke: null });
  // Its flowers, all straps, in rings, the outer the longest.
  const straps: Element[] = [];
  const shown = t < 2.6 ? 1 - ball : 0;
  if (shown > 0.02 && t > 0.05) {
    const total = Math.min(fl.florets, fine ? 160 : 84);
    const rings = fine ? 7 : 5;
    // The flowers not yet open, close at the middle.
    straps.push(
      filled(
        oval(
          pageOf(w, along(seat, axis, R * 0.5 * flowering)),
          R * w.k * lerp(0.4, 0.75, flowering),
          R * w.k * lerp(0.4, 0.62, flowering),
          20,
        ),
        toned(mix(fl.color, "#b98a2e", smoothstep(clamp(t - 1.2))), -0.05),
      ),
    );
    for (let j = 0; j < rings; j++) {
      const f = j / (rings - 1);
      const count = Math.max(
        6,
        Math.round((total / rings) * lerp(1.25, 0.7, f)),
      );
      const tilt = lerp(4, lerp(84, 20, f), flowering) * DEG;
      const L = fl.length * size * lerp(1, 0.55, f) * lerp(0.6, 1, clamp(t));
      const subs: P.Subpath[] = [];
      for (let i = 0; i < count; i++) {
        const psi = (i / count) * TAU + j * 0.37 + hashed(i, j) * 0.12;
        const base = along(seat, at(psi, 90 * DEG), R * 0.5 * (1 - f * 0.8));
        const d = at(psi, tilt);
        const curl = at(psi, tilt + 14 * DEG * flowering);
        const side = scale3(
          norm3(cross3(d, axis)),
          (fl.width / 2) * size * lerp(0.6, 1, flowering),
        );
        const tip = along(along(base, d, L * 0.6), curl, L * 0.4);
        const mid = along(base, d, L * 0.55);
        const line = wound(
          [
            base,
            add3(mid, side),
            add3(tip, scale3(side, 0.9)),
            add3(tip, scale3(side, -0.9)),
            add3(mid, scale3(side, -1)),
          ].map((p) => pageOf(w, p)),
        );
        subs.push(...lined(line, true));
        pts.push(...line);
      }
      const spent = smoothstep(clamp((t - 1.2) / 0.8));
      const yellow = mix(fl.color, "#b98a2e", spent);
      straps.push(
        path(subs, {
          fill: toned(
            yellow,
            [-0.05, 0.01, -0.03, 0.025, -0.015, 0.03, -0.04][j]!,
          ),
          stroke: null,
        }),
      );
    }
  }
  const florets = group(
    { key: "strapFlorets", ...(shown < 1 ? { opacity: shown } : {}) },
    straps,
  );
  if (ball <= 0.02) {
    const inFront = flowering < 0.35;
    els.push(
      group({ key: "bracts" }, inFront ? [back, cup] : [back, cup, front]),
      ...(straps.length > 0 ? [florets] : []),
      ...(inFront ? [group({ key: "bractsNear" }, [front])] : []),
    );
    return { els, pts, near: nearOf(w, o) };
  }
  // The ball: a dome of pits, and on it the fruits still held.
  const dome = along(seat, axis, R * 0.3);
  const dr = R * 0.62;
  els.push(group({ key: "bracts" }, [back, cup, front]));
  if (straps.length > 0) {
    els.push(florets);
  }
  const held: { near: boolean; p: Parachute }[] = [];
  const flying: Element[] = [];
  const many = Math.min(b.fruit.seeds, fine ? 130 : 64);
  const rank = departures(many);
  // In the counts that most leave in, `ALOFT` are in view together.
  const flight = ALOFT / (0.46 * many);
  // The ball's reach: a fruit on the wind is clear of it at once.
  const clear =
    R + (b.fruit.length + b.fruit.beak + b.fruit.pappus * 0.6) * size;
  const hairs = fine ? 12 : 8;
  const fluff = tonesOf(b.seed.wingColor).base;
  const bodyColor = tonesOf(b.seed.color).base;
  const thin = fine ? 0.012 : 0.008;
  const lines = (list: readonly Parachute[], opacity = 1): Element[] => [
    path(
      list.flatMap((p) => lined(p.beak)),
      {
        fill: null,
        stroke: mix(fluff, b.seed.color, 0.35),
        width: thin,
        cap: "round",
        opacity,
      },
    ),
    path(
      list.flatMap((p) => p.hairs.flatMap((h) => lined(h))),
      {
        fill: null,
        stroke: fluff,
        width: thin,
        cap: "round",
        opacity: opacity * 0.9,
      },
    ),
  ];
  const bodies = (list: readonly Parachute[]): Element =>
    path(
      list.flatMap((p) => lined(wound(p.body), true)),
      { fill: bodyColor, stroke: null },
    );
  for (let i = 0; i < many; i++) {
    const u = (i + 0.5) / many;
    const tilt = libm.acos(1 - 1.82 * u) * lerp(0.12, 1, ball);
    const d = at(i * SPIRAL, tilt);
    const gone = scatter - leaves((rank[i]! + 0.5) / many);
    const from = along(dome, d, dr);
    if (gone <= 0) {
      held.push({
        near: dot3(d, w.look.v) >= 0,
        p: parachute(w, from, d, b, size, hairs, ball),
      });
      continue;
    }
    if (gone >= flight) {
      continue;
    }
    // Away on the wind, its fruit hanging under its parachute: the
    // longer gone, the farther, each in a lane of the air of its own.
    const f = gone / flight;
    const lane = rank[i]! * GOLDEN - Math.floor(rank[i]! * GOLDEN);
    const away = smoothstep(clamp(f / 0.1));
    const out =
      (clear * 1.12 - from[0] + o[0]) * away +
      reach * (f + 0.06 * (hashed(i, 9) - 0.5));
    const up =
      (clear * lerp(-1.2, 0.72, clamp(lane + 0.1 * (hashed(i, 5) - 0.5))) -
        (from[2] - o[2])) *
        away +
      reach * 0.1 * f;
    const p = parachute(
      w,
      add3(from, [out, (hashed(i, 6) - 0.5) * reach * 0.2 * f, up]),
      toward(
        d,
        norm3([lerp(-0.42, 0.02, hashed(i, 3)), 0, 1]),
        smoothstep(clamp(f / 0.12)),
      ),
      b,
      size,
      hairs,
      1,
    );
    const fade = 1 - smoothstep(clamp((f - 0.8) / 0.2));
    flying.push(group({ opacity: fade }, [bodies([p]), ...lines([p])]));
    pts.push(...p.body, ...p.hairs.map((h) => h[1]!));
  }
  const behind = held.filter((h) => !h.near).map((h) => h.p);
  const before = held.filter((h) => h.near).map((h) => h.p);
  const centre = pageOf(w, dome);
  if (behind.length > 0) {
    els.push(group({ key: "pappusFar" }, lines(behind, 0.6)));
  }
  els.push(
    filled(
      oval(centre, dr * w.k * 1.06, dr * w.k * 0.96, 20),
      tonesOf(mix(fl.bractColor, "#efe9cf", 0.72)).base,
      { key: "receptacle" },
    ),
  );
  const pits: P.Subpath[] = [];
  for (let i = 0; i < (fine ? 60 : 18); i++) {
    const u = (i + 0.5) / (fine ? 60 : 18);
    const d = at(i * SPIRAL, libm.acos(1 - 1.5 * u));
    if (dot3(d, w.look.v) > 0.1) {
      const r = dr * w.k * 0.06;
      pits.push(...lined(oval(pageOf(w, along(dome, d, dr)), r, r, 6), true));
    }
  }
  els.push(path(pits, { fill: toned(fl.bractColor, 0.05), stroke: null }));
  const all = held.map((h) => h.p);
  if (all.length > 0) {
    els.push(group({ key: "achenes" }, [bodies(all)]));
    els.push(group({ key: "pappus" }, lines(before.length > 0 ? before : all)));
    for (const p of all) {
      pts.push(...p.hairs.map((h) => h[1]!));
    }
  }
  if (flying.length > 0) {
    els.push(group({ key: "flying" }, flying));
  }
  return { els, pts, near: nearOf(w, o) };
}

// ----- Leaves ---------------------------------------------------------------------------

/** One leaf from the crown: its share grown, its place in the spiral, its lean. */
interface Basal {
  readonly i: number;
  readonly at: V3;
  readonly azimuth: number;
  readonly rise: number;
  readonly size: number;
}

/** The leaves from a crown at `at`, `n` of them, at a share of their growth, the outer the oldest. */
function rosette(
  b: PlantBuild,
  at: V3,
  n: number,
  growth: number,
  size: number,
  wilt: number,
  turn = 0.5,
): Basal[] {
  const out: Basal[] = [];
  for (let i = 0; i < n; i++) {
    const f = n <= 1 ? 0 : i / (n - 1);
    const grown = smoothstep(clamp((growth - f * 0.66) / 0.34));
    if (grown <= 0) {
      continue;
    }
    const [low, high] = b.leaf.kind === "compound" ? [34, 80] : [10, 58];
    out.push({
      i,
      at,
      azimuth: turn + i * SPIRAL,
      rise: lerp(lerp(low, high, f), 4, wilt * 0.85) * DEG,
      size:
        size *
        grown *
        lerp(0.4, 1, smoothstep(clamp(growth * 1.25))) *
        lerp(1, 0.62, f * f) *
        (1 - 0.14 * hashed(i, 2)),
    });
  }
  return out;
}

/** A leaf from the crown: a blade lying out, or three leaflets at the top of a long stalk. */
function drawBasal(
  w: View,
  b: PlantBuild,
  s: Basal,
  st: PlantState,
  color: string,
): Drawn {
  const leaf = b.leaf;
  const level = norm3([
    libm.cos(s.rise) * libm.cos(s.azimuth) + st.bend * 0.1,
    libm.cos(s.rise) * libm.sin(s.azimuth),
    libm.sin(s.rise),
  ]);
  // Those that come toward the viewer are laid to the sides, so none
  // covers the soil below it.
  const dir = norm3([level[0], level[1] * (level[1] < 0 ? 0.3 : 1), level[2]]);
  const key = `leaf${s.i}`;
  if (leaf.kind !== "compound") {
    const blade = {
      ...leaf,
      length: leaf.length * s.size,
      width: leaf.width * s.size,
    };
    const f = facing(bladeFrame(s.at, dir, 0), w.look.v, 0.55);
    const d = drawBlade(
      w,
      f,
      leaf,
      blade,
      (34 + st.wilt * 40) * DEG,
      0.14,
      "blade",
      leaf.color,
      true,
      0,
    );
    return { ...d, els: [group({ key }, d.els)] };
  }
  const stalk = leaf.petiole * s.size;
  const line: V3[] = [];
  for (let j = 0; j <= 8; j++) {
    const t = j / 8;
    const p = along(s.at, dir, stalk * t);
    line.push([p[0], p[1], Math.max(0.2, p[2] - stalk * 0.12 * t * t)]);
  }
  const tip = line.at(-1)!;
  const page = line.map((p) => pageOf(w, p));
  const els: Element[] = [
    stroked(page, tonesOf(b.stem.color).base, 0.2 * w.k * Math.sqrt(s.size), {
      key: "petiole",
    }),
  ];
  const pts: Vec[] = [...page];
  const flat = norm3([dir[0], dir[1], 0.22 - st.wilt * 0.9]);
  // The three lie in one plane, turned part of the way to the eye. A
  // plane foreshortens as the leaf is turned, and never folds one of
  // its leaflets over another.
  const out = toward(levelFrame(tip, flat).out, w.look.v, 0.62);
  const ahead = norm3(add3(flat, scale3(out, -dot3(flat, out))));
  const leaflets: Element[] = [];
  for (const [j, off] of [84, -84, 0].entries()) {
    const d = about(ahead, out, off * DEG);
    const f = { o: tip, along: d, across: norm3(cross3(out, d)), out };
    const dr = drawBlade(
      w,
      f,
      leaf,
      leafletBlade(leaf, s.size),
      (26 + st.wilt * 50) * DEG,
      0.2,
      `leaflet${j}`,
      color,
      true,
      0,
    );
    leaflets.push(...dr.els);
    pts.push(...dr.pts);
  }
  els.push(group({ key: "leaflets" }, leaflets));
  return { els: [group({ key }, els)], pts, near: nearOf(w, tip) };
}

/** The middle of the box some points fill. */
function middleOf(pts: readonly Vec[]): Vec {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return [
    (Math.min(...xs) + Math.max(...xs)) / 2,
    (Math.min(...ys) + Math.max(...ys)) / 2,
  ];
}

function drawLeaves(
  w: View,
  b: PlantBuild,
  list: readonly Basal[],
  st: PlantState,
): {
  far: Element[];
  near: Element[];
  pts: Vec[];
  tips: Vec[];
  /** From the crown out to the middle of the leaf furthest to the right. */
  out: Vec[];
} {
  const far: Element[] = [];
  const near: Element[] = [];
  const pts: Vec[] = [];
  const order = [...list].sort(
    (p, q) => libm.sin(q.azimuth) - libm.sin(p.azimuth),
  );
  const tips: Vec[] = [];
  let out: Vec[] = [];
  let right = -2;
  for (const [i, s] of order.entries()) {
    // Leaves of three lie over one another: each is a little lighter
    // than the one behind it, so it reads as a leaf of its own.
    const front = order.length < 2 ? 0.5 : i / (order.length - 1);
    const color =
      b.leaf.kind === "compound"
        ? toned(b.leaf.color, lerp(-0.07, 0.05, front))
        : b.leaf.color;
    const d = drawBasal(w, b, s, st, color);
    (libm.sin(s.azimuth) > 0 ? far : near).push(...d.els);
    pts.push(...d.pts);
    tips.push(d.pts[Math.round(d.pts.length / 3)]!);
    if (libm.cos(s.azimuth) > right) {
      right = libm.cos(s.azimuth);
      // A leaf of three's stalk is the first of its points, and its
      // middle leaflet the last.
      out =
        b.leaf.kind === "compound"
          ? [
              ...d.pts.slice(0, 9),
              middleOf(d.pts.slice(-Math.round((d.pts.length - 9) / 3))),
            ]
          : [pageOf(w, s.at), middleOf(d.pts)];
    }
  }
  return { far, near, pts, tips, out };
}

// ----- The whole plant --------------------------------------------------------------------

/** Each scape of a dandelion is at its own point of its life: how far ahead of the first, in stages. */
const AHEAD = [0, 0.45, -0.9, 0.7, -0.4] as const;

/** A head's life at a stage: 0 a bud, 1 in flower, 2 closed, 3 the ball. */
function lifeAt(g: number): number {
  return g < 5.12
    ? smoothstep(clamp((g - 4.45) / 0.5))
    : g < 5.55
      ? 1 + smoothstep(clamp((g - 5.12) / 0.3))
      : 2 + smoothstep(clamp((g - 5.58) / 0.4));
}

/** How far out a runner is where none is given, by the plant's stage: none before it flowers, its new plant in leaf at 5 and rooted at 6. */
export function runnerAt(g: number): number {
  return g <= 4.4
    ? 0
    : g <= 5
      ? 2 * smoothstep((g - 4.4) / 0.6)
      : 2 + smoothstep(clamp(g - 5));
}

/** The crown's width at the ground, cm. */
const crownOf = (b: PlantBuild): number => b.stem.width * 2.6;

/** The soil's surface, and cut away under it with the roots, its extent the same at every stage. */
function drawGround(
  w: View,
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
): Drawn {
  const k = w.k;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const leaf =
    b.leaf.kind === "compound"
      ? b.leaf.petiole * 0.7 + b.leaf.leaflet
      : b.leaf.length * 0.85;
  const left = leaf * k;
  const right =
    (b.stem.runner > 0 ? b.stem.runner + leaf * DAUGHTER : leaf) * k;
  if (roots) {
    let [x0, x1, y] = [left, right, b.root.depth * k * 1.06];
    const full = drawRoots(w, [0, 0], b.root, 1, crownOf(b));
    for (const p of full.pts) {
      x0 = Math.max(x0, -p[0] * 1.03);
      x1 = Math.max(x1, p[0] * 1.03);
      y = Math.max(y, -p[1] * 1.04);
    }
    const soil: Vec[] = [
      [-x0, 0],
      [x1, 0],
      [x1, -y],
      [-x0, -y],
    ];
    els.push(filled(soil, SOIL, { key: "soil" }));
    pts.push(...soil);
    const lay = layoutHerb(b, st);
    if (lay.roots > 0) {
      const r = drawRoots(w, [0, 0], b.root, lay.roots, crownOf(b));
      els.push(...r.els);
      pts.push(...r.pts);
    }
    if (lay.seed > 0) {
      els.push(...drawSeedling(w, b, lay).els);
    }
  }
  const t = 0.012 * HEIGHT;
  const ground: Vec[] = [
    [-left, 0],
    [right, 0],
    [right, -t],
    [-left, -t],
  ];
  els.push(filled(ground, "#8a6a4a", { key: "ground" }));
  pts.push(...ground);
  return { els, pts, near: 0 };
}

/** A scape from the crown to its top, bowed a little; the wind bends it. */
function scapeLine(top: V3, bend: number): V3[] {
  return Array.from({ length: 13 }, (_, i): V3 => {
    const t = i / 12;
    const s = t * (1.35 - 0.35 * t);
    return [
      top[0] * t * t + bend * top[2] * 0.16 * t * t,
      top[1] * t,
      top[2] * (0.25 * t + 0.75 * s),
    ];
  });
}

function drawScapes(
  w: View,
  b: PlantBuild,
  st: PlantState,
): Drawn & { tops: Vec[]; lives: number[] } {
  const els: Element[] = [];
  const pts: Vec[] = [];
  const tops: Vec[] = [];
  const lives: number[] = [];
  const n = b.flower.count;
  const green = tonesOf(b.stem.color);
  for (let i = n - 1; i >= 0; i--) {
    const g = st.grow + AHEAD[i % AHEAD.length]!;
    const up =
      0.72 * smoothstep(clamp((g - 3.9) / 1)) +
      0.28 * smoothstep(clamp((g - 5.4) / 0.6));
    if (up <= 0) {
      continue;
    }
    const head = b.flower.length;
    const tall =
      (b.size - head) *
      up *
      [1, 0.8, 0.9, 0.7, 0.85][i % 5]! *
      (1 - 0.35 * st.wilt);
    const side = [0.06, -0.42, 0.44, -0.2, 0.3][i % 5]!;
    const line = scapeLine(
      [side * tall * (1 + st.wilt * 0.8), -0.1 * tall, tall],
      st.bend,
    );
    const top = line.at(-1)!;
    const before = line.at(-3)!;
    const life = lifeAt(g);
    const axis = toward(
      norm3(add3(top, scale3(before, -1))),
      [0, -0.75, 0.66],
      0.34 * clamp(life) * (1 - clamp(life - 1)),
    );
    const page = line.map((p) => pageOf(w, p));
    const d = drawStraps(
      w,
      top,
      axis,
      b,
      life,
      st.open,
      st.scatter ?? 0,
      b.size * 0.62,
      false,
      lerp(0.6, 1, clamp((g - 4) / 0.9)),
    );
    els.push(
      group({ key: `scape${i}` }, [
        stroked(page, green.base, b.stem.width * w.k, { key: "scape" }),
        stroked(
          page.map(([x, y]): Vec => [x - b.stem.width * w.k * 0.2, y]),
          green.lit,
          b.stem.width * w.k * 0.25,
        ),
        group({ key: life > 2.3 ? "clock" : "head" }, d.els),
      ]),
    );
    pts.push(...page, ...d.pts);
    tops[i] = pageOf(w, along(top, axis, head * 0.5));
    lives[i] = life;
  }
  return { els, pts, near: 0, tops, lives };
}

/** A strawberry's flowers, two cymes of them, the first flower of each the largest, and their fruits. */
function drawCymes(
  w: View,
  b: PlantBuild,
  st: PlantState,
): Drawn & { flowers: Vec[]; fruits: Vec[] } {
  const g = st.grow;
  const els: Element[] = [];
  const pts: Vec[] = [];
  const flowers: Vec[] = [];
  const fruits: Vec[] = [];
  const stem = tonesOf(b.flower.sepalColor);
  const up = smoothstep(clamp((g - 4) / 0.9));
  if (up <= 0) {
    return { els, pts, near: 0, flowers, fruits };
  }
  const n = b.flower.count;
  for (const [c, side] of [-1, 1].entries()) {
    // Bowed down by the fruit's weight, to hang clear of the leaves.
    const heavy = smoothstep(clamp((g - 5.1) / 0.8));
    const tall =
      b.size *
      lerp(0.86, 0.6, heavy) *
      (c === 0 ? 1 : 0.84) *
      up *
      (1 - 0.4 * st.wilt);
    const out = b.size * lerp(0.2, 0.62, heavy) * up * (c === 0 ? 1 : 1.08);
    const top: V3 = [
      side * out + st.bend * tall * 0.12,
      -b.size * 0.35 * up,
      tall,
    ];
    const line = Array.from({ length: 13 }, (_, i): V3 => {
      const t = i / 12;
      return [
        top[0] * t * t,
        top[1] * t,
        tall * (1 - libm.pow(1 - t, lerp(1.2, 2.4, heavy))),
      ];
    });
    const page = line.map((p) => pageOf(w, p));
    els.push(
      group({}, [stroked(page, stem.base, 0.24 * w.k, { key: "peduncle" })]),
    );
    pts.push(...page);
    const hung: Element[] = [];
    const own = c === 0 ? n : Math.max(1, n - 2);
    for (let i = own - 1; i >= 0; i--) {
      // Rank by rank: the first on the stalk, two beside it, then theirs.
      const rank = i === 0 ? 0 : i < 3 ? 1 : 2;
      const s = i === 0 ? 0.15 : i % 2 === 0 ? 1 : -1;
      const big = [1, 0.88, 0.74][rank]!;
      const age = g - rank * 0.16 - (i % 2) * 0.04;
      const bud = smoothstep(clamp((age - 3.9) / 0.7));
      const opening = smoothstep(clamp((age - 4.4) / 0.4));
      const grown = clamp((age - 5.12) / 0.86);
      const wide =
        [0.2, 2.5, 4.6][rank]! *
        lerp(0.86, 1.12, hashed(i, c + 2)) *
        lerp(0.15, 1, up);
      const high =
        [2.6, 1.7, 2.7][rank]! *
        lerp(0.7, 1.2, hashed(i, c + 4)) *
        lerp(0.15, 1, up);
      const droop = smoothstep(clamp(grown / 0.45));
      const end: V3 = [
        top[0] + s * wide * lerp(0.5, 1, bud),
        top[1] - 0.6,
        top[2] + lerp(high * bud, -[4.4, 2.4, 1.0][rank]!, droop),
      ];
      const stalk = through(
        [
          pageOf(w, top),
          pageOf(w, [
            lerp(top[0], end[0], 0.55),
            top[1] - 0.3,
            lerp(top[2], end[2], lerp(0.5, -0.1, droop)) + 0.4 * droop,
          ]),
          pageOf(w, end),
        ],
        5,
      );
      const key = `${grown > 0 ? "berry" : "bloom"}${c}-${i}`;
      let d: { els: Element[]; pts: Vec[] };
      if (grown > 0) {
        d = drawAccessory(b, pageOf(w, end), grown, w.k * big);
        fruits.push(pageOf(w, [end[0], end[1], end[2] - b.fruit.length * 0.4]));
      } else {
        d = drawRosy(
          w,
          end,
          [s * 0.2, -0.8, 0.5],
          b,
          opening * st.open,
          big * lerp(0.45, 1, bud) * lerp(0.75, 1, opening),
          1 - smoothstep(clamp((age - 4.3) / 0.3)),
        );
        flowers.push(pageOf(w, end));
      }
      hung.push(
        group({ key }, [
          stroked(stalk, stem.base, 0.15 * w.k, { key: "pedicel" }),
          ...d.els,
        ]),
      );
      pts.push(...stalk, ...d.pts);
    }
    const blooms = hung.filter((e) => e.key?.startsWith("bloom") === true);
    const ripe = hung.filter((e) => !blooms.includes(e));
    if (blooms.length > 0) {
      els.push(group({ key: c === 0 ? "flowers" : "flowersNear" }, blooms));
    }
    if (ripe.length > 0) {
      els.push(group({ key: c === 0 ? "fruits" : "fruitsNear" }, ripe));
    }
  }
  return { els, pts, near: 0, flowers, fruits };
}

/** The new plant at a runner's end, over the one it came from. */
const DAUGHTER = 0.5;

/**
 * A runner at `r`: 1 out over the ground, a bud at its first node and
 * its tip; 2 a new plant in leaf at its second node; 3 that plant's
 * roots in the soil; 4 the runner withered, the plant on its own.
 */
function drawRunner(
  w: View,
  b: PlantBuild,
  r: number,
  st: PlantState,
  roots: boolean,
): Drawn & { daughter: Vec | undefined; mid: Vec } {
  const els: Element[] = [];
  const pts: Vec[] = [];
  const L = b.stem.runner;
  const out = smoothstep(clamp(r));
  const withered = smoothstep(clamp(r - 3));
  const at = (u: number): V3 => {
    // It lifts between its nodes and lies on the soil at each.
    const arch = Math.abs(libm.sin(u * TAU));
    return [
      L * u,
      -1.2 * libm.sin(u * Math.PI),
      0.25 + 1.5 * arch * (1 - 0.92 * withered),
    ];
  };
  const line = Array.from({ length: 25 }, (_, i) =>
    pageOf(w, at((i / 24) * out)),
  );
  const color = mix(b.fruit.color, b.stem.color, 0.55);
  const live = tonesOf(mix(color, "#7a5a3c", withered)).base;
  const mid = pageOf(w, at(Math.min(0.28, out * 0.6)));
  if (out > 0) {
    const wide = 0.28 * w.k * lerp(1, 0.5, withered);
    if (withered > 0.5) {
      // Dried through, it parts: the new plant no longer needs it.
      els.push(
        group({ key: "runners" }, [
          stroked(line.slice(0, 8), live, wide),
          stroked(line.slice(10, 17), live, wide),
          stroked(line.slice(19, 24), live, wide),
        ]),
      );
    } else {
      els.push(
        group({ key: "runners" }, [
          stroked(line, live, wide),
          // The bract over the resting bud at its first node.
          ...(out > 0.55
            ? [
                stroked(
                  [
                    pageOf(w, at(0.5)),
                    add(pageOf(w, at(0.5)), [0.5 * w.k, 0.9 * w.k]),
                  ],
                  tonesOf(b.leaf.color).base,
                  0.42 * w.k,
                  { key: "node" },
                ),
              ]
            : []),
        ]),
      );
    }
    pts.push(...line);
  }
  let daughter: Vec | undefined;
  if (r > 1) {
    const tip = at(out);
    const growth = lerp(0.12, 1, smoothstep(clamp((r - 1) / 1.8)));
    const size =
      DAUGHTER *
      lerp(0.04, 1, smoothstep(clamp((r - 1) / 1.5))) *
      lerp(1, 1.12, withered);
    const made = drawLeaves(
      w,
      b,
      rosette(b, [tip[0], tip[1], 0.2], 5, growth, size, st.wilt, 0.9),
      st,
    );
    const rooted = smoothstep(clamp((r - 2) / 0.95));
    if (roots && rooted > 0) {
      const d = drawRoots(
        w,
        [tip[0] * w.k, 0],
        {
          ...b.root,
          depth: b.root.depth * 0.55,
          spread: b.root.spread * 0.4,
        },
        rooted,
        crownOf(b) * 0.5,
      );
      els.push(group({ key: "daughterRoots" }, d.els));
      pts.push(...d.pts);
    }
    els.push(group({ key: "daughterPlant" }, [...made.far, ...made.near]));
    pts.push(...made.pts);
    daughter = pageOf(w, [tip[0], tip[1], b.leaf.petiole * size * 0.7]);
  }
  return { els, pts, near: 0, daughter, mid };
}

const add = (p: Vec, d: Vec): Vec => [p[0] + d[0], p[1] + d[1]];

/** A scapose herb at a stage of its life. */
export function drawScapose(
  b: PlantBuild,
  st: PlantState,
  roots: boolean,
): Whole {
  const w = viewOf(b);
  const g = st.grow;
  const soil = drawGround(w, b, st, roots);
  const els: Element[] = [...soil.els];
  const pts: Vec[] = [...soil.pts];
  const anchors: Record<string, Vec> = { base: [0, 0] };
  const lay = layoutHerb(b, st);
  if (g < 3.6) {
    els.push(...drawCotyledons(w, b, { ...lay, leaves: [] }).els);
  }
  const made = drawLeaves(
    w,
    b,
    rosette(b, [0, 0, 0.2], b.stem.nodes, clamp((g - 2) / 2.3), 1, st.wilt),
    st,
  );
  const runs = b.stem.runner > 0 ? (st.runner ?? runnerAt(g)) : 0;
  if (made.far.length > 0) {
    els.push(group({ key: "leaves" }, made.far));
  }
  if (runs > 0) {
    const d = drawRunner(w, b, runs, st, roots);
    els.push(...d.els);
    pts.push(...d.pts);
    anchors["runners"] = d.mid;
    if (d.daughter !== undefined) {
      anchors["daughterPlant"] = d.daughter;
    }
  }
  if (lay.standing > 0 && g > 2.2) {
    // The crown: the plant's whole stem, short, at the soil.
    const r = (crownOf(b) / 2) * w.k * smoothstep(clamp((g - 2.2) / 1.4));
    els.push(
      filled(
        oval([0, 0.1 * r], r, r * 0.72, 16),
        tonesOf(mix(b.stem.color, "#8a5a3c", 0.5)).base,
        { key: "crown" },
      ),
    );
    anchors["crown"] = [0, 0.1 * r];
  }
  const near = group({ key: made.far.length > 0 ? "leavesNear" : "leaves" }, [
    ...made.near,
  ]);
  if (ligulate(b)) {
    const d = drawScapes(w, b, st);
    // The scapes rise from the middle, the near leaves before them.
    els.push(...d.els);
    if (made.near.length > 0) {
      els.push(near);
    }
    pts.push(...d.pts);
    d.tops.forEach((p, i) => {
      const name = d.lives[i]! > 2.3 ? "clock" : "head";
      anchors[name] ??= p;
    });
    if (d.tops[0] !== undefined) {
      anchors["top"] = d.tops[0];
    }
  } else {
    if (made.near.length > 0) {
      els.push(near);
    }
    const d = drawCymes(w, b, st);
    els.push(...d.els);
    pts.push(...d.pts);
    if (d.flowers.length > 0) {
      anchors["flower"] = d.flowers.at(-1)!;
    }
    if (d.fruits.length > 0) {
      anchors["fruit"] = d.fruits.at(-1)!;
    }
  }
  pts.push(...made.pts);
  if (made.tips.length > 0) {
    anchors["leaf"] = made.tips[Math.floor(made.tips.length / 2)]!;
  }
  if (roots) {
    anchors["roots"] = [0, -b.root.depth * w.k * 0.4];
  }
  if (made.out.length === 0) {
    return { els, pts, anchors };
  }
  // It has no stem above the soil: the way is up a leaf from its crown.
  const n = 12;
  const line = evenly(made.out, n);
  return {
    els,
    pts,
    anchors,
    way: {
      root: drawRoots(w, [0, 0], b.root, 1, crownOf(b)).way!,
      stem: [[0, 0], ...line.slice(0, n / 2)],
      leaf: line.slice(n / 2),
    },
  };
}

/** Everything a scapose herb covers grown: its leaves up and wilted, in flower and in fruit, its fruits on the wind, its runner out. */
export function scaposePoints(
  b: PlantBuild,
  roots: boolean,
  wind: number,
): Vec[] {
  const still: PlantState = {
    grow: 5,
    open: 1,
    wilt: 0,
    bend: 0,
    swing: 0,
    day: 0,
    year: 0,
    light: null,
    catch: null,
  };
  const pts: Vec[] = [];
  const add = (st: Partial<PlantState>) =>
    pts.push(...drawScapose(b, { ...still, ...st }, roots).pts);
  for (const grow of [4.5, 5, 5.5, 6]) {
    add({ grow });
  }
  add({ wilt: 1 });
  add({ grow: 6, wilt: 1 });
  if (wind > 0) {
    for (const bend of [-wind, wind]) {
      add({ bend });
      add({ grow: 6, bend });
    }
  }
  if (b.stem.runner > 0) {
    add({ grow: 6, runner: 4 });
  }
  if (ligulate(b)) {
    for (const scatter of [0.6, 1, 1.5, 2, 2.5, 3, 3.5, 4]) {
      add({ grow: 6, scatter });
    }
  }
  return pts;
}

// ----- Up close ----------------------------------------------------------------------------

/**
 * One fruit up close, standing on the page at `o`, `k` units a
 * centimeter: the ribbed achene, small teeth round its top, its beak,
 * and its pappus open.
 */
export function drawFlier(
  b: PlantBuild,
  o: Vec,
  k: number,
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec> } {
  const fr = b.fruit;
  const [L, W] = [fr.length * k, fr.width * k];
  const t = tonesOf(b.seed.color);
  const at = (x: number, y: number): Vec => [o[0] + x * W, o[1] + y * L];
  const body = through(
    [
      at(0, 0),
      at(0.3, 0.25),
      at(0.5, 0.62),
      at(0.4, 0.88),
      at(0.08, 1),
      at(-0.08, 1),
      at(-0.4, 0.88),
      at(-0.5, 0.62),
      at(-0.3, 0.25),
    ],
    4,
    true,
  );
  const ribs = [-0.28, -0.09, 0.1, 0.29].map((x) => [
    at(x * 0.4, 0.14),
    at(x, 0.6),
    at(x * 0.7, 0.93),
  ]);
  const teeth: P.Subpath[] = [];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const y = 0.66 + i * 0.07;
      const x = s * lerp(0.48, 0.34, i / 3);
      teeth.push(
        ...lined(
          wound([at(x, y), at(x + s * 0.12, y + 0.07), at(x * 0.9, y + 0.06)]),
          true,
        ),
      );
    }
  }
  const tip: Vec = [o[0], o[1] + L + fr.beak * k];
  const hairs: Vec[][] = [];
  const n = 34;
  for (let i = 0; i < n; i++) {
    const psi = (i / n) * TAU;
    const tilt = 66 * DEG;
    const x = libm.cos(psi) * libm.sin(tilt);
    const y = libm.cos(tilt) + libm.sin(psi) * libm.sin(tilt) * 0.22;
    hairs.push(
      through(
        [
          tip,
          [tip[0] + x * fr.pappus * k * 0.5, tip[1] + y * fr.pappus * k * 0.62],
          [tip[0] + x * fr.pappus * k, tip[1] + y * fr.pappus * k],
        ],
        4,
      ),
    );
  }
  const fluff = tonesOf(b.seed.wingColor).base;
  const flies = b.flower.type === "ligulate";
  return {
    els: [
      ...(flies
        ? [
            path(
              hairs.flatMap((h) => lined(h)),
              {
                key: "pappus",
                fill: null,
                stroke: fluff,
                width: fr.pappus * k * 0.014,
                cap: "round",
              },
            ),
            stroked(
              [at(0, 0.97), tip],
              mix(fluff, b.seed.color, 0.4),
              W * 0.13,
              { key: "beak" },
            ),
          ]
        : []),
      group(
        { key: "achene" },
        flies
          ? [
              path(teeth, { fill: t.shade, stroke: null }),
              filled(body, t.base),
              path(
                ribs.flatMap((r) => lined(r)),
                { key: "ribs", fill: null, stroke: t.shade, width: W * 0.07 },
              ),
            ]
          : [
              filled(body, t.base),
              filled(
                oval(at(-0.14, 0.66), W * 0.13, L * 0.14, 12, -0.2),
                t.lit,
                { opacity: 0.6 },
              ),
            ],
      ),
    ],
    pts: flies ? [...body, tip, ...hairs.map((h) => h.at(-1)!)] : body,
    anchors: {
      achene: at(0, 0.55),
      ...(flies
        ? {
            beak: [o[0], o[1] + L + fr.beak * k * 0.5] as Vec,
            pappus: [o[0], tip[1] + fr.pappus * k * 0.45] as Vec,
          }
        : {}),
    },
  };
}

/** One of a head's flowers up close, whole: its ovary, the pappus round its foot, its strap, its style and stigmas. */
function drawFloret(
  b: PlantBuild,
  o: Vec,
  k: number,
): { els: Element[]; pts: Vec[]; anchors: Record<string, Vec> } {
  const fl = b.flower;
  const L = fl.length * k;
  const W = fl.width * k;
  const t = tonesOf(fl.color);
  const ov = L * 0.16;
  const at = (x: number, y: number): Vec => [
    o[0] + x * W + L * 0.16 * y * y,
    o[1] + ov + y * L,
  ];
  const strap = [
    at(-0.16, 0),
    at(-0.16, 0.2),
    at(-0.42, 0.34),
    at(-0.5, 0.6),
    at(-0.42, 0.97),
    at(-0.32, 1),
    at(-0.25, 0.965),
    at(-0.12, 1),
    at(-0.06, 0.965),
    at(0.06, 1),
    at(0.12, 0.965),
    at(0.25, 1),
    at(0.32, 0.965),
    at(0.42, 0.97),
    at(0.5, 0.6),
    at(0.42, 0.34),
    at(0.16, 0.2),
    at(0.16, 0),
  ];
  const ovary = oval([o[0], o[1] + ov * 0.5], W * 0.22, ov * 0.5, 14);
  const hairs: Vec[][] = Array.from({ length: 13 }, (_, i) => {
    const a = (90 + (i - 6) * 3.4) * DEG;
    const from: Vec = [o[0] + (i - 6) * W * 0.026, o[1] + ov * 0.92];
    return [
      from,
      [from[0] + libm.cos(a) * L * 0.3, from[1] + libm.sin(a) * L * 0.3],
    ];
  });
  const s0 = at(0, 0.2);
  const s1 = at(0.02, 0.62);
  const curl = (s: number): Vec[] =>
    through(
      [
        s1,
        [s1[0] + s * W * 0.3, s1[1] + L * 0.08],
        [s1[0] + s * W * 0.62, s1[1] + L * 0.03],
        [s1[0] + s * W * 0.5, s1[1] - L * 0.035],
      ],
      4,
    );
  return {
    els: [
      path(
        hairs.flatMap((h) => lined(h)),
        {
          key: "pappus",
          fill: null,
          stroke: tonesOf(b.seed.wingColor).base,
          width: W * 0.04,
          cap: "round",
        },
      ),
      filled(strap, t.base, { key: "ligule" }),
      path(
        [-0.22, 0, 0.22].flatMap((x) => lined([at(x, 0.36), at(x, 0.92)])),
        { fill: null, stroke: t.shade, width: W * 0.035 },
      ),
      stroked([s0, at(0.01, 0.42)], tonesOf(fl.antherColor).shade, W * 0.22, {
        key: "anthers",
      }),
      stroked([at(0.01, 0.42), s1], toned(fl.color, -0.1), W * 0.1, {
        key: "style",
      }),
      path([...lined(curl(-1)), ...lined(curl(1))], {
        key: "stigma",
        fill: null,
        stroke: toned(fl.color, -0.1),
        width: W * 0.08,
        cap: "round",
      }),
      filled(ovary, tonesOf(mix("#e6e6bd", fl.bractColor, 0.2)).base, {
        key: "ovary",
      }),
    ],
    pts: [...strap, ...ovary, ...hairs.map((h) => h[1]!)],
    anchors: {
      ligule: at(0.3, 0.75),
      ovary: [o[0], o[1] + ov * 0.5],
      stigma: s1,
    },
  };
}

const viewAt = (elevation: number, k: number): View => ({
  look: lookAt(elevation),
  k,
});

/** A dandelion's head up close, in flower, one of its flowers taken out beside it. */
export function drawLigulateFlower(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const w = viewAt(24, (SIZE * 0.72) / (fl.length * 2.1));
  const d = drawStraps(w, [0, 0, 0], [0, -0.5, 0.86], b, 1, open, 0, 0, true);
  const stalk = [pageOf(w, [0, 0, 0]), pageOf(w, [0, 0.3, -fl.length * 1.1])];
  const x = fl.length * 1.75 * w.k;
  const one = drawFloret(b, [x, -fl.length * 1.05 * w.k], w.k * 1.9);
  return {
    els: [
      group({ key: "flower" }, [
        stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * w.k, {
          key: "scape",
        }),
        group({ key: "head" }, d.els),
        group({ key: "floret" }, one.els),
      ]),
    ],
    pts: [...d.pts, ...stalk, ...one.pts],
    anchors: {
      head: pageOf(w, [0, -0.3, fl.length * 0.5]),
      floret: one.anchors["ligule"]!,
      ...one.anchors,
    },
  };
}

/** A dandelion's ball of fruits up close, `scatter` sending them away, one fruit beside it, larger. */
export function drawClock(b: PlantBuild, scatter: number): Whole {
  const fr = b.fruit;
  const R = b.flower.disc * 0.4 + fr.length + fr.beak + fr.pappus * 0.6;
  const w = viewAt(12, (SIZE * 0.78) / (2 * R));
  const d = drawStraps(
    w,
    [0, 0, 0],
    [0, -0.12, 1],
    b,
    3,
    1,
    scatter,
    R * 2.4,
    true,
  );
  const stalk = [pageOf(w, [0, 0, 0]), pageOf(w, [0, 0.2, -R * 1.2])];
  const k = (SIZE * 0.62) / (fr.length + fr.beak + fr.pappus);
  // Upwind of the ball, out of the way of those that leave it.
  const one = drawFlier(b, [-R * w.k * 2.1, -R * 1.1 * w.k], k);
  const r = R * w.k;
  return {
    els: [
      group({ key: "fruit" }, [
        stroked(stalk, tonesOf(b.stem.color).base, b.stem.width * w.k, {
          key: "scape",
        }),
        group({ key: "clock" }, d.els),
        group({ key: "oneFruit" }, one.els),
      ]),
    ],
    // The same room whatever has flown.
    pts: [[-r * 1.1, -r * 1.2], [r * 3.6, r * 1.8], ...stalk, ...one.pts],
    anchors: {
      clock: pageOf(w, [0, 0, R * 0.4]),
      receptacle: pageOf(w, [0, 0, b.flower.disc * 0.3]),
      ...one.anchors,
    },
  };
}

/** A strawberry's flower up close, seen from a little above: its petals flat round its stamens and the dome of its pistils. */
export function drawDomedFlower(b: PlantBuild, open: number): Whole {
  const fl = b.flower;
  const w = viewAt(42, SIZE / (fl.length * 2.3));
  const d = drawRosy(w, [0, 0, 0], [0, -0.42, 0.9], b, open, 1, 0, true);
  const stalk = [pageOf(w, [0, 0, 0]), pageOf(w, [0, 0.4, -fl.length * 1.6])];
  return {
    els: [
      group({ key: "flower" }, [
        stroked(stalk, tonesOf(fl.sepalColor).base, 0.16 * w.k, {
          key: "pedicel",
        }),
        ...d.els,
      ]),
    ],
    pts: [...d.pts, ...stalk],
    anchors: {
      petal: pageOf(w, [fl.length * 0.7, -0.2, 0.2]),
      pistils: pageOf(w, [0, -fl.ovary * 0.3, fl.ovary * 0.55]),
    },
  };
}
