/** A person's row. */

import migration0001 from "../../migrations/person/0001-initial.sql";
import migration0002 from "../../migrations/person/0002-asserted-subject.sql";
import type { Migration } from "../util/migrations.ts";
import { first, one } from "../util/sql.ts";
import type * as Person from "./person.ts";

const personMigrations: readonly Migration[] = [
  { aspect: "person", version: 1, name: "initial", sql: migration0001 },
  {
    aspect: "person",
    version: 2,
    name: "asserted-subject",
    sql: migration0002,
  },
];

const COLUMNS =
  "personId, provider, subject, email, name, assertedSubject, createdAt, signedInAt";

function selectPerson(sql: SqlStorage): Person.Val | undefined {
  try {
    return first<Person.Val>(sql, `SELECT ${COLUMNS} FROM Person`);
  } catch {
    // No table yet: the person has never signed in.
    return undefined;
  }
}

/** Makes the person, or updates them as their provider describes them now. */
function upsertPerson(sql: SqlStorage, def: Person.Def): Person.Val {
  const now = Date.now();
  return one<Person.Val>(
    sql,
    "INSERT INTO Person (personId, provider, subject, email, name, " +
      "assertedSubject, createdAt, signedInAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT (personId) DO UPDATE SET email = excluded.email, " +
      "name = excluded.name, assertedSubject = excluded.assertedSubject, " +
      `signedInAt = excluded.signedInAt RETURNING ${COLUMNS}`,
    def.personId,
    def.provider,
    def.subject,
    def.email,
    def.name,
    def.assertedSubject ?? null,
    now,
    now,
  );
}

export {
  personMigrations as migrations,
  selectPerson as select,
  upsertPerson as upsert,
};
