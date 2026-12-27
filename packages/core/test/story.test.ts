import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { LEGACY_PINS } from "@vizmode/scene/catalog";
import type { BeatEntry } from "../src/session.ts";
import type { StoryBundle, StoryPageData } from "../src/story.ts";
import {
  OPENING_MAX,
  STORY_ELEMENT,
  UNTITLED,
  openingOf,
  storyAssets,
  storyChunks,
  storyFileName,
  storyPage,
  storyScriptFaces,
  storyText,
} from "../src/story.ts";

const TEMPLATE = [
  "<!doctype html><html><head>",
  "<!--vizmode:head-->",
  "<script type=module>/* the viewer */</script>",
  "</head><body>",
  `<script type="application/json" id="${STORY_ELEMENT}"></script>`,
  "</body></html>",
].join("\n");

function entry(id: string, ...lines: string[]): BeatEntry {
  return {
    id,
    beat: { script: lines.map((say) => ({ say })) },
    library: 0,
    scene: "main",
    committed: "2026-12-05T00:00:00.000Z",
    lines: lines.map((text, i) => ({ id: `l${i + 1}`, text })),
  };
}

function bundle(over: Partial<StoryBundle> = {}): StoryBundle {
  return {
    title: "Vectors",
    description: "What a vector is.",
    poster: { beat: "b1", at: "end" },
    beats: [entry("b1", "An arrow has a length and a direction.")],
    libraries: [],
    audio: { "audio/a": { type: "audio/mpeg", data: "AAEC" } },
    ...over,
  };
}

/** The story a page carries, read back as the page reads it. */
function carried(html: string): StoryPageData {
  const m = new RegExp(
    `<script type="application/json" id="${STORY_ELEMENT}">(.*?)</script>`,
    "s",
  ).exec(html);
  assert.ok(m !== null, "the page carries the story");
  return JSON.parse(m[1]!) as StoryPageData;
}

void suite("an exported story's page", () => {
  void test("carries the story and its fonts, named in its head", () => {
    const html = storyPage(TEMPLATE, bundle(), {
      "sans-regular": new Uint8Array([1, 2, 3]),
    });
    const head = html.slice(0, html.indexOf("</head>"));
    assert.match(head, /<title>Vectors<\/title>/);
    for (const tag of [
      'name="description" content="What a vector is."',
      'property="og:title" content="Vectors"',
      'property="og:description" content="What a vector is."',
      'name="twitter:card" content="summary"',
      'name="twitter:title" content="Vectors"',
    ]) {
      assert.ok(head.includes(tag), `the head has ${tag}`);
    }
    // A data: URL is no image a sharing service fetches.
    assert.doesNotMatch(head, /og:image/);
    assert.ok(html.includes("/* the viewer */"));
    const data = carried(html);
    assert.deepEqual(data, { ...bundle(), fonts: { "sans-regular": "AQID" } });
  });

  void test("keeps text that looks like markup or a replacement pattern as text", () => {
    const tricky = 'A <b>bold</b> "claim" & </script><!-- $& $1';
    const html = storyPage(
      TEMPLATE,
      bundle({
        title: tricky,
        description: tricky,
        beats: [entry("b1", tricky)],
      }),
      {},
    );
    assert.equal(html.match(/<\/script>/g)?.length, 2);
    assert.ok(
      html.includes(
        "<title>A &lt;b&gt;bold&lt;/b&gt; &quot;claim&quot; &amp; &lt;/script&gt;&lt;!-- $&amp; $1</title>",
      ),
    );
    assert.equal(carried(html).beats[0]!.lines[0]!.text, tricky);
  });

  void test("an untitled story is named for VizMode and described by its opening", () => {
    const said = "word ".repeat(80).trim();
    const html = storyPage(
      TEMPLATE,
      {
        beats: [entry("b1", "First, a line.", said)],
        libraries: [],
        audio: {},
      },
      {},
    );
    assert.ok(html.includes(`<title>${UNTITLED}</title>`));
    const description = /name="description" content="([^"]*)"/.exec(html)![1]!;
    assert.ok(description.startsWith("First, a line. word word"));
    assert.ok(description.endsWith("…") && description.length <= 201);
  });

  void test("refuses a template without one place each for the story", () => {
    for (const template of [
      "<html></html>",
      TEMPLATE.replace("<!--vizmode:head-->", ""),
      TEMPLATE.replace("</head>", "<!--vizmode:head--></head>"),
      `${TEMPLATE}<script type="application/json" id="${STORY_ELEMENT}"></script>`,
    ]) {
      assert.throws(
        () => storyPage(template, bundle(), {}),
        /build the viewer again/,
      );
    }
  });
});

