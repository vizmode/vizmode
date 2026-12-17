/**
 * StoryDomain: one per explainer. It keeps the explainer's record, holds
 * its viewers' sockets, speaks its narration, and serves its MCP tools,
 * all through core's Session, unchanged. It also keeps the index of
 * the assets the explainer may serve, its poster, and its exported page.
 *
 * Its RPC methods and its fetch are reached only through the Worker and
 * the person's studio, never from the network directly, and each call
 * names the studio it acts for, which must be the story's own.
 */

import { DurableObject } from "cloudflare:workers";
import type { McpHttpHandler } from "@modelcontextprotocol/server";
import type {
  ForkOrigin,
  Host,
  PublicStory,
  Session,
  SessionRecord,
  StoryContent,
  ViewerEvent,
  ViewerVoice,
} from "@vizmode/core/hosted";
import { Session as SessionClass, openingOf } from "@vizmode/core/hosted";
import type { CategoryId } from "@vizmode/core/categories";
import { categoryOf, isCategoryId } from "@vizmode/core/categories";
import type { StoryName } from "@vizmode/core/naming";
import { nameProblems } from "@vizmode/core/naming";
import type { Env } from "../cloudflare.ts";
import * as AssetClient from "../asset/asset-client.ts";
import { UNTITLED } from "../card/card.ts";
import type { CardSource } from "../card/card.ts";
import * as CardR2 from "../card/card-r2.ts";
import * as EngineSql from "../engine/engine-sql.ts";
import type { StoredPage } from "../export/export-r2.ts";
import * as ExportOps from "../export/export-ops.ts";
import * as ExportR2 from "../export/export-r2.ts";
import * as FreezeOps from "../freeze/freeze-ops.ts";
import * as FreezeSql from "../freeze/freeze-sql.ts";
import * as NarrationOps from "../narration/narration-ops.ts";
import * as NarrationSql from "../narration/narration-sql.ts";
import * as MediaOps from "../media/media-ops.ts";
import * as MediaSql from "../media/media-sql.ts";
import { mcpHandler } from "../mcp/mcp-ops.ts";
import type * as Poster from "../poster/poster.ts";
import * as PosterOps from "../poster/poster-ops.ts";
import * as PosterR2 from "../poster/poster-r2.ts";
import * as PosterSql from "../poster/poster-sql.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import * as ShareR2 from "../share/share-r2.ts";
import * as SharedOps from "../shared/shared-ops.ts";
import * as SharedSql from "../shared/shared-sql.ts";
import * as VerdictR2 from "../verdict/verdict-r2.ts";
import { studio } from "../studio/studio-client.ts";
import { alarmBy } from "../util/alarm.ts";
import { HttpError, toHttpErrorResponse } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import * as ViewerOps from "../viewer/viewer-ops.ts";
import * as ViewerSql from "../viewer/viewer-sql.ts";
import type * as Story from "./story.ts";
import type { OwnLibrary } from "./story-client.ts";
import {
  CALLER_HEADER,
  CLIENT_HEADER,
  SANDBOX_HEADER,
} from "./story-client.ts";
import { asRequest, guardSandbox } from "../sandbox/sandbox.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import * as UsageSql from "../usage/usage-sql.ts";
import { storyRefused } from "../usage/usage-text.ts";
import * as StoryOps from "./story-ops.ts";
import * as StorySql from "./story-sql.ts";

