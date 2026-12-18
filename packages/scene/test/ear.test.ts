/**
 * Ear (ear.ts): that its sizes are those measured, that a push goes the
 * whole way through and no farther, that each note comes to its own
 * place, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import {
  DRUM,
  Ear,
  LEVER,
  MEMBRANE,
  MM,
  SOUND_STEPS,
  STAPES,
  armsOf,
  courseAt,
  earBounds,
  earBuild,
  placeOf,
  pushAt,
  waveAt,
} from "../src/ear.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, labels: string[] = []): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "e", use: "Ear", props, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `e.${l}`, text: l })),
                },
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
const boxOf = (f: Frame, part: string) =>
  markBox(f.marks.find((m) => m.key.includes(`/${part}/`))!);
const anchors = (props: Record<string, unknown>) =>
  Ear.anchors!(earBuild(props), {} as never) as Record<
    string,
    [number, number]
  >;
const NOTES = [60, 200, 440, 1000, 4000, 10_000];

void suite("the ear", () => {
  void test("is drawn to the sizes measured", () => {
    const f = draw({});
    assert.equal(errors(f), "");
    const mm = (a: number, b: number) => (b - a) / MM;
    // The eardrum is seen on edge, at its angle: 9.59 times the sine of 55.
    const drum = boxOf(f, "eardrum");
    assert.ok(Math.abs(mm(drum.y0, drum.y1) - 7.86) < 0.7);
    assert.equal(DRUM.tilt, 55);
    const { handle, arm } = armsOf();
    assert.ok(Math.abs(handle / arm / LEVER - 1) < 0.02, `${handle / arm}`);
    assert.ok(Math.abs(STAPES.long - 2.97) < 1e-9);
  });

  void test("uncoils without stretching, from 2.75 turns to none", () => {
    for (const u of [0, 0.3, 1]) {
      const line = courseAt(u);
      let long = 0;
      let turned = 0;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1]!, line[i]!];
        long += Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (i > 1) {
          const z = line[i - 2]!;
          const d =
            Math.atan2(b[1] - a[1], b[0] - a[0]) -
            Math.atan2(a[1] - z[1], a[0] - z[0]);
          turned -= Math.atan2(Math.sin(d), Math.cos(d));
        }
      }
      assert.ok(Math.abs(long - MEMBRANE.long) < 0.01, `${long}`);
      assert.ok(
        Math.abs(turned / (2 * Math.PI) - MEMBRANE.turns * (1 - u)) < 0.04,
        `${turned}`,
      );
    }
    const right = (u: number) => earBounds(earBuild({ uncoil: u }))[2];
    assert.ok(right(1) > 1.8 * right(0));
    for (let k = 0; k < 10; k++) {
      assert.ok(right((k + 1) / 10) - right(k / 10) < 0.6);
    }
  });

  void test("a push goes in at the oval window and out at the round one", () => {
    assert.equal(SOUND_STEPS.length, 7);
    const rest = anchors({ sound: 0 });
    const [pushed, pulled] = [anchors({ sound: 2 }), anchors({ sound: 3 })];
    for (const [name, way] of [
      ["eardrum", 1],
      ["ovalWindow", 1],
      ["roundWindow", -1],
    ] as const) {
      const by = (at: typeof rest) => way * (at[name]![0] - rest[name]![0]);
      assert.ok(by(pushed) > 0.02, name);
      assert.ok(by(pulled) < -0.02, name);
    }
    // The drum goes farther than the stapes, by the levers' arms.
    const far = (n: string) =>
      Math.hypot(pushed[n]![0] - rest[n]![0], pushed[n]![1] - rest[n]![1]);
    const ratio = far("eardrum") / far("ovalWindow");
    assert.ok(ratio > 1.2 && ratio < 1.45, `${ratio}`);
  });

  void test("is quiet at 0, and nothing jumps as a sound comes", () => {
    for (let s = 0; s <= 35; s++) {
      assert.equal(waveAt(s, 0, 20) + 0, 0);
      assert.equal(waveAt(s, 1, 20) + 0, 0);
    }
    assert.ok(!draw({}).marks.some((m) => m.key.includes("/soundWaves/")));
    for (let t = 0; t < 8; t += 0.05) {
      assert.ok(Math.abs(pushAt(t + 0.05) - pushAt(t)) < 0.17, `${t}`);
      for (const s of [2, 10, 20]) {
        const step = waveAt(s, t + 0.05, 20) - waveAt(s, t, 20);
        assert.ok(Math.abs(step) < 0.17, `${s} at ${t}`);
      }
    }
  });

  void test("each note comes to its own place, high ones by the windows", () => {
    // Greenwood's map, at places worked out apart from it.
    assert.ok(Math.abs(placeOf(20) - 35) < 0.15);
    assert.ok(placeOf(20_000) < 0.4);
    for (const [hz, mm] of [
      [100, 32],
      [1000, 21],
      [10_000, 5.3],
    ] as const) {
      assert.ok(Math.abs(placeOf(hz) - mm) < 0.5, `${hz}: ${placeOf(hz)}`);
    }
    for (const hz of NOTES) {
      const place = placeOf(hz);
      const most = (s: number) =>
        Math.max(
          ...Array.from({ length: 41 }, (_, i) =>
            Math.abs(waveAt(s, 8 + i / 20, place)),
          ),
        );
      const tall = Array.from({ length: 351 }, (_, i) => most(i / 10));
      const peak = tall.indexOf(Math.max(...tall)) / 10;
      assert.ok(Math.abs(peak - place) < 0.6, `${hz}: ${peak} for ${place}`);
      if (place + 5 < 35) {
        assert.ok(most(place + 5) < 0.02, "and goes no farther");
      }
    }
  });

  void test("every part is named and labeled", () => {
    const always = [
      "earCanal",
      "eardrum",
      "malleus",
      "incus",
      "stapes",
      "middleEar",
      "eustachianTube",
      "ovalWindow",
      "roundWindow",
      "vestibule",
      "cochlea",
      "basilarMembrane",
      "fluid",
      "anteriorCanal",
      "posteriorCanal",
      "lateralCanal",
      "outerEar",
      "temporalBone",
    ];
    for (const [props, more] of [
      [{}, ["auditoryNerve", "balanceNerve"]],
      [{ sound: 6, uncoil: 1 }, ["soundWaves", "notePlace", "noteMap"]],
    ] as const) {
      for (const name of [...always, ...more]) {
        const f = draw(props, [name]);
        assert.equal(errors(f), "", name);
        assert.deepEqual(misnamed(f, "c", "e", [name], NESTED), [], name);
      }
    }
  });

  void test("what can't be drawn is said plainly", () => {
    for (const [props, said] of [
      [{ sound: 61 }, /"sound" counts half waves .* from 0 to 60, not 61/],
      [{ note: 5 }, /from 20 to 20000 hertz, not 5/],
      [{ uncoil: 2 }, /"uncoil" goes from 0, the cochlea coiled, to 1/],
    ] as const) {
      assert.match(errors(draw(props)), said);
    }
    for (const [part, props, said] of [
      ["soundWaves", {}, /"sound"/],
      ["notePlace", { sound: 2 }, /"sound"/],
      ["noteMap", { sound: 6 }, /"uncoil": 1/],
      ["auditoryNerve", { uncoil: 1 }, /"uncoil"/],
      ["scaleBar", { scaleBar: false }, /"scaleBar": true/],
    ] as const) {
      assert.match(errors(draw(props, [part])), said, part);
    }
  });
});

/** What lies over another, where a label may end on either. */
const NESTED: Record<string, string[]> = {};
