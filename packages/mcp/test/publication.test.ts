/**
 * The rules of sharing and the gallery that hold without a Worker:
 * where a submission stands after each step, what review must say,
 * how share ids are made, and how the maintainer's token is checked.
 * sharing.test.ts drives the same end to end.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import * as Publication from "../src/publication/publication.ts";
import { MIN_TOKEN, authorized } from "../src/review/review-token.ts";
import { isPublicId, newShareId } from "../src/share/share.ts";

const ENTRY: Publication.Entry = {
  title: "A story",
  description: "What it explains.",
  audience: "general",
  beats: 2,
  durationSeconds: 30,
  sources: [],
  narration: ["One.", "Two."],
};

const DEF: Publication.Def = {
  storyId: "20261206-000000-aabbccdd",
  studioId: "a".repeat(32),
  category: "math",
  revision: "r1",
  entry: ENTRY,
  forkedFrom: null,
  license: { id: "by", version: "4.0", credit: "Ada" },
  pictures: false,
  origin: null,
};

/** Places in the order of publishing, for decisions that ask for one. */
let places = 0;
const seq = () => ++places;

function submitted(
  had: Publication.Val | undefined,
  def: Partial<Publication.Def> = {},
  waiting?: Publication.Change,
) {
  return Publication.submitted(had, waiting, { ...DEF, ...def }, "g-new", 1000);
}

/** DEF, published and in the gallery at place 7. */
function publishedVal(over: Partial<Publication.Val> = {}): Publication.Val {
  return {
    ...submitted(undefined).val,
    galleryId: "g1",
    state: "published",
    prepared: true,
    publishedAt: 500,
    publishedSeq: 7,
    ...over,
  };
}

/** The change a step must have left waiting. */
function needed(change: Publication.Change | null): Publication.Change {
  assert.ok(change !== null, "a change waits");
  return change;
}

const ELEMENTS = { title: "Elements", by: "Euclid" };
const FORGED = {
  title: "Elements",
  by: "Euclid",
  url: "https://example.com/x",
};

