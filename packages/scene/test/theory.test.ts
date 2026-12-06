import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Env } from "../src/expr.ts";
import { ExprError, evaluate, parse } from "../src/expr.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { Player, movedPulses } from "../src/player.ts";
import type { SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { notesOf, schedule } from "../src/schedule.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  chordOf,
  circleKey,
  circlePosition,
  keySpelling,
  nameOf,
  scaleOf,
  signatureOf,
  transposeName,
} from "../src/theory.ts";

const shaper = await testShaper();

const names = (s: ReturnType<typeof scaleOf>) => s.map(nameOf);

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

/** The text a node draws under a key, its glyphs' keys beneath it. */
function textOf(f: Frame, key: string): string | undefined {
  const glyphs = f.marks.filter((m) => m.key.startsWith(`${key}/`));
  return glyphs.length === 0 ? undefined : glyphs.map((m) => m.glyph).join("");
}

const ev = (src: string) =>
  evaluate(parse(src), {
    param: () => undefined,
    ref: () => {
      throw new ExprError("no refs here");
    },
  } satisfies Env);

void suite("keys and their spelling", () => {
  void test("a scale is spelled with each letter once", () => {
    assert.deepEqual(names(scaleOf("G")), ["G", "A", "B", "C", "D", "E", "F#"]);
    assert.deepEqual(names(scaleOf("F")), ["F", "G", "A", "Bb", "C", "D", "E"]);
    assert.deepEqual(names(scaleOf("D", "minor")), [
      "D",
      "E",
      "F",
      "G",
      "A",
      "Bb",
      "C",
    ]);
    assert.deepEqual(names(scaleOf("F#")).at(-1), "E#");
    // With an octave, the notes climb, C starting each octave.
    assert.deepEqual(names(scaleOf("B3")), [
      "B3",
      "C#4",
      "D#4",
      "E4",
      "F#4",
      "G#4",
      "A#4",
    ]);
    assert.throws(() => scaleOf("G", "bluesy"), /"bluesy" is not a mode/);
  });

  void test("a signature counts sharps up and flats down, modes included", () => {
    assert.equal(signatureOf("C"), 0);
    assert.equal(signatureOf("D"), 2);
    assert.equal(signatureOf("Bb"), -2);
    assert.equal(signatureOf("F#"), 6);
    assert.equal(signatureOf("Gb"), -6);
    assert.equal(signatureOf("A", "minor"), 0);
    assert.equal(signatureOf("D", "dorian"), 0);
    assert.equal(signatureOf("F", "lydian"), 0);
    assert.throws(() => signatureOf("G#"), /past the seven.*\(Ab\)/);
  });

  void test("a chord stacks thirds on a degree, in the numeral's quality", () => {
    assert.deepEqual(chordOf("IV", "C4").map(nameOf), ["F4", "A4", "C5"]);
    assert.deepEqual(chordOf("V", "C4").map(nameOf), ["G4", "B4", "D5"]);
    assert.deepEqual(chordOf("ii", "C").map(nameOf), ["D", "F", "A"]);
    assert.deepEqual(chordOf("vii°", "C").map(nameOf), ["B", "D", "F"]);
    // Upper case is major even in a minor key: its dominant has G#.
    assert.deepEqual(chordOf("V7", "A", "minor").map(nameOf), [
      "E",
      "G#",
      "B",
      "D",
    ]);
    assert.deepEqual(chordOf("V7", "C").map(nameOf), ["G", "B", "D", "F"]);
    assert.deepEqual(chordOf("bVII", "C").map(nameOf), ["Bb", "D", "F"]);
    assert.throws(() => chordOf("X", "C"), /not a Roman numeral chord/);
  });

  void test("transpose spells up with sharps and down with flats", () => {
    assert.equal(transposeName("C4", 7), "G4");
    assert.equal(transposeName("E", 2), "F#");
    assert.equal(transposeName("Bb3", 2), "C4");
    assert.equal(transposeName("D", -1), "Db");
    assert.throws(() => transposeName("C", 0.5), /whole semitones/);
  });

  void test("the circle of fifths runs both ways from C", () => {
    assert.deepEqual([0, 1, 2, 6, 7, -1, -6, 11].map(circleKey), [
      "C",
      "G",
      "D",
      "F#",
      "Db",
      "F",
      "Gb",
      "F",
    ]);
    assert.equal(circlePosition("G"), 1);
    assert.equal(circlePosition("Bb"), -2);
    assert.equal(circlePosition("Gb"), -6);
    assert.equal(circlePosition("F#"), 6);
  });

  void test("a key spells the classes outside its scale as its signature leans", () => {
    const f = keySpelling("F");
    assert.equal(f[10], "Bb");
    assert.equal(f[1], "Db");
    const d = keySpelling("D");
    assert.equal(d[6], "F#");
    assert.equal(d[3], "D#");
  });

  void test("expressions call them, and say what is wrong", () => {
    assert.deepEqual(ev("scale('G')"), ["G", "A", "B", "C", "D", "E", "F#"]);
    assert.deepEqual(ev("chord('IV', 'C4')"), ["F4", "A4", "C5"]);
    assert.deepEqual(ev("chord('i', 'A', 'minor')"), ["A", "C", "E"]);
    assert.deepEqual(ev("transpose(scale('C4'), 12)")[0 as never], "C5");
    assert.equal(ev("circle(2) + '4'"), "D4");
    assert.equal(ev("signature('Eb')"), -3);
    assert.throws(() => ev("scale('H')"), /scale\(\): "H" is not a note/);
    assert.throws(() => ev("scale(3)"), /note name in quotes/);
  });
});

