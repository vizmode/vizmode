/**
 * An explainer's session: core's Session, unchanged, over a Host made
 * of this Durable Object's storage, R2, its viewers' sockets, and the
 * engine, rasterizer and compiler isolates. The object evaluates
 * nothing itself and never loads MathJax: it folds from manifests and
 * sends every evaluation to its engine isolate (core's remote.ts).
 */

import type { CategoryId } from "@vizmode/core/categories";
import { isWebAddress } from "@vizmode/core/sources";
import type {
  ForkOrigin,
  Host,
  LibraryVersion,
  PrefsStore,
  PublicStory,
  Session,
  SessionRecord,
  SessionStore,
  StoryContent,
  TTSProvider,
  ViewerMessage,
} from "@vizmode/core/hosted";
import {
  ElevenLabs,
  RemoteEngine,
  SPEECH_CONCURRENCY,
  SpeechQueue,
  forkedRecord,
  openingOf,
  playedBeats,
  publicStory,
  queuedSpeech,
  sharedTransport,
  storyContent,
  undated,
} from "@vizmode/core/hosted";
import type { Audience } from "@vizmode/scene/fold";
import type { Env } from "../cloudflare.ts";
import { sqlMemo } from "../engine/engine-sql.ts";
import {
  BUILDS,
  IsolateCompiler,
  IsolateRasterizer,
  CPU_MS,
  loaderTransport,
} from "../engine/isolates.ts";
import * as CatalogOps from "../catalog/catalog-ops.ts";
import * as FeedbackSink from "../feedback/feedback-sink.ts";
import { CHANGED } from "../freeze/freeze.ts";
import * as FreezeOps from "../freeze/freeze-ops.ts";
import * as MediaOps from "../media/media-ops.ts";
import * as MediaR2 from "../media/media-r2.ts";
import * as MediaSql from "../media/media-sql.ts";
import { ownHosts } from "../picture/picture.ts";
import { HostedImages } from "../picture/picture-ops.ts";
import { testWeb } from "../picture/picture-test-web.ts";
import * as PosterOps from "../poster/poster-ops.ts";
import type * as Publication from "../publication/publication.ts";
import { seriesKeeper } from "../series/series-keeper.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import { pictureRefused, publishRefused } from "../usage/usage-text.ts";
import * as NarrationOps from "../narration/narration-ops.ts";
import { HttpError } from "../util/http.ts";
import * as TestFaults from "../util/test-faults.ts";
import { SocketChannel } from "../viewer/viewer-ops.ts";
import { voiceGate } from "../voice/voice-client.ts";
import type * as Story from "./story.ts";
import { sandboxNow } from "../sandbox/sandbox.ts";
import * as StorySql from "./story-sql.ts";

interface StoryContextAccess {
  readonly context: Story.Context;
}

/**
 * The session's store: the record in SQLite, assets in R2. Every asset
 * the session stores, reads, or its record names is held in the asset
 * registry for the story before it is stored, read or saved, so that
 * no deletion of another story takes an asset this one is about to
 * rely on (media-ops.ts); those it stores and its record names enter
 * the explainer's index of the assets it may serve. Its reads are not
 * limited to the index: speech already made for the same words, or a
 * picture already stored, is found by content wherever it came from.
 */
function storeOf(context: Story.Context): SessionStore {
  const ref = context.entity;
  const media = TestFaults.narrationMedia(context.env);
  return {
    load: () => Promise.resolve(StorySql.loadRecord(context.sql, ref)),
    save: async (record) => {
      await MediaOps.hold({ context }, MediaSql.recordKeys(record));
      StorySql.saveRecord(context.storage, record);
    },
    putAsset: async (key, bytes, type) => {
      await MediaOps.hold({ context }, [key]);
      await MediaR2.putAsset(media, key, bytes, type);
    },
    getAsset: async (key) => {
      await MediaOps.hold({ context }, [key], false);
      return MediaR2.getAsset(media, key);
    },
    appendEvent: (event) => {
      StorySql.appendEvent(context.sql, ref, event);
      return Promise.resolve();
    },
    readEvents: () => Promise.resolve(StorySql.selectEvents(context.sql, ref)),
    clearEvents: () => {
      StorySql.deleteEvents(context.sql, ref);
      return Promise.resolve();
    },
    // In storage, not memory: the object may be evicted between
    // scene_new carrying components in and the beat that commits them.
    loadCarried: () =>
      Promise.resolve(StorySql.selectCarried(context.sql, ref)),
    saveCarried: (carried) => {
      StorySql.replaceCarried(context.storage, ref, carried);
      return Promise.resolve();
    },
    // The drafts likewise, between a draft and its commit.
    loadDrafts: () => Promise.resolve(StorySql.selectDrafts(context.sql, ref)),
    saveDrafts: (drafts) => {
      StorySql.replaceDrafts(context.storage, ref, drafts);
      return Promise.resolve();
    },
  };
}

