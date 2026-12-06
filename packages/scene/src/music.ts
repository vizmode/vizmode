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
  /** Keys to light: notes ("E4") or whole pitch classes ("E"). */
  lit: noteList.default([]),
  color: z.string().default("yellow"),
  /** Colors by note or pitch class, over "color". */
  colors: colorMap.default({}),
  /** Which keys are named: the lit ones, the white, all, the Cs, or none. */
  labels: z.enum(["lit", "white", "all", "c", "none"]).default("lit"),
  spelling: z.enum(["sharps", "flats"]).default("sharps"),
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

export const Keyboard = component({
  describe:
    'A piano keyboard lighting the keys in "lit". It runs "from" one note "to" another (C4 to B5 by default); "lit" takes notes such as "E4", or pitch classes such as "E" for every E, so ["C", "D", "E", "F", "G", "A", "B"] lights a scale in every octave. "colors" by note or pitch class, over "color". labels: "lit" (default), "white", "all", "c" or "none". Each key is keyed and a part by its note, "kb.C4", "kb.F#4" (or "kb.Gb4"): a play step with "pulse": "kb" pulses each key as its note sounds.',
  props: keyboardProps,
  render: (p) => {
    const keys = keysOf(p);
    const lit = noteSet(p.lit, "lit");
    const colorOf = colorTable(p.colors, "colors");
    const isLit = (k: Key) =>
      lit.notes.has(k.midi) || lit.classes.has(((k.midi % 12) + 12) % 12);
    const s = p.size;
    const out: Element[] = keys.map((k) => {
      const [x0, y0, x1, y1] = k.box;
      const fill =
        colorOf(k.midi) ?? (isLit(k) ? p.color : k.black ? EBONY : IVORY);
      const pc = ((k.midi % 12) + 12) % 12;
      const named =
        p.labels === "all" ||
        (p.labels === "white" && !k.black) ||
        (p.labels === "c" && pc === 0) ||
        (p.labels === "lit" && (isLit(k) || colorOf(k.midi) !== undefined));
      const children: Element[] = [
        path(P.rect(x0, y0, x1 - x0, y1 - y0, k.black ? s * 0.06 : s * 0.08), {
          key: "key",
          fill,
          color: KEY_EDGE,
          width: 0.015,
          trueColor: true,
        }),
      ];
      if (named) {
        const label =
          shownClass(pc, p.spelling) +
          (p.labels === "c" ? String(Math.floor(k.midi / 12) - 1) : "");
        // Black keys are narrow: their names go above the keyboard.
        children.push(
          text(label, {
            key: "label",
            at: k.black
              ? [(x0 + x1) / 2, y1 + s * 0.35]
              : [(x0 + x1) / 2, y0 + s * 0.45],
            size: Math.min(0.26, s * 0.75),
            align: "center",
            valign: "middle",
            color: k.black ? "ink" : "#2a2824",
            trueColor: !k.black,
          }),
        );
      }
      return group({ key: k.name }, children);
    });
    return out;
  },
  parts: (p) =>
    withFlats(Object.fromEntries(keysOf(p).map((k) => [k.name, [...k.box]]))),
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
): { step: number; accidental: string; midi: number; key: string } {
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
  };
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
});

type StaffProps = z.infer<typeof staffProps>;

/** How far apart notes stand, in spaces; and where the first starts. */
const NOTE_GAP = 3.6;
const CLEF_ROOM = 3.4;

function staffWidth(p: StaffProps): number {
  return (
    p.width ?? (CLEF_ROOM + NOTE_GAP * Math.max(1, p.notes.length) + 1) * p.size
  );
}

