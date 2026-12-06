import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { component, z } from "../src/component.ts";
import type { RenderContext } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { RenderError } from "../src/flatten.ts";
import type { Vec } from "../src/geometry.ts";
import { formatIssue } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import { blob, blobOutline, scatter } from "../src/organic.ts";
import { pathBounds } from "../src/path.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS, circle } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], library = STANDARD_COMPONENTS): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, library, shaper);
}

function issues(f: Frame, severity: "error" | "warning"): string[] {
  return f.issues.filter((i) => i.severity === severity).map(formatIssue);
}

function inEllipse(p: Vec, rx: number, ry: number, at: Vec = [0, 0]): number {
  return ((p[0] - at[0]) / rx) ** 2 + ((p[1] - at[1]) / ry) ** 2;
}

function closest(points: readonly Vec[]): number {
  let best = Infinity;
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      best = Math.min(
        best,
        Math.hypot(
          points[i]![0] - points[j]![0],
          points[i]![1] - points[j]![1],
        ),
      );
    }
  }
  return best;
}

/** The center of a scattered dot's mark. */
function center(f: Frame, key: string): Vec {
  const m = f.marks.find((x) => x.key === key)!;
  const b = pathBounds(m.path);
  return [(b.x0 + b.x1) / 2 + m.matrix[4], (b.y0 + b.y1) / 2 + m.matrix[5]];
}

void suite("blob", () => {
  void test("stays within its wobble of the ellipse, the same for the same seed", () => {
    const pts = blobOutline(3, 2, { seed: 7, wobble: 0.2, points: 64 });
    assert.equal(pts.length, 64);
    for (const p of pts) {
      const r = Math.sqrt(inEllipse(p, 3, 2));
      assert.ok(r >= 0.8 - 1e-9 && r <= 1.2 + 1e-9, `radius ${r}`);
    }
    assert.deepEqual(
      blobOutline(3, 2, { seed: 7, wobble: 0.2, points: 64 }),
      pts,
    );
    assert.notDeepEqual(
      blobOutline(3, 2, { seed: 8, wobble: 0.2, points: 64 }),
      pts,
    );
    // No wobble is the ellipse itself.
    for (const p of blobOutline(3, 2, { wobble: 0 })) {
      assert.ok(Math.abs(inEllipse(p, 3, 2) - 1) < 1e-9);
    }
  });

  void test("is a closed path element that takes paint and placement", () => {
    const el = blob(2, 1, { key: "cell", fill: "teal", at: [1, 0] });
    assert.equal(el.kind, "path");
    assert.equal(el.key, "cell");
    assert.deepEqual(el.at, [1, 0]);
    assert.ok(typeof el.d !== "string" && el.d[0]!.closed);
  });

  void test("refuses sizes and wobbles it cannot draw, saying what it takes", () => {
    assert.throws(
      () => blob(0, 1),
      (e: Error) =>
        e instanceof RenderError &&
        /rx and ry must be positive/.test(e.message),
    );
    assert.throws(
      () => blob(1, 1, { wobble: 1.5 }),
      /wobble is a fraction of the radius/,
    );
  });
});

void suite("scatter", () => {
  void test("puts every point inside the area, clear of what it avoids, by the margin", () => {
    const pts = scatter(
      40,
      { rx: 4, ry: 3 },
      {
        avoid: [{ rx: 1, ry: 1, at: [1, 0] }],
        margin: 0.2,
        seed: 3,
      },
    );
    assert.equal(pts.length, 40);
    for (const p of pts) {
      assert.ok(
        inEllipse(p, 4, 3) < 1,
        `${p.join(", ")} is inside the ellipse`,
      );
      assert.ok(
        Math.hypot(p[0] - 1, p[1]) > 1.2 - 0.02,
        `${p.join(", ")} clears the hole`,
      );
    }
  });

  void test("is deterministic, keeps its points as n grows, and moves with its area", () => {
    const a = scatter(12, { rx: 3, ry: 2 }, { seed: 5 });
    assert.deepEqual(scatter(12, { rx: 3, ry: 2 }, { seed: 5 }), a);
    assert.deepEqual(
      scatter(20, { rx: 3, ry: 2 }, { seed: 5 }).slice(0, 12),
      a,
    );
    const moved = scatter(12, { rx: 3, ry: 2, at: [5, -1] }, { seed: 5 });
    moved.forEach((p, i) => {
      assert.ok(Math.abs(p[0] - a[i]![0] - 5) < 1e-9);
      assert.ok(Math.abs(p[1] - a[i]![1] + 1) < 1e-9);
    });
    assert.notDeepEqual(scatter(12, { rx: 3, ry: 2 }, { seed: 6 }), a);
  });

  void test("spreads points evenly rather than in clumps", () => {
    const pts = scatter(30, { rx: 3, ry: 3 }, { seed: 1 });
    // Thirty points over an area of 28 would sit about 1 apart on a
    // grid; best-candidate sampling keeps the closest pair over a third
    // of that, where uniform random points crowd much closer.
    assert.ok(closest(pts) > 0.35, `closest pair ${closest(pts)}`);
  });

  void test("keeps a spacing, and gives fewer points when no more fit", () => {
    const pts = scatter(50, { rx: 1, ry: 1 }, { spacing: 0.8, seed: 2 });
    assert.ok(pts.length < 50 && pts.length > 2, `${pts.length} points`);
    assert.ok(closest(pts) >= 0.8);
  });

  void test("fills polygons and closed shapes, with their placement", () => {
    const square: Vec[] = [
      [0, 0],
      [2, 0],
      [2, 2],
      [0, 2],
    ];
    for (const p of scatter(10, square, { seed: 1 })) {
      assert.ok(p[0] > 0 && p[0] < 2 && p[1] > 0 && p[1] < 2);
    }
    for (const p of scatter(10, circle(1, { at: [10, 0] }), { seed: 1 })) {
      assert.ok(Math.hypot(p[0] - 10, p[1]) < 1);
    }
  });

  void test("names what it cannot take as an area", () => {
    assert.throws(
      () => scatter(3, "cell" as never),
      /scatter: the area to scatter inside is not an area; give \{rx, ry, at\?\}/,
    );
    assert.throws(() => scatter(2.5, { rx: 1, ry: 1 }), /n is how many points/);
  });
});

