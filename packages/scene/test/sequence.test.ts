import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { foldBeat } from "../src/beat.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Box } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function sequence(props: Record<string, unknown>): SceneNode {
  return { id: "s", use: "Sequence", props };
}

function run(...nodes: SceneNode[]): Frame {
  return draw({ name: "t", nodes, params: {}, camera: {} });
}

function draw(scene: Scene): Frame {
  return evaluateScene(scene, STANDARD_COMPONENTS, shaper);
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function drawn(marks: readonly Mark[]): Box {
  assert.ok(marks.length > 0, "nothing drawn");
  const bs = marks.map((m) => transformBox(m.matrix, pathBounds(m.path)));
  return {
    x0: Math.min(...bs.map((b) => b.x0)),
    y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)),
    y1: Math.max(...bs.map((b) => b.y1)),
  };
}

/** The marks keyed under a path within the node, "m1/shaft". */
function keyed(f: Frame, path: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === `s/${path}` || m.key.startsWith(`s/${path}/`),
  );
}

function box(f: Frame, path: string): Box {
  return drawn(keyed(f, path));
}

/** A lifeline's x, from the middle of its dashed line. */
function lifelineX(f: Frame, name: string): number {
  const b = box(f, `lifelines/${name}/line`);
  return (b.x0 + b.x1) / 2;
}

/** The y an arrow runs at, from its shaft's foot. */
function arrowY(f: Frame, key: string): number {
  return box(f, `${key}/shaft`).y0;
}

const EXCHANGE = {
  lifelines: ["Client", "Server", { label: "Data store", name: "store" }],
  messages: [
    { from: "Client", to: "Server", label: "ask" },
    { from: "Server", to: "store", label: "look up" },
    { from: "store", to: "Server", label: "found", kind: "reply" },
    { from: "Server", to: "Client", label: "answer", kind: "reply" },
  ],
};

