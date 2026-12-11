/**
 * The maintainer's import (src/review/): an upload read and checked as
 * review-upload.ts says, attacked field by field; then the route,
 * through the hosted stack, refusing everyone without the maintainer's
 * token as the review routes do, refusing uploads too large or of the
 * wrong shape, never replacing an asset already stored, and putting a
 * story made on this computer into review, and from there, approved,
 * into the gallery's search.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { imageKey } from "@vizmode/core";
import type { GalleryPage } from "@vizmode/site/contract";
import { storyCards } from "@vizmode/site/contract";
import { positionalsLast, runReview } from "../scripts/review.ts";
import type { Submission } from "../scripts/review.ts";
import {
  MAX_ASSET_BYTES,
  MAX_UPLOAD_BYTES,
  UploadError,
  readUpload,
} from "../src/review/review-upload.ts";
import { inOneWindow } from "../../auth/test/limit-window.ts";
import { FileStore } from "../../host-local/src/store.ts";
import { MODEL, VOICE, recordSession } from "./narration.ts";
import type { Stack } from "./stack.ts";
import { MCP, built, refused, stack } from "./stack.ts";
import { tempDir } from "../../host-local/test/temp.ts";

/** A 1×1 PNG. */
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);
const AUDIO = `audio/${"a".repeat(32)}`;
const TIMING = { chars: ["H", "i"], starts: [0, 0.1], ends: [0.1, 0.2] };

async function pngKey(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
  );
  const hex = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  return imageKey(hex, "image/png");
}

const b64 = (bytes: Uint8Array | string) =>
  Buffer.from(bytes).toString("base64");

/** A small, well-formed upload: one voiced line and one picture. */
async function upload(): Promise<{
  story: Record<string, unknown> & {
    beats: Record<string, unknown>[];
    assets: Record<string, { type: string; data: string }>;
  };
  category: string;
}> {
  const image = await pngKey(PNG);
  return {
    category: "science",
    story: {
      format: 1,
      title: "A dot",
      description: "One dot, said once.",
      beats: [
        {
          id: "b1",
          beat: { script: [] },
          library: 0,
          scene: "{}",
          committed: "2026-12-06T00:00:00Z",
          lines: [{ id: "l1", text: "Hi.", audio: AUDIO }],
          images: { pic: { key: image } },
        },
      ],
      libraries: [],
      assets: {
        [AUDIO]: { type: "audio/mpeg", data: b64("ID3 not really mp3") },
        [`${AUDIO}.json`]: {
          type: "application/json",
          data: b64(JSON.stringify(TIMING)),
        },
        [image]: { type: "image/png", data: b64(PNG) },
      },
    },
  };
}

async function refusedWith(value: unknown, pattern: RegExp): Promise<void> {
  await assert.rejects(readUpload(value), (err: unknown) => {
    assert.ok(err instanceof UploadError, String(err));
    assert.match(err.message, pattern);
    return true;
  });
}

