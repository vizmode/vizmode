/**
 * The gallery's full-text search, as the PublicDomain runs it, over
 * SQLite's FTS5 in Node's own SQLite (sqlite.ts): the index kept in
 * step with every decision, only approved stories in it, how matches
 * rank, hostile queries, pages that hold still while the gallery
 * changes under them, and the counts the shelves show.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type { CategoryId } from "@vizmode/core/categories";
import type { GalleryPage, GalleryQuery } from "@vizmode/site/contract";
import { storyCards } from "@vizmode/site/contract";
import { encodeCursor, searchKey } from "@vizmode/site/search";
import type * as Publication from "../src/publication/publication.ts";
import { prepareFtsContent, prepareFtsQuery } from "../src/util/fts.ts";
import { applyAspectMigrations } from "../src/util/migrations.ts";
import { memorySql } from "./sqlite.ts";
import { preparedAtOnce } from "./prepared.ts";

// Loaded after sqlite.ts, which teaches Node to load their `.sql`.
// The ops are typed here by what the tests call: their own types bring
// in the Worker's, which this project leaves out.
const PublicationSql = await import("../src/publication/publication-sql.ts");

interface Access {
  readonly context: { readonly sql: SqlStorage };
}
interface Standing {
  readonly galleryId: string;
  readonly state: Publication.State;
}
interface Ops {
  submit(
    access: Access,
    def: Publication.Def,
  ): { readonly standing: Standing; readonly superseded: readonly string[] };
  withdraw(
    access: Access,
    owner: { readonly storyId: string; readonly studioId: string },
  ): string[];
  decide(
    access: Access,
    galleryId: string,
    decision: Publication.Decision,
    reason: string | null,
  ): { readonly ok: boolean };
  gallery(
    access: Access,
    query: GalleryQuery,
    snapshotFor: (asked: number | undefined) => number,
  ): GalleryPage;
  galleryStory(
    access: Access,
    galleryId: string,
  ): {
    readonly forkedFrom: {
      id: string | null;
      title: string | null;
      license: unknown;
    } | null;
  } | null;
  reindex(access: Access): string[];
  submissions(
    access: Access,
    state: Publication.State,
    ask?: { cursor?: unknown; limit?: unknown },
  ): {
    readonly submissions: readonly { storyId: string; galleryId: string }[];
    readonly next: string | null;
  };
}
const opsUrl = new URL(
  "../src/publication/publication-ops.ts",
  import.meta.url,
);
const PublicationOps = preparedAtOnce((await import(opsUrl.href)) as Ops);

const STUDIO = "a".repeat(32);

let access: Access;
let sql: SqlStorage;
let made = 0;

beforeEach(() => {
  ({ sql } = memorySql());
  applyAspectMigrations(sql, PublicationSql.migrations);
  access = { context: { sql } };
});

interface Told {
  readonly title?: string;
  readonly description?: string;
  readonly narration?: readonly string[];
  readonly sources?: readonly Publication.Source[];
  readonly category?: CategoryId;
  readonly forkedFrom?: string | null;
}

/** A story's submission, as its StoryDomain would make one. */
function def(told: Told = {}, storyId = `story-${++made}`): Publication.Def {
  return {
    storyId,
    studioId: STUDIO,
    category: told.category ?? "science",
    revision: `r-${made}`,
    forkedFrom: told.forkedFrom ?? null,
    license: { id: "by", version: "4.0", credit: "VizMode" },
    pictures: false,
    origin: null,
    entry: {
      title: told.title ?? "A story",
      description: told.description ?? "What it explains.",
      audience: "general",
      beats: 3,
      durationSeconds: 60,
      sources: told.sources ?? [],
      narration: told.narration ?? ["One line."],
    },
  };
}

/** Submits a story; answers its gallery id, in review. */
function submit(told: Told = {}, storyId?: string): string {
  return PublicationOps.submit(access, def(told, storyId)).standing.galleryId;
}

/** Submits and approves a story; answers its gallery id. */
function publish(told: Told = {}, storyId?: string): string {
  const id = submit(told, storyId);
  assert.ok(PublicationOps.decide(access, id, "approve", null).ok);
  return id;
}

