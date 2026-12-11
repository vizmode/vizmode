import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "@vizmode/scene/fold";
import { beatText, editBeat, placeIn, resolvePatch } from "../src/patch.ts";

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
        `edits[1]: {"old": "exact text of b1's JSON", "new": "what replaces it"}, with "step": 3 to match only in step 3 or "all": true to change every place "old" occurs; or {"step": 3, "remove": true} to take step 3 out`,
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

/** A beat with two steps that say the same, as a bill read twice. */
const TWICE: Beat = {
  script: [
    { say: "A bill is read." },
    { add: { id: "a", use: "Box", props: { label: "vote" } }, at: "bill" },
    { say: "Then it is read again." },
    { set: "a", props: { color: "teal" } },
    { say: "And once more." },
    { set: "a", props: { color: "teal" } },
  ],
};

function patchTwice(edits: unknown[]) {
  return resolvePatch(
    { replace: "b1", edits },
    [{ id: "b1", beat: TWICE }],
    (id) => `replace: there is no beat "${id}"`,
  );
}

function scriptOf(r: ReturnType<typeof patch>): unknown[] {
  assert.ok("input" in r, "errors" in r ? r.errors.join("\n") : "");
  return (r.input as { script: unknown[] }).script;
}

void suite("edits to one step", () => {
  void test("tell two steps that say the same apart by step, counted from 1", () => {
    const script = scriptOf(
      patchTwice([{ step: 6, old: '"color": "teal"', new: '"color": "red"' }]),
    );
    assert.deepEqual(script, [
      ...TWICE.script.slice(0, 5),
      { set: "a", props: { color: "red" } },
    ]);
  });

  void test("name the steps an old text matches in, and say to add step", () => {
    assert.deepEqual(
      errorsOf(patchTwice([{ old: '"color": "teal"', new: '"color": "red"' }])),
      [
        `edits[0]: "old" occurs 2 times in b1's JSON: in step 4 (props.color); step 6 (props.color); add "step": 4 or "step": 6 to the edit to say which, or give "all": true to change every one`,
      ],
    );
    // Twice in one step, "step" alone does not say which.
    assert.deepEqual(
      errorsOf(
        patch({
          replace: "b1",
          edits: [{ step: 2, old: '"width":2.4', new: "" }],
        }),
      ),
      [
        `edits[0]: "old" occurs 2 times in step 2 of b1's JSON: in step 2 (node "r1", props.width); step 2 (node "r2", props.width); include more of the text around it, so it names one place, or give "all": true to change every one`,
      ],
    );
  });

  void test("say where an old text is when the step named lacks it", () => {
    assert.deepEqual(
      errorsOf(patchTwice([{ step: 5, old: '"color": "teal"', new: "" }])),
      [
        `edits[0]: "old" is not in step 5 of b1's JSON. "old" is in steps 4 and 6; "step" counts from 1, as the beat stood before this call. scene_get with "beat": "b1" shows it as committed`,
      ],
    );
  });

  void test("remove a step, its comma with it, first, middle or last", () => {
    assert.deepEqual(
      scriptOf(patchTwice([{ step: 1, remove: true }])),
      TWICE.script.slice(1),
    );
    assert.deepEqual(scriptOf(patchTwice([{ step: 3, remove: true }])), [
      ...TWICE.script.slice(0, 2),
      ...TWICE.script.slice(3),
    ]);
    assert.deepEqual(
      scriptOf(patchTwice([{ step: 6, remove: true }])),
      TWICE.script.slice(0, 5),
    );
    assert.deepEqual(
      scriptOf(
        patchTwice(TWICE.script.map((_, i) => ({ step: i + 1, remove: true }))),
      ),
      [],
    );
  });

  void test("count every step of one call as the beat stood before it", () => {
    // Steps 3 and 5 go; step 6 is still step 6, and step 1 still step 1.
    const script = scriptOf(
      patchTwice([
        { step: 3, remove: true },
        { step: 5, remove: true },
        { step: 6, old: '"teal"', new: '"red"' },
        { step: 1, old: '"A bill is read."', new: '"A bill."' },
      ]),
    );
    assert.deepEqual(script, [
      { say: "A bill." },
      TWICE.script[1],
      TWICE.script[3],
      { set: "a", props: { color: "red" } },
    ]);
    // An error names steps that way too, after a removal.
    assert.deepEqual(
      errorsOf(
        patchTwice([
          { step: 1, remove: true },
          { old: '"color": "teal"', new: '"color": "red"' },
        ]),
      ),
      [
        `edits[1]: "old" occurs 2 times in b1's JSON as edit 0 leaves it: in step 4 (props.color); step 6 (props.color); add "step": 4 or "step": 6 to the edit to say which, or give "all": true to change every one`,
      ],
    );
  });

  void test("refuse an edit to a step an earlier edit removed or wrote across", () => {
    assert.deepEqual(
      errorsOf(
        patchTwice([
          { step: 6, remove: true },
          { step: 6, old: '"teal"', new: '"red"' },
        ]),
      ),
      [
        `edits[1]: edit 0 removes step 6, so nothing of it is left to change; leave this edit out, or put it before edit 0`,
      ],
    );
    assert.deepEqual(
      errorsOf(
        patchTwice([
          {
            old: '{"say":"And once more."}, {"set"',
            new: '{"say":"And again."}, {"set"',
          },
          { step: 6, old: '"teal"', new: '"red"' },
        ]),
      ),
      [
        `edits[1]: edit 0 writes across an edge of step 6, so step 6 has no bounds left to match in; keep edit 0 within one step, or give this edit without "step"`,
      ],
    );
  });

  void test("say what a step edit needs when it is malformed", () => {
    assert.deepEqual(
      errorsOf(
        patchTwice([
          { step: 1, old: "a", new: "b" },
          { step: 0, remove: true },
        ]),
      ),
      [
        `edits[1]: "step" is a step's number, counted from 1 as errors and pictures count them, such as "step": 3; got 0`,
      ],
    );
    assert.deepEqual(errorsOf(patchTwice([{ step: 7, old: "a", new: "b" }])), [
      `edits[0]: "step": 7, but b1 has 6 steps; steps count from 1, as the beat stood before this call`,
    ]);
    const lone = `"remove": true takes a whole step out, and comes with "step" alone: {"step": 3, "remove": true}; to change a step's text, give "old" and "new" with "step"`;
    assert.deepEqual(
      errorsOf(
        patchTwice([
          { step: 2, remove: true, old: "a", new: "" },
          { remove: true },
        ]),
      ),
      [`edits[0]: ${lone}`, `edits[1]: ${lone}`],
    );
    assert.deepEqual(
      editBeat('{"script": "none"}', [{ step: 1, remove: true }], {
        beat: "draft d000001",
        what: "draft d000001's JSON",
        read: "",
      }),
      {
        errors: [
          `edits[0]: "step" names a step of the beat's "script", and draft d000001 has no list of steps`,
        ],
      },
    );
  });
});
