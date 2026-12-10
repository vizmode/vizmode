/**
 * The gate every hosted story's speech requests pass (src/gate/, issue
 * #176), in workerd: its VoiceDomain driven by a Worker bound to it as
 * stories are (fixtures/voice.ts), with a fake of ElevenLabs that
 * answers with its concurrency headers and refuses past its limit. No
 * request reaches ElevenLabs. Also the round trip a slot adds to a
 * line's speech, timed, which notebooks/hosting.md records.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { TestHarness } from "wrangler";
import { createTestHarness } from "wrangler";
import type { Grant, Status } from "../src/gate/gate.ts";
import { built, mcpConfig } from "./stack.ts";

/** How long a slot may be held here: long enough for a line, short for a test. */
const SLOT_MS = 400;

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
              VIZMODE_TEST_SLOT_MS: String(SLOT_MS),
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

    void test("backs off after a 429, for its Retry-After or a doubling pause, and lets the request ask again", async () => {
      const name = "backoff";
      const a = await acquire(name);
      await release(name, a.slot!, { refused: true, retryAfter: 1 });
      assert.ok((await status(name)).pausedUntil > 0);
      const t0 = Date.now();
      const b = await acquire(name);
      const waited = Date.now() - t0;
      assert.ok(b.slot !== null);
      assert.ok(waited >= 900, `waited ${waited} ms for the Retry-After`);
      // Refused again with no Retry-After: the pause doubles each time.
      await release(name, b.slot, { refused: true });
      const t1 = Date.now();
      const c = await acquire(name);
      const first = Date.now() - t1;
      await release(name, c.slot!, { refused: true });
      const t2 = Date.now();
      const d = await acquire(name);
      const second = Date.now() - t2;
      assert.ok(first >= 400 && first < 2_000, `first pause ${first} ms`);
      assert.ok(
        second >= first + 400,
        `second pause ${second} ms, after ${first}`,
      );
      // A request answered resets the pause.
      await release(name, d.slot!, { refused: false });
      const t3 = Date.now();
      const e = await acquire(name);
      assert.ok(Date.now() - t3 < 300, "no pause after an answer");
      await release(name, e.slot!, { refused: false });
    });

    void test("takes back a slot not returned in time, so a crashed story holds none", async () => {
      const name = "expiry";
      const held = await acquire(name);
      await release(name, held.slot!, {
        refused: false,
        concurrency: { current: 1, maximum: 1 },
      });
      const lost = await acquire(name);
      assert.ok(lost.slot !== null);
      // Never returned: the next waits until the gate takes it back.
      const t0 = Date.now();
      const next = await acquire(name);
      const waited = Date.now() - t0;
      assert.ok(next.slot !== null);
      assert.ok(
        waited >= SLOT_MS - 100 && waited < SLOT_MS + 2_000,
        `waited ${waited} ms`,
      );
      // Returned late, the lost slot changes nothing.
      await release(name, lost.slot, { refused: false });
      assert.equal((await status(name)).held, 1);
      await release(name, next.slot, { refused: false });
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
