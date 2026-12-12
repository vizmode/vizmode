import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import { Circuit, circuitLayout } from "../src/circuit.ts";
import { STUB } from "../src/circuit-route.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import { FAINT_CONTRAST } from "../src/contrast.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { apply, transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds, pointAt } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const U = 1.5;

/** A battery, a switch and a lamp in one loop, with its current. */
function flashlight(over: Record<string, unknown> = {}) {
  return {
    parts: [
      { name: "B1", kind: "battery", at: [0, 0], dir: "up", label: "3 V" },
      { name: "S1", kind: "switch", at: [2, 1], closed: 1 },
      { name: "L1", kind: "lamp", at: [4, 0], dir: "down", glow: 1 },
    ],
    wires: [
      ["B1.+", "S1.a"],
      ["S1.b", "L1.a"],
      ["L1.b", "B1.-"],
    ],
    currents: [{ through: ["B1", "S1", "L1"], charge: 0 }],
    ...over,
  };
}

/** Two resistors in series, tapped between them, and grounded. */
const DIVIDER = {
  parts: [
    { name: "V", kind: "battery", at: [0, 0.5], dir: "up" },
    { name: "R1", kind: "resistor", at: [3, 1], dir: "down" },
    { name: "R2", kind: "resistor", at: [3, 0], dir: "down" },
    { name: "out", kind: "terminal", at: [5, 0.5] },
    { name: "G", kind: "ground", at: [3, -1.25] },
  ],
  wires: [
    ["V.+", "R1.a"],
    ["R2.b", "V.-"],
    ["R1.b", "out"],
    ["R2.b", "G"],
  ],
};

/** The routes, junctions and paths a circuit's props make. */
function geometry(props: unknown): ReturnType<typeof circuitLayout> {
  return circuitLayout(Circuit.props.parse(props));
}

function scene(nodes: SceneNode[], params: Scene["params"] = {}): Scene {
  return { name: "t", nodes, params, camera: {} };
}

