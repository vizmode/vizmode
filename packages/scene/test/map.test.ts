import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { parseColor } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE } from "../src/std.ts";
import { mapProjection } from "../src/map-frame.ts";
import { foldBeat } from "../src/beat.ts";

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

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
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

/** France and its neighbors, 12 degrees across on an 8 by 6 map. */
const GAUL = { view: [-5, 42, 9, 52], width: 8, height: 6 };

const ARVERNI = [
  [2, 44.6],
  [3.6, 44.4],
  [4, 45.2],
  [3.7, 46],
  [2.8, 46.2],
];

void suite("Map", () => {
  void test("frames a view, its land clipped to the frame it fills", () => {
    const f = map(GAUL);
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("m")!;
    near(info.box.x1 - info.box.x0, 8);
    near(info.box.y1 - info.box.y0, 6);
    const land = box(mark(f, "m/land"));
    assert.ok(land.x0 >= -4 - 1e-9 && land.x1 <= 4 + 1e-9);
    assert.ok(land.y0 >= -3 - 1e-9 && land.y1 <= 3 + 1e-9);
    // France fills most of the frame; the coast is drawn over it.
    assert.ok(land.x1 - land.x0 > 7.9);
    assert.ok(mark(f, "m/coast").path.length > 0);
    assert.deepEqual(mark(f, "m/sea").fill, parseColor("#16202a"));
  });

  void test("places points by longitude and latitude, true to scale at the middle", () => {
    // Centered on 2E 47N at a unit a degree of latitude: a degree of
    // longitude there is cos 47 as long.
    const f = map({
      center: [2, 47],
      scale: 1,
      width: 8,
      places: { paris: [2.35, 48.86], here: [2, 47] },
    });
    assert.deepEqual(errors(f), []);
    const anchors = f.nodes.get("m")!.anchors;
    near(anchors.here![0], 0);
    near(anchors.here![1], 0);
    near(anchors.paris![0], 0.35 * Math.cos((47 * Math.PI) / 180));
    near(anchors.paris![1], 1.86);
    // Mercator stretches latitude away from the middle.
    const merc = run({
      id: "m",
      use: "Map",
      props: {
        center: [2, 47],
        scale: 1,
        projection: "mercator",
        places: { north: [2, 52] },
      },
    });
    assert.ok(merc.nodes.get("m")!.anchors.north![1] > 5);
  });

  void test("draws territories by name, recolored by colors, for focus and pulse", () => {
    const f = map({
      ...GAUL,
      territories: {
        arverni: { points: ARVERNI, label: "Arverni" },
        aedui: {
          points: [
            [3.2, 46.3],
            [4.3, 46],
            [5, 46.5],
            [4.9, 47.4],
          ],
        },
      },
      colors: { aedui: "gold" },
    });
    assert.deepEqual(errors(f), []);
    const fill = mark(f, "m/territories/arverni/fill");
    assert.deepEqual(fill.fill, parseColor("gray"));
    assert.equal(fill.opacity, 0.45);
    assert.deepEqual(
      mark(f, "m/territories/aedui/fill").fill,
      parseColor("gold"),
    );
    assert.deepEqual(mark(f, "m/edges/aedui/edge").stroke, parseColor("gold"));
    assert.ok(f.marks.some((m) => m.key.startsWith("m/labels/arverni/label/")));
    // A part and an anchor by name: its box, and its middle.
    const info = f.nodes.get("m")!;
    const part = info.parts.arverni!;
    const a = info.anchors.arverni!;
    assert.ok(
      a[0] > part.x0 && a[0] < part.x1 && a[1] > part.y0 && a[1] < part.y1,
    );
    // The coast draws between a territory's fill and its edge.
    const order = f.marks.map((m) => m.key);
    assert.ok(
      order.indexOf("m/territories/arverni/fill") < order.indexOf("m/coast"),
    );
    assert.ok(order.indexOf("m/coast") < order.indexOf("m/edges/arverni/edge"));
  });

  void test("keeps territories' names clear of each other and of places", () => {
    // Two tribes side by side, whose middles are closer than their
    // names are long, and a town at one's middle.
    const f = map({
      view: [-2, 44, 8, 52],
      width: 8,
      height: 6,
      territories: {
        carnutes: {
          points: [
            [0.8, 47.7],
            [2.6, 47.7],
            [2.6, 48.4],
            [1.8, 48.9],
            [0.8, 48.6],
          ],
          label: "Carnutes",
        },
        senones: {
          points: [
            [2.7, 47.7],
            [4, 47.8],
            [4.2, 48.5],
            [3.2, 48.8],
            [2.7, 48.4],
          ],
          label: "Senones",
        },
      },
      places: { agedincum: [3.4, 48.2] },
    });
    assert.deepEqual(errors(f), []);
    const label = (name: string) =>
      f.marks
        .filter((m) => m.key.startsWith(`m/labels/${name}/label/`))
        .map(box)
        .reduce((a, b) => ({
          x0: Math.min(a.x0, b.x0),
          y0: Math.min(a.y0, b.y0),
          x1: Math.max(a.x1, b.x1),
          y1: Math.max(a.y1, b.y1),
        }));
    const a = label("carnutes");
    const b = label("senones");
    assert.ok(
      a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0,
      "the two names do not overlap",
    );
    const town = f.nodes.get("m")!.anchors.agedincum!;
    assert.ok(
      town[1] < b.y0 || town[1] > b.y1 || town[0] < b.x0 || town[0] > b.x1,
      "Senones keeps off the town's dot",
    );
    assert.ok(!warnings(f).some((w) => w.includes("overlaps")));
  });

  void test("says what is wrong with its props, in the author's terms", () => {
    assert.match(
      errors(map({ center: [2, 47] })).join("\n"),
      /"center" needs "scale", how long a degree of latitude is/,
    );
    assert.match(
      errors(map({ ...GAUL, center: [2, 47], scale: 1 })).join("\n"),
      /give "view": \[west, south, east, north\] or "center" with "scale", not both/,
    );
    assert.match(
      errors(map({ view: [0, 50, 10, 40] })).join("\n"),
      /its north 40 is not above its south 50/,
    );
    assert.match(
      errors(map({ view: [-180, -90, 180, 90], projection: "mercator" })).join(
        "\n",
      ),
      /a Mercator map reaches 85 degrees north and south at most/,
    );
    assert.match(
      errors(
        map({ ...GAUL, territories: { coast: { points: ARVERNI } } }),
      ).join("\n"),
      /"coast" names a piece the map draws itself/,
    );
    const w = warnings(
      map({
        ...GAUL,
        territories: { arverni: { points: ARVERNI } },
        colors: { arvreni: "gold" },
        places: { rome: [12.5, 41.9], jonestown: [7.5, 59.9] },
      }),
    ).join("\n");
    assert.match(
      w,
      /"colors" names "arvreni", which is not a territory \(did you mean "arverni"\?\)/,
    );
    assert.match(w, /places "rome", "jonestown" lie outside the map's view/);
  });

  void test("draws rivers by name, and says which it lacks", () => {
    const f = map({ ...GAUL, rivers: ["Loire", "rhone", "Dordogne"] });
    assert.ok(mark(f, "m/rivers/Loire").path.length > 0);
    assert.ok(mark(f, "m/rivers/Rhône").path.length > 0);
    assert.match(
      warnings(f).join("\n"),
      /no river "Dordogne" in the bundled rivers, which have the larger ones only/,
    );
    // All of them that the scale shows.
    const all = map({ ...GAUL, rivers: true });
    assert.ok(
      all.marks.filter((m) => m.key.startsWith("m/rivers/")).length >= 4,
    );
  });

  void test("crosses 180 degrees, drawing both sides", () => {
    // Fiji and its neighbors straddle the antimeridian.
    const f = map({ view: [170, -25, -170, -10], width: 8 });
    assert.deepEqual(errors(f), []);
    const land = box(mark(f, "m/land"));
    assert.ok(land.x0 < -1 && land.x1 > 1, "land on both sides of the middle");
  });

  void test("keeps its routes, clipped to the frame", () => {
    const f = map({
      ...GAUL,
      lines: {
        march: {
          points: [
            [4.8, 45.7],
            [3.3, 48.2],
            [20, 48],
          ],
          dash: [0.1, 0.1],
        },
      },
    });
    const route = box(mark(f, "m/lines/march"));
    near(route.x1, 4, 1e-9);
    assert.deepEqual(mark(f, "m/lines/march").dash, [0.1, 0.1]);
  });
});

void suite("Map's projection, for components that draw over a map", () => {
  void test("mapProjection puts a place where the map draws it, and unprojects it back", () => {
    for (const projection of ["equirect", "mercator"]) {
      const places: Record<string, [number, number]> = {
        paris: [2.35, 48.86],
        lyon: [4.84, 45.76],
      };
      const props = { ...GAUL, projection, places };
      const f = map(props);
      const m = mapProjection(props);
      for (const [name, [lon, lat]] of Object.entries(places)) {
        const at = m.project(lon, lat);
        const anchor = f.nodes.get("m")!.anchors[name]!;
        near(at[0], anchor[0], 1e-9);
        near(at[1], anchor[1], 1e-9);
        const back = m.unproject(at[0], at[1]);
        near(back[0], lon, 1e-9);
        near(back[1], lat, 1e-9);
      }
      near(m.width, 8);
      near(m.height, 6, 1e-9);
    }
    assert.equal(VIZMODE_MODULE.mapProjection, mapProjection);
  });

  void test("a view across 180 degrees centers the Pacific, both sides of it in the frame", () => {
    const props = { view: [110, -50, -70, 60], width: 10 };
    assert.deepEqual(errors(map(props)), []);
    const m = mapProjection(props);
    // East of 180 lies right of west of it, as on a Pacific map.
    const tokyo = m.project(139.7, 35.7);
    const honolulu = m.project(-157.9, 21.3);
    const lima = m.project(-77, -12);
    assert.ok(tokyo[0] < honolulu[0] && honolulu[0] < lima[0]);
    for (const [x, y] of [tokyo, honolulu, lima]) {
      assert.ok(Math.abs(x) < 5 && Math.abs(y) < m.height / 2);
    }
    near(m.unproject(honolulu[0], honolulu[1])[0], -157.9, 1e-9);
    // A center at 180 does the same.
    const c = mapProjection({ center: [180, 0], scale: 0.05, width: 10 });
    near(c.project(-170, 0)[0], -c.project(170, 0)[0], 1e-9);
  });
});

void suite("Map's keyed props, edited by name", () => {
  const start: SceneNode = {
    id: "m",
    use: "Map",
    props: {
      ...GAUL,
      places: { paris: [2.35, 48.86], lyon: [4.84, 45.76] },
      lines: {
        north: { points: ["lyon", "paris"] },
        south: {
          points: [
            [4.8, 45.7],
            [3, 43.6],
          ],
        },
      },
      territories: { arverni: { points: ARVERNI, label: "Arverni" } },
    },
  };
  const fold = (props: Record<string, unknown>) =>
    foldBeat(
      { name: "s", nodes: [start], params: {}, camera: {} },
      { script: [{ say: "Changes." }, { set: "m", props }] },
      STANDARD_COMPONENTS,
    );

  void test("add and drop change lines, places and territories by name, keeping the rest", () => {
    const folded = fold({
      lines: {
        add: { west: { points: ["paris", [-1.5, 47.2]] } },
        drop: ["south"],
      },
      places: { add: { lyon: [4.85, 45.75], nantes: [-1.55, 47.22] } },
      territories: { drop: ["arverni"] },
      colors: { add: { arverni: "gold" } },
    });
    assert.deepEqual(folded.issues, []);
    const p = folded.end.nodes[0]!.props as Record<
      string,
      Record<string, unknown>
    >;
    assert.deepEqual(Object.keys(p.lines!), ["north", "west"]);
    assert.deepEqual(p.places, {
      paris: [2.35, 48.86],
      lyon: [4.85, 45.75],
      nantes: [-1.55, 47.22],
    });
    assert.deepEqual(p.territories, {});
    assert.deepEqual(p.colors, { arverni: "gold" });
    const f = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(errors(f), []);
    assert.ok(f.marks.some((m) => m.key.startsWith("m/lines/west")));
    assert.ok(!f.marks.some((m) => m.key.startsWith("m/lines/south")));
  });

  void test("a drop of a name that is not there says which names there are", () => {
    const folded = fold({ lines: { drop: ["sout"] } });
    assert.match(
      folded.issues.map((i) => i.message).join("\n"),
      /"drop" names "sout", but "lines" has no entry so named \(did you mean "south"\?\); its names are "north", "south"/,
    );
  });
});
