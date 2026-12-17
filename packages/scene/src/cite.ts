/**
 * The mark a cited node wears: a small badge at the top right corner
 * of its box saying how sure its claim is. A filled disc with a check
 * is verified, a ring with a dot is reported by a source, and an
 * orange ring with a question mark is contested. The sources
 * themselves are named where there is room for them: in the viewer's
 * sources list, the exported page and the readout.
 *
 * Badges are drawn after the node is placed and are not part of its
 * drawing: they take no room in layout, other nodes cannot point at
 * them, and the lint does not judge them, since a badge sitting on a
 * corner of what it marks is the point.
 */

import { BACKGROUND, PALETTE, parseColor } from "./color.ts";
import type { RGBA } from "./color.ts";
import type { Box } from "./geometry.ts";
import { IDENTITY } from "./geometry.ts";
import type { Mark } from "./mark.ts";
import type { Path } from "./path.ts";
import { PathBuilder, circle } from "./path.ts";
import type { Confidence, SceneNode } from "./scene.ts";
import { citationOf } from "./scene.ts";
import * as libm from "./libm.ts";

/** What a badge's keys carry after the node id: "claim/~cite/ring". */
export const CITE_KEY = "~cite";

/** The badge's radius, in scene units: small beside body text. */
const R = 0.12;

const LOOK: Readonly<
  Record<Confidence, { readonly ring: string; readonly fill: string | null }>
> = {
  verified: { ring: PALETTE.green!, fill: PALETTE.green! },
  reported: { ring: PALETTE["gray-light"]!, fill: null },
  contested: { ring: PALETTE.orange!, fill: null },
};

/** Whether a mark is a citation badge rather than a node's own drawing. */
export function isCiteMark(m: Mark): boolean {
  return m.key.includes(`/${CITE_KEY}/`);
}

/**
 * Where a node's badge sits, for a box in scene space: its center over
 * the box's top right corner, a little outside it, so it reads as the
 * node's without covering what the node draws there, and its radius.
 */
export function citeBadge(box: Box): { cx: number; cy: number; r: number } {
  return { cx: box.x1 + R * 0.4, cy: box.y1 + R * 0.4, r: R };
}

/**
 * The badge for a node's citation, at the top right corner of its box,
 * or none when the node cites nothing.
 */
export function citeMarks(node: SceneNode, box: Box, opacity: number): Mark[] {
  const cite = citationOf(node.cite, node.confidence);
  if (cite === undefined || !Number.isFinite(box.x1 + box.y1)) {
    return [];
  }
  const look = LOOK[cite.confidence];
  const { cx, cy } = citeBadge(box);
  const ring = parseColor(look.ring);
  const ground = parseColor(BACKGROUND);
  const base = {
    node: node.id,
    matrix: IDENTITY,
    dash: null,
    opacity,
    cap: "round",
    join: "round",
    fixed: node.fixed === true,
  } as const;
  const mark = (
    name: string,
    path: Path,
    fill: RGBA | null,
    stroke: RGBA | null,
    width: number,
  ): Mark => ({
    ...base,
    key: `${node.id}/${CITE_KEY}/${name}`,
    path,
    fill,
    stroke,
    width,
  });
  const out: Mark[] = [
    mark(
      "ring",
      circle(cx, cy, R),
      look.fill === null ? ground : parseColor(look.fill),
      ring,
      0.028,
    ),
  ];
  if (cite.confidence === "verified") {
    const b = new PathBuilder();
    b.moveTo(cx - R * 0.5, cy);
    b.lineTo(cx - R * 0.12, cy - R * 0.4);
    b.lineTo(cx + R * 0.52, cy + R * 0.38);
    out.push(mark("check", b.build(), null, ground, 0.034));
  } else if (cite.confidence === "reported") {
    out.push(mark("dot", circle(cx, cy, R * 0.28), ring, null, 0));
  } else {
    // A question mark: a hook over a short stem, and a dot.
    const b = new PathBuilder();
    const steps = 10;
    for (let k = 0; k <= steps; k++) {
      const a = Math.PI * (1.05 - (1.55 * k) / steps);
      const x = cx + R * 0.36 * libm.cos(a);
      const y = cy + R * 0.22 + R * 0.3 * libm.sin(a);
      if (k === 0) {
        b.moveTo(x, y);
      } else {
        b.lineTo(x, y);
      }
    }
    b.lineTo(cx, cy - R * 0.22);
    out.push(
      mark("hook", b.build(), null, ring, 0.03),
      mark("point", circle(cx, cy - R * 0.55, R * 0.1), ring, null, 0),
    );
  }
  return out;
}
