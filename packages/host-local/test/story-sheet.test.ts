/**
 * Reviewing a story (#237): every beat's end in one sheet, with each
 * beat's version and lines beside it; and pictures that draw the story
 * as it stands once the changes sent before them are done, naming the
 * version of each beat they drew.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import type { Host, Sessions } from "@vizmode/core";
import { Session, registerTools, versionName } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-story-sheet-");
let counter = 0;

/** A new session in this process, on a host `change` may alter. */
async function open(change: (host: Host) => Host = (h) => h): Promise<Session> {
  const id = `sheet-${++counter}`;
  return Session.open(
    id,
    change(
      localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        tts: null,
        root,
        inProcess: true,
      }),
    ),
  );
}

/** A beat that says `say` and adds `n` labels, one step each. */
function boxes(
  say: string,
  n: number,
  scene?: string,
): Record<string, unknown> {
  return {
    ...(scene === undefined ? {} : { scene: { name: scene } }),
    script: [
      { say },
      ...Array.from({ length: n }, (_, i) => ({
        add: {
          id: `${scene ?? "x"}${i}`,
          use: "Text",
          props: { text: `box ${i}` },
          place: { at: [i * 2 - 4, 0] },
        },
      })),
    ],
  };
}

async function commit(s: Session, beat: object): Promise<string> {
  const r = await s.submit(beat);
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r.at!;
}

/** A PNG's width and height, from its header. */
function size(png: Uint8Array): [number, number] {
  const v = new DataView(png.buffer, png.byteOffset, png.byteLength);
  return [v.getUint32(16), v.getUint32(20)];
}

