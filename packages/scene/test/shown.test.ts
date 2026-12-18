import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { encode } from "../scripts/anatomy.ts";
import { LEAST_SHARE, shownShares, tooSmall } from "../scripts/shown.ts";
import { readSpecs } from "../scripts/specs.ts";
import type { Figure, FigureDrawing } from "../src/atlas.ts";

const DIR = new URL("../anatomy/figures/", import.meta.url);

/** A drawing of squares, each part its key and its squares' corner and side. */
function squares(
  parts: readonly { key: string; at: [number, number, number][] }[],
): FigureDrawing {
  const loop = ([x, y, side]: [number, number, number]) =>
    encode([
      [x, y],
      [x + side, y],
      [x + side, y + side],
      [x, y + side],
    ]);
  return {
    width: 100,
    height: 100,
    parts: parts.map(({ key, at }) => ({
      key,
      fma: [],
      d: at.map(loop),
      shadow: [],
      light: [],
    })),
  };
}

void suite("what a reader can see of a figure", () => {
  void test("a part shows what no later part covers, less its holes", () => {
    const shows = shownShares(
      squares([
        { key: "under", at: [[0, 0, 40]] },
        { key: "over", at: [[0, 0, 20]] },
        {
          key: "ring",
          at: [
            [50, 50, 30],
            [60, 60, 10],
          ],
        },
        { key: "gone", at: [[5, 5, 10]] },
        { key: "cover", at: [[0, 0, 20]] },
      ]),
    );
    for (const [key, share] of [
      ["under", 0.12],
      ["over", 0],
      ["ring", 0.08],
      ["gone", 0],
      ["cover", 0.04],
    ] as const) {
      assert.ok(Math.abs(shows.get(key)! - share) < 1e-9, key);
    }
  });

  void test("a part seen on one side is not too small", () => {
    const [big, small] = [40, 1].map((side) =>
      squares([
        { key: "a", at: [[0, 0, side]] },
        { key: "b", at: [[50, 50, 1]] },
      ]),
    ) as [FigureDrawing, FigureDrawing];
    assert.ok(1 / 100 ** 2 < LEAST_SHARE);
    assert.deepEqual([...tooSmall([small, big])], ["b"]);
    assert.deepEqual([...tooSmall([small])], ["a", "b"]);
  });

  void test("every figure offers what a reader can see, and no more", () => {
    const specs = new Map(readSpecs().map((s) => [s.name, s.spec]));
    for (const file of fs.readdirSync(DIR)) {
      const { name, parts, body, standing } = JSON.parse(
        fs.readFileSync(new URL(file, DIR), "utf8"),
      ) as Figure;
      // A retired figure is offered to none, and stays as it is pinned.
      if (standing === "retired") {
        continue;
      }
      const small = tooSmall([
        body,
        ...(body.left === undefined ? [] : [body.left]),
      ]);
      const told = specs.get(name)?.parts.filter((p) => p.offered === false);
      const held = new Set([...small, ...(told ?? []).map((p) => p.key)]);
      for (const part of parts) {
        assert.equal(
          part.offered === false,
          held.has(part.key),
          `${name}.${part.key}`,
        );
      }
    }
  });
});
