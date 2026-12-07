/**
 * A story's usage not yet reported to its person (usage-ops.ts), in
 * the story's own storage.
 */

import type { MeteredKind, UsageEntry } from "@vizmode/auth/usage";
import migration0001 from "../../migrations/usage/0001-initial.sql";
import type * as Story from "../story/story.ts";
import type { Migration } from "../util/migrations.ts";
import { one, rows } from "../util/sql.ts";

const usageMigrations: readonly Migration[] = [
  { aspect: "usage", version: 1, name: "initial", sql: migration0001 },
];

/** An entry to keep: what was done, and the hold it spends from. */
interface Done {
  readonly kind: MeteredKind;
  readonly amount: number;
  readonly at: number;
  readonly hold: string | null;
  readonly release: boolean;
}

/** Keeps an entry under the story's next number, and answers it. */
function appendEntry(sql: SqlStorage, ref: Story.Ref, done: Done): number {
  const seq =
    one<{ nextSeq: number }>(
      sql,
      "INSERT INTO UsageSequence (storyId, nextSeq) VALUES (?, 2) " +
        "ON CONFLICT (storyId) DO UPDATE SET nextSeq = nextSeq + 1 " +
        "RETURNING nextSeq",
      ref.storyId,
    ).nextSeq - 1;
  sql.exec(
    "INSERT INTO UsageOutbox (storyId, seq, kind, amount, at, hold, release) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?)",
    ref.storyId,
    seq,
    done.kind,
    done.amount,
    done.at,
    done.hold,
    done.release ? 1 : 0,
  );
  return seq;
}

/** The entries not yet reported, oldest first, at most `limit`. */
function selectEntries(
  sql: SqlStorage,
  ref: Story.Ref,
  limit: number,
): UsageEntry[] {
  return rows<{
    seq: number;
    kind: MeteredKind;
    amount: number;
    at: number;
    hold: string | null;
    release: number;
  }>(
    sql,
    "SELECT seq, kind, amount, at, hold, release FROM UsageOutbox " +
      "WHERE storyId = ? ORDER BY seq LIMIT ?",
    ref.storyId,
    limit,
  ).map((r) => ({ ...r, release: r.release !== 0 }));
}

/** Forgets the entries the person's object has applied. */
function deleteThrough(sql: SqlStorage, ref: Story.Ref, seq: number): void {
  sql.exec(
    "DELETE FROM UsageOutbox WHERE storyId = ? AND seq <= ?",
    ref.storyId,
    seq,
  );
}

export type { Done };

export {
  usageMigrations as migrations,
  appendEntry,
  selectEntries,
  deleteThrough,
};