void suite("a submission's standing", () => {
  void test("a first submission waits in review, under a new gallery id", () => {
    const { val, change, superseded } = submitted(undefined);
    assert.equal(val.state, "in-review");
    assert.equal(val.galleryId, "g-new");
    assert.equal(val.submittedAt, 1000);
    assert.equal(val.publishedAt, null);
    assert.equal(val.content, "r1", "its revision is its content's digest");
    assert.equal(change, null);
    assert.deepEqual(superseded, []);
  });

  void test("the same to the public again changes only the category, wherever it stands", () => {
    for (const state of ["in-review", "held", "published"] as const) {
      const had: Publication.Val = {
        ...submitted(undefined).val,
        galleryId: "g1",
        state,
        prepared: true,
        publishedAt: state === "published" ? 500 : null,
        reason: state === "held" ? "Checking." : null,
      };
      const { val, change, superseded } = submitted(had, {
        category: "history",
      });
      assert.equal(val.state, state, state);
      assert.equal(val.category, "history");
      assert.equal(val.galleryId, "g1");
      assert.equal(val.publishedAt, had.publishedAt);
      assert.equal(change, null, "nothing waits for review");
      assert.deepEqual(superseded, []);
    }
  });

  void test("a published story submitted again with anything the public sees changed waits as a change; the gallery keeps what review approved", () => {
    const published = publishedVal();
    for (const [what, def] of [
      ["content", { revision: "r2" }],
      ["sources", { entry: { ...ENTRY, sources: [FORGED] } }],
      ["title", { entry: { ...ENTRY, title: "Another" } }],
      ["original", { forkedFrom: "g0" }],
    ] as const) {
      const { val, change, superseded } = submitted(published, def);
      assert.deepEqual(val, published, `${what}: the gallery's is unchanged`);
      assert.equal(change?.state, "in-review", what);
      assert.equal(change?.submittedAt, 1000, what);
      assert.deepEqual(
        Publication.changedOf(published, needed(change)),
        [what],
        what,
      );
      assert.deepEqual(superseded, [], `${what}: the approved snapshot stays`);
    }
  });

  void test("new content takes the credit just chosen, through review; unchanged content keeps the one granted", () => {
    const published = publishedVal();
    const renamed = { id: "by", version: "4.0", credit: "Mallory" } as const;
    const same = submitted(published, { license: renamed });
    assert.equal(same.change, null);
    assert.deepEqual(same.val.license, DEF.license);
    const changed = submitted(published, { revision: "r2", license: renamed });
    assert.deepEqual(changed.val.license, DEF.license, "the gallery's");
    assert.deepEqual(changed.change?.license, renamed);
    assert.deepEqual(Publication.changedOf(published, needed(changed.change)), [
      "content",
      "credit",
    ]);
  });

  void test("a change submitted again unchanged keeps its place and state; changed again, it waits anew and frees its snapshot", () => {
    const published = publishedVal();
    const first = submitted(published, { revision: "r2" }).change!;
    const held: Publication.Change = {
      ...first,
      prepared: true,
      state: "held",
      reason: "Checking a fact.",
    };
    const again = Publication.submitted(
      published,
      held,
      { ...DEF, revision: "r2", category: "history" },
      "g-new",
      5000,
    );
    assert.deepEqual(again.change, held);
    assert.equal(again.val.category, "history", "the shelf changes at once");
    const anew = Publication.submitted(
      published,
      held,
      { ...DEF, revision: "r3" },
      "g-new",
      6000,
    );
    assert.equal(anew.change?.state, "in-review");
    assert.equal(anew.change?.submittedAt, 6000);
    assert.equal(anew.change?.reason, null);
    assert.deepEqual(anew.superseded, ["r2"]);
  });

  void test("submitted again as the gallery shows it, the change waiting is withdrawn", () => {
    const published = publishedVal();
    const waiting = submitted(published, { revision: "r2" }).change!;
    const back = submitted(published, {}, waiting);
    assert.equal(back.change, null);
    assert.deepEqual(back.superseded, ["r2"]);
  });

  void test("a declined change is asked about again, even unchanged", () => {
    const published = publishedVal();
    const declined: Publication.Change = {
      ...submitted(published, { revision: "r2" }).change!,
      state: "declined",
      reason: "Off topic.",
    };
    const again = submitted(published, { revision: "r2" }, declined);
    assert.equal(again.change?.state, "in-review");
    assert.equal(again.change?.reason, null);
    assert.deepEqual(again.superseded, [], "the same snapshot, kept");
  });

  void test("a change of license or original only shares its content's snapshot, which is never freed while either shows it", () => {
    const published = publishedVal({ license: null, licensedAt: null });
    const step = submitted(published);
    assert.equal(step.change?.revision, published.revision);
    const approved = Publication.judged(
      published,
      needed(step.change),
      "change",
      "approve",
      null,
      2000,
      seq,
    );
    assert.deepEqual(approved.superseded, []);
    assert.deepEqual(approved.val.license, DEF.license);
  });

  void test("not yet published, a change of anything the public sees is a new submission", () => {
    const waiting = submitted(undefined).val;
    const { val, superseded } = submitted(
      { ...waiting, state: "held", reason: "Checking." },
      { entry: { ...ENTRY, sources: [ELEMENTS] } },
    );
    assert.equal(val.state, "in-review");
    assert.equal(val.reason, null);
    assert.deepEqual(val.entry.sources, [ELEMENTS]);
    assert.deepEqual(superseded, []);
    const moved = submitted(waiting, { revision: "r2" });
    assert.deepEqual(moved.superseded, ["r1"]);
  });

  void test("after a decline, submitting asks again, even unchanged", () => {
    const declined: Publication.Val = {
      ...submitted(undefined).val,
      state: "declined",
      reason: "Off topic.",
    };
    const { val } = submitted(declined);
    assert.equal(val.state, "in-review");
    assert.equal(val.reason, null);
  });

  void test("a row from before digests is the same as nothing, so anything submitted again waits", () => {
    const old = publishedVal({ content: null });
    assert.equal(Publication.publicKey(old), null);
    assert.equal(submitted(old).change?.state, "in-review");
  });

  void test("another studio's submission of the story is refused", () => {
    assert.throws(
      () => submitted(submitted(undefined).val, { studioId: "b".repeat(32) }),
      /another person's/,
    );
  });

  void test("review approves; it holds and declines only with a reason for the author", () => {
    const waiting = submitted(undefined).val;
    const approved = Publication.decided(waiting, "approve", null, 2000, seq);
    assert.equal(approved.state, "published");
    assert.equal(approved.publishedAt, 2000);
    for (const decision of ["hold", "decline"] as const) {
      assert.throws(
        () => Publication.decided(waiting, decision, null, 2000, seq),
        /say why/,
      );
      assert.throws(
        () => Publication.decided(waiting, decision, "   ", 2000, seq),
        /say why/,
      );
      assert.throws(
        () =>
          Publication.decided(
            waiting,
            decision,
            "x".repeat(Publication.REASON_LIMIT + 1),
            2000,
            seq,
          ),
        /at most 500 characters/,
      );
      const out = Publication.decided(approved, decision, " Why. ", 3000, seq);
      assert.equal(out.state, decision === "hold" ? "held" : "declined");
      assert.equal(out.reason, "Why.");
      assert.equal(out.publishedAt, null, "out of the gallery");
      assert.equal(out.publishedSeq, null, "out of the order of publishing");
    }
  });

  void test("a decision is on the change while one waits, held included, else on the story", () => {
    const published = publishedVal();
    const waiting = submitted(published, { revision: "r2" }).change!;
    assert.equal(Publication.targetOf(undefined, undefined), "story");
    assert.equal(Publication.targetOf(waiting, undefined), "change");
    assert.equal(
      Publication.targetOf({ ...waiting, state: "held" }, undefined),
      "change",
    );
    assert.equal(
      Publication.targetOf({ ...waiting, state: "declined" }, undefined),
      "story",
    );
    assert.equal(Publication.targetOf(waiting, "story"), "story");
    assert.throws(
      () =>
        Publication.judged(
          published,
          undefined,
          "change",
          "approve",
          null,
          1,
          seq,
        ),
      /no change/,
    );
  });

  void test("an approved change takes the gallery's place, keeping its place in it, and frees the version it replaces", () => {
    const published = publishedVal();
    const waiting = {
      ...submitted(published, {
        revision: "r2",
        entry: { ...ENTRY, sources: [ELEMENTS] },
      }).change!,
      prepared: true,
    };
    const { val, change, superseded } = Publication.judged(
      published,
      waiting,
      "change",
      "approve",
      null,
      2000,
      seq,
    );
    assert.equal(change, null);
    assert.equal(val.state, "published");
    assert.equal(val.revision, "r2");
    assert.equal(val.content, "r2");
    assert.deepEqual(val.entry.sources, [ELEMENTS]);
    assert.equal(val.publishedSeq, 7, "its place in the gallery");
    assert.equal(val.publishedAt, 500);
    assert.equal(val.decidedAt, 2000);
    assert.deepEqual(superseded, ["r1"]);
  });

  void test("a held or declined change leaves the gallery's as it was, with a reason for the author", () => {
    const published = publishedVal();
    const waiting = {
      ...submitted(published, { revision: "r2" }).change!,
      prepared: true,
    };
    for (const decision of ["hold", "decline"] as const) {
      assert.throws(
        () =>
          Publication.judged(
            published,
            waiting,
            "change",
            decision,
            " ",
            2,
            seq,
          ),
        /say why/,
      );
      const { val, change, superseded } = Publication.judged(
        published,
        waiting,
        "change",
        decision,
        " A link goes nowhere. ",
        2000,
        seq,
      );
      assert.deepEqual(val, published);
      assert.equal(change?.state, decision === "hold" ? "held" : "declined");
      assert.equal(change?.reason, "A link goes nowhere.");
      assert.deepEqual(superseded, [], "kept for the author to try again");
    }
  });

  void test("a story taken out of the gallery takes the change waiting on it", () => {
    const published = publishedVal();
    const waiting = submitted(published, { revision: "r2" }).change!;
    const { val, change, superseded } = Publication.judged(
      published,
      waiting,
      "story",
      "hold",
      "Checking a fact.",
      2000,
      seq,
    );
    assert.equal(val.state, "held");
    assert.equal(change, null);
    assert.deepEqual(superseded, ["r2"]);
  });

  void test("approval places a story in the order of publishing; approving again keeps its place", () => {
    let given = 41;
    const next = () => ++given;
    const approved = Publication.decided(
      submitted(undefined).val,
      "approve",
      null,
      2000,
      next,
    );
    assert.equal(approved.publishedSeq, 42);
    const again = Publication.decided(approved, "approve", null, 9000, next);
    assert.equal(again.publishedSeq, 42);
    assert.equal(again.publishedAt, 2000);
    assert.equal(given, 42, "no place was used up");
  });
});

