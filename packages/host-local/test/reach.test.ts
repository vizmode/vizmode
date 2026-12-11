/**
 * A component edit reaching the beats before the one that made it
 * (#187). A change none of them would show, such as a prop added with
 * a default, reaches them without a word; one they would show leaves
 * them on the version they were committed with, and a note, never a
 * warning, says so, so it never holds a checked commit. "from": "start"
 * beside "library" holds the change from each component's first use,
 * checking every beat again and refusing whole if one fails, and alone
 * it brings every beat to the current components. A replacement that
 * keeps an older component says so. No node id, part key or line
 * changes on the way.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-reach-");
let counter = 0;

async function session(): Promise<{ s: Session; channel: NullChannel }> {
  const channel = new NullChannel();
  const id = `u${++counter}`;
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      channel,
      tts: null,
      root,
      inProcess: true,
    }),
  );
  return { s, channel };
}

function ok(r: SubmitResult): Extract<SubmitResult, { ok: true }> {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  return r;
}

function errorsOf(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

/** A drop of water; `extra` goes into its props and its drawing. */
const water = (o: { fill?: string; prop?: string; ring?: string } = {}) => `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ r: z.number().positive()${o.prop ?? ""} }),
  render: (p) => [
    circle(p.r, { key: "drop", fill: "${o.fill ?? "teal"}" }),
    ${o.ring ?? ""}
  ],
  anchors: (p) => ({ rim: [p.r, 0] }),
});`;

const DROP = { add: { id: "w", use: "Water", props: { r: 0.5 } } };

/** Every beat's Water source, as each beat draws it. */
function sources(s: Session): (string | undefined)[] {
  return s.record.beats.map(
    (b) => s.record.libraries[b.library - 1]?.sources.Water,
  );
}

/**
 * What identity stands on, for every beat: its node ids and the key
 * path of every mark where it ends, its script, its lines, and when it
 * was committed.
 */
function identity(s: Session): string[] {
  return s.record.beats.map((b, i) => {
    const f = s.player().end(i);
    return JSON.stringify({
      nodes: [...f.nodes.keys()],
      marks: f.marks.map((m) => m.key),
      script: b.beat.script,
      lines: b.lines.map((l) => [l.id, l.text]),
      committed: b.committed,
    });
  });
}

