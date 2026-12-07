import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  DUCK,
  JUST_RATIOS,
  LIMIT_CEILING,
  LIMIT_KNEE,
  LIMIT_RANGE,
  SoundError,
  ToneRenderer,
  duckPoints,
  envelope,
  equalFrequency,
  levelAt,
  limit,
  noteFrequency,
  noteNumber,
  noteSamples,
  releaseOf,
  renderNote,
  resolvePlay,
  ringOf,
  voiceOf,
} from "../src/sound.ts";

const RATE = 48_000;

/**
 * How strongly `samples` carry a frequency: the magnitude of one DFT
 * bin there (Goertzel), per sample, so a sine of amplitude a reads a/2.
 */
function energy(samples: Float32Array, freq: number, rate = RATE): number {
  const w = (2 * Math.PI * freq) / rate;
  const c = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (const x of samples) {
    const s0 = x + c * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - c * s1 * s2) / samples.length;
}

const close = (a: number, b: number, eps = 1e-9) =>
  assert.ok(Math.abs(a - b) <= eps, `${a} is not within ${eps} of ${b}`);

void suite("notes", () => {
  void test("names count semitones from C, middle C being C4", () => {
    assert.equal(noteNumber("C4"), 60);
    assert.equal(noteNumber("A4"), 69);
    assert.equal(noteNumber("G#3"), 56);
    assert.equal(noteNumber("Ab3"), 56);
    assert.equal(noteNumber("Bb2"), 46);
    assert.equal(noteNumber("bb2"), 46, "a lower-case b is still B, then flat");
    assert.equal(noteNumber("C♯4"), 61);
    assert.equal(noteNumber("E♭4"), 63);
    assert.equal(noteNumber("F##4"), 67);
    assert.equal(noteNumber("C-1"), 0);
  });

  void test("equal temperament tunes from A4 at 440 Hz", () => {
    close(equalFrequency(69), 440);
    close(equalFrequency(81), 880);
    close(noteFrequency("C4"), 261.6255653005986);
    close(noteFrequency("G4") / noteFrequency("C4"), 2 ** (7 / 12));
  });

  void test("just tuning takes each name's ratio to the root", () => {
    const just = { tuning: "just" as const, root: noteFrequency("C4") };
    const c4 = noteFrequency("C4");
    close(noteFrequency("G4", just), (c4 * 3) / 2);
    close(noteFrequency("E4", just), (c4 * 5) / 4);
    close(noteFrequency("F#4", just), (c4 * 45) / 32, 1e-9);
    // An octave up and down keep the ratio.
    close(noteFrequency("G5", just), c4 * 3);
    close(noteFrequency("G3", just), (c4 * 3) / 4);
    // The root itself is as equal temperament tunes it.
    close(noteFrequency("C4", just), c4);
    assert.equal(JUST_RATIOS.length, 12);
  });

  void test("a ratio is a ratio to the root, and needs one", () => {
    close(noteFrequency("3/2", { tuning: "equal", root: 264 }), 396);
    close(noteFrequency("5:4", { tuning: "equal", root: 264 }), 330);
    assert.throws(() => noteFrequency("3/2"), /there is none; give "root"/);
  });

  void test("a bad name says what a note is", () => {
    assert.throws(
      () => noteNumber("H4"),
      /"H4" is not a note; a note is a letter A to G/,
    );
    assert.throws(() => noteNumber("C"), /"C" needs an octave, such as "C4"/);
    assert.throws(() => noteNumber("F#"), /such as "F#4"/);
    assert.throws(
      () => noteFrequency(30_000),
      /30000 Hz, outside what a speaker plays well; give 20 to 8000 Hz/,
    );
    assert.throws(() => noteFrequency("C0"), /"C0" is 16\.35 Hz/);
  });
});

