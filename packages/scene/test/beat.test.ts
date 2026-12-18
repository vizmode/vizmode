import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Anchor, Beat } from "../src/beat.ts";
import { BeatError, findBeatWord, foldBeat, wordsOf } from "../src/beat.ts";
import { EMPTY_SCENE } from "../src/scene.ts";
import type { Scene } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const messages = (b: Beat, from: Scene = EMPTY_SCENE) =>
  foldBeat(from, b).issues.map((i) => i.message);

void suite("beats", () => {
  void test("splits words, keeping apostrophes and hyphens inside words", () => {
    assert.deepEqual(
      wordsOf("Robust fitting closes the gap — it's step-wise!").map(
        (w) => w.text,
      ),
      ["robust", "fitting", "closes", "the", "gap", "it's", "step-wise"],
    );
  });

  void test("attaches changes to the line before them, or to a word of it", () => {
    const f = foldBeat(EMPTY_SCENE, {
      params: { step: { value: 0 } },
      script: [
        { add: { id: "title", use: "Text", props: { text: "GD" } } },
        { say: "Here is a bowl." },
        { add: { id: "bowl", use: "Plot" } },
        { say: "A ball rolls into the gap." },
        { add: { id: "ball", use: "Dot" }, at: "gap" },
        { animate: "step", to: 6 },
        { set: "ball", props: { r: 0.2 }, at: "after" },
      ],
    });
    assert.deepEqual(f.issues, []);
    assert.deepEqual(
      f.cues.map((c) => [c.line, c.start]),
      [
        [null, { kind: "beat-start" }],
        ["l1", { kind: "line-start", line: "l1" }],
        ["l2", { kind: "word", line: "l2", word: 5 }],
        ["l2", { kind: "line-start", line: "l2" }],
        ["l2", { kind: "after", step: 5 }],
      ],
    );
    // A param animation spans its line unless told otherwise.
    assert.deepEqual(f.cues[3]!.span, { kind: "line", line: "l2" });
    assert.deepEqual(f.end.params.step, { value: 6 });
    assert.deepEqual(
      f.end.nodes.map((n) => n.id),
      ["title", "bowl", "ball"],
    );
    assert.equal(f.states.length, 7);
  });

  void test("names the step and the line when a word is not in it", () => {
    const m = messages({
      script: [
        { say: "Robust fitting closes the gap." },
        { add: { id: "a", use: "Dot" }, at: "gapp" },
        { add: { id: "b", use: "Dot" }, at: "the#2" },
      ],
    });
    assert.deepEqual(m, [
      'step 2 (add "a"): "gapp" is not a word of line l1 (did you mean "gap"?). Its words: robust, fitting, closes, the, gap',
      'step 3 (add "b"): "the#2": line l1 has "the" only 1 time',
    ]);
  });

  void test("a phrase its line says word for word anchors at its first word (notebooks/authoring.md, 2026-12-12)", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Here are two chords: C major, then interest on interest." },
        { add: { id: "a", use: "Dot" }, at: "C major" },
        { add: { id: "b", use: "Dot" }, at: "interest on interest" },
      ],
    });
    assert.deepEqual(f.issues, []);
    const at = (ref: string) => {
      const found = findBeatWord(ref, f.lines);
      return `${found.line.id}/${found.word}`;
    };
    assert.equal(at("C major"), "l1/4");
    assert.equal(at("interest on interest"), "l1/7");
    assert.equal(at("l1:on interest"), "l1/8");
    // One the line does not say, word for word, is still refused.
    assert.deepEqual(
      messages({
        script: [
          { say: "Here are two chords." },
          { add: { id: "a", use: "Dot" }, at: "C major" },
        ],
      }),
      [
        'step 2 (add "a"): "C major" is not a word of line l1. An anchor is one word, or a phrase its line says word for word; name the first word of the phrase. Its words: here, are, two, chords',
      ],
    );
  });

  void test("finds a word anywhere in a beat's narration", () => {
    const { lines } = foldBeat(EMPTY_SCENE, {
      script: [{ say: "A spiral forms." }, { say: "The spiral widens." }],
    });
    const at = (ref: string) => {
      const found = findBeatWord(ref, lines);
      return `${found.line.id}/${found.word}`;
    };
    assert.equal(at("spiral"), "l1/1");
    assert.equal(at("Spiral#2"), "l2/1");
    assert.equal(at("l2:spiral"), "l2/1");
    assert.equal(at("widens"), "l2/2");
    // A plural of the one word said finds it.
    assert.equal(at("spirals"), "l1/1");
    assert.equal(at("spirals#2"), "l2/1");
    assert.throws(
      () => at("spirol"),
      new BeatError(
        `"spirol" is not a word of the beat's narration (did you mean "spiral"?). Its words: a, spiral, forms, the, widens`,
      ),
    );
    assert.throws(
      () => at("spiral#3"),
      /^BeatError: "spiral#3": the beat's narration has "spiral" only 2 times$/,
    );
    assert.throws(
      () => at("l3:spiral"),
      /"l3:spiral" names line "l3", which this beat does not say/,
    );
  });

  void test("reports every structural problem in one pass", () => {
    const m = messages({
      script: [
        { add: { id: "a", use: "Dot" } },
        { add: { id: "a", use: "Dot" } },
        { set: "b", props: {} },
        { remove: "c" },
        { animate: "lr", to: 1 },
        { add: { id: "x", use: "Dot" }, at: "end" },
      ],
    });
    assert.deepEqual(m, [
      'step 2 (add "a"): there is already a node "a"; use set to change it',
      'step 3 (set "b"): there is no node "b"; add it first',
      'step 4 (remove "c"): there is no node "c" to remove',
      `step 5 (animate "lr"): there is no param "lr"; declare it in the beat's "params" first`,
      'step 6 (add "x"): at "end" needs a line to end; put the change after a say',
    ]);
  });

  void test("refuses to animate a clock, and says what to do instead", () => {
    const m = messages({
      params: { t: { value: 0, clock: true } },
      script: [{ say: "It keeps turning." }, { animate: "t", to: 5 }],
    });
    assert.equal(m.length, 1);
    assert.match(
      m[0]!,
      /^step 2 \(animate "t"\): param "t" is a clock: it counts playback seconds by itself, so animate cannot set it\./,
    );
    assert.match(m[0]!, /ordinary param/);
    assert.match(m[0]!, /sin\(3 \* t \+ phase\)/);
  });

  void test("refuses to animate a derived param, and says what to animate instead", () => {
    const m = messages({
      params: { day: { value: 1 }, g: { $: "day * 2" } },
      script: [{ say: "It grows." }, { animate: "g", to: 5 }],
    });
    assert.deepEqual(m, [
      'step 2 (animate "g"): param "g" is derived, {"$": "day * 2"}: it follows the params it reads, so animate cannot set it. Give animate "day", the param it reads, instead',
    ]);
  });

  void test("merges props on set and removes props set to null", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { add: { id: "t", use: "Text", props: { text: "a", size: 1 } } },
        { set: "t", props: { text: "b", size: null } },
      ],
    });
    assert.deepEqual(f.end.nodes[0]!.props, { text: "b" });
  });

  void test("adds labels by key, replaces one in place, and drops by key", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { add: { id: "dev", use: "Box" } },
        {
          add: {
            id: "l",
            use: "Callouts",
            props: {
              labels: [
                { to: "dev.yolk", text: "yolk" },
                { to: "dev.embryo", text: "embryo" },
                { to: "dev.albumen", text: "albumen" },
              ],
            },
          },
        },
        {
          set: "l",
          props: {
            labels: {
              drop: ["albumen"],
              add: [
                { to: "dev.embryo", text: "chick" },
                { to: "dev.tooth", text: "egg tooth", key: "tip" },
              ],
            },
          },
        },
      ],
    });
    assert.deepEqual(f.end.nodes[1]!.props!.labels, [
      { to: "dev.yolk", text: "yolk" },
      { to: "dev.embryo", text: "chick" },
      { to: "dev.tooth", text: "egg tooth", key: "tip" },
    ]);
  });

  void suite("one entry of a keyed list changed by its key (#191)", () => {
    const labels = [
      { to: "dev.yolk", text: "yolk", side: "left" },
      { to: "dev.embryo", text: "embryo", show: 0 },
      { to: "dev.albumen", text: "albumen", show: 0 },
    ];
    const fold = (set: Record<string, unknown>) =>
      foldBeat(EMPTY_SCENE, {
        script: [
          { add: { id: "dev", use: "Box" } },
          { add: { id: "l", use: "Callouts", props: { labels } } },
          { set: "l", props: { labels: set } },
        ],
      });

    void test("merges into the entry as props merge, each keeping its place", () => {
      const f = fold({
        embryo: { show: 1, text: "chick" },
        yolk: { side: null },
      });
      assert.deepEqual(f.issues, []);
      assert.deepEqual(f.end.nodes[1]!.props!.labels, [
        { to: "dev.yolk", text: "yolk" },
        { to: "dev.embryo", text: "chick", show: 1 },
        { to: "dev.albumen", text: "albumen", show: 0 },
      ]);
    });

    void test("an entry set to null is taken out", () => {
      const f = fold({ albumen: null });
      assert.deepEqual(
        (f.end.nodes[1]!.props!.labels as { text: string }[]).map(
          (l) => l.text,
        ),
        ["yolk", "embryo"],
      );
    });

    void test("a key the list lacks is refused, naming the keys it has and how to add one", () => {
      assert.deepEqual(
        fold({ embryon: { show: 1 } }).issues.map((i) => i.message),
        [
          'step 3 (set "l"): node "l": prop "labels": {"labels": {"embryon": {…}}} changes the item keyed "embryon", but no item of "labels" is keyed so (did you mean "embryo"?); its keys are "yolk", "embryo", "albumen". To put a new one in, {"labels": {"add": [{…}]}}',
        ],
      );
      // Named with its node, as a "to" is written, it says the key.
      assert.match(
        fold({ "dev.embryo": { show: 1 } }).issues[0]!.message,
        /keyed by its "to" without the node: "embryo"/,
      );
    });

    void test("an entry is changed by fields, not replaced by a value", () => {
      assert.match(
        fold({ embryo: 1 }).issues[0]!.message,
        /the item keyed "embryo" changes by the fields it is given, merged as props are, \{"labels": \{"embryo": \{"show": 1\}\}\}/,
      );
    });

    void test('an entry keyed "add" merges as any other, and a list edit still edits', () => {
      const f = foldBeat(EMPTY_SCENE, {
        script: [
          { add: { id: "dev", use: "Box" } },
          {
            add: {
              id: "l",
              use: "Callouts",
              props: { labels: [{ to: "dev.a", text: "a", key: "add" }] },
            },
          },
          { set: "l", props: { labels: { add: { text: "plus" } } } },
          {
            set: "l",
            props: { labels: { add: [{ to: "dev.b", text: "b" }] } },
          },
        ],
      });
      assert.deepEqual(f.issues, []);
      assert.deepEqual(f.end.nodes[1]!.props!.labels, [
        { to: "dev.a", text: "plus", key: "add" },
        { to: "dev.b", text: "b" },
      ]);
    });

    void test("merges, drops and additions go together in one set, as add and drop always did (#224)", () => {
      const f = fold({
        drop: ["albumen"],
        embryo: { show: 1 },
        add: [{ to: "dev.shell", text: "shell" }],
      });
      assert.deepEqual(f.issues, []);
      assert.deepEqual(f.end.nodes[1]!.props!.labels, [
        { to: "dev.yolk", text: "yolk", side: "left" },
        { to: "dev.embryo", text: "embryo", show: 1 },
        { to: "dev.shell", text: "shell" },
      ]);
      // A drop with a merge alone, as the report wrote it.
      const g = fold({ drop: ["yolk"], albumen: { show: 1 } });
      assert.deepEqual(g.issues, []);
      assert.deepEqual(
        (g.end.nodes[1]!.props!.labels as { text: string }[]).map(
          (l) => l.text,
        ),
        ["embryo", "albumen"],
      );
    });

    void test("an entry both dropped and changed in one set is refused", () => {
      assert.deepEqual(
        fold({ drop: ["embryo"], embryo: { show: 1 } }).issues.map(
          (i) => i.message,
        ),
        [
          'step 3 (set "l"): node "l": prop "labels": "embryo" is both dropped and changed in one set; drop it, or change it',
        ],
      );
    });

    void test("a label to a part of a version is keyed by its whole name in its node, and a name short of it says so (#224)", () => {
      const f = foldBeat(EMPTY_SCENE, {
        script: [
          { add: { id: "knee", use: "Box" } },
          {
            add: {
              id: "l",
              use: "Callouts",
              props: { labels: [{ to: "knee.ext.cDist", text: "condyle" }] },
            },
          },
          { set: "l", props: { labels: { drop: ["cDist"] } } },
        ],
      });
      assert.deepEqual(
        f.issues.map((i) => i.message),
        [
          'step 3 (set "l"): node "l": prop "labels": "drop" names "cDist", but no item of "labels" is keyed so (an item to a part inside a version or a group is keyed by its "to" without the node, its whole name inside the node: "ext.cDist"); its keys are "ext.cDist"',
        ],
      );
    });

    void test("a prop named as a path into a list is refused, with the merge to write", () => {
      assert.deepEqual(
        messages({
          script: [
            { add: { id: "dev", use: "Box" } },
            { add: { id: "l", use: "Callouts", props: { labels } } },
            { set: "l", props: { "labels.embryo.show": 1 } },
          ],
        }),
        [
          'step 3 (set "l"): node "l": "labels.embryo.show" is no prop; to change one item of a keyed list, merge into it by its key: {"props": {"labels": {"embryo":{"show":1}}}}',
        ],
      );
    });

    void test("works for every component's keyed lists: Notes by part, a Sequence's messages by place", () => {
      const f = foldBeat(
        EMPTY_SCENE,
        {
          script: [
            { add: { id: "page", use: "Box" } },
            {
              add: {
                id: "n",
                use: "Notes",
                props: { notes: [{ to: "page.l2", text: "the loop" }] },
              },
            },
            {
              add: {
                id: "talk",
                use: "Sequence",
                props: {
                  messages: [
                    { from: "A", to: "B", label: "ask" },
                    { from: "B", to: "A", label: "answer" },
                  ],
                },
              },
            },
            { set: "n", props: { notes: { l2: { text: "the outer loop" } } } },
            { set: "talk", props: { messages: { m2: { label: "reply" } } } },
          ],
        },
        STANDARD_COMPONENTS,
      );
      assert.deepEqual(f.issues, []);
      assert.deepEqual(f.end.nodes[1]!.props!.notes, [
        { to: "page.l2", text: "the outer loop" },
      ]);
      assert.deepEqual(f.end.nodes[2]!.props!.messages, [
        { from: "A", to: "B", label: "ask" },
        { from: "B", to: "A", label: "reply" },
      ]);
    });

    void test("an expression or a list still sets the prop whole", () => {
      const f = fold({ $: "[]" });
      assert.deepEqual(f.end.nodes[1]!.props!.labels, { $: "[]" });
    });
  });

  void test("dropping a key the list lacks names the keys it has", () => {
    const m = messages({
      script: [
        { add: { id: "dev", use: "Box" } },
        {
          add: {
            id: "l",
            use: "Callouts",
            props: { labels: [{ to: "dev.yolk", text: "yolk" }] },
          },
        },
        { set: "l", props: { labels: { drop: ["yokl"] } } },
      ],
    });
    assert.deepEqual(m, [
      'step 3 (set "l"): node "l": prop "labels": "drop" names "yokl", but no item of "labels" is keyed so (did you mean "yolk"?); its keys are "yolk"',
    ]);
  });

  void test('dropping a label by its whole "to" says its key is the part\'s own, without the node', () => {
    const script = (drop: string) => [
      { add: { id: "tab", use: "Box" } },
      {
        add: {
          id: "l",
          use: "Callouts",
          props: { labels: [{ to: "tab.tokens", text: "tokens" }] },
        },
      },
      { set: "l", props: { labels: { drop: [drop] } } },
    ];
    assert.deepEqual(messages({ script: script("tab.tokens") }), [
      'step 3 (set "l"): node "l": prop "labels": "drop" names "tab.tokens", but no item of "labels" is keyed so (an item to a part is keyed by its "to" without the node: "tokens"); its keys are "tokens"',
    ]);
    // As the labels guide says: the key is "tokens".
    const f = foldBeat(EMPTY_SCENE, { script: script("tokens") });
    assert.deepEqual(f.end.nodes[1]!.props!.labels, []);
  });

  void test("warns of a key a placement relation does not take, naming the step, the node and the keys it takes", () => {
    const warnings = (script: Beat["script"]) =>
      (foldBeat(EMPTY_SCENE, { script }).warnings ?? []).map((w) => w.message);
    // As a session wrote it: "centerY" is a value of "at", not a key.
    assert.deepEqual(
      warnings([
        { add: { id: "tab", use: "Box" } },
        {
          set: "tab",
          place: [
            { at: "left", margin: 0.5 },
            { centerY: true, at: "centerY" } as never,
            { scale: 0.8 },
          ],
        },
      ]),
      [
        'step 2 (set "tab"): "place"[1] {"centerY":true,"at":"centerY"}: "centerY" is not a key of an "at" relation, so it is ignored ("centerY" is a point, written as the value of "at": "at": "centerY"); an "at" relation takes "at", "margin" and "offset"',
      ],
    );
    // A typo in an added node's one relation, and a relation of its own
    // written into another.
    assert.deepEqual(
      warnings([
        { add: { id: "a", use: "Box" } },
        {
          add: [
            {
              id: "b",
              use: "Box",
              place: { beside: "a", gapp: 0.3 } as never,
            },
            {
              id: "c",
              use: "Box",
              place: { at: "top", scale: 0.8 } as never,
            },
          ],
        },
      ]),
      [
        'step 2 (add "b", "c"): node "b": "place" {"beside":"a","gapp":0.3}: "gapp" is not a key of a "beside" relation, so it is ignored (did you mean "gap"?); a "beside" relation takes "beside", "side", "gap", "align" and "with"',
        'step 2 (add "b", "c"): node "c": "place" {"at":"top","scale":0.8}: "scale" is not a key of an "at" relation, so it is ignored ("scale" is a relation of its own: give it apart, in a list with this one, as [{"at":"top"}, {"scale":0.8}]); an "at" relation takes "at", "margin" and "offset"',
      ],
    );
    // Every key known, an "inside" with its "at", and computed values:
    // nothing to warn of.
    assert.deepEqual(
      warnings([
        { add: { id: "a", use: "Box" } },
        {
          add: {
            id: "b",
            use: "Box",
            place: [
              { inside: "a", at: "topLeft", pad: 0.2, offset: [0, 0.1] },
              { width: { $: "1 + 1" } },
            ],
          },
        },
        { set: "b", place: { along: ["a", "a"], param: "s", orient: true } },
      ]),
      [],
    );
  });

  void test("warns of a point or a side a placement names that there is none of, saying how it is read and what to write", () => {
    const warnings = (...places: unknown[]) =>
      (
        foldBeat(EMPTY_SCENE, {
          script: [
            { add: { id: "a", use: "Box" } },
            ...places.map((place, i) => ({
              add: { id: `b${i}`, use: "Box", place: place as never },
            })),
          ],
        }).warnings ?? []
      ).map((w) => w.message.replace(/^.*?\}: /, ""));
    const points =
      '"center", "centerX", "centerY", "top", "bottom", "left", "right", "topLeft", "topRight", "bottomLeft", "bottomRight"';
    assert.deepEqual(
      warnings(
        { at: [-5, 0] },
        { at: "topleft" },
        { inside: "a", at: [1, 2] },
        { beside: "a", side: "top" },
        { beside: "a", align: "top" },
      ),
      [
        `"at" is one of ${points}, so [-5,0] is read as "center" (coordinates are a relation of their own: {"center": [-5,0]})`,
        `"at" is one of ${points}, so "topleft" is read as "top" (did you mean "topLeft"?)`,
        `"at" is one of ${points}, so [1,2] is read as "center" (a distance from the box's center is its "offset": {"inside": "a", "offset": [1,2]})`,
        '"side" is one of "right", "left", "above", "below", so "top" is read as "below"',
        '"align" is one of "center", "start", "end", so "top" is read as "end"',
      ],
    );
    assert.deepEqual(
      warnings(
        { at: "left", margin: 0.5 },
        { inside: "a" },
        { beside: "a", side: "above", align: "start" },
        { align: "top", with: "a" },
      ),
      [],
    );
  });

  void test("sets a node's container, and clears it with null", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { add: { id: "cell", use: "Box" } },
        { add: { id: "o", use: "Dot" } },
        { set: "o", within: "cell" },
        { set: "o", within: null },
      ],
    });
    assert.equal(f.states[2]!.nodes[1]!.within, "cell");
    assert.equal("within" in f.end.nodes[1]!, false);
  });

  void test("marks a node as a backdrop, and as content again", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { add: { id: "o", use: "Dot" } },
        { set: "o", backdrop: true },
        { set: "o", backdrop: false },
      ],
    });
    assert.equal(f.states[1]!.nodes[0]!.backdrop, true);
    assert.equal(f.end.nodes[0]!.backdrop, false);
  });

  void test("opens a new scene with only the carried nodes, keeping params", () => {
    const prev: Scene = {
      name: "one",
      params: { lr: { value: 0.1 } },
      camera: { zoom: 2 },
      nodes: [
        {
          id: "eq",
          use: "Math",
          props: { tex: "x" },
          place: { beside: "plot" },
        },
        { id: "plot", use: "Plot" },
        {
          id: "title",
          use: "Text",
          props: { text: "t" },
          place: { at: "top" },
        },
      ],
    };
    const f = foldBeat(prev, {
      scene: { name: "two", carry: ["eq", "title", "ghost"] },
      script: [],
    });
    assert.equal(f.start.name, "two");
    assert.deepEqual(
      f.start.nodes.map((n) => n.id),
      ["eq", "title"],
    );
    // eq was placed against plot, which stayed behind, so it loses that placement.
    assert.equal(f.start.nodes[0]!.place, undefined);
    assert.deepEqual(f.start.nodes[1]!.place, { at: "top" });
    assert.deepEqual(f.start.params, prev.params);
    assert.deepEqual(f.start.camera, {});
    assert.deepEqual(
      f.issues.map((i) => i.message),
      [
        'scene: carry names "ghost", which is neither in the scene being left nor in an earlier scene',
      ],
    );
  });

  void test("a carried node keeps the relations that still hold, its size among them", () => {
    const prev: Scene = {
      name: "one",
      params: {},
      camera: {},
      nodes: [
        { id: "plot", use: "Box", props: { label: "plot" } },
        { id: "tree", use: "Box", props: { label: "tree" } },
        {
          id: "ann",
          use: "Person",
          place: [{ beside: "tree", side: "left" }, { scale: 0.8 }],
        },
        {
          id: "bo",
          use: "Person",
          place: [{ beside: "ann" }, { scale: 0.8 }],
        },
        // Placed by an expression that reads a node left behind.
        {
          id: "mark",
          use: "Dot",
          place: { origin: { $: "@plot.top + [0, 0.5]" } },
        },
        {
          id: "tag",
          use: "Text",
          props: { text: "t" },
          place: [{ at: "top" }, { width: { $: "@plot.width" } }],
        },
      ],
    };
    const f = foldBeat(prev, {
      scene: { name: "two", carry: ["ann", "bo", "mark", "tag"] },
      script: [],
    });
    const placed = Object.fromEntries(
      f.start.nodes.map((n) => [n.id, n.place]),
    );
    // The size stays; the relation to the tree, left behind, goes (#117).
    assert.deepEqual(placed["ann"], { scale: 0.8 });
    // Both relations hold to nodes that crossed.
    assert.deepEqual(placed["bo"], [{ beside: "ann" }, { scale: 0.8 }]);
    // An origin read from the plot, left behind, goes (#119).
    assert.equal(placed["mark"], undefined);
    assert.deepEqual(placed["tag"], { at: "top" });
    assert.deepEqual(f.issues, []);
  });

  void test("carries back a node from a scene before the one being left", () => {
    const one = foldBeat(EMPTY_SCENE, {
      scene: { name: "one" },
      script: [
        { add: { id: "glass", use: "Box", props: { label: "hourglass" } } },
        {
          add: {
            id: "note",
            use: "Text",
            props: { text: "n" },
            place: { beside: "glass" },
          },
        },
        {
          add: {
            id: "tag",
            use: "Text",
            props: { text: "t" },
            place: { beside: "glass", side: "below" },
          },
        },
        { add: { id: "row", use: "Row", props: { items: ["a", "b"] } } },
        {
          add: [
            { id: "a", use: "Dot" },
            { id: "b", use: "Dot" },
          ],
        },
      ],
    }).end;
    const two = foldBeat(one, {
      scene: { name: "two", carry: ["note"] },
      script: [
        { add: { id: "abs", use: "Text", props: { text: "abstract" } } },
      ],
    }).end;
    assert.deepEqual(
      two.past?.map((p) => p.name),
      ["one"],
    );
    const three = foldBeat(two, {
      scene: {
        name: "three",
        carry: ["abs", "glass", "tag", "note", "row", "glss"],
      },
      script: [],
    });
    // The abstract crosses from the scene being left; the hourglass,
    // its tag and the row with its items come back from "one", the tag
    // placed against the hourglass again since both came. "note" is
    // taken as "two" left it, where it had lost its place.
    assert.deepEqual(
      three.start.nodes.map((n) => n.id),
      ["abs", "glass", "tag", "note", "row", "a", "b"],
    );
    assert.deepEqual(three.start.nodes[1], one.nodes[0]);
    assert.deepEqual(three.start.nodes[2]!.place, {
      beside: "glass",
      side: "below",
    });
    assert.equal(three.start.nodes[3]!.place, undefined);
    assert.deepEqual(
      three.start.past?.map((p) => p.name),
      ["one", "two"],
    );
    assert.deepEqual(
      three.issues.map((i) => i.message),
      [
        'scene: carry names "glss", which is neither in the scene being left nor in an earlier scene (did you mean "glass"?)',
      ],
    );
  });

  void test("keeps identifiers whole as words, and lists a line's words on a miss", () => {
    assert.deepEqual(
      wordsOf("Each scene_beat calls Session.submit in evaluate.ts.").map(
        (w) => w.text,
      ),
      ["each", "scene_beat", "calls", "session.submit", "in", "evaluate.ts"],
    );
    const beat = (at: string): Beat => ({
      script: [
        { say: "Each scene_beat calls Session.submit." },
        { add: { id: "d", use: "Dot" }, at },
      ],
    });
    assert.deepEqual(messages(beat("scene_beat")), []);
    assert.deepEqual(messages(beat("Session.submit")), []);
    const miss = messages(beat("scene_bet")).join("\n");
    assert.match(miss, /did you mean "scene_beat"/);
    assert.match(miss, /Its words: each, scene_beat, calls, session.submit/);
  });

  void test("says when a step names a node that a later step adds", () => {
    const m = messages({
      script: [
        { say: "Look at the third box, then the fourth." },
        { focus: "c", at: "third" },
        { pulse: ["a", "d.label"], at: "fourth" },
        { set: "c", props: { label: "C" } },
        { remove: "c" },
        { add: { id: "a", use: "Box" } },
        {
          add: [
            { id: "c", use: "Box" },
            { id: "d", use: "Box" },
          ],
        },
      ],
    });
    const later =
      'there is no node "c" yet: step 7 (add "c", "d") adds it, later in this beat. Move this step after that one';
    assert.deepEqual(m, [
      `step 2 (focus "c"): ${later}`,
      'step 3 (pulse "a", "d.label"): there is no node "a" yet: step 6 (add "a") adds it, later in this beat. Move this step after that one',
      `step 4 (set "c"): ${later}`,
      `step 5 (remove "c"): ${later}`,
    ]);
    // A node no step adds is simply missing.
    assert.deepEqual(messages({ script: [{ focus: "zz" }] }), [
      'step 1 (focus "zz"): there is no node "zz" to focus on',
    ]);
  });

  void test("removing a layout but not its items says so, unless they are placed again", () => {
    const fold = (after: Beat["script"]) =>
      foldBeat(
        EMPTY_SCENE,
        {
          script: [
            { say: "Sharp plus blur is glow. Here is the rule." },
            {
              add: [
                { id: "pSharp", use: "Box" },
                { id: "pBlur", use: "Box" },
                { id: "eq", use: "Text", props: { text: "=" } },
                {
                  id: "row",
                  use: "Row",
                  props: { items: ["pSharp", "pBlur", "eq"] },
                },
              ],
            },
            ...after,
          ],
        },
        STANDARD_COMPONENTS,
      );
    const left = fold([{ remove: ["row", "eq"], at: "Here" }]);
    assert.deepEqual(left.issues, []);
    assert.deepEqual(
      (left.warnings ?? []).map((w) => w.message),
      [
        'step 3 (remove "row", "eq"): removing the layout "row" leaves its items "pSharp", "pBlur" with no place of their own, so they fall where their components draw them, onto one another; remove them too, {"remove": ["row","eq","pSharp","pBlur"]}, or give each a "place"',
      ],
    );
    // An item taken out of its layout and placed on its own, as a
    // session took one tool out of a kit, is meant: no warning.
    const kept = fold([
      { remove: ["row", "pBlur", "eq"], at: "Here" },
      { set: "pSharp", place: { at: "left" }, at: "rule" },
    ]);
    assert.deepEqual(kept.warnings ?? [], []);
    assert.deepEqual(
      kept.end.nodes.map((n) => n.id),
      ["pSharp"],
    );
  });

  void test("reports a failed step once, not again in the steps after it", () => {
    // Too few words for the list: its timing is wrong, but the boxes it
    // adds are sound, so later steps find them.
    const timing = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Three registers: A, X and Y." },
        {
          add: [
            { id: "regs1", use: "Box" },
            { id: "regs2", use: "Box" },
            { id: "regs3", use: "Box" },
          ],
          at: ["A", "X"],
        },
        { set: "regs1", props: { label: "A" }, at: "Y" },
        { pulse: "regs2" },
      ],
    });
    assert.deepEqual(
      timing.issues.map((i) => i.message),
      [
        'step 2 (add "regs1", "regs2", "regs3"): "at" lists 2 words for 3 items ("regs1", "regs2", "regs3"); give one word per item, in the same order, or one word and "stagger": true to spread them evenly.',
      ],
    );
    assert.deepEqual(
      timing.end.nodes.map((n) => n.id),
      ["regs1", "regs2", "regs3"],
    );
    // A step that cannot add its nodes at all: those named later are
    // missing only because of it, so that is the one error.
    assert.deepEqual(
      messages({
        script: [
          { say: "Two boxes." },
          {
            add: [
              { id: "ok", use: "Box" },
              { id: "not ok", use: "Box" },
            ],
          },
          { set: "ok", props: { label: "A" } },
          { remove: ["ok"] },
          { focus: "elsewhere" },
        ],
      }),
      [
        'step 2 (add "ok", "not ok"): "not ok" is not a valid id; use letters, digits, _ and -, starting with a letter',
        'step 5 (focus "elsewhere"): there is no node "elsewhere" to focus on',
      ],
    );
  });

  void test("staggers a list on a word per item, a layout arriving with the first", () => {
    const beat: Beat = {
      script: [
        { say: "Dread, then the body, then home, then relief." },
        {
          add: [
            { id: "dread", use: "Box" },
            { id: "body", use: "Box" },
            { id: "home", use: "Box" },
            { id: "relief", use: "Box" },
            {
              id: "loop",
              use: "Grid",
              props: { items: ["dread", "body", "home", "relief"], columns: 2 },
            },
          ],
          at: ["dread", "body", "home", "relief"],
        },
      ],
    };
    const f = foldBeat(EMPTY_SCENE, beat, STANDARD_COMPONENTS);
    assert.deepEqual(f.issues, []);
    const cue = f.cues[0]!;
    assert.deepEqual(cue.stagger?.items, [
      ["loop", "dread"],
      ["body"],
      ["home"],
      ["relief"],
    ]);
    assert.deepEqual(
      cue.stagger?.starts?.map((a) => (a.kind === "word" ? a.word : -1)),
      [0, 3, 5, 7],
    );
    assert.deepEqual(cue.start, { kind: "word", line: "l1", word: 0 });
    // The standard layouts are known even when no library is given.
    assert.deepEqual(foldBeat(EMPTY_SCENE, beat).cues[0]!.stagger?.items, [
      ["loop", "dread"],
      ["body"],
      ["home"],
      ["relief"],
    ]);
  });

  void test("says how many words a staggered list needs, and which take none", () => {
    const m = foldBeat(
      EMPTY_SCENE,
      {
        script: [
          { say: "Dread, then the body, then home." },
          {
            add: [
              { id: "a", use: "Box" },
              { id: "b", use: "Box" },
              { id: "row", use: "Row", props: { items: ["a", "b"] } },
            ],
            at: ["dread", "body", "home"],
          },
          { animate: "x", to: 1, at: ["dread", "body"] },
          { flow: ["a", "b"], at: ["dread", "body"] },
        ],
      },
      STANDARD_COMPONENTS,
    ).issues.map((i) => i.message);
    assert.deepEqual(m, [
      'step 2 (add "a", "b", "row"): "at" lists 3 words for 2 items ("a", "b"); give one word per item, in the same order, or one word and "stagger": true to spread them evenly. The layout "row" takes no word: it arrives with the first item.',
      `step 3 (animate "x"): there is no param "x"; declare it in the beat's "params" first`,
      // Step 2's boxes are there despite its timing, so step 4's own
      // fault shows rather than an echo of step 2's.
      'step 4 (flow "a", "b"): "at" lists words, one per item of a list, but a flow already travels its list in order; give one word, such as "at": "dread", and "over" to set its pace',
    ]);
    const shape = foldBeat(EMPTY_SCENE, {
      params: { x: { value: 0 } },
      script: [
        { say: "Dread, then the body." },
        {
          add: [
            { id: "a", use: "Box" },
            { id: "b", use: "Box" },
          ],
        },
        { animate: "x", to: 1, at: ["dread", "body"] },
        { flow: ["a", "b"], at: ["dread", "body"] },
      ],
    }).issues.map((i) => i.message);
    // An animate with a word per value goes through several values, so
    // a list of words with one value says to give "to" a list.
    assert.deepEqual(shape, [
      'step 3 (animate "x"): "at" lists words, one per value, but "to" is one value; give "to" a list of values to go through, one per word, such as "to": [3, 4, 5], or give "at" one word',
      'step 4 (flow "a", "b"): "at" lists words, one per item of a list, but a flow already travels its list in order; give one word, such as "at": "dread", and "over" to set its pace',
    ]);
  });

  void test("an even stagger needs two items, and goes over each in turn", () => {
    const f = foldBeat(EMPTY_SCENE, {
      script: [
        { say: "Three boxes." },
        {
          add: [
            { id: "a", use: "Box" },
            { id: "b", use: "Box" },
          ],
          stagger: true,
        },
        { pulse: ["a", "b.box"], stagger: true },
        { set: "a", props: { label: "A" }, stagger: true },
      ],
    });
    assert.deepEqual(
      f.cues.map((c) => c.stagger?.items ?? null),
      [[["a"], ["b"]], [["a"], ["b.box"]], null],
    );
  });
});

