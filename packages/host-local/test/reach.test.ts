/**
 * A component edit reaching the beats before the one that made it
 * (#187). A change none of them would show, such as a prop added with
 * a default, reaches them without a word; one they would show leaves
 * them on the version they were committed with, and a note, never a
 * warning, says so, so it never holds a checked commit. A change sent
 * with a replace of a component's first use holds from there, checking
 * every beat after it again and refusing whole if one fails; several
 * first uses go in one change set. A replacement that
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
      `Water changes in b2, and b1 would look different with the new one, so it keeps the Water it was committed with, and "w", on screen as b2 begins, switches to the new Water at its start, with no transition. To bring it to the new one too, send "reach": "story" beside the change, or, once it is committed, {"replace": "b1"} alone`,
    ]);
    assert.deepEqual(
      sources(s).map((w) => /fill: "(\w+)"/.exec(w!)?.[1]),
      ["teal", "gold"],
    );
    assert.match(
      r.snapshot,
      /\nversions: Water is older in b1 than the current one \(b2\); each beat draws as it was committed, and \{"replace": "<beat>"\} alone brings that beat and the ones after it to the current ones\n/,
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

  void test("a change sent with a replace of the component's first use holds from there, every beat checked again, ids and keys as they were", async () => {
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
        replace: "b1",
        library: {
          Water: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
        },
      }),
    );
    assert.equal(r.beat, "b1");
    assert.deepEqual(r.replaced?.later, ["b2", "b3"]);
    const red = water({ fill: "red" });
    assert.deepEqual(sources(s), [red, red, red]);
    // b1 brought Water in, so its copy is the new one; b2's gave way.
    assert.equal(s.record.beats[0]!.beat.library?.Water, red);
    assert.equal(s.record.beats[1]!.beat.library, undefined);
    // Its nodes, keys, script and lines are as they were.
    const strip = (i: string) => {
      const { committed: _, ...rest } = JSON.parse(i) as { committed: string };
      return rest;
    };
    assert.deepEqual(identity(s).map(strip), before.map(strip));
    assert.doesNotMatch(r.snapshot, /\nversions:/);
  });

  void test("components first used in different beats are changed from each one's first use in one change set", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(
      await s.submit({
        library: { Ice: water({ fill: "white" }) },
        script: [
          { say: "Ice." },
          { add: { id: "i", use: "Ice", props: { r: 0.4, at: [2, 0] } } },
        ],
      }),
    );
    const gold = water({ fill: "gold" });
    const r = ok(
      await s.submit({
        beats: [
          { replace: "b1", library: { Water: gold } },
          { replace: "b2", library: { Ice: water({ fill: "blue" }) } },
        ],
      }),
    );
    assert.equal(r.set?.did, "replaced b1; replaced b2");
    assert.deepEqual(sources(s), [gold, gold]);
    assert.equal(
      s.record.libraries[s.record.beats[1]!.library - 1]?.sources.Ice,
      water({ fill: "blue" }),
    );
  });

  void test("a change reaching back is refused whole, naming the beat, when an earlier one would fail with it", async () => {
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
    const refused = errorsOf(
      await s.submit({ replace: "b1", library: { Water: large } }),
    );
    assert.match(refused, /node "w": Water: prop "r": Too small/m);
    assert.equal(JSON.stringify(s.record), record);
  });

  void test('"from" is no key of a beat now: the reach is the beat a change is sent with', async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    assert.match(
      errorsOf(
        await s.submit({
          from: "start",
          library: { Water: water() },
          script: [{ say: "Again." }],
        }),
      ),
      /unknown key "from"/,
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
      /^b1 keeps the version of Water it was committed with, older than the current one \(Water #[0-9a-f]{8}, where the current one is #[0-9a-f]{8}\): a replacement keeps its beat's components unless it sends them\. \{"replace": "b1"\} alone brings b1 to the current ones, and the beats after it$/,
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

/** Where each beat's viewers were sent it, as "replace b1 b2" or "beat". */
function told(channel: NullChannel): string[] {
  return channel.sent.flatMap((m) =>
    m.type === "replace"
      ? [`replace ${m.entries.map((e) => e.id).join(" ")}`]
      : m.type === "beat"
        ? ["beat"]
        : [],
  );
}

const ICE = {
  add: { id: "i", use: "Ice", props: { r: 0.4, at: [2, 0] } },
};