export const Staff = component({
  describe:
    'A five-line staff with a treble or bass "clef" and "notes" in order: names such as "E4" or "F#5", or a list of names for a chord. Accidentals come from the names ("Bb4" is written B with a flat); ledger lines are added. "stems": true draws quarter notes. "lit" lights notes or pitch classes in "color"; "labels": true writes the names beneath. Each note is a part, "staff.n0", "staff.n1", …, and its heads are keyed by their notes, so "pulse": "staff" on a play step lights each note as it sounds.',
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
    const lit = noteSet(p.lit, "lit");
    const colorOf = colorTable(p.colors, "colors");
    p.notes.forEach((entry, i) => {
      const chord = typeof entry === "string" ? [entry] : entry;
      const x = x0 + (CLEF_ROOM + NOTE_GAP * (i + 0.5)) * sp;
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
        if (n.accidental !== "") {
          parts.push(
            text(n.accidental, {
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
        const x = x0 + (CLEF_ROOM + NOTE_GAP * (i + 0.5)) * sp;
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

const clockProps = z.object({
  lit: noteList.default([]),
  color: z.string().default("yellow"),
  colors: colorMap.default({}),
  /**
   * From 0, the twelve in chromatic order, to 1, in the circle of
   * fifths; between, each travels round the circle to its place.
   */
  fifths: z.number().min(0).max(1).default(0),
  spelling: z.enum(["sharps", "flats"]).default("sharps"),
  /** The polygon through the lit pitch classes, in the order they stand. */
  shape: z.boolean().default(false),
  /** Arcs between neighboring lit classes, labeled in semitones or W and H. */
  steps: z
    .union([z.literal(false), z.enum(["semitones", "wh"])])
    .default(false),
  radius: z.number().positive().default(1.6),
  /** Each position's dot. */
  r: z.number().positive().default(0.3),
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

function clockPoint(pc: number, p: ClockProps): Vec {
  const a = (clockAngle(pc, p.fifths) * Math.PI) / 180;
  return [p.radius * Math.cos(a), p.radius * Math.sin(a)];
}

export const PitchClock = component({
  describe:
    'The twelve pitch classes round a circle, C at the top. It lights those in "lit" ("C", "E", "G"; notes with octaves count by their class). "fifths": 1 stands them in the circle of fifths, and a set of "fifths" walks each round the circle to its new place. "shape": true joins the lit ones in a polygon; "steps": "wh" or "semitones" marks the gaps between neighboring lit ones (W, W, H, … for a major scale). "spelling": "sharps" or "flats". Each pitch class is keyed and a part by its name, "clock.C", "clock.F#" (or "clock.Gb"), and an anchor at its center: a play step with "pulse": "clock" pulses each class as its notes sound.',
  props: clockProps,
  render: (p) => {
    const lit = noteSet(p.lit, "lit");
    const colorOf = colorTable(p.colors, "colors");
    const isLit = (pc: number) =>
      lit.classes.has(pc) ||
      [...lit.notes].some((m) => ((m % 12) + 12) % 12 === pc);
    const out: Element[] = [
      path(P.circle(0, 0, p.radius), {
        key: "ring",
        color: "gray-dark",
        width: 0.03,
      }),
    ];
    const litPcs = Array.from({ length: 12 }, (_, pc) => pc)
      .filter(isLit)
      .sort((a, b) => order(a, p) - order(b, p));
    if (p.shape && litPcs.length >= 2) {
      const corners = litPcs.map((pc) => clockPoint(pc, p));
      // A faint fill under a whole edge, so the shape reads and the
      // names over it stay readable.
      out.push(
        group({ key: "shape" }, [
          polygon(corners, {
            key: "fill",
            fill: p.color,
            stroke: null,
            opacity: 0.15,
          }),
          polygon(corners, { key: "edge", color: p.color, width: 0.04 }),
        ]),
      );
    }
    if (p.steps !== false && litPcs.length >= 2) {
      out.push(stepArcs(litPcs, p));
    }
    for (let pc = 0; pc < 12; pc++) {
      const at = clockPoint(pc, p);
      const color = colorOf(pc) ?? (isLit(pc) ? p.color : null);
      out.push(
        group({ key: pitchClassName(pc) }, [
          circle(p.r, {
            key: "dot",
            at,
            fill: color ?? "#2c2c2c",
            color: color ?? "gray",
            width: 0.025,
          }),
          text(shownClass(pc, p.spelling), {
            key: "label",
            at,
            size: p.r * 0.95,
            align: "center",
            valign: "middle",
            color: color === null ? "ink" : "background",
            weight: "semibold",
          }),
        ]),
      );
    }
    return out;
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
  bounds: (p) => {
    // Room for the step labels outside the ring, used or not.
    const r = p.radius + p.r + 0.45;
    return [-r, -r, r, r];
  },
});

/** A pitch class's place going round clockwise from the top. */
function order(pc: number, p: ClockProps): number {
  return (((90 - clockAngle(pc, p.fifths)) % 360) + 360) % 360;
}

/**
 * Arcs just outside the ring between each lit pitch class and the next
 * clockwise, labeled with the semitones between them, or W and H.
 */
function stepArcs(litPcs: readonly number[], p: ClockProps): Element {
  const r = p.radius + p.r + 0.08;
  const out: Element[] = [];
  litPcs.forEach((pc, i) => {
    const next = litPcs[(i + 1) % litPcs.length]!;
    const a0 = (clockAngle(pc, p.fifths) * Math.PI) / 180;
    let a1 = (clockAngle(next, p.fifths) * Math.PI) / 180;
    while (a1 >= a0) {
      a1 -= 2 * Math.PI;
    }
    // Stop short of each dot, so the arcs read as gaps between them.
    const trim = Math.min((a0 - a1) / 4, (p.r * 0.8) / r);
    const semis = (((next - pc) % 12) + 12) % 12 || 12;
    out.push(
      path(P.arc(0, 0, r, a0 - trim, a1 + trim), {
        key: `arc${pitchClassName(pc)}`,
        color: "teal",
        width: 0.035,
      }),
    );
    const mid = (a0 + a1) / 2;
    const label =
      p.steps === "wh"
        ? semis === 1
          ? "H"
          : semis === 2
            ? "W"
            : String(semis)
        : String(semis);
    out.push(
      text(label, {
        key: `step${pitchClassName(pc)}`,
        at: [(r + 0.22) * Math.cos(mid), (r + 0.22) * Math.sin(mid)],
        size: 0.26,
        align: "center",
        valign: "middle",
        color: "teal-light",
      }),
    );
  });
  return group({ key: "steps" }, out);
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
    p.log ? Math.log(v / lo) / Math.log(hi / lo) : (v - lo) / (hi - lo);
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
        ? String(Math.round(1200 * Math.log2(g.size)))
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
