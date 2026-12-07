/**
 * A submission's content, as the gallery's player loads it, kept beside
 * the submission in R2 (publication-r2.ts): served as kept, and, for a
 * submission kept before contents were, made once from what it kept,
 * its public form or its page, then kept, so the stories published
 * then get the site's current player without being published again.
 * And a story published before contents had digests: what it shows
 * counts as approved, its digest read from what it kept.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { PublicStory, SessionRecord } from "@vizmode/core/hosted";
import {
  publicContent,
  publicStory,
  storyContent,
  storyPage,
} from "@vizmode/core/hosted";
import * as Publication from "../src/publication/publication.ts";
import * as PublicationR2 from "../src/publication/publication-r2.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
const PublicationSql = await import("../src/publication/publication-sql.ts");
interface Access {
  readonly context: {
    readonly sql: SqlStorage;
    readonly env: { readonly media: R2Bucket };
  };
}
interface Ops {
  digestApproved(access: Access, ref: Publication.Ref): Promise<void>;
  submit(
    access: Access,
    def: Publication.Def,
  ): {
    readonly standing: {
      readonly state: Publication.State;
      readonly change: { readonly state: string } | null;
    };
  };
}
const PublicationOps = preparedAtOnce(
  (await import(
    new URL("../src/publication/publication-ops.ts", import.meta.url).href
  )) as Ops,
);

/** As much of an R2 bucket as the submission's content uses. */
class Bucket {
  readonly objects = new Map<string, string>();
  gets = 0;
  puts = 0;

  get(key: string): Promise<R2ObjectBody | null> {
    this.gets++;
    const text = this.objects.get(key);
    if (text === undefined) {
      return Promise.resolve(null);
    }
    const body = new Response(text).body!;
    return Promise.resolve({
      key,
      etag: `etag-${text.length}`,
      body,
      text: () => Promise.resolve(text),
      json: <T>() => Promise.resolve(JSON.parse(text) as T),
    } as unknown as R2ObjectBody);
  }

  put(key: string, value: string): Promise<R2Object> {
    this.puts++;
    this.objects.set(key, value);
    return Promise.resolve({ key } as R2Object);
  }

  delete(keys: string | string[]): Promise<void> {
    for (const k of typeof keys === "string" ? [keys] : keys) {
      this.objects.delete(k);
    }
    return Promise.resolve();
  }

  asR2(): R2Bucket {
    return this as unknown as R2Bucket;
  }
}

const REF = { storyId: "20261206-101010-aabbccdd" };
const REVISION = "r1";
const PREFIX = `publications/${REF.storyId}/${REVISION}`;

function record(): SessionRecord {
  return {
    id: REF.storyId,
    created: "2026-12-06T10:10:10.000Z",
    eventsSeen: 0,
    edits: [],
    title: "Gears",
    poster: { beat: "b1", at: "end" },
    libraries: [
      { version: 1, sources: { Gear: "// v1" }, compiled: { Gear: "v1" } },
    ],
    beats: [
      {
        id: "b1",
        beat: { script: [{ say: "Two gears mesh." }] },
        library: 1,
        scene: "main",
        committed: "2026-12-06T10:11:00.000Z",
        lines: [{ id: "l1", text: "Two gears mesh.", audio: "audio/aaa" }],
      },
    ],
  };
}

const TEMPLATE =
  '<!doctype html><html><head><!--vizmode:head--></head><body><script type="application/json" id="vizmode-story"></script></body></html>';

void suite("a submission's content", () => {
  void test("is served as kept, with its ETag, and unchanged answers 304", async () => {
    const media = new Bucket();
    const content = storyContent(record(), { beat: "b1", at: "end" });
    await PublicationR2.putContent(media.asR2(), REF, REVISION, content);
    const r = await PublicationR2.serveContent(media.asR2(), REF, REVISION);
    assert.ok(r !== null);
    assert.equal(r.headers.get("cache-control"), "no-cache");
    assert.deepEqual(await r.json(), content);
    const etag = r.headers.get("etag")!;
    const again = await PublicationR2.serveContent(
      media.asR2(),
      REF,
      REVISION,
      etag,
    );
    assert.equal(again?.status, 304);
  });

  void test("kept before contents were, is made once from its public form", async () => {
    const media = new Bucket();
    const form: PublicStory = publicStory(record());
    await media.put(`${PREFIX}.fork.json`, JSON.stringify(form));
    const made = await PublicationR2.getContent(media.asR2(), REF, REVISION);
    assert.deepEqual(made, publicContent(form));
    assert.ok(media.objects.has(`${PREFIX}.content.json`), "and kept");
    const puts = media.puts;
    await PublicationR2.getContent(media.asR2(), REF, REVISION);
    assert.equal(media.puts, puts, "made once");
  });

  void test("kept before forms were, is made from the page review saw", async () => {
    const media = new Bucket();
    const content = storyContent(record(), { beat: "b1", at: "end" });
    const page = storyPage(
      TEMPLATE,
      {
        ...content,
        audio: { "audio/aaa": { type: "audio/mpeg", data: "AA" } },
      },
      {},
    );
    await media.put(`${PREFIX}.html`, page);
    assert.deepEqual(
      await PublicationR2.getContent(media.asR2(), REF, REVISION),
      content,
    );
    assert.ok(media.objects.has(`${PREFIX}.content.json`), "and kept");
  });

  void test("of a revision that kept nothing, is none", async () => {
    const media = new Bucket();
    assert.equal(
      await PublicationR2.serveContent(media.asR2(), REF, REVISION),
      null,
    );
    assert.equal(media.puts, 0);
  });

  void test("goes with the rest of the submission", async () => {
    const media = new Bucket();
    await PublicationR2.putContent(
      media.asR2(),
      REF,
      REVISION,
      storyContent(record(), undefined),
    );
    await PublicationR2.deleteSnapshot(media.asR2(), REF, REVISION);
    assert.equal(media.objects.size, 0);
  });
});

