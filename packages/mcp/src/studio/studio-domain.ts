/**
 * StudioDomain: one per person. Its methods are called by RPC, from the
 * Worker and from the person's StoryDomains, never from the network.
 */

import { DurableObject } from "cloudflare:workers";
import { Serial, sync, untold } from "@vizmode/auth/census";
import type { StoryFind, ViewerPrefs } from "@vizmode/core/hosted";
import * as AccountOps from "../account/account-ops.ts";
import * as CensusOps from "../census/census-ops.ts";
import * as CensusSql from "../census/census-sql.ts";
import type { Env } from "../cloudflare.ts";
import { publicDomain } from "../public/public-client.ts";
import { alarmBy } from "../util/alarm.ts";
import { HttpError } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Series from "../series/series.ts";
import type {
  Changing,
  Listed,
  Making,
  Place,
  Step,
} from "../series/series-ops.ts";
import * as SeriesOps from "../series/series-ops.ts";
import * as SeriesSql from "../series/series-sql.ts";
import type * as Queued from "../series-queue/series-queue.ts";
import * as QueueOps from "../series-queue/series-queue-ops.ts";
import * as QueueSql from "../series-queue/series-queue-sql.ts";
import { submitQueued } from "../site/site-series-publish.ts";
import type { Room } from "../verdict/verdict-ops.ts";
import type * as Studio from "./studio.ts";
import type { ConversationAsk } from "./studio-ops.ts";
import * as StudioOps from "./studio-ops.ts";
import * as StudioSql from "./studio-sql.ts";

