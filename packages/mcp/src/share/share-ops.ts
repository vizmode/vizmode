/**
 * Sharing a story by link, and finding a story by its link. Every
 * change is the story's owner's alone: the studio named on the row is
 * the one that shared it, and the caller (SiteRpc, after checking the
 * person's studio holds the story) must name the same one.
 */

import type * as Public from "../public/public.ts";
import { HttpError } from "../util/http.ts";
import * as Share from "./share.ts";
import * as ShareSql from "./share-sql.ts";

interface ShareContextAccess {
  readonly context: Public.Context;
}

/** Whose story, as the caller vouches. */
export interface Owner {
  readonly storyId: string;
  readonly studioId: string;
}

/**
 * The story's link: the one it has, or a new one. A row for the story
 * under another studio is refused; it cannot happen while story names
 * are one space, and must not be answered with that studio's link.
 */
export function share(access: ShareContextAccess, owner: Owner): Share.Val {
  const { sql } = access.context;
  const had = ShareSql.selectByStory(sql, owner.storyId);
  if (had !== undefined) {
    if (had.studioId !== owner.studioId) {
      throw new HttpError(403, "this story is another person's");
    }
    return had;
  }
  return ShareSql.insert(sql, { ...owner, shareId: Share.newShareId() });
}

/** Ends the story's link, if it has one: the id finds nothing after. */
export function unshare(access: ShareContextAccess, owner: Owner): void {
  ShareSql.deleteByStory(access.context.sql, owner);
}

/** The story a link plays, or undefined once unshared or never made. */
export function resolve(
  access: ShareContextAccess,
  shareId: string,
): Share.Val | undefined {
  return Share.isPublicId(shareId)
    ? ShareSql.select(access.context.sql, { shareId })
    : undefined;
}

export type { ShareContextAccess as ContextAccess };
