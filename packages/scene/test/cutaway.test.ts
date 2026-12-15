import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import type { Component } from "../src/component.ts";
import { component, z } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import { Player, ZOOM_TRANSITION } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import {
  STANDARD_COMPONENTS,
  circle,
  cutaway,
  ellipse,
  polyline,
  rect,
} from "../src/std.ts";

const shaper = await testShaper();

/**
 * A torso with a window cut into it: a heart and a spine inside, a band
 * across the torso beneath the window, and a strap drawn over it all.
 */
const Torso = component({
  props: z.object({
    open: z.number().default(1),
    strap: z.boolean().default(false),
    band: z.number().default(2.2),
  }),
  render: (p) => [
    ellipse(2, 2.5, { key: "body", fill: "#7a5", stroke: "#350", width: 0.06 }),
    rect(p.band, 0.12, {
      key: "band",
      at: [0, 0.6],
      fill: "#350",
      stroke: null,
    }),
    cutaway({ key: "inside", window: ellipse(1.2, 1.8), open: p.open }, [
      circle(0.3, {
        key: "heart",
        at: [-0.4, 0.6],
        fill: "#c33",
        stroke: null,
      }),
      rect(0.3, 3.4, {
        key: "spine",
        at: [0.5, 0],
        fill: "#ddd",
        stroke: null,
      }),
    ]),
    p.strap
      ? rect(0.2, 4, { key: "strap", at: [1.5, 0], fill: "#222", stroke: null })
      : null,
  ],
});

const LIBRARY = new Map<string, Component>([
  ...STANDARD_COMPONENTS,
  ["Torso", Torso],
]);

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, LIBRARY, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame, node: string): string[] {
  return f.issues
    .filter((i) => i.severity === "warning" && i.node === node)
    .map((i) => i.message);
}

function widthOf(m: Mark): number {
  const b = transformBox(m.matrix, pathBounds(m.path));
  return b.x1 - b.x0;
}

/**
 * Whether a label's leader passes over what a part of a node draws: a
 * point along it, a hundredth of each stretch apart, inside the box of
 * one of the part's marks.
 */
function leaderOver(
  f: Frame,
  label: string,
  node: string,
  part: string,
): boolean {
  const lead = f.marks.find((m) => m.key === `labels/${label}/leader`);
  assert.ok(lead !== undefined, "the label draws a leader");
  const pts = lead.path[0]!.pts;
  const corners: [number, number][] = [[pts[0]!, pts[1]!]];
  for (let i = 2; i + 5 < pts.length; i += 6) {
    corners.push([pts[i + 4]!, pts[i + 5]!]);
  }
  const boxes = f.marks
    .filter((m) => m.node === node && m.key.split("/").includes(part))
    .map((m) => transformBox(m.matrix, pathBounds(m.path)));
  for (let k = 1; k < corners.length; k++) {
    const [a, c] = [corners[k - 1]!, corners[k]!];
    for (let j = 0; j <= 100; j++) {
      const x = a[0] + ((c[0] - a[0]) * j) / 100;
      const y = a[1] + ((c[1] - a[1]) * j) / 100;
      if (boxes.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) {
        return true;
      }
    }
  }
  return false;
}

const torso = (props: Record<string, unknown> = {}): SceneNode => ({
  id: "t",
  use: "Torso",
  props,
  place: { origin: [-3, 0] },
});

