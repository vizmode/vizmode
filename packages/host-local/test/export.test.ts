import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { promisify } from "node:util";
import type { Speech, StoryPageData, TTSProvider } from "@vizmode/core";
import { STORY_ELEMENT, Session, UNDATED, storyText } from "@vizmode/core";
import type { DrawingTable, TextOptions } from "@vizmode/scene";
import { FONT_FILES, createShaper } from "@vizmode/scene";
import { VIEWER_CHUNKS, exportPage } from "../src/export.ts";
import { FONT_DIR, loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { LocalServer } from "../src/server.ts";
import { tempDir } from "./temp.ts";

const run = promisify(execFile);
const cli = new URL("../src/cli.ts", import.meta.url).pathname;
const shaper = await loadShaper();
const home = await tempDir("vizmode-export-");
const root = path.join(home, "sessions");

/** A voice that says each line as its own bytes, a tenth of a second a character. */
const tts: TTSProvider = {
  speak: (text): Promise<Speech> => {
    const chars = Array.from(text);
    return Promise.resolve({
      audio: new TextEncoder().encode(text),
      type: "audio/mpeg",
      alignment: {
        chars,
        starts: chars.map((_, i) => i / 10),
        ends: chars.map((_, i) => (i + 1) / 10),
      },
    });
  },
};

/**
 * A component whose label is written as escapes, as compiled code
 * writes characters past ASCII: "⟦k⟧", which nothing else in the
 * story says.
 */
const KET = `
import { component, z, text } from "vizmode";
export default component({
  props: z.object({}),
  render: () => text("\\u27E6k\\u27E7", { key: "t", size: 0.5 }),
});`;

/** A story of two turns, the second with its own component, poster on a word. */
async function story(id: string): Promise<Session> {
  const s = await Session.open(
    id,
    localHost({ session: id, shaper, tts, root }),
  );
  const first = await s.submit({
    story: { title: "Bras & kets", description: "Dirac's ⟨bra|ket⟩ notation." },
    script: [
      { say: "A bra and a ket." },
      { add: { id: "t", use: "Text", props: { text: "⟨ψ|φ⟩" } } },
    ],
  });
  assert.ok(first.ok, JSON.stringify(first));
  const second = await s.submit({
    library: { Ket: KET },
    story: { poster: { at: "together" } },
    script: [
      { say: "Put them together." },
      { add: { id: "k", use: "Ket", place: { at: "bottom" } } },
      { say: "That is a number." },
    ],
  });
  assert.ok(second.ok, JSON.stringify(second));
  // Narration is made in the background: wait for it, so a test that
  // takes a line's audio away finds it there to take.
  await s.speech("b1");
  await s.speech("b2");
  return s;
}

function carried(html: string): StoryPageData {
  const m = new RegExp(
    `<script type="application/json" id="${STORY_ELEMENT}">(.*?)</script>`,
    "s",
  ).exec(html);
  assert.ok(m !== null, "the page carries the story");
  return JSON.parse(m[1]!) as StoryPageData;
}

void suite("exporting a story as a web page", () => {
  void test("carries the beats, components, voice and poster, and nothing of the session", async () => {
    const s = await story("whole");
    const page = await exportPage(s);
    assert.equal(page.name, "bras-kets.html");
    assert.match(page.html, /<title>Bras &amp; kets<\/title>/);
    const data = carried(page.html);
    assert.equal(data.title, "Bras & kets");
    assert.deepEqual(data.poster, { beat: "b2", at: "together" });
    assert.deepEqual(
      data.beats.map((b) => b.id),
      ["b1", "b2"],
    );
    // Every line's voice comes along, and only those.
    const keys = data.beats.flatMap((b) =>
      b.lines.flatMap((l) => l.audio ?? []),
    );
    assert.equal(keys.length, 3);
    assert.deepEqual(Object.keys(data.audio).sort(), keys.sort());
    const said = data.audio[data.beats[1]!.lines[0]!.audio!]!;
    assert.equal(
      Buffer.from(said.data, "base64").toString(),
      "Put them together.",
    );
    // Components travel compiled, without their sources.
    assert.deepEqual(
      data.libraries.map((v) => [
        v.version,
        Object.keys(v.compiled),
        v.sources,
      ]),
      [[1, ["Ket"], {}]],
    );
    for (const key of ["id", "events", "played", "eventsSeen", "edits"]) {
      assert.equal(key in data, false, `no ${key}`);
    }
  });

  void test("carries the code of the drawings it uses, as built, and of no others", async () => {
    // Its own component draws a form every player has: no drawing.
    const plain = await exportPage(await story("no-drawing"));
    assert.equal(carried(plain.html).chunks, undefined);
    const s = await Session.open(
      "drawing",
      localHost({ session: "drawing", shaper, tts: null, root }),
    );
    const r = await s.submit({
      library: {
        Pair: `
import { component, z, use } from "vizmode";
export default component({
  props: z.object({}),
  render: () => [use("Annelid", {}, { key: "worm" })],
});`,
      },
      script: [
        { say: "A cell, and a worm." },
        { add: { id: "c", use: "Cell", place: { at: "left" } } },
        { add: { id: "p", use: "Pair", place: { at: "right" } } },
      ],
    });
    assert.ok(r.ok, JSON.stringify(r));
    const chunks = carried((await exportPage(s)).html).chunks ?? {};
    const read = async <T>(file: string) =>
      JSON.parse(
        await fs.readFile(path.join(VIEWER_CHUNKS, file), "utf8"),
      ) as T;
    const files = await read<Record<string, string>>("manifest.json");
    const table = await read<DrawingTable>("drawings.json");
    const wanted = new Set(
      [...table.drawings["Cell"]!, ...table.drawings["Annelid"]!].map(
        (f) => files[f]!,
      ),
    );
    assert.deepEqual(
      Object.keys(chunks)
        .filter((f) => !f.startsWith("sources"))
        .sort(),
      [...wanted].sort(),
    );
    for (const [file, code] of Object.entries(chunks)) {
      assert.equal(
        code,
        await fs.readFile(path.join(VIEWER_CHUNKS, file), "utf8"),
      );
    }
  });

  void test("the local server hands its window a chunk by its name, kept for good, and nothing else", async () => {
    const server = new LocalServer({ port: 0, root });
    const base = await server.start();
    try {
      const files = JSON.parse(
        await fs.readFile(path.join(VIEWER_CHUNKS, "manifest.json"), "utf8"),
      ) as Record<string, string>;
      const file = files["drawingcommon"]!;
      const res = await fetch(`${base}/viewer/lib/${file}`);
      assert.equal(res.status, 200);
      assert.match(res.headers.get("cache-control") ?? "", /immutable/);
      assert.equal(
        await res.text(),
        await fs.readFile(path.join(VIEWER_CHUNKS, file), "utf8"),
      );
      for (const bad of ["manifest.json", "none-0123456789abcdef.js"]) {
        const refused = await fetch(`${base}/viewer/lib/${bad}`);
        assert.equal(refused.status, 404, bad);
        await refused.body?.cancel();
      }
    } finally {
      await server.stop();
    }
  });

  void test("cuts the fonts to the story without losing a glyph it draws", async () => {
    const s = await story("glyphs");
    const data = carried((await exportPage(s)).html);
    const cut = Object.fromEntries(
      Object.entries(data.fonts).map(([face, b64]) => [
        face,
        new Uint8Array(Buffer.from(b64, "base64")),
      ]),
    );
    assert.deepEqual(Object.keys(cut).sort(), Object.keys(FONT_FILES).sort());
    let full = 0;
    let kept = 0;
    for (const [face, file] of Object.entries(FONT_FILES)) {
      full += (await fs.stat(new URL(file, FONT_DIR))).size;
      kept += cut[face]!.length;
    }
    // Cut to what any player draws (scene's FONT_RANGES), as the
    // in-chat view's are: about a third of the whole.
    assert.ok(kept < full / 2, `${kept} of ${full} bytes`);
    // Whatever the full fonts draw of the story's text, the cut ones do.
    // What the story draws: its title, its text, its component's label.
    const drawn = "Bras & kets ⟨ψ|φ⟩ ⟦k⟧";
    const text = storyText(data);
    assert.ok(Array.from(drawn).every((ch) => text.includes(ch)));
    const small = await createShaper({
      fonts: cut,
      loadMathEngine: () => import("@vizmode/scene/math-engine"),
    });
    for (const font of ["sans", "serif", "mono"] as const) {
      for (const weight of ["regular", "bold"] as const) {
        const o: TextOptions = {
          size: 1,
          font,
          weight,
          italic: false,
          leading: 1.2,
          align: "left",
        };
        assert.deepEqual(
          small.text(drawn, o).missing ?? [],
          shaper.text(drawn, o).missing ?? [],
          `${font} ${weight}`,
        );
      }
    }
  });

  void test("a line whose audio is gone plays silent on its timing", async () => {
    const s = await story("lost");
    // Speech is made after a beat commits; under load it may not be yet.
    await s.speech("b1");
    const line = s.record.beats[0]!.lines[0]!;
    await fs.rm(path.join(root, "lost", "assets", line.audio!));
    const data = carried((await exportPage(s)).html);
    const exported = data.beats[0]!.lines[0]!;
    assert.equal(exported.audio, undefined);
    assert.deepEqual(exported.alignment, line.alignment);
    assert.equal(Object.keys(data.audio).length, 2);
  });

  void test("refuses a story with nothing in it", async () => {
    const s = await Session.open(
      "empty",
      localHost({ session: "empty", shaper, tts: null, root }),
    );
    await assert.rejects(exportPage(s), /no beats yet/);
  });

  void test("the local server serves it as a download, from any session on disk", async () => {
    await story("served");
    const server = new LocalServer({ port: 0, root });
    const url = await server.start();
    try {
      const res = await fetch(`${url}/api/sessions/served/export.html`);
      assert.equal(res.status, 200);
      assert.equal(
        res.headers.get("content-disposition"),
        'attachment; filename="bras-kets.html"',
      );
      assert.match(res.headers.get("content-type") ?? "", /^text\/html/);
      const page = carried(await res.text());
      assert.equal(page.beats.length, 2);
      // A page shared says nothing of when its author worked.
      assert.deepEqual(
        page.beats.map((b) => b.committed),
        [UNDATED, UNDATED],
      );
      const none = await fetch(`${url}/api/sessions/nobody/export.html`);
      assert.equal(none.status, 404);
    } finally {
      await server.stop();
    }
  });

  void test("vizmode export html writes the page where asked, or in a new temporary folder", async () => {
    await story("cli");
    const cwd = await tempDir("vizmode-cwd-");
    const vizmode = async (...args: string[]) =>
      (
        await run(process.execPath, [cli, ...args, "-s", "cli"], {
          cwd,
          env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        })
      ).stdout;
    const printed = /^(\/\S+\.html): the story as one web page, [\d.]+ MB$/m;
    const temp = printed.exec(await vizmode("export", "html"))?.[1];
    assert.ok(temp !== undefined, "it says where it wrote");
    assert.ok(temp.endsWith("/bras-kets.html"), temp);
    assert.ok(!temp.startsWith(cwd));
    assert.equal(carried(await fs.readFile(temp, "utf8")).beats.length, 2);
    assert.deepEqual(await fs.readdir(cwd), []);
    const asked = path.join(cwd, "story.html");
    assert.equal(
      printed.exec(await vizmode("export", "html", "-o", asked))?.[1],
      asked,
    );
    await assert.rejects(
      vizmode("export", "pdf"),
      /usage: vizmode export html/,
    );
    await fs.rm(path.dirname(temp), { recursive: true });
  });
});
