import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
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
    // In words a model may read; resvg's own, which name its source
    // files, are the error's cause, for the error log.
    await assert.rejects(r.png(await fs.readFile(PANIC, "utf8")), (err) => {
      assert.ok(err instanceof Error);
      assert.match(
        err.message,
        /^the picture could not be drawn: the renderer failed on this scene\./,
      );
      assert.doesNotMatch(err.message, /panicked|\.rs:\d/);
      assert.match(
        String((err.cause as Error).message),
        /panicked at|RuntimeError: unreachable/,
      );
      return true;
    });
    const png = await r.png(SMALL);
    assert.deepEqual([...png.slice(1, 4)], [0x50, 0x4e, 0x47], "a PNG");
  });

  void test("replaces a child whose resvg grew large, once nothing is in hand", async () => {
    const r = new ResvgRasterizer();
    try {
      await r.png(SMALL);
      const first = r.pid;
      await r.png(SMALL);
      assert.equal(r.pid, first, "a small picture keeps its child");
      // 4,500 square, 81 MB of pixels: resvg's memory grows past 64 MB.
      await r.png(
        `<svg xmlns="http://www.w3.org/2000/svg" width="4500" height="4500"><rect width="4500" height="4500" fill="teal"/></svg>`,
      );
      assert.equal(r.pid, undefined, "the large picture's child is gone");
      await r.png(SMALL);
      assert.notEqual(r.pid, first);
    } finally {
      r.close();
    }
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

  void test("holds its memory however many pictures it draws, however many arrive at once", async () => {
    // Frames of a 1080p video, 8 MB of pixels each, 30 asked for at
    // once, as a video's export asks ahead. Drawn one at a time, each
    // sent before the next, the child peaked at 271 MB; drawn as they
    // came, it held all 30 until the burst was done, 781 MB
    // (notebooks/ci.md, "resvg's memory").
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#202020"/><circle cx="960" cy="540" r="400" fill="#58a6e8"/></svg>';
    const BOUND_MB = 400;
    const r = new ResvgRasterizer();
    try {
      let peak = 0;
      for (let burst = 0; burst < 4; burst++) {
        const drawn = await Promise.all(
          Array.from({ length: 30 }, () => r.pixels(svg)),
        );
        assert.equal(drawn[29]!.length, 1920 * 1080 * 4);
        const rss =
          Number(
            execFileSync("ps", ["-o", "rss=", "-p", String(r.pid)], {
              encoding: "utf8",
            }).trim(),
          ) / 1024;
        peak = Math.max(peak, rss);
        assert.ok(
          rss < BOUND_MB,
          `after ${(burst + 1) * 30} pictures the child holds ${Math.round(rss)} MB`,
        );
      }
      console.log(`rasterizer child: peak ${Math.round(peak)} MB`);
    } finally {
      r.close();
    }
  });
});