/**
 * A page of the gallery, Newest unless another order is asked for: the
 * search and its keyset, which Popular and Top share, are tested here
 * in the order of publishing; rank.test.ts tests the ranked orders and
 * their snapshots.
 */
function page(query: GalleryQuery = {}): GalleryPage {
  return PublicationOps.gallery(access, { sort: "newest", ...query }, () => {
    throw new Error("Newest reads no snapshot");
  });
}

function ids(query: GalleryQuery = {}): string[] {
  return page(query).stories.map((s) => s.id);
}

/** Every page of a search, following its cursor, with `between` run between pages. */
function allPages(
  query: GalleryQuery,
  between: (n: number) => void = () => undefined,
): string[] {
  const out: string[] = [];
  let cursor: string | undefined;
  for (let n = 0; n < 100; n++) {
    const p = page({ ...query, ...(cursor === undefined ? {} : { cursor }) });
    out.push(...p.stories.map((s) => s.id));
    if (p.next === null) {
      return out;
    }
    cursor = p.next;
    between(n);
  }
  throw new Error("the pages never ended");
}

/** The rowids the index holds, and those of the published submissions. */
function indexed(): { index: number[]; published: number[] } {
  const col = (q: string) =>
    sql
      .exec(q)
      .toArray()
      .map((r) => r["rowid"] as number)
      .sort((a, b) => a - b);
  return {
    index: col("SELECT rowid FROM PublicationSearch"),
    published: col("SELECT rowid FROM Publication WHERE state = 'published'"),
  };
}

function assertInStep(): void {
  const { index, published } = indexed();
  assert.deepEqual(index, published, "the index holds the published, only");
}

