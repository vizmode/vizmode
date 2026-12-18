import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { CELLS_LEAST, CELLS_MOST, MICROVILLI_MOST } from "../src/epithelium.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { markLines } from "../src/region.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, labels: string[] = []): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "e", use: "Epithelium", props, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((k) => ({ to: `e.${k}`, text: k })),
                },
              },
            ]),
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

/** A part's extent, over every mark of it. */
function box(f: Frame, key: string): { y0: number; y1: number } {
  const all = f.marks
    .filter((m) => m.node === "e" && m.key.split("/").includes(key))
    .map(markBox);
  assert.ok(all.length > 0, key);
  return {
    y0: Math.min(...all.map((b) => b.y0)),
    y1: Math.max(...all.map((b) => b.y1)),
  };
}

void suite("an epithelium", () => {
  void test("its junctions lie in their order from the free side to the base", () => {
    const f = draw({});
    assert.equal(errors(f), "");
    const order = [
      "glycocalyx",
      "tightJunctions",
      "adherensJunctions",
      "gapJunctions",
      "nuclei",
      "hemidesmosomes",
      "basalLamina",
      "reticularLamina",
      "connectiveTissue",
    ].map((k) => box(f, k));
    order.slice(1).forEach((b, i) => {
      const above = order[i]!;
      assert.ok(
        b.y0 + b.y1 < above.y0 + above.y1,
        `${i + 1}: ${b.y0 + b.y1} under ${above.y0 + above.y1}`,
      );
    });
    // The seal is whole above the belt that holds.
    assert.ok(box(f, "tightJunctions").y0 > box(f, "adherensJunctions").y1);
    // Every cell stands on the basement membrane.
    assert.ok(box(f, "membrane").y0 < box(f, "basementMembrane").y1 + 1e-6);
  });

  void test("each cell has a nucleus, and each border between two its junctions", () => {
    for (let cells = CELLS_LEAST; cells <= CELLS_MOST; cells++) {
      for (const microvilli of [0, 1, MICROVILLI_MOST]) {
        const f = draw({ cells, microvilli });
        assert.equal(errors(f), "", `${cells} ${microvilli}`);
        const lines = (key: string): number =>
          f.marks
            .filter((m) => m.key.split("/").includes(key))
            .map((m) => markLines(m).length)
            .at(0) ?? 0;
        assert.equal(lines("nuclei"), cells);
        assert.equal(lines("tightJunctions"), cells - 1);
        assert.equal(lines("microvilli"), cells * microvilli);
      }
    }
  });

  void test("what it can't draw is refused in words", () => {
    assert.match(errors(draw({ cells: 1 })), /"cells" counts .* from 2/);
    assert.match(errors(draw({ cells: 3.5 })), /to 7, not 3\.5/);
    assert.match(errors(draw({ microvilli: 40 })), /from 0 to 14, not 40/);
    assert.match(
      errors(draw({ microvilli: 0 }, ["glycocalyx"])),
      /drawn with no microvilli, so with no glycocalyx/,
    );
  });
});
