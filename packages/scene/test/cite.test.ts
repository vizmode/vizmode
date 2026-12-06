import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Issue } from "../src/mark.ts";
import { markBox } from "../src/mark.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { schedule } from "../src/schedule.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[]): Frame {
  const s: Scene = { name: "test", nodes, params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): Issue[] {
  return f.issues.filter((i) => i.severity === "error");
}

void suite("citations", () => {
  void test("a cited node wears a badge at its top right corner, by its confidence", () => {
    const f = run([
      { id: "a", use: "Text", props: { text: "Claim" }, cite: "src" },
      {
        id: "b",
        use: "Text",
        props: { text: "Checked" },
        place: { center: [0, -2] },
        confidence: "verified",
      },
      {
        id: "c",
        use: "Text",
        props: { text: "Argued" },
        place: { center: [0, 2] },
        cite: ["x", "y"],
        confidence: "contested",
      },
      {
        id: "d",
        use: "Text",
        props: { text: "Plain" },
        place: { center: [3, 0] },
      },
    ]);
    assert.deepEqual(errors(f), []);
    const keys = (id: string) =>
      f.marks.filter((m) => m.key.startsWith(`${id}/~cite/`)).map((m) => m.key);
    assert.deepEqual(keys("a"), ["a/~cite/ring", "a/~cite/dot"]);
    assert.deepEqual(keys("b"), ["b/~cite/ring", "b/~cite/check"]);
    assert.deepEqual(keys("c"), [
      "c/~cite/ring",
      "c/~cite/hook",
      "c/~cite/point",
    ]);
    assert.deepEqual(keys("d"), []);
    const box = f.nodes.get("a")!.box;
    const ring = markBox(f.marks.find((m) => m.key === "a/~cite/ring")!);
    const cx = (ring.x0 + ring.x1) / 2;
    const cy = (ring.y0 + ring.y1) / 2;
    assert.ok(Math.abs(cx - box.x1) < 0.1 && Math.abs(cy - box.y1) < 0.1);
    // The badge follows its node's marks in the draw order.
    const order = f.marks.map((m) => m.node);
    assert.ok(order.lastIndexOf("a") < order.indexOf("b"));
  });

  void test("a badge takes no room and draws no warning, though it may stand past the frame", () => {
    // In the frame's top right corner, where the badge stands past it.
    const nodes = (cite: boolean): SceneNode[] => [
      {
        id: "a",
        use: "Text",
        props: { text: "Corner" },
        place: { at: "topRight", margin: 0.05 },
        ...(cite ? { cite: "s" } : {}),
      },
      {
        id: "b",
        use: "Text",
        props: { text: "Below" },
        place: { beside: "a", side: "below", gap: 0.05, align: "end" },
        ...(cite ? { cite: "s" } : {}),
      },
    ];
    const plain = run(nodes(false));
    const cited = run(nodes(true));
    const ring = markBox(cited.marks.find((m) => m.key === "a/~cite/ring")!);
    assert.ok(ring.x1 > 8 - 0.05, "the badge stands at the frame's edge");
    assert.deepEqual(cited.nodes.get("a")!.box, plain.nodes.get("a")!.box);
    assert.deepEqual(cited.nodes.get("b")!.box, plain.nodes.get("b")!.box);
    assert.deepEqual(
      cited.issues.map((i) => i.message),
      plain.issues.map((i) => i.message),
    );
  });

  void test("a line's citation goes to its caption, through the fold and the schedule", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Cited.", cite: "festinger", confidence: "contested" },
        { say: "Checked.", confidence: "verified" },
        { say: "Plain." },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.lines[0]!.cite, {
      sources: ["festinger"],
      confidence: "contested",
    });
    assert.deepEqual(folded.lines[1]!.cite, {
      sources: [],
      confidence: "verified",
    });
    assert.equal(folded.lines[2]!.cite, undefined);
    const lines = schedule(folded, new Map()).lines;
    assert.equal(lines[0]!.cite?.confidence, "contested");
  });

  void test("a set changes a node's citation and link, and null takes them away", () => {
    const start = foldBeat(EMPTY_SCENE, {
      script: [
        {
          add: {
            id: "n",
            use: "Text",
            props: { text: "n" },
            cite: "a",
            link: "https://example.org",
          },
        },
      ],
    }).end;
    const changed = foldBeat(start, {
      script: [{ set: "n", confidence: "verified", cite: ["a", "b"] }],
    }).end.nodes[0]!;
    assert.deepEqual(changed.cite, ["a", "b"]);
    assert.equal(changed.confidence, "verified");
    const cleared = foldBeat(start, {
      script: [{ set: "n", cite: null, confidence: null, link: null }],
    }).end.nodes[0]!;
    assert.equal(cleared.cite, undefined);
    assert.equal(cleared.confidence, undefined);
    assert.equal(cleared.link, undefined);
  });
});

void suite("links", () => {
  const code = (props: Record<string, unknown>) =>
    run([
      {
        id: "code",
        use: "Code",
        props: { source: "a\nb\nc", start: 40, ...props },
      },
    ]);

  void test("a node's own link reaches its info", () => {
    const f = run([
      {
        id: "n",
        use: "Box",
        props: { label: "x" },
        link: "https://example.org/x",
      },
    ]);
    assert.equal(f.nodes.get("n")!.link, "https://example.org/x");
  });

  void test("a Code panel links to its file at the lines it shows", () => {
    const github = code({
      file: "src/app.ts",
      repo: "https://github.com/org/repo",
    });
    assert.deepEqual(errors(github), []);
    assert.equal(
      github.nodes.get("code")!.link,
      "https://github.com/org/repo/blob/HEAD/src/app.ts#L40-L42",
    );
    // Scrolled, it links to the lines in view.
    assert.equal(
      code({
        file: "./src/my file.ts",
        repo: "https://git.example.org/org/repo/-/blob/main/",
        show: [41, 41],
      }).nodes.get("code")!.link,
      "https://git.example.org/org/repo/-/blob/main/src/my%20file.ts#L41",
    );
    // A file alone is named over the panel, and links nowhere.
    const named = code({ file: "src/app.ts" });
    assert.equal(named.nodes.get("code")!.link, undefined);
    assert.ok(named.marks.some((m) => m.key.startsWith("code/file/")));
    assert.ok(!named.marks.some((m) => m.key === "code/opens"));
    assert.ok(github.marks.some((m) => m.key === "code/opens"));
    // The name is inside the node's box, so nothing is placed over it.
    const box = github.nodes.get("code")!.box;
    for (const m of github.marks.filter((m) =>
      m.key.startsWith("code/file/"),
    )) {
      assert.ok(markBox(m).y1 <= box.y1 + 1e-9);
    }
  });

  void test("a repository that is not a web address is refused, naming the prop", () => {
    const f = code({ file: "a.ts", repo: "javascript:alert(1)" });
    const e = errors(f)[0];
    assert.equal(e?.prop, "repo");
    assert.match(e?.message ?? "", /not an http or https address/);
  });

  void test("without a file the panel is as it was", () => {
    const before = code({});
    const withRepo = code({ repo: "https://github.com/org/repo" });
    assert.deepEqual(
      withRepo.nodes.get("code")!.box,
      before.nodes.get("code")!.box,
    );
    assert.equal(withRepo.nodes.get("code")!.link, undefined);
  });
});
