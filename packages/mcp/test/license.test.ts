/**
 * Licenses in the gallery's storage, without a Worker: what a
 * submission records of its license and when it keeps one it was
 * published under; the migration that gives the curated stories CC BY
 * 4.0, credited to VizMode; and what a card says of a story's license
 * and of the original a fork credits. sharing.test.ts and
 * fork.test.ts drive the same end to end, with the rules for forks.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import { storyCards } from "@vizmode/site/contract";
import * as Publication from "../src/publication/publication.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const PublicationSql = await import("../src/publication/publication-sql.ts");
interface Access {
  readonly context: { readonly sql: SqlStorage };
}
interface Ops {
  submit(
    access: Access,
    def: Publication.Def,
  ): { readonly standing: { readonly galleryId: string } };
  decide(
    access: Access,
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
  ): { readonly ok: boolean };
  withdraw(
    access: Access,
    owner: { readonly storyId: string; readonly studioId: string },
  ): string[];
  galleryStory(
    access: Access,
    galleryId: string,
  ): import("@vizmode/site/contract").GalleryStory | null;
  gallery(
    access: Access,
    query: object,
    snapshotFor: (asked: number | undefined) => number,
  ): import("@vizmode/site/contract").GalleryPage;
  originalOf(
    access: Access,
    galleryId: string,
  ): { studioId: string; published: boolean; license: unknown } | null;
}
const PublicationOps = preparedAtOnce(
  (await import(
    new URL("../src/publication/publication-ops.ts", import.meta.url).href
  )) as Ops,
);

/** The gallery's first page, newest first, which reads no snapshot. */
function newest(access: Access) {
  return PublicationOps.gallery(access, { sort: "newest" }, () => {
    throw new Error("Newest reads no snapshot");
  });
}

const ENTRY: Publication.Entry = {
  title: "A story",
  description: "What it explains.",
  audience: "general",
  beats: 2,
  durationSeconds: 30,
  sources: [],
  narration: ["One.", "Two."],
};

const BY = { id: "by", version: "4.0", credit: "Ada" } as const;
const SA = { id: "by-sa", version: "4.0", credit: "Ada" } as const;

function def(over: Partial<Publication.Def> = {}): Publication.Def {
  return {
    storyId: "s1",
    studioId: "a".repeat(32),
    category: "math",
    revision: "r1",
    entry: ENTRY,
    forkedFrom: null,
    license: BY,
    pictures: false,
    origin: null,
    ...over,
  };
}

/** The change a step must have left waiting. */
function needed(change: Publication.Change | null): Publication.Change {
  assert.ok(change !== null, "a change waits");
  return change;
}

void suite("what a submission records of its license", () => {
  void test("the license, credit and when, and when its pictures were vouched for", () => {
    const { val } = Publication.submitted(
      undefined,
      undefined,
      def({ pictures: true }),
      "g1",
      1000,
    );
    assert.deepEqual(val.license, BY);
    assert.equal(val.licensedAt, 1000);
    assert.equal(val.picturesAt, 1000);
    const plain = Publication.submitted(
      undefined,
      undefined,
      def(),
      "g1",
      1000,
    ).val;
    assert.equal(
      plain.picturesAt,
      null,
      "a story with no outside pictures is not asked",
    );
  });

  void test("content published under a license keeps it and its credit: they were granted then", () => {
    const published: Publication.Val = {
      ...Publication.submitted(undefined, undefined, def(), "g1", 1000).val,
      state: "published",
      publishedAt: 1500,
    };
    const again = Publication.submitted(
      published,
      undefined,
      def({ license: { ...SA, credit: "Someone else" } }),
      "g2",
      2000,
    );
    assert.deepEqual(again.val.license, BY);
    assert.equal(again.val.licensedAt, 1000);
    assert.equal(again.change, null, "nothing for review to see");
  });

  void test("in review, or new content, takes the license just chosen; published, through review", () => {
    const waiting = Publication.submitted(
      undefined,
      undefined,
      def(),
      "g1",
      1000,
    ).val;
    const changed = Publication.submitted(
      waiting,
      undefined,
      def({ license: SA }),
      "g2",
      2000,
    ).val;
    assert.deepEqual(changed.license, SA);
    assert.equal(changed.licensedAt, 2000);
    const published: Publication.Val = {
      ...waiting,
      state: "published",
      publishedAt: 1500,
    };
    const revised = Publication.submitted(
      published,
      undefined,
      def({ revision: "r2", license: SA }),
      "g2",
      3000,
    );
    assert.equal(revised.val.state, "published");
    assert.deepEqual(revised.val.license, BY, "the gallery's, until approved");
    assert.equal(revised.change?.state, "in-review");
    assert.deepEqual(revised.change?.license, SA);
    assert.equal(revised.change?.licensedAt, 3000);
  });

  void test("a row from before licenses has none, and gets one through review when its author submits it again", () => {
    const old: Publication.Val = {
      ...Publication.submitted(undefined, undefined, def(), "g1", 1000).val,
      license: null,
      licensedAt: null,
      state: "published",
      publishedAt: 1500,
    };
    const again = Publication.submitted(old, undefined, def(), "g2", 2000);
    assert.equal(again.val.license, null, "the gallery's, until approved");
    assert.deepEqual(again.change?.license, BY);
    assert.deepEqual(Publication.changedOf(old, needed(again.change)), [
      "license",
      "credit",
    ]);
  });

  void test("its columns read back as written, a fork's original included", () => {
    const val = Publication.submitted(
      undefined,
      undefined,
      def({ origin: { title: "The original", license: SA }, forkedFrom: "g0" }),
      "g1",
      1000,
    ).val;
    const columns = Publication.licenseColumns(val);
    assert.deepEqual(columns, {
      license: "by",
      licenseVersion: "4.0",
      credit: "Ada",
      origin: JSON.stringify({ title: "The original", license: SA }),
    });
    assert.deepEqual(Publication.originColumn(columns.origin), {
      title: "The original",
      license: SA,
    });
    // A license that is not of the set reads as none.
    assert.deepEqual(
      Publication.originColumn(
        JSON.stringify({
          title: "X",
          license: { id: "by-nd", version: "4.0", credit: "Ada" },
        }),
      ),
      { title: "X", license: null },
    );
  });
});

