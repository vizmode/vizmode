/**
 * PublicDomain: the one writer of what is public. It keeps each
 * story's page and whether it is shared (share/), the gallery's
 * submissions (publication/), series' pages (series-page/), and the one
 * index of handles (handle/), so that each change to them is checked
 * and made in one step, by one object, without knowing whose story or
 * page a stranger's id names. It keeps how people received what is
 * public too: their votes (vote/), the views (view/), and the gallery's
 * ranking by them, in snapshots (rank/), which its alarm keeps current.
 *
 * It answers no visitor. Every read of the site, a story's page, the
 * gallery and its search, a profile, a series, reads the read model in
 * global D1 (reads/), which this object mirrors after each change it
 * commits, and before answering whoever made it (mirror/), so their
 * next page shows it. A change that takes something out of view is
 * written to the read model first, and the edge's caches purged
 * (purge/), before it is committed here: the read model never shows
 * more than this object allows. The mirror's outbox is filled by
 * triggers in the same transaction as each change, and drained again
 * by the alarm until D1 holds it.
 *
 * It also keeps, for the maintainer alone, the index of the feedback
 * reports Claude files (feedback/), the review agent's verdicts
 * (verdict/), and the census's totals (census/): none of them public,
 * and none mirrored. Its methods are called by RPC from this Worker's
 * own entrypoints (SiteRpc, the review routes) and its other objects,
 * never from the network.
 *
 * Owner operations name the studio they act for, which the caller has
 * already checked holds the story; the rows keep it, and each change
 * is refused for any other studio.
 */

import { DurableObject } from "cloudflare:workers";
import type { Count } from "@vizmode/auth/census";
import { isCounts } from "@vizmode/auth/census";
import type { Viewing, Vote } from "@vizmode/site/contract";
import * as CardR2 from "../card/card-r2.ts";
import type { StoriesCensus } from "../census/census.ts";
import * as CensusOps from "../census/census-ops.ts";
import * as CensusSql from "../census/census-sql.ts";
import type { Env } from "../cloudflare.ts";
import type * as Feedback from "../feedback/feedback.ts";
import type { PageAsk } from "../feedback/feedback-ops.ts";
import * as FeedbackOps from "../feedback/feedback-ops.ts";
import * as FeedbackSql from "../feedback/feedback-sql.ts";
import * as HandleOps from "../handle/handle-ops.ts";
import * as HandleSql from "../handle/handle-sql.ts";
import type { Revocation } from "../mirror/mirror.ts";
import { keyText } from "../mirror/mirror.ts";
import * as MirrorOps from "../mirror/mirror-ops.ts";
import * as MirrorSql from "../mirror/mirror-sql.ts";
import type * as Publication from "../publication/publication.ts";
import type {
  Decided,
  Submission,
  SubmissionPage,
  Submitted,
} from "../publication/publication-ops.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import type { Purger } from "../purge/purge.ts";
import { purgerOf } from "../purge/purge-ops.ts";
import * as RankOps from "../rank/rank-ops.ts";
import * as RankSql from "../rank/rank-sql.ts";
import type { Handles, SeriesOwned, Status } from "../reads/reads.ts";
import type * as Series from "../series/series.ts";
import type * as SeriesPage from "../series-page/series-page.ts";
import { entryRevision } from "../series-page/series-page.ts";
import * as SeriesPageOps from "../series-page/series-page-ops.ts";
import * as SeriesPageSql from "../series-page/series-page-sql.ts";
import type * as Share from "../share/share.ts";
import * as StoryClient from "../story/story-client.ts";
import type { Owner } from "../share/share-ops.ts";
import * as ShareOps from "../share/share-ops.ts";
import * as ShareSql from "../share/share-sql.ts";
import { alarmBy } from "../util/alarm.ts";
import { HttpError } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import { rows } from "../util/sql.ts";
import { testCount } from "../util/test-faults.ts";
import {
  agentConfigured,
  budgetDayMsOf,
  dailyCapOf,
} from "../reviewer/reviewer-env.ts";
import type * as Verdict from "../verdict/verdict.ts";
import { rerunIdOf } from "../verdict/verdict.ts";
import type {
  AgentStatus,
  Begun,
  Gate,
  Settle,
  Settled,
} from "../verdict/verdict-ops.ts";
import * as VerdictOps from "../verdict/verdict-ops.ts";
import * as VerdictR2 from "../verdict/verdict-r2.ts";
import * as VerdictSql from "../verdict/verdict-sql.ts";
import type { ReviewOutcome } from "../reviewer/reviewer.ts";
import * as ViewOps from "../view/view-ops.ts";
import * as ViewSql from "../view/view-sql.ts";
import * as VoteOps from "../vote/vote-ops.ts";
import * as VoteSql from "../vote/vote-sql.ts";
import type * as Public from "./public.ts";
import * as PublicOps from "./public-ops.ts";

export type { Handles, SeriesOwned, Status } from "../reads/reads.ts";

/**
 * The most stories one call of `statuses` asks about: the longest page
 * of a person's list (studio-ops.ts's MAX_LIST_PAGE).
 */
const MAX_STATUSES = 100;

/** A vote cast, or why not (VoteOps.Refusal). */
export type Voted =
  | { readonly ok: true; readonly vote: Vote | null }
  | { readonly ok: false; readonly refusal: VoteOps.Refusal };

/** A handle claimed, or why not. */
export type HandleClaim =
  | {
      readonly ok: true;
      readonly handles: Handles;
      /** The handle given up for it; null when it was theirs already. */
      readonly previous: string | null;
    }
  | { readonly ok: false; readonly problems: readonly string[] };

/** How many of a closing account's stories one call forgets. */
const FORGET_BATCH = 100;

/**
 * How long a submission waits to be prepared before its story is asked
 * again, and again after that, should an ask be lost: its story keeps
 * the snapshot within seconds, and retries a failure itself
 * (freeze-ops.ts), so this is only the net beneath that.
 */
export const PREPARE_RECHECK_MS = 10 * 60_000;

/** How many stories one alarm asks again to prepare. */
const PREPARE_BATCH = 20;

/** What a change refused because it could not be taken out of view says. */
export const NOT_REVOKED =
  "VizMode couldn't take that out of view just now, so nothing changed. Try again in a moment.";

/** Where a test's time for review days is kept (setReviewClock). */
const REVIEW_CLOCK = "test-review-clock";

