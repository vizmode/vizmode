import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import { captionCite, citedLink, storySources } from "../src/ui/sources.ts";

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

void suite("the sources list", () => {
  void test("lists cited sources in the order first cited, each with its claims and how sure", () => {
    const s = storySources([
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
    const s = storySources([entry("b1", [{ say: "Plain." }])]);
    assert.deepEqual(s.items, []);
    assert.deepEqual(s.firsthand, []);
  });

  void test("a source declared and never cited comes last, with no number", () => {
    const s = storySources([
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
    assert.equal(storySources([on]).card, true);
    assert.equal(
      storySources([on, entry("b2", [{ say: "B." }], { dawson: DAWSON })]).card,
      false,
    );
  });

  void test("a caption marks each source by its number, once, linked where it is online", () => {
    const s = storySources([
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
    const s = storySources([
      entry("b1", [{ say: "One.", cite: "sly" }], { sly }),
    ]);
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
