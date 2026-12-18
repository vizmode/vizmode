/**
 * The Dynamic Workers the service runs untrusted or heavy work in: the
 * engine (one per session's set of library versions), the rasterizer,
 * the compiler, the exporter of standalone pages, the share card's
 * drawer and the reviewer. Each is loaded through the Worker Loader
 * with no network and no bindings, but the reviewer, which asks
 * Anthropic's API.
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
import { exports as workerExports } from "cloudflare:workers";
import { WorkLimit, tooMuchWork } from "@vizmode/core/hosted";
import lockupSvg from "../../../../brand/kit/svg/vizmode-lockup-dark.svg";
import interDisplay from "../../../../brand/fonts/InterDisplay-SemiBold.woff2";
import type { CardFacts } from "../card/card.ts";
import type {
  ReviewAnswer,
  ReviewOutcome,
  ReviewRequest,
  Reviewer,
} from "../reviewer/reviewer.ts";
import { RefusedRequest } from "../reviewer/reviewer.ts";
import type { AnthropicReviewerOptions } from "../reviewer/reviewer-anthropic.ts";
import { unpack } from "./modules.ts";
import cardCode from "../../dist/card.isolate.js";
import compilerCode from "../../dist/compiler.isolate.js";
import builds from "../../dist/builds.txt";
import engineModules from "../../dist/engine.modules.bin";
import exporterCode from "../../dist/exporter.isolate.js";
import harfbuzzWasm from "../../dist/harfbuzz.wasm.bin";
import rasterCode from "../../dist/raster.isolate.js";
import reviewerCode from "../../dist/reviewer.isolate.js";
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
import type { ScriptFontsBinding } from "./script-fonts.ts";

const COMPATIBILITY_DATE = "2026-11-20";

/** What the build made, by isolate: a digest of each one's code. */
export const BUILDS: {
  readonly engine: string;
  readonly raster: string;
  readonly compiler: string;
  readonly exporter: string;
  readonly card: string;
  readonly reviewer: string;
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
  ping(): Promise<{ versions: number[]; loaded: string[] }>;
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
type ReviewerOptions = Pick<
  AnthropicReviewerOptions,
  "apiKey" | "model" | "effort"
>;
interface ReviewerRpc {
  review(
    options: ReviewerOptions,
    request: ReviewRequest,
  ): Promise<ReviewAnswer>;
}
interface CompilerRpc {
  compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }>;
}

/**
 * The binding the engine and exporter isolates fetch the scripts' fonts
 * through, only once a story draws from them (script-font-files.ts):
 * this Worker's own ScriptFontFiles entrypoint, where it exports one
 * (worker.ts and harness.ts do).
 */
function scriptFonts(): { FONTS?: ScriptFontsBinding } {
  const own = (
    workerExports as unknown as Record<string, unknown> | undefined
  )?.["ScriptFontFiles"] as
    | ((options: { props: object }) => ScriptFontsBinding)
    | undefined;
  return own === undefined ? {} : { FONTS: own({ props: {} }) };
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
  cpuMs?: number,
): Promise<EngineRpc> {
  const id = name ?? (await engineId(versions, scope));
  const worker = loader.get(id, () => ({
    compatibilityDate: COMPATIBILITY_DATE,
    mainModule: "engine.js",
    modules: {
      // Its entry and the chunks it imports when first needed, a body
      // plan's or MathJax's fonts (scripts/lazy-plans.ts).
      ...unpack(engineModules),
      ...libraryModules(versions),
      ...fontModules(),
    },
    env: scriptFonts(),
    globalOutbound: null,
    ...limited(cpuMs),
  }));
  return worker.getEntrypoint() as unknown as EngineRpc;
}

/**
 * The CPU one call into each isolate may use, in ms, set well above the
 * longest each kind of call took over the stories on disk (2026-12-08;
 * notebooks/security.md, "MCP service and costs"):
 *
 * - engine: a beat's check, 5.5 s at most in workerd (measure.ts's
 *   budget phase; a frame 0.5 s, a film of 24 frames 0.8 s), so about
 *   five times that, for slower machines and larger beats;
 * - compiler: a component, 16 ms at most;
 * - exporter: a story's page, 0.15 s at most in node (export-cpu.ts),
 *   for stories of 15 MB pages.
 *
 * Past it the isolate stops the call, and the model is told the work
 * was too heavy (core's WorkLimit), never that VizMode failed; nothing
 * it asked is changed. Without a limit an isolate runs to the
 * platform's, and one person's heavy check holds the shared standard
 * engine from everyone else's on the machine.
 */
export const CPU_MS = {
  engine: 30_000,
  compiler: 2_000,
  exporter: 10_000,
} as const;

/** What a test's job names to be ended as past its limit (loaderTransport). */
export const OVERRUN = "ENGINE-OVERRUN";

function limited(cpuMs: number | undefined): {
  limits?: { cpuMs: number };
} {
  return cpuMs === undefined ? {} : { limits: { cpuMs } };
}

/**
 * How the platform ends a call past its CPU limit: workerd's "Worker
 * exceeded CPU time limit." (and "exceededCpu", its outcome's name).
 * workerd does not enforce the limit locally, so the words are taken
 * from its source rather than seen here; a call ended otherwise is told
 * as a fault, as before.
 */
