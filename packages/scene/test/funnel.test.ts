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

const LABELS = [
  "Context: why it matters",
  "Gap",
  "Claim",
  "Evidence",
  "Meaning",
];

function items(): SceneNode[] {
  return LABELS.map((text, i) => ({
    id: `i${i + 1}`,
    use: i === 2 ? "Box" : "Text",
    props: i === 2 ? { label: text } : { text, size: 0.3 },
  }));
}

function funnel(props: Record<string, unknown>): SceneNode {
  return {
    id: "f",
    use: "Funnel",
    props: { items: LABELS.map((_, i) => `i${i + 1}`), ...props },
  };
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

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no ${key}`);
  return m;
}

/** The outline's right side, top to bottom, in scene space. */
function rightSide(f: Frame): Vec[] {
  const m = mark(f, "f/outline");
  const pts = m.path[0]!.pts;
  const out: Vec[] = [];
  for (let i = 0; i < pts.length; i += 6) {
    out.push(apply(m.matrix, pts[i]!, pts[i + 1]!));
  }
  return out.slice(0, out.length / 2);
}

/** The outline's half-width at height y, from its middle. */
function halfAt(side: readonly Vec[], mid: number, y: number): number {
  for (let k = 1; k < side.length; k++) {
    const [x0, y0] = side[k - 1]!;
    const [x1, y1] = side[k]!;
    if (y <= y0 + 1e-9 && y >= y1 - 1e-9) {
      const t = y0 === y1 ? 0 : (y0 - y) / (y0 - y1);
      return x0 + (x1 - x0) * t - mid;
    }
  }
  throw new Error(`y ${y} is off the outline`);
}

function middle(f: Frame): number {
  const m = mark(f, "f/outline");
  const ink = transformBox(m.matrix, pathBounds(m.path));
  return (ink.x0 + ink.x1) / 2;
}

function boxOf(f: Frame, id: string): Box {
  return f.nodes.get(id)!.box;
}

void suite("Funnel", () => {
  void test("items stack top to bottom, each clear of the outline by the padding", () => {
    for (const shape of ["funnel", "hourglass", "pyramid"]) {
      const f = run(...items(), funnel({ shape }));
      assert.deepEqual(errors(f), [], shape);
      const side = rightSide(f);
      const mid = middle(f);
      for (let i = 1; i <= LABELS.length; i++) {
        const b = boxOf(f, `i${i}`);
        if (i > 1) {
          assert.ok(b.y1 < boxOf(f, `i${i - 1}`).y0, "stacked");
        }
        assert.ok(Math.abs((b.x0 + b.x1) / 2 - mid) < 1e-6, "centered");
        for (const y of [b.y0, (b.y0 + b.y1) / 2, b.y1]) {
          assert.ok(
            halfAt(side, mid, y) >= (b.x1 - b.x0) / 2 + 0.22 - 1e-6,
            `${shape}: i${i} clears the outline at ${y}`,
          );
        }
      }
    }
  });

  void test("a funnel narrows, a pyramid widens, an hourglass narrows to its waist", () => {
    const widths = (shape: string) => {
      const f = run(...items(), funnel({ shape }));
      const side = rightSide(f);
      const mid = middle(f);
      // Band middles: the outline's points between its top and bottom.
      return side.slice(1, -1).map(([x]) => x - mid);
    };
    const funnelW = widths("funnel");
    for (let k = 1; k < funnelW.length; k++) {
      assert.ok(funnelW[k]! < funnelW[k - 1]!);
    }
    const pyramid = widths("pyramid");
    for (let k = 1; k < pyramid.length; k++) {
      assert.ok(pyramid[k]! > pyramid[k - 1]!);
    }
    const glass = widths("hourglass");
    assert.ok(glass[2]! < glass[1]! && glass[2]! < glass[3]!, "waist");
    assert.ok(Math.abs(glass[0]! - glass[4]!) < 1e-9, "symmetric");
  });

  void test("a width is kept when it clears the items, and widened with a warning when not", () => {
    const wide = run(...items(), funnel({ width: 14 }));
    const ink = transformBox(
      mark(wide, "f/outline").matrix,
      pathBounds(mark(wide, "f/outline").path),
    );
    assert.ok(Math.abs(ink.x1 - ink.x0 - 14) < 1e-6);
    assert.deepEqual(warnings(wide), []);
    const tight = run(...items(), funnel({ width: 2 }));
    assert.match(
      warnings(tight).join("\n"),
      /a width of 2 is too narrow for "i\d" in band \d, so the funnel is [\d.]+ wide/,
    );
    const crushed = run(...items(), funnel({ narrow: 0.05 }));
    assert.match(
      warnings(crushed).join("\n"),
      /prop "narrow": "i5" is too wide for band 5, which is narrowed to 0.05 of the widest/,
    );
  });

  void test("labels stand outside the outline, with a bracket along a run", () => {
    const f = run(
      ...items(),
      funnel({
        labels: [
          { text: "Introduction", items: ["i1", "i2"] },
          { text: "Results", items: "i4", side: "left", name: "results" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    const outline = transformBox(
      mark(f, "f/outline").matrix,
      pathBounds(mark(f, "f/outline").path),
    );
    const glyphs = (prefix: string) =>
      f.marks.filter((m) => m.key.startsWith(prefix) && m.glyph !== undefined);
    const intro = glyphs("f/label1/text").map((m) =>
      transformBox(m.matrix, pathBounds(m.path)),
    );
    assert.ok(
      intro.every((b) => b.x0 > outline.x1),
      "right of it",
    );
    assert.ok(f.marks.some((m) => m.key === "f/label1/bracket"));
    const results = glyphs("f/results/text").map((m) =>
      transformBox(m.matrix, pathBounds(m.path)),
    );
    // Beside its own band, where the outline is narrow.
    const side = rightSide(f);
    const mid = middle(f);
    assert.ok(
      results.every((b) => b.x1 < mid - halfAt(side, mid, (b.y0 + b.y1) / 2)),
      "left of it",
    );
    assert.ok(Math.max(...results.map((b) => b.x1)) > outline.x0, "close");
    assert.ok(!f.marks.some((m) => m.key === "f/results/bracket"));
    // The layout's box holds its labels, so nothing placed beside it
    // lands on them.
    const box = f.nodes.get("f")!.box;
    assert.ok(box.x1 >= Math.max(...intro.map((b) => b.x1)) - 0.05);
    assert.ok(box.x0 <= Math.min(...results.map((b) => b.x0)) + 0.05);
  });

  void test("mistakes are named for the author", () => {
    const unknown = run(
      ...items(),
      funnel({ labels: [{ text: "x", items: ["i1", "i9"] }] }),
    );
    assert.match(
      errors(unknown).join("\n"),
      /the label "x" names "i9", which is not one of the funnel's items/,
    );
    const apart = run(
      ...items(),
      funnel({ labels: [{ text: "x", items: ["i1", "i3"] }] }),
    );
    assert.match(errors(apart).join("\n"), /not next to each other/);
    const count = run(...items(), funnel({ widths: [1, 0.5] }));
    assert.match(
      errors(count).join("\n"),
      /"widths" gives 2 widths for 5 items; give one per item, top to bottom/,
    );
  });

  void test("each band is a part that lights its item, and arrives with it", () => {
    const f = evaluateScene(
      {
        name: "t",
        nodes: [...items(), funnel({})],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.deepEqual(f.nodes.get("f")!.groups?.band2, ["i2"]);
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "One two three four five." },
        {
          add: [...items(), funnel({})],
          at: ["One", "two", "three", "four", "five"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    const staged = folded.cues.at(-1)!.stagger!.items;
    assert.ok(
      staged.some((group) => group.includes("f.band3")),
      JSON.stringify(staged),
    );
  });
});
