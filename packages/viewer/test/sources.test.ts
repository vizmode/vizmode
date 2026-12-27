import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import { assetCredits } from "@vizmode/scene";
import {
  SWIPE,
  captionCite,
  citedLink,
  storySources,
  swipeTurn,
} from "../src/ui/sources.ts";

function entry(
  id: string,
  script: unknown[],
  sources?: BeatEntry["sources"],
): BeatEntry {
  return {
    id,
    beat: { script } as BeatEntry["beat"],
    library: 0,
    scene: "main",
    committed: "2026-12-06T00:00:00.000Z",
    lines: [],
    ...(sources === undefined ? {} : { sources }),
  };
}

const FESTINGER = {
  title: "When Prophecy Fails",
  by: "Leon Festinger",
  year: 1956,
};
const DAWSON = {
  title: "Faith Persists",
  by: "Lorne L. Dawson",
  year: 1999,
  url: "https://example.org/dawson",
};

/** The list once the credits the story owes have loaded. */
const credited = (entries: readonly BeatEntry[]) =>
  storySources(entries, Object.fromEntries(assetCredits(entries)));

void suite("the sources list", () => {
  void test("a story that draws anatomy credits BodyParts3D, cited or not", () => {
    const heart = {
      add: { id: "h", use: "Anatomy", props: { figure: "heart" } },
    };
    const alone = credited([entry("b1", [{ say: "Your heart." }, heart])]);
    assert.deepEqual(
      alone.items.map((i) => [i.id, i.title, i.address]),
      [
        [
          "bodyparts3d",
          "BodyParts3D",
          "dbarchive.biosciencedbc.jp/en/bodyparts3d/desc.html",
        ],
      ],
    );
    assert.match(
      alone.items[0]!.byline,
      /The Database Center for Life Science/,
    );
    assert.match(alone.items[0]!.byline, /CC BY 4\.0/);
    assert.deepEqual(
      storySources([entry("b1", [heart])]).items,
      [],
      "not before the credit has loaded",
    );
    const cited = credited([
      entry("b1", [{ say: "Your heart.", cite: "festinger" }, heart], {
        festinger: FESTINGER,
      }),
    ]);
    assert.deepEqual(
      cited.items.map((i) => [i.id, i.n]),
      [
        ["festinger", 1],
        ["bodyparts3d", undefined],
      ],
    );
    const none = credited([entry("b1", [{ say: "No heart." }])]);
    assert.deepEqual(none.items, []);
  });

  void test("lists cited sources in the order first cited, each with its claims and how sure", () => {
    const s = credited([
      entry(
        "b1",
        [
          { say: "A flood was due.", cite: "festinger" },
          {
            add: [
              {
                id: "claim",
                use: "Text",
                props: { text: "Belief grew" },
                cite: ["dawson", "festinger"],
                confidence: "contested",
              },
            ],
          },
          { say: "Checked it myself.", confidence: "verified" },
        ],
        { festinger: FESTINGER, dawson: DAWSON },
      ),
      // A later beat knows of a source the first did not, and cites it.
      entry("b2", [{ set: "claim", cite: "lifton" }], {
        festinger: FESTINGER,
        dawson: DAWSON,
        lifton: { title: "Thought Reform", by: "Lifton, R. J.", year: 1961 },
      }),
    ]);
    assert.deepEqual(
      s.items.map((i) => [
        i.title,
        i.claims.map((c) => `${c.text} (${c.confidence})`),
      ]),
      [
        [
          "When Prophecy Fails",
          ["A flood was due. (reported)", "Belief grew (contested)"],
        ],
        ["Faith Persists", ["Belief grew (contested)"]],
        ["Thought Reform", ["claim (reported)"]],
      ],
    );
    assert.deepEqual(
      s.items.map((i) => i.n),
      [1, 2, 3],
    );
    assert.equal(s.items[1]!.url, "https://example.org/dawson");
    assert.equal(s.items[1]!.address, "example.org/dawson");
    assert.equal(s.items[0]!.byline, "Leon Festinger · 1956");
    assert.deepEqual(s.firsthand, [
      { text: "Checked it myself.", confidence: "verified" },
    ]);
  });

  void test("a story that cites nothing lists nothing", () => {
    const s = credited([entry("b1", [{ say: "Plain." }])]);
    assert.deepEqual(s.items, []);
    assert.deepEqual(s.firsthand, []);
  });

  void test("a source declared and never cited comes last, with no number", () => {
    const s = credited([
      entry("b1", [{ say: "A flood was due.", cite: "dawson" }], {
        festinger: FESTINGER,
        dawson: DAWSON,
      }),
    ]);
    assert.deepEqual(
      s.items.map((i) => [i.id, i.n]),
      [
        ["dawson", 1],
        ["festinger", undefined],
      ],
    );
  });

  void test("the card is the latest beat's word", () => {
    const on = {
      ...entry("b1", [{ say: "A.", cite: "dawson" }], { dawson: DAWSON }),
      sourcesCard: true as const,
    };
    assert.equal(credited([on]).card, true);
    assert.equal(
      credited([on, entry("b2", [{ say: "B." }], { dawson: DAWSON })]).card,
      false,
    );
  });

  void test("a caption marks each source by its number, once, linked where it is online", () => {
    const s = credited([
      entry(
        "b1",
        [
          { say: "One.", cite: "festinger" },
          { say: "Two.", cite: "dawson" },
        ],
        { festinger: FESTINGER, dawson: DAWSON },
      ),
    ]);
    const c = captionCite(
      {
        sources: ["dawson", "festinger", "dawson", "gone"],
        confidence: "contested",
      },
      s,
    );
    assert.deepEqual(c, {
      confidence: "contested",
      refs: [
        {
          id: "dawson",
          n: 2,
          title: "Faith Persists",
          url: "https://example.org/dawson",
        },
        {
          id: "festinger",
          n: 1,
          title: "When Prophecy Fails",
        },
      ],
    });
  });

  void test("only a web address becomes a link", () => {
    const sly = { title: "Sly", url: "javascript:alert(1)" };
    const s = credited([entry("b1", [{ say: "One.", cite: "sly" }], { sly })]);
    assert.equal(s.items[0]!.url, undefined);
    assert.equal(
      captionCite({ sources: ["sly"], confidence: "reported" }, s).refs[0]!.url,
      undefined,
    );
    assert.equal(
      citedLink({ sources: ["sly"], confidence: "reported" }, { sly }),
      undefined,
    );
    assert.deepEqual(
      citedLink(
        { sources: ["festinger", "dawson"], confidence: "reported" },
        { festinger: FESTINGER, dawson: DAWSON },
      ),
      { url: "https://example.org/dawson", title: "Faith Persists" },
    );
  });
});

