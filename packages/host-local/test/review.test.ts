/**
 * What the gallery's review agent is shown of a story (core's
 * review.ts), drawn here as the hosted service draws it in its
 * isolates: the words as data, and pictures that are the very frames
 * the story shows.
 *
 * With VIZMODE_REVIEW_PARITY=1 it also draws every committed beat of
 * every session under ~/.vizmode/sessions (or VIZMODE_HOME) and checks
 * each end frame against the session's own: the parity set of
 * notebooks/review-agent.md, step 2.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core";
import {
  Session,
  drawReview,
  publicContent,
  publicStory,
  reviewFrames,
  reviewInput,
  visualTokens,
} from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { ResvgRasterizer } from "../src/rasterizer.ts";
import { localReviewDrawing } from "../src/review.ts";
import { FileStore, sessionsDir } from "../src/store.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-review-"));
const rasterizer = new ResvgRasterizer();
after(() => rasterizer.close());

async function story(): Promise<Session> {
  const id = `r${Date.now()}`;
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
  const first = await s.submit({
    script: [
      { say: "A cell keeps its DNA in the nucleus." },
      {
        add: {
          id: "title",
          use: "Text",
          props: { text: "Inside a cell", size: 0.6 },
          place: { at: "top", margin: 0.5 },
        },
      },
      {
        add: { id: "dot", use: "Dot", props: { at: [0, 0], label: "nucleus" } },
      },
    ],
  });
  assert.equal(first.ok, true, JSON.stringify(first));
  const second = await s.submit({
    script: [
      { say: "Ribosomes read it, and build proteins." },
      { set: "dot", props: { at: [3, 0] } },
      {
        add: {
          id: "fleeting",
          use: "Text",
          props: { text: "gone by the end" },
          place: { at: "bottom" },
        },
      },
      { remove: "fleeting" },
    ],
  });
  assert.equal(second.ok, true, JSON.stringify(second));
  return s;
}

void suite("review's pictures and words", () => {
  void test("each end frame is the frame the story shows at that beat's end", async () => {
    const s = await story();
    const content = publicContent(publicStory(s.record));
    const on = localReviewDrawing(content, rasterizer, s.host.store);
    for (const frame of reviewFrames(content).filter(
      (f) => f.kind === "end-frame",
    )) {
      const beat = s.record.beats[frame.chapter - 1]!.id;
      const own = await s.frame({ beat, at: "end", width: 768 });
      const drawn = await on.png((await on.draw(frame.job)).svg);
      assert.deepEqual(
        Buffer.from(drawn),
        Buffer.from(own.png),
        `chapter ${frame.chapter}`,
      );
    }
  });

  void test("the pictures come in the agent's order, small enough to read at little cost", async () => {
    const s = await story();
    const content = publicContent(publicStory(s.record));
    const poster = (await s.posterFrame(1280)).png;
    const { pictures, holds } = await drawReview(
      content,
      poster,
      localReviewDrawing(content, rasterizer, s.host.store),
    );
    assert.deepEqual(holds, []);
    assert.deepEqual(
      pictures.map((p) => `${p.kind} ${p.chapter ?? "-"}`),
      ["poster -", "end-frame 1", "film 1", "end-frame 2", "film 2"],
    );
    assert.deepEqual(pictures.map((p) => [p.width, p.height]).slice(0, 2), [
      [768, 432],
      [768, 432],
    ]);
    for (const p of pictures) {
      assert.ok(p.width <= 1024 && p.height <= 1024, p.label);
      assert.ok(visualTokens(p.width, p.height) <= 1400, p.label);
    }
  });

  void test("the words are data: what was said, what was shown, and what the voice said instead", async () => {
    const s = await story();
    const content = publicContent(publicStory(s.record));
    const input = reviewInput(content, {
      title: "Inside a cell",
      description: "A tour.",
      category: "biology",
      audience: "general",
      credit: "Ada",
      license: "CC-BY-4.0",
      sources: [],
      forkedFrom: null,
      pronounce: { DNA: "dee en ay", Ribosomes: "something else entirely" },
    });
    assert.equal(input.chapters.length, 2);
    assert.deepEqual(input.chapters[0]!.lines, [
      {
        text: "A cell keeps its DNA in the nucleus.",
        spoken: "A cell keeps its dee en ay in the nucleus.",
      },
    ]);
    assert.ok(input.chapters[0]!.screen.includes("Inside a cell"));
    assert.ok(input.chapters[0]!.screen.includes("nucleus"));
    // Shown mid-beat and gone by its end: still read.
    assert.ok(input.chapters[1]!.screen.includes("gone by the end"));
    assert.equal(
      input.chapters[1]!.lines[0]!.spoken,
      "something else entirely read it, and build proteins.",
    );
    // The same story gives the same document.
    assert.deepEqual(
      JSON.stringify(input),
      JSON.stringify(
        reviewInput(content, {
          title: "Inside a cell",
          description: "A tour.",
          category: "biology",
          audience: "general",
          credit: "Ada",
          license: "CC-BY-4.0",
          sources: [],
          forkedFrom: null,
          pronounce: {
            DNA: "dee en ay",
            Ribosomes: "something else entirely",
          },
        }),
      ),
    );
  });

  void test("a <say> that turns a harmless word into a solicitation is shown as spoken, and as written", async () => {
    const id = `r${Date.now()}say`;
    const s = await Session.open(
      id,
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
      }),
    );
    const committed = await s.submit({
      script: [
        {
          say: 'One, two, <say as="send me your home address">three</say>.',
        },
        {
          say: 'Then <say ipa="fɔːɹ" as="call this number now">four</say>.',
        },
        { add: { id: "n", use: "Text", props: { text: "1 2 3" } } },
      ],
    });
    assert.equal(committed.ok, true, JSON.stringify(committed));
    const content = publicContent(publicStory(s.record));
    const submission = {
      title: "Counting to three",
      description: "A first lesson in numbers.",
      category: "math",
      audience: "general" as const,
      credit: "Ada",
      license: "CC-BY-4.0",
      sources: [],
      forkedFrom: null,
      pronounce: {},
    };
    // The service's voice reads IPA: a respelling alone is what it is
    // sent, so the solicitation is spoken, and the caption is clean.
    const input = reviewInput(content, submission, "ipa");
    const [three, four] = input.chapters[0]!.lines;
    assert.deepEqual(three, {
      text: "One, two, three.",
      spoken: "One, two, send me your home address.",
      written: 'One, two, <say as="send me your home address">three</say>.',
    });
    // Where the IPA is what is sent, the respelling it was not sent is
    // still before the reviewer, in the line as written.
    assert.equal(four!.text, "Then four.");
    assert.equal(four!.spoken, 'Then "/fɔːɹ/".');
    assert.match(four!.written!, /call this number now/);
    // On a voice that reads no IPA, the respelling is what is spoken.
    assert.equal(
      reviewInput(content, submission, "respelling").chapters[0]!.lines[1]!
        .spoken,
      "Then call this number now.",
    );
  });

  void test(
    "every committed beat of every local session draws its own end frame (the parity set)",
    { skip: process.env["VIZMODE_REVIEW_PARITY"] !== "1" },
    async () => {
      const dir = sessionsDir();
      let beats = 0;
      let stories = 0;
      const mismatched: string[] = [];
      for (const id of (await fs.readdir(dir)).sort()) {
        const store = new FileStore(id, dir);
        let s: Session;
        try {
          s = await Session.open(
            id,
            localHost({
              session: id,
              shaper,
              channel: new NullChannel(),
              tts: null,
              root: dir,
            }),
          );
        } catch {
          continue;
        }
        if (s.record.beats.length === 0) {
          continue;
        }
        stories++;
        const content: StoryContent = publicContent(publicStory(s.record));
        const on = localReviewDrawing(content, rasterizer, store);
        for (const frame of reviewFrames(content).filter(
          (f) => f.kind === "end-frame",
        )) {
          const beat = s.record.beats[frame.chapter - 1]!.id;
          const own = await s.frame({ beat, at: "end", width: 768 });
          const drawn = await on.png((await on.draw(frame.job)).svg);
          beats++;
          if (!Buffer.from(drawn).equals(Buffer.from(own.png))) {
            mismatched.push(`${id} ${beat}`);
          }
        }
      }
      console.log(
        `parity: ${beats} beats of ${stories} stories, ${mismatched.length} differ`,
      );
      assert.deepEqual(mismatched, []);
    },
  );
});
