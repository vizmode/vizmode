/**
 * Which failures are tried again, and how: the one judgment every
 * host's speech, storage and registry calls share (retry.ts).
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  STORAGE_RETRY,
  VOICE_RETRY_FOR,
  retrying,
  storageCode,
  voiceRetryDelay,
  whenToRetry,
} from "../src/retry.ts";
import { SpeechError } from "../src/speech.ts";

/** What R2 threw in production on 2026-12-07, during an R2 incident. */
const UNAVAILABLE =
  "put: Please look at https://www.cloudflarestatus.com for issues or contact customer support. (10043)";

/** An error carrying fields, as Durable Objects' and Node's do. */
function err(message: string, fields: Record<string, unknown> = {}): Error {
  return Object.assign(new Error(message), fields);
}

const noWait = { sleep: () => Promise.resolve(), random: () => 0.5 };

/** Work that fails `n` times with `failure`, then answers "done". */
function failing(n: number, failure: () => Error) {
  const state = { calls: 0 };
  const work = () => {
    state.calls++;
    return state.calls <= n
      ? Promise.reject(failure())
      : Promise.resolve("done");
  };
  return { work, state };
}

void suite("which failures are tried again", () => {
  void test("R2's passing errors are tried again now; its others never", () => {
    assert.equal(storageCode(UNAVAILABLE), 10043);
    for (const code of [10001, 10013, 10043, 10054, 10058]) {
      assert.equal(whenToRetry(err(`put: x (${code})`)), "now", `${code}`);
    }
    // The request is wrong: unauthorized, no such bucket, bad name,
    // metadata too large, a precondition, too large an object.
    for (const code of [10002, 10003, 10006, 10020, 10012, 10031, 100100]) {
      assert.equal(whenToRetry(err(`put: x (${code})`)), "never", `${code}`);
    }
  });

  void test("a speech service's 429 and 5xx are tried again; a refusal of what was asked is not", () => {
    for (const status of [408, 425, 429, 500, 502, 503, 504, 520]) {
      assert.equal(whenToRetry(new SpeechError("x", status)), "now");
    }
    for (const status of [400, 401, 402, 403, 404, 422]) {
      assert.equal(whenToRetry(new SpeechError("x", status)), "never");
    }
  });

  void test("network resets are tried again, in Workers' words and Node's", () => {
    assert.equal(whenToRetry(err("Network connection lost.")), "now");
    assert.equal(whenToRetry(new TypeError("fetch failed")), "now");
    assert.equal(whenToRetry(err("read", { code: "ECONNRESET" })), "now");
    assert.equal(
      whenToRetry(
        new TypeError("fetch failed", {
          cause: err("other side closed", { code: "UND_ERR_SOCKET" }),
        }),
      ),
      "now",
    );
  });

  void test("a Durable Object's retryable is tried again now; its overloaded only later", () => {
    assert.equal(
      whenToRetry(
        err("Durable Object reset because its code was updated.", {
          retryable: true,
        }),
      ),
      "now",
    );
    assert.equal(
      whenToRetry(
        err("Durable Object is overloaded. Too many requests queued.", {
          overloaded: true,
          retryable: true,
        }),
      ),
      "later",
    );
  });

  void test("a fault in VizMode is never tried again; a failure nothing explains is tried later", () => {
    assert.equal(whenToRetry(new TypeError("x is not a function")), "never");
    assert.equal(whenToRetry(new RangeError("bad length")), "never");
    assert.equal(whenToRetry(err("ElevenLabs returned no audio")), "later");
    assert.equal(whenToRetry("a string"), "later");
  });
});

void suite("trying again", () => {
  void test("a put refused with 10043 three times lands on the fourth try", async () => {
    const { work, state } = failing(3, () => err(UNAVAILABLE));
    const waits: number[] = [];
    const result = await retrying(work, {
      ...noWait,
      onRetry: (_n, ms) => waits.push(ms),
    });
    assert.equal(result, "done");
    assert.equal(state.calls, 4);
    // Each pause doubles from half a second, past R2's one write a
    // second to a key.
    assert.deepEqual(waits, [500, 1000, 2000]);
    assert.equal(STORAGE_RETRY.attempts, 4);
  });

  void test("one still failing after its tries fails as it failed", async () => {
    const { work, state } = failing(10, () => err(UNAVAILABLE));
    await assert.rejects(retrying(work, noWait), /\(10043\)$/);
    assert.equal(state.calls, STORAGE_RETRY.attempts);
  });

  void test("a failure that will not pass is not tried again", async () => {
    const { work, state } = failing(1, () => new SpeechError("bad", 400));
    await assert.rejects(retrying(work, noWait), /bad/);
    assert.equal(state.calls, 1);
    // Nor one only for later: an overloaded object.
    const busy = failing(1, () => err("overloaded", { overloaded: true }));
    await assert.rejects(retrying(busy.work, noWait), /overloaded/);
    assert.equal(busy.state.calls, 1);
  });

  void test("Retry-After is waited out, unless it is past the budget", async () => {
    const waits: number[] = [];
    const sleep = (ms: number) => {
      waits.push(ms);
      return Promise.resolve();
    };
    const soon = failing(1, () => new SpeechError("busy", 429, 3));
    assert.equal(
      await retrying(soon.work, { sleep, random: () => 0.5, budget: 10_000 }),
      "done",
    );
    assert.deepEqual(waits, [3000]);
    // An hour is not waited: the failure stands, for a later round.
    const late = failing(1, () => new SpeechError("busy", 429, 3600));
    await assert.rejects(retrying(late.work, { sleep }), /busy/);
    assert.equal(late.state.calls, 1);
  });

  void test("pauses are spread a quarter either way", async () => {
    const at = async (random: number) => {
      const waits: number[] = [];
      const { work } = failing(1, () => err(UNAVAILABLE));
      await retrying(work, {
        sleep: () => Promise.resolve(),
        random: () => random,
        onRetry: (_n, ms) => waits.push(ms),
      });
      return waits[0];
    };
    assert.equal(await at(0), 375);
    assert.equal(await at(1), 625);
  });
});

void suite("when a session voices failed lines again", () => {
  void test("from 20 s, half as long as it has been failing, up to half an hour, for a day", () => {
    const mid = () => 0.5;
    assert.equal(voiceRetryDelay(0, mid), 20_000);
    assert.equal(voiceRetryDelay(60_000, mid), 30_000);
    assert.equal(voiceRetryDelay(10 * 60_000, mid), 5 * 60_000);
    assert.equal(voiceRetryDelay(6 * 60 * 60_000, mid), 30 * 60_000);
    assert.equal(voiceRetryDelay(VOICE_RETRY_FOR + 1, mid), undefined);
    // Spread a fifth either way.
    assert.equal(
      voiceRetryDelay(0, () => 0),
      16_000,
    );
    assert.equal(
      voiceRetryDelay(0, () => 1),
      24_000,
    );
  });
});
