/** Assembles a local host for one session. */

import type {
  Catalog,
  Host,
  TTSProvider,
  ViewerChannel,
  ViewerMessage,
  VoiceCatalog,
} from "@vizmode/core";
import {
  ElevenLabs,
  SPEECH_CONCURRENCY,
  SpeechQueue,
  VOICES,
  inProcessEngine,
  queuedSpeech,
  withDefaultVoice,
} from "@vizmode/core";
import type { Shaper } from "@vizmode/scene";
import { viewerBuild } from "./build.ts";
import { LocalCatalog } from "./catalog.ts";
import { EsbuildCompiler } from "./compiler.ts";
import { FileData } from "./data-files.ts";
import { FileImages } from "./image-files.ts";
import { WebImages } from "./images.ts";
import { ChildProcessEngine, LocalEngine } from "./child-engine.ts";
import { VmLoader } from "./loader.ts";
import { ResvgRasterizer } from "./rasterizer.ts";
import { FileSeries } from "./series.ts";
import { FileFeedback, FilePrefs, FileStore } from "./store.ts";

/** A channel with no viewers, for the CLI and tests. */
export class NullChannel implements ViewerChannel {
  readonly sent: ViewerMessage[] = [];
  broadcast(message: ViewerMessage): void {
    this.sent.push(message);
  }
  viewers(): number {
    return 0;
  }
}

/**
 * The process's speech requests, however many sessions it serves: the
 * service limits an account's requests at once, not a session's.
 */
let speechQueue: SpeechQueue | null = null;

/** The concurrency `VIZMODE_TTS_CONCURRENCY` asks for, or the default. */
export function speechConcurrency(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const given = env.VIZMODE_TTS_CONCURRENCY;
  if (given === undefined || given.trim() === "") {
    return SPEECH_CONCURRENCY;
  }
  const n = Number(given);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(
      `VIZMODE_TTS_CONCURRENCY is "${given}"; give a whole number of speech requests at once, 1 or more (default ${SPEECH_CONCURRENCY})`,
    );
  }
  return n;
}

/**
 * ElevenLabs when a key is configured, else no speech (captions only).
 * Its requests queue in the process's one queue, at most
 * `VIZMODE_TTS_CONCURRENCY` at once, and are retried when refused for
 * being too many. `VIZMODE_ELEVENLABS_URL` moves where they go: the
 * end-to-end tests point it at a fake voice (e2e/fake-voice.ts), and
 * `VIZMODE_TTS_STALL_MS` sets how long a request may go with nothing
 * arriving before it has failed (SPEECH_STALL_MS): shorter, so they can
 * stall the voice without waiting 20 s, or longer, so a voice they hold
 * is given up by nothing but what they test.
 */
export function ttsFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TTSProvider | null {
  const apiKey = env.ELEVENLABS_API_KEY;
  if (apiKey === undefined || apiKey === "" || env.VIZMODE_TTS === "off") {
    return null;
  }
  speechQueue ??= new SpeechQueue(speechConcurrency(env));
  const url = env.VIZMODE_ELEVENLABS_URL;
  const stall = Number(env.VIZMODE_TTS_STALL_MS);
  return queuedSpeech(
    new ElevenLabs({
      apiKey,
      ...(url === undefined || url === "" ? {} : { url }),
      ...(Number.isFinite(stall) && stall > 0 ? { stall } : {}),
    }),
    speechQueue,
  );
}

/**
 * The voice catalog, with `VIZMODE_VOICE`, a developer's override of the
 * default: one of the catalog's keys, such as "elise", which tells every
 * story that names no voice of its own in that one, to hear a voice
 * before anything can choose it. A key the catalog lacks keeps the
 * default, and `note` is told why.
 */
export function voicesFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  note?: (line: string) => void,
): VoiceCatalog {
  return withDefaultVoice(VOICES, env.VIZMODE_VOICE, note);
}

export interface LocalHostOptions {
  readonly session: string;
  readonly shaper: Shaper;
  readonly channel?: ViewerChannel;
  /**
   * The voices stories may be told in, VizMode's catalog unless given:
   * `voicesFromEnv()`'s, or a test's own.
   */
  readonly voices?: VoiceCatalog;
  /**
   * The voice, or null for none. Never taken from the environment
   * unless asked, by `ttsFromEnv()`, so a test cannot speak through
   * ElevenLabs because a key is in the shell.
   */
  readonly tts: TTSProvider | null;
  readonly root?: string;
  /**
   * The catalog of assets: `catalogFromEnv()`'s, which fetches from the
   * site, or, unless given, the seed's alone, so a test reaches no
   * other computer.
   */
  readonly catalog?: Catalog;
  readonly openViewer?: () => Promise<void>;
  readonly log?: (line: string) => void;
  /** The error log a fault in VizMode goes to, stack and all. */
  readonly fault?: (line: string) => void;
  /**
   * Runs components in this process, for a test that inspects a player
   * or a frame directly (Session's player and evaluate). Nothing else
   * may: this process can do anything its user can, and a component is
   * anything a prompt can make Claude write.
   */
  readonly inProcess?: true;
  /**
   * "data": pictures come in only as data or by a stored name, as the
   * hosted sandbox takes them, never by web address or from a file on
   * this computer; the guides and errors say so (images.ts's
   * pictureReach). The story bench runs so, offline (notebooks/bench.md).
   */
  readonly pictures?: "data";
}

/** The engine process every session of this process shares (child-engine.ts). */
let engineProcess: ChildProcessEngine | null = null;

/**
 * How long each of the engine's first starts may take, in milliseconds,
 * as a test of starts too slow gives them: "1,1", after which each has
 * the usual time (serve-exit.test.ts).
 */
function testStarts(): number[] {
  const given = process.env.VIZMODE_TEST_ENGINE_START_MS;
  return given === undefined ? [] : given.split(",").map(Number);
}

/** The engine process, started when first needed and kept warm. */
export function localEngineProcess(
  log?: (line: string) => void,
): ChildProcessEngine {
  engineProcess ??= new ChildProcessEngine(log, undefined, testStarts());
  return engineProcess;
}

export function localHost(o: LocalHostOptions): Host {
  return {
    store: new FileStore(o.session, o.root),
    prefs: new FilePrefs(o.root),
    feedback: new FileFeedback(o.root),
    series: new FileSeries(o.root),
    channel: o.channel ?? new NullChannel(),
    compiler: new EsbuildCompiler(),
    engine:
      o.inProcess === true
        ? inProcessEngine(o.shaper, new VmLoader())
        : new LocalEngine(localEngineProcess(o.log), "local"),
    rasterizer: new ResvgRasterizer(),
    shaper: o.shaper,
    tts: o.tts,
    ...(o.voices === undefined ? {} : { voices: o.voices }),
    ...(o.pictures === "data"
      ? {}
      : { images: new WebImages(), imageFiles: new FileImages() }),
    dataFiles: new FileData(),
    catalog: o.catalog ?? new LocalCatalog(),
    ...(o.openViewer === undefined ? {} : { openViewer: o.openViewer }),
    ...(o.log === undefined ? {} : { log: o.log }),
    ...(o.fault === undefined ? {} : { fault: o.fault }),
    viewerBuild,
  };
}
