/**
 * A story's name: the model names it with "story": {"title",
 * "description"}, and the person may rename it. What the person changes
 * is theirs: the model's later naming commits its beat but not the
 * name, and the readout says so, once per beat that tries, by the
 * field. Emptied, a field is the model's again. The limits are the
 * model's own, the record keeps whose each field is on disk, viewers
 * are told, and the CLI shows and sets it.
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import { promisify } from "node:util";
import type { ViewerMessage } from "@vizmode/core";
import {
  DESCRIPTION_BUDGET,
  STORY_DESCRIPTION_LIMIT,
  STORY_TITLE_LIMIT,
  Session,
  checkBeatShape,
} from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const run = promisify(execFile);
const cli = new URL("../src/cli.ts", import.meta.url).pathname;
const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-naming-"));
let counter = 0;

/** A session, and every message its viewers were sent. */
async function open(
  id = `name${++counter}`,
): Promise<{ s: Session; sent: ViewerMessage[] }> {
  const sent: ViewerMessage[] = [];
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel: { broadcast: (m) => void sent.push(m), viewers: () => 0 },
      tts: null,
      root,
    }),
  );
  return { s, sent };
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

void suite("a story's name", () => {
  void test("the model names it, and renames it, until the person does", async () => {
    const { s } = await open();
    const first = await s.submit(
      DOT({ title: "Dots", description: "Some dots." }),
    );
    assert.ok(first.ok, JSON.stringify(first));
    const again = await s.submit(DOT({ title: "More dots" }));
    assert.ok(again.ok);
    assert.equal(s.record.title, "More dots");
    assert.deepEqual(again.warnings, []);
    assert.equal(s.record.named, undefined);
    // The model wrote the description, so a readout after the story's
    // first gives the name alone (#157); a full one gives both.
    assert.match(again.snapshot, /^story: "More dots"$/m);
    assert.match(
      await s.snapshot({ full: true }),
      /^story: "More dots" · Some dots\.$/m,
    );
  });

  void test("what the person renames stays theirs, and the model is told, by the field", async () => {
    const { s, sent } = await open();
    assert.ok(
      (await s.submit(DOT({ title: "Dots", description: "Some dots." }))).ok,
    );
    assert.equal(await s.rename({ title: "  My dots  " }), true);
    assert.equal(s.record.title, "My dots", "trimmed");
    assert.equal(s.record.description, "Some dots.", "left out, unchanged");
    assert.deepEqual(s.record.named, ["title"]);
    assert.deepEqual(sent.at(-1), {
      type: "story",
      title: "My dots",
      description: "Some dots.",
    });

    // The model names it again: the beat commits, the title stays, the
    // description, still the model's, changes, and the model is told
    // why, in words it can act on, naming the field.
    const asked = await s.submit(
      DOT({ title: "Dots, again", description: "Dots, described anew." }),
    );
    assert.ok(asked.ok, JSON.stringify(asked));
    assert.equal(s.record.beats.length, 2);
    assert.equal(s.record.title, "My dots");
    assert.equal(s.record.description, "Dots, described anew.");
    assert.deepEqual(asked.warnings, [
      'story.title: the user named this story "My dots", so it stays; leave "title" out from now on',
    ]);
    assert.ok(asked.warnings[0]!.length < DESCRIPTION_BUDGET);
    assert.match(
      asked.snapshot,
      /^story: "My dots" \(the user's title, which stays\)$/m,
    );
    assert.match(
      await s.snapshot({ full: true }),
      /^story: "My dots" · Dots, described anew\. \(the user's title, which stays\)$/m,
    );
    // The same title is no conflict.
    const same = await s.submit(DOT({ title: "My dots" }));
    assert.deepEqual(same.ok && same.warnings, []);

    // The description too, once the person writes it.
    assert.equal(await s.rename({ description: "Dots I chose." }), true);
    assert.deepEqual(s.record.named, ["title", "description"]);
    const both = await s.submit(DOT({ title: "X", description: "Y." }));
    assert.ok(both.ok);
    assert.deepEqual(both.warnings, [
      'story.title: the user named this story "My dots", so it stays; leave "title" out from now on',
      `story.description: the user wrote this story's description, so it stays; leave "description" out from now on`,
    ]);
    assert.match(
      both.snapshot,
      /^story: "My dots" · Dots I chose\. \(the user's title and description, which stay\)$/m,
    );

    // Reopened from disk, the name and whose it is are kept.
    const { s: reopened } = await open(s.record.id);
    assert.equal(reopened.record.title, "My dots");
    assert.deepEqual(reopened.record.named, ["title", "description"]);
  });

  void test("a field given as it stands stays the model's", async () => {
    const { s, sent } = await open();
    assert.ok(
      (await s.submit(DOT({ title: "Dots", description: "Some dots." }))).ok,
    );
    const told = sent.length;
    assert.equal(
      await s.rename({ title: "Dots", description: "Some dots." }),
      false,
    );
    assert.equal(s.record.named, undefined);
    assert.equal(sent.length, told, "nothing to tell");
    assert.equal(await s.rename({ title: "Dots", description: "Mine." }), true);
    assert.deepEqual(s.record.named, ["description"]);
    const renamed = await s.submit(DOT({ title: "Dots renamed" }));
    assert.ok(renamed.ok);
    assert.equal(
      s.record.title,
      "Dots renamed",
      "the title is still the model's",
    );
    assert.deepEqual(renamed.warnings, []);
  });

  void test("emptied, a field is the model's again, and the readout asks for it", async () => {
    const { s } = await open();
    assert.ok(
      (await s.submit(DOT({ title: "Dots", description: "Some dots." }))).ok,
    );
    await s.rename({ title: "Mine", description: "Also mine." });
    assert.equal(await s.rename({ title: "" }), true);
    assert.equal(s.record.title, undefined);
    assert.deepEqual(s.record.named, ["description"]);
    const readout = await s.snapshot();
    // Untitled: asked for what is the model's to set, not the description.
    assert.match(
      readout,
      /^story: untitled; name it with "story": \{"title", "category", "poster"\} on a beat$/m,
    );
    const named = await s.submit(DOT({ title: "The model's again" }));
    assert.ok(named.ok);
    assert.equal(s.record.title, "The model's again");
    assert.deepEqual(named.warnings, []);
    await s.rename({ description: "   " });
    assert.equal(s.record.description, undefined);
    assert.equal(s.record.named, undefined);
  });

  void test("past the model's limits, a name is refused and changes nothing", async () => {
    const { s } = await open();
    assert.ok((await s.submit(DOT({ title: "Dots" }))).ok);
    const long = "x".repeat(STORY_TITLE_LIMIT + 1);
    await assert.rejects(
      s.rename({ title: long }),
      new RegExp(
        `^Error: A title can be up to ${STORY_TITLE_LIMIT} characters; this one has ${STORY_TITLE_LIMIT + 1}\\.$`,
      ),
    );
    await assert.rejects(
      s.rename({ description: "y".repeat(STORY_DESCRIPTION_LIMIT + 1) }),
      /A description can be up to 400 characters/,
    );
    assert.equal(s.record.title, "Dots");
    assert.equal(s.record.named, undefined);
    // The same limits as a beat's.
    assert.ok("errors" in checkBeatShape(DOT({ title: long })));
    assert.ok(
      "beat" in checkBeatShape(DOT({ title: "x".repeat(STORY_TITLE_LIMIT) })),
    );
    assert.equal(
      await s.rename({ title: "x".repeat(STORY_TITLE_LIMIT) }),
      true,
    );
  });

  void test("bidirectional controls and zero widths never reach a name, from the model or the person; right-to-left text does", async () => {
    const { s } = await open();
    const named = await s.submit(
      DOT({
        title: "\u202ESdot\u200B",
        description: "\uFEFFSome \u2066dots\u2069.",
      }),
    );
    assert.ok(named.ok, JSON.stringify(named));
    assert.equal(s.record.title, "Sdot");
    assert.equal(s.record.description, "Some dots.");
    assert.equal(
      await s.rename({
        title: "\u200F\u05E0\u05E7\u05D5\u05D3\u05D5\u05EA\u202C",
      }),
      true,
    );
    assert.equal(s.record.title, "\u05E0\u05E7\u05D5\u05D3\u05D5\u05EA");
    // Nothing but controls is an empty name: the model's again.
    assert.equal(await s.rename({ title: "\u200B\u202E" }), true);
    assert.equal(s.record.title, undefined);
    // The model's series, named with them, is made without them.
    const series = await s.submit(
      DOT({ series: "\u202ENaming lessons\uFEFF" }),
    );
    assert.ok(series.ok, JSON.stringify(series));
    assert.match(
      series.snapshot,
      /^series: "Naming lessons" · 1 of 1, private$/m,
    );
  });

  void test("the CLI shows the name, whose each part is, and renames it as the person's", async () => {
    const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-name-cli-"));
    try {
      const env = { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" };
      const beat = path.join(home, "beat.json");
      await fs.writeFile(
        beat,
        JSON.stringify(DOT({ title: "A dot", description: "One dot." })),
      );
      const cli_ = (...args: string[]) =>
        run(process.execPath, [cli, ...args, "-s", "n"], { env });
      await cli_("beat", beat);
      assert.equal(
        (await cli_("rename")).stdout,
        "title: A dot (set by the model)\ndescription: One dot. (set by the model)\n",
      );
      assert.equal(
        (await cli_("rename", "--title", "My dot")).stdout,
        "title: My dot (set by you)\ndescription: One dot. (set by the model)\n",
      );
      const refused = await cli_(
        "rename",
        "--title",
        "x".repeat(STORY_TITLE_LIMIT + 1),
      ).catch((err: unknown) => err as { stderr: string; code: number });
      assert.equal((refused as { code: number }).code, 2);
      assert.match(
        (refused as { stderr: string }).stderr,
        /^A title can be up to 80 characters/,
      );
    } finally {
      await fs.rm(home, { recursive: true, force: true });
    }
  });
});