void suite("voices", () => {
  void test("partials fall off as 1/k and sum to 1", () => {
    const v = voiceOf("harmonic", 4, 0.5);
    const sum = 1 + 1 / 2 + 1 / 3 + 1 / 4;
    assert.deepEqual(
      v.partials.map((a) => Math.round(a * 1e9)),
      [1, 1 / 2, 1 / 3, 1 / 4].map((a) => Math.round((a / sum) * 1e9)),
    );
    assert.equal(v.gain, 0.5);
    assert.deepEqual(voiceOf("sine", undefined, 0.3).partials, [1]);
    assert.deepEqual(voiceOf("harmonic", [2, 0, 2], 1).partials, [0.5, 0, 0.5]);
  });

  void test("a square is its odd harmonics, each 1/k as loud", () => {
    const v = voiceOf("square", undefined, 0.3);
    assert.equal(v.partials.length, 15);
    const odd = [1, 3, 5, 7, 9, 11, 13, 15].map((k) => 1 / k);
    const sum = odd.reduce((s, a) => s + a, 0);
    v.partials.forEach((a, i) => {
      const k = i + 1;
      assert.ok(
        Math.abs(a - (k % 2 === 1 ? 1 / k / sum : 0)) < 1e-12,
        `harmonic ${k}`,
      );
    });
    // Played, it swings between two levels, as a square does.
    const samples = renderNote({ freq: 220, voice: v, held: 0.5 }, 44_100);
    const mid = samples.subarray(4410, 4410 + 200);
    const peak = Math.max(...mid.map(Math.abs));
    const near = mid.filter((x) => Math.abs(x) > 0.6 * peak).length;
    assert.ok(near / mid.length > 0.6, `${near} of ${mid.length} near the top`);
    assert.equal(
      resolvePlay({ notes: ["C4"], wave: "square" }).voice.wave,
      "square",
    );
  });

  void test("a voice that cannot be says why", () => {
    assert.throws(() => voiceOf("sine", 4, 0.3), /a sine has one partial/);
    assert.throws(() => voiceOf("harmonic", 40, 0.3), /from 1 to 32/);
    assert.throws(
      () => voiceOf("harmonic", [0, 0], 0.3),
      /at least one above 0/,
    );
    assert.throws(
      () => voiceOf("harmonic", 4, 2),
      /"gain" is 2; give a number from 0/,
    );
  });
});

void suite("the synthesizer", () => {
  const note = {
    freq: 440,
    voice: voiceOf("harmonic", 3, 0.5),
    held: 0.5,
  };

  void test("the same note gives the same samples", () => {
    const a = renderNote(note, RATE);
    const b = renderNote(note, RATE);
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, renderNote({ ...note, freq: 441 }, RATE));
  });

  void test("a note lasts as long as it is held, then its release", () => {
    const samples = renderNote(note, RATE);
    assert.equal(samples.length, noteSamples(note, RATE));
    assert.equal(
      samples.length,
      Math.ceil((0.5 + releaseOf(note.voice)) * RATE),
    );
    // Silent at both ends, so it starts and stops without a click.
    assert.equal(samples[0], 0);
    assert.ok(Math.abs(samples.at(-1)!) < 1e-4);
    const peak = Math.max(...samples.map(Math.abs));
    assert.ok(peak > 0.3 && peak <= 0.5 + 1e-6, `peak ${peak}`);
  });

  void test("it sounds the note and its partials, and nothing between", () => {
    const held = renderNote({ ...note, held: 1 }, RATE).subarray(
      0.1 * RATE,
      0.9 * RATE,
    );
    const at = (f: number) => energy(held, f);
    // Three partials at 1, 1/2 and 1/3 of the voice's share.
    assert.ok(at(440) > 0.05, `440 Hz: ${at(440)}`);
    close(at(880) / at(440), 0.5, 0.02);
    close(at(1320) / at(440), 1 / 3, 0.02);
    for (const f of [660, 1100, 1760, 300]) {
      assert.ok(at(f) < at(440) / 50, `${f} Hz: ${at(f)}`);
    }
  });

  void test("a sine has one partial", () => {
    const s = renderNote(
      { freq: 300, voice: voiceOf("sine", undefined, 0.5), held: 1 },
      RATE,
    ).subarray(0.1 * RATE, 0.9 * RATE);
    assert.ok(energy(s, 300) > 0.1);
    assert.ok(energy(s, 600) < energy(s, 300) / 100);
  });

  void test("partials above the Nyquist frequency are left out", () => {
    const s = renderNote(
      { freq: 3000, voice: voiceOf("harmonic", 32, 1), held: 0.2 },
      8000,
    );
    // 3 kHz's second partial, 6 kHz, would alias to 2 kHz at 8 kHz.
    assert.ok(energy(s, 2000, 8000) < energy(s, 3000, 8000) / 100);
  });

  void test("the envelope rises, settles, holds and lets go", () => {
    assert.equal(envelope(0, 1, 0.3), 0);
    close(envelope(0.012, 1, 0.3), 1, 1e-6);
    assert.ok(envelope(0.9, 1, 0.3) > 0.69 && envelope(0.9, 1, 0.3) < 0.71);
    close(envelope(1.15, 1, 0.3), envelope(1, 1, 0.3) / 2, 1e-6);
    assert.equal(envelope(1.3, 1, 0.3), 0);
    // A pluck dies away by itself, and its envelope only shapes the ends.
    close(envelope(0.5, 1, 0.15, true), 1);
  });

  void test("a pluck dies away, its higher partials first", () => {
    const s = renderNote(
      { freq: 220, voice: voiceOf("pluck", undefined, 0.5), held: 2 },
      RATE,
    );
    const early = s.subarray(0, 0.2 * RATE);
    const late = s.subarray(1 * RATE, 1.2 * RATE);
    assert.ok(energy(late, 220) < energy(early, 220) / 2);
    assert.ok(
      energy(late, 880) / energy(late, 220) <
        energy(early, 880) / energy(early, 220),
    );
  });
});

