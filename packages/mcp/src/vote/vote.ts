/**
 * A person's vote on a story: a thumbs up or down, one per person per
 * story, cast on a story they may see that is not theirs (vote-ops.ts).
 * Its author sees the totals; the gallery ranks by them (rank/); nobody
 * else sees either, nor who voted.
 */

interface VoteRef {
  readonly storyId: string;
  /** Who cast it: a person id, as vizmode-auth makes them. */
  readonly personId: string;
}

interface VoteDef extends VoteRef {
  /** Up, 1, or down, -1, as stored. */
  readonly vote: 1 | -1;
}

interface VoteVal extends VoteDef {
  readonly votedAt: number;
}

/** A story's totals: its votes up and down. */
export interface Tally {
  readonly storyId: string;
  readonly up: number;
  readonly down: number;
}

/** The site's vote ("up", "down") as stored, and back. */
export function stored(vote: "up" | "down"): 1 | -1 {
  return vote === "up" ? 1 : -1;
}

export function named(vote: number): "up" | "down" {
  return vote > 0 ? "up" : "down";
}

export type { VoteRef as Ref, VoteDef as Def, VoteVal as Val };
