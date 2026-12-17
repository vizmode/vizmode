/**
 * Loads compiled components into a separate V8 context.
 *
 * The context has no clock and no unseeded randomness, so a component
 * cannot be non-deterministic by accident, and it can import nothing but
 * "vizmode" and the session's own modules (linkLibrary). Module bodies
 * run under a time limit.
 */

import vm from "node:vm";
import type { ModuleLoader } from "@vizmode/core";
import { lowerPowers } from "@vizmode/core";
import type { Library } from "@vizmode/scene";
import {
  componentMath,
  isDataName,
  linkLibrary,
  refillLoopBudget,
} from "@vizmode/scene";

/**
 * Math as a component sees it, as the engine's isolate gives it: random
 * refused, and the scene's own transcendental functions (libm.ts).
 */
const COMPONENT_MATH = componentMath();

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
    return linkLibrary(modules, (name, code, require) => {
      const module = { exports: {} as Record<string, unknown> };
      this.#context.module = module;
      this.#context.exports = module.exports;
      this.#context.require = require;
      this.#context.Math = COMPONENT_MATH;
      // Module bodies run guarded loops too (esbuild's helpers have one).
      refillLoopBudget();
      // Each module runs inside its own function, so its top-level
      // declarations stay its own. Run at the context's top level, a
      // "const" becomes a global of the shared context, and loading the
      // same module twice (check, then commit) collides with itself.
      // Code compiled before ** was lowered is lowered as it loads.
      const run = isDataName(name) ? code : lowerPowers(code);
      vm.runInContext(
        `(function (module, exports, require, Math) {\n${run}\n})(module, exports, require, Math);`,
        this.#context,
        { filename: `${name}.js`, timeout: LOAD_TIMEOUT, lineOffset: -1 },
      );
      return module.exports;
    });
  }
}

function quietConsole(): Record<string, () => void> {
  const none = () => undefined;
  return { log: none, info: none, warn: none, error: none, debug: none };
}