export class PublicDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Public.Context | undefined;
  /**
   * When each submission waiting to be prepared was last asked about
   * again, by story and revision (askPreparing). Memory is enough: an
   * object that forgot asks once more.
   */
  readonly #asked = new Map<string, number>();
  /**
   * The read model's writes, one at a time, in the order asked
   * (mirror-ops.ts): each runs once the one before has settled.
   */
  #chain: Promise<unknown> = Promise.resolve();
  /** Revocations under way, which every mirror batch applies again last. */
  readonly #holds: Revocation[] = [];
  #purger: Purger | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  // ---- The read model (mirror/): mirroring, revoking, its checks. ----

  #mirroring(): MirrorOps.Mirroring {
    this.#purger ??= purgerOf(this.env);
    return { db: this.env.reads, purger: this.#purger, holds: this.#holds };
  }

  /** Runs `work` once every write of the read model asked before has settled. */
  #serial<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#chain.then(work, work);
    this.#chain = run.catch(() => undefined);
    return run;
  }

  /**
   * Writes what changed to the read model, as each change does before
   * it answers, so whoever made it sees it on their next page. A
   * failure is the alarm's to try again, and never the change's.
   */
  async #mirror(): Promise<void> {
    const context = contextOf(this);
    try {
      const next = await this.#serial(() =>
        MirrorOps.drain({ context }, this.#mirroring()),
      );
      if (next !== null) {
        await alarmBy(context.storage, Math.max(next, Date.now() + 1000));
      }
    } catch (err) {
      console.error(
        "mirroring the read model failed; the alarm tries again",
        err,
      );
      await alarmBy(context.storage, Date.now() + MirrorOps.backoffMs(1));
    }
  }

  /**
   * Takes what `revocations` name out of view in the read model, and
   * off the edge, and only then commits the change (`commit`): refused,
   * changing nothing, if the read model can't be written. Whatever the
   * commit does, the entities revoked are mirrored again after, from
   * what this object then holds.
   */
  async #revoking<T>(
    revocations: readonly Revocation[],
    commit: () => T | Promise<T>,
  ): Promise<T> {
    const context = contextOf(this);
    this.#holds.push(...revocations);
    try {
      try {
        await this.#serial(async () => {
          for (const r of revocations) {
            await MirrorOps.revoke({ context }, this.#mirroring(), r);
          }
        });
      } catch (err) {
        console.error("revoking in the read model failed", err);
        throw new HttpError(503, NOT_REVOKED);
      }
      return await commit();
    } finally {
      for (const r of revocations) {
        this.#holds.splice(this.#holds.indexOf(r), 1);
      }
      MirrorSql.mark(
        context.sql,
        revocations.flatMap((r) => keysOf(context, r)),
      );
      await this.#mirror();
    }
  }

  /**
   * Where the read model stands: what waits in the outbox, and the
   * schema version this object applied, for the maintainer (`review
   * reads`).
   */
  mirrorStatus(): {
    readonly dirty: number;
    readonly purges: number;
    readonly failing: number;
    readonly next: number | null;
  } {
    const { sql } = contextOf(this);
    return {
      ...MirrorSql.countWaiting(sql),
      next: MirrorSql.selectNextDue(sql),
    };
  }

  /** One step of the backfill (mirror-ops.ts's backfillStep). */
  async mirrorBackfill(
    side: "writer" | "read-model",
    cursor: string,
  ): Promise<MirrorOps.Step> {
    const context = contextOf(this);
    return this.#serial(() =>
      MirrorOps.backfillStep({ context }, this.#mirroring(), side, cursor),
    );
  }

  /** One step of the verification (mirror-ops.ts's verifyStep). */
  async mirrorVerify(
    side: "writer" | "read-model",
    cursor: string,
  ): Promise<MirrorOps.Step> {
    const context = contextOf(this);
    return this.#serial(() =>
      MirrorOps.verifyStep({ context }, this.env.reads, side, cursor),
    );
  }

  /** The story's page's id, made now if it has none. */
  async page(owner: Owner): Promise<string> {
    const page = ShareOps.page({ context: contextOf(this) }, owner).shareId;
    await this.#mirror();
    return page;
  }

  // ---- How people received what is public (vote/, view/, rank/). ----

  /**
   * The person's vote on the story whose page this is: cast, changed,
   * or withdrawn (null). Refused for a story they may not see, as for
   * none, and for their own; checked and cast in one step. The caller
   * (site-ops.ts) has signed them in and limited their rate.
   */
  async vote(
    pageId: string,
    personId: string,
    vote: Vote | null,
  ): Promise<Voted> {
    const context = contextOf(this);
    const voted = context.storage.transactionSync((): Voted => {
      const refusal = VoteOps.mayVote(
        PublicOps.votableOf({ context }, pageId),
        personId,
      );
      if (refusal !== null) {
        return { ok: false, refusal };
      }
      const found = ShareOps.resolvePage({ context }, pageId)!;
      const now = VoteOps.cast(
        { context },
        { storyId: found.storyId, personId },
        vote,
        Date.now(),
      );
      RankSql.markChanged(context.sql, "scores");
      return { ok: true, vote: now };
    });
    if (voted.ok) {
      await alarmBy(
        context.storage,
        Date.now() + RankOps.snapshotEvery(context.env),
      );
      await this.#mirror();
    }
    return voted;
  }

  /**
   * That the story whose page this is started playing in a browser
   * (view/view-ops.ts): counted once per browser a day, if anyone but
   * its owner may see it and the viewer is not its owner. Added to its
   * count by the alarm, in a batch, and mirrored then. Answers
   * nothing, either way.
   */
  async view(
    pageId: string,
    viewing: Viewing,
    personId: string | null,
  ): Promise<void> {
    const context = contextOf(this);
    const story = PublicOps.votableOf({ context }, pageId);
    if (
      story === undefined ||
      !(story.shared || story.published) ||
      story.studioId === personId
    ) {
      return;
    }
    const now = Date.now();
    if (await ViewOps.record({ context }, story.storyId, viewing, now)) {
      await alarmBy(context.storage, now + RankOps.snapshotEvery(context.env));
    }
  }

  /**
   * Every few minutes while anything changed: adds the views counted
   * since to their stories, forgets the days before today (their
   * digests and secrets), ranks the gallery again if votes or views
   * changed, and deletes snapshots kept long enough. Comes back while
   * there is more to do: views to count, a day to forget, snapshots to
   * delete, the read model to catch up.
   */
  override async alarm(): Promise<void> {
    const context = contextOf(this);
    const now = Date.now();
    const next = context.storage.transactionSync(() => {
      if (ViewOps.rollUp({ context }, now) > 0) {
        RankSql.markChanged(context.sql, "scores");
      }
      const due = [RankOps.refresh({ context }, now)];
      if (ViewSql.selectAnyKept(context.sql)) {
        // Today's digests and secret, forgotten as the day ends.
        due.push(ViewOps.nextDayStart(now));
      }
      if (ViewSql.selectAnyUncounted(context.sql)) {
        due.push(now + RankOps.snapshotEvery(context.env));
      }
      const at = due.filter((d): d is number => d !== null);
      return at.length === 0 ? null : Math.min(...at);
    });
    // The tests hold the alarm here (public-alarm-ms) to let a request in
    // while it runs, as the awaits below do.
    const hold = testCount(context.env, "public-alarm-ms");
    if (hold !== undefined) {
      await new Promise((done) => setTimeout(done, hold));
    }
    const sweep = await sweepReviews(context, now);
    const asked = await askPreparing(context, this.#asked, now);
    let mirror: number | null;
    try {
      mirror = await this.#serial(() =>
        MirrorOps.drain({ context }, this.#mirroring()),
      );
    } catch (err) {
      console.error("mirroring the read model failed", err);
      mirror = now + MirrorOps.backoffMs(1);
    }
    const at = [next, sweep, asked, mirror].filter(
      (d): d is number => d !== null,
    );
    // By the earlier, never over an alarm set while this one ran: the
    // awaits above let requests in, and a view or a mirror asked for
    // then has set its own (getAlarm is null until something does), which
    // `next`, worked out before them, does not know of.
    if (at.length > 0) {
      await alarmBy(context.storage, Math.max(Math.min(...at), now + 1000));
    }
  }

  // ---- Handles (handle/): the one index of them. ----

  /** The person's handle, given them now if they have none. */
  async handleOf(personId: string): Promise<string> {
    const handle = HandleOps.ensure(
      { context: contextOf(this) },
      personId,
    ).handle;
    await this.#mirror();
    return handle;
  }

  /**
   * Each person's handle, if they have one, for the maintainer's list
   * of who used a promo code: only reads, so a person since deleted is
   * given none (null).
   */
  handlesKnown(personIds: readonly string[]): Record<string, string | null> {
    const { sql } = contextOf(this);
    const out: Record<string, string | null> = {};
    for (const personId of personIds.slice(0, 2000)) {
      out[personId] = HandleSql.selectOwn(sql, personId)?.handle ?? null;
    }
    return out;
  }

  /** What stops the person claiming `handle` now; nothing, if they may. */
  async checkHandle(personId: string, handle: string): Promise<string[]> {
    const context = contextOf(this);
    HandleOps.ensure({ context }, personId);
    const problems = HandleOps.check({ context }, personId, handle);
    await this.#mirror();
    return problems;
  }

  /**
   * Makes `handle` the person's, if they may have it, in one step no
   * other claim can come between: their old one is held for them, and
   * their published stories credited by it are credited by the new.
   */
  async claimHandle(personId: string, handle: string): Promise<HandleClaim> {
    const context = contextOf(this);
    const claimed = context.storage.transactionSync((): HandleClaim => {
      const claimed = HandleOps.claim({ context }, personId, handle);
      if (!claimed.ok) {
        return claimed;
      }
      if (claimed.previous !== null) {
        PublicationSql.renameCredit(
          context.sql,
          personId,
          claimed.previous,
          claimed.handle.handle,
        );
      }
      return {
        ok: true,
        handles: handlesOf(context, personId),
        previous: claimed.previous,
      };
    });
    await this.#mirror();
    return claimed;
  }

  /**
   * Forgets what is public of a studio whose account is being deleted,
   * as forget does for one story, a batch at a time: answers whether
   * any is left, for the caller to ask again. Once none is, its
   * handles are let go (HandleOps.forget), held a while for no one.
   * Every story and series of theirs leaves the read model and the
   * edge first, at once, before any is forgotten here.
   */
  async forgetStudio(studioId: string): Promise<boolean> {
    const context = contextOf(this);
    const series: string[] = [];
    const more = await this.#revoking([{ kind: "studio", studioId }], () =>
      context.storage.transactionSync(() => {
        const stories = new Set([
          ...ShareSql.selectStoriesOf(context.sql, studioId, FORGET_BATCH),
          ...PublicationSql.selectStoriesOf(
            context.sql,
            studioId,
            FORGET_BATCH,
          ),
        ]);
        for (const storyId of stories) {
          PublicOps.forgetStory({ context }, { storyId, studioId });
        }
        if (stories.size > 0) {
          return true;
        }
        // Then their series' pages, listings and submissions.
        series.push(...SeriesPageOps.forgetStudio({ context }, studioId));
        if (series.length > 0) {
          RankSql.markChanged(context.sql, "members");
          return true;
        }
        // Then the votes they cast, their stories' totals recounted.
        if (VoteSql.deleteByPerson(context.sql, studioId, FORGET_BATCH) > 0) {
          RankSql.markChanged(context.sql, "scores");
          return true;
        }
        VerdictSql.deleteByStudio(context.sql, studioId);
        HandleOps.forget({ context }, studioId);
        return false;
      }),
    );
    for (const pageId of series) {
      await forgetSeriesFiles(context.env.media, pageId);
    }
    await alarmBy(
      context.storage,
      Date.now() + RankOps.snapshotEvery(context.env),
    );
    return more;
  }

  // ---- The census (census/): bare totals, for review alone. ----

  /** Adds what a studio says changed of what it holds. */
  census(changed: readonly Count[]): void {
    if (!isCounts(changed)) {
      throw new HttpError(400, "not a census's changes");
    }
    const context = contextOf(this);
    context.storage.transactionSync(() =>
      CensusSql.addCounts(context.sql, changed),
    );
  }

  /** The totals of stories, series and the queues. Only reads. */
  storiesCensus(now = Date.now()): StoriesCensus {
    return CensusOps.storiesCensus(contextOf(this), now);
  }

  /** Notes that a backfill reached every studio; answers when. */
  censusBackfilled(at = Date.now()): number {
    CensusSql.upsertBackfilled(contextOf(this).sql, "studios", at);
    return at;
  }

  // ---- Feedback (feedback/): the index triage reads, for review alone. ----

  /** Indexes a report just filed (feedback-sink.ts). */
  fileFeedback(def: Feedback.Def): boolean {
    return FeedbackOps.file({ context: contextOf(this) }, def);
  }

  /** One page of a state's reports, with their content. */
  feedbackReports(
    state: Feedback.State,
    ask: PageAsk = {},
  ): Promise<Feedback.ReportPage> {
    return FeedbackOps.reports({ context: contextOf(this) }, state, ask);
  }

  /** One report, whatever its state; null for no such report. */
  feedbackReport(reportId: string): Promise<Feedback.View | null> {
    return FeedbackOps.report({ context: contextOf(this) }, { reportId });
  }

  acknowledgeFeedback(reportId: string): Feedback.Outcome {
    return FeedbackOps.acknowledge({ context: contextOf(this) }, { reportId });
  }

  clearFeedback(
    reportId: string,
    how: Feedback.Disposition,
    resolve: boolean,
  ): Promise<Feedback.Outcome> {
    return FeedbackOps.clear(
      { context: contextOf(this) },
      { reportId },
      how,
      resolve,
    );
  }

  feedbackDispositions(ask: PageAsk = {}): Feedback.DispositionPage {
    return FeedbackOps.dispositions({ context: contextOf(this) }, ask);
  }

  /** Clears a deleted account's reports; answers how many. */
  forgetFeedbackOf(personId: string): number {
    return FeedbackOps.forgetPerson({ context: contextOf(this) }, personId);
  }

  /** One page of the backfill of the index from R2. */
  backfillFeedback(step: Feedback.BackfillStep): Promise<Feedback.Backfilled> {
    return FeedbackOps.backfill({ context: contextOf(this) }, step);
  }

  // ---- Sharing (share/). ----

  /**
   * Shares the story by its page's id. Its StoryDomain is told, by the
   * outbox (mirror-ops.ts's tell), to keep the snapshot visitors play;
   * the caller asks it at once too (StoryClient.keepShared), so the link
   * plays as soon as its owner has it.
   */
  async share(owner: Owner): Promise<Share.Val> {
    const shared = ShareOps.share({ context: contextOf(this) }, owner);
    await this.#mirror();
    return shared;
  }

  /** Stops sharing: out of view first, everywhere, then here. */
  async unshare(owner: Owner): Promise<void> {
    const context = contextOf(this);
    const page = ShareSql.selectByStory(context.sql, owner.storyId);
    if (page?.studioId !== owner.studioId) {
      return;
    }
    await this.#revoking(
      [{ kind: "story", storyId: owner.storyId, what: "unshare" }],
      () => ShareOps.unshare({ context }, owner),
    );
  }

  /**
   * That the story kept the snapshot of `revision` for visitors to play
   * (shared-ops.ts), with what its page shows besides: named on its
   * page while it is still shared, by its own studio. Answers whether
   * it was, so a snapshot kept as the story was unshared is let go.
   */
  async sharedSnapshot(
    owner: Owner,
    revision: string,
    about: Share.About,
  ): Promise<boolean> {
    const context = contextOf(this);
    const named = context.storage.transactionSync(() =>
      ShareSql.updateSnapshot(context.sql, owner, revision, about),
    );
    await this.#mirror();
    return named;
  }

  /** How many of a studio's stories are shared by link now, for review. */
  sharedCount(studioId: string): number {
    return ShareSql.countSharedOf(contextOf(this).sql, studioId);
  }

  /**
   * Each story's page made if it has none, then its link, submission
   * and totals: for an owner's list whose stories the read model has
   * no page of yet (site-ops.ts), and for review. At most MAX_STATUSES;
   * only rows of `studioId` are answered, whatever ids are asked about.
   */
  async statuses(
    studioId: string,
    storyIds: readonly string[],
  ): Promise<Status[]> {
    if (storyIds.length > MAX_STATUSES) {
      throw new HttpError(400, `at most ${MAX_STATUSES} stories at once`);
    }
    const context = contextOf(this);
    const shares = new Map(
      ShareSql.selectByStories(context.sql, storyIds)
        .filter((s) => s.studioId === studioId)
        .map((s) => [s.storyId, s]),
    );
    // Every story of the list has its page from now on.
    for (const storyId of storyIds) {
      if (!shares.has(storyId)) {
        shares.set(storyId, ShareOps.page({ context }, { storyId, studioId }));
      }
    }
    const publications = new Map(
      PublicationSql.selectByStories(context.sql, storyIds)
        .filter((p) => p.studioId === studioId)
        .map((p) => [p.storyId, p]),
    );
    const changes = new Map(
      PublicationSql.selectChanges(context.sql, [...publications.keys()]).map(
        (c) => [c.storyId, c],
      ),
    );
    // The totals of the studio's own stories only: each has its page.
    const own = storyIds.filter(
      (storyId) => shares.get(storyId)?.studioId === studioId,
    );
    const votes = new Map(
      VoteSql.selectTallies(context.sql, own).map((t) => [t.storyId, t]),
    );
    const views = new Map(
      ViewSql.selectCounts(context.sql, own).map((c) => [c.storyId, c.views]),
    );
    const out = storyIds.map((storyId): Status => {
      const s = shares.get(storyId);
      const p = publications.get(storyId);
      const v = votes.get(storyId);
      return {
        tally: {
          up: v?.up ?? 0,
          down: v?.down ?? 0,
          views: views.get(storyId) ?? 0,
        },
        storyId,
        page: s!.shareId,
        share:
          s === undefined || !s.shared
            ? null
            : {
                shareId: s.shareId,
                sharedAt: new Date(s.sharedAt).toISOString(),
              },
        publication:
          p === undefined
            ? null
            : PublicationOps.standingOf(p, changes.get(storyId) ?? null),
      };
    });
    await this.#mirror();
    return out;
  }

  // ---- The gallery's submissions (publication/). ----

  /**
   * Submits the story, or submits it again; answers its standing, the
   * revisions whose snapshots nothing needs any more, and whether its
   * story is to be asked to prepare it (PublicationOps.Submitted). A
   * story published before there were digests has its approved
   * content's read first (PublicationOps.digestApproved); the
   * submission is then weighed and written in one step, which nothing
   * comes between. One prepared already goes to the agent at once;
   * one still to be prepared goes once it is (`prepared`), and the
   * alarm asks its story again should it not be in a while.
   */
  async submit(def: Publication.Def): Promise<Submitted> {
    const context = contextOf(this);
    await PublicationOps.digestApproved({ context }, def);
    const submitted = PublicationOps.submit({ context }, def);
    const now = Date.now();
    if (submitted.prepare) {
      await alarmBy(context.storage, now + PREPARE_RECHECK_MS);
    } else if (
      agentConfigured(context.env) &&
      VerdictOps.request({ context }, submitted.standing, def.studioId, now)
    ) {
      await alarmBy(context.storage, now);
    }
    await this.#mirror();
    return submitted;
  }

  /**
   * That the story kept the snapshot of `revision`, as its StoryDomain
   * tells once it has: the submission or change that names it is
   * prepared, and goes to the agent. Answers whether either names it,
   * for the story to delete a snapshot nothing wants.
   */
  async prepared(owner: Owner, revision: string): Promise<boolean> {
    const context = contextOf(this);
    const now = Date.now();
    const { wanted, ready } = context.storage.transactionSync(() =>
      PublicationOps.prepared({ context }, owner, revision),
    );
    this.#asked.delete(`${owner.storyId} ${revision}`);
    if (ready) {
      const standing = PublicationOps.standings({ context }, [
        owner.storyId,
      ])[0];
      if (
        standing !== undefined &&
        agentConfigured(context.env) &&
        VerdictOps.request({ context }, standing, owner.studioId, now)
      ) {
        await alarmBy(context.storage, now);
      }
    }
    await this.#mirror();
    return wanted;
  }

  /**
   * That the story could not keep the snapshot of `revision`, and gave
   * up trying: the submission or change that names it is held with
   * `reason`, written for its author, who submits it again.
   */
  async unprepared(
    owner: Owner,
    revision: string,
    reason: string,
  ): Promise<boolean> {
    const context = contextOf(this);
    this.#asked.delete(`${owner.storyId} ${revision}`);
    const held = context.storage.transactionSync(() =>
      PublicationOps.unprepared({ context }, owner, revision, reason),
    );
    await this.#mirror();
    return held;
  }

  /** Takes the story out of the gallery and review: out of view first. */
  async withdraw(owner: Owner): Promise<string[]> {
    const context = contextOf(this);
    return this.#revoking(
      [{ kind: "story", storyId: owner.storyId, what: "unpublish" }],
      () => PublicationOps.withdraw({ context }, owner),
    );
  }

  /**
   * Forgets the story as it is deleted, for its own studio only: its
   * link, so the link and every embed of it stop at once, and its
   * submission, so its gallery page, its review and its row of the
   * gallery's index go with it, and a fork of it credits it no more.
   * Out of the read model and off the edge first. What R2 kept of its
   * submissions its StoryDomain deletes.
   */
  async forget(owner: Owner): Promise<void> {
    const context = contextOf(this);
    const page = ShareSql.selectByStory(context.sql, owner.storyId);
    const submission = PublicationSql.select(context.sql, owner);
    if (
      (page !== undefined && page.studioId !== owner.studioId) ||
      (submission !== undefined && submission.studioId !== owner.studioId)
    ) {
      // Another studio's rows: forgetStory leaves them, and so does this.
      context.storage.transactionSync(() =>
        PublicOps.forgetStory({ context }, owner),
      );
      await this.#mirror();
      return;
    }
    await this.#revoking(
      [{ kind: "story", storyId: owner.storyId, what: "forget" }],
      () =>
        context.storage.transactionSync(() =>
          PublicOps.forgetStory({ context }, owner),
        ),
    );
  }

  /** A fork's original by its gallery id, as the maintainer's import weighs it. */
  originalOf(galleryId: string): ReturnType<typeof PublicationOps.originalOf> {
    return PublicationOps.originalOf({ context: contextOf(this) }, galleryId);
  }

  /** One page of a state's submissions, for review (publication-ops.ts). */
  submissions(
    state: Publication.State,
    ask: { readonly cursor?: string; readonly limit?: number } = {},
  ): SubmissionPage {
    return PublicationOps.submissions({ context: contextOf(this) }, state, ask);
  }

  submission(
    galleryId: string,
    target?: Publication.Target,
  ): Submission | null {
    return PublicationOps.submission(
      { context: contextOf(this) },
      galleryId,
      target,
    );
  }

  submissionTitled(studioId: string, title: string): Submission | null {
    return PublicationOps.submissionTitled(
      { context: contextOf(this) },
      studioId,
      title,
    );
  }

  /**
   * Review's decision. One that may take a published story out of the
   * gallery (anything but an approval of one published) takes it out
   * of view first, and the read model then shows what the decision
   * left, which for a change held or declined is the story as before.
   */
  async decide(
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
    target?: Publication.Target,
    withdrawn = false,
  ): Promise<Decided> {
    const context = contextOf(this);
    const commit = (): Decided => {
      const decided = PublicationOps.decide(
        { context },
        galleryId,
        decision,
        reason,
        target,
      );
      if (decided.ok && decided.submission.state === "published") {
        // Popular and Top list it from the next ranking.
        RankSql.markChanged(context.sql, "members");
      }
      if (decided.ok) {
        VerdictOps.recordMaintainer(
          { context },
          decided.submission,
          decision,
          decided.submission.reason,
          Date.now(),
          withdrawn,
        );
      }
      return decided;
    };
    const had = PublicationSql.selectByGalleryId(context.sql, galleryId);
    if (had?.state === "published" && decision !== "approve") {
      return this.#revoking(
        [{ kind: "story", storyId: had.storyId, what: "unpublish" }],
        commit,
      );
    }
    const decided = commit();
    await this.#mirror();
    return decided;
  }

  // ---- Series (series-page/): their pages, mirrors and review. ----

  /**
   * The pages of a studio's series, made now for any that has none, by
   * series id: as its owner's list asks, each series has its page from
   * then on. Only this studio's.
   */
  async seriesPages(
    studioId: string,
    seriesIds: readonly string[],
  ): Promise<SeriesOwned[]> {
    const context = contextOf(this);
    const out = seriesIds.slice(0, MAX_STATUSES).map((seriesId) => {
      const page = SeriesPageOps.page({ context }, { studioId, seriesId });
      return ownedOf(context, page);
    });
    await this.#mirror();
    return out;
  }

  /** A series' page by its id, for review and the owner's operations. */
  seriesPage(pageId: string): SeriesOwned | null {
    const context = contextOf(this);
    const page = SeriesPageOps.pageOf({ context }, pageId);
    return page === undefined ? null : ownedOf(context, page);
  }

  /** What the studio told of a series after a change (series-ops.ts). */
  async mirrorSeries(m: Series.Mirror): Promise<void> {
    const context = contextOf(this);
    context.storage.transactionSync(() => SeriesPageOps.mirror({ context }, m));
    await this.#mirror();
  }

  /**
   * Forgets a deleted series: its page, listing, submission and card,
   * and what review kept of it (its verdicts, and the words it was sent
   * and answered, under the page's id, as a story's are under its own).
   * Out of the read model and off the edge first.
   */
  async forgetSeries(owner: SeriesPageOps.Owner): Promise<void> {
    const context = contextOf(this);
    const page = SeriesPageSql.selectPageOf(context.sql, owner);
    if (page === undefined) {
      return;
    }
    await this.#revoking(
      [{ kind: "series", pageId: page.pageId, what: "forget" }],
      () =>
        context.storage.transactionSync(() => {
          SeriesPageOps.forget({ context }, owner);
          VerdictSql.deleteByStory(context.sql, page.pageId);
          RankSql.markChanged(context.sql, "members");
        }),
    );
    await forgetSeriesFiles(context.env.media, page.pageId).catch(
      (err: unknown) => console.error(err),
    );
  }

  /**
   * Shares a series by its link, or stops, out of view first; never a
   * story's sharing.
   */
  async shareSeries(m: Series.Mirror, shared: boolean): Promise<SeriesOwned> {
    const context = contextOf(this);
    const commit = () =>
      context.storage.transactionSync(() =>
        ownedOf(context, SeriesPageOps.share({ context }, m, shared)),
      );
    const page = SeriesPageSql.selectPageOf(context.sql, m);
    if (!shared && page !== undefined) {
      return this.#revoking(
        [{ kind: "series", pageId: page.pageId, what: "unshare" }],
        commit,
      );
    }
    const owned = commit();
    await this.#mirror();
    return owned;
  }

  /**
   * Submits a series to review, or new words for a published one; the
   * agent reads them while it runs. Answers where it stands, or why not.
   */
  async submitSeries(
    m: Series.Mirror,
  ): Promise<
    | { readonly ok: true; readonly owned: SeriesOwned }
    | { readonly ok: false; readonly problems: readonly string[] }
  > {
    const context = contextOf(this);
    const revision = await entryRevision({
      title: m.title,
      description: m.description?.trim() ?? "",
    });
    const now = Date.now();
    const done = context.storage.transactionSync(() => {
      const submitted = SeriesPageOps.submit({ context }, m, revision, now);
      if (!submitted.ok) {
        return submitted;
      }
      RankSql.markChanged(context.sql, "members");
      const owned = ownedOf(
        context,
        SeriesPageSql.selectPage(context.sql, submitted.submission)!,
      );
      const asked =
        agentConfigured(context.env) &&
        VerdictOps.requestSeries({ context }, submitted.submission, now);
      return { ok: true as const, owned, asked };
    });
    if (done.ok && done.asked) {
      await alarmBy(context.storage, now);
    }
    await this.#mirror();
    return done.ok ? { ok: true, owned: done.owned } : done;
  }

  /** Takes a series out of the gallery, or out of review: out of view first. */
  async withdrawSeries(m: Series.Mirror): Promise<SeriesOwned | null> {
    const context = contextOf(this);
    const commit = () =>
      context.storage.transactionSync(() => {
        SeriesPageOps.withdraw({ context }, m);
        RankSql.markChanged(context.sql, "members");
        const page = SeriesPageSql.selectPageOf(context.sql, m);
        return page === undefined ? null : ownedOf(context, page);
      });
    const page = SeriesPageSql.selectPageOf(context.sql, m);
    if (page === undefined) {
      return commit();
    }
    return this.#revoking(
      [{ kind: "series", pageId: page.pageId, what: "withdraw" }],
      commit,
    );
  }

  /**
   * A series' stories in its listing's order, by story id, whatever
   * each one's state: for review alone, never a viewer.
   */
  seriesListing(pageId: string): string[] {
    const context = contextOf(this);
    return SeriesPageSql.selectMembers(context.sql, { pageId }).map(
      (m) => m.storyId,
    );
  }

  /** The series' submissions in a state, oldest first, for review. */
  seriesSubmissions(
    state: Publication.State,
    limit = 50,
  ): SeriesPage.SubmissionVal[] {
    return SeriesPageOps.inState({ context: contextOf(this) }, state, limit);
  }

  /** A series' submission, whatever its state; null for none. */
  seriesSubmission(pageId: string): SeriesPage.SubmissionVal | null {
    return (
      SeriesPageOps.submission({ context: contextOf(this) }, pageId) ?? null
    );
  }

  /**
   * Review's decision on a series (SeriesPageOps.decide), recorded. One
   * that may take a published series out of the gallery takes it out of
   * view first.
   */
  async decideSeries(
    pageId: string,
    decision: Publication.Decision,
    reason: string | null,
    own: boolean,
  ): Promise<SeriesPageOps.Decided> {
    const context = contextOf(this);
    const commit = () =>
      context.storage.transactionSync(() => {
        const had = SeriesPageOps.submission({ context }, pageId);
        const decided = SeriesPageOps.decide(
          { context },
          pageId,
          decision,
          reason,
          own,
          Date.now(),
        );
        if (decided.ok && had !== undefined) {
          RankSql.markChanged(context.sql, "members");
          VerdictOps.recordMaintainerSeries(
            { context },
            had,
            own,
            decision,
            decided.submission,
            Date.now(),
          );
        }
        return decided;
      });
    const had = SeriesPageOps.submission({ context }, pageId);
    if (had?.state === "published" && decision !== "approve") {
      return this.#revoking(
        [{ kind: "series", pageId, what: "withdraw" }],
        commit,
      );
    }
    const decided = commit();
    await this.#mirror();
    return decided;
  }

  // ---- The review agent (verdict/), for its Workflow and the maintainer. ----

  /** The submission a review names, if still in review at its revision. */
  reviewBegin(params: Verdict.TaskParams): Begun | null {
    return VerdictOps.begin({ context: contextOf(this) }, params);
  }

  /** Ends a review that found its submission no longer in review. */
  reviewEnded(storyId: string, instanceId: string): void {
    VerdictOps.ended({ context: contextOf(this) }, storyId, instanceId);
  }

  /** The verdict the model gave for exactly this input, to reuse. */
  reviewReusable(digest: string): ReviewOutcome | null {
    return VerdictOps.reusable({ context: contextOf(this) }, digest);
  }

  reviewGate(ask: {
    readonly studioId: string;
    readonly model: string;
    readonly rerun: boolean;
  }): Gate {
    const context = contextOf(this);
    const dayMs = budgetDayMsOf(context.env);
    return context.storage.transactionSync(() =>
      VerdictOps.gate(
        { context },
        {
          ...ask,
          dailyCap: dailyCapOf(context.env),
          ...(dayMs === undefined ? {} : { dayMs }),
        },
        this.#reviewNow(),
      ),
    );
  }

  /**
   * Sets the clock a person's review days are counted on (reviewGate,
   * reviewRoom) to `at`, where it stays until set again; null gives
   * them the wall clock back. For the tests alone, which reach this
   * object through their harness's bindings, hold a day from turning
   * while a loaded computer runs them slowly, and turn it when they
   * are ready (notebooks/ci.md, 2026-12-15). No route or caller of this
   * Worker reaches it, and it refuses unless the network guard is on
   * (VIZMODE_NO_NETWORK), which only the tests set.
   */
  setReviewClock(at: number | null): void {
    if (this.env.VIZMODE_NO_NETWORK === undefined) {
      throw new Error("the review's clock is set only by the tests");
    }
    if (at === null) {
      this.ctx.storage.kv.delete(REVIEW_CLOCK);
    } else if (Number.isFinite(at)) {
      this.ctx.storage.kv.put(REVIEW_CLOCK, at);
    } else {
      throw new Error("not a time");
    }
  }

  /** Now, as review days are counted: the wall clock's, unless a test set theirs. */
  #reviewNow(): number {
    if (this.env.VIZMODE_NO_NETWORK !== undefined) {
      const set = this.ctx.storage.kv.get<number>(REVIEW_CLOCK);
      if (set !== undefined) {
        return set;
      }
    }
    return Date.now();
  }

  /**
   * How many more of a person's submissions the agent may review today
   * (VerdictOps.room), for their series' stories submitted together
   * (series-queue/): those past it wait their turn rather than be held.
   */
  reviewRoom(studioId: string): VerdictOps.Room {
    const context = contextOf(this);
    const dayMs = budgetDayMsOf(context.env);
    return VerdictOps.room(
      { context },
      {
        studioId,
        running:
          agentConfigured(context.env) &&
          context.env.REVIEW_WORKFLOW !== undefined,
        dailyCap: dailyCapOf(context.env),
        ...(dayMs === undefined ? {} : { dayMs }),
      },
      this.#reviewNow(),
    );
  }

  /**
   * The agent's verdict, applied as its mode allows: it decides only
   * what is in review (or held, on a rerun), never a story published,
   * so nothing it does takes anything out of view.
   */
  async reviewSettle(settle: Settle): Promise<Settled> {
    const context = contextOf(this);
    const settled = context.storage.transactionSync(() =>
      VerdictOps.settle({ context }, settle, Date.now()),
    );
    await this.#mirror();
    return settled;
  }

  /** A submission's verdicts, newest first. */
  reviewVerdicts(galleryId: string): Verdict.Val[] {
    return VerdictOps.verdicts({ context: contextOf(this) }, galleryId);
  }

  /** The latest agent verdict of each, and every urgent one. */
  reviewLatest(galleryIds: readonly string[]): {
    readonly latest: Verdict.Val[];
    readonly urgent: Verdict.Val[];
  } {
    const context = contextOf(this);
    return {
      latest: VerdictOps.latest({ context }, galleryIds),
      urgent: VerdictOps.urgent({ context }),
    };
  }

  reviewAgent(): AgentStatus & { readonly configured: boolean } {
    const context = contextOf(this);
    return {
      ...VerdictOps.status({ context }, Date.now()),
      configured: agentConfigured(context.env),
    };
  }

  /** Where the maintainer and the agent differed, for `review agent --disagreements`. */
  reviewDisagreements(): VerdictOps.Disagreement[] {
    return VerdictOps.disagreements({ context: contextOf(this) }, Date.now());
  }

  /** Marks the maintainer's declines of these as withdrawn; answers how many. */
  reviewWithdrawn(galleryIds: readonly string[]): number {
    return VerdictOps.markWithdrawn({ context: contextOf(this) }, galleryIds);
  }

  setReviewAgent(change: Partial<Verdict.Settings>): Verdict.Settings {
    const context = contextOf(this);
    return VerdictOps.setSettings({ context }, change, Date.now());
  }

  /**
   * Asks the agent again about a submission, whatever its state, with
   * no earlier verdict reused; null for no such submission.
   */
  async reviewRerun(galleryId: string): Promise<Verdict.Task | null> {
    const context = contextOf(this);
    const now = Date.now();
    const task = VerdictOps.rerun(
      { context },
      galleryId,
      rerunIdOf(galleryId, now),
      now,
    );
    if (task !== null) {
      await alarmBy(context.storage, now);
    }
    return task;
  }
}

