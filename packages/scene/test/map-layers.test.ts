import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { keepRenders, memoStats } from "../src/memo.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "test", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

/** Everything node "m" draws and offers, to the last digit, as a digest. */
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

const AFRICA = [
  [-17, 15],
  [-5, 36],
  [10, 37],
  [32, 31],
  [43, 12],
  [51, 11],
  [40, -15],
  [20, -35],
  [12, -5],
  [9, 4],
];

const INDIA = [
  [68, 24],
  [77, 8],
  [88, 22],
  [77, 31],
];

/** Maps of every kind drawn before #217, each as it was drawn. */
export const MAPS: Record<string, Record<string, unknown>> = {
  // A plate moving on a flat world map, across 180°.
  seam: {
    width: 8,
    grid: 30,
    rivers: true,
    territories: {
      africa: {
        points: AFRICA,
        label: "Africa",
        rotate: { pole: [-20, 75], angle: 140 },
      },
    },
    lines: {
      ridge: {
        points: [
          [-30, 60],
          [-15, -50],
        ],
        drawn: 0.6,
      },
    },
    places: { cairo: [31.2, 30] },
  },
  // A globe with every layer, a turned plate, a geodesic and places on
  // both sides.
  globe: {
    projection: "globe",
    center: [40, 15],
    width: 6,
    grid: 15,
    rivers: true,
    territories: {
      india: {
        points: INDIA,
        label: "India",
        rotate: { pole: [30, 0], angle: -30 },
      },
      africa: { points: AFRICA, color: "#a06030", label: "Africa" },
    },
    colors: { india: "gold" },
    lines: {
      flight: { points: ["tokyo", "lima"], geodesic: true, drawn: 0.7 },
    },
    places: { tokyo: [139.7, 35.7], lima: [-77, -12], delhi: [77.2, 28.6] },
  },
  // A globe larger than its frame, its coast stroked apart from the land.
  zoomed: {
    projection: "globe",
    center: [10, 45],
    scale: 0.3,
    width: 6,
    height: 4,
    lakes: false,
    sea: "#123",
    places: { rome: [12.5, 41.9] },
  },
  // A flat map with its layers recolored and turned off.
  plain: {
    view: [-20, -40, 60, 40],
    projection: "mercator",
    width: 7,
    land: "#556b2f",
    coast: false,
    sea: false,
    grid: 10,
    territories: {
      africa: { points: AFRICA, rotate: { pole: [0, 90], angle: 20 } },
    },
  },
};

/** Taken on 73e7cd97, before the world was drawn apart (#217). */
const DIGESTS: Record<string, string> = {
  seam: "076dbd0d2db55a30",
  globe: "8f2464551f4d02f6",
  zoomed: "a6b53158d7ff0f5d",
  plain: "bf6bcbf2d1252bb2",
};

void suite("Map before #217", () => {
  void test("every map draws as it did", () => {
    const got = Object.fromEntries(
      Object.entries(MAPS).map(([name, props]) => [
        name,
        digest(run({ id: "m", use: "Map", props })),
      ]),
    );
    assert.deepEqual(got, DIGESTS);
  });
});

/**
 * A globe with a Dot and Dots at places that face you, and a Connector
 * to one behind.
 */
const DOTTED: SceneNode[] = [
  {
    id: "m",
    use: "Map",
    props: {
      ...MAPS["globe"],
      places: {
        tokyo: [139.7, 35.7],
        lima: [-77, -12],
        delhi: [77.2, 28.6],
        cairo: [31.2, 30],
      },
    },
  },
  {
    id: "here",
    use: "Dot",
    props: { r: 0.1, color: "red" },
    place: { origin: "m.delhi" },
  },
  {
    id: "towns",
    use: "Dots",
    props: {
      around: "m",
      dots: [
        { at: "m.delhi", label: "Delhi" },
        { at: "m.cairo", label: "Cairo" },
      ],
    },
  },
  { id: "to", use: "Connector", props: { from: "here", to: "m.lima" } },
];

