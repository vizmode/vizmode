import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Speech, TTSProvider } from "../src/host.ts";
import { ElevenLabs } from "../src/elevenlabs.ts";
import { resolveVoice } from "../src/voices.ts";
import type { SpeechGate, SpeechOutcome } from "../src/speech.ts";
import {
  SpeechError,
  SpeechQueue,
  concurrencyOf,
  queuedSpeech,
} from "../src/speech.ts";

/** The default voice, which every request here names. */
const voice = resolveVoice(undefined);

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
    await Promise.all(lines.map((l) => queued.speak(l, { voice })));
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
    const results = await Promise.all(
      lines.map((l) => queued.speak(l, { voice })),
    );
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
    }).speak("x", { voice });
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
      speak() {
        const failure = failures[tries++];
        return failure === undefined
          ? Promise.resolve(speech)
          : Promise.reject(failure);
      },
    };
    const result = await queuedSpeech(tts, new SpeechQueue(1), noWait).speak(
      "x",
      { voice },
    );
    assert.equal(result, speech);
    assert.equal(tries, 4);
  });

  void test("other failures, and a line refused past its retries, fail as before", async () => {
    let calls = 0;
    const failing: TTSProvider = {
      speak() {
        calls++;
        return Promise.reject(new SpeechError("bad key", 401));
      },
    };
    await assert.rejects(
      queuedSpeech(failing, new SpeechQueue(1), noWait).speak("x", { voice }),
      /bad key/,
    );
    assert.equal(calls, 1, "a 401 is not retried");

    const { tts } = service(0);
    const queue = new SpeechQueue(1);
    await assert.rejects(
      queuedSpeech(tts, queue, { ...noWait, retries: 2 }).speak("x", { voice }),
      /429/,
    );
    assert.equal(queue.running, 0, "the slot is given back");
  });

  void test("ElevenLabs' refusals carry their status and when to retry", async () => {
    const eleven = new ElevenLabs({
      apiKey: "k",
      fetch: () =>
        Promise.resolve(
          new Response('{"detail":{"status":"concurrent_limit_exceeded"}}', {
            status: 429,
            headers: { "retry-after": "2" },
          }),
        ),
    });
    const err = await eleven.speak("x", { voice }).catch((e: unknown) => e);
    assert.ok(err instanceof SpeechError);
    assert.equal(err.status, 429);
    assert.equal(err.retryAfter, 2);
    assert.match(err.message, /ElevenLabs answered 429: .*concurrent_limit/);
  });

  void test("with echo off, a refusal repeats only ElevenLabs' status code", async () => {
    const refusing = (body: string) =>
      new ElevenLabs({
        apiKey: "k",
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
      .speak("x", { voice })
      .catch((e: unknown) => e);
    assert.ok(err instanceof SpeechError);
    assert.equal(err.message, "ElevenLabs answered 401: quota_exceeded");
    const plain = await refusing("<html>credits: 52</html>")
      .speak("x", { voice })
      .catch((e: unknown) => e);
    assert.ok(plain instanceof SpeechError);
    assert.equal(plain.message, "ElevenLabs answered 401");
  });

  void test("a concurrency that is not a count is refused", () => {
    assert.throws(() => new SpeechQueue(0), /1 or more/);
    assert.throws(() => new SpeechQueue(2.5), /1 or more/);
  });

  void test("ElevenLabs' answers and refusals say the account's requests open, and its most", async () => {
    const answering = (status: number, headers: Record<string, string>) =>
      new ElevenLabs({
        apiKey: "k",
        fetch: () =>
          Promise.resolve(
            new Response(
              status === 200
                ? `${JSON.stringify({ audio_base64: "AAAA" })}\n`
                : '{"detail":{"status":"concurrent_limit_exceeded"}}',
              { status, headers },
            ),
          ),
      });
    const said = await answering(200, {
      "current-concurrent-requests": "3",
      "maximum-concurrent-requests": "10",
    }).speak("x", { voice });
    assert.deepEqual(said.concurrency, { current: 3, maximum: 10 });
    const err = await answering(429, {
      "current-concurrent-requests": "10",
      "maximum-concurrent-requests": "10",
    })
      .speak("x", { voice })
      .catch((e: unknown) => e);
    assert.ok(err instanceof SpeechError);
    assert.deepEqual(err.concurrency, { current: 10, maximum: 10 });
    // Without the headers, or with ones that are not counts, nothing.
    assert.equal(
      (await answering(200, {}).speak("x", { voice })).concurrency,
      undefined,
    );
    assert.equal(
      concurrencyOf(
        new Headers({
          "current-concurrent-requests": "1",
          "maximum-concurrent-requests": "0",
        }),
      ),
      undefined,
    );
  });

  void test("the queue runs no more at once than the service says the account allows", async () => {
    let open = 0;
    let most = 0;
    const tts: TTSProvider = {
      async speak() {
        open++;
        most = Math.max(most, open);
        await new Promise((r) => setTimeout(r, 5));
        open--;
        return { ...speech, concurrency: { current: open + 1, maximum: 2 } };
      },
    };
    const queue = new SpeechQueue(5);
    const queued = queuedSpeech(tts, queue, noWait);
    await queued.speak("first", { voice });
    assert.equal(queue.allowed, 2);
    await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        queued.speak(`line ${i}`, { voice }),
      ),
    );
    assert.equal(most, 2);
    // Told it allows more, the queue goes back up to its own bound.
    queue.learn(20);
    assert.equal(queue.allowed, 5);
  });

  void test("with a gate, each try holds a slot, returned with what the service said, and a retry keeps its place", async () => {
    const asked: number[] = [];
    const returned: SpeechOutcome[] = [];
    const gate: SpeechGate = {
      acquire(since) {
        asked.push(since);
        return Promise.resolve({ release: (o) => returned.push(o) });
      },
    };
    const { tts } = service(5, 1);
    const queued = queuedSpeech(tts, new SpeechQueue(3), { ...noWait, gate });
    await queued.speak("x", { voice });
    assert.equal(asked.length, 2, "the refused try and the one after");
    assert.equal(asked[0], asked[1], "asked again in its place");
    assert.deepEqual(returned, [{ refused: true }, { refused: false }]);
  });
});
