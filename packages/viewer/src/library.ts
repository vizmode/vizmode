/**
 * Loads a session's compiled components into the page, so the viewer
 * draws exactly what the server validated.
 *
 * In a browser window the page may evaluate code, and components run
 * natively. Inside Claude the view runs under a policy that forbids
 * generating code, so components run in a JavaScript interpreter written
 * in JavaScript instead: slower, but permitted everywhere.
 *
 * Either way components get a Math without randomness and no clock, as
 * on the server.
 */

import type { LibraryVersion } from "@vizmode/core";
import type { Component, Library } from "@vizmode/scene";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  isComponent,
  refillLoopBudget,
} from "@vizmode/scene";
import Sval from "sval";

const DETERMINISTIC_MATH: Math = Object.freeze(
  Object.assign(Object.create(Math) as Math, {
    random: () => {
      throw new Error(
        "Math.random is not allowed in a component; use ctx.random(seed)",
      );
    },
  }),
);

/** How components run here: natively, or in the interpreter. */
export type Execution = "native" | "interpreted";

let execution: Execution | undefined;

/** Whether this page may evaluate code, found out once. */
export function executionMode(): Execution {
  if (execution === undefined) {
    try {
      // oxlint-disable-next-line typescript/no-implied-eval -- probing whether the page may evaluate code
      const probe = new Function("return 1") as () => number;
      execution = probe() === 1 ? "native" : "interpreted";
    } catch {
      execution = "interpreted";
    }
  }
  return execution;
}

const cache = new Map<number, Library>();

export function libraryFor(version: LibraryVersion | undefined): Library {
  if (version === undefined || version.version === 0) {
    return STANDARD_COMPONENTS;
  }
  const hit = cache.get(version.version);
  if (hit !== undefined) {
    return hit;
  }
  const lib = new Map<string, Component>(STANDARD_COMPONENTS);
  for (const [name, code] of Object.entries(version.compiled)) {
    const module = { exports: {} as Record<string, unknown> };
    const require = (specifier: string): unknown => {
      if (specifier === "vizmode") {
        return VIZMODE_MODULE;
      }
      throw new Error(
        `library ${name}: components can import only from "vizmode"`,
      );
    };
    refillLoopBudget();
    if (executionMode() === "native") {
      // oxlint-disable-next-line typescript/no-implied-eval -- running the session's own compiled components is the point
      const run = new Function(
        "module",
        "exports",
        "require",
        "Math",
        "Date",
        code,
      ) as (...args: unknown[]) => void;
      run(module, module.exports, require, DETERMINISTIC_MATH, undefined);
    } else {
      // The module runs as a function of its imports, as it does natively,
      // so its own declarations never collide with them.
      const interpreter = new Sval({
        ecmaVer: "latest",
        sourceType: "script",
        sandBox: true,
      });
      interpreter.import("__vz", {
        module,
        exports: module.exports,
        require,
        Math: DETERMINISTIC_MATH,
      });
      interpreter.run(
        `(function (module, exports, require, Math, Date) {\n${code}\n})(__vz.module, __vz.exports, __vz.require, __vz.Math, undefined);`,
      );
    }
    const exported = module.exports.default;
    if (isComponent(exported)) {
      lib.set(name, exported);
    }
  }
  cache.set(version.version, lib);
  return lib;
}
