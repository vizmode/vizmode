/**
 * Narration on request (notebooks/costs.md, 2026-12-11): spending voice
 * minutes is the owner's decision, made where they see the cost, and
 * only new beats spend on their own. Lines left with captions keep why
 * (out of minutes, narration off, the sandbox, no voice), and nothing
 * voices them behind the owner's back: not opening the story, not
 * playing it, not minutes coming back, not a retry. The owner's request
 * (Session.narrateStory) voices them, once however often it is asked,
 * with the same admission and metering as a beat, and leaves what the
 * minutes don't cover with captions.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  SpeechGrant,
  SpeechMeter,
  Speech,
  TTSProvider,
  VoiceMinutes,
} from "@vizmode/core";
import { Session, speechCharacters } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-narration-");
let counter = 0;

/** A voice that records each line it was asked to speak. */
class Recorder implements TTSProvider {
  readonly voiceKey = "test:narration-voice";
  readonly spoken: string[] = [];
  /** Held until let go, to see a request while it is under way. */
  gate: Promise<void> = Promise.resolve();
  async speak(text: string): Promise<Speech> {
    this.spoken.push(text);
    await this.gate;
    const chars = Array.from(text);
    return {
      audio: new Uint8Array([1, 2, 3]),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    };
  }
}

/**
 * A person's minutes, as a ledger of characters the meter spends, and
 * their "Narrate new beats", which holds back what they didn't ask for.
 */
class Ledger implements SpeechMeter {
  left: number;
  narrateNew = true;
  /** Each admission: what was asked, and whether the owner asked. */
  readonly admissions: { characters: number; asked: boolean }[] = [];
  #held: "out" | "off" | undefined;
  constructor(left: number) {
    this.left = left;
  }
  admit(
    characters: number,
    options?: { readonly asked?: boolean },
  ): Promise<SpeechGrant> {
    const asked = options?.asked === true;
    this.admissions.push({ characters, asked });
    if (!this.narrateNew && !asked) {
      this.#held = "off";
      return Promise.resolve({
        characters: 0,
        held: "off",
        voiced: () => undefined,
        done: () => undefined,
      });
    }
    const granted = Math.min(characters, this.left);
    this.left -= granted;
    this.#held = granted < characters ? "out" : undefined;
    return Promise.resolve({
      characters: granted,
      ...(granted < characters ? { held: "out" as const } : {}),
      voiced: () => undefined,
      done: () => undefined,
    });
  }
  note(): string | undefined {
    return this.#held === undefined ? undefined : `paused: ${this.#held}`;
  }
  paused(): boolean {
    return this.#held !== undefined;
  }
  minutes(): VoiceMinutes {
    return {
      state: this.left <= 0 ? "out" : "low",
      left: this.left,
      free: this.left,
      allowance: 860,
      perMinute: 860,
      refillsAt: "2027-01-01T00:00:00.000Z",
      buy: true,
      stories: 0,
      account: "https://vizmode.ai/account#minutes",
    };
  }
  refresh(): Promise<void> {
    // Minutes refilled or bought lift a pause for want of them.
    if (this.#held === "out" && this.left > 0) {
      this.#held = undefined;
    }
    return Promise.resolve();
  }
}

const LINES = ["One two three.", "Four five six.", "Seven eight nine."];
const BEAT = { script: LINES.map((say) => ({ say })) };
const COST = LINES.map((l) => speechCharacters(l));

async function open(
  tts: TTSProvider | null,
  meter?: SpeechMeter,
  extra: { sandbox?: boolean } = {},
) {
  const id = `narr${++counter}`;
  const channel = new NullChannel();
  const host = localHost({ session: id, shaper, channel, tts, root });
  const s = await Session.open(id, {
    ...host,
    ...(meter === undefined ? {} : { meter }),
    ...extra,
  });
  const told = () =>
    channel.sent.flatMap((m) => (m.type === "voice" ? [m.voice] : []));
  return { s, channel, told };
}

/** Lets the session's background work settle. */
function settle(): Promise<void> {
  return new Promise((r) => setTimeout(r, 30));
}

