/**
 * The readout gives a node's layout box, which placing and sizing go
 * by, and where it differs, the box the check measures: where its ink
 * is drawn (#194). A Table's layout box reaches below its last row's
 * words, past the captions' line while the check, measuring ink, says
 * nothing; read alone, either box misleads.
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

function read(scene: Scene): {
  box: string;
  drawn: string | undefined;
  warnings: string[];
} {
  const frame = evaluateScene(scene, STANDARD_COMPONENTS, shaper);
  const text = snapshot({
    scene,
    frame,
    beat: "b1",
    beats: 1,
    library: { version: 0, sources: {}, compiled: {} },
    events: [],
  });
  const line = /^ {2}t +.*· box (\S+)(?: \(drawn (\S+)\))?/m.exec(text);
  return {
    box: line?.[1] ?? "",
    drawn: line?.[2],
    warnings: frame.issues
      .filter((i) => i.severity === "warning")
      .map(formatIssue),
  };
}

void suite("the readout's boxes", () => {
  void test("give the layout box, and where the node is drawn, the box the check holds to the captions", () => {
    // Its layout box ends at -3.51, past the captions' line at -3.4, by
    // the room under its last row; its words end at -3.3, clear of it.
    const clear = read(tableAt(-2.6));
    assert.equal(clear.box, "-1,-3.5..1,-1.7");
    assert.equal(clear.drawn, "-1,-3.3..1,-1.9");
    assert.deepEqual(clear.warnings, []);
    // Lower, its words reach under the line, and both say so.
    const under = read(tableAt(-2.8));
    assert.equal(under.drawn, "-1,-3.5..1,-2.1");
    assert.match(
      under.warnings.join("\n"),
      /node "t": sits [\d.]+ from the bottom of the view, where the captions cover it; leave at least 1.1/,
    );
  });

  void test("give one box where what is drawn lies within 0.2 of it", () => {
    const one = read({
      name: "s",
      params: {},
      camera: {},
      nodes: [
        {
          id: "t",
          use: "Box",
          props: { label: "one box" },
          place: { center: [0, 0] },
        },
      ],
    });
    assert.match(one.box, /\.\./);
    assert.equal(one.drawn, undefined);
  });
});