void suite("preparing a submission for review", () => {
  void test("a submission waits in review unprepared until its story keeps its snapshot, and only then may review decide", () => {
    const { val } = submitted(undefined);
    assert.equal(val.state, "in-review");
    assert.equal(val.prepared, false);
    for (const [decision, reason] of [
      ["approve", null],
      ["hold", "Why."],
      ["decline", "Why."],
    ] as const) {
      assert.throws(
        () =>
          Publication.judged(val, undefined, "story", decision, reason, 2, seq),
        /still being prepared/,
      );
    }
    // Another revision's snapshot changes nothing, and nothing wants it.
    const other = Publication.prepared(val, undefined, "r0")!;
    assert.deepEqual(
      [other.ready, other.wanted, other.val.prepared],
      [false, false, false],
    );
    const kept = Publication.prepared(val, undefined, "r1")!;
    assert.deepEqual(
      [kept.ready, kept.wanted, kept.val.prepared],
      [true, true, true],
    );
    assert.equal(kept.val.state, "in-review");
    // Told twice, it is prepared once.
    const twice = Publication.prepared(kept.val, undefined, "r1")!;
    assert.deepEqual([twice.ready, twice.wanted], [false, true]);
    const approved = Publication.judged(
      kept.val,
      undefined,
      "story",
      "approve",
      null,
      2,
      seq,
    );
    assert.equal(approved.val.state, "published");
    assert.equal(Publication.prepared(undefined, undefined, "r1"), undefined);
  });

  void test("submitted again unchanged while it is prepared, it keeps its place; only new content is prepared anew", () => {
    const first = submitted(undefined).val;
    const again = submitted(first, { category: "history" });
    assert.equal(again.val.state, "in-review");
    assert.equal(again.val.prepared, false);
    assert.equal(again.val.submittedAt, first.submittedAt, "its place kept");
    assert.deepEqual(again.superseded, []);
    // Its content kept, a new license makes a new submission whose
    // snapshot is kept already, since it shows the same.
    const kept = { ...first, prepared: true };
    const relicensed = submitted(kept, {
      license: { id: "by-sa", version: "4.0", credit: "Ada" },
    });
    assert.equal(relicensed.val.prepared, true);
    assert.deepEqual(relicensed.superseded, []);
    const changed = submitted(kept, { revision: "r2" });
    assert.equal(changed.val.prepared, false);
    assert.deepEqual(changed.superseded, ["r1"]);
  });

  void test("given up, it is held with the reason for its author, and submitted again it waits to be prepared anew", () => {
    const val = submitted(undefined).val;
    assert.equal(
      Publication.unprepared(val, undefined, "r0", "Why."),
      undefined,
    );
    const held = Publication.unprepared(
      val,
      undefined,
      "r1",
      "The story changed.",
    )!;
    assert.equal(held.val.state, "held");
    assert.equal(held.val.reason, "The story changed.");
    assert.equal(held.val.prepared, false);
    assert.equal(Publication.failed(held.val), true);
    assert.throws(
      () =>
        Publication.judged(
          held.val,
          undefined,
          "story",
          "approve",
          null,
          2,
          seq,
        ),
      /could not be prepared/,
    );
    // A snapshot kept after it was given up changes nothing.
    const late = Publication.prepared(held.val, undefined, "r1")!;
    assert.equal(late.ready, false);
    assert.equal(late.val.state, "held");
    // Given up once only.
    assert.equal(
      Publication.unprepared(held.val, undefined, "r1", "Again."),
      undefined,
    );
    const again = submitted(held.val);
    assert.equal(again.val.state, "in-review");
    assert.equal(again.val.prepared, false);
    assert.equal(again.val.reason, null);
    assert.equal(again.val.galleryId, val.galleryId);
    // Held by review, its snapshot kept, it stays held submitted again unchanged.
    const reviewed: Publication.Val = {
      ...val,
      prepared: true,
      state: "held",
      reason: "A person looks first.",
    };
    assert.equal(Publication.failed(reviewed), false);
    assert.equal(submitted(reviewed).val.state, "held");
  });

  void test("a change to a published story is prepared, or given up, while the gallery keeps the version review approved", () => {
    const published = publishedVal();
    const change = needed(submitted(published, { revision: "r2" }).change);
    assert.equal(change.prepared, false);
    assert.throws(
      () =>
        Publication.judged(
          published,
          change,
          "change",
          "approve",
          null,
          2,
          seq,
        ),
      /still being prepared/,
    );
    const kept = Publication.prepared(published, change, "r2")!;
    assert.equal(kept.ready, true);
    assert.equal(kept.val, published);
    assert.equal(kept.change?.prepared, true);
    // The approved version's snapshot is wanted too, and kept already.
    const approvedOne = Publication.prepared(published, change, "r1")!;
    assert.deepEqual([approvedOne.ready, approvedOne.wanted], [false, true]);
    // The same content under a new title shares the approved snapshot.
    const renamed = submitted(published, {
      entry: { ...ENTRY, title: "A story, renamed" },
    });
    assert.equal(needed(renamed.change).revision, "r1");
    assert.equal(needed(renamed.change).prepared, true);

    const held = Publication.unprepared(published, change, "r2", "Why.")!;
    assert.equal(held.val, published, "the gallery keeps what it shows");
    assert.equal(needed(held.change).state, "held");
    assert.equal(needed(held.change).reason, "Why.");
    const again = submitted(published, { revision: "r2" }, held.change!);
    assert.equal(needed(again.change).state, "in-review");
    assert.equal(needed(again.change).prepared, false);
  });
});