export const OVER_CPU = /exceeded CPU|CPU time limit|exceededCpu/i;

/**
 * The error a call stopped at its CPU limit ends in, as the model is
 * told it (core's WorkLimit), or the error as it was.
 */
export function overLimit(err: unknown, doing: string, cpuMs: number): unknown {
  const message = err instanceof Error ? err.message : String(err);
  return OVER_CPU.test(message)
    ? new WorkLimit(tooMuchWork(doing, Math.round(cpuMs / 100) / 10), {
        cause: err,
      })
    : err;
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
 * person whose story makes them (engine), each limited to `cpuMs`.
 * With `overrun`, a test's, a job that names "ENGINE-OVERRUN" ends as
 * one past the limit would.
 */
export function loaderTransport(
  loader: WorkerLoader,
  scope: string,
  o: { readonly cpuMs: number; readonly overrun?: boolean },
): EngineTransport {
  const { cpuMs } = o;
  return {
    async call(method, versions, job) {
      const rpc = await engine(loader, versions, undefined, scope, cpuMs);
      try {
        if (o.overrun === true && JSON.stringify(job).includes(OVERRUN)) {
          throw new Error("Worker exceeded CPU time limit.");
        }
        return await rpc.call(method, job);
      } catch (err) {
        throw overLimit(err, "Drawing or checking this", cpuMs);
      }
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
    let png: Uint8Array;
    try {
      png = await rpc.png(svg);
    } catch (err) {
      // A panic in resvg traps its WebAssembly ("unreachable") midway,
      // leaving whatever it had taken of its memory taken, so the next
      // picture goes to a new isolate. The session tells the model what
      // could not be drawn (core's Undrawn).
      this.generation++;
      throw err;
    }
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
  readonly #cpuMs: number | undefined;

  /**
   * `name` names the isolate, as the measurements find it by; each
   * compile may use `cpuMs` of CPU, or the platform's limit without one.
   */
  constructor(
    loader: WorkerLoader,
    name = `compiler-${BUILDS.compiler}`,
    cpuMs?: number,
  ) {
    this.#loader = loader;
    this.#name = name;
    this.#cpuMs = cpuMs;
  }

  async compile(
    name: string,
    source: string,
  ): Promise<{ code: string } | { errors: readonly CompileDiagnostic[] }> {
    const worker = this.#loader.get(this.#name, () => ({
      compatibilityDate: COMPATIBILITY_DATE,
      mainModule: "compiler.js",
      modules: { "compiler.js": text(compilerCode) },
      globalOutbound: null,
      ...limited(this.#cpuMs),
    }));
    const rpc = worker.getEntrypoint() as unknown as CompilerRpc;
    try {
      return await rpc.compile(name, source);
    } catch (err) {
      throw overLimit(err, `Compiling ${name}`, this.#cpuMs ?? 0);
    }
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
  readonly #cpuMs: number | undefined;
  /** Counts the isolates made, to name each new one. */
  generation = 0;

  /** Each page may use `cpuMs` of CPU, or the platform's limit without one. */
  constructor(loader: WorkerLoader, storyId: string, cpuMs?: number) {
    this.#loader = loader;
    this.#name = `exporter-${BUILDS.exporter}-${storyId}`;
    this.#cpuMs = cpuMs;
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
        env: scriptFonts(),
        globalOutbound: null,
        ...limited(this.#cpuMs),
      }),
    );
    return worker.getEntrypoint() as unknown as ExporterRpc;
  }

  /** The page as UTF-8, from the template's bytes and the story's bundle. */
  async page(template: ArrayBuffer, bundle: StoryBundle): Promise<Uint8Array> {
    const rpc = this.#rpc();
    let page: Uint8Array;
    try {
      page = await rpc.page(template, bundle);
    } catch (err) {
      throw overLimit(err, "Making the story's page", this.#cpuMs ?? 0);
    }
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

/** Asks Claude for a verdict in the reviewer isolate (reviewer/entry.ts). */
export class IsolateReviewer implements Reviewer {
  readonly model: string;
  readonly #loader: WorkerLoader;
  readonly #options: ReviewerOptions;
  readonly #outbound: Fetcher | null | undefined;
  readonly #name: string;

  /**
   * `outbound` answers the isolate's requests in place of the network,
   * or null refuses them; `name` names the isolate, as a test's own.
   */
  constructor(
    loader: WorkerLoader,
    options: ReviewerOptions,
    o: { readonly outbound?: Fetcher | null; readonly name?: string } = {},
  ) {
    this.model = options.model;
    this.#loader = loader;
    this.#options = options;
    this.#outbound = o.outbound;
    this.#name = o.name ?? `reviewer-${BUILDS.reviewer}`;
  }

  async review(request: ReviewRequest): Promise<ReviewOutcome> {
    const outbound = this.#outbound;
    const worker = this.#loader.get(this.#name, () => ({
      compatibilityDate: COMPATIBILITY_DATE,
      mainModule: "reviewer.js",
      modules: { "reviewer.js": text(reviewerCode) },
      ...(outbound === undefined ? {} : { globalOutbound: outbound }),
    }));
    const rpc = worker.getEntrypoint() as unknown as ReviewerRpc;
    const answer = await rpc.review(this.#options, request);
    if ("refused" in answer) {
      throw new RefusedRequest(answer.refused);
    }
    return answer.outcome;
  }
}
