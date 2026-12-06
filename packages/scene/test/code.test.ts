import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { lex } from "../src/code.ts";

const kinds = (src: string, lang: Parameters<typeof lex>[1]) =>
  lex(src, lang)
    .filter((t) => t.kind !== "space")
    .map((t) => `${t.kind}:${t.text}`);

void suite("lex", () => {
  void test("TypeScript: keywords, calls, types, strings, numbers, comments", () => {
    assert.deepEqual(kinds('const s: Scene = fold("a", 2); // done', "ts"), [
      "keyword:const",
      "plain:s",
      "punct::",
      "type:Scene",
      "punct:=",
      "function:fold",
      "punct:(",
      'string:"a"',
      "punct:,",
      "number:2",
      "punct:)",
      "punct:;",
      "comment:// done",
    ]);
  });

  void test("Python: hash comments, triple quotes, def", () => {
    assert.deepEqual(kinds('def f(x):\n  """doc"""  # note', "py"), [
      "keyword:def",
      "function:f",
      "punct:(",
      "plain:x",
      "punct:)",
      "punct::",
      'string:"""doc"""',
      "comment:# note",
    ]);
  });

  void test("keeps every character, newlines included", () => {
    const src = "a = `x\ny` /* c */ 0x1F\n";
    assert.equal(
      lex(src, "ts")
        .map((t) => t.text)
        .join(""),
      src,
    );
  });
});