/**
 * The read model's keys a revocation reaches, as the writer holds them
 * before it commits: mirrored again afterwards, whatever the commit did.
 */
function keysOf(context: Public.Context, r: Revocation): string[] {
  switch (r.kind) {
    case "story":
      return [keyText({ kind: "story", storyId: r.storyId })];
    case "series":
      return [keyText({ kind: "series", pageId: r.pageId })];
    case "studio":
      return rows<{ key: string }>(
        context.sql,
        "SELECT 'story:' || storyId AS key FROM Share WHERE studioId = ? " +
          "UNION SELECT 'story:' || storyId FROM Publication WHERE studioId = ? " +
          "UNION SELECT 'series:' || pageId FROM SeriesPage WHERE studioId = ?",
        r.studioId,
        r.studioId,
        r.studioId,
      ).map((k) => k.key);
  }
}

/** How many submissions one sweep starts reviews of: createBatch's most. */
const SWEEP_BATCH = 100;

/**
 * Starts a Workflow for each submission waiting for the agent, by its
 * instance id, so a repeated sweep makes none twice: createBatch
 * reports an id it has already as an error, which is taken as started.
 * Answers when to sweep again: in a minute while any is left, else
 * null. Nothing runs without a key, the Workflow, or in mode off.
 */
async function sweepReviews(
  context: Public.Context,
  now: number,
): Promise<number | null> {
  const workflow = context.env.REVIEW_WORKFLOW;
  if (
    workflow === undefined ||
    !agentConfigured(context.env) ||
    VerdictOps.settings({ context }).mode === "off"
  ) {
    return null;
  }
  const tasks = VerdictOps.waiting({ context }, SWEEP_BATCH);
  if (tasks.length === 0) {
    return null;
  }
  const result = await workflow.createBatch({
    instances: tasks.map((t) => ({
      id: t.instanceId,
      params: {
        storyId: t.storyId,
        galleryId: t.galleryId,
        target: t.target,
        revision: t.revision,
        rerun: t.rerun,
      },
    })),
  });
  const failed = new Set(
    result.errors
      // An id it has already: that review was started.
      .filter((e) => !/already exists|10405/i.test(`${e.code} ${e.message}`))
      .map((e) => e.index),
  );
  for (const e of result.errors) {
    if (failed.has(e.index)) {
      console.error(
        `review: could not start ${tasks[e.index]?.instanceId}: ${e.code} ${e.message}`,
      );
    }
  }
  VerdictOps.started(
    { context },
    tasks.filter((_, i) => !failed.has(i)).map((t) => t.instanceId),
    now,
  );
  return failed.size > 0 || tasks.length === SWEEP_BATCH ? now + 60_000 : null;
}