void suite("what the public sees of a story", () => {
  const form = {
    format: 1,
    title: "A story",
    category: "math",
    sources: { euclid: ELEMENTS },
    beats: [],
    libraries: [],
  } as const;
  const content = { title: "A story", beats: [], libraries: [] };

  void test("its content's digest leaves out the category, and what a form carries only as it is served", async () => {
    const digest = await Publication.contentDigest(form, content);
    assert.match(digest, /^[0-9a-f]{32}$/);
    assert.equal(
      await Publication.contentDigest(
        {
          ...form,
          category: "history",
          license: { id: "by", version: "4.0", credit: "Ada" },
          assets: {},
        },
        content,
      ),
      digest,
    );
    assert.notEqual(
      await Publication.contentDigest(
        { ...form, sources: { euclid: FORGED } },
        content,
      ),
      digest,
      "a source's new link is new content",
    );
    assert.notEqual(
      await Publication.contentDigest(form, { ...content, title: "Another" }),
      digest,
    );
  });

  void test("is the same however its keys are ordered, as JSON read back orders them", async () => {
    const shuffled = JSON.parse(
      JSON.stringify({
        libraries: [],
        beats: [],
        sources: { euclid: { by: "Euclid", title: "Elements" } },
        title: "A story",
        format: 1,
      }),
    ) as typeof form;
    assert.equal(
      await Publication.contentDigest(shuffled, content),
      await Publication.contentDigest(form, content),
    );
    const val = publishedVal();
    const reordered = {
      ...val,
      entry: JSON.parse(
        JSON.stringify({
          narration: ENTRY.narration,
          sources: [],
          title: ENTRY.title,
          description: ENTRY.description,
          audience: ENTRY.audience,
          beats: ENTRY.beats,
          durationSeconds: ENTRY.durationSeconds,
        }),
      ) as Publication.Entry,
    };
    assert.ok(Publication.samePublic(val, reordered));
  });
});