void suite("the index follows every decision", () => {
  void test("a story is searchable only while approved", () => {
    const owl = def({
      title: "How an owl makes a pellet",
      narration: ["The gizzard packs the fur around the bones."],
    });
    const { galleryId } = PublicationOps.submit(access, owl).standing;
    assertInStep();
    assert.deepEqual(ids({ q: "gizzard" }), [], "in review: not found");
    assert.deepEqual(ids(), [], "in review: not listed");

    PublicationOps.decide(access, galleryId, "approve", null);
    assertInStep();
    assert.deepEqual(ids({ q: "gizzard" }), [galleryId]);
    assert.deepEqual(ids({ q: "owl pellet" }), [galleryId]);

    PublicationOps.decide(access, galleryId, "hold", "Checking a fact.");
    assertInStep();
    assert.deepEqual(ids({ q: "gizzard" }), [], "held: gone");

    PublicationOps.decide(access, galleryId, "approve", null);
    assert.deepEqual(ids({ q: "gizzard" }), [galleryId], "approved again");

    PublicationOps.decide(access, galleryId, "decline", "Off topic.");
    assertInStep();
    assert.deepEqual(ids({ q: "owl" }), [], "declined: gone");
  });

  void test("a card changed while published is searched as review approved it, its shelf at once", () => {
    const first = def({ title: "Folding a paper crane", category: "math" });
    const { galleryId } = PublicationOps.submit(access, first).standing;
    PublicationOps.decide(access, galleryId, "approve", null);
    // Again, on another shelf with another title: it stays published,
    // on its new shelf, as approved, while the new title waits.
    PublicationOps.submit(access, {
      ...first,
      category: "food-home-and-craft",
      entry: { ...first.entry, title: "Folding an origami crane" },
    });
    assertInStep();
    assert.deepEqual(ids({ q: "origami" }), [], "not yet reviewed");
    assert.deepEqual(ids({ q: "paper" }), [galleryId]);
    assert.deepEqual(page({ q: "crane" }).counts, { "food-home-and-craft": 1 });
    // Approved, the new title is searched.
    PublicationOps.decide(access, galleryId, "approve", null);
    assertInStep();
    assert.deepEqual(ids({ q: "origami" }), [galleryId]);
    assert.deepEqual(ids({ q: "paper" }), [], "the old title is gone");
  });

  void test("a new revision of a published story stays in the index as approved until its change is", () => {
    const first = def({ title: "Soft scrambled eggs" });
    const { galleryId } = PublicationOps.submit(access, first).standing;
    PublicationOps.decide(access, galleryId, "approve", null);
    PublicationOps.submit(access, {
      ...first,
      revision: "r-new",
      entry: { ...first.entry, title: "Soft scrambled duck eggs" },
    });
    assertInStep();
    assert.deepEqual(ids({ q: "eggs" }), [galleryId]);
    assert.deepEqual(ids({ q: "duck" }), []);
    PublicationOps.decide(access, galleryId, "approve", null);
    assertInStep();
    assert.deepEqual(ids({ q: "duck" }), [galleryId]);
  });

  void test("withdrawing deletes the index row before the submission", () => {
    const first = def({ title: "The 6502's memory map" });
    const { galleryId } = PublicationOps.submit(access, first).standing;
    PublicationOps.decide(access, galleryId, "approve", null);
    publish({ title: "Another story" });
    // Another studio can't withdraw it, nor touch its index row.
    assert.deepEqual(
      PublicationOps.withdraw(access, {
        storyId: first.storyId,
        studioId: "b".repeat(32),
      }),
      [],
    );
    assert.deepEqual(ids({ q: "6502" }), [galleryId]);
    PublicationOps.withdraw(access, {
      storyId: first.storyId,
      studioId: STUDIO,
    });
    assertInStep();
    assert.deepEqual(ids({ q: "6502" }), []);
    assert.equal(indexed().index.length, 1);
  });

  void test("stories published before the index are indexed as the object wakes", () => {
    const id = publish({ title: "Anatomy of a cell" });
    sql.exec("DELETE FROM PublicationSearch");
    assert.deepEqual(ids({ q: "cell" }), []);
    assert.equal(PublicationOps.reindex(access).length, 1);
    assert.deepEqual(ids({ q: "cell" }), [id]);
    assert.deepEqual(PublicationOps.reindex(access), [], "once");
  });

  void test("the index is written again when the categories' labels change, so a search finds a story by its shelf's name", () => {
    const id = publish(
      { title: "Valves of the heart", category: "health" },
      "valves",
    );
    PublicationOps.reindex(access);
    assert.deepEqual(ids({ q: "medicine" }), [id], "by its shelf's label");
    // As though it were written with labels since changed: the index
    // holds the old words until the object wakes.
    sql.exec("DELETE FROM PublicationSearch");
    sql.exec("UPDATE PublicationSearchLabels SET labels = 'health Health'");
    assert.deepEqual(ids({ q: "medicine" }), []);
    assert.deepEqual(PublicationOps.reindex(access), ["valves"]);
    assert.deepEqual(ids({ q: "medicine" }), [id]);
    assert.deepEqual(PublicationOps.reindex(access), [], "once");
  });

  void test("nothing private is found: not review's, not a held or declined story's", () => {
    const waiting = submit({ narration: ["A secret word: quokka."] });
    const held = publish({ narration: ["Another: quokka."] });
    PublicationOps.decide(access, held, "hold", "Wait.");
    const declined = publish({ narration: ["And again: quokka."] });
    PublicationOps.decide(access, declined, "decline", "No.");
    const shown = page({ q: "quokka" });
    assert.deepEqual(shown, {
      stories: [],
      counts: {},
      total: 0,
      cards: 0,
      next: null,
    });
    assert.ok(waiting !== held);
    // A published card never carries its narration.
    const id = publish({ narration: ["The narration says pangolin."] });
    const [card] = page({ q: "pangolin" }).stories;
    assert.equal(card?.id, id);
    assert.ok(card !== undefined);
    assert.equal("narration" in card, false);
    assert.doesNotMatch(JSON.stringify(card), /pangolin/);
  });

  void test("a fork's card credits its original only while that is published", () => {
    const original = publish({ title: "The original" });
    const fork = publish({ title: "The fork", forkedFrom: original });
    const card = storyCards(page({ q: "fork" }).stories)[0];
    assert.deepEqual(card?.forkedFrom, {
      id: original,
      title: "The original",
      license: null,
    });
    PublicationOps.decide(access, original, "hold", "Wait.");
    assert.equal(storyCards(page({ q: "fork" }).stories)[0]?.forkedFrom, null);
    assert.equal(PublicationOps.galleryStory(access, fork)?.forkedFrom, null);
  });
});

