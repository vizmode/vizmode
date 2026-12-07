import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { luminance } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame, Mark } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

/** A Slider on "v", from -1 to 1 unless given, at `value`. */
function slider(
  props: Record<string, unknown>,
  value: number,
  range: [number, number] = [-1, 1],
): Frame {
  const node: SceneNode = {
    id: "s",
    use: "Slider",
    props: { param: "v", width: 6, ...props },
  };
  const s: Scene = {
    name: "t",
    nodes: [node],
    params: {
      v: { value, min: range[0], max: range[1], label: "how much" },
    },
    camera: {},
  };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function part(f: Frame, key: string): Mark[] {
  return f.marks.filter((m) => m.key.split("/")[1] === key);
}

function boxOf(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "no marks");
  return marks.map(markBox).reduce((a, b) => ({
    x0: Math.min(a.x0, b.x0),
    y0: Math.min(a.y0, b.y0),
    x1: Math.max(a.x1, b.x1),
    y1: Math.max(a.y1, b.y1),
  }));
}

function issues(f: Frame, severity: "error" | "warning"): string[] {
  return f.issues.filter((i) => i.severity === severity).map(formatIssue);
}

/** How bright a text's paint is. */
function brightness(marks: readonly Mark[]): number {
  const m = marks.find((x) => x.fill !== null)!;
  return luminance(m.fill!);
}