void suite("the characters a story's fonts must keep", () => {
  void test("are every one a player draws, and the story's own, its components' strings and escapes", () => {
    const text = storyText(
      bundle({
        title: "Ångström",
        beats: [entry("b1", "The bra ⟨ψ| and ket |ψ⟩.")],
        libraries: [
          {
            version: 1,
            sources: {},
            compiled: {
              Box: 'const corner = "\\u250C", wide = "\\u{1F600}", deg = "\\xB0";',
            },
          },
        ],
      }),
    );
    for (const ch of [
      ...Array.from("Ångström⟨ψ|⟩"), // the story's own
      "┌", // escaped in a component's compiled code
      "😀",
      "°",
      ...Array.from("09az+-−…→≤"), // what any page may draw
      // What a component may make as it runs, which its text never says.
      ...Array.from("⟪★①⇒∮"),
    ]) {
      assert.ok(text.includes(ch), `keeps ${ch}`);
    }
    assert.ok(!text.includes("中"), "keeps no more than any player draws");
    assert.equal(new Set(text).size, Array.from(text).length, "each once");
  });

  void test("a story in English carries no script's fonts, and one in Hebrew only Hebrew's, cut to its letters", () => {
    assert.deepEqual(
      storyScriptFaces(
        storyText(bundle({ beats: [entry("b1", "Levers → force × 2")] })),
      ),
      [],
    );
    const faces = storyScriptFaces(
      storyText(bundle({ beats: [entry("b1", "The word שלום means peace.")] })),
    );
    assert.deepEqual(
      faces.map((f) => [f.fonts.name, f.face, f.text]),
      // Its letters, and the joiners its shaping reads, which any page may hold.
      [
        [
          "hebrew",
          "sans-regular",
          `ולםש${String.fromCharCode(0x200c, 0x200d)}`,
        ],
      ],
    );
  });

  void test("a story carries a symbol font only where it writes a symbol of it, cut to those", () => {
    // Symbols the faces every player carries draw, and none they lack.
    assert.deepEqual(
      storyScriptFaces(
        storyText(bundle({ beats: [entry("b1", "Done ✓, next → ⌘K")] })),
      ),
      [],
    );
    const text = storyText(
      bundle({ beats: [entry("b1", "✻ Thinking… ⎿ Read 3 files ↯")] }),
    );
    assert.deepEqual(
      storyScriptFaces(text).map((f) => [f.fonts.name, f.face, f.text]),
      [
        ["arrows", "sans-regular", "↯"],
        ["symbols", "sans-regular", "⎿"],
        ["dingbats", "sans-regular", "✻"],
      ],
    );
  });

  void test("the page carries the scripts' faces it is given, by script and face", () => {
    const page = storyPage(
      TEMPLATE,
      bundle(),
      {},
      {
        "hebrew/sans-regular": new Uint8Array([1, 2, 3]),
      },
    );
    const data = JSON.parse(
      new RegExp(`id="${STORY_ELEMENT}">(.*)</script>`).exec(page)![1]!,
    ) as StoryPageData;
    assert.deepEqual(data.scriptFaces, { "hebrew/sans-regular": "AQID" });
    const plain = JSON.parse(
      new RegExp(`id="${STORY_ELEMENT}">(.*)</script>`).exec(
        storyPage(TEMPLATE, bundle(), {}),
      )![1]!,
    ) as StoryPageData;
    assert.equal(plain.scriptFaces, undefined);
  });
});

void suite("an exported story's file name", () => {
  void test("is its title as a slug, or the session's name", () => {
    assert.equal(
      storyFileName("Anatomy of a Cell: Part II!", "s1", "html"),
      "anatomy-of-a-cell-part-ii.html",
    );
    assert.equal(
      storyFileName("Crème brûlée", "s1", "html"),
      "creme-brulee.html",
    );
    assert.equal(
      storyFileName(undefined, "20261205-1", "html"),
      "vizmode-20261205-1.html",
    );
    assert.equal(storyFileName("⟨ψ|ψ⟩", "s2", "mp4"), "vizmode-s2.mp4");
    assert.ok(storyFileName("a".repeat(100), "s", "html").length <= 65);
  });
});