void suite("ranking", () => {
  void test("a title outranks a description, which outranks the narration", () => {
    // Published newest last, so the order is the weights', not time's.
    const inTitle = publish({ title: "The barn owl" });
    const inDescription = publish({ description: "Where the owl roosts." });
    const inNarration = publish({ narration: ["An owl flew by."] });
    assert.deepEqual(ids({ q: "owl" }), [inTitle, inDescription, inNarration]);
  });

  void test("a title outranks narration that says the word over and over", () => {
    const inTitle = publish({
      title: "Owl",
      narration: ["It hunts at night."],
    });
    const repeated = publish({
      narration: ["The owl.", "The owl again.", "And the owl once more."],
    });
    assert.deepEqual(ids({ q: "owl" }), [inTitle, repeated]);
  });

  void test("a source's title or author is found, and outranks the narration", () => {
    const cited = publish({ sources: [{ title: "Lectures", by: "Feynman" }] });
    const said = publish({ narration: ["Feynman said so."] });
    assert.deepEqual(ids({ q: "feynman" }), [cited, said]);
  });

  void test("a category is found by its label", () => {
    const music = publish({ category: "music-and-art" });
    publish({ category: "math" });
    assert.deepEqual(ids({ q: "music" }), [music]);
  });

  void test("prefixes, plurals and accents match as the site's semantics say", () => {
    const cell = publish({ narration: ["Mitochondria supply the power."] });
    const eggs = publish({ title: "Scrambled eggs" });
    const proof = publish({ description: "The proof by Levent Alpöge." });
    assert.deepEqual(ids({ q: "mito" }), [cell]);
    assert.deepEqual(ids({ q: "egg" }), [eggs]);
    assert.deepEqual(ids({ q: "EGGS" }), [eggs]);
    assert.deepEqual(ids({ q: "alpoge" }), [proof]);
    assert.deepEqual(ids({ q: "ALPÖGE" }), [proof]);
    assert.deepEqual(ids({ q: "itochondria" }), [], "not inside a word");
    assert.deepEqual(ids({ q: "mito eggs" }), [], "every term must match");
  });

  void test("equal matches, and every listing without a query, go newest first", () => {
    const older = publish({ title: "Twin" });
    const newer = publish({ title: "Twin" });
    assert.deepEqual(ids({ q: "twin" }), [newer, older]);
    assert.deepEqual(ids(), [newer, older]);
    // Common words alone search for nothing, and list everything.
    assert.deepEqual(ids({ q: "how does the" }), [newer, older]);
  });
});

/** Queries a person might type, or an attacker might, at MATCH. */
const HOSTILE = [
  '"',
  '""',
  '"*',
  "*",
  "owl*",
  'owl"',
  '"owl',
  "(owl",
  "owl)",
  "()",
  "NEAR(owl pellet)",
  "NEAR(owl pellet, 2)",
  "owl AND",
  "AND",
  "OR OR OR",
  "NOT owl",
  "owl NOT",
  "owl -pellet",
  "+owl",
  "^owl",
  "title:owl",
  "{title}: owl",
  "{title narration}:owl",
  "- title : owl",
  "owl:",
  ":",
  "*owl",
  "o*w*l",
  "owl OR 1=1",
  "'; DROP TABLE Publication; --",
  '"); DELETE FROM PublicationSearch; --',
  "\\",
  "\u0000owl",
  "owl\u0000pellet",
  "🦉",
  "🦉 owl",
  "ﬁsh", // a ligature, folded to "fish"
  "ǅemal",
  "‮owl",
  "ówl",
  "𝔬𝔴𝔩",
  "ꯃꯤꯇꯩ", // letters newer than FTS5's tables know
  "%",
  "_",
  "?",
  "?1",
  ":name",
  "@x $y",
  "owl ".repeat(5000),
  "x".repeat(10000),
  Array.from({ length: 500 }, (_, i) => `t${i}`).join(" "),
];

