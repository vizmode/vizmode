/**
 * A jellyfish's sting and its life: one stinging cell shut and fired,
 * and the stages from an egg to a medusa.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { cnidarianBounds, cnidarianBuild } from "../src/cnidarian.ts";
import { stingAt } from "../src/cnidarian-sting.ts";
import { JELLY_STAGES } from "../src/cnidarian-young.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { sharesAt } from "../src/life-stages.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import { pathLength } from "../src/path.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const YOUNG = {
  tentacles: 16,
  discs: 8,
  eggColor: "#e8c3a6",
  larvaColor: "#dcae93",
  polypColor: "#dcb79d",
  ephyraColor: "#d99f80",
};

function draw(props: Record<string, unknown>): Frame {
  const scene: Scene = {
    name: "t",
    nodes: [{ id: "n", use: "Cnidarian", props }],
    params: {},
    camera: {},
  };
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

/** The marks under a part, by its key or by keys one inside another. */
const of = (f: Frame, ...keys: readonly string[]): Mark[] =>
  f.marks.filter((m) => {
    const at = m.key.split("/");
    return keys.every((k) => at.includes(k));
  });

const top = (marks: readonly Mark[]): number =>
  Math.max(...marks.map((m) => exactMarkBox(m).y1));
const bottom = (marks: readonly Mark[]): number =>
  Math.min(...marks.map((m) => exactMarkBox(m).y0));

const sting = (count: number): Frame =>
  draw({ close: "stingingCell", sting: count });

const STAGE_PART = {
  egg: "egg",
  larva: "planula",
  polyp: "polyp",
  strobila: "strobila",
  ephyra: "ephyra",
  adult: "exumbrella",
} as const;

void suite("a jellyfish's sting", () => {
  void test("a cell is shut until it is touched, and then goes all at once", () => {
    assert.deepEqual(stingAt(0), {
      touch: 0,
      lid: 0,
      shaft: 0,
      thread: 0,
      venom: 0,
    });
    // Touched, and still shut: for a third of the count nothing moves.
    for (const c of [1, 1.15, 1.35]) {
      const { lid, shaft, thread } = stingAt(c);
      assert.deepEqual([lid, shaft, thread], [0, 0, 0], `${c}`);
    }
    // The lid is off before the thread is through.
    assert.ok(stingAt(1.42).lid > 0.95);
    assert.ok(stingAt(1.42).shaft < 0.2);
    assert.equal(stingAt(1.53).shaft, 1);
    assert.equal(stingAt(2).thread, 0);
    assert.equal(stingAt(3).thread, 1);
  });

  void test("what touches it comes to its hair, and the thread strikes through that skin", () => {
    const gap = (f: Frame): number =>
      bottom(of(f, "victim", "outer")) - top(of(f, "trigger"));
    const size = top(of(sting(0), "victim")) - bottom(of(sting(0), "sting"));
    assert.ok(gap(sting(0)) > 0.02 * size, "apart at 0");
    assert.ok(gap(sting(1)) < 0.02 * size, "touching at 1");
    assert.ok(
      top(of(sting(1), "thread")) < bottom(of(sting(1), "victim")),
      "shut in at 1",
    );
    // The flesh under the skin, not the skin alone.
    assert.ok(
      top(of(sting(2), "thread")) > bottom(of(sting(2), "victim", "outer")),
    );
    assert.ok(top(of(sting(3), "thread")) > top(of(sting(2), "thread")));
  });

  void test("the thread that comes out is the length that lay coiled, with its barbs and venom only then outside", () => {
    const length = (marks: readonly Mark[]): number =>
      marks.reduce((sum, m) => sum + pathLength(m.path), 0);
    const coiled = length(of(sting(2), "thread", "coil"));
    const out = length(of(sting(3), "thread", "tube"));
    assert.ok(Math.abs(out / coiled - 1) < 0.1, `${out / coiled}`);
    assert.equal(of(sting(3), "thread", "coil").length, 0);
    for (const c of [0, 1]) {
      assert.equal(of(sting(c), "barbs").length, 0, `${c}`);
      assert.equal(of(sting(c), "venom").length, 0, `${c}`);
    }
    assert.equal(of(sting(2), "barbs").length, 6);
    assert.ok(of(sting(3), "barbs").length > 20);
    assert.ok(of(sting(3), "venom").length > 0);
  });

  void test("the cells beside it, not touched, stay shut", () => {
    const shut = (c: number, which: string): string =>
      JSON.stringify(of(sting(c), "stingingCells", which).map((m) => m.path));
    for (const which of ["left", "right"]) {
      assert.ok(of(sting(0), "stingingCells", which).length >= 4);
      assert.equal(shut(3, which), shut(0, which), which);
    }
  });

  void test("any of them has one, in its own color and in one box", () => {
    const box = cnidarianBounds(cnidarianBuild({ close: "stingingCell" }));
    for (const form of ["jellyfish", "box", "anemone", "hydra"]) {
      const props = { form, close: "stingingCell", sting: 2.6 };
      assert.deepEqual(errors(draw(props)), [], form);
      assert.deepEqual(cnidarianBounds(cnidarianBuild(props)), box);
    }
    const cell = (tentacleColor: string): unknown =>
      of(draw({ close: "stingingCell", tentacleColor }), "tentacleSkin")[0]!
        .fill;
    assert.notDeepEqual(cell("#4f8f5a"), cell("#c97b4a"));
  });
});