void suite('a change with "reach": "story" (#231)', () => {
  void test("sent with a new beat, it redraws every earlier beat that has the component, ids, keys, lines and commit times as they were", async () => {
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
    const r = ok(
      await s.submit({
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
        reach: "story",
        script: [{ say: "Gold." }],
      }),
    );
    assert.equal(r.beat, "b3");
    assert.deepEqual(r.warnings, []);
    assert.deepEqual(r.notes, [
      "reach: Water as b3 has it reached b1–b2, every beat before b3 that had an older one; each was checked again with it, as if replaced, and still works",
    ]);
    const gold = water({ fill: "gold" });
    assert.deepEqual(sources(s), [gold, gold, gold]);
    // b1 brought Water in, so its own copy is the new one.
    assert.equal(s.record.beats[0]!.beat.library?.Water, gold);
    assert.deepEqual(identity(s).slice(0, 2), before);
    assert.doesNotMatch(r.snapshot, /\nversions:/);
    assert.deepEqual(told(channel), ["replace b1 b2", "beat"]);
    // Undo takes the reach back with the beat.
    ok(await s.submit({ undo: true }));
    assert.deepEqual(sources(s), [water(), water()]);
  });

  void test("sent with a replacement, it reaches the beats before as the beats after", async () => {
    const { s, channel } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    ok(await s.submit({ script: [{ say: "And waits." }] }));
    channel.sent.length = 0;
    const r = ok(
      await s.submit({
        replace: "b2",
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "red"' }] },
        },
        reach: "story",
      }),
    );
    assert.equal(r.beat, "b2");
    assert.deepEqual(r.replaced?.later, ["b3"]);
    assert.match(
      (r.notes ?? []).join("\n"),
      /^reach: Water as b2 has it reached b1, every beat before b2 that had an older one/,
    );
    const red = water({ fill: "red" });
    assert.deepEqual(sources(s), [red, red, red]);
    assert.deepEqual(told(channel), ["replace b2 b1 b3"]);
  });

  void test("sent with the library alone, it goes as the latest beat that has the component, replaced as committed", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It waits." }] }));
    const r = ok(
      await s.submit({
        library: {
          Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
        },
        reach: "story",
      }),
    );
    assert.equal(r.beat, "b2");
    assert.ok(r.replaced !== undefined);
    assert.match(
      (r.notes ?? []).join("\n"),
      /^reach: Water as b2 has it reached b1, /,
    );
    assert.equal(s.record.beats.length, 2);
    assert.deepEqual(s.record.beats[1]!.beat.script, [{ say: "It waits." }]);
    const gold = water({ fill: "gold" });
    assert.deepEqual(sources(s), [gold, gold]);
    // A component no beat has has nowhere to reach.
    assert.match(
      errorsOf(await s.submit({ library: { Ice: water() }, reach: "story" })),
      /^reach: no committed beat has Ice, so a change to it alone has nowhere to reach; send it with the beat that first uses it$/,
    );
  });

  void test("an earlier beat that fails with the new version refuses the call whole, naming the beat, node and prop", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It goes." }, { remove: "w" }] }));
    const record = JSON.stringify(s.record);
    const large = water().replace(
      "r: z.number().positive()",
      "r: z.number().min(1)",
    );
    const refused = errorsOf(
      await s.submit({
        library: { Water: large },
        reach: "story",
        script: [
          { say: "A big drop." },
          { add: { id: "big", use: "Water", props: { r: 1.2, at: [3, 0] } } },
        ],
      }),
    );
    assert.match(
      refused,
      /^b1, as committed: after step 2 \(add "w"\): node "w": Water: prop "r": Too small/m,
    );
    assert.match(
      refused,
      /\nreach: "story" brings Water as b3 has it to b1–b2, and each must still work with it, as if replaced; nothing was committed\. Change it so they do, or leave "reach" out for the change to hold from b3 on only$/,
    );
    assert.equal(JSON.stringify(s.record), record);
    // Without "reach", the change holds from b3 on, and b1 keeps its own.
    ok(
      await s.submit({
        library: { Water: large },
        script: [
          { say: "A big drop." },
          { add: { id: "big", use: "Water", props: { r: 1.2, at: [3, 0] } } },
        ],
      }),
    );
    assert.deepEqual(sources(s), [water(), water(), large]);
  });

  void test("components first used in different beats each reach from their own first use", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(
      await s.submit({
        library: { Ice: water({ fill: "white" }) },
        script: [{ say: "Ice." }, ICE],
      }),
    );
    const gold = water({ fill: "gold" });
    const blue = water({ fill: "blue" });
    ok(
      await s.submit({
        library: { Water: gold, Ice: blue },
        reach: "story",
        script: [{ say: "Both change." }],
      }),
    );
    assert.deepEqual(sources(s), [gold, gold, gold]);
    const ice = (i: number) =>
      s.record.libraries[s.record.beats[i]!.library - 1]?.sources.Ice;
    // Ice never comes into b1, which never had it.
    assert.deepEqual([ice(0), ice(1), ice(2)], [undefined, blue, blue]);
    assert.equal(s.record.beats[0]!.beat.library?.Ice, undefined);
  });

  void test("a beat that dropped the component keeps its drop, with reach or a replacement", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    ok(await s.submit({ script: [{ say: "It goes." }, { remove: "w" }] }));
    ok(
      await s.submit({
        library: { Water: null },
        script: [{ say: "Its drawing too." }],
      }),
    );
    const has = (i: number) =>
      s.library(s.record.beats[i]!.library).has("Water");
    assert.deepEqual([has(0), has(1), has(2)], [true, true, false]);
    const red = water({ fill: "red" });
    ok(await s.submit({ replace: "b1", library: { Water: red } }));
    assert.deepEqual([has(0), has(1), has(2)], [true, true, false]);
    assert.equal(s.record.beats[2]!.beat.library?.Water, null);
    // A later beat brings Water back, and reaches the beats before it
    // that have it, past the drop.
    const gold = water({ fill: "gold" });
    ok(
      await s.submit({
        library: { Water: gold },
        reach: "story",
        script: [{ say: "Back, in gold." }, DROP],
      }),
    );
    assert.deepEqual(sources(s), [gold, gold, undefined, gold]);
    assert.equal(s.record.beats[2]!.beat.library?.Water, null);
  });

  void test("a draft keeps its reach, shows it, and commits it", async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    const d = await s.draft({
      draft: true,
      library: {
        Water: { edits: [{ old: 'fill: "teal"', new: 'fill: "gold"' }] },
      },
      reach: "story",
      script: [{ say: "Gold." }],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    assert.match(
      (d.notes ?? []).join("\n"),
      /^reach: Water as b2 has it reached b1, /,
    );
    // Nothing reached the story yet.
    assert.deepEqual(sources(s), [water()]);
    assert.equal(
      s.draftShown(d.draft!.id)?.text.includes('"reach": "story"'),
      true,
    );
    const r = ok(await s.submit({ commit: d.draft!.id }));
    assert.equal(r.beat, "b2");
    const gold = water({ fill: "gold" });
    assert.deepEqual(sources(s), [gold, gold]);
    // "reach" beside a draft's id joins it.
    const e = await s.draft({
      draft: true,
      library: {
        Water: { edits: [{ old: 'fill: "gold"', new: 'fill: "red"' }] },
      },
      script: [{ say: "Red." }],
    });
    assert.ok(e.ok);
    const revised = await s.draft({ draft: e.draft!.id, reach: "story" });
    assert.ok(revised.ok, revised.ok ? "" : revised.errors.join("\n"));
    ok(await s.submit({ commit: e.draft!.id }));
    const red = water({ fill: "red" });
    assert.deepEqual(sources(s), [red, red, red]);
  });

  void test(`its own refusals: a reach but "story", no change to carry, and a list`, async () => {
    const { s } = await session();
    ok(
      await s.submit({
        library: { Water: water() },
        script: [{ say: "A drop." }, DROP],
      }),
    );
    assert.match(
      errorsOf(await s.submit({ reach: "beat", script: [{ say: "Again." }] })),
      /^reach: "story" is the one reach there is/,
    );
    assert.match(
      errorsOf(await s.submit({ reach: "story", script: [{ say: "Again." }] })),
      /^reach: "story" carries a change to a component to every beat that uses it, and this call changes none/,
    );
    assert.match(
      errorsOf(
        await s.submit({
          beats: [
            {
              library: { Water: water({ fill: "gold" }) },
              reach: "story",
              script: [{ say: "Gold." }],
            },
          ],
        }),
      ),
      /reach: "story" goes on a beat sent alone, or a \{"replace"\}, not in a "beats" list/,
    );
  });
});

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));

/**
 * The readouts over MCP, as a model reads them: a note is told as a
 * note beside an answer that committed, and a change sent with a
 * replace of the first use says which beats it checked again.
 */
void suite("component edits reaching earlier beats, over MCP", () => {
  void test("a note commits, and a change from the first use says what it did", async () => {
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
      assert.match(gold.text, /^ok: committed b2 at \d\d:\d\d:\d\d\./);
      assert.match(
        gold.text,
        /\nnote: Water changes in b2, and b1 would look different with the new one/,
      );
      assert.doesNotMatch(gold.text, /\nwarning:/);
      const all = await call({ replace: "b1" });
      assert.equal(all.isError, false, all.text);
      assert.match(
        all.text,
        /^ok: replaced b1 at \d\d:\d\d:\d\d, which keeps its id\. b2 was checked again after it and still works, and its component changes carry on into it/,
      );
      assert.doesNotMatch(all.text, /\nversions:/);
    } finally {
      await client.close();
    }
  });
});