void suite("a list of words across lines", () => {
  void test("walks forward from word to word, into later lines unprefixed", () => {
    const add = (at: string[]) => ({
      add: ["a", "b", "c"].map((id) => ({
        id,
        use: "Text",
        props: { text: id },
      })),
      at,
    });
    const starts = (at: string[]) =>
      foldBeat(
        EMPTY_SCENE,
        {
          script: [
            { say: "The draft comes first." },
            add(at),
            { say: "Then read it cold, and cut." },
          ],
        },
        STANDARD_COMPONENTS,
      ).cues[0]!.stagger?.starts?.map((a) =>
        a.kind === "word" ? `${a.line}:${a.word}` : a.kind,
      );
    assert.deepEqual(starts(["draft", "cold", "cut"]), [
      "l1:1",
      "l2:3",
      "l2:5",
    ]);
    // Prefixes still name their line.
    assert.deepEqual(starts(["draft", "l2:cold", "l2:cut"]), [
      "l1:1",
      "l2:3",
      "l2:5",
    ]);
  });

  void test("a repeated word goes to its next occurrence, not back to the first", () => {
    const f = foldBeat(
      EMPTY_SCENE,
      {
        script: [
          { say: "one and one and one" },
          {
            add: ["a", "b", "c"].map((id) => ({
              id,
              use: "Text",
              props: { text: id },
            })),
            at: ["one", "and", "one"],
          },
        ],
      },
      STANDARD_COMPONENTS,
    );
    assert.deepEqual(
      f.cues[0]!.stagger?.starts?.map((a) => (a.kind === "word" ? a.word : -1)),
      [0, 1, 2],
    );
  });
});

