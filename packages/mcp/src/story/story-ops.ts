/**
 * An explainer's session: core's Session, unchanged, over a Host made
 * of this Durable Object's storage, R2, its viewers' sockets, and the
 * engine, rasterizer and compiler isolates. The object evaluates
 * nothing itself and never loads MathJax: it folds from manifests and
 * sends every evaluation to its engine isolate (core's remote.ts).
 */

import type {
  Host,
  PrefsStore,
  SessionRecord,
  SessionStore,
  TTSProvider,
  ViewerMessage,
} from "@vizmode/core/hosted";
import {
  DEFAULT_MODEL,
  DEFAULT_VOICE,
  ElevenLabs,
  RemoteEngine,
  SPEECH_CONCURRENCY,
  SpeechQueue,
  playedBeats,
  queuedSpeech,
  sharedTransport,
} from "@vizmode/core/hosted";
import type { Env } from "../cloudflare.ts";
import { sqlMemo } from "../engine/engine-sql.ts";
import {
  BUILDS,
  IsolateCompiler,
  IsolateRasterizer,
  loaderTransport,
} from "../engine/isolates.ts";
import * as FeedbackOps from "../feedback/feedback-ops.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as MediaSql from "../media/media-sql.ts";
import * as PosterOps from "../poster/poster-ops.ts";
import { studio } from "../studio/studio-client.ts";
import { SocketChannel } from "../viewer/viewer-ops.ts";
import type * as Story from "./story.ts";
import * as StorySql from "./story-sql.ts";

interface StoryContextAccess {
  readonly context: Story.Context;
}

/**
 * The session's store: the record in SQLite, assets in R2. Every asset
 * the session stores, and every one its record names, enters the
 * explainer's index of the assets it may serve (media-sql.ts). Its own
 * reads are not limited to the index: speech already made for the same
 * words, or a picture already stored, is found by content wherever it
 * came from, and is indexed once the record names it.
 */
function storeOf(context: Story.Context): SessionStore {
  const ref = context.entity;
  return {
    load: () => Promise.resolve(StorySql.loadRecord(context.sql, ref)),
    save: (record) => {
      StorySql.saveRecord(context.storage, record);
      MediaSql.insertAssets(context.sql, ref, MediaSql.recordKeys(record));
      return Promise.resolve();
    },
    putAsset: async (key, bytes, type) => {
      MediaSql.insertAssets(context.sql, ref, [key]);
      await MediaR2.putAsset(context.env.media, key, bytes, type);
    },
    getAsset: (key) => MediaR2.getAsset(context.env.media, key),
    appendEvent: (event) => {
      StorySql.appendEvent(context.sql, ref, event);
      return Promise.resolve();
    },
    readEvents: () => Promise.resolve(StorySql.selectEvents(context.sql, ref)),
    clearEvents: () => {
      StorySql.deleteEvents(context.sql, ref);
      return Promise.resolve();
    },
    // In storage, not memory: the object may be evicted between a check
    // and the beat that commits what it checked.
    loadPending: () =>
      Promise.resolve(StorySql.selectPending(context.sql, ref)),
    savePending: (pending) => {
      StorySql.replacePending(context.storage, ref, pending);
      return Promise.resolve();
    },
  };
}

/** The person's viewer settings, kept by their studio. */
function prefsOf(context: Story.Context): PrefsStore {
  const s = studio(context.env, context.entity);
  return {
    load: () => s.prefs(),
    save: (prefs) => s.savePrefs(prefs),
  };
}

/**
 * Speech through ElevenLabs, from this object, with the key the Worker
 * holds as a secret; it never reaches a viewer, which fetches only the
 * audio from R2. Null without a key, or with VIZMODE_TTS=off: viewers
 * then show captions, and nothing speaks in a browser's voice.
 */
let speechQueue: SpeechQueue | undefined;
function ttsOf(env: Env): TTSProvider | null {
  const apiKey = env.ELEVENLABS_API_KEY;
  if (apiKey === undefined || apiKey === "" || env.VIZMODE_TTS === "off") {
    return null;
  }
  speechQueue ??= new SpeechQueue(SPEECH_CONCURRENCY);
  return queuedSpeech(
    new ElevenLabs({
      apiKey,
      voice: env.VIZMODE_VOICE ?? DEFAULT_VOICE,
      model: env.VIZMODE_MODEL ?? DEFAULT_MODEL,
    }),
    speechQueue,
  );
}