void suite("hostile queries", () => {
  void test("are read as words, never as FTS5 syntax or SQL", () => {
    const owl = publish({ title: "How an owl makes a pellet" });
    publish({ title: "Something else" });
    const published = new Set(ids());
    for (const q of HOSTILE) {
      const found = page({ q });
      assert.ok(
        found.stories.every((s) => published.has(s.id)),
        JSON.stringify(q),
      );
    }
    // Whatever the syntax, the words are what is searched for.
    assert.deepEqual(ids({ q: "owl AND" }), [owl]);
    assert.deepEqual(ids({ q: "NEAR(owl pellet)" }), [], "near is a word");
    assert.deepEqual(ids({ q: "(owl" }), [owl]);
    assert.deepEqual(ids({ q: '"owl' }), [owl]);
    assert.deepEqual(ids({ q: "{title}: owl" }), [], "title is a word");
    assert.deepEqual(ids({ q: "*owl" }), [owl]);
    // Nothing was dropped or deleted.
    assert.equal(page().total, 2);
    assertInStep();
  });

  void test("survive a fuzz of FTS5's own characters", () => {
    publish({ title: "How an owl makes a pellet" });
    const pool = ['"', "*", "(", ")", ":", "^", "-", "+", "{", "}", " ", "o"];
    pool.push("w", "l", "AND", "OR", "NOT", "NEAR", "'", ";", ",", "\u0000");
    let seed = 7;
    const rand = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed % n;
    };
    for (let i = 0; i < 2000; i++) {
      const q = Array.from(
        { length: 1 + rand(12) },
        () => pool[rand(pool.length)],
      ).join("");
      assert.doesNotThrow(() => page({ q }), JSON.stringify(q));
    }
  });

  void test("prepareFtsQuery quotes every term as a prefix, and drops the rest", () => {
    assert.equal(prepareFtsQuery("owl"), '"owl"*');
    assert.equal(prepareFtsQuery('Owl "pellet"*'), '"owl"* "pellet"*');
    assert.equal(prepareFtsQuery("NEAR(a, b) OR c"), '"near"* "b"* "c"*');
    assert.equal(
      prepareFtsQuery("how does a sewing machine work"),
      '"sewing"* "machine"*',
    );
    for (const nothing of [undefined, "", "   ", "how the", '"*():^', "🦉"]) {
      assert.equal(
        prepareFtsQuery(nothing),
        undefined,
        JSON.stringify(nothing),
      );
    }
    const many = prepareFtsQuery("a1 b2 c3 d4 e5 f6 g7 h8 i9 j10")!;
    assert.equal(many.split(" ").length, 8, "at most eight terms");
    for (const q of HOSTILE) {
      const m = prepareFtsQuery(q);
      if (m !== undefined) {
        assert.match(
          m,
          /^"[\p{L}\p{N}]+"\*(?: "[\p{L}\p{N}]+"\*)*$/u,
          JSON.stringify(q),
        );
      }
    }
  });

  void test("prepareFtsContent keeps the words a query can find", () => {
    assert.equal(
      prepareFtsContent("How the 6502's memory-map works, à la Alpöge!"),
      "6502s memory map la alpoge",
    );
  });
});

