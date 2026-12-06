/**
 * Loads compiled components into a separate V8 context.
 *
 * The context has no clock and no unseeded randomness, so a component
 * cannot be non-deterministic by accident, and it can import nothing but
 * "vizmode". Module bodies run under a time limit.
 */

import vm from "node:vm";
import type { ModuleLoader } from "@vizmode/core";
import type { Component, Library } from "@vizmode/scene";
import { VIZMODE_MODULE, isComponent, refillLoopBudget } from "@vizmode/scene";

const PRELUDE = `
  Math.random = () => { throw new Error("Math.random is not allowed in a component; use ctx.random(seed)"); };
  globalThis.Date = undefined;
  globalThis.setTimeout = undefined;
  globalThis.setInterval = undefined;
`;

/** How long a module body may run while loading, in milliseconds. */
const LOAD_TIMEOUT = 1000;

export class VmLoader implements ModuleLoader {
  readonly #context: vm.Context;

  constructor() {
    this.#context = vm.createContext({ console: quietConsole() });
    vm.runInContext(PRELUDE, this.#context);
  }

  load(modules: ReadonlyMap<string, string>): Library {
    const lib = new Map<string, Component>();
    for (const [name, code] of modules) {
      const module = { exports: {} as Record<string, unknown> };
      const require = (specifier: string): unknown => {
        if (specifier === "vizmode") {
          return VIZMODE_MODULE;
        }
        throw new Error(
          `library ${name}: imports "${specifier}", but components can import only from "vizmode"`,
        );
      };
      this.#context.module = module;
      this.#context.exports = module.exports;
      this.#context.require = require;
      try {
        // Module bodies run guarded loops too (esbuild's helpers have one).
        refillLoopBudget();
        // Each module runs inside its own function, so its top-level
        // declarations stay its own. Run at the context's top level, a
        // "const" becomes a global of the shared context, and loading the
        // same module twice (check, then commit) collides with itself.
        vm.runInContext(
          `(function (module, exports, require) {\n${code}\n})(module, exports, require);`,
          this.#context,
          { filename: `${name}.js`, timeout: LOAD_TIMEOUT, lineOffset: -1 },
        );
      } catch (err) {
        const message = (err as { message?: unknown }).message;
        const text = typeof message === "string" ? message : String(err);
        throw new Error(
          text.startsWith(`library ${name}:`)
            ? text
            : `library ${name}: ${text}`,
        );
      }
      const exported = module.exports.default;
      if (!isComponent(exported)) {
        throw new Error(
          `library ${name}: the module must "export default component({ props, render })"`,
        );
      }
      lib.set(name, exported);
    }
    return lib;
  }
}

function quietConsole(): Record<string, () => void> {
  const none = () => undefined;
  return { log: none, info: none, warn: none, error: none, debug: none };
}
