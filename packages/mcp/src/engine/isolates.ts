/**
 * The Dynamic Workers the service runs untrusted or heavy work in: the
 * engine (one per session's set of library versions), the rasterizer,
 * the compiler, and the exporter of standalone pages. Each is loaded
 * through the Worker Loader with no network and no bindings.
 *
 * Their code comes from Data modules, not Text modules. A Text module
 * is a JavaScript string the loading Worker holds for as long as it
 * runs, the engine's 12 MB of it included, in every isolate that loads
 * the Worker: each Durable Object's among them. A Data module is bytes
 * outside the JavaScript heap, decoded to a string only while the
 * Worker Loader takes an isolate's code, when one is first made. The
 * bundles are ASCII (scripts/build.ts), so that string is one byte a
 * character.
 */

import type {
  CompileDiagnostic,
  StoryBundle,
  Compiler,
  EngineAnswers,
  EngineCalls,
  EngineTransport,
  Rasterizer,
  Versions,
} from "@vizmode/core/hosted";
import lockupSvg from "../../../../brand/mark/lockup-dark.svg";
import interDisplay from "../../../../brand/fonts/InterDisplay-SemiBold.woff2";
import type { CardFacts } from "../card/card.ts";
import cardCode from "../../dist/card.isolate.js";
import compilerCode from "../../dist/compiler.isolate.js";
import engineCode from "../../dist/engine.isolate.js";
import builds from "../../dist/builds.txt";
import exporterCode from "../../dist/exporter.isolate.js";
import harfbuzzWasm from "../../dist/harfbuzz.wasm.bin";
import rasterCode from "../../dist/raster.isolate.js";
import resvgWasm from "../../dist/resvg.wasm.bin";
import interBold from "../../../scene/fonts/Inter-Bold.ttf";
import interItalic from "../../../scene/fonts/Inter-Italic.ttf";
import interRegular from "../../../scene/fonts/Inter-Regular.ttf";
import interSemiBold from "../../../scene/fonts/Inter-SemiBold.ttf";
import monoBold from "../../../scene/fonts/JetBrainsMono-Bold.ttf";
import monoRegular from "../../../scene/fonts/JetBrainsMono-Regular.ttf";
import cmBold from "../../../scene/fonts/NewCM10-Bold.otf";
import cmBook from "../../../scene/fonts/NewCM10-Book.otf";
import cmItalic from "../../../scene/fonts/NewCM10-BookItalic.otf";
import { libraryModules, versionsId } from "../modules.ts";

const COMPATIBILITY_DATE = "2026-11-20";

/** What the build made, by isolate: a digest of each one's code. */
export const BUILDS: {
  readonly engine: string;
  readonly raster: string;
  readonly compiler: string;
  readonly exporter: string;
  readonly card: string;
  readonly viewer?: string;
} = JSON.parse(builds) as typeof BUILDS;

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

/** RPC methods of the isolates, as the service calls them. */
export interface EngineRpc {
  ping(): Promise<{ versions: number[] }>;
  warm(): Promise<void>;
  call<M extends keyof EngineCalls>(
    method: M,
    job: EngineCalls[M],
  ): Promise<EngineAnswers[M]>;
}
interface RasterRpc {
  png(svg: string): Promise<Uint8Array>;
  memory(): Promise<number>;
}
interface ExporterRpc {
  page(template: ArrayBuffer, bundle: StoryBundle): Promise<Uint8Array>;
  memory(): Promise<number>;
}
interface CarderRpc {
  png(facts: CardFacts, poster: Uint8Array): Promise<Uint8Array>;
  memory(): Promise<number>;
}
interface CompilerRpc {
  compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }>;
}

/** The fonts as the engine and exporter isolates take them, as modules. */
function fontModules(): Record<string, { data: ArrayBuffer }> {
  return Object.fromEntries(
    Object.entries(FONTS).map(([file, data]) => [`fonts/${file}`, { data }]),
  );
}

