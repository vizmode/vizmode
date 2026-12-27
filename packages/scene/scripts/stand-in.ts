/**
 * What a build reads of a component to stand in for it by name until
 * its code is loaded (src/lazy.ts): its keys, and the values among them
 * that are data. Read from the component itself, so the two can't
 * drift: by the engine's isolate for the body plans
 * (packages/mcp/scripts/lazy-plans.ts), and by every player for the
 * drawings (packages/viewer/scripts/drawings.ts).
 */

import type { Component } from "../src/component.ts";

/** Whether a value is data, as a stand-in may answer it without its code. */
function isData(v: unknown): boolean {
  if (v === undefined || v === null) {
    return true;
  }
  if (["string", "number", "boolean"].includes(typeof v)) {
    return true;
  }
  if (Array.isArray(v)) {
    return v.every(isData);
  }
  return (
    typeof v === "object" &&
    Object.getPrototypeOf(v) === Object.prototype &&
    Object.values(v).every(isData)
  );
}

/**
 * A stand-in's expression: `lazyComponent(name, keys, statics, load)`,
 * without the keys in `omit`, which it then answers as undefined.
 */
export function standIn(
  name: string,
  comp: Component,
  load: string,
  omit: readonly string[] = [],
): string {
  const values = comp as unknown as Record<string, unknown>;
  const keys = Object.keys(comp).filter((k) => !omit.includes(k));
  const statics = keys
    .filter((k) => isData(values[k]))
    .map((k) => {
      const v = values[k];
      return `${JSON.stringify(k)}: ${v === undefined ? "undefined" : JSON.stringify(v)}`;
    });
  return `lazyComponent(${JSON.stringify(name)}, ${JSON.stringify(keys)}, { ${statics.join(", ")} }, () => ${load})`;
}
