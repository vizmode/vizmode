/**
 * Forking on this computer (#102) and new stories (#107), through
 * `vizmode serve` as Claude drives it: a story shared on a site, here
 * one served by this test over HTTP as vizmode.ai serves a story's
 * public form, is copied into a new session with its narration carried
 * and never voiced again; one that brings its own components is copied
 * only once the user trusts its author; and every link that is not a
 * story's, or a story no longer shared, is refused with nothing left
 * behind.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { PublicStory, SessionRecord, TTSProvider } from "@vizmode/core";
import { Session, base64, publicStory, transferKeys } from "@vizmode/core";
import { siteOrigin } from "../src/fork.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

const SHARE = "AbCdEfGhIjKlMnOpQrStUv";
const PLAIN = "PlainPlainPlainPlainPl";
const GALLERY = "galleryid123";
const BROKEN = "BrokenBrokenBrokenBrok";

const GEAR = `
import { component, z, circle, group } from "vizmode";
export default component({
  props: z.object({ teeth: z.number().default(8) }),
  render: (p) => group([circle(0.5, { key: "hub" }), circle(0.2, { key: "axle", at: [0, 0] })]),
});`;

/** A voice that says each line as silence, keyed as no real one is. */
const QUIET: TTSProvider = {
  voiceKey: "test:quiet",
  speak: (text) =>
    Promise.resolve({
      audio: new Uint8Array([1, 2, 3, text.length % 256]),
      type: "audio/mpeg",
      alignment: {
        chars: Array.from(text),
        starts: Array.from(text, (_, i) => i / 10),
        ends: Array.from(text, (_, i) => (i + 1) / 10),
      },
    }),
};

/** A story made and voiced here, as its author made it, in its public form. */
async function authored(
  root: string,
  name: string,
  steps: readonly Record<string, unknown>[],
): Promise<PublicStory> {
  const host = localHost({
    session: name,
    shaper: await loadShaper(),
    root,
    tts: QUIET,
  });
  const session = await Session.open(name, host);
  for (const step of steps) {
    const r = await session.submit(step);
    assert.ok(r.ok, JSON.stringify(r));
  }
  await Promise.all(session.record.beats.map((b) => session.speech(b.id)));
  const form = publicStory(session.record);
  const assets: Record<string, { type: string; data: string }> = {};
  for (const key of transferKeys(form)) {
    const a = await host.store.getAsset(key);
    if (a !== null) {
      assets[key] = { type: a.type, data: base64(a.bytes) };
    }
  }
  return { ...form, assets };
}

type Content = { type: string; text?: string };

