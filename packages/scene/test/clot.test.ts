/**
 * Clot (clot.ts): the bleeding stops at the threads and not before, goes
 * on where none are made, and a clot in a vessel not cut stops the blood.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  CLOT_STEPS,
  Clot,
  FLOOR,
  GAP,
  clotAnchors,
  clotBuild,
  drawClot,
  flowAt,
  leaking,
  openAt,
  plug,
  threads,
} from "../src/clot.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = CLOT_STEPS.length - 1;
const keys = (props: Record<string, unknown>): ReadonlySet<string> =>
  drawnKeys(drawClot(clotBuild(props)));
const at = (clot: number, props: Record<string, unknown> = {}) =>
  clotBuild({ clot, ...props });

void suite("clot", () => {
  void test("opens, plugs, nets, heals and clears, each by its own count", () => {
    assert.ok(!keys({}).has("wound"));
    assert.equal(openAt(at(1)), 1);
    assert.ok(keys({ clot: 1 }).has("leak"));
    assert.ok(!keys({ clot: 1 }).has("fibrin"));
    assert.ok(keys({ clot: 2 }).has("plug"));
    assert.ok(!keys({ clot: 2 }).has("fibrin"), "the plug comes first");
    for (const k of ["plug", "fibrin", "trappedCells", "wound"]) {
      assert.ok(keys({ clot: 3 }).has(k), k);
    }
    assert.ok(!keys({ clot: 4 }).has("wound"), "healed under it");
    assert.ok(keys({ clot: 4 }).has("fibrin"));
    for (const k of ["plug", "fibrin", "trappedCells", "wound", "leak"]) {
      assert.ok(!keys({ clot: LAST }).has(k), k);
    }
  });

  void test("leaks through the cut until the threads hold, and on without them", () => {
    assert.ok(leaking(at(1)).length > 0);
    assert.ok(leaking(at(2)).length > 0);
    assert.equal(leaking(at(3)).length, 0);
    for (const clot of [1, 2, 3, 4, LAST]) {
      const b = at(clot, { hemophilia: true });
      assert.ok(leaking(b).length > 0, `${clot}`);
      assert.equal(threads(b).length, 0);
    }
    // Its plug forms as it does in anyone.
    assert.deepEqual(plug(at(1.7, { hemophilia: true })), plug(at(1.7)));
    assert.ok(
      plug(at(3, { hemophilia: true })).length < plug(at(3)).length,
      "and gives way",
    );
  });

  void test("its platelets are round on their way and spiky once they hold", () => {
    const [early, late] = [plug(at(1)), plug(at(2))];
    assert.ok(early.some((p) => p.spiky === 0));
    assert.ok(late.every((p) => p.spiky > 0.95 && p.stuck));
    for (const p of late) {
      assert.ok(Math.abs(p.at[0]) <= GAP + 0.05, p.at.join(" "));
    }
  });

  void test("in a vessel not cut it fills the blood's way, and nothing leaks", () => {
    const b = at(3, { wall: "unbroken" });
    assert.equal(leaking(b).length, 0);
    assert.ok(!keys({ clot: 3, wall: "unbroken" }).has("wound"));
    assert.ok(plug(b).every((p) => p.at[1] > FLOOR));
    const speed = (t: number, props: Record<string, unknown>): number =>
      (flowAt(at(t + 0.01, props)) - flowAt(at(t, props))) / 0.01;
    assert.ok(speed(3.5, { wall: "unbroken" }) < 1e-9, "stopped");
    assert.ok(speed(LAST - 0.02, { wall: "unbroken" }) > 0.9, "and going");
    assert.ok(speed(3.5, {}) > 0.9, "blood goes by a mended cut");
  });

  void test("blood only ever goes on, and every mix is drawn within its box", () => {
    const box = Clot.bounds!({} as never, {} as never) as readonly number[];
    for (const wall of ["cut", "unbroken"]) {
      for (const hemophilia of [false, true]) {
        let before = -1;
        for (let i = 0; i <= 10 * LAST; i++) {
          const b = at(i / 10, { wall, hemophilia });
          assert.ok(flowAt(b) >= before - 1e-9);
          before = flowAt(b);
          for (const [k, p] of Object.entries(clotAnchors(b))) {
            assert.ok(
              p[0] > box[0]! - 0.5 &&
                p[0] < box[2]! + 0.5 &&
                p[1] > box[1]! - 0.5 &&
                p[1] < box[3]!,
              `${k} at ${i / 10}, ${wall}: ${p.join(" ")}`,
            );
          }
        }
      }
    }
  });

  void test("refuses a count past its last step in words", () => {
    assert.throws(
      () => clotBuild({ clot: 6 }),
      /"clot" counts the steps from a whole vessel to a clot dissolved, from 0 to 5, not 6/,
    );
  });
});
