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
) {
  return Publication.submitted(had, { ...DEF, ...def }, "g-new", 1000);
}

void suite("a submission's standing", () => {
  void test("a first submission waits in review, under a new gallery id", () => {
    const { val, superseded } = submitted(undefined);
    assert.equal(val.state, "in-review");
    assert.equal(val.galleryId, "g-new");
    assert.equal(val.submittedAt, 1000);
    assert.equal(val.publishedAt, null);
    assert.equal(superseded, null);
  });

  void test("the same revision again changes only the category, wherever it stands", () => {
    for (const state of ["in-review", "held", "published"] as const) {
      const had: Publication.Val = {
        ...submitted(undefined).val,
        galleryId: "g1",
        state,
        publishedAt: state === "published" ? 500 : null,
        reason: state === "held" ? "Checking." : null,
      };
      const { val, superseded } = submitted(had, { category: "history" });
      assert.equal(val.state, state, state);
      assert.equal(val.category, "history");
      assert.equal(val.galleryId, "g1");
      assert.equal(val.publishedAt, had.publishedAt);
      assert.equal(superseded, null);
    }
  });

  void test("a new revision goes back to review, keeping its gallery id, and frees the old snapshot", () => {
    const published: Publication.Val = {
      ...submitted(undefined).val,
      galleryId: "g1",
      state: "published",
      publishedAt: 500,
    };
    const { val, superseded } = submitted(published, { revision: "r2" });
    assert.equal(val.state, "in-review");
    assert.equal(val.galleryId, "g1");
    assert.equal(val.revision, "r2");
    assert.equal(val.publishedAt, null, "out of the gallery until approved");
    assert.equal(superseded, "r1");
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
    // A new revision leaves the gallery, and its next approval is newest.
    const resent = submitted(approved, { revision: "r2" }).val;
    assert.equal(resent.publishedSeq, null);
    assert.equal(
      Publication.decided(resent, "approve", null, 9000, next).publishedSeq,
      43,
    );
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
