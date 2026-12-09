import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Speech, TTSProvider } from "../src/host.ts";
import { ElevenLabs } from "../src/elevenlabs.ts";
import { SpeechError, SpeechQueue, queuedSpeech } from "../src/speech.ts";

const speech: Speech = {
  audio: new Uint8Array([1]),
  type: "audio/mpeg",
  alignment: { chars: [], starts: [], ends: [] },
};

/**
 * A speech service that, like ElevenLabs, refuses a request beyond its
 * limit of open ones with 429, and refuses the first `busy` requests
 * outright, as when another process holds the account's slots.
 */
function service(limit: number, busy = 0) {
  let open = 0;
  let calls = 0;
  const state = { most: 0, refused: 0, spoken: [] as string[] };
  const tts: TTSProvider = {
    voiceKey: "fake",
    async speak(text) {
      calls++;
      if (open >= limit || calls <= busy) {
        state.refused++;
        throw new SpeechError(
          'ElevenLabs answered 429: {"detail":{"status":"concurrent_limit_exceeded"}}',
          429,
        );
      }
      open++;
      state.most = Math.max(state.most, open);
      try {
        await new Promise((r) => setTimeout(r, 5));
        state.spoken.push(text);
        return speech;
      } finally {
        open--;
      }
    },
  };
  return { tts, state };
}

const noWait = { sleep: () => Promise.resolve(), random: () => 0.5 };

void suite("speech requests", () => {
  void test("never have more open than the limit, and go in the order asked", async () => {
    const { tts, state } = service(5);
    const queue = new SpeechQueue(3);
    const queued = queuedSpeech(tts, queue, noWait);
    const lines = Array.from({ length: 12 }, (_, i) => `line ${i}`);
    await Promise.all(lines.map((l) => queued.speak(l, {})));
    assert.equal(state.most, 3);
    assert.equal(state.refused, 0);
    assert.deepEqual(state.spoken.slice(0, 3).sort(), lines.slice(0, 3));
    assert.equal(queue.running, 0);
  });

  void test("a line refused with 429 is late, not lost", async () => {
    // Another process holds the account's slots for the first tries.
    const { tts, state } = service(5, 4);
    const waits: number[] = [];
    const queued = queuedSpeech(tts, new SpeechQueue(2), {
      ...noWait,
      onRetry: (_attempt, ms) => waits.push(ms),
    });
    const lines = ["one", "two", "three"];
    const results = await Promise.all(lines.map((l) => queued.speak(l, {})));
    assert.equal(results.length, 3);
    assert.deepEqual([...state.spoken].sort(), [...lines].sort());
    assert.equal(state.refused, 4);
    // Each line's wait doubles from one refusal to the next, so a
    // refused process asks less often.
    assert.deepEqual(
      waits.sort((a, b) => a - b),
      [500, 500, 1000, 1000],
    );
  });

  void test("the service's own retry-after is waited out", async () => {
    let tries = 0;
    const waits: number[] = [];
    const tts: TTSProvider = {
      voiceKey: "fake",
      speak() {
        tries++;
        return tries === 1
          ? Promise.reject(new SpeechError("busy", 429, 3))
          : Promise.resolve(speech);
      },
    };
    await queuedSpeech(tts, new SpeechQueue(1), {
      sleep: (ms) => {
        waits.push(ms);
        return Promise.resolve();
      },
    }).speak("x", {});
    assert.ok(waits[0]! >= 3000, `${waits[0]}`);
  });

  void test("the service failing for a moment, or a connection reset, is late, not lost", async () => {
    const failures = [
      new SpeechError("ElevenLabs answered 503: busy", 503),
      new SpeechError("ElevenLabs answered 500: oops", 500),
      new TypeError("fetch failed", {
        cause: Object.assign(new Error("other side closed"), {
          code: "UND_ERR_SOCKET",
        }),
      }),
    ];
    let tries = 0;
    const tts: TTSProvider = {
      voiceKey: "fake",
      speak() {
        const failure = failures[tries++];
        return failure === undefined
          ? Promise.resolve(speech)
          : Promise.reject(failure);
      },
    };
    const result = await queuedSpeech(tts, new SpeechQueue(1), noWait).speak(
      "x",
      {},
    );
    assert.equal(result, speech);
    assert.equal(tries, 4);
  });

  void test("other failures, and a line refused past its retries, fail as before", async () => {
    let calls = 0;
    const failing: TTSProvider = {
      voiceKey: "fake",
      speak() {
        calls++;
        return Promise.reject(new SpeechError("bad key", 401));
      },
    };
    await assert.rejects(
      queuedSpeech(failing, new SpeechQueue(1), noWait).speak("x", {}),
      /bad key/,
    );
    assert.equal(calls, 1, "a 401 is not retried");

    const { tts } = service(0);
    const queue = new SpeechQueue(1);
    await assert.rejects(
      queuedSpeech(tts, queue, { ...noWait, retries: 2 }).speak("x", {}),
      /429/,
    );
    assert.equal(queue.running, 0, "the slot is given back");
  });

  void test("ElevenLabs' refusals carry their status and when to retry", async () => {
    const eleven = new ElevenLabs({
      apiKey: "k",
      voice: "v",
      model: "m",
      fetch: () =>
        Promise.resolve(
          new Response('{"detail":{"status":"concurrent_limit_exceeded"}}', {
            status: 429,
            headers: { "retry-after": "2" },
          }),
        ),
    });
    const err = await eleven.speak("x", {}).catch((e: unknown) => e);
    assert.ok(err instanceof SpeechError);
    assert.equal(err.status, 429);
    assert.equal(err.retryAfter, 2);
    assert.match(err.message, /ElevenLabs answered 429: .*concurrent_limit/);
  });

  void test("with echo off, a refusal repeats only ElevenLabs' status code", async () => {
    const refusing = (body: string) =>
      new ElevenLabs({
        apiKey: "k",
        voice: "v",
        model: "m",
        echo: false,
        fetch: () => Promise.resolve(new Response(body, { status: 401 })),
      });
    const quota = JSON.stringify({
      detail: {
        status: "quota_exceeded",
        message:
          "This request exceeds your quota. You have 52 credits remaining.",
      },
    });
    const err = await refusing(quota)
      .speak("x", {})
      .catch((e: unknown) => e);
    assert.ok(err instanceof SpeechError);
    assert.equal(err.message, "ElevenLabs answered 401: quota_exceeded");
    const plain = await refusing("<html>credits: 52</html>")
      .speak("x", {})
      .catch((e: unknown) => e);
    assert.ok(plain instanceof SpeechError);
    assert.equal(plain.message, "ElevenLabs answered 401");
  });

  void test("a concurrency that is not a count is refused", () => {
    assert.throws(() => new SpeechQueue(0), /1 or more/);
    assert.throws(() => new SpeechQueue(2.5), /1 or more/);
  });
});
