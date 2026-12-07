import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { Beat, Library } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  FONT_FILES,
  STANDARD_COMPONENTS,
  createShaper,
  evaluateScene,
  foldBeat,
  frameToSvg,
} from "@vizmode/scene";
import type { Libraries } from "../src/engine.ts";
import { inProcessEngine, jobVersions } from "../src/engine.ts";
import { validateStates } from "../src/validate.ts";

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

const libraries: Libraries = {
  library: (): Library => STANDARD_COMPONENTS,
  compiled: () => ({}),
};

const beat: Beat = {
  script: [
    { say: "A dot, then a label." },
    { add: { id: "c", use: "Dot", props: {} } },
    {
      add: {
        id: "t",
        use: "Text",
        props: { text: "label" },
        place: { beside: "c", side: "below" },
      },
      at: "label",
    },
  ],
};

void suite("engine jobs", () => {
  // The beat uses standard components only, so no module is loaded.
  const engine = inProcessEngine(shaper, { load: () => new Map() });
  const folded = foldBeat(EMPTY_SCENE, beat);

  void test("validating in process answers as validateStates does, and lists what it uses", async () => {
    assert.deepEqual(folded.issues, []);
    const checked = await engine.validate({ folded, library: 0 }, libraries);
    assert.deepEqual(checked.errors, []);
    const { standard, ...rest } = checked;
    assert.deepEqual(
      rest,
      await validateStates(folded, STANDARD_COMPONENTS, shaper),
    );
    // The standard components it uses, with the props each is given.
    assert.deepEqual(standard, { Dot: [], Text: ["text"] });
  });

  void test("a state drawn alone is the frame as evaluated", async () => {
    const drawing = await engine.draw(
      { tiles: [{ state: folded.end, library: 0 }], width: 640 },
      libraries,
    );
    const frame = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper, {
      params: {},
    });
    assert.equal(drawing.svg, frameToSvg(frame, { width: 640 }));
    assert.deepEqual(drawing.issues, [frame.issues]);
  });

  void test("moments of a beat draw as a labeled sheet", async () => {
    const drawing = await engine.draw(
      {
        chapters: [{ id: "b1", beat, library: 0, lines: [] }],
        tiles: [
          { chapter: 0, t: 0, mode: "alone" },
          { chapter: 0, t: 1, mode: "alone" },
        ],
        width: 800,
        columns: 2,
      },
      libraries,
    );
    assert.equal(drawing.issues.length, 2);
    assert.match(drawing.svg, /^<svg [^>]*width="800"/);
  });

  void test("a job names the versions it draws or checks with", () => {
    assert.deepEqual(jobVersions({ folded, library: 3 }), [3]);
    assert.deepEqual(
      jobVersions({
        chapters: [
          { id: "b1", beat, library: 2, lines: [] },
          { id: "b2", beat, library: 1, lines: [] },
        ],
        tiles: [{ state: EMPTY_SCENE, library: 4 }],
        width: 100,
      }),
      [1, 2, 4],
    );
  });
});
