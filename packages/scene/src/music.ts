/**
 * Music: a piano Keyboard, a Staff, a PitchClock and a NumberLine of
 * pitches, the pictures a lesson on scales, intervals and tuning draws.
 *
 * Notes are named as a play step names them ("C4", "F#3", "Bb2"), read
 * by sound.ts, so a picture and the sound it stands for can never
 * disagree on what "Bb2" is. Each key, note and position is keyed by its
 * note's name, sharps written "#", so a focus or a pulse finds it, and
 * a play step that pulses the whole node pulses only the notes it plays
 * (see `notePulses` in player.ts). A flat names the same thing as its
 * sharp: "kb.Bb4" is the key "A#4" is.
 */

import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import { circle, group, line, path, polygon, rect, text } from "./draw.ts";
import type { Element } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import * as P from "./path.ts";
import { SoundError, noteFrequency, noteNumber } from "./sound.ts";
import {
  circleKey,
  keySpelling,
  pitchClassOf,
  scaleOf,
  signatureLetters,
  signatureOf,
  spell,
} from "./theory.ts";
import * as libm from "./libm.ts";

// ----- Names ----------------------------------------------------------------

const SHARPS = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];
const FLATS = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

/** Whether a pitch class is a black key's. */
function isBlack(pc: number): boolean {
  return [1, 3, 6, 8, 10].includes(pc);
}

/**
 * A pitch class's canonical name, sharps written "#": the name keys and
 * parts go by, whatever spelling the author used.
 */
export function pitchClassName(pc: number): string {
  return SHARPS[((pc % 12) + 12) % 12]!;
}

/** A MIDI number's canonical name, "C#4". */
export function canonicalNote(midi: number): string {
  return `${pitchClassName(midi)}${Math.floor(midi / 12) - 1}`;
}

/**
 * A note or pitch class as written ("C4", "Bb", "F#3"): its pitch class,
 * and its MIDI number when it names an octave. Throws the sound module's
 * own message, which says how a note is written.
 */
