import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene, picksIn } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { elementKeys, listParts, pickElement } from "../src/parts.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import type { Stroke } from "../src/strands.ts";
import { cutRuns, fogged } from "../src/strands.ts";

const shaper = await testShaper();

function scene(nodes: SceneNode[]): Scene {
  return { name: "test", nodes, params: {}, camera: {} };
}

function run(nodes: SceneNode[]): Frame {
  return evaluateScene(scene(nodes), STANDARD_COMPONENTS, shaper, {
    lint: false,
  });
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function helix(props: Record<string, unknown> = {}): SceneNode {
  return { id: "h", use: "Helix", props, place: { center: [0, 0] } };
}

/** The keys a node's marks are drawn under, below the node. */
function keys(f: Frame, node = "h"): Set<string> {
  return new Set(
    f.marks.filter((m) => m.node === node).flatMap((m) => elementKeys(m)),
  );
}

function mark(f: Frame, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no mark ${key}`);
  return m;
}

/** A path's points, its subpaths' starts and every cubic's end. */
function points(m: Mark): Vec[] {
  return m.path.flatMap((sub) => {
    const out: Vec[] = [[sub.pts[0]!, sub.pts[1]!]];
    for (let i = 2; i + 5 < sub.pts.length; i += 6) {
      out.push([sub.pts[i + 4]!, sub.pts[i + 5]!]);
    }
    return out;
  });
}

void suite("Strands fog", () => {
  const knot = (fog?: number): SceneNode => ({
    id: "k",
    use: "Strands",
    props: {
      strands: [
        {
          key: "loop",
          x: "sin(t) + 2 * sin(2 * t)",
          y: "cos(t) - 2 * cos(2 * t)",
          z: "-sin(3 * t)",
          t: [0, 6.2832],
          closed: true,
          color: "gold",
        },
      ],
      yaw: 30,
      ...(fog === undefined ? {} : { fog }),
    },
  });

  void test("without fog a strand is one flat color, as before", () => {
    const m = mark(run([knot()]), "k/loop");
    assert.equal(m.strokeGradient, undefined);
  });

  void test("with fog a strand fades along its length as it goes back, nearest whole and farthest by the fog", () => {
    const m = mark(run([knot(0.5)]), "k/loop");
    const g = m.strokeGradient;
    assert.ok(g?.kind === "along", "an along gradient");
    const alphas = g.stops.map((s) => s.color[3]);
    assert.ok(Math.abs(Math.max(...alphas) - 1) < 0.02, "the nearest is whole");
    assert.ok(
      Math.abs(Math.min(...alphas) - 0.5) < 0.02,
      "the farthest is half",
    );
    // Still one element under its own key, so it morphs as before.
    assert.equal(
      run([knot(0.5)]).marks.filter((x) => x.node === "k").length,
      1,
    );
  });

  void test("the fog follows the heights a stroke carries through its gaps", () => {
    const s: Stroke = {
      points: [
        [0, 0],
        [4, 0],
      ],
      heights: [0, 4],
      width: 0.1,
      closed: false,
    };
    const runs = cutRuns(s, [{ from: 1, to: 2 }]);
    assert.deepEqual(
      runs.map((r) => r.heights),
      [
        [0, 1],
        [2, 4],
      ],
    );
    const g = fogged(runs, "blue", { fog: 0.5, near: 4, far: 0 })!;
    const alpha = (k: number) =>
      Number(/,([\d.]+)\)$/.exec(String(g.stops[k]![1]))?.[1] ?? 1);
    // The far end at half, the near end whole, rising between.
    assert.equal(alpha(0), 0.5);
    assert.equal(alpha(g.stops.length - 1), 1);
    assert.ok(alpha(1) > alpha(0));
  });
});

void suite("Helix", () => {
  void test("keys every strand, rung and half, and draws twenty rungs by default", () => {
    const f = run([helix()]);
    assert.deepEqual(errors(f), []);
    const k = keys(f);
    for (const name of ["a", "b", "r0", "r0a", "r0b", "r19", "r19b"]) {
      assert.ok(k.has(name), name);
    }
    assert.ok(!k.has("r20"));
  });

  void test("a missing rung or half keeps its key, at opacity 0", () => {
    const f = run([helix({ missing: [3, "5a"] })]);
    assert.equal(mark(f, "h/r3/r3a").opacity, 0);
    assert.equal(mark(f, "h/r3/r3b").opacity, 0);
    assert.equal(mark(f, "h/r5/r5a").opacity, 0);
    assert.equal(mark(f, "h/r5/r5b").opacity, 1);
  });

  void test("unzipping parts the halves of the rungs in the stretch, and leaves the rest alone", () => {
    const zipped = run([helix()]);
    const open = run([helix({ unzip: { from: 8, to: 11 } })]);
    const gap = (f: Frame, i: number) => {
      const a = markBox(mark(f, `h/r${i}/r${i}a`));
      const b = markBox(mark(f, `h/r${i}/r${i}b`));
      const ca: Vec = [(a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2];
      const cb: Vec = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
      return Math.hypot(ca[0] - cb[0], ca[1] - cb[1]);
    };
    assert.ok(gap(open, 9) > gap(zipped, 9) + 0.3, "rung 9 parts");
    assert.ok(Math.abs(gap(open, 1) - gap(zipped, 1)) < 1e-6, "rung 1 stays");
  });

  void test("the strands move continuously as the stretch opens, with no jump anywhere along them", () => {
    // A long stretch, so its two ends lie whole turns apart.
    const at = (open: number) =>
      points(
        mark(
          run([
            helix({ turns: 3, rungs: 30, unzip: { from: 5, to: 24, open } }),
          ]),
          "h/a",
        ),
      );
    for (const open of [0.3, 0.5, 0.8]) {
      const p = at(open);
      for (let i = 1; i < p.length; i++) {
        const step = Math.hypot(
          p[i]![0] - p[i - 1]![0],
          p[i]![1] - p[i - 1]![1],
        );
        // Neighbors along the strand, or either side of a crossing gap.
        assert.ok(step < 0.6, `open ${open}: a jump of ${step} at point ${i}`);
      }
    }
  });

  void test("a cut leaves each strand in two pieces, and open moves them apart", () => {
    const shut = run([helix({ cut: { at: 9.5 } })]);
    const open = run([helix({ cut: { at: 9.5, open: 1 } })]);
    const width = (f: Frame) => {
      const b = markBox(mark(f, "h/a"));
      return b.x1 - b.x0;
    };
    assert.ok(width(open) > width(shut) + 0.9);
    assert.ok(open.nodes.get("h")!.anchors["cut"] !== undefined);
  });

  void test("its box holds it however far it spins, so turning never moves a neighbor", () => {
    const box = (spin: number) => run([helix({ spin })]).nodes.get("h")!.box;
    const first = box(0);
    for (const spin of [37, 90, 211]) {
      assert.deepEqual(box(spin), first);
    }
  });

  void test("refuses what cannot be drawn, naming the prop", () => {
    const cases: [Record<string, unknown>, string, RegExp][] = [
      [{ unzip: { from: 9, to: 4 } }, "unzip", /lower rung to a higher/],
      [
        { missing: [20] },
        "missing[0]",
        /no rung 20: this helix has rungs 0 to 19/,
      ],
      [{ cut: { at: 25 } }, "cut.at", /past the helix's ends/],
      [{ strands: 1, unzip: { from: 2, to: 4 } }, "unzip", /parts two strands/],
    ];
    for (const [props, prop, message] of cases) {
      const f = run([helix(props)]);
      const issue = f.issues.find((i) => i.severity === "error");
      assert.ok(issue !== undefined, JSON.stringify(props));
      assert.equal(issue.prop, prop);
      assert.match(issue.message, message);
    }
  });
});

void suite("picking a part", () => {
  void test("picks, of a numbered run, the largest as drawn, and of those nearly as large the nearest", () => {
    const f = run([helix({ spin: 40 })]);
    const picked = pickElement(f.marks, "h", "r*")!;
    assert.match(picked, /^r\d+$/);
    const size = (key: string) => {
      const b = f.marks
        .filter((m) => m.node === "h" && elementKeys(m).includes(key))
        .map(markBox)
        .reduce((x, y) => ({
          x0: Math.min(x.x0, y.x0),
          y0: Math.min(x.y0, y.y0),
          x1: Math.max(x.x1, y.x1),
          y1: Math.max(x.y1, y.y1),
        }));
      return Math.max(b.x1 - b.x0, b.y1 - b.y0);
    };
    const largest = Math.max(
      ...Array.from({ length: 20 }, (_, i) => size(`r${i}`)),
    );
    assert.ok(size(picked) >= 0.85 * largest);
    // "*" stands for a number: halves are picked only when asked for.
    assert.match(pickElement(f.marks, "h", "r*a")!, /^r\d+a$/);
    assert.equal(pickElement(f.marks, "h", "q*"), undefined);
  });

  void test("a missing rung is never picked", () => {
    const f = run([helix()]);
    const first = pickElement(f.marks, "h", "r*")!;
    const n = Number(first.slice(1));
    const again = run([helix({ missing: [n] })]);
    assert.notEqual(pickElement(again.marks, "h", "r*"), first);
  });

  void test("a label names a picked part, and the picks a step's props make are listed for storing", () => {
    const labels: SceneNode = {
      id: "labels",
      use: "Callouts",
      props: { labels: [{ to: "h.r*", text: "a rung" }] },
    };
    const s = scene([helix(), labels]);
    const f = evaluateScene(s, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(errors(f), []);
    const picks = picksIn(s, f, STANDARD_COMPONENTS, ["labels"]);
    assert.match(picks["h.r*"]!, /^h\.r\d+$/);
    assert.ok(f.marks.some((m) => m.key.startsWith("labels/r/")));
  });

  void test("a pick that fits nothing says what a * means and what the node has", () => {
    const f = run([
      helix(),
      {
        id: "labels",
        use: "Callouts",
        props: { labels: [{ to: "h.q*", text: "nothing" }] },
      },
    ]);
    assert.match(
      errors(f).join("\n"),
      /no keyed element of "h" fits "q\*".*"\*" stands for a number/,
    );
  });

  void test("a relation cannot pick, and says where a * can", () => {
    const f = run([
      helix(),
      { id: "t", use: "Text", props: { text: "x" }, place: { beside: "h.r*" } },
    ]);
    assert.match(
      errors(f).join("\n"),
      /a "\*" picks a part only in a name a node's props give/,
    );
  });
});

void suite("listing a node's parts", () => {
  void test("lists each keyed element with where it is drawn, nested keys under theirs, hidden ones said, then anchors", () => {
    const f = run([helix({ missing: ["2b"] })]);
    const text = listParts(f, ["h"]);
    assert.match(text, /^"h" \(Helix\): its keyed elements, in drawing order/);
    assert.match(
      text,
      /\n {2}a {2}at -?[\d.]+,-?[\d.]+ size [\d.]+×[\d.]+ depth/,
    );
    assert.match(text, /\n {4}r2b {2}at .* \(hidden: opacity 0\)/);
    assert.match(text, /\n {2}anchors: u0 /);
    assert.doesNotMatch(text, /declared parts/);
  });

  void test("names a node it cannot find, and the nodes there are", () => {
    assert.match(
      listParts(run([helix()]), ["nope"]),
      /"nope": no such node is drawn here; the nodes are h/,
    );
  });
});