export class StudioDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Studio.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /**
   * Makes the studio if it is not made yet, and answers with it. The
   * Worker makes a person's on their first signed-in request, MCP or
   * viewer, with the person's id from vizmode-auth as the studio's.
   * Their account begins then, so they are given their handle then too
   * (the PublicDomain's index); should that fail, they are given it
   * the first time anything asks for it instead.
   */
  async ensure(ref: Studio.Ref): Promise<Studio.Val> {
    const context = initStudioDomain(this);
    if (context !== undefined) {
      if (context.entity.studioId !== ref.studioId) {
        throw new HttpError(409, `this studio is ${context.entity.studioId}`);
      }
      return context.entity;
    }
    applyAspectMigrations(this.ctx.storage.sql, migrations());
    const entity = StudioSql.insert(this.ctx.storage.sql, ref);
    const made = initStudioContext(this, entity).entity;
    try {
      await publicDomain(this.env).handleOf(ref.studioId);
    } catch (err) {
      console.error(err);
    }
    return made;
  }

  async conversation(ask: ConversationAsk): Promise<Studio.ConversationAnswer> {
    const answer = await StudioOps.conversation(
      { context: required(this) },
      ask,
    );
    await this.#tellCensus();
    return answer;
  }

  /** Sets the name publishing offers to credit the person by; null for their handle. */
  setCredit(credit: string | null): string | null {
    return StudioOps.setCredit({ context: required(this) }, credit).credit;
  }

  /**
   * The credit name, kept following the person's `handle` (studio-
   * ops.ts's followCredit); `held`, the handles they gave up and still
   * hold.
   */
  followCredit(handle: string, held: readonly string[]): string | null {
    return StudioOps.followCredit({ context: required(this) }, handle, held)
      .credit;
  }

  /** Follows the person's handle as they change it (followHandle). */
  followHandle(from: string, to: string): string | null {
    return StudioOps.followHandle({ context: required(this) }, from, to).credit;
  }

  /**
   * Deletes a batch of the person's explainers as their account is
   * deleted (studio-ops.ts's closeStories); true while any is left. A
   * studio never made has none.
   */
  async closeStories(): Promise<boolean> {
    const context = initStudioDomain(this);
    if (context === undefined) {
      return false;
    }
    const more = await StudioOps.closeStories({ context });
    await this.#tellCensus();
    return more;
  }

  /**
   * Empties the studio once its explainers are deleted: nothing of the
   * person's is left in it, and it is as if never made.
   */
  async wipe(): Promise<void> {
    const context = initStudioDomain(this);
    if (context !== undefined) {
      await this.#tellCensus(true);
      await StudioOps.wipe({ context });
    } else {
      // No studio, but perhaps a last sweep waiting (closeLater).
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
    }
    this.context = undefined;
  }

  /**
   * Runs the person's account's last sweep again on this object's
   * alarm until it succeeds, once their sign-in is gone (account-ops.ts's
   * finishDeletion). The sweep that succeeds wipes the studio, and this
   * with it. Kept apart from the studio's rows, which are gone by then.
   */
  async closeLater(personId: string): Promise<void> {
    const closing: Closing = { personId, attempts: 0 };
    await this.ctx.storage.put(CLOSING, closing);
    await alarmBy(this.ctx.storage, Date.now() + closeRetryMs(this.env, 0));
  }

  /** Deletes one of the person's explainers; false if there is none. */
  async deleteStory(storyId: string): Promise<boolean> {
    const deleted = await StudioOps.deleteStory(
      { context: required(this) },
      storyId,
    );
    await this.#tellCensus();
    return deleted;
  }

  /** Whether the person deleted an explainer by this name. */
  deleted(storyId: string): boolean {
    return StudioOps.deleted({ context: required(this) }, storyId);
  }

  async start(): Promise<string> {
    const storyId = await StudioOps.start({ context: required(this) });
    await this.#tellCensus();
    return storyId;
  }

  has(storyId: string): boolean {
    return StudioOps.has({ context: required(this) }, storyId);
  }

  /** The explainer a conversation is on, if it has one; changes nothing. */
  conversationStory(conversationId: string): string | null {
    return StudioOps.conversationStory(
      { context: required(this) },
      conversationId,
    );
  }

  async switchTo(
    ask: ConversationAsk & { readonly storyId: string },
  ): Promise<boolean> {
    return StudioOps.switchTo({ context: required(this) }, ask);
  }

  /** The person's stories scene_open's words name; changes nothing. */
  findStories(text: string): StoryFind {
    return StudioOps.findStories({ context: required(this) }, text);
  }

  async noteExplainer(note: Studio.ExplainerNote): Promise<void> {
    StudioOps.noteExplainer({ context: required(this) }, note);
    await this.#tellCensus();
  }

  noteOpenings(
    openings: readonly { readonly storyId: string; readonly opening: string }[],
  ): void {
    StudioOps.noteOpenings({ context: required(this) }, openings);
  }

  /** One page of the person's list, newest first (studio-ops.ts). */
  explainerPage(ask: StudioOps.PageAsk): StudioOps.ExplainerPage {
    return StudioOps.explainerPage({ context: required(this) }, ask);
  }

  /**
   * How many stories My stories lists for the person: for their
   * organization's admin, through the maintainer. None for a studio
   * never made. Only reads.
   */
  storyCount(): number {
    const context = initStudioDomain(this);
    return context === undefined
      ? 0
      : StudioSql.countShown(context.sql, context.entity);
  }

  /** The person's explainer with something to show that changed last. */
  latest(): Studio.ExplainerVal | null {
    const context = required(this);
    return StudioSql.selectLatestShown(context.sql, context.entity) ?? null;
  }

  /** One of the person's explainers, as their list shows it, or null. */
  explainer(storyId: string): Studio.ExplainerVal | null {
    const context = required(this);
    return (
      StudioSql.selectExplainer(context.sql, {
        studioId: context.entity.studioId,
        storyId,
      }) ?? null
    );
  }

  prefs(): ViewerPrefs | null {
    return StudioOps.prefs({ context: required(this) });
  }

  savePrefs(prefs: ViewerPrefs): void {
    StudioOps.savePrefs({ context: required(this) }, prefs);
  }

  // ---- Series (series/): the person's own stories, in an order. ----

  /** The person's series, newest first, each with its count and cover. */
  seriesList(): Listed[] {
    const context = required(this);
    return SeriesOps.listRows(context.sql, context.entity.studioId);
  }

  /** One of the person's series, with its stories in order; null if none. */
  series(seriesId: string): Series.Held | null {
    const context = required(this);
    return SeriesOps.heldRows(context.sql, {
      studioId: context.entity.studioId,
      seriesId,
    });
  }

  /** One of the person's series by its title, in any case; null if none. */
  seriesByTitle(title: string): Series.Held | null {
    const context = required(this);
    const series = SeriesSql.selectByTitle(
      context.sql,
      context.entity.studioId,
      title.trim(),
    );
    return series === undefined
      ? null
      : SeriesOps.heldRows(context.sql, series);
  }

  /**
   * What the person's list shows as each of these stories' title, or
   * what it says first for want of one, for the model's scene_series
   * and scene_series_change; null for neither, or a story not the
   * person's.
   */
  storyTitles(storyIds: readonly string[]): (string | null)[] {
    const context = required(this);
    return storyIds.map((storyId) => {
      const e = StudioSql.selectExplainer(context.sql, {
        studioId: context.entity.studioId,
        storyId,
      });
      return e?.title ?? (e?.opening === "" ? null : (e?.opening ?? null));
    });
  }

  /** The series a story of the person's is in, and its place; null if none. */
  seriesOfStory(
    storyId: string,
  ): (Series.Held & { readonly position: number }) | null {
    const context = required(this);
    return SeriesOps.seriesOfRows(
      context.sql,
      context.entity.studioId,
      storyId,
    );
  }

  /** Where each of these stories stands in its series: those in one alone. */
  seriesPlaces(storyIds: readonly string[]): Place[] {
    const context = required(this);
    return SeriesOps.placesRows(context.sql, context.entity.studioId, storyIds);
  }

  /** The series as the PublicDomain mirrors it; null if none. */
  seriesMirror(seriesId: string): Series.Mirror | null {
    return SeriesOps.mirror({ context: required(this) }, seriesId);
  }

  createSeries(making: Making): Promise<Step<Series.Held>> {
    const access = { context: required(this) };
    const studioId = access.context.entity.studioId;
    return this.#counted(
      SeriesOps.run(access, (sql, now) =>
        SeriesOps.createRows(sql, studioId, making, now),
      ),
    );
  }

  updateSeries(
    seriesId: string,
    changing: Changing,
  ): Promise<Step<Series.Held>> {
    const access = { context: required(this) };
    const ref = { studioId: access.context.entity.studioId, seriesId };
    return SeriesOps.run(access, (sql, now) =>
      SeriesOps.updateRows(sql, ref, changing, now),
    );
  }

  arrangeSeries(
    seriesId: string,
    stories: readonly string[],
    o: { readonly by: Series.By; readonly exact: boolean },
  ): Promise<Step<Series.Held>> {
    const access = { context: required(this) };
    const ref = { studioId: access.context.entity.studioId, seriesId };
    return this.#counted(
      SeriesOps.run(access, (sql, now) =>
        SeriesOps.arrangeRows(sql, ref, stories, o, now),
      ),
    );
  }

  placeStory(
    storyId: string,
    seriesId: string | null,
    by: Series.By,
  ): Promise<Step<Series.Held | null>> {
    const access = { context: required(this) };
    const studioId = access.context.entity.studioId;
    return this.#counted(
      SeriesOps.run(access, (sql, now) =>
        SeriesOps.placeRows(sql, studioId, storyId, seriesId, by, now),
      ),
    );
  }

  deleteSeries(seriesId: string): Promise<Step<Series.Ref>> {
    const access = { context: required(this) };
    const ref = { studioId: access.context.entity.studioId, seriesId };
    return this.#counted(
      SeriesOps.run(access, (sql) => SeriesOps.deleteRows(sql, ref)),
    );
  }

  // ---- A published series' stories waiting their turn (series-queue/). ----

  /** One pass of the line at a time: each reads what the last left. */
  readonly #draining = new Serial();

  /**
   * Puts these stories of a series being published in line for review,
   * then sends as many as the day's reviews have room for now; the
   * rest go on this object's alarm.
   */
  async queueSeries(
    stories: readonly Omit<Queued.Def, "studioId">[],
  ): Promise<void> {
    const access = { context: required(this) };
    QueueOps.queue(access, stories, Date.now());
    await this.#drain();
  }

  /** The stories of one of the person's series waiting their turn. */
  seriesWaiting(seriesId: string): string[] {
    return QueueOps.waiting({ context: required(this) }, seriesId);
  }

  /** Forgets the stories waiting for a series, as it is unpublished. */
  cancelSeriesQueue(seriesId: string): void {
    QueueOps.cancel({ context: required(this) }, seriesId);
  }

  /**
   * One pass of the line (QueueOps.drain), its room asked of the
   * PublicDomain, each story sent as its series' publishing would; and
   * the alarm set for the next, unless one is set sooner.
   */
  #drain(): Promise<void> {
    return this.#draining.run(async () => {
      const context = initStudioDomain(this);
      if (context === undefined) {
        return;
      }
      const studioId = context.entity.studioId;
      let next: number | null;
      try {
        next = await QueueOps.drain(
          { context },
          {
            room: async () => {
              const r = (await publicDomain(this.env).reviewRoom(
                studioId,
              )) as Room;
              return { room: r.room, retryAt: r.retryAt };
            },
            submit: (q) => submitQueued(this.env, studioId, q),
          },
          Date.now(),
        );
      } catch (err) {
        // The room went unanswered: the line stays, and is asked again.
        console.error(
          "vizmode studio: the series queue will be asked again",
          err,
        );
        next = Date.now() + QueueOps.DRAIN_RETRY_MS;
      }
      if (next !== null) {
        await alarmBy(this.ctx.storage, next);
      }
    });
  }

  /**
   * A deleted account's last sweep, while one is waiting (closeLater);
   * otherwise the clean-up of explainers nothing was made in
   * (studio-ops.ts), and a pass of a published series' stories waiting
   * their turn for review (series-queue/).
   */
  override async alarm(): Promise<void> {
    const closing = await this.ctx.storage.get<Closing>(CLOSING);
    if (closing !== undefined) {
      await this.#close(closing);
      return;
    }
    const context = initStudioDomain(this);
    if (context !== undefined) {
      await StudioOps.sweep({ context }, this.#sweepNow());
      await this.#tellCensus();
      await this.#drain();
    }
  }

  /**
   * Sets the clock the clean-up of explainers nothing was made in counts
   * their idle time on (studio-ops.ts's sweep) to `at`, where it stays
   * until set again, and has the clean-up look at once; null gives it
   * the wall clock back. For the tests alone, which reach this object
   * through their harness's bindings: an explainer they make stays,
   * however slowly a loaded computer runs them, until they move the
   * clock past its idle time (notebooks/ci.md, 2026-12-17). No route or
   * caller of this Worker reaches it, and it refuses unless the network
   * guard is on (VIZMODE_NO_NETWORK), which only the tests set.
   */
  async setSweepClock(at: number | null): Promise<void> {
    if (this.env.VIZMODE_NO_NETWORK === undefined) {
      throw new Error("the clean-up's clock is set only by the tests");
    }
    if (at === null) {
      this.ctx.storage.kv.delete(SWEEP_CLOCK);
    } else if (Number.isFinite(at)) {
      this.ctx.storage.kv.put(SWEEP_CLOCK, at);
      await alarmBy(this.ctx.storage, Date.now());
    } else {
      throw new Error("not a time");
    }
  }

  /** Now, as the clean-up counts idle time: the wall clock's, unless a test set theirs. */
  #sweepNow(): number {
    if (this.env.VIZMODE_NO_NETWORK !== undefined) {
      const set = this.ctx.storage.kv.get<number>(SWEEP_CLOCK);
      if (set !== undefined) {
        return set;
      }
    }
    return Date.now();
  }

  /** Runs the last sweep; set to run again, later each time, if it fails. */
  async #close(closing: Closing): Promise<void> {
    let done = false;
    try {
      done = (await AccountOps.deleteAccount(this.env, closing.personId)).ok;
    } catch (err) {
      console.error(err);
    }
    if (done) {
      // Its wipe took this too; nothing of the person's is left.
      await this.ctx.storage.deleteAlarm();
      await this.ctx.storage.deleteAll();
      this.context = undefined;
      return;
    }
    console.error("vizmode studio: an account's last sweep will run again");
    const next: Closing = { ...closing, attempts: closing.attempts + 1 };
    await this.ctx.storage.put(CLOSING, next);
    await alarmBy(
      this.ctx.storage,
      Date.now() + closeRetryMs(this.env, next.attempts),
    );
  }

  // ---- The census (census/): bare totals, never whose. ----

  /** One sync at a time, since each reads what the last told. */
  readonly #census = new Serial();

  /**
   * Tells the census what changed of the stories and series this studio
   * holds (@vizmode/auth/census); `gone`, as its account is deleted,
   * withdraws them all. Answers how many totals changed. Touches nothing
   * in a studio never made.
   */
  #syncCensus(gone = false): Promise<number> {
    return this.#census.run(async () => {
      const context = initStudioDomain(this);
      if (context === undefined) {
        return 0;
      }
      return sync(
        CensusSql.toldOf(context.sql),
        CensusOps.studioCounts(context.sql, context.entity, gone),
        (changed) => publicDomain(this.env).census(changed),
      );
    });
  }

  /**
   * The census told as a change happens, which never stops the change:
   * a telling that fails is told with the next, or by the backfill.
   */
  async #tellCensus(gone = false): Promise<void> {
    if (untold(this.env)) {
      return;
    }
    try {
      await this.#syncCensus(gone);
    } catch (err) {
      console.error("vizmode studio: the census was not told", err);
    }
  }

  /** A series' step, and then the census told what it changed. */
  async #counted<T>(step: Promise<T>): Promise<T> {
    const done = await step;
    await this.#tellCensus();
    return done;
  }

  /**
   * The backfill's visit (`review stats backfill`): tells the census
   * whatever it lacks of this studio. Throws when it could not, for the
   * maintainer to run it again.
   */
  async census(): Promise<{ readonly changed: number }> {
    return { changed: await this.#syncCensus() };
  }
}

