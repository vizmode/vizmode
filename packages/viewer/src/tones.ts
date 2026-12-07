/**
 * Tones on Web Audio: one voice per Tone node, following the picture
 * frame by frame.
 *
 * A Tone's timbre is a set of harmonic amplitudes from the shared
 * synthesizer (sound.ts in the scene package). A sustained Tone's
 * become one oscillator's periodic wave, unnormalized, so it has the
 * same partials at the same levels a video of the story renders
 * offline. A plucked Tone's partials die away at their own rates, so
 * each is an oscillator of its own with its own level, struck as the
 * synthesizer strikes a string. Pitch and level glide to each new
 * frame's values over a few milliseconds, so a dragged slider bends
 * the pitch without zipper noise.
 *
 * While the story plays, a Tone sounds the whole time it is in the
 * scene. At rest, paused or at a turn's end, a drone that never stops
 * would wear on the listener, so a Tone sounds only while what it
 * follows moves, as when the user drags the slider it reads, and fades
 * a moment after they let go. A plucked Tone dies away by itself, so
 * one struck at rest rings out.
 */

import type { ToneState } from "@vizmode/scene";
import { PLUCK_ATTACK, RING_OUT, partialRing, ringOf } from "@vizmode/scene";

/** How long a Tone at rest goes on after its sound last changed, in ms. */
const LINGER = 1200;

/** How quickly pitch and level follow, as Web Audio time constants. */
const GLIDE = 0.012;
const FADE = 0.03;

/**
 * How quickly a strike reaches its level, as a Web Audio time constant:
 * within 1% of it by the end of the pluck's attack.
 */
const STRIKE = PLUCK_ATTACK / 5;

/** A Tone silent this long at rest gives up its oscillator, in ms. */
const IDLE = 2000;

interface Voice {
  readonly ctx: AudioContext;
  /** One oscillator for a sustained Tone; one per partial for a pluck. */
  readonly oscs: readonly OscillatorNode[];
  /** For a pluck, each partial's level, which a strike sets ringing. */
  readonly levels: readonly GainNode[];
  readonly gain: GainNode;
  /** Whether it is plucked, and how many partials, which its nodes are made for. */
  readonly kind: string;
  /** The partials its wave or its strikes give. */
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
  /** How long a pluck goes on at rest once struck, in ms. */
  readonly rings: number;
}

export class Tones {
  readonly #voices = new Map<string, Voice>();
  readonly #heard = new Map<string, Heard>();

  /**
   * Follows the Tones of the frame just drawn: each sounds at its gain
   * while `live`, and otherwise only while its sound is changing. A
   * plucked Tone is struck where its gain rises from 0.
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
      const pluck = s.pluck === true;
      const partials = s.partials.join(",");
      const kind = pluck ? `pluck ${s.partials.length}` : "held";
      const before = this.#heard.get(s.node);
      const moved =
        before === undefined
          ? live
          : Math.abs(s.freq - before.freq) > 1e-3 ||
            Math.abs(s.gain - before.gain) > 1e-4 ||
            partials !== before.partials;
      // A Tone first found at rest has not moved: it stays quiet, and a
      // pluck found so is not struck.
      const changed = moved ? now : (before?.changed ?? -Infinity);
      const struck =
        pluck && s.gain > 0 && (before === undefined ? live : before.gain <= 0);
      const rings = struck
        ? RING_OUT * ringOf(s.freq) * 1000
        : (before?.rings ?? 0);
      this.#heard.set(s.node, {
        freq: s.freq,
        gain: s.gain,
        partials,
        changed,
        rings,
      });
      const sounds = live || now - changed < Math.max(LINGER, rings);
      let v = this.#voices.get(s.node);
      if (v !== undefined && (v.ctx !== ctx || v.kind !== kind)) {
        this.#drop(s.node);
        v = undefined;
      }
      if (v === undefined) {
        if (!sounds) {
          continue;
        }
        v = this.#voice(ctx, out, s, kind);
      }
      if (partials !== v.partials) {
        // A pluck takes its new partials at its next strike.
        if (!pluck) {
          v.oscs[0]!.setPeriodicWave(wave(ctx, s.partials));
        }
        v.partials = partials;
      }
      v.oscs.forEach((osc, k) => {
        // A pluck's oscillators are its harmonics, the first its own.
        osc.frequency.setTargetAtTime(s.freq * (k + 1), at, GLIDE);
      });
      if (struck) {
        strike(v, s, at);
      }
      // A strike comes in at once, not over a fade, or it would lose
      // the loudest of its ring.
      v.gain.gain.setTargetAtTime(
        sounds ? s.gain : 0,
        at,
        struck ? STRIKE : FADE,
      );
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
        for (const osc of v.oscs) {
          osc.stop(at + 10 * FADE);
        }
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
      for (const osc of v.oscs) {
        osc.stop(v.ctx.currentTime + 4 * FADE);
      }
      this.#voices.delete(node);
    }
  }

  /** Forgets every voice, as when their context is replaced. */
  reset(): void {
    for (const node of [...this.#voices.keys()]) {
      this.#drop(node);
    }
  }

  #voice(ctx: AudioContext, out: AudioNode, s: ToneState, kind: string): Voice {
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(out);
    const oscs: OscillatorNode[] = [];
    const levels: GainNode[] = [];
    if (s.pluck === true) {
      // Each harmonic its own sine, silent until struck.
      s.partials.forEach((_, k) => {
        const osc = ctx.createOscillator();
        osc.frequency.value = s.freq * (k + 1);
        const level = ctx.createGain();
        level.gain.value = 0;
        osc.connect(level);
        level.connect(gain);
        osc.start();
        oscs.push(osc);
        levels.push(level);
      });
    } else {
      const osc = ctx.createOscillator();
      osc.setPeriodicWave(wave(ctx, s.partials));
      osc.frequency.value = s.freq;
      osc.connect(gain);
      osc.start();
      oscs.push(osc);
    }
    const v: Voice = {
      ctx,
      oscs,
      levels,
      gain,
      kind,
      partials: s.partials.join(","),
      quiet: null,
    };
    this.#voices.set(s.node, v);
    return v;
  }

  #drop(node: string): void {
    const v = this.#voices.get(node);
    this.#voices.delete(node);
    try {
      for (const osc of v?.oscs ?? []) {
        osc.stop();
      }
      v?.gain.disconnect();
    } catch {
      // Its context is closed, or it has stopped already.
    }
  }
}

/**
 * Strikes a plucked voice at `at`: each harmonic rises over the pluck's
 * attack from wherever it is, without a click, to its amplitude, and
 * then dies away at its own rate, the higher the sooner, as the
 * synthesizer's pluck does. A harmonic past the Nyquist frequency stays
 * silent rather than fold back to another pitch.
 */
function strike(v: Voice, s: ToneState, at: number): void {
  const ring = ringOf(s.freq);
  const nyquist = v.ctx.sampleRate / 2;
  v.levels.forEach((level, k) => {
    const amp = s.freq * (k + 1) < nyquist ? s.partials[k]! : 0;
    level.gain.cancelScheduledValues(at);
    level.gain.setTargetAtTime(amp, at, STRIKE);
    level.gain.setTargetAtTime(0, at + PLUCK_ATTACK, partialRing(ring, k));
  });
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
