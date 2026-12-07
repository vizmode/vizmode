/**
 * A story's page, sharing it by link, and finding a story by its page.
 * Every change is the story's owner's alone: the studio named on the
 * row is the story's, and the caller (SiteRpc, after checking the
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
 * The story's page: the one it has, or a new one, not shared. A row
 * for the story under another studio is refused; it cannot happen while
 * story names are one space, and must not be answered with that
 * studio's page.
 */
export function page(access: ShareContextAccess, owner: Owner): Share.Val {
  const { sql } = access.context;
  const had = ShareSql.selectByStory(sql, owner.storyId);
  if (had !== undefined) {
    if (had.studioId !== owner.studioId) {
      throw new HttpError(403, "this story is another person's");
    }
    return had;
  }
  return ShareSql.insert(sql, { ...owner, shareId: Share.newShareId() }, false);
}

/**
 * Shares the story by its page's id: anyone holding it may watch.
 * Sharing twice, or again after unsharing, gives the same link.
 */
export function share(access: ShareContextAccess, owner: Owner): Share.Val {
  const had = page(access, owner);
  return had.shared
    ? had
    : (ShareSql.updateShared(access.context.sql, owner, true) ?? had);
}

/** Stops sharing: the id plays nothing for anyone but the owner. */
export function unshare(access: ShareContextAccess, owner: Owner): void {
  ShareSql.updateShared(access.context.sql, owner, false);
}

/** The story a link plays, or undefined while unshared or never made. */
export function resolve(
  access: ShareContextAccess,
  shareId: string,
): Share.Val | undefined {
  const found = resolvePage(access, shareId);
  return found?.shared === true ? found : undefined;
}

/** The story a page id names, shared or not: for its owner, or to decide. */
export function resolvePage(
  access: ShareContextAccess,
  pageId: string,
): Share.Val | undefined {
  return Share.isPublicId(pageId)
    ? ShareSql.select(access.context.sql, { shareId: pageId })
    : undefined;
}

export type { ShareContextAccess as ContextAccess };
