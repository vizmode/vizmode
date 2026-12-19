/**
 * scene_guide's search (search.ts): every component found by its name
 * with its every prop, the sections that answer a few words ranked
 * first, answers within their cap, and the searches models wrote in the
 * manual eval answered (notebooks/authoring.md, 2026-12-12).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS, offered } from "@vizmode/scene";
import { guidePageFor } from "../src/guides.ts";
import { manual } from "../src/primer.ts";
import { SEARCH_BUDGET, searchGuides } from "../src/search.ts";
import { signature } from "../src/signature.ts";

const theManual = manual(STANDARD_COMPONENTS);
const search = (q: string) => searchGuides(q, theManual, STANDARD_COMPONENTS);

/** The [page › section] headings of an answer's sections, in order. */
const headings = (answer: string): string[] =>
  [...answer.matchAll(/^\[([^\]\n]+)\]$/gm)].map((m) => m[1]!);

void suite("search", () => {
  void test("every component is found by its name, first, with its every prop and where it is taught", () => {
    for (const name of offered(STANDARD_COMPONENTS)) {
      const answer = search(name);
      const page = guidePageFor(name) ?? "manual";
      assert.equal(headings(answer)[0], `${page} › ${name}`, name);
      assert.ok(
        answer.includes(signature(name, STANDARD_COMPONENTS.get(name)!)),
        `${name}: its whole reference`,
      );
      if (page !== "manual") {
        assert.match(
          answer,
          new RegExp(
            `\\n\\((taught in ${page.split("/")[0]}[^›\\n]* › [A-Z]|taught on ${page})`,
          ),
          name,
        );
      }
    }
    // Any case, beside words that only ask for its reference.
    assert.equal(headings(search("dial props"))[0], "stages › Dial");
    assert.equal(headings(search("callouts"))[0], "diagrams/labels › Callouts");
  });

  void test("a name gives its reference and the section teaching it, whole, past the cap; several names each, in the order asked", () => {
    assert.deepEqual(headings(search("Dial")).slice(0, 2), [
      "stages › Dial",
      "stages › A CYCLE THAT REPEATS",
    ]);
    const callouts = search("Callouts");
    assert.deepEqual(headings(callouts), [
      "diagrams/labels › Callouts",
      "diagrams/labels › LABELING PARTS",
    ]);
    assert.ok(callouts.length > SEARCH_BUDGET);
    assert.deepEqual(headings(search("Callouts Dial")).slice(0, 4), [
      "diagrams/labels › Callouts",
      "diagrams/labels › LABELING PARTS",
      "stages › Dial",
      "stages › A CYCLE THAT REPEATS",
    ]);
  });

  void test("a section whose heading answers the words ranks first", () => {
    const first = (q: string) => headings(search(q))[0];
    assert.equal(
      first("label the parts of a drawing"),
      "diagrams/labels › LABELING PARTS",
    );
    assert.equal(first("pronounce"), "code › SAYING CODE");
    assert.equal(first("animate a param"), "motion › ANIMATING");
    // The word alone, against longer headings that mention it.
    assert.match(first("params")!, / › PARAMS$/);
    assert.match(first("layout")!, / › LAYOUT$/);
    assert.equal(first("camera zoom"), "motion › CAMERA");
    assert.equal(first("text over lines"), "diagrams/labels › TEXT OVER LINES");
    assert.equal(
      first("a node riding along a path"),
      "motion › RIDING ANOTHER NODE'S PATH",
    );
  });

  void test("an example's words make no word commoner: sixty more drawings move no answer", () => {
    const drawings = Array.from(
      { length: 60 },
      (_, i) => `

DRAWING ${String.fromCharCode(65 + (i % 26), 65 + Math.floor(i / 26))}X
It draws a thing, and counts its steps.
  {"add": {"id": "d", "use": "Thing", "props": {"step": {"$": "s"}}}}
  {"animate": "s", "from": 0, "to": 2, "over": "line"}
`,
    );
    const more = theManual + drawings.join("");
    for (const q of ["animate a param", "params", "camera zoom", "layout"]) {
      assert.equal(
        headings(searchGuides(q, more, STANDARD_COMPONENTS))[0],
        headings(search(q))[0],
        q,
      );
    }
  });

  void test("an answer is whole sections up to its cap, the best always, and names the next", () => {
    for (const q of [
      "animate a param over a line",
      "label the parts of a drawing",
      "a wheel that turns",
    ]) {
      const answer = search(q);
      const sections = headings(answer);
      assert.ok(sections.length >= 1 && sections.length <= 6, q);
      const body = answer.slice(
        answer.indexOf("\n\n["),
        answer.indexOf("\nAlso matching:") === -1
          ? undefined
          : answer.indexOf("\nAlso matching:"),
      );
      // Over the cap only when the best section alone is.
      if (sections.length > 1) {
        assert.ok(
          body.length <= SEARCH_BUDGET + 2 * sections.length,
          `${q}: ${body.length}`,
        );
      }
    }
    // The best section is given whole even when it is over the cap.
    const labels = search("label the parts of a drawing");
    assert.match(
      labels,
      /\nAlso matching: [^\n]*diagrams\/labels › PARTS OF A NODE/,
    );
    assert.ok(labels.length > SEARCH_BUDGET);
    assert.equal(headings(labels).length, 1);
  });

  void test("nothing found says so and lists the guides", () => {
    const answer = search("zzqx");
    assert.match(answer, /^Nothing in the manual or the guides matches "zzqx"/);
    assert.match(answer, /\n {2}diagrams: /);
    assert.match(answer, /diagrams\/sequence/);
    assert.equal(headings(answer).length, 0);
  });

  void test("it is the same answer every time", () => {
    assert.equal(search("make it pulse"), search("make it pulse"));
  });

  void test("the searches models wrote in the manual eval find what they asked for", () => {
    // Each a search Sonnet 5.5 wrote before its first beat, and words of
    // the section that answers it.
    const asked: readonly (readonly [string, string])[] = [
      ["clock param continuous motion that keeps running", "motion › CLOCKS"],
      ["Dots labeled points props show ripple", "diagrams/labels › Dots"],
      ["Icon names laptop server lock", "figures/things › THINGS AND SIGNS"],
      ["new scene transition zoom through a node", "motion › DRILLING DOWN"],
      ["Plot points color label named points lines tangent", "math › Plot"],
      ["UnitChart", "diagrams/counts › COUNTS AS UNITS"],
      ["Timeline", "stages › A HISTORY, ONE DATE AT A TIME"],
    ];
    for (const [q, section] of asked) {
      assert.ok(
        headings(search(q)).includes(section),
        `"${q}" gives ${section}`,
      );
    }
  });
});
