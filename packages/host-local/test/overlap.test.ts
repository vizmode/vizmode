/**
 * Lint gaps and declared overlap (#193): each case is one the test
 * sessions' reports met, rebuilt in a few small beats.
 *
 * A component's own marks over its own words, a dot or a disc laid over
 * a name, are warned of as another node's are, and so is a part whose
 * outline cuts across the box its own words sit in. Parts it layers on
 * purpose, a far leg behind the body, stay quiet. A drawing past the
 * bounds() its component declares is warned of, naming the part and by
 * how much, at the values an animate passes through. A fitted node
 * keeps under the scene's title. And a set may declare that its node
 * passes over or into another ("overlap"), which quiets the warnings
 * between the two until the node is placed anew.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { evaluateScene } from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-overlap-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `o${++counter}`;
  return Session.open(
    id,
    localHost({ session: id, shaper, tts: null, root, inProcess: true }),
  );
}

/** Commits every beat but the last, checks the last, and gives its lines. */
async function lastSaid(
  beats: readonly unknown[],
): Promise<{ errors: readonly string[]; warnings: readonly string[] }> {
  const s = await session();
  for (const beat of beats.slice(0, -1)) {
    const r = await s.submit(beat);
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  }
  const r = await s.draft({ ...(beats.at(-1) as object), draft: true });
  return { errors: r.ok ? [] : r.errors, warnings: r.warnings };
}

/** The one line that matches, failing with every line when none does. */
function line(lines: readonly string[], pattern: RegExp): string {
  const found = lines.find((l) => pattern.test(l));
  assert.ok(found !== undefined, lines.join("\n"));
  return found;
}

/** Fails, with every line, if any line matches. */
function none(lines: readonly string[], pattern: RegExp): void {
  assert.ok(!lines.some((l) => pattern.test(l)), lines.join("\n"));
}

/**
 * "Four chambers": a heart's chamber names, with the blood's flow dots,
 * circles of the same component, drawn over them.
 */
const HEART = (dot: number, at: string) => `
import { component, z, circle, rect, text } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [
    rect(3, 2, { key: "rv", fill: "#7a2030", at: [0, 0] }),
    text("Right ventricle", { key: "name", size: 0.3, align: "center", valign: "middle", color: "white" }),
    circle(${dot}, { key: "dTri0", fill: "#5b8def", stroke: "none", at: ${at} }),
  ],
});`;

/**
 * "Why water is bent": a hydrogen atom, its letter in its circle, and
 * a lone-pair lobe of the same molecule swung over it.
 */
const WATER = (lobe: string) => `
import { component, z, circle, ellipse, text } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [
    circle(0.35, { key: "h1", fill: "white", stroke: "#333", at: [1.2, 0] }),
    text("H", { key: "h1Name", size: 0.35, align: "center", valign: "middle", color: "#333", at: [1.2, 0] }),
    ellipse(0.5, 0.22, { key: "lobe1", fill: "#9b59b6", at: ${lobe} }),
  ],
});`;

/**
 * "How a Bill Becomes Law": the committee's seats, each a box with its
 * member's name, and the pile of bills on the committee's table.
 */
const COMMITTEE = (pile: string) => `
import { component, z, group, rect, text } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [
    group({ key: "seats" }, [
      rect(1.4, 0.7, { key: "s1", fill: "#eef", stroke: "#335", at: [-1, 0] }),
      text("Ann", { key: "n1", size: 0.3, align: "center", valign: "middle", at: [-1, 0] }),
      rect(1.4, 0.7, { key: "s2", fill: "#eef", stroke: "#335", at: [1, 0] }),
      text("Bo", { key: "n2", size: 0.3, align: "center", valign: "middle", at: [1, 0] }),
    ]),
    rect(0.9, 0.5, { key: "pile", fill: "#c9a46a", stroke: "none", at: ${pile} }),
  ],
});`;

/** A dog whose far legs are drawn behind its body, on purpose. */
const DOG = `
import { component, z, rect, ellipse, text } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [
    rect(0.25, 1.2, { key: "legFar", fill: "#864", at: [0.6, -0.5] }),
    ellipse(1.2, 0.5, { key: "body", fill: "#a86" }),
    rect(0.25, 1.2, { key: "legNear", fill: "#a86", stroke: "#553", at: [-0.5, -0.6] }),
    text("Rex", { key: "name", size: 0.3, align: "center", valign: "middle", at: [0, 0.1] }),
  ],
});`;

const SAY = { say: "The heart pumps blood through four chambers." };

