import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import type { Compiler } from "../src/host.ts";
import { compileLibrary, resolveEdits } from "../src/library.ts";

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
        Dial: "const x = 1;",
      },
      SOURCES,
    );
    assert.ok("library" in r);
    const lib = r.library as Record<string, string>;
    assert.match(
      lib.Lockstitch!,
      /needle: \{ t: "needle", at: \[-1\.6, 2\.5\] \}/,
    );
    assert.equal(lib.Dial, "const x = 1;", "whole sources pass through");
    assert.deepEqual(r.edited, ["Lockstitch"]);
  });

  void test("name every edit that misses at once, and say a held source, such as a carried one, is the one edited", () => {
    const errors = errorsOf(
      resolveEdits(
        {
          Lockstitch: {
            edits: [
              { old: "purple", new: "red" },
              { old: 'const UP = "gold";', new: 'const UP = "red";' },
              { old: "violet", new: "red" },
            ],
          },
        },
        SOURCES,
        {
          held: {
            sources: {
              Lockstitch: SOURCES.Lockstitch.replace("gold", "pink"),
            },
            what: (name) => `${name}'s carried source`,
            read: () => "Edits go to a carried component's source",
          },
          latest: "b3",
        },
      ),
    );
    assert.equal(errors.length, 3, errors.join("\n"));
    assert.match(
      errors[0]!,
      /^library\.Lockstitch\.edits\[0\]: "old" is not in Lockstitch's carried source\b/,
    );
    assert.match(errors[1]!, /^library\.Lockstitch\.edits\[1\]: /);
    assert.match(
      errors[2]!,
      /^library\.Lockstitch\.edits\[2\]: .*Edits go to a carried component's source/,
    );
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
      `library.Lockstitch.edits[0]: "old" is not in Lockstitch's source. Edits go to the committed source, whichever beat they come with; scene_library with "name": "Lockstitch" shows it`,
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

  void test("quote the nearest text when an old text is missing, and name the edit that changed it", () => {
    const [changed] = errorsOf(
      resolveEdits(
        {
          Lockstitch: {
            edits: [
              { old: 'LO = "teal"', new: 'LO = "green"' },
              { old: 'const LO = "teal";', new: 'const LO = "blue";' },
            ],
          },
        },
        SOURCES,
      ),
    );
    assert.equal(
      changed,
      `library.Lockstitch.edits[1]: "old" is not in Lockstitch's source as edit 0 leaves it; edit 0 changed it. The nearest text there now is "const LO = \\"green\\";". Edits go to the committed source, whichever beat they come with; scene_library with "name": "Lockstitch" shows it`,
    );
    const [typo] = errorsOf(
      resolveEdits(
        { Lockstitch: { edits: [{ old: "eye: { t: 'eye'", new: "" }] } },
        SOURCES,
      ),
    );
    assert.equal(
      typo,
      `library.Lockstitch.edits[0]: "old" is not in Lockstitch's source. The nearest text there is "eye: { t: \\"eye\\"". Edits go to the committed source, whichever beat they come with; scene_library with "name": "Lockstitch" shows it`,
    );
  });

  void test("change every place an old text occurs when all are asked for", () => {
    const r = resolveEdits(
      { Lockstitch: { edits: [{ old: "const", new: "let", all: true }] } },
      SOURCES,
    );
    assert.ok("library" in r);
    assert.equal(
      (r.library as Record<string, string>).Lockstitch!.match(/\blet\b/g)
        ?.length,
      3,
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
      `library.Lockstitch.edits[0]: "old" occurs 3 times in Lockstitch's source; include more of the code around it, so it names one place, or give "all": true to change every one`,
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
      `library.Third.edits[0]: {"old": "exact text of the source", "new": "what replaces it"}, and "all": true to change every place "old" occurs`,
    ]);
  });
});

void suite("a session's own component names", () => {
  const compiler: Compiler = {
    compile: (_name, source) => Promise.resolve({ code: source }),
  };

  void test("may take a retired standard name, never an offered one", async () => {
    const own = await compileLibrary(
      { Dog: "const x = 1;" },
      undefined,
      compiler,
      STANDARD_COMPONENTS,
    );
    assert.ok("version" in own, JSON.stringify(own));
    assert.equal(own.version.sources.Dog, "const x = 1;");
    const taken = await compileLibrary(
      { Quadruped: "const x = 1;" },
      undefined,
      compiler,
      STANDARD_COMPONENTS,
    );
    assert.deepEqual(taken, {
      errors: [
        `library Quadruped: "Quadruped" is a standard component; give yours another name`,
      ],
    });
  });
});
