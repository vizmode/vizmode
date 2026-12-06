import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { resolveEdits } from "../src/library.ts";

const SOURCES = {
  Lockstitch: [
    "const LABELS = {",
    '  needle: { t: "needle", at: [-1.3, 2.3] },',
    '  eye: { t: "eye", at: [1.0, 0.85] },',
    "};",
    'const UP = "gold";',
    'const LO = "teal";',
  ].join("\n"),
};

function errorsOf(r: ReturnType<typeof resolveEdits>): string[] {
  assert.ok("errors" in r, "expected the edits to be refused");
  return r.errors;
}

void suite("edits to a committed component", () => {
  void test("apply in order, each to the source the one before left", () => {
    const r = resolveEdits(
      {
        Lockstitch: {
          edits: [
            { old: "at: [-1.3, 2.3]", new: "at: [-1.6, 2.3]" },
            { old: "[-1.6, 2.3]", new: "[-1.6, 2.5]" },
          ],
        },
        Dial: "export default 1;",
      },
      SOURCES,
    );
    assert.ok("library" in r);
    const lib = r.library as Record<string, string>;
    assert.match(
      lib.Lockstitch!,
      /needle: \{ t: "needle", at: \[-1\.6, 2\.5\] \}/,
    );
    assert.equal(lib.Dial, "export default 1;", "whole sources pass through");
    assert.deepEqual(r.edited, ["Lockstitch"]);
  });

  void test("refuse an old text that is missing, and say when only its spacing differs", () => {
    const [missing] = errorsOf(
      resolveEdits(
        { Lockstitch: { edits: [{ old: "PURPLE", new: "x" }] } },
        SOURCES,
      ),
    );
    assert.equal(
      missing,
      `library.Lockstitch.edits[0]: "old" is not in Lockstitch's source. scene_library with "name": "Lockstitch" shows the committed source`,
    );
    const [spaced] = errorsOf(
      resolveEdits(
        {
          Lockstitch: {
            edits: [
              { old: 'UP = "gold"', new: 'UP = "orange"' },
              { old: 'const  LO = "teal";', new: "" },
            ],
          },
        },
        SOURCES,
      ),
    );
    assert.match(
      spaced!,
      /^library\.Lockstitch\.edits\[1\]: "old" is not in Lockstitch's source as edit 0 leaves it; it is there with different spacing or line breaks, so copy it exactly/,
    );
  });

  void test("refuse an old text that occurs more than once", () => {
    const [twice] = errorsOf(
      resolveEdits(
        { Lockstitch: { edits: [{ old: "const", new: "let" }] } },
        SOURCES,
      ),
    );
    assert.equal(
      twice,
      `library.Lockstitch.edits[0]: "old" occurs 3 times in Lockstitch's source; include more of the code around it, so it names one place`,
    );
  });

  void test("refuse edits to a component the session does not have, naming those it has", () => {
    const [none] = errorsOf(
      resolveEdits({ Dial: { edits: [{ old: "a", new: "b" }] } }, SOURCES),
    );
    assert.equal(
      none,
      `library.Dial: edits change a committed component, and this session has no Dial (its components: Lockstitch); send its whole source as a string`,
    );
  });

  void test("say what an edit looks like when it is malformed", () => {
    const errors = errorsOf(
      resolveEdits(
        {
          Lockstitch: { edits: [{ old: "", new: "x" }] },
          Other: { patch: "x" },
          Third: { edits: [{ from: "a", to: "b" }] },
        },
        { ...SOURCES, Third: "a" },
      ),
    );
    assert.deepEqual(errors, [
      `library.Lockstitch.edits[0]: "old" is empty; give the text to replace, enough of it to occur once`,
      `library.Other: give the whole TypeScript source as a string, or {"edits": [{"old": "exact text", "new": "its replacement"}, …]} to change the committed Other`,
      `library.Third.edits[0]: {"old": "exact text of the source", "new": "what replaces it"}`,
    ]);
  });
});
