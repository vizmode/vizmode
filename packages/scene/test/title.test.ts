import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue } from "../src/mark.ts";
import { Player } from "../src/player.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

const first: Beat = {
  scene: { name: "one", title: "1. The setup" },
  script: [
    { say: "First, the setup." },
    { add: { id: "a", use: "Box", props: { label: "a" } } },
    { set: "title", props: { color: "teal" } },
  ],
};

const second: Beat = {
  scene: { name: "two", title: "2. The bound" },
  script: [
    { say: "Then the bound." },
    { add: { id: "b", use: "Box", props: { label: "b" } } },
  ],
};

void suite("scene titles", () => {
  void test("the first scene with a title puts it across the top, fixed and over the rest", () => {
    const folded = foldBeat(EMPTY_SCENE, first);
    assert.deepEqual(folded.issues, []);
    const title = folded.start.nodes.find((n) => n.id === "title")!;
    assert.equal(title.use, "Text");
    assert.equal(title.props?.text, "1. The setup");
    assert.equal(title.fixed, true);
    const f = evaluateScene(folded.end, STANDARD_COMPONENTS, shaper);
    assert.deepEqual(
      f.issues.filter((i) => i.severity === "error").map(formatIssue),
      [],
    );
    const box = f.nodes.get("title")!.box;
    assert.ok(box.y1 > 3.8 && Math.abs((box.x0 + box.x1) / 2) < 1e-6);
  });

  void test("a later scene carries the title with its words changed, in the style it was given", () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const two = foldBeat(one.end, second);
    assert.deepEqual(two.issues, []);
    assert.deepEqual(
      two.start.nodes.map((n) => n.id),
      ["title"],
      "only the title crosses, uncarried nodes stay behind",
    );
    const title = two.start.nodes[0]!;
    assert.equal(title.props?.text, "2. The bound");
    assert.equal(title.props?.color, "teal", "its style kept");
  });

  void test("across the cut the title stays where it is while the old scene goes", () => {
    const p = new Player(shaper);
    p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: first });
    p.push({ id: "b2", library: STANDARD_COMPONENTS, beat: second });
    const before = p.end(0).nodes.get("title")!.box;
    const cut = p.frame(1, 0.3, "sequence");
    const marks = cut.marks.filter((m) => m.node === "title");
    assert.ok(marks.length > 0, "drawn through the cut");
    const after = p.frame(1, 1.5, "sequence").nodes.get("title")!.box;
    assert.ok(Math.abs(after.y1 - before.y1) < 1e-6, "at the same height");
  });

  // "bridge truss" (#194): a title set in its first scene was gone from
  // the next, opened without one, though the manual says it carries.
  const untitled: Beat = {
    scene: { name: "three" },
    script: [
      { say: "And then." },
      { add: { id: "c", use: "Box", props: { label: "c" } } },
    ],
  };

  void test("a scene opened without a title keeps the one before, words and style", () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const two = foldBeat(one.end, untitled);
    assert.deepEqual(two.issues, []);
    assert.deepEqual(
      two.end.nodes.map((n) => n.id),
      ["title", "c"],
    );
    const title = two.end.nodes[0]!;
    assert.equal(title.props?.text, "1. The setup");
    assert.equal(title.props?.color, "teal");
    // And on through another, then renamed by a scene that gives one.
    const three = foldBeat(two.end, { ...untitled, scene: { name: "four" } });
    assert.equal(
      three.end.nodes.find((n) => n.id === "title")?.props?.text,
      "1. The setup",
    );
    const four = foldBeat(three.end, second);
    assert.deepEqual(four.issues, []);
    assert.equal(
      four.end.nodes.find((n) => n.id === "title")?.props?.text,
      "2. The bound",
    );
  });

  void test('"title": null drops it, for good', () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const dropped = foldBeat(one.end, {
      ...untitled,
      scene: { name: "three", title: null },
    });
    assert.deepEqual(dropped.issues, []);
    assert.deepEqual(
      dropped.end.nodes.map((n) => n.id),
      ["c"],
    );
    const later = foldBeat(dropped.end, {
      ...untitled,
      scene: { name: "four" },
    });
    assert.ok(!later.end.nodes.some((n) => n.id === "title"));
    const both = foldBeat(one.end, {
      ...untitled,
      scene: { name: "three", title: null, carry: ["title"] },
    });
    assert.match(
      both.issues[0]!.message,
      /"title": null drops the title, but "carry" names "title"/,
    );
  });

  void test("a node an author named title carries only when carried, and a beat that adds its own takes its place", () => {
    // Stories made their own heading before scenes had titles; theirs
    // stay as they were committed.
    const own = foldBeat(EMPTY_SCENE, {
      scene: { name: "one" },
      script: [
        { say: "Hi." },
        { add: { id: "title", use: "Text", props: { text: "Mine" } } },
      ],
    });
    const next = foldBeat(own.end, untitled);
    assert.ok(!next.end.nodes.some((n) => n.id === "title"));
    // A scene that adds a "title" of its own after a titled one.
    const one = foldBeat(EMPTY_SCENE, first);
    const replaced = foldBeat(one.end, {
      scene: { name: "two" },
      script: [
        { say: "Hi." },
        { add: { id: "title", use: "Text", props: { text: "Another" } } },
      ],
    });
    assert.deepEqual(replaced.issues, []);
    assert.equal(
      replaced.end.nodes.find((n) => n.id === "title")?.props?.text,
      "Another",
    );
  });

  // A story committed before titles carried: scene 1 titled, scene 2
  // opened without one, and a later beat of scene 2 adding its own
  // "title". It must still replay, and from that add on play as it did.
  const later: Beat = {
    script: [
      { say: "Now its own heading." },
      {
        add: {
          id: "title",
          use: "Text",
          props: { text: "Its own", size: 0.4 },
          place: { at: "top", margin: 0.5 },
        },
        at: "own",
      },
      { say: "And on." },
      { set: "title", props: { color: "teal" }, at: "on" },
    ],
  };

  void test("a later beat adding its own title takes the carried one's place, and plays as it did", () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const two = foldBeat(one.end, untitled);
    assert.equal(two.end.titleCarried, true);
    const three = foldBeat(two.end, later);
    assert.deepEqual(three.issues, []);
    const titles = three.end.nodes.filter((n) => n.id === "title");
    assert.equal(titles.length, 1);
    assert.equal(titles[0]!.props?.text, "Its own");
    assert.equal(titles[0]!.props?.color, "teal");
    // As it was before titles carried, as "title": null makes it now.
    const was = foldBeat(
      foldBeat(one.end, { ...untitled, scene: { name: "three", title: null } })
        .end,
      later,
    );
    assert.deepEqual(was.issues, []);
    assert.deepEqual(three.end.nodes, was.end.nodes);
    // Its own title is the author's: the next scene does not carry it.
    const four = foldBeat(three.end, { ...untitled, scene: { name: "four" } });
    assert.ok(!four.end.nodes.some((n) => n.id === "title"));
    // Played, every frame from the add on is the one it was.
    const play = (bare: boolean) => {
      const p = new Player(shaper);
      p.push({ id: "b1", library: STANDARD_COMPONENTS, beat: first });
      p.push({
        id: "b2",
        library: STANDARD_COMPONENTS,
        beat: bare
          ? { ...untitled, scene: { name: "three", title: null } }
          : untitled,
      });
      p.push({ id: "b3", library: STANDARD_COMPONENTS, beat: later });
      return p;
    };
    const now = play(false);
    const then = play(true);
    const length = now.duration(2, "alone");
    assert.equal(length, then.duration(2, "alone"));
    const same = (t: number) =>
      JSON.stringify(now.frame(2, t, "alone").marks) ===
      JSON.stringify(then.frame(2, t, "alone").marks);
    const steps = 40;
    const matches = Array.from({ length: steps + 1 }, (_, i) =>
      same((length * i) / steps),
    );
    // The carried title goes as the beat starts, so all of it is as was.
    assert.ok(
      matches.every(Boolean),
      matches.map((d) => (d ? "=" : "x")).join(""),
    );
    // The beat before still shows the carried title, as the manual says.
    assert.ok(now.end(1).nodes.has("title"));
    assert.ok(!then.end(1).nodes.has("title"));
  });

  void test("once the scene has added its own title, another add is the duplicate it always was", () => {
    const one = foldBeat(EMPTY_SCENE, first);
    const three = foldBeat(foldBeat(one.end, untitled).end, later);
    const again = foldBeat(three.end, later);
    assert.match(
      again.issues[0]!.message,
      /there is already a node "title"; use set to change it/,
    );
  });

  void test("says what a title is when it is not text, or when the id is taken", () => {
    const bad = foldBeat(EMPTY_SCENE, {
      scene: { name: "x", title: 3 as unknown as string },
      script: [],
    });
    assert.match(bad.issues[0]!.message, /"title" is the text across the top/);
    const taken = foldBeat(
      foldBeat(EMPTY_SCENE, {
        script: [{ add: { id: "title", use: "Box", props: { label: "t" } } }],
      }).end,
      { scene: { name: "y", title: "Hi" }, script: [] },
    );
    assert.match(
      taken.issues[0]!.message,
      /has a Box by that id; rename that node/,
    );
  });
});
