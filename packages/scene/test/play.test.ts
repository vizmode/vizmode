import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Mark } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { DEFAULT_DURATION, notesOf, schedule } from "../src/schedule.ts";
import {
  NOTE_RELEASE,
  TONE_GAIN,
  noteFrequency,
  voiceOf,
} from "../src/sound.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const keys: SceneNode[] = [
  { id: "kc", use: "Box", props: { label: "C" }, place: { center: [-2, 0] } },
  { id: "kd", use: "Box", props: { label: "D" }, place: { center: [0, 0] } },
  { id: "ke", use: "Box", props: { label: "E" }, place: { center: [2, 0] } },
];

function fold(script: Beat["script"], params?: Beat["params"]) {
  return foldBeat(EMPTY_SCENE, {
    ...(params === undefined ? {} : { params }),
    script,
  });
}

function near(actual: number, expected: number, tolerance = 1e-9): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

void suite("a play step", () => {
  void test("a chord sounds its notes together, on its word, for the usual time", () => {
    const f = fold([
      { say: "Here is a fifth." },
      { play: { notes: ["C4", "G4"] }, at: "fifth" },
    ]);
    assert.deepEqual(f.issues, []);
    assert.equal(f.cues[0]!.play, true);
    const s = schedule(f, new Map());
    const notes = notesOf(f.script, s);
    const fifth = s.lines[0]!.words[3]!;
    assert.deepEqual(
      notes.map((n) => [n.label, n.freq, n.start, n.end]),
      [
        ["C4", noteFrequency("C4"), fifth, fifth + DEFAULT_DURATION],
        ["G4", noteFrequency("G4"), fifth, fifth + DEFAULT_DURATION],
      ],
    );
  });

  void test("a sequence puts each note on its word, letting each go as the next sounds", () => {
    const f = fold([
      { say: "Sing do, then re, and then mi." },
      { play: { notes: ["C4", "D4", "E4"] }, at: ["do", "re", "mi"] },
    ]);
    assert.deepEqual(f.issues, []);
    const s = schedule(f, new Map());
    const w = s.lines[0]!.words;
    const notes = notesOf(f.script, s);
    assert.deepEqual(
      notes.map((n) => [n.label, n.start, n.end]),
      [
        ["C4", w[1], w[3]],
        ["D4", w[3], w[6]],
        ["E4", w[6], w[6]! + DEFAULT_DURATION],
      ],
    );
  });

  void test("over holds every note of a sequence to its word, like a sustain pedal", () => {
    const f = fold([
      { say: "Build it: root, third, fifth, and hold." },
      {
        play: { notes: ["C4", "E4", "G4"] },
        at: ["root", "third", "fifth"],
        over: "line",
      },
    ]);
    const s = schedule(f, new Map());
    const notes = notesOf(f.script, s);
    for (const n of notes) {
      near(n.end, s.lines[0]!.end);
    }
    assert.ok(notes[0]!.start < notes[1]!.start);
  });

  void test("a list inside the notes is a chord that takes one word", () => {
    const f = fold([
      { say: "One, four, five." },
      {
        play: {
          notes: [
            ["C4", "E4", "G4"],
            ["F4", "A4", "C5"],
            ["G4", "B4", "D5"],
          ],
        },
        at: ["one", "four", "five"],
      },
    ]);
    assert.deepEqual(f.issues, []);
    const notes = notesOf(f.script, schedule(f, new Map()));
    assert.equal(notes.length, 9);
    assert.deepEqual(
      [...new Set(notes.map((n) => n.label))],
      ["C4+E4+G4", "F4+A4+C5", "G4+B4+D5"],
    );
  });

  void test("stagger spreads a sequence evenly, each note let go as the next sounds", () => {
    const f = fold([
      { say: "A scale." },
      { play: { notes: ["C4", "D4", "E4", "F4"] }, stagger: true },
    ]);
    const notes = notesOf(f.script, schedule(f, new Map()));
    const gaps = notes.slice(1).map((n, i) => n.start - notes[i]!.start);
    for (const g of gaps) {
      near(g, gaps[0]!);
    }
    for (let i = 0; i < 3; i++) {
      near(notes[i]!.end, notes[i + 1]!.start);
    }
  });

  void test("a chapter lasts until its last note has rung out", () => {
    const f = fold([
      { say: "Hold it." },
      { play: { notes: ["C4"] }, at: "it", over: "line" },
      { play: { notes: ["G4"] }, at: "end" },
    ]);
    const s = schedule(f, new Map());
    const last = notesOf(f.script, s).at(-1)!;
    near(s.duration, last.end + NOTE_RELEASE);
  });

  void test("errors name the step and the note, as for any step", () => {
    const issue = (script: Beat["script"]) =>
      fold(script).issues.map((i) => i.message);
    assert.deepEqual(
      issue([{ say: "Hear this." }, { play: { notes: ["C4", "H4"] } }]),
      [
        'step 2 (play C4, H4): play: "H4" is not a note; a note is a letter A to G, an optional # or b, and an octave: "C4" is middle C, "G#3", "Bb2"',
      ],
    );
    assert.match(
      issue([
        { say: "One and two." },
        { play: { notes: ["C4", "D4", "E4"] }, at: ["one", "two"] },
      ])[0]!,
      /"at" lists 2 words for 3 entries of "notes" \("C4", "D4", "E4"\); give one word per note/,
    );
    assert.match(
      issue([
        { say: "Hear it." },
        { play: { notes: ["C4"], pulse: "key" }, at: "hear" },
      ])[0]!,
      /there is no node "key" to pulse/,
    );
    assert.match(
      issue([{ play: { notes: ["C4"] }, at: "nope" }])[0]!,
      /"nope" names a word, but there is no line yet/,
    );
  });
});

