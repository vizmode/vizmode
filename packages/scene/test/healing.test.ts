/**
 * Healing (healing.ts): a cut heals after its clot in order, white cells,
 * then new tissue under the scab, then a scar. The scab is a cover, gone
 * once the skin beneath has closed; the scar's collagen ends parallel, it
 * grows no hair or sweat gland, and it never gets back the skin's strength.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  HEAL_STEPS,
  Healing,
  creptAt,
  drawHealing,
  fillAt,
  healingAnchors,
  healingBuild,
  macrophagesAt,
  neutrophilsAt,
  relaidAt,
  scabAt,
  strengthAt,
} from "../src/healing.ts";
import type { Element } from "../src/draw.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = HEAL_STEPS.length - 1;
const hb = (heal: number) => healingBuild({ heal });
const keys = (heal: number) => drawnKeys(drawHealing(hb(heal)));
const moments = Array.from({ length: 10 * LAST + 1 }, (_, i) => i / 10);

/** The first element keyed so, anywhere in a drawing. */
function find(els: readonly Element[], key: string): Element | undefined {
  for (const e of els) {
    if (e.key === key) {
      return e;
    }
    if (e.kind === "group") {
      const inner = find(e.children, key);
      if (inner !== undefined) {
        return inner;
      }
    }
  }
  return undefined;
}

void suite("healing", () => {
  void test("white cells come first, neutrophils before macrophages, then new tissue", () => {
    assert.equal(neutrophilsAt(0), 0);
    assert.ok(neutrophilsAt(1) > 0.9 && macrophagesAt(1) > 0.5);
    assert.ok(macrophagesAt(0.5) < neutrophilsAt(0.5));
    assert.equal(fillAt(1), 0);
    assert.ok(fillAt(2) > 0.5 && fillAt(3) === 1);
    assert.ok(keys(1).has("neutrophils") && !keys(1).has("granulation"));
    assert.ok(keys(2).has("granulation") && keys(2).has("fibroblasts"));
    assert.ok(keys(2).has("newVessels") && !keys(2).has("neutrophils"));
  });

  void test("the new skin creeps in under the scab, and the scab is gone once it has closed", () => {
    for (const t of moments) {
      if (!keys(t).has("scab")) {
        assert.equal(
          creptAt(t),
          1,
          `the scab off before the skin closed, at ${t}`,
        );
      }
      if (keys(t).has("newSkin") && t < 2.5) {
        assert.ok(scabAt(t) > 0.9, `new skin without its scab at ${t}`);
      }
    }
    assert.ok(keys(2).has("scab") && keys(2).has("newSkin"));
    for (const t of [3, 4, LAST]) {
      assert.ok(!keys(t).has("scab"), `${t}`);
      assert.ok(keys(t).has("newSkin"), `${t}`);
    }
  });

  void test("the clot's parts keep their names until new tissue takes their place", () => {
    for (const k of ["wound", "trappedCells", "fibrin"]) {
      assert.ok(keys(0).has(k), k);
    }
    assert.ok(!keys(3).has("trappedCells") && !keys(3).has("fibrin"));
  });

  void test("the scar's collagen ends parallel, and it grows no hair or sweat gland", () => {
    assert.equal(relaidAt(2), 0);
    assert.equal(relaidAt(LAST), 1);
    const collagen = find(drawHealing(hb(LAST)), "collagen");
    assert.ok(collagen?.kind === "group");
    for (const s of collagen.children) {
      assert.ok(s.kind === "path");
      assert.ok(typeof s.d !== "string");
      for (const line of s.d) {
        const ys = line.pts.filter((_, i) => i % 2 === 1);
        assert.ok(
          Math.max(...ys) - Math.min(...ys) < 1e-6,
          "a stroke not level",
        );
      }
    }
    assert.ok(keys(LAST).has("scar") && !keys(2).has("scar"));
    const a = healingAnchors(hb(LAST));
    const wound = a.wound!;
    for (const k of ["hairFollicle", "sweatGland"]) {
      assert.ok(Math.abs(a[k]![0] - wound[0]) > 1, `${k} in the scar`);
    }
  });

  void test("the scar only grows stronger, and never past four fifths of the skin", () => {
    let last = -1;
    for (const t of moments) {
      const s = strengthAt(t);
      assert.ok(s >= last - 1e-12 && s <= 0.8 + 1e-12, `${t}: ${s}`);
      last = s;
    }
    assert.ok(Math.abs(strengthAt(3) - 0.2) < 1e-9);
    assert.ok(Math.abs(strengthAt(LAST) - 0.8) < 1e-9);
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = Healing.bounds!({} as never, {} as never) as readonly number[];
    for (const t of moments) {
      for (const [k, p] of Object.entries(healingAnchors(hb(t)))) {
        assert.ok(
          p[0] > box[0]! && p[0] < box[2]! && p[1] > box[1]! && p[1] < box[3]!,
          `${k} at ${t}: ${p.join(" ")}`,
        );
      }
    }
    assert.throws(() => hb(LAST + 0.5), /"heal" counts the steps/);
    assert.throws(() => hb(-1), /from 0 to 5/);
  });
});
