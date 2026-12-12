import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import type { Beat, SceneNode } from "@vizmode/scene";
import {
  EMPTY_SCENE,
  FONT_FILES,
  STANDARD_COMPONENTS,
  createShaper,
  foldBeat,
} from "@vizmode/scene";
import { checkBeatShape } from "../src/beat-shape.ts";
import { validateStates } from "../src/validate.ts";

const fonts = new URL("../../scene/fonts/", import.meta.url);
const shaper = await createShaper({
  loadMathEngine: () => import("@vizmode/scene/math-engine"),
  fonts: Object.fromEntries(
    Object.entries(FONT_FILES).map(([face, file]) => [
      face,
      new Uint8Array(fs.readFileSync(new URL(file, fonts))),
    ]),
  ),
});

const code: SceneNode = {
  id: "code",
  use: "Code",
  props: { source: "let a = 1;\nlet b = 2;" },
};

async function check(script: Beat["script"]) {
  const folded = foldBeat({ ...EMPTY_SCENE, nodes: [code] }, { script });
  return validateStates(folded, STANDARD_COMPONENTS, shaper);
}

/** Checks a beat over an empty scene, with params of its own. */
async function checkBeat(beat: Beat) {
  const folded = foldBeat(EMPTY_SCENE, beat);
  return validateStates(folded, STANDARD_COMPONENTS, shaper);
}

void suite("validating parts", () => {
  void test("a note a Keyboard's pulse finds only in another octave is warned of", async () => {
    const { errors, warnings } = await checkBeat({
      script: [
        {
          add: { id: "kb", use: "Keyboard", props: { from: "C4", to: "B4" } },
        },
        { say: "Low, then high." },
        { play: { notes: ["C4", "C6"], pulse: "kb" }, at: ["Low", "high"] },
      ],
    });
    assert.deepEqual(errors, []);
    assert.deepEqual(
      warnings.filter((w) => w.includes("pulse")),
      [
        'step 3 (play C4, C6): pulse "kb": C6 is not on kb, so C4 swells for it; widen its range to take C6, or play within it',
      ],
    );
  });

  void test("a pulse on a part that exists passes", async () => {
    const { errors } = await check([
      { say: "Here is b." },
      { pulse: "code.b", at: "b" },
    ]);
    assert.deepEqual(errors, []);
  });

  void test("a pulse on a grid's row passes, though the grid draws nothing of its own there", async () => {
    const { errors } = await check([
      {
        add: [
          { id: "x", use: "Text", props: { text: "x" } },
          { id: "y", use: "Text", props: { text: "y" } },
          { id: "t", use: "Grid", props: { items: ["x", "y"], columns: 1 } },
        ],
      },
      { say: "This row." },
      { pulse: "t.row2", at: "row" },
    ]);
    assert.deepEqual(errors, []);
  });

  void test("a pulse on a part that does not exist is rejected, saying what there is", async () => {
    const { errors } = await check([
      { say: "Here is c." },
      { pulse: "code.c", at: "c" },
    ]);
    assert.equal(errors.length, 1);
    assert.match(
      errors[0]!,
      /^step 2 \(pulse "code.c"\): pulse: "code" has no part or keyed element "c"; it has parts l1, l2, a, b;/,
    );
  });

  void test("a pulse or a focus on an anchor passes, ringing the point; a shake or a flash is rejected", async () => {
    const ok = await check([
      { say: "This line ends here, and there." },
      { pulse: "code.l2right", at: "ends" },
      { focus: "code.l2right", at: "there" },
    ]);
    assert.deepEqual(ok.errors, []);
    for (const verb of ["shake", "flash"]) {
      const { errors } = await check([
        { say: "This line ends here." },
        verb === "shake"
          ? { shake: "code.l2right", at: "ends" }
          : { flash: "code.l2right", at: "ends" },
      ]);
      assert.equal(errors.length, 1, verb);
      assert.match(
        errors[0]!,
        new RegExp(
          `^step 2 \\(${verb} "code.l2right"\\): ${verb}: "code.l2right" is an anchor, a point with no drawing of its own: a focus or a pulse rings it, but this needs a part or a keyed element of "code"; it has parts l1, l2, a, b;`,
        ),
      );
    }
  });

  void test("a focus on a missing part is rejected after its step", async () => {
    const { errors } = await check([
      { say: "Look." },
      { focus: "code.l9", at: "start" },
    ]);
    assert.match(
      errors.join("\n"),
      /after step 2 \(focus "code.l9"\): focus: "code" has no part or keyed element "l9"/,
    );
  });
});

