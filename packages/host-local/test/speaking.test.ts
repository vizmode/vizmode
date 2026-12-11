/**
 * Which lines' voice is on its way (Session.speaking), as views are told
 * it: a view waits for these and for no other line without audio, so
 * what it is told must be the truth at every moment. It is told before
 * the beat whose lines they are, and told again as each line's audio is
 * stored, fails, or is held back by the meter; a line held back already
 * is never on its way. A line's audio and its timing are stored at once,
 * and timing stored without its audio never stands in for speech made
 * before.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  Host,
  SessionStore,
  Speech,
  SpeechGrant,
  SpeechMeter,
  Sessions,
  TTSProvider,
  ViewerMessage,
} from "@vizmode/core";
import { Session, registerViewTools } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-speaking-");
let counter = 0;

/** A voice that answers each line when the test lets it, or fails it. */
class HeldVoice implements TTSProvider {
  readonly voiceKey = "test:held-voice";
  readonly asked: string[] = [];
  readonly #waiting = new Map<
    string,
    { resolve: (s: Speech) => void; reject: (e: Error) => void }
  >();
  speak(text: string): Promise<Speech> {
    this.asked.push(text);
    return new Promise((resolve, reject) =>
      this.#waiting.set(text, { resolve, reject }),
    );
  }
  /** Answers the line `text`. */
  say(text: string): void {
    const chars = Array.from(text);
    this.#waiting.get(text)!.resolve({
      audio: new Uint8Array([1, 2, 3]),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  }
  /** Fails the line `text`. */
  fail(text: string): void {
    this.#waiting.get(text)!.reject(new Error("the voice is down"));
  }
}

/** A voice that answers at once. */
const prompt: TTSProvider = {
  voiceKey: "test:prompt-voice",
  speak(text) {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new Uint8Array([4, 5, 6]),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

/** A meter that admits what `allow` says; `paused` once it held any back. */
function meter(allow: (asked: number) => number, paused = false): SpeechMeter {
  let held = paused;
  return {
    admit(characters: number): Promise<SpeechGrant> {
      const granted = allow(characters);
      held = granted < characters;
      return Promise.resolve({
        characters: granted,
        voiced: () => undefined,
        done: () => undefined,
      });
    },
    note: () => (held ? "paused: the test's allowance is used." : undefined),
    paused: () => held,
  };
}

async function session(
  tts: TTSProvider | null,
  change: (host: Host) => Host = (h) => h,
) {
  const channel = new NullChannel();
  const id = `speaking${++counter}`;
  const s = await Session.open(
    id,
    change(localHost({ session: id, shaper, channel, tts, root })),
  );
  return { s, channel };
}

/** What views were told, short: `speaking b1/l1,b1/l2`, `beat b1`, `line b1/l1`. */
function told(sent: readonly ViewerMessage[]): string[] {
  return sent.flatMap((m) =>
    m.type === "speaking"
      ? [`speaking ${m.lines.join(",")}`]
      : m.type === "beat"
        ? [`beat ${m.entry.id}`]
        : m.type === "line"
          ? [`line ${m.beat}/${m.line}`]
          : [],
  );
}

/** Lets the session's promises run. */
const settle = () => new Promise((r) => setTimeout(r, 10));

/** Waits until `done` holds, as a busy machine may take a while. */
async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 1000 && !done(); i++) {
    await settle();
  }
  assert.ok(done(), "never came");
}

const BEAT = { script: [{ say: "One two." }, { say: "Three four." }] };

