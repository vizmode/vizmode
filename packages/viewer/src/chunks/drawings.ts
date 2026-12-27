/**
 * Loads what a story uses of the standard library beyond what every
 * player carries, from chunks (scripts/drawings.ts): the code of its
 * drawings, each the first time it is asked for (scene's lazy.ts), and
 * the credits of the sources its assets come from.
 */

import type {
  AssetSource,
  Component,
  DrawingLoader,
  DrawingTable,
} from "@vizmode/scene";
import { sourceFamily } from "@vizmode/scene";
import { loadOnce } from "./parts.ts";

/** The scene's modules by file, each with the exports the drawings take. */
export type SceneModules = Record<string, Readonly<Record<string, unknown>>>;

/** A chunk's bytes, by its family. */
type GetFamily = (family: string) => Promise<ArrayBuffer>;

/** Runs a chunk's script, and returns what it left (parts.ts's runChunk). */
type RunChunk = <T>(family: string, bytes: ArrayBuffer) => T;

/** Each chunk's bytes, shared while it loads; a failure is forgotten. */
function sharing(get: GetFamily): GetFamily {
  const loads = new Map<string, GetFamily>();
  return (family) => {
    const load = loads.get(family) ?? loadOnce(() => get(family));
    loads.set(family, load);
    return load(family);
  };
}

/**
 * Loads a drawing's component: gets the chunks it comes in, together,
 * and runs those not run before, each after the chunks it takes from.
 * A chunk adds its modules to `modules`, where the next finds them.
 */
export function drawingLoader(
  table: DrawingTable,
  modules: SceneModules,
  get: GetFamily,
  run: RunChunk,
): DrawingLoader {
  const ran = new Set<string>();
  const load = sharing(get);
  return async (name, module, key) => {
    const families = table.drawings[name];
    if (families === undefined) {
      throw new Error(`this player has no drawing ${name}`);
    }
    // Every one is let finish before a failure is said, so that whoever
    // tries again then shares none of the loads that failed.
    const parts = await Promise.allSettled(
      families.map(async (family) => ({
        family,
        bytes: ran.has(family) ? undefined : await load(family),
      })),
    );
    for (const part of parts) {
      if (part.status === "rejected") {
        throw part.reason;
      }
      const { family, bytes } = part.value;
      // Another drawing may have run it meanwhile.
      if (bytes !== undefined && !ran.has(family)) {
        Object.assign(
          modules,
          run<{ modules: SceneModules }>(family, bytes).modules,
        );
        ran.add(family);
      }
    }
    const held = modules[module]?.[key];
    const found: unknown = held instanceof Map ? held.get(name) : held;
    if (found === undefined) {
      throw new Error(`the player's part for ${name} does not hold it`);
    }
    return found as Component;
  };
}

/** Loads the credits of the sources named, by id, for those known. */
export function creditLoader(
  table: DrawingTable,
  get: GetFamily,
  run: RunChunk,
): (ids: readonly string[]) => Promise<Record<string, AssetSource>> {
  const load = sharing(get);
  const held = new Map<string, Readonly<Record<string, AssetSource>>>();
  return async (ids) => {
    const family = (id: string) => sourceFamily(id, table.sources);
    await Promise.all(
      [...new Set(ids.map(family))].map(async (f) => {
        const bytes = await load(f);
        if (!held.has(f)) {
          held.set(f, run(f, bytes));
        }
      }),
    );
    return Object.fromEntries(
      ids.flatMap((id) => {
        const part = held.get(family(id))!;
        return Object.hasOwn(part, id) ? [[id, part[id]!] as const] : [];
      }),
    );
  };
}
