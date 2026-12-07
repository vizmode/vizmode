/**
 * When a view says it is too old for the story it shows.
 *
 * A view in Claude is the page from when the conversation first showed
 * it, so after a deploy most views run an older build than the server.
 * That alone is no reason to say anything: an older view draws every
 * story that uses only what it knows exactly as a new one would. It
 * says so only once it meets a turn it can't draw as the server
 * committed it, and only when the server runs another build, since a
 * turn this very build can't draw is a fault to report, not a reason
 * to reopen anything.
 */

import type { Folded, Library } from "@vizmode/scene";
import { unknownUses } from "@vizmode/scene";

/**
 * What of a turn this build can't draw as committed, each said for
 * whoever runs the server; empty when it can draw all of it:
 * - a step its fold refuses, as one of a kind it does not know;
 * - a node of a component it lacks;
 * - a prop the committing build knows (the entry's `standardProps`)
 *   that its own standard component has no place for.
 */
export function cannotDraw(
  folded: Folded,
  library: Library,
  standardProps?: Readonly<Record<string, readonly string[]>>,
): string[] {
  const out = new Set<string>(folded.issues.map((i) => i.message));
  for (const scene of [folded.start, ...folded.states]) {
    for (const node of scene.nodes) {
      if (!library.has(node.use)) {
        out.add(`component ${node.use}`);
      }
    }
  }
  if (standardProps !== undefined) {
    for (const what of unknownUses(standardProps, library)) {
      out.add(what);
    }
  }
  return [...out];
}

/**
 * Whether the view says it is too old: it met a turn it can't draw,
 * and the server runs another build than `mine`. A server that names no
 * build, as a story's own page or an exported file, never makes it so.
 */
export function tooOld(
  server: string | undefined,
  mine: string,
  unable: number,
): server is string {
  return unable > 0 && server !== undefined && server !== mine;
}