void suite("a cutaway", () => {
  void test("draws a cavity, the drawing inside clipped to its window, and a cut edge over them", () => {
    const f = run([torso()]);
    assert.deepEqual(errors(f), []);
    const keys = f.marks.map((m) => m.key);
    const at = (k: string) => keys.indexOf(k);
    assert.ok(
      at("t/inside/window") > at("t/band"),
      "the cavity covers what it is cut into",
    );
    assert.ok(at("t/inside/heart") > at("t/inside/window"));
    assert.ok(
      at("t/inside/rim") > at("t/inside/spine"),
      "the cut edge is drawn last",
    );
    const mark = (k: string) => f.marks.find((m) => m.key === k)!;
    assert.equal(mark("t/inside/window").opening, "window");
    assert.equal(mark("t/inside/rim").opening, "rim");
    assert.deepEqual(mark("t/inside/rim").dash !== null, true);
    // The spine runs past the window's ends, so it is clipped to it.
    const spine = mark("t/inside/spine");
    assert.equal(spine.clip?.at(-1)?.key, "t/inside");
    assert.equal(spine.opening, undefined, "what it shows is not its window");
  });

  void test("opens from the middle of its window", () => {
    const shut = run([torso({ open: 0 })]);
    assert.deepEqual(errors(shut), []);
    assert.equal(
      shut.marks.filter((m) => m.key.startsWith("t/inside")).length,
      0,
      "a shut cutaway shows nothing",
    );
    const half = run([torso({ open: 0.5 })]);
    const full = run([torso({ open: 1 })]);
    const w = (f: Frame) =>
      widthOf(f.marks.find((m) => m.key === "t/inside/window")!);
    assert.ok(
      Math.abs(w(half) - w(full) / 2) < 1e-6,
      `${w(half)} against ${w(full)}`,
    );
  });

  void test("says what is wrong with it, naming the cutaway", () => {
    const Bad = component({
      props: z.object({ which: z.string() }),
      render: (p) =>
        p.which === "key"
          ? cutaway({ key: "inside", window: circle(1) }, [
              circle(0.2, { key: "rim" }),
            ])
          : cutaway({ key: "inside", window: undefined as never }, []),
    });
    const lib = new Map([...LIBRARY, ["Bad", Bad]]);
    const message = (which: string) =>
      evaluateScene(
        {
          name: "t",
          nodes: [{ id: "b", use: "Bad", props: { which } }],
          params: {},
          camera: {},
        },
        lib,
        shaper,
      )
        .issues.map(formatIssue)
        .join("\n");
    assert.match(
      message("key"),
      /cutaway "inside" draws its own "window" and "rim"; give the part keyed "rim" another key/,
    );
    assert.match(
      message("none"),
      /cutaway "inside" needs a "window", the outline it opens/,
    );
  });
});

void suite("leaders into a cutaway", () => {
  const labels = (
    extra: Record<string, unknown> = {},
    side = "right",
  ): SceneNode => ({
    id: "labels",
    use: "Callouts",
    props: { labels: [{ to: "t.heart", text: "heart", side }], ...extra },
  });

  void test("cross what the window is cut into, and its cut edge, without a warning", () => {
    // The leader runs left from the heart, level with the band, which
    // lies wholly beneath the window: hidden, it is not a line to skim.
    const f = run([torso(), labels({}, "left")]);
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f, "labels"), []);
  });

  void test("still meet what the window is cut into where it shows outside the window", () => {
    // A band reaching past the window, within which the leader runs.
    // It was "runs along the edge" while a shape round the leader's start
    // was free to cross at any length; the leader runs inside the band
    // for 0.8 where it shows, the long way out of it (outline.ts,
    // longWayOut), so it runs through it (#240).
    const f = run([torso({ band: 3.9 }), labels({}, "left")]);
    const w = warnings(f, "labels");
    assert.equal(w.length, 1, w.join("\n"));
    assert.match(w[0]!, /runs through "t\.band"/);
  });

  void test("still meet what lies inside, and what is drawn over the window", () => {
    // On the right, the leader would run through the spine and the
    // strap, so the label takes a place clear of both, and says why it
    // left the side it was given (#224).
    const f = run([torso({ strap: true }), labels()]);
    assert.deepEqual(warnings(f, "labels"), [
      'its label "heart" stands beside its part, not on the right as its "side" asks: on the right its leader would run through "t.inside.spine" and "t.strap"; where crossing them is meant, add "t.inside.spine", "t.strap" to the Callouts\' "open", or leave out its "side" to let it stand where it reads clear',
    ]);
    assert.ok(!leaderOver(f, "heart", "t", "spine"), "clear of the spine");
    assert.ok(!leaderOver(f, "heart", "t", "strap"), "clear of the strap");
  });

  void test('may cross what "open" names', () => {
    const f = run([
      torso({ strap: true }),
      labels({ open: ["t.inside", "t.strap"] }),
    ]);
    assert.deepEqual(warnings(f, "labels"), []);
    // And the parts a refused side's warning names, as it names them.
    const named = run([
      torso({ strap: true }),
      labels({ open: ["t.inside.spine", "t.strap"] }),
    ]);
    assert.deepEqual(warnings(named, "labels"), []);
  });
});

/** The torso, then a dive through its window into `target`: the cutaway itself, whose window fits the frame only once grown, or a part inside. */
function dive(target: string): Player {
  const outside: Beat = {
    script: [{ add: { id: "t", use: "Torso" } }, { say: "Look inside." }],
  };
  const heart: Beat = {
    scene: { name: "heart", transition: { zoom: target } },
    script: [
      {
        add: {
          id: "heart",
          use: "Shape",
          props: {
            points: [
              [-2, -2],
              [2, -2],
              [2, 2],
              [-2, 2],
            ],
            closed: true,
            fill: "#c33",
          },
        },
      },
      {
        add: {
          id: "valve",
          use: "Box",
          props: { label: "valve" },
          place: { at: "right", margin: 1 },
        },
      },
      { say: "The heart has four chambers." },
    ],
  };
  const p = new Player(shaper);
  [outside, heart].forEach((beat, i) =>
    p.push({ id: `b${i + 1}`, library: LIBRARY, beat }),
  );
  return p;
}

