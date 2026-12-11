/**
 * Pictures large enough to judge text by: a region of a still or a
 * check enlarged to the picture's width, or to each tile's in a sheet,
 * and sheets two to a row.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { inflateSync } from "node:zlib";
import { Session, regionProblem, toModel } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-pictures-");

/** A PNG's width and height, from its header. */
function size(png: Uint8Array): [number, number] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
}

/**
 * A PNG's top-left pixel as [r, g, b]. The first pixel of the first row
 * is stored as it is whatever that row's filter, since it has nothing to
 * its left or above.
 */
function firstPixel(png: Uint8Array): [number, number, number] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const idat: Uint8Array[] = [];
  for (let at = 8; at < png.byteLength;) {
    const length = v.getUint32(at);
    const type = String.fromCharCode(...png.subarray(at + 4, at + 8));
    if (type === "IDAT") {
      idat.push(png.subarray(at + 8, at + 8 + length));
    }
    at += 12 + length;
  }
  const rows = inflateSync(Buffer.concat(idat));
  return [rows[1]!, rows[2]!, rows[3]!];
}

const BEAT = {
  script: [
    { say: "Small words in a corner." },
    {
      add: {
        id: "note",
        use: "Text",
        props: { text: "fine print", size: 0.25 },
        place: { at: "topRight" },
      },
    },
  ],
};

