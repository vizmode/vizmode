/**
 * Reading a change set (change-set.ts): its operations, the order they
 * leave the story in, slugs, and the next bN. No beat is checked here;
 * the session's tests (host-local's story-edits) check them.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Ops, Slot } from "../src/change-set.ts";
import {
  describeSet,
  nextBeatId,
  placeOps,
  readOps,
  slugProblem,
} from "../src/change-set.ts";

const BEATS = ["chip", "fetch", "load", "adc", "store"];

function ops(input: Record<string, unknown>): Ops {
  const r = readOps(input);
  assert.ok(!("errors" in r), JSON.stringify(r));
  return r;
}

function order(input: Record<string, unknown>): string[] {
  let n = 0;
  const placed = placeOps(ops(input), BEATS, () => `new${++n}`);
  assert.ok(!("errors" in placed), JSON.stringify(placed));
  return placed.slots.map((s: Slot) =>
    s.kind === "replaced" ? `${s.id}*` : s.id,
  );
}

function refused(input: Record<string, unknown>): string {
  const r = readOps(input);
  if ("errors" in r) {
    return r.errors.join("\n");
  }
  const placed = placeOps(r, BEATS, (k) => `new${k}`);
  assert.ok("errors" in placed, "expected a refusal");
  return placed.errors.join("\n");
}

void suite("reading a change set", () => {
  void test("one operation alone, or several in a list", () => {
    assert.deepEqual(ops({ script: [] }).ops, [
      { kind: "append", beat: { script: [] } },
    ]);
    assert.deepEqual(ops({ id: "x", before: "chip", script: [] }).ops, [
      { kind: "insert", before: "chip", beat: { script: [] }, id: "x" },
    ]);
    assert.deepEqual(ops({ remove: "adc" }).ops, [
      { kind: "remove", target: "adc" },
    ]);
    assert.deepEqual(ops({ move: "adc", before: "chip" }).ops, [
      { kind: "move", target: "adc", before: "chip" },
    ]);
    assert.deepEqual(ops({ story: { title: "T" } }).ops, [
      { kind: "story", story: { title: "T" } },
    ]);
    assert.deepEqual(ops({ undo: true }).ops, [{ kind: "undo" }]);
    const listed = ops({
      beats: [{ remove: "adc" }, { replace: "load", edits: [] }],
    });
    assert.equal(listed.listed, true);
    assert.equal(listed.ops.length, 2);
  });

  void test("shapes that are no operation say what one is", () => {
    assert.match(refused({ beats: [] }), /^beats: a list of operations/);
    assert.match(
      refused({ beats: [{ remove: "a" }], story: {} }),
      /^story: a call with "beats" carries its operations in the list/,
    );
    assert.match(
      refused({ remove: "adc", script: [] }),
      /^script: "remove" takes "remove" alone/,
    );
    assert.match(
      refused({ replace: "adc", before: "chip", script: [] }),
      /^before: a replacement takes the place of the beat it replaces/,
    );
    assert.match(
      refused({ replace: "adc", id: "x", script: [] }),
      /^id: a replacement keeps the id/,
    );
    assert.match(
      refused({ undo: true, remove: "a" }),
      /^undo: \{"undo": true\}, alone/,
    );
    assert.match(
      refused({ beats: [{ undo: true }] }),
      /^beats\[0\]: \{"undo": true\} goes alone/,
    );
  });
});

void suite("the order a change set leaves", () => {
  void test("positions are slots in the story as it stood before the call", () => {
    assert.deepEqual(order({ before: "chip", script: [] }), ["new1", ...BEATS]);
    assert.deepEqual(order({ move: "store", before: "fetch" }), [
      "chip",
      "store",
      "fetch",
      "load",
      "adc",
    ]);
    // Inserted before a beat the call removes: in its place.
    assert.deepEqual(
      order({ beats: [{ remove: "load" }, { before: "load", script: [] }] }),
      ["chip", "fetch", "new1", "adc", "store"],
    );
    // Several before one id keep the list's order; appends go last.
    assert.deepEqual(
      order({
        beats: [
          { before: "fetch", script: [] },
          { script: [] },
          { before: "fetch", script: [] },
          { replace: "adc", edits: [] },
        ],
      }),
      ["chip", "new1", "new2", "fetch", "load", "adc*", "store", "new3"],
    );
    // Without "before", to the end, after any appends sent before it.
    assert.deepEqual(order({ move: "chip" }), [
      "fetch",
      "load",
      "adc",
      "store",
      "chip",
    ]);
    assert.deepEqual(order({ beats: [{ script: [] }, { move: "fetch" }] }), [
      "chip",
      "load",
      "adc",
      "store",
      "new1",
      "fetch",
    ]);
    // A move before a beat that moves too: each to the other's slot.
    assert.deepEqual(
      order({
        beats: [
          { move: "store", before: "chip" },
          { move: "chip", before: "load" },
        ],
      }),
      ["store", "fetch", "chip", "load", "adc"],
    );
  });

  void test("one operation per beat, ids the story has, and moves that move", () => {
    assert.match(
      refused({ beats: [{ remove: "adc" }, { move: "adc", before: "chip" }] }),
      /^beats\[0\] \("remove": "adc"\) and beats\[1\] \("move": "adc", "before": "chip"\) both change adc/,
    );
    assert.match(
      refused({ remove: "nope" }),
      /there is no beat "nope"; the beats are chip, fetch, load, adc, store/,
    );
    assert.match(
      refused({ before: "nope", script: [] }),
      /there is no beat "nope"/,
    );
    assert.match(
      refused({ move: "adc", before: "adc" }),
      /cannot go before itself/,
    );
    assert.match(
      refused({ move: "load", before: "adc" }),
      /load is just before adc already/,
    );
    assert.match(refused({ move: "store" }), /store is the last beat already/);
  });
});

void suite("slugs and the next bN", () => {
  void test("a slug is a short lowercase name, unique, never a draft's handle", () => {
    const taken = new Set(BEATS);
    assert.equal(slugProblem("memory-map", taken, undefined), undefined);
    assert.match(
      slugProblem("Memory Map", taken, undefined)!,
      /such as "memory-map"/,
    );
    assert.match(slugProblem("9lives", taken, undefined)!, /such as "lives"/);
    assert.match(
      slugProblem("!!", taken, "The fetch cycle begins.")!,
      /such as "the-fetch-cycle"/,
    );
    assert.match(
      slugProblem("x".repeat(33), taken, undefined)!,
      /at most 32 characters/,
    );
    assert.match(slugProblem("d3f9a2b", taken, undefined)!, /a draft's handle/);
    assert.match(
      slugProblem("fetch", taken, undefined)!,
      /already has a beat "fetch".*such as "fetch-2"/,
    );
  });

  void test("the next bN is one past the highest bN the story has", () => {
    assert.equal(nextBeatId(new Set()), "b1");
    assert.equal(nextBeatId(new Set(["b1", "b2", "b7"])), "b8");
    assert.equal(nextBeatId(new Set(["intro", "b2"])), "b3");
    assert.equal(nextBeatId(new Set(["intro"])), "b1");
  });

  void test("a set says what it did in words", () => {
    assert.equal(
      describeSet(
        ops({
          beats: [
            { id: "intro", before: "chip", script: [] },
            { replace: "chip", edits: [] },
            { remove: "adc" },
            { move: "store", before: "fetch" },
          ],
        }),
      ),
      "inserted intro before chip; replaced chip; removed adc; moved store before fetch",
    );
  });
});