void suite("a component's own marks over its own words", () => {
  void test("a flow dot laid over a chamber's name is warned of, small or large", async () => {
    for (const r of [0.04, 0.08, 0.15]) {
      const { warnings } = await lastSaid([
        {
          library: { Heart: HEART(r, "[0.12, 0]") },
          script: [SAY, { add: { id: "heart", use: "Heart" } }],
        },
      ]);
      // Before: no warning at 0.04, 0.08 or 0.15.
      assert.match(
        line(warnings, /"heart"/),
        /^node "heart": its "dTri0" lies over its own text "Right ventricle" \(\d+ of 14 letters\), so the two run together; move one of them apart in its drawing$/,
      );
    }
  });

  void test("a dot clear of the name, and the box the name sits in, stay quiet", async () => {
    const { warnings } = await lastSaid([
      {
        library: { Heart: HEART(0.08, "[0, -0.7]") },
        script: [SAY, { add: { id: "heart", use: "Heart" } }],
      },
    ]);
    none(warnings, /"heart"/);
  });

  void test("a lone-pair lobe swung over a hydrogen's letter is warned of", async () => {
    const { warnings } = await lastSaid([
      {
        library: { Water: WATER("[1.55, 0.12]") },
        script: [
          {
            say: "At one hundred eighty degrees, the lobes meet the hydrogens.",
          },
          { add: { id: "w", use: "Water" } },
        ],
      },
    ]);
    // Before: no warning.
    assert.match(
      line(warnings, /"w"/),
      /^node "w": its "lobe1" lies over its own text "H" \(1 letter\)/,
    );
  });

  void test("a pile of bills laid over a seat's name is warned of", async () => {
    const { warnings } = await lastSaid([
      {
        library: { Committee: COMMITTEE("[-0.6, 0.2]") },
        script: [
          { say: "The bill goes to committee." },
          { add: { id: "c", use: "Committee" } },
        ],
      },
    ]);
    // Before: no warning.
    assert.match(
      line(warnings, /"c"/),
      /^node "c": its "pile" lies over its own text "Ann" \(\d of 3 letters\), so the two run together; move one of them apart in its drawing$/,
    );
  });

  void test("the pile set clear of the seats, and legs drawn behind and over a dog's body, stay quiet", async () => {
    const { warnings } = await lastSaid([
      {
        library: { Committee: COMMITTEE("[0, 1]"), Dog: DOG },
        script: [
          { say: "The bill goes to committee." },
          {
            add: {
              id: "c",
              use: "Committee",
              place: { at: "left", margin: 1 },
            },
          },
          { add: { id: "d", use: "Dog", place: { at: "right", margin: 1 } } },
        ],
      },
    ]);
    none(warnings, /"c"|"d"/);
  });
});

/**
 * "How Birds Descended": a dinosaur whose tail feathers fan out past
 * the bounds() it declares as its param "e" falls to 0.
 */
const DINO = `
import { component, z, polygon, ellipse } from "vizmode";
export default component({
  props: z.object({ e: z.number() }),
  render: (p) => [
    ellipse(1.6, 0.9, { key: "body", fill: "#7a6" }),
    polygon([[-1.4, 0], [-3.4 - 0.7 * (1 - p.e), 0.6], [-3.4 - 0.7 * (1 - p.e), -0.6]], { key: "tail", fill: "#584" }),
  ],
  bounds: () => [-3.8, -1.45, 2.6, 2.0],
});`;

void suite("a drawing past the bounds() its component declares", () => {
  void test("is warned of with the part and by how much, at the values an animate passes", async () => {
    const { warnings } = await lastSaid([
      {
        params: { e: { value: 1, min: 0, max: 1 } },
        library: { Dino: DINO },
        script: [
          { say: "Its feathers spread as the line moves toward birds." },
          { add: { id: "dino", use: "Dino", props: { e: { $: "e" } } } },
          { animate: "e", to: 0, at: "spread", over: "birds" },
        ],
      },
    ]);
    // Before: no warning; the check trusted bounds().
    assert.match(
      line(warnings, /"dino"/),
      /node "dino": its drawing runs 0\.3 past the left of its bounds\(\), x0 -3\.8, at its "tail"; placing and fitting go by bounds\(\), so make x0 -4\.1, or draw within them$/,
    );
  });

  void test("is quiet while the drawing keeps within them", async () => {
    const { warnings } = await lastSaid([
      {
        params: { e: { value: 1, min: 0, max: 1 } },
        library: { Dino: DINO },
        script: [
          { say: "Its feathers spread as the line moves toward birds." },
          { add: { id: "dino", use: "Dino", props: { e: { $: "e" } } } },
          { animate: "e", to: 0.6, at: "spread", over: "birds" },
        ],
      },
    ]);
    none(warnings, /bounds\(\)/);
  });
});