void suite("playing notes", () => {
  function player(beat: Beat): Player {
    const p = new Player(shaper);
    p.push({ id: "b1", beat, library: STANDARD_COMPONENTS });
    return p;
  }

  const boxOf = (marks: readonly Mark[], node: string) => {
    const xs = marks.filter((m) => m.node === node).map((m) => m.matrix[0]);
    return Math.max(...xs);
  };

  void test("each note pulses its node while it sounds, and a frame says which notes sound", () => {
    const p = player({
      script: [
        { add: keys },
        { say: "Sing do, then re, and then mi." },
        {
          play: { notes: ["C4", "D4", "E4"], pulse: ["kc", "kd", "ke"] },
          at: ["do", "re", "mi"],
        },
      ],
    });
    const notes = p.notes(0);
    const mid = (i: number) => (notes[i]!.start + notes[i]!.end) / 2;
    const atRe = p.frame(0, mid(1), "alone");
    assert.deepEqual(atRe.notes, ["D4"]);
    // The node of the note sounding swells; the others hold still.
    const still = p.frame(0, 0.1, "alone");
    assert.ok(boxOf(atRe.marks, "kd") > boxOf(still.marks, "kd"));
    assert.equal(boxOf(atRe.marks, "kc"), boxOf(still.marks, "kc"));
    assert.equal(boxOf(atRe.marks, "ke"), boxOf(still.marks, "ke"));
    assert.equal(p.frame(0, notes[2]!.end + 0.1, "alone").notes, undefined);
  });

  void test("the notes of a turn played in sequence come after its scene cut", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      beat: { script: [{ say: "First." }] },
      library: STANDARD_COMPONENTS,
    });
    p.push({
      id: "b2",
      beat: {
        scene: { name: "two" },
        script: [{ say: "Listen." }, { play: { notes: ["A4"] }, at: "listen" }],
      },
      library: STANDARD_COMPONENTS,
    });
    const [n] = p.notes(1);
    const cut = p.duration(1, "sequence") - p.duration(1, "alone");
    assert.ok(cut > 0);
    assert.deepEqual(p.frame(1, cut + n!.start + 0.05, "sequence").notes, [
      "A4",
    ]);
  });
});

