/**
 * A story's count of the messages it has sent its viewers' sockets, in
 * its own storage (viewer-ops.ts's SocketChannel, core's
 * NumberedMessage).
 */

import migration0001 from "../../migrations/viewer/0001-initial.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one } from "../util/sql.ts";

const viewerMigrations: readonly Migration[] = [
  { aspect: "viewer", version: 1, name: "initial", sql: migration0001 },
];

/** How many messages have been sent: 0 before the first. */
function selectSeq(sql: SqlStorage): number {
  return (
    first<{ seq: number }>(sql, "SELECT seq FROM ViewerSeq WHERE id = 1")
      ?.seq ?? 0
  );
}

/** Counts one more message sent, and answers its number. */
function nextSeq(sql: SqlStorage): number {
  return one<{ seq: number }>(
    sql,
    "INSERT INTO ViewerSeq (id, seq) VALUES (1, 1) " +
      "ON CONFLICT (id) DO UPDATE SET seq = seq + 1 RETURNING seq",
  ).seq;
}

export { viewerMigrations as migrations, nextSeq, selectSeq };
