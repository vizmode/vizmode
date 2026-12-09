import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "@vizmode/scene/fold";
import { beatText, placeIn, resolvePatch } from "../src/patch.ts";

const B1: Beat = {
  library: { Gear: "export default 1;" },
  params: { s: { value: 0, min: 0, max: 1 } },
  script: [
    { say: "Two boxes, side by side." },
    {
      add: [
        { id: "r1", use: "Box", props: { label: "one", width: 2.4 } },
        { id: "r2", use: "Box", props: { label: "two", width: 2.4 } },
      ],
      at: "boxes",
    },
    { set: "r1", props: { color: "teal" }, at: "side" },
  ],
};

const BEATS = [{ id: "b1", beat: B1 }];

function patch(input: unknown) {
  return resolvePatch(
    input,
    BEATS,
    (id) => `replace: there is no beat "${id}"`,
  );
}

function errorsOf(r: ReturnType<typeof patch>): string[] {
  assert.ok("errors" in r, "expected the patch to be refused");
  return r.errors;
}

void suite("a patch to a committed beat", () => {
  void test("reads as the beat without its components, one step per line", () => {
    assert.equal(
      beatText(B1),
      [
        '{"params": {"s":{"value":0,"min":0,"max":1}},',
        ' "script": [',
        '  {"say":"Two boxes, side by side."},',
        '  {"add":[{"id":"r1","use":"Box","props":{"label":"one","width":2.4}},{"id":"r2","use":"Box","props":{"label":"two","width":2.4}}],"at":"boxes"},',
        '  {"set":"r1","props":{"color":"teal"},"at":"side"}',
        " ]}",
      ].join("\n"),
    );
  });

  void test("resolves to the whole beat, changed only where an edit changes it", () => {
    const r = patch({
      replace: "b1",
      edits: [
        { old: '"width": 2.4', new: '"width": 2', all: true },
        { old: '"at": "side"', new: '"at": "by"' },
      ],
      story: { title: "Boxes" },
    });
    assert.ok("input" in r);
    const { library: _, ...rest } = B1;
    assert.deepEqual(r.input, {
      ...rest,
      script: [
        rest.script[0],
        {
          add: [
            { id: "r1", use: "Box", props: { label: "one", width: 2 } },
            { id: "r2", use: "Box", props: { label: "two", width: 2 } },
          ],
          at: "boxes",
        },
        { set: "r1", props: { color: "teal" }, at: "by" },
      ],
      story: { title: "Boxes" },
      replace: "b1",
    });
  });

  void test("passes input without edits through as it came", () => {
    const beat = { replace: "b1", script: [] };
    assert.deepEqual(patch(beat), { input: beat });
  });

  void test("names the edit, the step and the prop when an old text is not there", () => {
    assert.deepEqual(
      errorsOf(
        patch({ replace: "b1", edits: [{ old: '"color": "teal "', new: "" }] }),
      ),
      [
        `edits[0]: "old" is not in b1's JSON. The nearest text there, in step 3 (props.color), is "\\"color\\":\\"teal\\"". scene_get with "beat": "b1" shows it as committed`,
      ],
    );
    assert.deepEqual(
      errorsOf(
        patch({
          replace: "b1",
          edits: [
            { old: '"label":"two"', new: '"label":"three"' },
            { old: '"label": "two", "width"', new: "" },
          ],
        }),
      ),
      [
        `edits[1]: "old" is not in b1's JSON as edit 0 leaves it; edit 0 changed it. The nearest text there now, in step 2 (node "r2", props.label), is "\\"label\\":\\"three\\",\\"width\\"". scene_get with "beat": "b1" shows it as committed`,
      ],
    );
  });

  void test("names every edit that misses in one answer, each against the text the edits that apply leave", () => {
    const errors = errorsOf(
      patch({
        replace: "b1",
        edits: [
          { old: '"label":"one"', new: '"label":"uno"' },
          { old: '"width": 9', new: '"width": 3' },
          { old: '"label":"one"', new: '"label":"un"' },
          { old: '"label":"two"', new: '"label":"dos"' },
          { old: '"colour"', new: '"color"' },
        ],
      }),
    );
    assert.deepEqual(
      errors.map((e) => /^edits\[(\d)\]/.exec(e)?.[1]),
      ["1", "2", "4"],
      errors.join("\n"),
    );
    assert.match(errors[1]!, /edit 0 changed it/);
  });

  void test("names every place an old text occurs, when it occurs more than once", () => {
    assert.deepEqual(
      errorsOf(
        patch({ replace: "b1", edits: [{ old: '"width":2.4', new: "" }] }),
      ),
      [
        `edits[0]: "old" occurs 2 times in b1's JSON: in step 2 (node "r1", props.width); step 2 (node "r2", props.width); include more of the text around it, so it names one place, or give "all": true to change every one`,
      ],
    );
  });

  void test("names the edit after which the beat no longer parses", () => {
    const [error] = errorsOf(
      patch({
        replace: "b1",
        edits: [
          { old: '"at":"side"', new: '"at":"by"' },
          { old: '"at":"by"}', new: '"at":"by"' },
        ],
      }),
    );
    assert.match(
      error!,
      /^edits\[1\]: after it, b1's JSON no longer parses near ".*"; check the brackets, commas and quotes of its "new"$/,
    );
  });

  void test("says what a patch needs when it is malformed", () => {
    assert.deepEqual(errorsOf(patch({ edits: [{ old: "a", new: "b" }] })), [
      `edits: they change a committed beat, so give "replace" with them, such as "replace": "b2"; to add a beat after the latest, send its whole "script" instead`,
    ]);
    assert.deepEqual(errorsOf(patch({ replace: "b7", edits: [] })), [
      'replace: there is no beat "b7"',
    ]);
    assert.deepEqual(
      errorsOf(
        patch({
          replace: "b1",
          script: [],
          params: {},
          edits: [{ old: "a", new: "b" }, { from: "a" }],
        }),
      ),
      [
        `script: send the whole "script", or "edits" to the one b1 has, not both`,
        `params: "edits" change b1's JSON, "params" included; put this change in an edit, or send the whole beat without "edits"`,
        `edits[1]: {"old": "exact text of b1's JSON", "new": "what replaces it"}, and "all": true to change every place "old" occurs`,
      ],
    );
    assert.deepEqual(errorsOf(patch({ replace: "b1", edits: [] })), [
      `edits: a list of {"old": "exact text of b1's JSON", "new": "what replaces it"}, applied in order; scene_get with "beat": "b1" shows it as committed`,
    ]);
  });

  void test("names where in a beat a character is", () => {
    const text = beatText(B1);
    assert.equal(placeIn(text, text.indexOf('"max"')), "params.s.max");
    assert.equal(placeIn(text, text.indexOf('"at":"boxes"')), "step 2 (at)");
    assert.equal(placeIn(text, text.indexOf('{"say"')), "step 1");
    assert.equal(placeIn(text, 0), undefined);
  });
});
