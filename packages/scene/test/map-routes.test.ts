import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds, pathLength, pointAt, transformPath } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Record<string, number> = {}): Frame {
  return evaluateScene(
    {
      name: "test",
      nodes,
      params: Object.fromEntries(
        Object.entries(params).map(([k, v]) => [k, { value: v }]),
      ),
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function center(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function near(a: Vec, b: Vec, tolerance = 1e-6): void {
  assert.ok(
    Math.hypot(a[0] - b[0], a[1] - b[1]) <= tolerance,
    `expected ${b.join(", ")}, got ${a.join(", ")}`,
  );
}

/** A line's path as drawn, in scene space. */
function drawnPath(m: Mark) {
  return transformPath(m.path, m.matrix);
}

const PLACES = {
  home: [-9.1, 38.7],
  inland: [-3.7, 40.4],
  far: [12.5, 41.9],
};

function map(lines: Record<string, unknown>, extra = {}): SceneNode {
  return {
    id: "m",
    use: "Map",
    props: {
      view: [-12, 35, 16, 50],
      width: 10,
      places: PLACES,
      lines,
      ...extra,
    },
  };
}

void suite("Map lines that travelers ride (#127, #140)", () => {
  void test("a line's points may name the map's places", () => {
    const f = run([map({ leg: { points: ["home", "inland", [12.5, 41.9]] } })]);
    assert.deepEqual(errors(f), []);
    const anchors = f.nodes.get("m")!.anchors;
    const path = drawnPath(mark(f, "m/lines/leg"));
    near(pointAt(path, 0)!, anchors.home!);
    near(pointAt(path, 1)!, anchors.far!);
  });

  void test("a point naming no place is an error naming the line and the places", () => {
    const f = run([map({ leg: { points: ["home", "hme2"] } })]);
    const [e] = errors(f);
    assert.ok(e !== undefined, "no error");
    assert.match(e, /lines\.leg\.points\[1\]/);
    assert.match(e, /"hme2" is not one of the map's places/);
    assert.match(e, /"home", "inland", "far"/);
  });

  void test("a geodesic line bows toward the pole and keeps its ends", () => {
    const f = run([
      map({
        flat: { points: ["home", "far"] },
        great: { points: ["home", "far"], geodesic: true },
      }),
    ]);
    assert.deepEqual(errors(f), []);
    const flat = drawnPath(mark(f, "m/lines/flat"));
    const great = drawnPath(mark(f, "m/lines/great"));
    near(pointAt(great, 0)!, pointAt(flat, 0)!, 1e-9);
    near(pointAt(great, 1)!, pointAt(flat, 1)!, 1e-9);
    // Halfway, the great circle runs north of the straight line.
    assert.ok(pointAt(great, 0.5)![1] > pointAt(flat, 0.5)![1] + 0.2);
    assert.ok(pathLength(great) > pathLength(flat));
  });

  void test("a geodesic line across 180 degrees stays whole on a map that spans it", () => {
    const f = run([
      {
        id: "m",
        use: "Map",
        props: {
          view: [100, 5, 260, 68],
          width: 12,
          projection: "mercator",
          places: { west: [139.7, 35.7], east: [-122.4, 37.8] },
          lines: { hop: { points: ["west", "east"], geodesic: true } },
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const hop = mark(f, "m/lines/hop");
    // One unbroken run, from one place to the other.
    assert.equal(hop.path.length, 1);
    const anchors = f.nodes.get("m")!.anchors;
    near(pointAt(drawnPath(hop), 0)!, anchors.west!, 1e-9);
    near(pointAt(drawnPath(hop), 1)!, anchors.east!, 1e-9);
  });

  void test("points opposite each other on the globe are an error", () => {
    const f = run([
      map({
        leg: {
          points: [
            [0, 10],
            [180, -10],
          ],
          geodesic: true,
        },
      }),
    ]);
    assert.match(errors(f)[0] ?? "", /opposite each other on the globe/);
  });

  void test("a node rides a map's line by name", () => {
    const f = run(
      [
        map({ leg: { points: ["home", "far"] } }),
        { id: "car", use: "Dot", place: { along: "m.leg", param: "s" } },
      ],
      { s: 0.5 },
    );
    assert.deepEqual(errors(f), []);
    const path = drawnPath(mark(f, "m/lines/leg"));
    near(center(f.nodes.get("car")!.box), pointAt(path, 0.5)!, 1e-6);
  });

  void test('"drawn" shows that share of the line, and the rider keeps to its whole course', () => {
    const lines = (drawn: number) => ({
      leg: { points: ["home", "inland", "far"], drawn },
    });
    const whole = run([map({ leg: { points: ["home", "inland", "far"] } })]);
    const course = drawnPath(mark(whole, "m/lines/leg"));
    for (const s of [0.25, 0.5, 0.8]) {
      const f = run(
        [
          map(lines(s)),
          { id: "car", use: "Dot", place: { along: "m.leg", param: "s" } },
        ],
        { s },
      );
      assert.deepEqual(errors(f), []);
      const shown = drawnPath(mark(f, "m/lines/leg"));
      assert.ok(
        Math.abs(pathLength(shown) - s * pathLength(course)) < 1e-6,
        `${pathLength(shown)} against ${s * pathLength(course)}`,
      );
      // The rider sits at the tip of what is drawn, on the whole course.
      near(center(f.nodes.get("car")!.box), pointAt(course, s)!, 1e-6);
      near(pointAt(shown, 1)!, pointAt(course, s)!, 1e-6);
    }
  });

  void test("an undrawn line keeps its mark, unseen, so it draws on as one mark", () => {
    const f = run([map({ leg: { points: ["home", "far"], drawn: 0 } })]);
    const m = mark(f, "m/lines/leg");
    assert.equal(m.opacity, 0);
    assert.ok(pathLength(m.path) > 0);
  });

  void test("labels keep clear of a route's whole course while it is drawn on", () => {
    const sides = (drawn: number) => {
      const f = run([
        map({ leg: { points: ["home", "inland", "far"], drawn } }),
        {
          id: "towns",
          use: "Dots",
          props: {
            around: "m",
            dots: [
              { at: "m.home", label: "Home" },
              { at: "m.inland", label: "Inland" },
              { at: "m.far", label: "Far" },
            ],
          },
        },
      ]);
      return ["Home", "Inland", "Far"].map((k) => {
        const label = f.marks.filter((x) =>
          x.key.startsWith(`towns/${k}/label/`),
        );
        return center(
          transformBox(label[0]!.matrix, pathBounds(label[0]!.path)),
        );
      });
    };
    const end = sides(1);
    for (const s of [0, 0.3, 0.7]) {
      sides(s).forEach((at, i) => near(at, end[i]!, 1e-9));
    }
  });

  void test('"drawn" outside 0 to 1 is warned of', () => {
    const f = run([map({ leg: { points: ["home", "far"], drawn: 50 } })]);
    assert.match(warnings(f).join("\n"), /"drawn" is the share of its length/);
  });

  void test("a line named as a territory is warned of", () => {
    const f = run([
      map(
        { leg: { points: ["home", "far"] } },
        {
          territories: {
            leg: {
              points: [
                [0, 40],
                [2, 40],
                [1, 42],
              ],
            },
          },
        },
      ),
    ]);
    assert.match(
      warnings(f).join("\n"),
      /a line and a territory are both named "leg", so "m\.leg" names both/,
    );
  });

  void test("a set travels a geodesic line with via", () => {
    const p = new Player(shaper);
    const beat: Beat = {
      script: [
        {
          add: [
            map({ hop: { points: ["home", "far"], geodesic: true } }),
            { id: "pin", use: "Dot", place: { origin: "m.home" } },
          ],
        },
        { say: "It travels the long way over." },
        {
          set: "pin",
          place: { origin: "m.far" },
          via: ["m.hop"],
          at: "travels",
          over: "line",
        },
      ],
    };
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat });
    const change = p.schedule(0).changes.at(-1)!;
    const mid = p.frame(0, (change.start + change.end) / 2, "alone");
    const hop = drawnPath(mark(p.end(0), "m/lines/hop"));
    const at = center(mid.nodes.get("pin")!.box);
    // On the great circle, north of the straight way between the ends.
    const a = pointAt(hop, 0)!;
    const b = pointAt(hop, 1)!;
    const straight = a[1] + ((b[1] - a[1]) * (at[0] - a[0])) / (b[0] - a[0]);
    assert.ok(at[1] > straight + 0.1, `${at.join()} against ${straight}`);
  });
});