void suite("component edits reaching earlier beats", () => {
  void test("a change no earlier beat would show reaches them without a word, ids and keys as they were", async () => {
    const { s, channel } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    const before = identity(s);
    channel.sent.length = 0;
    // A prop with a default that draws what was drawn before, as in
    // "Why water is bent".
    const withDeltas = water({
      prop: ", deltas: z.number().default(1)",
      ring: 'p.deltas > 1 ? circle(p.r * 1.4, { key: "ring", fill: "none", stroke: "gold" }) : []',
    });
    const r = ok(
      await s.submit({
        library: { Water: withDeltas },
        script: [{ say: "It can show its charges." }],
      }),
    );
    assert.deepEqual(r.warnings, []);
    assert.equal(r.notes, undefined);
    assert.equal(r.reach, undefined);
    assert.doesNotMatch(r.snapshot, /\nversions:/);
    assert.deepEqual(sources(s), [withDeltas, withDeltas, withDeltas]);
    assert.deepEqual(identity(s).slice(0, 2), before);
    // b1's own copy is the new source, so a replace of it later keeps it.
    assert.equal(s.record.beats[0]!.beat.library?.Water, withDeltas);
    // Viewers take the earlier beats on their new version, then the beat.
    assert.deepEqual(
      channel.sent.map((m) =>
        m.type === "replace"
          ? `replace ${m.entries.map((e) => e.id).join(" ")}`
          : m.type,
      ),
      ["replace b1 b2", "beat"],
    );
  });

  void test("a change an earlier beat would show is a note, never a warning that holds a draft's commit", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    const checked = await s.draft({
      draft: true,
      scene: { name: "two" },
      script: [{ say: "Another." }, DROP],
    });
    assert.ok(checked.ok);
    // The edit beside "commit" makes b1's drop gold: b1 would look
    // different, so it keeps its teal drop, and the beat commits.
    const r = ok(
      await s.submit({
        commit: checked.draft!.id,
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
      }),
    );
    assert.equal(r.beat, "b2");
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.notes, [
      `Water changes in b2, and b1 would look different with the new one, so it keeps the Water it was committed with, and "w", on screen as b2 begins, switches to the new Water at its start, with no transition. To bring every beat from Water's first use to the new one, "from": "start" goes beside the beat and its "library"; once it is committed, {"from": "start"} alone does it`,
    ]);
    assert.deepEqual(
      sources(s).map((w) => /fill: "(\w+)"/.exec(w!)?.[1]),
      ["teal", "gold"],
    );
    assert.match(
      r.snapshot,
      /\nversions: Water is older in b1 than the current one \(b2\); each beat draws as it was committed, and \{"from": "start"\} alone brings every beat to the current ones\n/,
    );
  });

  void test("a change only a control would show is no silent change either", async () => {
    const { s } = await session();
    const staged = (big: number) => `
import { component, z, circle } from "vizmode";
export default component({
  props: z.object({ s: z.number() }),
  render: (p) => circle(p.s > 2 ? ${big} : 0.5, { key: "c", fill: "teal" }),
});`;
    ok(
      await s.submit({
        library: { Staged: staged(2) },
        params: { s: { value: 0, min: 0, max: 3 } },
        script: [
          { say: "Move it." },
          { add: { id: "a", use: "Staged", props: { s: { $: "s" } } } },
          {
            add: {
              id: "knob",
              use: "Slider",
              props: { param: "s" },
              place: { center: [0, -2.5] },
            },
          },
        ],
      }),
    );
    // Past 2, which only the slider reaches, it draws otherwise now.
    const r = ok(
      await s.submit({
        library: { Staged: staged(3) },
        script: [{ say: "Bigger past two." }],
      }),
    );
    assert.equal(s.record.beats[0]!.library, 1);
    assert.deepEqual(r.warnings, []);
    assert.match(
      (r.notes ?? []).join("\n"),
      /^Staged changes in b2, and b1 would not draw exactly the same with the new one: at a value its controls, drags or clocks can take, or under other part names\. So the beats before b2 keep the Staged they were committed with/,
    );
  });

  void test('"from": "start" beside a beat holds its change from the first use, every beat checked again, ids and keys as they were', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    // b2 commits a copy of its own, which b1 would show.
    ok(
      await s.submit({
        library: { Water: water({ fill: "gold" }) },
        script: [{ say: "It turns gold." }],
      }),
    );
    ok(await s.submit({ script: [{ say: "And waits." }] }));
    const before = identity(s);
    const r = ok(
      await s.submit({
        library: {
          Water: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
        },
        from: "start",
        script: [{ say: "Red all along." }],
      }),
    );
    assert.equal(r.beat, "b4");
    assert.deepEqual(r.reach, {
      components: ["Water"],
      beats: ["b1", "b2", "b3"],
    });
    assert.equal(r.notes, undefined);
    const red = water({ fill: "red" });
    assert.deepEqual(sources(s), [red, red, red, red]);
    // b1 brought Water in, so its copy is the new one; b2's gave way.
    assert.equal(s.record.beats[0]!.beat.library?.Water, red);
    assert.equal(s.record.beats[1]!.beat.library, undefined);
    assert.deepEqual(identity(s).slice(0, 3), before);
    assert.doesNotMatch(r.snapshot, /\nversions:/);
  });

  void test('"from": "start" with "library" alone changes the components and adds no beat', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    const before = identity(s).map((i) => JSON.parse(i) as object);
    const r = ok(
      await s.submit({
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
        from: "start",
      }),
    );
    assert.equal(s.record.beats.length, 2);
    assert.deepEqual(r.reach, { components: ["Water"], beats: ["b1", "b2"] });
    const gold = water({ fill: "gold" });
    assert.deepEqual(sources(s), [gold, gold]);
    // Its nodes, keys, script and lines are as they were; b1 is
    // committed again, so it takes the time of the change.
    const after = identity(s).map((i) => JSON.parse(i) as object);
    for (const [i, b] of before.entries()) {
      const { committed: _, ...was } = b as { committed: string };
      const { committed: __, ...now } = after[i] as { committed: string };
      assert.deepEqual(now, was);
    }
    // Nothing older is left, so alone it has nothing to do, and says so.
    assert.match(
      errorsOf(await s.submit({ from: "start" })),
      /^from: every beat has its components as they are now, so "from": "start" would change nothing/,
    );
  });

  void test('{"from": "start"} alone brings every beat to the current components', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    const b3 = ok(
      await s.submit({
        library: { Water: water({ fill: "gold" }) },
        script: [{ say: "Gold." }],
      }),
    );
    assert.equal(b3.notes?.length, 1);
    const r = ok(await s.submit({ from: "start" }));
    assert.deepEqual(r.reach, {
      components: ["Water"],
      beats: ["b1", "b2", "b3"],
    });
    const gold = water({ fill: "gold" });
    assert.deepEqual(sources(s), [gold, gold, gold]);
    assert.doesNotMatch(r.snapshot, /\nversions:/);
  });

  void test('"from": "start" is refused whole, naming the beat, when an earlier one would fail with the change', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    const record = JSON.stringify(s.record);
    // A drop at least 1 across, which b1's of 0.5 is not.
    const large = water().replace(
      "r: z.number().positive()",
      "r: z.number().min(1)",
    );
    const hint =
      /"from": "start" brings Water to every beat from b1, its first use, on, and each must still work with it; nothing was committed/;
    for (const call of [
      { library: { Water: large }, from: "start", script: [{ say: "Big." }] },
      { library: { Water: large }, from: "start" },
    ]) {
      const refused = errorsOf(await s.submit(call));
      assert.match(
        refused,
        /^b1, as committed: after step 2 \(add "w"\): node "w": Water: prop "r": Too small/m,
      );
      assert.match(refused, hint);
      assert.equal(JSON.stringify(s.record), record);
    }
  });

  void test('"from" takes "start" only, and never with "replace"', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    assert.match(
      errorsOf(await s.submit({ from: "b1", library: { Water: water() } })),
      /^from: "start" is its one value/,
    );
    assert.match(
      errorsOf(
        await s.submit({
          from: "start",
          replace: "b1",
          library: { Water: water() },
        }),
      ),
      /^from: "start" goes without "replace"/,
    );
    assert.match(
      errorsOf(await s.submit({ from: "start", library: { Ice: water() } })),
      /^library\.Ice: no committed beat has Ice, so "from": "start" has nowhere to bring it/,
    );
  });

  void test("a replacement that keeps an older component says so in its answer", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(
      await s.submit({
        library: { Water: water({ fill: "gold" }) },
        script: [{ say: "Gold now." }],
      }),
    );
    // As in "Double Slit": edits to b1's script keep its components.
    const r = ok(
      await s.submit({
        replace: "b1",
        edits: [{ old: "A drop.", new: "One drop." }],
      }),
    );
    assert.match(
      (r.notes ?? []).join("\n"),
      /^b1 keeps the version of Water it was committed with, older than the current one \(Water #[0-9a-f]{8}, where the current one is #[0-9a-f]{8}\): a replacement keeps its beat's components unless it sends them\. \{"replace": "b1"\} alone brings b1 to the current ones, and the beats after it; \{"from": "start"\} alone brings every beat$/,
    );
    // A bare replace brings it, and says nothing of it.
    const bare = ok(await s.submit({ replace: "b1" }));
    assert.equal(bare.notes, undefined);
    assert.deepEqual(sources(s), [
      water({ fill: "gold" }),
      water({ fill: "gold" }),
    ]);
  });
});

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/**
 * The readouts over MCP, as a model reads them: a note is told as a
 * note beside an answer that committed, and a change from the start
 * says what it brought and which beats it checked again.
 */
