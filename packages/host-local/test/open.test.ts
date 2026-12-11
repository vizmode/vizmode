/**
 * scene_open on this computer, from another conversation than the one
 * that made the story: each `vizmode serve` process is a conversation of
 * its own, as each Claude Code conversation starts one, over the same
 * sessions folder. A story opens by its session name, by a viewer link
 * to any run of the server, or by words from its title; words that name
 * several open none and list them, and words that name none list the
 * latest.
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { tempDir } from "./temp.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

type Content = { type: string; text?: string };

/** A conversation: a server process of its own, over `home`. */
async function conversation(home: string) {
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (
      v !== undefined &&
      k !== "ELEVENLABS_API_KEY" &&
      k !== "ANTHROPIC_API_KEY"
    ) {
      env[k] = v;
    }
  }
  const client = new Client({ name: "claude-code", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: {
        ...env,
        VIZMODE_HOME: home,
        VIZMODE_TTS: "off",
        VIZMODE_SITE: "https://vizmode.ai",
      },
      stderr: "pipe",
    }),
  );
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
  return { client, call };
}

const sessionOf = (text: string) => /^session: ([\w-]+)$/m.exec(text)?.[1];

/** A first beat that names its story. */
const named = (title: string) => ({
  story: { title },
  script: [{ say: `${title}.` }, { add: { id: "a", use: "Dot", props: {} } }],
});

void suite("scene_open on this computer, from another conversation", () => {
  let home: string;
  let maker: Awaited<ReturnType<typeof conversation>>;
  let other: Awaited<ReturnType<typeof conversation>>;
  const ids: Record<string, string> = {};

  before(async () => {
    home = await tempDir("vizmode-open-");
    maker = await conversation(home);
    for (const title of [
      "How a clock keeps time",
      "Gears in a clock",
      "Café économie",
    ]) {
      const r = await maker.call("scene_beat", named(title));
      assert.equal(r.isError, false, r.text);
      ids[title] = sessionOf(r.text)!;
      await maker.call("scene_new");
    }
    other = await conversation(home);
  });

  after(async () => {
    await maker?.client.close();
    await other?.client.close();
  });

  const onNow = async () => sessionOf((await other.call("scene_get")).text);

  void test("by its session name", async () => {
    const id = ids["How a clock keeps time"]!;
    const r = await other.call("scene_open", { session: id });
    assert.equal(r.isError, false, r.text);
    assert.match(r.text, /^reopened: 1 turns of "How a clock keeps time"/);
    assert.equal(await onNow(), id);
  });

  void test("by a viewer link to any run of the server, with its query and fragment", async () => {
    const id = ids["Gears in a clock"]!;
    for (const link of [
      `http://127.0.0.1:61234/s/${id}`,
      `http://localhost:4000/s/${id}?beat=b1#x`,
    ]) {
      const r = await other.call("scene_open", { session: link });
      assert.equal(r.isError, false, `${link}: ${r.text}`);
      assert.equal(await onNow(), id);
    }
  });

  void test("by words from its title, in any case, without its accents", async () => {
    const r = await other.call("scene_open", { session: "cafe ECONOMIE" });
    assert.equal(r.isError, false, r.text);
    assert.equal(await onNow(), ids["Café économie"]);
  });

  void test("words that fit several open none and list them, the latest first", async () => {
    const was = await onNow();
    const r = await other.call("scene_open", { session: "clock" });
    assert.equal(r.isError, true);
    assert.match(
      r.text,
      /^session: 2 of the user's stories match, so none was opened/,
    );
    const gears = r.text.indexOf(`session ${ids["Gears in a clock"]}`);
    const time = r.text.indexOf(`session ${ids["How a clock keeps time"]}`);
    assert.ok(gears > 0 && time > gears, r.text);
    assert.match(
      r.text,
      /- "Gears in a clock" · changed (just now|\d+ minutes? ago) · session /,
    );
    assert.equal(await onNow(), was, "nothing opened");
  });

  void test("words that fit none say so the same way whatever was asked, and list the latest", async () => {
    const was = await onNow();
    const none = await other.call("scene_open", { session: "volcano" });
    assert.equal(none.isError, true);
    assert.match(
      none.text,
      /^session: none of the user's stories matches that\. Their latest:/,
    );
    assert.match(none.text, /scene_series/);
    for (const title of Object.keys(ids)) {
      assert.ok(none.text.includes(`session ${ids[title]}`), title);
    }
    assert.doesNotMatch(none.text, /volcano/);
    // A name or viewer link of no story is answered alike.
    for (const asked of [
      "20991231-000000-deadbeef",
      "http://127.0.0.1:9/s/20991231-000000-deadbeef",
    ]) {
      const r = await other.call("scene_open", { session: asked });
      assert.equal(r.isError, true);
      assert.equal(r.text, none.text, asked);
    }
    assert.equal(await onNow(), was, "nothing opened");
  });

  void test("a link to the site's story is pointed at scene_new's copy", async () => {
    const r = await other.call("scene_open", {
      session: "https://vizmode.ai/story/AbCdEfGhIjKl",
    });
    assert.equal(r.isError, true);
    assert.match(r.text, /scene_new with "from": the link copies it here/);
    const elsewhere = await other.call("scene_open", {
      session: "https://example.com/s/abc",
    });
    assert.equal(elsewhere.isError, true);
    assert.doesNotMatch(elsewhere.text, /copies it/);
  });

  void test("its description says how, from any conversation, and it is read-only and idempotent", async () => {
    const { tools } = await other.client.listTools();
    const open = tools.find((t) => t.name === "scene_open")!;
    assert.match(
      open.description ?? "",
      /made in this conversation or any other/,
    );
    assert.match(open.description ?? "", /words from its title/);
    assert.doesNotMatch(open.description ?? "", /this conversation's/);
    assert.equal(open.annotations?.readOnlyHint, true);
    assert.equal(open.annotations?.idempotentHint, true);
  });
});