export class StoryDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Story.Context | undefined;
  #host: Host | undefined;
  #session: Promise<Session> | undefined;
  #mcp: McpHttpHandler | undefined;
  /** A poster being drawn, which a second asker waits for. */
  #drawing: Promise<Poster.Val> | undefined;
  /** An export being made, likewise. */
  #exporting: Promise<StoredPage> | undefined;
  /** Snapshots being kept (freeze-ops.ts), one drain at a time. */
  #preparing: Promise<void> | undefined;
  /** Whether starting this story was admitted (mcp-ops.ts). */
  #storyAdmitted = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
    // A sandbox request fetches nothing outside the service (sandbox.ts).
    guardSandbox(env);
  }

  /** Makes the explainer; its studio calls this, and nothing else does. */
  create(def: Story.Def): Story.Val {
    if (initStoryDomain(this) !== undefined) {
      throw new HttpError(409, `the explainer ${def.storyId} exists`);
    }
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const entity = StorySql.insert(this.ctx.storage.sql, def);
    // Made after the asset registry: every key it comes to hold, it
    // holds there first (media-ops.ts).
    MediaSql.insertHeld(this.ctx.storage.sql, entity);
    return initStoryContext(this, entity).entity;
  }

  /** The record as stored, for a view of it that another story serves. */
  record(caller: Story.Caller): SessionRecord {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return record;
  }

  events(caller: Story.Caller): ViewerEvent[] {
    const context = this.#check(caller);
    return StorySql.selectEvents(context.sql, context.entity);
  }

  appendEvent(caller: Story.Caller, event: ViewerEvent): void {
    const context = this.#check(caller);
    StorySql.appendEvent(context.sql, context.entity, event);
  }

  /**
   * What a viewer page loads first, as the local server answers it, and
   * the story's narration, which the owner's player shows (Session.voice):
   * the page is the owner's alone (viewer-api.ts). Opening it voices
   * nothing.
   */
  async viewerState(caller: Story.Caller): Promise<Record<string, unknown>> {
    const context = this.#check(caller);
    StoryOps.touch({ context });
    if (StorySql.loadRecord(context.sql, context.entity) === null) {
      throw new HttpError(404, "no such explainer");
    }
    const session = await this.#sessionOf(context);
    const voice = await session.opened();
    // After the last wait, at one moment: the beats, the lines on their
    // way (read after opening, which may have set lines voicing) and
    // the count of messages sent, which says the state holds what they
    // told (#210). The view waits for these lines, and for no other line
    // without audio.
    const state = await StoryOps.viewerState(this.#hostOf(context), () => ({
      record: session.record,
      libraries: session.servedLibraries(),
      speaking: session.speaking(),
      seq: ViewerSql.selectSeq(context.sql),
    }));
    return { ...state, voice };
  }

  /**
   * The owner asked, from their player on the site, to narrate the
   * story (Session.narrateStory): the page is theirs alone
   * (viewer-api.ts). Answers the story's narration as it stands, the
   * request under way in it.
   */
  async narrate(caller: Story.Caller): Promise<ViewerVoice> {
    const context = this.#check(caller);
    StoryOps.touch({ context });
    if (StorySql.loadRecord(context.sql, context.entity) === null) {
      throw new HttpError(404, "no such explainer");
    }
    const session = await this.#sessionOf(context);
    return session.narrateStory().voice;
  }

  /**
   * Whether the asset by this key is the explainer's to serve (#77):
   * R2 is keyed by content across everyone's explainers, so owning the
   * explainer says nothing of a key fetched through it.
   */
  holdsAsset(caller: Story.Caller, key: string): boolean {
    const context = this.#check(caller);
    return MediaSql.holdsAsset(context.sql, context.entity, key);
  }

  /**
   * The story's poster, drawn now if it may have changed since it was
   * last drawn, or null when the story has no beats to show.
   */
  async poster(caller: Story.Caller): Promise<Poster.Served | null> {
    const context = this.#check(caller);
    const had = PosterOps.stored({ context });
    const current = had?.stale === 0 ? had : await this.#drawPoster();
    return current.stamp === null || current.bytes === null
      ? null
      : { stamp: current.stamp, bytes: current.bytes };
  }

  /**
   * What the story's share card shows as it stands (card-ops.ts): its
   * title, category and running time, and its poster's stamp, the
   * poster drawn now if it may have changed; null when it has no
   * poster, having no beats.
   */
  async cardSource(caller: Story.Caller): Promise<CardSource | null> {
    const context = this.#check(caller);
    const poster = await this.poster(caller);
    if (poster === null) {
      return null;
    }
    const session = await this.#sessionOf(context);
    const record = session.record;
    const category =
      record.category === undefined
        ? undefined
        : categoryOf(record.category.id);
    return {
      facts: {
        title: record.title ?? UNTITLED,
        category: category?.label ?? null,
        seconds: Math.round(await session.duration()),
      },
      poster: poster.stamp,
    };
  }

  /**
   * The story exported as one standalone page, in R2: made now if the
   * story changed since it was last made. Its name and size, or null
   * when the story has no beats to export.
   */
  async exportPage(caller: Story.Caller): Promise<StoredPage | null> {
    const context = this.#check(caller);
    if (StorySql.selectContents(context.sql, context.entity).beats === 0) {
      return null;
    }
    return this.#export(context);
  }

  /**
   * The story as it stands, as the site's player plays it, or null
   * when it has no beats to play.
   */
  async content(caller: Story.Caller): Promise<StoryContent | null> {
    const context = this.#check(caller);
    if (StorySql.selectContents(context.sql, context.entity).beats === 0) {
      return null;
    }
    const session = await this.#sessionOf(context);
    return StoryOps.contentOf(session);
  }

  /** What a share link's page shows of the story besides the story. */
  about(caller: Story.Caller): StoryOps.About {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return StoryOps.aboutOf(record);
  }

  /** What the story says first, for a title it lacks (core's openingOf). */
  opening(caller: Story.Caller): string {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return openingOf(record.beats);
  }

  /** What publishing weighs of the story, for its owner's Share sheet. */
  publishing(caller: Story.Caller): StoryOps.Publishing {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return StoryOps.publishingOf(record);
  }

  /**
   * The story's public form, as a fork copies it: asked by this
   * Worker's fork (fork-ops.ts) for a story whose share link it found,
   * naming the studio the link's row names.
   */
  publicStory(caller: Story.Caller): PublicStory {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    return StoryOps.publicFormOf(record);
  }

  /**
   * Makes this new explainer a copy of a story's public form, for its
   * own studio, which made it a moment before; the studio's listing
   * learns of it before this answers.
   */
  async fork(
    caller: Story.Caller,
    form: PublicStory,
    from: ForkOrigin | null,
  ): Promise<void> {
    const context = this.#check(caller);
    // A session opened before the copy would hold the empty record.
    this.#session = undefined;
    this.#opened = undefined;
    const record = await StoryOps.fork({ context }, form, from);
    PosterOps.noteChange({ context });
    await studio(this.env, context.entity).noteExplainer(
      StoryOps.listingOf(record),
    );
  }

  /**
   * Makes the story a new revision of itself from a public form, for
   * the maintainer's import into a curated story (review-ops.ts): its
   * content is the form's from now on (StoryOps.replace), its poster is
   * drawn again, and its studio's listing learns of it before this
   * answers. Its viewers are closed, to open on the new record.
   */
  async replace(caller: Story.Caller, form: PublicStory): Promise<void> {
    const context = this.#check(caller);
    const record = await StoryOps.replace({ context }, form);
    this.#session = undefined;
    this.#opened = undefined;
    for (const ws of this.ctx.getWebSockets()) {
      ws.close(1012, "this story was replaced");
    }
    PosterOps.noteChange({ context });
    await studio(this.env, context.entity).noteExplainer(
      StoryOps.listingOf(record),
    );
  }

  /**
   * The story's own components and modules as its latest beat renders
   * with them, and its name: what scene_new's `library` may carry from
   * it into another story of its owner's (fork-ops.ts).
   */
  ownLibrary(caller: Story.Caller): OwnLibrary {
    const context = this.#check(caller);
    const record = StorySql.loadRecord(context.sql, context.entity);
    if (record === null) {
      throw new HttpError(404, "no such explainer");
    }
    const latest = record.beats.at(-1)?.library ?? 0;
    const version = record.libraries[latest - 1];
    return {
      ...(record.title === undefined ? {} : { title: record.title }),
      ...(version === undefined
        ? {}
        : {
            library: { sources: version.sources, compiled: version.compiled },
          }),
    };
  }

  /**
   * Takes components and modules from another of its owner's stories
   * as pending (core's Session.carry): scene_new's `library`, into the
   * new explainer the Worker made for it a moment before.
   */
  async carry(
    caller: Story.Caller,
    sources: Readonly<Record<string, string>>,
    sandbox = false,
  ): Promise<void> {
    const context = this.#check(caller);
    // Opening the session may voice what it can, which a scene_new at
    // the sandbox asks for none of (sandbox.ts).
    await asRequest(sandbox, async () => {
      const session = await this.#sessionOf(context);
      await session.carry(sources);
    });
  }

  /** How many beats the story has committed. */
  beats(caller: Story.Caller): number {
    const context = this.#check(caller);
    return StorySql.selectContents(context.sql, context.entity).beats;
  }

  /**
   * Sets the category as the person chose it, which the model keeps
   * from now on, and tells the studio's listing before answering.
   */
  async setCategory(caller: Story.Caller, id: CategoryId): Promise<void> {
    const context = this.#check(caller);
    if (!isCategoryId(id)) {
      throw new HttpError(400, "not a category");
    }
    const session = await this.#sessionOf(context);
    await session.setCategory(id);
    await studio(this.env, context.entity).noteExplainer(
      StoryOps.listingOf(session.record),
    );
  }

  /**
   * Names the story as the person chose (core's Session.rename), which
   * the model keeps from now on, and tells the studio's listing before
   * answering. Says whether anything changed.
   */
  async rename(caller: Story.Caller, name: StoryName): Promise<boolean> {
    const context = this.#check(caller);
    const problems = nameProblems(name);
    if (problems.length > 0) {
      throw new HttpError(400, problems.join(" "));
    }
    const session = await this.#sessionOf(context);
    const changed = await session.rename(name);
    if (changed) {
      await studio(this.env, context.entity).noteExplainer(
        StoryOps.listingOf(session.record),
      );
    }
    return changed;
  }

  /**
   * The story as it stands, submitted for the gallery, at once: the
   * gallery's fields and the revision its snapshot is to be kept under;
   * or what stops it, said for its author. Its snapshot is kept once
   * the submission is recorded (prepare). `counted` false: its series'
   * publishing asked the publishing limit for it already.
   */
  async submit(
    caller: Story.Caller,
    counted = true,
  ): Promise<StoryOps.Submitted> {
    const context = this.#check(caller);
    const session = await this.#sessionOf(context);
    return StoryOps.submitted({ context }, session, counted);
  }

  /**
   * Keeps the snapshot of a submission just recorded, in the
   * background, and tells PublicDomain once it has (freeze-ops.ts):
   * answers as soon as it is asked for. Asked again for the same
   * revision, as a submission submitted twice is, it is kept once.
   */
  async prepare(caller: Story.Caller, revision: string): Promise<void> {
    const context = this.#check(caller);
    const now = Date.now();
    FreezeOps.request({ context }, revision, now);
    if (
      StoryOps.testFaults(this.env).faults?.includes("prepare-waits") === true
    ) {
      return;
    }
    await alarmBy(this.ctx.storage, now);
  }

  /**
   * Keeps the snapshot as `prepare` does, but answers once it has been
   * tried: for the maintainer's import (review-ops.ts), which shows the
   * submission ready for review. A try that failed is tried again later.
   */
  async prepareNow(caller: Story.Caller, revision: string): Promise<void> {
    const context = this.#check(caller);
    FreezeOps.request({ context }, revision, Date.now());
    // A drain under way may have looked for work before this was asked.
    await this.#prepareDue(context);
    await this.#prepareDue(context);
    const next = FreezeOps.nextDue({ context });
    if (next !== null) {
      await alarmBy(this.ctx.storage, next);
    }
  }

  /**
   * Notes whether the story is shared by link, as the PublicDomain
   * tells it: shared, it keeps a snapshot of what it shows for visitors
   * to play (shared-ops.ts), at once and after each change; unshared,
   * its snapshots go. Telling it twice changes nothing.
   */
  async setShared(caller: Story.Caller, shared: boolean): Promise<void> {
    const context = this.#check(caller);
    const now = Date.now();
    await SharedOps.setShared({ context }, shared, now);
    if (shared) {
      await alarmBy(this.ctx.storage, now);
    }
  }

  /**
   * Shares the story's snapshot now, as its owner shares it: kept, and
   * told to the PublicDomain, before this answers, so the link plays
   * the moment the owner has it. Answers the revision visitors play,
   * or null with no beat to play.
   */
  async keepShared(caller: Story.Caller): Promise<string | null> {
    const context = this.#check(caller);
    await SharedOps.setShared({ context }, true, Date.now());
    return this.#keepShared(context);
  }

  /**
   * Holds assets for this new story before they are stored, as the
   * maintainer's import (review-ops.ts) stores a story's before
   * copying it here.
   */
  async holdAssets(
    caller: Story.Caller,
    keys: readonly string[],
  ): Promise<void> {
    const context = this.#check(caller);
    await MediaOps.hold({ context }, keys);
  }

  /**
   * Deletes the story, completely and at once, as its studio asks once
   * its links are gone (studio-ops.ts): its viewers are closed; its
   * exported page, poster and every submission's snapshot are deleted
   * from R2; what it holds of the shared assets is released, and each
   * asset no other story holds is deleted with it (asset/); and last
   * its storage, the record, history, events and indexes, goes whole.
   *
   * Asked again after a failure part way, it finishes: each step can be
   * done twice. Work of its session still under way (speech, a poster,
   * an export) is refused from the first step, and waited for, so none
   * of it lands after.
   */
  async deleteStory(caller: Story.Caller): Promise<void> {
    const context = this.#check(caller);
    context.deleted = true;
    for (const ws of this.ctx.getWebSockets()) {
      ws.close(1001, "this story was deleted");
    }
    await this.ctx.storage.deleteAlarm();
    await Promise.allSettled([
      ...context.holding,
      this.#drawing,
      this.#exporting,
      this.#preparing,
      this.#sharing,
    ]);
    // A story made before the registry says first what it held, so that
    // what only it held is known, and deleted once the registry is sealed.
    await MediaOps.holdAll({ context });
    const media = this.env.media;
    await ExportR2.deletePage(media, context.entity);
    await PosterR2.deletePoster(media, context.entity);
    await CardR2.deleteCards(media, context.entity);
    await PublicationR2.deleteAllSnapshots(media, context.entity);
    await ShareR2.prune(media, context.entity, 0);
    await VerdictR2.deleteReviews(media, context.entity.storyId);
    await AssetClient.releaseAssets(this.env, context.entity.storyId);
    // What the story did still counts for its person once it is gone;
    // a report that fails now is lost with the story, never retried.
    await UsageOps.flush({ context }).catch((err: unknown) =>
      console.error(err),
    );
    await this.ctx.storage.deleteAll();
    this.#forget();
  }

  /**
   * Holds every key of the story's index in the asset registry, for a
   * story made before it: the maintainer's backfill asks each story
   * (review-api.ts), reaching it by its object's id, before sealing
   * the registry. Answers how many keys it held, or null for an object
   * that holds no story.
   */
  async holdAll(): Promise<number | null> {
    const context = initStoryDomain(this);
    if (context === undefined) {
      return null;
    }
    return MediaOps.holdAll({ context });
  }

  /**
   * Deletes what was kept of a submission that nothing needs any more,
   * and keeps none of it from now on: one being kept as this is asked
   * is deleted once PublicDomain says nothing wants it (freeze-ops.ts).
   */
  async dropSnapshot(caller: Story.Caller, revision: string): Promise<void> {
    const context = this.#check(caller);
    FreezeOps.drop({ context }, revision);
    await PublicationR2.deleteSnapshot(
      this.env.media,
      context.entity,
      revision,
    );
  }

  /**
   * Discards the explainer if nothing was ever made in it and nothing
   * has reached it for `idleMs`, as its studio's clean-up asks: its
   * storage goes, and with nothing made in it, it has nothing in R2 of
   * its own, and holds no asset but what a refused copy may have. A
   * draft that never showed a beat and lay idle for `draftIdleMs` is
   * deleted whole, as the person deleting a story would (deleteStory).
   * Idle as of `now`, its studio's time (studio-domain.ts's sweepNow).
   */
  async discardIfEmpty(
    caller: Story.Caller,
    idleMs: number,
    draftIdleMs: number,
    now: number,
  ): Promise<"discarded" | Exclude<StoryOps.Emptiness, "empty" | "abandoned">> {
    const context = this.#check(caller);
    const verdict = StoryOps.emptiness({ context }, now, idleMs, draftIdleMs);
    if (verdict === "abandoned") {
      await this.deleteStory(caller);
      return "discarded";
    }
    if (verdict !== "empty") {
      return verdict;
    }
    context.deleted = true;
    for (const ws of this.ctx.getWebSockets()) {
      ws.close(1001, "this explainer is gone");
    }
    await this.ctx.storage.deleteAlarm();
    await Promise.allSettled([...context.holding]);
    // A copy refused part way may have held what it found gone.
    await AssetClient.releaseAssets(this.env, context.entity.storyId);
    await this.ctx.storage.deleteAll();
    this.#forget();
    return "discarded";
  }

  /** Forgets everything in memory of a story whose storage is gone. */
  #forget(): void {
    this.context = undefined;
    this.#host = undefined;
    this.#session = undefined;
    this.#mcp = undefined;
    this.#opened = undefined;
  }

  /**
   * The MCP endpoint, `/mcp`, and a viewer's live socket, `/live`, as
   * the Worker passes them in with the caller's studio in a header.
   */
  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    try {
      const studioId = request.headers.get(CALLER_HEADER);
      if (studioId === null) {
        throw new HttpError(403, "a request into a story names its studio");
      }
      const context = this.#check({ studioId });
      StoryOps.touch({ context });
      if (url.pathname === "/live") {
        return ViewerOps.accept(this.ctx, request);
      }
      if (url.pathname === "/mcp") {
        this.#client = request.headers.get(CLIENT_HEADER) ?? this.#client;
        this.#mcp ??= mcpHandler({
          env: this.env,
          caller: { studioId: context.entity.studioId },
          session: () => this.#sessionOf(context),
          holdsAsset: (key) =>
            MediaSql.holdsAsset(context.sql, context.entity, key),
          exportPage: () => this.#export(context),
          startsStory: async () => {
            const c = StorySql.selectContents(context.sql, context.entity);
            if (c.everCommitted !== 0) {
              return { first: false };
            }
            // Admitted once, however often a first beat is refused and
            // tried again, while the object stays in memory.
            if (!this.#storyAdmitted) {
              const admitted = await UsageOps.admit(
                { context },
                { kind: "story", amount: 1 },
              );
              if (admitted.refusal !== null) {
                return {
                  first: true,
                  refused: storyRefused(
                    admitted.refusal,
                    Date.now(),
                    "scene_beat",
                  ),
                };
              }
              this.#storyAdmitted = true;
            }
            return { first: true };
          },
          startedStory: () => {
            const c = StorySql.selectContents(context.sql, context.entity);
            if (c.everCommitted !== 0) {
              UsageOps.record({ context }, "story", 1);
              UsageOps.flushSoon({ context });
            }
          },
        });
        // Everything the request sets off runs as it came, the
        // sandbox's or not, so a request to /sandbox asks for no speech
        // and fetches nothing outside the service (sandbox.ts).
        const mcp = this.#mcp;
        return await asRequest(
          request.headers.get(SANDBOX_HEADER) === "1",
          () => mcp.fetch(request),
        );
      }
      throw new HttpError(404, "not found");
    } catch (error) {
      if (!(error instanceof HttpError)) {
        console.error(error);
      }
      return toHttpErrorResponse(error);
    } finally {
      if (!request.bodyUsed) {
        await request.body?.pipeTo(new WritableStream());
      }
    }
  }

  /**
   * The alarm: keeps the snapshots of submissions due (freeze-ops.ts),
   * and is set again for the next one due; and, a moment after a
   * change, draws the poster if it changed. It also sends again any
   * usage report that failed (usage-ops.ts).
   */
  override async alarm(): Promise<void> {
    const context = initStoryDomain(this);
    if (context === undefined) {
      return;
    }
    UsageOps.flushSoon({ context });
    // Each failure is the drain's to retry, at its own time.
    await this.#prepareDue(context);
    await this.#voiceDue(context);
    try {
      if (PosterOps.isDue({ context }, Date.now())) {
        await this.#drawPoster();
      }
    } catch (error) {
      // Not thrown on: the alarm would retry a picture that fails the
      // same way. The next change, or a page asking, tries again.
      console.error(error);
    }
    // Shared by link: what visitors play follows the change, unless a
    // failed try is backing off.
    if (SharedOps.mayTry({ context }, Date.now())) {
      await this.#keepShared(context).catch((error: unknown) => {
        console.error(error);
      });
    }
    const next = [
      FreezeOps.nextDue({ context }),
      NarrationOps.nextDue({ context }),
      SharedOps.nextDue({ context }),
      PosterOps.nextDue({ context }, Date.now()),
    ].filter((at) => at !== null);
    if (next.length > 0 && !context.deleted) {
      await alarmBy(this.ctx.storage, Math.min(...next));
    }
  }

  /**
   * Voices again, if it is time, lines a failure that may pass, or the
   * hourly limit, left silent (narration-ops.ts, Session.retry): those
   * alone, never lines left for want of minutes or with narration off,
   * and the next try is set by any failure it meets. Never thrown on,
   * since the alarm would only try again at once.
   */
  async #voiceDue(context: Story.Context): Promise<void> {
    if (context.deleted || !NarrationOps.take({ context }, Date.now())) {
      return;
    }
    try {
      const session = await this.#sessionOf(context);
      await session.retry();
    } catch (error) {
      console.error(error);
    } finally {
      NarrationOps.settle({ context });
    }
  }

  /** Keeps every snapshot due (FreezeOps.drain), one drain at a time. */
  #prepareDue(context: Story.Context): Promise<void> {
    this.#preparing ??= FreezeOps.drain(
      { context },
      {
        session: () => this.#sessionOf(context),
        page: () => this.#export(context),
        poster: () => this.#drawPoster(),
      },
      FreezeOps.toldOf({ context }),
    )
      .catch((error: unknown) => console.error(error))
      .finally(() => {
        this.#preparing = undefined;
      });
    return this.#preparing;
  }

  /**
   * Keeps the shared snapshot of what the story shows now, if it is new
   * (shared-ops.ts), one at a time; a failure backs off and is thrown.
   */
  #keepShared(context: Story.Context): Promise<string | null> {
    const owner = {
      storyId: context.entity.storyId,
      studioId: context.entity.studioId,
    };
    this.#sharing ??= SharedOps.keep(
      { context },
      {
        session: () => this.#sessionOf(context),
        poster: () => this.#drawPoster(),
      },
      (revision, about) =>
        publicDomain(this.env).sharedSnapshot(owner, revision, about),
    )
      .catch((error: unknown) => {
        SharedOps.failed({ context }, Date.now());
        throw error;
      })
      .finally(() => {
        this.#sharing = undefined;
      });
    return this.#sharing;
  }

  /** A shared snapshot being kept, which a second asker waits for. */
  #sharing: Promise<string | null> | undefined;

  /** A viewer's event or diagnostic, waking the object if it slept. */
  override async webSocketMessage(
    _ws: WebSocket,
    message: string | ArrayBuffer,
  ): Promise<void> {
    const context = initStoryDomain(this);
    const parsed = ViewerOps.parse(message);
    if (context === undefined || parsed === null) {
      return;
    }
    if ("report" in parsed) {
      console.log(
        `vizmode view ${context.entity.storyId}: ${parsed.report.slice(0, 500)}`,
      );
      return;
    }
    const session = await this.#sessionOf(context);
    await session.receive(parsed);
  }

  override webSocketClose(ws: WebSocket, code: number, reason: string): void {
    // Closed from the other end: close this end too, as the protocol
    // asks, unless the code is one that may not be sent.
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, reason);
    } catch {
      // Already closed.
    }
  }

  /** The story, if the caller's studio is the one whose it is. */
  #check(caller: Story.Caller): Story.Context {
    const context = initStoryDomain(this);
    if (context === undefined) {
      throw new HttpError(404, "no such explainer");
    }
    if (context.entity.studioId !== caller.studioId) {
      throw new HttpError(403, "this explainer is another person's");
    }
    return context;
  }

  #hostOf(context: Story.Context): Host {
    this.#host ??= StoryOps.hostOf(
      { context },
      () => this.#opened,
      () => this.#client,
    );
    return this.#host;
  }

  /**
   * The MCP client's name, as the latest request into the story gave it,
   * for the feedback it files. Memory is enough: the Worker names the
   * client on every request whose client or conversation it knows
   * (service.ts), and a report whose client is unknown is kept all the
   * same.
   */
  #client: string | undefined;

  /** The record of the session open in memory, if one is. */
  #opened: SessionRecord | undefined;

  /**
   * The story's session, opened if it is not open. Opening it voices
   * nothing, whoever opens it and for what: lines left with captions
   * are voiced only when the owner asks (Session.narrateStory), and a
   * beat committed at the sandbox keeps that it was made there.
   */
  #sessionOf(context: Story.Context): Promise<Session> {
    if (this.#session === undefined) {
      const opening = SessionClass.open(
        context.entity.storyId,
        this.#hostOf(context),
      );
      this.#session = opening.then((s) => {
        this.#opened = s.record;
        return s;
      });
      // A session that failed to open is opened again next time.
      this.#session.catch(() => {
        this.#session = undefined;
      });
    }
    return this.#session;
  }

  /** Draws the poster if it may have changed, one drawing at a time. */
  #drawPoster(): Promise<Poster.Val> {
    const context = initStoryDomain(this);
    if (context === undefined || context.deleted) {
      return Promise.reject(new HttpError(404, "no such explainer"));
    }
    this.#drawing ??= this.#sessionOf(context)
      .then((session) => PosterOps.refresh({ context }, session))
      .finally(() => {
        this.#drawing = undefined;
      });
    return this.#drawing;
  }

  /** Exports the story, one export at a time. */
  #export(context: Story.Context): Promise<StoredPage> {
    if (context.deleted) {
      return Promise.reject(new HttpError(404, "no such explainer"));
    }
    this.#exporting ??= this.#sessionOf(context)
      .then((session) => ExportOps.exportPage({ context }, session))
      .finally(() => {
        this.#exporting = undefined;
      });
    return this.#exporting;
  }
}

function migrations() {
  return [
    ...StorySql.migrations,
    ...EngineSql.migrations,
    ...MediaSql.migrations,
    ...PosterSql.migrations,
    ...UsageSql.migrations,
    ...FreezeSql.migrations,
    ...NarrationSql.migrations,
    ...SharedSql.migrations,
    ...ViewerSql.migrations,
  ];
}

function initStoryDomain(domain: StoryDomain): Story.Context | undefined {
  if (domain.context !== undefined) {
    return domain.context;
  }
  const entity = StorySql.select(domain.ctx.storage.sql);
  return entity === undefined ? undefined : initStoryContext(domain, entity);
}

function initStoryContext(
  domain: StoryDomain,
  entity: Story.Val,
): Story.Context {
  applyAspectMigrations(domain.ctx.storage.sql, migrations());
  domain.context = {
    env: domain.env,
    state: domain.ctx,
    storage: domain.ctx.storage,
    sql: domain.ctx.storage.sql,
    entity,
    deleted: false,
    holding: new Set(),
  };
  return domain.context;
}
