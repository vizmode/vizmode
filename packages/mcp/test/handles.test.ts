/**
 * The one index of handles, as the PublicDomain runs it, over Node's
 * own SQLite (sqlite.ts), with the clock in the test's hand: the handle
 * a new person is given, the rules of a claim, a changed handle that
 * leads on and is held, the limit on holding, holds lapsing, a deleted
 * account's handles, the backfill of everyone owed one, the words
 * handles are made from, and a person's public page, a page at a time.
 * Most of it is attack: a reserved or malformed handle asked for past
 * the site's own check, another person's handle, one just given up,
 * one of a deleted account, and the table's own keys asked to take a
 * second claim.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import {
  HANDLE_HELD_MAX,
  HANDLE_HOLD_MS,
  RESERVED,
  handleProblem,
} from "@vizmode/site/handles";
import type * as Publication from "../src/publication/publication.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`. The
// ops are typed here by what the tests call: their own types bring in
// the Worker's, which this project leaves out.
const HandleSql = await import("../src/handle/handle-sql.ts");
const ShareSql = await import("../src/share/share-sql.ts");
const PublicationSql = await import("../src/publication/publication-sql.ts");
const { ADJECTIVES, NOUNS, generateHandle } =
  await import("../src/handle/handle-words.ts");
const { CURATED_HANDLE, CURATED_STUDIO } =
  await import("../src/handle/handle.ts");
const { CURATED } = (await import(
  new URL("../src/review/review-ops.ts", import.meta.url).href
)) as { CURATED: { studioId: string } };

interface Val {
  readonly handle: string;
  readonly personId: string | null;
  readonly claimedAt: number;
  readonly releasedAt: number | null;
  readonly heldUntil: number | null;
}
interface Access {
  readonly context: { readonly sql: SqlStorage };
}
type Found =
  | { kind: "own"; personId: string; handle: string }
  | { kind: "moved"; personId: string; handle: string };
interface Ops {
  ensure(access: Access, personId: string, now?: number): Val;
  check(
    access: Access,
    personId: string,
    wanted: string,
    now?: number,
  ): string[];
  claim(
    access: Access,
    personId: string,
    wanted: string,
    now?: number,
  ):
    | { ok: true; handle: Val; previous: string | null }
    | { ok: false; problems: readonly string[] };
  find(access: Access, handle: string, now?: number): Found | undefined;
  held(access: Access, personId: string, now?: number): Val[];
  forget(access: Access, personId: string, now?: number): void;
  backfill(access: Access): number;
  TAKEN: string;
}
const HandleOps = (await import(
  new URL("../src/handle/handle-ops.ts", import.meta.url).href
)) as Ops;
interface ProfileCards {
  readonly stories: readonly { readonly id: string; readonly title: string }[];
  readonly total: number;
  readonly next: string | null;
}
interface PublicationOps {
  submit(access: Access, def: Publication.Def): unknown;
  decide(
    access: Access,
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
  ): { ok: boolean };
  profile(access: Access, studioId: string, cursor: unknown): ProfileCards;
  standings(
    access: Access,
    storyIds: readonly string[],
  ): { galleryId: string }[];
  PROFILE_PAGE: number;
}
const PublicationOps = preparedAtOnce(
  (await import(
    new URL("../src/publication/publication-ops.ts", import.meta.url).href
  )) as PublicationOps,
);

const ADA = "a".repeat(32);
const EVE = "e".repeat(32);
const BOB = "b".repeat(32);
const DAY = 24 * 60 * 60 * 1000;
const T0 = Date.UTC(2026, 11, 6);

let sql: SqlStorage;
let access: Access;

function migrate(target: SqlStorage): void {
  applyAspectMigrations(target, [
    ...ShareSql.migrations,
    ...PublicationSql.migrations,
    ...HandleSql.migrations,
  ]);
}

beforeEach(() => {
  ({ sql } = memorySql());
  migrate(sql);
  access = { context: { sql } };
});

/**
 * The handle a person was given when their account was made, chosen by
 * the test rather than the words, so a test can name it.
 */
function given(personId: string, handle: string, now: number): Val {
  return HandleSql.insertOwn(sql, { handle, personId }, now);
}

/** A claim's answer, asserted to be taken, as the handle now theirs. */
function claimed(personId: string, wanted: string, now: number): Val {
  const r = HandleOps.claim(access, personId, wanted, now);
  assert.ok(r.ok, `${wanted}: ${r.ok ? "" : r.problems.join(" ")}`);
  return r.handle;
}

function refusal(personId: string, wanted: string, now: number): string {
  const r = HandleOps.claim(access, personId, wanted, now);
  assert.ok(!r.ok, `${wanted} was taken`);
  return r.problems.join(" ");
}