void suite("Dots on a globe before #217", () => {
  void test("a Dot and Dots at places facing you draw as they did", () => {
    const f = run(...DOTTED);
    assert.deepEqual(errors(f), []);
    assert.equal(digest(f), "af6a263619577513");
  });
});

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

void suite("Map keeps its world drawn while what is on it moves (#217)", () => {
  const moving = (id: string): SceneNode => ({
    id,
    use: "Map",
    props: {
      ...MAPS["seam"],
      territories: {
        africa: {
          points: AFRICA,
          label: "Africa",
          rotate: { pole: [-20, 75], angle: { $: "a" } },
        },
      },
      lines: {
        ridge: {
          points: [
            [-30, 60],
            [-15, -50],
          ],
          drawn: { $: "a / 90" },
        },
      },
    },
  });
  const at = (node: SceneNode, a: number) =>
    evaluateScene(
      { name: "test", nodes: [node], params: { a: { value: a } }, camera: {} },
      STANDARD_COMPONENTS,
      shaper,
    );

  void test("a turning plate and a line drawn on draw again alone, the world kept", () => {
    const node = moving("w1");
    const drawn = memoStats.partsDrawn;
    const kept = memoStats.partsKept;
    for (const a of [0, 10, 20, 30]) {
      at(node, a);
    }
    // The world's two parts, beneath and over the territories, drawn
    // once, then taken at each angle after.
    assert.equal(memoStats.partsDrawn - drawn, 2);
    assert.equal(memoStats.partsKept - kept, 6);
    // A prop beneath the territories draws that part again, not the other.
    at({ ...node, props: { ...node.props, grid: 15 } }, 30);
    assert.equal(memoStats.partsDrawn - drawn, 3);
  });

  void test("draws each moment as a map drawn whole does, under the same keys", () => {
    const node = moving("w2");
    const frames = (keep: boolean) => {
      keepRenders(keep);
      try {
        return [0, 15, 140, 30].map((a) => {
          const f = at(node, a);
          const info = f.nodes.get("w2")!;
          return {
            marks: f.marks,
            info: [info.box, info.anchors, info.parts],
            issues: f.issues,
          };
        });
      } finally {
        keepRenders(true);
      }
    };
    const whole = frames(false);
    assert.deepEqual(frames(true), whole);
    assert.deepEqual(
      whole[0]!.marks
        .map((m) => m.key)
        .filter((k) => !k.includes("/rivers/") && !k.includes("/labels/")),
      [
        "w2/sea",
        "w2/grid",
        "w2/land",
        "w2/territories/africa/fill",
        "w2/lakes",
        "w2/coast",
        "w2/edges/africa/edge",
        "w2/lines/ridge",
        "w2/~courses/ridge",
      ],
    );
  });

  void test("its cost is told by part, the world apart from what moves", () => {
    const costs = at(moving("w3"), 20).renders!.get("w3")!;
    const frame = ["projection", "center", "view", "width", "height"];
    assert.deepEqual(
      costs.map((c) => [
        c.part,
        c.props === undefined ? undefined : [...c.props].sort(),
      ]),
      [
        [undefined, undefined],
        ["under", [...frame, "sea", "land", "grid"].sort()],
        ["over", [...frame, "sea", "coast", "lakes", "rivers"].sort()],
      ],
    );
    // The world is most of the drawing; what moves, a few thousand numbers.
    assert.ok(costs[0]!.size < 5000, String(costs[0]!.size));
    assert.ok(costs[1]!.size + costs[2]!.size > 200_000);
  });
});

/** The opacity of every mark of a node. */
function opacities(f: Frame, id: string): number[] {
  return f.marks
    .filter((m) => m.key.startsWith(`${id}/`))
    .map((m) => m.opacity);
}

