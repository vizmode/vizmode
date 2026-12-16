/**
 * A speech request that hangs has failed: once nothing has arrived for
 * the stall deadline (SPEECH_STALL_MS, short here), the request is given
 * up, the line is no longer on its way, and the readout says why, so the
 * player stops waiting and plays it with captions. The deadline measures
 * silence: a line still streaming, however slowly, is never given up.
 * The fake voice stalls on this computer, before its headers or after.
 */

import assert from "node:assert/strict";
import { after, suite, test } from "node:test";
import {
  ElevenLabs,
  Session,
  SpeechStalled,
  resolveVoice,
  whenToRetry,
} from "@vizmode/core";
import type { StallTimer } from "@vizmode/core";
import { FAKE_KEY, fakeVoice } from "../e2e/fake-voice.ts";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-stall-");
const voice = await fakeVoice();
after(() => voice.close());
let counter = 0;
/** The default voice, which each request here names. */
const elise = resolveVoice(undefined);

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The client, giving up after `stall` ms with nothing arriving: on the
 * wall clock, or on the test's own (`clock`), which moves only when the
 * test moves it; through `fetch`, if given.
 */
function client(
  stall: number,
  clock?: TestClock,
  fetch?: typeof globalThis.fetch,
): ElevenLabs {
  return new ElevenLabs({
    apiKey: FAKE_KEY,
    url: voice.url,
    stall,
    ...(clock === undefined ? {} : { stallTimer: clock.timer }),
    ...(fetch === undefined ? {} : { fetch }),
  });
}

/**
 * A clock the test moves, for the stall deadline. On the wall clock, a
 * loaded computer ran the deadline out where the test meant it not to:
 * over a commit that took longer than it, before the test could see the
 * line on its way, and between pieces of an answer meant to arrive
 * sooner than it (notebooks/ci.md, 2026-12-15).
 */
class TestClock {
  now = 0;
  /** How many times the request has armed its deadline: once, then per arrival. */
  armed = 0;
  readonly #due = new Set<{ readonly at: number; readonly fire: () => void }>();

  readonly timer: StallTimer = (fire, ms) => {
    this.armed++;
    const deadline = { at: this.now + ms, fire };
    this.#due.add(deadline);
    return () => {
      this.#due.delete(deadline);
    };
  };

  /** Moves the clock on by `ms`, running out each deadline it passes. */
  advance(ms: number): void {
    this.now += ms;
    for (const d of [...this.#due]) {
      if (d.at <= this.now) {
        this.#due.delete(d);
        d.fire();
      }
    }
  }

  /** Waits until the request has armed its deadline `times`. */
  async armedFor(times: number): Promise<void> {
    for (let i = 0; i < 1000 && this.armed < times; i++) {
      await pause(10);
    }
    assert.ok(this.armed >= times, `armed ${this.armed} times, not ${times}`);
  }
}

/**
 * Fetches as the client does, moving `clock` on by `gap` ms before the
 * answer's headers and before each piece of its body: each arrives
 * `gap` after the one before, on the test's clock.
 */
function pacedOn(clock: TestClock, gap: number): typeof fetch {
  return async (input, init) => {
    clock.advance(gap);
    const res = await fetch(input, init);
    const reader: ReadableStreamDefaultReader<Uint8Array> =
      res.body!.getReader();
    const body = new ReadableStream<Uint8Array>(
      {
        // Asked for only once the client reads, so after it has armed
        // the deadline again for the piece before.
        async pull(c) {
          clock.advance(gap);
          const { done, value } = await reader.read();
          if (done) {
            c.close();
          } else {
            c.enqueue(value);
          }
        },
        cancel: (reason) => reader.cancel(reason),
      },
      { highWaterMark: 0 },
    );
    return new Response(body, { status: res.status, headers: res.headers });
  };
}

void suite("a speech request with nothing arriving", () => {
  for (const how of ["silent", "headers"] as const) {
    void test(`has failed: ${how === "silent" ? "no answer at all" : "headers, then nothing"}`, async () => {
      voice.stalling = how;
      try {
        const started = Date.now();
        await assert.rejects(
          client(300).speak("A line that never comes.", { voice: elise }),
          (err: unknown) => {
            assert.ok(err instanceof SpeechStalled, String(err));
            assert.match(err.message, /sent nothing for 0\.3 s/);
            return true;
          },
        );
        const took = Date.now() - started;
        assert.ok(took >= 300, `gave up after ${took} ms`);
        // Not tried again at once, which would hold the line as long
        // again; voiced again later, as a failure that may pass.
        assert.equal(whenToRetry(new SpeechStalled(300)), "later");
      } finally {
        voice.stalling = false;
      }
    });
  }

  void test("never trips while the answer keeps arriving, however long it takes", async () => {
    // Pieces 200 ms apart on the test's clock: longer than the deadline
    // in all, with each piece sooner than it. The voice paces them on
    // the wall clock only so that they come as pieces.
    voice.pace = 200;
    try {
      const clock = new TestClock();
      const speech = await client(300, clock, pacedOn(clock, 200)).speak(
        "A line that streams slowly.",
        { voice: elise },
      );
      assert.ok(speech.audio.length > 0);
      // Armed for the request, its headers and at least two pieces.
      assert.ok(clock.armed >= 4, `armed ${clock.armed} times`);
      assert.ok(clock.now >= 800, `streamed for ${clock.now} ms`);
    } finally {
      voice.pace = 0;
    }
  });

  for (const how of ["silent", "headers"] as const) {
    void test(`lets go of the line, and the readout says it failed (${how})`, async () => {
      voice.stalling = how;
      try {
        const channel = new NullChannel();
        const id = `stall${++counter}`;
        const clock = new TestClock();
        const s = await Session.open(
          id,
          localHost({
            session: id,
            shaper,
            channel,
            tts: client(300, clock),
            root,
          }),
        );
        const r = await s.submit({ script: [{ say: "Never voiced." }] });
        assert.equal(r.ok, true);
        assert.deepEqual(s.speaking(), ["b1/l1"]);
        // Nothing arrives, or only the headers; then the deadline passes.
        await clock.armedFor(how === "silent" ? 1 : 2);
        clock.advance(300);
        await s.speech("b1");
        assert.deepEqual(s.speaking(), [], "no longer on its way");
        assert.equal(s.record.beats[0]!.lines[0]!.audio, undefined);
        assert.deepEqual(
          channel.sent.flatMap((m) =>
            m.type === "speaking" ? [m.lines.join(",")] : [],
          ),
          ["b1/l1", ""],
          "views told it is on its way, then that it is not",
        );
        const readout = await s.snapshot();
        assert.match(
          readout,
          /\nvoice: not voiced yet: b1 l1 \(making the speech failed: ElevenLabs sent nothing for 0\.3 s, so the request was given up\)/,
        );
      } finally {
        voice.stalling = false;
      }
    });
  }
});