void suite("Sequence", () => {
  void test("lifelines stand in order, each a head over a dashed line, keyed by name", () => {
    const f = run(sequence(EXCHANGE));
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const xs = ["Client", "Server", "store"].map((n) => lifelineX(f, n));
    assert.ok(xs[0]! < xs[1]! && xs[1]! < xs[2]!, "left to right");
    for (const name of ["Client", "Server", "store"]) {
      const head = box(f, `lifelines/${name}/head`);
      const line = box(f, `lifelines/${name}/line`);
      assert.ok(head.y0 >= line.y1 - 1e-6, `${name}'s head is over its line`);
      assert.ok(
        keyed(f, `lifelines/${name}/line`).every((m) => m.dash !== null),
        "dashed",
      );
    }
    // A label with spaces keys its lifeline with "_" for them.
    const spaced = run(
      sequence({
        lifelines: ["Front desk", "Back office"],
        messages: [{ from: "Front desk", to: "Back_office", label: "pass" }],
      }),
    );
    assert.deepEqual(errors(spaced), []);
    assert.ok(keyed(spaced, "lifelines/Front_desk/line").length > 0);
  });

  void test("lifelines stand as far apart as their labels need", () => {
    const short = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [{ from: "A", to: "B", label: "go" }],
      }),
    );
    const long = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "a much longer label than the other" },
        ],
      }),
    );
    const gap = (f: Frame) => lifelineX(f, "B") - lifelineX(f, "A");
    const label = box(long, "m1/label");
    assert.ok(gap(long) > gap(short) + 1, "wider for the longer label");
    assert.ok(
      label.x1 - label.x0 < gap(long),
      "the label fits between its lifelines",
    );
    // A label across a lifeline in between widens the gaps it spans.
    const across = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "C", label: "a long label across the middle one" },
        ],
      }),
    );
    const l = box(across, "m1/label");
    assert.ok(l.x1 - l.x0 < lifelineX(across, "C") - lifelineX(across, "A"));
  });

  void test("rows are evenly spaced, and a label that wraps grows only its row", () => {
    const f = run(sequence(EXCHANGE));
    const ys = ["m1", "m2", "m3", "m4"].map((k) => arrowY(f, k));
    const steps = ys.slice(1).map((y, i) => ys[i]! - y);
    assert.ok(
      steps.every((d) => d > 0),
      "rows go down",
    );
    assert.ok(
      Math.max(...steps) - Math.min(...steps) < 1e-6,
      `evenly spaced: ${steps.join(", ")}`,
    );
    // Narrowed by its width, a long label wraps and its row grows.
    const wrapped = run(
      sequence({
        width: 5,
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "B", label: "one" },
          {
            from: "A",
            to: "C",
            label: "a label long enough to wrap onto two lines at least",
          },
          { from: "C", to: "A", label: "three", kind: "reply" },
        ],
      }),
    );
    const w = ["m1", "m2", "m3"].map((k) => arrowY(wrapped, k));
    const label = box(wrapped, "m3/label");
    const two = box(wrapped, "m2/label");
    assert.ok(two.y1 - two.y0 > 1.6 * (label.y1 - label.y0), "wrapped");
    assert.ok(w[0]! - w[1]! > w[1]! - w[2]! + 0.2, "its row grew");
  });

  void test("rows are keyed m1, n1, … by kind and place, or by their own key", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "one" },
          { note: "aside", over: "A" },
          { from: "B", to: "A", label: "two", kind: "reply", key: "back" },
          { from: "A", to: "B", label: "three" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    for (const key of ["m1", "n1", "back", "m3"]) {
      assert.ok(keyed(f, key).length > 0, key);
    }
    assert.equal(keyed(f, "m2").length, 0);
    // A focus on a message lights it and the bar it starts, nothing else.
    const lit = partMarks("s", "m1", f.nodes.get("s")!, f.marks);
    assert.ok(typeof lit !== "string");
    assert.ok(lit.every((m) => m.key.startsWith("s/m1/")));
    assert.ok(lit.some((m) => m.key === "s/m1/bar"));
  });

  void test("each kind draws as it should", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "B", label: "call" },
          { from: "B", to: "C", label: "async", kind: "async" },
          { from: "B", to: "B", label: "self" },
          { from: "B", to: "A", label: "reply", kind: "reply" },
          { from: "A", to: "C", label: "lost", kind: "lost" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    const one = (path: string) => {
      const ms = keyed(f, path);
      assert.equal(ms.length, 1, path);
      return ms[0]!;
    };
    // A call: solid, a filled head, and a bar on its receiver.
    assert.equal(one("m1/shaft").dash, null);
    assert.notEqual(one("m1/head").fill, null);
    assert.ok(keyed(f, "m1/bar").length > 0);
    // Async: an open head, and no bar.
    assert.equal(one("m2/head").fill, null);
    assert.equal(keyed(f, "m2/bar").length, 0);
    // A reply: dashed, and the bar it ends runs from its call to it.
    assert.ok(one("m4/shaft").dash !== null);
    const bar = box(f, "m1/bar");
    assert.ok(Math.abs(bar.y1 - arrowY(f, "m1")) < 0.05, "from the call");
    assert.ok(Math.abs(bar.y0 - arrowY(f, "m4")) < 0.05, "to the reply");
    // A message to itself leaves and comes back to its own lifeline.
    const loop = box(f, "m3/shaft");
    const b = lifelineX(f, "B");
    assert.ok(loop.x0 > b - 0.2 && loop.x0 < b + 0.2, "from its lifeline");
    assert.ok(loop.y1 - loop.y0 > 0.2, "down");
    // Lost: stops short at an x, with no head.
    assert.equal(keyed(f, "m5/head").length, 0);
    const cross = box(f, "m5/cross");
    assert.ok(cross.x1 < lifelineX(f, "C") - 0.3, "short of its receiver");
    assert.ok(cross.x0 > lifelineX(f, "B"), "past the middle one");
  });

  void test("a long label on a message to itself wraps, rather than push the next lifeline far off", () => {
    const label = "check the request's signature and rate limit";
    const lifelines = ["Client", "Server", "Cache"];
    const messages = [
      { from: "Client", to: "Server", label: "get" },
      { from: "Server", to: "Server", label },
      { from: "Server", to: "Cache", label: "lookup" },
    ];
    const f = run(sequence({ lifelines, messages }));
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const words = box(f, "m2/label");
    const one = run(
      sequence({ lifelines: ["A"], messages: [{ from: "A", to: "A", label }] }),
    );
    const line = box(one, "m1/label");
    // Wrapped: narrower than its one line, and a few lines tall.
    assert.ok(words.x1 - words.x0 < (line.x1 - line.x0) * 0.75);
    assert.ok(words.y1 - words.y0 < (line.y1 - line.y0) * 3.5);
    // The next lifeline stands just past it.
    const gap = lifelineX(f, "Cache") - lifelineX(f, "Server");
    assert.ok(lifelineX(f, "Cache") > words.x1, "clear of the label");
    assert.ok(gap < line.x1 - line.x0, `${gap} apart`);
  });

  void test("a rejected message reaches its receiver and ends there at an x, in red, with a color of its own kept", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "ask" },
          { from: "B", to: "A", label: "refused", kind: "rejected" },
          {
            from: "A",
            to: "B",
            label: "again",
            kind: "async",
            color: "orange",
          },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.equal(keyed(f, "m2/head").length, 0);
    const cross = box(f, "m2/cross");
    const a = lifelineX(f, "A");
    assert.ok(
      Math.abs((cross.x0 + cross.x1) / 2 - a) < 0.12,
      "at its receiver",
    );
    const red = keyed(f, "m2/cross")[0]!.stroke!;
    assert.ok(red[0] > red[1] && red[0] > red[2], "red");
    assert.equal(keyed(f, "m2/bar").length, 0, "it starts no work");
    const orange = keyed(f, "m3/shaft")[0]!.stroke!;
    assert.ok(orange[0] > orange[2], "its own color");
    assert.match(
      errors(
        run(
          sequence({
            lifelines: ["A"],
            messages: [{ from: "A", to: "A", kind: "rejected" }],
          }),
        ),
      ).join("\n"),
      /a rejected message goes to another lifeline/,
    );
  });

  void test("a message with a lag slants down to the row it arrives at, and the work it starts begins there", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "request", lag: 2 },
          { from: "A", to: "A", label: "wait" },
          { from: "A", to: "A", label: "still waiting" },
          { from: "B", to: "A", label: "response", kind: "reply", lag: 1 },
          { from: "A", to: "A", label: "done" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const shaft = keyed(f, "m1/shaft")[0]!;
    const pts = shaft.path[0]!.pts;
    const [sx, sy] = [pts[0]!, pts[1]!];
    const [ex, ey] = [pts.at(-2)!, pts.at(-1)!];
    assert.ok(ex > sx, "it runs across");
    // It leaves in its own row and arrives in the third.
    const head = box(f, "m1/head");
    const third = arrowY(f, "m3");
    assert.ok(Math.abs(sy - arrowY(f, "m1")) < 0.05 || sy > ey, "slants down");
    assert.ok(Math.abs((head.y0 + head.y1) / 2 - box(f, "m3/shaft").y1) < 0.1);
    assert.ok(third < sy);
    // The bar it starts on B begins where it arrives, not where it left.
    const bar = box(f, "m1/bar");
    assert.ok(Math.abs(bar.y1 - (head.y0 + head.y1) / 2) < 0.1, "from arrival");
    // Its label stands level in its own row, clear of the rows below.
    const label = box(f, "m1/label");
    assert.ok(label.y0 > (head.y0 + head.y1) / 2);
    assert.ok(label.y0 > box(f, "m2").y1 - 0.01);
    // A lag past the last row lands where that row will stand, and the
    // lifelines run down to it.
    const ahead = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "slow", lag: 2, kind: "async" },
        ],
      }),
    );
    assert.deepEqual(errors(ahead), []);
    const lands = box(ahead, "m1/head");
    const line = box(ahead, "lifelines/B/line");
    assert.ok(line.y0 < lands.y0, "the lifeline reaches it");
    assert.match(
      errors(
        run(
          sequence({
            lifelines: ["A"],
            messages: [{ from: "A", to: "A", lag: 1 }],
          }),
        ),
      ).join("\n"),
      /a message to itself loops back in its own row, so it takes no "lag"/,
    );
  });

  void test("a bar ends at its reply, and nests in another", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "first" },
          { from: "B", to: "B", label: "work" },
          { from: "A", to: "B", label: "second" },
          { from: "B", to: "A", label: "to second", kind: "reply" },
        ],
      }),
    );
    // The first call no reply answers ends where B's part in it ends,
    // at its work, before A calls again.
    const outer = box(f, "m1/bar");
    const inner = box(f, "m3/bar");
    assert.ok(Math.abs(outer.y0 - arrowY(f, "m2")) < 0.1, "ends at its work");
    assert.ok(Math.abs(inner.x0 - outer.x0) < 1e-6, "nothing to nest in");
    assert.ok(Math.abs(inner.y0 - arrowY(f, "m4")) < 0.05);
  });

  void test("notes sit over one lifeline or across several", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "C", label: "go" },
          { note: "over one", over: "B" },
          { note: "across all three of them", over: ["A", "C"] },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    const one = box(f, "n1/box");
    const b = lifelineX(f, "B");
    assert.ok(one.x0 < b && one.x1 > b, "over B");
    assert.ok(one.x0 > lifelineX(f, "A") && one.x1 < lifelineX(f, "C"));
    const all = box(f, "n2/box");
    assert.ok(all.x0 < lifelineX(f, "A") && all.x1 > lifelineX(f, "C"));
  });

  void test("groups frame their rows, nest, and keep their tab off a bar", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "B", label: "start" },
          { from: "B", to: "C", label: "try" },
          { from: "C", to: "B", label: "no", kind: "reply" },
          { from: "B", to: "C", label: "try again" },
          { from: "C", to: "B", label: "yes", kind: "reply" },
        ],
        groups: [
          { kind: "loop", label: "until yes", from: "m2", to: "m5" },
          {
            kind: "alt",
            label: "refused",
            from: "m3",
            to: "m5",
            else: [{ at: "m4", label: "otherwise" }],
          },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const outer = box(f, "m2/g1/frame");
    const inner = box(f, "m3/g2/frame");
    assert.ok(
      inner.x0 > outer.x0 && inner.x1 < outer.x1 && inner.y1 < outer.y1,
      "nested inside",
    );
    for (const k of ["m2", "m3", "m4", "m5"]) {
      const b = box(f, `${k}/shaft`);
      assert.ok(b.y0 > outer.y0 && b.y1 < outer.y1, `${k} inside the loop`);
    }
    assert.ok(box(f, "m1/shaft").y0 > outer.y1, "the first row is above it");
    assert.ok(keyed(f, "m4/g2_else1/line").length > 0, "the branch's divider");
    // B is busy from "start" down through the loop: the tab stays clear.
    const tab = box(f, "m2/g1/tab");
    const bar = box(f, "m1/bar");
    assert.ok(tab.x1 < bar.x0 || tab.x0 > bar.x1, "the tab is off the bar");
  });

  void test("a step that adds it takes a word for the lifelines, then one per row", () => {
    const folded = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Three parties: one asks, one looks it up, and both answer." },
        {
          add: sequence(EXCHANGE),
          at: ["Three", "asks", "looks", "both", "answer"],
        },
      ],
    });
    assert.deepEqual(folded.issues, []);
    assert.deepEqual(folded.cues.at(-1)!.stagger!.items, [
      ["s.lifelines"],
      ["s.m1"],
      ["s.m2"],
      ["s.m3"],
      ["s.m4"],
    ]);
  });

  void test("adding a message in a later beat keeps every key, and the rows already there stay put", () => {
    const first = foldBeat(EMPTY_SCENE, {
      script: [
        {
          add: {
            ...sequence({ ...EXCHANGE, rows: 6 }),
            place: { at: "top", margin: 0.5 },
          },
        },
      ],
    });
    assert.deepEqual(first.issues, []);
    const second = foldBeat(first.end, {
      script: [
        { say: "It asks again, and is told the same." },
        {
          set: "s",
          props: {
            messages: {
              add: [
                { from: "Client", to: "Server", label: "again?" },
                { from: "Server", to: "Client", label: "same", kind: "reply" },
              ],
            },
          },
          at: ["again", "same"],
        },
      ],
    });
    assert.deepEqual(second.issues, []);
    // Only the new rows take words.
    assert.deepEqual(second.cues.at(-1)!.stagger!.items, [["s.m5"], ["s.m6"]]);
    // The new messages are added, not put in place of one to the same lifeline.
    const messages = (second.end.nodes[0]!.props as { messages: unknown[] })
      .messages;
    assert.equal(messages.length, 6);
    const before = draw(first.end);
    const after = draw(second.end);
    assert.deepEqual(errors(after), []);
    const keys = (f: Frame) =>
      new Set(f.marks.filter((m) => m.node === "s").map((m) => m.key));
    const had = keys(before);
    const has = keys(after);
    for (const k of had) {
      assert.ok(has.has(k), `kept ${k}`);
    }
    assert.ok(has.has("s/m5/shaft") && has.has("s/m6/shaft"));
    // With room held for the rows, nothing that was there moves.
    for (const k of ["m1/shaft", "m4/label", "lifelines/Server/head"]) {
      const a = box(before, k);
      const b = box(after, k);
      assert.ok(
        Math.abs(a.x0 - b.x0) < 1e-6 && Math.abs(a.y1 - b.y1) < 1e-6,
        `${k} stays put`,
      );
    }
  });

  void test("a list edit drops a row by its key, and replaces one with the same key in place", () => {
    const start = foldBeat(EMPTY_SCENE, {
      script: [{ add: sequence(EXCHANGE) }],
    }).end;
    const edited = foldBeat(start, {
      script: [
        {
          set: "s",
          props: {
            messages: {
              drop: ["m4"],
              add: [{ from: "Client", to: "Server", label: "ask", key: "m1" }],
            },
          },
        },
      ],
    });
    assert.deepEqual(edited.issues, []);
    const rows = (
      edited.end.nodes[0]!.props as { messages: { label: string }[] }
    ).messages;
    assert.deepEqual(
      rows.map((r) => r.label),
      ["ask", "look up", "found"],
    );
  });

  void test("a drop names rows by their keys before the edit, so two rows go at once", () => {
    const start = foldBeat(EMPTY_SCENE, {
      script: [{ add: sequence(EXCHANGE) }],
    }).end;
    const edited = foldBeat(start, {
      script: [{ set: "s", props: { messages: { drop: ["m3", "m4"] } } }],
    });
    assert.deepEqual(edited.issues, []);
    const rows = (
      edited.end.nodes[0]!.props as { messages: { label: string }[] }
    ).messages;
    assert.equal(rows.length, 2);
  });

  void test("errors and warnings name the node, the prop and the row", () => {
    const unknown = run(
      sequence({
        lifelines: ["Client", "Server"],
        messages: [{ from: "Client", to: "Sever", label: "ask" }],
      }),
    );
    assert.deepEqual(errors(unknown), [
      'node "s": prop "messages[0].to": names "Sever", but there is no lifeline so (did you mean "Server"?); the lifelines are "Client", "Server"',
    ]);
    const overlapping = run(
      sequence({
        ...EXCHANGE,
        groups: [
          { kind: "loop", from: "m1", to: "m3" },
          { kind: "opt", from: "m2", to: "m4" },
        ],
      }),
    );
    assert.match(
      errors(overlapping).join("\n"),
      /prop "groups\[1\]": this group \(rows m2 to m4\) and groups\[0\] \(rows m1 to m3\) overlap without one holding the other/,
    );
    const missing = run(
      sequence({
        ...EXCHANGE,
        groups: [{ kind: "loop", from: "m2", to: "m9" }],
      }),
    );
    assert.match(
      errors(missing).join("\n"),
      /prop "groups\[0\]\.to": names the row "m9", but there is none so/,
    );
    const twice = run(
      sequence({
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", key: "go" },
          { from: "B", to: "A", key: "go" },
        ],
      }),
    );
    assert.match(errors(twice).join("\n"), /both keyed "go"/);
    // A width narrower than the words need says which row is widest.
    const squeezed = run(
      sequence({
        width: 2,
        lifelines: ["A", "B"],
        messages: [{ from: "A", to: "B", label: "unbreakable" }],
      }),
    );
    assert.match(
      warnings(squeezed).join("\n"),
      /node "s": prop "width": it needs [\d.]+ across, more than the 2 of its width, even with its labels wrapped; its widest row is the label "unbreakable" of messages\[0\], from "A" to "B"/,
    );
  });

  void test("a label moves along its arrow off a bar it passes, or says it sits on one", () => {
    // B is busy while A's long message to C passes it.
    const props = (label: string) => ({
      lifelines: ["A", "B", "C"],
      messages: [
        { from: "A", to: "B", label: "start" },
        { from: "A", to: "C", label },
        { from: "B", to: "A", label: "done", kind: "reply" },
      ],
    });
    const moved = run(sequence(props("short")));
    assert.deepEqual(warnings(moved), []);
    const bar = box(moved, "m1/bar");
    const label = box(moved, "m2/label");
    assert.ok(label.x1 < bar.x0 || label.x0 > bar.x1, "off the bar");
    const stuck = run(
      sequence({
        ...props("a label far too long for either side of the bar"),
        width: 6,
      }),
    );
    assert.match(
      warnings(stuck).join("\n"),
      /node "s": prop "messages\[1\]": the label "a label far too long for either side of the bar" sits on the busy bar of "B", which its arrow from "A" to "C" passes, and no clear stretch of the arrow holds it/,
    );
  });

  void test("too many lifelines for the frame wrap their labels, then say what is widest", () => {
    const lifelines = Array.from({ length: 11 }, (_, i) => `Party${i + 1}`);
    const f = run(
      sequence({
        lifelines,
        messages: [
          {
            from: "Party1",
            to: "Party2",
            label: "a long label that has to wrap to fit between them",
          },
        ],
      }),
    );
    assert.match(
      warnings(f).join("\n"),
      /node "s": prop "messages": it needs [\d.]+ across, more than the 15.5 the frame has, even with its labels wrapped/,
    );
  });

  void test("labels break the lifelines they cross, behind a patch of background", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "C", label: "across the middle one" },
          { from: "C", to: "C", label: "itself" },
          { from: "C", to: "A", label: "back", kind: "reply" },
        ],
        groups: [
          {
            kind: "alt",
            label: "a condition across B",
            from: "m1",
            to: "m3",
            else: [{ at: "m3", label: "otherwise" }],
          },
        ],
      }),
    );
    assert.deepEqual(warnings(f), []);
    const index = (key: string) => f.marks.findIndex((m) => m.key === key);
    const line = index("s/lifelines/B/line");
    for (const [patch, text] of [
      ["m1/knockout", "m1/label"],
      ["m2/knockout", "m2/label"],
      ["m1/g1/knockout", "m1/g1/label"],
      ["m3/g1_else1/knockout", "m3/g1_else1/label"],
    ] as const) {
      const ko = keyed(f, patch);
      assert.equal(ko.length, 1, patch);
      assert.equal(ko[0]!.stroke, null);
      assert.ok(index(`s/${patch}`) > line, `${patch} over the lifelines`);
      const k = box(f, patch);
      const t = drawn(
        keyed(f, text).filter((m) => m.glyph !== undefined && m.halo !== true),
      );
      assert.ok(
        k.x0 <= t.x0 &&
          k.x1 >= t.x1 &&
          k.y0 <= t.y0 + 0.02 &&
          k.y1 >= t.y1 - 0.02,
        `${patch} holds its words`,
      );
    }
    // The patch under the first label reaches across B's lifeline.
    const b = lifelineX(f, "B");
    const ko = box(f, "m1/knockout");
    assert.ok(ko.x0 < b && ko.x1 > b);
  });

  void test("numbers count the messages, not the notes", () => {
    const f = run(
      sequence({
        numbers: true,
        lifelines: ["A", "B"],
        messages: [
          { from: "A", to: "B", label: "one" },
          { note: "aside", over: "A" },
          { from: "B", to: "A", label: "two", kind: "reply" },
        ],
      }),
    );
    const text = (key: string) =>
      keyed(f, key)
        .filter((m) => m.glyph !== undefined && m.halo !== true)
        .map((m) => m.glyph!)
        .join("");
    assert.equal(text("m2/label"), "2.two");
  });
});

