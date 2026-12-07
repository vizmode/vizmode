/**
 * The posing props every rig shares, read the same way by each: a
 * reach's point, given as [x, y] in the figure's own frame or as a
 * named point of another node ("cup", "shelf.top"), and the check
 * that names an unknown reach in the author's words.
 */

import type { RenderContext } from "./component.ts";
import { z } from "./component.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { apply, invert } from "./geometry.ts";
import { splitPart } from "./scene.ts";
import type { Reach } from "./skeleton.ts";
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
