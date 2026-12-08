/**
 * Lean readouts (#157): what reads the same on every readout (every
 * standard component by name, the steps, how to read a box, the shelves,
 * the poster's hint, the model's own description) is given in full on
 * the first readout a conversation gets of a story: scene_new,
 * scene_open, its first beat, and an empty story's scene_get, and again
 * with an error that names an unknown component. Every other readout
 * says where it is. With scene_beat's "checked" (#156), a story of seven
 * checked beats costs under seven tenths of what it did.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-readouts-"));
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

after(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

/** The full list, as the first readout gives it. */
const FULL = /· standard: Text, Math, Line, Arrow, /;
/** The brief one, as every later readout gives it. */
const BRIEF =
  /· standard: \d+ components, as listed before \(scene_library lists them\)$/m;
const STEPS = /^steps: say, add, set, /m;

/**
 * Seven beats of a story about a pipeline, as a session builds one: a
 * few boxes, labels and arrows a beat, each said in two lines.
 */
function story(): Record<string, unknown>[] {
  const stages = ["fetch", "decode", "execute", "memory", "write", "retire"];
  const beats: Record<string, unknown>[] = [
    {
      story: {
        title: "A pipeline",
        description:
          "How an instruction moves through the stages of a pipeline.",
        category: "computing",
      },
      script: [
        { say: "An instruction enters the pipeline at the left." },
        {
          add: {
            id: "title",
            use: "Text",
            props: { text: "A five-stage pipeline", size: 0.5 },
            place: { at: "top" },
          },
        },
        { say: "Each stage does one part of the work." },
      ],
    },
  ];
  stages.forEach((stage, i) => {
    const x = -6 + i * 2.4;
    beats.push({
      script: [
        { say: `Then comes ${stage}, the stage that does its share.` },
        {
          add: {
            id: stage,
            use: "Box",
            props: { label: stage, width: 2, color: "blue" },
            place: { center: [x, 0] },
          },
        },
        { add: { id: `${stage}Token`, use: "Dot", props: { at: [x, 1.6] } } },
        {
          add: {
            id: `${stage}Note`,
            use: "Text",
            props: { text: `stage ${i + 1}`, size: 0.3 },
            place: { beside: stage, side: "below" },
          },
        },
        { say: `It hands its result on, and ${stage} is ready again.` },
        ...(i === 0
          ? []
          : [
              {
                add: {
                  id: `${stage}In`,
                  use: "Connector",
                  props: { from: stages[i - 1], to: stage },
                },
              },
            ]),
      ],
    });
  });
  return beats;
}