void suite("node shape", () => {
  void test("rotate is a number of degrees or an expression, on a node or a set", () => {
    const shape = (script: unknown[]) => {
      const r = checkBeatShape({ script });
      return "errors" in r ? r.errors : [];
    };
    assert.deepEqual(
      shape([
        { add: { id: "a", use: "Box", rotate: 30 } },
        { set: "a", rotate: -15 },
        { set: "a", rotate: { $: "s * 360" } },
      ]),
      [],
    );
    assert.deepEqual(shape([{ add: { id: "a", use: "Box", rotate: "30" } }]), [
      'script[0].add.rotate: degrees to tilt the node, counter-clockwise: a number, or an expression such as {"$": "s * 360"}',
    ]);
    assert.deepEqual(shape([{ set: "a", rotate: null }]), [
      'script[0].rotate: degrees to tilt the node, counter-clockwise: a number, or an expression such as {"$": "s * 360"}',
    ]);
  });
});

void suite("validating timing", () => {
  void test("a change whose span runs in a blink is warned of", async () => {
    const blink = await check([
      { say: "Watch the value climb all the way to the top." },
      { pulse: "code", at: "climb", over: "climb" },
    ]);
    assert.match(
      blink.warnings.join("\n"),
      /^step 2 \(pulse "code"\) in line l1 runs 0\.\d s over "climb", too quick to follow; give it "over": "line" to run to the line's end, or start it at an earlier word$/m,
    );
    const slow = await check([
      { say: "Watch the value climb all the way to the top." },
      { pulse: "code", at: "Watch", over: "line" },
    ]);
    assert.doesNotMatch(slow.warnings.join("\n"), /too quick/);
    // A snap is a jump on purpose, however short its span.
    const jump = await check([
      { say: "Watch the value climb all the way to the top." },
      { pulse: "code", at: "top", over: "line", ease: "snap" },
    ]);
    assert.deepEqual(jump.errors, []);
    assert.doesNotMatch(jump.warnings.join("\n"), /too quick/);
  });

  void test("a change on a line's last word runs on long enough, unwarned", async () => {
    // As reported (#152): every animate keyed to a line's last word
    // was warned of, its span to the line's end a few tenths long.
    const late = await checkBeat({
      params: { x: { value: 0 } },
      script: [
        { add: { id: "dot", use: "Dot", props: { at: [{ $: "x" }, 0] } } },
        { say: "Watch the value climb all the way to the top." },
        { animate: "x", to: 1, at: "top" },
        { pulse: "dot", at: "top", over: "line" },
        { animate: "x", to: 0, at: "end" },
        { say: "And back down." },
      ],
    });
    assert.deepEqual(late.errors, []);
    assert.doesNotMatch(late.warnings.join("\n"), /too quick/);
  });
});

