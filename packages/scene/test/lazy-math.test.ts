import assert from "node:assert/strict";
import fs from "node:fs";
import { mock, suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import {
  FONT_FILES,
  LOAD_FAILED,
  PendingError,
  ShapeError,
  createShaper,
} from "../src/shape.ts";
import type { Shaper } from "../src/shape.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const fontDir = new URL("../fonts/", import.meta.url);
const fonts = Object.fromEntries(
  Object.entries(FONT_FILES).map(([face, file]) => [
    face,
    new Uint8Array(fs.readFileSync(new URL(file, fontDir))),
  ]),
);

const loadMathEngine = () => import("../src/math-engine.ts");

/** Typesets once it can, as a viewer draws again once a frame settles. */
async function settled(shaper: Shaper, tex: string) {
  for (let tries = 0; tries < 5; tries++) {
    try {
      return shaper.math(tex, 1, true);
    } catch (err) {
      assert.ok(err instanceof PendingError, String(err));
      await err.ready;
    }
  }
  throw new Error("never settled");
}

void suite("MathJax loaded with the first formula", () => {
  void test("a lazy shaper loads nothing until a formula is typeset", async () => {
    let loads = 0;
    const shaper = await createShaper({
      fonts,
      lazyMath: true,
      loadMathEngine: () => {
        loads++;
        return import("../src/math-engine.ts");
      },
    });
    assert.equal(loads, 0);
    // Text needs no MathJax.
    shaper.text("Hello", {
      size: 1,
      font: "sans",
      weight: "regular",
      italic: false,
      leading: 1.2,
      align: "left",
    });
    assert.equal(loads, 0);
    assert.throws(() => shaper.math("x^2", 1, true), PendingError);
    await settled(shaper, "x^2");
    assert.equal(loads, 1);
  });

  void test("typesets exactly as a shaper that loaded MathJax first", async () => {
    const eager = await testShaper();
    const lazy = await createShaper({ fonts, lazyMath: true, loadMathEngine });
    for (const tex of [
      String.raw`\frac{a}{b} + \sqrt{x^2 + y^2}`,
      String.raw`\mathbb{R} \to \mathcal{L}`,
      String.raw`\sum_{i=1}^{n} i = \frac{n(n+1)}{2}`,
    ]) {
      assert.deepEqual(await settled(lazy, tex), eager.math(tex, 1, true));
    }
  });

  void test("a frame that typesets is pending until MathJax loads, then whole", async () => {
    const shaper = await createShaper({
      fonts,
      lazyMath: true,
      loadMathEngine,
    });
    const scene = {
      name: "t",
      nodes: [
        {
          id: "f",
          use: "Math",
          props: { tex: "e^{i\\pi} + 1 = 0" },
          place: { center: [0, 0] as [number, number] },
        },
      ],
      params: {},
      camera: {},
    };
    const first = evaluateScene(scene, STANDARD_COMPONENTS, shaper);
    assert.ok(first.pending !== undefined, "pending at first");
    assert.equal(
      first.marks.some((m) => m.node === "f"),
      false,
      "nothing of the formula drawn yet",
    );
    await first.pending;
    const next = evaluateScene(scene, STANDARD_COMPONENTS, shaper);
    assert.equal(next.pending, undefined);
    assert.ok(next.marks.some((m) => m.node === "f"));
    assert.deepEqual(next.issues, []);
  });

  void test("MathJax that failed to load stays failed, with no clock, until a real need tries again (#211)", async () => {
    let tries = 0;
    const shaper = await createShaper({
      fonts,
      lazyMath: true,
      loadMathEngine: () => {
        tries++;
        return tries === 1
          ? Promise.reject(new Error("the math chunk did not load"))
          : import("../src/math-engine.ts");
      },
    });
    const timers = mock.method(globalThis, "setTimeout");
    try {
      let pending: unknown;
      try {
        shaper.math("x", 1, true);
      } catch (err) {
        pending = err;
      }
      assert.ok(pending instanceof PendingError);
      // The wait ends; it is not the frame's failure, but the formula's.
      await pending.ready;
      const failed = (e: unknown) =>
        e instanceof ShapeError &&
        e.message.includes(LOAD_FAILED) &&
        e.message.includes("the math chunk did not load");
      // Every later frame, however much later, finds it failed, and
      // tries nothing.
      const now = Date.now;
      Date.now = () => now() + 3_600_000;
      try {
        for (let frame = 0; frame < 5; frame++) {
          assert.throws(() => shaper.math("x", 1, true), failed);
          assert.throws(() => shaper.math("y^2", 1, true), failed);
        }
      } finally {
        Date.now = now;
      }
      assert.equal(tries, 1, "tried once");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
      // A real need, as a new turn or a press of Play: tried again.
      assert.equal(shaper.retryFailed(), true, "something had failed");
      assert.deepEqual(
        await settled(shaper, "x"),
        (await testShaper()).math("x", 1, true),
      );
      assert.equal(tries, 2);
      assert.equal(shaper.retryFailed(), false, "nothing failed is left");
      assert.equal(timers.mock.callCount(), 0, "no timer set");
    } finally {
      timers.mock.restore();
    }
  });
});
