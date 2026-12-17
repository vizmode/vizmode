/**
 * Belt: a belt wrapped around pulleys, turning them.
 *
 * The belt runs along the lines tangent to each pair of pulleys in turn
 * and around each pulley between them. One prop, turn, drives it all:
 * the first pulley turns that many times, the belt travels as far as
 * its rim does, and every other pulley turns as far as the belt moves
 * across its own rim, so a small pulley spins faster than a large one,
 * as gearing by belt does. Marks across the belt show it moving.
 *
 * A crossed belt runs between its pulleys on the lines that cross,
 * turning the second pulley the other way; it passes over itself where
 * it crosses, with a gap in the stretch beneath, as Strands draws.
 */

import { component, z } from "./component.ts";
import type { Element, PathElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { crossings, cut } from "./strands.ts";
import * as libm from "./libm.ts";

const pulleySchema = z
  .object({
    at: z.tuple([z.number(), z.number()]),
    r: z.number().positive(),
    key: z
      .string()
      .regex(
        /^[A-Za-z_][A-Za-z0-9_]*$/,
        'a name is letters, digits and "_", starting with a letter, such as "motor" or "idler_2"',
      )
      .optional(),
    back: z.boolean().default(false),
  })
  .strict();

const beltProps = z.object({
  pulleys: z.array(pulleySchema).min(2),
  crossed: z.boolean().default(false),
  turn: z.number().default(0),
  color: z.string().default("orange"),
  width: z.number().positive().default(0.08),
  pulleyColor: z.string().default("gray"),
  spokes: z.number().int().min(0).max(12).default(3),
  ticks: z.number().nonnegative().default(0.3),
});

type BeltProps = z.infer<typeof beltProps>;

/** Where the belt runs, as worked out from its pulleys. */
export interface Route {
  /** The belt's centerline, closed, sampled finely enough to draw. */
  readonly points: readonly Vec[];
  /** Height at each point: the stretch laid first passes over. */
  readonly heights: readonly number[];
  /** Each pulley's turning sense: 1 counter-clockwise, -1 clockwise. */
  readonly senses: readonly number[];
  /** Each straight stretch, from the pulley it leaves to the next. */
  readonly spans: readonly (readonly [Vec, Vec])[];
}

/** Points on each pulley's arc, per radian. */
const ARC_STEPS = 10;

/**
 * The belt's route around pulleys given in the order it reaches them.
 * Each pulley is wrapped in its turning sense: counter-clockwise for
 * pulleys listed counter-clockwise around the drive, and the other way
 * for those the belt bends back around ("back"), and for the second of
 * two when the belt is crossed. Between two pulleys the belt runs on
 * the line tangent to both on the sides those senses give.
 */
export function route(
  pulleys: readonly { at: Vec; r: number; back?: boolean }[],
  crossed: boolean,
): Route {
  const n = pulleys.length;
  // The way round the drive: counter-clockwise unless the pulleys are
  // listed clockwise, by the signed area of their centers.
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pulleys[i]!.at;
    const b = pulleys[(i + 1) % n]!.at;
    area += a[0] * b[1] - b[0] * a[1];
  }
  const way = area < -1e-9 ? -1 : 1;
  const senses = pulleys.map((p, i) => {
    const flip = (p.back === true) !== (crossed && i === 1);
    return flip ? -way : way;
  });
  // Where the belt leaves pulley i and reaches pulley i + 1.
  const spans: [Vec, Vec][] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const pi = pulleys[i]!;
    const pj = pulleys[j]!;
    const dx = pj.at[0] - pi.at[0];
    const dy = pj.at[1] - pi.at[1];
    const len = Math.hypot(dx, dy);
    // The belt's left normal points from the belt toward a pulley it
    // wraps counter-clockwise, so the tangent line satisfies
    // D · normal = sj rj - si ri.
    const k = senses[j]! * pj.r - senses[i]! * pi.r;
    if (len <= Math.abs(k) + 1e-9) {
      throw new RenderError(
        `pulleys ${i} and ${j} are too close for the belt to run between them: their centers are ${round(len)} apart, and the belt needs more than ${round(Math.abs(k))}${senses[i] !== senses[j] ? " (the sum of their radii, since the belt crosses between them)" : ""}; move them apart`,
        "pulleys",
      );
    }
    const alpha = libm.atan2(dy, dx) + libm.acos(k / len);
    const nx = libm.cos(alpha);
    const ny = libm.sin(alpha);
    spans.push([
      [pi.at[0] - senses[i]! * pi.r * nx, pi.at[1] - senses[i]! * pi.r * ny],
      [pj.at[0] - senses[j]! * pj.r * nx, pj.at[1] - senses[j]! * pj.r * ny],
    ]);
  }
  const points: Vec[] = [];
  const heights: number[] = [];
  for (let i = 0; i < n; i++) {
    const span = spans[i]!;
    // The straight stretch, then round the pulley it reaches to where
    // the next stretch leaves. The first stretch passes over the rest.
    const j = (i + 1) % n;
    const pj = pulleys[j]!;
    const h = i === 0 ? 1 : 0;
    points.push(span[0]);
    heights.push(h);
    const from = libm.atan2(span[1][1] - pj.at[1], span[1][0] - pj.at[0]);
    const leave = spans[j]![0];
    const to = libm.atan2(leave[1] - pj.at[1], leave[0] - pj.at[0]);
    let sweep = (to - from) * senses[j]!;
    sweep = ((sweep % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const steps = Math.max(1, Math.ceil(sweep * ARC_STEPS));
    for (let k = 0; k < steps; k++) {
      const a = from + (senses[j]! * sweep * k) / steps;
      points.push([
        pj.at[0] + pj.r * libm.cos(a),
        pj.at[1] + pj.r * libm.sin(a),
      ]);
      heights.push(k === 0 ? h : 0);
    }
  }
  return { points, heights, senses, spans };
}

function round(v: number): string {
  return String(Math.round(v * 100) / 100);
}

function keyOf(p: BeltProps["pulleys"][number], i: number): string {
  return p.key ?? `p${i}`;
}

export const Belt = component({
  describe:
    'A belt around pulleys, turned by one number. pulleys: [{"at": [x, y], "r": radius, "key", "back"}], in the order the belt reaches them; "back": true for one it bends around the other way, such as an idler pressing on its back. crossed: true crosses a two-pulley belt, so the second pulley turns the other way. turn: how many times the first pulley has turned; animate it, or read a clock ("turn": {"$": "t / 2"}), and the belt runs and every pulley turns as far as the belt moves across its rim, the small ones faster. ticks spaces the marks that show the belt moving (0 for none); spokes the lines on each pulley that show it turning. Anchors: each pulley by its key (p0, p1, ... by default) at its center, and span0, span1, ... the middle of each straight stretch, from the pulley it leaves.',
  props: beltProps,
  render: (p) => {
    const keys = new Set<string>();
    p.pulleys.forEach((q, i) => {
      const key = keyOf(q, i);
      if (keys.has(key)) {
        throw new RenderError(
          `two pulleys share the key "${key}"; give each its own`,
          `pulleys.${i}.key`,
        );
      }
      keys.add(key);
    });
    if (p.crossed && p.pulleys.length !== 2) {
      throw new RenderError(
        `"crossed" crosses a belt between two pulleys, and this one has ${p.pulleys.length}; for more, give "back": true to each pulley the belt bends around the other way`,
        "crossed",
      );
    }
    const r = route(p.pulleys, p.crossed);
    const travel = p.turn * 2 * Math.PI * p.pulleys[0]!.r;
    const out: Element[] = [];
    // Pulleys first, so the belt lies over their rims.
    p.pulleys.forEach((q, i) => {
      const angle = (r.senses[i]! * travel) / q.r;
      const parts: Element[] = [
        {
          kind: "path",
          key: "rim",
          d: P.circle(0, 0, q.r),
          fill: "background",
          stroke: p.pulleyColor,
          width: Math.min(0.05, q.r * 0.12),
        },
      ];
      if (p.spokes > 0) {
        const b = new P.PathBuilder();
        for (let k = 0; k < p.spokes; k++) {
          const a = angle + (2 * Math.PI * k) / p.spokes;
          b.moveTo(0, 0);
          b.lineTo(q.r * 0.82 * libm.cos(a), q.r * 0.82 * libm.sin(a));
        }
        parts.push({
          kind: "path",
          key: "spokes",
          d: b.build(),
          stroke: p.pulleyColor,
          width: Math.min(0.045, q.r * 0.1),
        });
      }
      parts.push({
        kind: "path",
        key: "hub",
        d: P.circle(0, 0, Math.min(0.08, q.r * 0.22)),
        fill: p.pulleyColor,
        stroke: null,
      });
      out.push({ kind: "group", key: keyOf(q, i), at: q.at, children: parts });
    });
    const stroke = {
      points: r.points,
      heights: r.heights,
      width: p.width,
      closed: true,
    };
    const gaps = crossings([stroke], p.width * 0.6).gaps[0]!;
    const runs = cut(r.points, true, gaps);
    out.push({
      kind: "path",
      key: "belt",
      d:
        gaps.length === 0
          ? P.polyline(r.points, true)
          : runs.flatMap((run) => P.polyline(run)),
      stroke: p.color,
      fill: null,
      width: p.width,
      cap: "butt",
    } satisfies PathElement);
    if (p.ticks > 0) {
      const d = ticks(r.points, gaps, p.ticks, travel, p.width);
      if (d.length > 0) {
        out.push({
          kind: "path",
          key: "ticks",
          d,
          stroke: "background",
          fill: null,
          width: Math.min(0.03, p.width * 0.4),
          opacity: 0.55,
          cap: "butt",
        } satisfies PathElement);
      }
    }
    return out;
  },
  anchors: (p) => {
    const r = route(p.pulleys, p.crossed);
    const out: Record<string, Vec> = {};
    p.pulleys.forEach((q, i) => {
      out[keyOf(q, i)] = q.at;
    });
    r.spans.forEach(([a, b], i) => {
      out[`span${i}`] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    });
    return out;
  },
  bounds: (p) => {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const q of p.pulleys) {
      const e = q.r + p.width / 2;
      x0 = Math.min(x0, q.at[0] - e);
      x1 = Math.max(x1, q.at[0] + e);
      y0 = Math.min(y0, q.at[1] - e);
      y1 = Math.max(y1, q.at[1] + e);
    }
    return [x0, y0, x1, y1];
  },
});