void suite("forking a shared story on this computer", () => {
  let home: string;
  let site: http.Server;
  let origin: string;
  let client: Client;
  let asked: string[];
  let withGear: PublicStory;
  let plain: PublicStory;

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: Content[];
      isError?: boolean;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
    };
  };
  const sessionOf = (text: string) => /^session: ([\w-]+)$/m.exec(text)?.[1];
  const sessions = async () =>
    (await fs.readdir(path.join(home, "sessions")).catch(() => [])).sort(
      (a, b) => a.localeCompare(b),
    );
  const recordOf = async (id: string) =>
    JSON.parse(
      await fs.readFile(
        path.join(home, "sessions", id, "session.json"),
        "utf8",
      ),
    ) as SessionRecord;

  before(async () => {
    home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-fork-"));
    const authors = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-author-"));
    withGear = await authored(authors, "gears", [
      {
        story: {
          title: "Two gears",
          description: "How one gear turns another.",
          category: "how-things-work",
          pronounce: { torque: "tork" },
          sources: { ref: { title: "A gear book", by: "A. Wright" } },
        },
        library: { Gear: GEAR },
        script: [
          { say: "A gear sits alone, waiting for torque." },
          { add: { id: "g", use: "Gear", props: {} } },
        ],
      },
      {
        script: [
          { say: "A dot marks where its teeth will meet another's." },
          { add: { id: "d", use: "Dot", props: { at: [2, 0] } } },
        ],
      },
    ]);
    plain = await authored(authors, "plain", [
      {
        story: { title: "One dot", description: "A dot.", category: "math" },
        script: [
          { say: "A single dot." },
          { add: { id: "a", use: "Dot", props: {} } },
        ],
      },
    ]);
    await fs.rm(authors, { recursive: true, force: true });
    asked = [];
    site = http.createServer((req, res) => {
      asked.push(req.url ?? "");
      const send = (status: number, body: unknown) => {
        res.writeHead(status, { "content-type": "application/json" });
        res.end(typeof body === "string" ? body : JSON.stringify(body));
      };
      const forms: Record<string, unknown> = {
        [`/shared/${SHARE}/fork.json`]: withGear,
        [`/shared/${PLAIN}/fork.json`]: plain,
        [`/gallery/${GALLERY}/fork.json`]: plain,
        [`/shared/${BROKEN}/fork.json`]: {
          ...plain,
          assets: { "../../escape": { type: "x", data: "AAAA" } },
        },
      };
      const form = forms[req.url ?? ""];
      if (form === undefined) {
        send(404, "There is no such story here.");
      } else {
        send(200, form);
      }
    });
    await new Promise<void>((r) => site.listen(0, "127.0.0.1", r));
    origin = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: {
        ...process.env,
        VIZMODE_HOME: home,
        VIZMODE_TTS: "off",
        VIZMODE_SITE: origin,
      },
      stderr: "pipe",
    });
    client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
  });

  after(async () => {
    await client?.close();
    site?.close();
    await fs.rm(home, { recursive: true, force: true });
  });

  void test("a new story keeps the one before it, which scene_open reopens", async () => {
    const first = await call("scene_beat", {
      story: { title: "First", description: "The first.", category: "math" },
      script: [{ say: "The first story." }, { add: { id: "a", use: "Dot" } }],
    });
    assert.equal(first.isError, false, first.text);
    const firstId = sessionOf(first.text)!;
    const fresh = await call("scene_new");
    assert.equal(fresh.isError, false, fresh.text);
    assert.match(fresh.text, /^ok: a new story, empty/);
    assert.match(fresh.text, /scene_open reopens it by its session name/);
    const freshId = sessionOf(fresh.text)!;
    assert.notEqual(freshId, firstId);
    assert.match(fresh.text, /story: untitled/);
    const second = await call("scene_beat", {
      script: [{ say: "Another subject." }, { add: { id: "b", use: "Dot" } }],
    });
    assert.equal(sessionOf(second.text), freshId);
    // The first is as it was, on disk and when reopened.
    assert.equal((await recordOf(firstId)).beats.length, 1);
    const back = await call("scene_open", { session: firstId });
    assert.match(back.text, /^reopened: 1 turns/);
    assert.match(back.text, /story: "First"/);
  });

  void test("a story with its own components is copied only once the user trusts its author", async () => {
    const had = await sessions();
    const link = `${origin}/shared/${SHARE}`;
    const asking = await call("scene_new", { from: link });
    assert.equal(asking.isError, true);
    assert.match(
      asking.text,
      /^trust: "Two gears" has a component of its own \(Gear\): code its author's Claude wrote, which would run on this computer outside any sandbox\. Ask the user/,
    );
    assert.deepEqual(await sessions(), had, "nothing was copied");

    const copied = await call("scene_new", { from: link, trust: true });
    assert.equal(copied.isError, false, copied.text);
    assert.match(
      copied.text,
      /^ok: a new story, copied from "Two gears": 2 beats with their components and narration, now the user's own; the original does not change\./,
    );
    assert.match(copied.text, /^forked from: "Two gears"/m);
    assert.match(copied.text, /^category: how-things-work$/m);
    assert.match(copied.text, /pronounced: torque as "tork"/);
    assert.match(copied.text, /sources \(cite by id\): ref = /);
    const id = sessionOf(copied.text)!;
    assert.ok(!had.includes(id));

    // Narration carried, every line with its audio and timing, and the
    // audio on disk: with no voice here, nothing could have made it.
    const record = await recordOf(id);
    assert.equal(record.beats.length, 2);
    assert.deepEqual(record.forkedFrom, { title: "Two gears", share: SHARE });
    for (const line of record.beats.flatMap((b) => b.lines)) {
      assert.ok(line.audio !== undefined && line.alignment !== undefined);
      await fs.access(path.join(home, "sessions", id, "assets", line.audio));
    }
    assert.equal(record.libraries.at(-1)!.sources["Gear"], GEAR);

    // The copy is the user's to change: its component's source reads
    // back, a beat is replaced, and another follows.
    const source = await call("scene_library", { name: "Gear" });
    assert.equal(source.text, GEAR);
    const drawn = await call("scene_frame", { beat: "b1" });
    assert.equal(drawn.isError, false, drawn.text);
    const replaced = await call("scene_beat", {
      replace: "b2",
      script: [
        { say: "A dot marks the meeting point." },
        { add: { id: "d", use: "Dot", props: { at: [2, 0], color: "red" } } },
      ],
    });
    assert.equal(replaced.isError, false, replaced.text);
    const added = await call("scene_beat", {
      script: [{ say: "And one more." }, { add: { id: "e", use: "Dot" } }],
    });
    assert.equal(added.isError, false, added.text);
    assert.match(added.text, /committed b3/);
    // Started over, nothing of the original is left to credit.
    await call("scene_reset");
    assert.equal((await recordOf(id)).forkedFrom, undefined);
    assert.doesNotMatch((await call("scene_get")).text, /forked from/);
  });

  void test("a story of standard components alone copies without asking", async () => {
    const plainCopy = await call("scene_new", {
      from: `${origin}/shared/${PLAIN}`,
    });
    assert.equal(plainCopy.isError, false, plainCopy.text);
    assert.match(plainCopy.text, /copied from "One dot": 1 beat /);
    const fromGallery = await call("scene_new", {
      from: `${origin}/gallery/${GALLERY}`,
    });
    assert.equal(fromGallery.isError, false, fromGallery.text);
    const id = sessionOf(fromGallery.text)!;
    assert.deepEqual((await recordOf(id)).forkedFrom, {
      title: "One dot",
      gallery: GALLERY,
    });
    // A bare id is tried as a share, then as a gallery story.
    const bare = await call("scene_new", { from: GALLERY });
    assert.equal(bare.isError, false, bare.text);
    assert.ok(asked.includes(`/shared/${GALLERY}/fork.json`));
  });

  void test("links that are not a story's, and stories no longer shared, are refused, leaving nothing", async () => {
    const had = await sessions();
    const before = asked.length;
    for (const [from, why] of [
      [
        `https://evil.example/shared/${SHARE}`,
        /^from: ".*" is not on http:\/\/127\.0\.0\.1:\d+, where VizMode's stories are/,
      ],
      [`${origin}/s/${had[0]}`, /^from: ".*" is not a link to a VizMode story/],
      ["not a link at all", /^from: .* is not a link to a VizMode story/],
      [
        `${origin}/shared/NoSuchShareNoSuchShare`,
        /^from: no story is shared at that link: it may have been unshared/,
      ],
      [
        `${origin}/gallery/nosuchgalle`,
        /^from: no story is in the gallery at that link/,
      ],
      [
        `${origin}/shared/${BROKEN}`,
        /^the shared story is not one VizMode can copy: asset \.\.\/\.\.\/escape/,
      ],
    ] as const) {
      const r = await call("scene_new", { from, trust: true });
      assert.equal(r.isError, true, from);
      assert.match(r.text, why, from);
    }
    // The other site was never asked anything.
    assert.ok(asked.slice(before).every((u) => u.endsWith("/fork.json")));
    assert.deepEqual(await sessions(), had, "nothing was made");
    // The conversation is still on the story it was on.
    const still = await call("scene_get");
    assert.match(still.text, /^session: /);
    await fs.access(path.join(home, "..", "escape")).then(
      () => assert.fail("an asset escaped its folder"),
      () => undefined,
    );
  });

  void test("the site is vizmode.ai unless VIZMODE_SITE names one, https or on this computer", () => {
    assert.equal(siteOrigin({}), "https://vizmode.ai");
    assert.equal(
      siteOrigin({ VIZMODE_SITE: "http://localhost:4321/x" }),
      "http://localhost:4321",
    );
    assert.equal(
      siteOrigin({ VIZMODE_SITE: "https://staging.example" }),
      "https://staging.example",
    );
    assert.throws(
      () => siteOrigin({ VIZMODE_SITE: "http://example.com" }),
      /give an https address/,
    );
  });
});
