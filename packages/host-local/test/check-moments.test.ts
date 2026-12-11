import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-moments-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `m${++counter}`;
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

/** A helix whose stretch parts on "part" and closes on "closes". */
const BEAT = {
  params: { o: { value: 0, min: 0, max: 1 } },
  script: [
    { say: "The two strands part over a short stretch." },
    {
      add: {
        id: "helix",
        use: "Helix",
        props: { unzip: { from: 6, to: 11, open: { $: "o" } } },
      },
    },
    { animate: "o", to: 1, at: "part", over: "stretch" },
    { say: "Then it closes again." },
    { animate: "o", to: 0, at: "closes", over: "line" },
  ],
};

void suite("Drafting a beat at chosen words", () => {
  void test("draws the beat as each word begins, then its end, and commits nothing", async () => {
    const s = await session();
    const r = await s.draft({
      ...BEAT,
      draft: true,
      at: ["stretch", "l2:closes"],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.moments, ['"stretch"', '"l2:closes"', "its end"]);
    assert.ok(r.png.length > 1000);
    assert.equal(s.record.beats.length, 0);
    assert.match(r.draft?.id ?? "", /^d[0-9a-f]{6}$/);
    // One word is a list of one.
    const one = await s.draft({ ...BEAT, draft: true, at: "stretch" });
    assert.ok(one.ok);
    assert.deepEqual(one.moments, ['"stretch"', "its end"]);
  });

  void test("labels each picture with the line and word asked for, on lines with no audio, whatever the story's audience", async () => {
    const LINES = [
      "A leader takes every write and appends it to its log.",
      "Followers copy that log, entry by entry, in the same order.",
      "When a follower falls behind, the leader sends what it lacks.",
      "If the leader drops, its log has a tail no follower holds yet.",
      "A follower that wins the next election keeps only what it has.",
    ];
    const beat = {
      script: [
        // Setup before the first line, so the lines start late.
        { add: { id: "a", use: "Dot", props: { at: [-2, 0] } } },
        { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
        ...LINES.map((say) => ({ say })),
      ],
    };
    for (const audience of [undefined, "expert", "child"] as const) {
      const s = await session();
      if (audience !== undefined) {
        // The story's audience, set by a beat before the one checked.
        assert.ok(
          (await s.submit({ story: { audience }, script: [{ say: "Hi." }] }))
            .ok,
        );
      }
      const asked = ["l4:drops", "l4:tail", "l2:entry", "l5:wins"];
      const r = await s.draft({ ...beat, draft: true, at: asked });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      assert.deepEqual(
        r.labels?.slice(0, asked.length).map((l) => l.split(" · ").slice(1)),
        [
          ["l4", "drops"],
          ["l4", "tail"],
          ["l2", "entry"],
          ["l5", "wins"],
        ],
        `audience ${audience ?? "unset"}`,
      );
    }
  });

  void test("draws each word where scene_frame's at and scene_film's from and to find it once committed, in a replacement after setup steps too", async () => {
    const lines = [
      "A leader takes every write and appends it to its log.",
      "Followers copy that log, entry by entry, in the same order.",
      "When a majority has it, the entry is committed for good.",
      "If the leader drops, its log has a tail no follower holds yet.",
      "Once a follower wins, it sends its own log out.",
    ];
    const beat = {
      script: [
        // Setup before the first line, as the reports' beats had.
        { add: { id: "a", use: "Dot", props: { at: [-2, 0] } } },
        { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
        { set: "a", props: { at: [-3, 0] } },
        ...lines.flatMap((say, i) => [
          { say },
          {
            add: {
              id: `t${i}`,
              use: "Text",
              props: { text: `step ${i + 1}`, at: [0, 3 - i] },
            },
          },
        ]),
      ],
    };
    const asked = ["l3:majority", "l4:drops", "l4:tail", "l5:Once"];
    for (const audience of [undefined, "expert", "child"] as const) {
      const s = await session();
      const first = {
        ...(audience === undefined ? {} : { story: { audience } }),
        script: [{ say: "First, a dot." }, { add: { id: "z", use: "Dot" } }],
      };
      assert.ok((await s.submit(first)).ok);
      // b2 is committed once, then drafted again in its own place.
      assert.ok((await s.submit({ script: [{ say: "Hold." }] })).ok);
      assert.ok((await s.submit({ script: [{ say: "Then." }] })).ok);
      const r = await s.draft({
        ...beat,
        draft: true,
        replace: "b2",
        at: asked,
      });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      const checked = r.labels!.slice(0, asked.length).map((l) => {
        const [t, line, word] = l.split(" · ");
        return { t: t!.replace(/ s$/, ""), line, word };
      });
      assert.deepEqual(
        checked.map((c) => `${c.line}:${c.word}`),
        asked,
        `audience ${audience ?? "unset"}`,
      );
      assert.ok((await s.submit({ ...beat, replace: "b2" })).ok);
      for (const [i, word] of asked.entries()) {
        const still = await s.frame({ beat: "b2", at: word, width: 160 });
        assert.match(
          still.label,
          new RegExp(`^b2 at "${word}" \\(${checked[i]!.t} s of `),
          `audience ${audience ?? "unset"}`,
        );
      }
      const film = await s.film({
        beat: "b2",
        from: asked[0]!,
        to: asked[3]!,
        frames: 2,
        width: 320,
      });
      assert.deepEqual(
        film.times.map((t) => t.toFixed(2)),
        [checked[0]!.t, checked[3]!.t],
      );
    }
  });

  void test("a word the narration lacks is a note naming it, and the sheet draws the rest", async () => {
    const s = await session();
    const r = await s.draft({
      ...BEAT,
      draft: true,
      at: ["stretched", "closes"],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.moments, ['"closes"', "its end"]);
    assert.match(
      (r.notes ?? []).join("\n"),
      /^at: .*"stretched".*; so the picture leaves "stretched" out$/m,
    );
    // With no word it can draw, the picture is the beat's end.
    const none = await s.draft({ ...BEAT, draft: true, at: "stretched" });
    assert.ok(none.ok);
    assert.equal(none.moments, undefined);
    assert.ok(none.png.length > 1000);
  });

  void test("at with sweep, or an at that is no word, is a note saying what it takes", async () => {
    const s = await session();
    const both = await s.draft({
      ...BEAT,
      draft: true,
      at: "part",
      sweep: { o: [0, 1] },
    });
    assert.ok(both.ok);
    assert.deepEqual(both.moments, ['"part"', "its end"]);
    assert.equal(both.sweep, undefined);
    assert.match(
      (both.notes ?? []).join("\n"),
      /"at" and "sweep" each choose what the draft's picture draws, so it is drawn at the words and not swept; give one of them/,
    );
    const bad = await s.draft({ ...BEAT, draft: true, at: [3] });
    assert.ok(bad.ok);
    assert.match(
      (bad.notes ?? []).join("\n"),
      /^at: a word of the beat's narration, as a step's "at" names it.*; got \[3\], so the picture is the beat's end alone$/m,
    );
    // A commit draws no picture, so it takes no "at" or "parts".
    const committed = await s.submit({ ...BEAT, at: "part" });
    assert.match(
      committed.ok ? "" : committed.errors.join("\n"),
      /^at: draws a draft's picture, and a commit draws none/,
    );
    assert.equal(s.record.beats.length, 0);
  });
});

void suite("Listing the parts a node draws", () => {
  void test("a draft lists every keyed element of the nodes asked for, where the beat ends", async () => {
    const s = await session();
    const r = await s.draft({ ...BEAT, draft: true, parts: "helix" });
    assert.ok(r.ok);
    assert.match(r.parts ?? "", /^"helix" \(Helix\): its keyed elements/);
    assert.match(r.parts ?? "", /\n {2}r0 {2}at /);
    assert.match(r.parts ?? "", /\n {4}r0a {2}at /);
  });

  void test("a frame lists them at the moment it draws", async () => {
    const s = await session();
    assert.ok((await s.submit(BEAT)).ok);
    const still = await s.frame({ at: "closes", parts: ["helix"] });
    assert.match(still.parts ?? "", /^"helix" \(Helix\)/);
    await assert.rejects(s.frame({ parts: [] as string[] }), /^Error: parts: /);
  });
});

void suite("Names that pick a part", () => {
  void test("a label's picking name is stored as the part it picked, so it keeps to it as the drawing turns", async () => {
    const s = await session();
    const r = await s.submit({
      params: { spin: { value: 40, min: 0, max: 360 } },
      script: [
        { say: "A rung that faces us." },
        {
          add: {
            id: "helix",
            use: "Helix",
            props: { spin: { $: "spin" } },
          },
        },
        {
          add: {
            id: "labels",
            use: "Callouts",
            props: { labels: [{ to: "helix.r*", text: "a rung" }] },
          },
        },
        { say: "Now it turns." },
        { animate: "spin", to: 160, over: "line" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    const stored = JSON.stringify(s.record.beats[0]!.beat);
    assert.doesNotMatch(stored, /helix\.r\*/);
    const picked = /"to":"(helix\.r\d+)"/.exec(stored)?.[1];
    assert.ok(picked !== undefined, stored);
    // The end of the beat, turned 120 degrees on, still points there.
    const end = s.scene().nodes.find((n) => n.id === "labels")!;
    assert.match(
      JSON.stringify(end.props),
      new RegExp(`"${picked.replace(".", "\\.")}"`),
    );
  });
});
