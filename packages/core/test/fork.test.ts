import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  carriedLine,
  carryLibrary,
  checkCarriedInto,
  forkLink,
  forkedRecord,
  ownComponents,
  publicStory,
  readPublicStory,
  transferKeys,
} from "../src/fork.ts";
import type { SessionRecord } from "../src/session.ts";

const SITE = "https://vizmode.ai";

/** A story as its author's record keeps it, with everything private in it. */
function record(): SessionRecord {
  return {
    id: "20261206-101010-aabbccdd",
    created: "2026-12-06T10:10:10.000Z",
    eventsSeen: 7,
    replies: [0, 1],
    edits: [{ beat: "b1", kind: "replace", at: "2026-12-06T10:11:00.000Z" }],
    title: "Gears",
    description: "How two gears turn each other.",
    category: { id: "how-things-work", by: "person" },
    poster: { beat: "b2", at: "teeth" },
    pronounce: { torque: "tork" },
    sources: { shigley: { title: "Mechanical Design", by: "Shigley" } },
    audience: "child",
    forkedFrom: { title: "Older gears", share: "S".repeat(22) },
    images: {
      gear: {
        key: "image-0123456789abcdef0123.png",
        type: "image/png",
        width: 10,
        height: 10,
        bytes: 99,
        from: "/Users/ada/Pictures/private/gear.png",
        added: "2026-12-06T10:00:00.000Z",
      },
      unshown: {
        key: "image-ffffffffffffffffffff.png",
        type: "image/png",
        width: 10,
        height: 10,
        bytes: 99,
        from: "/Users/ada/secret.png",
        added: "2026-12-06T10:30:00.000Z",
      },
    },
    libraries: [
      { version: 1, sources: { Gear: "// v1" }, compiled: { Gear: "v1" } },
      {
        version: 2,
        sources: { Gear: "// v2", Tried: "// abandoned" },
        compiled: { Gear: "v2", Tried: "abandoned" },
      },
      { version: 3, sources: { Gear: "// v3" }, compiled: { Gear: "v3" } },
      { version: 4, sources: { Gear: "// v4" }, compiled: { Gear: "v4" } },
    ],
    beats: [
      {
        id: "b1",
        beat: { script: [{ say: "Two gears mesh." }] },
        library: 1,
        scene: "main",
        committed: "2026-12-06T10:11:00.000Z",
        reply: 0,
        lines: [
          {
            id: "l1",
            text: "Two gears mesh.",
            audio: "audio/aaa",
            alignment: { chars: ["T"], starts: [0], ends: [0.1] },
          },
        ],
        images: {
          gear: {
            key: "image-0123456789abcdef0123.png",
            width: 10,
            height: 10,
          },
        },
        audience: "child",
      },
      {
        id: "b2",
        beat: { script: [{ say: "Their teeth push." }] },
        library: 3,
        scene: "main",
        committed: "2026-12-06T10:12:00.000Z",
        reply: 1,
        lines: [{ id: "l1", text: "Their teeth push." }],
        images: {
          gear: {
            key: "image-0123456789abcdef0123.png",
            width: 10,
            height: 10,
          },
        },
      },
    ],
  };
}

