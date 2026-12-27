import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import { mapProjection } from "../src/map-frame.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { fromUnit, rotationAbout, toUnit } from "../src/sphere.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function map(props: Record<string, unknown>): Frame {
  return run({ id: "m", use: "Map", props });
}

/** Everything a map draws and offers, to the last digit, as a digest. */
function digest(f: Frame): string {
  const info = f.nodes.get("m")!;
  const round = (_k: string, v: unknown) =>
    typeof v === "number" ? Math.round(v * 1e9) / 1e9 : v;
  const body = JSON.stringify(
    {
      marks: f.marks.map((m) => [
        m.key,
        m.path,
        m.matrix,
        m.fill,
        m.stroke,
        m.width,
        m.dash,
        m.opacity,
      ]),
      box: info.box,
      anchors: info.anchors,
      parts: info.parts,
    },
    round,
  );
  return createHash("sha256").update(body).digest("hex").slice(0, 16);
}

const ARVERNI = [
  [2, 44.6],
  [3.6, 44.4],
  [4, 45.2],
  [3.7, 46],
  [2.8, 46.2],
];

/** Maps of every kind drawn before the globe, each as it was drawn. */
const BEFORE: Record<string, Record<string, unknown>> = {
  gaul: {
    view: [-5, 42, 9, 52],
    width: 8,
    height: 6,
    grid: 2,
    rivers: true,
    territories: {
      arverni: { points: ARVERNI, color: "red", label: "Arverni" },
      aedui: {
        points: [
          [3.5, 46.3],
          [5, 46],
          [5.2, 47.4],
          [3.8, 47.6],
        ],
        color: "gold",
        label: "Aedui",
      },
      islands: {
        points: [
          [
            [-4, 48],
            [-3, 48],
            [-3.5, 48.6],
          ],
          [
            [8.5, 42],
            [9.5, 42],
            [9, 43],
          ],
        ],
        label: "Isles",
      },
    },
    colors: { aedui: "blue" },
    lines: {
      march: { points: [[2, 45], "alesia", [7, 49]], dash: [0.1, 0.1] },
      half: {
        points: [
          [-2, 44],
          [6, 51],
        ],
        smooth: true,
        drawn: 0.4,
      },
    },
    places: { alesia: [4.5, 47.54], gergovia: [3.12, 45.71] },
  },
  world: { projection: "mercator", width: 10, grid: 30 },
  pacific: {
    view: [120, -50, -70, 60],
    width: 9,
    territories: {
      across: {
        points: [
          [170, 10],
          [-170, 10],
          [-170, 20],
          [170, 20],
        ],
        label: "Across",
      },
    },
    lines: {
      flight: {
        points: [
          [139.7, 35.7],
          [-122.4, 37.8],
        ],
        geodesic: true,
      },
    },
  },
  centered: {
    center: [12, 42],
    scale: 0.4,
    width: 6,
    rivers: ["Tiber", "Po"],
    land: "#556b2f",
    sea: false,
    coast: "#ccc",
    lakes: false,
  },
};

/** Taken from the map before the globe (473c5821). */
const DIGESTS: Record<string, string> = {
  gaul: "c18e2c8a282a3c4a",
  world: "37237d591aa5a0fb",
  pacific: "98bf31391a9cce17",
  centered: "ec28e83c79046131",
};

void suite("Map before the globe", () => {
  void test("every map drawn before the globe and rotation draws as it did", () => {
    const got = Object.fromEntries(
      Object.entries(BEFORE).map(([name, props]) => [name, digest(map(props))]),
    );
    assert.deepEqual(got, DIGESTS);
  });
});

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function box(m: Mark): Box {
  return transformBox(m.matrix, pathBounds(m.path));
}

function anchors(f: Frame): Readonly<Record<string, Vec>> {
  return f.nodes.get("m")!.anchors;
}

/** Degrees between two points of the sphere. */
function apart(a: Vec, b: Vec): number {
  const u = toUnit(a[0], a[1]);
  const v = toUnit(b[0], b[1]);
  const dot = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  return (Math.acos(Math.max(-1, Math.min(1, dot))) * 180) / Math.PI;
}

/** A small triangle of a territory, east of the prime meridian. */
const TRIANGLE = [
  [0, 0],
  [20, 0],
  [10, 15],
];

