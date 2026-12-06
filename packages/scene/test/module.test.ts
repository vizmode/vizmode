import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import { apply } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { portOf, portRoute } from "../src/module.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(...nodes: SceneNode[]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

const api: SceneNode = {
  id: "api",
  use: "Module",
  props: {
    label: "API",
    ports: { left: ["http"], right: ["sql"], bottom: ["metrics"] },
  },
  place: { at: "center" },
};

const db: SceneNode = {
  id: "db",
  use: "Module",
  props: { label: "Postgres", ports: { left: ["sql"] } },
  place: { at: "right", margin: 1 },
};

/** A mark's points in scene space, in order. */
function points(f: Frame, key: string): Vec[] {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no ${key}`);
  const out: Vec[] = [];
  for (const sub of m.path) {
    for (let i = 0; i < sub.pts.length; i += 2) {
      out.push(apply(m.matrix, sub.pts[i]!, sub.pts[i + 1]!));
    }
  }
  return out;
}

void suite("Module", () => {
  void test("each port is a part across its side, facing out of it", () => {
    const f = run(api);
    assert.deepEqual(errors(f), []);
    const info = f.nodes.get("api")!;
    const face = (name: string) => portOf(info.box, info.parts[name]!)?.dir;
    assert.deepEqual(face("http"), [-1, 0]);
    assert.deepEqual(face("sql"), [1, 0]);
    assert.deepEqual(face("metrics"), [0, -1]);
  });

  void test("a part inside its node, or across the whole of it, is no port", () => {
    const node = { x0: 0, y0: 0, x1: 4, y1: 2 };
    assert.equal(portOf(node, { x0: 1, y0: 0.5, x1: 2, y1: 1 }), undefined);
    // A line of code runs across the panel from edge to edge.
    assert.equal(portOf(node, { x0: 0, y0: 1, x1: 4, y1: 1.3 }), undefined);
    assert.equal(
      portOf(node, { x0: -0.1, y0: 1, x1: 4.1, y1: 1.3 }),
      undefined,
    );
  });

  void test("a Connector meets a port head on, and leaves one straight out", () => {
    const f = run(api, db, {
      id: "c",
      use: "Connector",
      props: { from: "api.sql", to: "db.sql" },
    });
    assert.deepEqual(errors(f), []);
    const shaft = points(f, "c/arrow/shaft");
    const a = shaft[0]!;
    const b = shaft[1]!;
    const sql = f.nodes.get("api")!.parts.sql!;
    assert.ok(Math.abs(a[1] - (sql.y0 + sql.y1) / 2) < 1e-6, "level with it");
    assert.ok(a[0] >= sql.x1 - 1e-6, "from its outer edge");
    assert.ok(Math.abs(b[1] - a[1]) < 1e-6 && b[0] > a[0], "straight out");
    // The head points into the target port, along its normal.
    const head = points(f, "c/arrow/head");
    const tip = head[0]!;
    const target = f.nodes.get("db")!.parts.sql!;
    assert.ok(Math.abs(tip[1] - (target.y0 + target.y1) / 2) < 1e-6);
    assert.ok(tip[0] <= target.x0 + 1e-6 && tip[0] > target.x0 - 0.2);
  });

  void test("a route between ports that face away from each other goes around", () => {
    const route = portRoute(
      { x0: 0, y0: 0, x1: 1, y1: 1 },
      { at: [0, 0.5], dir: [-1, 0] },
      { x0: 3, y0: 0, x1: 4, y1: 1 },
      { at: [4, 0.5], dir: [1, 0] },
    );
    // Out left of the first, round, and in from the right of the second.
    assert.ok(route[1]![0] < 0);
    assert.ok(route.at(-2)![0] > 4);
    for (let k = 1; k < route.length; k++) {
      const [x0, y0] = route[k - 1]!;
      const [x1, y1] = route[k]!;
      assert.ok(x0 === x1 || y0 === y1, "along the axes");
    }
  });

  void test("ports must be named once", () => {
    const f = run({
      id: "m",
      use: "Module",
      props: { label: "x", ports: { left: ["a"], right: ["a"] } },
    });
    assert.deepEqual(errors(f), [
      'node "m": prop "ports.right[0]": two ports are named "a"; give each its own name',
    ]);
  });

  void test("a Graph's edges end on the ports they name", () => {
    const nodes: SceneNode[] = [
      {
        id: "lb",
        use: "Module",
        props: { label: "LB", ports: { bottom: ["out"] } },
      },
      {
        id: "app",
        use: "Module",
        props: { label: "App", ports: { top: ["in"], right: ["side"] } },
      },
      {
        id: "g",
        use: "Graph",
        props: { items: ["lb", "app"], edges: ["lb.out->app.in"] },
      },
    ];
    const f = run(...nodes);
    assert.deepEqual(errors(f), []);
    const shaft = points(f, "g/lb.out->app.in/shaft");
    const out = f.nodes.get("lb")!.parts.out!;
    assert.ok(Math.abs(shaft[0]![0] - (out.x0 + out.x1) / 2) < 1e-6);
    assert.ok(shaft[0]![1] <= out.y0 + 1e-6 && shaft[0]![1] > out.y0 - 0.15);
    const tip = points(f, "g/lb.out->app.in/head")[0]!;
    const into = f.nodes.get("app")!.parts.in!;
    assert.ok(Math.abs(tip[0] - (into.x0 + into.x1) / 2) < 1e-6);
    const missing = run(...nodes.slice(0, 2), {
      ...nodes[2]!,
      props: { items: ["lb", "app"], edges: ["lb.out->app.inn"] },
    });
    assert.match(
      errors(missing).join("\n"),
      /edge "lb.out->app.inn" ends on "app.inn", but "app" has no part "inn" \(did you mean "in"\?\)/,
    );
  });
});
