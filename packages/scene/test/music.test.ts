import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { canonicalNote, fraction, readNote } from "../src/music.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function one(use: string, props: Record<string, unknown>): Frame {
  return run({ id: "n", use, props });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function box(m: Mark): Box {
  return transformBox(m.matrix, pathBounds(m.path));
}

void suite("note names", () => {
  void test("read as sound.ts reads them, with or without an octave", () => {
    assert.deepEqual(readNote("C4"), { pc: 0, midi: 60 });
    assert.deepEqual(readNote("Bb3"), { pc: 10, midi: 58 });
    assert.deepEqual(readNote("F#"), { pc: 6 });
    assert.deepEqual(readNote("E♭"), { pc: 3 });
    assert.equal(canonicalNote(61), "C#4");
    assert.equal(canonicalNote(70), "A#4");
    assert.throws(() => readNote("H4"), /"H4" is not a note/);
  });

  void test("ratios are written as their simplest fractions", () => {
    assert.equal(fraction(1.5), "3/2");
    assert.equal(fraction(9 / 8), "9/8");
    assert.equal(fraction(256 / 243), "256/243");
    assert.equal(fraction(2 ** (1 / 12)), "1.0595");
  });
});

void suite("Keyboard", () => {
  void test("draws white keys then black, lighting notes and whole pitch classes", () => {
    const f = one("Keyboard", {
      from: "C4",
      to: "B4",
      lit: ["E", "C#4"],
      colors: { G: "teal" },
    });
    assert.deepEqual(errors(f), []);
    const keys = f.marks.filter((m) => m.key.endsWith("/key"));
    assert.equal(keys.length, 12);
    // Every white key comes before every black one, which lie on top.
    const firstBlack = keys.findIndex((m) => m.key.includes("#"));
    assert.equal(firstBlack, 7);
    assert.deepEqual(mark(f, "n/E4/key").fill, parseColor("yellow"));
    assert.deepEqual(mark(f, "n/C#4/key").fill, parseColor("yellow"));
    assert.deepEqual(mark(f, "n/G4/key").fill, parseColor("teal"));
    assert.deepEqual(mark(f, "n/D4/key").fill, parseColor("#f4f1e8"));
    // Keys keep their own colors on a light page.
    assert.equal(mark(f, "n/D4/key").trueColor, true);
    // Lit keys are named; others are not.
    assert.ok(f.marks.some((m) => m.key.startsWith("n/E4/label/")));
    assert.ok(!f.marks.some((m) => m.key.startsWith("n/D4/label/")));
    // C#4 sits over the line between C4 and D4, leaning left.
    const c = box(mark(f, "n/C4/key"));
    const cs = box(mark(f, "n/C#4/key"));
    assert.ok(cs.x0 < c.x1 && cs.x1 > c.x1);
    assert.ok((cs.x0 + cs.x1) / 2 < c.x1);
  });

  void test("names its keys as parts by sharps and flats alike", () => {
    const f = one("Keyboard", { from: "C4", to: "C5" });
    const parts = f.nodes.get("n")!.parts;
    assert.deepEqual(parts["Bb4"], parts["A#4"]);
    assert.ok(parts.C5 !== undefined);
    // A range starting on a black key widens to the white key below.
    const g = one("Keyboard", { from: "C#4", to: "D4" });
    assert.ok(g.nodes.get("n")!.parts.C4 !== undefined);
  });

  void test("says what is wrong with a note it is given", () => {
    assert.match(
      errors(one("Keyboard", { lit: ["C", "Q"] })).join("\n"),
      /prop "lit": lit\[1\]: "Q" is not a note/,
    );
    assert.match(
      errors(one("Keyboard", { from: "C5", to: "C4" })).join("\n"),
      /"to" C4 is below "from" C5/,
    );
    assert.match(
      errors(one("Keyboard", { from: "C4", to: "Bb" })).join("\n"),
      /"Bb" needs an octave, such as "Bb4"/,
    );
  });
});

void suite("Staff", () => {
  void test("puts notes on their lines, with ledger lines and accidentals", () => {
    const f = one("Staff", { notes: ["E4", "C4", "Bb4", ["C4", "E4", "G4"]] });
    assert.deepEqual(errors(f), []);
    const y = (key: string) => {
      const b = box(mark(f, key));
      return (b.y0 + b.y1) / 2;
    };
    const sp = 0.22;
    // E4 on the bottom line; C4 a space and a half below, on a ledger.
    near(y("n/n0/E4/head/oval"), -2 * sp, 1e-6);
    near(y("n/n1/C4/head/oval"), -3 * sp, 1e-6);
    near(y("n/n1/ledger-2"), -3 * sp, 1e-6);
    // Bb4 sits on B's line, the middle one, with a flat.
    near(y("n/n2/A#4/head/oval"), 0, 1e-6);
    assert.ok(f.marks.some((m) => m.key.startsWith("n/n2/A#4/accidental/")));
    // A chord is one part, its heads keyed by note.
    assert.ok(f.marks.some((m) => m.key === "n/n3/G4/head/oval"));
    assert.ok(f.nodes.get("n")!.parts.n3 !== undefined);
  });

  void test("refuses a chord that names a note twice", () => {
    assert.match(
      errors(one("Staff", { notes: [["C4", "B#3"]] })).join("\n"),
      /notes\[0\] gives C4 twice; a chord names each note once/,
    );
  });
});