function text(data: ArrayBuffer): string {
  return new TextDecoder().decode(data);
}

/**
 * The engine isolate for a set of library versions. Its id is a digest
 * of the build and the versions' code, so the same versions always name
 * the same isolate and a new version names a new one. `name` may name a
 * fresh one instead, as the measurements do for a cold start.
 *
 * Versions with components of their own are also kept to `scope`, the
 * person whose story it is: a component is anyone's code, and what it
 * keeps in its module or on globalThis lives as long as the isolate,
 * so an isolate shared by two people's stories with the same library,
 * as a fork's is with its original, let one person's component read
 * what the other's beats passed it. The standard components alone,
 * VizMode's own code, keep nothing between calls, and are shared.
 */
export async function engine(
  loader: WorkerLoader,
  versions: Versions,
  name?: string,
  scope?: string,
): Promise<EngineRpc> {
  const id = name ?? (await engineId(versions, scope));
  const worker = loader.get(id, () => ({
    compatibilityDate: COMPATIBILITY_DATE,
    mainModule: "engine.js",
    modules: {
      "engine.js": text(engineCode),
      ...libraryModules(versions),
      ...fontModules(),
    },
    globalOutbound: null,
  }));
  return worker.getEntrypoint() as unknown as EngineRpc;
}

/**
 * The id of the engine isolate for these versions, run for `scope`: one
 * per person once any version has a component of its own (engine).
 */
export async function engineId(
  versions: Versions,
  scope?: string,
): Promise<string> {
  const id = await versionsId(versions, BUILDS.engine);
  const own = Object.values(versions).some((v) => Object.keys(v).length > 0);
  return own && scope !== undefined ? `${id}-${scope}` : id;
}

/**
 * Engine calls carried to engine isolates by RPC, for `scope`, the
 * person whose story makes them (engine).
 */
export function loaderTransport(
  loader: WorkerLoader,
  scope: string,
): EngineTransport {
  return {
    async call(method, versions, job) {
      const rpc = await engine(loader, versions, undefined, scope);
      return rpc.call(method, job);
    },
  };
}

/**
 * resvg's WebAssembly memory only grows, and the limit counts it, so an
 * isolate that has drawn a large picture is replaced once it holds this
 * much (PLAN.md's change 4): the next picture goes to a new one, and
 * the Worker Loader evicts the old, which nothing reaches any more.
 */
export const RASTER_RECYCLE_BYTES = 64 * 1024 * 1024;

/** Rasterizes in resvg's isolate, recycling it past its memory bound. */
export class IsolateRasterizer implements Rasterizer {
  readonly #loader: WorkerLoader;
  readonly #name: string;
  /** Counts the isolates made, to name each new one. */
  generation = 0;

  /** `name` names the first isolate, as the measurements find it by. */
  constructor(loader: WorkerLoader, name = `raster-${BUILDS.raster}`) {
    this.#loader = loader;
    this.#name = name;
  }

  #rpc(): RasterRpc {
    const worker = this.#loader.get(
      this.generation === 0 ? this.#name : `${this.#name}-${this.generation}`,
      () => ({
        compatibilityDate: COMPATIBILITY_DATE,
        mainModule: "raster.js",
        modules: {
          "raster.js": text(rasterCode),
          "resvg.wasm": { wasm: resvgWasm },
        },
        globalOutbound: null,
      }),
    );
    return worker.getEntrypoint() as unknown as RasterRpc;
  }

  async png(svg: string): Promise<Uint8Array> {
    const rpc = this.#rpc();
    const png = await rpc.png(svg);
    if ((await rpc.memory()) > RASTER_RECYCLE_BYTES) {
      this.generation++;
    }
    return png;
  }

  /** resvg's memory in the isolate in use, for the measurements. */
  memory(): Promise<number> {
    return this.#rpc().memory();
  }
}

