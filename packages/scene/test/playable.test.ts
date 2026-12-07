import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import type { ParamDef, SceneNode } from "../src/scene.ts";
import { noteFrequency, resolveChord } from "../src/sound.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Record<string, ParamDef> = {}): Frame {
  return evaluateScene(
    { name: "test", nodes, params, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

void suite("a node the user plays", () => {
  void test("a Keyboard offers each key, black over white, at its own note", () => {
    const f = run([
      {
        id: "kb",
        use: "Keyboard",
        props: { from: "C4", to: "E4" },
        click: { play: true },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const play = f.nodes.get("kb")!.play!;
    assert.deepEqual(
      play.keys.map((k) => k.part),
      ["C4", "D4", "E4", "C#4", "D#4"],
    );
    const info = f.nodes.get("kb")!;
    for (const k of play.keys) {
      assert.deepEqual(k.box, info.parts[k.part]);
      assert.deepEqual(k.freqs, [noteFrequency(k.part)]);
      assert.equal(k.round, false);
    }
    // In its default voice, the one a play step sounds in.
    assert.deepEqual(play.voice, resolveChord({ notes: "C4" }).voice);
    // A node not asked to play offers nothing.
    const quiet = run([{ id: "kb", use: "Keyboard", props: {} }]);
    assert.equal(quiet.nodes.get("kb")!.play, undefined);
  });

  void test("a PitchClock's classes are round and sound in its octave, in the voice asked for", () => {
    const f = run([
      {
        id: "clock",
        use: "PitchClock",
        props: { octave: 3 },
        click: { play: { wave: "pluck", gain: 0.2 } },
      },
    ]);
    const play = f.nodes.get("clock")!.play!;
    assert.equal(play.keys.length, 12);
    assert.ok(play.keys.every((k) => k.round));
    assert.deepEqual(play.keys[7]!.freqs, [noteFrequency("G3")]);
    assert.equal(play.keys[7]!.label, "G3");
    assert.equal(play.voice.wave, "pluck");
    assert.equal(play.voice.gain, 0.2);
  });

  void test("a Staff plays each note, a chord as one", () => {
    const f = run([
      {
        id: "staff",
        use: "Staff",
        props: { notes: ["E4", ["C4", "E4", "G4"]] },
        click: { play: true },
      },
    ]);
    const keys = f.nodes.get("staff")!.play!.keys;
    assert.deepEqual(
      keys.map((k) => [k.part, k.label]),
      [
        ["n0", "E4"],
        ["n1", "C4+E4+G4"],
      ],
    );
    assert.equal(keys[1]!.freqs.length, 3);
  });

  void test("any node plays the notes it is given, together, and may change a param too", () => {
    const f = run(
      [
        {
          id: "chord",
          use: "Box",
          props: { label: "C major" },
          click: { play: { notes: ["C4", "E4", "G4"] } },
        },
        {
          id: "both",
          use: "Box",
          props: { label: "G" },
          click: { param: "key", set: 1, play: { notes: "G4" } },
        },
      ],
      { key: { value: 0, min: 0, max: 11 } },
    );
    assert.deepEqual(errors(f), []);
    const [whole] = f.nodes.get("chord")!.play!.keys;
    assert.equal(whole!.part, "");
    assert.equal(whole!.label, "C4+E4+G4");
    assert.equal(whole!.freqs.length, 3);
    assert.equal(f.nodes.get("chord")!.click, undefined);
    const both = f.nodes.get("both")!;
    assert.equal(both.click?.does, "set");
    assert.equal(both.play?.keys[0]!.label, "G4");
  });

  void test("says what is wrong, naming the node and the prop", () => {
    const fails = (click: NonNullable<SceneNode["click"]>, use = "Box") =>
      errors(
        run([{ id: "n", use, props: {}, click }], {
          k: { value: 0, min: 0, max: 1 },
        }),
      )[0] ?? "";
    assert.match(
      fails({ play: true }),
      /node "n": click: "play": true plays the key or note pressed, and a Box has none of its own; give the notes it plays/,
    );
    assert.match(
      fails({ param: "k", set: 1, play: true }, "Keyboard"),
      /a Keyboard played key by key sounds each key pressed, and changes no param/,
    );
    assert.match(
      fails({ play: { wave: "triangle" as "sine" } }, "Keyboard"),
      /click\.play: "wave" is "triangle"; give "sine"/,
    );
    assert.match(
      fails({ play: { notes: [["C4", "E4"]] as never } }),
      /sound together as one chord, so they are one flat list/,
    );
    assert.match(
      fails({ play: { notes: ["H4"] } }),
      /click\.play: "H4" is not a note/,
    );
    assert.match(fails({}), /say which param a click changes/);
    // A key no speaker plays well is named, as a play step's note is.
    assert.match(
      errors(
        run([
          {
            id: "kb",
            use: "Keyboard",
            props: { from: "C0", to: "E0" },
            click: { play: true },
          },
        ]),
      ).join(";"),
      /click\.play: kb\.C0: "C0" is 16\.35 Hz, outside what a speaker plays well/,
    );
  });
});

void suite("a Slider", () => {
  const slider = (props: Record<string, unknown>) =>
    run([{ id: "s", use: "Slider", props: { param: "k", ...props } }], {
      k: { value: 7, min: 0, max: 11, step: 1, label: "key" },
    });
  const text = (f: Frame, key: string) =>
    f.marks
      .filter((m) => m.key.startsWith(`${key}/`))
      .map((m) => m.glyph)
      .join("");

  void test("shows its value, the name of the stop it rests on, a text, or nothing", () => {
    const stops = [
      { value: 0, label: "C" },
      { value: 7, label: "D♭" },
    ];
    assert.equal(text(slider({ stops }), "s/value"), "7");
    assert.equal(text(slider({ stops, readout: "stop" }), "s/value"), "D♭");
    assert.equal(
      text(
        slider({ stops: [{ value: 3, label: "A" }], readout: "stop" }),
        "s/value",
      ),
      "7",
      "off a stop, the number",
    );
    assert.equal(
      text(slider({ readout: { text: "seven" } }), "s/value"),
      "seven",
    );
    const none = slider({ readout: "none" });
    assert.equal(
      none.marks.some((m) => m.key.startsWith("s/value")),
      false,
    );
    assert.match(
      warnings(slider({ readout: "stop", stops: [1, 2] })).join(";"),
      /none of its stops has a name/,
    );
  });

  void test("plays a chord where it lands, read at its value", () => {
    const f = slider({
      play: { notes: { $: "chord('I', circle(k) + '4')" }, wave: "pluck" },
    });
    assert.deepEqual(errors(f), []);
    const control = f.nodes.get("s")!.control;
    assert.equal(control?.kind, "slider");
    const play = control?.kind === "slider" ? control.play : undefined;
    // Seven steps round the circle is D♭.
    assert.equal(play?.label, "Db4+F4+Ab4");
    assert.deepEqual(
      play?.freqs,
      ["Db4", "F4", "Ab4"].map((n) => noteFrequency(n)),
    );
    assert.equal(play?.voice.wave, "pluck");
    assert.match(
      errors(slider({ play: { wave: "sine" } })).join(";"),
      /"play" on a Slider gives the "notes" it sounds where it lands/,
    );
  });
});

void suite("an Arc along a ring", () => {
  const clock: SceneNode = {
    id: "clock",
    use: "PitchClock",
    props: { fifths: 1, radius: 2 },
  };
  const arc = (props: Record<string, unknown>) =>
    run([clock, { id: "a", use: "Arc", props }]);
  /** The distance of a point from the clock's center. */
  const radiusOf = (f: Frame, x: number, y: number) => {
    const b = f.nodes.get("clock")!.box;
    return Math.hypot(x - (b.x0 + b.x1) / 2, y - (b.y0 + b.y1) / 2);
  };

  void test("brackets the classes it spans, outside the ring, clockwise", () => {
    const f = arc({ from: "clock.F", to: "clock.G", label: "I–IV–V" });
    assert.deepEqual(errors(f), []);
    const m = f.marks.find((x) => x.key === "a/arc")!;
    const pts = m.path[0]!.pts;
    // Every point of it lies on one circle outside the dots.
    const radii: number[] = [];
    for (let i = 0; i + 1 < pts.length; i += 6) {
      radii.push(radiusOf(f, pts[i]!, pts[i + 1]!));
    }
    assert.ok(radii.every((r) => Math.abs(r - radii[0]!) < 1e-6));
    assert.ok(radii[0]! > 2 + 0.3);
    // F, C and G sit at the top; clockwise from F to G passes over C,
    // so the arc's middle is above the clock's center.
    const top = Math.max(...pts.filter((_, i) => i % 2 === 1));
    const c = f.nodes.get("clock")!.anchors.C!;
    assert.ok(top > c[1]);
    assert.ok(f.marks.some((x) => x.key.startsWith("a/ends/start")));
    assert.ok(f.marks.some((x) => x.key.startsWith("a/label/")));
  });

  void test("the other way round, it spans the other nine", () => {
    const short = arc({ from: "clock.F", to: "clock.G" });
    const long = arc({
      from: "clock.F",
      to: "clock.G",
      way: "counterclockwise",
    });
    const span = (f: Frame) => {
      const b = f.marks.find((x) => x.key === "a/arc")!;
      const pts = b.path[0]!.pts;
      const xs = pts.filter((_, i) => i % 2 === 0);
      const ys = pts.filter((_, i) => i % 2 === 1);
      return (
        (Math.max(...xs) - Math.min(...xs)) *
        (Math.max(...ys) - Math.min(...ys))
      );
    };
    assert.ok(span(long) > span(short) * 2);
  });

  void test("an arrow ends in a head at its target; a sector tints without an edge", () => {
    const a = arc({ kind: "arrow", from: "clock.C", to: "clock.E" });
    assert.deepEqual(errors(a), []);
    assert.ok(a.marks.some((m) => m.key === "a/head"));
    const s = arc({ kind: "sector", from: "clock.F", to: "clock.G" });
    const band = s.marks.find((m) => m.key === "a/band")!;
    assert.equal(band.stroke, null);
    assert.ok(band.fill !== null);
  });

  void test("follows the ring as its classes move", () => {
    const at = (fifths: number) =>
      run([
        { ...clock, props: { fifths, radius: 2 } },
        {
          id: "a",
          use: "Arc",
          props: { kind: "arrow", from: "clock.C", to: "clock.G" },
        },
      ])
        .marks.find((m) => m.key === "a/head")!
        .path[0]!.pts.slice(0, 2);
    assert.notDeepEqual(at(0), at(1));
  });

  void test("says what is wrong", () => {
    assert.match(
      errors(arc({ from: "clock.F", to: "clock.F" })).join(";"),
      /"from" and "to" are the same place on the ring/,
    );
    assert.match(
      errors(arc({ from: "clock.F", to: "clock.H" })).join(";"),
      /prop "to": names "clock.H", but "clock" has no part, anchor or keyed element "H"/,
    );
    assert.match(
      errors(arc({ from: "clock.center", to: "clock.G" })).join(";"),
      /sits at the middle of "clock"/,
    );
  });
});
