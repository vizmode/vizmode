/**
 * Lean readouts (#157): what reads the same on every readout (every
 * standard component by name, the steps, how to read a box, the shelves,
 * the poster's hint, the model's own description) is given in full on
 * the first readout a conversation gets of a story: scene_new,
 * scene_open, its first beat, and an empty story's scene_get, and again
 * with an error that names an unknown component. Every other readout
 * says where it is. With drafts committed by id (#156, #209), a story
 * of seven drafted beats costs under seven tenths of what it did.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-readouts-");
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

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

/** The draft a scene_beat answer kept, by the words that commit it. */
function draftOf(text: string): string {
  const id =
    /(?:Commit it: scene_beat \{"commit": |^Fix it without resending it: \{"draft": )"(d[0-9a-f]{6})"/m.exec(
      text,
    )?.[1];
  assert.ok(id !== undefined, text);
  return id;
}

void suite("lean readouts", () => {
  void test("a story of seven drafted beats costs under seven tenths of what it did", async () => {
    const id = `r${++counter}`;
    const s = await Session.open(
      id,
      localHost({ session: id, shaper, tts: null, root }),
    );
    // Before: each beat checked, then sent again whole, each commit and
    // each turn's scene_get answered in full. After: drafted, then
    // committed by its id, and only the story's first readout in full.
    let before = 0;
    let now = 0;
    for (const beat of story()) {
      const sent = JSON.stringify(beat).length;
      const checked = await s.draft({ ...beat, draft: true });
      assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
      const r = await s.submit({ commit: checked.draft!.id });
      assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
      const full = await s.snapshot({ full: true });
      const brief = await s.snapshot();
      assert.ok(brief.length < full.length);
      before += sent + sent + full.length + full.length;
      now += sent + JSON.stringify({ commit: checked.draft!.id }).length;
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

      // Drafted, then committed without sending it again.
      const checked = await call("scene_beat", { ...b2, draft: true });
      assert.equal(checked.isError, false, checked.text);
      // Clean, it says how to commit it; with warnings, how to fix it
      // in place (mcp.test.ts pins the clean one's words).
      const id = draftOf(checked.text);
      const second = await call("scene_beat", { commit: id });
      assert.equal(second.isError, false, second.text);
      assert.match(
        second.text,
        new RegExp(
          `^ok: committed b2 at \\d\\d:\\d\\d:\\d\\d\\. It is draft ${id}, which begins "Then comes fetch, the stage that does its share\\."\\. `,
        ),
      );
      assert.match(second.text, BRIEF);
      assert.doesNotMatch(second.text, STEPS);
      // A later commit lists what it changed (#179), without the
      // legend of the boxes.
      assert.match(second.text, /^nodes added \(in draw order\):$/m);
      assert.match(
        second.text,
        /^unchanged: 1 node; scene_get shows the whole$/m,
      );
      assert.doesNotMatch(second.text, /boxes are x0,y0/);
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

      // A draft that would be rejected is kept, and says how to fix it
      // in place.
      const bad = await call("scene_beat", {
        draft: true,
        script: [{ say: "x" }, { add: { id: "q", use: "Boxx" } }],
      });
      assert.equal(bad.isError, true);
      const badId = /^Draft (d[0-9a-f]{6}) keeps it, errors and all\. /m.exec(
        bad.text,
      )?.[1];
      assert.ok(badId !== undefined, bad.text);
      assert.match(
        bad.text,
        new RegExp(
          `^Draft ${badId} keeps it, errors and all\\. Fix it without resending it: \\{"draft": "${badId}", "edits": \\[\\.\\.\\.\\]\\} to this beat to see the fix, or \\{"commit": "${badId}", "edits": \\[\\.\\.\\.\\]\\} to commit it\\.$`,
          "m",
        ),
      );
      // Edits to it that do not apply are not kept, and it says so.
      const refusedEdit = await call("scene_beat", {
        draft: badId,
        edits: [{ old: '"Boxz"', new: '"Box"' }],
      });
      assert.equal(refusedEdit.isError, true);
      assert.match(
        refusedEdit.text,
        new RegExp(
          `^Draft ${badId} is as it was: nothing this call sent was kept, so send all its "edits" and "library" again, fixed\\.$`,
          "m",
        ),
      );
      const fixed = await call("scene_beat", {
        commit: badId,
        edits: [{ old: '"Boxx"', new: '"Box"' }],
      });
      assert.equal(fixed.isError, false, fixed.text);
      assert.match(
        fixed.text,
        new RegExp(
          `^ok: committed b3 at \\d\\d:\\d\\d:\\d\\d\\. It is draft ${badId}, with 1 edit, which begins "x"\\. `,
        ),
      );

      // scene_new and scene_open are a conversation's first readout of
      // a story; a draft of the story before never counts in the next.
      const name = /^session: (\S+)$/m.exec(read.text)![1]!;
      const before = await call("scene_beat", { ...b3, draft: true });
      assert.equal(before.isError, false, before.text);
      const beforeId = draftOf(before.text);
      const fresh = await call("scene_new");
      assert.match(fresh.text, FULL);
      const refused = await call("scene_beat", { commit: beforeId });
      assert.equal(refused.isError, true);
      assert.match(
        refused.text,
        new RegExp(
          `^error: commit: this story has no draft "${beforeId}"`,
          "m",
        ),
      );
      const reopened = await call("scene_open", { session: name });
      assert.match(reopened.text, FULL);
      assert.match(reopened.text, STEPS);
    } finally {
      await client.close();
    }
  });

  void test("over MCP, the components line shows only where it informs (#174)", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "components", "--port", "0"],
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
    const LINE = /^components: /m;
    const DISC = `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive() }),
  render: (p) => circle(p.r, { key: "c", fill: "teal" }),
});`;
    const disc = (id: string, x: number) => ({
      add: { id, use: "Disc", props: { r: 0.5 }, place: { center: [x, 0] } },
    });
    try {
      // A draft with no components of the story's own says nothing of them.
      const plain = await call("scene_beat", {
        draft: true,
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      });
      assert.equal(plain.isError, false, plain.text);
      assert.doesNotMatch(plain.text, LINE);

      // Nor does one with a component of its own: it commits with it,
      // and nothing else in the story is unsettled.
      const checked = await call("scene_beat", {
        draft: true,
        library: { Disc: DISC },
        script: [{ say: "A disc." }, disc("a", 0)],
      });
      assert.equal(checked.isError, false, checked.text);
      assert.doesNotMatch(checked.text, LINE);
      const id = draftOf(checked.text);

      // A rejected beat whose error names it states it: the draft's own.
      const named = await call("scene_beat", {
        script: [
          { say: "A disc." },
          { add: { id: "b", use: "Disc", props: { r: -1 } } },
        ],
      });
      assert.equal(named.isError, true);
      assert.match(
        named.text,
        new RegExp(
          `^components: Disc draft ${id}'s own, which commits with it$`,
          "m",
        ),
      );

      // Committed, nothing is unsettled: a commit and scene_get say nothing.
      const committed = await call("scene_beat", { commit: id });
      assert.equal(committed.isError, false, committed.text);
      assert.doesNotMatch(committed.text, LINE);
      assert.doesNotMatch((await call("scene_get")).text, LINE);
      // A rejection that names no component says nothing of them...
      const other = await call("scene_beat", {
        script: [{ say: "x" }, { set: "nope", props: { r: 1 } }],
      });
      assert.equal(other.isError, true);
      assert.doesNotMatch(other.text, LINE);
      // ...and one that names a committed component says it is committed.
      const broken = await call("scene_beat", {
        draft: true,
        script: [{ say: "x" }, { set: "a", props: { r: -1 } }],
      });
      assert.equal(broken.isError, true);
      assert.match(broken.text, /^components: Disc committed$/m);

      // scene_new carrying it says so in its own words.
      const fresh = await call("scene_new", { library: ["Disc"] });
      assert.equal(fresh.isError, false, fresh.text);
      assert.match(
        fresh.text,
        /^components: Disc carried from the story before\. The next beat or draft takes what is carried unless it names it$/m,
      );
      // A plain scene_new says nothing of components.
      assert.doesNotMatch((await call("scene_new")).text, LINE);
    } finally {
      await client.close();
    }
  });
});