function draw(props: Record<string, unknown>, extra: SceneNode[] = []): Frame {
  return evaluateScene(
    scene([{ id: "c", use: "Circuit", props }, ...extra]),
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

function keyed(f: Frame, path: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === `c/${path}` || m.key.startsWith(`c/${path}/`),
  );
}

function boxOf(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** The centers of a current's charges, in scene units. */
function charges(f: Frame, current = "current1"): Vec[] {
  const m = keyed(f, `${current}/charges`)[0];
  if (m === undefined) {
    return [];
  }
  return m.path.map((sub) => {
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < sub.pts.length; i += 2) {
      x0 = Math.min(x0, sub.pts[i]!);
      x1 = Math.max(x1, sub.pts[i]!);
      y0 = Math.min(y0, sub.pts[i + 1]!);
      y1 = Math.max(y1, sub.pts[i + 1]!);
    }
    return apply(m.matrix, (x0 + x1) / 2, (y0 + y1) / 2);
  });
}

function near(a: number, b: number, eps = 1e-6): void {
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
}

const KINDS = [
  "battery",
  "cell",
  "resistor",
  "capacitor",
  "inductor",
  "lamp",
  "switch",
  "diode",
  "led",
  "meter",
  "npn",
  "pnp",
  "nmos",
  "pmos",
  "ground",
  "supply",
  "terminal",
];

void suite("Circuit", () => {
  void test("every kind draws, keyed by its name, its terminals anchors", () => {
    const f = draw({
      parts: KINDS.map((kind, i) => ({
        name: `p${i}`,
        kind,
        at: [(i % 6) * 2, -Math.floor(i / 6) * 2],
        label: kind,
      })),
    });
    assert.deepEqual(errors(f), []);
    const anchors = f.nodes.get("c")!.anchors;
    KINDS.forEach((kind, i) => {
      assert.ok(keyed(f, `p${i}`).length > 1, kind);
      assert.ok(keyed(f, `p${i}/label`).length > 0, `${kind}'s label`);
    });
    // Two terminals on a two-terminal part, three on a transistor, and
    // none named for a part of one terminal, which a wire names alone.
    assert.ok(anchors["p2.a"] && anchors["p2.b"]);
    assert.ok(anchors["p0.+"] && anchors["p0.-"]);
    assert.ok(anchors["p10.b"] && anchors["p10.c"] && anchors["p10.e"]);
    assert.ok(anchors["p12.g"] && anchors["p12.d"] && anchors["p12.s"]);
    assert.equal(anchors["p14"], undefined);
  });

  void test("a part spans one grid unit, and dir turns it the way it points", () => {
    const f = draw(DIVIDER);
    assert.deepEqual(errors(f), []);
    const a = f.nodes.get("c")!.anchors;
    const c = f.nodes.get("c")!.box;
    // Pointing down, R1's "a" is on top, half a unit above its middle,
    // and its "b" meets R2's "a", the next unit down.
    const r1a = a["R1.a"]!;
    const r1b = a["R1.b"]!;
    near(r1a[0] - r1b[0], 0);
    near(r1a[1] - r1b[1], U);
    near(r1b[0], a["R2.a"]![0]);
    near(r1b[1], a["R2.a"]![1]);
    // The battery points up: its + above its -.
    assert.ok(a["V.+"]![1] > a["V.-"]![1]);
    assert.ok(c.x1 > c.x0);
    // Mirror flips a transistor's base to its other side.
    const q = (mirror: boolean) =>
      draw({
        parts: [{ name: "Q", kind: "npn", at: [0, 0], mirror }],
      }).nodes.get("c")!.anchors;
    assert.ok(q(false)["Q.b"]![0] < q(false)["Q.c"]![0]);
    assert.ok(q(true)["Q.b"]![0] > q(true)["Q.c"]![0]);
  });

  void test("wires run square from terminal to terminal, out the way each lead points, off every body", () => {
    for (const props of [flashlight(), DIVIDER]) {
      const g = geometry(props);
      assert.equal(g.blocked.length, 0);
      g.wires.forEach((w, i) => {
        for (let k = 0; k + 1 < w.length; k++) {
          const [a, b] = [w[k]!, w[k + 1]!];
          assert.ok(
            Math.abs(a[0] - b[0]) < 1e-9 || Math.abs(a[1] - b[1]) < 1e-9,
            `wire ${i + 1} runs square`,
          );
          for (const part of g.parts) {
            const box = part.body;
            const mx = (a[0] + b[0]) / 2;
            const my = (a[1] + b[1]) / 2;
            assert.ok(
              !(
                mx > box.x0 + 1e-6 &&
                mx < box.x1 - 1e-6 &&
                my > box.y0 + 1e-6 &&
                my < box.y1 - 1e-6
              ),
              `wire ${i + 1} keeps off ${part.p.name}`,
            );
          }
        }
      });
    }
    // The flashlight's first wire leaves the battery's + upward, its
    // lead's way, and comes into the switch from the left: one turn.
    const g = geometry(flashlight());
    const w = g.wires[0]!;
    assert.deepEqual(w[0], [0, 0.5]);
    assert.deepEqual(w.at(-1), [1.5, 1]);
    assert.equal(w.length, 3);
    assert.deepEqual(w[1], [0, 1]);
    // The last runs out of both downward ends and across below them.
    const back = g.wires[2]!;
    assert.deepEqual(back[1], [4, -0.5 - STUB]);
    assert.equal(back.length, 4);
  });

  void test("a point in a wire is passed through, and a wire with no clear way is drawn and warned of", () => {
    const g = geometry(
      flashlight({
        wires: [
          ["B1.+", [0, 2], "S1.a"],
          ["S1.b", "L1.a"],
          ["L1.b", "B1.-"],
        ],
      }),
    );
    assert.ok(g.wires[0]!.some((p) => p[0] === 0 && p[1] === 2));
    // Boxed in on every side by other parts, a terminal can only be
    // reached across them.
    const f = draw({
      parts: [
        { name: "R", kind: "resistor", at: [0, 0] },
        { name: "W", kind: "resistor", at: [-1, 0] },
        { name: "N", kind: "resistor", at: [-0.5, 0.5], dir: "up" },
        { name: "S", kind: "resistor", at: [-0.5, -0.5], dir: "up" },
        { name: "T", kind: "terminal", at: [3, 0] },
      ],
      wires: [["W.b", "T"]],
    });
    assert.deepEqual(errors(f), []);
    assert.match(
      warnings(f).join("\n"),
      /wire 1 finds no way that keeps off the parts/,
    );
  });

  void test("a dot marks each junction, and none where wires only cross", () => {
    const g = geometry(DIVIDER);
    const dots = g.junctions.map((p) => `${p[0]},${p[1]}`).sort();
    // Where the tap leaves between the resistors, and where the
    // battery's return and the ground's wire part ways below R2.
    assert.deepEqual(dots, [`3,${-0.5 - STUB}`, "3,0.5"].sort());
    const crossing = geometry({
      parts: [
        { name: "A", kind: "terminal", at: [0, 0] },
        { name: "B", kind: "terminal", at: [4, 0] },
        { name: "C", kind: "terminal", at: [2, 2] },
        { name: "D", kind: "terminal", at: [2, -2] },
        { name: "E", kind: "terminal", at: [0, -3] },
      ],
      wires: [
        ["A", "B"],
        ["C", "D"],
        ["E", [4, -3], [4, 0]],
      ],
    });
    // C to D crosses A to B with no dot; E's wire ends on B, where two
    // wires and B's ring meet.
    assert.deepEqual(
      crossing.junctions.map((p) => `${p[0]},${p[1]}`),
      ["4,0"],
    );
  });

  void test("a terminal that is not there is refused with the ones that are", () => {
    const refusal = (wires: unknown) =>
      errors(draw(flashlight({ wires }))).join("\n");
    assert.match(
      refusal([["S1.c", "L1.a"]]),
      /prop "wires\[0\]\[0\]": switch S1 has no terminal "c"; its terminals are "S1\.a", "S1\.b"/,
    );
    assert.match(
      refusal([["B1.plus", "S1.a"]]),
      /battery B1 has no terminal "plus"; its terminals are "B1\.-" \(negative\), "B1\.\+" \(positive\)/,
    );
    assert.match(
      refusal([["S1.b", "L2.a"]]),
      /prop "wires\[0\]\[1\]": "L2\.a" names no part; the parts are B1, S1, L1/,
    );
    assert.match(
      refusal([["S1", "L1.a"]]),
      /"S1" is a switch with 2 terminals; name one: "S1\.a", "S1\.b"/,
    );
    assert.match(
      errors(
        draw({
          parts: [
            { name: "Q", kind: "npn", at: [0, 0] },
            { name: "G", kind: "ground", at: [0, -1] },
          ],
          wires: [["Q.x", "G.a"]],
        }),
      ).join("\n"),
      /npn Q has no terminal "x"; its terminals are "Q\.b" \(base\), "Q\.c" \(collector\), "Q\.e" \(emitter\)/,
    );
    assert.match(
      errors(
        draw({
          parts: [
            { name: "Q", kind: "npn", at: [0, 0] },
            { name: "G", kind: "ground", at: [0, -1] },
          ],
          wires: [["Q.e", "G.a"]],
        }),
      ).join("\n"),
      /ground G has one terminal, named by the part alone: write "G"/,
    );
    assert.match(
      errors(
        draw({
          parts: [
            { name: "R", kind: "resistor", at: [0, 0] },
            { name: "R", kind: "lamp", at: [2, 0] },
          ],
        }),
      ).join("\n"),
      /prop "parts\[1\]\.name": two parts are named "R"/,
    );
    assert.match(
      errors(
        draw({ parts: [{ name: "wire1", kind: "resistor", at: [0, 0] }] }),
      ).join("\n"),
      /the name "wire1" is taken by a piece the circuit draws itself/,
    );
    assert.match(
      errors(
        draw({ parts: [{ name: "R", kind: "transistor", at: [0, 0] }] }),
      ).join("\n"),
      /prop "parts\.0\.kind"[^\n]*"npn"/,
    );
    // A key a part does not take is said, not dropped without a word.
    assert.match(
      errors(
        draw({
          parts: [{ name: "R", kind: "resistor", at: [0, 0], direction: "up" }],
        }),
      ).join("\n"),
      /prop "parts\.0"[^\n]*"direction"/,
    );
    assert.match(
      errors(
        draw(
          flashlight({
            currents: [{ through: ["B1", "S1", "L1"], name: "L1" }],
          }),
        ),
      ).join("\n"),
      /prop "currents\[0\]\.name": the name "L1" is taken by a part/,
    );
  });

  void test("a current's charges move along its path as its charge grows, the other way for electrons", () => {
    const at = (charge: number, carriers = "conventional") =>
      charges(
        draw(
          flashlight({
            currents: [{ through: ["B1", "S1", "L1"], charge, carriers }],
          }),
        ),
      );
    const still = at(0);
    assert.ok(still.length > 10, `${still.length} charges`);
    // On the top wire, left of the switch, the charges go right, from
    // the battery toward the switch: the order "through" lists.
    const top = (dots: Vec[]) =>
      dots
        .filter(
          (d) =>
            Math.abs(
              d[1] - still.reduce((m, p) => Math.max(m, p[1]), -Infinity),
            ) < 1e-6,
        )
        .map((d) => d[0])
        .sort((a, b) => a - b);
    const before = top(still);
    const after = top(at(0.1));
    near(after[0]! - before[0]!, 0.1 * U, 1e-6);
    // Electrons go the other way: as far back as the charge is on.
    assert.deepEqual(at(0.1, "electrons"), at(-0.1));
    assert.notDeepEqual(at(0.1, "electrons"), at(0.1));
    // Once round the loop, they stand as they began, every charge where
    // one was: they run on round, evenly spaced, the seam unseen.
    const lap = geometry(flashlight()).currents[0]!.reduce(
      (l, st) => l + Math.hypot(st.to[0] - st.from[0], st.to[1] - st.from[1]),
      0,
    );
    const order = (dots: Vec[]) =>
      [...dots].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const once = order(at(0.3 + lap));
    const first = order(at(0.3));
    assert.equal(once.length, first.length);
    once.forEach((d, k) => {
      near(d[0], first[k]![0], 1e-6);
      near(d[1], first[k]![1], 1e-6);
    });
    // Spaced well apart, to read as things moving, not a dotted line.
    const gaps = before.slice(1).map((x, i) => x - before[i]!);
    assert.ok(Math.min(...gaps) > 0.9, `${Math.min(...gaps)} apart`);
  });

  void test("charges are hidden over a part's body and across an open switch, and run its leads and a closed blade", () => {
    const g = geometry(flashlight());
    const sw = g.byName.get("S1")!.body;
    const bat = g.byName.get("B1")!.body;
    const inside = (
      dots: Vec[],
      b: Box,
      x0: number,
      x1: number,
      y0: number,
      y1: number,
    ) =>
      dots.filter(
        ([x, y]) => x / U > x0 && x / U < x1 && y / U > y0 && y / U < y1,
      ).length;
    let open = 0;
    let closed = 0;
    let battery = 0;
    // Over a spacing's worth of charge, every place along the path has
    // had a charge pass it.
    let lamp = 0;
    let leads = 0;
    for (let k = 0; k < 14; k++) {
      const charge = k * 0.05;
      const shut = charges(
        draw(
          flashlight({ currents: [{ through: ["B1", "S1", "L1"], charge }] }),
        ),
      );
      const parts = flashlight().parts.map((p) =>
        p.name === "S1" ? { ...p, closed: 0 } : p,
      );
      const wide = charges(
        draw(
          flashlight({
            parts,
            currents: [{ through: ["B1", "S1", "L1"], charge }],
          }),
        ),
      );
      closed += inside(shut, sw, 1.76, 2.24, 0.9, 1.1);
      open += inside(wide, sw, 1.76, 2.24, 0.9, 1.1);
      battery += inside(shut, bat, -0.1, 0.1, -0.17, 0.17);
      // The lamp, at [4, 0] pointing down: its circle, and its leads.
      lamp += inside(shut, bat, 3.9, 4.1, -0.2, 0.2);
      leads += inside(shut, bat, 3.9, 4.1, 0.24, 0.5);
    }
    assert.equal(lamp, 0, "none over the lamp's circle");
    assert.ok(leads > 0, "along the lamp's leads");
    assert.ok(closed > 0, "through a closed switch");
    assert.equal(open, 0, "none across an open one");
    assert.equal(battery, 0, "none between the battery's plates");
  });

  void test("a switch's closed swings its blade shut, and a lamp's glow lights it", () => {
    const blade = (closed: number) => {
      const parts = flashlight().parts.map((p) =>
        p.name === "S1" ? { ...p, closed } : p,
      );
      return boxOf(keyed(draw(flashlight({ parts })), "S1/blade"));
    };
    const shut = blade(1);
    const open = blade(0);
    assert.ok(open.y1 - shut.y1 > 0.3, "open, it rises");
    assert.ok(
      blade(0.5).y1 < open.y1 && blade(0.5).y1 > shut.y1,
      "and swings between",
    );
    const dark = draw(
      flashlight({
        parts: flashlight().parts.map((p) =>
          p.name === "L1" ? { ...p, glow: 0 } : p,
        ),
      }),
    );
    assert.equal(keyed(dark, "L1/light").length, 0);
    assert.equal(keyed(draw(flashlight()), "L1/light").length, 1);
  });

  void test("a light's label stands clear of its glow, and stays put as it lights", () => {
    const lamp = (glow: number) =>
      draw(
        flashlight({
          parts: flashlight().parts.map((p) =>
            p.name === "L1" ? { ...p, glow, label: "lamp" } : p,
          ),
        }),
      );
    const lit = lamp(1);
    const label = boxOf(keyed(lit, "L1/label"));
    const glow = boxOf(keyed(lit, "L1/halo"));
    assert.ok(
      label.x0 >= glow.x1 ||
        label.x1 <= glow.x0 ||
        label.y0 >= glow.y1 ||
        label.y1 <= glow.y0,
      `the label ${JSON.stringify(label)} is clear of the glow ${JSON.stringify(glow)}`,
    );
    for (const g of [0, 0.5]) {
      const at = boxOf(keyed(lamp(g), "L1/label"));
      near(at.x0, label.x0);
      near(at.y0, label.y0);
    }
  });

  void test("a current names its path in order, and says so when the wires do not join it", () => {
    // Listed the other way round, the current runs the other way.
    const f = draw(
      flashlight({ currents: [{ through: ["B1", "L1", "S1"], charge: 0 }] }),
    );
    assert.deepEqual(errors(f), []);
    const lone = draw(
      flashlight({
        parts: [
          ...flashlight().parts,
          { name: "R9", kind: "resistor", at: [8, 0] },
        ],
        currents: [{ through: ["B1", "R9"], charge: 0 }],
      }),
    );
    assert.match(
      errors(lone).join("\n"),
      /prop "currents\[0\]\.through": the current cannot get from B1 to R9 along the wires: list the parts in the order the current passes them/,
    );
    assert.match(
      errors(
        draw(flashlight({ currents: [{ through: ["B1", "X1"], charge: 0 }] })),
      ).join("\n"),
      /"X1" names no part/,
    );
    // Through a transistor, out at whichever terminal leads on; and
    // between a ground and a supply, joined off the drawing.
    const t = draw({
      parts: [
        { name: "VCC", kind: "supply", at: [3, 2] },
        { name: "RC", kind: "resistor", at: [3, 1.5], dir: "down" },
        { name: "Q1", kind: "npn", at: [3, 0.5] },
        { name: "RB", kind: "resistor", at: [1.5, 0.5] },
        { name: "IN", kind: "terminal", at: [0, 0.5] },
        { name: "G", kind: "ground", at: [3, -0.25] },
      ],
      wires: [
        ["IN", "RB.a"],
        ["RB.b", "Q1.b"],
        ["Q1.e", "G"],
        ["VCC", "RC.a"],
      ],
      currents: [
        { through: ["VCC", "RC", "Q1", "G"], charge: 0 },
        { through: ["IN", "RB", "Q1", "G"], charge: 0 },
      ],
    });
    assert.deepEqual(errors(t), []);
    assert.ok(charges(t, "current1").length > 0);
    assert.ok(charges(t, "current2").length > 0);
  });

  void test("terminals are anchors that expressions, Connectors and Callouts reach", () => {
    const f = draw(DIVIDER, [
      { id: "d", use: "Dot", props: { at: { $: "@c.R1.b" } } },
      {
        id: "note",
        use: "Box",
        props: { label: "tap" },
        place: { at: "right", margin: 1 },
      },
      { id: "k", use: "Connector", props: { from: "note", to: "c.R2.a" } },
      {
        id: "labels",
        use: "Callouts",
        props: {
          around: "c",
          labels: [
            { to: "c.R1", text: "upper" },
            { to: "c.out", text: "out" },
          ],
        },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const tap = f.nodes.get("c")!.anchors["R1.b"]!;
    const dot = f.nodes.get("d")!.box;
    near((dot.x0 + dot.x1) / 2, tap[0], 1e-6);
    near((dot.y0 + dot.y1) / 2, tap[1], 1e-6);
    const k = boxOf(f.marks.filter((m) => m.node === "k"));
    assert.ok(
      Math.abs(k.x0 - tap[0]) < 0.15,
      `the connector ends at the tap, ${k.x0}`,
    );
  });

  void test("parts, wires and currents are keyed parts for focus, pulse and flow", () => {
    const start: Beat["script"] = [
      {
        add: {
          id: "c",
          use: "Circuit",
          props: flashlight(),
          place: { at: "center" },
        },
      },
    ];
    const play = (steps: Step[]) => {
      const p = new Player(shaper);
      p.push({
        id: "b1",
        library: STANDARD_COMPONENTS,
        beat: { script: start },
      });
      p.push({
        id: "b2",
        library: STANDARD_COMPONENTS,
        beat: { script: steps },
      });
      return p;
    };
    const rest = play([{ say: "Here it is." }]).frame(1, 0.01, "alone");
    for (const name of [
      "B1",
      "S1",
      "L1",
      "wire1",
      "wire2",
      "wire3",
      "current1",
    ]) {
      const lit = partMarks("c", name, rest.nodes.get("c")!, rest.marks);
      assert.ok(
        typeof lit !== "string",
        `${name}: ${typeof lit === "string" ? lit : ""}`,
      );
      assert.ok(
        lit.length > 0 && lit.every((m) => m.key.startsWith(`c/${name}/`)),
        name,
      );
    }
    // A pulse swells the lamp, and nothing else.
    const pulsed = play([
      { say: "The lamp lights." },
      { pulse: "c.L1", at: "lamp" },
    ]);
    const change = pulsed.schedule(1).changes.at(-1)!;
    const mid = pulsed.frame(1, (change.start + change.end) / 2, "alone");
    const lamp = (f: Frame) =>
      boxOf(f.marks.filter((m) => m.key.startsWith("c/L1/body")));
    assert.ok(
      lamp(mid).x1 - lamp(mid).x0 > lamp(rest).x1 - lamp(rest).x0 + 0.02,
    );
    const battery = (f: Frame) =>
      boxOf(f.marks.filter((m) => m.key.startsWith("c/B1/")));
    near(
      battery(mid).x1 - battery(mid).x0,
      battery(rest).x1 - battery(rest).x0,
      1e-6,
    );
    // A flow runs along the wires, and once round a current's path.
    for (const flow of [["c.wire1", "c.wire2"], "c.current1"]) {
      const p = play([
        { say: "Charge goes round." },
        { flow, at: "goes", over: "line" },
      ]);
      const ch = p.schedule(1).changes.at(-1)!;
      const f = p.frame(1, ch.start + (ch.end - ch.start) * 0.1, "alone");
      const packet = f.marks.filter(
        (m) => m.node === "c" && m.key.includes("flow"),
      );
      assert.ok(packet.length > 0, `a packet for ${String(flow)}`);
      const [x, y] = pointAt(packet.at(-1)!.path, 0)!;
      const pb = apply(packet.at(-1)!.matrix, x, y);
      // Early on it is near the battery's + end, at the left.
      const left = boxOf(f.marks.filter((m) => m.key === "c/wire1/shaft"));
      assert.ok(
        pb[0] < left.x1 + 0.1 && pb[0] > left.x0 - 0.3,
        `${String(flow)} starts on the left: ${pb[0]}`,
      );
    }
  });

  void test("reads in both themes: ink that turns dark on a light page, charges that stand off either, a lamp's own yellow", () => {
    const f = draw(
      flashlight({ currents: [{ through: ["B1", "S1", "L1"], charge: 0.1 }] }),
    );
    const wire = keyed(f, "wire1/shaft")[0]!;
    const dots = keyed(f, "current1/charges")[0]!;
    const light = keyed(f, "L1/light")[0]!;
    const page = {
      dark: parseColor(BACKGROUND),
      light: parseColor(LIGHT_BACKGROUND),
    };
    for (const [look, bg] of [
      [DARK, page.dark],
      [LIGHT, page.light],
    ] as const) {
      const stroke = paintFor(wire, look)(wire.stroke!);
      assert.ok(
        contrast(stroke, bg) > 7,
        `wires in ${look.light ? "light" : "dark"}`,
      );
      const fill = paintFor(dots, look)(dots.fill!);
      assert.ok(
        contrast(fill, bg) > FAINT_CONTRAST + 0.5,
        `charges in ${look.light ? "light" : "dark"}: ${contrast(fill, bg)}`,
      );
    }
    // The lamp's light keeps its own color on the light page.
    assert.equal(light.trueColor, true);
    // An unlit lamp is clear inside: nothing but its outline.
    const off = draw(
      flashlight({
        parts: flashlight().parts.map((p) =>
          p.name === "L1" ? { ...p, glow: 0 } : p,
        ),
      }),
    );
    assert.equal(keyed(off, "L1/body")[0]!.fill, null);
  });
});
