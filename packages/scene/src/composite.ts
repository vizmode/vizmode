/**
 * Drawing translucent nodes as one picture each.
 *
 * A node at opacity 0.3 should look like the node made fainter. Drawn
 * part by part at 0.3, it does not: wherever one part covers another,
 * a joint over a limb or a finger over a palm, the part beneath shows
 * through, and the figure reads as a stack of see-through pieces. So
 * a renderer draws the marks of a translucent layer (`Mark.layers`)
 * into a group, each at its own opacity, and lays the group over the
 * picture at the layer's opacity: SVG's group opacity.
 *
 * Both renderers, the viewer's and the frame writer behind posters,
 * films and video, plan their groups here, so they agree.
 */

import type { Layer, Mark } from "./mark.ts";

/**
 * A layer this close to opaque draws as if it were: no group, which
 * spares the renderer a picture of its own for each solid node.
 */
export const OPAQUE = 0.999;

/**
 * One run of a layer's marks, consecutive in draw order, drawn as one
 * group. A layer whose marks are drawn apart, with another node's
 * between them, is drawn as one group per run.
 */
export interface LayerGroup {
  /**
   * Names the group within the frame, and from frame to frame while the
   * layers keep their shape: the layer's id after its parent's key, and
   * a count from the second run of the same layer on.
   */
  readonly key: string;
  readonly opacity: number;
  /** The group it is drawn in, or null for one drawn on the picture. */
  readonly parent: LayerGroup | null;
}

/**
 * The innermost group each mark is drawn in, or null for a mark drawn
 * on the picture itself, in the order of the marks. Consecutive marks
 * share a group while they share the layer, at the same opacity, and
 * every group around it. Opaque layers make no group.
 */
export function layerGroups(
  marks: readonly Mark[],
): readonly (LayerGroup | null)[] {
  const out: (LayerGroup | null)[] = [];
  // The groups open after the last mark, outermost first, by layer id.
  const open: { group: LayerGroup; id: string }[] = [];
  const runs = new Map<string, number>();
  let last: readonly Layer[] | undefined;
  let any = false;
  for (const m of marks) {
    // The marks of a node share one list of layers, and so one group.
    if (m.layers !== undefined && m.layers === last) {
      out.push(out.at(-1)!);
      continue;
    }
    last = m.layers;
    let depth = 0;
    let same = true;
    for (const l of m.layers ?? []) {
      if (l.opacity >= OPAQUE) {
        continue;
      }
      if (
        same &&
        depth < open.length &&
        open[depth]!.id === l.id &&
        open[depth]!.group.opacity === l.opacity
      ) {
        depth++;
        continue;
      }
      if (same) {
        open.length = depth;
        same = false;
      }
      const parent = open.at(-1)?.group ?? null;
      const path = `${parent?.key ?? ""}>${l.id}`;
      const n = runs.get(path) ?? 0;
      runs.set(path, n + 1);
      open.push({
        group: {
          key: n === 0 ? path : `${path}#${n}`,
          opacity: l.opacity,
          parent,
        },
        id: l.id,
      });
      depth++;
    }
    open.length = depth;
    const g = open.at(-1)?.group ?? null;
    any ||= g !== null;
    out.push(g);
  }
  return any ? withoutLoneMarks(out) : out;
}

/**
 * The groups with every group that holds a single mark and nothing else
 * left out, innermost first, its mark moved to the group around it: a
 * lone mark at its whole opacity draws as the group would, and a group
 * costs a renderer a picture of its own. A node drawn as one shape, a
 * dot or a box's outline, then makes no group.
 */