/**
 * Asks the story of each submission that has waited a while to be
 * prepared to prepare it, as site-ops.ts asked once it was submitted:
 * asking again is harmless (StoryDomain's prepare), and keeps a
 * submission whose first ask was lost from waiting for good. Each is
 * asked at most once in PREPARE_RECHECK_MS. Answers when to look
 * again: while any waits, a recheck from now; else null.
 */
async function askPreparing(
  context: Public.Context,
  asked: Map<string, number>,
  now: number,
): Promise<number | null> {
  const due = now - PREPARE_RECHECK_MS;
  const waiting = PublicationOps.preparing({ context }, due, PREPARE_BATCH);
  for (const p of waiting) {
    const key = `${p.storyId} ${p.revision}`;
    if ((asked.get(key) ?? 0) > due) {
      continue;
    }
    asked.set(key, now);
    try {
      await StoryClient.prepare(
        context.env,
        { storyId: p.storyId },
        { studioId: p.studioId },
        p.revision,
      );
    } catch (err) {
      console.error(`could not ask ${p.storyId} to prepare again`, err);
    }
  }
  if (waiting.length > 0) {
    return now + PREPARE_RECHECK_MS;
  }
  const next = PublicationOps.preparing(
    { context },
    Number.MAX_SAFE_INTEGER,
    1,
  )[0];
  return next === undefined ? null : next.submittedAt + PREPARE_RECHECK_MS;
}

