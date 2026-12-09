/**
 * The readout's boxes are the boxes the check measures: where a node's
 * ink is drawn, not its layout box. A Table's layout box reaches below
 * its last row's words, so it read past the captions' line while the
 * check, measuring ink, said nothing, and the other way round.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { Scene } from "@vizmode/scene";
import {
  FONT_FILES,
  STANDARD_COMPONENTS,
  createShaper,
  evaluateScene,
  formatIssue,
} from "@vizmode/scene";
import { snapshot } from "../src/snapshot.ts";

const fonts = new URL("../../scene/fonts/", import.meta.url);
const shaper = await createShaper({
  loadMathEngine: () => import("@vizmode/scene/math-engine"),
  fonts: Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, file]) => [
      face,
      new Uint8Array(fs.readFileSync(new URL(file, fonts))),
    ]),
  ),
});

function tableAt(y: number): Scene {
  return {
    name: "t",
    params: {},
    camera: {},
    nodes: [
      {
        id: "t",
        use: "Table",
        props: {
          columns: ["A", "B"],
          rows: [
            ["one", "two"],
            ["three", "four"],
          ],
        },
        place: { center: [0, y] },
      },
    ],
  };
}

function read(scene: Scene): { box: string; warnings: string[] } {
  const frame = evaluateScene(scene, STANDARD_COMPONENTS, shaper);
  const text = snapshot({
    scene,
    frame,
    beat: "b1",
    beats: 1,
    library: { version: 0, sources: {}, compiled: {} },
    events: [],
  });
  const box = /^ {2}t +.*· box (\S+)/m.exec(text)?.[1] ?? "";
  return {
    box,
    warnings: frame.issues
      .filter((i) => i.severity === "warning")
      .map(formatIssue),
  };
}

void suite("the readout's boxes", () => {
  void test("give where a node is drawn, the box the check holds to the captions", () => {
    // Its layout box ends at -3.51, past the captions' line at -3.4, by
    // the room under its last row; its words end at -3.3, clear of it.
    const clear = read(tableAt(-2.6));
    assert.equal(clear.box, "-1,-3.3..1,-1.9");
    assert.deepEqual(clear.warnings, []);
    // Lower, its words reach under the line, and both say so.
    const under = read(tableAt(-2.8));
    assert.equal(under.box, "-1,-3.5..1,-2.1");
    assert.match(
      under.warnings.join("\n"),
      /node "t": sits [\d.]+ from the bottom of the view, where the captions cover it; leave at least 1.1/,
    );
  });
});
