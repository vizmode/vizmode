/**
 * A conversation's first reply, in the order the manual gives it:
 * scene_show before any explainer exists, then the first beat. The
 * view scene_show opens plays the explainer its answer names, so the
 * beat must land there, and never in a second explainer that no view
 * plays.
 *
 * A 2025 client's conversation keeps its explainer by its MCP session.
 * A 2026 client has none, and names its explainer by the "session" its
 * calls pass. Where it shows views, only scene_show (or scene_new)
 * starts a story: a beat, draft or picture naming none is refused,
 * whenever it comes, and makes nothing (#198). A client that shows no
 * view starts its explainer with its first call, as before.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { BEAT, built, call, person, sessionOf, stack } from "./stack.ts";
import type { Stack } from "./stack.ts";

/** The refusal's words, up to where it says what to pass. */
const REFUSED =
  /^session: this call names no explainer, and nothing was done\. Pass "session" with the name on the "session:" line of scene_show's answer/;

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

    void test("2025: the beat lands in the explainer the view plays, named or not", async () => {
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

    void test("2026, a client that shows views: work naming no story is refused, before scene_show and after it", async () => {
      const p = await person(
        s,
        "first-2026@example.com",
        true,
        "claude-ai",
        undefined,
        true,
      );
      try {
        // Before any scene_show: nothing is started by a beat.
        const early = await call(p.client, "scene_beat", BEAT);
        assert.equal(early.isError, true, early.text);
        assert.match(early.text, REFUSED);
        assert.doesNotMatch(early.text, /^session: [\w-]+$/m);

        await call(p.client, "scene_guide");
        const shown = await call(p.client, "scene_show");
        assert.equal(shown.isError, false, shown.text);
        const viewed = sessionOf(shown.text);
        assert.equal(shown.structured?.["session"], viewed);

        // After it: still refused, beat and draft alike.
        for (const args of [BEAT, { ...BEAT, draft: true }]) {
          const unnamed = await call(p.client, "scene_beat", args);
          assert.equal(unnamed.isError, true, unnamed.text);
          assert.match(unnamed.text, REFUSED);
        }

        // Naming it, the beat lands where the view plays.
        const beat = await call(p.client, "scene_beat", {
          ...BEAT,
          session: viewed,
        });
        assert.equal(beat.isError, false, beat.text);
        assert.equal(sessionOf(beat.text), viewed);
        assert.match(
          beat.text,
          /^ok: committed b1 at \d\d:\d\d:\d\d\. It plays in the view/,
        );

        // A later reply's scene_show with the session continues it;
        // without one, it starts a new story, as it says it will.
        const again = await call(p.client, "scene_show", { session: viewed });
        assert.equal(sessionOf(again.text), viewed);
        assert.equal(again.structured?.["from"], "b2");
        const fresh = await call(p.client, "scene_show");
        assert.notEqual(sessionOf(fresh.text), viewed);
        assert.equal(fresh.structured?.["from"], "b1");

        // A call that only reads still answers, as before.
        const look = await call(p.client, "scene_get");
        assert.equal(look.isError, false, look.text);
      } finally {
        await p.client.close();
      }
    });

    void test("2026, a client that shows no view: a first beat naming none starts its explainer, as before", async () => {
      const p = await person(s, "first-code@example.com", true, "claude-code");
      try {
        const beat = await call(p.client, "scene_beat", BEAT);
        assert.equal(beat.isError, false, beat.text);
        assert.match(beat.text, /^ok: committed b1 at \d\d:\d\d:\d\d\./);
      } finally {
        await p.client.close();
      }
    });
  },
);
