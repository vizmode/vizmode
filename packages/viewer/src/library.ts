/**
 * Loads a session's compiled components into the page. The viewer runs
 * on its own origin, so evaluating the code is allowed. Components get a
 * Math without randomness and no clock, as on the server, so the page
 * draws exactly what the server validated.
 */

import type { LibraryVersion } from "@vizmode/core";
import type { Component, Library } from "@vizmode/scene";
import {
  STANDARD_COMPONENTS,
  VIZMODE_MODULE,
  isComponent,
  refillLoopBudget,
} from "@vizmode/scene";

const DETERMINISTIC_MATH: Math = Object.freeze(
  Object.assign(Object.create(Math) as Math, {
    random: () => {
      throw new Error(
        "Math.random is not allowed in a component; use ctx.random(seed)",
      );
    },
  }),
);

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
    // The page runs on its own origin; running the session's compiled
    // components is what it is for.
    // oxlint-disable-next-line typescript/no-implied-eval
    const run = new Function(
      "module",
      "exports",
      "require",
      "Math",
      "Date",
      code,
    ) as (...args: unknown[]) => void;
    refillLoopBudget();
    run(module, module.exports, require, DETERMINISTIC_MATH, undefined);
    const exported = module.exports.default;
    if (isComponent(exported)) {
      lib.set(name, exported);
    }
  }
  cache.set(version.version, lib);
  return lib;
}