void suite("pictures draw the story as the changes before them left it", () => {
  // Before #237 a picture of committed beats ran beside the queue of
  // changes: a frame sent after a replacement drew the beat it replaced.
  void test("a frame and a film sent after a change, before it is done, draw it", async () => {
    const s = await open();
    await commit(s, boxes("One box.", 1));
    const sent = s.submit({ ...boxes("Three boxes.", 3), replace: "b1" });
    const still = s.frame({ beat: "b1" });
    const film = s.film({ beat: "b1", frames: 2 });
    const r = await sent;
    assert.ok(r.ok);
    assert.equal((await still).label, "b1 at its end, after all 4 steps");
    assert.equal((await still).versions, `b1 of ${r.at}`);
    assert.equal((await film).versions, `b1 of ${r.at}`);
    assert.equal((await still).changed, undefined);
  });

  // The store failing after the beat went in took it back, and a frame
  // drawn meanwhile showed a beat that was never committed.
  void test("a picture never shows a change whose store failed", async () => {
    let failing = false;
    let saving = (): void => undefined;
    const saved = new Promise<void>((r) => (saving = r));
    const s = await open((host) => {
      // The store's own save, failing slowly once told to.
      const save = host.store.save.bind(host.store);
      host.store.save = async (record) => {
        if (!failing) {
          return save(record);
        }
        saving();
        await new Promise((r) => setTimeout(r, 200));
        throw new Error("the disk is full");
      };
      return host;
    });
    const at = await commit(s, boxes("One box.", 1));
    failing = true;
    const sent = s.submit({ ...boxes("Three boxes.", 3), replace: "b1" });
    await saved;
    const still = await s.frame({ beat: "b1" });
    assert.equal((await sent).ok, false);
    assert.equal(still.label, "b1 at its end, after all 2 steps");
    assert.equal(still.versions, `b1 of ${at}`);
  });

  void test("a change sent after a picture never mixes into it, and the picture says it came", async () => {
    let drawing = (): void => undefined;
    const drawn = new Promise<void>((r) => (drawing = r));
    let release = (): void => undefined;
    const released = new Promise<void>((r) => (release = r));
    let hold = false;
    const s = await open((host) => ({
      ...host,
      rasterizer: {
        ...host.rasterizer,
        png: async (...a: Parameters<Host["rasterizer"]["png"]>) => {
          if (hold) {
            hold = false;
            drawing();
            await released;
          }
          return host.rasterizer.png(...a);
        },
      },
    }));
    const at = await commit(s, boxes("One box.", 1, "one"));
    await commit(s, boxes("Two boxes.", 2, "two"));
    hold = true;
    const still = s.frame({ beat: "b2" });
    await drawn;
    // b1 is replaced while b2's frame is being drawn.
    const r = await s.submit({
      ...boxes("Three boxes.", 3, "one"),
      replace: "b1",
    });
    assert.ok(r.ok);
    release();
    const done = await still;
    assert.match(done.versions!, new RegExp(`^b1 of ${at}, b2 of `));
    assert.match(done.changed ?? "", /from b1 on/);
  });

  void test("a commit's answer names the version a frame names", async () => {
    const s = await open();
    const server = new McpServer({ name: "vizmode", version: "0" });
    const sessions: Sessions = {
      current: s,
      open: () => Promise.resolve(null),
      start: () => Promise.resolve({ session: s }),
    };
    registerTools(server, sessions, {
      viewerUrl: (id) => `http://localhost/s/${id}`,
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(b);
    const call = async (
      name: string,
      args: Record<string, unknown>,
    ): Promise<string> => {
      const r = (await client.callTool({ name, arguments: args })) as {
        content: { type: string; text?: string }[];
        isError?: boolean;
      };
      const t = r.content.map((c) => c.text ?? "").join("\n");
      assert.notEqual(r.isError, true, t);
      return t;
    };
    const committed = await call("scene_beat", boxes("One box.", 1));
    const at = /committed b1 at (\d\d:\d\d:\d\d)\./.exec(committed)?.[1];
    assert.ok(at !== undefined, committed);
    const replaced = await call("scene_beat", {
      ...boxes("Two boxes.", 2),
      replace: "b1",
    });
    const now = /replaced b1 at (\d\d:\d\d:\d\d), which keeps its id/.exec(
      replaced,
    )?.[1];
    assert.ok(now !== undefined, replaced);
    assert.equal(now, versionName(s.record.beats[0]!));
    assert.match(
      await call("scene_frame", {}),
      new RegExp(`\\nversions drawn: b1 of ${now}\\.`),
    );
    assert.match(
      await call("scene_film", { frames: 2 }),
      new RegExp(`\\nversions drawn: b1 of ${now}\\.`),
    );
    const sheet = await call("scene_film", { story: true });
    assert.match(
      sheet,
      /^The story, its one beat, at its end, labeled with its place and id\. Each beat's version, the time it was committed, and its lines:\n/,
    );
    assert.match(
      sheet,
      new RegExp(`\\n1\\. b1 of ${now}\\n  l1: Two boxes\\.`),
    );
    const wrong = (await client.callTool({
      name: "scene_film",
      arguments: { story: true, frames: 4, cut: true },
    })) as { content: { text?: string }[]; isError?: boolean };
    assert.equal(wrong.isError, true);
    assert.match(
      wrong.content[0]!.text!,
      /^frames, cut: "story" draws each beat's end/,
    );
    await client.close();
  });
});

void suite("a story drawn at once", () => {
  void test("every beat's end in order, with its version, scene and lines", async () => {
    const s = await open();
    await commit(s, boxes("One box.", 1, "first"));
    await commit(s, {
      script: [
        { say: "Then a second." },
        { say: "And a third line." },
        { set: "first0", props: { text: "changed" } },
      ],
    });
    await commit(s, boxes("Another scene.", 2, "second"));
    const sheet = await s.storySheet();
    assert.equal(sheet.first, 1);
    assert.equal(sheet.count, 3);
    assert.equal(sheet.next, undefined);
    assert.deepEqual(
      sheet.beats.map((b) => [b.id, b.version, b.opens, b.lines]),
      s.record.beats.map((b, i) => [
        b.id,
        versionName(b),
        ["first", undefined, "second"][i],
        b.lines.map((l) => ({ id: l.id, text: l.text })),
      ]),
    );
    assert.deepEqual(sheet.beats[1]!.lines, [
      { id: "l1", text: "Then a second." },
      { id: "l2", text: "And a third line." },
    ]);
    // Three tiles of 529 in a row, with two gutters of 6, in 1600.
    assert.equal(size(sheet.png)[0], 3 * 529 + 2 * 6);
    // Each tile is the beat's end frame, as scene_frame draws it.
    const one = await s.storySheet({ from: "b2", to: "b2", width: 640 });
    const frame = await s.frame({ beat: "b2", width: 640 });
    assert.equal(one.first, 2);
    assert.equal(size(one.png)[0], size(frame.png)[0]);
  });

  void test("a long story is drawn a sheet at a time, each saying where the next begins", async () => {
    const s = await open();
    for (let i = 0; i < 5; i++) {
      await commit(s, boxes(`Beat ${i + 1}.`, 1, `s${i}`));
    }
    const page = await s.storySheet({ per: 2 });
    assert.deepEqual(
      page.beats.map((b) => b.id),
      ["b1", "b2"],
    );
    assert.equal(page.next, "b3");
    const next = await s.storySheet({ per: 2, from: page.next });
    assert.deepEqual(
      next.beats.map((b) => b.id),
      ["b3", "b4"],
    );
    assert.equal(next.first, 3);
    assert.equal(next.next, "b5");
    // "to" ends it there, with nothing next.
    const upTo = await s.storySheet({ from: "b2", to: "b3" });
    assert.deepEqual(
      upTo.beats.map((b) => b.id),
      ["b2", "b3"],
    );
    assert.equal(upTo.next, undefined);
    await assert.rejects(
      s.storySheet({ from: "b4", to: "b2" }),
      /"from" must come before "to" in the story: b4 is beat 4 and b2 is beat 2$/,
    );
    await assert.rejects(s.storySheet({ from: "b9" }), /there is no beat "b9"/);
    await assert.rejects(
      s.storySheet({ draft: "b2" }),
      /beat: with "story", "beat" takes only a draft's id, such as "d3f9a2b", to draw the story as it would stand if that draft committed; "from" and "to" choose the beats \("from": "b2"\)$/,
    );
  });

  void test("a draft's story: the beat it writes, and the rest as committed", async () => {
    const s = await open();
    await commit(s, boxes("One box.", 1, "first"));
    await commit(s, boxes("Two boxes.", 2, "second"));
    const d = await s.draft({
      ...boxes("Three boxes now.", 3, "second"),
      replace: "b2",
      draft: true,
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    const id = d.draft!.id;
    const sheet = await s.storySheet({ draft: id });
    assert.equal(sheet.draft, id);
    assert.deepEqual(
      sheet.beats.map((b) => [b.id, b.version, b.lines[0]!.text]),
      [
        ["b1", versionName(s.record.beats[0]!), "One box."],
        ["b2", `as draft ${id} writes it`, "Three boxes now."],
      ],
    );
    const still = await s.frame({ beat: id });
    assert.equal(
      still.versions,
      `b1 of ${versionName(s.record.beats[0]!)}, b2 as draft ${id} writes it`,
    );
  });

  void test("an empty story has nothing to draw", async () => {
    const s = await open();
    await assert.rejects(
      s.storySheet(),
      /nothing has been committed yet, so there is no story to draw$/,
    );
  });
});
