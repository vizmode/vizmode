/**
 * Pronunciation markup in a line (say.ts): the caption shows only the
 * text inside it, a step's "at" counts the caption's words, and markup
 * that can't be read is a problem named with the markup it is in.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat } from "../src/beat.ts";
import { findBeatWord, foldBeat } from "../src/beat.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { captionOf, ipaOf, ipaProblem, parseSay } from "../src/say.ts";

const LINE =
  'The star is an old sign: its Sumerian word was <say ipa="ɑːn">an</say>, meaning sky.';
const CAPTION =
  "The star is an old sign: its Sumerian word was an, meaning sky.";

void suite("<say> markup", () => {
  void test("the caption keeps the text inside, and the mark says where it stands", () => {
    const parsed = parseSay(LINE);
    assert.equal(parsed.caption, CAPTION);
    assert.deepEqual(parsed.problems, []);
    assert.equal(parsed.marks.length, 1);
    const mark = parsed.marks[0]!;
    assert.equal(CAPTION.slice(mark.start, mark.end), "an");
    assert.equal(mark.start, CAPTION.lastIndexOf("an,"));
    assert.equal(mark.ipa, "ɑːn");
    assert.equal(mark.as, undefined);
    assert.equal(mark.markup, '<say ipa="ɑːn">an</say>');
  });

  void test("both attributes, either quote, and IPA given in slashes or brackets", () => {
    const parsed = parseSay(
      "<say as='ahn' ipa=\"/ɑːn/\">an</say> and <say ipa='[ˈdɑːtə]'>data</say>",
    );
    assert.deepEqual(parsed.problems, []);
    assert.equal(parsed.caption, "an and data");
    assert.deepEqual(
      parsed.marks.map((m) => [m.ipa, m.as]),
      [
        ["ɑːn", "ahn"],
        ["ˈdɑːtə", undefined],
      ],
    );
    assert.equal(ipaOf(" /ɑːn/ "), "ɑːn");
  });

  void test("a line without markup is itself, and so is one with only a lookalike", () => {
    for (const text of [
      "Plain words.",
      "x < y and <sayings> stay",
      "A <b>bold</b> claim.",
    ]) {
      assert.deepEqual(parseSay(text), {
        caption: text,
        marks: [],
        problems: [],
      });
      assert.equal(captionOf(text), text);
    }
  });

  void test("markup never shifts a line's words: an#2 is the caption's second an", () => {
    const beat: Beat = {
      script: [
        { say: LINE },
        {
          add: { id: "sky", use: "Dot", props: { at: [0, 0] } },
          at: "an#2",
        },
      ],
    };
    const folded = foldBeat(EMPTY_SCENE, beat);
    assert.deepEqual(folded.issues, []);
    const line = folded.lines[0]!;
    assert.equal(line.text, CAPTION);
    assert.equal(line.say, LINE);
    const found = findBeatWord("an#2", folded.lines);
    const word = line.words[found.word]!;
    assert.equal(word.start, CAPTION.lastIndexOf("an,"));
    assert.equal(CAPTION.slice(word.start, word.end), "an");
    // A line without markup keeps no copy of itself.
    const plain = foldBeat(EMPTY_SCENE, { script: [{ say: "Plain." }] });
    assert.equal(plain.lines[0]!.say, undefined);
  });

  void test("each problem names its markup and says what to write", () => {
    const problems = (text: string) =>
      parseSay(text).problems.map((p) => `${p.markup} ${p.message}`);
    const one = (text: string, markup: string, pattern: RegExp) => {
      const found = problems(text);
      assert.equal(found.length, 1, `${text}: ${found.join(" | ")}`);
      assert.ok(found[0]!.startsWith(`${markup} `), found[0]);
      assert.match(found[0]!, pattern);
    };
    one(
      'The word <say ipa="ɑːn">an is open.',
      '<say ipa="ɑːn">an is open.',
      /never closed: end it with <\/say>/,
    );
    one(
      "Closed </say> without opening.",
      "</say>",
      /closes a <say> that was never opened/,
    );
    one(
      "A <say ipa=ɑːn>an</say> unquoted.",
      "<say ipa=ɑːn>",
      /not a tag that can be read.*name="value"/,
    );
    one(
      '<say as="a"><say as="b">x</say></say>',
      '<say as="a"><say as="b">',
      /a <say> inside another; markup does not nest/,
    );
    one(
      '<say ipa="ɑːn" voice="x">an</say>',
      '<say ipa="ɑːn" voice="x">',
      /unknown attribute "voice"; <say> takes ipa.*and as/,
    );
    one(
      '<say ipa="ɑːn">  </say>',
      '<say ipa="ɑːn">  </say>',
      /has no text inside/,
    );
    one('<say ipa="ɑːn"/>', '<say ipa="ɑːn"/>', /has no text inside/);
    one("<say>an</say>", "<say>", /says nothing of how the word is said/);
    one(
      '<say ipa="ɑːn" ipa="æn">an</say>',
      '<say ipa="ɑːn" ipa="æn">',
      /gives "ipa" twice/,
    );
    one('<say as="">an</say>', '<say as="">', /gives an empty "as"/);
    one(
      '<say ipa="AHN">an</say>',
      '<say ipa="AHN">',
      /"ipa" holds "A", "H", "N", which IPA does not write.*\(IPA is lower case\)/,
    );
    one(
      '<say ipa="ahn1">an</say>',
      '<say ipa="ahn1">',
      /"ipa" holds "1", which IPA does not write/,
    );
    // Whatever is wrong, the caption is the text, its markup dropped.
    assert.equal(
      parseSay('A <say ipa="AHN">an</say> and </say> more <say as="x">open')
        .caption,
      "A an and  more open",
    );
  });

  void test("IPA's own letters pass: stress, length, diacritics, ties and breaks", () => {
    for (const ipa of [
      "ɑːn",
      "ˈdɑːtə",
      "təˈmɑːtoʊ",
      "ʃɪˈvɔːn",
      "ˌbaɪoʊˈkɛmɪstɹi",
      "t͡ʃa.o",
      "ɲ̊ θ ð ŋ ʔ ɾ ɚ ᵻ",
      "kʰæt | dɔɡ",
    ]) {
      assert.equal(ipaProblem(ipa), undefined, ipa);
    }
    assert.match(ipaProblem("")!, /is empty/);
    assert.match(ipaProblem("ah'n")!, /holds "'"/);
  });
});
