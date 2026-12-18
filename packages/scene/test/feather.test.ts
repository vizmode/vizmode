/**
 * Feather (feather.ts): what tells its forms apart, how the hooks hold
 * and let go, where `zip` rests, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import { drawingDigest } from "./drawing-digest.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  FEATHERS,
  GROOVED_LIE,
  ZIP_STEPS,
  crossings,
  drawFeather,
  drawnOff,
  featherBounds,
  featherBuild,
  zipAt,
} from "../src/feather.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, label?: string): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "n", use: "Feather", props, place: [{ center: [0, 0] }] },
        ...(label === undefined
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: { labels: [{ to: `n.${label}`, text: label }] },
              },
            ]),
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const keysOf = (props: Record<string, unknown>): Set<string> =>
  drawnKeys(drawFeather(featherBuild(props)));

/** Every count from one whole feather to the next, to a twentieth. */
const THROUGH = Array.from({ length: 61 }, (_, i) => i / 20);

void suite("a feather", () => {
  void test("only a flight and a contour feather have a vane, and hooks", () => {
    for (const form of FEATHERS) {
      const keys = keysOf({
        form,
        closeup: form !== "filoplume" && form !== "bristle",
      });
      const held = form === "flight" || form === "contour";
      for (const k of ["vane", "hooks", "groovedBarbules"]) {
        assert.equal(keys.has(k), held, `${form} ${k}`);
      }
      // A contour feather is downy at its foot, a flight feather hardly,
      // and a bristle's few barbs are bare.
      assert.equal(
        keys.has("downyBarbs"),
        form !== "flight" && form !== "bristle",
        form,
      );
      assert.equal(keys.has("barbs"), held || form === "bristle", form);
      assert.ok(keys.has("quill") && keys.has("shaft"), form);
      assert.equal(errors(draw({ form })), "");
    }
  });

  void test("a flight feather's leading vane is the narrower, a contour's the same", () => {
    const sides = (form: string): [number, number] => {
      const f = draw({ form });
      const box = (key: string) =>
        f.marks.filter((m) => m.key.split("/").includes(key)).map(markBox);
      const shaft = box("shaft");
      const middle =
        (Math.min(...shaft.map((b) => b.x0)) +
          Math.max(...shaft.map((b) => b.x1))) /
        2;
      const vane = box("vane");
      return [
        middle - Math.min(...vane.map((b) => b.x0)),
        Math.max(...vane.map((b) => b.x1)) - middle,
      ];
    };
    const [leading, trailing] = sides("flight");
    assert.ok(leading < 0.6 * trailing, `${leading} ${trailing}`);
    const [left, right] = sides("contour");
    assert.ok(Math.abs(left - right) < 0.1 * right, `${left} ${right}`);
  });

  void test("its hooks slide along the edges they hold, and let go at the ends", () => {
    const held = crossings();
    // Four hooks to a barbule, of the four or five there are.
    assert.equal(held.length, 4);
    const slid = (apart: number): number => {
      const [x, y] = drawnOff(apart);
      return Math.hypot(x, y);
    };
    for (let i = 0; i <= 16; i++) {
      // While any holds, one barb moves only along the grooved barbules.
      const [x, y] = drawnOff(i / 20);
      const off =
        x * Math.sin(GROOVED_LIE.angle) - y * Math.cos(GROOVED_LIE.angle);
      assert.ok(Math.abs(off) < 1e-9, `${i / 20}`);
      assert.ok(i === 0 || slid(i / 20) > slid((i - 1) / 20));
    }
    const holding = (apart: number): number =>
      held.filter((c) => c.groove + slid(apart) < GROOVED_LIE.long).length;
    assert.equal(holding(zipAt(0).apart), 4);
    assert.ok(holding(zipAt(2).apart) > 0 && holding(zipAt(2).apart) < 4);
    assert.equal(holding(zipAt(1).apart), 0);
  });

  void test("zip rests where its words say", () => {
    assert.equal(ZIP_STEPS.length, 3);
    const whole = { closed: 1, apart: 0, bill: 0 };
    assert.deepEqual(zipAt(0), whole);
    assert.deepEqual(zipAt(3), whole);
    const split = zipAt(1);
    assert.ok(split.closed < 0.05 && split.apart === 1 && split.bill === 0);
    const half = zipAt(2);
    assert.ok(half.closed > 0.45 && half.closed < 0.6 && half.bill === 1);
    for (const [zip, beak] of [
      [0, false],
      [1, false],
      [2, true],
      [3, false],
    ] as const) {
      for (const form of ["flight", "contour"]) {
        assert.equal(keysOf({ form, zip }).has("beak"), beak, `${zip}`);
      }
    }
    const digest = (zip: number): string =>
      drawingDigest(drawFeather(featherBuild({ closeup: true, zip })));
    assert.equal(digest(3), digest(0));
    assert.equal(new Set([0, 1, 2].map(digest)).size, 3);
  });

  void test("it zips without a jump, its box held still", () => {
    for (const form of ["flight", "contour"]) {
      const b = featherBuild({ form, zip: 0, closeup: true });
      const box = featherBounds(b);
      for (const zip of THROUGH) {
        assert.deepEqual(featherBounds({ ...b, zip }), box);
        // What is drawn stays inside it.
        for (const m of draw({ form, zip, closeup: true }).marks) {
          const at = markBox(m);
          const [cx, cy] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
          assert.ok(
            at.x0 + cx > box[0] - 0.06 &&
              at.x1 + cx < box[2] + 0.06 &&
              at.y0 + cy > box[1] - 0.06 &&
              at.y1 + cy < box[3] + 0.06,
            `${form} ${zip} ${m.key} ${JSON.stringify(at)}`,
          );
        }
      }
    }
    for (let z = 0; z < 3; z += 0.01) {
      const [a, c] = [zipAt(z), zipAt(z + 0.01)];
      for (const k of ["closed", "apart", "bill"] as const) {
        assert.ok(Math.abs(a[k] - c[k]) < 0.06, `${k} at ${z}`);
      }
    }
  });

  void test("refuses, in words, what it cannot show", () => {
    for (const [props, says] of [
      [{ form: "down", zip: 1 }, /prop "zip": .*have no hooks to zip/],
      [{ zip: -1 }, /prop "zip": .*counts from 0/],
      [
        { form: "filoplume", closeup: true },
        /prop "closeup": .*too few barbs to magnify/,
      ],
    ] as const) {
      assert.match(errors(draw(props)), says);
    }
    assert.match(errors(draw({}, "hooks")), /"closeup": true draws it/);
    assert.match(errors(draw({}, "beak")), /near "zip" 2/);
    assert.match(
      errors(draw({ form: "down", closeup: true }, "hooks")),
      /a down feather has no part drawn as hooks; "form" "flight", "contour" has/,
    );
  });

  void test("a label to any part of it ends on that part", () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [
        { closeup: true },
        [
          "quill",
          "shaft",
          "vane",
          "barbs",
          "hookedBarbules",
          "groovedBarbules",
          "hooks",
          "closeBarbs",
        ],
      ],
      [{ closeup: true, zip: 1 }, ["vane", "barbs", "hooks"]],
      [{ zip: 2 }, ["beak", "vane"]],
      [{ form: "contour" }, ["vane", "barbs", "downyBarbs", "shaft"]],
      [
        { form: "down", closeup: true },
        ["quill", "shaft", "downyBarbs", "barbules", "closeBarbs"],
      ],
      [{ form: "semiplume" }, ["quill", "shaft", "downyBarbs"]],
      [{ form: "filoplume" }, ["shaft", "downyBarbs"]],
      [{ form: "bristle" }, ["shaft", "barbs"]],
    ];
    const wrong = looks.flatMap(([props, parts]) =>
      parts.flatMap((part) =>
        misnamed(draw(props, part), "c", "n", [part], {
          vane: ["barbs"],
          hookedBarbules: ["hooks"],
        }).map((m) => `${JSON.stringify(props)} ${m}`),
      ),
    );
    assert.deepEqual(wrong, []);
  });
});