void suite("ducking", () => {
  void test("the sound beneath dips for a spoken line and comes back once it ends", () => {
    const points = duckPoints([{ start: 2, end: 3 }]);
    assert.equal(levelAt(points, 0), 1);
    assert.equal(levelAt(points, 2), DUCK);
    assert.equal(levelAt(points, 2.5), DUCK);
    assert.ok(levelAt(points, 1.97) < 1 && levelAt(points, 1.97) > DUCK);
    assert.equal(levelAt(points, 5), 1);
  });

  void test("lines close together are one dip, not a bob between them", () => {
    const points = duckPoints([
      { start: 1, end: 1.4 },
      { start: 1.5, end: 2 },
      { start: 5, end: 6 },
    ]);
    assert.equal(levelAt(points, 1.45), DUCK);
    assert.equal(levelAt(points, 4), 1);
    assert.equal(points.length, 8);
  });
});

void suite("the limiter", () => {
  void test("passes what is below its knee, and bends peaks below its ceiling", () => {
    assert.equal(limit(0.5), 0.5);
    assert.equal(limit(-LIMIT_KNEE), -LIMIT_KNEE);
    assert.ok(limit(1.1) < LIMIT_CEILING && limit(1.1) > LIMIT_KNEE);
    assert.ok(limit(1.1) > limit(1));
    assert.ok(limit(LIMIT_RANGE) < LIMIT_CEILING);
    assert.equal(limit(-1.3), -limit(1.3));
    assert.equal(limit(5), limit(LIMIT_RANGE));
    // Smooth through the knee: no step, no corner a click could hide in.
    close(limit(LIMIT_KNEE + 1e-6), LIMIT_KNEE + 1e-6, 1e-9);
  });
});

