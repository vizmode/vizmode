/**
 * PublicDomain: the one object that knows what is public. It keeps
 * each story's page and whether it is shared (share/) and the
 * gallery's submissions (publication/), and answers by page id and
 * gallery id without knowing whose story either names. Its methods are
 * called by RPC from this Worker's own entrypoints (SiteRpc, the review
 * routes), never from the network.
 *
 * Owner operations name the studio they act for, which the caller has
 * already checked holds the story; the rows keep it, and each change
 * is refused for any other studio.
 */

import { DurableObject } from "cloudflare:workers";
import type {
  GalleryPage,
  GalleryQuery,
  GalleryStory,
} from "@vizmode/site/contract";
import type { Env } from "../cloudflare.ts";
import type * as Publication from "../publication/publication.ts";
import type {
  Decided,
  Standing,
  Submission,
  SubmissionPage,
} from "../publication/publication-ops.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import type * as Share from "../share/share.ts";
import type { Owner } from "../share/share-ops.ts";
import * as ShareOps from "../share/share-ops.ts";
import * as ShareSql from "../share/share-sql.ts";
import { HttpError } from "../util/http.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Public from "./public.ts";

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
}

export class PublicDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Public.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
  }

  /** The story's page's id, made now if it has none. */
  page(owner: Owner): string {
    return ShareOps.page({ context: contextOf(this) }, owner).shareId;
  }

  /** The story a page id names, shared or not, or null for none. */
  pageOf(pageId: string): Page | null {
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
    };
  }

  share(owner: Owner): Share.Val {
    return ShareOps.share({ context: contextOf(this) }, owner);
  }

  unshare(owner: Owner): void {
    ShareOps.unshare({ context: contextOf(this) }, owner);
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
    return storyIds.map((storyId) => {
      const s = shares.get(storyId);
      const p = publications.get(storyId);
      return {
        storyId,
        page: s!.shareId,
        share:
          s === undefined || !s.shared
            ? null
            : {
                shareId: s.shareId,
                sharedAt: new Date(s.sharedAt).toISOString(),
              },
        publication: p === undefined ? null : PublicationOps.standingOf(p),
      };
    });
  }

  submit(def: Publication.Def): {
    readonly standing: Standing;
    readonly superseded: string | null;
  } {
    return PublicationOps.submit({ context: contextOf(this) }, def);
  }

  withdraw(owner: Owner): string | null {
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
    context.storage.transactionSync(() => {
      ShareSql.deleteByStory(context.sql, owner);
      PublicationSql.deleteByStory(context.sql, owner);
    });
  }

  gallery(query: GalleryQuery): GalleryPage {
    const context = contextOf(this);
    const found = PublicationOps.gallery({ context }, query);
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

  submission(galleryId: string): Submission | null {
    return PublicationOps.submission({ context: contextOf(this) }, galleryId);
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
  ): Decided {
    return PublicationOps.decide(
      { context: contextOf(this) },
      galleryId,
      decision,
      reason,
    );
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
  return { ...card, page: ShareOps.page({ context }, owner).shareId };
}

function migrations() {
  return [...ShareSql.migrations, ...PublicationSql.migrations];
}

/**
 * The context, made on first use: the object has no row of its own.
 * Stories published before the gallery's index was made are indexed
 * then, as their text can't be prepared in a migration.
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
    domain.context = context;
  }
  return domain.context;
}
