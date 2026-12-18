/**
 * Tardigrade (tardigrade.ts): that it dries to the length measured with
 * its legs in and comes back as it was, that its feet step in the order
 * measured and hold the ground, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { exactMarkBox, formatIssue } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  SHORTER,
  STRIDE,
  drawTardigrade,
  footAt,
  tardigradeBounds,
  tardigradeBuild,
} from "../src/tardigrade.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>, labels: string[] = []): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "b", use: "Tardigrade", props },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((l) => ({ to: `b.${l}`, text: l })),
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

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const boxOf = (marks: readonly Mark[]): number[] => {
  const all = marks.map((m) => exactMarkBox(m));
  return [
    Math.min(...all.map((b) => b.x0)),
    Math.min(...all.map((b) => b.y0)),
    Math.max(...all.map((b) => b.x1)),
    Math.max(...all.map((b) => b.y1)),
  ];
};
const partOf = (f: Frame, part: string): Mark[] =>
  f.marks.filter((m) => m.key.includes(`/${part}/`));

void suite("a water bear", () => {
  void test("a tun is as much shorter as was measured, with its legs in", () => {
    const long = (dry: number): number => {
      const [x0, , x1] = boxOf(partOf(draw({ dry }), "body"));
      return x1! - x0!;
    };
    assert.ok(Math.abs(long(1) / long(0) - (1 - SHORTER)) < 0.01);
    assert.ok(Math.abs(SHORTER - 0.384) < 0.001);
    const tun = drawnKeys(drawTardigrade(tardigradeBuild({ dry: 1 })).els);
    for (const gone of ["legs", "legsFar", "claws", "water"]) {
      assert.ok(!tun.has(gone), gone);
    }
    assert.deepEqual(
      drawTardigrade(tardigradeBuild({ mood: "tun" })),
      drawTardigrade(tardigradeBuild({ dry: 1 })),
    );
    assert.ok(tun.has("folds") && tun.has("midgut") && tun.has("brain"));
  });

  void test("wetted again, it is drawn as it was, and drying goes one way", () => {
    let last = Infinity;
    for (let i = 0; i <= 20; i++) {
      const [x0, , x1] = boxOf(partOf(draw({ dry: i / 20 }), "body"));
      assert.ok(x1! - x0! <= last + 1e-9, `at ${i / 20}`);
      last = x1! - x0!;
    }
    // Only the drop and the ground are added to the animal in water.
    const dry = drawTardigrade(tardigradeBuild({ dry: 0 })).els;
    const wet = drawTardigrade(tardigradeBuild({})).els;
    assert.deepEqual(
      dry.filter((e) => e.key !== "water" && e.key !== "ground"),
      wet,
    );
  });

  void test("its feet step in order, four of the first six down, and hold the ground", () => {
    for (let i = 0; i < 48; i++) {
      const w = (i + 0.5) / 48;
      const down = [0, 1, 2]
        .flatMap((pair) => [footAt(w, pair), footAt(w, pair, true)])
        .filter((f) => f.up === 0);
      assert.equal(down.length, 4, `at ${w}`);
    }
    // Each lifts a third of a step after the one behind it.
    for (const far of [false, true]) {
      for (const pair of [0, 1]) {
        const a = footAt(0.4 + 1 / 3, pair, far);
        const z = footAt(0.4, pair + 1, far);
        assert.ok(Math.abs(a.along - z.along) < 1e-9);
      }
    }
    // Planted, every foot goes back as fast as the body goes on.
    for (let pair = 0; pair < 4; pair++) {
      for (let i = 0; i < 40; i++) {
        const a = footAt(i / 40, pair);
        const z = footAt(i / 40 + 0.01, pair);
        if (a.up === 0 && z.up === 0 && z.along < a.along) {
          assert.ok(Math.abs(a.along - z.along - STRIDE * 0.01) < 1e-9);
        }
      }
    }
    // A whole count is where it began.
    assert.deepEqual(
      drawTardigrade(tardigradeBuild({ walk: 1 })),
      drawTardigrade(tardigradeBuild({ walk: 0 })),
    );
  });

  void test("it stays within its room, either way round, whatever it does", () => {
    for (const facing of ["right", "left"]) {
      for (const props of [
        { walk: 0.2 },
        { walk: 0.6 },
        { dry: 0 },
        { dry: 0.5 },
        { dry: 1 },
      ]) {
        const f = draw({ ...props, facing });
        assert.equal(errors(f), "");
        const room = tardigradeBounds(tardigradeBuild({ ...props, facing }));
        const box = boxOf(f.marks);
        assert.ok(box[0]! >= room[0] - 0.01 && box[2]! <= room[2] + 0.01);
        assert.ok(box[1]! >= room[1] - 0.01 && box[3]! <= room[3] + 0.01);
      }
    }
  });

  void test("what is refused is refused in words", () => {
    assert.match(errors(draw({ dry: 1.2 })), /"dry" goes from an animal/);
    assert.match(errors(draw({ dry: 1 }, ["claws"])), /drawn into it/);
    assert.match(errors(draw({}, ["water"])), /give "dry" from 0/);
    assert.match(errors(draw({ dry: 1 }, ["water"])), /it has dried up/);
    assert.equal(errors(draw({ dry: 0.4 }, ["claws", "water"])), "");
  });
});
