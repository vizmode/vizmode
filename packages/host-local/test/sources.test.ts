import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import {
  Session,
  drawn,
  footnoteText,
  footnotes,
  planVideo,
  publicStory,
  sourceLabel,
  srt,
} from "@vizmode/core";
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
      // In this process: these tests read the player itself.
      inProcess: true,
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

  void test("a story's confidence is what its citations that say none take, from then on", async () => {
    const s = await session();
    const r = await s.submit({
      story: { sources: SOURCES, confidence: "verified" },
      script: [
        { say: "Checked.", cite: "festinger" },
        { say: "Disputed.", cite: "dawson", confidence: "contested" },
        {
          add: [
            { id: "a", use: "Text", props: { text: "a" }, cite: "dawson" },
            { id: "b", use: "Text", props: { text: "b" } },
          ],
        },
        { set: "b", cite: "festinger" },
        { say: "Plain." },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    const script = s.record.beats[0]!.beat.script as unknown as readonly Record<
      string,
      unknown
    >[];
    assert.equal(script[0]!.confidence, "verified");
    assert.equal(script[1]!.confidence, "contested");
    const added = script[2]!.add as Record<string, unknown>[];
    assert.equal(added[0]!.confidence, "verified");
    assert.equal(added[1]!.confidence, undefined);
    assert.equal(script[3]!.confidence, "verified");
    assert.equal(script[4]!.confidence, undefined);
    assert.match(
      await s.snapshot(),
      /a citation that says nothing is verified/,
    );
    // "reported", what saying nothing means anyway, sets it back.
    await s.submit({
      story: { confidence: "reported" },
      script: [{ say: "Later.", cite: "festinger" }],
    });
    assert.equal(
      (s.record.beats[1]!.beat.script[0] as unknown as Record<string, unknown>)
        .confidence,
      undefined,
    );
    assert.equal(s.record.confidence, undefined);
    const bad = errorsOf(
      await s.submit({ story: { confidence: "sure" }, script: [{ say: "x" }] }),
    );
    assert.match(bad.join("\n"), /story\.confidence: how sure/);
  });

  void test("a sources card is stamped on every beat, carried by a fork, and closes the video", async () => {
    const s = await session();
    await s.submit({
      story: { sources: SOURCES },
      script: [
        { say: "First.", cite: "dawson" },
        { say: "Second.", cite: ["festinger", "dawson"] },
      ],
    });
    await s.submit({ script: [{ say: "Third." }] });
    assert.ok(s.record.beats.every((b) => b.sourcesCard === undefined));
    // Asked for on an earlier beat's replacement, it holds for all.
    const r = await s.submit({
      replace: "b1",
      story: { sourcesCard: true },
      script: [
        { say: "First.", cite: "dawson" },
        { say: "Second.", cite: ["festinger", "dawson"] },
      ],
    });
    assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
    assert.ok(s.record.beats.every((b) => b.sourcesCard === true));
    assert.equal(publicStory(s.record).sourcesCard, true);
    assert.ok(publicStory(s.record).beats.every((b) => b.sourcesCard));
    assert.match(await s.snapshot(), /the story closes on a card of them/);
    // Numbered by first citation: dawson first.
    const notes = footnotes(s.record.beats);
    assert.deepEqual(
      [...notes.numbers],
      [
        ["dawson", 1],
        ["festinger", 2],
      ],
    );
    const player = s.player();
    const plan = planVideo(player, s.record.beats, 30);
    assert.deepEqual(
      plan.cues.map((c) => c.marks ?? []),
      [[1], [2, 1], []],
    );
    assert.match(srt(plan.cues), /Second\. \[2\]\[1\]\n/);
    assert.equal(footnoteText([2, 1]), "[2][1]");
    assert.ok(plan.card !== undefined);
    assert.deepEqual(
      plan.card.sources.map((c) => [c.n, c.title, c.url ?? null]),
      [
        [
          1,
          "When Prophecy Fails and Faith Persists",
          "https://example.org/dawson",
        ],
        [2, "When Prophecy Fails", null],
      ],
    );
    assert.equal(plan.card.start, plan.timeline.total);
    assert.equal(
      plan.frames,
      Math.ceil((plan.timeline.total + plan.card.seconds) * 30 - 1e-9),
    );
    // A host that cannot draw it leaves it out.
    const bare = planVideo(player, s.record.beats, 30, { card: false });
    assert.equal(bare.card, undefined);
    assert.equal(bare.frames, Math.ceil(bare.timeline.total * 30 - 1e-9));
    // Taken away again, the beats say so.
    await s.submit({
      story: { sourcesCard: false },
      script: [{ say: "Off." }],
    });
    assert.ok(s.record.beats.every((b) => b.sourcesCard === undefined));
    const bad = errorsOf(
      await s.submit({ story: { sourcesCard: "yes" }, script: [{ say: "x" }] }),
    );
    assert.match(bad.join("\n"), /story\.sourcesCard: true ends the story/);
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
