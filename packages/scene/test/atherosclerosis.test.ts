/**
 * Atherosclerosis (atherosclerosis.ts), against what people get wrong:
 * the fat is in the wall and not on it, the wall swells outward before
 * the channel narrows, the clot and not the plaque stops the blood, the
 * heart beats on while a part of it dies, and a stent takes nothing out.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  Atherosclerosis,
  CLOG_STEPS,
  STENT_STEPS,
  brokenAt,
  clogAnchors,
  clogBuild,
  clotAt,
  drawClog,
  dyingAt,
  passes,
  shapeAt,
  shortAt,
} from "../src/atherosclerosis.ts";
import { HUES as CLOT } from "../src/clot.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { drawnKeys } from "../src/unseen.ts";

const LAST = CLOG_STEPS.length - 1;
/** The healthy channel's width, from its floor to its roof. */
const WIDE = 2;
const at = (clog: number, props: Record<string, unknown> = {}) =>
  clogBuild({ clog, ...props });
const keys = (
  clog: number,
  props: Record<string, unknown> = {},
): ReadonlySet<string> => drawnKeys(drawClog(at(clog, props)));
const steps = (to: number): number[] =>
  Array.from({ length: to * 10 + 1 }, (_, i) => i / 10);

void suite("atherosclerosis", () => {
  void test("goes from cholesterol to foam cells, a plaque, a break, a clot and a death", () => {
    const first: Readonly<Record<string, number>> = {
      whiteCells: 1,
      foamCells: 2,
      core: 3,
      cap: 3,
      break: 4,
      plug: 5,
      fibrin: 5,
      trappedCells: 5,
      shortOfBlood: 5,
      dyingMuscle: 6,
    };
    for (const [key, from] of Object.entries(first)) {
      assert.ok(!keys(from - 1).has(key), `${key} before ${from}`);
      assert.ok(keys(from).has(key), `${key} at ${from}`);
    }
  });

  void test("keeps the fat within the wall, under the lining", () => {
    for (const clog of [2, 3]) {
      const a = clogAnchors(at(clog));
      const fat = clog === 2 ? a["foamCells"]! : a["core"]!;
      assert.ok(fat[1] < a["lining"]![1], `at ${clog} it is under the lining`);
      assert.ok(fat[1] < a["channel"]![1]);
    }
    const a = clogAnchors(at(3));
    assert.ok(a["cap"]![1] > a["core"]![1], "the cap is over the fat");
  });

  void test("points to LDL under the lining, and clear of the white cells", () => {
    const a = clogAnchors(at(1));
    const [ldl, white] = [a["ldl"]!, a["whiteCells"]!];
    assert.ok(ldl[1] < a["lining"]![1]);
    assert.ok(Math.hypot(ldl[0] - white[0], ldl[1] - white[1]) > 0.2);
  });

  void test("swells outward first, and narrows the channel little before the cap breaks", () => {
    for (const clog of steps(LAST)) {
      const { raised, swollen } = shapeAt(at(clog));
      assert.ok(swollen >= raised, `at ${clog}`);
      assert.ok(raised <= 0.2 * WIDE, `${raised} at ${clog}`);
      if (clog < 4) {
        assert.equal(passes(at(clog)), 1, `the blood gets by at ${clog}`);
      }
    }
  });

  void test("stops the blood by the clot, and not by the plaque", () => {
    assert.equal(brokenAt(at(4)), 1);
    assert.equal(clotAt(at(4)), 0, "the break comes first");
    assert.equal(passes(at(4)), 1);
    assert.equal(passes(at(5)), 0);
    assert.deepEqual(
      shapeAt(at(5)),
      shapeAt(at(3)),
      "the plaque is no larger when it is blocked",
    );
    assert.equal(dyingAt(at(5)), 0, "what is past it dies after");
    assert.equal(dyingAt(at(6)), 1);
  });

  void test("has the heart beat on while a part of it dies", () => {
    const heart = (clog: number): string =>
      JSON.stringify(
        drawClog(at(clog))
          .filter((e) => e.key === "heart")
          .map((e) => e),
      );
    const rest = heart(5);
    assert.equal(heart(4), rest, "at rest at a whole count");
    for (const clog of [4.5, 5.2, 5.5, 5.8]) {
      assert.notEqual(heart(clog), rest, `squeezed at ${clog}`);
    }
  });

  void test("sends a piece on to the brain, whose own artery is not filled", () => {
    const brain = { feeds: "brain" };
    for (const clog of steps(LAST)) {
      assert.equal(passes(at(clog, brain)), 1, `at ${clog}`);
    }
    assert.ok(!keys(5, brain).has("lodgedPiece"));
    const there = keys(6, brain);
    for (const key of ["brain", "lodgedPiece", "dyingBrain", "plug"]) {
      assert.ok(there.has(key), key);
    }
    for (const key of ["heart", "dyingMuscle", "shortOfBlood"]) {
      assert.ok(!there.has(key), key);
    }
    const lodged = clogAnchors(at(6, brain))["lodgedPiece"]!;
    const from = clogAnchors(at(6, brain))["thisArtery"]!;
    assert.ok(lodged[1] > from[1] + 0.5, "well past where it formed");
  });

  void test("holds a thick cap, narrow enough to hurt on an effort alone", () => {
    const narrow = { narrow: true };
    const [steady, weak] = [shapeAt(at(3, narrow)), shapeAt(at(3))];
    assert.ok(steady.cap > 3 * weak.cap);
    assert.ok(steady.raised > 0.6 * WIDE, "the channel is far narrower");
    assert.deepEqual(shapeAt(at(6, narrow)), steady);
    assert.equal(passes(at(6, narrow)), 1);
    assert.ok(!keys(6, narrow).has("break"));
    assert.equal(shortAt(at(3, narrow)), 0, "at rest there is blood enough");
    assert.equal(shortAt(at(3, { ...narrow, effort: 1 })), 1);
    assert.equal(shortAt(at(3, { effort: 1 })), 0, "a wide channel does");
    assert.equal(shortAt(at(3, { ...narrow, effort: 1, stent: 3 })), 0);
  });

  void test("has a statin make the cap thicker and the plaque smaller, and not go", () => {
    const [with_, without] = [shapeAt(at(3, { statin: true })), shapeAt(at(3))];
    assert.ok(with_.cap > without.cap);
    assert.ok(with_.swollen + with_.raised < without.swollen + without.raised);
    assert.ok(keys(3, { statin: true }).has("core"), "it is there still");
    assert.ok(!keys(6, { statin: true }).has("break"));
  });

  void test("opens the channel with a stent and leaves the plaque in the wall", () => {
    for (const props of [{ narrow: true }, {}]) {
      const clog = "narrow" in props ? 3 : 5;
      const opened = shapeAt(at(clog, { ...props, stent: 3 }));
      const before = shapeAt(at(clog, props));
      assert.ok(opened.raised < 0.05 * WIDE);
      assert.ok(opened.swollen > before.swollen, "pressed outward");
      const there = keys(clog, { ...props, stent: 3 });
      for (const key of ["core", "cap", "foamCells", "stent"]) {
        assert.ok(there.has(key), key);
      }
      assert.ok(!there.has("balloon"), "the balloon is taken out");
      assert.equal(passes(at(clog, { ...props, stent: 3 })), 1);
      assert.equal(passes(at(clog, { ...props, stent: 2 })), 0);
    }
    assert.equal(dyingAt(at(6, { stent: 3 })), 1, "what died stays dead");
  });

  void test("names its platelets, fibrin and red cells as Clot does, in its colors", () => {
    const clots = new Set(PLAN_PARTS["Clot"]!.map(([k]) => k));
    const own = new Set(PLAN_PARTS["Atherosclerosis"]!.map(([k]) => k));
    const drawn = JSON.stringify(drawClog(at(5)));
    for (const key of ["platelets", "fibrin", "redCells", "lining"]) {
      assert.ok(clots.has(key) && own.has(key), key);
    }
    for (const hue of [CLOT.platelet, CLOT.fibrin, CLOT.red, CLOT.lining]) {
      assert.ok(drawn.includes(hue), hue);
    }
  });

  void test("says what it can't draw, and why a part isn't there", () => {
    for (const [props, words] of [
      [{ clog: 7 }, /"clog" counts .* from 0 to 6, not 7/],
      [{ stent: 4 }, /"stent" counts .* to 3, not 4/],
      [{ effort: 2 }, /"effort" is how hard/],
    ] as const) {
      assert.throws(() => clogBuild(props), words);
    }
    const parts = PLAN_PARTS["Atherosclerosis"]!.map(([key]) => key);
    const props = [
      { feeds: "heart" },
      { feeds: "brain" },
      { feeds: "heart", narrow: true },
      { feeds: "heart", stent: 2 },
      { feeds: "heart", stent: STENT_STEPS.length - 1 },
    ];
    for (const given of props) {
      for (const clog of steps(LAST)) {
        const here = keys(clog, given);
        const p = Atherosclerosis.props.parse({ clog, ...given });
        const absent = Atherosclerosis.absent!(p, {
          theme: undefined,
        } as never);
        const anchors = clogAnchors(at(clog, given));
        for (const key of parts) {
          const where = `${key} at ${clog} of ${JSON.stringify(given)}`;
          assert.equal(key in absent, !here.has(key), where);
          assert.ok(!here.has(key) || key in anchors, `${where}: no anchor`);
        }
      }
    }
  });
});
