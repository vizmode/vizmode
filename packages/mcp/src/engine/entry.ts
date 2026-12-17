/**
 * The engine isolate: a Dynamic Worker holding the scene evaluator, its
 * fonts and MathJax, and one session's library versions, 1 to the
 * latest, which answers engine calls (core's engine.ts and remote.ts)
 * over RPC. It has no network, and one binding: the scripts' fonts
 * (script-fonts.ts), fetched only once a story draws from them, and
 * the catalog's assets, as the anatomy figures, by the same way.
 * Everything else it needs comes in the call or was loaded with it.
 */

import { WorkerEntrypoint } from "cloudflare:workers";
import type { EngineAnswers, EngineCalls } from "@vizmode/core/engine";
import { runCall, withStandard } from "@vizmode/core/engine";
import type { Asset, Library, Shaper } from "@vizmode/scene";
import {
  FONT_FILES,
  createShaper,
  linkLibrary,
  refillLoopBudget,
  assetFile,
  componentMath,
  lazyNamed,
  loadComponents,
  loadDescriptions,
  loadedNames,
  scriptChunkName,
  setAssetLoader,
  takeMissed,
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
import type { ScriptFontsBinding } from "./script-fonts.ts";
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
 * Math as a component sees it: random refused, and the transcendental
 * functions the scene's own, so it draws the same here as in Node
 * (scene's libm.ts).
 */
const SAFE_MATH: Math = componentMath();

/**
 * The player's chunks of the scripts' fonts, by family, as this build
 * of the viewer names them (scripts/build.ts defines it).
 */
declare const __VIZMODE_SCRIPT_CHUNKS__: Readonly<Record<string, string>>;

/** The binding to the scripts' fonts, as the call being answered has it. */
let fontFiles: ScriptFontsBinding | undefined;

// The catalog's assets, as the anatomy figures (scene's catalog.ts),
// each version a story pinned, fetched from R2 through the binding the
// first time a story draws it, and kept in this isolate from then on.
setAssetLoader(async (name, version) => {
  if (fontFiles === undefined) {
    // A failure, so the next job asks again (retryFailed), not an asset
    // there is none of.
    throw new Error("the engine has no way to its assets yet");
  }
  const bytes = await fontFiles.asset(assetFile(name, version));
  return bytes === null
    ? undefined
    : (JSON.parse(new TextDecoder().decode(bytes)) as Asset);
});

// Made on the first job that draws rather than at startup: a startup
// that typesets would count against the isolate's one second to start,
// and a manifest or a hook's answer needs no shaper at all.
let shaper: Promise<Shaper> | undefined;
const libraries = new Map<number, Library>();

function getShaper(): Promise<Shaper> {
  shaper ??= createShaper({
    loadMathEngine: () => import("@vizmode/scene/math-engine"),
    fonts: Object.fromEntries(
      Object.entries(FONT_FILES).map(([face, file]) => [
        face,
        new Uint8Array(FONTS[file]!),
      ]),
    ),
    // A script's fonts, as the players load them: the chunk of each
    // face, fetched the first time a story draws from it and kept in
    // this isolate from then on, so a story in English holds none.
    loadScriptFace: async (fonts, face) => {
      const file = __VIZMODE_SCRIPT_CHUNKS__[scriptChunkName(fonts, face)];
      if (file === undefined || fontFiles === undefined) {
        return null;
      }
      const bytes = await fontFiles.file(`/viewer/lib/${file}`);
      return bytes === null ? null : new Uint8Array(bytes);
    },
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
  const own = linkLibrary(new Map(entry?.[1] ?? []), (_name, init, require) => {
    const module = { exports: {} as Record<string, unknown> };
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
    return module.exports;
  });
  lib = withStandard(own);
  libraries.set(version, lib);
  return lib;
}

/** The body plans this isolate's own library versions' code names. */
let ownPlans: string[] | undefined;

/**
 * The body plans a call may draw, loaded before it runs: each stands in
 * the standard library by its name until a story names it, and its
 * module is compiled and run only then (scripts/lazy-plans.ts). A
 * manifest describes them from their descriptions, made at build
 * (loadDescriptions), and loads none; any other call, the plans its job
 * or the library's code names.
 */
function plansFor(method: keyof EngineCalls, job: unknown): string[] {
  if (method === "manifest") {
    return [];
  }
  ownPlans ??= lazyNamed(
    versions
      .flatMap(([, components]) => components.map(([, init]) => String(init)))
      .join("\n"),
  );
  return [...lazyNamed(JSON.stringify(job)), ...ownPlans];
}

export default class Engine extends WorkerEntrypoint<{
  readonly FONTS?: ScriptFontsBinding;
}> {
  /**
   * Answers at once: a load of the isolate, and nothing else. Says the
   * library versions it holds and the body plans it has loaded so far,
   * for the tests and measurements.
   */
  ping(): { versions: number[]; loaded: string[] } {
    return { versions: versions.map(([v]) => v), loaded: loadedNames() };
  }

  /** Makes the shaper, typesetting MathJax's warm-up, and nothing else. */
  async warm(): Promise<void> {
    await getShaper();
  }

  async call<M extends keyof EngineCalls>(
    method: M,
    job: EngineCalls[M],
  ): Promise<EngineAnswers[M]> {
    fontFiles = this.env.FONTS;
    // Each job is a need for whatever failed to load before, a script's
    // fonts or MathJax: tried again now, and never by a clock.
    if (shaper !== undefined) {
      (await shaper).retryFailed();
    }
    if (method === "manifest") {
      await loadDescriptions();
    }
    await loadComponents(plansFor(method, job));
    takeMissed();
    // A plan named only where no job could see it, as a name a
    // component builds, is loaded when it is first asked for, and the
    // call runs again with it: calls are pure, and nothing they made
    // without it is kept.
    for (let tries = 0; ; tries++) {
      const outcome = await runCall(method, job, library, getShaper).then(
        (answer) => ({ answer }),
        (err: unknown) => ({ err }),
      );
      const missed = takeMissed();
      if (missed.length === 0 || tries === 2) {
        if ("err" in outcome) {
          throw outcome.err;
        }
        return outcome.answer;
      }
      await loadComponents(missed);
    }
  }
}
