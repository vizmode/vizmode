/**
 * The harness Worker as Node sees it: an Engine that runs jobs in the
 * Dynamic Worker path, and the rasterizer and compiler isolates. The
 * hop from Node to the harness is JSON over HTTP, which only the tests
 * take; a Durable Object would pass the same jobs by RPC.
 */

import type {
  Checked,
  CompileDiagnostic,
  DrawJob,
  Drawing,
  Engine,
  Libraries,
  ValidateJob,
} from "@vizmode/core";
import { jobVersions } from "@vizmode/core";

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
    method: "ping" | "warm" | "validate" | "draw",
    versions: VersionMap,
    job?: unknown,
    fresh?: Fresh,
  ): Promise<{ out: T; timing: Timing }> {
    const { res, timing } = await this.#post(
      `engine ${method}`,
      `/engine/${method}`,
      fresh,
      JSON.stringify({ versions, job }),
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

  /**
   * An Engine whose jobs run in the harness's engine isolates.
   *
   * Each job carries every version up to the latest it names, not only
   * those it names: versions only ever grow, so the isolate for a
   * session's latest version serves all its jobs, rather than one
   * isolate per combination a job happens to need.
   *
   * `offset` renumbers versions, so that several stories' versions can
   * share one isolate without colliding, to measure an isolate that
   * serves many, given all their versions as `versions` so that every
   * job names the same isolate; `fresh` names the isolate.
   */
  engineFor(
    options: { fresh?: Fresh; offset?: number; versions?: VersionMap } = {},
  ): Engine {
    const offset = options.offset ?? 0;
    const shift = (v: number) => (v === 0 ? 0 : v + offset);
    const versionsOf = (job: ValidateJob | DrawJob, libraries: Libraries) => {
      if (options.versions !== undefined) {
        return options.versions;
      }
      const latest = Math.max(0, ...jobVersions(job));
      const out: Record<number, Readonly<Record<string, string>>> = {};
      for (let v = 1; v <= latest; v++) {
        out[shift(v)] = libraries.compiled(v);
      }
      return out;
    };
    const moved = <J extends ValidateJob | DrawJob>(job: J): J =>
      offset === 0
        ? job
        : "folded" in job
          ? { ...job, library: shift(job.library) }
          : {
              ...job,
              ...(job.chapters === undefined
                ? {}
                : {
                    chapters: job.chapters.map((c) => ({
                      ...c,
                      library: shift(c.library),
                    })),
                  }),
              tiles: job.tiles.map((t) =>
                "state" in t ? { ...t, library: shift(t.library) } : t,
              ),
            };
    return {
      validate: async (job, libraries) =>
        (
          await this.engine<Checked>(
            "validate",
            versionsOf(job, libraries),
            moved(job),
            options.fresh,
          )
        ).out,
      draw: async (job, libraries) =>
        (
          await this.engine<Drawing>(
            "draw",
            versionsOf(job, libraries),
            moved(job),
            options.fresh,
          )
        ).out,
    };
  }
}
