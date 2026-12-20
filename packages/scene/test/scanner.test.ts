/**
 * Scanner (scanner.ts): that CT's tube and detectors turn together round
 * the body and read what it takes, that MRI's protons line up, tip and
 * relax as they are measured to, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import {
  SCANNER_BOUNDS,
  SPIN,
  Scanner,
  T1,
  T2,
  arrowOf,
  readings,
  signalAt,
} from "../src/scanner.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "t", use: "Scanner", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    new Map([...STANDARD_COMPONENTS, ["Scanner", Scanner]]),
    shaper,
  );

const centerOf = (f: Frame, key: string) => {
  const boxes = f.marks.filter((m) => m.key.includes(key)).map(markBox);
  assert.ok(boxes.length > 0, key);
  const x0 = Math.min(...boxes.map((b) => b.x0));
  const x1 = Math.max(...boxes.map((b) => b.x1));
  const y0 = Math.min(...boxes.map((b) => b.y0));
  const y1 = Math.max(...boxes.map((b) => b.y1));
  return [(x0 + x1) / 2, (y0 + y1) / 2] as const;
};

void suite("scanner", () => {
  void test("has nothing wrong at any step, within its box", () => {
    const [x0, y0, x1, y1] = SCANNER_BOUNDS;
    for (const props of [
      {},
      { turn: 0.3, spin: 0 },
      { turn: 0.5, spin: 1.5 },
      { turn: 1.8, spin: 2 },
      { turn: 2.25, spin: 2.4 },
      { spin: 3 },
      { show: "ct", turn: 0.6 },
      { show: "mri", spin: 2.2 },
    ]) {
      const f = draw(props);
      assert.deepEqual(f.issues.map(formatIssue), [], JSON.stringify(props));
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= x0 - 1e-6 &&
            b.x1 <= x1 + 1e-6 &&
            b.y0 >= y0 - 1e-6 &&
            b.y1 <= y1 + 1e-6,
          `${JSON.stringify(props)} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("turns CT's tube and detectors together, across the body from each other", () => {
    for (const turn of [0, 0.25, 0.6]) {
      const f = draw({ show: "ct", turn });
      const [tx, ty] = centerOf(f, "/xrayTube/");
      const [dx, dy] = centerOf(f, "/detectors/");
      const [bx, by] = centerOf(f, "/ctPatient/body");
      // The body lies between them, on the line from one to the other.
      const cross = (dx - tx) * (by - ty) - (dy - ty) * (bx - tx);
      const long = Math.hypot(dx - tx, dy - ty);
      assert.ok(Math.abs(cross) / long < 0.35, `turn ${turn}`);
      assert.ok(Math.hypot(bx - tx, by - ty) < long);
    }
    // A quarter turn moves the tube a quarter of the way round.
    const a = centerOf(draw({ show: "ct", turn: 0 }), "/xrayTube/");
    const b = centerOf(draw({ show: "ct", turn: 0.5 }), "/xrayTube/");
    assert.ok(
      b[1] < a[1] - 2,
      "half a turn takes it from the top to the bottom",
    );
  });

  void test("reads more where a ray crosses more of the body, and most through the spine", () => {
    // From above, the middle ray goes through the spine.
    const above = readings(0);
    const middle = above[Math.floor(above.length / 2)]!;
    assert.equal(Math.max(...above), Math.max(...above.slice(12, 16)));
    assert.equal(above[0], 0, "the fan's edge misses the body");
    // From the side, a ray crosses the body's width, longer than its depth.
    const side = readings(0.25);
    const across = side.reduce((a, b) => Math.max(a, b), 0);
    assert.ok(across > 0 && middle > 0);
    // Each reading is the same for the tube at the opposite side, as the
    // same lines go through the body.
    const half = readings(0.5);
    const total = (r: number[]) => r.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total(half) - total(above)) / total(above) < 0.25);
  });

  void test("lines the protons up, tips them across the field, and lets them relax", () => {
    const at = (spin: number) =>
      Array.from({ length: 7 }, (_, i) => arrowOf(i, spin));
    // Out of the field they point every way: some back along it.
    assert.ok(at(0).some(({ angle }) => Math.cos(angle) < 0));
    // In it, each is within a cone round the field.
    for (const { angle } of at(SPIN.field)) {
      assert.ok(Math.abs(angle) < 0.4);
    }
    // Tipped, all across it, in step.
    for (const { angle } of at(SPIN.tipped)) {
      assert.ok(Math.abs(angle - Math.PI / 2) < 1e-9);
    }
    // Relaxed, back toward the field.
    for (const { angle } of at(SPIN.relaxed)) {
      assert.ok(Math.cos(angle) > 0.8, `${angle}`);
    }
    // The signal starts strong and dies away as they relax.
    const peak = (from: number, to: number) =>
      Math.max(
        ...Array.from({ length: 200 }, (_, i) =>
          Math.abs(signalAt(from + ((to - from) * i) / 199)),
        ),
      );
    assert.ok(peak(0, 0.15) > 0.6);
    assert.ok(peak(0.85, 1) < 0.05);
    // It is gone (T2) before they are back along the field (T1): halfway
    // there, the signal is faint and their arrows short.
    assert.ok(T2 > 2 * T1);
    assert.ok(peak(0.5, 0.6) < 0.06);
    const along = at(SPIN.tipped + 0.5).map(
      ({ angle, long }) => long * Math.cos(angle),
    );
    assert.ok(Math.max(...along) < 0.8, along.join());
  });

  void test("draws the pulse only as the protons tip, and says why a part isn't drawn", () => {
    const why = (props: Record<string, unknown>) =>
      Scanner.absent!(Scanner.props.parse(props), {} as never);
    assert.match(why({ spin: 1 })["radioPulse"]!, /"spin" goes from 1 to 2/);
    assert.equal(why({ spin: 1.5 })["radioPulse"], undefined);
    assert.match(why({ show: "ct" })["protons"]!, /"show"/);
    assert.match(why({ show: "mri" })["xrayTube"]!, /"show"/);
    assert.deepEqual(why({ spin: 1.5 }), {});
    assert.match(
      draw({ spin: 4 }).issues.map(formatIssue).join("\n"),
      /"spin" goes from 0/,
    );
  });
});
