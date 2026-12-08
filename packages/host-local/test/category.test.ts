/**
 * A story's category: the model sets it with "story": {"category"} as
 * it sets the title, every readout shows it (and, until one is set,
 * the shelves to choose from), a category the person chose stays
 * theirs whatever the model asks, and the record keeps it on disk, as
 * the CLI shows.
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import { promisify } from "node:util";
import { CATEGORY_IDS, Session, checkBeatShape } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const run = promisify(execFile);
const cli = new URL("../src/cli.ts", import.meta.url).pathname;
const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-category-"));
let counter = 0;

async function open(id = `cat${++counter}`): Promise<Session> {
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      tts: null,
      root,
    }),
  );
}

let dots = 0;
const DOT = (story?: Record<string, unknown>) => ({
  ...(story === undefined ? {} : { story }),
  script: [
    { say: "A dot." },
    { add: { id: `d${++dots}`, use: "Dot", props: { at: [dots % 5, 0] } } },
  ],
});

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

void suite("a story's category", () => {
  void test("a beat's shape check names the field and every shelf it may take", () => {
    const bad = checkBeatShape(DOT({ category: "physics" }));
    assert.ok("errors" in bad);
    assert.equal(bad.errors.length, 1);
    assert.match(bad.errors[0]!, /^story\.category: /);
    assert.match(bad.errors[0]!, /this one is "physics"$/);
    for (const id of CATEGORY_IDS) {
      assert.ok(bad.errors[0]!.includes(`"${id}"`), id);
    }
    assert.ok("errors" in checkBeatShape(DOT({ category: 3 })));
    assert.ok("beat" in checkBeatShape(DOT({ category: "math" })));
  });

  void test("until one is set, the readout asks for one and lists the shelves", async () => {
    const s = await open();
    const readout = await s.snapshot({ full: true });
    assert.match(readout, /"category"/);
    assert.match(
      readout,
      new RegExp(`^category: none; .*${CATEGORY_IDS.join(", ")}$`, "m"),
    );
    // A later readout asks again, and says where the shelves are listed
    // rather than listing them every time (#157).
    const later = await s.snapshot();
    assert.match(
      later,
      /^category: none; set "story": \{"category"\} to the one that fits, one of those scene_beat's "story" lists$/m,
    );
    assert.doesNotMatch(later, new RegExp(CATEGORY_IDS.join(", ")));
  });

  void test("the model sets it, and may change it, until the person chooses", async () => {
    const s = await open();
    const first = await s.submit(DOT({ title: "Dots", category: "math" }));
    assert.ok(first.ok, JSON.stringify(first));
    assert.deepEqual(s.record.category, { id: "math", by: "model" });
    assert.match(first.snapshot, /^category: math$/m);

    const again = await s.submit(DOT({ category: "science" }));
    assert.ok(again.ok);
    assert.deepEqual(s.record.category, { id: "science", by: "model" });
    assert.deepEqual(again.warnings, []);

    await s.setCategory("music-and-art");
    assert.deepEqual(s.record.category, { id: "music-and-art", by: "person" });

    // The model asks for another: the beat commits, the choice stays,
    // and the model is told why, by the field.
    const asked = await s.submit(DOT({ category: "history" }));
    assert.ok(asked.ok, JSON.stringify(asked));
    assert.deepEqual(s.record.category, { id: "music-and-art", by: "person" });
    assert.ok(
      asked.warnings.some((w) =>
        /^story\.category: the user chose "music-and-art"/.test(w),
      ),
      asked.warnings.join("\n"),
    );
    assert.match(
      asked.snapshot,
      /^category: music-and-art \(the user's choice, which stays\)$/m,
    );
    // Asking for the same one is no conflict.
    const same = await s.submit(DOT({ category: "music-and-art" }));
    assert.ok(same.ok);
    assert.deepEqual(same.warnings, []);

    // Reopened from disk, the choice and whose it is are kept.
    const reopened = await open(s.record.id);
    assert.deepEqual(reopened.record.category, {
      id: "music-and-art",
      by: "person",
    });
  });

  void test("a setting that is not a category is refused, and changes nothing", async () => {
    const s = await open();
    await s.submit(DOT({ category: "math" }));
    await assert.rejects(
      s.setCategory("physics" as never),
      /not a category: "physics"/,
    );
    assert.deepEqual(s.record.category, { id: "math", by: "model" });
  });

  void test("the CLI shows the category and sets it as the person's", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-cat-cli-"));
    try {
      const env = { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" };
      const beat = path.join(home, "beat.json");
      await fs.writeFile(
        beat,
        JSON.stringify(DOT({ title: "A dot", category: "math" })),
      );
      const cli_ = (...args: string[]) =>
        run(process.execPath, [cli, ...args, "-s", "c"], { env });
      await cli_("beat", beat);
      assert.match(
        (await cli_("category")).stdout,
        /^math \(set by the model\)/,
      );
      assert.match((await cli_("category", "history")).stdout, /history/);
      assert.match((await cli_("category")).stdout, /^history \(set by you\)/);
      const refused = await cli_("category", "physics").catch(
        (err: unknown) => err as { stderr: string; code: number },
      );
      assert.equal((refused as { code: number }).code, 2);
      assert.match(
        (refused as { stderr: string }).stderr,
        /^usage: vizmode category \[science\|/,
      );
    } finally {
      await fs.rm(home, { recursive: true, force: true });
    }
  });
});
