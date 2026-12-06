import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, SceneOpening } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Mark, View } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { PlayFrame } from "../src/player.ts";
import { Player, SCENE_TRANSITION, ZOOM_TRANSITION } from "../src/player.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

/** A block diagram with the ALU as one box. */
const outside: Beat = {
  script: [
    { say: "A processor is a few blocks wired together." },
    {
      add: [
        { id: "regs", use: "Box", props: { label: "registers" } },
        { id: "alu", use: "Box", props: { label: "ALU", width: 2 } },
        {
          id: "cpu",
          use: "Row",
          props: { items: ["regs", "alu"], gap: 2 },
          place: { at: "center" },
        },
      ],
    },
  ],
};

/** The ALU's inside, a group by the box's own id around its parts. */
function inside(transition: NonNullable<SceneOpening["transition"]>): Beat {
  return {
    scene: { name: "alu", transition },
    script: [
      {
        add: [
          { id: "adder", use: "Box", props: { label: "adder" } },
          { id: "shifter", use: "Box", props: { label: "shifter" } },
          {
            id: "alu",
            use: "Group",
            props: { items: ["adder", "shifter"], title: "ALU" },
          },
        ],
      },
      { say: "Inside, the adder and the shifter work side by side." },
    ],
  };
}

function story(...beats: Beat[]): Player {
  const p = new Player(shaper);
  beats.forEach((beat, i) =>
    p.push({ id: `b${i + 1}`, library: STANDARD_COMPONENTS, beat }),
  );
  return p;
}

/** A mark's box on screen, in the frame's 16 by 9 about its center. */
function onScreen(m: Mark, view: View): Box {
  const b = transformBox(m.matrix, pathBounds(m.path));
  if (m.fixed) {
    return b;
  }
  const at = (x: number, y: number) => [
    (x - view.center[0]) * view.zoom,
    (y - view.center[1]) * view.zoom,
  ];
  const [x0, y0] = at(b.x0, b.y0) as [number, number];
  const [x1, y1] = at(b.x1, b.y1) as [number, number];
  return { x0, y0, x1, y1 };
}

function screenOf(f: PlayFrame, key: string): Box {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(m !== undefined, `no mark ${key}`);
  return onScreen(m, f.view);
}

function near(a: Box, b: Box, what: string, eps = 1e-6): void {
  for (const k of ["x0", "y0", "x1", "y1"] as const) {
    assert.ok(
      Math.abs(a[k] - b[k]) < eps,
      `${what}: ${k} ${a[k]} against ${b[k]}`,
    );
  }
}

function adderRect(f: PlayFrame): string {
  const m = f.marks.find((x) => x.node === "adder" && x.glyph === undefined);
  assert.ok(m !== undefined, "the adder draws its box");
  return m.key;
}

