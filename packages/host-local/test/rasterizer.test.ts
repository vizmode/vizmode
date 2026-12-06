import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { suite, test } from "node:test";
import { ResvgRasterizer } from "../src/rasterizer.ts";

// Two marks from a film of a cell explainer, as the server once wrote
// them, with element opacity: resvg panics on them, aborting the process
// it runs in. scene/src/svg.ts no longer writes this, but a panic must
// never again take the server down, whatever the picture.
const PANIC = new URL("./fixtures/resvg-panic.svg", import.meta.url);
const SMALL =
  '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="5" height="5"/></svg>';

void suite("ResvgRasterizer", () => {
  void test("survives a picture that panics resvg, and draws the next one", async () => {
    const r = new ResvgRasterizer();
    await assert.rejects(
      r.png(await fs.readFile(PANIC, "utf8")),
      /the picture could not be drawn: the renderer failed on this scene \(panicked at/,
    );
    const png = await r.png(SMALL);
    assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47], "a PNG");
  });

  void test("draws each stroke cap and join the scene asks for", async () => {
    const r = new ResvgRasterizer();
    const stroke = (cap: string, join: string) =>
      r.png(
        `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><path d="M10 30 L20 10 L30 30" fill="none" stroke="black" stroke-width="8" stroke-linecap="${cap}" stroke-linejoin="${join}"/></svg>`,
      );
    const pngs = await Promise.all([
      stroke("butt", "miter"),
      stroke("round", "miter"),
      stroke("square", "miter"),
      stroke("butt", "bevel"),
    ]);
    // Each differs from the others only by the option, so honored, each
    // draws a picture of its own.
    const distinct = new Set(pngs.map((p) => Buffer.from(p).toString("hex")));
    assert.equal(distinct.size, 4);
  });
});
