/**
 * The local engine, in a process of its own (engine-child.ts) that may
 * do nothing but compute: a component Claude wrote runs there, and a
 * prompt can make Claude write anything.
 *
 * The process starts under Node's permission model. It may read only
 * VizMode's own code and the scene's fonts, nothing else on the
 * computer; write no file; open no connection; start no process,
 * thread, add-on or WASI module; and generate no code from strings. It
 * gets none of this process's environment, its keys among it. Its heap
 * is capped, and a job that runs too long ends it. A process that
 * ended, however it ended, is started again for the next job, and the
 * job it was on is refused with words for the model.
 *
 * The session sees it as the hosted service sees its engine isolates
 * (core's RemoteEngine): folds read manifests, and every job that runs
 * a component is sent whole. A set of library versions travels once,
 * named after that by a digest of its code. The process is started once
 * and kept warm, and never keeps this one running by itself.
 */

import type { ChildProcess } from "node:child_process";
import { fork } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type {
  EngineAnswers,
  EngineCalls,
  EngineTransport,
  Libraries,
  StorySound,
  StoryVideo,
  VideoJob,
  VideoPlan,
} from "@vizmode/core";
import { RemoteEngine, WorkLimit, tooMuchWork, upTo } from "@vizmode/core";
import type { ChildAnswer, ChildRequest } from "./engine-protocol.ts";
import { objectsDir } from "./figures.ts";
import { MISSING, versionsKey } from "./engine-protocol.ts";

/** Compiled modules by library version, then by name. */
type Versions = Readonly<Record<number, Readonly<Record<string, string>>>>;

/** How long one job may run before the process is ended, in milliseconds. */
export const JOB_LIMIT = 60_000;

/**
 * How long the process may take to start and say it is ready, in
 * milliseconds: as long as a job. It loads in about a second, but a
 * computer busy enough has taken over 20, and slow isn't stuck. One
 * past this is ended rather than waited on for good, and the next job
 * starts another.
 */
export const START_LIMIT = JOB_LIMIT;

/**
 * The engine's process did not come up: too slow, or ended as it
 * started. The message is for the model and the person; what the
 * process said is in the log. The next job tries again.
 */
export class EngineNotStarted extends Error {}

/** The process's heap, in megabytes: several times what a story takes. */
export const HEAP_LIMIT = 1024;

const ENTRY = fileURLToPath(new URL("./engine-child.ts", import.meta.url));

/**
 * What the process may read: the packages its code is, their modules,
 * the fonts and the anatomy figures, and the catalog's cached assets;
 * never the rest of the repository, where a developer's secrets may
 * lie, the stories in VizMode's home, nor anything else on the
 * computer.
 */
function readable(): string[] {
  const packages = fileURLToPath(new URL("../../", import.meta.url));
  const repo = path.dirname(packages);
  return [
    path.join(repo, "node_modules"),
    path.join(repo, "package.json"),
    path.join(packages, "core"),
    path.join(packages, "scene"),
    path.join(packages, "host-local", "src"),
    path.join(packages, "host-local", "node_modules"),
    path.join(packages, "host-local", "package.json"),
    objectsDir(),
  ];
}

/** The flags the process starts with. */
export function childFlags(): string[] {
  return [
    "--permission",
    ...readable().map((p) => `--allow-fs-read=${p}`),
    "--disallow-code-generation-from-strings",
    `--max-old-space-size=${HEAP_LIMIT}`,
  ];
}

interface Waiting {
  resolve(value: unknown): void;
  reject(err: Error): void;
  timer: ReturnType<typeof setTimeout>;
}

/** A request before its id, which the engine gives it. */
type Ask = ChildRequest extends infer R
  ? R extends ChildRequest
    ? Omit<R, "id">
    : never
  : never;

/** The engine process, started when first asked, and again after it ends. */
export class ChildProcessEngine {
  #child: ChildProcess | null = null;
  #ready: Promise<void> | null = null;
  #next = 1;
  readonly #waiting = new Map<number, Waiting>();
  /** Keys of the versions the running process has been given. */
  #known = new Set<string>();
  /** The end of the process's stderr, for the log and for why it ended. */
  #stderr = "";
  #timedOut = false;
  /** Whether the process was ended for not starting in time. */
  #stuck = false;
  /** Whether the process said it ran out of memory. */
  #outOfMemory = false;
  #closing = false;
  readonly #log: ((line: string) => void) | undefined;
  readonly #limit: number;

  readonly #startLimits: number[];

  /**
   * `limit` is how long one job may run, and `startLimits` how long the
   * process's first starts may each take, in milliseconds; every start
   * after those has START_LIMIT.
   */
  constructor(
    log?: (line: string) => void,
    limit = JOB_LIMIT,
    startLimits: readonly number[] = [],
  ) {
    this.#log = log;
    this.#limit = limit;
    this.#startLimits = [...startLimits];
  }

  /** Starts the process now, and its shaper, so the first job is quick. */
  async warm(): Promise<void> {
    await this.#ask({ op: "warm" });
  }