/**
 * The messages that change what the studio lists of an explainer: its
 * name and its length. The rest, narration landing and settings, do not.
 * These and narration landing may change its poster.
 */
const LISTED: ReadonlySet<ViewerMessage["type"]> = new Set([
  "beat",
  "replace",
  "remove",
  "reset",
  "story",
]);

/**
 * The Host the session runs on, made once per object in memory. `record`
 * gives the session's record once it is open, for the studio's listing;
 * it and `client` say what a feedback report was about and from where.
 */
export function hostOf(
  access: StoryContextAccess,
  record: () => SessionRecord | undefined,
  client: () => string | undefined,
): Host {
  const { context } = access;
  const env = context.env;
  return {
    store: storeOf(context),
    channel: new SocketChannel(context.state, (message) => {
      if (LISTED.has(message.type) || message.type === "line") {
        PosterOps.noteChange({ context });
      }
      const r = record();
      if (r !== undefined && LISTED.has(message.type)) {
        // The studio's listing follows; a failure only leaves it stale.
        studio(env, context.entity)
          .noteExplainer({
            storyId: r.id,
            title: r.title ?? null,
            beats: r.beats.length,
          })
          .catch((err: unknown) => console.error(err));
      }
    }),
    compiler: new IsolateCompiler(env.LOADER),
    rasterizer: new IsolateRasterizer(env.LOADER),
    engine: new RemoteEngine(loaderTransport(env.LOADER), {
      build: BUILDS.engine,
      memo: sqlMemo(context.sql),
    }),
    tts: ttsOf(env),
    prefs: prefsOf(context),
    feedback: FeedbackOps.sink({ context }, { record, client }),
    log: (line) => console.log(`vizmode ${context.entity.storyId}: ${line}`),
    viewerBuild: () => BUILDS.viewer,
  };
}

/** What a viewer loads first, as the local server answers it. */
export async function viewerState(
  host: Host,
  record: SessionRecord,
): Promise<Record<string, unknown>> {
  const prefs = await host.prefs?.load();
  const build = host.viewerBuild?.();
  const events = await host.store.readEvents();
  const transport = sharedTransport(events, record.beats);
  return {
    id: record.id,
    beats: record.beats,
    libraries: record.libraries,
    played: playedBeats(events, record.beats),
    ...(transport === undefined ? {} : { transport }),
    speech: host.tts !== null,
    // The page downloads as HTML here; a video is made in the browser
    // from the story's page on the site, so the viewer offers none.
    video: false,
    ...(build === undefined ? {} : { build }),
    ...(record.title === undefined ? {} : { title: record.title }),
    ...(prefs === null || prefs === undefined ? {} : { prefs }),
    ...(record.poster === undefined ? {} : { poster: record.poster }),
    ...(record.description === undefined
      ? {}
      : { description: record.description }),
  };
}

/** Notes that a client or a viewer reached the explainer just now. */
export function touch(access: StoryContextAccess): void {
  StorySql.touch(access.context.sql, access.context.entity, Date.now());
}

/**
 * Whether an explainer is one to discard, as its studio's clean-up
 * asks (studio-ops.ts): "empty" when nothing was ever made in it and
 * nothing reached it for `idleMs`; "recent" when nothing was made in it
 * but something reached it since; "kept" when it holds anything at all.
 *
 * Nothing made means no beat was ever committed (a reset does not undo
 * that), and it holds no component, pending check, picture, narration,
 * title, description or poster. Such an explainer is what a
 * conversation's first call makes before it commits anything, or what
 * a client that only connected was given; it shows nothing, so its
 * name is all that is lost, and a call naming it is told to start anew.
 */
export function emptiness(
  access: StoryContextAccess,
  now: number,
  idleMs: number,
): "empty" | "recent" | "kept" {
  const { context } = access;
  const c = StorySql.selectContents(context.sql, context.entity);
  if (
    c.everCommitted !== 0 ||
    c.named !== 0 ||
    c.beats + c.libraries + c.images + c.pending > 0 ||
    MediaSql.holdsAny(context.sql, context.entity)
  ) {
    return "kept";
  }
  const last = Math.max(c.touched ?? 0, Date.parse(c.created));
  return now - last < idleMs ? "recent" : "empty";
}

export type { StoryContextAccess as ContextAccess };