void suite("component edits reaching earlier beats, over MCP", () => {
  void test("a note commits, and a change from the start says what it did", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "reach-mcp", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: root, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const call = async (args: Record<string, unknown>) => {
        const r = await client.callTool({
          name: "scene_beat",
          arguments: args,
        });
        return {
          isError: r.isError === true,
          text: ((r.content ?? []) as { type: string; text?: string }[])
            .filter((c) => c.type === "text")
            .map((c) => c.text ?? "")
            .join("\n"),
        };
      };
      const first = await call({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      });
      assert.equal(first.isError, false, first.text);
      const gold = await call({
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
        script: [{ say: "Gold." }],
      });
      assert.equal(gold.isError, false, gold.text);
      assert.match(gold.text, /^ok: committed b2\./);
      assert.match(
        gold.text,
        /\nnote: Water changes in b2, and b1 would look different with the new one/,
      );
      assert.doesNotMatch(gold.text, /\nwarning:/);
      const all = await call({ from: "start" });
      assert.equal(all.isError, false, all.text);
      assert.match(
        all.text,
        /^ok: Water now holds from its first use, as if written that way from the start: b1 to b2 were checked again with it and still work; no beat was added\./,
      );
      assert.doesNotMatch(all.text, /\nversions:/);
    } finally {
      await client.close();
    }
  });
});