void suite("Tones, rendered offline", () => {
  const partials = [1];

  void test("a Tone sounds its frequency, and glides between moments", () => {
    const states = (k: number) =>
      k < 0 || k > 30
        ? []
        : [{ node: "t", freq: 300 + 10 * k, partials, gain: 0.5 }];
    const r = new ToneRenderer(RATE, 30, states);
    const out = new Float32Array(RATE);
    // Two blocks, to show the phase carries across them.
    r.render(out.subarray(0, RATE / 2), 0);
    r.render(out.subarray(RATE / 2), RATE / 2);
    const first = out.subarray(0, 0.05 * RATE);
    assert.ok(energy(first, 302) > 0.15, `${energy(first, 302)}`);
    const later = out.subarray(0.5 * RATE, 0.55 * RATE);
    assert.ok(energy(later, 452) > 0.15, `${energy(later, 452)}`);
    // No jump anywhere: each step is no larger than a 600 Hz sine's.
    let worst = 0;
    for (let i = 1; i < out.length; i++) {
      worst = Math.max(worst, Math.abs(out[i]! - out[i - 1]!));
    }
    assert.ok(worst < 0.5 * ((2 * Math.PI * 600) / RATE), `${worst}`);
  });

  void test("a Tone fades in as it comes and out as it goes", () => {
    const states = (k: number) =>
      k >= 3 && k < 6 ? [{ node: "t", freq: 400, partials, gain: 0.5 }] : [];
    const out = new Float32Array(RATE / 2);
    new ToneRenderer(RATE, 30, states).render(out, 0);
    const step = RATE / 30;
    assert.ok(out.subarray(0, 2 * step).every((x) => x === 0));
    const near = (from: number) =>
      Math.max(...out.subarray(from, from + 40).map(Math.abs));
    assert.ok(near(2 * step) < 0.05, "it starts from silence");
    assert.ok(near(4 * step) > 0.4);
    assert.ok(out.subarray(6 * step).every((x) => x === 0));
  });

  void test("a plucked Tone is struck as it comes and dies away by itself, its higher partials first", () => {
    const voice = voiceOf("pluck", undefined, 1);
    const states = (k: number) =>
      k >= 0 && k <= 120
        ? [
            {
              node: "t",
              freq: 220,
              partials: voice.partials,
              gain: 0.5,
              pluck: true as const,
            },
          ]
        : [];
    const out = new Float32Array(4 * RATE);
    new ToneRenderer(RATE, 30, states).render(out, 0);
    const at = (s: number) => out.subarray(s * RATE, (s + 0.2) * RATE);
    const early = at(0);
    const late = at(1);
    const later = at(3);
    // The fundamental falls by e^-1 over the string's ring, measured
    // over 0.2 s windows a second apart.
    const fall = energy(late, 220) / energy(early, 220);
    const ring = ringOf(220);
    close(fall, Math.exp(-1 / ring), 0.05);
    assert.ok(energy(later, 220) < 0.1 * energy(early, 220));
    // Its fourth harmonic, from the start, falls faster than its first.
    assert.ok(
      energy(late, 880) / energy(early, 880) < 0.5 * fall,
      `${energy(late, 880) / energy(early, 880)} against ${fall}`,
    );
    // Struck from silence, without a click: the attack is a few ms.
    assert.equal(out[0], 0);
    const peak = Math.max(...out.subarray(0, 0.05 * RATE).map(Math.abs));
    assert.ok(peak > 0.2, `${peak}`);
    assert.ok(
      Math.max(...out.subarray(0, 20).map(Math.abs)) < 0.05,
      "it rises over its attack",
    );
  });

  void test("a plucked Tone's gain back to 0 stops it, and rising again strikes it again", () => {
    const partials = voiceOf("pluck", 4, 1).partials;
    // Sounding from moment 0, silent at 45 to 59, and back at 60.
    const states = (k: number) => [
      {
        node: "t",
        freq: 330,
        partials,
        gain: k >= 45 && k < 60 ? 0 : 0.5,
        pluck: true as const,
      },
    ];
    const out = new Float32Array(3 * RATE);
    new ToneRenderer(RATE, 30, states).render(out, 0);
    const window = (s: number) => out.subarray(s * RATE, s * RATE + 0.1 * RATE);
    const first = energy(window(0.02), 330);
    const fading = energy(window(1.35), 330);
    assert.ok(fading < 0.4 * first, `${fading} against ${first}`);
    // Damped: nothing while the gain is 0.
    assert.ok(window(1.55).every((x) => x === 0));
    // Struck again, as loud as the first time.
    const again = energy(window(2.02), 330);
    close(again / first, 1, 0.1);
  });

  void test("a plucked Tone renders the same block by block as at once", () => {
    const partials = voiceOf("pluck", undefined, 1).partials;
    const states = (k: number) => [
      {
        node: "p",
        freq: 200 + 2 * k,
        partials,
        gain: k % 20 < 12 ? 0.4 : 0,
        pluck: true as const,
      },
    ];
    const whole = new Float32Array(30000);
    new ToneRenderer(RATE, 30, states).render(whole, 0);
    const pieces = new Float32Array(30000);
    const r = new ToneRenderer(RATE, 30, states);
    for (let from = 0; from < 30000; from += 1234) {
      r.render(pieces.subarray(from, Math.min(30000, from + 1234)), from);
    }
    assert.deepEqual(pieces, whole);
  });

  void test("a pluck's level is the synthesizer's: a played pluck and a plucked Tone agree", () => {
    const voice = voiceOf("pluck", 6, 0.5);
    const note = renderNote({ freq: 196, voice, held: 3 }, RATE);
    const states = (k: number) =>
      k >= 0 && k <= 90
        ? [
            {
              node: "t",
              freq: 196,
              partials: voice.partials,
              gain: 0.5,
              pluck: true as const,
            },
          ]
        : [];
    const tone = new Float32Array(2 * RATE);
    new ToneRenderer(RATE, 30, states).render(tone, 0);
    for (const s of [0.1, 0.8, 1.6]) {
      const a = note.subarray(s * RATE, (s + 0.1) * RATE);
      const b = tone.subarray(s * RATE, (s + 0.1) * RATE);
      for (const f of [196, 392, 784]) {
        close(energy(b, f) / energy(a, f), 1, 0.02);
      }
    }
  });

  void test("rendering is the same block by block as at once", () => {
    const states = (k: number) => [
      { node: "a", freq: 220 + k, partials: [0.6, 0.4], gain: 0.3 },
    ];
    const whole = new Float32Array(9000);
    new ToneRenderer(RATE, 30, states).render(whole, 0);
    const pieces = new Float32Array(9000);
    const r = new ToneRenderer(RATE, 30, states);
    for (let from = 0; from < 9000; from += 1234) {
      r.render(pieces.subarray(from, Math.min(9000, from + 1234)), from);
    }
    assert.deepEqual(pieces, whole);
  });
});

