/**
 * The posing props every rig shares, read the same way by each: a
 * reach's point, given as [x, y] in the figure's own frame or as a
 * named point of another node ("cup", "shelf.top"), the check that
 * names an unknown reach in the author's words, and the warning when a
 * reach stops short of its point.
 */

import type { RenderContext } from "./component.ts";
import { z } from "./component.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { apply, invert } from "./geometry.ts";
import { splitPart } from "./scene.ts";
import type { Miss, Reach } from "./skeleton.ts";
import { suggest } from "./suggest.ts";

const vec = z.tuple([z.number(), z.number()]);

/** A reach's point: [x, y] in the rig's frame, or a node or part by name. */
export const reachTarget = z.union([vec, z.string()]);

/** `reach`: each named point of the rig, and where it goes. */
export const reachProp = z.record(z.string(), reachTarget).default({});

export type ReachTargets = z.infer<typeof reachProp>;

/**
 * A Rig's `reach`, which may also say how many bones bend to reach and
 * which way: {"to": "cup", "bones": 3, "bend": -1}.
 */
export const chainReachProp = z
  .record(
    z.string(),
    z.union([
      reachTarget,
      z.strictObject({
        to: reachTarget,
        bones: z.number().int().min(1).max(24).optional(),
        bend: z.union([z.literal(1), z.literal(-1)]).optional(),
      }),
    ]),
  )
  .default({});

export type ChainReaches = z.infer<typeof chainReachProp>;

/**
 * Checks that every reach names a point the rig has, in the words the
 * author reads: `reach.hand: Person has no "hand"; it reaches with
 * handL, handR, footL, footR`.
 */
export function checkReaches(
  reach: Readonly<Record<string, unknown>>,
  known: readonly string[],
  who: string,
): void {
  for (const k of Object.keys(reach)) {
    if (!known.includes(k)) {
      throw new RenderError(
        `${who} has nothing named "${k}" to reach with${suggest(k, known)}; it reaches with ${known.join(", ")}`,
        `reach.${k}`,
      );
    }
  }
}

/**
 * Each reach's point in the rig's own frame. A named point is read
 * where the other node is placed, brought into this one's frame
 * through where this node landed; in the first layout, before it has
 * landed, the reach waits. `flip` mirrors x, for a rig drawn facing
 * left by turning its drawing over.
 */
export function reachPoints(
  reach: Readonly<Record<string, Vec | string>>,
  ctx: RenderContext | undefined,
  flip = false,
): Record<string, Vec> {
  const out: Record<string, Vec> = {};
  for (const [k, v] of Object.entries(reach)) {
    let at: Vec | undefined;
    if (typeof v !== "string") {
      at = [v[0], v[1]];
    } else if (ctx !== undefined) {
      at = namedPoint(v, ctx);
    }
    if (at !== undefined) {
      out[k] = flip ? [-at[0], at[1]] : at;
    }
  }
  return out;
}

/**
 * Each of a Rig's reaches with its point in the rig's frame, its count
 * of bones and its bend as given; one whose point waits is left out.
 */
export function chainReaches(
  reach: ChainReaches,
  ctx: RenderContext | undefined,
  flip = false,
): Record<string, Reach> {
  const out: Record<string, Reach> = {};
  for (const [k, v] of Object.entries(reach)) {
    const spec = typeof v === "object" && !Array.isArray(v) ? v : { to: v };
    const at = reachPoints({ [k]: spec.to }, ctx, flip)[k];
    if (at !== undefined) {
      out[k] = {
        to: at,
        ...(spec.bones === undefined ? {} : { bones: spec.bones }),
        ...(spec.bend === undefined ? {} : { bend: spec.bend }),
      };
    }
  }
  return out;
}

/**
 * The least miss worth a word, in scene units: two pixels of a frame
 * 1600 wide. A hand that close looks to be on what it reaches for.
 */
const VISIBLE_MISS = 0.02;

/**
 * Tells the author of each reach that stops short of its point: which
 * bone, how far short, and why, so they move the point or the body. The
 * distances are in scene units where the rig is placed, and otherwise in
 * its own frame, the one an [x, y] point is given in. A miss too small
 * to see is let be.
 */
export function warnMisses(
  misses: readonly Miss[] | undefined,
  reach: Readonly<Record<string, unknown>>,
  ctx: RenderContext | undefined,
  /** Whether a reach may say how many bones bend, as a Rig's may. */
  bones = false,
): void {
  if (misses === undefined || ctx === undefined) {
    return;
  }
  const placed = Object.values(reach).some(
    (v) => typeof v === "string" || typeof targetOf(v) === "string",
  )
    ? ctx.placement?.()
    : undefined;
  const scale =
    placed === undefined
      ? 1
      : Math.sqrt(Math.abs(placed[0] * placed[3] - placed[1] * placed[2]));
  const n = (x: number) => String(Number((x * scale).toFixed(2)));
  for (const m of misses) {
    if (m.by * scale < VISIBLE_MISS) {
      continue;
    }
    const to = targetOf(reach[m.name]);
    const point =
      typeof to === "string"
        ? `"${to}"`
        : Array.isArray(to)
          ? `[${to.map((x) => String(Number(Number(x).toFixed(2)))).join(", ")}]`
          : "its point";
    const from = `from the joint of "${m.root}" the point is ${n(m.distance)} away`;
    const more =
      bones && m.more !== undefined
        ? `, or let ${m.more} bones bend: {"to": …, "bones": ${m.more}}`
        : "";
    const why =
      m.distance > m.span - 1e-3
        ? `${from}, and the limb reaches ${n(m.span)} at full stretch; move the point or the body ${n(m.distance - m.span)} nearer${more}`
        : `${from}, within its reach of ${n(m.span)}, but its joints cannot bend to put the end there (their ranges, or a fold too tight); move the point, or the body`;
    ctx.warn(
      `"${m.bone}" stops ${n(m.by)} short of ${point}: ${why}`,
      `reach.${m.name}`,
    );
  }
}

/**
 * Turning round. While a set changes the way a figure faces, it is drawn
 * facing the old way and narrowing to its edge until halfway, then the
 * new way, widening from it, as a flat figure turning about its upright
 * would, so it turns in place rather than crumpling from one drawing
 * into its mirror, and what sits on it turns with it. The facing to
 * draw, and how wide to draw it: 1 at rest.
 */
export function turning<F>(
  from: F,
  to: F,
  t: number,
): { readonly facing: F; readonly squash: number } {
  return from === to
    ? { facing: to, squash: 1 }
    : {
        facing: t < 0.5 ? from : to,
        squash: Math.max(0.05, Math.abs(1 - 2 * t)),
      };
}

/** A reach's point as given: [x, y], a name, or an object's "to". */
function targetOf(v: unknown): unknown {
  return typeof v === "object" && v !== null && !Array.isArray(v)
    ? (v as { to?: unknown }).to
    : v;
}

/** A named point in this node's frame, or undefined until it is placed. */
function namedPoint(name: string, ctx: RenderContext): Vec | undefined {
  const { node, part } = splitPart(name);
  const info = ctx.nodeInfo(node);
  const placed = ctx.placement?.();
  if (info === undefined || placed === undefined) {
    return undefined;
  }
  let at: Vec;
  if (part !== undefined && info.anchors[part] !== undefined) {
    at = info.anchors[part];
  } else {
    const b = part === undefined ? info.box : (info.parts[part] ?? info.box);
    at = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
  }
  return apply(invert(placed), at[0], at[1]);
}