/** Where a test's time for the clean-up is kept (setSweepClock). */
const SWEEP_CLOCK = "test-sweep-clock";

/** Where a deleted account's last sweep waits (closeLater). */
const CLOSING = "closing";

/** A last sweep waiting: whose, and how often it has failed. */
interface Closing {
  readonly personId: string;
  readonly attempts: number;
}

/**
 * How long a last sweep waits before its try after `attempts` failures:
 * a minute, then five, thirty and two hours, then every six hours, for
 * as long as it takes. The tests set one short wait for all.
 */
function closeRetryMs(env: Env, attempts: number): number {
  const given = Number(env.VIZMODE_CLOSE_RETRY_MS);
  if (Number.isFinite(given) && given > 0) {
    return given;
  }
  const minute = 60_000;
  return (
    [minute, 5 * minute, 30 * minute, 120 * minute][attempts] ?? 360 * minute
  );
}

function migrations() {
  return [
    ...StudioSql.migrations,
    ...SeriesSql.migrations,
    ...CensusSql.sentMigrations,
    ...QueueSql.migrations,
  ];
}

function initStudioDomain(domain: StudioDomain): Studio.Context | undefined {
  if (domain.context !== undefined) {
    return domain.context;
  }
  const entity = StudioSql.select(domain.ctx.storage.sql);
  return entity === undefined ? undefined : initStudioContext(domain, entity);
}

function initStudioContext(
  domain: StudioDomain,
  entity: Studio.Val,
): Studio.Context {
  applyAspectMigrations(domain.ctx.storage.sql, migrations());
  domain.context = {
    env: domain.env,
    state: domain.ctx,
    storage: domain.ctx.storage,
    sql: domain.ctx.storage.sql,
    entity,
  };
  return domain.context;
}

function required(domain: StudioDomain): Studio.Context {
  const context = initStudioDomain(domain);
  if (context === undefined) {
    throw new HttpError(404, "no such studio");
  }
  return context;
}