void suite("Map: a globe", () => {
  void test("faces its center: the center in the middle, 90 degrees away on the limb, the far side hidden", () => {
    const m = mapProjection({ projection: "globe", center: [20, 0], width: 6 });
    near(m.width, 6);
    near(m.height, 6);
    const [cx, cy] = m.project(20, 0);
    near(cx, 0);
    near(cy, 0);
    const [ex, ey] = m.project(110, 0);
    near(ex, 3);
    near(ey, 0);
    const [nx, ny] = m.project(-50, 90);
    near(nx, 0);
    near(ny, 3);
    assert.equal(m.facing(30, 40), true);
    assert.equal(m.facing(200, 0), false);
    const [lon, lat] = m.unproject(...m.project(50, 30));
    near(lon, 50);
    near(lat, 30);
    // A center lifted north tips the north pole toward you.
    const tipped = mapProjection({
      projection: "globe",
      center: [0, 30],
      width: 6,
    });
    near(tipped.project(0, 90)[1], 3 * Math.cos(Math.PI / 6));
  });

  void test("draws the near side only, inside the disc, and points at a place behind from its edge", () => {
    const f = map({
      projection: "globe",
      center: [20, 0],
      width: 6,
      grid: 30,
      places: { front: [20, 0], back: [190, 10], side: [60, 30] },
      territories: {
        seen: { points: TRIANGLE, label: "Seen" },
        hidden: {
          points: [
            [190, 0],
            [210, 0],
            [200, 15],
          ],
          label: "Hidden",
        },
      },
    });
    assert.deepEqual(errors(f), []);
    for (const key of ["m/sea", "m/land", "m/grid", "m/coast"]) {
      const b = box(mark(f, key));
      assert.ok(Math.max(-b.x0, b.x1, -b.y0, b.y1) <= 3 + 1e-6, key);
    }
    const a = anchors(f);
    near(a.front![0], 0);
    near(a.front![1], 0);
    // Behind: on the limb, the way it lies, so a Connector stops there.
    near(Math.hypot(...a.back!), 3);
    near(Math.hypot(...a.hidden!), 3);
    assert.ok(Math.hypot(...a.side!) < 3);
    // Its name is hidden with it; the one in front is named.
    assert.ok(f.marks.some((x) => x.key.startsWith("m/labels/seen/")));
    assert.ok(!f.marks.some((x) => x.key.startsWith("m/labels/hidden/")));
    // Its fill keeps its mark, empty, so it comes back round as itself.
    assert.equal(mark(f, "m/territories/hidden/fill").path.length, 0);
  });

  void test("sizes itself by width, by scale as a degree's length, or by a view", () => {
    const fit = mapProjection({ projection: "globe", width: 5, height: 4 });
    near(fit.project(90, 0)[0], 2);
    const scaled = mapProjection({
      projection: "globe",
      center: [0, 0],
      scale: 0.05,
      width: 8,
    });
    near(scaled.project(90, 0)[0], 0.05 * (180 / Math.PI));
    // A view turns the globe to its middle and grows it to fill the frame.
    const region = mapProjection({
      projection: "globe",
      view: [-10, 35, 30, 60],
      width: 8,
    });
    near(region.project(10, 47.5)[0], 0);
    near(region.project(10, 47.5)[1], 0);
    // Its widest, the southern corners, meet the frame's sides.
    near(region.project(-10, 35)[0], -4, 1e-6);
    near(region.project(30, 35)[0], 4, 1e-6);
  });

  void test("a line behind the globe is cut at the limb, and drawn on by its length over the sphere", () => {
    const props = {
      projection: "globe",
      center: [0, 0],
      width: 6,
      lines: {
        round: {
          points: [
            [-60, 0],
            [60, 0],
          ],
          geodesic: true,
        },
        half: {
          points: [
            [-60, 0],
            [60, 0],
          ],
          geodesic: true,
          drawn: 0.5,
        },
        back: {
          points: [
            [60, 0],
            [170, 0],
          ],
          geodesic: true,
        },
      },
    };
    const f = map(props);
    assert.deepEqual(errors(f), []);
    const round = box(mark(f, "m/lines/round"));
    near(round.x0, -3 * Math.sin(Math.PI / 3));
    near(round.x1, 3 * Math.sin(Math.PI / 3));
    // Half its length is to the middle of the globe.
    near(box(mark(f, "m/lines/half")).x1, 0, 1e-6);
    // From 60 east round the back, it shows only to the limb.
    const back = box(mark(f, "m/lines/back"));
    near(back.x1, 3, 1e-6);
    near(back.x0, 3 * Math.sin(Math.PI / 3), 1e-6);
  });
});

