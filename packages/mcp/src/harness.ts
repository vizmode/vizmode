/**
 * The harness Worker: loads the engine, rasterizer and compiler as
 * Dynamic Workers and runs jobs in them, over plain HTTP, so that the
 * parity suite and the measurements can drive them from Node. It holds
 * no session; vizmode-mcp's Durable Objects will call the same
 * isolates by RPC.
 *
 *   POST /engine/{ping,warm,validate,draw}  {versions, job?}  → JSON
 *   POST /raster                            SVG              → PNG
 *   POST /raster/memory                     resvg's memory   → JSON
 *   POST /compile                           {name, source}   → JSON
 *   POST /probe/core                                         → JSON
 *
 * `?fresh` loads a new isolate rather than the cached one, to measure
 * a cold start; `?fresh=<name>` names it, so later calls reach the same
 * one. Every answer carries `x-ms`, the time the call took as the
 * harness saw it.
 */

import compilerCode from "../dist/compiler.isolate.js";
import coreProbeCode from "../dist/core-probe.isolate.js";
import engineCode from "../dist/engine.isolate.js";
import rasterCode from "../dist/raster.isolate.js";
import resvgWasm from "../dist/resvg.wasm.bin";
import interBold from "../../scene/fonts/Inter-Bold.ttf";
import interItalic from "../../scene/fonts/Inter-Italic.ttf";
import interRegular from "../../scene/fonts/Inter-Regular.ttf";
import interSemiBold from "../../scene/fonts/Inter-SemiBold.ttf";
import monoBold from "../../scene/fonts/JetBrainsMono-Bold.ttf";
import monoRegular from "../../scene/fonts/JetBrainsMono-Regular.ttf";
import cmBold from "../../scene/fonts/NewCM10-Bold.otf";
import cmBook from "../../scene/fonts/NewCM10-Book.otf";
import cmItalic from "../../scene/fonts/NewCM10-BookItalic.otf";
import type { Versions } from "./modules.ts";
import { libraryModules, versionsId } from "./modules.ts";

interface Env {
  readonly LOADER: WorkerLoader;
}

const COMPATIBILITY_DATE = "2026-11-20";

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

/** RPC methods of the isolates, as the harness calls them. */
interface EngineRpc {
  ping(): Promise<unknown>;
  warm(): Promise<unknown>;
  validate(job: unknown): Promise<unknown>;
  draw(job: unknown): Promise<unknown>;
}
interface RasterRpc {
  png(svg: string): Promise<Uint8Array>;
  memory(): Promise<number>;
}
interface CompilerRpc {
  compile(name: string, source: string): Promise<unknown>;
}
interface ProbeRpc {
  ping(): Promise<unknown>;
}

let build: Promise<string> | undefined;

function isolateId(base: string, fresh: string | null): string {
  return fresh === null
    ? base
    : `${base}-${fresh === "" ? crypto.randomUUID() : fresh}`;
}

/**
 * The engine isolate for a set of library versions. It has no network
 * (globalOutbound null) and no bindings: a component can reach nothing.
 */
async function engine(
  env: Env,
  versions: Versions,
  fresh: string | null,
): Promise<EngineRpc> {
  build ??= digest(engineCode);
  const id = await versionsId(versions, await build);
  const worker = env.LOADER.get(isolateId(id, fresh), () => ({
    compatibilityDate: COMPATIBILITY_DATE,
    mainModule: "engine.js",
    modules: {
      "engine.js": engineCode,
      ...libraryModules(versions),
      ...Object.fromEntries(
        Object.entries(FONTS).map(([file, data]) => [
          `fonts/${file}`,
          { data },
        ]),
      ),
    },
    globalOutbound: null,
  }));
  return worker.getEntrypoint() as unknown as EngineRpc;
}

/**
 * A one-module isolate, by a digest of its code: a rebuilt isolate gets
 * a new id, as the Worker Loader requires.
 */
async function isolate<T>(
  env: Env,
  name: string,
  code: string,
  fresh: string | null,
): Promise<T> {
  const id = `${name}-${await digest(code)}`;
  const worker = env.LOADER.get(isolateId(id, fresh), () => ({
    compatibilityDate: COMPATIBILITY_DATE,
    mainModule: `${name}.js`,
    modules: {
      [`${name}.js`]: code,
      ...(name === "raster" ? { "resvg.wasm": { wasm: resvgWasm } } : {}),
    },
    globalOutbound: null,
  }));
  return worker.getEntrypoint() as unknown as T;
}

async function timed<T>(work: () => Promise<T>): Promise<[T, number]> {
  const t0 = Date.now();
  const out = await work();
  return [out, Date.now() - t0];
}

function json(body: unknown, ms: number): Response {
  return new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", "x-ms": String(ms) },
  });
}

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes).slice(0, 8)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const fresh = url.searchParams.get("fresh");
    try {
      const [, area, method] = url.pathname.split("/");
      if (area === "engine") {
        const body = await request.json<{
          versions: Versions;
          job?: unknown;
        }>();
        const rpc = await engine(env, body.versions, fresh);
        const [out, ms] = await timed(async () => {
          switch (method) {
            case "ping":
              return rpc.ping();
            case "warm":
              return rpc.warm();
            case "validate":
              return rpc.validate(body.job);
            case "draw":
              return rpc.draw(body.job);
            default:
              throw new Error(`no engine method "${method}"`);
          }
        });
        return json(out ?? null, ms);
      }
      if (area === "raster") {
        const svg = await request.text();
        const rpc = await isolate<RasterRpc>(env, "raster", rasterCode, fresh);
        if (method === "memory") {
          const [bytes, ms] = await timed(() => rpc.memory());
          return json(bytes, ms);
        }
        const [png, ms] = await timed(() => rpc.png(svg));
        return new Response(png, {
          headers: { "content-type": "image/png", "x-ms": String(ms) },
        });
      }
      if (area === "compile") {
        const body = await request.json<{ name: string; source: string }>();
        const rpc = await isolate<CompilerRpc>(
          env,
          "compiler",
          compilerCode,
          fresh,
        );
        const [out, ms] = await timed(() =>
          rpc.compile(body.name, body.source),
        );
        return json(out, ms);
      }
      if (area === "probe" && method === "core") {
        const rpc = await isolate<ProbeRpc>(
          env,
          "core-probe",
          coreProbeCode,
          fresh,
        );
        const [out, ms] = await timed(() => rpc.ping());
        return json(out, ms);
      }
      return new Response("not found", { status: 404 });
    } catch (err) {
      // The harness is driven by scripts, which want the whole story.
      return new Response(
        err instanceof Error ? (err.stack ?? err.message) : String(err),
        { status: 500 },
      );
    }
  },
} satisfies ExportedHandler<Env>;