  /** Ends the process; a later job starts another. */
  async close(): Promise<void> {
    const child = this.#child;
    this.#child = null;
    this.#ready = null;
    if (child?.exitCode === null && child.signalCode === null) {
      this.#closing = true;
      const gone = new Promise((r) => child.once("exit", r));
      // Held until it has gone: unheld, a process with nothing else to
      // do would end here, its wait for this never settled.
      child.ref();
      child.kill();
      await gone;
      this.#closing = false;
    }
  }

  #start(): Promise<void> {
    const child = fork(ENTRY, [objectsDir()], {
      execArgv: childFlags(),
      serialization: "advanced",
      stdio: ["ignore", "ignore", "pipe", "ipc"],
      env: {},
    });
    this.#child = child;
    // This process never stays up for it alone (#hold).
    child.unref();
    this.#known = new Set();
    this.#stderr = "";
    this.#outOfMemory = false;
    child.stderr?.setEncoding("utf8");
    child.stderr?.on("data", (d: string) => {
      // V8 says so first, before a long native stack.
      if (/heap out of memory|allocation failed/i.test(d)) {
        this.#outOfMemory = true;
      }
      this.#stderr = (this.#stderr + d).slice(-4000);
    });
    // A socket, which would hold this process open as the process would.
    (child.stderr as unknown as { unref?: () => void } | null)?.unref?.();
    // Started, or ended and refused, never waited on for good: a process
    // that does not say it is ready in time is ended, and its jobs, the
    // one that started it among them, are refused with what it said.
    let started = false;
    const limit = this.#startLimits.shift() ?? START_LIMIT;
    const startTimer = setTimeout(() => {
      if (!started) {
        this.#stuck = true;
        child.kill("SIGKILL");
      }
    }, limit);
    startTimer.unref();
    const ready = new Promise<void>((resolve, reject) => {
      child.once("error", (err) => {
        this.#log?.(`engine process could not start: ${err.message}`);
      });
      child.on("message", (m: ChildAnswer) => {
        if (m.id === 0) {
          started = true;
          clearTimeout(startTimer);
          resolve();
          return;
        }
        const w = this.#waiting.get(m.id);
        if (w === undefined) {
          return;
        }
        this.#waiting.delete(m.id);
        clearTimeout(w.timer);
        if (m.ok) {
          w.resolve(m.value);
        } else {
          w.reject(new Error(m.error));
        }
      });
      // After its stderr closes too, which says why a crash happened.
      child.once("close", (code, signal) => {
        clearTimeout(startTimer);
        if (this.#child === child) {
          this.#child = null;
          this.#ready = null;
        }
        const why = this.#why(code, signal, started, limit);
        if (!this.#closing) {
          this.#log?.(
            `engine process ended (${signal ?? `code ${String(code)}`}): ${this.#stderr.trim().slice(-1000)}`,
          );
        }
        reject(why);
        for (const [id, w] of this.#waiting) {
          this.#waiting.delete(id);
          clearTimeout(w.timer);
          w.reject(why);
        }
      });
    });
    ready.catch(() => undefined);
    return ready;
  }

  /**
   * Why the jobs it was on got no answer. Past its time or its memory,
   * it is the size of what was asked, told to the model as the hosted
   * engine's limits are (core's WorkLimit); any other end is a fault.
   */
  #why(
    code: number | null,
    signal: NodeJS.Signals | null,
    started: boolean,
    startLimit: number,
  ): Error {
    if (this.#stuck) {
      this.#stuck = false;
      return new EngineNotStarted(
        `VizMode's drawing engine did not start within ${startLimit / 1000} s, most likely because this computer is very busy, so nothing was changed. Try again in a moment: each call starts it afresh.`,
      );
    }
    if (!started) {
      return new EngineNotStarted(
        `VizMode's drawing engine ended as it started (${signal ?? `exit code ${String(code)}`}), so nothing was changed. Try again; if it ends again, VizMode may need installing again. What it said is in VizMode's server.log.`,
      );
    }
    if (this.#outOfMemory) {
      return new WorkLimit(
        `The components needed more than the ${HEAP_LIMIT} MB a story may have, so the work was stopped and nothing was changed: something builds far more than any picture needs, such as an array or a string that grows without end. Make it lighter, then try again.`,
      );
    }
    if (this.#timedOut) {
      return new WorkLimit(tooMuchWork("This work", this.#limit / 1000));
    }
    return new Error(
      `the engine's process ended (${signal ?? `exit code ${String(code)}`}): ${this.#stderr.trim().slice(-1500) || "it said nothing"}`,
    );
  }

  /** The running process, started if there is none. */
  async #running(): Promise<ChildProcess> {
    if (this.#child === null || this.#ready === null) {
      this.#ready = this.#start();
    }
    const child = this.#child!;
    // Held open while it starts, so a process with nothing else to do
    // waits for it; let go once nothing is asked of it.
    this.#hold();
    try {
      await this.#ready;
    } finally {
      this.#letGo();
    }
    return child;
  }

  #hold(): void {
    this.#child?.channel?.ref();
  }

  #letGo(): void {
    if (this.#waiting.size === 0) {
      this.#child?.channel?.unref();
    }
  }

  async #ask(m: Ask): Promise<unknown> {
    const child = await this.#running();
    const id = this.#next++;
    this.#hold();
    return new Promise<unknown>((resolve, reject) => {
      this.#timedOut = false;
      const timer = setTimeout(() => {
        this.#timedOut = true;
        child.kill("SIGKILL");
      }, this.#limit);
      this.#waiting.set(id, { resolve, reject, timer });
      child.send({ ...m, id });
    }).finally(() => this.#letGo());
  }

  /** Asks with the versions, given once per process, named by their key. */
  async #withVersions<T>(
    versions: Versions,
    ask: (key: string, given: Versions | undefined) => Ask,
  ): Promise<T> {
    const key = versionsKey(versions);
    await this.#running();
    const given = this.#known.has(key) ? undefined : versions;
    let out: T;
    try {
      out = (await this.#ask(ask(key, given))) as T;
    } catch (err) {
      if (
        given !== undefined ||
        !String((err as Error).message).startsWith(MISSING)
      ) {
        throw err;
      }
      // The process let them go: they go again, once.
      out = (await this.#ask(ask(key, versions))) as T;
    }
    this.#known.add(key);
    return out;
  }

  /** The transport core's RemoteEngine sends its jobs by. */
  transport(): EngineTransport {
    return {
      call: <M extends keyof EngineCalls>(
        method: M,
        versions: Versions,
        job: EngineCalls[M],
      ): Promise<EngineAnswers[M]> =>
        this.#withVersions(versions, (key, given) => ({
          op: "call",
          key,
          ...(given === undefined ? {} : { versions: given }),
          method,
          job,
        })),
    };
  }

  /** A story's video, drawn in the process frame by frame. */
  async video(job: VideoJob, versions: Versions): Promise<StoryVideo> {
    const made = await this.#withVersions<{
      id: number;
      plan: VideoPlan;
      width: number;
      height: number;
      fps: number;
      captions: StoryVideo["captions"];
      title?: string;
      description?: string;
    }>(versions, (key, given) => ({
      op: "video",
      key,
      ...(given === undefined ? {} : { versions: given }),
      job,
    }));
    const video = made.id;
    /** Whether the story has a sound, once prepareSound has asked. */
    let has: boolean | undefined;
    const sound = remoteSound(
      (from, n) =>
        this.#ask({ op: "block", video, from, n }) as Promise<{
          samples: Float32Array;
          levels: Float32Array;
        }>,
    );
    return {
      plan: made.plan,
      width: made.width,
      height: made.height,
      fps: made.fps,
      captions: made.captions,
      ...(made.title === undefined ? {} : { title: made.title }),
      ...(made.description === undefined
        ? {}
        : { description: made.description }),
      frame: (k) => this.#ask({ op: "frame", video, k }) as Promise<string>,
      describe: (k) => `frame ${k + 1} of ${made.plan.frames}`,
      prepareSound: async (rate) => {
        has = (await this.#ask({ op: "sound", video, rate })) === true;
      },
      sound: () => {
        if (has === undefined) {
          throw new Error("the video's sound was not prepared");
        }
        return has ? sound : null;
      },
      close: async () => {
        await this.#ask({ op: "close", video });
      },
    };
  }
}