void suite("a story published before digests", () => {
  const ENTRY: Publication.Entry = {
    title: "Gears",
    description: "How two gears mesh.",
    audience: "general",
    beats: 1,
    durationSeconds: 3,
    sources: [],
    narration: ["Two gears mesh."],
  };
  const STUDIO = "a".repeat(32);
  const LICENSE = { id: "by", version: "4.0", credit: "Ada" } as const;
  const POSTER = { beat: "b1", at: "end" } as const;

  /**
   * The gallery's storage as it stood before migration 7, with the gears
   * published under the revision of their exported page, and the bucket
   * holding what review approved then, its form with its category, as
   * forms were kept; then migrated.
   */
  async function before() {
    const { sql } = memorySql();
    applyAspectMigrations(
      sql,
      PublicationSql.migrations.filter((m) => m.version < 7),
    );
    sql.exec(
      "INSERT INTO Publication (storyId, galleryId, studioId, state, " +
        "category, submittedAt, decidedAt, publishedAt, publishedSeq, " +
        "revision, entry, license, licenseVersion, credit, licensedAt) " +
        "VALUES (?, 'g1', ?, 'published', 'science', 100, 200, 200, 1, " +
        "'page-revision-of-an-old-build', ?, 'by', '4.0', 'Ada', 100)",
      REF.storyId,
      STUDIO,
      JSON.stringify(ENTRY),
    );
    const media = new Bucket();
    const old = `publications/${REF.storyId}/page-revision-of-an-old-build`;
    await media.put(
      `${old}.fork.json`,
      JSON.stringify({ ...publicStory(record()), category: "science" }),
    );
    await media.put(
      `${old}.content.json`,
      JSON.stringify(storyContent(record(), POSTER)),
    );
    applyAspectMigrations(sql, PublicationSql.migrations);
    const access: Access = { context: { sql, env: { media: media.asR2() } } };
    return { sql, access };
  }

  /** The story submitted again as StoryOps submits it: its digest is its revision. */
  async function again(r: SessionRecord): Promise<Publication.Def> {
    return {
      storyId: REF.storyId,
      studioId: STUDIO,
      category: "science",
      revision: await Publication.contentDigest(
        publicStory(r),
        storyContent(r, POSTER),
      ),
      entry: ENTRY,
      forkedFrom: null,
      license: LICENSE,
      pictures: false,
      origin: null,
    };
  }

  void test("keeps everything it shows as approved: no row changes, and nothing waits", async () => {
    const { sql } = await before();
    const val = PublicationSql.select(sql, REF)!;
    assert.equal(val.state, "published");
    assert.equal(val.revision, "page-revision-of-an-old-build");
    assert.equal(val.content, null);
    assert.deepEqual(val.entry, ENTRY);
    assert.deepEqual(val.license, LICENSE);
    assert.equal(PublicationSql.selectChange(sql, REF), undefined);
  });

  void test("submitted again unchanged, after any number of deploys, waits for nothing", async () => {
    const { sql, access } = await before();
    await PublicationOps.digestApproved(access, REF);
    const def = await again(record());
    assert.equal(
      PublicationSql.select(sql, REF)?.content,
      def.revision,
      "its digest, read from what review approved",
    );
    const { standing } = PublicationOps.submit(access, def);
    assert.equal(standing.state, "published");
    assert.equal(standing.change, null);
    assert.equal(
      PublicationSql.select(sql, REF)?.revision,
      "page-revision-of-an-old-build",
      "still shown from what review approved",
    );
  });

  void test("submitted again changed, waits for review, and the gallery keeps what was approved", async () => {
    const { sql, access } = await before();
    await PublicationOps.digestApproved(access, REF);
    const changed = record();
    const def = await again({
      ...changed,
      sources: {
        gears: { title: "Gears", url: "https://example.com/elsewhere" },
      },
    });
    const { standing } = PublicationOps.submit(access, def);
    assert.equal(standing.state, "published");
    assert.equal(standing.change?.state, "in-review");
    assert.equal(
      PublicationSql.select(sql, REF)?.revision,
      "page-revision-of-an-old-build",
    );
  });

  void test("one whose form was never kept stays without a digest, so anything submitted again waits", async () => {
    const { sql } = memorySql();
    applyAspectMigrations(sql, PublicationSql.migrations);
    sql.exec(
      "INSERT INTO Publication (storyId, galleryId, studioId, state, " +
        "category, submittedAt, publishedAt, publishedSeq, revision, entry) " +
        "VALUES (?, 'g1', ?, 'published', 'science', 100, 200, 1, 'r', ?)",
      REF.storyId,
      STUDIO,
      JSON.stringify(ENTRY),
    );
    const access: Access = {
      context: { sql, env: { media: new Bucket().asR2() } },
    };
    await PublicationOps.digestApproved(access, REF);
    assert.equal(PublicationSql.select(sql, REF)?.content, null);
    const { standing } = PublicationOps.submit(access, await again(record()));
    assert.equal(standing.change?.state, "in-review");
  });
});