void suite("Map: territories that turn about a pole", () => {
  void test("a rotation keeps each point's distance from the pole, and a whole turn brings it back", () => {
    const pole: Vec = [30, 10];
    for (const angle of [17, 90, -140]) {
      const turn = rotationAbout(pole, angle);
      for (const p of [
        [80, 20],
        [-120, -45],
        [30, 80],
      ] as Vec[]) {
        const q = fromUnit(turn(toUnit(p[0], p[1])));
        near(apart(q, pole), apart(p, pole), 1e-9);
        near(apart(q, p) > 0 ? 1 : 0, 1);
      }
    }
    const whole = rotationAbout(pole, 360);
    const back = fromUnit(whole(toUnit(80, 20)));
    near(back[0], 80, 1e-9);
    near(back[1], 20, 1e-9);
    // About the north pole, counterclockwise seen from above: east.
    const east = fromUnit(rotationAbout([0, 90], 10)(toUnit(5, 40)));
    near(east[0], 15, 1e-9);
    near(east[1], 40, 1e-9);
  });

  void test("its label and anchor move with it, on a flat map and on the globe", () => {
    const at = (props: Record<string, unknown>, angle: number) =>
      anchors(
        map({
          ...props,
          territories: {
            plate: {
              points: TRIANGLE,
              label: "Plate",
              rotate: { pole: [0, 90], angle },
            },
          },
        }),
      ).plate!;
    const flat = { view: [-60, -30, 60, 30], width: 12 };
    const still = at(flat, 0);
    const moved = at(flat, 30);
    // Turned 30 degrees about the north pole: 30 degrees east, as drawn.
    near(moved[0] - still[0], 30 * (12 / 120), 1e-6);
    near(moved[1], still[1], 1e-6);
    // Angle 0 is the territory where it stands.
    const plain = anchors(
      map({ ...flat, territories: { plate: { points: TRIANGLE } } }),
    ).plate!;
    near(still[0], plain[0], 1e-6);
    near(still[1], plain[1], 1e-6);
    const globe = { projection: "globe", center: [10, 5], width: 6 };
    const g0 = at(globe, 0);
    const g40 = at(globe, 40);
    assert.ok(
      g40[0] > g0[0] + 1,
      `moved from ${g0.join(", ")} to ${g40.join(", ")}`,
    );
    // A Callout reads the same anchor, so it follows the plate.
    const f = run(
      {
        id: "m",
        use: "Map",
        props: {
          ...globe,
          territories: {
            plate: {
              points: TRIANGLE,
              rotate: { pole: [0, 90], angle: 40 },
            },
          },
        },
      },
      {
        id: "c",
        use: "Callouts",
        props: { around: "m", labels: [{ to: "m.plate", text: "plate" }] },
      },
    );
    assert.deepEqual(errors(f), []);
  });

  void test("on a flat map, one turned across the map's edge is drawn on both sides", () => {
    const props = (angle: number) => ({
      width: 12,
      view: [-180, -60, 180, 60],
      territories: {
        plate: {
          points: TRIANGLE,
          label: "Plate",
          rotate: { pole: [0, 90], angle },
        },
      },
    });
    const one = box(mark(map(props(0)), "m/territories/plate/fill"));
    assert.ok(one.x1 - one.x0 < 1);
    // At 170 it spans 170 to 190 degrees east: both edges of the map.
    const f = map(props(170));
    assert.deepEqual(errors(f), []);
    const fill = mark(f, "m/territories/plate/fill");
    assert.equal(fill.path.length, 2);
    const b = box(fill);
    near(b.x0, -6, 1e-6);
    near(b.x1, 6, 1e-6);
    // Its edge stops at the map's edge rather than running along it.
    const edge = box(mark(f, "m/edges/plate/edge"));
    assert.ok(edge.y1 - edge.y0 < 1);
    // Its name goes on its larger side: at 165, the east's, 165 to 180.
    const a = anchors(map(props(165))).plate!;
    assert.ok(a[0] > 5 && a[0] < 6, `anchor at ${a.join(", ")}`);
    // An outline written across 180 degrees, unrotated, is drawn so too.
    const across = map({
      width: 12,
      view: [-180, -60, 180, 60],
      territories: {
        strait: {
          points: [
            [170, 10],
            [-170, 10],
            [-170, 20],
            [170, 20],
          ],
        },
      },
    });
    assert.equal(mark(across, "m/territories/strait/fill").path.length, 2);
  });

  void test("on a flat map, one that holds a pole is closed along the map's bottom or top", () => {
    const ring = [-180, -150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150].map(
      (lon) => [lon, -70],
    );
    const f = map({
      view: [-180, -90, 180, -40],
      width: 12,
      territories: { cap: { points: ring, label: "Cap" } },
    });
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("m")!.box;
    const fill = box(mark(f, "m/territories/cap/fill"));
    near(fill.x0, info.x0, 1e-6);
    near(fill.x1, info.x1, 1e-6);
    near(fill.y0, info.y0, 1e-6);
    near(fill.y1, info.y0 + (info.y1 - info.y0) * (20 / 50), 1e-6);
    // Its edge is the ring alone, a straight line at 70 south.
    const edge = box(mark(f, "m/edges/cap/edge"));
    near(edge.y0, fill.y1, 1e-6);
    // Turned about a point of its rim, its middle swings away from the
    // pole: by 40 degrees, 14 degrees off, it still holds the pole; by
    // 120, 35 degrees off, past its 20 degrees' reach, it does not.
    const turned = (angle: number) =>
      box(
        mark(
          map({
            view: [-180, -90, 180, -40],
            width: 12,
            territories: {
              cap: { points: ring, rotate: { pole: [0, -70], angle } },
            },
          }),
          "m/territories/cap/fill",
        ),
      );
    near(turned(40).y0, info.y0, 1e-6);
    assert.ok(turned(120).y0 > info.y0 + 0.5);
    assert.ok(turned(120).x1 - turned(120).x0 < 11);
    // Mercator, the north: closed along the top.
    const north = map({
      projection: "mercator",
      view: [-180, 40, 180, 85],
      width: 12,
      territories: {
        arctic: {
          points: ring.map(([lon]) => [lon, 70]),
          rotate: { pole: [0, 90], angle: 25 },
        },
      },
    });
    const top = box(mark(north, "m/territories/arctic/fill"));
    const nb = north.nodes.get("m")!.box;
    near(top.y1, nb.y1, 1e-6);
    near(top.x1 - top.x0, nb.x1 - nb.x0, 1e-6);
  });

  void test("says what is wrong with a rotation or a globe, by prop", () => {
    const tri = { points: TRIANGLE };
    const cases: [Record<string, unknown>, RegExp][] = [
      [
        { projection: "orthographic" },
        /prop "projection": "projection" is "equirect" \(the default\), "mercator", or "globe"/,
      ],
      [
        { projection: "globe", center: [0, 95] },
        /prop "center": "center" is \[lon, lat\], the point facing you, and its latitude 95 is past a pole/,
      ],
      [
        { projection: "globe", center: [0, 0], view: [0, 0, 10, 10] },
        /prop "center": give a globe "view": \[west, south, east, north\] or "center": \[lon, lat\], the point facing you, not both/,
      ],
      [
        { territories: { a: { ...tri, rotate: 30 } } },
        /prop "territories\.a\.rotate": a territory's "rotate" is \{"pole": \[lon, lat\], "angle": degrees\}/,
      ],
      [
        { territories: { a: { ...tri, rotate: { pole: [0, 10] } } } },
        /prop "territories\.a\.rotate\.angle": "angle" is degrees, counterclockwise seen from above the pole/,
      ],
      [
        {
          territories: {
            a: { ...tri, rotate: { pole: [0, 10], angle: 5, by: 2 } },
          },
        },
        /prop "territories\.a\.rotate": a territory's "rotate" is/,
      ],
      [
        {
          territories: { a: { ...tri, rotate: { pole: [0, 100], angle: 10 } } },
        },
        /prop "territories\.a\.rotate\.pole": territory "a" turns about the pole \[0, 100\], whose latitude is past 90/,
      ],
    ];
    for (const [props, want] of cases) {
      const got = errors(map(props));
      assert.ok(
        got.some((e) => want.test(e)),
        `${JSON.stringify(props)}: ${got.join(" | ")}`,
      );
    }
  });
});
