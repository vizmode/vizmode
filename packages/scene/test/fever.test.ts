/**
 * Fever (fever.ts): the body's own set point is turned up, the body
 * below it feels cold and shivers, and it sweats only once the set point
 * has fallen back below its temperature. The germs make none of the heat.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  FEVER_STEPS,
  Fever,
  coldAt,
  drawFever,
  feverAnchors,
  feverBuild,
  hotAt,
  setPointAt,
  temperatureAt,
} from "../src/fever.ts";
import type { Element } from "../src/draw.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = FEVER_STEPS.length - 1;
const fv = (fever: number) => feverBuild({ fever });
const keys = (fever: number) => drawnKeys(drawFever(fv(fever)));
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

/** How wide the skin's arteriole is drawn at a count. */
function vesselAt(fever: number): number {
  const vessels = find(drawFever(fv(fever)), "skinVessels");
  assert.ok(vessels?.kind === "group");
  const wall = vessels.children[0];
  assert.ok(wall?.kind === "path");
  return wall.width ?? 0;
}

void suite("fever", () => {
  void test("the set point goes up first, and the temperature follows it", () => {
    assert.equal(setPointAt(0), 37);
    assert.equal(temperatureAt(0), 37);
    assert.ok(setPointAt(1) > 38.9 && temperatureAt(1) < 37.1);
    for (const t of moments.filter((u) => u <= 3.5)) {
      assert.ok(temperatureAt(t) <= setPointAt(t) + 1e-9, `${t}`);
    }
    assert.ok(Math.abs(temperatureAt(3) - 39) < 0.05);
    assert.ok(setPointAt(4) < 37.05 && temperatureAt(4) > 38.8);
    assert.ok(Math.abs(temperatureAt(LAST) - 37) < 1e-9);
  });

  void test("the body shivers and feels cold only while below its set point", () => {
    for (const t of moments) {
      const k = drawnKeys(drawFever(fv(t)));
      const below = setPointAt(t) - temperatureAt(t) > 0.03;
      if (k.has("shivering")) {
        assert.ok(below, `shivering at ${t}`);
      }
      assert.equal(coldAt(t) > 0 && hotAt(t) > 0, false, `${t}`);
    }
    assert.ok(keys(1).has("shivering") && keys(2).has("shivering"));
    for (const t of [0, 3, 4, LAST]) {
      assert.ok(!keys(t).has("shivering"), `${t}`);
    }
  });

  void test("it sweats once the set point falls, never as the fever rises", () => {
    for (const t of moments) {
      if (keys(t).has("sweat")) {
        assert.ok(setPointAt(t) < 39 && t > 3.5, `sweat at ${t}`);
      }
    }
    assert.ok(keys(4).has("sweat") && keys(4).has("feelsHot"));
    assert.ok(!keys(3).has("feelsHot"));
  });

  void test("the heat is made in the muscle, not by the germs", () => {
    for (const t of [1, 2]) {
      const els = drawFever(fv(t));
      const head = find(els, "head");
      const skin = find(els, "skin");
      assert.ok(head !== undefined && skin !== undefined);
      assert.ok(drawnKeys([head]).has("germs"), `germs at ${t}`);
      assert.ok(!drawnKeys([head]).has("heat"), `heat in the head at ${t}`);
      assert.ok(drawnKeys([skin]).has("heat"), `heat by the muscle at ${t}`);
    }
  });

  void test("the skin's vessels narrow while it is cold, and widen as it sweats", () => {
    assert.ok(vesselAt(1) < vesselAt(0) * 0.6);
    assert.ok(vesselAt(4) > vesselAt(0) * 1.5);
    assert.ok(Math.abs(vesselAt(3) - vesselAt(0)) < 1e-6);
    assert.ok(Math.abs(vesselAt(LAST) - vesselAt(0)) < 1e-6);
  });

  void test("every count is drawn, its anchors within its box, and refuses in words", () => {
    const box = Fever.bounds!({} as never, {} as never) as readonly number[];
    for (const t of moments) {
      for (const [k, p] of Object.entries(feverAnchors(fv(t)))) {
        assert.ok(
          p[0] > box[0]! && p[0] < box[2]! && p[1] > box[1]! && p[1] < box[3]!,
          `${k} at ${t}: ${p.join(" ")}`,
        );
      }
    }
    assert.throws(() => fv(LAST + 0.5), /"fever" counts the steps/);
    assert.throws(() => fv(-1), /from 0 to 5/);
  });
});