void suite("a play step's spec", () => {
  void test("resolves notes, chords and ratios", () => {
    const p = resolvePlay({
      notes: ["C4", ["E4", "G4"], 440, "3/2"],
      root: 200,
      wave: "sine",
    });
    assert.deepEqual(
      p.entries.map((e) => e.label),
      ["C4", "E4+G4", "440 Hz", "3/2"],
    );
    assert.equal(p.entries[1]!.freqs.length, 2);
    assert.equal(p.entries[3]!.freqs[0], 300);
    assert.deepEqual(p.voice.partials, [1]);
    assert.deepEqual(p.pulses, [[], [], [], []]);
  });

  void test("pulses one node per entry, or one for every entry", () => {
    assert.deepEqual(
      resolvePlay({ notes: ["C4", "D4"], pulse: ["a", "b"] }).pulses,
      [["a"], ["b"]],
    );
    assert.deepEqual(resolvePlay({ notes: ["C4", "D4"], pulse: "s" }).pulses, [
      ["s"],
      ["s"],
    ]);
    assert.throws(
      () => resolvePlay({ notes: ["C4", "D4", "E4"], pulse: ["a", "b"] }),
      /"pulse" names 2 nodes for 3 entries of "notes"/,
    );
  });

  void test("says what is wrong, for its author", () => {
    const wrong = (spec: unknown) => () => resolvePlay(spec);
    assert.throws(wrong({ notes: ["C4"], duration: 2 }), /never seconds/);
    assert.throws(wrong({ notes: [] }), /"notes" is empty/);
    assert.throws(wrong({ notes: [[["C4"]]] }), /nests one level/);
    assert.throws(
      wrong({ notes: ["C4"], tuning: "just" }),
      /give "root": "C4"/,
    );
    assert.throws(
      wrong({ notes: ["C4"], wave: "triangle" }),
      /"wave" is "triangle"/,
    );
    assert.throws(wrong({}), /needs "notes"/);
    assert.throws(wrong("C4"), SoundError);
  });
});