/**
 * Deletes a forgotten series' files: its card, and what review kept of
 * it, the series' words, titles and the reviewer's answer.
 */
async function forgetSeriesFiles(
  media: R2Bucket,
  pageId: string,
): Promise<void> {
  await CardR2.deleteSeriesCard(media, pageId);
  await VerdictR2.deleteReviews(media, pageId);
}

/** Sets the alarm for `at`, unless one is set sooner already. */
function ownedOf(
  context: Public.Context,
  page: SeriesPage.PageVal,
): SeriesOwned {
  return {
    page: page.pageId,
    studioId: page.studioId,
    seriesId: page.seriesId,
    shared: page.shared,
    createdAt: page.createdAt,
    live: page.live,
    submission: SeriesPageSql.selectSubmission(context.sql, page) ?? null,
  };
}

function handlesOf(context: Public.Context, personId: string): Handles {
  const own = HandleOps.ensure({ context }, personId);
  return {
    handle: own.handle,
    claimedAt: new Date(own.claimedAt).toISOString(),
    previous: HandleOps.held({ context }, personId).map((h) => ({
      handle: h.handle,
      until: new Date(h.heldUntil!).toISOString(),
    })),
    profile: PublicationSql.countPublished(context.sql, personId) > 0,
  };
}

/**
 * Handles come after the shares and submissions their backfill reads;
 * the mirror's outbox last, since its triggers name every table it
 * mirrors.
 */