function withoutLoneMarks(
  groups: readonly (LayerGroup | null)[],
): (LayerGroup | null)[] {
  const marks = new Map<LayerGroup, number>();
  const inner = new Map<LayerGroup, number>();
  for (const g of groups) {
    if (g !== null) {
      marks.set(g, (marks.get(g) ?? 0) + 1);
    }
  }
  const all = new Set<LayerGroup>();
  for (const g of groups) {
    for (let at = g; at !== null && !all.has(at); at = at.parent) {
      all.add(at);
      if (at.parent !== null) {
        inner.set(at.parent, (inner.get(at.parent) ?? 0) + 1);
      }
    }
  }
  const depth = (g: LayerGroup) => {
    let d = 0;
    for (let at = g.parent; at !== null; at = at.parent) {
      d++;
    }
    return d;
  };
  const gone = new Set<LayerGroup>();
  for (const g of [...all].sort((a, b) => depth(b) - depth(a))) {
    if ((marks.get(g) ?? 0) === 1 && (inner.get(g) ?? 0) === 0) {
      gone.add(g);
      if (g.parent !== null) {
        marks.set(g.parent, (marks.get(g.parent) ?? 0) + 1);
        inner.set(g.parent, inner.get(g.parent)! - 1);
      }
    }
  }
  if (gone.size === 0) {
    return [...groups];
  }
  return groups.map((g) => {
    let at = g;
    while (at !== null && gone.has(at)) {
      at = at.parent;
    }
    return at;
  });
}

/**
 * A group and the groups around it, outermost first, keeping only those
 * `drawn` accepts: a renderer that cannot draw a group safely draws its
 * marks without it, each at its whole opacity.
 */
export function groupChain(
  group: LayerGroup | null,
  drawn?: (g: LayerGroup) => boolean,
): readonly LayerGroup[] {
  if (group === null) {
    return NONE;
  }
  let out = drawn === undefined ? chains.get(group) : undefined;
  if (out === undefined) {
    const list: LayerGroup[] = [];
    for (let g: LayerGroup | null = group; g !== null; g = g.parent) {
      if (drawn === undefined || drawn(g)) {
        list.push(g);
      }
    }
    out = list.reverse();
    if (drawn === undefined) {
      chains.set(group, out);
    }
  }
  return out;
}

const NONE: readonly LayerGroup[] = [];

/** Each group's whole chain, kept, as every mark in it asks for it. */
const chains = new WeakMap<LayerGroup, readonly LayerGroup[]>();

/**
 * A mark of a node that fades as a whole, in or out or with its scene,
 * at a share `k` of its opacity. The node's own layer fades rather than
 * the mark, so the node fades as one picture; a mark in no layer fades
 * by itself. A part arriving in a node that stays fades by itself, as
 * `enterMark` has it, inside the node's picture.
 *
 * `whole` says which layers come or go whole with the node, as a
 * Bundle removed with all it holds does: the outermost of them fades
 * instead, so what it holds fades as one picture together.
 */
export function fadeNode(
  m: Mark,
  k: number,
  whole?: (layer: string) => boolean,
): Mark {
  if (k >= 1) {
    return m;
  }
  const layers = m.layers;
  if (layers === undefined || layers.length === 0) {
    return { ...m, opacity: m.opacity * k };
  }
  // A layout's own drawing is its last layer of its name.
  let i = layers.length - 1;
  while (i > 0 && layers[i]!.id !== m.node) {
    i--;
  }
  if (layers[i]!.id !== m.node) {
    i = layers.length - 1;
  }
  if (whole !== undefined) {
    const outer = layers.findIndex((l) => whole(l.id));
    if (outer >= 0 && outer < i) {
      i = outer;
    }
  }
  return {
    ...m,
    opacity: m.opacity * k,
    layers: layers.map((l, j) =>
      j === i ? { id: l.id, opacity: l.opacity * k } : l,
    ),
  };
}

/**
 * The opacity a mark is drawn at inside groups: its whole opacity with
 * theirs taken out.
 */
export function opacityWithin(
  mark: Mark,
  chain: readonly LayerGroup[],
): number {
  let outer = 1;
  for (const g of chain) {
    outer *= g.opacity;
  }
  return outer <= 0 ? 0 : Math.max(0, Math.min(1, mark.opacity / outer));
}
