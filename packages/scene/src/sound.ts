/**
 * Sound: notes, tunings and one small synthesizer, in plain code.
 *
 * A beat plays notes with a `play` step, timed like every other step,
 * and a Tone node sounds while it is in the scene, following its props.
 * Everything that makes those sounds lives here, so the viewer, a video
 * of the story and its web page all hear one definition: the viewer
 * feeds the samples this module writes to Web Audio, and a video mixes
 * the same samples, rendered offline, under its narration.
 *
 * The synthesizer is additive. A voice is a set of harmonic partials,
 * each a sine at a whole multiple of the note's frequency, shaped by an
 * envelope. That is enough for what explainers need: a pure tone for
 * beating, a harmonic one whose overtones make consonance audible, and
 * a pluck. It is deterministic: the same note gives the same samples.
 *
 * Nothing here knows about seconds in a beat. A play step's notes start
 * and stop where its words fall, which the schedule resolves; this
 * module only turns a resolved note into samples.
 */

/** The pitch the others are tuned from. */
import * as libm from "./libm.ts";

export const A4 = 440;

/** The lowest and highest frequencies a note or Tone may have, in Hz. */
export const MIN_FREQ = 20;
export const MAX_FREQ = 8000;

/** The most partials a voice may have. */
export const MAX_PARTIALS = 32;

/** How loud a played note is, unless its step says. */
export const NOTE_GAIN = 0.3;

/**
 * How loud a Tone is, unless its props say: quieter than a note, since
 * it lasts, and the narration does not dip under it.
 */
export const TONE_GAIN = 0.12;

/** A harmonic voice's partials when none are given. */
export const HARMONIC_PARTIALS = 6;

/** A pluck's partials when none are given. */
export const PLUCK_PARTIALS = 10;

/**
 * A square's harmonics when none are given, of which the odd sound:
 * through the 15th, enough for its hollow, buzzing edge.
 */
export const SQUARE_PARTIALS = 15;

/**
 * How far a scene's notes and Tones drop while the narration speaks:
 * about 8 dB, so every word is heard over them. The voice itself is
 * never turned down; it is what the listener follows.
 */
export const DUCK = 0.4;

/** How long the sound under a line takes to drop before it, and to come back after. */
export const DUCK_FALL = 0.06;
export const DUCK_RISE = 0.25;

export type Wave = "sine" | "harmonic" | "pluck" | "square";
export type Tuning = "equal" | "just";

/** What a voice sounds like: its partials' amplitudes, and how loud. */
export interface Voice {
  readonly wave: Wave;
  /**
   * The amplitude of each harmonic, the fundamental first, scaled so
   * they sum to 1: a voice's peak is its gain however many it has.
   */
  readonly partials: readonly number[];
  readonly gain: number;
}

/** A problem with a note or a voice, written for the beat's author. */
export class SoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SoundError";
  }
}

const LETTERS: Readonly<Record<string, number>> = {
  c: 0,
  d: 2,
  e: 4,
  f: 5,
  g: 7,
  a: 9,
  b: 11,
};

