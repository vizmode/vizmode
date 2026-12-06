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

  void test("Lean: commands and tactics, comments of both kinds, primed and dotted names", () => {
    const src = [
      "/- a /- nested -/ note -/",
      "theorem two_ne (h' : n ≠ 0) : ∀ x : ℂ, x ≠ 2 := by",
      '  intro x; simp [Nat.succ_le] at h\' -- done "here"',
      '#check fun y => y + 0.5 -- "s"',
      "def c : Char := 'a'",
      'example : String := "hi"',
    ].join("\n");
    assert.deepEqual(kinds(src, "lean"), [
      "comment:/- a /- nested -/ note -/",
      "keyword:theorem",
      "function:two_ne",
      "punct:(",
      "plain:h'",
      "punct::",
      "plain:n",
      "punct:≠",
      "number:0",
      "punct:)",
      "punct::",
      "punct:∀",
      "plain:x",
      "punct::",
      "plain:ℂ",
      "punct:,",
      "plain:x",
      "punct:≠",
      "number:2",
      "punct::",
      "punct:=",
      "keyword:by",
      "keyword:intro",
      "plain:x",
      "punct:;",
      "keyword:simp",
      "punct:[",
      "type:Nat.succ_le",
      "punct:]",
      "keyword:at",
      "plain:h'",
      'comment:-- done "here"',
      "keyword:#check",
      "keyword:fun",
      "plain:y",
      "punct:=",
      "punct:>",
      "plain:y",
      "punct:+",
      "number:0.5",
      'comment:-- "s"',
      "keyword:def",
      "plain:c",
      "punct::",
      "type:Char",
      "punct::",
      "punct:=",
      "string:'a'",
      "keyword:example",
      "punct::",
      "type:String",
      "punct::",
      "punct:=",
      'string:"hi"',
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

  void test("C: preprocessor lines, block comments, chars, suffixed numbers, _t types", () => {
    assert.deepEqual(
      kinds(
        "#include <stdio.h>\n  # define MAX 10UL\nstatic size_t n(const char *s) { /* a\nb */ return s[0] == '\\n' ? 0x1Fu : 1.5f; } // done",
        "c",
      ),
      [
        "keyword:#include",
        "string:<stdio.h>",
        "keyword:# define",
        "type:MAX",
        "number:10UL",
        "keyword:static",
        "type:size_t",
        "function:n",
        "punct:(",
        "keyword:const",
        "keyword:char",
        "punct:*",
        "plain:s",
        "punct:)",
        "punct:{",
        "comment:/* a\nb */",
        "keyword:return",
        "plain:s",
        "punct:[",
        "number:0",
        "punct:]",
        "punct:=",
        "punct:=",
        "string:'\\n'",
        "punct:?",
        "number:0x1Fu",
        "punct::",
        "number:1.5f",
        "punct:;",
        "punct:}",
        "comment:// done",
      ],
    );
  });

  void test("C: a # inside a line is not a directive", () => {
    assert.deepEqual(kinds("x = a # b;", "c"), [
      "plain:x",
      "punct:=",
      "plain:a",
      "punct:#",
      "plain:b",
      "punct:;",
    ]);
  });

  void test("C++: its keywords and raw strings", () => {
    assert.deepEqual(
      kinds(
        'template <typename T> class Q : public Base { auto s = R"x(a "b")x"; nullptr; }',
        "cpp",
      ),
      [
        "keyword:template",
        "punct:<",
        "keyword:typename",
        "type:T",
        "punct:>",
        "keyword:class",
        "type:Q",
        "punct::",
        "keyword:public",
        "type:Base",
        "punct:{",
        "keyword:auto",
        "plain:s",
        "punct:=",
        'string:R"x(a "b")x"',
        "punct:;",
        "keyword:nullptr",
        "punct:;",
        "punct:}",
      ],
    );
  });

  void test("Rust: lifetimes, chars, raw strings, macros, number suffixes, primitive types", () => {
    assert.deepEqual(
      kinds(
        "fn f<'a>(x: &'a str) -> u32 { let c = 'x'; println!(r#\"q \"y\"\"#); 1_000u64 }",
        "rust",
      ),
      [
        "keyword:fn",
        "function:f",
        "punct:<",
        "keyword:'a",
        "punct:>",
        "punct:(",
        "plain:x",
        "punct::",
        "punct:&",
        "keyword:'a",
        "type:str",
        "punct:)",
        "punct:-",
        "punct:>",
        "type:u32",
        "punct:{",
        "keyword:let",
        "plain:c",
        "punct:=",
        "string:'x'",
        "punct:;",
        "function:println",
        "punct:!",
        "punct:(",
        'string:r#"q "y""#',
        "punct:)",
        "punct:;",
        "number:1_000u64",
        "punct:}",
      ],
    );
  });

  void test("Go: raw strings across lines, runes, builtin types", () => {
    assert.deepEqual(
      kinds(
        "func (s *Server) Serve() error { m := `a\nb`; var r rune = 'x'; return nil } // ok",
        "go",
      ),
      [
        "keyword:func",
        "punct:(",
        "plain:s",
        "punct:*",
        "type:Server",
        "punct:)",
        "function:Serve",
        "punct:(",
        "punct:)",
        "type:error",
        "punct:{",
        "plain:m",
        "punct::",
        "punct:=",
        "string:`a\nb`",
        "punct:;",
        "keyword:var",
        "plain:r",
        "type:rune",
        "punct:=",
        "string:'x'",
        "punct:;",
        "keyword:return",
        "keyword:nil",
        "punct:}",
        "comment:// ok",
      ],
    );
  });

  void test("keeps every character in every language", () => {
    const src =
      '#include <a.h>\nfn f<\'a>() { r#"x"# } `go\nraw` R"(c++)" \'q\' /* c */ 1u8\n';
    for (const lang of ["c", "cpp", "rust", "go"] as const) {
      assert.equal(
        lex(src, lang)
          .map((t) => t.text)
          .join(""),
        src,
        lang,
      );
    }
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