void suite("what an untitled story says first", () => {
  const said = (...lines: string[][]) =>
    openingOf(lines.map((l) => ({ lines: l.map((text) => ({ text })) })));

  void test("is its first line of narration, without its closing period", () => {
    assert.equal(said(["Two dots meet.", "They part."]), "Two dots meet");
    assert.equal(
      said([], ["", "  Why  does\nbread rise?  "]),
      "Why does bread rise?",
    );
    assert.equal(said(["Wait for it..."]), "Wait for it...");
    assert.equal(said(["Rises!"]), "Rises!");
  });

  void test("is cut at a word, with an ellipsis, when it is long", () => {
    const long =
      "Every loaf of bread you have ever eaten rose because of a single-celled fungus, breathing.";
    const cut = said([long]);
    assert.ok(cut.length <= OPENING_MAX, cut);
    assert.equal(
      cut,
      "Every loaf of bread you have ever eaten rose because of a…",
    );
    assert.equal(said(["x".repeat(200)]), `${"x".repeat(OPENING_MAX - 1)}…`);
  });

  void test("is nothing for a story that says nothing", () => {
    assert.equal(said(), "");
    assert.equal(said([], [" "]), "");
  });
});

void suite("an exported story's anatomy figures", () => {
  const drawing = (props: Record<string, unknown>): BeatEntry => ({
    ...entry("b1", "Your heart."),
    beat: {
      script: [
        { say: "Your heart." },
        { add: { id: "h", use: "Anatomy", props } },
      ],
    },
  });

  void test("are the figures its beats name, each in its pinned version, and no others", () => {
    assert.deepEqual(storyAssets(bundle()), []);
    // Made before pins: the migration's version.
    const legacy = LEGACY_PINS.heart!.version;
    assert.deepEqual(
      storyAssets(bundle({ beats: [drawing({ figure: "heart" })] })),
      [{ name: "heart", version: legacy, file: `heart/${legacy}.json` }],
    );
    // A beat's own pin wins.
    const pinned = {
      ...drawing({ figure: "heart" }),
      assets: { heart: { version: "0123456789abcdef", sources: [] } },
    };
    assert.deepEqual(storyAssets(bundle({ beats: [pinned] })), [
      {
        name: "heart",
        version: "0123456789abcdef",
        file: "heart/0123456789abcdef.json",
      },
    ]);
    // A misspelled figure is left out: the page plays, and says so.
    assert.deepEqual(
      storyAssets(bundle({ beats: [drawing({ figure: "hart" })] })),
      [],
    );
  });

  void test("ride in the page, by file, only when it draws one", () => {
    assert.equal(carried(storyPage(TEMPLATE, bundle(), {})).assets, undefined);
    const heart = { name: "heart", parts: [] };
    const page = storyPage(
      TEMPLATE,
      bundle(),
      {},
      {},
      {
        "heart/0123456789abcdef.json": heart,
      },
    );
    assert.deepEqual(carried(page).assets, {
      "heart/0123456789abcdef.json": heart,
    });
  });
});

void suite("the player's chunks an exported page carries", () => {
  const files = {
    drawingcommon: "drawingcommon-0123456789abcdef.js",
    drawingcell: "drawingcell-0123456789abcdef.js",
    drawingfox: "drawingfox-0123456789abcdef.js",
    sources0: "sources0-0123456789abcdef.js",
  };
  const table = {
    drawings: {
      Cell: ["drawingcommon", "drawingcell"],
      Fox: ["drawingcommon", "drawingfox"],
    },
    sources: 1,
  };
  const drawing = (use: string): BeatEntry => ({
    ...entry("b1"),
    beat: { script: [{ add: { id: "n", use, props: {} } }] },
  });

  void test("are those of the drawings it uses, in the order they run, and the credits it owes", () => {
    assert.deepEqual(storyChunks(bundle(), files, table), []);
    assert.deepEqual(
      storyChunks(
        bundle({ beats: [drawing("Text"), drawing("Fox")] }),
        files,
        table,
      ),
      [files.drawingcommon, files.drawingfox],
    );
    const owing = {
      ...drawing("Cell"),
      assets: { cell: { version: "0123456789abcdef", sources: ["atlas"] } },
      beat: {
        script: [{ add: { id: "n", use: "Cell", props: { asset: "cell" } } }],
      },
    };
    assert.deepEqual(storyChunks(bundle({ beats: [owing] }), files, table), [
      files.drawingcommon,
      files.drawingcell,
      files.sources0,
    ]);
    assert.throws(
      () => storyChunks(bundle({ beats: [drawing("Fox")] }), {}, table),
      /no chunk drawingcommon; build the viewer again/,
    );
  });

  void test("ride in the page as scripts, by file, only when it needs one", () => {
    assert.equal(carried(storyPage(TEMPLATE, bundle(), {})).chunks, undefined);
    const chunks = { [files.drawingfox]: 'var x="</script><!--";' };
    const page = storyPage(TEMPLATE, bundle(), {}, {}, {}, chunks);
    assert.deepEqual(carried(page).chunks, chunks);
  });
});