void suite("share ids", () => {
  void test("are 128 random bits, URL-safe, and never repeat", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 5000; i++) {
      const id = newShareId();
      assert.match(id, /^[A-Za-z0-9_-]{22}$/);
      assert.ok(isPublicId(id));
      seen.add(id);
    }
    assert.equal(seen.size, 5000);
  });

  void test("are checked for shape before any lookup", () => {
    for (const bad of ["", "../x", "a/b", "a b", "x".repeat(65), "é"]) {
      assert.equal(isPublicId(bad), false, bad);
    }
  });
});

void suite("the maintainer's token", () => {
  const SECRET = "s".repeat(MIN_TOKEN);

  void test("is accepted only whole, as a bearer token", async () => {
    assert.equal(await authorized(SECRET, `Bearer ${SECRET}`), true);
    for (const header of [
      null,
      "",
      SECRET,
      `Bearer ${SECRET}x`,
      `Bearer ${SECRET.slice(1)}`,
      `bearer ${SECRET}`,
      `Bearer  ${SECRET}`,
      `Basic ${SECRET}`,
    ]) {
      assert.equal(await authorized(SECRET, header), false, String(header));
    }
  });

  void test("opens nothing while the secret is unset or too short to be one", async () => {
    assert.equal(await authorized(undefined, "Bearer anything"), false);
    assert.equal(await authorized("", "Bearer "), false);
    const short = "s".repeat(MIN_TOKEN - 1);
    assert.equal(await authorized(short, `Bearer ${short}`), false);
  });
});
