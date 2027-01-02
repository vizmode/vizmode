/**
 * A story's share card (src/card/): its title fitted to the column
 * beside the poster, shrunk or wrapped but never cut, in the site's own
 * faces with fallbacks for what they lack; the card drawn and
 * rasterized at the Open Graph size; and its stamp, which changes
 * exactly when what it shows does.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import type { CardFacts } from "../src/card/card.ts";
import { CARD_HEIGHT, CARD_WIDTH, cardStamp } from "../src/card/card.ts";
import type { Measure } from "../src/card/card-draw.ts";
import {
  TITLE_SIZES,
  cardKit,
  cardSvg,
  columnLayout,
  fitTitle,
  wrap,
} from "../src/card/card-draw.ts";
import { runningTime } from "../src/card/card.ts";

const read = (path: string) =>
  fs.readFileSync(new URL(`../../../${path}`, import.meta.url));

const kit = cardKit({
  display: read("brand/fonts/InterDisplay-SemiBold.woff2"),
  strong: read("packages/scene/fonts/Inter-SemiBold.ttf"),
  text: read("packages/scene/fonts/Inter-Regular.ttf"),
  symbols: read("packages/scene/fonts/JetBrainsMono-Bold.ttf"),
  lockup: read("brand/kit/svg/vizmode-lockup-dark.svg").toString("utf8"),
});

/** Every letter half its size wide: widths a test can count. */
const mono: Measure = (text, size) => Array.from(text).length * size * 0.5;

/** A 1280 × 720 poster: one dark pixel, drawn large. */
const POSTER = new Resvg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#191919"/><circle cx="640" cy="360" r="200" fill="#58a6e8"/></svg>',
)
  .render()
  .asPng();

/** Titles of the gallery's stories, and the longest a title may be (80). */
const TITLES = [
  "Eggs",
  "Anatomy of a cell",
  "How the Riemann hypothesis proof works",
  "The Nightly: Sunday, December 6, 2026",
  "The Clan of the Cave Bear Book Report",
  "How a eukaryotic cell turns a gene into a folded, working protein, step by step",
  "Pneumonoultramicroscopicsilicovolcanoconiosis and other very long words",
  "Über ℝⁿ: Gödel, Schrödinger and the Ω constant — “why” it matters",
];

void suite("fitting the title", () => {
  void test("a short title is set whole, on one line, at the largest size", () => {
    assert.deepEqual(fitTitle("Eggs", 360, mono), {
      size: TITLE_SIZES.max,
      lines: ["Eggs"],
    });
  });

  void test("a longer title shrinks before it takes a fourth line", () => {
    // Eight words of five letters fit four lines of 360 at 56 px, two
    // words a line, and three lines from 42 px down.
    const title = "aaaaa bbbbb ccccc ddddd eeeee fffff ggggg hhhhh";
    const fitted = fitTitle(title, 360, mono);
    assert.equal(fitted.size, 42, JSON.stringify(fitted));
    assert.equal(fitted.lines.length, 3);
    assert.equal(fitted.lines.join(" "), title);
    for (const line of fitted.lines) {
      assert.ok(mono(line, fitted.size) <= 360, line);
    }
  });

  void test("a line fewer is worth a little size, and no more", () => {
    // Three lines of six letters at 56 px; two from 54.
    const two = fitTitle("aaaaaa bbbbbb cccccc", 360, mono);
    assert.equal(two.size, 54);
    assert.equal(two.lines.length, 2);
    // Two lines only from 48 px: more than a little smaller, so three.
    const three = fitTitle("aaaaaa bbbbbbbb cccccc", 360, mono);
    assert.equal(three.size, TITLE_SIZES.max);
    assert.equal(three.lines.length, 3);
  });

  void test("lines are shared out evenly, never a lone word left over", () => {
    const fitted = fitTitle(
      "How the Riemann hypothesis proof works",
      360,
      mono,
    );
    const last = fitted.lines.at(-1)!;
    assert.notEqual(last, "works", JSON.stringify(fitted));
    const widths = fitted.lines.map((l) => mono(l, fitted.size));
    assert.ok(Math.max(...widths) - Math.min(...widths) < 360 / 2);
  });

  void test("a word too long for any line is broken with a hyphen, never cut off", () => {
    const word = "x".repeat(40);
    const fitted = fitTitle(`${word} end`, 360, mono);
    assert.equal(fitted.size, TITLE_SIZES.min);
    assert.ok(fitted.lines.length > 1);
    assert.equal(
      fitted.lines.join("").replaceAll("-", "").replaceAll(" ", ""),
      `${word}end`,
    );
    for (const line of fitted.lines) {
      assert.ok(mono(line, fitted.size) <= 360, line);
    }
  });

  void test("wrapping keeps every word, in order", () => {
    const words = "one two three four five six".split(" ");
    // Twelve letters a line.
    assert.deepEqual(wrap(words, 60, 10, mono), [
      "one two",
      "three four",
      "five six",
    ]);
  });
});

