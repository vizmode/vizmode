/**
 * Enzyme (enzyme.ts): the same enzyme after each sugar, one chain folded
 * or loose, and a pocket nothing is in while it is lost or taken.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  Enzyme,
  INHIBITORS,
  LAST,
  POCKET,
  SUGARS,
  chainAt,
  cutBy,
  drawEnzyme,
  enzymeAnchors,
  enzymeBuild,
} from "../src/enzyme.ts";
import { drawnKeys } from "../src/unseen.ts";
import type { Vec } from "../src/geometry.ts";

const keys = (props: Record<string, unknown>): ReadonlySet<string> =>
  drawnKeys(drawEnzyme(enzymeBuild(props)));
/** The enzyme alone, as it is drawn. */
const enzyme = (props: Record<string, unknown>): string =>
  JSON.stringify(drawEnzyme(enzymeBuild(props))[0]);
const steps = (a: readonly Vec[]): number[] =>
  a.slice(1).map((p, i) => Math.hypot(p[0] - a[i]![0], p[1] - a[i]![1]));

void suite("enzyme", () => {
  void test("is the same enzyme after each sugar, and closes round each alike", () => {
    for (const k of [0, 1, 2]) {
      for (let i = 1; i < SUGARS; i++) {
        assert.equal(enzyme({ react: 3 * i + k }), enzyme({ react: k }));
      }
    }
    assert.equal(enzyme({ react: LAST }), enzyme({ react: 0 }));
    assert.notEqual(enzyme({ react: 1 }), enzyme({ react: 0 }), "induced fit");
  });

  void test("cuts one sugar in each three steps", () => {
    assert.deepEqual(
      Array.from({ length: LAST + 1 }, (_, i) => cutBy(i)),
      [0, 0, 1, 1, 1, 2, 2, 2, 3, 3],
    );
    assert.ok(keys({ react: 1 }).has("substrate"));
    assert.ok(!keys({ react: 1 }).has("glucose"));
    assert.ok(keys({ react: 2 }).has("glucose"));
    assert.ok(keys({ react: 2 }).has("galactose"));
    assert.ok(!keys({ react: LAST }).has("substrate"));
    assert.ok(!keys({ react: LAST }).has("water"), "a water to each");
  });

  void test("heat loosens its one chain, which is not cut", () => {
    const [cold, hot] = [0, 1].map((heat) => chainAt(enzymeBuild({ heat })));
    assert.equal(hot!.length, cold!.length);
    // No gap opens in it: its longest step stays under a few of its beads.
    assert.ok(Math.max(...steps(hot!)) < 0.75, `${Math.max(...steps(hot!))}`);
    assert.ok(keys({ heat: 0 }).has("activeSite"));
    assert.ok(!keys({ heat: 1 }).has("activeSite"));
    assert.ok(keys({ heat: 1 }).has("enzyme"));
  });

  void test("one inhibitor takes the pocket, and the other changes it from elsewhere", () => {
    const at = (inhibitor: string): Vec =>
      enzymeAnchors(enzymeBuild({ inhibitor, inhibit: 1 }))["inhibitor"]!;
    const off = (p: Vec) => Math.hypot(p[0] - POCKET[0], p[1] - POCKET[1]);
    assert.ok(off(at("competitive")) < 0.4);
    assert.ok(off(at("other site")) > 1);
    assert.notEqual(
      enzyme({ inhibitor: "other site", inhibit: 1 }),
      enzyme({}),
    );
    assert.ok(!keys({}).has("inhibitor"));
  });

  void test("nothing is in a pocket that is lost or taken, whatever the count", () => {
    const stops = [
      { heat: 1 },
      ...INHIBITORS.map((inhibitor) => ({ inhibitor, inhibit: 1 })),
    ];
    for (const stop of stops) {
      for (let i = 0; i <= 10 * LAST; i++) {
        const at = enzymeAnchors(enzymeBuild({ react: i / 10, ...stop }));
        for (const k of ["substrate", "glucose", "galactose"]) {
          const p = at[k];
          assert.ok(
            p === undefined ||
              Math.hypot(p[0] - POCKET[0], p[1] - POCKET[1]) > 0.6,
            `${k} at ${i / 10} with ${JSON.stringify(stop)}`,
          );
        }
      }
    }
  });

  void test("draws every mix of its props a beat can pass through, within its box", () => {
    const box = Enzyme.bounds!({} as never, {} as never) as readonly number[];
    const part = [0, 0.3, 0.7, 1];
    for (let i = 0; i <= 2 * LAST; i++) {
      for (const heat of part) {
        for (const inhibit of part) {
          for (const inhibitor of INHIBITORS) {
            const b = enzymeBuild({ react: i / 2, heat, inhibitor, inhibit });
            for (const [k, p] of Object.entries(enzymeAnchors(b))) {
              assert.ok(
                p[0] > box[0]! && p[0] < box[2]!,
                `${k} across, ${i / 2} ${heat} ${inhibit}: ${p.join(" ")}`,
              );
              assert.ok(
                p[1] > box[1]! && p[1] < box[3]!,
                `${k} up, ${i / 2} ${heat} ${inhibit}: ${p.join(" ")}`,
              );
            }
          }
        }
      }
    }
  });

  void test("refuses in words a count past its last, and an inhibitor not named", () => {
    assert.throws(
      () => enzymeBuild({ react: 10 }),
      /"react" runs from 0 to 9, three steps for each of 3 sugars, not 10/,
    );
    assert.throws(
      () => enzymeBuild({ inhibit: 1 }),
      /say which with "inhibitor", "competitive" or "other site"/,
    );
  });
});
