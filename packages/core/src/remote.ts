/**
 * An engine elsewhere, as a session sees it: every job sent whole to an
 * isolate loaded with the session's library versions, and the libraries
 * a fold reads made from manifests (manifest.ts).
 *
 * What it learns is kept in a memo, by keys that name the code it was
 * learned from: a library version's manifest, and each hook's answer.
 * Both are pure functions of the engine's build and the version's
 * compiled modules, so they hold for as long as those do, across
 * restarts of whatever keeps the memo. A Durable Object keeps it in its
 * SQLite storage, which it reads synchronously, as a fold must.
 */

import type {
  Checked,
  DiffersJob,
  DrawJob,
  Nearest,
  NearestJob,
  Picks,
  PicksJob,
  Drawing,
  Engine,
  EngineAnswers,
  EngineCalls,
  Libraries,
  Loaded,
  ReadoutJob,
  ValidateJob,
  WarningsJob,
} from "./jobs.ts";
import { jobVersions } from "./jobs.ts";
import type { HookAnswer, HookAnswers, HookCall } from "./manifest.ts";
import { hookKey, manifestLibrary } from "./manifest.ts";

/** Compiled component modules by library version, then by name. */
export type Versions = Readonly<
  Record<number, Readonly<Record<string, string>>>
>;

/** Carries a call to an engine isolate loaded with `versions`. */
export interface EngineTransport {
  call<M extends keyof EngineCalls>(
    method: M,
    versions: Versions,
    job: EngineCalls[M],
  ): Promise<EngineAnswers[M]>;
}

/** Where a remote engine keeps what it has learned, read at once. */
export interface EngineMemo {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

/** A memo that lasts as long as the engine does. */
export class MemoryMemo implements EngineMemo {
  readonly #entries = new Map<string, unknown>();

  get(key: string): unknown {
    return this.#entries.get(key);
  }

  set(key: string, value: unknown): void {
    this.#entries.set(key, value);
  }
}

export interface RemoteEngineOptions {
  /**
   * Names the engine's build. Manifests and answers learned from one
   * build are not trusted by another, whose components may differ.
   */
  readonly build: string;
  readonly memo?: EngineMemo;
}

export class RemoteEngine implements Engine {
  readonly #transport: EngineTransport;
  readonly #build: string;
  readonly #memo: EngineMemo;
  #missed: HookCall[] = [];
  readonly #answers: HookAnswers = {
    get: (call) =>
      this.#memo.get(`hook:${hookKey(call)}`) as HookAnswer | undefined,
    miss: (call) => {
      this.#missed.push(call);
    },
  };

  constructor(transport: EngineTransport, options: RemoteEngineOptions) {
    this.#transport = transport;
    this.#build = options.build;
    this.#memo = options.memo ?? new MemoryMemo();
  }

  async library(version: number, libraries: Libraries): Promise<Loaded> {
    const code = await this.#code(version, libraries);
    const key = `manifest:${code}`;
    let made = this.#memo.get(key) as EngineAnswers["manifest"] | undefined;
    if (made === undefined) {
      made = await this.#transport.call(
        "manifest",
        upTo(Math.max(version, libraries.latest?.() ?? 0), libraries),
        { version },
      );
      this.#memo.set(key, made);
    }
    if ("errors" in made) {
      return made;
    }
    return {
      library: manifestLibrary(made.manifest, version, code, this.#answers),
    };
  }

  missed(): readonly HookCall[] {
    const out = this.#missed;
    this.#missed = [];
    return out;
  }

  /**
   * Asks the engine every call at once, by version, each version's
   * calls of an isolate that holds it, and keeps the answers.
   */
  async answer(
    calls: readonly HookCall[],
    libraries: Libraries,
  ): Promise<void> {
    const byVersion = new Map<number, Map<string, HookCall>>();
    for (const call of calls) {
      const key = hookKey(call);
      if (this.#memo.get(`hook:${key}`) !== undefined) {
        continue;
      }
      let group = byVersion.get(call.version);
      if (group === undefined) {
        group = new Map();
        byVersion.set(call.version, group);
      }
      group.set(key, call);
    }
    const top = libraries.latest?.() ?? 0;
    for (const [version, group] of byVersion) {
      const asked = [...group.values()];
      const answers = await this.#transport.call(
        "hooks",
        upTo(Math.max(version, top), libraries),
        { calls: asked },
      );
      asked.forEach((call, i) => {
        this.#memo.set(`hook:${hookKey(call)}`, answers[i]);
      });
    }
  }

  validate(job: ValidateJob, libraries: Libraries): Promise<Checked> {
    return this.#run("validate", job, libraries);
  }

  warnings(job: WarningsJob, libraries: Libraries): Promise<string[][]> {
    return this.#run("warnings", job, libraries);
  }

  differs(job: DiffersJob, libraries: Libraries): Promise<number> {
    return this.#run("differs", job, libraries);
  }

  nearest(job: NearestJob, libraries: Libraries): Promise<Nearest> {
    return this.#run("nearest", job, libraries);
  }

  picks(job: PicksJob, libraries: Libraries): Promise<Picks> {
    return this.#run("picks", job, libraries);
  }

  readout(job: ReadoutJob, libraries: Libraries): Promise<string> {
    return this.#run("readout", job, libraries);
  }

  draw(job: DrawJob, libraries: Libraries): Promise<Drawing> {
    return this.#run("draw", job, libraries);
  }

  #run<
    M extends
      | "validate"
      | "warnings"
      | "differs"
      | "nearest"
      | "picks"
      | "readout"
      | "draw",
  >(
    method: M,
    job: EngineCalls[M],
    libraries: Libraries,
  ): Promise<EngineAnswers[M]> {
    const top = Math.max(libraries.latest?.() ?? 0, ...jobVersions(job));
    return this.#transport.call(method, upTo(top, libraries), job);
  }

  /** Names a version's code under this engine's build. */
  async #code(version: number, libraries: Libraries): Promise<string> {
    const compiled = version === 0 ? {} : libraries.compiled(version);
    const canonical = JSON.stringify(
      Object.entries(compiled).sort(([a], [b]) => (a < b ? -1 : 1)),
    );
    return digest(`${this.#build}\u0000${canonical}`);
  }
}

/** Every version from 1 to `latest`, as an isolate is loaded with them. */
export function upTo(latest: number, libraries: Libraries): Versions {
  const out: Record<number, Readonly<Record<string, string>>> = {};
  for (let v = 1; v <= latest; v++) {
    out[v] = libraries.compiled(v);
  }
  return out;
}

async function digest(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(bytes).slice(0, 16)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