function migrations() {
  return [
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...VoteSql.migrations,
    ...ViewSql.migrations,
    ...RankSql.migrations,
    ...SeriesPageSql.migrations,
    ...HandleSql.migrations,
    ...FeedbackSql.migrations,
    ...VerdictSql.migrations,
    ...CensusSql.migrations,
    ...MirrorSql.migrations,
  ];
}

/**
 * The context, made on first use: the object has no row of its own.
 * Stories published before the gallery's index was made are indexed
 * then, as their text can't be prepared in a migration, and so are all
 * of them when the categories' labels change, each mirrored again so
 * the read model's index follows; and everyone with a story here
 * before there were handles is given one.
 */
function contextOf(domain: PublicDomain): Public.Context {
  if (domain.context === undefined) {
    applyAspectMigrations(domain.ctx.storage.sql, migrations());
    const context: Public.Context = {
      env: domain.env,
      state: domain.ctx,
      storage: domain.ctx.storage,
      sql: domain.ctx.storage.sql,
    };
    const indexed = PublicationOps.reindex({ context });
    if (indexed.length > 0) {
      MirrorSql.mark(
        context.sql,
        indexed.map((storyId) => keyText({ kind: "story", storyId })),
      );
      void alarmBy(context.storage, Date.now() + 1000);
    }
    while (HandleOps.backfill({ context }) > 0) {
      // A batch at a time, until everyone owed a handle has one.
    }
    domain.context = context;
  }
  return domain.context;
}