void suite("a jellyfish's life", () => {
  void test("each stage draws itself and no other, and all in the grown one's box", () => {
    const grown = cnidarianBounds(cnidarianBuild({ young: YOUNG }));
    for (const stage of JELLY_STAGES) {
      const f = draw({ young: YOUNG, stage });
      assert.deepEqual(errors(f), [], stage);
      for (const [at, part] of Object.entries(STAGE_PART)) {
        assert.equal(of(f, part).length > 0, at === stage, `${stage}: ${part}`);
      }
      assert.deepEqual(
        cnidarianBounds(cnidarianBuild({ young: YOUNG, stage })),
        grown,
      );
      const b = f.nodes.get("n")!.box;
      for (const m of f.marks) {
        const { x0, y0, x1, y1 } = exactMarkBox(m);
        assert.ok(
          x0 >= b.x0 - 1e-6 &&
            x1 <= b.x1 + 1e-6 &&
            y0 >= b.y0 - 1e-6 &&
            y1 <= b.y1 + 1e-6,
          `${stage}: ${m.key} leaves the box`,
        );
      }
    }
    // Between two, both, and nothing else.
    const f = draw({ young: YOUNG, stage: 2.5 });
    assert.ok(of(f, "polyp").length > 0 && of(f, "strobila").length > 0);
    assert.equal(of(f, "ephyra").length, 0);
  });

  void test("a stage gives way to the next, one at a time", () => {
    for (let i = 0; i <= 5; i++) {
      assert.deepEqual(
        sharesAt(i, 6),
        Array.from({ length: 6 }, (_, k) => (k === i ? 1 : 0)),
      );
    }
    for (let s = 0; s <= 5; s += 0.05) {
      const shares = sharesAt(s, 6);
      assert.ok(shares.filter((x) => x > 0).length <= 2, `${s}`);
      assert.ok(Math.max(...shares) >= 0.4, `${s}`);
    }
  });

  void test("a polyp has the tentacles its build says, a stack its discs, an ephyra eight arms with a sense organ each", () => {
    const polyp = draw({ young: YOUNG, stage: "polyp" });
    assert.equal(
      of(polyp, "tentacles").length + of(polyp, "tentaclesFar").length,
      16,
    );
    const stack = draw({ young: { ...YOUNG, discs: 5 }, stage: "strobila" });
    assert.equal(of(stack, "discs", "rim").length, 5);
    // The oldest, at the top, is the widest.
    const wide = (key: string): number => {
      const { x0, x1 } = exactMarkBox(of(stack, key, "rim")[0]!);
      return x1 - x0;
    };
    assert.ok(wide("disc5") > 1.5 * wide("disc1"));
    assert.equal(
      of(draw({ young: YOUNG, stage: "ephyra" }), "rhopalia").length,
      8,
    );
  });

  void test("an ephyra beats its arms, at rest on whole counts", () => {
    const at = (pulse: number): string =>
      JSON.stringify(
        draw({ young: YOUNG, stage: "ephyra", pulse }).marks.map((m) => m.path),
      );
    assert.equal(at(1), at(0));
    assert.notEqual(at(0.2), at(0));
  });

  void test("what a stage or a cell cannot do is refused in words", () => {
    const refused: [Record<string, unknown>, string, RegExp][] = [
      [{ sting: 1 }, "sting", /give "close": "stingingCell" too/],
      [
        { close: "stingingCell", pulse: 1 },
        "pulse",
        /draws one of its cells and not the animal/,
      ],
      [
        { close: "stingingCell", young: YOUNG, stage: "polyp" },
        "stage",
        /leave "stage" out/,
      ],
      [{ stage: "polyp" }, "stage", /its build gives its "young"/],
      [
        { form: "box", stage: 2 },
        "stage",
        /the young of a box jellyfish are drawn only/,
      ],
      [
        { young: YOUNG, stage: "polyp", pulse: 1 },
        "pulse",
        /this is a polyp: .*or "ephyra"/,
      ],
      [
        { young: YOUNG, stage: "strobila", mood: "swimming" },
        "mood",
        /this is a stack of young/,
      ],
      [
        { young: YOUNG, stage: "ephyra", section: true },
        "section",
        /a young jellyfish just let go/,
      ],
      [{ young: YOUNG, stage: "egg", view: "above" }, "view", /an egg/],
    ];
    for (const [props, prop, words] of refused) {
      const [e = ""] = errors(draw(props));
      assert.ok(e.startsWith(`node "n": prop "${prop}"`), `${prop}: ${e}`);
      assert.match(e, words);
    }
  });
});
