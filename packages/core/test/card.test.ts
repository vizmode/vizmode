import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "../../scene/test/fixtures.ts";
import type { CardSource } from "../src/card.ts";
import {
  CARD_PAGE_MOST,
  CardPainter,
  cardPageAt,
  cardPages,
  cardSeconds,
} from "../src/card.ts";

const shaper = await testShaper();

/** Sources as long as the card draws: two lines of title, three of address. */
function longest(count: number): CardSource[] {
  return Array.from({ length: count }, (_, i) => ({
    n: i + 1,
    title: `A long study of the migration of the arctic tern across the North Atlantic and back again, with notes on its moult, volume ${i + 1}`,
    byline: `A. Very-Long-Surname, B. Another-Author and C. Third, ${1990 + i}, a field note`,
    url: `https://www.example-journal.org/articles/2020/arctic-tern-migration-across-the-north-atlantic-${i + 1}/supplementary-materials/full-text-with-figures-and-tables`,
  }));
}

/** The panel's height in a drawn page: its second rectangle, after the scrim. */
function panelHeight(svg: string): number {
  const rects = [...svg.matchAll(/<rect [^>]*height="([\d.]+)"/g)];
  return Number(rects[1]![1]);
}

void suite("the video's sources card", () => {
  void test("sources more than a page holds are spread evenly over as few pages as hold them", () => {
    const sizes = (n: number) => cardPages(n).map((p) => p.count);
    assert.deepEqual(sizes(3), [3]);
    assert.deepEqual(sizes(CARD_PAGE_MOST), [CARD_PAGE_MOST]);
    assert.deepEqual(sizes(8), [4, 4]);
    assert.deepEqual(sizes(14), [7, 7]);
    assert.deepEqual(sizes(15), [5, 5, 5]);
    assert.deepEqual(
      cardPages(9).map((p) => p.first),
      [0, 5],
    );
    // Each page is held for its own sources.
    assert.deepEqual(
      cardPages(9).map((p) => p.seconds),
      [cardSeconds(5), cardSeconds(4)],
    );
  });

  void test("the pages show in turn, the last held to the end", () => {
    const pages = cardPages(14);
    const first = pages[0]!.seconds;
    assert.deepEqual(cardPageAt(pages, 0), { page: 0, since: 0 });
    assert.deepEqual(cardPageAt(pages, first - 0.01), { page: 0, since: 0 });
    assert.deepEqual(cardPageAt(pages, first), { page: 1, since: first });
    assert.deepEqual(cardPageAt(pages, 1000), { page: 1, since: first });
  });

  void test("every page of the longest sources fits the picture, in a panel of one height", async () => {
    const sources = longest(14);
    const painter = new CardPainter(shaper, 1280, 720, sources);
    const drawn = [await painter.draw(1, 0), await painter.draw(1, 1)];
    const heights = drawn.map(panelHeight);
    assert.equal(heights[0], heights[1]);
    assert.ok(heights[0]! <= 720 * 0.88, `${heights[0]} tall`);
    // The pages differ: the second shows the sources the first doesn't.
    assert.notEqual(drawn[0], drawn[1]);
  });

  void test("a list that fits is one page, with no page marker", async () => {
    const one = new CardPainter(shaper, 1280, 720, longest(3));
    const paged = new CardPainter(shaper, 1280, 720, longest(3), [
      { first: 0, count: 2, seconds: 6 },
      { first: 2, count: 1, seconds: 4.5 },
    ]);
    // The marker, "1 of 2", is drawn as a path of its own beside the
    // heading: one more path than the same sources would have on one page.
    const paths = (svg: string) => (svg.match(/<path/g) ?? []).length;
    const whole = paths(await one.draw(1));
    const split = paths(await paged.draw(1, 0)) + paths(await paged.draw(1, 1));
    // Two headings and two markers against one heading.
    assert.equal(split, whole + 3);
  });
});
