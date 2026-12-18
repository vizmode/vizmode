/**
 * Euglena (cell-flagellate.ts): a cell that makes its own food in the
 * light and takes food in without it, and is neither plant nor animal.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Cell, cellBounds, cellBuild, drawCell } from "../src/cell.ts";
import { HELD, MOST } from "../src/cell-types.ts";
import { drawnKeys } from "../src/unseen.ts";
import { drawingDigest } from "./drawing-digest.ts";

const build = (props: Record<string, unknown> = {}) =>
  cellBuild({ form: "flagellate", ...props });
const keys = (props: Record<string, unknown> = {}): ReadonlySet<string> =>
  drawnKeys(drawCell(build(props)));
const digest = (props: Record<string, unknown> = {}): string =>
  drawingDigest(drawCell(build(props)));

void suite("a flagellate", () => {
  void test("has a plant's chloroplasts and no wall, and an eye for the light", () => {
    const has = keys();
    for (const k of [
      "pellicle",
      "chloroplasts",
      "pyrenoids",
      "paramylon",
      "flagellum",
      "shortFlagellum",
      "reservoir",
      "eyespot",
      "lightSensor",
      "contractileVacuoles",
      "nucleus",
    ]) {
      assert.ok(has.has(k), k);
    }
    assert.ok(!has.has("wall"));
    assert.throws(() => build({ wall: 0.02 }), /no cell wall/);
  });

  void test("shows its light and its food only while the dark is given", () => {
    assert.ok(!keys().has("sunlight") && !keys().has("nutrients"));
    const light = keys({ dark: 0 });
    assert.ok(light.has("sunlight") && !light.has("nutrients"));
    const half = keys({ dark: 0.5 });
    assert.ok(half.has("sunlight") && half.has("nutrients"));
    const dark = keys({ dark: 1 });
    assert.ok(!dark.has("sunlight") && dark.has("nutrients"));
    // In the dark it has its chloroplasts still.
    assert.ok(dark.has("chloroplasts") && dark.has("pyrenoids"));
  });

  void test("goes into the dark without a jump, its box held still", () => {
    const box = cellBounds(build({ dark: 0 }));
    const seen = new Set<string>();
    for (let i = 0; i <= 10; i++) {
      assert.deepEqual(cellBounds(build({ dark: i / 10 })), box);
      seen.add(digest({ dark: i / 10 }));
    }
    assert.equal(seen.size, 11);
  });

  void test("comes round in its swim and its pump, in one box", () => {
    const still = cellBounds(build());
    for (const k of ["swim", "pump"]) {
      assert.equal(digest({ [k]: 2 }), digest(), k);
      assert.notEqual(digest({ [k]: 0.4 }), digest(), k);
      assert.deepEqual(cellBounds(build({ [k]: 0.4 })), still, k);
    }
  });

  void test("draws every chloroplast it may hold within the cell", () => {
    for (const k of ["chloroplasts", "paramylon"] as const) {
      for (const n of [1, HELD.flagellate[k], MOST[k]]) {
        assert.ok(keys({ organelles: { [k]: n } }).has(k), `${k} ${n}`);
      }
      assert.ok(!keys({ organelles: { [k]: 0 } }).has(k));
    }
  });

  void test("refuses in words what it doesn't do", () => {
    assert.throws(() => build({ dark: 2 }), /"dark" runs from 0/);
    assert.throws(
      () => cellBuild({ form: "walled", dark: 1 }),
      /"form": "flagellate"/,
    );
    assert.throws(() => build({ divide: 1 }), /division is not drawn/);
    const why = Cell.absent!(
      Cell.props.parse({ form: "flagellate" }),
      undefined as never,
    ) as Record<string, string>;
    assert.match(why["flagella"]!, /as "flagellum"/);
    assert.match(why["nutrients"]!, /give "dark" from 0/);
    assert.match(why["wall"]!, /no part drawn as a cell wall/);
  });
});
