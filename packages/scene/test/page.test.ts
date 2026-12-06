import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const ABSTRACT =
  "Cities are getting hotter. No one knows how much one tree cools its street. We measured the air under 400 trees. Each tree cooled the air by about 1.5 °C at midday. So plant block by block.";

function page(props: Record<string, unknown>): SceneNode {
  return { id: "page", use: "Page", props, place: { at: "left", margin: 1 } };
}

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function drawn(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

function under(f: Frame, prefix: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === prefix || m.key.startsWith(`${prefix}/`),
  );
}

/** The marks a focus on "page.name" would light. */
function lit(f: Frame, name: string): Mark[] {
  const got = partMarks("page", name, f.nodes.get("page")!, f.marks);
  assert.ok(typeof got !== "string", typeof got === "string" ? got : "");
  return got;
}

void suite("Page", () => {
  void test("stand-in paragraphs give paragraphs, lines and topic lines, top to bottom", () => {
    const f = run(page({ paragraphs: [3, { lines: 2, name: "method" }] }));
    assert.deepEqual(errors(f), []);
    const parts = f.nodes.get("page")!.parts;
    for (const name of ["p1", "method", "t1", "t2", "l1", "l5"]) {
      assert.ok(parts[name] !== undefined, `part ${name}`);
    }
    assert.equal(parts.l6, undefined, "five lines in all");
    assert.equal(parts.p2, undefined, "the named paragraph is named");
    for (let n = 1; n < 5; n++) {
      assert.ok(parts[`l${n}`]!.y0 >= parts[`l${n + 1}`]!.y1 - 1e-9);
    }
    // Bare lines: the topic is the first line, and a paragraph's last
    // line is shorter than the full ones, which are justified.
    const line = (n: number) => drawn(lit(f, `l${n}`));
    assert.ok(Math.abs(line(1).x1 - line(2).x1) < 1e-9, "justified");
    assert.ok(line(3).x1 < line(2).x1 - 0.3, "the last line is short");
    assert.deepEqual(drawn(lit(f, "t2")), line(4));
  });

  void test("real text is split into sentences, and a sentence lights its own words", () => {
    const f = run(page({ paragraphs: [ABSTRACT], width: 6 }));
    assert.deepEqual(errors(f), []);
    const parts = f.nodes.get("page")!.parts;
    assert.ok(parts.s5 !== undefined && parts.s6 === undefined, "five");
    // "1.5 °C" stays in its sentence.
    const s4 = lit(f, "s4")
      .map((m) => m.glyph ?? "")
      .join("");
    assert.match(s4, /about1\.5°Catmidday\./);
    // A focus lights the sentence's words, not the rest of its lines.
    const s2 = lit(f, "s2");
    assert.ok(s2.every((m) => /\/s2(\/|$)/.test(m.key)));
    assert.ok(
      lit(f, "l1").some((m) => /\/s2\//.test(m.key)),
      "shares l1",
    );
    // The topic is the first sentence, by either name.
    assert.deepEqual(
      lit(f, "t1").map((m) => m.key),
      lit(f, "s1").map((m) => m.key),
    );
    // Its part is the band of its lines across the column, so a
    // leader to it starts clear of the text.
    assert.equal(parts.s2!.x1, parts.l1!.x1);
  });

  void test("stand-in sentences are numbered through the page", () => {
    const f = run(
      page({ paragraphs: [{ sentences: [5, 7] }, { sentences: [6] }] }),
    );
    const parts = f.nodes.get("page")!.parts;
    assert.ok(parts.s3 !== undefined && parts.s4 === undefined);
    assert.deepEqual(
      lit(f, "t2").map((m) => m.key),
      lit(f, "s3").map((m) => m.key),
    );
  });

  void test("a phrase is highlighted where it falls, and is a part by its name", () => {
    const f = run(
      page({
        paragraphs: [ABSTRACT],
        width: 6,
        emphasis: [
          { text: "1.5 °C", name: "number" },
          { text: "the air#2", style: "underline" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const mark = drawn(under(f, "page/number"));
    // Over the words "1.5 °C", and only them.
    const glyphs = lit(f, "s4").filter((m) => {
      const b = drawn([m]);
      return (
        b.x0 >= mark.x0 - 1e-9 &&
        b.x1 <= mark.x1 + 1e-9 &&
        b.y0 >= mark.y0 - 0.1 &&
        b.y1 <= mark.y1 + 0.1
      );
    });
    assert.equal(glyphs.map((m) => m.glyph).join(""), "1.5°C");
    assert.ok(under(f, "page/e2").length > 0, "numbered when unnamed");
    // "the air" appears twice; #2 is in the fourth sentence.
    const second = drawn(under(f, "page/e2"));
    const s4 = drawn(lit(f, "s4"));
    assert.ok(second.y1 <= s4.y1 + 0.2 && second.y0 >= s4.y0 - 0.2);
  });

  void test("emphasis that marks nothing says why", () => {
    const missing = run(
      page({ paragraphs: [ABSTRACT], emphasis: [{ text: "2.5 °C" }] }),
    );
    assert.deepEqual(warnings(missing), [
      'node "page": prop "emphasis[0].text": "2.5 °C" is not in the page\'s text; give a phrase as it is written there',
    ]);
    const standIn = run(page({ paragraphs: [3], emphasis: [{ text: "x" }] }));
    assert.match(
      warnings(standIn).join("\n"),
      /stand-in lines; mark a part instead/,
    );
    const part = run(page({ paragraphs: [2, 2], emphasis: [{ part: "l9" }] }));
    assert.deepEqual(errors(part), [
      'node "page": prop "emphasis[0].part": the page has no part "l9"; it has p1, p2, t1, t2, l1, l2, l3, l4',
    ]);
    const taken = run(page({ paragraphs: [{ lines: 2, name: "s1" }] }));
    assert.deepEqual(errors(taken), [
      'node "page": prop "paragraphs[0].name": "s1" names a piece the page draws itself; give another name, such as "method" or "claim"',
    ]);
  });

  void test("skim fades all but the topic sentences", () => {
    const f = run(page({ paragraphs: [{ sentences: [5, 7] }], skim: 1 }));
    assert.ok(lit(f, "s1").every((m) => m.opacity === 1));
    assert.ok(lit(f, "s2").every((m) => Math.abs(m.opacity - 0.25) < 1e-9));
  });

  void test("each paragraph can arrive on its own word", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Context, then the method." },
        {
          add: page({ paragraphs: [3, { lines: 2, name: "method" }] }),
          at: ["Context", "method"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["page.p1"],
      ["page.method"],
    ]);
  });

  void test("the same page draws the same words, and its box holds them", () => {
    const props = { paragraphs: [4, { sentences: [9, 12] }], title: true };
    const a = run(page(props));
    const b = run(page(props));
    assert.deepEqual(
      a.marks.map((m) => m.path),
      b.marks.map((m) => m.path),
    );
    const box = a.nodes.get("page")!.box;
    const ink = drawn(a.marks);
    assert.ok(ink.x0 >= box.x0 - 0.03 && ink.x1 <= box.x1 + 0.03);
    assert.ok(ink.y0 >= box.y0 - 0.03 && ink.y1 <= box.y1 + 0.03);
  });
});