void suite("pages", () => {
  void test("follow one another to the end, without repeating or skipping", () => {
    const all = Array.from({ length: 30 }, (_, i) =>
      publish({ title: `Story ${i}`, narration: ["A shared word: lantern."] }),
    ).reverse();
    assert.deepEqual(allPages({ limit: 7 }), all, "newest first");
    const searched = allPages({ q: "lantern", limit: 4 });
    assert.equal(new Set(searched).size, 30);
    assert.deepEqual(searched, allPages({ q: "lantern", limit: 24 }));
    const one = page({ limit: 7 });
    assert.equal(one.stories.length, 7);
    assert.equal(one.total, 30);
    assert.ok(one.next !== null && one.next.length <= 200);
  });

  void test("hold still while stories are published between them", () => {
    const before = Array.from({ length: 12 }, (_, i) =>
      publish({ title: `Story ${i}`, narration: ["A shared word: lantern."] }),
    );
    const added: string[] = [];
    const more = (title: string) => () => {
      // Newer than everything, and a better match than anything.
      added.push(publish({ title, narration: ["Lantern."] }));
    };
    const listed = ids({ limit: 24 });
    assert.deepEqual(allPages({ limit: 5 }, more("Lantern one")), listed);
    const searched = ids({ q: "lantern", limit: 24 });
    assert.deepEqual(
      allPages({ q: "lantern", limit: 5 }, more("Lantern two")),
      searched,
    );
    assert.equal(added.length, 4);
    // A search begun afresh finds them, first.
    const fresh = ids({ q: "lantern", limit: 24 });
    assert.equal(fresh.length, before.length + added.length);
    assert.deepEqual(new Set(fresh.slice(0, 4)), new Set(added));
    assert.deepEqual(ids({ limit: 4 }), [...added].reverse());
  });

  void test("hold still while long, better-matching stories are published between them", () => {
    // Stories that say the word in different places, as often as not,
    // at different lengths; those published between pages match better
    // than any and are far longer, which would move every bm25 score.
    for (let i = 0; i < 16; i++) {
      publish({
        title: i % 4 === 0 ? "Lantern" : `Story ${i}`,
        description: i % 3 === 0 ? "A lantern's light." : "Light.",
        narration: [
          ...Array.from({ length: 1 + (i % 5) }, () => "A lantern."),
          ...Array.from({ length: i }, () => "Other words fill the night."),
        ],
      });
    }
    const snapshot = ids({ q: "lantern", limit: 24 });
    let added = 0;
    const pages = allPages({ q: "lantern", limit: 3 }, () => {
      publish({
        title: "Lantern",
        narration: Array.from({ length: 200 }, () => "Lantern lantern."),
      });
      added++;
    });
    assert.deepEqual(pages, snapshot);
    assert.equal(added, 5);
  });

  void test("keep their counts while the gallery changes under them", () => {
    for (let i = 0; i < 6; i++) {
      publish({ category: i % 2 === 0 ? "math" : "science" });
    }
    const first = page({ limit: 2, category: "math" });
    publish({ category: "math" });
    const second = page({ limit: 2, category: "math", cursor: first.next! });
    assert.deepEqual(second.counts, first.counts);
    assert.equal(second.total, 3);
  });

  void test("a story withdrawn between pages is never shown after", () => {
    const made = Array.from({ length: 6 }, (_, i) =>
      def({ title: `Story ${i}` }),
    );
    for (const d of made) {
      const { galleryId } = PublicationOps.submit(access, d).standing;
      PublicationOps.decide(access, galleryId, "approve", null);
    }
    const first = page({ limit: 3 });
    const gone = made[0]!; // the oldest, on the next page
    PublicationOps.withdraw(access, {
      storyId: gone.storyId,
      studioId: STUDIO,
    });
    const second = page({ limit: 3, cursor: first.next! });
    assert.equal(second.stories.length, 2);
    assert.equal(second.next, null);
  });

  void test("a cursor from another search, or none at all, starts from the first page", () => {
    for (let i = 0; i < 5; i++) {
      publish({ title: `Lantern ${i}`, category: "math" });
    }
    const top = ids({ limit: 2 });
    const other = page({ q: "lantern", limit: 2 }).next!;
    assert.deepEqual(ids({ limit: 2, cursor: other }), top);
    assert.deepEqual(
      ids({ limit: 2, category: "math", cursor: page({ limit: 2 }).next! }),
      ids({ limit: 2, category: "math" }),
    );
    for (const bad of ["", "../../etc", "o1", "%%%", "x".repeat(500), "eyJ"]) {
      assert.deepEqual(ids({ limit: 2, cursor: bad }), top, bad);
    }
    // One made up in the right shape is only a place: it shows nothing
    // that isn't published.
    const forged = encodeCursor({
      search: searchKey([], undefined, "newest"),
      asOf: 1e9,
      score: null,
      at: 1e9,
      id: "zzz",
    });
    assert.ok(page({ cursor: forged }).stories.length <= 5);
  });

  void test("are at most the gallery's page, whatever is asked", () => {
    for (let i = 0; i < 30; i++) {
      publish();
    }
    assert.equal(page({ limit: 1000 }).stories.length, 24);
    assert.equal(page({ limit: 0 }).stories.length, 1);
    assert.equal(page({ limit: -5 }).stories.length, 1);
    assert.equal(page({ limit: Number.NaN }).stories.length, 24);
  });
});