void suite("a PitchClock in a key", () => {
  void test("lights the key's scale and names its classes as the key does", () => {
    const f = one("PitchClock", { key: "F", fifths: 1 });
    assert.deepEqual(errors(f), []);
    const lit = (pc: string) =>
      f.marks.find((m) => m.key === `n/${pc}/dot`)!.fill;
    assert.deepEqual(lit("A#"), lit("C"), "B flat is lit, as C is");
    assert.notDeepEqual(lit("B"), lit("C"), "B is not in F major");
    assert.equal(textOf(f, "n/A#/label"), "B♭");
    // The same set written out draws the same marks.
    const written = one("PitchClock", {
      lit: ["F", "G", "A", "Bb", "C", "D", "E"],
      spelling: "flats",
      fifths: 1,
    });
    assert.deepEqual(
      f.marks.map((m) => [m.key, m.fill, m.glyph]),
      written.marks.map((m) => [m.key, m.fill, m.glyph]),
    );
  });

  void test("spells the circle's way: flats left, sharps right, both at the bottom", () => {
    const f = one("PitchClock", { spelling: "circle", fifths: 1 });
    assert.equal(textOf(f, "n/A#/label"), "B♭");
    assert.equal(textOf(f, "n/D#/label"), "E♭");
    assert.equal(textOf(f, "n/F#/label"), "F♯");
    assert.equal(textOf(f, "n/F#/label2"), "G♭");
  });

  void test("labels inner rings beside their classes", () => {
    const f = one("PitchClock", {
      fifths: 1,
      inner: ["signatures", "minors", { C: "I", G: "V" }],
    });
    assert.deepEqual(errors(f), []);
    assert.equal(textOf(f, "n/signatures/G"), "1♯");
    assert.equal(textOf(f, "n/signatures/F"), "1♭");
    assert.equal(textOf(f, "n/signatures/F#/a"), "6♯");
    assert.equal(textOf(f, "n/signatures/F#/b"), "6♭");
    assert.equal(textOf(f, "n/minors/C"), "a");
    assert.equal(textOf(f, "n/inner3/G"), "V");
    assert.equal(textOf(f, "n/inner3/D"), undefined);
    assert.match(
      errors(one("PitchClock", { inner: { H: "x" } }))[0]!,
      /"inner" "H"/,
    );
  });

  void test("between two places round the circle, the lit arc turns partway", () => {
    // The polygon's corners, as angles round the clock.
    const corners = (f: Frame) => {
      const edge = f.marks.find((m) => m.key === "n/shape/edge")!;
      // Each segment's end, about the clock's center, which is the
      // origin of its own frame: its corners.
      const pts = edge.path[0]!.pts;
      const out: number[] = [];
      for (let i = 6; i < pts.length; i += 6) {
        out.push(
          Math.round((Math.atan2(pts[i + 1]!, pts[i]!) * 180) / Math.PI),
        );
      }
      return out;
    };
    const at = (key: number) =>
      corners(one("PitchClock", { key, fifths: 1, shape: true }));
    const c = at(0);
    const half = at(0.5);
    const g = at(1);
    // C major's seven corners all move a half step clockwise, 15°:
    // the arc turns, rather than one corner crossing the circle.
    assert.deepEqual(
      half.map((a, i) => ((c[i]! - a + 540) % 360) - 180),
      c.map(() => 15),
    );
    assert.deepEqual(
      g.toSorted((a, b) => a - b),
      c.map((a) => ((a - 30 + 540) % 360) - 180).toSorted((a, b) => a - b),
    );
  });

  void test("a set of its key over words turns the arc, F fading as F♯ lights", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      beat: {
        script: [
          {
            add: {
              id: "clock",
              use: "PitchClock",
              props: { key: "C", fifths: 1, shape: true },
            },
          },
          { say: "Step one place round, and only one note changes." },
          {
            set: "clock",
            props: { key: "G" },
            at: "one",
            over: "changes",
          },
        ],
      },
      library: STANDARD_COMPONENTS,
    });
    const s = p.schedule(0);
    // Partway through the set: the moment F♯ is half lit.
    const opacity = (f: Frame, key: string) =>
      f.marks.find((m) => m.key === key)?.opacity;
    let mid: Frame | undefined;
    for (
      let t = s.lines[0]!.words[1]!;
      t < s.duration && mid === undefined;
      t += 0.02
    ) {
      const f = p.frame(0, t, "alone");
      const o = opacity(f, "clock/F#/dotTo") ?? 0;
      if (o > 0.4 && o < 0.6) {
        mid = f;
      }
    }
    assert.ok(mid !== undefined, "F♯ comes in over its unlit dot");
    // F, lit, takes on its unlit look as F♯ takes on its lit one.
    assert.ok((opacity(mid, "clock/F/dotTo") ?? 0) > 0.4);
    // One shape, turning: not two crossfading.
    assert.equal(
      mid.marks.filter((m) => m.key === "clock/shape/edge").length,
      1,
    );
    assert.equal(
      mid.marks.some((m) => m.key.startsWith("clock/shapeWas")),
      false,
    );
    // At the end, the clock is G major as drawn at rest.
    const end = p.end(0);
    const rest = one("PitchClock", { key: "G", fifths: 1, shape: true });
    assert.deepEqual(
      end.marks
        .filter((m) => m.node === "clock")
        .map((m) => [m.key.replace(/^clock/, "n"), m.fill, m.glyph]),
      rest.marks.map((m) => [m.key, m.fill, m.glyph]),
    );
  });
});

