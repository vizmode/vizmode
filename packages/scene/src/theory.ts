/**
 * Music theory: keys, scales, chords and their spelling.
 *
 * A key is a tonic and a mode, "G" major or "E" minor. Its scale is
 * spelled as a musician spells it, each letter once, so F major has a
 * B flat and never an A sharp, and its signature counts its sharps or
 * flats. Chords are named by Roman numerals over a key, "IV" in C
 * being F, A and C. The music components draw with these (a
 * PitchClock's "key", a Staff's signature), and expressions call them
 * (`scale('G', 'major')`, `chord('IV', 'C4')`), so the picture and the
 * notes a play step sounds come from one definition.
 *
 * Names here are written as a play step writes them, sharps "#" and
 * flats "b"; music.ts turns them into ♯ and ♭ where they are shown.
 */

import { SoundError } from "./sound.ts";

/** The letters in order, and each one's pitch class. */
const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const NATURAL = [0, 2, 4, 5, 7, 9, 11] as const;

/** The modes, by their steps above the tonic, and how they are called. */
const MODES: Readonly<Record<string, readonly number[]>> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
  "harmonic minor": [0, 2, 3, 5, 7, 8, 11],
};

/** The mode names, for messages and schemas. */
export const MODE_NAMES = Object.keys(MODES);

/**
 * How far each mode's signature stands from its tonic's major one, in
 * fifths: D dorian has C major's, two fewer sharps than D major. The
 * harmonic minor is written with its natural minor's signature.
 */
const MODE_SHIFT: Readonly<Record<string, number>> = {
  major: 0,
  ionian: 0,
  lydian: 1,
  mixolydian: -1,
  dorian: -2,
  minor: -3,
  aeolian: -3,
  "harmonic minor": -3,
  phrygian: -4,
  locrian: -5,
};

/** A note as a letter, an accidental in semitones, and maybe an octave. */
export interface Spelled {
  readonly letter: number;
  readonly accidental: number;
  readonly octave?: number;
}