void suite("a story's public form", () => {
  void test("keeps what a fork needs and nothing of where the story was made", () => {
    const form = publicStory(record());
    const said = JSON.stringify(form);
    for (const secret of [
      "20261206-101010-aabbccdd",
      "/Users/ada",
      "Older gears",
      "S".repeat(22),
      '"reply"',
      '"edits"',
      '"eventsSeen"',
      '"replies"',
      '"forkedFrom"',
      '"person"',
      "abandoned",
      "unshown",
    ]) {
      assert.ok(!said.includes(secret), `the form says ${secret}`);
    }
    assert.equal(form.title, "Gears");
    assert.equal(form.description, "How two gears turn each other.");
    assert.equal(form.category, "how-things-work");
    assert.deepEqual(form.poster, { beat: "b2", at: "teeth" });
    assert.deepEqual(form.pronounce, { torque: "tork" });
    assert.equal(form.sources?.["shigley"]?.title, "Mechanical Design");
    assert.equal(form.audience, "child");
    assert.equal(form.beats[0]!.lines[0]!.audio, "audio/aaa");
    assert.deepEqual(form.beats[0]!.lines[0]!.alignment?.chars, ["T"]);
    // Versions up to the latest a beat uses, the unused emptied; none past it.
    assert.deepEqual(
      form.libraries.map((v) => [v.version, Object.keys(v.sources)]),
      [
        [1, ["Gear"]],
        [2, []],
        [3, ["Gear"]],
      ],
    );
    assert.equal(form.libraries[2]!.sources["Gear"], "// v3");
    assert.deepEqual(Object.keys(form.images ?? {}), ["gear"]);
    assert.equal(form.images?.["gear"]?.from, "gear");
    assert.deepEqual(ownComponents(form), ["Gear"]);
    assert.deepEqual(transferKeys(form).sort(), [
      "audio/aaa",
      "audio/aaa.json",
      "image-0123456789abcdef0123.png",
    ]);
  });

  void test("a fork's record is its own: new name, its own commits, the model's category", () => {
    const form = publicStory(record());
    const fork = forkedRecord(form, {
      id: "20261207-000000-1234",
      created: "2026-12-07T00:00:00.000Z",
      from: { title: "Gears", share: "x".repeat(22) },
    });
    assert.equal(fork.id, "20261207-000000-1234");
    assert.equal(fork.eventsSeen, 0);
    assert.deepEqual(fork.edits, []);
    assert.equal(fork.replies, undefined);
    assert.deepEqual(fork.category, { id: "how-things-work", by: "model" });
    assert.deepEqual(fork.forkedFrom, {
      title: "Gears",
      share: "x".repeat(22),
    });
    assert.ok(
      fork.beats.every((b) => b.committed === "2026-12-07T00:00:00.000Z"),
    );
    assert.equal(fork.beats[0]!.lines[0]!.audio, "audio/aaa");
    // Its lines are its own: narration landing in the fork changes only it.
    fork.beats[1]!.lines[0]!.audio = "audio/new";
    assert.equal(form.beats[1]!.lines[0]!.audio, undefined);
  });

  void test("read back from JSON, as it travels, it is the same story", () => {
    const form = publicStory(record());
    const read = readPublicStory(
      JSON.parse(
        JSON.stringify({
          ...form,
          assets: { "audio/aaa": { type: "audio/mpeg", data: "AAEC" } },
        }),
      ),
    );
    const { assets, ...rest } = read;
    assert.deepEqual(rest, form);
    assert.deepEqual(assets, {
      "audio/aaa": { type: "audio/mpeg", data: "AAEC" },
    });
  });

  void test("what is not a story is refused, saying what is wrong", () => {
    const good = JSON.parse(JSON.stringify(publicStory(record()))) as Record<
      string,
      unknown
    >;
    const bad: [string, unknown, RegExp][] = [
      ["not an object", "a story", /not a story/],
      ["another format", { ...good, format: 2 }, /format 2.*update VizMode/],
      [
        "a key out of its folder",
        { ...good, assets: { "../../.ssh/id": { type: "x", data: "AAAA" } } },
        /asset/,
      ],
      [
        "an absolute key",
        { ...good, assets: { "/etc/passwd": { type: "x", data: "AAAA" } } },
        /asset/,
      ],
      [
        "data that is not base64",
        { ...good, assets: { "audio/a": { type: "x", data: "<script>" } } },
        /asset/,
      ],
      [
        "a line's audio out of its folder",
        {
          ...good,
          beats: [
            {
              ...(good["beats"] as Record<string, unknown>[])[0],
              lines: [{ id: "l1", text: "x", audio: "../../x" }],
            },
          ],
        },
        /a line of b1/,
      ],
      [
        "a beat on a library there is not",
        {
          ...good,
          beats: [
            { ...(good["beats"] as Record<string, unknown>[])[0], library: 9 },
          ],
        },
        /beat 1/,
      ],
      [
        "libraries miscounted",
        {
          ...good,
          libraries: [{ version: 2, sources: {}, compiled: {} }],
        },
        /library 1 is numbered 2/,
      ],
      [
        "code that is not text",
        {
          ...good,
          libraries: [{ version: 1, sources: {}, compiled: { Gear: 1 } }],
        },
        /library 1/,
      ],
    ];
    for (const [what, value, why] of bad) {
      assert.throws(() => readPublicStory(value), why, what);
    }
  });
});

void suite("a link the user pasted", () => {
  void test("names a shared story, an embedded one, or a gallery story", () => {
    const id = "AbCdEfGhIjKlMnOpQrStUv";
    assert.deepEqual(forkLink(`${SITE}/shared/${id}`, [SITE]), {
      kind: "share",
      id,
    });
    assert.deepEqual(forkLink(` ${SITE}/shared/${id}/play?x=1#t `, [SITE]), {
      kind: "share",
      id,
    });
    assert.deepEqual(forkLink(`https://www.vizmode.ai/embed/${id}`, [SITE]), {
      kind: "share",
      id,
    });
    assert.deepEqual(forkLink(`${SITE}/gallery/abcdefghijkl`, [SITE]), {
      kind: "gallery",
      id: "abcdefghijkl",
    });
    assert.deepEqual(forkLink(id, [SITE]), { kind: "either", id });
  });

  void test("anything else is refused, naming the field and what to give", () => {
    for (const text of [
      "https://evil.example/shared/AbCdEfGhIjKlMnOpQrStUv",
      "http://vizmode.ai/shared/AbCdEfGhIjKlMnOpQrStUv",
      "https://vizmode.ai.evil.example/shared/x",
      `${SITE}/s/20261206-101010-aabbccdd`,
      `${SITE}/mine/20261206-101010-aabbccdd`,
      `${SITE}/shared/..%2F..%2Fx`,
      `${SITE}/shared/`,
      "javascript:alert(1)",
      "../../x",
      "a b",
      "",
    ]) {
      assert.throws(
        () => forkLink(text, [SITE]),
        /^Error: from: .*https:\/\/vizmode\.ai\/shared\/…/,
        text,
      );
    }
  });
});