void suite("a Keyboard in a key", () => {
  void test("lights the scale and spells the keys as the key does", () => {
    const f = one("Keyboard", { from: "C4", to: "B4", key: "F" });
    assert.deepEqual(errors(f), []);
    assert.equal(textOf(f, "n/A#4/label"), "B♭");
    const written = one("Keyboard", {
      from: "C4",
      to: "B4",
      lit: ["F", "G", "A", "Bb", "C", "D", "E"],
      spelling: "flats",
    });
    assert.deepEqual(
      f.marks.map((m) => [m.key, m.fill, m.glyph]),
      written.marks.map((m) => [m.key, m.fill, m.glyph]),
    );
    assert.match(
      errors(one("Keyboard", { spelling: "key" }))[0]!,
      /"spelling": "key" spells the keys as the key does, and there is no "key"/,
    );
    assert.match(
      errors(one("Keyboard", { key: "G", mode: "jazz" }))[0]!,
      /"jazz" is not a mode/,
    );
  });

  void test("partway between two keys, the key that leaves fades as the next lights", () => {
    const f = one("Keyboard", { from: "C4", to: "B4", key: 0.25 });
    const over = (key: string) => f.marks.find((m) => m.key === key);
    assert.equal(over("n/F#4/keyTo")?.opacity, 0.25);
    assert.equal(over("n/F4/keyTo")?.opacity, 0.25);
    assert.equal(over("n/G4/keyTo"), undefined, "G stays as it is");
  });
});