void suite("validating the order steps play in", () => {
  void test("a layout timed before the items it arranges is an error, as played", async () => {
    const { errors } = await check([
      { say: "Three notes, one after another: do re mi." },
      { add: { id: "p1", use: "Box", props: { label: "do" } }, at: "do" },
      { add: { id: "p2", use: "Box", props: { label: "re" } }, at: "re" },
      {
        add: { id: "row", use: "Row", props: { items: ["p1", "p2"] } },
        at: "start",
      },
    ]);
    assert.match(
      errors.join("\n"),
      /as played, after step 4 \(add "row"\): node "row": prop "items": arranges "p1", but there is no such node; it starts as l1 begins, so it plays before step 2 \(add "p1"\) at "do" \(word 6 of l1\) and step 3 \(add "p2"\) at "re" \(word 7 of l1\), written ahead of it/,
    );
    // Written in the order they play, it is fine.
    const inOrder = await check([
      { say: "Three notes, one after another: do re mi." },
      { add: { id: "p1", use: "Box", props: { label: "do" } }, at: "do" },
      { add: { id: "p2", use: "Box", props: { label: "re" } }, at: "re" },
      {
        add: { id: "row", use: "Row", props: { items: ["p1", "p2"] } },
        at: "mi",
      },
    ]);
    assert.deepEqual(inOrder.errors, []);
  });

  void test("a word said earlier as well as later names the occurrence that would follow", async () => {
    const said = (at: string, also: Beat["script"] = []) =>
      check([
        {
          say: "Effort sets the depth. A connector joins them, and effort flows along it.",
        },
        { add: { id: "a", use: "Box", props: { label: "a" } } },
        {
          add: {
            id: "b",
            use: "Box",
            props: { label: "b" },
            place: { beside: "a", gap: 2 },
          },
        },
        {
          add: { id: "c", use: "Connector", props: { from: "a", to: "b" } },
          at: "connector",
        },
        ...also,
        { flow: "c", at },
      ]);
    const { errors } = await said("effort");
    assert.match(
      errors.join("\n"),
      /it starts at "effort" \(word 1 of l1\), so it plays before step 4 \(add "c"\) at "connector" \(word 6 of l1\), written ahead of it\. "effort" is the first "effort" in line l1, before it; write "effort#2" for the one after\. Time it later, or move what it needs earlier/,
    );
    // Written so, it plays in order.
    assert.deepEqual((await said("effort#2")).errors, []);
    // In a later line, the occurrence is named by its line.
    const { errors: later } = await check([
      { say: "Effort sets the depth." },
      { add: { id: "a", use: "Box", props: { label: "a" } } },
      {
        add: {
          id: "b",
          use: "Box",
          props: { label: "b" },
          place: { beside: "a", gap: 2 },
        },
      },
      {
        add: { id: "c", use: "Connector", props: { from: "a", to: "b" } },
        at: "depth",
      },
      { flow: "c", at: "effort" },
      { say: "Then effort flows along the connector." },
    ]);
    assert.match(later.join("\n"), /write "l2:effort" for the one after/);
  });
});

void suite("validating narration", () => {
  void test("a line too long to follow says where to split it", async () => {
    const say =
      "The request arrives at the harness with the whole conversation attached, every earlier turn and every tool result in order. " +
      "The harness trims what no longer fits, keeps the newest turns whole, and hands the rest to the model, which reads it all before it writes a single word of the reply.";
    assert.ok(say.length > 280);
    const { warnings } = await checkBeat({ script: [{ say }] });
    assert.deepEqual(
      warnings.filter((w) => w.includes("characters")),
      [
        `line l1 is ${say.length} characters; split it into shorter lines so each change can follow its sentence: end one after "every tool result in order."`,
      ],
    );
  });

  void test("a line of any length is told where to split it in time linear in its length", async () => {
    // The advice once scanned the whole line for every piece, and quoted
    // from the whole line before each break: a line of 2,000,000
    // characters held a hosted check for 104 seconds of CPU.
    const say = "word ".repeat(100_000).trim();
    // The CPU time of this thread, which other processes on a busy
    // machine don't stretch as they do the time on the clock (#210).
    const started = process.threadCpuUsage();
    const { warnings } = await checkBeat({ script: [{ say }] });
    const used = process.threadCpuUsage(started);
    const took = (used.user + used.system) / 1000;
    const advice = warnings.find((w) => w.includes("characters")) ?? "";
    assert.match(advice, /^line l1 is 499999 characters; split it/);
    assert.match(advice, /end one after "word word word word word"/);
    // Twelve breaks named, not the 2,499 there are.
    assert.equal(advice.split("and one after").length, 12);
    assert.match(
      advice,
      /, and 2488 more pieces of about 200 characters after that$/,
    );
    assert.ok(took < 3000, `checked in ${Math.round(took)} ms`);
  });

  void test("a line with no sentence to end on is split at a comma or a space", async () => {
    const say = Array.from({ length: 60 }, (_, i) => `w${i}`).join(" ");
    const long = `${say} ${say}`;
    const { warnings } = await checkBeat({ script: [{ say: long }] });
    const line = warnings.find((w) => w.includes("characters")) ?? "";
    // 459 characters make three pieces.
    assert.match(line, /: end one after "[^"]+", and one after "[^"]+"$/);
  });
});

