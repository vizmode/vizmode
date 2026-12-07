import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { ToneState } from "@vizmode/scene";
import { PLUCK_ATTACK, partialRing, ringOf, voiceOf } from "@vizmode/scene";
import { Tones } from "../src/tones.ts";

/** An AudioParam that records what it is told, with its times. */
class Param {
  value = 0;
  events: { kind: string; value: number; at: number; tau?: number }[] = [];
  cancelScheduledValues(at: number): void {
    this.events = this.events.filter((e) => e.at < at);
  }
  setTargetAtTime(value: number, at: number, tau: number): void {
    this.events.push({ kind: "target", value, at, tau });
  }
}

/** A stand-in for the browser's AudioContext, as much of it as Tones uses. */
class Context {
  currentTime = 0;
  readonly sampleRate = 48_000;
  readonly oscillators: {
    frequency: Param;
    waves: number;
    stopped: boolean;
    to: unknown;
  }[] = [];
  readonly gains: { gain: Param; to: unknown }[] = [];

  createOscillator() {
    const osc = {
      frequency: new Param(),
      waves: 0,
      stopped: false,
      to: null as unknown,
      setPeriodicWave: () => {
        osc.waves++;
      },
      connect: (to: unknown) => {
        osc.to = to;
      },
      start: () => undefined,
      stop: () => {
        osc.stopped = true;
      },
    };
    this.oscillators.push(osc);
    return osc;
  }

  createGain() {
    const node = {
      gain: new Param(),
      to: null as unknown,
      connect: (to: unknown) => {
        node.to = to;
      },
      disconnect: () => undefined,
    };
    this.gains.push(node);
    return node;
  }

  createPeriodicWave() {
    return {};
  }
}

const out = {} as AudioNode;

function pluck(gain: number, freq = 220): ToneState {
  return {
    node: "string",
    freq,
    partials: voiceOf("pluck", 4, 1).partials,
    gain,
    pluck: true,
  };
}

void suite("Tones on Web Audio", () => {
  void test("a sustained Tone is one oscillator at its gain", () => {
    const ctx = new Context();
    const tones = new Tones();
    tones.update(
      ctx as unknown as AudioContext,
      out,
      [{ node: "hum", freq: 300, partials: [0.6, 0.4], gain: 0.2 }],
      true,
    );
    assert.equal(ctx.oscillators.length, 1);
    assert.equal(ctx.oscillators[0]!.waves, 1);
    const level = ctx.gains[0]!.gain.events.at(-1)!;
    assert.equal(level.value, 0.2);
  });

  void test("a plucked Tone is struck as it comes: each harmonic rings down at its own rate", () => {
    const ctx = new Context();
    const tones = new Tones();
    ctx.currentTime = 1;
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], true);
    // One sine per harmonic, each through a level of its own.
    assert.equal(ctx.oscillators.length, 4);
    assert.deepEqual(
      ctx.oscillators.map((o) => o.frequency.events.at(-1)!.value),
      [220, 440, 660, 880],
    );
    const partials = voiceOf("pluck", 4, 1).partials;
    const levels = ctx.gains.slice(1);
    levels.forEach((l, k) => {
      const [up, down] = l.gain.events;
      assert.equal(up!.value, partials[k]);
      assert.equal(up!.at, 1);
      assert.equal(down!.value, 0);
      assert.equal(down!.at, 1 + PLUCK_ATTACK);
      assert.equal(down!.tau, partialRing(ringOf(220), k));
    });
    // The Tone's gain over all of them is its gain.
    assert.equal(ctx.gains[0]!.gain.events.at(-1)!.value, 0.3);
  });

  void test("it is struck again only once its gain has been back to 0", () => {
    const ctx = new Context();
    const tones = new Tones();
    const strikes = () => ctx.gains[1]!.gain.events.filter((e) => e.value > 0);
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], true);
    ctx.currentTime = 0.5;
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], true);
    // A gain that only changes is no strike: the ring goes on.
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.2)], true);
    assert.equal(strikes().length, 1);
    ctx.currentTime = 1;
    tones.update(ctx as unknown as AudioContext, out, [pluck(0)], true);
    assert.equal(ctx.gains[0]!.gain.events.at(-1)!.value, 0, "damped");
    ctx.currentTime = 1.5;
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], true);
    assert.equal(strikes().length, 2);
    assert.equal(strikes()[1]!.at, 1.5);
    assert.equal(ctx.oscillators.length, 4, "the same voice is struck again");
  });

  void test("a pluck found at rest is not struck, but one the user raises from 0 rings out", () => {
    const ctx = new Context();
    const tones = new Tones();
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], false);
    assert.equal(ctx.oscillators.length, 0, "it stays quiet");
    tones.update(ctx as unknown as AudioContext, out, [pluck(0)], false);
    tones.update(ctx as unknown as AudioContext, out, [pluck(0.3)], false);
    assert.equal(ctx.oscillators.length, 4);
    assert.ok(ctx.gains[1]!.gain.events.some((e) => e.value > 0));
    assert.equal(ctx.gains[0]!.gain.events.at(-1)!.value, 0.3);
  });
});