void suite("lean readouts", () => {
  void test("a story of seven checked beats costs under seven tenths of what it did", async () => {
    const id = `r${++counter}`;
    const s = await Session.open(
      id,
      localHost({ session: id, shaper, tts: null, root }),
    );
    // Before: each beat checked, then sent again whole, each commit and
    // each turn's scene_get answered in full. After: committed with
    // "checked", and only the story's first readout in full.
    let before = 0;
    let now = 0;
    for (const beat of story()) {
      const sent = JSON.stringify(beat).length;
      const checked = await s.check(beat);
      assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
      const r = await s.submit({ checked: true });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      const full = await s.snapshot({ full: true });
      const brief = await s.snapshot();
      assert.ok(brief.length < full.length);
      before += sent + sent + full.length + full.length;
      now += sent + JSON.stringify({ checked: true }).length;
      now += r.snapshot.length + brief.length;
      if (r.beat === "b1") {
        assert.match(r.snapshot, FULL);
        assert.match(r.snapshot, STEPS);
      } else {
        assert.match(r.snapshot, BRIEF);
        assert.doesNotMatch(r.snapshot, STEPS);
        // What the brief one leaves out is what reads the same every
        // time: the list alone is most of it.
        assert.ok(full.length - brief.length > 600, r.beat);
      }
    }
    assert.equal(s.record.beats.length, 7);
    // Measured at 0.65 when this landed (2026-12-08), with scenes this
    // small; a story whose scenes are larger saves less of its readouts
    // and more of its inputs.
    assert.ok(
      now < before * 0.7,
      `now ${now} characters against ${before} before: ${(now / before).toFixed(2)}`,
    );
  });

  void test("over MCP, the first readout of a story is full and later ones say where the list is", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "readouts", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: root, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    const call = async (name: string, args: Record<string, unknown> = {}) => {
      const r = await client.callTool({ name, arguments: args });
      return {
        isError: r.isError === true,
        text: ((r.content ?? []) as { type: string; text?: string }[])
          .filter((c) => c.type === "text")
          .map((c) => c.text ?? "")
          .join("\n"),
      };
    };
    try {
      const [b1, b2, b3] = story();
      // An empty story's scene_get comes before its first beat.
      assert.match((await call("scene_get")).text, FULL);
      const first = await call("scene_beat", b1);
      assert.match(first.text, FULL);
      assert.match(first.text, STEPS);
      assert.match(first.text, /^nodes \(in draw order; boxes are x0,y0/m);
      assert.match(first.text, /^story: "A pipeline" · How an instruction/m);

      // Checked, then committed without sending it again.
      const checked = await call("scene_check", b2);
      assert.equal(checked.isError, false, checked.text);
      // Clean, it says how to commit it; with warnings, how to fix it
      // in place (mcp.test.ts pins the clean one's words).
      assert.match(
        checked.text,
        /Commit it: scene_beat \{"checked": true\}\.|^Fix it without resending it: /m,
      );
      const second = await call("scene_beat", { checked: true });
      assert.equal(second.isError, false, second.text);
      assert.match(
        second.text,
        /^ok: committed b2\. It is the beat the last scene_check sent\. /,
      );
      assert.match(second.text, BRIEF);
      assert.doesNotMatch(second.text, STEPS);
      assert.match(second.text, /^nodes \(in draw order\):$/m);
      assert.match(second.text, /^story: "A pipeline"$/m);
      assert.match(
        second.text,
        /^poster: b2's end, the latest beat's, until one is chosen$/m,
      );
      const read = await call("scene_get");
      assert.match(read.text, BRIEF);
      assert.ok(read.text.length < first.text.length);

      // An unknown component lists them all again.
      const unknown = await call("scene_beat", {
        script: [{ say: "x" }, { add: { id: "q", use: "Boxx" } }],
      });
      assert.equal(unknown.isError, true);
      assert.match(unknown.text, /unknown component "Boxx"/);
      assert.match(unknown.text, /^standard: Text, Math, Line, /m);

      // A check that would be rejected says how to fix it in place.
      const bad = await call("scene_check", {
        script: [{ say: "x" }, { add: { id: "q", use: "Boxx" } }],
      });
      assert.match(
        bad.text,
        /^Fix it without resending it: "checked": true with "edits" to this beat, in scene_check or scene_beat\.$/m,
      );
      const fixed = await call("scene_beat", {
        checked: true,
        edits: [{ old: '"Boxx"', new: '"Box"' }],
      });
      assert.equal(fixed.isError, false, fixed.text);
      assert.match(
        fixed.text,
        /^ok: committed b3\. It is the beat the last scene_check sent, with 1 edit\. /,
      );

      // scene_new and scene_open are a conversation's first readout of
      // a story; a check of the story before never counts in the next.
      const name = /^session: (\S+)$/m.exec(read.text)![1]!;
      assert.equal((await call("scene_check", b3)).isError, false);
      const fresh = await call("scene_new");
      assert.match(fresh.text, FULL);
      const refused = await call("scene_beat", { checked: true });
      assert.equal(refused.isError, true);
      assert.match(
        refused.text,
        /^error: checked: no scene_check of this story is held to commit/m,
      );
      const reopened = await call("scene_open", { session: name });
      assert.match(reopened.text, FULL);
      assert.match(reopened.text, STEPS);
    } finally {
      await client.close();
    }
  });
});
