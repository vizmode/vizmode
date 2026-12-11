/**
 * A conversation's first reply, in the order the manual gives it:
 * scene_show before any explainer exists, then the first beat. The
 * view scene_show opens plays the explainer its answer names, so the
 * beat must land there, and never in a second explainer that no view
 * plays.
 *
 * A 2025 client's conversation keeps its explainer by its MCP session.
 * A 2026 client has none, and names its explainer by the "session" its
 * calls pass: a beat naming none after a scene_show naming none is
 * refused, and told to name the explainer the view plays (#198).
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { BEAT, built, call, person, sessionOf, stack } from "./stack.ts";
import type { Stack } from "./stack.ts";

void suite(
  "a first reply: scene_show, then a beat",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("2025: the beat lands in the explainer the view plays", async () => {
      const p = await person(s, "first-2025@example.com", false, "claude-ai");
      try {
        await call(p.client, "scene_guide");
        const shown = await call(p.client, "scene_show");
        assert.equal(shown.isError, false, shown.text);
        const viewed = sessionOf(shown.text);
        const beat = await call(p.client, "scene_beat", BEAT);
        assert.equal(beat.isError, false, beat.text);
        assert.equal(sessionOf(beat.text), viewed);
      } finally {
        await p.client.close();
      }
    });

    void test("2026: a beat naming none is told to name the explainer the view plays", async () => {
      const p = await person(s, "first-2026@example.com", true, "claude-ai");
      try {
        await call(p.client, "scene_guide");
        const shown = await call(p.client, "scene_show");
        assert.equal(shown.isError, false, shown.text);
        const viewed = sessionOf(shown.text);
        assert.equal(shown.structured?.["session"], viewed);

        // Naming none, it would start a second explainer, which no
        // view plays: refused, with what to do, and nothing made.
        for (const tool of ["scene_beat", "scene_check"]) {
          const unnamed = await call(p.client, tool, BEAT);
          assert.equal(unnamed.isError, true, unnamed.text);
          assert.match(
            unnamed.text,
            /^session: this call names no explainer, so it would start a new one, which no view shows\. The view this reply's scene_show opened plays the explainer on the "session:" line of its answer: pass that name as "session"/,
          );
          assert.doesNotMatch(unnamed.text, /^session: [\w-]+$/m);
        }

        // Naming it, the beat lands where the view plays.
        const beat = await call(p.client, "scene_beat", {
          ...BEAT,
          session: viewed,
        });
        assert.equal(beat.isError, false, beat.text);
        assert.equal(sessionOf(beat.text), viewed);
        assert.match(beat.text, /^ok: committed b1\. It plays in the view/);

        // What reads, or makes nothing, still starts anew, as before.
        const look = await call(p.client, "scene_get");
        assert.notEqual(sessionOf(look.text), viewed);
      } finally {
        await p.client.close();
      }
    });

    void test("2026, a client that shows no view: a first beat naming none starts its explainer, as before", async () => {
      const p = await person(s, "first-code@example.com", true, "claude-code");
      const q = await person(s, "first-code@example.com", true, "claude-ai");
      try {
        // The same person's view-showing conversation opened a view.
        const shown = await call(q.client, "scene_show");
        assert.equal(shown.isError, false, shown.text);
        const beat = await call(p.client, "scene_beat", BEAT);
        assert.equal(beat.isError, false, beat.text);
        assert.notEqual(sessionOf(beat.text), sessionOf(shown.text));
      } finally {
        await p.client.close();
        await q.client.close();
      }
    });
  },
);
