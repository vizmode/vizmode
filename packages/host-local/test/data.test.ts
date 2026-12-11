/**
 * A story's data (#200): JSON a beat sends beside "library", stored by
 * its content with the story, which components import as
 * `import coasts from "data:coasts"`.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import type { DraftResult, SubmitResult } from "@vizmode/core";
import {
  MAX_DATA_BYTES,
  Session,
  dataKey,
  publicStory,
  storyBundle,
  storyContent,
  storyVideo,
  transferKeys,
} from "@vizmode/core";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { fileURLToPath } from "node:url";
import { linkLibrary } from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { VmLoader } from "../src/loader.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-data-");
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/** A coastline as a component draws it from the story's data. */
const COAST = (fill = "teal", name = "coasts") => `
import coasts from "data:${name}";
import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({}),
  render: () => coasts.map((c, i) => polygon(c, { key: "c" + i, fill: "${fill}" })),
});`;

const ISLANDS = [
  [
    [-3, -1],
    [-1, -1.5],
    [-0.5, 1],
    [-2.5, 1.5],
  ],
  [
    [1, -1],
    [3, -0.5],
    [2, 1.5],
  ],
];

/** The same islands, grown: a wider box where they are drawn. */
const GROWN = ISLANDS.map((c) => c.map(([x, y]) => [x! * 2, y! * 2]));

const coastBeat = (extra: Record<string, unknown> = {}) => ({
  script: [
    { say: "Two islands." },
    { add: { id: "map", use: "Coast", props: {} } },
  ],
  library: { Coast: COAST() },
  ...extra,
});

const say = (text: string, extra: Record<string, unknown> = {}) => ({
  script: [{ say: text }],
  ...extra,
});

let n = 0;
async function open(
  options: { files?: boolean; id?: string } = {},
): Promise<Session> {
  const id = options.id ?? `data-${++n}`;
  const local = localHost({
    session: id,
    shaper,
    channel: new NullChannel(),
    tts: null,
    root,
  });
  if (options.files === false) {
    // As the hosted service is: no file of the person's is read.
    const { dataFiles: _, ...hosted } = local;
    return Session.open(id, hosted);
  }
  return Session.open(id, local);
}

function ok(r: SubmitResult | DraftResult): void {
  assert.equal(r.ok, true, r.ok ? "" : r.errors.join("\n"));
}

function refused(r: SubmitResult | DraftResult): string {
  assert.equal(r.ok, false, "it was refused");
  return r.ok ? "" : r.errors.join("\n");
}

async function keyOf(value: unknown): Promise<string> {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(value)),
  );
  return dataKey(
    [...new Uint8Array(bytes)]
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(""),
  );
}

/** The key each committed beat's version holds its coasts under. */
const keys = (s: Session) =>
  s.record.beats.map(
    (b) => s.record.libraries[b.library - 1]?.sources["data:coasts"],
  );

/** Where the readout says a node is drawn: "-3,-1.5..3,1.5". */
const box = (readout: string, id = "map") =>
  new RegExp(`^  ${id} .* box (\\S+)`, "m").exec(readout)?.[1];

/** The data assets a session's folder holds. */
async function dataFiles(s: Session): Promise<string[]> {
  const dir = path.join(root, s.record.id, "assets");
  return (await fs.readdir(dir)).filter(
    (f) => f.startsWith("data-") && f.endsWith(".json"),
  );
}

