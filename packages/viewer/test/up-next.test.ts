import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { UP_NEXT_MOST, upNextsOf } from "../src/relay.ts";

const story = (n: number) => ({
  title: `Part ${n}`,
  label: n === 2 ? "Up next · 2 of 5" : `${n} of 5`,
  length: "2:49",
  poster: "data:image/png;base64,AAAA",
});

void suite("Up next, as the page sends it", () => {
  void test("is the stories after this one, the next first, up to three", () => {
    const sent = { stories: [2, 3, 4, 5].map(story) };
    const got = upNextsOf(sent);
    assert.equal(UP_NEXT_MOST, 3);
    assert.deepEqual(
      got.map((s) => s.title),
      ["Part 2", "Part 3", "Part 4"],
    );
  });

  void test("from a page built before there were several, is its one story", () => {
    assert.deepEqual(
      upNextsOf(story(2)).map((s) => s.label),
      ["Up next · 2 of 5"],
    );
  });

  void test("stops at the first story that is not one, and is none for nothing", () => {
    assert.deepEqual(
      upNextsOf({ stories: [story(2), { title: "" }, story(4)] }).map(
        (s) => s.title,
      ),
      ["Part 2"],
    );
    assert.deepEqual(upNextsOf(null), []);
    assert.deepEqual(upNextsOf({ stories: [] }), []);
    // A poster that is not a picture's data: URL is left out.
    const [one] = upNextsOf({
      stories: [{ ...story(2), poster: "https://example.test/p.png" }],
    });
    assert.equal(one?.poster, null);
  });
});
