/**
 * The gate every hosted story's speech requests pass (src/gate/, issue
 * #176), in workerd: its VoiceDomain driven by a Worker bound to it as
 * stories are (fixtures/voice.ts), with a fake of ElevenLabs that
 * answers with its concurrency headers and refuses past its limit. No
 * request reaches ElevenLabs. Also the round trip a slot adds to a
 * line's speech, timed, which notebooks/hosting.md records.
 *
 * Slots live their full minute here, as in production, so nothing the
 * tests hold is taken back while a loaded computer is slow to return
 * it. When a pause ends and when a slot is taken back, each to the
 * millisecond, are gate.test.ts's, on a clock it moves; here they are
 * asserted against the gate's own state.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import type { Grant, Status } from "../src/gate/gate.ts";
import { built, mcpConfig } from "./stack.ts";

let server: TestHarness;

async function ask<T>(path: string, body: Record<string, unknown>): Promise<T> {
  const r = (await server
    .getWorker("voice-fixture")
    .fetch(new URL(path, "http://voice"), {
      method: "POST",
      body: JSON.stringify(body),
    })) as unknown as Response;
  assert.equal(r.status, 200, `${path}: ${await r.clone().text()}`);
  return (await r.json()) as T;
}

const status = (name: string) => ask<Status>("/status", { name });
const acquire = (name: string, o: { since?: number; waitMs?: number } = {}) =>
  ask<Grant>("/acquire", { name, ...o });
const release = (name: string, slot: string, outcome: unknown) =>
  ask("/release", { name, slot, outcome });

void suite(
  "the gate on ElevenLabs requests, in workerd",
  { skip: !built && "run pnpm build first" },
  () => {
    before(async () => {
      server = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "off",
              VIZMODE_VOICE_CONCURRENCY: "10",
            },
            secrets: { ELEVENLABS_API_KEY: "", ANTHROPIC_API_KEY: "" },
          },
          {
            config: {
              name: "voice-fixture",
              main: new URL("./fixtures/voice.ts", import.meta.url).pathname,
              compatibility_date: "2026-11-20",
              durable_objects: {
                bindings: [
                  {
                    name: "VoiceDomain",
                    class_name: "VoiceDomain",
                    script_name: "vizmode-mcp",
                  },
                ],
              },
            },
          },
        ],
      });
      await server.listen();
    });

    after(async () => {
      await server?.close();
    });

    void test("starts from the configured limit, and takes the account's from ElevenLabs' headers", async () => {
      const name = "headers";
      assert.equal((await status(name)).limit, 10);
      const first = await acquire(name);
      assert.ok(first.slot !== null);
      await release(name, first.slot, {
        refused: false,
        concurrency: { current: 1, maximum: 3 },
      });
      const s = await status(name);
      assert.equal(s.limit, 3);
      assert.equal(s.allowed, 3);
      // Five ask at once: three are let through, two wait, then ask again.
      const grants = await Promise.all(
        Array.from({ length: 5 }, () => acquire(name, { waitMs: 300 })),
      );
      const slots = grants.flatMap((g) => (g.slot === null ? [] : [g.slot]));
      assert.equal(slots.length, 3);
      assert.equal((await status(name)).held, 3);
      // A request someone else made on the account is left room for:
      // ElevenLabs counts four open, the gate let through three.
      await release(name, slots[0]!, {
        refused: false,
        concurrency: { current: 4, maximum: 3 },
      });
      const shared = await status(name);
      assert.equal(shared.external, 1);
      assert.equal(shared.allowed, 2);
      for (const slot of slots.slice(1)) {
        await release(name, slot, { refused: false });
      }
      assert.equal((await status(name)).held, 0);
    });

    void test("serves first come, first served, a retried request keeping its place", async () => {
      const { order } = await ask<{ order: string[] }>("/fifo", {
        name: "fifo",
      });
      assert.deepEqual(order, ["retried", "late", "late, after"]);
    });

    void test("backs off after a 429 for its Retry-After, and lets the request ask again", async () => {
      // How long each pause lasts, and that an answer resets it, are
      // gate.test.ts's. Here: the pause the gate holds, and a request
      // waiting it out, woken by the gate's own timer.
      const name = "backoff";
      const a = await acquire(name);
      const sent = Date.now();
      await release(name, a.slot!, { refused: true, retryAfter: 1 });
      const { pausedUntil } = await status(name);
      // Paused from when the refusal reached the gate, after it was sent.
      assert.ok(
        pausedUntil >= sent + 1000,
        `paused until ${pausedUntil - sent} ms after the refusal was sent`,
      );
      const b = await acquire(name);
      assert.ok(b.slot !== null);
      const granted = Date.now();
      assert.ok(
        granted >= pausedUntil,
        `granted ${pausedUntil - granted} ms before the pause ended`,
      );
      await release(name, b.slot, { refused: false });
      const after = await status(name);
      assert.equal(after.pausedUntil, 0);
      assert.equal(after.held, 0);
    });

    void test("many stories speaking at once never have more open than the account allows, and every line is spoken", async () => {
      // The gate starts at 10; ElevenLabs allows 4. Its first answers
      // teach the gate, refusals past 4 back it off, and the lines
      // refused ask again until spoken.
      const fresh = await ask<{
        spoken: number;
        refused: number;
        most: number;
      }>("/stories", {
        name: "crowd",
        stories: 12,
        lines: 5,
        ms: 15,
        maximum: 4,
      });
      assert.equal(fresh.spoken, 60);
      assert.ok(fresh.most <= 4, `${fresh.most} open at once`);
      const learned = await status("crowd");
      assert.equal(learned.limit, 4);
      assert.equal(learned.held, 0);
      assert.equal(learned.waiting, 0);
      // Once it knows, nothing is refused: the gate never lets a fifth
      // through, however many stories ask.
      const again = await ask<{
        spoken: number;
        refused: number;
        most: number;
      }>("/stories", {
        name: "crowd",
        stories: 20,
        lines: 5,
        ms: 10,
        maximum: 4,
      });
      assert.equal(again.spoken, 100);
      assert.equal(again.refused, 0);
      assert.equal(again.most, 4);
    });

    void test("a slot's round trip, timed", async () => {
      const n = 500;
      const t = await ask<{
        acquireMs: number;
        bothMs: number;
        slowest: number;
      }>("/latency", { n });
      console.log(
        `gate, ${n} uncontended slots in local workerd: acquire, as a line waits on it, ${t.acquireMs.toFixed(3)} ms on average (slowest ${t.slowest} ms); acquire and release, each awaited, ${t.bothMs.toFixed(3)} ms`,
      );
      assert.ok(t.acquireMs < 20, "a slot within 20 ms locally");
    });
  },
);
