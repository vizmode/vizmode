/**
 * The engine isolate: a Dynamic Worker holding the scene evaluator, its
 * fonts and MathJax, and one session's library versions, 1 to the
 * latest, which answers engine calls (core's engine.ts and remote.ts)
 * over RPC. It has no network and no bindings; everything it needs
 * comes in the call or was loaded with it.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { EngineAnswers, EngineCalls } from "@vizmode/core/engine";
import { runCall, withStandard } from "@vizmode/core/engine";
import type { Component, Library, Shaper } from "@vizmode/scene";
import {
  FONT_FILES,
  VIZMODE_MODULE,
  createShaper,
  isComponent,
  refillLoopBudget,
} from "@vizmode/scene";
import interBold from "./fonts/Inter-Bold.ttf";
import interItalic from "./fonts/Inter-Italic.ttf";
import interRegular from "./fonts/Inter-Regular.ttf";
import interSemiBold from "./fonts/Inter-SemiBold.ttf";
import monoBold from "./fonts/JetBrainsMono-Bold.ttf";
import monoRegular from "./fonts/JetBrainsMono-Regular.ttf";
import cmBold from "./fonts/NewCM10-Bold.otf";
import cmBook from "./fonts/NewCM10-Book.otf";
import cmItalic from "./fonts/NewCM10-BookItalic.otf";
import versions from "./libs.js";
import { MATH_FONTS } from "vizmode:math-fonts";

const FONTS: Readonly<Record<string, ArrayBuffer>> = {
  "Inter-Regular.ttf": interRegular,
  "Inter-Italic.ttf": interItalic,
  "Inter-SemiBold.ttf": interSemiBold,
  "Inter-Bold.ttf": interBold,
  "NewCM10-Book.otf": cmBook,
  "NewCM10-BookItalic.otf": cmItalic,
  "NewCM10-Bold.otf": cmBold,
  "JetBrainsMono-Regular.ttf": monoRegular,
  "JetBrainsMono-Bold.ttf": monoBold,
};

/**
 * Math with a random that refuses, as a component sees it: rendering
 * must give the same picture everywhere, so randomness is seeded.
 */
const SAFE_MATH: Math = Object.create(Math, {
  random: {
    value: () => {
      throw new Error(
        "Math.random is not allowed in a component; use ctx.random(seed)",
      );
    },
  },
}) as Math;

// Made on the first job that draws rather than at startup: a startup
// that typesets would count against the isolate's one second to start,
// and a manifest or a hook's answer needs no shaper at all.
let shaper: Promise<Shaper> | undefined;
const libraries = new Map<number, Library>();

function getShaper(): Promise<Shaper> {
  shaper ??= createShaper({
    fonts: Object.fromEntries(
      Object.entries(FONT_FILES).map(([face, file]) => [
        face,
        new Uint8Array(FONTS[file]!),
      ]),
    ),
    loadMathModule: (specifier) => {
      const name = specifier.split("/").pop()!.replace(/\.js$/, "");
      const load = MATH_FONTS[name];
      return load === undefined
        ? Promise.reject(new Error(`no MathJax font module "${name}"`))
        : load();
    },
  });
  return shaper;
}

/**
 * A library version's components, loaded as the local host loads them,
 * with the same messages when a module fails.
 */
function library(version: number): Library {
  let lib = libraries.get(version);
  if (lib !== undefined) {
    return lib;
  }
  const entry = versions.find(([v]) => v === version);
  if (entry === undefined && version !== 0) {
    throw new Error(
      `this engine was not loaded with library version ${version}`,
    );
  }
  const own = new Map<string, Component>();
  for (const [name, init] of entry?.[1] ?? []) {
    const module = { exports: {} as Record<string, unknown> };
    const require = (specifier: string): unknown => {
      if (specifier === "vizmode") {
        return VIZMODE_MODULE;
      }
      throw new Error(
        `library ${name}: imports "${specifier}", but components can import only from "vizmode"`,
      );
    };
    try {
      refillLoopBudget();
      init(
        module,
        module.exports,
        require,
        SAFE_MATH,
        undefined,
        undefined,
        undefined,
      );
    } catch (err) {
      const message = (err as { message?: unknown }).message;
      const text = typeof message === "string" ? message : String(err);
      throw new Error(
        text.startsWith(`library ${name}:`) ? text : `library ${name}: ${text}`,
      );
    }
    const exported = module.exports["default"];
    if (!isComponent(exported)) {
      throw new Error(
        `library ${name}: the module must "export default component({ props, render })"`,
      );
    }
    own.set(name, exported);
  }
  lib = withStandard(own);
  libraries.set(version, lib);
  return lib;
}

export default class Engine extends WorkerEntrypoint {
  /** Answers at once: a load of the isolate, and nothing else. */
  ping(): { versions: number[] } {
    return { versions: versions.map(([v]) => v) };
  }

  /** Makes the shaper, typesetting MathJax's warm-up, and nothing else. */
  async warm(): Promise<void> {
    await getShaper();
  }

  call<M extends keyof EngineCalls>(
    method: M,
    job: EngineCalls[M],
  ): Promise<EngineAnswers[M]> {
    return runCall(method, job, library, getShaper);
  }
}