void suite("lines on their way", () => {
  void test("are told before their beat, and again as each line's audio is stored", async () => {
    const voice = new HeldVoice();
    const { s, channel } = await session(voice);
    const r = await s.submit(BEAT);
    assert.equal(r.ok, true);
    assert.deepEqual(told(channel.sent), ["speaking b1/l1,b1/l2", "beat b1"]);
    assert.deepEqual(s.speaking(), ["b1/l1", "b1/l2"]);
    await until(() => voice.asked.length === 2);
    voice.say("Three four.");
    await until(() => s.speaking().length === 1);
    assert.deepEqual(s.speaking(), ["b1/l1"]);
    voice.say("One two.");
    await s.speech("b1");
    // Each line's audio goes before word that it is no longer on its way.
    assert.deepEqual(told(channel.sent), [
      "speaking b1/l1,b1/l2",
      "beat b1",
      "line b1/l2",
      "speaking b1/l1",
      "line b1/l1",
      "speaking ",
    ]);
    assert.deepEqual(s.speaking(), []);
  });

  void test("are on their way from the moment the beat can be read, while it is still being stored", async () => {
    const voice = new HeldVoice();
    let saving: (() => void) | undefined;
    let held = false;
    const { s } = await session(voice, (h) => ({
      ...h,
      store: new Proxy(h.store, {
        get(target, k) {
          const v = Reflect.get(target, k) as unknown;
          if (k === "save") {
            return async (record: unknown) => {
              if (held) {
                await new Promise<void>((r) => (saving = r));
              }
              return (v as (r: unknown) => Promise<void>).call(target, record);
            };
          }
          return typeof v === "function"
            ? ((v as (...a: unknown[]) => unknown).bind(target) as unknown)
            : v;
        },
      }),
    }));
    held = true;
    const committing = s.submit(BEAT);
    await until(() => saving !== undefined);
    // A view reading the state now sees the beat, and its lines coming.
    assert.equal(s.record.beats.length, 1);
    assert.deepEqual(s.speaking(), ["b1/l1", "b1/l2"]);
    held = false;
    saving!();
    assert.equal((await committing).ok, true);
    await until(() => voice.asked.length === 2);
    voice.say("One two.");
    voice.say("Three four.");
    await s.speech("b1");
    assert.deepEqual(s.speaking(), []);
  });

  void test("a line whose speech fails is no longer on its way, and has no audio", async () => {
    const voice = new HeldVoice();
    const { s, channel } = await session(voice);
    await s.submit(BEAT);
    await until(() => voice.asked.length === 2);
    voice.fail("One two.");
    await until(() => s.speaking().length === 1);
    assert.deepEqual(s.speaking(), ["b1/l2"]);
    assert.equal(s.record.beats[0]!.lines[0]!.audio, undefined);
    voice.say("Three four.");
    await s.speech("b1");
    assert.deepEqual(told(channel.sent).at(-1), "speaking ");
  });

  void test("a line the meter holds back leaves once the admission is in, and one held back already is never on its way", async () => {
    // Room for the first line only, and none after.
    let left = 9;
    const { s, channel } = await session(prompt, (h) => ({
      ...h,
      meter: meter(() => {
        const granted = left;
        left = 0;
        return granted;
      }),
    }));
    await s.submit(BEAT);
    await s.speech("b1");
    assert.deepEqual(told(channel.sent), [
      "speaking b1/l1,b1/l2",
      "beat b1",
      "speaking b1/l1",
      "line b1/l1",
      "speaking ",
    ]);
    // Paused now: the next beat's lines play with captions from the start.
    const before = channel.sent.length;
    await s.submit({ script: [{ say: "Five six." }] });
    await s.speech("b2");
    assert.deepEqual(told(channel.sent.slice(before)), ["beat b2"]);
    assert.deepEqual(s.speaking(), []);
  });

  void test("without a voice, none is ever on its way", async () => {
    const { s, channel } = await session(null);
    await s.submit(BEAT);
    await s.speech("b1");
    assert.deepEqual(told(channel.sent), ["beat b1"]);
    assert.deepEqual(s.speaking(), []);
  });
});