void suite("an upload is read and checked before anything is made", () => {
  void test("a well-formed one reads, its assets apart from the story", async () => {
    const u = await readUpload(await upload());
    assert.equal(u.category, "science");
    assert.equal(u.again, false);
    assert.equal(u.form.assets, undefined);
    assert.deepEqual(
      [...u.assets.keys()].sort(),
      [AUDIO, `${AUDIO}.json`, await pngKey(PNG)].sort(),
    );
  });

  void test("anything not a story is refused", async () => {
    for (const body of [null, 1, "story", [], {}, { story: null }]) {
      await refusedWith(body, /story|not one VizMode can copy/);
    }
    const u = await upload();
    await refusedWith({ ...u, story: { ...u.story, format: 2 } }, /format/);
  });

  void test("a category, a title, a description and a voice on every line are required", async () => {
    const u = await upload();
    await refusedWith({ ...u, category: "toString" }, /category: one of/);
    await refusedWith({ story: u.story }, /category: one of/);
    await refusedWith({ ...u, story: { ...u.story, title: " " } }, /no title/);
    await refusedWith(
      { ...u, story: { ...u.story, description: "" } },
      /no description/,
    );
    await refusedWith({ ...u, story: { ...u.story, beats: [] } }, /no beats/);
    const silent = structuredClone(u);
    delete (silent.story.beats[0]!["lines"] as Record<string, unknown>[])[0]![
      "audio"
    ];
    await refusedWith(silent, /no audio: b1 l1/);
  });

  void test("an asset the story does not name, or one it names and lacks, is refused", async () => {
    const u = await upload();
    const extra = structuredClone(u);
    extra.story.assets[`audio/${"b".repeat(32)}`] = {
      type: "audio/mpeg",
      data: b64("x"),
    };
    await refusedWith(extra, /names no such asset/);
    const lacking = structuredClone(u);
    delete lacking.story.assets[`${AUDIO}.json`];
    await refusedWith(lacking, /does not carry/);
  });

  void test("keys that leave the bucket's folder are refused", async () => {
    for (const key of ["../assets/x", "audio/../../etc", "/abs", ".hidden"]) {
      const u = await upload();
      u.story.assets[key] = { type: "audio/mpeg", data: b64("x") };
      await refusedWith(u, /asset|not one VizMode can copy/);
    }
  });

  void test("narration must be audio, and its timing a line's timing", async () => {
    const html = await upload();
    html.story.assets[AUDIO]!.type = "text/html";
    await refusedWith(html, /a line's audio is/);
    const svg = await upload();
    svg.story.assets[AUDIO]!.type = "image/svg+xml";
    await refusedWith(svg, /a line's audio is/);
    for (const timing of [
      "not json",
      "null",
      "{}",
      JSON.stringify({ chars: ["a"], starts: [0], ends: [] }),
      JSON.stringify({ chars: [1], starts: [0], ends: [1] }),
      JSON.stringify({ chars: ["a"], starts: ["0"], ends: [1] }),
    ]) {
      const u = await upload();
      u.story.assets[`${AUDIO}.json`]!.data = b64(timing);
      await refusedWith(u, /not a line's timing/);
    }
    const typed = await upload();
    typed.story.assets[`${AUDIO}.json`]!.type = "text/javascript";
    await refusedWith(typed, /timing is application\/json/);
  });

  void test("a picture must be the picture its key names", async () => {
    const image = await pngKey(PNG);
    const other = await upload();
    // Another picture's bytes under this key: the digest differs.
    const changed = Buffer.from(PNG);
    const last = changed.length - 1;
    changed.writeUInt8(changed.readUInt8(last) ^ 1, last);
    other.story.assets[image]!.data = b64(changed);
    await refusedWith(other, /not the picture its key names/);
    const html = await upload();
    html.story.assets[image] = {
      type: "image/png",
      data: b64("<script>alert(1)</script>"),
    };
    await refusedWith(html, /asset image-/);
    const lie = await upload();
    lie.story.assets[image]!.type = "image/gif";
    await refusedWith(lie, /it says it is image\/gif, and it is image\/png/);
  });

  void test("nothing is larger than a story needs to be", async () => {
    const u = await upload();
    u.story.assets[AUDIO]!.data = b64(new Uint8Array(MAX_ASSET_BYTES + 1));
    await refusedWith(u, /more than/);
  });

  void test("a license and credit are the import's only where it names them (CC BY 4.0 by VizMode otherwise, the route says)", async () => {
    const plain = await readUpload(await upload());
    assert.equal(plain.license, null);
    assert.equal(plain.credit, null);
    assert.equal(plain.forkedFrom, null);
    const chosen = await readUpload({
      ...(await upload()),
      license: "by-nc-sa",
      credit: " The   Owl Club ",
      forkedFrom: {
        title: "Owls",
        gallery: "g1",
        license: { id: "by-sa", version: "4.0", credit: "Ada" },
        share: "never-sent-on",
      },
    });
    assert.equal(chosen.license, "by-nc-sa");
    assert.equal(chosen.credit, "The Owl Club");
    assert.deepEqual(chosen.forkedFrom, {
      title: "Owls",
      gallery: "g1",
      license: { id: "by-sa", version: "4.0", credit: "Ada" },
    });
    await refusedWith(
      { ...(await upload()), license: "by-nd" },
      /^license: one of/,
    );
    await refusedWith({ ...(await upload()), credit: "" }, /^credit:/);
    await refusedWith(
      {
        ...(await upload()),
        forkedFrom: { license: { id: "by-nd", version: "4.0", credit: "A" } },
      },
      /^forkedFrom\.license/,
    );
    // A form's own license is never read as the import's.
    const told = await upload();
    const own = await readUpload({
      ...told,
      story: {
        ...told.story,
        license: { id: "cc0", version: "1.0", credit: "X" },
      },
    });
    assert.equal("license" in own.form, false);
  });

  void test("into names a gallery id, and leaves the category to the story unless one is named", async () => {
    const u = await upload();
    const plain = await readUpload(u);
    assert.equal(plain.into, null);
    assert.equal(plain.dryRun, false);
    // The story's own shelf is not read into a curated story's.
    const into = await readUpload({
      story: { ...u.story, category: "math" },
      into: "-qw9bZYowFL0",
      dryRun: true,
    });
    assert.equal(into.into, "-qw9bZYowFL0");
    assert.equal(into.category, null);
    assert.equal(into.dryRun, true);
    const named = await readUpload({ ...u, into: "g1" });
    assert.equal(named.category, "science");
    for (const bad of ["", "../x", "a b", 7, "x".repeat(65)]) {
      await refusedWith({ ...u, into: bad }, /^into: the gallery id/);
    }
    await refusedWith(
      { story: u.story, into: "g1", category: "toString" },
      /^category: one of/,
    );
    // Lines without voice are refused into a story as into none.
    const silent = structuredClone(u);
    delete (silent.story.beats[0]!["lines"] as Record<string, unknown>[])[0]![
      "audio"
    ];
    await refusedWith({ ...silent, into: "g1" }, /no audio: b1 l1/);
  });

  void test("again is read only as true", async () => {
    assert.equal(
      (await readUpload({ ...(await upload()), again: true })).again,
      true,
    );
    assert.equal(
      (await readUpload({ ...(await upload()), again: "yes" })).again,
      false,
    );
  });
});

/** The maintainer's token, as the Worker's secret holds it. */
const TOKEN = "review-token-for-the-import-0123456789abcdef";

const OWL: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "How a barn owl hunts",
      description: "A story imported from the maintainer's computer.",
      sources: { owls: { title: "Owl Pages", by: "The Owl Pages" } },
    },
    script: [
      { say: "The owl listens for a vole beneath the snow." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Then it drops, talons first." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

void suite(
  "the import route",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let home: string;

    const review = async (...argv: string[]) => {
      let out = "";
      let err = "";
      const code = await runReview(argv, {
        fetch: (url, init) => s.fetch(url, init),
        origin: MCP,
        token: TOKEN,
        out: (t) => (out += t),
        err: (t) => (err += t),
        sessions: home,
      });
      return { code, out, err };
    };
    const gallery = async (query: Record<string, unknown>) => {
      const r = await s.site("/stories/listGallery", {
        method: "POST",
        body: JSON.stringify([query]),
      });
      assert.equal(r.status, 200);
      return (await r.json()) as GalleryPage;
    };
    const post = (body: string, authorization = `Bearer ${TOKEN}`) =>
      s.fetch(`${MCP}/review/import`, {
        method: "POST",
        headers: { authorization, "content-type": "application/json" },
        body,
      });

    before(async () => {
      home = await tempDir("vizmode-import-");
      await recordSession(OWL, home, "owl-hunts");
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
          VIZMODE_REVIEW_TOKEN: TOKEN,
        },
      });
    });

    after(async () => {
      await s?.server.close();
      await fs.rm(home, { recursive: true, force: true });
    });

    void test("answers no one without the maintainer's token, and says nothing", async () => {
      const body = JSON.stringify(await upload());
      for (const authorization of [
        "",
        "Bearer wrong",
        `Bearer ${TOKEN}x`,
        `Bearer ${TOKEN.slice(0, -1)}`,
        TOKEN,
        `Basic ${TOKEN}`,
      ]) {
        const r = await post(body, authorization);
        assert.equal(r.status, 404, authorization);
        assert.equal(await r.text(), "not found");
      }
      let err = "";
      const code = await runReview(
        ["import", "owl-hunts", "--category", "science", "--yes"],
        {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: "not-the-token",
          out: () => undefined,
          err: (t) => (err += t),
          sessions: home,
        },
      );
      assert.equal(code, 1);
      assert.match(err, /wrong token/);
      const listed = await review("list", "--state", "in-review", "--json");
      assert.deepEqual(
        JSON.parse(listed.out),
        { submissions: [], next: null, urgent: [] },
        "nothing was made",
      );
    });

    void test("refuses an upload too large, or not a story, before reading it", async () => {
      const huge = await s.fetch(`${MCP}/review/import`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${TOKEN}`,
          "content-type": "application/json",
          "content-length": String(MAX_UPLOAD_BYTES + 1),
        },
        body: "x".repeat(MAX_UPLOAD_BYTES + 1),
      });
      assert.equal(huge.status, 413);
      await huge.arrayBuffer();
      assert.equal((await post("{not json")).status, 400);
      const shape = await post(JSON.stringify({ story: { format: 1 } }));
      assert.equal(shape.status, 400);
      assert.match(await shape.text(), /not one VizMode can copy/);
      const get = await s.fetch(`${MCP}/review/import`, {
        headers: { authorization: `Bearer ${TOKEN}` },
      });
      assert.equal(get.status, 405);
      await get.arrayBuffer();
    });

    void test("never replaces an asset already stored", async () => {
      await recordSession(
        [
          {
            ...OWL[0],
            story: { title: "Another owl", description: "Another." },
          },
        ],
        home,
        "owl-other",
      );
      const record = await new FileStore("owl-other", home).load();
      const key = record!.beats[0]!.lines[0]!.audio!;
      const env = await s.server
        .getWorker<{ media: R2Like }>("vizmode-mcp")
        .getEnv();
      // Another story's narration, already stored under the key.
      await env.media.put(`assets/${key}`, new TextEncoder().encode("theirs"), {
        httpMetadata: { contentType: "audio/mpeg" },
      });
      const sent = await review(
        "import",
        "owl-other",
        "--category",
        "science",
        "--yes",
      );
      assert.equal(sent.code, 0, sent.err);
      const kept = await env.media.get(`assets/${key}`);
      assert.equal(await kept?.text(), "theirs");
    });

    void test("puts a story from this computer into review, and approved, into search", async () => {
      const missing = await review("import", "owl-hunts");
      assert.equal(missing.code, 2, "writes need --yes");
      const none = await review("import", "no-such-session", "--yes");
      assert.equal(none.code, 1);
      assert.match(none.err, /no session no-such-session/);
      const uncategorized = await review("import", "owl-hunts", "--yes");
      assert.equal(uncategorized.code, 1);
      assert.match(uncategorized.err, /no category: add --category/);

      const sent = await review(
        "import",
        "owl-hunts",
        "--category",
        "science",
        "--yes",
      );
      assert.equal(sent.code, 0, sent.err);
      const gid =
        /^([\w-]{12}) {2}in-review {2}science {2}CC BY 4\.0 by VizMode {2}"How a barn owl hunts"/m.exec(
          sent.out,
        )?.[1];
      assert.ok(gid !== undefined, sent.out);
      assert.match(sent.out, new RegExp(`review approve ${gid} --yes`));

      // Once only, unless asked again.
      const twice = await review(
        "import",
        "owl-hunts",
        "--category",
        "science",
        "--yes",
      );
      assert.equal(twice.code, 1);
      assert.match(twice.err, /imported already, as .* \(in-review\)/);

      const shown = JSON.parse(
        (await review("show", gid, "--json")).out,
      ) as Submission;
      assert.equal(shown.author, "vizmode-curated");
      assert.equal(shown.entry.beats, 2);
      assert.deepEqual(shown.entry.narration, [
        "The owl listens for a vole beneath the snow.",
        "Then it drops, talons first.",
      ]);
      // Its page plays what review sees.
      const page = await review(
        "page",
        gid,
        "-o",
        path.join(home, "page.html"),
      );
      assert.equal(page.code, 0, page.err);
      assert.match(
        await fs.readFile(path.join(home, "page.html"), "utf8"),
        /How a barn owl hunts/,
      );

      assert.equal(
        (await gallery({ q: "vole" })).total,
        0,
        "not before approval",
      );
      assert.equal((await review("approve", gid, "--yes")).code, 0);

      const byNarration = await gallery({ q: "vole" });
      assert.deepEqual(
        byNarration.stories.map((g) => g.id),
        [gid],
      );
      const byTitle = await gallery({ q: "barn owl" });
      assert.deepEqual(
        byTitle.stories.map((g) => g.id),
        [gid],
      );
      assert.deepEqual(byTitle.counts, { science: 1 });
      const card = storyCards(byTitle.stories)[0]!;
      assert.equal(card.forkedFrom, null, "it credits nothing");
      assert.deepEqual(card.license, {
        id: "by",
        version: "4.0",
        credit: "VizMode",
      });
      assert.deepEqual(card.sources, [
        { title: "Owl Pages", by: "The Owl Pages" },
      ]);
      const text = JSON.stringify(byTitle);
      assert.doesNotMatch(
        text,
        /vizmode-curated|talons/,
        "no author, no narration",
      );

      const again = await review(
        "import",
        "owl-hunts",
        "--category",
        "science",
        "--again",
        "--yes",
      );
      assert.equal(again.code, 0, again.err);

      // The Durable Object's own SQLite reads hostile queries as words.
      for (const q of ['"', "NEAR(owl", "{title}: owl", "owl*", "\u0000"]) {
        await gallery({ q });
      }
      assert.deepEqual(
        (await gallery({ q: '"barn" OR (owl*' })).stories.map((g) => g.id),
        [gid],
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("limits attempts without the token, never the maintainer's", async () => {
      // Past SIGNIN_LIMIT's 30 a minute, in one of the limiter's minutes.
      const statuses = await inOneWindow(() =>
        Promise.all(
          Array.from({ length: 31 }, async () => {
            const r = await post("{}", "Bearer wrong");
            await r.arrayBuffer();
            return r.status;
          }),
        ),
      );
      assert.ok(
        statuses.includes(429),
        `guesses are limited: ${statuses.join(" ")}`,
      );
      for (let i = 0; i < 5; i++) {
        assert.equal((await review("list")).code, 0, "the maintainer is not");
      }
    });
  },
);

/** The bucket binding as the harness hands it to Node. */
interface R2Like {
  put(
    key: string,
    value: Uint8Array,
    options: { httpMetadata: { contentType: string } },
  ): Promise<unknown>;
  get(key: string): Promise<{ text(): Promise<string> } | null>;
}

void suite("the review command's arguments", () => {
  void test("a gallery id that begins with a dash is an id, in any order", () => {
    assert.deepEqual(positionalsLast(["approve", "-qw9bZYowFL0", "--yes"]), [
      "--yes",
      "--",
      "approve",
      "-qw9bZYowFL0",
    ]);
    assert.deepEqual(positionalsLast(["approve", "--yes", "-qw9bZYowFL0"]), [
      "--yes",
      "--",
      "approve",
      "-qw9bZYowFL0",
    ]);
    assert.deepEqual(
      positionalsLast(["hold", "--reason", "-- not yet", "-a", "--yes"]),
      ["--reason=-- not yet", "--yes", "--", "hold", "-a"],
    );
    assert.deepEqual(positionalsLast(["page", "-x", "-o", "s.html"]), [
      "--out=s.html",
      "--",
      "page",
      "-x",
    ]);
    assert.deepEqual(positionalsLast(["list", "--state=held"]), [
      "--state=held",
      "--",
      "list",
    ]);
  });

  // A gallery id as an option's value: one in 64 begins with "-", and
  // parseArgs refused it as ambiguous, so `import --into` of such a
  // story was a usage error (exit 2) before anything ran (#210).
  void test("a gallery id that begins with a dash is an option's value", async () => {
    assert.deepEqual(
      positionalsLast(["import", "dots-2", "--into", "-qw9bZYowFL0", "--yes"]),
      ["--into=-qw9bZYowFL0", "--yes", "--", "import", "dots-2"],
    );
    let err = "";
    const code = await runReview(
      ["import", "dots-2", "--into", "-qw9bZYowFL0", "--yes"],
      {
        fetch: () => Promise.reject(new Error("nothing is sent")),
        origin: MCP,
        token: TOKEN,
        out: () => undefined,
        err: (t) => (err += t),
        sessions: await tempDir("vizmode-import-args-"),
      },
    );
    assert.equal(code, 1, err);
    assert.match(err, /^no session dots-2 in /);
  });
});