const NOTE_NAME = /^([A-Ga-g])([#♯]{1,2}|[b♭]{1,2})?(-?\d)$/;

const NOTE_HELP =
  'a note is a letter A to G, an optional # or b, and an octave: "C4" is middle C, "G#3", "Bb2"';

/**
 * The MIDI number of a note name: "C4" is 60 and "A4" 69. Sharps and
 * flats are # and b (or ♯ and ♭), up to two of either.
 */
export function noteNumber(name: string): number {
  const m = NOTE_NAME.exec(name.trim());
  if (m === null) {
    const bare = /^([A-Ga-g])([#♯b♭]*)$/.exec(name.trim());
    throw new SoundError(
      bare !== null
        ? `"${name}" needs an octave, such as "${bare[1]!.toUpperCase()}${bare[2]}4"; ${NOTE_HELP}`
        : `"${name}" is not a note; ${NOTE_HELP}`,
    );
  }
  const accidental = m[2] ?? "";
  const shift = Array.from(accidental).reduce(
    (n, c) => n + (c === "#" || c === "♯" ? 1 : -1),
    0,
  );
  return 12 * (Number(m[3]) + 1) + LETTERS[m[1]!.toLowerCase()]! + shift;
}

/** A MIDI number's frequency in equal temperament, from A4 = 440 Hz. */
export function equalFrequency(midi: number): number {
  return A4 * libm.pow(2, (midi - 69) / 12);
}

/**
 * Just intonation's ratios for the twelve semitones above a root: the
 * small whole-number ratios of five-limit tuning, which equal
 * temperament approximates. The tritone is 45/32.
 */
export const JUST_RATIOS: readonly number[] = [
  1,
  16 / 15,
  9 / 8,
  6 / 5,
  5 / 4,
  4 / 3,
  45 / 32,
  3 / 2,
  8 / 5,
  5 / 3,
  9 / 5,
  15 / 8,
];

/** A frequency a note or a Tone may have, or why not. */
export function checkFrequency(hz: number, what: string): number {
  if (!Number.isFinite(hz)) {
    throw new SoundError(`${what} is not a number of Hz`);
  }
  if (hz < MIN_FREQ || hz > MAX_FREQ) {
    throw new SoundError(
      `${what} is ${round(hz)} Hz, outside what a speaker plays well; give ${MIN_FREQ} to ${MAX_FREQ} Hz (A4 is 440, middle C 261.6)`,
    );
  }
  return hz;
}

/** How a note is tuned: equal temperament, or just against a root. */
export interface TuningSpec {
  readonly tuning: Tuning;
  /** The root's frequency, for just ratios and ratio notes. */
  readonly root?: number;
}

/**
 * A note's frequency: a name ("C4"), a frequency in Hz (440), or a
 * ratio to the root ("3/2"). In just tuning a name is tuned by its
 * interval from the root.
 */
export function noteFrequency(
  note: string | number,
  tuning: TuningSpec = { tuning: "equal" },
): number {
  if (typeof note === "number") {
    return checkFrequency(note, round(note));
  }
  const ratio = /^(\d+(?:\.\d+)?)\s*[/:]\s*(\d+(?:\.\d+)?)$/.exec(note.trim());
  if (ratio !== null) {
    if (tuning.root === undefined) {
      throw new SoundError(
        `"${note}" is a ratio to a root, and there is none; give "root": "C4" (or a frequency) for it to be a ratio of`,
      );
    }
    const den = Number(ratio[2]);
    if (den === 0) {
      throw new SoundError(`"${note}" divides by zero`);
    }
    return checkFrequency(
      (tuning.root * Number(ratio[1])) / den,
      `"${note}" of the root`,
    );
  }
  const midi = noteNumber(note);
  if (tuning.tuning === "equal" || tuning.root === undefined) {
    return checkFrequency(equalFrequency(midi), `"${note}"`);
  }
  // The root's own name is not known here, only its frequency: the
  // interval counts from the nearest equal-tempered note to it.
  const rootMidi = Math.round(69 + 12 * libm.log2(tuning.root / A4));
  const d = midi - rootMidi;
  const octave = Math.floor(d / 12);
  return checkFrequency(
    tuning.root * JUST_RATIOS[d - 12 * octave]! * libm.pow(2, octave),
    `"${note}"`,
  );
}

/**
 * A voice from what a step or a Tone says: its wave, its partials (a
 * count of harmonics falling off as 1/k, or each one's amplitude) and
 * its gain.
 */
export function voiceOf(
  wave: Wave,
  partials: number | readonly number[] | undefined,
  gain: number,
): Voice {
  if (!(Number.isFinite(gain) && gain >= 0 && gain <= 1)) {
    throw new SoundError(
      `"gain" is ${String(gain)}; give a number from 0 (silent) to 1 (loudest)`,
    );
  }
  if (wave === "sine") {
    if (partials !== undefined && partials !== 1) {
      throw new SoundError(
        `a sine has one partial; leave "partials" out, or give "wave": "harmonic" for overtones`,
      );
    }
    return { wave, partials: [1], gain };
  }
  let amps: number[];
  if (partials === undefined || typeof partials === "number") {
    const n =
      partials ??
      (wave === "pluck"
        ? PLUCK_PARTIALS
        : wave === "square"
          ? SQUARE_PARTIALS
          : HARMONIC_PARTIALS);
    if (!Number.isInteger(n) || n < 1 || n > MAX_PARTIALS) {
      throw new SoundError(
        `"partials" is ${String(n)}; give a whole number of harmonics from 1 to ${MAX_PARTIALS}, or a list of their amplitudes`,
      );
    }
    // A square wave is its odd harmonics alone, each 1/k as loud.
    amps = Array.from({ length: n }, (_, k) =>
      wave === "square" && k % 2 === 1 ? 0 : 1 / (k + 1),
    );
  } else {
    // A spec from JSON may hold anything here, whatever its type says.
    const list: readonly unknown[] = Array.isArray(partials) ? partials : [];
    const valid = list.filter(
      (a): a is number => typeof a === "number" && Number.isFinite(a) && a >= 0,
    );
    if (
      list.length === 0 ||
      list.length > MAX_PARTIALS ||
      valid.length !== list.length ||
      !valid.some((a) => a > 0)
    ) {
      throw new SoundError(
        `"partials" as a list gives each harmonic's amplitude, the fundamental first, such as [1, 0, 0.33, 0, 0.2]: 1 to ${MAX_PARTIALS} numbers, none negative, at least one above 0`,
      );
    }
    amps = valid;
  }
  const sum = amps.reduce((s, a) => s + a, 0);
  return { wave, partials: amps.map((a) => a / sum), gain };
}

/** What a play step asks for, as written. */
export interface PlaySpec {
  /**
   * The notes: names ("C4"), frequencies in Hz (440), or ratios to the
   * root ("3/2"). A list inside the list is a chord, sounding at once.
   */
  readonly notes:
    | string
    | number
    | readonly (string | number | readonly (string | number)[])[];
  readonly wave?: Wave;
  readonly partials?: number | readonly number[];
  readonly tuning?: Tuning;
  /** The note or frequency that just ratios and ratio notes count from. */
  readonly root?: string | number;
  readonly gain?: number;
  /**
   * Nodes, or parts of them, to pulse as the notes sound: one per entry
   * of "notes", in order, or one for every entry.
   */
  readonly pulse?: string | readonly string[];
}

const PLAY_KEYS = [
  "notes",
  "wave",
  "partials",
  "tuning",
  "root",
  "gain",
  "pulse",
];

/** One entry of a play step's notes: a note, or a chord. */
export interface PlayEntry {
  /** For messages and film labels: "C4", "C4+E4+G4", "3/2", "440 Hz". */
  readonly label: string;
  readonly freqs: readonly number[];
}

/** A play step, checked and resolved. */
export interface ResolvedPlay {
  readonly entries: readonly PlayEntry[];
  readonly voice: Voice;
  /** The names to pulse with each entry, by entry; empty when none. */
  readonly pulses: readonly (readonly string[])[];
}

/**
 * Checks a play step's spec and resolves its notes to frequencies.
 * Every problem is a SoundError saying what to write instead.
 */
export function resolvePlay(spec: unknown): ResolvedPlay {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) {
    throw new SoundError(
      `"play" is an object: {"notes": ["C4", "G4"], "wave"?: "sine" | "harmonic" | "pluck" | "square"}`,
    );
  }
  const s = spec as Record<string, unknown>;
  const unknown = Object.keys(s).filter((k) => !PLAY_KEYS.includes(k));
  if (unknown.length > 0) {
    const hint = unknown.some((k) =>
      ["duration", "seconds", "length", "delay"].includes(k),
    )
      ? `; a note lasts as its step does, to a word ("over") or for about a second, never seconds`
      : "";
    throw new SoundError(
      `"play" has no ${unknown.map((k) => `"${k}"`).join(", ")}; it takes ${PLAY_KEYS.join(", ")}${hint}`,
    );
  }
  const wave = s.wave ?? "harmonic";
  if (
    wave !== "sine" &&
    wave !== "harmonic" &&
    wave !== "pluck" &&
    wave !== "square"
  ) {
    throw new SoundError(
      `"wave" is ${JSON.stringify(wave)}; give "sine" (pure), "harmonic" (with overtones), "pluck" (a plucked string) or "square" (hollow and buzzing)`,
    );
  }
  const tuning = s.tuning ?? "equal";
  if (tuning !== "equal" && tuning !== "just") {
    throw new SoundError(
      `"tuning" is ${JSON.stringify(tuning)}; give "equal" (equal temperament, the default) or "just" (small whole-number ratios to "root")`,
    );
  }
  let root: number | undefined;
  if (s.root !== undefined) {
    if (typeof s.root !== "string" && typeof s.root !== "number") {
      throw new SoundError(`"root" is a note, such as "C4", or a frequency`);
    }
    root = noteFrequency(s.root);
  } else if (tuning === "just") {
    throw new SoundError(
      `just tuning counts each note's interval from a root; give "root": "C4" (the key's tonic)`,
    );
  }
  const partials = s.partials;
  if (
    partials !== undefined &&
    typeof partials !== "number" &&
    !Array.isArray(partials)
  ) {
    throw new SoundError(
      `"partials" is a number of harmonics, or a list of their amplitudes`,
    );
  }
  const gain = s.gain ?? NOTE_GAIN;
  if (typeof gain !== "number") {
    throw new SoundError(`"gain" is a number from 0 to 1`);
  }
  const voice = voiceOf(
    wave,
    partials as number | readonly number[] | undefined,
    gain,
  );
  const tune: TuningSpec = root === undefined ? { tuning } : { tuning, root };
  const one = (note: unknown): { label: string; freq: number } => {
    if (typeof note === "number") {
      return { label: `${round(note)} Hz`, freq: noteFrequency(note, tune) };
    }
    if (typeof note === "string") {
      return { label: note.trim(), freq: noteFrequency(note, tune) };
    }
    throw new SoundError(
      `${JSON.stringify(note)} is not a note; ${NOTE_HELP}, or a frequency in Hz, or a ratio to "root" such as "3/2"`,
    );
  };
  const raw = s.notes;
  if (raw === undefined) {
    throw new SoundError(`"play" needs "notes", such as ["C4", "G4"]`);
  }
  const list = Array.isArray(raw) ? (raw as unknown[]) : [raw];
  if (list.length === 0) {
    throw new SoundError(`"notes" is empty; give at least one note`);
  }
  const entries = list.map((entry): PlayEntry => {
    if (Array.isArray(entry)) {
      if (entry.length === 0) {
        throw new SoundError(`a chord in "notes" is empty`);
      }
      const notes = (entry as unknown[]).map((n) => {
        if (Array.isArray(n)) {
          throw new SoundError(
            `"notes" nests one level: a list inside it is a chord of notes, not of chords`,
          );
        }
        return one(n);
      });
      return {
        label: notes.map((n) => n.label).join("+"),
        freqs: notes.map((n) => n.freq),
      };
    }
    const n = one(entry);
    return { label: n.label, freqs: [n.freq] };
  });
  let pulses: (readonly string[])[] = entries.map(() => []);
  if (s.pulse !== undefined) {
    const names =
      typeof s.pulse === "string"
        ? [s.pulse]
        : Array.isArray(s.pulse) &&
            s.pulse.length > 0 &&
            s.pulse.every((p): p is string => typeof p === "string")
          ? s.pulse
          : null;
    if (names === null) {
      throw new SoundError(
        `"pulse" names the node (or part, "keys.c4") to pulse as the notes sound, or a list of them, one per entry of "notes"`,
      );
    }
    if (names.length === 1) {
      pulses = entries.map(() => names);
    } else if (names.length === entries.length) {
      pulses = names.map((n) => [n]);
    } else {
      throw new SoundError(
        `"pulse" names ${names.length} nodes for ${entries.length} entries of "notes"; give one per entry, in the same order, or one for them all`,
      );
    }
  }
  return { entries, voice, pulses };
}

/** A chord the user sets off, resolved: its notes and its voice. */
export interface ResolvedChord {
  /** Empty when the spec gives no notes, as for a key's own. */
  readonly freqs: readonly number[];
  readonly label: string;
  readonly voice: Voice;
}

/**
 * Checks what a click or a Slider plays, written as a play step's sound
 * is but without "pulse": notes that sound together, as one chord, and
 * their voice. The notes may be left out where the thing pressed has
 * its own, as a Keyboard's keys do. Every problem is a SoundError.
 */
export function resolveChord(spec: unknown): ResolvedChord {
  if (typeof spec !== "object" || spec === null || Array.isArray(spec)) {
    throw new SoundError(
      `"play" is an object, such as {"notes": ["C4", "E4", "G4"], "wave"?: "pluck"}`,
    );
  }
  const s = spec as Record<string, unknown>;
  if (s.pulse !== undefined) {
    throw new SoundError(
      `"pulse" belongs to a play step; what the user presses lights as they press it`,
    );
  }
  const notes = s.notes;
  if (Array.isArray(notes) && notes.some((n) => Array.isArray(n))) {
    throw new SoundError(
      `"notes" here sound together as one chord, so they are one flat list, such as ["C4", "E4", "G4"]`,
    );
  }
  const given = notes !== undefined;
  const resolved = resolvePlay({
    ...s,
    // The voice is checked with a stand-in note when the notes are the
    // pressed key's own.
    notes: given ? [Array.isArray(notes) ? notes : [notes]] : ["C4"],
  });
  const entry = resolved.entries[0]!;
  return {
    freqs: given ? entry.freqs : [],
    label: given ? entry.label : "",
    voice: resolved.voice,
  };
}

/**
 * How long a note the user presses is held at most: past this it lets
 * go by itself, as a play step's note does after about a second, so a
 * pointer held down never drones.
 */
export const PRESS_HOLD = 2;

/**
 * How long a note set off with no release to wait for is held, as one
 * a Slider sounds where it lands, or a node that changes a param as it
 * plays its chord: as a key tapped is, shorter than a play step's note,
 * since the user may set off the next at once.
 */
export const TAP_HOLD = 0.6;

/** How long each part of a note's envelope takes, in seconds. */
const ATTACK = 0.012;
export const PLUCK_ATTACK = 0.004;
/** A held note falls from its attack to this level of it. */
const SUSTAIN = 0.7;
const DECAY = 0.09;

/** How long a note rings after it is let go, at most, in seconds. */
export const NOTE_RELEASE = 0.3;

/**
 * How long a note rings after it is let go. A pluck has mostly died
 * away by then and needs less.
 */
export function releaseOf(voice: Voice): number {
  return voice.wave === "pluck" ? NOTE_RELEASE / 2 : NOTE_RELEASE;
}

/** A note to render: its frequency, voice, and how long it is held. */
export interface NoteSound {
  readonly freq: number;
  readonly voice: Voice;
  /** Seconds from its start to when it is let go; it rings past that. */
  readonly held: number;
}

/**
 * How long a plucked string of this pitch takes to die to about a
 * third (1/e) of its strike, its fundamental, in seconds: a low string
 * rings longer than a high one. It is the sound's own time, as a real
 * string's is, never a beat's.
 */
export function ringOf(freq: number): number {
  return Math.min(2, Math.max(0.25, 0.9 * Math.sqrt(261.6 / freq)));
}

/**
 * How long harmonic `k` (0 the fundamental) of a string ringing for
 * `ring` takes to die to 1/e: higher partials die away faster, as on a
 * real string, so a pluck darkens as it fades.
 */
export function partialRing(ring: number, k: number): number {
  return ring / (1 + 0.5 * k);
}

/**
 * The level of harmonic `k` of a struck string `t` seconds after the
 * strike, from 0 to 1: up over the pluck's attack, then dying away.
 */
export function pluckLevel(t: number, ring: number, k: number): number {
  if (t <= 0) {
    return 0;
  }
  return Math.min(1, t / PLUCK_ATTACK) * libm.exp(-t / partialRing(ring, k));
}

/**
 * How many of its ring times a struck string sounds for before it is
 * as good as silent: e^-5 is under 1% of the strike, 43 dB down.
 */
export const RING_OUT = 5;

/** How many samples a note fills, its release included. */
export function noteSamples(note: NoteSound, rate: number): number {
  return Math.ceil((note.held + releaseOf(note.voice)) * rate);
}

/**
 * A note's samples, mono, at `rate` samples a second, from its start
 * through its release. Partials at or above the Nyquist frequency are
 * left out, since they would alias to other pitches.
 */
export function renderNote(
  note: NoteSound,
  rate: number,
): Float32Array<ArrayBuffer> {
  const out = new Float32Array(noteSamples(note, rate));
  const { voice, freq, held } = note;
  const release = releaseOf(voice);
  const pluck = voice.wave === "pluck";
  const ring = ringOf(freq);
  voice.partials.forEach((amp, k) => {
    const f = freq * (k + 1);
    if (amp === 0 || f >= rate / 2) {
      return;
    }
    const w = (2 * Math.PI * f) / rate;
    const tau = partialRing(ring, k);
    for (let i = 0; i < out.length; i++) {
      const t = i / rate;
      const decay = pluck ? libm.exp(-t / tau) : 1;
      out[i]! += amp * decay * libm.sin(w * i);
    }
  });
  for (let i = 0; i < out.length; i++) {
    out[i]! *= voice.gain * envelope(i / rate, held, release, pluck);
  }
  return out;
}

/**
 * The level of a note at `t` seconds: up over its attack, a held note
 * settling to its sustain, then down to silence over its release once
 * let go at `held`. The release curve starts flat and ends flat, so
 * neither end clicks.
 */
export function envelope(
  t: number,
  held: number,
  release: number,
  pluck = false,
): number {
  const attack = pluck ? PLUCK_ATTACK : ATTACK;
  const level = (u: number): number => {
    if (u <= 0) {
      return 0;
    }
    if (u < attack) {
      return u / attack;
    }
    return pluck
      ? 1
      : SUSTAIN + (1 - SUSTAIN) * libm.exp(-(u - attack) / DECAY);
  };
  if (t < held) {
    return level(t);
  }
  const x = (t - held) / release;
  if (x >= 1) {
    return 0;
  }
  return level(held) * (1 - x * x * (3 - 2 * x));
}

/** A stretch of time the narration speaks, under which other sound dips. */
export interface VoiceSpan {
  readonly start: number;
  readonly end: number;
}

/**
 * Where the level of the sound beneath the narration changes around
 * its lines, as points of a line through time: down to DUCK as each
 * spoken line begins, back up once it ends. Lines closer than it takes
 * to come back up and down again are one stretch, so the notes do not
 * bob between sentences. Before the first point and after the last the
 * level is 1.
 */
export function duckPoints(spans: readonly VoiceSpan[]): [number, number][] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const s of sorted) {
    const last = merged.at(-1);
    if (last !== undefined && s.start - DUCK_FALL <= last.end + DUCK_RISE) {
      last.end = Math.max(last.end, s.end);
    } else {
      merged.push({ start: s.start, end: s.end });
    }
  }
  return merged.flatMap((s): [number, number][] => [
    [s.start - DUCK_FALL, 1],
    [s.start, DUCK],
    [s.end, DUCK],
    [s.end + DUCK_RISE, 1],
  ]);
}

/** The level of the sound under the narration at `t`, on a line of duck points. */
export function levelAt(
  points: readonly [number, number][],
  t: number,
): number {
  if (points.length === 0 || t <= points[0]![0]) {
    return 1;
  }
  for (let i = 1; i < points.length; i++) {
    const [t1, v1] = points[i]!;
    if (t <= t1) {
      const [t0, v0] = points[i - 1]!;
      return t1 === t0 ? v1 : v0 + ((v1 - v0) * (t - t0)) / (t1 - t0);
    }
  }
  return points.at(-1)![1];
}

/**
 * The limiter's shape: up to `LIMIT_KNEE` a sample passes untouched;
 * above it a peak bends smoothly toward `LIMIT_CEILING`, full scale,
 * rather than clipping; and it takes in sums up to `LIMIT_RANGE`.
 * Narration peaks near 0.95, so loud notes or several Tones added to
 * it can pass full scale, and a hard clip there is a crackle. Speech
 * alone stays under the knee, or bends only on its loudest peaks.
 */
export const LIMIT_KNEE = 0.9;
export const LIMIT_CEILING = 1;
export const LIMIT_RANGE = 2;

/**
 * The limiter: what a sample of the final mix becomes. The viewer
 * draws it as a wave shaper's curve and a video applies it sample by
 * sample, so both bend the same peaks the same way.
 */
export function limit(x: number): number {
  const a = Math.min(Math.abs(x), LIMIT_RANGE);
  const room = LIMIT_CEILING - LIMIT_KNEE;
  const y =
    a <= LIMIT_KNEE
      ? a
      : LIMIT_KNEE + room * libm.tanh((a - LIMIT_KNEE) / room);
  return x < 0 ? -y : y;
}

/** A Tone's sound at one moment: what the viewer and a video follow. */
export interface ToneState {
  /** The Tone node's id: its voice keeps its phase while it sounds. */
  readonly node: string;
  readonly freq: number;
  /** Partials' amplitudes, summing to 1. */
  readonly partials: readonly number[];
  /** Its gain now, any fade of the node arriving or leaving included. */
  readonly gain: number;
  /**
   * Struck rather than sustained, as a plucked string: it is struck as
   * its gain rises from 0 and rings down by itself, by `ringOf` its
   * pitch, while the gain holds; the gain falling to 0 stops it.
   */
  readonly pluck?: true;
}

/**
 * Renders Tones offline from their states at regular moments, as a
 * video samples them once a frame. Between two moments a Tone's
 * frequency and gain move in a straight line, and each partial keeps
 * its phase, so a gliding pitch glides rather than clicks. A Tone fades
 * in over the moment it appears and out over the one it leaves. A
 * plucked Tone is struck at the moment its gain rises from 0, or the
 * first it is heard at, and each partial dies away from there.
 *
 * Render in order, block after block: the phases, and when each Tone
 * was struck, carry from one block to the next.
 */
export class ToneRenderer {
  readonly #rate: number;
  readonly #step: number;
  readonly #states: (k: number) => readonly ToneState[];
  readonly #phases = new Map<string, number[]>();
  /**
   * When each plucked Tone was last struck, as a sample, and how long
   * it rings, fixed by its pitch at the strike as a string's is.
   */
  readonly #struck = new Map<string, { at: number; ring: number }>();

  /**
   * `states(k)` gives the Tones at moment `k`, which comes `k / control`
   * seconds in.
   */
  constructor(
    rate: number,
    control: number,
    states: (k: number) => readonly ToneState[],
  ) {
    this.#rate = rate;
    this.#step = rate / control;
    this.#states = states;
  }

  /** Adds the Tones' samples from sample `from` into `out`. */
  render(out: Float32Array, from: number): void {
    let k = Math.floor(from / this.#step);
    let i = 0;
    while (i < out.length) {
      const a = byNode(this.#states(k));
      const b = byNode(this.#states(k + 1));
      const k0 = k * this.#step;
      const until = Math.min(
        out.length,
        Math.ceil((k + 1) * this.#step) - from,
      );
      for (const node of new Set([...a.keys(), ...b.keys()])) {
        const sa = a.get(node);
        const sb = b.get(node);
        const partials = (sb ?? sa)!.partials;
        const f0 = (sa ?? sb)!.freq;
        const f1 = (sb ?? sa)!.freq;
        const g0 = sa?.gain ?? 0;
        const g1 = sb?.gain ?? 0;
        if (g0 === 0 && g1 === 0) {
          continue;
        }
        let phases = this.#phases.get(node);
        if (phases === undefined) {
          phases = [];
          this.#phases.set(node, phases);
        }
        // A pluck is struck where its gain leaves 0, or where it is
        // first heard: a sample fixed by the moments, so a block that
        // starts partway through the moment finds the same one.
        const pluck = (sb ?? sa)!.pluck === true;
        if (pluck && (g0 === 0 || !this.#struck.has(node))) {
          this.#struck.set(node, { at: Math.round(k0), ring: ringOf(f0) });
        }
        const { at: struck, ring } = this.#struck.get(node) ?? {
          at: 0,
          ring: 0,
        };
        for (let j = i; j < until; j++) {
          const u = (from + j - k0) / this.#step;
          const f = f0 + (f1 - f0) * u;
          const g = g0 + (g1 - g0) * u;
          const since = (from + j - struck) / this.#rate;
          let s = 0;
          for (let p = 0; p < partials.length; p++) {
            const fp = f * (p + 1);
            const phase = phases[p] ?? 0;
            if (fp < this.#rate / 2) {
              s +=
                partials[p]! *
                (pluck ? pluckLevel(since, ring, p) : 1) *
                libm.sin(phase);
            }
            phases[p] =
              (phase + (2 * Math.PI * fp) / this.#rate) % (2 * Math.PI);
          }
          out[j]! += g * s;
        }
      }
      i = until;
      k++;
    }
  }
}

function byNode(states: readonly ToneState[]): Map<string, ToneState> {
  return new Map(states.map((s) => [s.node, s]));
}

function round(n: number): string {
  return String(Math.round(n * 100) / 100);
}