void suite("a node at a place behind the globe (#217)", () => {
  const globe = (lon: number, ...nodes: SceneNode[]) =>
    run(
      {
        id: "m",
        use: "Map",
        props: {
          projection: "globe",
          width: 6,
          center: [lon, 20],
          territories: { india: { points: INDIA, label: "India" } },
          places: {
            lima: [-77, -12],
            delhi: [77.2, 28.6],
            nauru: [166.9, -0.5],
          },
        },
      },
      ...nodes,
    );
  const dot = (
    id: string,
    place: NonNullable<SceneNode["place"]>,
  ): SceneNode => ({
    id,
    use: "Dot",
    props: { r: 0.1, color: "red" },
    place,
  });

  void test("the map says which anchors do not wholly show, and a flat map none", () => {
    const shown = globe(80).nodes.get("m")!.shown!;
    // Lima lies behind, Delhi faces you, and Nauru, 87° away, is at the edge.
    assert.equal(shown["lima"], 0);
    assert.equal(shown["delhi"], undefined);
    assert.ok(
      shown["nauru"]! > 0 && shown["nauru"]! < 1,
      String(shown["nauru"]),
    );
    // India behind the globe, its anchor on the edge.
    assert.equal(globe(-110).nodes.get("m")!.shown!["india"], 0);
    const flat = run({ id: "m", use: "Map", props: MAPS["seam"]! });
    assert.equal(flat.nodes.get("m")!.shown, undefined);
  });

  void test("a node placed at a hidden place is hidden, by origin or by a point it reads", () => {
    const f = globe(
      80,
      dot("a", { origin: "m.lima" }),
      dot("b", { center: { $: "@m.lima" } }),
      dot("c", { origin: { $: "@m.lima + [0, 0.3]" } }),
      dot("d", { origin: "m.delhi" }),
      dot("e", { origin: "m.india" }),
    );
    assert.deepEqual(errors(f), []);
    for (const id of ["a", "b", "c"]) {
      assert.ok(opacities(f, id).length > 0, id);
      assert.ok(
        opacities(f, id).every((o) => o === 0),
        `${id}: ${opacities(f, id).join(", ")}`,
      );
    }
    assert.ok(opacities(f, "d").every((o) => o === 1));
    assert.ok(opacities(f, "e").every((o) => o === 1));
    // Turned away, India takes its Dot with it.
    const away = globe(-110, dot("e", { origin: "m.india" }));
    assert.ok(opacities(away, "e").every((o) => o === 0));
  });

  void test("fades as the globe turns its place over the edge, and comes back", () => {
    // Delhi, 77° east, passes over the western edge as the center goes
    // east of 172°.
    const seen = [150, 168, 172, 174, 176, 178, 180, 200, 80].map(
      (lon) => opacities(globe(lon, dot("d", { origin: "m.delhi" })), "d")[0]!,
    );
    assert.equal(seen[0], 1);
    for (let i = 1; i < 7; i++) {
      assert.ok(seen[i]! <= seen[i - 1]!, seen.join(", "));
    }
    assert.ok(
      seen.slice(1, 6).some((o) => o > 0 && o < 1),
      seen.join(", "),
    );
    assert.equal(seen[6], 0);
    assert.equal(seen[7], 0);
    assert.equal(seen[8], 1);
  });

  void test("Dots fade a dot at a hidden place, whose label takes no room from the others", () => {
    const dots = (list: object[]): SceneNode => ({
      id: "towns",
      use: "Dots",
      props: { around: "m", dots: list },
    });
    const delhi = { at: "m.delhi", label: "Delhi" };
    const lima = { at: "m.lima", label: "Lima" };
    const both = globe(80, dots([delhi, lima]));
    const alone = globe(80, dots([delhi]));
    assert.deepEqual(errors(both), []);
    const lim = both.marks.filter((m) => m.key.startsWith("towns/Lima/"));
    assert.ok(lim.length > 0);
    assert.ok(lim.every((m) => m.opacity === 0));
    const of = (f: Frame) =>
      f.marks.filter((m) => m.key.startsWith("towns/Delhi/"));
    assert.deepEqual(of(both), of(alone));
    assert.ok(of(both).every((m) => m.opacity === 1));
  });
});