void suite("the handle a new person is given", () => {
  void test("is generated, well formed, never reserved, and theirs for good", () => {
    const given = HandleOps.ensure(access, ADA, T0);
    assert.match(given.handle, /^[a-z]+-[a-z]+-[1-9]\d\d$/);
    assert.equal(handleProblem(given.handle), null);
    assert.equal(given.claimedAt, T0);
    assert.deepEqual(HandleOps.ensure(access, ADA, T0 + DAY), given);
    assert.notEqual(HandleOps.ensure(access, EVE, T0).handle, given.handle);
  });

  void test("says nothing of the person: the same id twice in two indexes gets unrelated handles", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const { sql: fresh } = memorySql();
      migrate(fresh);
      seen.add(HandleOps.ensure({ context: { sql: fresh } }, ADA).handle);
    }
    assert.ok(seen.size > 15, `${seen.size} different handles`);
  });

  void test("VizMode's curated studio is VizMode, which no person may take", () => {
    assert.equal(CURATED_STUDIO, CURATED.studioId);
    assert.equal(
      HandleOps.ensure(access, CURATED_STUDIO).handle,
      CURATED_HANDLE,
    );
    assert.ok(RESERVED.has(CURATED_HANDLE));
    assert.equal(refusal(ADA, CURATED_HANDLE, T0), "That handle is reserved.");
  });

  void test("the words make well-formed handles, and none of them is reserved", () => {
    for (const words of [ADJECTIVES, NOUNS]) {
      assert.equal(new Set(words).size, words.length, "no word twice");
      assert.ok(words.length >= 96);
      for (const w of words) {
        assert.match(w, /^[a-z]{2,10}$/);
        assert.ok(!RESERVED.has(w), w);
      }
    }
    for (let i = 0; i < 2000; i++) {
      const h = generateHandle();
      assert.equal(handleProblem(h), null, h);
      assert.ok(h.length <= 24, h);
    }
  });
});

void suite("claiming a handle", () => {
  void test("refuses a malformed or reserved handle, whatever the site checked", () => {
    HandleOps.ensure(access, ADA, T0);
    const cases: [string, RegExp][] = [
      ["", /Choose a handle/],
      ["ab", /at least 3/],
      ["a".repeat(40), /at most 39/],
      ["Ada", /lowercase letters, digits and hyphens/],
      ["ada_lovelace", /lowercase letters, digits and hyphens/],
      ["ada lovelace", /lowercase letters, digits and hyphens/],
      ["ádá", /lowercase letters, digits and hyphens/],
      ["-ada", /hyphen goes between/],
      ["ada-", /hyphen goes between/],
      ["ada--l", /hyphen goes between/],
      ["admin", /reserved/],
      ["account", /reserved/],
      ["gallery", /reserved/],
      ["claude", /reserved/],
    ];
    for (const [wanted, said] of cases) {
      assert.match(refusal(ADA, wanted, T0), said, wanted);
    }
    assert.deepEqual(
      HandleOps.claim(access, ADA, 42 as unknown as string, T0),
      { ok: false, problems: ["Choose a handle."] },
    );
  });

  void test("refuses another person's handle, and leaves both as they were", () => {
    given(ADA, "ada", T0);
    const eves = HandleOps.ensure(access, EVE, T0).handle;
    assert.equal(refusal(EVE, "ada", T0 + 1), HandleOps.TAKEN);
    assert.deepEqual(HandleOps.find(access, "ada", T0 + 1), {
      kind: "own",
      personId: ADA,
      handle: "ada",
    });
    assert.equal(HandleOps.ensure(access, EVE, T0 + 1).handle, eves);
  });

  void test("claiming the handle one has already changes nothing", () => {
    const own = given(ADA, "ada", T0);
    const again = HandleOps.claim(access, ADA, "ada", T0 + DAY);
    assert.deepEqual(again, { ok: true, handle: own, previous: null });
    assert.deepEqual(HandleOps.held(access, ADA, T0 + DAY), []);
  });

  void test("the table's keys take no second claim on a handle, nor a second own handle", () => {
    given(ADA, "ada", T0);
    assert.throws(() =>
      HandleSql.insertOwn(sql, { handle: "ada", personId: EVE }, T0),
    );
    assert.throws(() =>
      HandleSql.insertOwn(sql, { handle: "ada-two", personId: ADA }, T0),
    );
  });
});