void suite("validating the moments a beat plays through", () => {
  const wall = {
    id: "wall",
    use: "Text",
    props: { text: "the wall", size: 0.5 },
  };

  void test("a state the viewer rests on before the end is linted, from the word it starts", async () => {
    const note = {
      id: "note",
      use: "Text",
      props: { text: "a note", size: 0.5 },
    };
    const { errors, warnings } = await checkBeat({
      script: [
        { add: wall },
        {
          say: "Here a note lands on the wall, and it stays there for a while as the narration carries on, before it goes away.",
        },
        { add: note, at: "lands" },
        { remove: "note", at: "goes" },
      ],
    });
    assert.deepEqual(errors, []);
    assert.match(
      warnings.join("\n"),
      /^from "lands" until "goes" \(after step 3\): node "wall": its text "the wall" overlaps the text "a note" of "note"; place one beside the other$/m,
    );
    // Taken away as soon as it lands, it is passed through, not seen.
    const brief = await checkBeat({
      script: [
        { add: wall },
        { say: "Here a note lands on the wall and goes at once." },
        { add: note, at: "lands", style: "none" },
        { remove: "note", at: "goes" },
      ],
    });
    assert.doesNotMatch(brief.warnings.join("\n"), /overlaps/);
  });

  void test("a scene's opening is linted as it rests: a carried node under the new title until a later word moves it", async () => {
    // From a session's feedback (2026-12-08): "fn" at the top of one
    // scene, carried into the next, which has a title, and moved down
    // only at a later word. The end, after the move, is clear.
    const fn = {
      id: "fn",
      use: "Text",
      props: {
        text: "evaluateScene(scene, library, shaper) → Frame",
        font: "mono",
        size: 0.32,
      },
      place: { at: "top", margin: 0.45 },
    } as const;
    const before = foldBeat(EMPTY_SCENE, {
      script: [{ say: "One function." }, { add: fn }],
    }).end;
    const opening = (script: Beat["script"]) =>
      validateStates(
        foldBeat(before, {
          scene: {
            name: "places",
            title: "One function, three places",
            carry: ["fn"],
          },
          script,
        }),
        STANDARD_COMPONENTS,
        shaper,
      );
    const move = {
      set: "fn",
      place: { at: "top", margin: 1.2 },
      ease: "snap",
    } as const;
    const line = {
      say: "Because the evaluator is pure and needs no screen, the same code runs in three places.",
    };
    const late = await opening([line, { ...move, at: "same" }]);
    assert.deepEqual(late.errors, []);
    assert.match(
      late.warnings.join("\n"),
      /^as the scene opens, until "same" \(step 2\): node "fn": its text "evaluateScene\(scene, library, shaper\) →…" overlaps the text "One function, three places" of "title"; place one beside the other; it stands as carried in until then, and a step before the first line places a carried node as the scene opens$/m,
    );
    // Placed as the scene opens, it is never under the title.
    const first = await opening([move, line]);
    assert.deepEqual(first.errors, []);
    assert.doesNotMatch(
      first.warnings.join("\n"),
      /as the scene opens|overlaps/,
    );
    // A beat that carries on in its scene starts from the last one's
    // end, which that beat's check has told of.
    const kept = await validateStates(
      foldBeat(before, {
        script: [
          line,
          {
            add: { id: "t", use: "Text", props: { text: "later" } },
            at: "same",
          },
        ],
      }),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.doesNotMatch(kept.warnings.join("\n"), /as the scene opens/);
  });

  // pow(-1, k) is 1 at k = 0 and k = 2, but no number at k = 0.5: the
  // dot is fine where the animate starts and lands, and gone on the way.
  const broken: Beat = {
    params: { k: { value: 0 } },
    script: [
      {
        add: {
          id: "dot",
          use: "Dot",
          props: { at: { $: "[pow(-1, k), 0]" } },
        },
      },
      { say: "The power climbs from nothing to two." },
      { animate: "k", to: 2, at: "climbs", over: "line" },
    ],
  };

  void test("an error only partway through an animation rejects the beat", async () => {
    const { errors } = await checkBeat(broken);
    assert.match(
      errors.join("\n"),
      /^while k animates to 2 \(step 3\), at k = 0\.5: node "dot"/m,
    );
  });

  void test("rechecking an old beat, an error partway through warns instead", async () => {
    const folded = foldBeat(EMPTY_SCENE, broken);
    const { errors, warnings } = await validateStates(
      folded,
      STANDARD_COMPONENTS,
      shaper,
      { inMotion: "warning" },
    );
    assert.deepEqual(errors, []);
    assert.match(
      warnings.join("\n"),
      /while k animates to 2 \(step 3\), at k = 0\.5: node "dot"/,
    );
  });

  void test("a warning on the way names the value it happens at", async () => {
    const { warnings } = await checkBeat({
      params: { x: { value: -4 } },
      script: [
        { add: wall },
        {
          add: {
            id: "ball",
            use: "Dot",
            props: { at: { $: "[x, 0]" }, label: "ball" },
          },
        },
        { say: "The ball rolls along the floor, all the way across." },
        { animate: "x", to: 4, at: "rolls", over: "line" },
      ],
    });
    assert.match(
      warnings.join("\n"),
      /while x animates to 4 \(step 4\), at x = 0: node "(ball|wall)": its text "[a-z ]+" overlaps the text "[a-z ]+" of "(ball|wall)"/,
    );
  });

  void test("a drawing that passes behind another on the way is motion, not a drawing hidden", async () => {
    const { warnings } = await checkBeat({
      params: { x: { value: -4 } },
      script: [
        {
          add: {
            id: "moon",
            use: "Dot",
            props: { at: { $: "[x, 0]" }, r: 0.3 },
          },
        },
        {
          add: {
            id: "planet",
            use: "Box",
            props: { width: 2, height: 2 },
          },
        },
        { say: "The moon passes behind the planet and out the other side." },
        { animate: "x", to: 4, at: "passes", over: "line" },
      ],
    });
    assert.doesNotMatch(warnings.join("\n"), /hidden under/);
  });

  void test("a node that runs off the frame on its way to a new place is warned of", async () => {
    const box: SceneNode = {
      id: "token",
      use: "Box",
      props: { label: "A9", width: 1, height: 1 },
      place: { center: [-6, 1] },
    };
    const travel = (via?: "arc") =>
      checkBeat({
        script: [
          { add: box },
          { say: "The byte hops across to the other side of the chip." },
          {
            set: "token",
            place: { center: [6, 1] },
            at: "hops",
            over: "line",
            ...(via === undefined ? {} : { via }),
          },
        ],
      });
    const arc = await travel("arc");
    assert.match(
      arc.warnings.join("\n"),
      /node "token": it runs [\d.]+ past the top edge of the camera's view 50% of the way through its travel in step 3 \(set "token"\), at "[a-z]+"; keep its way in view: give it another "via", or a place that keeps the path in the frame/,
    );
    // Straight across, it stays in view.
    assert.doesNotMatch((await travel()).warnings.join("\n"), /travel/);
  });

  void test("a node set to a new place that passes over another's words on its way is warned of, straight or on an arc", async () => {
    const travel = (
      from: [number, number],
      to: [number, number],
      via?: "arc",
    ) =>
      checkBeat({
        script: [
          {
            add: {
              id: "token",
              use: "Box",
              props: { label: "A9", width: 1, height: 1 },
              place: { center: from },
            },
          },
          {
            add: {
              id: "note",
              use: "Text",
              props: { text: "the register file" },
              place: { center: [0, 0.2] },
            },
          },
          { say: "The byte hops across to the other side of the chip." },
          {
            set: "token",
            place: { center: to },
            at: "hops",
            over: "line",
            ...(via === undefined ? {} : { via }),
          },
        ],
      });
    // Straight through the words, its own lie on them on its way.
    const straight = await travel([-6, 0.2], [6, 0.2]);
    assert.match(
      straight.warnings.join("\n"),
      /^node "token": on its way in step 4 \(set "token"\) it crosses "note" where there are words, its own or theirs \(at "[a-z]+"(, "[a-z]+")*\), so they are hidden for much of its way; give it a "via" that goes around, or set the "z"s so the words stay on top; if it is meant to, "overlap": "note" on the step that places it says so$/m,
    );
    // Below them, it passes clear; an arc over them lifts it into them.
    const below = await travel([-2, -1.2], [2, -1.2]);
    assert.doesNotMatch(below.warnings.join("\n"), /on its way/);
    const arc = await travel([-2, -1.2], [2, -1.2], "arc");
    assert.match(
      arc.warnings.join("\n"),
      /^node "token": on its way in step 4 .* crosses "note" where there are words/m,
    );
  });

  void test("a quick hop over a short word is motion, not a fault", async () => {
    const { warnings } = await checkBeat({
      script: [
        {
          add: {
            id: "token",
            use: "Box",
            props: { label: "A9", width: 0.6, height: 0.6 },
            place: { center: [-6, 0] },
          },
        },
        {
          add: {
            id: "cell",
            use: "Text",
            props: { text: "$0" },
            place: { center: [0, 0] },
          },
        },
        { say: "The byte hops across to the other side of the chip." },
        { set: "token", place: { center: [6, 0] }, at: "hops" },
      ],
    });
    assert.doesNotMatch(warnings.join("\n"), /on its way/);
  });

  void test("words carried between boxes are not judged against the box they leave on the way", async () => {
    const { warnings } = await checkBeat({
      params: { t: { value: 0 } },
      script: [
        {
          add: {
            id: "a",
            use: "Box",
            props: { width: 2, height: 1 },
            place: { center: [-1.2, 0] },
          },
        },
        {
          add: {
            id: "b",
            use: "Box",
            props: { width: 2, height: 1 },
            place: { center: [1.2, 0] },
          },
        },
        {
          add: {
            id: "word",
            use: "Text",
            props: { text: "packet" },
            place: { center: { $: "[-1.2 + 2.4 * t, 0]" } },
            z: 1,
          },
        },
        { say: "The packet moves from one box to the other." },
        { animate: "t", to: 1, at: "moves", over: "line" },
      ],
    });
    assert.doesNotMatch(warnings.join("\n"), /past the edge|across the edge/);
  });
});

void suite("what motion shows on its way", () => {
  /** A word that k carries across another word. */
  const carried = (ease?: "snap") =>
    checkBeat({
      params: { k: { value: 0 } },
      script: [
        {
          add: {
            id: "still",
            use: "Text",
            props: { text: "standing here" },
            place: { center: [0, 0] },
          },
        },
        {
          add: {
            id: "moving",
            use: "Text",
            props: { text: "passing through" },
            place: { center: { $: "[-5 + 10 * k, 0]" } },
          },
        },
        { say: "One word jumps across the other." },
        {
          animate: "k",
          to: 1,
          at: "jumps",
          over: "line",
          ...(ease === undefined ? {} : { ease }),
        },
      ],
    });

  void test("a snap has no values between its ends to sample", async () => {
    assert.match(
      (await carried()).warnings.join("\n"),
      /^while k animates to 1 \(step 4\), at k = [\d.]+: .*overlaps/m,
    );
    assert.doesNotMatch((await carried("snap")).warnings.join("\n"), /at k = /);
  });

  void test("words that hold still are held to a box that fades or shrinks around them", async () => {
    const { warnings } = await checkBeat({
      params: { f: { value: 0 } },
      script: [
        {
          add: {
            id: "box",
            use: "Box",
            props: { width: 1.5, height: 0.8 },
            opacity: { $: "1 - f" },
          },
        },
        {
          add: {
            id: "word",
            use: "Text",
            props: { text: "far too long for it" },
            z: 1,
          },
        },
        { say: "The box fades away, and the words stay." },
        { animate: "f", to: 1, at: "fades", over: "line" },
      ],
    });
    assert.match(
      warnings.join("\n"),
      /^while f animates to 1 \(step 4\), at f = [\d.]+: node "word": its text "far too long for it" lies across the edge of "box/m,
    );
  });

  void test("items of a layout reordered slide past each other, and are told of", async () => {
    const word = (id: string, text: string) => ({
      add: { id, use: "Text", props: { text, size: 0.5 } },
    });
    const { warnings } = await checkBeat({
      script: [
        word("a", "the first word"),
        word("b", "the second word"),
        {
          add: {
            id: "row",
            use: "Row",
            props: { items: ["a", "b"], gap: 0.3 },
          },
        },
        { say: "Then they trade places." },
        { set: "row", props: { items: ["b", "a"] }, at: "trade", over: "line" },
      ],
    });
    assert.match(
      warnings.join("\n"),
      /^node "(a|b)": on its way in step 5 \(set "row"\) it crosses "(a|b)" where there are words/m,
    );
  });

  void test("a flow's tag that rides over words on its route is told of", async () => {
    const { warnings } = await checkBeat({
      script: [
        {
          add: {
            id: "a",
            use: "Box",
            props: { label: "client" },
            place: { center: [-4, 0] },
          },
        },
        {
          add: {
            id: "b",
            use: "Box",
            props: { label: "server" },
            place: { center: [4, 0] },
          },
        },
        {
          add: {
            id: "c",
            use: "Connector",
            props: { from: "a", to: "b", label: "request" },
          },
        },
        { say: "A request goes out to the server." },
        { flow: "c", label: "GET /users", at: "goes" },
      ],
    });
    assert.match(
      warnings.join("\n"),
      /step 5 \(flow "c"\): its tag "GET \/users" passes over the text "request" of "c" \([\d%, ]+ of the way\); send it by other waypoints, or move the words off its route/,
    );
  });
});

void suite("anchors on a word said more than once", () => {
  void test("are noted where they bound and how to name the others, and never warned of", async () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "The cell divides, and then the cell splits again." },
        {
          add: { id: "a", use: "Dot", props: {} },
          at: "cell",
        },
        { add: { id: "b", use: "Dot", props: { at: [1, 0] } }, at: "cell#2" },
        { add: { id: "c", use: "Dot", props: { at: [2, 0] } }, at: "cell#1" },
        { add: { id: "d", use: "Dot", props: { at: [3, 0] } }, at: "splits" },
        { add: { id: "e", use: "Dot", props: { at: [4, 0] } }, at: "cell" },
      ],
    });
    assert.deepEqual(
      (folded.notes ?? []).map((w) => w.message),
      [
        // Steps on the same word are one note.
        'step 2 (add "a") and step 6 (add "e"): "at": "cell" bound to its first of 2 in line l1, "…The cell divides, and…"; "cell#2" for "…then the cell splits again…" name the others',
      ],
    );
    assert.deepEqual(folded.warnings, []);
    const { warnings } = await validateStates(
      folded,
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.doesNotMatch(warnings.join("\n"), /"cell"/);
  });
});