void suite("a swipe on the sources card", () => {
  /** A stroke from (100, 100) to where it was last seen. */
  const stroke = (x: number, y: number) => ({
    id: 1,
    x0: 100,
    y0: 100,
    x,
    y,
  });

  void test("leftward turns to the next page, rightward back", () => {
    assert.equal(swipeTurn(stroke(100 - SWIPE, 100)), 1);
    assert.equal(swipeTurn(stroke(100 + SWIPE, 100)), -1);
  });

  void test("too short a stroke, or one more up and down than across, turns nothing", () => {
    assert.equal(swipeTurn(stroke(100 - SWIPE + 1, 100)), 0);
    assert.equal(swipeTurn(stroke(100, 100)), 0);
    // Across 60, down 40: within 1.5 times, so the page's to scroll.
    assert.equal(swipeTurn(stroke(40, 140)), 0);
    assert.equal(swipeTurn(stroke(100, 300)), 0);
  });

  void test("is measured to where the finger last moved, whatever its lift says", () => {
    // The stroke holds no lift: a pointerup at (0, 0), as an iPad
    // simulator's WebDriver reports, can't turn the page back or on.
    assert.equal(swipeTurn(stroke(260, 100)), -1);
    assert.equal(swipeTurn(stroke(-60, 100)), 1);
  });
});