void suite("the license migration", () => {
  void test("the curated stories become CC BY 4.0, credited to VizMode; anyone else's waits for its author", () => {
    const { sql } = memorySql();
    const before = PublicationSql.migrations.filter((m) => m.version < 5);
    applyAspectMigrations(sql, before);
    const row = (
      storyId: string,
      studioId: string,
      state: string,
      publishedAt: number | null,
    ) =>
      sql.exec(
        "INSERT INTO Publication (storyId, galleryId, studioId, state, category, submittedAt, publishedAt, revision, entry) " +
          "VALUES (?, ?, ?, ?, 'science', 100, ?, 'r', ?)",
        storyId,
        `g-${storyId}`,
        studioId,
        state,
        publishedAt,
        JSON.stringify(ENTRY),
      );
    row("owl", "vizmode-curated", "published", 500);
    row("cell", "vizmode-curated", "published", 600);
    row("eggs", "vizmode-curated", "in-review", null);
    row("mine", "b".repeat(32), "published", 700);
    applyAspectMigrations(sql, PublicationSql.migrations);
    const read = (id: string) => PublicationSql.select(sql, { storyId: id })!;
    assert.deepEqual(read("owl").license, {
      id: "by",
      version: "4.0",
      credit: "VizMode",
    });
    assert.equal(read("owl").licensedAt, 500, "as of when it was published");
    assert.deepEqual(read("cell").license, {
      id: "by",
      version: "4.0",
      credit: "VizMode",
    });
    assert.deepEqual(read("eggs").license, {
      id: "by",
      version: "4.0",
      credit: "VizMode",
    });
    assert.equal(read("eggs").licensedAt, 100);
    assert.equal(
      read("mine").license,
      null,
      "a person's own is theirs to license",
    );
    assert.equal(read("owl").origin, null);
    // Run again, it changes nothing.
    applyAspectMigrations(sql, PublicationSql.migrations);
    assert.equal(read("mine").license, null);
  });
});

void suite("what the gallery says of a license", () => {
  let access: Access;
  beforeEach(() => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, PublicationSql.migrations);
    access = { context: { sql } };
  });
  const publish = (d: Publication.Def) => {
    const id = PublicationOps.submit(access, d).standing.galleryId;
    assert.ok(PublicationOps.decide(access, id, "approve", null).ok);
    return id;
  };

  void test("a card and a story's page carry its license and credit", () => {
    const id = publish(def({ license: SA }));
    assert.deepEqual(PublicationOps.galleryStory(access, id)?.license, SA);
    assert.deepEqual(storyCards(newest(access).stories)[0]?.license, SA);
  });

  void test("a fork credits its original's license while it is published and after", () => {
    const original = publish(
      def({
        storyId: "orig",
        entry: { ...ENTRY, title: "The original" },
        license: SA,
      }),
    );
    const fork = publish(
      def({
        storyId: "fork",
        studioId: "c".repeat(32),
        forkedFrom: original,
        license: SA,
        origin: { title: "The original", license: SA },
      }),
    );
    const live = { id: original, title: "The original", license: SA };
    assert.deepEqual(
      PublicationOps.galleryStory(access, fork)?.forkedFrom,
      live,
    );
    assert.deepEqual(
      storyCards(newest(access).stories).find((s) => s.id === fork)?.forkedFrom,
      live,
    );
    PublicationOps.withdraw(access, {
      storyId: "orig",
      studioId: "a".repeat(32),
    });
    const kept = { id: null, title: "The original", license: SA };
    assert.deepEqual(
      PublicationOps.galleryStory(access, fork)?.forkedFrom,
      kept,
    );
    assert.deepEqual(storyCards(newest(access).stories)[0]?.forkedFrom, kept);
  });

  void test("an original as publishing a fork weighs it: whose, which story, and its license while published", () => {
    const id = publish(def({ license: SA }));
    assert.deepEqual(PublicationOps.originalOf(access, id), {
      studioId: "a".repeat(32),
      storyId: "s1",
      title: "A story",
      published: true,
      license: SA,
    });
    assert.equal(PublicationOps.originalOf(access, "nothing"), null);
  });
});
