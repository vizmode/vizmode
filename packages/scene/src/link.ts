/**
 * Linking a library version: running its compiled modules, each once,
 * and handing each the imports it asks for.
 *
 * A session's library holds components, named in PascalCase, and
 * modules of shared code, named in camelCase: a palette, a projection,
 * a helper several components draw with. A component or module imports
 * a module as "./palette", and "vizmode" for the standard kit; nothing
 * else. Each module runs once per library version, the first time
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

/** A session module's name: a lower-case letter, then letters and digits. */
export const MODULE_NAME = /^[a-z][A-Za-z0-9]*$/;

/** Whether a library entry is a module of shared code, not a component. */
export function isModuleName(name: string): boolean {
  return MODULE_NAME.test(name);
}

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
      exports = run(name, modules.get(name)!, require);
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
  return `imports "${specifier}", but components can import only from "vizmode" and the session's own modules (${these})`;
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

/**
 * The session modules compiled code imports, read from its requires,
 * so a change to a module can be traced to the components it changes.
 */
export function moduleImports(code: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(
    /\brequire\(\s*["']\.\/([a-z][A-Za-z0-9]*)(?:\.ts)?["']\s*\)/g,
  )) {
    out.add(m[1]!);
  }
  return [...out];
}