void suite("words matched loosely", () => {
  /** Where a step's "at" (and "over") resolves, or the errors it gives. */
  const resolve = (say: string[], at: string | string[], over?: string) => {
    const script: Beat["script"][number][] = [{ say: say[0]! }];
    script.push({
      add: (Array.isArray(at) ? at : ["x"]).map((_, i) => ({
        id: `d${i}`,
        use: "Dot",
      })),
      at,
      ...(over === undefined ? {} : { over }),
    });
    for (const line of say.slice(1)) {
      script.push({ say: line });
    }
    const f = foldBeat(EMPTY_SCENE, { script });
    if (f.issues.length > 0) {
      return f.issues.map((i) => i.message).join("\n");
    }
    const cue = f.cues[0]!;
    const word = (a: Anchor) =>
      a.kind === "word" ? `${a.line}:${a.word}` : a.kind;
    return {
      at: (cue.stagger?.starts ?? [cue.start]).map(word),
      over:
        cue.span.kind === "word"
          ? `${cue.span.line}:${cue.span.word}`
          : cue.span.kind,
    };
  };
  const at = (...args: Parameters<typeof resolve>) => {
    const r = resolve(...args);
    assert.ok(typeof r !== "string", r as string);
    return r;
  };

  void test("finds a word said with a possessive, a plural, punctuation or another case", () => {
    const said = ["Nvidia's chips beat the columns, as ladies dance."];
    assert.deepEqual(at(said, "Nvidia").at, ["l1:0"]);
    assert.deepEqual(at(said, "NVIDIA,").at, ["l1:0"]);
    assert.deepEqual(at(said, "chip").at, ["l1:1"]);
    assert.deepEqual(at(said, "column").at, ["l1:4"]);
    assert.deepEqual(at(said, "lady").at, ["l1:6"]);
    assert.deepEqual(at(["The box opens."], "boxes").at, ["l1:1"]);
    assert.deepEqual(at(["Nvidia’s lead."], "nvidia's").at, ["l1:0"]);
  });

  void test("counts occurrences of the one form said", () => {
    assert.deepEqual(
      at(["The columns rise, and the columns fall."], "column#2").at,
      ["l1:5"],
    );
    assert.match(
      resolve(["The columns rise."], "column#2") as string,
      /"column#2": line l1 has "columns" only 1 time$/,
    );
  });

  void test("code written with its punctuation names the word that punctuation leads", () => {
    const said = ["The model flag is --model, and /fast is not fast."];
    // Not the "model" said first, bare.
    assert.deepEqual(at(said, "--model").at, ["l1:4"]);
    assert.deepEqual(at(said, "/fast").at, ["l1:6"]);
    // A bare word still names its first occurrence, as it always has.
    assert.deepEqual(at(said, "fast").at, ["l1:6"]);
    assert.deepEqual(at(said, "fast#2").at, ["l1:9"]);
    // Written nowhere so, it is the word, loosely, as before.
    assert.deepEqual(at(["Pick a model."], "--model").at, ["l1:2"]);
  });

  void test("an exact word wins over a looser one, so no resolved anchor moves", () => {
    // "cells" comes first, but "cell" is said exactly, later.
    assert.deepEqual(at(["The cells split; one cell dies."], "cell").at, [
      "l1:4",
    ]);
  });

  void test("is an error naming the forms when it could mean more than one", () => {
    assert.equal(
      resolve(["Each cell's wall holds as the cells divide."], "cell"),
      `step 2 (add "d0"): "cell" is not a word of line l1, which says both "cell's" and "cells"; name the one you mean`,
    );
    // Said once exactly, and again in another form: say how to name it.
    assert.equal(
      resolve(["The column holds, and the columns fall."], "column#2"),
      `step 2 (add "d0"): "column#2": line l1 has "column" only 1 time; it also says "columns", and counting that too, #2 is "columns": write that to mean it`,
    );
    assert.equal(
      resolve(["The column holds, and the columns fall."], "column#3"),
      `step 2 (add "d0"): "column#3": line l1 has "column" only 1 time; with "columns" counted too, it is said only 2 times`,
    );
  });

  void test("short words are not taken for each other's plurals", () => {
    assert.match(
      resolve(["It is here."], "i") as string,
      /"i" is not a word of line l1/,
    );
  });

  void test("a list of words walks forward through loose forms", () => {
    assert.deepEqual(
      at(["It runs.", "Then the columns fall."], ["runs.", "column"]).at,
      ["l1:1", "l2:2"],
    );
  });

  void test('"over": "end" runs to the end of the line, unless the line says "end"', () => {
    assert.equal(at(["It runs to its finish."], "runs", "end").over, "line");
    assert.equal(at(["It runs to the end."], "runs", "end").over, "l1:4");
    assert.equal(at(["It runs to its finish."], "runs", "line").over, "line");
  });
});
