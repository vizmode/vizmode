import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const page: SceneNode = {
  id: "page",
  use: "Code",
  props: {
    lang: "text",
    numbers: false,
    source: "One line.\nTwo lines here.\nThree.\nFour, the last.",
  },
  place: { at: "left", margin: 0.6 },
};

function notes(props: Record<string, unknown>): SceneNode {
  return {
    id: "notes",
    use: "Notes",
    props,
  };
}

function run(nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function drawn(marks: readonly Mark[], prefix: string): Box {
  const bs = marks
    .filter((m) => m.key.startsWith(prefix))
    .map((m) => transformBox(m.matrix, pathBounds(m.path)));
  assert.ok(bs.length > 0, `nothing drawn for ${prefix}`);
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** A leader's corners, in scene space. */
function leader(f: Frame, key: string): Vec[] {
  const m = f.marks.find((m) => m.key === `notes/${key}/leader`)!;
  const pts = m.path[0]!.pts;
  const out: Vec[] = [];
  for (let i = 0; i < pts.length; i += 6) {
    out.push(apply(m.matrix, pts[i]!, pts[i + 1]!));
  }
  return out;
}

void suite("Notes", () => {
  void test("each note sits in one column beside the figure, level with its part, on a straight leader", () => {
    const f = run([
      page,
      notes({
        notes: [
          { to: "page.l1", text: "first" },
          { to: "page.l3", text: "third" },
        ],
      }),
    ]);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const panel = f.nodes.get("page")!.box;
    const l1 = f.nodes.get("page")!.parts.l1!;
    const first = drawn(f.marks, "notes/l1/text");
    const third = drawn(f.marks, "notes/l3/text");
    assert.ok(first.x0 > panel.x1, "beside the figure");
    assert.ok(Math.abs(first.x0 - third.x0) < 0.02, "one column");
    const [a, b] = leader(f, "l1");
    assert.equal(leader(f, "l1").length, 2, "one straight piece");
    assert.ok(Math.abs(a![1] - b![1]) < 1e-9, "level");
    assert.ok(Math.abs(a![1] - (l1.y0 + l1.y1) / 2) < 1e-9, "at its part");
    assert.ok(a![0] >= l1.x1 && b![0] < first.x0);
  });

  void test("on the left, the column stands left of the figure", () => {
    const f = run([
      { ...page, place: { at: "right", margin: 0.6 } },
      notes({ side: "left", notes: [{ to: "page.l2", text: "two" }] }),
    ]);
    const panel = f.nodes.get("page")!.box;
    assert.ok(drawn(f.marks, "notes/l2/text").x1 < panel.x0);
  });

  void test("notes too tall for their rows move down in order, and say so", () => {
    const long =
      "a sentence long enough to wrap onto a second and a third line in a narrow column";
    const f = run([
      page,
      notes({
        width: 2.5,
        notes: [
          { to: "page.l1", text: long },
          { to: "page.l2", text: "two" },
          { to: "page.l3", text: "three" },
        ],
      }),
    ]);
    const boxes = ["l1", "l2", "l3"].map((k) =>
      drawn(f.marks, `notes/${k}/text`),
    );
    assert.ok(boxes[0]!.y0 > boxes[1]!.y1, "no overlap, in order");
    assert.ok(boxes[1]!.y0 > boxes[2]!.y1);
    assert.equal(
      leader(f, "l2").length,
      3,
      "the moved note's leader bends once",
    );
    const w = f.issues.filter((i) => i.severity === "warning").map(formatIssue);
    assert.ok(
      w.some((m) => /"l2", "l3" are too tall to sit level/.test(m)),
      w.join("\n"),
    );
  });

  void test("a word per note brings them in one by one", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { add: page },
        { say: "The topic, then the gap." },
        {
          add: notes({
            notes: [
              { to: "page.l1", text: "Topic" },
              { to: "page.l2", text: "Gap" },
            ],
          }),
          at: ["topic", "gap"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["notes.l1"],
      ["notes.l2"],
    ]);
  });

  void test("a word per note still brings them in when their text or show is computed", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      params: { k: { value: 0, min: 0, max: 2 } },
      script: [
        { add: page },
        { say: "The topic, then the gap." },
        {
          add: notes({
            notes: [
              { to: "page.l1", text: { $: "'Topic ' + fixed(k, 0)" } },
              { to: "page.l2", text: "Gap", show: { $: "k > 1" } },
            ],
          }),
          at: ["topic", "gap"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["notes.l1"],
      ["notes.l2"],
    ]);
  });

  void test("two notes keyed alike is an error that says how to tell them apart", () => {
    const f = run([
      page,
      notes({
        notes: [
          { to: "page.l1", text: "a" },
          { to: "page.l1", text: "b" },
        ],
      }),
    ]);
    assert.match(
      f.issues.map(formatIssue).join("\n"),
      /two notes are keyed "l1"; give one of them a "key" of its own/,
    );
  });

  void test("a hidden note keeps its key and takes no room in the column", () => {
    const long =
      "a sentence long enough to wrap onto a second and a third line in a narrow column";
    const written = (show: boolean) =>
      run([
        page,
        notes({
          width: 2.5,
          notes: [
            { to: "page.l1", text: long, show },
            { to: "page.l2", text: "two" },
          ],
        }),
      ]);
    const shown = written(true);
    const hidden = written(false);
    assert.deepEqual(
      hidden.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    // Shown, the long note pushes the next one down and bends its leader;
    // hidden, the next one stays level on a straight one.
    assert.equal(leader(shown, "l2").length, 3);
    assert.equal(leader(hidden, "l2").length, 2);
    const l1 = hidden.marks.filter((m) => m.key.startsWith("notes/l1/"));
    assert.ok(l1.length > 0 && l1.every((m) => m.opacity === 0));
  });

  void test("an empty list of notes draws nothing and is no error", () => {
    const f = run([page, notes({ notes: [] })]);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error"),
      [],
    );
    assert.equal(f.marks.filter((m) => m.node === "notes").length, 0);
  });
});
