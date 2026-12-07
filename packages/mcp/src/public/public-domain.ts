/**
 * PublicDomain: the one object that knows what is public. It keeps
 * each story's page and whether it is shared (share/), the gallery's
 * submissions (publication/), and the one index of handles (handle/),
 * and answers by page id, gallery id and handle without knowing whose
 * story or page either names. It keeps how people received what is
 * public too: their votes (vote/), the views (view/), and the
 * gallery's ranking by them, in snapshots (rank/), which its alarm
 * keeps current.
 *
 * It also keeps, for the maintainer alone, the index of the feedback
 * reports Claude files (feedback/): like a share or gallery id, a
 * report must be found by its id and listed whole without knowing
 * whose it is, and one object takes each report up exactly once. The
 * reports' content stays in R2; the index holds no word of it. Its methods are
 * called by RPC from this Worker's own entrypoints (SiteRpc, the review
 * routes), never from the network.
 *
 * Owner operations name the studio they act for, which the caller has
 * already checked holds the story; the rows keep it, and each change
 * is refused for any other studio.
 */

import { DurableObject } from "cloudflare:workers";
import type {
  Byline,
  GalleryPage,
  GalleryQuery,
  GalleryStory,
  HeldHandle,
  ProfileView,
  Tally,
  Viewing,
  Vote,
} from "@vizmode/site/contract";
import type { Env } from "../cloudflare.ts";
import type * as Feedback from "../feedback/feedback.ts";
import type { PageAsk } from "../feedback/feedback-ops.ts";
import * as FeedbackOps from "../feedback/feedback-ops.ts";
import * as FeedbackSql from "../feedback/feedback-sql.ts";
import * as HandleOps from "../handle/handle-ops.ts";
import * as HandleSql from "../handle/handle-sql.ts";
import type * as Publication from "../publication/publication.ts";
import type {
  Decided,
  Standing,
  Submission,
  SubmissionPage,
  Submitted,
} from "../publication/publication-ops.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import * as RankOps from "../rank/rank-ops.ts";
import * as RankSql from "../rank/rank-sql.ts";
import type * as Share from "../share/share.ts";
import * as StoryClient from "../story/story-client.ts";
import type { Owner } from "../share/share-ops.ts";
import * as ShareOps from "../share/share-ops.ts";
import * as ShareSql from "../share/share-sql.ts";
import { HttpError } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import { agentConfigured, dailyCapOf } from "../reviewer/reviewer-env.ts";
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
import * as VerdictSql from "../verdict/verdict-sql.ts";
import type { ReviewOutcome } from "../reviewer/reviewer.ts";
import * as ViewOps from "../view/view-ops.ts";
import * as ViewSql from "../view/view-sql.ts";
import * as VoteOps from "../vote/vote-ops.ts";
import * as VoteSql from "../vote/vote-sql.ts";
import type * as Public from "./public.ts";
import * as PublicOps from "./public-ops.ts";

/**
 * The most stories one call of `statuses` asks about: the longest page
 * of a person's list (studio-ops.ts's MAX_LIST_PAGE).
 */
const MAX_STATUSES = 100;

/** What a person's list needs of each story: its page, link and submission. */
export interface Status {
  readonly storyId: string;
  /** The story's page's id, made now if it had none. */
  readonly page: string;
  readonly share: {
    readonly shareId: string;
    readonly sharedAt: string;
  } | null;
  readonly publication: Standing | null;
  /** Its votes and views, which its owner alone is shown. */
  readonly tally: Tally;
}

/** A link, and what the page it opens needs besides the story. */
export interface Shared {
  readonly shareId: string;
  readonly storyId: string;
  readonly studioId: string;
  /** The story's gallery page too, while it is published. */
  readonly galleryId: string | null;
}

/** A story's page, as its id finds it, for the caller to decide who may see it. */
export interface Page {
  readonly page: string;
  readonly storyId: string;
  readonly studioId: string;
  /** Whether anyone with the link may watch it as it stands. */
  readonly shared: boolean;
  /** Its gallery id while it is published: then anyone may watch that. */
  readonly galleryId: string | null;
  /** Who shared it, by handle, as anyone but its owner is told. */
  readonly by: Byline;
  /** The vote of the person asking, if they named themselves; else null. */
  readonly vote: Vote | null;
}

