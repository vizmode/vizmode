/**
 * The harness Worker as Node sees it: an Engine that runs jobs in the
 * Dynamic Worker path, and the rasterizer and compiler isolates. The
 * hop from Node to the harness is JSON over HTTP, which only the tests
 * take; a Durable Object would pass the same jobs by RPC.
 */

import type {
  CompileDiagnostic,
  DrawJob,
  Engine,
  EngineAnswers,
  EngineCalls,
  EngineTransport,
  ValidateJob,
} from "@vizmode/core";
import { createHash } from "node:crypto";
import { RemoteEngine } from "@vizmode/core";
import { wire } from "../src/engine/wire.ts";

/** A call to the harness, and how long it took from either side. */
export interface Timing {
  /** As Node saw it, HTTP and JSON included. */
  readonly wall: number;
  /** As the harness saw the call into the isolate. */
  readonly inner: number;
  /** The request's size, in bytes. */
  readonly bytes: number;
}

/**
 * Which isolate a call reaches: the cached one (undefined), a new one
 * each time (""), or one named, made on its first call.
 */
export type Fresh = string | undefined;

type VersionMap = Readonly<Record<number, Readonly<Record<string, string>>>>;

export class Harness {
  readonly base: string;
  /** The timing of every call, in order, for the measurements. */
  readonly timings: { readonly what: string; readonly timing: Timing }[] = [];
  /**
   * The cached engine isolates the calls have reached, by a digest of
   * their versions, as the harness names each (engine/isolates.ts):
   * workerd keeps every one, about 100 MB each, for as long as it runs.
   */
  readonly isolates = new Set<string>();

  constructor(base: string) {
    this.base = base;
  }

  async #post(
    what: string,
    path: string,
    fresh: Fresh,
    body: string,
  ): Promise<{ res: Response; timing: Timing }> {
    const query =
      fresh === undefined ? "" : `?fresh=${encodeURIComponent(fresh)}`;
    const t0 = performance.now();
    const res = await fetch(`${this.base}${path}${query}`, {
      method: "POST",
      body,
    });
    const bytes = new Uint8Array(await res.arrayBuffer());
    const wall = performance.now() - t0;
    if (!res.ok) {
      throw new Error(
        `${path}: ${res.status} ${new TextDecoder().decode(bytes)}`,
      );
    }
    const timing = {
      wall,
      inner: Number(res.headers.get("x-ms") ?? NaN),
      bytes: Buffer.byteLength(body),
    };
    this.timings.push({ what, timing });
    return { res: new Response(bytes, { headers: res.headers }), timing };
  }

  /** Calls an engine method with the versions a job names. */
  async engine<T>(
    method: "ping" | "warm" | keyof EngineCalls,
    versions: VersionMap,
    job?: unknown,
    fresh?: Fresh,
  ): Promise<{ out: T; timing: Timing }> {
    if (fresh === undefined) {
      this.isolates.add(
        createHash("sha256").update(JSON.stringify(versions)).digest("hex"),
      );
    }
    const { res, timing } = await this.#post(
      `engine ${method}`,
      `/engine/${method}`,
      fresh,
      wire({ versions, job }),
    );
    return { out: (await res.json()) as T, timing };
  }

  async png(
    svg: string,
    fresh?: Fresh,
  ): Promise<{ png: Uint8Array; timing: Timing }> {
    const { res, timing } = await this.#post("raster", "/raster", fresh, svg);
    return { png: new Uint8Array(await res.arrayBuffer()), timing };
  }

  /** The size of resvg's WebAssembly memory in a rasterizer isolate. */
  async rasterMemory(fresh?: Fresh): Promise<number> {
    const { res } = await this.#post(
      "raster memory",
      "/raster/memory",
      fresh,
      "",
    );
    return (await res.json()) as number;
  }

  async compile(
    name: string,
    source: string,
    fresh?: Fresh,
  ): Promise<{
    out: { code: string } | { errors: readonly CompileDiagnostic[] };
    timing: Timing;
  }> {
    const { res, timing } = await this.#post(
      "compile",
      "/compile",
      fresh,
      JSON.stringify({ name, source }),
    );
    return {
      out: (await res.json()) as
        | { code: string }
        | { errors: readonly CompileDiagnostic[] },
      timing,
    };
  }

  async probe(fresh?: Fresh): Promise<Timing> {
    return (await this.#post("probe", "/probe/core", fresh, "")).timing;
  }

  /** The probe that imports core as a Durable Object does now. */
  async probeHosted(fresh?: Fresh): Promise<Timing> {
    return (await this.#post("probe", "/probe/hosted", fresh, "")).timing;
  }

  /**
   * An Engine whose jobs run in the harness's engine isolates, as the
   * service's run (core's RemoteEngine): libraries folded from
   * manifests, hooks answered there, every evaluation a job.
   *
   * Each call carries every version up to the latest the session has,
   * as the service sends them: versions only grow, so one isolate
   * serves all of a session's jobs.
   *
   * `offset` renumbers versions, so that several stories' versions can
   * share one isolate without colliding, to measure an isolate that
   * serves many, given all their versions as `versions` so that every
   * call names the same isolate; `fresh` names the isolate.
   */
  engineFor(
    options: { fresh?: Fresh; offset?: number; versions?: VersionMap } = {},
  ): Engine {
    const offset = options.offset ?? 0;
    const shift = (v: number) => (v === 0 ? 0 : v + offset);
    const transport: EngineTransport = {
      call: async (method, versions, job) => {
        const given =
          options.versions ??
          Object.fromEntries(
            Object.entries(versions).map(([v, c]) => [shift(Number(v)), c]),
          );
        return (
          await this.engine<EngineAnswers[typeof method]>(
            method,
            given,
            offset === 0 ? job : moved(method, job, shift),
            options.fresh,
          )
        ).out;
      },
    };
    return new RemoteEngine(transport, { build: "harness" });
  }
}

/** A call with every version it names renumbered. */
function moved<M extends keyof EngineCalls>(
  method: M,
  job: EngineCalls[M],
  shift: (v: number) => number,
): EngineCalls[M] {
  const j: EngineCalls[keyof EngineCalls] = job;
  let out: unknown;
  switch (method) {
    case "manifest":
      out = { version: shift((j as EngineCalls["manifest"]).version) };
      break;
    case "hooks":
      out = {
        calls: (j as EngineCalls["hooks"]).calls.map((c) => ({
          ...c,
          version: shift(c.version),
        })),
      };
      break;
    case "validate": {
      const v = j as ValidateJob;
      out = { ...v, library: shift(v.library) };
      break;
    }
    case "warnings": {
      const w = j as EngineCalls["warnings"];
      out = {
        ...w,
        states: w.states.map((s) => ({ ...s, library: shift(s.library) })),
      };
      break;
    }
    case "readout": {
      const r = j as EngineCalls["readout"];
      out = {
        ...r,
        library: { ...r.library, version: shift(r.library.version) },
      };
      break;
    }
    default: {
      const d = j as DrawJob;
      out = {
        ...d,
        ...(d.chapters === undefined
          ? {}
          : {
              chapters: d.chapters.map((c) => ({
                ...c,
                library: shift(c.library),
              })),
            }),
        tiles: d.tiles.map((t) =>
          "state" in t ? { ...t, library: shift(t.library) } : t,
        ),
      };
    }
  }
  return out as EngineCalls[M];
}
