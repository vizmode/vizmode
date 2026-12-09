import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { timingFromAlignment, wordsOf } from "@vizmode/scene";
import type { Alignment } from "../src/host.ts";
import { captionAlignment, spokenForm } from "../src/pronounce.ts";

/** How a line is said, with no lexicon. */
const say = (text: string) => spokenForm(text, {}).text;

/** Speech that takes a tenth of a second per character, as a fake voice. */
function evenly(text: string): Alignment {
  const chars = Array.from(text);
  return {
    chars,
    starts: chars.map((_, i) => i / 10),
    ends: chars.map((_, i) => (i + 1) / 10),
  };
}

void suite("Code read aloud", () => {
  void test("reads each shape of code as a programmer says it", () => {
    const cases: [string, string][] = [
      ["--model", "dash dash model"],
      ["--skip-ci", "dash dash skip-ci"],
      ["/fast", "slash fast"],
      ["ANTHROPIC_API_KEY", "anthropic API key"],
      ["HTTP_PROXY", "HTTP proxy"],
      ["TIME_TO_LIVE", "time to live"],
      ["scene_beat", "scene beat"],
      ["x86_64", "x86 64"],
      ["package.json", "package dot jay-son"],
      ["vite.config.ts", "vite dot config dot T S"],
      ["README.md", "read me dot M D"],
      [".env", "dot env"],
      ["src/tools.ts", "src slash tools dot T S"],
      ["./src/index.ts", "dot slash src slash index dot T S"],
      ["~/.claude", "tilde slash dot claude"],
      ["packages/core/src", "packages slash core slash src"],
      [">=", "greater than or equal to"],
      ["`--model`", "dash dash model"],
      ["`-p`", "dash p"],
      ["`-rf`", "dash r f"],
      ["`config`", "config"],
    ];
    for (const [written, said] of cases) {
      assert.equal(say(`Use ${written} here.`), `Use ${said} here.`, written);
    }
  });

  void test("keeps the sentence's punctuation, and a possessive, outside the code", () => {
    assert.equal(
      say("Pass (`--model`), then package.json's name."),
      "Pass (dash dash model), then package dot jay-son's name.",
    );
    assert.equal(say("Run `git commit -m` now."), "Run git commit dash m now.");
  });

  void test("leaves prose, math, numbers and addresses to the voice", () => {
    for (const prose of [
      "Choose and/or, input/output, 24/7 or 01/02/2023.",
      "Then f(-x) is -x, and a -- b is a pause.",
      "Version v2.1 is 3.14 times x², e.g. here.",
      "See https://vizmode.ai/docs and vizmode.ai today.",
      "Call Session.submit or camelCase in @vizmode/core.",
      "Python's __init__ runs first.",
    ]) {
      assert.equal(say(prose), prose);
    }
  });

  void test("the story's lexicon overrides a reading, and a short flag reads only where it begins a word", () => {
    assert.equal(
      spokenForm("Set --model, then --print.", { "--model": "the model flag" })
        .text,
      "Set the model flag, then dash dash print.",
    );
    // "-p" in the lexicon reads the flag, not the end of "re-p".
    assert.equal(
      spokenForm("Use -p, not re-p.", { "-p": "dash p" }).text,
      "Use dash p, not re-p.",
    );
    // Said exactly as written, if an author wants that.
    assert.equal(
      spokenForm("Use /fast.", { "/fast": "/fast" }).text,
      "Use /fast.",
    );
  });

  void test("each written word is timed from when the voice starts saying it", () => {
    const caption = "Pass --model and src/tools.ts to it.";
    const said = spokenForm(caption, {});
    assert.equal(
      said.text,
      "Pass dash dash model and src slash tools dot T S to it.",
    );
    const speech = evenly(said.text);
    const mapped = captionAlignment(caption, said, speech);
    assert.equal(mapped.chars.join(""), caption);
    const timing = timingFromAlignment(caption, mapped);
    const word = (w: string) =>
      wordsOf(caption).find((x) => x.text === w)!.start;
    const spokenAt = (s: string) => speech.starts[said.text.indexOf(s)];
    // "--model" begins as the voice begins "dash dash model".
    assert.equal(timing.starts[word("model")], spokenAt("dash dash"));
    // In a path, each word begins as it is said.
    assert.equal(timing.starts[word("src")], spokenAt("src"));
    assert.equal(timing.starts[word("tools.ts")], spokenAt("tools"));
    // Words after the code keep their spoken times.
    assert.equal(timing.starts[word("to")], spokenAt("to it"));
    assert.equal(timing.duration, speech.ends.at(-1));
  });
});
