import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  applyEdits,
  isTextEdit,
  nearestTo,
  pathAt,
  stringContent,
} from "../src/edits.ts";

const JSON_TEXT = '{"say":"a b","add":{"id":"x","props":{"gap":0.4}}}';

void suite("text edits", () => {
  void test("match JSON with the spacing outside strings ignored on both sides", () => {
    const r = applyEdits(
      JSON_TEXT,
      [{ old: '"gap" : 0.4', new: '"gap": 0.8' }],
      "json",
    );
    assert.deepEqual(r, {
      ok: true,
      text: '{"say":"a b","add":{"id":"x","props":{"gap": 0.8}}}',
    });
    // The new text's own spacing is passed over by the next edit too.
    const again = applyEdits(
      r.ok ? r.text : "",
      [{ old: '"gap":0.8}', new: '"gap":1}' }],
      "json",
    );
    assert.ok(again.ok);
  });

  void test("match a number outside strings by its value, however it is written", () => {
    const text = '{"say":"v 5.0 of 2","props":{"r":5,"at":[0.5,-2],"k":1e-7}}';
    for (const old of [
      '"r": 5.0',
      '"r":5.00',
      '"at": [0.50, -2.0]',
      '"at":[.5,-2]',
      '"k": 0.0000001',
    ]) {
      assert.ok(applyEdits(text, [{ old, new: "X" }], "json").ok, old);
    }
    // Nothing else loosens: a different number, a number cut short, a
    // number inside a string, and a component's source, as written.
    for (const old of [
      '"r": 5.1',
      '"r": 5e',
      '"at": [0.5, -2.01]',
      '"v 5 of 2"',
      '"k": 1',
    ]) {
      assert.equal(
        applyEdits(text, [{ old, new: "X" }], "json").ok,
        false,
        old,
      );
    }
    assert.equal(
      applyEdits("r = 5;", [{ old: "r = 5.0;", new: "X" }], "exact").ok,
      false,
    );
    // A whole number still never matches part of a longer one.
    assert.equal(
      applyEdits('{"r":5.25}', [{ old: '"r":5', new: "X" }], "json").ok,
      false,
    );
  });

  void test("match spacing inside a string exactly", () => {
    const r = applyEdits(JSON_TEXT, [{ old: '"a  b"', new: '"c"' }], "json");
    assert.equal(r.ok, false);
    assert.equal(r.ok ? "" : r.failure.kind, "missing");
    assert.ok(applyEdits(JSON_TEXT, [{ old: '"a b"', new: '"c"' }], "json").ok);
    // A component's source is matched as written.
    assert.equal(
      applyEdits("a  b", [{ old: "a b", new: "c" }], "exact").ok,
      false,
    );
  });

  void test("refuse an old text that occurs more than once, unless all are asked for", () => {
    const text = '[{"w":1},{"w":1},{"w":2}]';
    const r = applyEdits(text, [{ old: '"w":1', new: '"w":3' }], "json");
    assert.deepEqual(r, {
      ok: false,
      index: 0,
      failure: { kind: "many", text, at: [2, 10] },
    });
    assert.deepEqual(
      applyEdits(text, [{ old: '"w": 1', new: '"w":3', all: true }], "json"),
      { ok: true, text: '[{"w":3},{"w":3},{"w":2}]' },
    );
    // Overlapping occurrences are changed once each, left to right.
    assert.deepEqual(
      applyEdits("aaaa", [{ old: "aa", new: "b", all: true }], "exact"),
      { ok: true, text: "bb" },
    );
  });

  void test("name the earlier edit that changed the text a later one expected, and the nearest text now", () => {
    const text = 'const a = "teal";\nconst b = 2;';
    const r = applyEdits(
      text,
      [
        { old: '"teal"', new: '"red"' },
        { old: "b = 2", new: "b = 3" },
        { old: 'a = "teal"', new: 'a = "blue"' },
      ],
      "exact",
    );
    assert.equal(r.ok, false);
    if (r.ok || r.failure.kind !== "missing") {
      return;
    }
    assert.equal(r.index, 2);
    assert.equal(r.failure.changedBy, 0);
    assert.equal(r.failure.text, 'const a = "red";\nconst b = 3;');
    const near = r.failure.nearest!;
    assert.equal(r.failure.text.slice(near.start, near.end), 'a = "red"');
  });

  void test("quote a nearest JSON text as whole strings and numbers", () => {
    const text = '{"over":"eggs","at":"start","to":0.75}';
    const r = applyEdits(text, [{ old: '"at": "strat"', new: "" }], "json");
    assert.ok(!r.ok && r.failure.kind === "missing");
    const near = r.failure.nearest!;
    assert.equal(text.slice(near.start, near.end), '"at":"start"');
    const n = applyEdits(text, [{ old: '"to":0.7', new: "" }], "json");
    assert.ok(!n.ok && n.failure.kind === "missing");
    const num = n.failure.nearest!;
    assert.equal(text.slice(num.start, num.end), '"to":0.75');
  });

  void test("match JSON with the keys of its objects in any order", () => {
    const text =
      '{"script": [\n  {"say":"A curve."},\n  {"add":{"id":"c","props":{"labels":[{"side":"left","text":"Curve","to":"d"},{"side":"right","text":"Disc","to":"e"}]}}}\n ]}';
    const edited = (old: string, neu: string): string => {
      const r = applyEdits(text, [{ old, new: neu }], "json");
      assert.ok(r.ok, old);
      return r.text;
    };
    // Members that stand together, written in another order: "new"
    // takes their place.
    assert.match(
      edited(
        '"text": "Curve", "side": "left"',
        '"text": "Bend", "side": "left"',
      ),
      /\{"text": "Bend", "side": "left","to":"d"\}/,
    );
    // Members with another between them: "new" takes the place of the
    // first, and the one between stays.
    assert.match(
      edited('"to":"d","side":"left"', '"to":"f","side":"left"'),
      /\{"to":"f","side":"left","text":"Curve"\}/,
    );
    // A whole object, and a value that is itself reordered.
    assert.match(
      edited('{"to": "d", "text": "Curve", "side": "left"}', '{"to":"d"}'),
      /"labels":\[\{"to":"d"\},\{"side":"right"/,
    );
    assert.match(
      edited(
        '"labels":[{"text":"Curve","side":"left","to":"d"},{"to":"e","side":"right","text":"Disc"}]',
        '"labels":[]',
      ),
      /"props":\{"labels":\[\]\}/,
    );
    // A run of a list's items, and a whole step with the comma after it.
    assert.match(
      edited(
        '{"text":"Curve","to":"d","side":"left"}, {"to":"e","text":"Disc","side":"right"}',
        '{"to":"d","text":"Arc"}',
      ),
      /"labels":\[\{"to":"d","text":"Arc"\}\]/,
    );
    assert.equal(
      edited('{"say": "A curve."},', ""),
      text.replace('{"say":"A curve."},', ""),
    );
    // Members taken out, "new" empty, take a comma with them.
    assert.match(edited('"to":"e","text":"Disc"', ""), /\{"side":"right"\}/);
    // Not there in any order: values that differ, a key it lacks, a
    // fragment, and an object with fewer keys than the text's.
    for (const old of [
      '"text":"Curve","side":"right"',
      '"to":"d","side":"lft"',
      '"text":"Curve","side":"left","key":"k"',
      '"text":"Curve","side',
      '{"text":"Curve","side":"left"}',
    ]) {
      const r = applyEdits(text, [{ old, new: "X" }], "json");
      assert.ok(!r.ok && r.failure.kind === "missing", old);
    }
    // A miss is still answered with the nearest text there is.
    const miss = applyEdits(
      text,
      [{ old: '"side":"lft","text":"Curve"', new: "X" }],
      "json",
    );
    assert.ok(!miss.ok && miss.failure.kind === "missing");
    const near = miss.failure.nearest!;
    assert.equal(
      text.slice(near.start, near.end),
      '"side":"left","text":"Curve"',
    );
  });

  void test("count each place an old JSON text is in any order, so two are refused", () => {
    const text = '{"a":[{"x":1,"y":2},{"y":2,"x":1,"z":3}]}';
    // Once as written, once in another order: two places either way.
    for (const old of ['"x":1,"y":2', '"y":2,"x":1']) {
      const r = applyEdits(text, [{ old, new: '"x":5,"y":2' }], "json");
      assert.deepEqual(r.ok ? undefined : r.failure, {
        kind: "many",
        text,
        at: [7, 21],
      });
    }
    // "all" changes both.
    assert.deepEqual(
      applyEdits(
        text,
        [{ old: '"y":2,"x":1', new: '"x":5,"y":2', all: true }],
        "json",
      ),
      { ok: true, text: '{"a":[{"x":5,"y":2},{"x":5,"y":2,"z":3}]}' },
    );
    // More of the text names one place.
    assert.deepEqual(
      applyEdits(text, [{ old: '"z":3,"y":2,"x":1', new: '"z":4' }], "json"),
      { ok: true, text: '{"a":[{"x":1,"y":2},{"z":4}]}' },
    );
  });

  void test("find nothing near when nothing is close", () => {
    assert.equal(nearestTo("const a = 1;", "PURPLE"), undefined);
    assert.deepEqual(nearestTo("const a = 1;", "a =  1"), {
      start: 6,
      end: 11,
    });
  });

  void test("refuse an empty old text", () => {
    assert.deepEqual(applyEdits("x", [{ old: "", new: "y" }], "exact"), {
      ok: false,
      index: 0,
      failure: { kind: "empty" },
    });
    assert.deepEqual(applyEdits("x", [{ old: "  ", new: "y" }], "json"), {
      ok: false,
      index: 0,
      failure: { kind: "empty" },
    });
  });

  void test("know an edit by its keys", () => {
    assert.ok(isTextEdit({ old: "a", new: "b" }));
    assert.ok(isTextEdit({ old: "a", new: "b", all: true }));
    assert.ok(!isTextEdit({ old: "a", new: "b", all: "yes" }));
    assert.ok(!isTextEdit({ from: "a", to: "b" }));
    assert.ok(!isTextEdit({ old: "a" }));
    assert.ok(!isTextEdit(["a", "b"]));
  });
});

void suite("reading JSON text", () => {
  void test("marks string contents, escapes included, and the quotes that open and close them", () => {
    const text = '{"a":"x\\"y"}';
    assert.equal([...stringContent(text)].join(""), "021302111130");
  });

  void test("finds the path to a character, through objects and lists", () => {
    const text =
      '{"script": [\n  {"say":"Hi."},\n  {"add":[{"id":"a"},{"id":"b","props":{"width":1.05}}]}\n ]}';
    const at = (part: string) => pathAt(text, text.indexOf(part));
    assert.deepEqual(at('"width"'), ["script", 1, "add", 1, "props", "width"]);
    assert.deepEqual(at("1.05"), ["script", 1, "add", 1, "props", "width"]);
    assert.deepEqual(at('{"id":"b"'), ["script", 1, "add", 1]);
    assert.deepEqual(at("Hi."), ["script", 0, "say"]);
    assert.deepEqual(at('"script"'), ["script"]);
    assert.deepEqual(pathAt(text, 0), []);
  });
});
