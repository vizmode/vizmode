/**
 * Pictures large enough to judge text by: a region of a still or a
 * check enlarged to the picture's width, or to each tile's in a sheet,
 * and sheets two to a row.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { inflateSync } from "node:zlib";
import { Session, cropSvg, regionProblem } from "@vizmode/core";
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
  void test("a region is cropped from the picture and enlarged to its width", () => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="0 0 1600 900"><rect/></svg>`;
    assert.equal(
      cropSvg(svg, [0, 0, 8, 4.5]),
      `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900" viewBox="800 0 800 450"><rect/></svg>`,
    );
    assert.match(
      cropSvg(svg, [-8, -4.5, 0, 4.5]),
      /width="1600" height="1800" viewBox="0 0 800 900"/,
    );
    assert.match(regionProblem([1, 0, 0, 1]) ?? "", /each right of and above/);
    assert.match(regionProblem([0, 0, 9, 1]) ?? "", /within the frame/);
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

  void test("a draft's sheet, at words or swept, draws the region in each tile", async () => {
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
    for (const ask of [{ at: ["appear"] }, { sweep: { k: [1, 2] } }]) {
      const whole = await s.draft(
        { ...beat, ...ask, draft: true },
        { width: 1600 },
      );
      const part = await s.draft(
        { ...beat, ...ask, draft: true },
        { width: 1600, region },
      );
      assert.ok(whole.ok && part.ok, JSON.stringify(ask));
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
