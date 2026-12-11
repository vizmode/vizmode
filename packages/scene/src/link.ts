/**
 * Linking a library version: running its compiled modules, each once,
 * and handing each the imports it asks for.
 *
 * A session's library holds components, named in PascalCase, and
 * modules of shared code, named in camelCase: a palette, a projection,
 * a helper several components draw with. A component or module imports
 * a module as "./palette", "vizmode" for the standard kit, and the
 * story's data as "data:coasts" (modules.ts); nothing else. A data
 * entry is JSON, frozen whole, so no component can change what another
 * reads. Each module runs once per library version, the first time
 * something imports it, so every component that imports it shares one
 * copy, and a change to it makes a new version like any other.
 *
 * How a module's code runs differs by host (node:vm locally, the page
 * or an interpreter in a viewer, a preloaded function in a Worker), so
 * the host passes that in; the linking, and its errors, are the same
 * everywhere.
 */

import type { Component } from "./component.ts";
import { isComponent } from "./component.ts";
import { VIZMODE_MODULE } from "./std.ts";
import {
  DATA_PREFIX,
  MODULE_NAME,
  isDataKey,
  isDataName,
  isModuleName,
} from "./modules.ts";

export {
  DATA_NAME,
  DATA_PREFIX,
  MODULE_NAME,
  dataModule,
  isComponentName,
  isDataKey,
  isDataName,
  isModuleName,
  moduleImports,
} from "./modules.ts";

/** What a module asks for its imports with. */
export type Require = (specifier: string) => unknown;

/**
 * Runs one module's code with its own `module`, `exports` and the given
 * `require`, and returns its `module.exports`.
 */
export type RunModule<T> = (name: string, code: T, require: Require) => unknown;

/** An error that already names the library entry it belongs to. */
class LinkError extends Error {}

/**
 * Runs every module of a library version and returns its components.
 * Throws an Error naming the entry when one fails to run, imports what
 * it cannot, imports itself round a cycle, or, being a component, does
 * not export one. With `lenient`, as a viewer loading what the server
 * already checked, an entry that exports no component is skipped.
 */
export function linkLibrary<T>(
  modules: ReadonlyMap<string, T>,
  run: RunModule<T>,
  options: { readonly lenient?: boolean } = {},
): Map<string, Component> {
  const shared = [...modules.keys()].filter(isModuleName);
  const data = [...modules.keys()].filter(isDataName);
  const done = new Map<string, unknown>();
  const loading: string[] = [];
  const load = (name: string): unknown => {
    if (done.has(name)) {
      return done.get(name);
    }
    if (loading.includes(name)) {
      const cycle = [...loading.slice(loading.indexOf(name)), name];
      throw new LinkError(
        `library ${name}: imports itself, through ${cycle.join(" → ")}; move what they share into one module that imports neither`,
      );
    }
    loading.push(name);
    const require: Require = (specifier) => {
      if (specifier === "vizmode") {
        return VIZMODE_MODULE;
      }
      if (specifier.startsWith(DATA_PREFIX)) {
        if (data.includes(specifier)) {
          return load(specifier);
        }
        throw new LinkError(`library ${name}: ${unknownData(specifier, data)}`);
      }
      const own = /^\.\/([A-Za-z0-9_$]+)(?:\.ts)?$/.exec(specifier)?.[1];
      if (own !== undefined && shared.includes(own)) {
        return load(own);
      }
      throw new LinkError(
        `library ${name}: ${unknownImport(specifier, own, shared, modules)}`,
      );
    };
    let exports: unknown;
    try {
      const code = modules.get(name)!;
      if (isDataName(name) && typeof code === "string" && isDataKey(code)) {
        throw new LinkError(
          `library ${name}: its JSON did not come with the library version, only the key it is stored under (${code}); a fault in VizMode`,
        );
      }
      exports = run(name, code, require);
      if (isDataName(name)) {
        exports = deepFreeze(exports);
      }
    } catch (err) {
      throw located(name, err);
    } finally {
      loading.pop();
    }
    done.set(name, exports);
    return exports;
  };
  const components = new Map<string, Component>();
  for (const name of modules.keys()) {
    if (isDataName(name)) {
      // Data is read when a component imports it, and only then.
      continue;
    }
    const exports = load(name);
    if (isModuleName(name)) {
      continue;
    }
    const exported = (exports as { default?: unknown } | null)?.default;
    if (isComponent(exported)) {
      components.set(name, exported);
    } else if (options.lenient !== true) {
      throw new Error(
        `library ${name}: the module must "export default component({ props, render })"; to share helpers rather than draw, name it in camelCase, such as "palette", and import it as "./palette"`,
      );
    }
  }
  return components;
}

/** Why an import names nothing a module may have, and what would. */
function unknownImport(
  specifier: string,
  own: string | undefined,
  shared: readonly string[],
  modules: ReadonlyMap<string, unknown>,
): string {
  const these =
    shared.length === 0
      ? "this session has none"
      : `this session's: ${shared.map((m) => `"./${m}"`).join(", ")}`;
  if (own !== undefined && modules.has(own)) {
    return `imports "${specifier}", which is a component; components are drawn with use("${own}", props), and only modules of shared code, named in camelCase, are imported`;
  }
  if (own !== undefined) {
    return `imports "${specifier}", but there is no module "${own}" in the library (${these}); add it to the beat's "library" under that name`;
  }
  if (MODULE_NAME.test(specifier) && shared.includes(specifier)) {
    return `imports "${specifier}"; import a session module by its path, "./${specifier}"`;
  }
  return `imports "${specifier}", but components can import only from "vizmode", the session's own modules (${these}) and its data, "data:<name>"`;
}

/** Why an import of data names none the story holds, and which it does. */
function unknownData(specifier: string, data: readonly string[]): string {
  const asked = specifier.slice(DATA_PREFIX.length);
  const held =
    data.length === 0
      ? "the story holds no data"
      : `the story's data: ${data.map((d) => d.slice(DATA_PREFIX.length)).join(", ")}`;
  return `imports "${specifier}", but the story holds no data "${asked}" (${held}); send it in the beat's "data": {"${asked}": …}, or import one it holds`;
}

/** A value and everything in it, frozen, so no reader changes it for another. */
function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value)) {
      deepFreeze(v);
    }
  }
  return value;
}

/** An error from running a module, as the author should read it. */
function located(name: string, err: unknown): Error {
  if (err instanceof LinkError) {
    return err;
  }
  const message = (err as { message?: unknown } | null)?.message;
  const text = typeof message === "string" ? message : String(err);
  return new LinkError(
    text.startsWith(`library ${name}:`) ? text : `library ${name}: ${text}`,
  );
}