void suite("a line's audio stored", () => {
  /** The session's store, its writes watched and failed as `fail` says. */
  function watched(
    base: SessionStore,
    fail: (key: string) => boolean,
    log: string[],
    keys: string[] = [],
  ): SessionStore {
    return new Proxy(base, {
      get(target, k) {
        if (k === "putAsset") {
          return async (key: string, bytes: Uint8Array, type: string) => {
            const what = key.endsWith(".json") ? "timing" : "audio";
            keys.push(key);
            log.push(`start ${what}`);
            await new Promise((r) => setTimeout(r, 5));
            if (fail(key)) {
              log.push(`failed ${what}`);
              throw new Error("the bucket is down");
            }
            await base.putAsset(key, bytes, type);
            log.push(`stored ${what}`);
          };
        }
        const v = Reflect.get(target, k) as unknown;
        return typeof v === "function"
          ? ((v as (...a: unknown[]) => unknown).bind(target) as unknown)
          : v;
      },
    });
  }

  void test("its audio and its timing are stored at once", async () => {
    const log: string[] = [];
    const { s } = await session(prompt, (h) => ({
      ...h,
      store: watched(h.store, () => false, log),
    }));
    await s.submit({ script: [{ say: "Only one." }] });
    await s.speech("b1");
    assert.deepEqual(log.slice(0, 2).sort(), ["start audio", "start timing"]);
    assert.notEqual(s.record.beats[0]!.lines[0]!.audio, undefined);
  });

  void test("timing stored without its audio stands in for nothing: the speech is stored whole next time, not asked for again", async () => {
    const log: string[] = [];
    const keys: string[] = [];
    let down = true;
    const asked: string[] = [];
    const voice: TTSProvider = {
      voiceKey: "test:stored-voice",
      speak(text, context) {
        asked.push(text);
        return prompt.speak(text, context);
      },
    };
    const { s } = await session(voice, (h) => ({
      ...h,
      store: watched(
        h.store,
        (key) => down && key.startsWith("audio/") && !key.endsWith(".json"),
        log,
        keys,
      ),
    }));
    await s.submit({ script: [{ say: "Stored late." }] });
    await s.speech("b1");
    const line = s.record.beats[0]!.lines[0]!;
    assert.equal(line.audio, undefined, "no audio, so captions");
    assert.deepEqual(s.speaking(), []);
    // The timing that landed beside it was cleared, so a later lookup
    // finds no speech made before under its key.
    const failedKey = keys.find((k) => !k.endsWith(".json"))!;
    const timing = await s.host.store.getAsset(`${failedKey}.json`);
    assert.equal(
      timing === null
        ? null
        : JSON.parse(new TextDecoder().decode(timing.bytes)),
      null,
    );
    down = false;
    await s.narrate();
    assert.notEqual(line.audio, undefined, "stored now");
    const stored = await s.host.store.getAsset(`${line.audio}.json`);
    assert.notEqual(
      JSON.parse(new TextDecoder().decode(stored!.bytes)),
      null,
      "with its timing",
    );
    assert.deepEqual(asked, ["Stored late."], "the voice asked once");
  });
});

void suite("an in-chat view's state", () => {
  // scene_view_state read the lines on their way, then waited for the
  // story's events, then sent the beats as they were by then: a beat
  // committed during that wait was sent without its lines on their way,
  // and the view played it at once, with captions (#210).
  void test("sends a beat committed while it is read with its lines on their way", async () => {
    const voice = new HeldVoice();
    let reading: (() => void) | undefined;
    let hold = false;
    const { s } = await session(voice, (h) => ({
      ...h,
      store: new Proxy(h.store, {
        get(target, k) {
          const v = Reflect.get(target, k) as unknown;
          if (k === "readEvents") {
            return async () => {
              if (hold) {
                hold = false;
                await new Promise<void>((r) => (reading = r));
              }
              return (v as () => Promise<unknown>).call(target);
            };
          }
          return typeof v === "function"
            ? ((v as (...a: unknown[]) => unknown).bind(target) as unknown)
            : v;
        },
      }),
    }));
    // The tool as a server registers it, called as a view calls it.
    const tools = new Map<string, (args: unknown) => Promise<unknown>>();
    const server = {
      registerTool: (
        name: string,
        _def: unknown,
        run: (args: unknown) => Promise<unknown>,
      ) => tools.set(name, run),
    };
    const sessions: Sessions = {
      current: s,
      open: () => Promise.resolve(null),
      start: () => Promise.reject(new Error("not in this test")),
    };
    registerViewTools(
      server as unknown as Parameters<typeof registerViewTools>[0],
      sessions,
      () => s.host.store,
    );
    hold = true;
    const answer = tools.get("scene_view_state")!({ session: s.record.id });
    await until(() => reading !== undefined);
    assert.equal((await s.submit(BEAT)).ok, true);
    reading!();
    const state = (
      (await answer) as {
        structuredContent: {
          beats: { id: string }[];
          speaking?: string[];
          stamp: string;
        };
      }
    ).structuredContent;
    assert.deepEqual(
      state.beats.map((b) => b.id),
      ["b1"],
    );
    assert.deepEqual(state.speaking, ["b1/l1", "b1/l2"]);
    assert.match(state.stamp, / sb1\/l1,b1\/l2/);
    await until(() => voice.asked.length === 2);
    voice.say("One two.");
    voice.say("Three four.");
    await s.speech("b1");
  });
});
