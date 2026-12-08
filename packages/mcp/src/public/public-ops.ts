/**
 * What the PublicDomain does across its aspects for one story: forget
 * it whole as it is deleted, and say whether anyone but its owner may
 * see it, as voting and viewing ask. Apart from the object's class, so
 * the tests can run them on Node's SQLite.
 */

import * as PublicationSql from "../publication/publication-sql.ts";
import * as RankSql from "../rank/rank-sql.ts";
import * as SeriesPageSql from "../series-page/series-page-sql.ts";
import { isPublicId } from "../share/share.ts";
import type { Owner } from "../share/share-ops.ts";
import * as ShareSql from "../share/share-sql.ts";
import * as VerdictSql from "../verdict/verdict-sql.ts";
import * as ViewSql from "../view/view-sql.ts";
import type { Votable } from "../vote/vote-ops.ts";
import * as VoteSql from "../vote/vote-sql.ts";
import type * as Public from "./public.ts";

interface PublicContextAccess {
  readonly context: Pick<Public.Context, "sql">;
}

/**
 * Forgets a story as it is deleted, for its own studio only: its page,
 * its submission and its row of the gallery's index, and the votes,
 * views and places in the ranking it had. A story whose page or
 * submission is another studio's keeps all of these.
 */
export function forgetStory(access: PublicContextAccess, owner: Owner): void {
  const { sql } = access.context;
  const page = ShareSql.selectByStory(sql, owner.storyId);
  const submission = PublicationSql.select(sql, owner);
  const theirs =
    (page === undefined || page.studioId === owner.studioId) &&
    (submission === undefined || submission.studioId === owner.studioId);
  ShareSql.deleteByStory(sql, owner);
  if (theirs) {
    // Out of its series at once, for anyone who could see it there.
    SeriesPageSql.deleteListingOf(sql, owner.storyId);
  }
  PublicationSql.deleteByStory(sql, owner);
  if (theirs && (page !== undefined || submission !== undefined)) {
    VoteSql.deleteByStory(sql, owner.storyId);
    ViewSql.deleteByStory(sql, owner.storyId);
    RankSql.deleteByStory(sql, owner.storyId);
    VerdictSql.deleteByStory(sql, owner.storyId);
  }
}

/** A story's page as voting and viewing weigh it, or undefined for none. */
export function votableOf(
  access: PublicContextAccess,
  pageId: string,
): Votable | undefined {
  const { sql } = access.context;
  const found = isPublicId(pageId)
    ? ShareSql.select(sql, { shareId: pageId })
    : undefined;
  if (found === undefined) {
    return undefined;
  }
  const submission = PublicationSql.select(sql, { storyId: found.storyId });
  return {
    storyId: found.storyId,
    studioId: found.studioId,
    shared: found.shared,
    published: submission?.state === "published",
  };
}

export type { PublicContextAccess as ContextAccess };
