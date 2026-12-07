/**
 * Tones on Web Audio: one oscillator per Tone node, following the
 * picture frame by frame.
 *
 * A Tone's timbre is a set of harmonic amplitudes from the shared
 * synthesizer (sound.ts in the scene package). Here they become the
 * oscillator's periodic wave, unnormalized, so it has the same
 * partials at the same levels a video of the story renders offline.
 * Its pitch and level glide to each new frame's values over a few
 * milliseconds, so a dragged slider bends the pitch without zipper
 * noise.
 *
 * While the story plays, a Tone sounds the whole time it is in the
 * scene. At rest, paused or at a turn's end, a drone that never stops
 * would wear on the listener, so a Tone sounds only while what it
 * follows moves, as when the user drags the slider it reads, and fades
 * a moment after they let go.
 */

import type { ToneState } from "@vizmode/scene";

/** How long a Tone at rest goes on after its sound last changed, in ms. */
const LINGER = 1200;

/** How quickly pitch and level follow, as Web Audio time constants. */
const GLIDE = 0.012;
const FADE = 0.03;

/** A Tone silent this long at rest gives up its oscillator, in ms. */
const IDLE = 2000;

interface Voice {
  readonly ctx: AudioContext;
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
  partials: string;
  /** When it last went silent, or null while it sounds. */
  quiet: number | null;
}

/** What a Tone last sounded like, and when that last changed. */
interface Heard {
  readonly freq: number;
  readonly gain: number;
  readonly partials: string;
  /** On the performance clock. */
  readonly changed: number;
}

export class Tones {
  readonly #voices = new Map<string, Voice>();
  readonly #heard = new Map<string, Heard>();

  /**
   * Follows the Tones of the frame just drawn: each sounds at its gain
   * while `live`, and otherwise only while its sound is changing.
   */
  update(
    ctx: AudioContext,
    out: AudioNode,
    states: readonly ToneState[],
    live: boolean,
  ): void {
    const now = performance.now();
    const at = ctx.currentTime;
    const seen = new Set<string>();
    for (const s of states) {
      seen.add(s.node);
      const partials = s.partials.join(",");
      const before = this.#heard.get(s.node);
      const moved =
        before === undefined
          ? live
          : Math.abs(s.freq - before.freq) > 1e-3 ||
            Math.abs(s.gain - before.gain) > 1e-4 ||
            partials !== before.partials;
      // A Tone first found at rest has not moved: it stays quiet.
      const changed = moved ? now : (before?.changed ?? -Infinity);
      this.#heard.set(s.node, {
        freq: s.freq,
        gain: s.gain,
        partials,
        changed,
      });
      const sounds = live || now - changed < LINGER;
      let v = this.#voices.get(s.node);
      if (v !== undefined && v.ctx !== ctx) {
        this.#drop(s.node);
        v = undefined;
      }
      if (v === undefined) {
        if (!sounds) {
          continue;
        }
        v = this.#voice(ctx, out, s, partials);
      }
      if (partials !== v.partials) {
        v.osc.setPeriodicWave(wave(ctx, s.partials));
        v.partials = partials;
      }
      v.osc.frequency.setTargetAtTime(s.freq, at, GLIDE);
      v.gain.gain.setTargetAtTime(sounds ? s.gain : 0, at, FADE);
      if (sounds) {
        v.quiet = null;
      } else {
        v.quiet ??= now;
        if (now - v.quiet > IDLE) {
          this.#drop(s.node);
        }
      }
    }
    for (const node of this.#heard.keys()) {
      if (!seen.has(node)) {
        this.#heard.delete(node);
      }
    }
    for (const [node, v] of this.#voices) {
      if (!seen.has(node)) {
        // Gone from the scene: fade out, then let it go.
        v.gain.gain.setTargetAtTime(0, at, FADE);
        v.osc.stop(at + 10 * FADE);
        this.#voices.delete(node);
      }
    }
  }

  /** Whether any Tone has a voice, sounding or fading. */
  get sounding(): boolean {
    return this.#voices.size > 0;
  }

  /** Fades every Tone out at once, as muting does. */
  silence(): void {
    for (const node of [...this.#voices.keys()]) {
      const v = this.#voices.get(node)!;
      v.gain.gain.setTargetAtTime(0, v.ctx.currentTime, FADE / 3);
      v.osc.stop(v.ctx.currentTime + 4 * FADE);
      this.#voices.delete(node);
    }
  }

  /** Forgets every voice, as when their context is replaced. */
  reset(): void {
    for (const node of [...this.#voices.keys()]) {
      this.#drop(node);
    }
  }

  #voice(
    ctx: AudioContext,
    out: AudioNode,
    s: ToneState,
    partials: string,
  ): Voice {
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(wave(ctx, s.partials));
    osc.frequency.value = s.freq;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    osc.connect(gain);
    gain.connect(out);
    osc.start();
    const v: Voice = { ctx, osc, gain, partials, quiet: null };
    this.#voices.set(s.node, v);
    return v;
  }

  #drop(node: string): void {
    const v = this.#voices.get(node);
    this.#voices.delete(node);
    try {
      v?.osc.stop();
      v?.gain.disconnect();
    } catch {
      // Its context is closed, or it has stopped already.
    }
  }
}

/**
 * A periodic wave with these harmonic amplitudes as sines, left
 * unnormalized so the levels are the synthesizer's own.
 */
function wave(ctx: AudioContext, partials: readonly number[]): PeriodicWave {
  const real = new Float32Array(partials.length + 1);
  const imag = new Float32Array(partials.length + 1);
  partials.forEach((a, k) => {
    imag[k + 1] = a;
  });
  return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
}