void suite("changing a handle", () => {
  void test("the first change holds the handle the person was given, as it may be on their shared stories", () => {
    const generated = HandleOps.ensure(access, ADA, T0).handle;
    claimed(ADA, "ada", T0 + 1);
    assert.deepEqual(HandleOps.find(access, generated, T0 + 2), {
      kind: "moved",
      personId: ADA,
      handle: "ada",
    });
  });

  void test("stamps the claim, and the old handle leads on, held for its person alone", () => {
    const first = given(ADA, "ada", T0);
    const changed = HandleOps.claim(access, ADA, "ada-draws", T0 + DAY);
    assert.ok(changed.ok);
    assert.equal(changed.previous, "ada");
    assert.equal(changed.handle.claimedAt, T0 + DAY);
    assert.notEqual(changed.handle.claimedAt, first.claimedAt);
    assert.deepEqual(HandleOps.find(access, "ada", T0 + 2 * DAY), {
      kind: "moved",
      personId: ADA,
      handle: "ada-draws",
    });
    const [held] = HandleOps.held(access, ADA, T0 + 2 * DAY);
    assert.equal(held?.handle, "ada");
    assert.equal(held?.heldUntil, T0 + DAY + HANDLE_HOLD_MS);
    HandleOps.ensure(access, EVE, T0);
    assert.equal(refusal(EVE, "ada", T0 + 2 * DAY), HandleOps.TAKEN);
    assert.equal(
      refusal(EVE, "ada", T0 + DAY + HANDLE_HOLD_MS - 1),
      HandleOps.TAKEN,
      "held to its last moment",
    );
  });

  void test("follows a chain of changes to the handle its person has now", () => {
    given(ADA, "ada", T0);
    claimed(ADA, "ada-two", T0 + 1);
    claimed(ADA, "ada-three", T0 + 2);
    for (const old of ["ada", "ada-two"]) {
      assert.deepEqual(HandleOps.find(access, old, T0 + 3), {
        kind: "moved",
        personId: ADA,
        handle: "ada-three",
      });
    }
  });

  void test("takes back one's own held handle without holding one more", () => {
    given(ADA, "ada", T0);
    claimed(ADA, "ada-two", T0 + 1);
    assert.equal(HandleOps.held(access, ADA, T0 + 2).length, 1);
    claimed(ADA, "ada", T0 + 2);
    const held = HandleOps.held(access, ADA, T0 + 3);
    assert.deepEqual(
      held.map((h) => h.handle),
      ["ada-two"],
    );
    assert.equal(HandleOps.find(access, "ada", T0 + 3)?.kind, "own");
  });

  void test(`holds at most ${HANDLE_HELD_MAX} at once, and says when another change can be made`, () => {
    given(ADA, "ada-0", T0);
    for (let i = 1; i <= HANDLE_HELD_MAX; i++) {
      claimed(ADA, `ada-${i}`, T0 + i * DAY);
    }
    const said = refusal(ADA, "ada-next", T0 + 10 * DAY);
    assert.match(
      said,
      new RegExp(`changed your handle ${HANDLE_HELD_MAX} times`),
    );
    assert.match(said, /March 7, 2027/);
    // One of the held ones taken back is no new hold.
    claimed(ADA, "ada-0", T0 + 11 * DAY);
    // Once the first hold lapses, another change is free.
    claimed(ADA, "ada-next", T0 + 2 * DAY + HANDLE_HOLD_MS + 1);
  });

  void test("a lapsed hold is free to anyone, and its row is cleared by the next claim", () => {
    given(ADA, "ada", T0);
    claimed(ADA, "ada-two", T0 + 1);
    const lapsed = T0 + 1 + HANDLE_HOLD_MS;
    assert.equal(HandleOps.find(access, "ada", lapsed), undefined);
    assert.deepEqual(HandleOps.held(access, ADA, lapsed), []);
    const eves = claimed(EVE, "ada", lapsed);
    assert.equal(eves.personId, EVE);
    assert.equal(HandleOps.find(access, "ada", lapsed)?.personId, EVE);
  });
});