void suite("a dive through a cutaway", () => {
  void test("shows the inside only through the window, which grows past the frame", () => {
    const p = dive("t.inside");
    const early = p.frame(1, ZOOM_TRANSITION * 0.3, "sequence");
    const valve = early.marks.filter((m) => m.node === "valve");
    assert.ok(valve.length > 0);
    for (const m of valve) {
      assert.equal(
        m.clip?.at(-1)?.key,
        "t/inside/dive",
        `${m.key} is seen through the window`,
      );
    }
    const late = p.frame(1, ZOOM_TRANSITION * 0.9, "sequence");
    const clip = late.marks.find((m) => m.node === "valve")!.clip!.at(-1)!;
    const grownTo = transformBox(clip.matrix, pathBounds(clip.path));
    const window = transformBox(
      early.marks.find((m) => m.node === "valve")!.clip!.at(-1)!.matrix,
      pathBounds(clip.path),
    );
    assert.ok(
      grownTo.x1 - grownTo.x0 > 2 * (window.x1 - window.x0),
      "the window has grown",
    );
  });

  void test("grows the part into the node of its name", () => {
    const p = dive("t.heart");
    const mid = p.frame(1, ZOOM_TRANSITION * 0.5, "sequence");
    // One drawing, keyed as the new scene keys it: the small heart
    // morphing into the large one rather than both at once.
    const hearts = mid.marks.filter((m) => m.key.startsWith("heart"));
    assert.ok(hearts.length > 0);
    assert.ok(!mid.marks.some((m) => m.key === "t/inside/heart"));
  });
});

/**
 * An egg: a shell, a membrane lining it on top as an open arc, a crack
 * along its side, an embryo inside, and maybe a thick vein across it.
 */
const Egg = component({
  props: z.object({ vein: z.boolean().default(false) }),
  render: (p) => {
    const arc = (r: number, a0: number, a1: number) =>
      Array.from({ length: 41 }, (_, k) => {
        const a = a0 + ((a1 - a0) * k) / 40;
        return [2 * r * Math.cos(a), 1.5 * r * Math.sin(a)] as [number, number];
      });
    return [
      ellipse(2, 1.5, {
        key: "shell",
        fill: "#f4ead8",
        stroke: "#8a7a5a",
        width: 0.04,
      }),
      polyline(arc(0.93, 0.2, Math.PI - 0.2), {
        key: "membrane",
        stroke: "#d86a7a",
        width: 0.08,
      }),
      polyline(arc(1, -0.9, -0.3), {
        key: "crack",
        stroke: "#5a4a3a",
        width: 0.05,
      }),
      circle(0.35, {
        key: "embryo",
        at: [0.3, 0.2],
        fill: "#d88a7a",
        stroke: null,
      }),
      p.vein
        ? polyline(
            [
              [1.1, -0.8],
              [1.1, 0.9],
            ],
            { key: "vein", stroke: "#a33", width: 0.1 },
          )
        : null,
    ];
  },
});

void suite("leaders out of an enclosing outline", () => {
  const lib = new Map([...LIBRARY, ["Egg", Egg]]);
  const egg = (props: Record<string, unknown> = {}, side = "above") =>
    evaluateScene(
      {
        name: "t",
        nodes: [
          { id: "egg", use: "Egg", props },
          {
            id: "labels",
            use: "Callouts",
            props: { labels: [{ to: "egg.embryo", text: "embryo", side }] },
          },
        ],
        params: {},
        camera: {},
      },
      lib,
      shaper,
    );

  void test("cross a line lining the outline that holds their part, open or not", () => {
    // Above, the leader crosses the membrane; below right, the crack.
    // The layout lets it as the check does, so neither side is refused.
    assert.deepEqual(warnings(egg({}, "above"), "labels"), []);
    assert.deepEqual(warnings(egg({}, "below"), "labels"), []);
  });

  void test("still keep clear of a line that runs across the inside", () => {
    // On the right, the leader would run through the vein, so the label
    // takes a place clear of it.
    const f = egg({ vein: true }, "right");
    assert.deepEqual(warnings(f, "labels"), []);
    assert.ok(!leaderOver(f, "embryo", "egg", "vein"), "clear of the vein");
  });
});