void suite("Blob and Scatter", () => {
  const cell: SceneNode[] = [
    {
      id: "cell",
      use: "Blob",
      props: { rx: 4, ry: 2.6, seed: 2, fill: "#1d2e33", color: "teal" },
    },
    {
      id: "nucleus",
      use: "Blob",
      props: { rx: 1.2, ry: 1, fill: "#30295e" },
      place: { origin: [-1.2, 0.3] },
    },
  ];

  void test("scatters dots through a node's shape, clear of the nodes it avoids", () => {
    const f = run([
      ...cell,
      {
        id: "ribo",
        use: "Scatter",
        props: { inside: "cell", avoid: ["nucleus"], n: 25, r: 0.05 },
      },
    ]);
    assert.deepEqual(issues(f, "error"), []);
    const dots = f.marks.filter((m) => m.node === "ribo");
    assert.equal(dots.length, 25);
    assert.equal(dots[3]!.key, "ribo/d3");
    for (let i = 0; i < 25; i++) {
      const p = center(f, `ribo/d${i}`);
      assert.ok(
        inEllipse(p, 4 * 1.1, 2.6 * 1.1) < 1,
        `${p.join(", ")} is in the cell`,
      );
      assert.ok(
        inEllipse(p, 1.2 * 0.9, 0.9, [-1.2, 0.3]) > 1,
        `${p.join(", ")} clears the nucleus`,
      );
    }
  });

  void test("scatters in a part of a node, by its keyed element", () => {
    const Organelle = component({
      props: z.object({}),
      render: () => [
        circle(2, { key: "body", fill: "gray-dark" }),
        circle(0.6, { key: "core", at: [1, 0], fill: "orange" }),
      ],
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Organelle", Organelle]]);
    const f = run(
      [
        { id: "o", use: "Organelle", props: {} },
        { id: "s", use: "Scatter", props: { inside: "o.core", n: 6, r: 0.04 } },
      ],
      library,
    );
    assert.deepEqual(issues(f, "error"), []);
    for (let i = 0; i < 6; i++) {
      const p = center(f, `s/d${i}`);
      assert.ok(
        Math.hypot(p[0] - 1, p[1]) < 0.6,
        `${p.join(", ")} is in the core`,
      );
    }
  });

  void test("warns, naming the prop, when fewer dots fit than asked for", () => {
    const f = run([
      ...cell,
      {
        id: "ribo",
        use: "Scatter",
        props: { inside: "nucleus", n: 40, spacing: 0.6 },
      },
    ]);
    const [w] = issues(f, "warning").filter((m) => m.includes("ribo"));
    assert.match(
      w ?? "",
      /node "ribo": prop "n": only \d+ of 40 dots fit inside "nucleus" at margin 0\.11 and spacing 0\.6; lower n, spacing or margin/,
    );
  });

  void test("names an unknown node as any node prop does", () => {
    const f = run([
      ...cell,
      { id: "ribo", use: "Scatter", props: { inside: "cel" } },
    ]);
    assert.match(
      issues(f, "error").join("\n"),
      /node "ribo": prop "inside": names node "cel", but there is no such node \(did you mean "cell"\?\)/,
    );
  });

  void test("gives a component another node's paint, in scene space", () => {
    let seen: ReturnType<RenderContext["shapeOf"]>;
    const Probe = component({
      props: z.object({ of: z.string() }),
      nodeProps: ["of"],
      render: (p, ctx) => {
        seen = ctx.shapeOf(p.of);
        return null;
      },
    });
    const library = new Map([...STANDARD_COMPONENTS, ["Probe", Probe]]);
    run(
      [...cell, { id: "probe", use: "Probe", props: { of: "nucleus" } }],
      library,
    );
    assert.equal(seen!.kind, "painted");
    const box = seen!.regions[0]!.box;
    assert.ok(
      Math.abs((box.x0 + box.x1) / 2 + 1.2) < 0.2,
      "it is where the nucleus was placed",
    );
  });
});