/** Five boxes and a Graph of them, placed off center and fitted. */
function tree(dy: number): unknown {
  const names = ["Dinosaurs", "Theropods", "Sauropods", "Birds", "T. rex"];
  return {
    scene: { name: "tree", title: "The dinosaur family tree" },
    script: [
      { say: "Here is the family tree." },
      {
        add: [
          ...names.map((label, i) => ({
            id: `n${i}`,
            use: "Box",
            props: { label },
          })),
          {
            id: "tree",
            use: "Graph",
            props: {
              items: names.map((_, i) => `n${i}`),
              edges: ["n0->n1", "n0->n2", "n1->n3", "n1->n4"],
            },
            place: [{ at: "center", offset: [-1.2, dy] }, { fit: true }],
          },
        ],
      },
    ],
  };
}

void suite("a fitted node keeps under the scene's title", () => {
  void test("a Graph placed off center and fitted no longer grows into the title", async () => {
    for (const dy of [-0.2, 0.15, 0.8]) {
      const s = await session();
      const r = await s.submit(tree(dy));
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      // Before, at 0.15: no warning, and the "Dinosaurs" box over the
      // title in the picture.
      none(r.warnings, /"title"/);
      const frame = evaluateScene(s.scene(), s.library(), shaper);
      const box = (id: string) => frame.nodes.get(id)!.box;
      assert.ok(
        box("tree").y1 <= box("title").y0 - 0.25,
        JSON.stringify({ dy, tree: box("tree"), title: box("title") }),
      );
    }
  });
});

/** "How a Bill Becomes Law": a bill, a hopper, and the bill's copies. */
const CHAMBER = {
  script: [
    { say: "A member drops the bill into the hopper." },
    {
      add: [
        {
          id: "hopper",
          use: "Box",
          props: { label: "hopper", width: 2.4, height: 1.4 },
          place: { at: "center", offset: [0, -1] },
        },
        {
          id: "bill",
          use: "Box",
          props: { label: "H.R. 1234", width: 2.2 },
          place: { at: "center", offset: [0, 2] },
        },
        {
          id: "sbill",
          use: "Box",
          props: { label: "H.R. 1234", width: 2.2 },
          place: { at: "center", offset: [4, 2] },
        },
      ],
    },
  ],
};

/** The bill dropped down into the hopper, with "overlap" given or not. */
const DROP = (overlap?: unknown) => ({
  script: [
    { say: "It drops in, and the clerk numbers it." },
    {
      set: "bill",
      place: { beside: "hopper", side: "above", gap: -0.6 },
      at: "drops",
      ...(overlap === undefined ? {} : { overlap }),
    },
  ],
});

