/**
 * Voting: who may vote on a story, and casting, changing and withdrawing
 * a vote. The PublicDomain decides from the story's page whether the
 * person may (mayVote) and casts in the same step, so nothing can come
 * between the check and the vote.
 *
 * A person may vote on a story they may see and is not theirs: one
 * shared by link, or published. The site has signed them in, and their
 * rate of voting is limited in their own object in vizmode-auth before
 * the vote reaches here (site-ops.ts).
 */

import type * as Public from "../public/public.ts";
import * as Vote from "./vote.ts";
import * as VoteSql from "./vote-sql.ts";

interface VoteContextAccess {
  readonly context: Public.Context;
}

/** A story's page as voting weighs it. */
export interface Votable {
  readonly storyId: string;
  /** Whose story: they may not vote on it. */
  readonly studioId: string;
  /** Whether anyone with its page's link may watch it. */
  readonly shared: boolean;
  /** Whether it is in the gallery. */
  readonly published: boolean;
}

/** Why a vote was refused. */
export type Refusal =
  /** No such story, or one the person may not see: told alike. */
  | "unseen"
  /** The person's own story. */
  | "own";

/** Why the person may not vote on the story, or null if they may. */
export function mayVote(
  story: Votable | undefined,
  personId: string,
): Refusal | null {
  if (story === undefined || !(story.shared || story.published)) {
    return "unseen";
  }
  return story.studioId === personId ? "own" : null;
}

/**
 * Casts the person's vote on the story, replacing theirs, or withdraws
 * it (null); the story's totals change with it. Answers their vote as
 * it now stands. The caller has checked mayVote.
 */
export function cast(
  access: VoteContextAccess,
  ref: Vote.Ref,
  vote: "up" | "down" | null,
  now: number,
): "up" | "down" | null {
  const { sql } = access.context;
  if (vote === null) {
    VoteSql.delete(sql, ref);
  } else {
    VoteSql.upsert(sql, { ...ref, vote: Vote.stored(vote) }, now);
  }
  return vote;
}

/** The person's vote on the story, or null. */
export function voteOf(
  access: VoteContextAccess,
  ref: Vote.Ref,
): "up" | "down" | null {
  const had = VoteSql.select(access.context.sql, ref);
  return had === undefined ? null : Vote.named(had.vote);
}

export type { VoteContextAccess as ContextAccess };