void suite("pictures to judge text by", () => {
  void test("a region must lie in the frame, each side past the one before", () => {
    assert.match(regionProblem([1, 0, 0, 1]) ?? "", /each right of and above/);
    assert.match(regionProblem([0, 0, 9, 1]) ?? "", /within the frame/);
    assert.equal(regionProblem([0, 0, 8, 4.5]), undefined);
  });

  // A Sun at the left and a region at the right once panicked resvg
  // (#214): the Sun's glow was written for the whole frame, far outside
  // the region, and the region only narrowed the picture's viewBox.
  void test("a region far from a Sun, or close beside it, draws, alone and in sheets", async () => {
    const id = "pictures-sun";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
      }),
    );
    const beat = {
      params: { k: { value: 1 } },
      script: [
        { say: "A sun rises on the left." },
        {
          add: [
            {
              id: "sun",
              use: "Sun",
              props: { r: 1 },
              place: { at: "left", margin: 1 },
            },
            {
              id: "note",
              use: "Text",
              props: { text: "fine print", size: 0.25 },
              place: { at: "topRight" },
            },
          ],
          at: "rises",
        },
      ],
    };
    const r = await s.submit(beat);
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    for (const region of [
      [6, 3, 8, 4.5],
      [4, -1, 6, 1],
      [7.5, 4, 8, 4.5],
      [-4.8, -0.3, -4.2, 0.3],
    ] as const) {
      const still = await s.frame({ width: 1280, region });
      assert.equal(size(still.png)[0], 1280, JSON.stringify(region));
    }
    const region = [6, 3, 8, 4.5] as const;
    // Two tiles of 797 a row; the region, 2 by 1.5, is 597 tall in each,
    // and a label under each, 56.
    const swept = await s.frame({ sweep: { k: [1, 2] }, region });
    assert.deepEqual(size(swept.png), [1600, 597 + 56]);
    const d = await s.draft(
      { ...beat, replace: "b1", draft: true },
      { width: 1600, region },
    );
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    for (const ask of [{}, { at: ["rises"] }, { sweep: { k: [1, 2] } }]) {
      await s.frame({ beat: d.draft!.id, ...ask, width: 1600, region });
    }
  });

  void test("a picture the renderer fails on is an error for the model, naming it and its region", async () => {
    const id = "pictures-undrawn";
    const faults: string[] = [];
    const host = localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
      fault: (line) => faults.push(line),
    });
    const s = await Session.open(id, {
      ...host,
      // As the local rasterizer rejects when resvg panics in its process.
      rasterizer: {
        png: () =>
          Promise.reject(
            new Error(
              "the picture could not be drawn: the renderer failed on this scene",
              {
                cause: new Error(
                  "resvg: panicked at /Users/runner/.cargo/git/checkouts/resvg/crates/resvg/src/geom.rs:27:61:",
                ),
              },
            ),
          ),
      },
    });
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const region = [6, 3, 8, 4.5] as const;
    const said = (err: unknown): string => {
      assert.ok(err instanceof Error);
      // In the model's words, whatever tool says it (faults.ts's toModel).
      const text = toModel(err, "drawing the frame", host);
      assert.equal(text, err.message);
      assert.doesNotMatch(text, /panicked|geom\.rs|\.rs:\d|\bat \//);
      return text;
    };
    await assert.rejects(s.frame({ region }), (err) => {
      assert.match(
        said(err),
        /^the picture of b1 at its end, after all 2 steps, region \[6, 3, 8, 4\.5\], could not be drawn: the renderer failed on it, a fault in VizMode and not in the scene\. Nothing was changed\. Draw another region of it, or the whole frame; if it fails again, report it with scene_feedback\.$/,
      );
      return true;
    });
    await assert.rejects(s.frame({}), (err) => {
      assert.match(
        said(err),
        /^the picture of b1 at its end.* could not be drawn: .*Draw another moment, or at another width/,
      );
      return true;
    });
    await assert.rejects(s.film({ frames: 2 }), (err) => {
      assert.match(said(err), /^the film of b1 could not be drawn/);
      return true;
    });
    const d = await s.draft(
      { ...BEAT, replace: "b1", draft: true },
      { region },
    );
    assert.equal(d.ok, false);
    assert.ok(!d.ok && d.fault === true);
    assert.match(
      d.errors.join("\n"),
      /^the draft's picture, region \[6, 3, 8, 4\.5\], could not be drawn: the renderer failed on it/,
    );
    // What the renderer said goes to the error log, for VizMode's people.
    assert.ok(
      faults.some(
        (f) =>
          /drawing the draft's picture/.test(f) && /geom\.rs:27:61/.test(f),
      ),
      faults.join("\n---\n"),
    );
  });

  void test("a still and a check draw a region, and a sheet two to a row", async () => {
    const id = "pictures";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
      }),
    );
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const whole = await s.frame({ width: 1600 });
    assert.deepEqual(size(whole.png), [1600, 900]);
    const corner = await s.frame({ width: 1600, region: [4, 2, 8, 4.5] });
    assert.deepEqual(size(corner.png), [1600, 1000]);
    const checked = await s.draft(
      { draft: true, script: [{ say: "Again." }] },
      { width: 1600, region: [0, 0, 8, 4.5] },
    );
    assert.ok(checked.ok);
    assert.deepEqual(size(checked.png), [1600, 900]);
    // Two to a row, each frame is half the sheet's width.
    const film = await s.film({ frames: 4, columns: 2, width: 1600 });
    const [w] = size(film.png);
    assert.equal(w, 1600);
    const narrow = await s.film({ frames: 4, width: 1600 });
    assert.ok(
      size(film.png)[1] > size(narrow.png)[1],
      "two to a row is taller",
    );
  });

  void test("a draft's sheet at words or swept, drawn by scene_frame, draws the region in each tile", async () => {
    const id = "pictures-sheet";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
      }),
    );
    const beat = {
      ...BEAT,
      params: { k: { value: 1 } },
      script: [
        { say: "Small words appear in a corner." },
        { ...BEAT.script[1], at: "appear" },
      ],
    };
    // Two tiles side by side, 797 wide: the whole frame is 448 tall in
    // each, and the region, 4 by 2.5 of the frame, 498; a label under
    // each is 56.
    const region = [4, 2, 8, 4.5] as const;
    const d = await s.draft({ ...beat, draft: true });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    for (const ask of [{ at: ["appear"] }, { sweep: { k: [1, 2] } }]) {
      const whole = await s.frame({ beat: d.draft!.id, ...ask, width: 1600 });
      const part = await s.frame({
        beat: d.draft!.id,
        ...ask,
        width: 1600,
        region,
      });
      assert.deepEqual(size(whole.png), [1600, 448 + 56], JSON.stringify(ask));
      assert.deepEqual(size(part.png), [1600, 498 + 56], JSON.stringify(ask));
    }
    const r = await s.submit(beat);
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const swept = await s.frame({ sweep: { k: [1, 2] }, region });
    assert.deepEqual(size(swept.png), [1600, 498 + 56]);
  });

  void test("a film draws its frames in the light theme when asked", async () => {
    const id = "film-light";
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
      }),
    );
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const dark = firstPixel((await s.film({ frames: 2, width: 640 })).png);
    const light = firstPixel(
      (await s.film({ frames: 2, width: 640, light: true })).png,
    );
    assert.ok(Math.max(...dark) < 64, `dark ${dark.join(",")}`);
    assert.ok(Math.min(...light) > 192, `light ${light.join(",")}`);
  });
});