void suite('a set may declare an overlap ("overlap")', () => {
  void test("a bill dropped into its hopper is warned of, unless the set declares it", async () => {
    const without = await lastSaid([CHAMBER, DROP()]);
    // Before, and still without "overlap": warnings between the two,
    // which now offer it.
    assert.match(
      line(without.warnings, /"bill".*"hopper"|"hopper".*"bill"/),
      /; if it is meant to, "overlap": "(hopper|bill)" on the step that places it says so$/,
    );
    const declared = await lastSaid([CHAMBER, DROP("hopper")]);
    assert.deepEqual(declared.errors, []);
    none(declared.warnings, /"bill".*"hopper"|"hopper".*"bill"/);
  });

  void test("two copies merging into one are quiet while one flies onto the other", async () => {
    const merge = (overlap?: unknown) => ({
      script: [
        { say: "The two versions are merged into one text." },
        {
          set: "bill",
          place: { at: "center", offset: [4, 2.1] },
          at: "merged",
          ...(overlap === undefined ? {} : { overlap }),
        },
      ],
    });
    const without = await lastSaid([CHAMBER, merge()]);
    line(without.warnings, /"bill".*"sbill"|"sbill".*"bill"/);
    const declared = await lastSaid([CHAMBER, merge(["sbill"])]);
    assert.deepEqual(declared.errors, []);
    none(declared.warnings, /"bill".*"sbill"|"sbill".*"bill"/);
  });

  void test("holds until a later set places the node anew, and null ends it", async () => {
    const s = await session();
    for (const beat of [CHAMBER, DROP("hopper")]) {
      const r = await s.submit(beat);
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    }
    const node = (id: string) => s.scene().nodes.find((n) => n.id === id)!;
    assert.deepEqual(node("bill").overlap, ["hopper"]);
    // A change that leaves it where it is keeps the declaration.
    let r = await s.submit({
      script: [
        { say: "The clerk stamps it." },
        { set: "bill", props: { label: "H.R. 1" }, at: "stamps" },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(node("bill").overlap, ["hopper"]);
    r = await s.submit({
      script: [
        { say: "It goes to committee." },
        {
          set: "bill",
          place: { at: "center", offset: [-4, 2] },
          at: "committee",
        },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.equal(node("bill").overlap, undefined);
    // Dropped in again, undeclared, it is warned of again.
    const again = await s.draft({ ...DROP(), draft: true });
    line(again.warnings, /"bill".*"hopper"|"hopper".*"bill"/);
    const ended = await s.draft({
      draft: true,
      script: [
        { say: "It drops in." },
        {
          set: "bill",
          place: { beside: "hopper", side: "above", gap: -0.6 },
          overlap: "hopper",
          at: "drops",
        },
        { set: "bill", overlap: null, at: "in" },
      ],
    });
    line(ended.warnings, /"bill".*"hopper"|"hopper".*"bill"/);
  });

  void test("names nodes in the scene, whole, other than its own", async () => {
    const said = async (overlap: unknown) => {
      const { errors } = await lastSaid([CHAMBER, DROP(overlap)]);
      return errors.join("\n");
    };
    assert.match(
      await said("hoper"),
      /"overlap" names "hoper", but there is no node "hoper" \(did you mean "hopper"\?\)/,
    );
    assert.match(
      await said("hopper.label"),
      /"overlap" names "hopper.label", a part; name the whole node, "hopper", since what it quiets is between nodes/,
    );
    assert.match(
      await said("bill"),
      /"overlap" names "bill", which is the node it is set on; name the others it passes over or into/,
    );
    assert.match(
      await said(3),
      /overlap: the nodes it passes over or into on purpose/,
    );
  });

  void test("an add may declare it too, for a node added already tucked in", async () => {
    const hopper = {
      id: "hopper",
      use: "Box",
      props: { label: "hopper", width: 2.4, height: 1.4 },
      place: { at: "center", offset: [0, -1] },
    };
    const tucked = (overlap?: unknown) => ({
      script: [
        { say: "The bill sits in the hopper." },
        { add: hopper },
        {
          add: {
            id: "bill",
            use: "Box",
            props: { label: "H.R. 1234", width: 2.2 },
            place: { beside: "hopper", side: "above", gap: -0.6 },
          },
          ...(overlap === undefined ? {} : { overlap }),
        },
      ],
    });
    // Undeclared, the warning offers it, on the step that places it.
    const without = await lastSaid([tucked()]);
    assert.match(
      line(without.warnings, /"bill".*"hopper"|"hopper".*"bill"/),
      /; if it is meant to, "overlap": "(hopper|bill)" on the step that places it says so$/,
    );
    const s = await session();
    const r = await s.submit(tucked("hopper"));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    none(r.warnings, /"bill".*"hopper"|"hopper".*"bill"/);
    const node = (id: string) => s.scene().nodes.find((n) => n.id === id)!;
    assert.deepEqual(node("bill").overlap, ["hopper"]);
    // A set that places it anew ends it, as it ends one a set declared.
    const moved = await s.submit({
      script: [
        { say: "It goes to committee." },
        {
          set: "bill",
          place: { at: "center", offset: [-4, 2] },
          at: "committee",
        },
      ],
    });
    assert.ok(moved.ok, moved.ok ? "" : moved.errors.join("\n"));
    assert.equal(node("bill").overlap, undefined);
  });

  void test("an add's overlap is checked as a set's, and belongs on the step", async () => {
    const said = async (beat: unknown) => {
      const { errors } = await lastSaid([beat]);
      return errors.join("\n");
    };
    const add = (node: object, overlap?: unknown) => ({
      script: [
        { say: "The bill sits in the hopper." },
        { add: { id: "hopper", use: "Box", props: { label: "hopper" } } },
        {
          add: { id: "bill", use: "Box", props: { label: "bill" }, ...node },
          ...(overlap === undefined ? {} : { overlap }),
        },
      ],
    });
    assert.match(
      await said(add({}, "hoper")),
      /"overlap" names "hoper", but there is no node "hoper" \(did you mean "hopper"\?\)/,
    );
    assert.match(
      await said(add({}, "bill")),
      /"overlap" names "bill", which is the node it is added; name the others it passes over or into/,
    );
    assert.match(
      await said(add({ overlap: "hopper" })),
      /"overlap" goes on the step, beside "add": \{"add": \{"id": "bill", …\}, "overlap": "hopper"\}/,
    );
    // Nodes added together may each be named for the others.
    const s = await session();
    const r = await s.submit({
      script: [
        { say: "Two copies arrive as one." },
        {
          add: [
            { id: "a", use: "Box", props: { label: "copy" } },
            { id: "b", use: "Box", props: { label: "copy" } },
          ],
          overlap: ["a", "b"],
        },
      ],
    });
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    const node = (id: string) => s.scene().nodes.find((n) => n.id === id)!;
    assert.deepEqual(node("a").overlap, ["b"]);
    assert.deepEqual(node("b").overlap, ["a"]);
  });
});
