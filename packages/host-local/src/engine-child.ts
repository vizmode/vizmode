/**
 * The local engine's own process: where a session's components run.
 *
 * Component code is anything a prompt can make Claude write, and in
 * `node:vm` it reaches the process that runs it (the context is handed
 * the process's own objects, and any of their functions leads to its
 * `Function`). So it runs here, in a process started under Node's
 * permission model (child-engine.ts): it may read only VizMode's own
 * code and fonts, and may write no file, open no connection, start no
 * process or thread, and generate no code from strings. What it is
 * asked and what it answers travel over the IPC channel, as an engine
 * isolate's do over RPC on the hosted service (packages/mcp's engine).
 *
 * Each set of library versions is linked once, in a `vm` context of its
 * own, and kept while it is in use; the process holds a few.
 */

import type { EngineCalls, StorySound, StoryVideo } from "@vizmode/core";
import { playerOf, runCall, withStandard } from "@vizmode/core/engine";
import { videoOf } from "@vizmode/core/video";
import type { Library, Shaper } from "@vizmode/scene";
import { loadShaper } from "./fonts.ts";
import type { ChildAnswer, ChildRequest, Versions } from "./engine-protocol.ts";
import { MISSING } from "./engine-protocol.ts";
import { VmLoader } from "./loader.ts";

/** How many sets of versions are kept linked. */
const KEPT = 8;

interface Linked {
  readonly versions: Versions;
  readonly loader: VmLoader;
  readonly libraries: Map<number, Library>;
}

const linked = new Map<string, Linked>();

/**
 * Every set of versions given, by key, kept though its context goes, so
 * the host need send each only once; a few hundred, a session's few.
 */
const given = new Map<string, Versions>();
const GIVEN = 256;

function linkedFor(key: string, sent: Versions | undefined): Linked {
  if (sent !== undefined && !given.has(key)) {
    given.set(key, sent);
    while (given.size > GIVEN) {
      given.delete(given.keys().next().value!);
    }
  }
  let l = linked.get(key);
  if (l === undefined) {
    const versions = given.get(key);
    if (versions === undefined) {
      throw new Error(`${MISSING} ${key}`);
    }
    l = { versions, loader: new VmLoader(), libraries: new Map() };
    linked.set(key, l);
    while (linked.size > KEPT) {
      linked.delete(linked.keys().next().value!);
    }
  } else {
    // The latest used is kept longest.
    linked.delete(key);
    linked.set(key, l);
  }
  return l;
}

/** A version's components, the standard ones with its own. */
function libraryOf(l: Linked): (version: number) => Library {
  return (version) => {
    let lib = l.libraries.get(version);
    if (lib === undefined) {
      const own = l.versions[version];
      if (own === undefined && version !== 0) {
        throw new Error(`this engine was not given library version ${version}`);
      }
      lib = withStandard(
        own === undefined
          ? new Map()
          : l.loader.load(new Map(Object.entries(own))),
      );
      l.libraries.set(version, lib);
    }
    return lib;
  };
}

let shaper: Promise<Shaper> | undefined;
// This process has no environment to find VizMode's home by, so it is told
// where the assets fetched are kept (child-engine.ts).
const getShaper = () => (shaper ??= loadShaper(process.argv[2]));

/**
 * Each job is a need for whatever failed to load before, a script's
 * fonts or MathJax: tried again now, as the hosted engine does, and
 * never by a clock.
 */
async function retryFailed(): Promise<void> {
  if (shaper !== undefined) {
    (await shaper).retryFailed();
  }
}

const videos = new Map<
  number,
  { video: StoryVideo; sound?: StorySound | null }
>();
let nextVideo = 1;

async function answer(m: ChildRequest): Promise<unknown> {
  switch (m.op) {
    case "warm":
      await getShaper();
      return null;
    case "call": {
      await retryFailed();
      const l = linkedFor(m.key, m.versions);
      return runCall(
        m.method,
        m.job as EngineCalls[typeof m.method],
        libraryOf(l),
        getShaper,
      );
    }
    case "video": {
      await retryFailed();
      const l = linkedFor(m.key, m.versions);
      const s = await getShaper();
      const j = m.job;
      const video = videoOf(
        {
          player: playerOf(j.chapters, libraryOf(l), s, j.images),
          beats: j.beats,
          images: (key) => j.hrefs[key],
          shaper: s,
          ...(j.title === undefined ? {} : { title: j.title }),
          ...(j.description === undefined
            ? {}
            : { description: j.description }),
        },
        j.options,
      );
      const id = nextVideo++;
      videos.set(id, { video });
      return {
        id,
        plan: video.plan,
        width: video.width,
        height: video.height,
        fps: video.fps,
        captions: video.captions,
        ...(video.title === undefined ? {} : { title: video.title }),
        ...(video.description === undefined
          ? {}
          : { description: video.description }),
      };
    }
    case "frame":
      return videoNamed(m.video).video.frame(m.k);
    case "describe":
      return videoNamed(m.video).video.describe(m.k);
    case "sound": {
      const v = videoNamed(m.video);
      v.sound = v.video.sound(m.rate);
      return v.sound !== null;
    }
    case "block": {
      const sound = videoNamed(m.video).sound;
      const samples = new Float32Array(m.n);
      const levels = new Float32Array(m.n).fill(1);
      sound?.render(samples, m.from);
      sound?.levels(levels, m.from);
      return { samples, levels };
    }
    case "close":
      videos.delete(m.video);
      return null;
  }
}

function videoNamed(id: number): {
  video: StoryVideo;
  sound?: StorySound | null;
} {
  const v = videos.get(id);
  if (v === undefined) {
    throw new Error(`no video ${id} here`);
  }
  return v;
}

process.on("message", (m: ChildRequest) => {
  answer(m).then(
    (value) =>
      process.send!({ id: m.id, ok: true, value } satisfies ChildAnswer),
    (err: unknown) =>
      process.send!({
        id: m.id,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      } satisfies ChildAnswer),
  );
});
// The parent's leaving is this process's end: its channel closes, and with
// nothing else open the process ends on its own. Never process.exit,
// which can deadlock on a busy machine (notebooks/ci.md, 2026-12-09).
process.send!({ id: 0, ok: true, value: "ready" } satisfies ChildAnswer);