void suite("a Slider between two poles (vizmode#150)", () => {
  const poles = ["disagree", "agree"];

  void test("names its ends under them, ticks its middle, and colors from there to the thumb", () => {
    const f = slider({ poles }, 0.5);
    assert.deepEqual(issues(f, "error"), []);
    const info = f.nodes.get("s")!;
    const start = info.anchors.start!;
    const end = info.anchors.end!;
    const mid = info.anchors.mid!;
    assert.ok(Math.abs(mid[0] - (start[0] + end[0]) / 2) < 1e-9);
    // The low name starts at the left end, the high one ends at the right.
    const low = boxOf(part(f, "low"));
    const high = boxOf(part(f, "high"));
    assert.ok(Math.abs(low.x0 - start[0]) < 0.1, `low at ${low.x0}`);
    assert.ok(Math.abs(high.x1 - end[0]) < 0.1, `high at ${high.x1}`);
    assert.ok(low.y1 < start[1] && high.y1 < start[1], "both under the track");
    // The tick stands across the track at the middle.
    const tick = boxOf(part(f, "mid"));
    assert.ok(tick.y0 < mid[1] && tick.y1 > mid[1]);
    assert.ok(Math.abs((tick.x0 + tick.x1) / 2 - mid[0]) < 1e-6);
    // The colored stretch runs from the middle to the thumb, three
    // quarters along at 0.5 of -1..1.
    const range = boxOf(part(f, "range"));
    const thumb = info.anchors.thumb!;
    assert.ok(Math.abs(thumb[0] - (start[0] + 4.5)) < 1e-9);
    assert.ok(Math.abs(range.x0 - mid[0]) < 0.06, `range from ${range.x0}`);
    assert.ok(Math.abs(range.x1 - thumb[0]) < 0.06, `range to ${range.x1}`);
    // Leaning left, it runs the other way.
    const left = slider({ poles }, -0.75);
    const leftRange = boxOf(part(left, "range"));
    const leftThumb = left.nodes.get("s")!.anchors.thumb!;
    assert.ok(Math.abs(leftRange.x1 - mid[0]) < 0.06);
    assert.ok(Math.abs(leftRange.x0 - leftThumb[0]) < 0.06);
  });

  void test("lights the pole the thumb leans toward, and neither at the middle", () => {
    const toward = slider({ poles }, 0.8);
    assert.ok(
      brightness(part(toward, "high")) > brightness(part(toward, "low")),
    );
    const away = slider({ poles }, -0.8);
    assert.ok(brightness(part(away, "low")) > brightness(part(away, "high")));
    const even = slider({ poles }, 0);
    assert.equal(brightness(part(even, "low")), brightness(part(even, "high")));
  });

  void test("shows no number unless asked, and keeps the user's input a slider control", () => {
    const f = slider({ poles }, 0.25);
    assert.equal(part(f, "value").length, 0);
    assert.ok(
      part(slider({ poles, readout: "number" }, 0.25), "value").length > 0,
    );
    const control = f.nodes.get("s")!.control;
    assert.deepEqual(control, {
      kind: "slider",
      param: "v",
      value: 0.25,
      min: -1,
      max: 1,
      step: 0.02,
      label: "how much",
      poles: ["disagree", "agree"],
    });
  });

  void test("a rating of points snaps to its stops, the middle tick on the middle one", () => {
    const f = slider(
      {
        poles: ["strongly disagree", "strongly agree"],
        stops: [1, 2, 3, 4, 5],
        snap: true,
      },
      4,
      [1, 5],
    );
    assert.deepEqual(issues(f, "error"), []);
    const info = f.nodes.get("s")!;
    assert.equal(info.control?.kind, "slider");
    assert.ok(
      info.control?.kind === "slider" && info.control.snap === true,
      "snaps",
    );
    const mid = info.anchors.mid!;
    assert.ok(Math.abs(mid[0] - (info.anchors.start![0] + 3)) < 1e-9);
  });

  void test("mid moves the neutral tick, or takes it away", () => {
    const moved = slider({ poles, mid: -0.5 }, 0.5);
    const info = moved.nodes.get("s")!;
    assert.ok(
      Math.abs(info.anchors.mid![0] - (info.anchors.start![0] + 1.5)) < 1e-9,
    );
    const none = slider({ poles, mid: false }, 0.5);
    assert.equal(part(none, "mid").length, 0);
    assert.equal(part(none, "range").length, 0);
    assert.equal(none.nodes.get("s")!.anchors.mid, undefined);
    // On a plain slider, true gives one too, with the stretch from it.
    const plain = slider({ mid: true }, 0.5);
    assert.ok(part(plain, "mid").length > 0);
    assert.equal(part(plain, "low").length, 0);
  });

  void test("without poles or mid, a Slider draws as it always has", () => {
    const f = slider({}, 0.5);
    for (const key of ["mid", "low", "high"]) {
      assert.equal(part(f, key).length, 0, key);
    }
    // The stretch runs from the left end.
    const range = boxOf(part(f, "range"));
    assert.ok(Math.abs(range.x0 - f.nodes.get("s")!.anchors.start![0]) < 0.06);
    assert.ok(part(f, "value").length > 0);
  });

  void test("its box holds its pole names, wrapped, below its named stops", () => {
    const f = slider(
      {
        poles: ["prefers the familiar and the tried", "seeks out the new"],
        stops: [{ value: 0, label: "neither" }],
      },
      0.3,
    );
    assert.deepEqual(issues(f, "warning"), []);
    const box = f.nodes.get("s")!.box;
    const low = boxOf(part(f, "low"));
    const stop = boxOf(part(f, "stop1"));
    assert.ok(low.y1 < stop.y0, "the names hang below the stop's name");
    assert.ok(low.y0 >= box.y0 - 1e-6, `${low.y0} inside ${box.y0}`);
    // Two lines, not one.
    assert.ok(low.y1 - low.y0 > 0.4);
  });

  void test("names too long for half the track are warned about, with the width that fits", () => {
    const f = slider(
      {
        poles: ["thoroughly unconvinced by everything", "completely persuaded"],
        width: 2,
      },
      0,
    );
    const warned = issues(f, "warning").join("\n");
    assert.match(
      warned,
      /node "s": prop "poles": "thoroughly unconvinced by everything" and "completely persuaded" are too long for half the track, even on 2 lines, so the poles' names run into each other; widen the slider \("width": \d+(\.\d)?\) or shorten them/,
    );
  });

  void test("bad poles and mids are errors that name the prop and say what to give", () => {
    const cases: [Record<string, unknown>, RegExp][] = [
      [
        { poles: "agree" },
        /prop "poles": "poles" names the two ends, low then high, as a list of two: \["disagree", "agree"\]/,
      ],
      [
        { poles: ["a", "b", "c"] },
        /prop "poles": "poles" names the two ends, low then high, as a list of two/,
      ],
      [
        { poles: ["", "agree"] },
        /prop "poles": .*its first \(low\) name is empty/,
      ],
      [
        { poles, mid: 3 },
        /prop "mid": "mid" is 3, outside "v"'s range, -1 to 1; give a value within it, or true for the middle, 0/,
      ],
    ];
    for (const [props, message] of cases) {
      const f = slider(props, 0);
      assert.match(
        issues(f, "error").join("\n"),
        message,
        JSON.stringify(props),
      );
      assert.match(issues(f, "error").join("\n"), /node "s"/);
    }
  });
});