/** A vote cast, or why not (VoteOps.Refusal). */
export type Voted =
  | { readonly ok: true; readonly vote: Vote | null }
  | { readonly ok: false; readonly refusal: VoteOps.Refusal };

/** What the account page shows of a person's handles (the contract's Account). */
export interface Handles {
  readonly handle: string;
  readonly claimedAt: string;
  readonly previous: readonly HeldHandle[];
  /** Whether their public page exists: a story of theirs is in the gallery. */
  readonly profile: boolean;
}

/** A handle claimed, or why not. */
export type HandleClaim =
  | { readonly ok: true; readonly handles: Handles }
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

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /** The story's page's id, made now if it has none. */
  page(owner: Owner): string {
    return ShareOps.page({ context: contextOf(this) }, owner).shareId;
  }

  /**
   * The story a page id names, shared or not, or null for none; with
   * the vote on it of `personId`, if they are named.
   */
  pageOf(pageId: string, personId: string | null = null): Page | null {
    const context = contextOf(this);
    const found = ShareOps.resolvePage({ context }, pageId);
    if (found === undefined) {
      return null;
    }
    const published = PublicationOps.standings({ context }, [found.storyId])[0];
    return {
      page: found.shareId,
      storyId: found.storyId,
      studioId: found.studioId,
      shared: found.shared,
      galleryId: published?.state === "published" ? published.galleryId : null,
      by: bylineOf(context, found.studioId),
      vote:
        personId === null
          ? null
          : VoteOps.voteOf({ context }, { storyId: found.storyId, personId }),
    };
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
      await alarmBy(context, Date.now() + RankOps.snapshotEvery(context.env));
    }
    return voted;
  }

  /**
   * That the story whose page this is started playing in a browser
   * (view/view-ops.ts): counted once per browser a day, if anyone but
   * its owner may see it and the viewer is not its owner. Added to its
   * count by the alarm, in a batch. Answers nothing, either way.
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
      await alarmBy(context, now + RankOps.snapshotEvery(context.env));
    }
  }

  /**
   * Every few minutes while anything changed: adds the views counted
   * since to their stories, forgets the days before today (their
   * digests and secrets), ranks the gallery again if votes or views
   * changed, and deletes snapshots kept long enough. Comes back while
   * there is more to do: views to count, a day to forget, snapshots to
   * delete.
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
    const sweep = await sweepReviews(context, now);
    const asked = await askPreparing(context, this.#asked, now);
    const at = [next, sweep, asked].filter((d): d is number => d !== null);
    if (at.length > 0) {
      await context.storage.setAlarm(Math.max(Math.min(...at), now + 1000));
    }
  }

  // ---- Handles (handle/): the one index of them. ----

  /** The person's handle, given them now if they have none. */
  handleOf(personId: string): string {
    return HandleOps.ensure({ context: contextOf(this) }, personId).handle;
  }

  /** The person's handles and whether their public page exists. */
  handles(personId: string): Handles {
    return handlesOf(contextOf(this), personId);
  }

  /** What stops the person claiming `handle` now; nothing, if they may. */
  checkHandle(personId: string, handle: string): string[] {
    const context = contextOf(this);
    HandleOps.ensure({ context }, personId);
    return HandleOps.check({ context }, personId, handle);
  }

  /**
   * Makes `handle` the person's, if they may have it, in one step no
   * other claim can come between: their old one is held for them, and
   * their published stories credited by it are credited by the new.
   */
  claimHandle(personId: string, handle: string): HandleClaim {
    const context = contextOf(this);
    return context.storage.transactionSync((): HandleClaim => {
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
      return { ok: true, handles: handlesOf(context, personId) };
    });
  }

  /**
   * A handle's public page: the person's stories in the gallery, a page
   * at a time; their handle now, for one they gave up; null for a
   * handle of no one, or of someone with no story in the gallery.
   */
  profile(handle: string, cursor?: string): ProfileView | null {
    const context = contextOf(this);
    const found = HandleOps.find({ context }, handle);
    if (found === undefined) {
      return null;
    }
    const cards = PublicationOps.profile({ context }, found.personId, cursor);
    if (cards.total === 0) {
      return null;
    }
    if (found.kind === "moved") {
      return { kind: "moved", handle: found.handle };
    }
    return {
      kind: "profile",
      page: {
        handle: found.handle,
        stories: cards.stories.map((c) => withPage(context, c)),
        total: cards.total,
        next: cards.next,
      },
    };
  }

  /**
   * Forgets what is public of a studio whose account is being deleted,
   * as forget does for one story, a batch at a time: answers whether
   * any is left, for the caller to ask again. Once none is, its
   * handles are let go (HandleOps.forget), held a while for no one.
   */
  async forgetStudio(studioId: string): Promise<boolean> {
    const context = contextOf(this);
    const more = context.storage.transactionSync(() => {
      const stories = new Set([
        ...ShareSql.selectStoriesOf(context.sql, studioId, FORGET_BATCH),
        ...PublicationSql.selectStoriesOf(context.sql, studioId, FORGET_BATCH),
      ]);
      for (const storyId of stories) {
        PublicOps.forgetStory({ context }, { storyId, studioId });
      }
      if (stories.size > 0) {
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
    });
    await alarmBy(context, Date.now() + RankOps.snapshotEvery(context.env));
    return more;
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

  share(owner: Owner): Share.Val {
    return ShareOps.share({ context: contextOf(this) }, owner);
  }

  unshare(owner: Owner): void {
    ShareOps.unshare({ context: contextOf(this) }, owner);
  }

  /** How many of a studio's stories are shared by link now. */
  sharedCount(studioId: string): number {
    return ShareSql.countSharedOf(contextOf(this).sql, studioId);
  }

  /** The story a link plays, or null once unshared or never made. */
  shared(shareId: string): Shared | null {
    const context = contextOf(this);
    const found = ShareOps.resolve({ context }, shareId);
    if (found === undefined) {
      return null;
    }
    const published = PublicationOps.standings({ context }, [found.storyId])[0];
    return {
      shareId: found.shareId,
      storyId: found.storyId,
      studioId: found.studioId,
      galleryId: published?.state === "published" ? published.galleryId : null,
    };
  }

  /**
   * Each story's link and submission, for its owner's list: one page of
   * it, at most MAX_STATUSES. Only rows of `studioId` are answered,
   * whatever ids are asked about.
   */
  statuses(studioId: string, storyIds: readonly string[]): Status[] {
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
    return storyIds.map((storyId) => {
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
  }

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
      await alarmBy(context, now + PREPARE_RECHECK_MS);
    } else if (
      agentConfigured(context.env) &&
      VerdictOps.request({ context }, submitted.standing, def.studioId, now)
    ) {
      await alarmBy(context, now);
    }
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
    if (!ready) {
      return wanted;
    }
    const standing = PublicationOps.standings({ context }, [owner.storyId])[0];
    if (
      standing !== undefined &&
      agentConfigured(context.env) &&
      VerdictOps.request({ context }, standing, owner.studioId, now)
    ) {
      await alarmBy(context, now);
    }
    return wanted;
  }

  /**
   * That the story could not keep the snapshot of `revision`, and gave
   * up trying: the submission or change that names it is held with
   * `reason`, written for its author, who submits it again.
   */
  unprepared(owner: Owner, revision: string, reason: string): boolean {
    const context = contextOf(this);
    this.#asked.delete(`${owner.storyId} ${revision}`);
    return context.storage.transactionSync(() =>
      PublicationOps.unprepared({ context }, owner, revision, reason),
    );
  }

  withdraw(owner: Owner): string[] {
    return PublicationOps.withdraw({ context: contextOf(this) }, owner);
  }

  /**
   * Forgets the story as it is deleted, for its own studio only: its
   * link, so the link and every embed of it stop at once, and its
   * submission, so its gallery page, its review and its row of the
   * gallery's index go with it, and a fork of it credits it no more.
   * What R2 kept of its submissions its StoryDomain deletes.
   */
  forget(owner: Owner): void {
    const context = contextOf(this);
    context.storage.transactionSync(() =>
      PublicOps.forgetStory({ context }, owner),
    );
  }

  /**
   * One page of the gallery, in the order asked for: Popular and Top
   * from a snapshot of the ranking (rank/rank-ops.ts), the one the
   * cursor names while it is kept.
   */
  gallery(query: GalleryQuery): GalleryPage {
    const context = contextOf(this);
    const found = context.storage.transactionSync(() =>
      PublicationOps.gallery({ context }, query, (asked) =>
        RankOps.snapshotFor({ context }, asked, Date.now()),
      ),
    );
    return {
      ...found,
      stories: found.stories.map((c) => withPage(context, c)),
    };
  }

  galleryStory(galleryId: string): GalleryStory | null {
    const context = contextOf(this);
    const card = PublicationOps.galleryStory({ context }, galleryId);
    return card === null ? null : withPage(context, card);
  }

  snapshotOf(galleryId: string): ReturnType<typeof PublicationOps.snapshotOf> {
    return PublicationOps.snapshotOf({ context: contextOf(this) }, galleryId);
  }

  /** A fork's original by its gallery id, as publishing the fork weighs it. */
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

  decide(
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
    target?: Publication.Target,
  ): Decided {
    const context = contextOf(this);
    const decided = PublicationOps.decide(
      { context },
      galleryId,
      decision,
      reason,
      target,
    );
    if (decided.ok && decided.submission.state === "published") {
      // Popular and Top list it from the next page of the gallery read.
      RankSql.markChanged(context.sql, "members");
    }
    if (decided.ok) {
      VerdictOps.recordMaintainer(
        { context },
        decided.submission,
        decision,
        decided.submission.reason,
        Date.now(),
      );
    }
    return decided;
  }

  // ---- The review agent (verdict/), for its Workflow and the maintainer. ----

  /** The submission a review names, if still in review at its revision. */
  reviewBegin(params: Verdict.TaskParams): Begun | null {
    return VerdictOps.begin({ context: contextOf(this) }, params);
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
    return context.storage.transactionSync(() =>
      VerdictOps.gate(
        { context },
        { ...ask, dailyCap: dailyCapOf(context.env) },
        Date.now(),
      ),
    );
  }

  reviewSettle(settle: Settle): Settled {
    const context = contextOf(this);
    return context.storage.transactionSync(() =>
      VerdictOps.settle({ context }, settle, Date.now()),
    );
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
      await alarmBy(context, now);
    }
    return task;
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

/** Sets the alarm for `at`, unless one is set sooner already. */
async function alarmBy(context: Public.Context, at: number): Promise<void> {
  const set = await context.storage.getAlarm();
  if (set === null || set > at) {
    await context.storage.setAlarm(at);
  }
}

/**
 * A gallery card with its story's page's id, made now for a story
 * published before stories had pages.
 */
function withPage(
  context: Public.Context,
  card: PublicationOps.Card,
): GalleryStory {
  const val = PublicationSql.selectByGalleryId(context.sql, card.id);
  if (val === undefined) {
    throw new Error(`no submission for gallery story ${card.id}`);
  }
  const owner = { storyId: val.storyId, studioId: val.studioId };
  return {
    ...card,
    page: ShareOps.page({ context }, owner).shareId,
    views: ViewSql.selectCounts(context.sql, [val.storyId])[0]?.views ?? 0,
  };
}

/**
 * Who shared a story, by handle, as anyone but its owner is told: given
 * a handle now if they have none, and linked to their page only once a
 * story of theirs is in the gallery.
 */
function bylineOf(context: Public.Context, studioId: string): Byline {
  const handle = HandleOps.ensure({ context }, studioId).handle;
  return {
    handle,
    profile: PublicationSql.countPublished(context.sql, studioId) > 0,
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

/** Handles come last: their backfill reads the shares and submissions. */
function migrations() {
  return [
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...VoteSql.migrations,
    ...ViewSql.migrations,
    ...RankSql.migrations,
    ...HandleSql.migrations,
    ...FeedbackSql.migrations,
    ...VerdictSql.migrations,
  ];
}

/**
 * The context, made on first use: the object has no row of its own.
 * Stories published before the gallery's index was made are indexed
 * then, as their text can't be prepared in a migration, and everyone
 * with a story here before there were handles is given one.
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
    PublicationOps.reindex({ context });
    while (HandleOps.backfill({ context }) > 0) {
      // A batch at a time, until everyone owed a handle has one.
    }
    domain.context = context;
  }
  return domain.context;
}