void suite("the Tone node", () => {
  const scene = (props: Record<string, unknown>, params = {}): Scene => ({
    name: "",
    nodes: [{ id: "t", use: "Tone", props }],
    params,
    camera: {},
  });

  void test("draws nothing, sounds its props, and trips no layout check", () => {
    const f = evaluateScene(
      scene({ note: "A4", partials: 2 }),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.deepEqual(f.issues, []);
    assert.deepEqual(f.marks, []);
    const sound = f.nodes.get("t")!.sound!;
    assert.equal(sound.freq, 440);
    assert.deepEqual(sound.partials, [2 / 3, 1 / 3]);
    assert.equal(sound.gain, TONE_GAIN);
  });

  void test("follows the params its props read", () => {
    const params = { ratio: { value: 1.5, min: 1, max: 2 } };
    const f = (ratio?: number) =>
      evaluateScene(
        scene({ freq: { $: "264 * ratio" }, wave: "sine" }, params),
        STANDARD_COMPONENTS,
        shaper,
        ratio === undefined ? {} : { params: { ratio } },
      ).nodes.get("t")!.sound!;
    near(f().freq, 396);
    near(f(1.414).freq, 264 * 1.414);
    assert.deepEqual(f().partials, [1]);
  });

  void test("a plucked Tone is marked struck, with a pluck's partials, and its gain says when", () => {
    const params = { hit: { value: 0, min: 0, max: 1 } };
    const sound = (hit: number) =>
      evaluateScene(
        scene(
          { note: "A2", wave: "pluck", gain: { $: "hit > 0.95 ? 0.3 : 0" } },
          params,
        ),
        STANDARD_COMPONENTS,
        shaper,
        { params: { hit } },
      ).nodes.get("t")!.sound!;
    assert.equal(sound(1).pluck, true);
    assert.equal(sound(1).gain, 0.3);
    assert.equal(sound(0.5).gain, 0);
    assert.deepEqual(
      sound(1).partials,
      voiceOf("pluck", undefined, 1).partials,
    );
    // A held Tone says nothing of strikes.
    const held = evaluateScene(
      scene({ note: "A2" }),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.equal(held.nodes.get("t")!.sound!.pluck, undefined);
  });

  void test("in play, a plucked Tone's frames carry that it is struck", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "Pluck it." },
          {
            add: { id: "t", use: "Tone", props: { note: "A3", wave: "pluck" } },
            at: "Pluck",
          },
        ],
      },
    });
    const tone = p.frame(0, p.schedule(0).duration, "alone").tones![0]!;
    assert.equal(tone.pluck, true);
    near(tone.freq, 220);
  });

  void test("a Tone that cannot sound says why, on its prop", () => {
    const issue = (props: Record<string, unknown>) => {
      const f = evaluateScene(scene(props), STANDARD_COMPONENTS, shaper);
      return f.issues.map((i) => `${i.prop ?? ""}: ${i.message}`);
    };
    assert.deepEqual(issue({}), [
      'freq: a Tone needs "freq" in Hz, such as 440, or a "note", such as "A4"',
    ]);
    assert.match(issue({ freq: 9000 })[0]!, /^freq: its frequency is 9000 Hz/);
    assert.match(issue({ note: "X9" })[0]!, /^note: "X9" is not a note/);
    assert.match(
      issue({ freq: 200, wave: "sine", partials: 3 })[0]!,
      /^partials: a sine has one partial/,
    );
  });

  void test("in play, a Tone fades in as it is added and follows an animated param", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: {
        params: { ratio: { value: 1.5, min: 1, max: 2 } },
        script: [
          { say: "Listen as the fifth bends into a tritone." },
          {
            add: {
              id: "t",
              use: "Tone",
              props: { freq: { $: "264 * ratio" } },
            },
            at: "listen",
          },
          { animate: "ratio", to: 1.414, at: "bends", over: "line" },
        ],
      },
    });
    const s = p.schedule(0);
    const [add, bend] = s.changes;
    const tone = (t: number, params?: Record<string, number>) =>
      p.frame(0, t, "alone", params).tones?.[0];
    assert.equal(tone(add!.start - 0.01), undefined);
    const arriving = tone((add!.start + add!.end) / 2)!;
    assert.ok(arriving.gain > 0 && arriving.gain < TONE_GAIN);
    near(tone(add!.end + 0.01)!.gain, TONE_GAIN);
    near(tone(bend!.start)!.freq, 396);
    near(tone(s.duration)!.freq, 264 * 1.414);
    // The user's value, as from a slider, holds over the script's.
    near(tone(s.duration, { ratio: 1.25 })!.freq, 330);
  });
});
