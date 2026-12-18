/**
 * The harness Worker (wrangler.harness.jsonc): the service's isolates,
 * loaded as the service loads them (engine/isolates.ts), reachable over
 * plain HTTP so that the parity suite and the measurements can drive
 * them from Node. It holds no session and is never deployed: it runs
 * any job it is sent.
 *
 *   POST /engine/{ping,warm}            {versions}       → JSON
 *   POST /engine/<method>               {versions, job}  → JSON
 *   POST /raster                        SVG              → PNG
 *   POST /raster/memory                 resvg's memory   → JSON
 *   POST /compile                       {name, source}   → JSON
 *   POST /review                        {answers}        → JSON
 *   POST /probe/{core,hosted}                            → JSON
 *
 * An engine method is one of core's EngineCalls. `?fresh` loads a new
 * isolate rather than the cached one, to measure a cold start;
 * `?fresh=<name>` names it, so later calls reach the same one. A review
 * is of a story with one picture, and reaches no network: `answers` are what the
 * API would give, turn by turn. Every
 * answer carries `x-ms`, the time the call took as the harness saw it.
 */

import { WorkerEntrypoint, exports as ownExports } from "cloudflare:workers";
import type { EngineCalls, Versions } from "@vizmode/core/hosted";
import { unwire } from "./engine/wire.ts";
import coreProbeCode from "../dist/core-probe.isolate.js";
import hostedProbeCode from "../dist/hosted-probe.isolate.js";
import type { EngineRpc } from "./engine/isolates.ts";
import {
  IsolateCompiler,
  IsolateRasterizer,
  IsolateReviewer,
  engine,
} from "./engine/isolates.ts";
import type { ReviewRequest } from "./reviewer/reviewer.ts";
import { RefusedRequest } from "./reviewer/reviewer.ts";

interface Env {
  readonly LOADER: WorkerLoader;
}

/** An answer of Anthropic's API, as a test recorded it. */
interface RecordedAnswer {
  readonly status: number;
  readonly body: unknown;
}

interface Recorded {
  readonly answers: readonly RecordedAnswer[];
}

/**
 * Anthropic's API as the reviewer's isolate reaches it here: the
 * recorded answer to the turn asked for. It checks what the isolate
 * sends, its address and its key.
 */
export class RecordedApi extends WorkerEntrypoint<Env, Recorded> {
  override async fetch(request: Request): Promise<Response> {
    const { messages } = await request.json<{ messages: unknown[] }>();
    const answer = this.ctx.props.answers[(messages.length - 1) / 2];
    if (
      request.url !== "https://api.anthropic.com/v1/messages" ||
      request.headers.get("authorization") !== `Bearer ${REVIEW_KEY}` ||
      answer === undefined
    ) {
      return Response.json({ asked: request.url }, { status: 400 });
    }
    return Response.json(answer.body, {
      status: answer.status,
      // The SDK waits before it asks again; a test doesn't.
      headers: { "retry-after-ms": "1" },
    });
  }
}

/** The key the harness's reviews are asked with: no key of anyone's. */
const REVIEW_KEY = "the-harness-has-no-key";

interface ProbeRpc {
  ping(): Promise<unknown>;
}

/** Rasterizers by isolate name, so `?fresh=<name>` reaches one again. */
const rasterizers = new Map<string, IsolateRasterizer>();

function rasterizer(env: Env, fresh: string | null): IsolateRasterizer {
  const name = freshName("raster", fresh);
  const key = name ?? "";
  let r = rasterizers.get(key);
  if (r === undefined) {
    r = new IsolateRasterizer(env.LOADER, name);
    rasterizers.set(key, r);
  }
  return r;
}

function freshName(base: string, fresh: string | null): string | undefined {
  return fresh === null
    ? undefined
    : `${base}-${fresh === "" ? crypto.randomUUID() : fresh}`;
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

function probe(
  env: Env,
  name: string,
  code: ArrayBuffer,
  fresh: string | null,
): ProbeRpc {
  const worker = env.LOADER.get(freshName(name, fresh) ?? name, () => ({
    compatibilityDate: "2026-11-20",
    mainModule: `${name}.js`,
    modules: { [`${name}.js`]: new TextDecoder().decode(code) },
    globalOutbound: null,
  }));
  return worker.getEntrypoint() as unknown as ProbeRpc;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const fresh = url.searchParams.get("fresh");
    try {
      const [, area, method] = url.pathname.split("/");
      if (area === "engine" && method !== undefined) {
        const body = unwire(await request.text()) as {
          versions: Versions;
          job?: unknown;
        };
        const rpc: EngineRpc = await engine(
          env.LOADER,
          body.versions,
          freshName("engine", fresh),
        );
        const [out, ms] = await timed(async (): Promise<unknown> => {
          switch (method) {
            case "ping":
              return rpc.ping();
            case "warm":
              return rpc.warm();
            default:
              return rpc.call(
                method as keyof EngineCalls,
                body.job as EngineCalls[keyof EngineCalls],
              );
          }
        });
        return json(out ?? null, ms);
      }
      if (area === "raster") {
        const svg = await request.text();
        const r = rasterizer(env, fresh);
        if (method === "memory") {
          const [bytes, ms] = await timed(() => r.memory());
          return json(bytes, ms);
        }
        const [png, ms] = await timed(() => r.png(svg));
        return new Response(png, {
          headers: { "content-type": "image/png", "x-ms": String(ms) },
        });
      }
      if (area === "compile") {
        const body = await request.json<{ name: string; source: string }>();
        const [out, ms] = await timed(() =>
          new IsolateCompiler(env.LOADER, freshName("compiler", fresh)).compile(
            body.name,
            body.source,
          ),
        );
        return json(out, ms);
      }
      if (area === "review") {
        const { answers } = await request.json<Recorded>();
        const api = (
          ownExports as unknown as {
            RecordedApi(o: { props: Recorded }): Fetcher;
          }
        ).RecordedApi({ props: { answers } });
        const reviewer = new IsolateReviewer(
          env.LOADER,
          { apiKey: REVIEW_KEY, model: "claude-haiku-5-5", effort: "low" },
          { outbound: api, name: `reviewer-${crypto.randomUUID()}` },
        );
        const [out, ms] = await timed(() =>
          reviewer
            .review({
              input: {},
              pictures: [{ label: "the poster", png: new Uint8Array(8) }],
            } as unknown as ReviewRequest)
            .catch((err: unknown) => {
              if (err instanceof RefusedRequest) {
                return { refused: err.message };
              }
              throw err;
            }),
        );
        return json(out, ms);
      }
      if (area === "probe" && (method === "core" || method === "hosted")) {
        const rpc =
          method === "core"
            ? probe(env, "core-probe", coreProbeCode, fresh)
            : probe(env, "hosted-probe", hostedProbeCode, fresh);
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