void suite("narration on request", () => {
  void test("out of minutes: the lines keep why, and nothing voices them when minutes come back", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(28);
    const { s } = await open(tts, ledger);
    await s.submit(BEAT);
    await s.speech("b1");
    // 14 + 14 fit; the third line is left with captions, for want of minutes.
    assert.deepEqual(tts.spoken, [LINES[0], LINES[1]]);
    const lines = s.record.beats[0]!.lines;
    assert.equal(lines[2]!.unnarrated, "out");
    assert.equal(lines[0]!.unnarrated, undefined);
    assert.deepEqual(
      { missing: s.voice().missing, why: s.voice().why },
      { missing: 1, why: { out: 1 } },
    );
    assert.equal(s.voice().characters, COST[2]);
    // Minutes come back. Opening the story, playing it and retrying
    // failed lines voice nothing of it.
    ledger.left = 860;
    await s.opened();
    await s.receive({ kind: "play", beat: "b1", at: new Date().toISOString() });
    await s.retry();
    await settle();
    assert.deepEqual(tts.spoken, [LINES[0], LINES[1]]);
    assert.equal(lines[2]!.audio, undefined);
    // It stays so when the session is opened again from disk.
    const again = await Session.open(s.record.id, s.host);
    await again.opened();
    await settle();
    assert.equal(tts.spoken.length, 2);
    assert.equal(again.record.beats[0]!.lines[2]!.unnarrated, "out");
    // A new beat is voiced, and only it.
    await s.submit({ script: [{ say: "Ten eleven." }] });
    await s.speech("b2");
    assert.deepEqual(tts.spoken.slice(2), ["Ten eleven."]);
    assert.equal(lines[2]!.audio, undefined);
  });

  void test("a change to the lexicon voices again only the lines it took the voice from", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(28);
    const { s } = await open(tts, ledger);
    await s.submit({
      script: [{ say: "The SQL query." }, { say: "Another SQL line here." }],
    });
    await s.speech("b1");
    // The first is voiced; the second, past the minutes, is not.
    assert.equal(s.record.beats[0]!.lines[1]!.unnarrated, "out");
    ledger.left = 860;
    await s.opened();
    const before = tts.spoken.length;
    await s.submit({
      script: [{ say: "More." }],
      story: { pronounce: { SQL: "sequel" } },
    });
    await s.speech("b2");
    await settle();
    await s.speech("b1");
    const spoken = tts.spoken.slice(before);
    assert.ok(spoken.includes("The sequel query."), spoken.join(" | "));
    assert.ok(!spoken.some((t) => t.startsWith("Another")), spoken.join(" | "));
    assert.equal(s.record.beats[0]!.lines[1]!.unnarrated, "out");
  });

  void test("the owner's request voices what has none, asked, with its progress, once however often asked", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(0);
    const { s, told } = await open(tts, ledger);
    await s.submit(BEAT);
    await s.speech("b1");
    assert.deepEqual(s.voice().why, { out: 3 });
    ledger.left = 860;
    let letGo = () => undefined as void;
    tts.gate = new Promise((r) => (letGo = r));
    const first = s.narrateStory();
    await settle();
    // Under way: its lines are on their way, and the state says so.
    const during = s.voice();
    assert.deepEqual(during.narrating, { done: 0, total: 3 });
    assert.equal(during.missing, 0);
    // Asked again meanwhile: the same request.
    const second = s.narrateStory();
    assert.equal(second.done, first.done);
    letGo();
    await first.done;
    assert.deepEqual(tts.spoken, LINES);
    assert.equal(
      ledger.admissions.filter((a) => a.asked).length,
      1,
      "admitted once, as asked",
    );
    assert.equal(s.voice().missing, 0);
    assert.equal(s.voice().narrating, undefined);
    assert.ok(
      s.record.beats[0]!.lines.every((l) => l.unnarrated === undefined),
    );
    assert.ok(
      told().some((v) => v?.narrating?.total === 3),
      "views were told while it was under way",
    );
    // Asked once it is done, there is nothing to voice.
    await s.narrateStory().done;
    assert.equal(tts.spoken.length, 3);
  });

  void test("minutes that run out partway leave the rest with captions, and say so", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(0);
    const { s } = await open(tts, ledger);
    await s.submit(BEAT);
    await s.speech("b1");
    ledger.left = COST[0]!;
    await s.narrateStory().done;
    assert.deepEqual(tts.spoken, [LINES[0]]);
    const v = s.voice();
    assert.deepEqual(
      { missing: v.missing, why: v.why },
      {
        missing: 2,
        why: { out: 2 },
      },
    );
    assert.equal(v.characters, COST[1]! + COST[2]!);
  });

  void test("with narration off, new beats are captions only and spend nothing; narrating by hand still works", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(860);
    ledger.narrateNew = false;
    const { s } = await open(tts, ledger);
    const r = await s.submit(BEAT);
    await s.speech("b1");
    assert.deepEqual(tts.spoken, []);
    assert.equal(ledger.left, 860);
    assert.deepEqual(s.voice().why, { off: 3 });
    assert.ok(r.ok && r.snapshot.includes("\nvoice: paused: off\n"));
    await s.narrateStory().done;
    assert.deepEqual(tts.spoken, LINES);
    assert.equal(s.voice().missing, 0);
  });

  void test("an inserted beat is a new beat, voiced by the switch as one appended is; a move or an undo voices nothing", async () => {
    const tts = new Recorder();
    const ledger = new Ledger(10_000);
    const { s } = await open(tts, ledger);
    for (const [id, say] of [
      ["one", "First."],
      ["two", "Second."],
    ] as const) {
      assert.ok((await s.submit({ id, script: [{ say }] })).ok);
      await s.speech(id);
    }
    assert.deepEqual(tts.spoken, ["First.", "Second."]);
    // On: an opening inserted before one is voiced at its commit.
    assert.ok(
      (
        await s.submit({
          id: "intro",
          before: "one",
          script: [{ say: "Opening." }],
        })
      ).ok,
    );
    await s.speech("intro");
    assert.deepEqual(tts.spoken.slice(2), ["Opening."]);
    // A move and an undo bring back or reorder what has its voice.
    assert.ok((await s.submit({ move: "two", before: "one" })).ok);
    assert.ok((await s.submit({ undo: true })).ok);
    await settle();
    assert.equal(tts.spoken.length, 3);
    // Off: an inserted beat is captions only, as a new one is.
    ledger.narrateNew = false;
    assert.ok(
      (
        await s.submit({
          id: "aside",
          before: "two",
          script: [{ say: "An aside." }],
        })
      ).ok,
    );
    await s.speech("aside");
    assert.equal(tts.spoken.length, 3);
    assert.equal(
      s.record.beats.find((b) => b.id === "aside")!.lines[0]!.audio,
      undefined,
    );
  });

  void test("the sandbox never voices: its lines keep that, and a request there voices nothing", async () => {
    const { s, told } = await open(null, undefined, { sandbox: true });
    await s.submit(BEAT);
    await s.speech("b1");
    await settle();
    assert.ok(
      s.record.beats[0]!.lines.every((l) => l.unnarrated === "sandbox"),
    );
    const asked = s.narrateStory();
    await asked.done;
    assert.equal(asked.voice.speaks, false);
    assert.deepEqual(asked.voice.why, { sandbox: 3 });
    assert.ok(s.record.beats[0]!.lines.every((l) => l.audio === undefined));
    // Views watching from elsewhere hear nothing of voice from it.
    assert.deepEqual(told(), []);
  });

  void test("with no voice on this computer, lines keep that; with one, the owner narrates them", async () => {
    const { s } = await open(null);
    await s.submit(BEAT);
    await s.speech("b1");
    await settle();
    assert.deepEqual(s.voice().why, { none: 3 });
    assert.equal(s.voice().speaks, false);
    assert.equal(s.voice().minutes, undefined);
    // A voice comes, as a key set and the server started again: opening
    // voices nothing; asking does, with no minutes to spend.
    const tts = new Recorder();
    const again = await Session.open(s.record.id, { ...s.host, tts });
    await again.opened();
    await settle();
    assert.deepEqual(tts.spoken, []);
    await again.narrateStory().done;
    assert.deepEqual(tts.spoken, LINES);
  });

  void test("a line whose speech failed is voiced again on its own; one left for minutes is not", async () => {
    let failing = true;
    const tts = new Recorder();
    const flaky: TTSProvider = {
      speak: (text) =>
        failing && text === LINES[0]
          ? Promise.reject(new Error("503 Service Unavailable"))
          : tts.speak(text),
    };
    const ledger = new Ledger(28);
    const { s } = await open(flaky, ledger);
    await s.submit(BEAT);
    await s.speech("b1");
    const lines = s.record.beats[0]!.lines;
    assert.equal(lines[0]!.unnarrated, "failed");
    assert.equal(lines[2]!.unnarrated, "out");
    failing = false;
    ledger.left = 860;
    await s.retry();
    assert.notEqual(lines[0]!.audio, undefined);
    assert.equal(lines[2]!.audio, undefined);
    assert.equal(lines[2]!.unnarrated, "out");
  });
});