void suite("zooming through a node", () => {
  void test("a dive takes longer than a fade, and only in sequence", () => {
    const p = story(outside, inside({ zoom: "alu" }));
    assert.ok(
      Math.abs(
        p.duration(1, "sequence") - p.duration(1, "alone") - ZOOM_TRANSITION,
      ) < 1e-9,
    );
    assert.equal(p.cut(1), ZOOM_TRANSITION);
    const faded = story(outside, inside("fade"));
    assert.equal(faded.cut(1), SCENE_TRANSITION);
  });

  void test("diving in, the inside appears within the box it is the inside of", () => {
    const p = story(outside, inside({ zoom: "alu" }));
    const box = p.end(0).nodes.get("alu")!.box;
    const early = p.frame(1, ZOOM_TRANSITION * 0.3, "sequence");
    const adder = early.marks.filter((m) => m.node === "adder");
    assert.ok(adder.length > 0, "the adder is already on its way in");
    assert.ok(
      adder.some((m) => m.opacity > 0),
      "and can be seen while still small",
    );
    for (const m of adder) {
      const b = transformBox(m.matrix, pathBounds(m.path));
      assert.ok(
        b.x0 >= box.x0 && b.x1 <= box.x1 && b.y0 >= box.y0 && b.y1 <= box.y1,
        `${m.key} sits inside the ALU's box`,
      );
    }
    // The camera is on its way in: it frames less than the whole scene.
    assert.ok(early.view.zoom > 1);
  });

  void test("the dive ends exactly where the new scene starts", () => {
    const p = story(outside, inside({ zoom: "alu" }));
    const key = adderRect(p.end(1));
    const last = p.frame(1, ZOOM_TRANSITION - 1e-9, "sequence");
    const after = p.frame(1, ZOOM_TRANSITION, "sequence");
    near(screenOf(last, key), screenOf(after, key), "the adder", 1e-4);
  });

  void test("the steps before the first line are done by the time the camera arrives, not played again", () => {
    const p = story(outside, inside({ zoom: "alu" }));
    const key = adderRect(p.end(1));
    const arrived = p.frame(1, ZOOM_TRANSITION + 0.05, "sequence");
    const m = arrived.marks.find((x) => x.key === key);
    assert.equal(m?.opacity, 1, "the adder does not fade in a second time");
    // Played alone there is no camera, so the adder arrives as written.
    const alone = p.frame(1, 0.05, "alone");
    assert.ok((alone.marks.find((x) => x.key === key)?.opacity ?? 0) < 1);
  });

  void test("the box and the group by its id morph into each other", () => {
    const p = story(outside, inside({ zoom: "alu" }));
    const mid = p.frame(1, ZOOM_TRANSITION * 0.5, "sequence");
    const alu = mid.marks.filter((m) => m.node === "alu");
    assert.ok(alu.length > 0, "the ALU stays on screen through the move");
    // Its own words go early, so they never sprawl across the inside.
    const late = p.frame(1, ZOOM_TRANSITION * 0.7, "sequence");
    const words = late.marks.filter(
      (m) =>
        m.node === "alu" && m.glyph !== undefined && m.key.includes("label"),
    );
    assert.ok(
      words.every((m) => m.opacity < 0.05),
      "the box's label is gone",
    );
  });

  void test("pulling back out starts from the inside as it ended and lands on the outside", () => {
    // The outside again, set before the first line for the camera.
    const back: Beat = {
      scene: { name: "cpu", transition: { zoom: "alu", out: true } },
      script: [outside.script[1]!, outside.script[0]!],
    };
    const p = story(outside, inside({ zoom: "alu" }), back);
    const key = adderRect(p.end(1));
    const ended = p.end(1);
    const first = p.frame(2, 0, "sequence");
    near(screenOf(first, key), screenOf(ended, key), "the adder", 1e-4);
    const regs = p
      .end(2)
      .marks.find((m) => m.node === "regs" && m.glyph === undefined)!.key;
    const last = p.frame(2, ZOOM_TRANSITION - 1e-9, "sequence");
    const landed = p.frame(2, ZOOM_TRANSITION, "sequence");
    near(screenOf(last, regs), screenOf(landed, regs), "the registers", 1e-4);
    // Halfway, the inside has shrunk into the ALU's box.
    const box = p.end(2).nodes.get("alu")!.box;
    const mid = p.frame(2, ZOOM_TRANSITION * 0.7, "sequence");
    const adder = mid.marks.find((m) => m.key === key);
    assert.ok(adder !== undefined && adder.opacity > 0, "still fading out");
    const b = transformBox(adder.matrix, pathBounds(adder.path));
    assert.ok(b.x0 >= box.x0 && b.x1 <= box.x1, "within the box");
  });

  void test("a dive names a node of the scene being left", () => {
    const left = foldBeat(EMPTY_SCENE, outside).end;
    const folded = foldBeat(left, inside({ zoom: "aul" }));
    assert.match(
      folded.issues.map((i) => i.message).join("\n"),
      /"zoom" names "aul", but the scene being left has no node "aul" \(did you mean "alu"\?\)/,
    );
    assert.deepEqual(foldBeat(left, inside({ zoom: "alu" })).issues, []);
  });

  void test("pulling back out needs its node there when the first line starts", () => {
    const left = foldBeat(EMPTY_SCENE, outside).end;
    const late: Beat = {
      scene: { name: "cpu", transition: { zoom: "alu", out: true } },
      script: [
        { say: "Back out." },
        { add: { id: "alu", use: "Box", props: { label: "ALU" } } },
      ],
    };
    assert.match(
      foldBeat(left, late)
        .issues.map((i) => i.message)
        .join("\n"),
      /"zoom" with "out" names "alu", but the new scene has no node "alu" when its first line starts.*add it in a step before the first line/,
    );
    const carried: Beat = {
      scene: {
        name: "cpu",
        transition: { zoom: "alu", out: true },
        carry: ["alu"],
      },
      script: [{ say: "Back out." }],
    };
    const ok = foldBeat(left, carried);
    assert.deepEqual(ok.issues, []);
    assert.equal(ok.zoom?.name, "alu");
  });

  void test("the cuts that name no node play as before", () => {
    const p = story(outside, inside("fade"));
    const mid = p.frame(1, SCENE_TRANSITION * 0.5, "sequence");
    assert.deepEqual(mid.view, { center: [0, 0], zoom: 1, rotate: 0 });
    // A fade does not hold the chapter's first steps done.
    const key = adderRect(p.end(1));
    const start = p.frame(1, SCENE_TRANSITION + 0.05, "sequence");
    assert.ok((start.marks.find((m) => m.key === key)?.opacity ?? 0) < 1);
  });
});