/** Compiles components with Sucrase, in the compiler isolate. */
export class IsolateCompiler implements Compiler {
  readonly #loader: WorkerLoader;
  readonly #name: string;

  /** `name` names the isolate, as the measurements find it by. */
  constructor(loader: WorkerLoader, name = `compiler-${BUILDS.compiler}`) {
    this.#loader = loader;
    this.#name = name;
  }

  compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }> {
    const worker = this.#loader.get(this.#name, () => ({
      compatibilityDate: COMPATIBILITY_DATE,
      mainModule: "compiler.js",
      modules: { "compiler.js": text(compilerCode) },
      globalOutbound: null,
    }));
    const rpc = worker.getEntrypoint() as unknown as CompilerRpc;
    return rpc.compile(name, source);
  }
}

/**
 * Makes a story's standalone page in its exporter isolate: core's page
 * assembly with the fonts cut to the characters it draws, as the local
 * export makes it (exporter/entry.ts). One isolate per story, as the
 * engine is: making a page holds several strings of its size at once,
 * and two stories exporting together in one isolate would add theirs.
 * HarfBuzz's memory only grows, as resvg's does, so a story's isolate
 * is replaced past the rasterizer's bound.
 */
export class IsolateExporter {
  readonly #loader: WorkerLoader;
  readonly #name: string;
  /** Counts the isolates made, to name each new one. */
  generation = 0;

  constructor(loader: WorkerLoader, storyId: string) {
    this.#loader = loader;
    this.#name = `exporter-${BUILDS.exporter}-${storyId}`;
  }

  #rpc(): ExporterRpc {
    const worker = this.#loader.get(
      this.generation === 0 ? this.#name : `${this.#name}-${this.generation}`,
      () => ({
        compatibilityDate: COMPATIBILITY_DATE,
        mainModule: "exporter.js",
        modules: {
          "exporter.js": text(exporterCode),
          "harfbuzz.wasm": { wasm: harfbuzzWasm },
          ...fontModules(),
        },
        globalOutbound: null,
      }),
    );
    return worker.getEntrypoint() as unknown as ExporterRpc;
  }

  /** The page as UTF-8, from the template's bytes and the story's bundle. */
  async page(template: ArrayBuffer, bundle: StoryBundle): Promise<Uint8Array> {
    const rpc = this.#rpc();
    const page = await rpc.page(template, bundle);
    if ((await rpc.memory()) > RASTER_RECYCLE_BYTES) {
      this.generation++;
    }
    return page;
  }
}

/** Counts the card isolates made, to name each new one. */
let cardGeneration = 0;

/**
 * Draws a story's share card in the card isolate: fontkit with the
 * site's faces, and resvg, with no network (card/entry.ts). One isolate
 * draws every story's cards, replaced past the rasterizer's bound as
 * resvg's memory grows.
 */
export async function drawCard(
  loader: WorkerLoader,
  facts: CardFacts,
  poster: Uint8Array,
): Promise<Uint8Array> {
  const name = `card-${BUILDS.card}`;
  const worker = loader.get(
    cardGeneration === 0 ? name : `${name}-${cardGeneration}`,
    () => ({
      compatibilityDate: COMPATIBILITY_DATE,
      mainModule: "card.js",
      modules: {
        "card.js": text(cardCode),
        "resvg.wasm": { wasm: resvgWasm },
        "lockup.svg": { text: lockupSvg },
        "fonts/InterDisplay-SemiBold.woff2": { data: interDisplay },
        "fonts/Inter-SemiBold.ttf": { data: interSemiBold },
        "fonts/Inter-Regular.ttf": { data: interRegular },
        "fonts/JetBrainsMono-Bold.ttf": { data: monoBold },
      },
      globalOutbound: null,
    }),
  );
  const rpc = worker.getEntrypoint() as unknown as CarderRpc;
  const png = await rpc.png(facts, poster);
  if ((await rpc.memory()) > RASTER_RECYCLE_BYTES) {
    cardGeneration++;
  }
  return png;
}