void suite("validating motion", () => {
  /** A dot that cannot be drawn once x reaches 1. */
  const pole: SceneNode = {
    id: "dot",
    use: "Dot",
    props: { at: { $: "[1 / (1 - x), 0]" } },
  };
  async function motion(script: Beat["script"]) {
    const folded = foldBeat(
      { ...EMPTY_SCENE, nodes: [pole], params: { x: { value: 0 } } },
      { script },
    );
    return validateStates(folded, STANDARD_COMPONENTS, shaper);
  }

  void test("the value a swing turns at is checked, though it ends where it began", async () => {
    const { errors } = await motion([
      { say: "It flicks out and back." },
      { animate: "x", to: 1, back: true, at: "flicks" },
    ]);
    assert.match(
      errors.join("\n"),
      /^while x animates to 1 and back \(step 2\): node "dot"/,
    );
    const short = await motion([
      { say: "It flicks out and back." },
      { animate: "x", to: 0.5, times: 2, at: "flicks" },
    ]);
    assert.deepEqual(short.errors, []);
  });

  void test("each value an animate passes through on its way is checked", async () => {
    const { errors } = await motion([
      { say: "Out to the edge, and home." },
      { animate: "x", to: [1, 0], at: ["edge", "home"] },
    ]);
    assert.match(
      errors.join("\n"),
      /^while x animates through 1, 0 \(step 2\): node "dot"/,
    );
  });

  void test("a removed part must be a keyed element of the drawing", async () => {
    const { errors } = await check([
      { say: "Take b away." },
      { remove: "code.b", at: "b" },
    ]);
    assert.match(
      errors.join("\n"),
      /^step 2 \(remove "code.b"\): remove: "code.b" is a part, a box laid over the drawing rather than a piece of it; a remove takes away a keyed element of the drawing; it has parts/,
    );
  });

  void test("a shake or a flash of a missing part is rejected", async () => {
    const { errors } = await check([
      { say: "Shake c, flash it." },
      { shake: "code.c", at: "shake" },
      { flash: "code.c", at: "flash" },
    ]);
    assert.deepEqual(
      errors.map((e) => e.split(";")[0]),
      [
        'step 2 (shake "code.c"): shake: "code" has no part or keyed element "c"',
        'step 3 (flash "code.c"): flash: "code" has no part or keyed element "c"',
      ],
    );
  });

  void test("a carried value no font can write is warned of", async () => {
    const { errors, warnings } = await check([
      { say: "It carries a face." },
      { flow: ["code"], label: "A\u{1F600}", at: "carries" },
    ]);
    assert.deepEqual(errors, []);
    assert.match(
      warnings.join("\n"),
      /step 2 \(flow "code"\): label: text "A.*" has a character no bundled font draws/,
    );
  });

  void test("values on words too close, and swings too many for their span, are warned of", async () => {
    const close = await motion([
      { say: "Go a b now, and so on." },
      { animate: "x", to: [0.2, 0.1], at: ["a", "b"] },
    ]);
    assert.match(
      close.warnings.join("\n"),
      /^step 2 \(animate "x"\) goes on to 0\.1 only 0\.\d s after reaching 0\.2, too quick to follow; name a later word for it$/m,
    );
    const flicker = await motion([
      { say: "Go a b now, and so on." },
      { animate: "x", to: 0.5, times: 10, at: "go", over: "go" },
    ]);
    assert.match(
      flicker.warnings.join("\n"),
      /^step 2 \(animate "x"\) goes there and back 10 times in 0\.\d s, too fast to see each one/m,
    );
    // At their own pace, swings are seen.
    const paced = await motion([
      { say: "Go a b now, and so on." },
      { animate: "x", to: 0.5, times: 3, at: "go" },
    ]);
    assert.doesNotMatch(paced.warnings.join("\n"), /too fast|too quick/);
  });

  void test("a flow or a flash in a color there is not is refused", () => {
    const folded = foldBeat(
      { ...EMPTY_SCENE, nodes: [code] },
      { script: [{ say: "A flash." }, { flash: true, color: "blu" }] },
    );
    assert.match(
      folded.issues.map((i) => i.message).join("\n"),
      /step 2 \(flash\): "color": "blu" is not a color/,
    );
  });

  void test("a zoom into a part the drawing lacks is refused, naming what it has", async () => {
    const left = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Gaul." },
        {
          add: {
            id: "map",
            use: "Dots",
            props: { dots: [{ at: [1, 1], label: "Alesia" }] },
          },
        },
      ],
    }).end;
    const dive = (zoom: string) =>
      validateStates(
        foldBeat(left, {
          scene: { name: "siege", transition: { zoom } },
          script: [{ say: "The siege." }],
        }),
        STANDARD_COMPONENTS,
        shaper,
      );
    const bad = await dive("map.Alesai");
    assert.match(
      bad.errors.join("\n"),
      /^scene\.transition: "zoom" names "map\.Alesai", but "map" has no part, anchor or element "Alesai"; it has .*Alesia/m,
    );
    assert.deepEqual((await dive("map.Alesia")).errors, []);
  });
});

