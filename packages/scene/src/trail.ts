/**
 * Trails: where a moving point was over recent time.
 *
 * A component's drawing is a pure function of its props, so it cannot
 * remember where something was. But a motion written as a function of a
 * phase or a clock can be asked where it was at any earlier reading:
 * the trail samples the same function a little back in time, which
 * gives motion trails, ribbons and afterimages from one line.
 */

import type { Component } from "./component.ts";
import { component, z } from "./component.ts";
import type {
  GroupElement,
  PathElement,
  Placement,
  Rendered,
  Style,
} from "./element.ts";
import { elementsOf, madeBy } from "./element.ts";
import type { Value } from "./expr.ts";
import { ExprError, evaluate, isList, parse } from "./expr.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { along } from "./gradient.ts";
import * as P from "./path.ts";

export interface TrailOptions extends Style, Placement {
  /** The reading of the phase or clock now: the trail's head. */
  readonly now: number;
  /** How many steps back the trail reaches. */
  readonly frames?: number;
  /** The phase or clock between two steps. */
  readonly dt?: number;
  /**
   * The earliest reading the trail reaches back to, such as when the
   * motion began, so a trail never shows where the point never was.
   */
  readonly since?: number;
}

/** Steps back a trail takes unless told: smooth at any speed. */
const FRAMES = 24;

/**
 * A line through where `at` was over the last `frames` steps of `dt`
 * before `now`, from the oldest to now: a comet's tail, a sword's
 * streak. Unless given a stroke, it fades from clear at its old end to
 * its color at the head, the way a trail of light does.
 *
 *     trail((s) => tipAt(s), { now: p.s, frames: 16, dt: 0.004, color: "white", width: 0.12 })
 */
export function trail(
  at: (phase: number) => Vec,
  options: TrailOptions,
): PathElement {
  const { now, frames, dt, since, ...style } = options;
  const n = Math.max(1, Math.round(frames ?? FRAMES));
  const step = dt ?? 0.01;
  const points: Vec[] = [];
  for (let k = n; k >= 0; k--) {
    const phase = now - k * step;
    if (since !== undefined && phase < since) {
      continue;
    }
    const p = at(phase);
    const last = points[points.length - 1];
    if (
      last === undefined ||
      Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9
    ) {
      points.push(p);
    }
  }
  if (since !== undefined && now - n * step < since && now >= since) {
    // The trail starts where the motion did, not a step after it.
    const p = at(since);
    const first = points[0];
    if (
      first === undefined ||
      Math.hypot(p[0] - first[0], p[1] - first[1]) > 1e-9
    ) {
      points.unshift(p);
    }
  }
  const d = points.length < 2 ? [] : P.smooth(points);
  return madeBy(
    {
      kind: "path",
      d,
      fill: null,
      width: 0.08,
      ...style,
      ...(style.stroke === undefined
        ? { stroke: along(["transparent", style.color ?? "white"]) }
        : {}),
    },
    "trail",
  );
}

/**
 * Copies of a drawing at earlier readings, the oldest faintest and
 * drawn first: afterimages. `draw` gets each reading and how strongly
 * that copy shows, from 1 for now down toward 0, and its step back;
 * the copies are keyed "echo1", "echo2", … from the newest, and the
 * drawing now is "echo0".
 *
 *     echoes(p.s, { frames: 4, dt: 0.02 }, (s, fade) => sword(s, { opacity: fade }))
 */
export function echoes(
  now: number,
  options: { frames?: number; dt?: number; since?: number },
  draw: (phase: number, fade: number, step: number) => Rendered,
): GroupElement {
  const n = Math.max(0, Math.round(options.frames ?? 3));
  const step = options.dt ?? 0.01;
  const children: GroupElement[] = [];
  for (let k = n; k >= 0; k--) {
    const phase = now - k * step;
    if (options.since !== undefined && phase < options.since) {
      continue;
    }
    children.push({
      kind: "group",
      key: `echo${k}`,
      children: elementsOf(draw(phase, 1 - k / (n + 1), k)),
    });
  }
  return madeBy({ kind: "group", children }, "echoes");
}

/** A point a formula gives, for a Trail. */
function pointOf(v: Value): Vec | undefined {
  return isList(v) &&
    v.length === 2 &&
    typeof v[0] === "number" &&
    typeof v[1] === "number" &&
    Number.isFinite(v[0]) &&
    Number.isFinite(v[1])
    ? [v[0], v[1]]
    : undefined;
}

export const Trail: Component = component({
  describe:
    'Where a moving point was over the recent past, as a line fading out behind it: a comet\'s tail, a thrown ball\'s arc, the streak behind a sword tip. "point" is the formula that moves the thing, the same one its own position uses, such as "[2 * cos(2 * t), 2 * sin(2 * t)]"; "over" names the param it moves with (default "t"), and "span" how far back in that param the trail reaches. The formula may read any params, but not other nodes\' points, which are known only for now. It draws where the point is: give it no place.',
  props: z.object({
    point: z.string(),
    over: z.string().default("t"),
    span: z.number().positive().default(0.5),
    frames: z.number().int().min(2).max(200).default(FRAMES),
    since: z.number().optional(),
    color: z.string().default("white"),
    width: z.number().positive().default(0.08),
    glow: z.number().nonnegative().default(0),
    fade: z.boolean().default(true),
  }),
  render: (p, ctx) => {
    const now = ctx.params[p.over];
    if (typeof now !== "number") {
      throw new RenderError(
        `Trail: "over" names the param the point moves with, a number; there is no number param "${p.over}"${Object.keys(ctx.params).length > 0 ? `; the params are ${Object.keys(ctx.params).join(", ")}` : ""}`,
        "over",
      );
    }
    let expr;
    try {
      expr = parse(p.point);
    } catch (err) {
      throw new RenderError(`Trail: point: ${(err as Error).message}`, "point");
    }
    const at = (phase: number): Vec => {
      let v: Value;
      try {
        v = evaluate(expr, {
          param: (name) => (name === p.over ? phase : ctx.params[name]),
          ref: (node) => {
            throw new ExprError(
              `a Trail's point cannot read "@${node}", since other nodes' points are known only for now; write the motion in params, as the moving node's own position is written`,
            );
          },
        });
      } catch (err) {
        throw new RenderError(
          `Trail: point: ${(err as Error).message}`,
          "point",
        );
      }
      const q = pointOf(v);
      if (q === undefined) {
        throw new RenderError(
          `Trail: point must be a formula giving [x, y], such as "[2 * cos(t), 2 * sin(t)]"; at ${p.over} = ${phase} it gives ${JSON.stringify(v)}`,
          "point",
        );
      }
      return q;
    };
    return trail(at, {
      key: "trail",
      now,
      frames: p.frames,
      dt: p.span / p.frames,
      ...(p.since === undefined ? {} : { since: p.since }),
      width: p.width,
      color: p.color,
      ...(p.fade ? {} : { stroke: p.color }),
      ...(p.glow > 0 ? { glow: p.glow } : {}),
    });
  },
});
