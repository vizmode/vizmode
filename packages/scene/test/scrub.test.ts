import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Beat, Folded } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { Scene } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { Timeline } from "../src/timeline.ts";

const library = STANDARD_COMPONENTS;

/** Hours since something happened, which the story runs on. */
const FIRST: Beat = {
  params: {
    hours: { value: 0, min: 0, max: 24, label: "hours", scrub: true },
  },
  script: [
    { say: "At first nothing happens, and then the hours begin to pass." },
    {
      add: {
        id: "dial",
        use: "Slider",
        props: { param: "hours" },
        place: { center: [0, -2] },
      },
      at: "nothing",
    },
    { animate: "hours", to: 4, at: "then", over: "line", ease: "linear" },
  ],
};

const SECOND: Beat = {
  scene: { name: "later", carry: ["dial"] },
  script: [
    { say: "Later still, the hours run on past ten." },
    { animate: "hours", to: [6, 10], over: "line" },
    { say: "And then the dial goes." },
    { remove: "dial", at: "goes" },
  ],
};

function fold(...beats: Beat[]): Folded[] {
  let scene: Scene = EMPTY_SCENE;
  return beats.map((beat) => {
    const folded = foldBeat(scene, beat, library);
    scene = folded.end;
    return folded;
  });
}

/** The issues of the last of `beats`, folded after the rest. */
function issues(...beats: Beat[]): string[] {
  return fold(...beats)
    .at(-1)!
    .issues.map((i) => i.message);
}

void suite("a param that scrubs the story", () => {
  void test("folds while it only rises", () => {
    assert.deepEqual(
      fold(FIRST, SECOND).flatMap((f) => f.issues),
      [],
    );
  });

  void test("never comes down, by an animate, a swing or a redeclaration", () => {
    const down = (step: Beat["script"][number]): Beat => ({
      script: [{ say: "Back again." }, step],
    });
    assert.deepEqual(issues(FIRST, down({ animate: "hours", to: 3 })), [
      `step 2 (animate "hours"): param "hours" scrubs the story, so it only ever rises: it stands at 4 here, and "to" takes it down to 3. Keep it at 4 or more, or give the fall a param of its own`,
    ]);
    assert.match(
      issues(FIRST, down({ animate: "hours", to: [8, 5] }))[0]!,
      /stands at 8 here, and "to" takes it down to 5/,
    );
    assert.match(
      issues(FIRST, down({ animate: "hours", to: 6, times: 2 }))[0]!,
      /scrubs the story, so it only ever rises and cannot go there and back/,
    );
    assert.deepEqual(
      issues(FIRST, {
        params: { hours: { value: 1, min: 0, max: 24, scrub: true } },
        script: [{ say: "Declared lower." }],
      }),
      [
        `params.hours: param "hours" scrubs the story, so it only ever rises: it stands at 4 here, and this declares it at 1. Keep it at 4 or more, or give the fall a param of its own; leaving it out keeps it as it stands`,
      ],
    );
    // An ordinary param goes where it likes.
    assert.deepEqual(
      issues(
        { ...FIRST, params: { hours: { value: 0, min: 0, max: 24 } } },
        down({ animate: "hours", to: 3 }),
      ),
      [],
    );
  });

  void test("says where it stands at any moment, and when its control is on screen", () => {
    const tl = new Timeline();
    tl.push({ id: "b1", beat: FIRST, library });
    tl.push({ id: "b2", beat: SECOND, library });
    assert.ok(tl.scrubs(0, "hours") && tl.scrubs(1, "hours"));
    assert.equal(tl.scrubs(0, "other"), false);

    const first = tl.schedule(0);
    const line = first.lines[0]!;
    assert.equal(tl.valueAt(0, "hours", 0), 0);
    assert.equal(tl.valueAt(0, "hours", first.duration), 4);
    // Linear from "then" to the line's end.
    const then = tl.moment(0, "then");
    const mid = (then + line.end) / 2;
    assert.ok(Math.abs(tl.valueAt(0, "hours", mid)! - 2) < 1e-9);
    assert.equal(tl.valueAt(0, "nothing", 0), undefined);
    // Through 6 to 10, and held there.
    const second = tl.schedule(1);
    assert.equal(tl.valueAt(1, "hours", 0), 4);
    assert.equal(tl.valueAt(1, "hours", second.duration), 10);

    // Added at "nothing", there to the first turn's end; carried, there
    // from the second's start until the step that takes it away begins.
    const added = first.changes.find((c) => c.cue.nodes.includes("dial"))!;
    assert.deepEqual(tl.shown(0, "dial"), {
      from: added.end,
      to: first.duration,
    });
    assert.deepEqual(tl.shown(1, "dial"), {
      from: 0,
      to: tl.moment(1, "goes"),
    });
    assert.equal(tl.shown(1, "nowhere"), null);
  });
});