const NAME = /^([A-Ga-g])(#{1,2}|♯{1,2}|b{1,2}|♭{1,2})?(-?\d)?$/;

/** Reads "F#", "Bb3" or "E♭"; throws a SoundError saying how to write one. */
export function spell(name: string): Spelled {
  const m = NAME.exec(name.trim());
  if (m === null) {
    throw new SoundError(
      `"${name}" is not a note; write a letter A to G, an optional # or b, and an octave if it has one: "G", "F#", "Bb3"`,
    );
  }
  const acc = m[2] ?? "";
  const accidental = Array.from(acc).reduce(
    (n, c) => n + (c === "#" || c === "♯" ? 1 : -1),
    0,
  );
  return {
    letter: LETTERS.indexOf(m[1]!.toUpperCase() as (typeof LETTERS)[number]),
    accidental,
    ...(m[3] === undefined ? {} : { octave: Number(m[3]) }),
  };
}

/** A spelled note's pitch class. */
export function pitchClassOf(s: Spelled): number {
  return (((NATURAL[s.letter]! + s.accidental) % 12) + 12) % 12;
}

/** A spelled note's MIDI number; it must have an octave. */
function midiOf(s: Spelled): number {
  return 12 * (s.octave! + 1) + NATURAL[s.letter]! + s.accidental;
}

/** Writes a spelled note back as a name, "F#4" or "Bb". */
export function nameOf(s: Spelled): string {
  const acc =
    s.accidental >= 0 ? "#".repeat(s.accidental) : "b".repeat(-s.accidental);
  return `${LETTERS[s.letter]}${acc}${s.octave === undefined ? "" : s.octave}`;
}

/** A mode by name, or a SoundError listing them. */
function modeOf(mode: string): readonly number[] {
  const steps = MODES[mode.trim().toLowerCase()];
  if (steps === undefined) {
    throw new SoundError(
      `"${mode}" is not a mode; give one of ${MODE_NAMES.map((m) => `"${m}"`).join(", ")}`,
    );
  }
  return steps;
}

/**
 * The key's scale, spelled with each letter once from the tonic's: G
 * major is G A B C D E F#. With an octave on the tonic the notes climb
 * from it, "G4" giving G4 … F#5; without one they are pitch classes.
 */
export function scaleOf(tonic: string, mode = "major"): Spelled[] {
  const root = spell(tonic);
  const steps = modeOf(mode);
  const rootPc = pitchClassOf(root);
  return steps.map((step, i) => {
    const letter = (root.letter + i) % 7;
    const pc = (rootPc + step) % 12;
    // The accidental that brings the letter to the pitch class, the
    // nearer way round: B to C is +1, not -11.
    const accidental = ((((pc - NATURAL[letter]!) % 12) + 18) % 12) - 6;
    if (root.octave === undefined) {
      return { letter, accidental };
    }
    // The octave counts letters, as C starts each: up from the tonic.
    const octave = root.octave + Math.floor((root.letter + i) / 7);
    return { letter, accidental, octave };
  });
}

/**
 * How many sharps (above 0) or flats (below) the key is written with:
 * D major 2, B flat major -2, A minor 0. A key past seven either way,
 * as G# major, has no signature to write.
 */
export function signatureOf(tonic: string, mode = "major"): number {
  modeOf(mode);
  const root = spell(tonic);
  // A major key's sharps go up by one a fifth, from C: the letter's
  // own count, and seven more for each sharp on it.
  const MAJOR_LETTER = [0, 2, 4, -1, 1, 3, 5];
  const n =
    MAJOR_LETTER[root.letter]! +
    7 * root.accidental +
    MODE_SHIFT[mode.trim().toLowerCase()]!;
  if (n > 7 || n < -7) {
    throw new SoundError(
      `${tonic} ${mode} would need ${Math.abs(n)} ${n > 0 ? "sharps" : "flats"}, past the seven a signature holds; spell its tonic the other way (${nameOf(enharmonic(root))})`,
    );
  }
  return n;
}

/** The same pitch spelled with the neighboring letter: G# as Ab. */
function enharmonic(s: Spelled): Spelled {
  const pc = pitchClassOf(s);
  const letter = (s.letter + (s.accidental > 0 ? 1 : 6)) % 7;
  const accidental = ((((pc - NATURAL[letter]!) % 12) + 18) % 12) - 6;
  return { letter, accidental };
}

/** The letters a signature alters, in the order they are written. */
export function signatureLetters(
  n: number,
): { letter: number; sharp: boolean }[] {
  const SHARPS = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
  const FLATS = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F
  return n >= 0
    ? SHARPS.slice(0, n).map((letter) => ({ letter, sharp: true }))
    : FLATS.slice(0, -n).map((letter) => ({ letter, sharp: false }));
}

/** The major keys round the circle of fifths, clockwise from C. */
const CIRCLE = [
  "C",
  "G",
  "D",
  "A",
  "E",
  "B",
  "F#",
  "Db",
  "Ab",
  "Eb",
  "Bb",
  "F",
];

/**
 * The major key `n` steps clockwise round the circle of fifths from C:
 * 1 is G, -1 F. At the bottom, 6 is F# and -6 Gb, the same key spelled
 * from either side; past it the flat keys come round, 7 being Db.
 */
export function circleKey(n: number): string {
  const k = Math.round(n);
  if (k === -6) {
    return "Gb";
  }
  return CIRCLE[((k % 12) + 12) % 12]!;
}

/**
 * Where a key's tonic stands round the circle of fifths, in steps
 * clockwise from C, the shorter way: G 1, F -1, F# 6, Gb -6.
 */
export function circlePosition(tonic: string): number {
  const s = spell(tonic);
  const n = (((pitchClassOf(s) * 7) % 12) + 12) % 12;
  if (n === 6) {
    return s.accidental < 0 ? -6 : 6;
  }
  return n > 6 ? n - 12 : n;
}

const NUMERAL =
  /^(b|♭|#|♯)?(VII|VI|V|IV|III|II|I|vii|vi|v|iv|iii|ii|i)(°|o|ø|\+)?(7)?$/;

/**
 * A chord named by a Roman numeral over a key: its root is that degree
 * of the key's scale, and its quality is the numeral's, upper case
 * major, lower case minor, ° diminished, + augmented, so "V" is major
 * in a minor key too, as a harmonic minor's dominant is. A 7 adds the
 * scale's seventh above the root. Spelled by letters, stacked in
 * thirds; with an octave on the key, the notes climb from the root in
 * that octave.
 */
export function chordOf(
  numeral: string,
  tonic: string,
  mode = "major",
): Spelled[] {
  const m = NUMERAL.exec(numeral.trim());
  if (m === null) {
    throw new SoundError(
      `"${numeral}" is not a Roman numeral chord; write I to VII, upper case for major and lower for minor, with ° for diminished, + for augmented and 7 for a seventh: "IV", "ii", "vii°", "V7"`,
    );
  }
  const roman = m[2]!;
  const degree = ["I", "II", "III", "IV", "V", "VI", "VII"].indexOf(
    roman.toUpperCase(),
  );
  const scale = scaleOf(tonic, mode);
  const flat = m[1] === "b" || m[1] === "♭";
  const sharp = m[1] === "#" || m[1] === "♯";
  const base = scale[degree]!;
  const root: Spelled = {
    ...base,
    accidental: base.accidental + (sharp ? 1 : flat ? -1 : 0),
  };
  const upper = roman === roman.toUpperCase();
  const quality = m[3];
  const third =
    quality === "°" || quality === "o" || quality === "ø" ? 3 : upper ? 4 : 3;
  const fifth =
    quality === "°" || quality === "o" || quality === "ø"
      ? 6
      : quality === "+"
        ? 8
        : 7;
  const intervals = [0, third, fifth];
  if (m[4] !== undefined) {
    // The seventh the key gives over that root, but a half-diminished
    // chord's is minor, as a diminished triad's in a major key is.
    const diatonic = scale[(degree + 6) % 7]!;
    const above =
      (((pitchClassOf(diatonic) - pitchClassOf(root)) % 12) + 12) % 12;
    intervals.push(quality === "ø" ? 10 : above);
  }
  const rootPc = pitchClassOf(root);
  return intervals.map((interval, i) => {
    const letter = (root.letter + 2 * i) % 7;
    const pc = (rootPc + interval) % 12;
    const accidental = ((((pc - NATURAL[letter]!) % 12) + 18) % 12) - 6;
    if (root.octave === undefined) {
      return { letter, accidental };
    }
    const octave = root.octave + Math.floor((root.letter + 2 * i) / 7);
    return { letter, accidental, octave };
  });
}

/**
 * A note moved by semitones, spelled with sharps going up and flats
 * coming down, or as the note was spelled if it had either: "C4" up 7
 * is "G4", "E" up 2 "F#", "Bb3" up 2 "C4".
 */
export function transposeName(name: string, semitones: number): string {
  if (!Number.isInteger(semitones)) {
    throw new SoundError(
      `transpose moves a note by whole semitones, and was given ${semitones}`,
    );
  }
  const s = spell(name);
  const flats = s.accidental < 0 || (s.accidental === 0 && semitones < 0);
  const pc = (((pitchClassOf(s) + semitones) % 12) + 12) % 12;
  const names = flats
    ? ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"]
    : ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  if (s.octave === undefined) {
    return names[pc]!;
  }
  const midi = midiOf(s) + semitones;
  return `${names[pc]}${Math.floor(midi / 12) - 1}`;
}

/**
 * How a key spells each of the twelve pitch classes: its own notes as
 * its scale spells them, and the five others as its signature leans,
 * with sharps in a sharp key and flats in a flat one.
 */
export function keySpelling(tonic: string, mode = "major"): string[] {
  const out: string[] = [];
  const sharps = signatureOf(tonic, mode) >= 0;
  const lean = sharps
    ? ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    : ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];
  for (let pc = 0; pc < 12; pc++) {
    out.push(lean[pc]!);
  }
  for (const s of scaleOf(tonic, mode)) {
    out[pitchClassOf(s)] = nameOf(s);
  }
  return out;
}