void suite("PitchClock", () => {
  void test("stands the twelve round a circle, or in fifths, each by name", () => {
    const f = one("PitchClock", { lit: ["C", "E", "G"], radius: 2 });
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("n")!.anchors;
    near(a.C![0], 0, 1e-9);
    near(a.C![1], 2, 1e-9);
    near(a["F#"]![1], -2, 1e-9);
    assert.deepEqual(mark(f, "n/E/dot").fill, parseColor("yellow"));
    assert.deepEqual(f.nodes.get("n")!.parts.Gb, f.nodes.get("n")!.parts["F#"]);
    // In fifths, G stands where C# stood, one step clockwise of C.
    const fifths = one("PitchClock", { fifths: 1, radius: 2 });
    const b = fifths.nodes.get("n")!.anchors;
    near(b.G![0], a["C#"]![0], 1e-9);
    near(b.G![1], a["C#"]![1], 1e-9);
    // Halfway, each is on the circle still, partway round.
    const half = one("PitchClock", { fifths: 0.5, radius: 2 });
    const g = half.nodes.get("n")!.anchors.G!;
    near(Math.hypot(g[0], g[1]), 2, 1e-9);
  });

  void test("marks a major scale's steps whole, whole, half", () => {
    const f = one("PitchClock", {
      lit: ["C", "D", "E", "F", "G", "A", "B"],
      steps: "wh",
      shape: true,
    });
    assert.deepEqual(errors(f), []);
    const label = (pc: string) =>
      f.marks.filter((m) => m.key.startsWith(`n/steps/step${pc}/`)).length;
    // "W" is one letter, "H" one; both are drawn, from E and from B.
    assert.equal(label("E"), 1);
    assert.ok(f.marks.some((m) => m.key === "n/shape/edge"));
    assert.ok(f.marks.some((m) => m.key === "n/steps/arcC"));
  });
});

void suite("NumberLine", () => {
  void test("spaces ratios by log, and colors equal gaps alike", () => {
    const f = one("NumberLine", {
      range: [1, 2],
      log: true,
      width: 10,
      gaps: "cents",
      points: [
        { at: "1/1", label: "C" },
        { at: "9/8", label: "D" },
        { at: "81/64", label: "E" },
        { at: "4/3", label: "F" },
      ],
    });
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("n")!.anchors;
    near(a.C![0], -5);
    near(a.D![0], -5 + 10 * Math.log2(9 / 8), 1e-9);
    const whole = mark(f, "n/gaps/C-D/bar").fill;
    assert.deepEqual(mark(f, "n/gaps/D-E/bar").fill, whole);
    assert.notDeepEqual(mark(f, "n/gaps/E-F/bar").fill, whole);
    assert.ok(f.nodes.get("n")!.parts["E-F"] !== undefined);
  });

  void test("places notes by their frequency, and warns of points off its range", () => {
    const f = one("NumberLine", {
      range: ["C4", "C5"],
      log: true,
      points: [
        { at: "C4", label: "C" },
        { at: "G4", label: "G" },
        { at: "C6", label: "high" },
      ],
    });
    const a = f.nodes.get("n")!.anchors;
    near(a.G![0], -5 + (10 * 7) / 12, 1e-9);
    assert.match(warnings(f).join("\n"), /"high" lies outside "range"/);
    assert.match(
      errors(one("NumberLine", { range: [0, 2], log: true })).join("\n"),
      /a log number line needs its range above 0/,
    );
  });
});

void suite("playing notes on a music node", () => {
  void test("a pulse of the whole node swells only the key that sounds", () => {
    const p = new Player(shaper);
    const beat: Beat = {
      script: [
        { add: { id: "kb", use: "Keyboard", props: { from: "C4", to: "B4" } } },
        { say: "Sing do, then re, and then mi." },
        {
          play: { notes: ["C4", "D4", "Fb4"], pulse: "kb" },
          at: ["do", "re", "mi"],
        },
      ],
    };
    p.push({ id: "b1", beat, library: STANDARD_COMPONENTS });
    const notes = p.notes(0);
    const width = (marks: readonly Mark[], key: string) => {
      const b = box(marks.find((m) => m.key === key)!);
      return b.x1 - b.x0;
    };
    const still = p.frame(0, 0.1, "alone").marks;
    const atRe = p.frame(
      0,
      (notes[1]!.start + notes[1]!.end) / 2,
      "alone",
    ).marks;
    assert.ok(width(atRe, "kb/D4/key") > width(still, "kb/D4/key") + 1e-3);
    assert.equal(width(atRe, "kb/C4/key"), width(still, "kb/C4/key"));
    assert.equal(width(atRe, "kb/E4/key"), width(still, "kb/E4/key"));
    // Fb4 is E4 by another name.
    const atMi = p.frame(
      0,
      (notes[2]!.start + notes[2]!.end) / 2,
      "alone",
    ).marks;
    assert.ok(width(atMi, "kb/E4/key") > width(still, "kb/E4/key") + 1e-3);
  });

  void test("a PitchClock swells the class of each note", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      beat: {
        script: [
          { add: { id: "clock", use: "PitchClock", props: {} } },
          { say: "Listen to this." },
          { play: { notes: ["G5"], pulse: "clock" }, at: "this" },
        ],
      },
      library: STANDARD_COMPONENTS,
    });
    const n = p.notes(0)[0]!;
    const at = p.frame(0, (n.start + n.end) / 2, "alone").marks;
    const still = p.frame(0, 0.1, "alone").marks;
    const r = (marks: readonly Mark[], key: string) => {
      const b = box(marks.find((m) => m.key === key)!);
      return b.x1 - b.x0;
    };
    assert.ok(r(at, "clock/G/dot") > r(still, "clock/G/dot") + 1e-3);
    assert.equal(r(at, "clock/C/dot"), r(still, "clock/C/dot"));
  });
});
