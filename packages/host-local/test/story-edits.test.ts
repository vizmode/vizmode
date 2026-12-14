/**
 * Editing a finished story through change sets (PLAN.md, "Editing a
 * story through change sets"): scene_beat's one interface for adding,
 * inserting, replacing, removing and moving beats, several at once,
 * checked and committed whole, and undo.
 *
 * Most of it replays, for real, the coordinator's stress test on "How
 * the 6502 works", copied here with its beats named by slugs (chip,
 * fetch, load, adc, store, memory-map, stack): an introduction before
 * chip that takes the "cpu" box from it, removing adc, moving
 * memory-map and stack before fetch (refused, then the version that
 * carries what they need), one fact fixed in three beats in one set,
 * and undo. The rest covers each operation, slugs, drafts of change
 * sets, story fields alone, a component used before its first use, and
 * the answers over MCP.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { SessionRecord, SubmitResult, ViewerMessage } from "@vizmode/core";
import { Session, playedBeats } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-story-edits-");
const fixture = new URL("./fixtures/story-6502/session.json", import.meta.url);
const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
let counter = 0;

const SLUGS = ["chip", "fetch", "load", "adc", "store", "memory-map", "stack"];

/**
 * A fresh copy of the 6502 story, in a session of its own; `change`
 * alters the record first, and `channel` hears what viewers are told.
 */
async function story(
  o: {
    change?: (r: SessionRecord) => void;
    channel?: NullChannel;
  } = {},
): Promise<Session> {
  const id = `s6502-${++counter}`;
  const dir = path.join(root, id);
  await fs.mkdir(dir, { recursive: true });
  const record = JSON.parse(
    await fs.readFile(fixture, "utf8"),
  ) as SessionRecord & { id: string };
  (record as { id: string }).id = id;
  o.change?.(record);
  await fs.writeFile(path.join(dir, "session.json"), JSON.stringify(record));
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      tts: null,
      root,
      ...(o.channel === undefined ? {} : { channel: o.channel }),
    }),
  );
}

