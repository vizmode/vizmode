/**
 * Reading part of a component's source (scene_library's "lines" and
 * "find"), and the mark that tells one source from another.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { lineCount, sourceHash } from "../src/library.ts";
import { sourcePart } from "../src/tools.ts";

const SOURCE = [
  'import { component, z, circle } from "vizmode";',
  "const R = 1;",
  "export default component({",
  "  props: z.object({}),",
  '  render: () => circle(R, { key: "rim" }),',
  "});",
].join("\n");

void suite("part of a source", () => {
  void test("a mark is short, the same for the same source, and different for another", () => {
    assert.match(sourceHash(SOURCE), /^#[0-9a-f]{8}$/);
    assert.equal(sourceHash(SOURCE), sourceHash(SOURCE.slice(0)));
    assert.notEqual(sourceHash(SOURCE), sourceHash(SOURCE.replace("1;", "2;")));
    assert.equal(lineCount(SOURCE), 6);
  });

  void test("lines from and to, numbered, under the mark", () => {
    assert.equal(
      sourcePart("Disc", SOURCE, [2, 3], undefined),
      `Disc ${sourceHash(SOURCE)}, 6 lines; lines 2 to 3:\n   2| const R = 1;\n   3| export default component({`,
    );
    assert.match(
      sourcePart("Disc", SOURCE, [5, 99], undefined),
      /lines 5 to 6:\n {3}5\| {3}render[^\n]*\n {3}6\| \}\);$/,
    );
    assert.match(
      sourcePart("Disc", SOURCE, [9, 12], undefined),
      /it has no line 9$/,
    );
  });

  void test("the lines holding a text, each with the line either side", () => {
    assert.equal(
      sourcePart("Disc", SOURCE, undefined, "R"),
      [
        `Disc ${sourceHash(SOURCE)}, 6 lines; 2 lines hold "R":`,
        "   1| " + 'import { component, z, circle } from "vizmode";',
        "   2| const R = 1;",
        "   3| export default component({",
        "   4|   props: z.object({}),",
        '   5|   render: () => circle(R, { key: "rim" }),',
        "   6| });",
      ].join("\n"),
    );
    assert.match(
      sourcePart("Disc", SOURCE, undefined, "zzz"),
      /no line holds "zzz"$/,
    );
    const far = sourcePart("Disc", SOURCE, undefined, "import");
    assert.doesNotMatch(far, /…/);
  });
});
