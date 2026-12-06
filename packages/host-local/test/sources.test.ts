import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { Session, drawn, sourceLabel } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-sources-"));
let counter = 0;

async function session(): Promise<Session> {
  const id = `src${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
}

function errorsOf(r: Awaited<ReturnType<Session["submit"]>>): string[] {
  assert.equal(r.ok, false, "expected the beat to be rejected");
  return r.ok ? [] : [...r.errors];
}

const SOURCES = {
  festinger: {
    title: "When Prophecy Fails",
    by: "Festinger, Riecken & Schachter",
    year: 1956,
  },
  dawson: {
    title: "When Prophecy Fails and Faith Persists",
    by: "Lorne L. Dawson",
    year: 1999,
    url: "https://example.org/dawson",
  },
};

void suite("sources and confidence", () => {
  void test("a beat declares sources, cites them from lines and nodes, and each commit carries them", async () => {
    const s = await session();
    const r = await s.submit({
      story: { title: "Prophecy", sources: SOURCES },
      script: [
        { say: "A group expected a flood.", cite: "festinger" },
        {
          add: {
            id: "claim",
            use: "Text",
            props: { text: "Belief grew" },
            cite: ["festinger", "dawson"],
            confidence: "contested",
          },
        },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(Object.keys(s.record.sources ?? {}), [
      "festinger",
      "dawson",
    ]);
    assert.deepEqual(s.record.beats[0]!.sources, s.record.sources);
    const snapshot = await s.snapshot();
    assert.match(
      snapshot,
      /sources \(cite by id\): festinger = Festinger et al\. 1956, "When Prophecy Fails" · dawson = Dawson 1999, "When Prophecy Fails and Faith Persists" <https:\/\/example\.org\/dawson>/,
    );
    assert.match(snapshot, /claim +Text .*cites festinger, dawson, contested/);
    // A later beat drops one and adds another; the readout follows.
    const r2 = await s.submit({
      story: {
        sources: { dawson: null, code: { title: "schedule.ts" } },
      },
      script: [
        { say: "Checked first-hand.", cite: "code", confidence: "verified" },
      ],
    });
    assert.equal(r2.ok, true, r2.ok ? "" : r2.errors.join("\n"));
    assert.deepEqual(Object.keys(s.record.sources ?? {}), [
      "festinger",
      "code",
    ]);
  });

  void test("citing a source the story lacks is refused, naming the step and the nearest id", async () => {
    const s = await session();
    const none = errorsOf(
      await s.submit({ script: [{ say: "A claim.", cite: "festinger" }] }),
    );
    assert.match(
      none.join("\n"),
      /script\[0\]\.cite: the story has no sources yet, so none named "festinger"; declare it with the beat: "story": \{"sources"/,
    );
    await s.submit({
      story: { sources: SOURCES },
      script: [{ say: "Declared." }],
    });
    const typo = errorsOf(
      await s.submit({
        script: [
          { say: "Another." },
          {
            add: {
              id: "t",
              use: "Text",
              props: { text: "x" },
              cite: "festnger",
            },
          },
        ],
      }),
    );
    assert.match(
      typo.join("\n"),
      /script\[1\]\.add\.cite: the story has no source "festnger" \(did you mean "festinger"\?\)/,
    );
  });

  void test("shapes are checked: sources, citations, confidence and links", async () => {
    const s = await session();
    const errors = errorsOf(
      await s.submit({
        story: {
          sources: {
            bad: { title: "", url: "javascript:alert(1)", pages: 3 },
          },
        },
        script: [
          { say: "One.", confidence: "sure" },
          {
            add: {
              id: "n",
              use: "Text",
              props: { text: "n" },
              link: "javascript:alert(1)",
            },
          },
          { set: "n", link: "file:///etc/passwd" },
        ],
      }),
    ).join("\n");
    assert.match(errors, /story\.sources\["bad"\]: unknown key "pages"/);
    assert.match(
      errors,
      /story\.sources\["bad"\]\.title: what the source is called/,
    );
    assert.match(
      errors,
      /story\.sources\["bad"\]\.url: an http or https address/,
    );
    assert.match(
      errors,
      /script\[0\]\.confidence: how sure the claim is, one of "verified"/,
    );
    assert.match(errors, /script\[1\]\.add\.link: an http or https address/);
    assert.match(errors, /script\[2\]\.link: an http or https address/);
  });

  void test("a node's link reaches the viewer, and a set takes it and its citation away", async () => {
    const s = await session();
    const r = await s.submit({
      story: { sources: SOURCES },
      script: [
        {
          add: {
            id: "n",
            use: "Box",
            props: { label: "Read it" },
            link: "https://example.org/read",
            cite: "dawson",
          },
        },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const end = async () => {
      const player = s.player();
      const i = s.record.beats.length - 1;
      return drawn(() =>
        player.frame(i, player.schedule(i).duration, "alone", {}),
      );
    };
    const frame = await end();
    assert.equal(frame.nodes.get("n")!.link, "https://example.org/read");
    assert.ok(frame.marks.some((m) => m.key === "n/~cite/ring"));
    await s.submit({ script: [{ set: "n", link: null, cite: null }] });
    const after = await end();
    assert.equal(after.nodes.get("n")!.link, undefined);
    assert.ok(!after.marks.some((m) => m.key.startsWith("n/~cite/")));
  });

  void test("the guide's example commits", async () => {
    const s = await session();
    const r = await s.submit({
      story: {
        sources: {
          festinger: {
            title: "When Prophecy Fails",
            by: "Festinger, Riecken & Schachter",
            year: 1956,
          },
          sched: {
            title: "scheduler.ts",
            by: "vizmode",
            url: "https://github.com/vizmode/vizmode/blob/main/packages/scene/src/schedule.ts#L113",
            note: "schedule()",
          },
        },
      },
      script: [
        {
          say: "When the flood never came, the most committed members believed harder.",
          cite: "festinger",
          confidence: "reported",
        },
        {
          add: {
            id: "est",
            use: "Text",
            props: { text: "≈ 2.9 words a second" },
            cite: "sched",
            confidence: "verified",
          },
        },
        { set: "est", confidence: "contested" },
        {
          add: {
            id: "repo",
            use: "Box",
            props: { label: "vizmode on GitHub" },
            link: "https://github.com/vizmode/vizmode",
            place: { beside: "est", side: "below" },
          },
        },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
  });

  void test("labels read as a footnote cites", () => {
    assert.equal(sourceLabel(SOURCES.festinger), "Festinger et al. 1956");
    assert.equal(sourceLabel(SOURCES.dawson), "Dawson 1999");
    assert.equal(
      sourceLabel({ title: "Thought Reform", by: "Lifton, R. J.", year: 1961 }),
      "Lifton 1961",
    );
    // A file or a page reads best by its name.
    assert.equal(
      sourceLabel({ title: "schedule.ts", by: "VizMode" }),
      "schedule.ts",
    );
  });
});