export function readNote(name: string): { pc: number; midi?: number } {
  const bare = /^([A-Ga-g])([#♯b♭]{0,2})$/.exec(name.trim());
  if (bare !== null) {
    const midi = noteNumber(`${bare[1]}${bare[2]}4`);
    return { pc: ((midi % 12) + 12) % 12 };
  }
  const midi = noteNumber(name);
  return { pc: ((midi % 12) + 12) % 12, midi };
}

/** A pitch class as shown: "C♯" or "D♭", in the spelling asked for. */
function shownClass(pc: number, spelling: "sharps" | "flats"): string {
  const n = (spelling === "sharps" ? SHARPS : FLATS)[pc]!;
  return n.replace("#", "♯").replace(/(?<=.)b/, "♭");
}

/**
 * Names to light, read once: whole pitch classes ("E" lights every E)
 * and single notes ("E4"). A name that is not a note fails the node,
 * naming the prop and the entry.
 */
function noteSet(
  names: readonly string[],
  prop: string,
): { classes: Set<number>; notes: Set<number> } {
  const classes = new Set<number>();
  const notes = new Set<number>();
  names.forEach((name, i) => {
    let n;
    try {
      n = readNote(name);
    } catch (err) {
      throw new RenderError(
        `${prop}[${i}]: ${err instanceof SoundError ? err.message.replace(/needs an octave[^;]*; /, "") : String(err)}`,
        prop,
      );
    }
    if (n.midi === undefined) {
      classes.add(n.pc);
    } else {
      notes.add(n.midi);
    }
  });
  return { classes, notes };
}

/** A color for a note from a table keyed by notes or pitch classes. */
function colorTable(
  table: Readonly<Record<string, string>>,
  prop: string,
): (midi: number) => string | undefined {
  const byClass = new Map<number, string>();
  const byNote = new Map<number, string>();
  for (const [name, color] of Object.entries(table)) {
    let n;
    try {
      n = readNote(name);
    } catch (err) {
      throw new RenderError(
        `${prop} "${name}": ${err instanceof Error ? err.message : String(err)}`,
        prop,
      );
    }
    if (n.midi === undefined) {
      byClass.set(n.pc, color);
    } else {
      byNote.set(n.midi, color);
    }
  }
  return (midi) => byNote.get(midi) ?? byClass.get(((midi % 12) + 12) % 12);
}

/** One note of a prop, as a MIDI number, or the node fails naming it. */
function midiOf(name: string, prop: string): number {
  try {
    return noteNumber(name);
  } catch (err) {
    throw new RenderError(
      `${prop} ${JSON.stringify(name)}: ${err instanceof Error ? err.message : String(err)}`,
      prop,
    );
  }
}

/**
 * Parts named by a flat spelling as well, so "kb.Bb4" finds the key
 * keyed "A#4": the same box under both names.
 */
function withFlats(
  parts: Record<string, [number, number, number, number]>,
): Record<string, [number, number, number, number]> {
  const out = { ...parts };
  for (const [name, box] of Object.entries(parts)) {
    const m = /^([A-G])#(-?\d*)$/.exec(name);
    if (m !== null) {
      const pc = SHARPS.indexOf(`${m[1]}#`);
      out[`${FLATS[pc]}${m[2]}`] = box;
    }
  }
  return out;
}

const noteList = z.array(z.string());
const colorMap = z.record(z.string(), z.string());

// ----- Keyboard -------------------------------------------------------------

/** A white key's width and length, in units of `size`. */
const WHITE_LENGTH = 4.4;
/** A black key's width and length, as fractions of a white key's. */
const BLACK_WIDTH = 0.6;
const BLACK_LENGTH = 0.62;
/**
 * Where each black key sits across the line between its two white
 * keys, in white keys' widths: as on a real keyboard, C# and D# lean
 * apart, as do F#, G# and A#.
 */
const BLACK_OFFSET: Readonly<Record<number, number>> = {
  1: -0.1,
  3: 0.1,
  6: -0.12,
  8: 0,
  10: 0.12,
};

/** Keys' own colors: ivory and ebony, kept on a light page. */
const IVORY = "#f4f1e8";
const EBONY = "#1d1d1f";
const KEY_EDGE = "#8a877f";

const keyboardProps = z.object({
  /** The lowest and highest keys, as notes; widened to white keys. */
  from: z.string().default("C4"),
  to: z.string().default("B5"),
  /**
   * Keys to light: notes ("E4") or whole pitch classes ("E"); by
   * default the scale of "key", if there is one.
   */
  lit: noteList.optional(),
  /** A key, by its tonic or its place round the circle of fifths. */
  key: z.union([z.string(), z.number()]).optional(),
  mode: z.string().default("major"),
  color: z.string().default("yellow"),
  /** Colors by note or pitch class, over "color". */
  colors: colorMap.default({}),
  /** Which keys are named: the lit ones, the white, all, the Cs, or none. */
  labels: z.enum(["lit", "white", "all", "c", "none"]).default("lit"),
  /** By default the key's spelling, if there is one, and otherwise sharps. */
  spelling: z.enum(["sharps", "flats", "key"]).optional(),
  /** A white key's width. */
  size: z.number().positive().default(0.36),
});

type KeyboardProps = z.infer<typeof keyboardProps>;

interface Key {
  readonly midi: number;
  readonly name: string;
  readonly black: boolean;
  /** Its box, x0, y0, x1, y1, from the keyboard's center. */
  readonly box: readonly [number, number, number, number];
}

/** The keys of a keyboard, white then black, each placed. */
function keysOf(p: KeyboardProps): Key[] {
  let lo = midiOf(p.from, "from");
  let hi = midiOf(p.to, "to");
  if (hi < lo) {
    throw new RenderError(
      `"to" ${p.to} is below "from" ${p.from}; give the lowest key first`,
      "to",
    );
  }
  // Ends on white keys, as a keyboard does.
  if (isBlack(((lo % 12) + 12) % 12)) {
    lo -= 1;
  }
  if (isBlack(((hi % 12) + 12) % 12)) {
    hi += 1;
  }
  if (hi - lo > 88) {
    throw new RenderError(
      `${p.from} to ${p.to} is more keys than a piano's 88; show a range that matters, such as an octave or two`,
      "to",
    );
  }
  const s = p.size;
  const whites: number[] = [];
  for (let m = lo; m <= hi; m++) {
    if (!isBlack(((m % 12) + 12) % 12)) {
      whites.push(m);
    }
  }
  const width = whites.length * s;
  const length = WHITE_LENGTH * s;
  const x0 = -width / 2;
  const y0 = -length / 2;
  const keys: Key[] = whites.map((midi, i) => ({
    midi,
    name: canonicalNote(midi),
    black: false,
    box: [x0 + i * s, y0, x0 + (i + 1) * s, y0 + length],
  }));
  for (let m = lo + 1; m < hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    if (!isBlack(pc)) {
      continue;
    }
    // The line between the white keys either side of it.
    const right = whites.indexOf(m + 1);
    const cx = x0 + right * s + BLACK_OFFSET[pc]! * s;
    const bw = BLACK_WIDTH * s;
    keys.push({
      midi: m,
      name: canonicalNote(m),
      black: true,
      box: [
        cx - bw / 2,
        y0 + length * (1 - BLACK_LENGTH),
        cx + bw / 2,
        y0 + length,
      ],
    });
  }
  return keys;
}

/** A keyboard at rest: each key's fill, and its name if it shows one. */
interface KeyboardState {
  readonly fills: ReadonlyMap<number, string>;
  readonly names: ReadonlyMap<number, string | null>;
}

/** What the props light and name, with `key` read at a whole place. */
function keyboardState(
  p: KeyboardProps,
  keys: readonly Key[],
  key: string | number | undefined,
): KeyboardState {
  const fromKey = key === undefined ? undefined : keyClasses(key, p.mode);
  const lit =
    p.lit !== undefined
      ? noteSet(p.lit, "lit")
      : {
          classes: fromKey?.scale ?? new Set<number>(),
          notes: new Set<number>(),
        };
  const colorOf = colorTable(p.colors, "colors");
  const isLit = (k: Key) =>
    lit.notes.has(k.midi) || lit.classes.has(((k.midi % 12) + 12) % 12);
  const spelling = p.spelling ?? (key === undefined ? "sharps" : "key");
  if (spelling === "key" && fromKey === undefined) {
    throw new RenderError(
      `"spelling": "key" spells the keys as the key does, and there is no "key"; give one, such as "key": "G", or spell with "sharps" or "flats"`,
      "spelling",
    );
  }
  const fills = new Map<number, string>();
  const names = new Map<number, string | null>();
  for (const k of keys) {
    fills.set(
      k.midi,
      colorOf(k.midi) ?? (isLit(k) ? p.color : k.black ? EBONY : IVORY),
    );
    const pc = ((k.midi % 12) + 12) % 12;
    const named =
      p.labels === "all" ||
      (p.labels === "white" && !k.black) ||
      (p.labels === "c" && pc === 0) ||
      (p.labels === "lit" && (isLit(k) || colorOf(k.midi) !== undefined));
    names.set(
      k.midi,
      named
        ? (spelling === "key"
            ? shownName(fromKey!.names[pc]!)
            : shownClass(pc, spelling)) +
            (p.labels === "c" ? String(Math.floor(k.midi / 12) - 1) : "")
        : null,
    );
  }
  return { fills, names };
}

export const Keyboard = component({
  describe:
    'A piano keyboard lighting the keys in "lit". It runs "from" one note "to" another (C4 to B5 by default); "lit" takes notes such as "E4", or pitch classes such as "E" for every E, so ["C", "D", "E", "F", "G", "A", "B"] lights a scale in every octave. Or give a "key" ("G"; "mode": "minor", …) and it lights the key\'s scale and names the keys as the key spells them; "key" as a number is a place round the circle of fifths, as on a PitchClock. A set of "lit" or "key" over words fades the keys that leave and lights those that come. "colors" by note or pitch class, over "color". labels: "lit" (default), "white", "all", "c" or "none"; "spelling": "sharps", "flats" or "key". Each key is keyed and a part by its note, "kb.C4", "kb.F#4" (or "kb.Gb4"): a play step with "pulse": "kb" pulses each key as its note sounds. "click": {"play": true} lets the user play it, each key sounding as it goes down.',
  props: keyboardProps,
  blends: ["lit", "key", "mode", "colors", "spelling", "labels"],
  render: (p, ctx) => {
    const keys = keysOf(p);
    const k = p.key;
    let to = keyboardState(p, keys, typeof k === "number" ? Math.ceil(k) : k);
    let from = keyboardState(
      p,
      keys,
      typeof k === "number" ? Math.floor(k) : k,
    );
    let t = typeof k === "number" ? k - Math.floor(k) : 1;
    const between = ctx.between;
    if (between !== undefined && between.t < 1) {
      const was = between.from as KeyboardProps;
      const key = typeof was.key === "number" ? Math.round(was.key) : was.key;
      from = keyboardState(
        {
          ...p,
          lit: was.lit,
          key: was.key,
          mode: was.mode,
          colors: was.colors,
          spelling: was.spelling,
          labels: was.labels,
        },
        keys,
        key,
      );
      to = keyboardState(p, keys, typeof k === "number" ? Math.round(k) : k);
      t = between.t;
    }
    if (t >= 1) {
      from = to;
    } else if (t <= 0) {
      to = from;
    }
    const s = p.size;
    return keys.map((k) => {
      const [x0, y0, x1, y1] = k.box;
      const look = (state: KeyboardState, suffix: string, opacity: number) => {
        const o = opacity < 1 ? { opacity } : {};
        const out: Element[] = [
          path(
            P.rect(x0, y0, x1 - x0, y1 - y0, k.black ? s * 0.06 : s * 0.08),
            {
              key: `key${suffix}`,
              fill: state.fills.get(k.midi)!,
              color: KEY_EDGE,
              width: 0.015,
              trueColor: true,
              ...o,
            },
          ),
        ];
        const label = state.names.get(k.midi) ?? null;
        if (label !== null) {
          // Black keys are narrow: their names go above the keyboard.
          out.push(
            text(label, {
              key: `label${suffix}`,
              at: k.black
                ? [(x0 + x1) / 2, y1 + s * 0.35]
                : [(x0 + x1) / 2, y0 + s * 0.45],
              size: Math.min(0.26, s * 0.75),
              align: "center",
              valign: "middle",
              color: k.black ? "ink" : "#2a2824",
              trueColor: !k.black,
              ...o,
            }),
          );
        }
        return out;
      };
      if (
        from === to ||
        (from.fills.get(k.midi) === to.fills.get(k.midi) &&
          from.names.get(k.midi) === to.names.get(k.midi))
      ) {
        return group({ key: k.name }, look(to, "", 1));
      }
      // The key's new look comes in over its old. Its name is one at a
      // time, the old fading out and then the new in.
      const [oldKey, ...oldName] = look(from, "", 1);
      const [newKey, ...newName] = look(to, "To", t);
      return group({ key: k.name }, [
        oldKey!,
        newKey!,
        ...(t < 0.5 ? oldName : newName).map((e) =>
          withOpacity(e, Math.abs(1 - 2 * t)),
        ),
      ]);
    });
  },
  parts: (p) =>
    withFlats(Object.fromEntries(keysOf(p).map((k) => [k.name, [...k.box]]))),
  // White keys first, as drawn, so a black key takes the pointer where
  // it lies over its neighbors.
  keys: (p) => keysOf(p).map((k) => ({ part: k.name, notes: [k.name] })),
  anchors: (p) =>
    Object.fromEntries(
      keysOf(p).map((k) => [
        k.name,
        [(k.box[0] + k.box[2]) / 2, k.box[1] + p.size * 0.45],
      ]),
    ),
  bounds: (p) => {
    const keys = keysOf(p);
    const s = p.size;
    const xs = keys.flatMap((k) => [k.box[0], k.box[2]]);
    // Room above for black keys' names, whether or not any is shown, so
    // lighting one does not move the keyboard.
    return [
      Math.min(...xs),
      (-WHITE_LENGTH * s) / 2,
      Math.max(...xs),
      (WHITE_LENGTH * s) / 2 + s * 0.6,
    ];
  },
});

// ----- Staff ----------------------------------------------------------------

/** Diatonic steps of each pitch class's letter: C 0 … B 6. */
const LETTER_STEP: Readonly<Record<string, number>> = {
  C: 0,
  D: 1,
  E: 2,
  F: 3,
  G: 4,
  A: 5,
  B: 6,
};

/**
 * A written note: where it sits on the staff, in half-spaces above the
 * bottom line, and its accidental. The letter decides the line, so
 * "Db4" sits on D's line with a flat and "C#4" on C's with a sharp.
 */
function written(
  name: string,
  clef: "treble" | "bass",
  prop: string,
): {
  step: number;
  accidental: string;
  midi: number;
  key: string;
  letter: number;
  shift: number;
} {
  const midi = midiOf(name, prop);
  const m = /^([A-Ga-g])([#♯b♭]*)(-?\d)$/.exec(name.trim())!;
  const letter = m[1]!.toUpperCase();
  const octave = Number(m[3]);
  const diatonic = octave * 7 + LETTER_STEP[letter]!;
  // The bottom line is E4 on a treble staff and G2 on a bass one.
  const bottom = clef === "treble" ? 4 * 7 + 2 : 2 * 7 + 4;
  const acc = m[2]!.replace(/#|♯/g, "♯").replace(/b|♭/g, "♭");
  return {
    step: diatonic - bottom,
    accidental: acc,
    midi,
    key: canonicalNote(midi),
    letter: LETTER_STEP[letter]!,
    shift: Array.from(acc).reduce((n, c) => n + (c === "♯" ? 1 : -1), 0),
  };
}

/**
 * Where each accidental of a key signature sits, in half-spaces above
 * a treble staff's bottom line, by letter (C 0 … B 6): sharps from F5
 * down to B4, flats from B4 up and down to F4, as engraved. A bass
 * staff's sit a line lower, two half-spaces.
 */
const SHARP_STEP = [5, 6, 7, 8, 9, 3, 4];
const FLAT_STEP = [5, 6, 7, 1, 2, 3, 4];

/** A staff's key signature: each altered letter, sharp or flat, in order. */
function staffSignature(p: StaffProps): { letter: number; sharp: boolean }[] {
  if (p.key === undefined) {
    return [];
  }
  const key = p.key;
  const n = theoryAt("key", () => signatureOf(key, p.mode));
  return signatureLetters(n);
}

/** How far a key signature reaches along the staff, in spaces. */
function signatureRoom(p: StaffProps): number {
  const n = staffSignature(p).length;
  return n === 0 ? 0 : 0.95 * n + 0.6;
}

/**
 * A treble clef as one smooth stroke in staff spaces, the bottom line at
 * 0: a curl about the G line, the stem rising through a loop above the
 * staff, and a hook below it.
 */
const TREBLE: readonly Vec[] = [
  [0.18, 1.05],
  [0.5, 1.35],
  [0.25, 1.85],
  [-0.3, 1.75],
  [-0.55, 1.2],
  [-0.35, 0.45],
  [0.25, 0.15],
  [0.8, 0.55],
  [0.85, 1.4],
  [0.4, 2.6],
  [-0.15, 3.6],
  [-0.05, 4.7],
  [0.3, 5.35],
  [0.45, 4.9],
  [0.2, 4.0],
  [0.05, 2.0],
  [0.12, 0.0],
  [0.12, -0.9],
  [-0.15, -1.3],
  [-0.5, -1.1],
];

/** A bass clef's stroke, from its dot on the F line round to its tail. */
const BASS: readonly Vec[] = [
  [-0.2, 3.0],
  [0.05, 3.65],
  [0.6, 3.85],
  [1.1, 3.35],
  [1.05, 2.4],
  [0.55, 1.3],
  [-0.35, 0.35],
];

const staffNote = z.union([z.string(), z.array(z.string()).min(1)]);

const staffProps = z.object({
  clef: z.enum(["treble", "bass"]).default("treble"),
  /** Notes in order: a name ("E4"), or a list of names for a chord. */
  notes: z.array(staffNote).default([]),
  /** Filled heads with stems, as quarter notes; open heads otherwise. */
  stems: z.boolean().default(false),
  /** Notes to light, as names or pitch classes, and their color. */
  lit: noteList.default([]),
  color: z.string().default("yellow"),
  colors: colorMap.default({}),
  /** The notes' names written under the staff. */
  labels: z.boolean().default(false),
  /** The space between two lines. */
  size: z.number().positive().default(0.22),
  /** The staff's length; by default room for the clef and every note. */
  width: z.number().positive().optional(),
  /**
   * The key, whose signature is written after the clef: then a note
   * the signature already alters has no accidental of its own, and
   * one it does not, as F natural in G, is marked natural.
   */
  key: z.string().optional(),
  mode: z.string().default("major"),
});

type StaffProps = z.infer<typeof staffProps>;

/** How far apart notes stand, in spaces; and where the first starts. */
const NOTE_GAP = 3.6;
const CLEF_ROOM = 3.4;

function staffWidth(p: StaffProps): number {
  return (
    p.width ??
    (noteStart(p) + NOTE_GAP * Math.max(1, p.notes.length) + 1) * p.size
  );
}

/** Where the first note's room starts, in spaces: past the clef and signature. */
function noteStart(p: StaffProps): number {
  return CLEF_ROOM + signatureRoom(p);
}

export const Staff = component({
  describe:
    'A five-line staff with a treble or bass "clef" and "notes" in order: names such as "E4" or "F#5", or a list of names for a chord. Accidentals come from the names ("Bb4" is written B with a flat); ledger lines are added. "key": "D" ("mode": "minor", …) writes its signature after the clef, and then a note writes only the accidentals the signature does not already give, F natural in G marked ♮. "stems": true draws quarter notes. "lit" lights notes or pitch classes in "color"; "labels": true writes the names beneath. Each note is a part, "staff.n0", "staff.n1", …, and its heads are keyed by their notes, so "pulse": "staff" on a play step lights each note as it sounds.',
  props: staffProps,
  render: (p) => {
    const sp = p.size;
    const width = staffWidth(p);
    const x0 = -width / 2;
    const out: Element[] = [];
    const lines: Element[] = [];
    for (let i = 0; i < 5; i++) {
      lines.push(
        line([x0, (i - 2) * sp], [x0 + width, (i - 2) * sp], {
          key: `l${i}`,
          width: 0.02,
        }),
      );
    }
    out.push(group({ key: "lines", color: "gray-light" }, lines));
    // The bottom line is y = -2 spaces; the clef's points are in spaces
    // above it.
    const clefAt = (q: Vec): Vec => [x0 + (1.2 + q[0]) * sp, (q[1] - 2) * sp];
    if (p.clef === "treble") {
      out.push(
        path(P.smooth(TREBLE.map(clefAt)), {
          key: "clef",
          width: sp * 0.22,
          color: "ink",
        }),
      );
    } else {
      out.push(
        group({ key: "clef", color: "ink" }, [
          path(P.smooth(BASS.map(clefAt)), { key: "curve", width: sp * 0.24 }),
          circle(sp * 0.26, {
            key: "dot",
            at: clefAt([-0.15, 3.0]),
            fill: "ink",
            stroke: null,
          }),
          circle(sp * 0.13, {
            key: "dotA",
            at: clefAt([1.65, 3.5]),
            fill: "ink",
            stroke: null,
          }),
          circle(sp * 0.13, {
            key: "dotB",
            at: clefAt([1.65, 2.5]),
            fill: "ink",
            stroke: null,
          }),
        ]),
      );
    }
    const signature = staffSignature(p);
    if (signature.length > 0) {
      const lower = p.clef === "bass" ? 2 : 0;
      out.push(
        group(
          { key: "signature", color: "ink" },
          signature.map((a, i) => {
            const step = (a.sharp ? SHARP_STEP : FLAT_STEP)[a.letter]! - lower;
            return text(a.sharp ? "♯" : "♭", {
              key: Object.keys(LETTER_STEP)[a.letter]!,
              at: [
                x0 + (CLEF_ROOM + 0.3 + 0.95 * (i + 0.5)) * sp,
                (step / 2 - 2) * sp,
              ],
              size: sp * 1.9,
              align: "center",
              valign: "middle",
            });
          }),
        ),
      );
    }
    /** What a key's signature does to a letter: +1, -1 or 0. */
    const altered = (letter: number): number => {
      const a = signature.find((x) => x.letter === letter);
      return a === undefined ? 0 : a.sharp ? 1 : -1;
    };
    const lit = noteSet(p.lit, "lit");
    const colorOf = colorTable(p.colors, "colors");
    p.notes.forEach((entry, i) => {
      const chord = typeof entry === "string" ? [entry] : entry;
      const x = x0 + (noteStart(p) + NOTE_GAP * (i + 0.5)) * sp;
      const notes = chord.map((n, j) =>
        written(
          n,
          p.clef,
          `notes[${i}]${typeof entry === "string" ? "" : `[${j}]`}`,
        ),
      );
      const children: Element[] = [];
      // Ledger lines, below the staff and above it, out to the farthest
      // note of the chord.
      const low = Math.min(...notes.map((n) => n.step));
      const high = Math.max(...notes.map((n) => n.step));
      for (let s = -2; s >= low; s -= 2) {
        children.push(
          line(
            [x - sp * 0.95, (s / 2 - 2) * sp],
            [x + sp * 0.95, (s / 2 - 2) * sp],
            { key: `ledger${s}`, width: 0.02, color: "gray-light" },
          ),
        );
      }
      for (let s = 10; s <= high; s += 2) {
        children.push(
          line(
            [x - sp * 0.95, (s / 2 - 2) * sp],
            [x + sp * 0.95, (s / 2 - 2) * sp],
            { key: `ledger${s}`, width: 0.02, color: "gray-light" },
          ),
        );
      }
      const seen = new Set<string>();
      for (const n of notes) {
        if (seen.has(n.key)) {
          throw new RenderError(
            `notes[${i}] gives ${n.key} twice; a chord names each note once`,
            "notes",
          );
        }
        seen.add(n.key);
        const y = (n.step / 2 - 2) * sp;
        const color =
          colorOf(n.midi) ??
          (lit.notes.has(n.midi) || lit.classes.has(((n.midi % 12) + 12) % 12)
            ? p.color
            : "ink");
        const head = ellipseHead(sp, p.stems, color);
        const parts: Element[] = [
          group({ key: "head", at: [x, y], rotate: -20 }, head),
        ];
        // Under a signature, an accidental is written only where the
        // note differs from what the signature makes its letter.
        const mark =
          signature.length === 0
            ? n.accidental
            : n.shift === altered(n.letter)
              ? ""
              : n.shift === 0
                ? "♮"
                : n.accidental;
        if (mark === "♮") {
          parts.push(natural([x - sp * 1.3, y], sp, color));
        } else if (mark !== "") {
          parts.push(
            text(mark, {
              key: "accidental",
              at: [x - sp * 0.95, y],
              size: sp * 1.9,
              align: "right",
              valign: "middle",
              color,
            }),
          );
        }
        children.push(group({ key: n.key }, parts));
      }
      if (p.stems) {
        // Up from the lowest head when the chord sits low, else down
        // from the highest.
        const up = (low + high) / 2 < 4;
        const from = ((up ? low : high) / 2 - 2) * sp;
        const to = ((up ? high : low) / 2 - 2) * sp + (up ? 3.4 : -3.4) * sp;
        const sx = x + (up ? 0.58 : -0.58) * sp;
        children.push(
          line([sx, from], [sx, to], {
            key: "stem",
            width: sp * 0.12,
            color: "ink",
          }),
        );
      }
      if (p.labels) {
        // On one row under the lowest note of the staff, a chord's names
        // stacked, its highest on top as on the staff.
        const row = labelRow(p);
        const size = labelSize(p);
        const byPitch = [...notes].sort((a, b) => b.midi - a.midi);
        children.push(
          group(
            { key: "label" },
            byPitch.map((n, j) =>
              text(
                shownClass(
                  ((n.midi % 12) + 12) % 12,
                  n.accidental === "♭" ? "flats" : "sharps",
                ) + String(Math.floor(n.midi / 12) - 1),
                {
                  key: n.key,
                  at: [x, row - j * size * 1.25],
                  size,
                  align: "center",
                  valign: "top",
                  color: "gray-light",
                },
              ),
            ),
          ),
        );
      }
      out.push(group({ key: `n${i}` }, children));
    });
    return out;
  },
  parts: (p) => {
    const sp = p.size;
    const x0 = -staffWidth(p) / 2;
    return Object.fromEntries(
      p.notes.map((entry, i) => {
        const chord = typeof entry === "string" ? [entry] : entry;
        const steps = chord.map((n) => written(n, p.clef, "notes").step);
        const x = x0 + (noteStart(p) + NOTE_GAP * (i + 0.5)) * sp;
        return [
          `n${i}`,
          [
            x - sp * 1.6,
            (Math.min(...steps) / 2 - 2.6) * sp,
            x + sp,
            (Math.max(...steps) / 2 - 1.4) * sp,
          ],
        ];
      }),
    );
  },
  keys: (p) =>
    p.notes.map((entry, i) => ({
      part: `n${i}`,
      notes: typeof entry === "string" ? [entry] : entry,
    })),
  bounds: (p) => {
    const sp = p.size;
    const w = staffWidth(p) / 2;
    if (!p.labels) {
      return [-w, -5 * sp, w, 5 * sp];
    }
    const deepest = Math.max(
      1,
      ...p.notes.map((e) => (typeof e === "string" ? 1 : e.length)),
    );
    const bottom = labelRow(p) - labelSize(p) * (1.25 * (deepest - 1) + 1);
    return [-w, Math.min(-5 * sp, bottom), w, 5 * sp];
  },
});

/** The height of the staff's note names. */
function labelSize(p: StaffProps): number {
  return Math.max(0.22, p.size * 1.1);
}

/** Where the names' row starts: under the staff and its lowest note. */
function labelRow(p: StaffProps): number {
  const steps = p.notes.flatMap((e) =>
    (typeof e === "string" ? [e] : e).map((n) => {
      try {
        return written(n, p.clef, "notes").step;
      } catch {
        // The note itself fails the node; its name has no row to find.
        return 0;
      }
    }),
  );
  const low = Math.min(0, ...steps);
  return (low / 2 - 2) * p.size - p.size * 1.4;
}

/**
 * A natural sign, drawn, since no bundled font has one: two stems, the
 * left rising and the right falling past the note's line, joined by two
 * thick bars that climb to the right.
 */
function natural(at: Vec, sp: number, color: string): Element {
  const [x, y] = at;
  const l = x - sp * 0.24;
  const r = x + sp * 0.24;
  return group({ key: "accidental", color }, [
    line([l, y - sp * 0.5], [l, y + sp * 1.35], {
      key: "stemL",
      width: sp * 0.12,
    }),
    line([r, y - sp * 1.35], [r, y + sp * 0.5], {
      key: "stemR",
      width: sp * 0.12,
    }),
    line([l, y + sp * 0.2], [r, y + sp * 0.48], {
      key: "barT",
      width: sp * 0.3,
      cap: "butt",
    }),
    line([l, y - sp * 0.48], [r, y - sp * 0.2], {
      key: "barB",
      width: sp * 0.3,
      cap: "butt",
    }),
  ]);
}

/** A head: an open oval for a whole note, a filled one for a quarter. */
function ellipseHead(sp: number, filled: boolean, color: string): Element[] {
  const rx = sp * 0.62;
  const ry = sp * 0.44;
  return filled
    ? [
        path(P.ellipse(0, 0, rx, ry), {
          key: "oval",
          fill: color,
          stroke: null,
        }),
      ]
    : [
        path(P.ellipse(0, 0, rx * 0.86, ry * 0.8), {
          key: "oval",
          color,
          width: sp * 0.2,
          fill: null,
        }),
      ];
}

// ----- PitchClock -----------------------------------------------------------

/** A ring of labels inside the clock: a kind it knows, or one per class. */
const innerRing = z.union([
  z.enum(["signatures", "minors"]),
  z.record(z.string(), z.string()),
]);

const clockProps = z.object({
  /** Classes to light; by default the scale of "key", if there is one. */
  lit: noteList.optional(),
  /**
   * A key, by its tonic ("G", "Bb") or its place round the circle of
   * fifths (1 is G, -1 F); between two places, the scale turns.
   */
  key: z.union([z.string(), z.number()]).optional(),
  mode: z.string().default("major"),
  color: z.string().default("yellow"),
  colors: colorMap.default({}),
  /**
   * From 0, the twelve in chromatic order, to 1, in the circle of
   * fifths; between, each travels round the circle to its place.
   */
  fifths: z.number().min(0).max(1).default(0),
  /**
   * How the black keys' classes are named: with sharps, flats, as the
   * circle of fifths names them (flats on its left, sharps on its
   * right, F♯/G♭ at the bottom), or as the key spells them; by
   * default the key's, if there is one, and otherwise sharps.
   */
  spelling: z.enum(["sharps", "flats", "circle", "key"]).optional(),
  /** The polygon through the lit pitch classes, in the order they stand. */
  shape: z.boolean().default(false),
  /** Arcs between neighboring lit classes, labeled in semitones or W and H. */
  steps: z
    .union([z.literal(false), z.enum(["semitones", "wh"])])
    .default(false),
  /** Rings of labels inside, outermost first: key signatures, minor keys. */
  inner: z.union([innerRing, z.array(innerRing).min(1).max(3)]).optional(),
  radius: z.number().positive().default(1.6),
  /** Each position's dot. */
  r: z.number().positive().default(0.3),
  /** The octave a class sounds in when the user plays it. */
  octave: z.number().int().min(1).max(7).default(4),
});

type ClockProps = z.infer<typeof clockProps>;

/** Where pitch class `pc` stands, in degrees counterclockwise from east. */
function clockAngle(pc: number, fifths: number): number {
  const chromatic = pc;
  const target = (pc * 7) % 12;
  // The shorter way round, so a blend from one order to the other moves
  // each along the circle rather than across it.
  const d = ((((target - chromatic) % 12) + 18) % 12) - 6;
  return 90 - (chromatic + fifths * d) * 30;
}

/** A point on a circle of radius `r` at `deg` degrees. */
function polar(r: number, deg: number): Vec {
  const a = (deg * Math.PI) / 180;
  return [r * libm.cos(a), r * libm.sin(a)];
}

function clockPoint(pc: number, p: ClockProps): Vec {
  return polar(p.radius, clockAngle(pc, p.fifths));
}

/** A key's tonic as a name, from a name or a place round the circle. */
function tonicOf(key: string | number): string {
  if (typeof key === "number") {
    return circleKey(key);
  }
  try {
    spell(key);
  } catch (err) {
    throw new RenderError(
      `"key": ${err instanceof Error ? err.message : String(err)}`,
      "key",
    );
  }
  return key;
}

/** Runs a theory function, its refusal failing the node at a prop. */
function theoryAt<T>(prop: string, f: () => T): T {
  try {
    return f();
  } catch (err) {
    if (err instanceof SoundError) {
      throw new RenderError(`"${prop}": ${err.message}`, prop);
    }
    throw err;
  }
}

/** How a key spells the twelve classes, and which of them its scale holds. */
function keyClasses(
  key: string | number,
  mode: string,
): { names: string[]; scale: Set<number> } {
  const tonic = tonicOf(key);
  const scale = theoryAt("mode", () => scaleOf(tonic, mode));
  const names = theoryAt("key", () => keySpelling(tonic, mode));
  return { names, scale: new Set(scale.map(pitchClassOf)) };
}

/** A name as shown: "F#" as "F♯", "Bb" as "B♭". */
function shownName(name: string): string {
  return name.replace(/#/g, "♯").replace(/(?<=.)b/g, "♭");
}

/**
 * The circle of fifths' own names: its right side sharp, its left side
 * flat, and the class at the bottom both.
 */
const CIRCLE_NAMES = [
  "C",
  "D♭",
  "D",
  "E♭",
  "E",
  "F",
  "F♯/G♭",
  "G",
  "A♭",
  "A",
  "B♭",
  "B",
];

/** A clock at rest: what each class shows, and what is joined. */
interface ClockState {
  /** Each class's fill, by pitch class: a color, or null when unlit. */
  readonly fills: readonly (string | null)[];
  /** Each class's name as shown, by pitch class. */
  readonly names: readonly string[];
  /** The lit classes, in the order they stand clockwise from the top. */
  readonly lit: readonly number[];
  readonly shape: boolean;
  readonly steps: ClockProps["steps"];
}

/** What the props light and name, with `key` read at a whole place. */
function clockState(
  p: ClockProps,
  key: string | number | undefined,
): ClockState {
  const fromKey = key === undefined ? undefined : keyClasses(key, p.mode);
  const lit =
    p.lit !== undefined
      ? noteSet(p.lit, "lit")
      : {
          classes: fromKey?.scale ?? new Set<number>(),
          notes: new Set<number>(),
        };
  const colorOf = colorTable(p.colors, "colors");
  const isLit = (pc: number) =>
    lit.classes.has(pc) ||
    [...lit.notes].some((m) => ((m % 12) + 12) % 12 === pc);
  const spelling = p.spelling ?? (key === undefined ? "sharps" : "key");
  if (spelling === "key" && fromKey === undefined) {
    throw new RenderError(
      `"spelling": "key" spells the classes as the key does, and there is no "key"; give one, such as "key": "G", or spell with "sharps", "flats" or "circle"`,
      "spelling",
    );
  }
  const names = Array.from({ length: 12 }, (_, pc) =>
    spelling === "circle"
      ? CIRCLE_NAMES[pc]!
      : spelling === "key"
        ? shownName(fromKey!.names[pc]!)
        : shownClass(pc, spelling),
  );
  return {
    fills: Array.from(
      { length: 12 },
      (_, pc) => colorOf(pc) ?? (isLit(pc) ? p.color : null),
    ),
    names,
    lit: Array.from({ length: 12 }, (_, pc) => pc)
      .filter(isLit)
      .sort((a, b) => order(a, p) - order(b, p)),
    shape: p.shape,
    steps: p.steps,
  };
}

/** The signed difference of two angles in degrees, the shorter way. */
function turn(from: number, to: number): number {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

/**
 * Each lit class's angle partway from one lit set to another of the
 * same size, matching them in order round the clock with whichever
 * turn moves none of them far: C major to G major in fifths turns the
 * whole arc one step, rather than one corner across the circle.
 */
function turned(
  from: readonly number[],
  to: readonly number[],
  t: number,
): { angles: number[]; offset: number } {
  const n = from.length;
  let best = { offset: 0, most: Infinity, sum: Infinity };
  for (let o = 0; o < n; o++) {
    let most = 0;
    let sum = 0;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(turn(from[i]!, to[(i + o) % n]!));
      most = Math.max(most, d);
      sum += d;
    }
    if (
      most < best.most - 1e-9 ||
      (most < best.most + 1e-9 && sum < best.sum)
    ) {
      best = { offset: o, most, sum };
    }
  }
  return {
    angles: from.map((a, i) => a + t * turn(a, to[(i + best.offset) % n]!)),
    offset: best.offset,
  };
}

export const PitchClock = component({
  describe:
    'The twelve pitch classes round a circle, C at the top. It lights those in "lit" ("C", "E", "G"; notes with octaves count by their class), or, given a "key" ("G", "Bb"; "mode": "minor", "dorian", …), the key\'s scale. "fifths": 1 stands them in the circle of fifths, and a set of "fifths" walks each round the circle to its new place. A set of "lit" or "key" over words turns the lit arc round and fades one class as the next lights; "key" may be a number, the key\'s place round the circle of fifths (1 is G, -1 F), and between two places the arc turns partway, so a param drives it. "shape": true joins the lit ones in a polygon; "steps": "wh" or "semitones" marks the gaps between neighboring lit ones (W, W, H, … for a major scale). "spelling": "sharps", "flats", "circle" (flats on the left, sharps on the right, F♯/G♭ at the bottom, as a circle of fifths is written) or "key" (as the key spells them, the default with a key). "inner" adds rings of labels inside: "signatures" (each major key\'s sharps or flats), "minors" (its relative minor), or {"C": "…", …}; a list for more than one. Each pitch class is keyed and a part by its name, "clock.C", "clock.F#" (or "clock.Gb"), and an anchor at its center: a play step with "pulse": "clock" pulses each class as its notes sound. "click": {"play": true} lets the user play each class, in "octave" 4.',
  props: clockProps,
  blends: ["lit", "key", "mode", "colors", "spelling", "shape", "steps"],
  render: (p, ctx) => {
    // A key between two places turns from one's scale to the next's,
    // as a set from one to the other does.
    const k = p.key;
    const whole = typeof k === "number" ? Math.floor(k) : k;
    let to = clockState(p, typeof k === "number" ? Math.ceil(k) : k);
    let from = clockState(p, whole);
    let t = typeof k === "number" ? k - Math.floor(k) : 1;
    const between = ctx.between;
    if (between !== undefined && between.t < 1) {
      const was = between.from as ClockProps;
      const key = typeof was.key === "number" ? Math.round(was.key) : was.key;
      from = clockState({ ...p, ...pick(was) }, key);
      to = clockState(p, typeof k === "number" ? Math.round(k) : k);
      t = between.t;
    }
    if (t >= 1) {
      from = to;
    } else if (t <= 0) {
      to = from;
    }
    return drawClock(p, from, to, t);
  },
  parts: (p) => {
    const parts: Record<string, [number, number, number, number]> = {};
    for (let pc = 0; pc < 12; pc++) {
      const [x, y] = clockPoint(pc, p);
      parts[pitchClassName(pc)] = [x - p.r, y - p.r, x + p.r, y + p.r];
    }
    return withFlats(parts);
  },
  anchors: (p) =>
    Object.fromEntries(
      Array.from({ length: 12 }, (_, pc) => [
        pitchClassName(pc),
        clockPoint(pc, p),
      ]),
    ),
  keys: (p) =>
    Array.from({ length: 12 }, (_, pc) => ({
      part: pitchClassName(pc),
      notes: [`${pitchClassName(pc)}${p.octave}`],
      round: true,
    })),
  bounds: (p) => {
    // Room for the step labels outside the ring, used or not.
    const r = p.radius + p.r + 0.45;
    return [-r, -r, r, r];
  },
});

/** The props a clock blends itself, as a set moves from them. */
function pick(was: ClockProps): Partial<ClockProps> {
  return {
    lit: was.lit,
    key: was.key,
    mode: was.mode,
    colors: was.colors,
    spelling: was.spelling,
    shape: was.shape,
    steps: was.steps,
  };
}

/**
 * Draws a clock partway from one state to another: at rest the two are
 * one. A class whose fill or name changes fades from one to the other;
 * a lit set that keeps its size turns round, each corner and step arc
 * moving along the circle to its new class, and one that grows or
 * shrinks fades from its old shape to its new.
 */
function drawClock(
  p: ClockProps,
  from: ClockState,
  to: ClockState,
  t: number,
): Element[] {
  const out: Element[] = [
    path(P.circle(0, 0, p.radius), {
      key: "ring",
      color: "gray-dark",
      width: 0.03,
    }),
  ];
  const angles = (lit: readonly number[]) =>
    lit.map((pc) => clockAngle(pc, p.fifths));
  const rests = from === to;
  const turns =
    !rests &&
    from.lit.length === to.lit.length &&
    from.lit.length >= 2 &&
    from.shape === to.shape &&
    from.steps === to.steps;
  const moving = turns ? turned(angles(from.lit), angles(to.lit), t) : null;
  const shapeOf = (corners: readonly number[], key: string, fade: number) =>
    group({ key, ...(fade < 1 ? { opacity: fade } : {}) }, [
      // A faint fill under a whole edge, so the shape reads and the
      // names over it stay readable.
      polygon(
        corners.map((a) => polar(p.radius, a)),
        { key: "fill", fill: p.color, stroke: null, opacity: 0.15 },
      ),
      polygon(
        corners.map((a) => polar(p.radius, a)),
        { key: "edge", color: p.color, width: 0.04 },
      ),
    ]);
  if (moving !== null) {
    if (to.shape) {
      out.push(shapeOf(moving.angles, "shape", 1));
    }
    if (to.steps !== false) {
      // Each arc between the corners it joins as they move: named by
      // the classes it leaves, until halfway, then by those it reaches.
      const n = to.lit.length;
      const reached = from.lit.map((_, i) => to.lit[(i + moving.offset) % n]!);
      const named = t < 0.5 ? from.lit : reached;
      out.push(stepArcs(moving.angles, named, to.steps, p, from.lit));
    }
  } else {
    if (!rests && from.shape && from.lit.length >= 2) {
      out.push(shapeOf(angles(from.lit), "shapeWas", 1 - t));
    }
    if (to.shape && to.lit.length >= 2) {
      out.push(shapeOf(angles(to.lit), "shape", rests ? 1 : t));
    }
    if (!rests && from.steps !== false && from.lit.length >= 2) {
      out.push(
        fade(
          stepArcs(
            angles(from.lit),
            from.lit,
            from.steps,
            p,
            from.lit,
            "stepsWas",
          ),
          1 - t,
        ),
      );
    }
    if (to.steps !== false && to.lit.length >= 2) {
      const arcs = stepArcs(angles(to.lit), to.lit, to.steps, p, to.lit);
      out.push(rests ? arcs : fade(arcs, t));
    }
  }
  for (let pc = 0; pc < 12; pc++) {
    out.push(classMark(pc, p, from, to, t));
  }
  if (p.inner !== undefined) {
    out.push(...innerRings(p));
  }
  return out;
}

/** An element at an opacity, unless it is fully there. */
function fade(e: Element, opacity: number): Element {
  return opacity >= 1 ? e : group({ key: e.key ?? "faded", opacity }, [e]);
}

/**
 * One class: its dot and its name. One that changes, lit or unlit,
 * recolored or renamed, shows its new look over its old, coming in.
 */
function classMark(
  pc: number,
  p: ClockProps,
  from: ClockState,
  to: ClockState,
  t: number,
): Element {
  const at = clockPoint(pc, p);
  const look = (s: ClockState, suffix: string, opacity: number): Element[] => {
    const color = s.fills[pc]!;
    const name = s.names[pc]!;
    const o = opacity < 1 ? { opacity } : {};
    const dot = circle(p.r, {
      key: `dot${suffix}`,
      at,
      fill: color ?? "#2c2c2c",
      color: color ?? "gray",
      width: 0.025,
      ...o,
    });
    const ink = color === null ? "ink" : "background";
    const parts = name.split("/");
    if (parts.length === 1) {
      return [
        dot,
        text(name, {
          key: `label${suffix}`,
          at,
          size: p.r * 0.95,
          align: "center",
          valign: "middle",
          color: ink,
          weight: "semibold",
          ...o,
        }),
      ];
    }
    // Two names, one over the other, smaller, to fit the one dot.
    const size = p.r * 0.62;
    return [
      dot,
      ...parts.map((part, i) =>
        text(part, {
          key: `label${i === 0 ? "" : "2"}${suffix}`,
          at: [at[0], at[1] + (i === 0 ? 1 : -1) * size * 0.55],
          size,
          align: "center",
          valign: "middle",
          color: ink,
          weight: "semibold",
          ...o,
        }),
      ),
    ];
  };
  const same =
    from.fills[pc] === to.fills[pc] && from.names[pc] === to.names[pc];
  if (same || t >= 1) {
    return group({ key: pitchClassName(pc) }, look(to, "", 1));
  }
  if (t <= 0) {
    return group({ key: pitchClassName(pc) }, look(from, "", 1));
  }
  // The new dot comes in over the old, which stays opaque beneath it.
  // The name is one at a time, the old fading out and then the new in,
  // so two never stand over each other.
  const [oldDot, ...oldNames] = look(from, "", 1);
  const [newDot, ...newNames] = look(to, "To", t);
  return group({ key: pitchClassName(pc) }, [
    oldDot!,
    newDot!,
    ...(t < 0.5 ? oldNames : newNames).map((e) =>
      withOpacity(e, Math.abs(1 - 2 * t)),
    ),
  ]);
}

/** An element, keyed as at rest, at an opacity of its own. */
function withOpacity(e: Element, opacity: number): Element {
  return { ...e, key: e.key?.replace(/To$/, ""), opacity } as Element;
}

/**
 * The rings of labels inside the clock, outermost first, each label
 * beside its class as the clock stands.
 */
function innerRings(p: ClockProps): Element[] {
  const rings = Array.isArray(p.inner) ? p.inner : [p.inner!];
  const size = Math.min(0.26, p.r * 0.7);
  return rings.map((ring, i) => {
    // Each ring a little more than a label's height inside the last,
    // and the first clear of the dots, so a ring reads round the clock
    // rather than across into the next.
    const r = p.radius - p.r - size * (1.3 + 2.1 * i);
    const label = (pc: number): string | undefined => {
      if (ring === "signatures") {
        const n = (((pc * 7) % 12) + 12) % 12;
        return n === 0
          ? "0"
          : n === 6
            ? "6♯/6♭"
            : n < 6
              ? `${n}♯`
              : `${12 - n}♭`;
      }
      if (ring === "minors") {
        return MINORS[pc];
      }
      return innerLabel(ring, pc);
    };
    const key =
      ring === "signatures" || ring === "minors"
        ? ring
        : `inner${i === 0 ? "" : i + 1}`;
    const children: Element[] = [];
    for (let pc = 0; pc < 12; pc++) {
      const s = label(pc);
      if (s === undefined) {
        continue;
      }
      // Two names for one key, as at the bottom, stand one over the
      // other, as on the dot, so they take no more room round the ring.
      const at = polar(r, clockAngle(pc, p.fifths));
      const lines = s.split("/");
      const each = lines.length === 1 ? size : size * 0.85;
      children.push(
        lines.length === 1
          ? text(s, {
              key: pitchClassName(pc),
              at,
              size,
              align: "center",
              valign: "middle",
              color: "gray-light",
            })
          : group(
              { key: pitchClassName(pc) },
              lines.map((line, j) =>
                text(line, {
                  key: j === 0 ? "a" : "b",
                  at: [
                    at[0],
                    at[1] + ((lines.length - 1) / 2 - j) * each * 1.05,
                  ],
                  size: each,
                  align: "center",
                  valign: "middle",
                  color: "gray-light",
                }),
              ),
            ),
      );
    }
    return group({ key }, children);
  });
}

/** The relative minor of each major key, by the major key's class. */
const MINORS = [
  "a",
  "b♭",
  "b",
  "c",
  "c♯",
  "d",
  "d♯/e♭",
  "e",
  "f",
  "f♯",
  "g",
  "g♯",
];

/** A label a ring of one's own gives a class, by any spelling of it. */
function innerLabel(
  ring: Readonly<Record<string, string>>,
  pc: number,
): string | undefined {
  for (const [name, s] of Object.entries(ring)) {
    let n;
    try {
      n = readNote(name);
    } catch (err) {
      throw new RenderError(
        `"inner" ${JSON.stringify(name)}: ${err instanceof Error ? err.message : String(err)}`,
        "inner",
      );
    }
    if (n.pc === pc) {
      return s;
    }
  }
  return undefined;
}

/** A pitch class's place going round clockwise from the top. */
function order(pc: number, p: ClockProps): number {
  return (((90 - clockAngle(pc, p.fifths)) % 360) + 360) % 360;
}

/**
 * Arcs just outside the ring between each lit class and the next
 * clockwise, at the angles they stand at, labeled with the semitones
 * between the classes, or W and H.
 */
function stepArcs(
  at: readonly number[],
  lit: readonly number[],
  steps: ClockProps["steps"],
  p: ClockProps,
  keyed: readonly number[],
  key = "steps",
): Element {
  const r = p.radius + p.r + 0.08;
  const out: Element[] = [];
  at.forEach((deg, i) => {
    const pc = lit[i]!;
    const next = lit[(i + 1) % lit.length]!;
    const a0 = (deg * Math.PI) / 180;
    let a1 = (at[(i + 1) % at.length]! * Math.PI) / 180;
    while (a1 >= a0) {
      a1 -= 2 * Math.PI;
    }
    // Stop short of each dot, so the arcs read as gaps between them.
    const trim = Math.min((a0 - a1) / 4, (p.r * 0.8) / r);
    const semis = (((next - pc) % 12) + 12) % 12 || 12;
    const name = pitchClassName(keyed[i]!);
    out.push(
      path(P.arc(0, 0, r, a0 - trim, a1 + trim), {
        key: `arc${name}`,
        color: "teal",
        width: 0.035,
      }),
    );
    const mid = (a0 + a1) / 2;
    const label =
      steps === "wh"
        ? semis === 1
          ? "H"
          : semis === 2
            ? "W"
            : String(semis)
        : String(semis);
    out.push(
      text(label, {
        key: `step${name}`,
        at: [(r + 0.22) * libm.cos(mid), (r + 0.22) * libm.sin(mid)],
        size: 0.26,
        align: "center",
        valign: "middle",
        color: "teal-light",
      }),
    );
  });
  return group({ key }, out);
}

// ----- NumberLine -----------------------------------------------------------

/** A value on a line: a number, a ratio "3/2", or a note "A4" as Hz. */
function valueOf(v: number | string, prop: string): number {
  if (typeof v === "number") {
    return v;
  }
  const ratio = /^\s*(\d+(?:\.\d+)?)\s*[/:]\s*(\d+(?:\.\d+)?)\s*$/.exec(v);
  if (ratio !== null) {
    return Number(ratio[1]) / Number(ratio[2]);
  }
  try {
    return noteFrequency(v);
  } catch (err) {
    throw new RenderError(
      `${prop} ${JSON.stringify(v)} is not a number, a ratio such as "3/2", or a note such as "A4" (${err instanceof Error ? err.message : String(err)})`,
      prop,
    );
  }
}

/**
 * A ratio as the fraction it is, as "9/8" or "256/243": the first
 * convergent of its continued fraction to match it to rounding. A ratio
 * of equal temperament matches none with a small denominator, and is
 * written as a decimal.
 */
export function fraction(x: number): string {
  let [h0, h1, k0, k1] = [0, 1, 1, 0];
  let y = x;
  for (let i = 0; i < 20; i++) {
    const a = Math.floor(y);
    [h0, h1] = [h1, a * h1 + h0];
    [k0, k1] = [k1, a * k1 + k0];
    if (Math.abs(h1 / k1 - x) < 1e-12 * x) {
      return k1 > 100000 ? x.toFixed(4) : `${h1}/${k1}`;
    }
    if (y - a < 1e-12) {
      break;
    }
    y = 1 / (y - a);
  }
  return x.toFixed(4);
}

const linePoint = z.object({
  at: z.union([z.number(), z.string()]),
  label: z.string().optional(),
  /** A second, smaller line above the label, as a ratio over a name. */
  sub: z.string().optional(),
  color: z.string().optional(),
  /** Its key and part name; by default its label, else its place. */
  key: z.string().optional(),
});

const numberLineProps = z.object({
  range: z.tuple([
    z.union([z.number(), z.string()]),
    z.union([z.number(), z.string()]),
  ]),
  /** Spaced by ratio rather than difference, as pitch is heard. */
  log: z.boolean().default(false),
  width: z.number().positive().default(10),
  points: z.array(linePoint).default([]),
  /** Bars between neighboring points, labeled with their size, or none. */
  gaps: z
    .union([z.literal(false), z.enum(["difference", "ratio", "cents"])])
    .default(false),
  color: z.string().default("blue-light"),
  /** Ticks every so much along a linear line, numbered with "numbers". */
  ticks: z.number().positive().optional(),
  numbers: z.boolean().default(false),
});

type NumberLineProps = z.infer<typeof numberLineProps>;

/** Gap colors, from the largest size to the smallest. */
const GAP_COLORS = ["teal", "orange", "red", "purple", "blue", "green"];

interface Placed {
  readonly key: string;
  readonly value: number;
  readonly x: number;
  readonly point: z.infer<typeof linePoint>;
}

function placeLine(p: NumberLineProps): {
  placed: Placed[];
  at: (v: number) => number;
} {
  const lo = valueOf(p.range[0], "range");
  const hi = valueOf(p.range[1], "range");
  if (!(hi > lo)) {
    throw new RenderError(
      `"range" runs from ${lo} to ${hi}; give the smaller end first`,
      "range",
    );
  }
  if (p.log && !(lo > 0)) {
    throw new RenderError(
      `a log number line needs its range above 0, such as [1, 2] for an octave of ratios or ["C4", "C5"] in Hz; it starts at ${lo}`,
      "range",
    );
  }
  const t = (v: number) =>
    p.log ? libm.log(v / lo) / libm.log(hi / lo) : (v - lo) / (hi - lo);
  const at = (v: number) => -p.width / 2 + t(v) * p.width;
  const keys = new Set<string>();
  const placed = p.points.map((pt, i) => {
    const value = valueOf(pt.at, `points[${i}].at`);
    const key = (pt.key ?? pt.label ?? `p${i}`).replace(/[./]/g, "");
    if (keys.has(key)) {
      throw new RenderError(
        `two points are keyed "${key}"; give one of them a "key" of its own`,
        `points[${i}]`,
      );
    }
    keys.add(key);
    return { key, value, x: at(value), point: pt };
  });
  return { placed, at };
}

export const NumberLine = component({
  describe:
    'A number line from "range"[0] to [1] with labeled points on it, and bars between neighbors sized by their gap: intervals between pitches, gaps between primes. A point\'s "at" is a number, a ratio ("9/8") or a note ("A4", as Hz); "label" names it and "sub" adds a line above. "log": true spaces by ratio, as pitch is heard, so an octave of ratios is [1, 2]. "gaps": "cents", "ratio" (as 9/8) or "difference" labels each bar, and equal gaps share a color, so a scale\'s two step sizes show at once. Each point is keyed and a part by its label or "key", "line.G"; each gap by its two points, "line.C-D".',
  props: numberLineProps,
  render: (p, ctx) => {
    const { placed, at } = placeLine(p);
    const w = p.width / 2;
    const out: Element[] = [
      line([-w, 0], [w, 0], { key: "axis", color: "gray", width: 0.035 }),
    ];
    const ends: Element[] = [
      line([-w, -0.12], [-w, 0.12], { key: "lo", color: "gray", width: 0.035 }),
      line([w, -0.12], [w, 0.12], { key: "hi", color: "gray", width: 0.035 }),
    ];
    out.push(group({ key: "ends" }, ends));
    if (p.ticks !== undefined) {
      out.push(ticksOf(p, at, ctx));
    }
    const outside = placed.filter((q) => q.x < -w - 1e-9 || q.x > w + 1e-9);
    if (outside.length > 0) {
      ctx.warn(
        `${outside.map((q) => `"${q.key}"`).join(", ")} ${outside.length === 1 ? "lies" : "lie"} outside "range", so ${outside.length === 1 ? "it is" : "they are"} not drawn; widen the range`,
        "points",
      );
    }
    const shown = placed
      .filter((q) => !outside.includes(q))
      .sort((a, b) => a.x - b.x);
    if (p.gaps !== false && shown.length >= 2) {
      out.push(gapBars(shown, p));
    }
    for (const q of shown) {
      const color = q.point.color ?? p.color;
      const parts: Element[] = [
        circle(0.1, { key: "dot", at: [q.x, 0], fill: color, stroke: null }),
      ];
      if (q.point.label !== undefined) {
        parts.push(
          text(q.point.label, {
            key: "label",
            at: [q.x, 0.4],
            size: 0.32,
            align: "center",
            valign: "middle",
            color: "ink",
          }),
        );
      }
      if (q.point.sub !== undefined) {
        parts.push(
          text(q.point.sub, {
            key: "sub",
            at: [q.x, 0.82],
            size: 0.24,
            align: "center",
            valign: "middle",
            color: "gray-light",
          }),
        );
      }
      out.push(group({ key: q.key }, parts));
    }
    return out;
  },
  parts: (p) => {
    const { placed } = placeLine(p);
    const sorted = [...placed].sort((a, b) => a.x - b.x);
    const out: Record<string, [number, number, number, number]> = {};
    for (const q of placed) {
      out[q.key] = [q.x - 0.25, -0.15, q.x + 0.25, 1];
    }
    sorted.forEach((q, i) => {
      const next = sorted[i + 1];
      if (next !== undefined) {
        out[`${q.key}-${next.key}`] = [q.x, -0.95, next.x, -0.2];
      }
    });
    return out;
  },
  anchors: (p) =>
    Object.fromEntries(placeLine(p).placed.map((q) => [q.key, [q.x, 0]])),
  bounds: (p) => [-p.width / 2, -1, p.width / 2, 1.05],
});

/** Bars between neighbors, colored by size, and their sizes written. */
function gapBars(shown: readonly Placed[], p: NumberLineProps): Element {
  const gaps = shown.slice(1).map((q, i) => {
    const a = shown[i]!;
    return {
      a,
      b: q,
      size: p.gaps === "difference" ? q.value - a.value : q.value / a.value,
    };
  });
  // Sizes within a part in a thousand of each other are one size, so
  // two whole tones computed two ways share their color.
  const sizes: number[] = [];
  for (const g of gaps) {
    if (!sizes.some((s) => Math.abs(s - g.size) <= 1e-3 * Math.abs(s))) {
      sizes.push(g.size);
    }
  }
  sizes.sort((x, y) => y - x);
  const out: Element[] = gaps.map((g) => {
    const i = sizes.findIndex(
      (s) => Math.abs(s - g.size) <= 1e-3 * Math.abs(s),
    );
    const color = GAP_COLORS[Math.min(i, GAP_COLORS.length - 1)]!;
    const label =
      p.gaps === "cents"
        ? String(Math.round(1200 * libm.log2(g.size)))
        : p.gaps === "ratio"
          ? fraction(g.size)
          : String(Number(g.size.toPrecision(4)));
    const span = g.b.x - g.a.x;
    const mid = (g.a.x + g.b.x) / 2;
    const children: Element[] = [
      rect(Math.max(0.02, span - 0.12), 0.14, {
        key: "bar",
        at: [mid, -0.38],
        fill: color,
        stroke: null,
        radius: 0.05,
      }),
    ];
    // A label wider than its bar would run into the next one's.
    if (span > 0.18 * label.length + 0.1) {
      children.push(
        text(label, {
          key: "size",
          at: [mid, -0.72],
          size: 0.24,
          align: "center",
          valign: "middle",
          color,
        }),
      );
    }
    return group({ key: `${g.a.key}-${g.b.key}` }, children);
  });
  return group({ key: "gaps" }, out);
}

function ticksOf(
  p: NumberLineProps,
  at: (v: number) => number,
  ctx: RenderContext,
): Element {
  if (p.log) {
    ctx.warn(
      '"ticks" are for a linear line; a log line shows its points',
      "ticks",
    );
    return group({ key: "ticks" }, []);
  }
  const lo = valueOf(p.range[0], "range");
  const hi = valueOf(p.range[1], "range");
  const step = p.ticks!;
  const out: Element[] = [];
  for (
    let v = Math.ceil(lo / step - 1e-9) * step, i = 0;
    v <= hi + 1e-9 && i < 200;
    v += step, i++
  ) {
    const x = at(v);
    out.push(
      line([x, -0.08], [x, 0.08], {
        key: `t${i}`,
        color: "gray",
        width: 0.025,
      }),
    );
    if (p.numbers) {
      out.push(
        text(String(Number(v.toPrecision(6))), {
          key: `t${i}n`,
          at: [x, -0.3],
          size: 0.24,
          align: "center",
          valign: "middle",
          color: "gray-light",
        }),
      );
    }
  }
  return group({ key: "ticks" }, out);
}
