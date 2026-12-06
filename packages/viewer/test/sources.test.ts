import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { BeatEntry } from "@vizmode/core";
import { captionCite, storySources } from "../src/ui/sources.ts";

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
        i.label,
        i.claims.map((c) => `${c.text} (${c.confidence})`),
      ]),
      [
        [
          "Festinger 1956",
          ["A flood was due. (reported)", "Belief grew (contested)"],
        ],
        ["Dawson 1999", ["Belief grew (contested)"]],
        ["Lifton 1961", ["claim (reported)"]],
      ],
    );
    assert.equal(s.items[1]!.url, "https://example.org/dawson");
    assert.deepEqual(s.firsthand, [
      { text: "Checked it myself.", confidence: "verified" },
    ]);
  });

  void test("a story that cites nothing lists nothing", () => {
    const s = storySources([entry("b1", [{ say: "Plain." }])]);
    assert.deepEqual(s.items, []);
    assert.deepEqual(s.firsthand, []);
  });

  void test("a caption names each source, linked where it has an address", () => {
    const c = captionCite(
      { sources: ["festinger", "dawson", "gone"], confidence: "contested" },
      { festinger: FESTINGER, dawson: DAWSON },
    );
    assert.deepEqual(c, {
      confidence: "contested",
      refs: [
        { label: "Festinger 1956" },
        { label: "Dawson 1999", url: "https://example.org/dawson" },
        { label: "gone" },
      ],
    });
  });
});
