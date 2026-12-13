/**
 * Spaces: nodes that draw in one 3D world, ordered by depth together.
 *
 * Each 3D node orders its own drawing by depth, farthest first, but
 * nodes are otherwise drawn one after another, so dots lying on a
 * surface all draw over it, even those behind its near rim. Nodes
 * given the same "space" are drawn as one: their marks are merged by
 * depth, so a near part of one covers a far part of another.
 *
 * The merge keeps each node's own order and only interleaves the
 * nodes. A Mesh orders its faces by a partition of space, which a sort
 * by depth could undo; its depths follow that order, so merging by
 * them interleaves other nodes between its faces without reordering
 * the faces themselves.
 */

import { settle } from "./geometry.ts";
import type { Mark } from "./mark.ts";
import type { SceneNode } from "./scene.ts";

/**
 * The marks of nodes in draw order, each space drawn as one where the
 * last of its nodes comes, so a space never draws beneath anything any
 * of its nodes drew over before.
 */
export function inDrawOrder(
  nodes: readonly SceneNode[],
  marksOf: (id: string) => readonly Mark[],
): Mark[] {
  const last = new Map<string, number>();
  nodes.forEach((n, i) => {
    if (n.space !== undefined) {
      last.set(n.space, i);
    }
  });
  if (last.size === 0) {
    return nodes.flatMap((n) => marksOf(n.id));
  }
  const out: Mark[] = [];
  nodes.forEach((n, i) => {
    if (n.space === undefined) {
      out.push(...marksOf(n.id));
    } else if (last.get(n.space) === i) {
      const members = nodes.filter((m) => m.space === n.space);
      out.push(...mergeByDepth(members.map((m) => marksOf(m.id))));
    }
  });
  return out;
}

/**
 * Merges lists of marks by depth, farthest first, keeping each list's
 * own order: each step takes, of the marks next in their lists, the
 * farthest, the earlier list on a tie: depths are settled first, so
 * two that exact arithmetic makes equal tie on every machine (#168).
 * Marks with no depth, such as labels, come after all the rest, in the
 * order of their lists.
 */
export function mergeByDepth(lists: readonly (readonly Mark[])[]): Mark[] {
  const deep = lists.map((l) => l.filter((m) => m.depth !== undefined));
  const flat = lists.flatMap((l) => l.filter((m) => m.depth === undefined));
  const heads = deep.map(() => 0);
  const out: Mark[] = [];
  while (true) {
    let best = -1;
    let far = -Infinity;
    for (let k = 0; k < deep.length; k++) {
      const m = deep[k]![heads[k]!];
      if (m !== undefined && (best < 0 || settle(m.depth!) > far)) {
        best = k;
        far = settle(m.depth!);
      }
    }
    if (best < 0) {
      break;
    }
    out.push(deep[best]![heads[best]!]!);
    heads[best]!++;
  }
  return [...out, ...flat];
}
