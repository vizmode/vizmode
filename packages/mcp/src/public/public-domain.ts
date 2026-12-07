/**
 * PublicDomain: the one object that knows what is public. It keeps the
 * share links (share/) and the gallery's submissions (publication/),
 * and answers by share id and gallery id without knowing whose story
 * either names. Its methods are called by RPC from this Worker's own
 * entrypoints (SiteRpc, the review routes), never from the network.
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
} from "../publication/publication-ops.ts";
import * as PublicationOps from "../publication/publication-ops.ts";
import * as PublicationSql from "../publication/publication-sql.ts";
import type * as Share from "../share/share.ts";
import type { Owner } from "../share/share-ops.ts";
import * as ShareOps from "../share/share-ops.ts";
import * as ShareSql from "../share/share-sql.ts";
import { applyAspectMigrations } from "../util/migrations.ts";
import { guardNetwork } from "../util/net.ts";
import type * as Public from "./public.ts";

/** What a person's list needs of each story: its link and its submission. */
export interface Status {
  readonly storyId: string;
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

export class PublicDomain extends DurableObject<Env> {
  declare ctx: DurableObjectState<{}>;
  declare env: Env;
  context: Public.Context | undefined;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.context = undefined;
    guardNetwork(env);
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
   * Each story's link and submission, for its owner's list. Only rows
   * of `studioId` are answered, whatever ids are asked about.
   */
  statuses(studioId: string, storyIds: readonly string[]): Status[] {
    const context = contextOf(this);
    const shares = new Map(
      ShareSql.selectByStories(context.sql, storyIds)
        .filter((s) => s.studioId === studioId)
        .map((s) => [s.storyId, s]),
    );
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
        share:
          s === undefined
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
    return PublicationOps.gallery({ context: contextOf(this) }, query);
  }

  galleryStory(galleryId: string): GalleryStory | null {
    return PublicationOps.galleryStory({ context: contextOf(this) }, galleryId);
  }

  snapshotOf(
    galleryId: string,
  ): { readonly storyId: string; readonly revision: string } | null {
    return PublicationOps.snapshotOf({ context: contextOf(this) }, galleryId);
  }

  submissions(state: Publication.State): Submission[] {
    return PublicationOps.submissions({ context: contextOf(this) }, state);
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