void suite("the card's column, in the real faces", () => {
  for (const title of TITLES) {
    void test(`"${title}" fits between the lockup and the category`, () => {
      const facts: CardFacts = { title, category: "Science", seconds: 136 };
      const at = columnLayout(facts, kit);
      assert.ok(at.title.lines.length >= 1 && at.title.lines.length <= 4);
      assert.ok(at.title.size >= TITLE_SIZES.min);
      for (const line of at.title.lines) {
        assert.ok(
          kit.title.width(line, at.title.size) <= at.width + 0.01,
          `${line} is wider than the column`,
        );
      }
      assert.ok(at.titleTop > at.mark.bottom, "the title overlaps the lockup");
      assert.ok(
        at.titleBottom < at.category - kit.text.capHeight(24),
        "the title overlaps the category",
      );
      // Every letter is drawn: nothing the faces lack is dropped.
      const drawn = at.title.lines.join(" ").replaceAll("-", "");
      for (const word of title.split(" ")) {
        assert.ok(drawn.replaceAll(" ", "").includes(word.replaceAll("-", "")));
      }
    });
  }

  void test("a number in a title keeps its point clear of its digits", () => {
    // Each of the three takes its own room: no kerning hides the point.
    const own = (text: string): number =>
      Array.from(text).reduce((sum, c) => sum + kit.title.width(c, 40), 0);
    const tracked = kit.title.width("00", 40) - own("00");
    for (const text of ["7.1", "7,3", "1,7", "7.7"]) {
      const gaps = text.length - 1;
      const wide = own(text) + gaps * tracked;
      assert.ok(Math.abs(kit.title.width(text, 40) - wide) < 1e-6, text);
    }
  });

  void test("a symbol the display cut lacks comes from a fallback", () => {
    for (const ch of ["ℝ", "Ω", "ü", "ⁿ"]) {
      assert.ok(kit.title.width(ch, 40) > 0, ch);
      assert.notEqual(kit.title.path(ch, 40, 0, 40), "", ch);
    }
  });
});

void suite("the card", () => {
  void test("is drawn at 1200 × 630 with the poster, the title and its time", () => {
    const svg = cardSvg(
      {
        title: "Fish & <chips>",
        category: "Food, home and craft",
        seconds: 3725,
      },
      POSTER,
      kit,
    );
    assert.match(svg, /^<svg [^>]*width="1200" height="630"/);
    assert.match(svg, /<title>Fish &amp; &lt;chips&gt;<\/title>/);
    assert.ok(
      svg.includes(
        `data:image/png;base64,${Buffer.from(POSTER).toString("base64")}`,
      ),
    );
    const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render();
    assert.equal(png.width, CARD_WIDTH);
    assert.equal(png.height, CARD_HEIGHT);
  });

  void test("is drawn whatever characters its title holds, those XML can't hold left out", () => {
    const svg = cardSvg(
      {
        title: "a\u0001b\u0000c\uFFFEd\uD800e]]>f\u0008",
        category: null,
        seconds: null,
      },
      POSTER,
      kit,
    );
    assert.match(svg, /<title>abcde\]\]&gt;f<\/title>/);
    const png = new Resvg(svg, { font: { loadSystemFonts: false } }).render();
    assert.equal(png.width, CARD_WIDTH);
  });

  void test("says nothing it doesn't know", () => {
    const svg = cardSvg(
      { title: "Untimed", category: null, seconds: null },
      POSTER,
      kit,
    );
    // The frame's ground, the poster's frame and the play button are
    // there; the length badge isn't.
    assert.ok(!svg.includes('rx="6"'));
  });

  void test("running times read as the gallery's", () => {
    assert.equal(runningTime(95), "1:35");
    assert.equal(runningTime(3725), "1:02:05");
    assert.equal(runningTime(0.4), "0:00");
  });

  void test("the lockup is the brand's own, unchanged", () => {
    const brand = read("brand/kit/svg/vizmode-lockup-dark.svg").toString(
      "utf8",
    );
    assert.ok(brand.includes(kit.mark.trim()));
    assert.deepEqual(kit.markBox, [0, -28, 230, 28]);
  });
});

void suite("a card's stamp", () => {
  const source = {
    facts: { title: "Eggs", category: "Food, home and craft", seconds: 96 },
    poster: "p1",
  };

  void test("is the same for the same card, however its facts were built", async () => {
    assert.equal(
      await cardStamp(source),
      await cardStamp({
        poster: "p1",
        facts: { seconds: 96, category: "Food, home and craft", title: "Eggs" },
      }),
    );
  });

  void test("changes with the title, category, time or poster", async () => {
    const stamp = await cardStamp(source);
    for (const changed of [
      { ...source, facts: { ...source.facts, title: "Eggs, renamed" } },
      { ...source, facts: { ...source.facts, category: null } },
      { ...source, facts: { ...source.facts, seconds: 97 } },
      { ...source, poster: "p2" },
    ]) {
      assert.notEqual(await cardStamp(changed), stamp, JSON.stringify(changed));
    }
  });
});