/** An empty story of its own. */
async function blank(channel?: NullChannel): Promise<Session> {
  const id = `blank-${++counter}`;
  return Session.open(
    id,
    localHost({
      session: id,
      shaper,
      tts: null,
      root,
      ...(channel === undefined ? {} : { channel }),
    }),
  );
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

function refused(r: SubmitResult): string {
  assert.equal(r.ok, false, "expected a refusal");
  return r.ok ? "" : r.errors.join("\n");
}

function ids(s: Session): string[] {
  return s.record.beats.map((b) => b.id);
}

/** Step `n` (from 1) of a beat as committed, as an edit quotes it. */
function step(s: Session, beat: string, n: number): string {
  return JSON.stringify(
    s.record.beats.find((b) => b.id === beat)!.beat.script[n - 1],
  );
}

const INTRO = {
  id: "intro",
  before: "chip",
  script: [
    { say: "In 1975 a small team sold a processor for twenty-five dollars." },
    {
      add: {
        id: "cpu",
        use: "Box",
        props: { width: 15, height: 4.1, color: "blue", fill: "#18232f" },
        place: [{ at: "bottom", margin: 0.5, offset: [0, 0.65] }],
      },
      at: "processor",
      style: "draw",
    },
  ],
};

/** The fix a refusal proposes for a beat, as JSON, parsed. */
function proposed(errors: string, beat: string): Record<string, unknown> {
  const at = errors.indexOf(`{"replace": "${beat}", "edits"`);
  const compact = errors.indexOf(`{"replace":"${beat}","edits"`);
  const start = at >= 0 ? at : compact;
  assert.ok(start >= 0, `no fix proposed for ${beat}:\n${errors}`);
  // The JSON runs to the end of its line.
  const line = errors.slice(start).split("\n")[0]!;
  return JSON.parse(line) as Record<string, unknown>;
}

void suite("the 6502 story, edited as the stress test edited it", () => {
  void test("1. an intro before chip that adds cpu is refused, naming the step and the operation, and nothing changes", async () => {
    const s = await story();
    const why = refused(await s.submit(INTRO));
    assert.match(
      why,
      /chip, as committed: step 2 \(add "cpu", "cpuTitle"\): there is already a node "cpu", which a new beat "intro" inserted before chip adds; take the add out of chip in this call/,
    );
    // The step is short enough to quote: the fix is given whole.
    const fix = proposed(why, "chip");
    assert.deepEqual(Object.keys(fix), ["replace", "edits"]);
    assert.deepEqual(ids(s), SLUGS);
    assert.equal(s.record.changes, undefined);
  });

  void test("1. the intro with chip's add handed over, as the refusal proposed, commits whole, with its seams", async () => {
    const s = await story();
    const fix = proposed(refused(await s.submit(INTRO)), "chip");
    const r = ok(await s.submit({ beats: [INTRO, fix] }));
    assert.deepEqual(ids(s), ["intro", ...SLUGS]);
    assert.equal(r.set?.did, "inserted intro before chip; replaced chip");
    assert.deepEqual(r.set?.written, ["intro", "chip"]);
    const seams = r.set?.seams ?? [];
    assert.ok(seams.some((l) => l.startsWith('seam (start)→intro: "In 1975')));
    assert.ok(
      seams.some(
        (l) =>
          l.startsWith("seam intro→chip: ") &&
          l.includes('| "The 6502 is an eight-bit processor'),
      ),
      seams.join("\n"),
    );
    // chip no longer adds cpu, which intro does.
    assert.doesNotMatch(step(s, "chip", 2), /"id":"cpu"/);
    // The answer and the readout give the order.
    assert.match(
      r.snapshot,
      /\nbeats: intro, chip, fetch, load, adc, store, memory-map, stack\n/,
    );
  });

  void test("2. removing adc commits, and its answer quotes the join it makes, which store's opening must then answer", async () => {
    const s = await story();
    const r = ok(await s.submit({ remove: "adc" }));
    assert.deepEqual(ids(s), [
      "chip",
      "fetch",
      "load",
      "store",
      "memory-map",
      "stack",
    ]);
    assert.deepEqual(r.set?.seams, [
      'seam load→store: "That is one whole instruction, in two clock cycles. The program counter has moved on to the next opcode, hex sixty-nine." | "Hex 8D is S T A absolute: store A at a full sixteen-bit address, carried in the next two bytes."',
    ]);
  });

  void test("2. removing adc with load's and store's lines fixed in the same set commits as one change", async () => {
    const s = await story();
    const r = ok(
      await s.submit({
        beats: [
          { remove: "adc" },
          {
            replace: "load",
            edits: [
              {
                old: "the next opcode, hex sixty-nine.",
                new: "the next opcode, hex 8D.",
              },
            ],
          },
          {
            replace: "store",
            edits: [
              {
                old: "Five plus three, stored in memory: three",
                new: "Five, stored in memory: two",
              },
            ],
          },
        ],
      }),
    );
    assert.deepEqual(r.set?.written, ["load", "store"]);
    assert.equal(s.record.changes?.length, 1, "one change set");
    assert.match(
      r.set?.seams?.join("\n") ?? "",
      /hex 8D\." \| "Hex 8D is S T A/,
    );
  });

  void test("2. removing a beat whose nodes a later beat uses is refused with the steps to take out, in its own numbering, and the proposal commits", async () => {
    const s = await story();
    const why = refused(await s.submit({ remove: "memory-map" }));
    assert.match(
      why,
      /stack, as committed: step 2 \(remove "zpCode"\): there is no node "zpCode" to remove.*; "remove": "memory-map" takes out the beat that adds it/,
    );
    const fix = proposed(why, "stack");
    assert.deepEqual((fix.edits as unknown[])[0], { step: 2, remove: true });
    // Taking the steps out is not enough when the beat places nodes on
    // what went: the rest of the refusal names them.
    const again = await s.submit({ beats: [{ remove: "memory-map" }, fix] });
    assert.equal(again.ok, false);
    assert.match(refused(again), /beats\[1\] \("replace": "stack"\): .*rStack/);
    assert.deepEqual(ids(s), SLUGS);
  });

  void test("3. moving memory-map and stack before fetch is refused: fetch's nodes left with the scene memory-map opens, and a carry is proposed", async () => {
    const s = await story();
    const why = refused(
      await s.submit({
        beats: [
          { move: "memory-map", before: "fetch" },
          { move: "stack", before: "fetch" },
        ],
      }),
    );
    assert.match(
      why,
      /fetch uses .*"regPC".*, which left with the scene memory-map opens \("memory map"\); a scene's "carry" brings nodes back from an earlier scene/,
    );
    assert.deepEqual(ids(s), SLUGS);
  });

  void test("3. the move with fetch carrying the main scene back, as proposed, commits", async () => {
    const s = await story();
    const why = refused(
      await s.submit({
        beats: [
          { move: "memory-map", before: "fetch" },
          { move: "stack", before: "fetch" },
        ],
      }),
    );
    const fix = proposed(why, "fetch");
    const r = ok(
      await s.submit({
        beats: [
          { move: "memory-map", before: "fetch" },
          { move: "stack", before: "fetch" },
          fix,
        ],
      }),
    );
    assert.deepEqual(ids(s), [
      "chip",
      "memory-map",
      "stack",
      "fetch",
      "load",
      "adc",
      "store",
    ]);
    assert.equal(
      s.record.beats.find((b) => b.id === "fetch")!.beat.scene?.name,
      "main",
    );
    assert.ok(
      (r.set?.seams ?? []).some((l) => l.startsWith("seam chip→memory-map: ")),
    );
    assert.ok(
      (r.set?.seams ?? []).some((l) => l.startsWith("seam stack→fetch: ")),
    );
    assert.ok(
      (r.set?.seams ?? []).some((l) => l.startsWith("seam store→(end): ")),
    );
    // Moved beats keep their entries, lines and commit time.
    const before = JSON.parse(
      await fs.readFile(fixture, "utf8"),
    ) as SessionRecord;
    const was = before.beats.find((b) => b.id === "stack")!;
    const now = s.record.beats.find((b) => b.id === "stack")!;
    assert.equal(now.committed, was.committed);
  });

  void test("4. one fact fixed in fetch, load and store in one set: all three or none", async () => {
    const s = await story();
    const edits = [{ old: "$060", new: "$080", all: true }];
    const r = ok(
      await s.submit({
        beats: [
          {
            replace: "fetch",
            edits: [
              ...edits,
              { old: "hex six hundred", new: "hex eight hundred" },
            ],
          },
          { replace: "load", edits },
          { replace: "store", edits },
        ],
      }),
    );
    assert.deepEqual(r.set?.written, ["fetch", "load", "store"]);
    for (const id of ["fetch", "load", "store"]) {
      const text = JSON.stringify(
        s.record.beats.find((b) => b.id === id)!.beat,
      );
      assert.doesNotMatch(text, /\$060/, id);
    }
    assert.equal(s.record.changes?.length, 1);
    // One edit that misses refuses the whole set, naming its operation.
    const missed = refused(
      await s.submit({
        beats: [
          {
            replace: "fetch",
            edits: [{ old: "$080", new: "$090", all: true }],
          },
          { replace: "load", edits: [{ old: "no such text", new: "x" }] },
        ],
      }),
    );
    assert.match(missed, /^beats\[1\] \("replace": "load"\): /m);
    assert.match(JSON.stringify(s.record.beats[1]!.beat), /\$080/);
  });

  void test("5. undo twice takes back the last two change sets, last first, and says how many are left", async () => {
    const s = await story();
    const first = JSON.stringify(s.record.beats);
    ok(await s.submit({ remove: "adc" }));
    const afterRemove = JSON.stringify(s.record.beats.map((b) => b.id));
    ok(
      await s.submit({
        replace: "fetch",
        edits: [{ old: "hex six hundred", new: "hex eight hundred" }],
      }),
    );
    const one = ok(await s.submit({ undo: true }));
    assert.equal(one.set?.undone, true);
    assert.equal(one.set?.left, 1);
    assert.equal(JSON.stringify(s.record.beats.map((b) => b.id)), afterRemove);
    assert.doesNotMatch(
      JSON.stringify(s.record.beats[1]!.beat),
      /eight hundred/,
    );
    const two = ok(await s.submit({ undo: true }));
    assert.equal(two.set?.left, 0);
    assert.deepEqual(ids(s), SLUGS);
    // Each beat is back as it was, but for the time of its return.
    const strip = (json: string) =>
      (JSON.parse(json) as { committed: string }[]).map(
        ({ committed: _, ...b }) => b,
      );
    assert.deepEqual(strip(JSON.stringify(s.record.beats)), strip(first));
    assert.match(
      refused(await s.submit({ undo: true })),
      /^undo: this story has no change to take back/,
    );
  });
});

void suite("names, and taking a beat out and bringing it back", () => {
  void test("a removed beat's name is free again, undo takes the new one out before the old one comes back, with its audio, and inherits nothing a viewer did", async () => {
    const s = await story({
      change: (r) => {
        for (const line of r.beats.find((b) => b.id === "adc")!.lines) {
          line.audio = `speech/adc-${line.id}.mp3`;
        }
      },
    });
    ok(await s.submit({ remove: "adc" }));
    ok(
      await s.submit({
        id: "adc",
        before: "store",
        script: [{ say: "Then the adder adds them." }],
      }),
    );
    assert.deepEqual(ids(s), SLUGS);
    // The user plays the new adc.
    const played = {
      kind: "play",
      beat: "adc",
      at: new Date().toISOString(),
    } as const;
    await s.receive(played);
    ok(await s.submit({ undo: true }));
    assert.deepEqual(ids(s), [
      "chip",
      "fetch",
      "load",
      "store",
      "memory-map",
      "stack",
    ]);
    ok(await s.submit({ undo: true }));
    assert.deepEqual(ids(s), SLUGS);
    const adc = s.record.beats.find((b) => b.id === "adc")!;
    assert.match(adc.lines[0]!.text, /^Sixty-nine decodes/);
    assert.deepEqual(
      adc.lines.map((l) => l.audio),
      adc.lines.map((l) => `speech/adc-${l.id}.mp3`),
    );
    // The play was of the other adc, before this one came back.
    assert.deepEqual(playedBeats([played], s.record.beats), []);
  });

  void test("a slug that is not one, or is taken, is refused with the shape and one to use", async () => {
    const s = await story();
    assert.match(
      refused(
        await s.submit({
          id: "The Intro!",
          before: "chip",
          script: [{ say: "Hi." }],
        }),
      ),
      /id: "The Intro!" cannot name a beat: give a short slug: lowercase letters, digits and hyphens, starting with a letter, at most 32 characters, as "fetch" or "memory-map", such as "the-intro"/,
    );
    assert.match(
      refused(await s.submit({ id: "fetch", script: [{ say: "Again." }] })),
      /id: the story already has a beat "fetch", and a beat's id names one beat; give this one another, such as "fetch-2", or send \{"replace": "fetch", …\} to change that one/,
    );
    assert.match(
      refused(await s.submit({ id: "d3f9a2b", script: [{ say: "Hm." }] })),
      /reads as a draft's handle/,
    );
  });

  void test("a beat sent with no id takes the next bN, past every bN the story has", async () => {
    const s = await blank();
    ok(await s.submit({ script: [{ say: "One." }] }));
    ok(await s.submit({ id: "two", script: [{ say: "Two." }] }));
    ok(await s.submit({ before: "b1", script: [{ say: "Zero." }] }));
    assert.deepEqual(ids(s), ["b2", "b1", "two"]);
    ok(await s.submit({ remove: "b2" }));
    ok(await s.submit({ script: [{ say: "Three." }] }));
    assert.deepEqual(ids(s), ["b1", "two", "b2"]);
  });

  void test("ids name the story as it stood before the call: a beat inserted before one the call removes takes its place, and several before one id keep the list's order", async () => {
    const s = await story();
    ok(
      await s.submit({
        beats: [
          { id: "adder", before: "adc", script: [{ say: "The adder." }] },
          { remove: "adc" },
          { id: "carry", before: "adc", script: [{ say: "And the carry." }] },
        ],
      }),
    );
    assert.deepEqual(ids(s), [
      "chip",
      "fetch",
      "load",
      "adder",
      "carry",
      "store",
      "memory-map",
      "stack",
    ]);
  });

  void test("two operations on one beat, an unknown id, and a move to where it is are refused, naming each operation", async () => {
    const s = await story();
    assert.match(
      refused(
        await s.submit({
          beats: [
            { remove: "adc" },
            { replace: "adc", edits: [{ old: "a", new: "b" }] },
          ],
        }),
      ),
      /^beats\[0\] \("remove": "adc"\) and beats\[1\] \("replace": "adc"\) both change adc: give one operation per beat/,
    );
    assert.match(
      refused(await s.submit({ remove: "nope" })),
      /there is no beat "nope"; the beats are chip, fetch, load, adc, store, memory-map, stack/,
    );
    assert.match(
      refused(await s.submit({ move: "load", before: "adc" })),
      /load is just before adc already, so nothing would move/,
    );
    assert.match(
      refused(await s.submit({ move: "stack" })),
      /stack is the last beat already, so nothing would move/,
    );
    assert.match(
      refused(await s.submit({ beats: [{ undo: true }] })),
      /\{"undo": true\} goes alone, never in a list/,
    );
  });
});

void suite(
  "moving to the end, lists of drafts edited, and one cause said once",
  () => {
    void test('a move without "before" takes the beat to the end', async () => {
      const s = await blank();
      for (const [name, x] of [
        ["one", -2],
        ["two", 0],
        ["three", 2],
      ] as const) {
        ok(
          await s.submit({
            id: name,
            script: [
              { say: `Dot ${name}.` },
              { add: { id: name, use: "Dot", props: { at: [x, 0] } } },
            ],
          }),
        );
      }
      const r = ok(await s.submit({ move: "one" }));
      assert.equal(r.set?.did, "moved one to the end");
      assert.deepEqual(ids(s), ["two", "three", "one"]);
      // In the 6502 story, chip brings what every beat after it uses.
      const t = await story();
      assert.match(
        refused(await t.submit({ move: "chip" })),
        /^fetch, as committed: /,
      );
    });

    void test("a listed draft takes edits to its JSON, each to the operation that holds it, and an ambiguous one names the operations and steps", async () => {
      const s = await story();
      const d = await s.draft({
        draft: true,
        beats: [
          {
            replace: "load",
            edits: [{ old: "$0602", new: "$0802", all: true }],
          },
          {
            replace: "store",
            edits: [{ old: "$0605", new: "$0805", all: true }],
          },
        ],
      });
      assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
      const id = d.draft!.id;
      const ambiguous = await s.draft({
        draft: id,
        edits: [{ old: "all", new: "every" }],
      });
      assert.match(
        ambiguous.ok ? "" : ambiguous.errors.join("\n"),
        /^edits\[0\]: "old" occurs in beats\[0\] \("replace": "load"\); beats\[1\] \("replace": "store"\): include more of the text around it/,
      );
      const revised = await s.draft({
        draft: id,
        edits: [{ old: '"new":"$0805"', new: '"new":"$0905"' }],
      });
      assert.ok(revised.ok, revised.ok ? "" : revised.errors.join("\n"));
      ok(await s.submit({ commit: id }));
      assert.match(JSON.stringify(s.record.beats[4]!.beat), /\$0905/);
      assert.match(JSON.stringify(s.record.beats[2]!.beat), /\$0802/);
    });

    void test("beats that fail only for want of what a refused new beat adds are said once, with its operation", async () => {
      const s = await blank();
      ok(
        await s.submit({
          id: "one",
          script: [{ say: "One." }, { add: { id: "a", use: "Dot" } }],
        }),
      );
      ok(
        await s.submit({
          id: "two",
          script: [{ say: "Two." }, { set: "a", props: { color: "red" } }],
        }),
      );
      ok(
        await s.submit({
          id: "three",
          script: [{ say: "Three." }, { pulse: "a" }],
        }),
      );
      const why = refused(
        await s.submit({
          beats: [
            { remove: "one" },
            {
              id: "zero",
              before: "two",
              script: [{ say: "Zero." }, { add: { id: "a", use: "Dott" } }],
            },
          ],
        }),
      );
      assert.match(why, /Dott/);
      assert.match(
        why,
        /^two, three use "a", which beats\[1\] \(a new beat "zero" inserted before two\) adds: they hold once that operation does$/m,
      );
      assert.doesNotMatch(why, /two, as committed: .*"a"/);
    });
  },
);

void suite("story fields alone", () => {
  void test('{"story": {…}} sets the title and poster with no beat committed again, and nothing replays', async () => {
    const channel = new NullChannel();
    const s = await story({ channel });
    const before = JSON.stringify(s.record.beats);
    const r = ok(
      await s.submit({
        story: {
          title: "The 6502, step by step",
          poster: { beat: "fetch", at: "decoder" },
        },
      }),
    );
    assert.equal(r.set?.did, "set the story's fields");
    assert.equal(s.record.title, "The 6502, step by step");
    assert.deepEqual(s.record.poster, { beat: "fetch", at: "decoder" });
    assert.equal(
      JSON.stringify(s.record.beats),
      before,
      "every beat as it was, commit times and replies too",
    );
    const told = channel.sent.map((m: ViewerMessage) => m.type);
    assert.ok(told.includes("story"));
    assert.ok(
      !told.includes("replace") &&
        !told.includes("beats") &&
        !told.includes("beat"),
    );
    // Undo takes the fields back.
    ok(await s.submit({ undo: true }));
    assert.equal(s.record.title, "How the 6502 works");
    assert.equal(s.record.poster, undefined);
  });

  void test("a poster sent alone names its beat, one the story has", async () => {
    const s = await story();
    assert.match(
      refused(await s.submit({ story: { poster: { at: "decoder" } } })),
      /story.poster.beat: sent alone, a poster names its beat/,
    );
    assert.match(
      refused(await s.submit({ story: { poster: { beat: "nope" } } })),
      /story.poster.beat: there is no beat "nope"/,
    );
  });

  void test("a poster whose beat is removed is forgotten with it, so a beat that takes the name later never stands for the story; undo brings it back", async () => {
    const s = await story();
    ok(await s.submit({ story: { poster: { beat: "adc" } } }));
    ok(await s.submit({ remove: "adc" }));
    assert.equal(s.record.poster, undefined);
    ok(await s.submit({ undo: true }));
    assert.deepEqual(s.record.poster, { beat: "adc" });
  });
});

const DROP_SOURCE = `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive() }),
  render: (p) => [circle(p.r, { key: "drop", fill: "teal" })],
});`;

void suite("a component used before its first use", () => {
  void test("an opening inserted before the beat that brought a component uses it without its source, with a note, and the beats after draw as before", async () => {
    const s = await blank();
    ok(await s.submit({ id: "start", script: [{ say: "First, nothing." }] }));
    ok(
      await s.submit({
        id: "drop",
        library: { Drop: DROP_SOURCE },
        script: [
          { say: "A drop." },
          { add: { id: "w", use: "Drop", props: { r: 0.5 } } },
        ],
      }),
    );
    const was =
      s.record.libraries[s.record.beats[1]!.library - 1]!.sources.Drop;
    const r = ok(
      await s.submit({
        id: "intro",
        before: "start",
        script: [
          { say: "A drop, to begin." },
          { add: { id: "w0", use: "Drop", props: { r: 0.3 } } },
          { remove: "w0" },
        ],
      }),
    );
    assert.match(
      (r.notes ?? []).join("\n"),
      /intro: Drop comes in with this beat, as it came in with drop, its first use; drop and the beats after it draw it as before/,
    );
    assert.deepEqual(ids(s), ["intro", "start", "drop"]);
    const sourceOf = (i: number) =>
      s.record.libraries[s.record.beats[i]!.library - 1]?.sources.Drop;
    assert.equal(sourceOf(0), was);
    assert.equal(sourceOf(2), was);
  });
});

void suite("drafts of change sets, and pictures of them", () => {
  void test("a change set kept as a draft commits nothing, is drawn by scene_frame and scene_film by its id, and commits whole", async () => {
    const s = await story();
    const fix = proposed(refused(await s.submit(INTRO)), "chip");
    const d = await s.draft({ draft: true, beats: [INTRO, fix] });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    assert.deepEqual(d.outline, ["intro", ...SLUGS]);
    assert.ok(
      (d.notes ?? []).some((n) =>
        n.startsWith("as it would be heard: seam intro→chip"),
      ),
    );
    const id = d.draft!.id;
    assert.deepEqual(ids(s), SLUGS);
    const still = await s.frame({ beat: id, width: 320 });
    assert.match(still.label, new RegExp(`^draft ${id}: chip at its end`));
    const words = await s.frame({
      beat: id,
      at: ["processor", "registers"],
      width: 640,
    });
    assert.equal(words.labels?.length, 3);
    const film = await s.film({ beat: id, frames: 2, width: 320 });
    assert.equal(film.beat, "chip");
    // A list is revised by sending it again.
    assert.match(
      (await s.draft({ draft: id, edits: [{ old: "a", new: "b" }] })).ok
        ? ""
        : "refused",
      /refused/,
    );
    const r = ok(await s.submit({ commit: id }));
    assert.deepEqual(ids(s), ["intro", ...SLUGS]);
    assert.equal(r.draft?.id, id);
  });

  void test("an insert drafted alone takes edits beside its id, and its commit takes its slug", async () => {
    const s = await story();
    const d = await s.draft({
      draft: true,
      id: "overview",
      before: "memory-map",
      script: [{ say: "So far, one program; now the map it lives in." }],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    const id = d.draft!.id;
    const revised = await s.draft({
      draft: id,
      edits: [{ old: "one program", new: "three instructions" }],
    });
    assert.ok(revised.ok, revised.ok ? "" : revised.errors.join("\n"));
    ok(await s.submit({ commit: id }));
    assert.deepEqual(ids(s), [
      "chip",
      "fetch",
      "load",
      "adc",
      "store",
      "overview",
      "memory-map",
      "stack",
    ]);
    assert.match(s.record.beats[5]!.lines[0]!.text, /three instructions/);
  });

  void test("a single beat drafted with a slug commits under it", async () => {
    const s = await blank();
    const d = await s.draft({
      draft: true,
      id: "hello",
      script: [{ say: "Hello." }],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    ok(await s.submit({ commit: d.draft!.id }));
    assert.deepEqual(ids(s), ["hello"]);
  });
});

void suite("viewers follow the order", () => {
  void test("a structural change tells viewers the whole order, and a replacement only the beats it changed", async () => {
    const channel = new NullChannel();
    const s = await story({ channel });
    ok(await s.submit({ remove: "adc" }));
    const beats = channel.sent.find((m) => m.type === "beats");
    assert.ok(beats?.type === "beats");
    assert.deepEqual(
      beats.entries.map((e) => e.id),
      ids(s),
    );
    channel.sent.length = 0;
    ok(
      await s.submit({
        replace: "fetch",
        edits: [{ old: "hex six hundred", new: "hex eight hundred" }],
      }),
    );
    assert.ok(!channel.sent.some((m) => m.type === "beats"));
    const replaced = channel.sent.find((m) => m.type === "replace");
    assert.ok(replaced?.type === "replace");
    assert.equal(replaced.entries[0]!.id, "fetch");
  });
});

void suite("change sets over MCP", () => {
  void test("the answers name the change, the outline and each seam; a refusal names the operation", async () => {
    const home = await tempDir("vizmode-story-edits-mcp-");
    const sessions = path.join(home, "sessions");
    await fs.mkdir(path.join(sessions, "edits-mcp"), { recursive: true });
    const record = JSON.parse(await fs.readFile(fixture, "utf8")) as {
      id: string;
    };
    record.id = "edits-mcp";
    await fs.writeFile(
      path.join(sessions, "edits-mcp", "session.json"),
      JSON.stringify(record),
    );
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "edits-mcp", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const call = async (name: string, args: Record<string, unknown>) => {
        const r = await client.callTool({ name, arguments: args });
        return {
          isError: r.isError === true,
          text: ((r.content ?? []) as { type: string; text?: string }[])
            .filter((c) => c.type === "text")
            .map((c) => c.text ?? "")
            .join("\n"),
        };
      };
      const tools = (await client.listTools()).tools.map((t) => t.name);
      assert.ok(!tools.includes("scene_remove_beat"));
      assert.ok(!tools.includes("scene_reset"));
      const removed = await call("scene_beat", { remove: "adc" });
      assert.equal(removed.isError, false, removed.text);
      assert.match(
        removed.text,
        /^ok: removed adc, as one change\. beats: chip, fetch, load, store, memory-map, stack\./,
      );
      assert.match(
        removed.text,
        /\nRead each join as the listener hears it;.*\nseam load→store: /,
      );
      const refusedText = await call("scene_beat", {
        beats: [{ move: "stack", before: "chip" }, { remove: "nope" }],
      });
      assert.equal(refusedText.isError, true);
      assert.match(
        refusedText.text,
        /error: beats\[1\] \("remove": "nope"\): there is no beat "nope"/,
      );
      const undone = await call("scene_beat", { undo: true });
      assert.equal(undone.isError, false, undone.text);
      assert.match(
        undone.text,
        /^ok: took back the change set that removed adc, as one change at \d\d:\d\d:\d\d\. beats: chip, fetch, load, adc, store, memory-map, stack\. Nothing is left to undo\./,
      );
      const series = await call("scene_series_change", {
        series: "x",
        add: true,
      });
      assert.equal(series.isError, true);
      assert.match(series.text, /\{"story": \{"series": "Title"\}\}/);
    } finally {
      await client.close();
    }
  });
});
