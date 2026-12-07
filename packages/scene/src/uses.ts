/**
 * What a turn uses of the standard components, written down by the
 * build that committed it, so that a viewer of another build can tell
 * whether it knows all of it.
 *
 * A view in Claude is the page from when the conversation first showed
 * it, and may be older than the server. It draws a turn faithfully only
 * if it knows every component the turn uses and every prop the turn
 * gives one. An unknown component fails where it is drawn, but an
 * unknown prop is dropped without a word by the component's schema, so
 * the view can't tell a prop its build lacks from one that no build
 * has, as a misspelled prop the server accepted with a warning. The
 * committing build lists only the props it knows; a view lacking one
 * of those is older.
 */

import { z } from "zod";
import type { Library } from "./component.ts";
import type { Scene } from "./scene.ts";
import { STANDARD_COMPONENTS } from "./std.ts";

/**
 * The standard components a turn's scenes use, each with the props the
 * turn gives it that the component knows, sorted. A session's own
 * component of a standard name is the session's, and not listed.
 */
export function standardProps(
  scenes: readonly Scene[],
  library: Library,
  standard: Library = STANDARD_COMPONENTS,
): Record<string, string[]> {
  const used = new Map<string, Set<string>>();
  for (const scene of scenes) {
    for (const node of scene.nodes) {
      const comp = library.get(node.use);
      if (comp === undefined || comp !== standard.get(node.use)) {
        continue;
      }
      const props = used.get(node.use) ?? new Set<string>();
      used.set(node.use, props);
      const shape = shapeOf(comp.props);
      if (shape === undefined) {
        continue;
      }
      for (const key of Object.keys(node.props ?? {})) {
        if (Object.hasOwn(shape, key)) {
          props.add(key);
        }
      }
    }
  }
  return Object.fromEntries(
    [...used]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([name, props]) => [name, [...props].sort()]),
  );
}

/**
 * What of `uses`, as `standardProps` wrote it, this build does not know:
 * a component it lacks, or a prop its own standard component has no
 * place for. A session's own component of the name is the session's,
 * whose code came from the server, so is known whole. Each is said for
 * whoever runs the server, never for the person watching.
 */
export function unknownUses(
  uses: Readonly<Record<string, readonly string[]>>,
  library: Library,
  standard: Library = STANDARD_COMPONENTS,
): string[] {
  const unknown: string[] = [];
  for (const [name, props] of Object.entries(uses)) {
    const comp = library.get(name);
    if (comp === undefined) {
      unknown.push(`component ${name}`);
      continue;
    }
    if (comp !== standard.get(name)) {
      continue;
    }
    const shape = shapeOf(comp.props);
    if (shape === undefined) {
      continue;
    }
    for (const prop of props) {
      if (!Object.hasOwn(shape, prop)) {
        unknown.push(`${name} prop ${prop}`);
      }
    }
  }
  return unknown;
}

/** A props schema's keys, where it is an object of named props. */
function shapeOf(
  schema: unknown,
): Readonly<Record<string, unknown>> | undefined {
  return schema instanceof z.ZodObject ? schema.shape : undefined;
}