void suite("labels on a drawing a clock moves", () => {
  /** A dot a clock swings up and down, labeled by `labeler`. */
  const swung = (labeler: SceneNode): Beat => ({
    params: { t: { value: 0, clock: true } },
    script: [
      {
        add: [
          {
            id: "bob",
            use: "Dot",
            props: { at: [0, { $: "0.6 * sin(5 * t)" }] },
          },
          labeler,
        ],
      },
      { say: "It swings." },
    ],
  });
  const shaking = (warnings: readonly string[]) =>
    warnings.filter((w) => w.includes("shake"));

  void test("a note level with a part the clock carries is warned of, naming it", async () => {
    const { errors, warnings } = await checkBeat(
      swung({
        id: "notes",
        use: "Notes",
        props: { notes: [{ to: "bob", text: "the bob" }] },
      }),
    );
    assert.deepEqual(errors, []);
    const said = shaking(warnings);
    assert.equal(said.length, 1, warnings.join("\n"));
    assert.match(
      said[0]!,
      /^node "notes": its note "bob" moves by up to [\d.]+ as the clock runs, with every other param held, so its words shake; a note stays level with its part, so point it at a part the clock does not move/,
    );
  });

  void test("a Callouts label holds still, its leader following the part", async () => {
    const { errors, warnings } = await checkBeat(
      swung({
        id: "labels",
        use: "Callouts",
        props: { labels: [{ to: "bob", text: "the bob" }] },
      }),
    );
    assert.deepEqual(errors, []);
    assert.deepEqual(shaking(warnings), []);
  });
});