void suite("a story's data", () => {
  void test("is stored by its content, once, and a component imports it", async () => {
    const s = await open();
    ok(await s.submit(coastBeat({ data: { coasts: ISLANDS } })));
    const key = await keyOf(ISLANDS);
    assert.deepEqual(keys(s), [key]);
    const v = s.record.libraries[s.libraryVersion - 1]!;
    assert.equal(v.compiled["data:coasts"], key);
    const asset = await s.host.store.getAsset(key);
    assert.equal(
      new TextDecoder().decode(asset!.bytes),
      JSON.stringify(ISLANDS),
    );
    assert.equal(asset!.type, "application/json");
    // The record names the key, never the JSON.
    assert.ok(!JSON.stringify(s.record).includes("[[-3,-1]"));
    const readout = await s.snapshot();
    assert.match(
      readout,
      /^data \(import "data:<name>"\): coasts 67 B #[0-9a-f]{6}$/m,
    );
    assert.equal(box(readout), "-3,-1.5..3,1.5");
    assert.ok(!/^library v\d+: [^\n]*data:/m.test(readout), readout);
    // The same JSON under another name, and again under its own, is
    // stored once.
    ok(
      await s.submit(
        say("Again.", { data: { coasts: ISLANDS, isles: ISLANDS } }),
      ),
    );
    assert.deepEqual(await dataFiles(s), [key]);
    // Opened again, the story reads its data from its store.
    const again = await open({ id: s.record.id });
    const read = await again.snapshot();
    assert.match(read, /coasts 67 B #[0-9a-f]{6} · isles 67 B/);
    assert.equal(box(read), "-3,-1.5..3,1.5");
  });

  void test("sent again replaces it from that beat on, and the beats before keep theirs", async () => {
    const s = await open();
    ok(await s.submit(coastBeat({ data: { coasts: ISLANDS } })));
    const r = await s.submit(say("Grown.", { data: { coasts: GROWN } }));
    ok(r);
    const [was, now] = [await keyOf(ISLANDS), await keyOf(GROWN)];
    assert.deepEqual(keys(s), [was, now]);
    assert.ok(r.ok);
    assert.match(
      (r.notes ?? []).join("\n"),
      /Coast, through its import of data:coasts, changes in b2, and b1 would look different with the new one, so it keeps the Coast it was committed with/,
    );
    assert.match(r.snapshot, /^data[^\n]*: coasts 55 B #[0-9a-f]{6}$/m);
    assert.equal(box(r.snapshot), "-6,-3..6,3");
    // Each beat draws with its own: the first as committed.
    const first = await s.frame({ beat: "b1" });
    const second = await s.frame({ beat: "b2" });
    assert.notDeepEqual(first.png, second.png);
    // Views and pages get each version with its own JSON.
    const served = s.servedLibraries();
    const json = (v: number) => served[v - 1]!.compiled["data:coasts"]!;
    const [b1, b2] = s.record.beats.map((b) => b.library);
    assert.ok(json(b1!).includes(JSON.stringify(JSON.stringify(ISLANDS))));
    assert.ok(json(b2!).includes(JSON.stringify(JSON.stringify(GROWN))));
    // The readout says b1 is older, and a bare replace of b1 brings it on.
    assert.match(
      await s.snapshot(),
      /versions: data:coasts is older in b1 than the current one \(b2\)/,
    );
    ok(await s.submit({ replace: "b1" }));
    assert.deepEqual(keys(s), [now, now]);
  });

  void test("a replacement keeps its beat's data, and one sent with it holds from there", async () => {
    const s = await open();
    ok(await s.submit(coastBeat({ data: { coasts: ISLANDS } })));
    ok(await s.submit(say("Then a pause.")));
    const was = await keyOf(ISLANDS);
    // A fix to the script alone keeps what it drew with.
    ok(
      await s.submit({
        replace: "b1",
        edits: [{ old: "Two islands.", new: "Two small islands." }],
      }),
    );
    assert.deepEqual(keys(s), [was, was]);
    // Data beside "replace" alone changes it from that beat on.
    ok(await s.submit({ replace: "b1", data: { coasts: GROWN } }));
    const now = await keyOf(GROWN);
    assert.deepEqual(keys(s), [now, now]);
    assert.equal(box(await s.snapshot()), "-6,-3..6,3");
  });

  void test("null removes it, and an import of data the story doesn't hold is an error at the beat", async () => {
    const s = await open();
    ok(await s.submit(coastBeat({ data: { coasts: ISLANDS } })));
    // Taken away while Coast still imports it.
    assert.match(
      refused(await s.submit(say("Gone?", { data: { coasts: null } }))),
      /library Coast: imports "data:coasts", but the story holds no data "coasts" \(the story holds no data\); send it in the beat's "data": \{"coasts": …\}, or import one it holds/,
    );
    // A name it never held.
    assert.match(
      refused(await s.submit(say("Gone?", { data: { rivers: null } }))),
      /data\.rivers: null removes data the story holds, and it holds no "rivers" \(its data: coasts\)/,
    );
    // An import of a name it does not hold names the component, the
    // import and the data it holds.
    assert.match(
      refused(
        await s.submit({
          ...say("Rivers."),
          library: { Rivers: COAST("navy", "rivers") },
        }),
      ),
      /library Rivers: imports "data:rivers", but the story holds no data "rivers" \(the story's data: coasts\)/,
    );
    // Once nothing imports it, it goes from that beat on.
    ok(await s.submit({ script: [{ say: "Gone." }, { remove: "map" }] }));
    ok(
      await s.submit(
        say("Empty.", { library: { Coast: null }, data: { coasts: null } }),
      ),
    );
    const held = await keyOf(ISLANDS);
    assert.deepEqual(keys(s), [held, held, undefined]);
    assert.ok(!/^data /m.test(await s.snapshot()));
  });

  void test('goes in "data", never in "library", under a name an import can give', async () => {
    const s = await open();
    assert.match(
      refused(
        await s.submit({
          ...coastBeat(),
          library: { Coast: COAST(), "data:coasts": "[1]" },
        }),
      ),
      /library\.data:coasts: the story's data goes in "data" beside "library", \{"data": \{"coasts": …\}\}/,
    );
    assert.match(
      refused(await s.submit(coastBeat({ data: { "sea level": [1] } }))),
      /data\.sea level: "sea level" cannot name data: use a word or two joined by dashes/,
    );
    assert.match(
      refused(await s.submit(coastBeat({ data: [1, 2] }))),
      /^data: an object from each name to its JSON/,
    );
    // The picture store's limit, said.
    const big = "x".repeat(MAX_DATA_BYTES);
    assert.match(
      refused(await s.submit(coastBeat({ data: { coasts: big } }))),
      /data\.coasts: it is 8\.0 MB as JSON, more than the 8\.0 MB data may be \(as a picture may be\)/,
    );
    assert.equal(s.record.beats.length, 0);
  });

  void test("a draft holds its data until it commits", async () => {
    const s = await open();
    const d = await s.draft({
      draft: true,
      ...coastBeat({ data: { coasts: ISLANDS } }),
    });
    ok(d);
    assert.ok(d.ok && d.draft !== undefined);
    const id = d.draft.id;
    // Nothing of the story has it yet.
    assert.ok(!/^data /m.test(await s.snapshot()));
    // Data beside the draft's id joins its own, as "library" does.
    ok(await s.draft({ draft: id, data: { coasts: GROWN } }));
    const library = s.drafts().find((x) => x.id === id)!.beat.library as Record<
      string,
      unknown
    >;
    assert.equal(library["data:coasts"], await keyOf(GROWN));
    assert.equal(typeof library.Coast, "string");
    // Its commit commits what it holds.
    ok(await s.submit({ commit: id }));
    assert.deepEqual(keys(s), [await keyOf(GROWN)]);
    // Opened again, a draft's data is read from the store too.
    const d2 = await s.draft({
      draft: true,
      ...say("Smaller.", { data: { coasts: ISLANDS } }),
    });
    ok(d2);
    assert.ok(d2.ok && d2.draft !== undefined);
    const again = await open({ id: s.record.id });
    ok(await again.submit({ commit: d2.draft.id }));
    assert.equal(box(await again.snapshot()), "-3,-1.5..3,1.5");
  });

  void test("is read from a file on this computer, its bytes never passing through the model", async () => {
    const s = await open();
    const dir = await tempDir("vizmode-data-files-");
    const file = path.join(dir, "coasts.json");
    // Spaced as a person writes it, and stored as its JSON.
    await fs.writeFile(file, JSON.stringify(ISLANDS, null, 2));
    ok(await s.submit(coastBeat({ data: { coasts: { file } } })));
    assert.deepEqual(keys(s), [await keyOf(ISLANDS)]);
    // Nor kept as a reference: the record never names the path.
    assert.ok(!JSON.stringify(s.record).includes(dir));
    const bad = path.join(dir, "bad.json");
    await fs.writeFile(bad, '[[1, 2], "secret-word" oops]');
    const notJson = refused(
      await s.submit(say("Bad.", { data: { coasts: { file: bad } } })),
    );
    assert.match(
      notJson,
      /^data\.coasts: .*bad\.json is not JSON: it breaks at (line 1, column \d+|character \d+); data is read as one JSON value$/,
    );
    assert.ok(!notJson.includes("secret-word"), notJson);
    assert.match(
      refused(
        await s.submit(
          say("Missing.", {
            data: { coasts: { file: path.join(dir, "no.json") } },
          }),
        ),
      ),
      /data\.coasts: .*no\.json could not be used: there is no file there/,
    );
    assert.match(
      refused(
        await s.submit(
          say("Relative.", { data: { coasts: { file: "coasts.json" } } }),
        ),
      ),
      /data\.coasts: coasts\.json could not be used: it is not a whole path; give the file's absolute path/,
    );
    assert.match(
      refused(
        await s.submit(say("Folder.", { data: { coasts: { file: dir } } })),
      ),
      /could not be used: it is a folder, not a file of JSON/,
    );
  });

  void test("where the server can't read the person's files, a path is refused, asking for the JSON", async () => {
    const s = await open({ files: false });
    assert.equal(
      refused(
        await s.submit(
          coastBeat({ data: { coasts: { file: "/tmp/coasts.json" } } }),
        ),
      ),
      'data.coasts: this server can\'t read your computer, so it can\'t read /tmp/coasts.json; send the JSON itself, {"data": {"coasts": <the JSON>}}',
    );
  });

  void test("leaves with the story: views, pages, forks and a carried component", async () => {
    const s = await open();
    ok(await s.submit(coastBeat({ data: { coasts: ISLANDS } })));
    const key = await keyOf(ISLANDS);
    // The exported page carries the JSON, and its components run on it.
    const bundle = await storyBundle(s);
    const code = bundle.libraries[0]!.compiled["data:coasts"]!;
    assert.ok(code.startsWith("module.exports"), code);
    assert.ok(!JSON.stringify(bundle.libraries).includes(key));
    const lib = new VmLoader().load(
      new Map(Object.entries(bundle.libraries[0]!.compiled)),
    );
    assert.ok(lib.has("Coast"));
    // So does the content a site's player plays.
    const content = storyContent(s.record, undefined, s.dataJson);
    assert.equal(content.libraries[0]!.compiled["data:coasts"], code);
    // A viewer's own linker takes it as the server served it.
    const served = s.servedLibraries()[0]!;
    const linked = linkLibrary(
      new Map(Object.entries(served.compiled)),
      (_n, c, require) => {
        const module = { exports: {} as Record<string, unknown> };
        // oxlint-disable-next-line typescript/no-implied-eval -- running compiled components, as a viewer does
        const body = new Function("module", "exports", "require", c) as (
          ...args: unknown[]
        ) => void;
        body(module, module.exports, require);
        return module.exports;
      },
    );
    assert.ok(linked.has("Coast"));
    // So does its video, drawn frame by frame where the engine runs.
    const video = await storyVideo(s, { width: 320, fps: 4, captions: "off" });
    const last = await video.frame(video.plan.frames - 1);
    assert.ok((last.match(/<path/g) ?? []).length >= 2, "both islands drawn");
    // A fork takes its data by key, with its assets.
    assert.ok(transferKeys(publicStory(s.record)).includes(key));
    // A component carried into another story brings its data with it.
    const other = await open();
    await other.carry({ Coast: COAST(), "data:coasts": key }, s.host.store);
    ok(
      await other.submit({
        script: [
          { say: "Carried." },
          { add: { id: "map", use: "Coast", props: {} } },
        ],
      }),
    );
    assert.deepEqual(keys(other), [key]);
    assert.deepEqual(await dataFiles(other), [key]);
  });

  void test("over MCP: scene_beat takes it, scene_library and scene_get name it, and a call too large says how data goes in", async () => {
    const home = await tempDir("vizmode-data-mcp-");
    const client = new Client({ name: "test", version: "0" });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "-s", "islands", "--port", "0"],
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "pipe",
      }),
    );
    const call = async (name: string, args: Record<string, unknown>) => {
      const r = await client.callTool({ name, arguments: args });
      const text = (r.content as { type: string; text?: string }[])
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "")
        .join("\n");
      return { text, isError: r.isError === true };
    };
    try {
      const committed = await call(
        "scene_beat",
        coastBeat({ data: { coasts: ISLANDS } }),
      );
      assert.equal(committed.isError, false, committed.text);
      const mark = `#${(await keyOf(ISLANDS)).slice(5, 11)}`;
      assert.match(
        committed.text,
        new RegExp(
          `^data \\(import "data:<name>"\\): coasts 67 B ${mark}$`,
          "m",
        ),
      );
      // scene_library names what a component imports, never the JSON.
      const listed = await call("scene_library", {});
      assert.match(
        listed.text,
        new RegExp(
          `^own {2}Coast: .* · imports data: coasts 67 B ${mark}$`,
          "m",
        ),
      );
      assert.match(
        listed.text,
        /^data {2}coasts {2}\(import from "data:coasts"\)$/m,
      );
      const one = await call("scene_library", { name: "Coast" });
      assert.ok(
        one.text.startsWith(`Coast imports data: coasts 67 B ${mark}\n`),
        one.text,
      );
      assert.ok(!one.text.includes("[[-3,-1]"), one.text);
      // A committed beat's JSON says its data is apart, as its components are.
      const b1 = await call("scene_get", { beat: "b1" });
      assert.match(
        b1.text,
        /Its components \(Coast\) are not part of it: .* Nor is its data \(coasts\): "data" beside "replace" sends it again\./,
      );
      assert.ok(!b1.text.includes("data-"), b1.text);
      // A call past what one may carry, most of it data, says where it goes.
      const many = Array.from({ length: 30_000 }, (_, i) => [i, i]);
      const big = await call("scene_beat", {
        script: [{ say: "Too much." }],
        data: { coasts: many },
      });
      assert.equal(big.isError, true);
      assert.match(
        big.text,
        /Its "data" is \d+ KB: where the server runs on your computer, give it as \{"file": "\/abs\/name\.json"\}, read from disk, up to 8 MB/,
      );
    } finally {
      await client.close();
    }
  });
});
