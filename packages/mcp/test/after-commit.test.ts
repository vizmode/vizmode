/**
 * A committed beat is never answered as a failure, hosted (#145): the
 * same readout as locally, its parts built on both sides of the seam,
 * in the story's object and in the engine's isolate. Each set of parts
 * fails on purpose (VIZMODE_TEST_FAULTS, which only a Worker with the
 * tests' network guard takes), and the answer must still say the beat
 * committed, say what failed apart, and show the rest of the readout.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { AFTER_COMMIT, UNREADABLE } from "@vizmode/core";
import { built, call, person, refused, sessionOf, stack } from "./stack.ts";

const BEAT = {
  story: {
    title: "Faults after the commit",
    description: "A test of what a hosted readout does when part of it fails.",
    category: "math",
    sources: { s1: { title: "A source", by: "Someone", year: 2026 } },
  },
  params: { k: { value: 1, min: 0, max: 2 } },
  script: [
    { say: "Two dots, one citing a source." },
    {
      add: [
        { id: "a", use: "Dot", props: { at: [-1, 0] }, cite: ["s1"] },
        { id: "b", use: "Dot", props: { at: [1, 0] } },
      ],
    },
  ],
};

/**
 * Sets of faults, each a stack of its own: what each makes fail, as the
 * readout names it, what the note says failed, and a line of the rest
 * that must still show.
 */
const SETS = [
  {
    faults: ["params", "node a", "story", "category", "broadcast"],
    // As the readout lists them, which is the order the note says them.
    shown: ["story", "category", "params", "node a"],
    after: [AFTER_COMMIT.broadcast],
    still: /^ {2}b {2}Dot at:\[1,0\]/m,
  },
  {
    // In the engine's isolate: the drawing, and with it the camera's
    // place; then a part of the story object's own.
    faults: ["drawing", "library", "sources", "speech"],
    shown: ["sources", "library", "drawing"],
    after: [AFTER_COMMIT.speech],
    still: /^params: k=1 \(0\.\.2\)$/m,
  },
  {
    // The engine's whole answer, and then the fold before it.
    faults: ["engine"],
    shown: ["scene"],
    after: [],
    still: /^story: "Faults after the commit"/m,
  },
  {
    faults: ["fold"],
    shown: ["scene"],
    after: [],
    still: /^category: math$/m,
  },
] as const;

void suite(
  "a committed beat, hosted, is never answered as a failure",
  { skip: !built && "run pnpm build first" },
  () => {
    for (const set of SETS) {
      void test(`with ${set.faults.join(", ")} failing`, async () => {
        const s = await stack({
          mcpVars: { VIZMODE_TEST_FAULTS: set.faults.join(",") },
        });
        try {
          const { client } = await person(s, "faults@example.com", true);
          const r = await call(client, "scene_beat", BEAT);
          assert.equal(r.isError, false, r.text);
          assert.doesNotMatch(r.text, /internal error|nothing was committed/);
          assert.doesNotMatch(r.text, /\n\s+at |\.(ts|js):\d+/);
          assert.match(r.text, /^ok: committed b1 at \d\d:\d\d:\d\d\./);
          const failed = [
            ...set.after,
            ...set.shown.map((p) => `the readout's ${p}`),
          ];
          assert.ok(
            r.text.includes(
              `note: b1 is committed, but after that VizMode failed at ${failed.join("; ")}. That is a fault in VizMode, not in the beat: do not send it again.`,
            ),
            r.text,
          );
          for (const p of set.shown) {
            assert.ok(
              r.text.includes(`${p}: ${UNREADABLE}`),
              `${p}: ${r.text}`,
            );
          }
          assert.match(r.text, set.still);
          const id = sessionOf(r.text);
          // Committed, as said: the beat reads back as stored.
          const b1 = await call(client, "scene_get", {
            session: id,
            beat: "b1",
          });
          assert.equal(b1.isError, false, b1.text);
          assert.match(b1.text, /^b1 as committed/);
          // And a removal is said as one, whatever fails after it.
          const removed = await call(client, "scene_beat", {
            session: id,
            remove: "b1",
          });
          assert.equal(removed.isError, false, removed.text);
          assert.match(removed.text, /^ok: removed b1, as one change\./);
          const gone = await call(client, "scene_get", {
            session: id,
            beat: "b1",
          });
          assert.equal(gone.isError, true, "removed, as said");
          await client.close();
          assert.deepEqual(refused(s.server), []);
        } finally {
          await s.server.close();
        }
      });
    }
  },
);