void suite("a deleted account's handles", () => {
  void test("are held, leading nowhere and naming no one, then free", () => {
    given(ADA, "ada", T0);
    claimed(ADA, "ada-two", T0 + DAY);
    HandleOps.forget(access, ADA, T0 + 2 * DAY);
    for (const h of ["ada", "ada-two"]) {
      assert.equal(HandleOps.find(access, h, T0 + 2 * DAY), undefined, h);
      const row = HandleSql.select(sql, { handle: h });
      assert.equal(row?.personId, null, `${h} names no one`);
    }
    assert.equal(HandleSql.selectOwn(sql, ADA), undefined);
    assert.equal(
      (
        sql
          .exec("SELECT count(*) AS n FROM Handle WHERE personId = ?", ADA)
          .one() as {
          n: number;
        }
      ).n,
      0,
      "nothing keyed to the person",
    );
    HandleOps.ensure(access, EVE, T0);
    assert.equal(refusal(EVE, "ada-two", T0 + 3 * DAY), HandleOps.TAKEN);
    assert.equal(refusal(EVE, "ada", T0 + 3 * DAY), HandleOps.TAKEN);
    // The handle given up before keeps its own hold; the last one is
    // held from the deletion.
    claimed(EVE, "ada", T0 + DAY + HANDLE_HOLD_MS + 1);
    assert.equal(
      refusal(BOB, "ada-two", T0 + DAY + HANDLE_HOLD_MS + 1),
      HandleOps.TAKEN,
    );
    claimed(BOB, "ada-two", T0 + 2 * DAY + HANDLE_HOLD_MS + 1);
  });

  void test("the same person signing up again is given a new handle", () => {
    given(ADA, "ada", T0);
    HandleOps.forget(access, ADA, T0 + 1);
    const again = HandleOps.ensure(access, ADA, T0 + 2);
    assert.notEqual(again.handle, "ada");
    assert.equal(refusal(ADA, "ada", T0 + 3), HandleOps.TAKEN);
  });
});

void suite("the backfill", () => {
  void test("gives everyone with a story here before handles their own, once", () => {
    const { sql: old } = memorySql();
    applyAspectMigrations(old, [
      ...ShareSql.migrations,
      ...PublicationSql.migrations,
    ]);
    ShareSql.insert(old, { shareId: "p1", storyId: "s1", studioId: ADA }, true);
    ShareSql.insert(
      old,
      { shareId: "p2", storyId: "s2", studioId: ADA },
      false,
    );
    ShareSql.insert(old, { shareId: "p3", storyId: "s3", studioId: EVE }, true);
    migrate(old);
    const a = { context: { sql: old } };
    assert.equal(HandleOps.backfill(a), 2);
    assert.equal(HandleOps.backfill(a), 0);
    for (const person of [ADA, EVE]) {
      assert.equal(
        handleProblem(HandleSql.selectOwn(old, person)!.handle),
        null,
      );
    }
  });
});

void suite("a person's public page", () => {
  let made = 0;
  function publish(studioId: string, title: string, approve = true): string {
    const storyId = `story-${++made}`;
    PublicationOps.submit(access, {
      storyId,
      studioId,
      category: "science",
      revision: `r-${made}`,
      forkedFrom: null,
      license: { id: "by", version: "4.0", credit: "ada" },
      pictures: false,
      origin: null,
      entry: {
        title,
        description: "What it explains.",
        audience: "general",
        beats: 1,
        durationSeconds: 30,
        sources: [],
        narration: ["A line."],
      },
    });
    const [standing] = PublicationOps.standings(access, [storyId]);
    if (approve) {
      assert.ok(
        PublicationOps.decide(access, standing!.galleryId, "approve", null).ok,
      );
    }
    return standing!.galleryId;
  }

  void test("lists only their published stories, newest first, a page at a time, to the end", () => {
    const page = PublicationOps.PROFILE_PAGE;
    const theirs: string[] = [];
    for (let i = 0; i < page + 5; i++) {
      theirs.unshift(publish(ADA, `Ada's ${i}`));
      if (i % 7 === 0) {
        publish(EVE, `Eve's ${i}`);
        publish(ADA, `Ada's in review ${i}`, false);
      }
    }
    const first = PublicationOps.profile(access, ADA, undefined);
    assert.equal(first.total, page + 5);
    assert.deepEqual(
      first.stories.map((s) => s.id),
      theirs.slice(0, page),
    );
    assert.ok(first.next !== null);
    // A story published between the pages joins no later page.
    publish(ADA, "Ada's newest");
    const second = PublicationOps.profile(access, ADA, first.next);
    assert.deepEqual(
      second.stories.map((s) => s.id),
      theirs.slice(page),
    );
    assert.equal(second.next, null);
    // Another person's cursor, or a forged one, starts from the first.
    const eves = PublicationOps.profile(access, EVE, first.next);
    assert.ok(eves.stories.every((s) => s.title.startsWith("Eve's")));
    for (const forged of [
      "",
      "x",
      "AAAA",
      "W1sicHJvZmlsZSJdXQ",
      "a".repeat(500),
    ]) {
      const p = PublicationOps.profile(access, ADA, forged);
      assert.equal(p.stories[0]?.title, "Ada's newest", forged);
    }
  });

  void test("has nothing for a person with only stories shared by link, or in review", () => {
    ShareSql.insert(
      sql,
      { shareId: "pX", storyId: "shared-only", studioId: BOB },
      true,
    );
    publish(BOB, "Bob's in review", false);
    const p = PublicationOps.profile(access, BOB, undefined);
    assert.deepEqual(p, { stories: [], total: 0, next: null });
  });
});