/**
 * A story's sound made in the engine process, a block at a time: each
 * block is fetched by `prepare`, then rendered from what came.
 */
function remoteSound(
  block: (
    from: number,
    n: number,
  ) => Promise<{ samples: Float32Array; levels: Float32Array }>,
): StorySound {
  let at = -1;
  let got: { samples: Float32Array; levels: Float32Array } | null = null;
  const prepared = (from: number) => {
    if (got === null || from !== at) {
      throw new Error("the sound's block was not prepared");
    }
    return got;
  };
  return {
    async prepare(from, n) {
      got = await block(from, n);
      at = from;
    },
    render(out, from) {
      const { samples } = prepared(from);
      for (let i = 0; i < out.length && i < samples.length; i++) {
        out[i]! += samples[i]!;
      }
    },
    levels(out, from) {
      out.set(prepared(from).levels.subarray(0, out.length));
    },
  };
}

/**
 * The local engine as a session uses it: core's RemoteEngine over the
 * process, with videos drawn there too.
 */
export class LocalEngine extends RemoteEngine {
  readonly process: ChildProcessEngine;

  constructor(process: ChildProcessEngine, build: string) {
    super(process.transport(), { build });
    this.process = process;
  }

  video(job: VideoJob, libraries: Libraries): Promise<StoryVideo> {
    const latest = Math.max(
      libraries.latest?.() ?? 0,
      ...job.chapters.map((c) => c.library),
    );
    return this.process.video(job, upTo(latest, libraries));
  }
}
