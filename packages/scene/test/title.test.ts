import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const first: Beat = {
  scene: { name: "one", title: "1. The setup" },
  script: [
    { say: "First, the setup." },
    { add: { id: "a", use: "Box", props: { label: "a" } } },
    { set: "title", props: { color: "teal" } },
  ],
};

const second: Beat = {
  scene: { name: "two", title: "2. The bound" },
  script: [
    { say: "Then the bound." },
    { add: { id: "b", use: "Box", props: { label: "b" } } },
  ],
};

void suite("scene titles", () => {
  void test("the first scene with a title puts it across the top, fixed and over the rest", () => {
    const folded = foldBeat(EMPTY_SCENE, first);
    assert.deepEqual(folded.issues, []);
    const title = folded.start.nodes.find((n) => n.id === "title")!;
    assert.equal(title.use, "Text");
    assert.equal(title.props?.text, "1. The setup");
    assert.equal(title.fixed, true);
    const f = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const box = f.nodes.get("title")!.box;
    assert.ok(box.y1 > 3.8 && Math.abs((box.x0 + box.x1) / 2) < 1e-6);
  });

  void test("a later scene carries the title with its words changed, in the style it was given", () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const two = foldBeat(one.end, second);
    assert.deepEqual(two.issues, []);
    assert.deepEqual(
      two.start.nodes.map((n) => n.id),
      ["title"],
      "only the title crosses, uncarried nodes stay behind",
    );
    const title = two.start.nodes[0]!;
    assert.equal(title.props?.text, "2. The bound");
    assert.equal(title.props?.color, "teal", "its style kept");
  });

  void test("across the cut the title stays where it is while the old scene goes", () => {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: first });
    p.push({ id: "b2", library: STANDARD_COMPONENTS, beat: second });
    const before = p.end(0).nodes.get("title")!.box;
    const cut = p.frame(1, 0.3, "sequence");
    const marks = cut.marks.filter((m) => m.node === "title");
    assert.ok(marks.length > 0, "drawn through the cut");
    const after = p.frame(1, 1.5, "sequence").nodes.get("title")!.box;
    assert.ok(Math.abs(after.y1 - before.y1) < 1e-6, "at the same height");
  });

  void test("says what a title is when it is not text, or when the id is taken", () => {
    const bad = foldBeat(EMPTY_SCENE, {
      scene: { name: "x", title: 3 as unknown as string },
      script: [],
    });
    assert.match(bad.issues[0]!.message, /"title" is the text across the top/);
    const taken = foldBeat(
      foldBeat(EMPTY_SCENE, {
        script: [{ add: { id: "title", use: "Box", props: { label: "t" } } }],
      }).end,
      { scene: { name: "y", title: "Hi" }, script: [] },
    );
    assert.match(
      taken.issues[0]!.message,
      /has a Box by that id; rename that node/,
    );
  });
});
