import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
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

  void test("MathJax that failed to load leaves the formula out, and is tried again later", async () => {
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
    let pending: unknown;
    try {
      shaper.math("x", 1, true);
    } catch (err) {
      pending = err;
    }
    assert.ok(pending instanceof PendingError);
    // The wait ends; it is not the frame's failure, but the formula's.
    await pending.ready;
    assert.throws(
      () => shaper.math("x", 1, true),
      (e: unknown) =>
        e instanceof ShapeError &&
        e.message.includes(LOAD_FAILED) &&
        e.message.includes("the math chunk did not load"),
    );
    assert.equal(tries, 1, "not again at once");
    const now = Date.now;
    Date.now = () => now() + 11_000;
    try {
      await settled(shaper, "x");
    } finally {
      Date.now = now;
    }
    assert.equal(tries, 2);
  });
});
