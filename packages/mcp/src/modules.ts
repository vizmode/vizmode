/**
 * The modules an engine isolate is loaded with, besides the engine
 * itself: the session's compiled components, one module each, and an
 * index the engine imports them through.
 *
 * Workers run no code they were not loaded with (no `eval`, no `new
 * Function`), so a library version cannot be handed to a running
 * engine; it has to be part of the isolate from the start. That is why
 * an engine isolate is made per set of library versions, and why its
 * id is a digest of their code: the same versions always name the same
 * isolate, and a new version names a new one.
 */

import { lowerPowers } from "@vizmode/core/hosted";
import { isDataName } from "@vizmode/scene/fold";

/** Compiled component modules by library version, then by name. */
export type Versions = Readonly<
  Record<number, Readonly<Record<string, string>>>
>;

/** A module as the Worker Loader takes it. */
export type LoaderModule = string | { readonly cjs: string };

/** Where the engine imports the versions from; see libs.d.ts. */
export const LIBS_MODULE = "libs.js";

/**
 * Each component as a CommonJS module whose export is a function the
 * engine calls with the module scope a component gets locally (see
 * host-local's VmLoader): its own `module` and `exports`, a `require`
 * that knows only "vizmode" and the session's own modules (scene's
 * linkLibrary), the scene's own Math and **, and no clock or unseeded
 * randomness. The
 * function is left in sloppy mode, as node:vm runs it, since an ES
 * module would make the component's code strict.
 */
export function libraryModules(
  versions: Versions,
): Record<string, LoaderModule> {
  const modules: Record<string, LoaderModule> = {};
  const imports: string[] = [];
  const entries: string[] = [];
  let n = 0;
  for (const [version, components] of Object.entries(versions)) {
    const named: string[] = [];
    for (const [name, code] of Object.entries(components)) {
      // A data entry's name, "data:coasts", has a colon, which no
      // module path takes; a component's or module's has no dot.
      const path = `lib/v${version}/${name.replace(":", ".")}.cjs`;
      // Code compiled before ** was lowered is lowered as it loads.
      const run = isDataName(name) ? code : lowerPowers(code);
      modules[path] = {
        cjs: `module.exports = function (module, exports, require, Math, Date, setTimeout, setInterval) {\n${run}\n};`,
      };
      imports.push(`import m${n} from ${JSON.stringify(`./${path}`)};`);
      named.push(`[${JSON.stringify(name)}, m${n}]`);
      n++;
    }
    entries.push(`[${Number(version)}, [${named.join(", ")}]]`);
  }
  modules[LIBS_MODULE] =
    `${imports.join("\n")}\nexport default [${entries.join(", ")}];\n`;
  return modules;
}

/**
 * A stable id for an isolate holding these versions, under one engine
 * build: a different build must not reuse an isolate of the last one.
 */
export async function versionsId(
  versions: Versions,
  build: string,
): Promise<string> {
  const canonical = JSON.stringify(
    Object.entries(versions)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([v, components]) => [
        Number(v),
        Object.entries(components).sort(([a], [b]) => (a < b ? -1 : 1)),
      ]),
  );
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${build}\u0000${canonical}`),
  );
  return `engine-${[...new Uint8Array(bytes).slice(0, 12)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