void suite("category counts", () => {
  void test("count every category under the query, whatever category is chosen", () => {
    publish({ title: "Owl pellets", category: "science" });
    publish({ title: "Owl calls", category: "science" });
    publish({ title: "Drawing an owl", category: "music-and-art" });
    publish({ title: "Prime numbers", category: "math" });
    submit({ title: "An owl in review", category: "history" });
    const all = page({ q: "owl" });
    assert.deepEqual(all.counts, { science: 2, "music-and-art": 1 });
    assert.equal(all.total, 3);
    const art = page({ q: "owl", category: "music-and-art" });
    assert.deepEqual(art.counts, all.counts);
    assert.equal(art.total, 1);
    assert.equal(art.stories.length, 1);
    const none = page({ q: "owl", category: "history" });
    assert.equal(none.total, 0, "a story in review counts nowhere");
    assert.deepEqual(page().counts, {
      science: 2,
      "music-and-art": 1,
      math: 1,
    });
  });
});

void suite("review's list, a page at a time", () => {
  const queue = (
    state: Publication.State,
    ask: { cursor?: unknown; limit?: unknown } = {},
  ) => PublicationOps.submissions(access, state, ask);
  const every = (
    state: Publication.State,
    limit: number,
    between: () => void = () => undefined,
  ): string[] => {
    const out: string[] = [];
    let cursor: string | undefined;
    for (let n = 0; n < 1000; n++) {
      const p = queue(state, {
        limit,
        ...(cursor === undefined ? {} : { cursor }),
      });
      out.push(...p.submissions.map((s) => s.galleryId));
      if (p.next === null) {
        return out;
      }
      cursor = p.next;
      between();
    }
    throw new Error("the pages never ended");
  };

  void test("follows to the end, oldest first, holding still as submissions come and are decided", () => {
    // Named so that, submitted in one millisecond, they keep this order.
    const waiting = Array.from({ length: 11 }, (_, i) =>
      submit({ title: `Waiting ${i}` }, `w-${String(i).padStart(3, "0")}`),
    );
    const all = queue("in-review", { limit: 100 }).submissions.map(
      (s) => s.galleryId,
    );
    assert.deepEqual(new Set(all), new Set(waiting));
    assert.deepEqual(every("in-review", 3), all);
    const added: string[] = [];
    let page = 0;
    const pages = every("in-review", 3, () => {
      added.push(submit({ title: "Late" }, `z-${added.length}`));
      // One already shown is decided between pages.
      PublicationOps.decide(access, all[page++ * 3]!, "approve", null);
    });
    assert.deepEqual(pages.slice(0, all.length), all, "none skipped");
    assert.deepEqual(pages.slice(all.length), added, "the late, after");
    assert.equal(new Set(pages).size, pages.length, "none twice");
  });

  void test("a cursor of another state, or one it cannot read, starts from the first page", () => {
    for (let i = 0; i < 5; i++) {
      publish({ title: `Published ${i}` });
      submit({ title: `Waiting ${i}` });
    }
    const top = queue("in-review", { limit: 2 }).submissions;
    const published = queue("published", { limit: 2 }).next!;
    for (const cursor of [published, "", "junk", published.slice(0, -2), 7]) {
      assert.deepEqual(
        queue("in-review", { limit: 2, cursor }).submissions,
        top,
        String(cursor),
      );
    }
  });

  void test("a page is at most review's longest, whatever is asked", () => {
    for (let i = 0; i < 210; i++) {
      submit({ title: `Waiting ${i}` });
    }
    assert.equal(queue("in-review").submissions.length, 50);
    assert.equal(queue("in-review", { limit: 5000 }).submissions.length, 200);
    assert.equal(queue("in-review", { limit: 0 }).submissions.length, 1);
  });
});