void suite("components carried to a new story (#170)", () => {
  // As a library version keeps them: TypeScript, and what it compiled
  // to, here as each host's compiler writes imported calls.
  const library = {
    sources: {
      Seq: 'import { box } from "./shapes"; …',
      Lane: "…",
      Board: "… use(\"Seq\", {}); use( 'Lane' , {}) …",
      Lone: "… use(kind, {}) …",
      shapes: 'import { SKY } from "./palette.ts"; …',
      palette: "export const SKY = '#4a90d9';",
    },
    compiled: {
      Seq: 'const _shapes = require("./shapes"); …',
      Lane: 'const _palette = require("./palette"); …',
      Board:
        '… _vizmode.use.call(void 0, "Seq", {}); (0, import_vizmode.use)("Lane", {}) …',
      Lone: "…",
      shapes: "…",
      palette: "exports.SKY = '#4a90d9';",
    },
  };
  const story = { id: "20261208-090000-aabbccdd", title: "Ratios", library };

  void test("one component comes alone, with its source", () => {
    const c = carryLibrary(story, ["Lone"]);
    assert.deepEqual(c, {
      from: story.id,
      title: "Ratios",
      named: ["Lone"],
      needed: [],
      sources: { Lone: "… use(kind, {}) …" },
    });
    assert.equal(
      carriedLine(c),
      '1 component from "Ratios" (20261208-090000-aabbccdd): Lone. They are pending, as a check leaves components: a check draws with them, edits change them, and the next beat commits them.',
    );
  });

  void test("what a component imports or draws comes too, however deep, once", () => {
    const c = carryLibrary(story, ["Board", "Seq", "Board"]);
    assert.deepEqual(c.named, ["Board", "Seq"]);
    assert.deepEqual(c.needed, ["Lane", "palette", "shapes"]);
    assert.deepEqual(Object.keys(c.sources), [
      "Board",
      "Seq",
      "Lane",
      "palette",
      "shapes",
    ]);
    assert.equal(c.sources["palette"], library.sources.palette);
    assert.match(
      carriedLine(c),
      /^3 components and 2 modules from "Ratios" \(20261208-090000-aabbccdd\): Board, Seq, with Lane, palette, shapes, which they use\. /,
    );
    // A module may be named itself, and a story with no title is named by its session.
    const m = carryLibrary({ id: story.id, library }, ["shapes"]);
    assert.deepEqual(m.needed, ["palette"]);
    assert.match(
      carriedLine(m),
      /^2 modules from the story 20261208-090000-aabbccdd: shapes, with palette, which it uses\./,
    );
  });

  void test("a name the story does not have is refused, listing its own", () => {
    assert.throws(
      () => carryLibrary(story, ["Seq", "Dot", "seqq"]),
      (err: Error) => {
        assert.equal(
          err.message,
          'library: "Ratios" (20261208-090000-aabbccdd), the story this conversation is on, has no component or module named "Dot", "seqq"; its own are Board, Lane, Lone, Seq, palette, shapes. Standard components are in every story and need no copying. Nothing was made.',
        );
        return true;
      },
    );
    assert.throws(
      () => carryLibrary({ id: "x1", library: undefined }, ["Seq"]),
      /^Error: library: the story this conversation is on \(x1\) has no component or module named "Seq"; it has none of its own\./,
    );
    // Nothing inherited from Object counts as a name.
    assert.throws(() => carryLibrary(story, ["constructor"]), /"constructor"/);
  });

  void test("into a copy, a name it has already, different, is refused; the same is no change", () => {
    const copy = publicStory(record());
    const own = copy.libraries[copy.beats.at(-1)!.library - 1]!.sources;
    const name = Object.keys(own)[0]!;
    const same = carryLibrary(
      { id: "a", library: { sources: { [name]: own[name]! }, compiled: {} } },
      [name],
    );
    checkCarriedInto(copy, same);
    const other = carryLibrary(
      { id: "a", library: { sources: { [name]: "// another" }, compiled: {} } },
      [name],
    );
    assert.throws(
      () => checkCarriedInto(copy, other),
      new RegExp(
        `^Error: library: the story in "from" has its own ${name} already, which its beats draw with, and "library" would bring another by the same name\\. .*Nothing was made\\.$`,
      ),
    );
    const fresh = carryLibrary(
      { id: "a", library: { sources: { Fresh: "…" }, compiled: {} } },
      ["Fresh"],
    );
    checkCarriedInto(copy, fresh);
  });
});
