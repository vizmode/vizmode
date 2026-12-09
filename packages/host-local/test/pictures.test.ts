/**
 * Pictures large enough to judge text by: a region of a still or a
 * check enlarged to the picture's width, and sheets two to a row.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { Session, cropSvg, regionProblem } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-pictures-"));

/** A PNG's width and height, from its header. */
function size(png: Uint8Array): [number, number] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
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
    const checked = await s.check(
      { script: [{ say: "Again." }] },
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
});