/**
 * Admits one picture from outside VizMode, fetched or given as data,
 * against the story's person's hourly limit (usage-ops.ts): null, or
 * why not, for the model.
 */
function admitPicture(
  access: StoryContextAccess,
): () => Promise<string | null> {
  return async () => {
    const admitted = await UsageOps.admit(access, {
      kind: "picture",
      amount: 1,
    });
    return admitted.refusal === null
      ? null
      : pictureRefused(admitted.refusal, Date.now());
  };
}

/**
 * The story's picture fetcher: the Worker's own fetch, or the tests'
 * web where the network guard is on, each fetch admitted against the
 * story's person's hourly limit.
 */
function pictureFetcher(access: StoryContextAccess): HostedImages {
  const env = access.context.env;
  const ms = TestFaults.testCount(env, "picture-ms");
  return new HostedImages({
    fetch:
      TestFaults.testFault(env, "test-web") === undefined
        ? (url, init) => fetch(url, init)
        : testWeb,
    own: ownHosts([
      env.VIZMODE_ORIGIN,
      env.VIZMODE_APP_ORIGIN,
      env.VIZMODE_ISSUER,
    ]),
    admit: admitPicture(access),
    ...(ms === undefined ? {} : { timeoutMs: ms }),
  });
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
 * then show captions, and nothing speaks in a browser's voice. Which
 * voice speaks is each story's own, from core's voice catalog
 * (voices.ts), named by every request; the service sets no other.
 *
 * Each request waits its turn twice: in the isolate's queue, at most
 * SPEECH_CONCURRENCY at once, and at the service's one gate, which
 * holds every story's requests under the account's limit (gate/). The
 * tests' voice passes both, as ElevenLabs' does.
 */
let speechQueue: SpeechQueue | undefined;
function ttsOf(env: Env): TTSProvider | null {
  const said: TTSProvider | null =
    TestFaults.testFault(env, "test-voice") !== undefined
      ? TestFaults.testCount(env, "voice-ms") === undefined
        ? TestFaults.testVoice
        : TestFaults.slowTestVoice(TestFaults.testCount(env, "voice-ms")!)
      : env.ELEVENLABS_API_KEY === undefined ||
          env.ELEVENLABS_API_KEY === "" ||
          env.VIZMODE_TTS === "off"
        ? null
        : new ElevenLabs({
            apiKey: env.ELEVENLABS_API_KEY,
            // The key is the service's, so a person's readout doesn't
            // repeat what ElevenLabs says of the account, its credits
            // left.
            echo: false,
          });
  const voice =
    said !== null && TestFaults.testFault(env, "voice-hold") !== undefined
      ? TestFaults.heldVoice(said, env.media)
      : said;
  if (voice === null) {
    return null;
  }
  speechQueue ??= new SpeechQueue(SPEECH_CONCURRENCY);
  return queuedSpeech(voice, speechQueue, { gate: voiceGate(env) });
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
  "beats",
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
  const tts = ttsOf(env);
  const images = pictureFetcher(access);
  const meter =
    UsageOps.personOf(context) === null
      ? undefined
      : UsageOps.speechMeter(access, env.VIZMODE_APP_ORIGIN);
  return {
    store: storeOf(context),
    channel: new SocketChannel(context.state, (message) => {
      if (LISTED.has(message.type) || message.type === "line") {
        PosterOps.noteChange({ context });
      }
      const r = record();
      if (
        r !== undefined &&
        (LISTED.has(message.type) || message.type === "line")
      ) {
        // The studio's listing follows, voice included; a failure only
        // leaves it stale.
        studio(env, context.entity)
          .noteExplainer(listingOf(r))
          .catch((err: unknown) => console.error(err));
      }
    }),
    compiler: new IsolateCompiler(env.LOADER, undefined, CPU_MS.compiler),
    rasterizer: new IsolateRasterizer(env.LOADER),
    // The assets a story finds and pins, as the anatomy figures: the
    // catalog's index in the read model (catalog-ops.ts).
    catalog: CatalogOps.catalogOf(env),
    engine: new RemoteEngine(
      loaderTransport(env.LOADER, context.entity.studioId, {
        cpuMs: CPU_MS.engine,
        overrun: testFaults(env).faults?.includes("engine-overrun") === true,
      }),
      {
        build: BUILDS.engine,
        memo: sqlMemo(context.sql),
      },
    ),
    // A sandbox request, and everything it sets off, sees no speech
    // service and no meter (sandbox.ts): it asks for no speech, counts
    // nothing against voice minutes, and says nothing of either.
    get tts() {
      return sandboxNow() ? null : tts;
    },
    // Lines it commits keep that they were made there (Unnarrated
    // "sandbox"), and views are told nothing of voice from it.
    get sandbox() {
      return sandboxNow();
    },
    // A person's voice is metered against their minutes (usage-ops.ts).
    ...(meter === undefined
      ? {}
      : {
          get meter() {
            return sandboxNow() ? undefined : meter;
          },
        }),
    // Lines a passing failure left silent are voiced again from the
    // story's alarm, even after it was evicted (narration-ops.ts).
    voiceLater: () => {
      NarrationOps.later(
        { context },
        Date.now(),
        TestFaults.testCount(env, "voice-retry-ms"),
      ).catch((err: unknown) => console.error(err));
    },
    prefs: prefsOf(context),
    feedback: FeedbackSink.sink({ context }, { record, client }),
    // The person's series, in their studio (series-keeper.ts).
    series: seriesKeeper(env, context.entity.studioId),
    // Pictures by https address, from the edge (picture-ops.ts), stored
    // as any asset is, through storeOf's putAsset. A picture given as
    // data (a beat's data: URL, or scene_picture) is stored the same
    // way, and counts against the same hourly limit. No file: address
    // is read here (no imageFiles): this server is not the person's
    // computer. A sandbox request fetches no address (sandbox.ts): it
    // takes pictures as data alone, and its errors and guides say so.
    get images() {
      return sandboxNow() &&
        TestFaults.testFault(env, "sandbox-fetches") === undefined
        ? undefined
        : images;
    },
    admitPicture: admitPicture(access),
    log: (line) => console.log(`vizmode ${context.entity.storyId}: ${line}`),
    fault: (line) =>
      console.error(`vizmode ${context.entity.storyId}: ${line}`),
    viewerBuild: () => BUILDS.viewer,
    ...testFaults(env),
  };
}

/**
 * The faults the tests make on purpose (Env's VIZMODE_TEST_FAULTS),
 * only where the tests' network guard is on, which no deployed Worker
 * has.
 */
export function testFaults(env: Env): { faults?: readonly string[] } {
  const named = env.VIZMODE_TEST_FAULTS;
  if (env.VIZMODE_NO_NETWORK === undefined || named === undefined) {
    return {};
  }
  const faults = named
    .split(",")
    .map((f) => f.trim())
    .filter((f) => f !== "");
  return faults.length === 0 ? {} : { faults };
}

/** What the person's list of their stories shows of this one. */
export function listingOf(record: SessionRecord): Studio.ExplainerNote {
  return {
    storyId: record.id,
    title: record.title ?? null,
    beats: record.beats.length,
    description: record.description ?? null,
    audience: record.audience ?? null,
    category: record.category?.id ?? null,
    categoryChosen: record.category?.by === "person",
    voiced: unvoiced(record) === 0,
    lines: record.beats.reduce((n, b) => n + b.lines.length, 0),
    narrated: record.beats.reduce(
      (n, b) => n + b.lines.filter((l) => l.audio !== undefined).length,
      0,
    ),
    opening: openingOf(record.beats),
  };
}

/**
 * How many lines of narration have no audio yet: none, and the story is
 * voiced, as every published story must be.
 */
export function unvoiced(record: SessionRecord): number {
  let missing = 0;
  for (const beat of record.beats) {
    for (const line of beat.lines) {
      if (line.audio === undefined) {
        missing++;
      }
    }
  }
  return missing;
}

/**
 * What a page shows of a shared story besides the story itself: only
 * what its own exported page says too. Never the studio, the story's
 * own name, its history or what viewers did.
 */
export interface About {
  readonly title: string | null;
  readonly description: string | null;
  readonly audience: Audience;
  readonly sources: readonly Publication.Source[];
  /**
   * The story it was copied from, as a copy credits it: its title, its
   * gallery id if it had one, and the license it was copied under. Never
   * the link it was copied by, which was given to the copy's author.
   */
  readonly forkedFrom: Omit<ForkOrigin, "share"> | null;
}

export function aboutOf(record: SessionRecord): About {
  const origin = record.forkedFrom;
  return {
    title: record.title ?? null,
    description: record.description ?? null,
    audience: record.audience ?? "general",
    sources: sourcesOf(record),
    forkedFrom:
      origin === undefined
        ? null
        : {
            ...(origin.title === undefined ? {} : { title: origin.title }),
            ...(origin.gallery === undefined
              ? {}
              : { gallery: origin.gallery }),
            ...(origin.license === undefined
              ? {}
              : { license: origin.license }),
          },
  };
}

/**
 * What publishing weighs of a story besides what it shows, for its
 * owner alone: where it was copied from, whole, and the pictures it
 * shows from outside VizMode, by name and where each came from.
 */
export interface Publishing {
  readonly forkedFrom: ForkOrigin | null;
  readonly pictures: readonly {
    readonly name: string;
    readonly from: string;
  }[];
}

export function publishingOf(record: SessionRecord): Publishing {
  return {
    forkedFrom: record.forkedFrom ?? null,
    pictures: picturesOf(record),
  };
}

/**
 * The pictures a published story would show: those its public form
 * carries, the latest beat's (core's fork.ts), each with where its
 * record says it came from.
 */
function picturesOf(
  record: SessionRecord,
): { readonly name: string; readonly from: string }[] {
  return Object.keys(publicStory(record).images ?? {}).map((name) => ({
    name,
    from: record.images?.[name]?.from ?? name,
  }));
}

/**
 * The story's sources as a page lists them, links only to web
 * addresses (core refuses any other on commit; this holds for records
 * older than that check).
 */
function sourcesOf(record: SessionRecord): Publication.Source[] {
  return Object.values(record.sources ?? {}).map((s) => ({
    title: s.title,
    ...(s.by === undefined ? {} : { by: s.by }),
    ...(s.year === undefined ? {} : { year: String(s.year) }),
    ...(s.url !== undefined && isWebAddress(s.url) ? { url: s.url } : {}),
  }));
}

/**
 * Makes this new explainer a copy of a story's public form (core's
 * fork.ts), as its first content: refused for one that holds anything
 * already, so a fork never writes over a story. Every asset the copy
 * names enters the explainer's index (media-sql.ts) as the record is
 * saved, the copy's narration included, which is never spoken again;
 * each is held first, and the copy refused if one is gone (media-ops.ts).
 */
export async function fork(
  access: StoryContextAccess,
  story: PublicStory,
  from: ForkOrigin | null,
): Promise<SessionRecord> {
  const { context } = access;
  const c = StorySql.selectContents(context.sql, context.entity);
  if (
    c.everCommitted !== 0 ||
    c.named !== 0 ||
    c.beats + c.libraries + c.images + c.carried + c.drafts > 0
  ) {
    throw new HttpError(409, "a fork goes only into a new explainer");
  }
  const record = forkedRecord(story, {
    id: context.entity.storyId,
    created: context.entity.created,
    from,
  });
  // Held, and found still stored, before the copy is saved: the story
  // it came from may be being deleted.
  await MediaOps.holdCopied(access, MediaSql.recordKeys(record));
  await storeOf(context).save(record);
  // A copy is a story made, counted once, as a first beat counts.
  UsageOps.record(access, "story", 1);
  UsageOps.flushSoon(access);
  return record;
}

/**
 * Makes the story a new revision of itself from a public form, for the
 * maintainer's import into a curated story (review-ops.ts): its content
 * becomes the form's whole, as a fork's would, while its id, its
 * creation and what it was copied from stay. Nothing else of the story
 * is touched: its page, gallery id, votes, views and series are kept
 * elsewhere, by its id.
 */
export async function replace(
  access: StoryContextAccess,
  story: PublicStory,
): Promise<SessionRecord> {
  const { context } = access;
  const had = StorySql.loadRecord(context.sql, context.entity);
  if (had === null) {
    throw new HttpError(404, "no such explainer");
  }
  const made = forkedRecord(story, {
    id: context.entity.storyId,
    // Each beat committed now; the story made when it was.
    created: new Date().toISOString(),
    from: had.forkedFrom ?? null,
  });
  const record = { ...made, created: had.created };
  await MediaOps.holdCopied(access, MediaSql.recordKeys(record));
  StorySql.replaceRecord(context.storage, record);
  return record;
}

/** The story's public form, as a fork copies it (core's fork.ts). */
export function publicFormOf(record: SessionRecord): PublicStory {
  return publicStory(record);
}

/**
 * The story as it stands, as the site's player plays it (core's
 * StoryContent): for its share link, and for its owner.
 */
export function contentOf(session: Session): StoryContent {
  const content = storyContent(
    session.record,
    session.poster(),
    session.dataJson,
  );
  // As it leaves its author: no beat says when it was made.
  return { ...content, beats: undated(content.beats) };
}

/** A story as submitted to the gallery, or what stops it, said for its author. */
export type Submitted =
  | {
      readonly ok: true;
      readonly revision: string;
      readonly category: CategoryId;
      readonly entry: Publication.Entry;
      /** Where the story was forked from, for the gallery's credit. */
      readonly forkedFrom: ForkOrigin | null;
      /** How many pictures from outside VizMode it shows. */
      readonly pictures: number;
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/**
 * What stands between the story and the gallery, each said for its
 * author as the site shows it: beats, a title, a description, a
 * category, and voice on every line, since published stories are
 * always voiced. Lines without it are voiced only when the owner asks,
 * from the player, which says what it costs.
 */
export function publishProblems(session: Session): string[] {
  const record = session.record;
  if (record.beats.length === 0) {
    return ["The story has no beats yet: there is nothing to show."];
  }
  const problems: string[] = [];
  // The person types either where publishing asks (the site's share
  // sheet), or renames the story.
  if ((record.title ?? "").trim() === "") {
    problems.push("The story needs a title: give it one, then submit again.");
  }
  if ((record.description ?? "").trim() === "") {
    problems.push(
      "The story needs a description, a sentence or two on what it explains: write one, then submit again.",
    );
  }
  if (record.category === undefined) {
    problems.push("Choose a category for the gallery.");
  }
  const missing = unvoiced(record);
  if (missing > 0) {
    // Publishing voices nothing: spending minutes is the owner's choice,
    // made in the player, where it says what it costs (notebooks/
    // costs.md, 2026-12-11).
    const lines = missing === 1 ? "1 line has" : `${missing} lines have`;
    problems.push(
      session.host.tts === null
        ? `Gallery stories are always narrated, and ${lines} no narration, which VizMode cannot make right now. Try again later.`
        : session.voice().narrating !== undefined
          ? `Gallery stories are always narrated, and this one is being narrated now: publish again in a minute.`
          : `Gallery stories are always narrated, and ${lines} no narration yet. Narrate the story from the captions button on its player, then publish again.`,
    );
  }
  return problems;
}

/**
 * Submits the story as it stands, at once: the gallery's fields read
 * from it, and the digest of what it shows (Publication.contentDigest),
 * the revision its snapshot is to be kept under. Nothing is made or
 * copied here: once the submission is recorded, the story keeps its
 * snapshot in the background (StoryDomain's prepare, freeze-ops.ts).
 *
 * Publishing has its limit, asked here once a story is ready for it,
 * unless `counted` is false: a series' publishing asked it once for all
 * the stories it submits (site-series-publish.ts).
 */
export async function submitted(
  access: StoryContextAccess,
  session: Session,
  counted = true,
): Promise<Submitted> {
  const problems = publishProblems(session);
  if (problems.length > 0) {
    return { ok: false, problems };
  }
  if (counted) {
    const admitted = await UsageOps.admit(access, {
      kind: "publish",
      amount: 1,
    });
    if (admitted.refusal !== null) {
      return {
        ok: false,
        problems: [publishRefused(admitted.refusal, Date.now())],
      };
    }
  }
  const durationSeconds = Math.round(await session.duration());
  // What the gallery plays and a fork of it copies: the story as it is
  // now, read from the record once, with nothing awaited between.
  const now = session.record;
  const shown = FreezeOps.shownOf(session);
  const category = now.category;
  if (category === undefined || unvoiced(now) !== 0) {
    return { ok: false, problems: [CHANGED] };
  }
  const { revision } = await shown;
  UsageOps.record(access, "publish", 1);
  UsageOps.flushSoon(access);
  return {
    ok: true,
    revision,
    category: category.id,
    forkedFrom: now.forkedFrom ?? null,
    pictures: picturesOf(now).length,
    entry: {
      title: now.title ?? "",
      description: now.description ?? "",
      audience: now.audience ?? "general",
      beats: now.beats.length,
      durationSeconds,
      sources: sourcesOf(now),
      narration: now.beats.flatMap((b) => b.lines.map((l) => l.text)),
    },
  };
}

/**
 * What a viewer loads first, as the local server answers it. `now`
 * gives the story as it is, read after the last wait, so the beats,
 * the lines on their way and the count of messages sent are of one
 * moment (#210).
 */
export async function viewerState(
  host: Host,
  now: () => {
    readonly record: SessionRecord;
    /** Its library versions as they leave the server (Session.served). */
    readonly libraries: readonly LibraryVersion[];
    readonly speaking: readonly string[];
    readonly seq: number;
  },
): Promise<Record<string, unknown>> {
  const prefs = await host.prefs?.load();
  const build = host.viewerBuild?.();
  const events = await host.store.readEvents();
  const { record, libraries, speaking, seq } = now();
  const beats = [...record.beats];
  const transport = sharedTransport(events, beats);
  return {
    id: record.id,
    beats,
    libraries: [...libraries],
    speaking,
    seq,
    played: playedBeats(events, beats),
    ...(transport === undefined ? {} : { transport }),
    speech: host.tts !== null,
    // The page downloads as HTML here; a video is made in the browser
    // from the story's page on the site, so the viewer offers none.
    video: false,
    // Not "build", which views made before they could tell what they
    // can't draw take as reason enough to warn.
    ...(build === undefined ? {} : { viewerBuild: build }),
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
 * but something reached it since; "shown" when it ever committed a
 * beat, which its studio lists; "kept" when it holds anything else;
 * and "abandoned" when it holds something but never showed a beat, and
 * nothing reached it for `draftIdleMs`.
 *
 * Nothing made means no beat was ever committed (a reset does not undo
 * that), and it holds no component, carried component, draft, picture,
 * narration, title, description or poster. Such an explainer is what a
 * conversation's first tool call makes before it commits anything, or
 * what scene_new made; it shows nothing, so its name is all that is
 * lost, and a call naming it is told to start anew. Nothing shared or
 * published is ever one: sharing asks for a beat.
 *
 * An abandoned one was begun: a draft, a library or a picture, in a
 * story that never showed a beat. The person's list never shows it, so
 * they can neither see nor delete it, and after a long idle its
 * conversation is long over: it is deleted as any story is.
 */
export function emptiness(
  access: StoryContextAccess,
  now: number,
  idleMs: number,
  draftIdleMs: number,
): Emptiness {
  const { context } = access;
  const c = StorySql.selectContents(context.sql, context.entity);
  if (c.everCommitted !== 0 || c.beats > 0) {
    return "shown";
  }
  const last = Math.max(c.touched ?? 0, Date.parse(c.created));
  if (
    c.named !== 0 ||
    c.libraries + c.images + c.carried + c.drafts > 0 ||
    MediaSql.holdsAny(context.sql, context.entity)
  ) {
    return now - last < draftIdleMs ? "kept" : "abandoned";
  }
  return now - last < idleMs ? "recent" : "empty";
}

/** What an explainer says when its studio's clean-up asks (emptiness). */
export type Emptiness = "empty" | "recent" | "shown" | "kept" | "abandoned";

export type { StoryContextAccess as ContextAccess };
