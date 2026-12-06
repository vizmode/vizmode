import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene, nearestAlong } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Mark } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle, group, polyline } from "../src/std.ts";

const shaper = await testShaper();

/**
 * A gut: a tube winding down and back up, drawn as two strokes, a wall
 * and a lining, keyed "tube"; a chamber at its far end, a filled shape;
 * and a gland, a spot beside the tube three quarters of the way along.
 */
const Gut = component({
  props: z.object({}),
  render: () => {
    const tube: Vec[] = [
      [-3, 1],
      [-3, -2],
      [3, -2],
      [3, 1],
    ];
    return [
      group({ key: "tube" }, [
        polyline(tube, { key: "wall", width: 0.3, color: "red-dark" }),
        polyline(tube, { key: "lining", width: 0.15, color: "pink-light" }),
      ]),
      circle(0.6, { key: "chamber", at: [5, 1], fill: "red", stroke: null }),
      circle(0.1, {
        key: "gland",
        at: [3.3, -1.1],
        fill: "yellow",
        stroke: null,
      }),
    ];
  },
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Gut", Gut],
]);

function middle(marks: readonly Mark[]): Vec {
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  const b: Box = {
    x0: Math.min(...bs.map((x) => x.x0)),
    y0: Math.min(...bs.map((x) => x.y0)),
    x1: Math.max(...bs.map((x) => x.x1)),
    y1: Math.max(...bs.map((x) => x.y1)),
  };
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

void suite("a flow along a keyed curve", () => {
  function packet(flow: string[], u: number): Vec {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: LIBRARY,
      beat: {
        script: [
          { add: { id: "gut", use: "Gut", place: { origin: [0, 0] } } },
          { say: "Food passes along the gut." },
          { flow, at: "passes", over: "line" },
        ],
      },
    });
    const change = p.schedule(0).changes.at(-1)!;
    const f = p.frame(
      0,
      change.start + u * (change.end - change.start),
      "alone",
    );
    return middle(f.marks.filter((m) => m.key.endsWith("/core")));
  }

  void test("follows the curve as drawn, not through its middle", () => {
    // Halfway along the tube is the middle of its bottom run, two units
    // below the middle of its box.
    const mid = packet(["gut.tube"], 0.5);
    assert.ok(
      Math.abs(mid[0]) < 0.1 && Math.abs(mid[1] + 2) < 0.1,
      `at ${mid.join(", ")}`,
    );
    const early = packet(["gut.tube"], 0.15);
    assert.ok(
      Math.abs(early[0] + 3) < 0.1,
      `down the first side: ${early.join(", ")}`,
    );
  });

  void test("goes on from the curve's end to what comes after it", () => {
    const late = packet(["gut.tube", "gut.chamber"], 0.98);
    assert.ok(
      Math.abs(late[0] - 5) < 0.4 && Math.abs(late[1] - 1) < 0.4,
      `at ${late.join(", ")}`,
    );
  });

  void test("passes through a filled part's middle, as before", () => {
    const at = packet(["gut.chamber", "gut.gland"], 0.02);
    assert.ok(
      Math.abs(at[0] - 5) < 0.2 && Math.abs(at[1] - 1) < 0.2,
      `at ${at.join(", ")}`,
    );
  });
});

void suite("stopping a rider nearest a named point", () => {
  const scene = (nodes: SceneNode[], s = 0.2): Scene => ({
    name: "t",
    nodes,
    params: { s: { value: s, min: 0, max: 1 } },
    camera: {},
  });
  const gut: SceneNode = { id: "gut", use: "Gut", place: { origin: [0, 0] } };
  const rider: SceneNode = {
    id: "food",
    use: "Dot",
    place: { along: "gut.tube", param: "s" },
  };

  void test("finds where along the path the rider comes nearest the point", () => {
    const s = scene([gut, rider]);
    const found = nearestAlong(
      s,
      evaluateScene(s, LIBRARY, shaper),
      "s",
      "gut.gland",
    );
    assert.ok(typeof found !== "string", JSON.stringify(found));
    // The tube is 3 + 6 + 3 long; the gland lies beside it 0.9 above the
    // bottom of its last side, 9.9 of 12 along.
    assert.ok(Math.abs(found.value - 9.9 / 12) < 0.003, `${found.value}`);
    assert.ok(Math.abs(found.distance - 0.3) < 0.01, `${found.distance}`);
  });

  void test("says why when no rider moves by the param, or the point is not there", () => {
    const why = (at: Scene, name: string): string => {
      const found = nearestAlong(
        at,
        evaluateScene(at, LIBRARY, shaper),
        "s",
        name,
      );
      assert.equal(typeof found, "string");
      return found as string;
    };
    const s = scene([gut]);
    assert.match(
      why(s, "gut.gland"),
      /"to": "@gut\.gland" stops "s" where the node riding a path by it comes nearest "gut\.gland", but no node rides one by "s"/,
    );
    const t = scene([gut, rider]);
    assert.match(
      why(t, "gut.spleen"),
      /"to": "@gut\.spleen" names no point of the drawing/,
    );
  });
});