/**
 * Marks across the belt every `spacing` along it, moved on by how far
 * it has travelled, leaving out any that fall in a gap where the belt
 * passes beneath itself.
 */
function ticks(
  points: readonly Vec[],
  gaps: readonly { from: number; to: number }[],
  spacing: number,
  travel: number,
  width: number,
): P.Path {
  const n = points.length;
  const len = [0];
  for (let i = 0; i < n; i++) {
    const a = points[i]!;
    const b = points[(i + 1) % n]!;
    len.push(len.at(-1)! + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = len.at(-1)!;
  // A whole number of marks round the belt, so they do not bunch where
  // the loop closes.
  const count = Math.max(1, Math.round(total / spacing));
  const step = total / count;
  const offset = ((travel % step) + step) % step;
  const half = width / 2;
  const b = new P.PathBuilder();
  let i = 0;
  for (let k = 0; k < count; k++) {
    const s = offset + k * step;
    if (gaps.some((g) => s > g.from - half && s < g.to + half)) {
      continue;
    }
    while (i < n - 1 && len[i + 1]! < s) {
      i++;
    }
    const a = points[i]!;
    const c = points[(i + 1) % n]!;
    const seg = len[i + 1]! - len[i]!;
    const t = seg > 0 ? (s - len[i]!) / seg : 0;
    const x = a[0] + (c[0] - a[0]) * t;
    const y = a[1] + (c[1] - a[1]) * t;
    const ux = seg > 0 ? (c[0] - a[0]) / seg : 1;
    const uy = seg > 0 ? (c[1] - a[1]) / seg : 0;
    b.moveTo(x - uy * half, y + ux * half);
    b.lineTo(x + uy * half, y - ux * half);
  }
  return b.build();
}
