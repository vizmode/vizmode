/**
 * Narration that R2 will not store for a while, hosted (feedback
 * 2026-12-07T18:21:40.808Z-b2d171f6, and 18:32:26.770Z-9e28104a): puts
 * of a line's audio fail as R2 failed in production ("… (10043)"), more
 * times than one try's retries, and twice over. The story voices the
 * line again from its alarm, and it lands once R2 stores it; meanwhile
 * the readout says it is not voiced yet and not to resend the beat. The
 * person's voice is counted once, for the line stored, and every hold
 * its tries made is given back.
 *
 * The faults (util/test-faults.ts): a voice made in the Worker, since
 * the network guard lets nothing reach ElevenLabs; the first eight puts
 * of narration audio failing, two tries of four puts each; and a second
 * and a half between tries, rather than core's twenty seconds.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { speechCharacters } from "@vizmode/core";
import type { PlanView } from "@vizmode/site/billing";
import type { Stack } from "./stack.ts";
import {
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

const LINE = "A line R2 would not store for a while.";

const UNAVAILABLE =
  "put: Please look at https://www.cloudflarestatus.com for issues or contact customer support. (10043)";

/** Reads `read` until `ok` holds of it, for up to `ms`. */
async function until<T>(
  read: () => Promise<T>,
  ok: (t: T) => boolean,
  ms = 30_000,
): Promise<T> {
  const end = Date.now() + ms;
  let last = await read();
  while (!ok(last) && Date.now() < end) {
    await new Promise((r) => setTimeout(r, 150));
    last = await read();
  }
  return last;
}

void suite(
  "narration R2 will not store for a while, hosted",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_TEST_FAULTS: "test-voice,put-audio:8,voice-retry-ms:1500",
        },
      });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("is voiced again from the story's alarm until it lands, said plainly meanwhile, and counted once", async () => {
      const p = await person(s, "voice@example.com", true, "claude-ai");
      const r = await call(p.client, "scene_beat", {
        script: [{ say: LINE }],
      });
      assert.equal(r.isError, false, r.text);
      assert.match(r.text, /^ok: committed b1\./);
      const id = sessionOf(r.text);
      const readout = () =>
        call(p.client, "scene_get", { session: id }).then((g) => g.text);

      // Once a try's retries are spent, the readout says so, plainly.
      const waiting = await until(readout, (t) =>
        t.includes("\nvoice: not voiced yet: b1 l1"),
      );
      assert.ok(
        waiting.includes(
          `\nvoice: not voiced yet: b1 l1 (storing the audio failed: ${UNAVAILABLE}). That may pass, so VizMode is voicing it again on its own, and it plays with captions until then. Nothing needs to be sent again.\n`,
        ),
        waiting,
      );
      assert.doesNotMatch(waiting, /speech for line|error on b1/);

      // The alarm tries again, fails once more, and then lands it.
      const voiced = await until(readout, (t) => !t.includes("\nvoice:"));
      assert.doesNotMatch(voiced, /\nvoice:/, voiced);

      // Counted once, for the line stored, and nothing left held.
      await viewPage(p.browser, `/s/${id}`);
      const personId = (
        p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? ""
      ).split(".")[0]!;
      const plan = async () => {
        const res = await s.site("/stories/plan", {
          method: "POST",
          body: JSON.stringify([personId]),
        });
        assert.equal(res.status, 200, await res.clone().text());
        return (await res.json()) as PlanView;
      };
      const usage = await until(
        plan,
        (v) =>
          v.usage.voice.used === speechCharacters(LINE) &&
          v.usage.voice.held === 0,
      );
      assert.equal(usage.usage.voice.used, speechCharacters(LINE));
      assert.equal(usage.usage.voice.held, 0);
      // And it stays counted once.
      await new Promise((r) => setTimeout(r, 2000));
      assert.equal((await plan()).usage.voice.used, speechCharacters(LINE));
      await p.client.close();
      assert.deepEqual(refused(s.server), []);
    });
  },
);