void suite("a Staff in a key", () => {
  void test("writes the signature, and only the accidentals it does not give", () => {
    const f = one("Staff", {
      key: "G",
      notes: ["G4", "F#4", "F4", "Bb4"],
    });
    assert.deepEqual(errors(f), []);
    assert.equal(textOf(f, "n/signature/F"), "♯");
    assert.equal(
      f.marks.filter((m) => m.key.startsWith("n/signature/")).length,
      1,
    );
    const accidental = (i: number, note: string) =>
      f.marks.filter((m) => m.key.startsWith(`n/n${i}/${note}/accidental`));
    assert.equal(accidental(1, "F#4").length, 0, "F♯ is in the signature");
    assert.equal(accidental(2, "F4").length, 4, "F natural is marked ♮, drawn");
    assert.equal(accidental(3, "A#4")[0]?.glyph, "♭");
    // Three flats, on the lines a treble staff writes them.
    const eb = one("Staff", { key: "Eb", notes: ["Eb4"] });
    const ys = ["B", "E", "A"].map(
      (l) =>
        eb.marks.find((m) => m.key.startsWith(`n/signature/${l}/`))!.matrix[5],
    );
    assert.ok(ys[1]! > ys[0]! && ys[2]! < ys[0]!, ys.join(", "));
    // A signature takes room, so the notes move along.
    const plain = one("Staff", { notes: ["G4"] });
    const keyed = one("Staff", { key: "D", notes: ["G4"] });
    assert.ok(
      keyed.nodes.get("n")!.box.x1 - keyed.nodes.get("n")!.box.x0 >
        plain.nodes.get("n")!.box.x1 - plain.nodes.get("n")!.box.x0,
    );
  });
});

void suite("notes on their spoken names", () => {
  const fold = (script: Beat["script"]) => foldBeat(EMPTY_SCENE, { script });

  void test('"stagger": "names" puts each note on the word naming it, past the article', () => {
    const f = fold([
      { say: "A fifth up from C is G, then D, A, and F sharp, and a B♭." },
      {
        play: { notes: ["C4", "G4", "D4", "A4", "F#4", "Bb4"] },
        stagger: "names",
      },
    ]);
    assert.deepEqual(f.issues, []);
    const s = schedule(f, new Map());
    const notes = notesOf(f.script, s);
    const w = s.lines[0]!.words;
    const word = (i: number) => w[i]!;
    // A(0) fifth(1) up(2) from(3) C(4) is(5) G(6) then(7) D(8) A(9)
    // and(10) F(11) sharp(12) and(13) a(14) B(15)
    assert.deepEqual(
      notes.map((n) => n.start),
      [4, 6, 8, 9, 11, 15].map(word),
    );
  });

  void test("says which name it cannot find, and refuses a chord", () => {
    const f = fold([
      { say: "C, then E." },
      { play: { notes: ["C4", "D4"] }, stagger: "names" },
    ]);
    assert.match(
      f.issues.map((i) => i.message).join(";"),
      /finds no "D" for D4 after the previous note's name/,
    );
    const chord = fold([
      { say: "C major." },
      { play: { notes: [["C4", "E4", "G4"]] }, stagger: "names" },
    ]);
    assert.match(
      chord.issues.map((i) => i.message).join(";"),
      /the chord C4\+E4\+G4 has none to find/,
    );
    const sharp = fold([
      { say: "F, then F sharp." },
      { play: { notes: ["F#4"] }, stagger: "names" },
    ]);
    const s = schedule(sharp, new Map());
    assert.equal(
      notesOf(sharp.script, s)[0]!.start,
      s.lines[0]!.words[2]!,
      "F alone is not F sharp",
    );
  });
});

void suite("a pulse past a Keyboard's keys", () => {
  void test("swells the same note in the nearest octave it has, and says so", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      beat: {
        script: [
          {
            add: { id: "kb", use: "Keyboard", props: { from: "C4", to: "B4" } },
          },
          { say: "Listen high." },
          { play: { notes: ["E6"], pulse: "kb" }, at: "high" },
        ],
      },
      library: STANDARD_COMPONENTS,
    });
    const n = p.notes(0)[0]!;
    const still = p.frame(0, 0.05, "alone");
    const at = p.frame(0, (n.start + n.end) / 2, "alone");
    const width = (f: Frame, key: string) => {
      const m: Mark = f.marks.find((x) => x.key === key)!;
      return m.matrix[0];
    };
    assert.ok(width(at, "kb/E4/key") > width(still, "kb/E4/key"));
    assert.deepEqual(movedPulses("kb", "E6", still), [
      { note: "E6", key: "E4" },
    ]);
    assert.deepEqual(movedPulses("kb", "E4", still), []);
  });
});
