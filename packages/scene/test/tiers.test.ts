import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function box(id: string): SceneNode {
  return { id, use: "Box", props: { label: id, width: 1.6, height: 0.7 } };
}

function tiers(high: string[], low: string[]): SceneNode {
  return {
    id: "levels",
    use: "Tiers",
    props: {
      tiers: [
        { label: "idealized", name: "ideal", items: high },
        { label: "ordinary", name: "mid", items: [] },
        { label: "devalued", name: "low", items: low },
      ],
    },
    place: { at: "center" },
  };
}

const nodes = [box("a"), box("b"), box("c"), tiers(["a", "b"], ["c"])];

function run(extra: Partial<Scene> = {}): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {}, ...extra },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const midY = (b: Box): number => (b.y0 + b.y1) / 2;

void suite("Tiers", () => {
  void test("each node sits on its level's band, levels top to bottom, an empty one kept open", () => {
    const f = run();
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const parts = f.nodes.get("levels")!.parts;
    const [ideal, mid, low] = [parts.ideal!, parts.mid!, parts.low!];
    assert.ok(ideal.y0 > mid.y1 && mid.y0 > low.y1, "top to bottom");
    assert.ok(mid.y1 - mid.y0 > 0.5, "the empty level keeps its room");
    for (const id of ["a", "b"]) {
      const y = midY(f.nodes.get(id)!.box);
      assert.ok(y > ideal.y0 && y < ideal.y1, `${id} on the top level`);
    }
    const c = midY(f.nodes.get("c")!.box);
    assert.ok(c > low.y0 && c < low.y1);
    // Each band carries its label.
    assert.ok(f.marks.some((m) => m.key.startsWith("levels/ideal/label/")));
  });

  void test("a focus on a level lights its nodes and its band", () => {
    const f = run({ focus: ["levels.low"] });
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const top = (id: string) =>
      Math.max(...f.marks.filter((m) => m.node === id).map((m) => m.opacity));
    assert.equal(top("c"), 1);
    assert.ok(top("a") < 1);
    const band = (name: string) =>
      f.marks.find((m) => m.key === `levels/${name}/band`)!.opacity;
    assert.equal(band("low"), 1);
    assert.ok(band("ideal") < 1);
  });

  void test("set with a node on another level, it slides there as the levels make room", () => {
    const p = new Player(shaper);
    p.push({
      id: "b1",
      library: STANDARD_COMPONENTS,
      beat: { script: [{ add: nodes }] },
    });
    p.push({
      id: "b2",
      library: STANDARD_COMPONENTS,
      beat: {
        script: [
          { say: "Then a falls all the way down." },
          {
            set: "levels",
            props: {
              tiers: [
                { label: "idealized", name: "ideal", items: ["b"] },
                { label: "ordinary", name: "mid", items: [] },
                { label: "devalued", name: "low", items: ["c", "a"] },
              ],
            },
            at: "falls",
            over: "line",
          },
        ],
      },
    });
    const change = p.schedule(1).changes.at(-1)!;
    const y = (t: number) => midY(p.frame(1, t, "alone").nodes.get("a")!.box);
    const [before, mid, after] = [
      y(change.start - 0.01),
      y((change.start + change.end) / 2),
      y(change.end + 0.01),
    ];
    assert.ok(after < before - 1, "a ends on the low level");
    assert.ok(mid < before - 0.2 && mid > after + 0.2, "and travels there");
  });

  void test("into a level adds to the end of that level", () => {
    const first = foldBeat(EMPTY_SCENE, { script: [{ add: nodes }] });
    const folded = foldBeat(first.end, {
      script: [{ add: box("d"), into: "levels.mid" }],
    });
    assert.deepEqual(folded.issues, []);
    const tiers = folded.end.nodes.find((n) => n.id === "levels")!.props!
      .tiers as { items: string[] }[];
    assert.deepEqual(
      tiers.map((t) => t.items),
      [["a", "b"], ["d"], ["c"]],
    );
    assert.deepEqual(folded.cues[0]!.nodes, ["d", "levels"]);
    const f = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper);
    const mid = f.nodes.get("levels")!.parts.mid!;
    const d = midY(f.nodes.get("d")!.box);
    assert.ok(d > mid.y0 && d < mid.y1, "d on the middle level");
  });

  void test("into a Tiers names a level, and one it has", () => {
    const first = foldBeat(EMPTY_SCENE, { script: [{ add: nodes }] });
    const message = (into: string) =>
      foldBeat(first.end, { script: [{ add: box("d"), into }] }).issues[0]!
        .message;
    assert.match(
      message("levels"),
      /a Tiers lists its items in parts; name the one to add to, such as "into": "levels.ideal"/,
    );
    assert.match(
      message("levels.top"),
      /it has no level "top"; its levels are ideal, mid, low/,
    );
  });

  void test("a node on two levels is an error naming it", () => {
    const f = evaluateScene(
      {
        name: "t",
        nodes: [box("a"), tiers(["a"], ["a"])],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.match(f.issues.map(formatIssue).join("\n"), /lists "a" twice/);
  });
});