void suite("Sequence: bars, notes and rows that arrive (#234)", () => {
  const PUSH = {
    lifelines: ["client", "server", "hooks"],
    messages: [
      { from: "client", to: "server", label: "ls-refs" },
      { from: "server", to: "client", label: "refs", kind: "async" },
      { from: "client", to: "server", label: "send the pack" },
      { note: "verify every object", over: "server" },
      { from: "server", to: "hooks", label: "pre-receive" },
    ],
  };

  void test("a call no reply answers ends where its receiver's part in it ends, never at the foot", () => {
    const f = run(sequence(PUSH));
    assert.deepEqual(errors(f), []);
    // Answered by an asynchronous message back to its caller.
    const first = box(f, "m1/bar");
    assert.ok(Math.abs(first.y0 - arrowY(f, "m2")) < 0.05, "ends at refs");
    // Carried on by the server's call to the hooks, and ended there.
    const pack = box(f, "m3/bar");
    assert.ok(
      Math.abs(pack.y0 - arrowY(f, "m4")) < 0.05,
      "ends at pre-receive",
    );
    // An earlier call that has ended holds no later one out from the line.
    assert.ok(Math.abs(pack.x0 - first.x0) < 1e-6, "not nested");
    // Nothing follows the hooks' call up: a stub below its arrow.
    const hooks = box(f, "m4/bar");
    assert.ok(arrowY(f, "m4") - hooks.y0 < 0.3, "a stub");
    assert.ok(hooks.y0 > box(f, "lifelines/hooks/line").y0 + 0.1);
  });

  void test("a call carries its bar through the calls it makes, and a call back nests in it", () => {
    const f = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "B", label: "start" },
          { from: "B", to: "C", label: "fetch" },
          { from: "C", to: "B", label: "check" },
          { from: "B", to: "C", label: "ok", kind: "reply" },
          { from: "B", to: "A", label: "done", kind: "reply" },
        ],
      }),
    );
    assert.deepEqual(errors(f), []);
    const outer = box(f, "m1/bar");
    const inner = box(f, "m3/bar");
    assert.ok(Math.abs(outer.y0 - arrowY(f, "m5")) < 0.05);
    assert.ok(inner.x0 > outer.x0 + 0.02, "the inner bar stands over");
    // The C call no reply answers ends at the reply it sends B.
    assert.ok(Math.abs(box(f, "m2/bar").y0 - arrowY(f, "m4")) < 0.05);
  });

  void test("a note over a busy lifeline sits beside its bar, and one over a lifeline at rest over it", () => {
    const f = run(sequence(PUSH));
    const bar = box(f, "m3/bar");
    const note = box(f, "n1/box");
    assert.ok(note.x0 > bar.x1, `${note.x0} past ${bar.x1}`);
    assert.ok(note.x1 < lifelineX(f, "hooks") - 0.2, "clear of hooks");
    assert.ok(
      !warnings(f).some((w) => /lies under its own text/.test(w)),
      warnings(f).join("\n"),
    );
    const rest = run(
      sequence({
        lifelines: ["A", "B", "C"],
        messages: [
          { from: "A", to: "C", label: "go", kind: "async" },
          { note: "over one", over: "B" },
        ],
      }),
    );
    const one = box(rest, "n1/box");
    const b = lifelineX(rest, "B");
    assert.ok(Math.abs((one.x0 + one.x1) / 2 - b) < 0.05, "centered on B");
  });

  void test("with room held for rows, rows that arrive never move the lifelines, and wrap to their room", () => {
    const at = (n: number) =>
      run({
        ...sequence({ ...PUSH, rows: 8, messages: PUSH.messages.slice(0, n) }),
        place: { at: "top", margin: 0.5 },
      });
    const frames = [2, 3, 4, 5].map(at);
    const xs = (f: Frame) =>
      ["client", "server", "hooks"].map((l) => lifelineX(f, l));
    for (const f of frames) {
      assert.deepEqual(errors(f), []);
      const got = xs(f);
      xs(frames[0]!).forEach((x, i) =>
        assert.ok(Math.abs(got[i]! - x) < 1e-6, `${i}: ${got[i]} vs ${x}`),
      );
    }
    // A long label wraps between its lifelines rather than push them.
    const long = at(3);
    const label = box(
      run({
        ...sequence({
          ...PUSH,
          rows: 8,
          messages: [
            ...PUSH.messages.slice(0, 2),
            {
              from: "client",
              to: "server",
              label:
                "send the pack of every object the server is missing, deltified",
            },
          ],
        }),
        place: { at: "top", margin: 0.5 },
      }),
      "m3/label",
    );
    assert.ok(label.x0 > lifelineX(long, "client"));
    assert.ok(label.x1 < lifelineX(long, "server"));
    // A row that wraps takes its room from the rows still to come: the
    // lifelines keep their length.
    const foot = (f: Frame) => box(f, "lifelines/server/line").y0;
    for (const f of frames) {
      assert.ok(Math.abs(foot(f) - foot(frames[0]!)) < 1e-6, "same length");
    }
    // The rows already drawn keep their places too.
    const a = box(frames[0]!, "m1/label");
    const b = box(frames[3]!, "m1/label");
    assert.ok(Math.abs(a.x0 - b.x0) < 1e-6 && Math.abs(a.y1 - b.y1) < 1e-6);
  });
});
