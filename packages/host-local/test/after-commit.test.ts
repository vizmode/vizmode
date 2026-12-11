/**
 * A change that is stored is never answered as a failure (#145). The
 * readout comes after a beat commits, so a fault while building it, or
 * in anything else after the commit, must not read as "internal error"
 * or "nothing was committed": the model would send the beat again. Each
 * part of the readout fails here on purpose (the host's `faults`), one
 * at a time, and the rest of the readout must still show, with the
 * commit said plainly and the fault said apart. Then the converse: a
 * save that fails leaves nothing of the change in memory either.
 */

import assert from "node:assert/strict";
import path from "node:path";
import { suite, test } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import type {
  Host,
  SeriesKeeper,
  SessionRecord,
  Sessions,
  ToolOptions,
} from "@vizmode/core";
import {
  AFTER_COMMIT,
  READOUT_PARTS,
  Session,
  UNREADABLE,
  registerTools,
} from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
// The sessions' folder of a home: the series are kept beside it.
const root = path.join(await tempDir("vizmode-after-"), "sessions");
let counter = 0;

/**
 * A beat that gives every part of the readout something to say: a
 * title, a category, a pronunciation, a source, an audience, params, a
 * camera, a focus, and two nodes.
 */
const BEAT = {
  story: {
    title: "Faults after the commit",
    description: "A test of what a readout does when part of it fails.",
    category: "math",
    pronounce: { VizMode: "viz mode" },
    sources: { s1: { title: "A source", by: "Someone", year: 2026 } },
    audience: "expert",
  },
  params: { k: { value: 1, min: 0, max: 2 } },
  script: [
    { say: "Two dots, one in focus." },
    {
      add: [
        { id: "a", use: "Dot", props: { at: [-1, 0] }, cite: ["s1"] },
        { id: "b", use: "Dot", props: { at: [1, 0] } },
      ],
    },
    { camera: { zoom: 1.2 } },
    { focus: ["a"] },
  ],
};

/** A host of this computer's, as `vizmode serve` makes one, with changes. */
function host(id: string, more: Partial<Host> = {}): Host {
  return {
    ...localHost({
      session: id,
      shaper,
      channel: new NullChannel(),
      root,
      tts: null,
    }),
    ...more,
  };
}

async function open(more: Partial<Host> = {}): Promise<Session> {
  const id = `f${++counter}`;
  return Session.open(id, host(id, more));
}

/** The record as stored, read back by a fresh session. */
async function stored(s: Session): Promise<SessionRecord> {
  const again = await Session.open(s.record.id, host(s.record.id));
  return again.record;
}

/** Nothing a model reads names a failure of its own or a stack frame. */
function clean(text: string): void {
  assert.doesNotMatch(text, /internal error|a bug, not your mistake/, text);
  assert.doesNotMatch(text, /nothing was committed/, text);
  assert.doesNotMatch(text, /\n\s+at |\.(ts|js):\d+/, text);
}

/** Each part, as the readout names it when it could not be built. */
const PARTS: readonly (readonly [fault: string, shown: string])[] = [
  ...READOUT_PARTS.map((p) => [p, p] as const),
  ["node a", "node a"],
  ["fold", "scene"],
  ["engine", "scene"],
  ["events", "viewer events"],
  ["story", "story"],
  ["poster", "poster"],
  ["voice", "voice"],
  ["forked from", "forked from"],
  ["category", "category"],
  ["audience", "audience"],
  ["pronounced", "pronounced"],
  ["pictures", "pictures"],
  ["sources", "sources"],
  ["versions", "versions"],
];

void suite("a committed beat is never answered as a failure", () => {
  void test("every part of the readout, failing alone, leaves the commit and the rest", async () => {
    const whole = await (await open()).submit(BEAT);
    assert.ok(whole.ok, JSON.stringify(whole));
    assert.equal(whole.faults, undefined, "no fault, none said");
    assert.doesNotMatch(whole.snapshot, new RegExp(UNREADABLE));
    for (const [fault, shown] of PARTS) {
      const s = await open({ faults: [fault] });
      const r = await s.submit(BEAT);
      assert.ok(r.ok, `${fault}: ${JSON.stringify(r)}`);
      assert.equal(r.beat, "b1", fault);
      clean(r.snapshot);
      assert.ok(
        r.snapshot.includes(`${shown}: ${UNREADABLE}`),
        `${fault}: ${r.snapshot}`,
      );
      // Where the nodes are drawn and the camera both need the drawing.
      assert.deepEqual(
        r.faults,
        fault === "drawing"
          ? ["the readout's drawing", "the readout's camera"]
          : [`the readout's ${shown}`],
        fault,
      );
      // The rest still shows: the session's name, which a resumed
      // conversation finds its scene by, and every other part's line.
      assert.match(r.snapshot, new RegExp(`^session: ${s.record.id}$`, "m"));
      const others: string[] = whole.snapshot
        .split("\n")
        .filter(
          (l: string) => !l.startsWith("session:") && !lineOf(l, shown, fault),
        );
      for (const l of others) {
        if (fault === "fold" || fault === "engine") {
          // Without the scene, the engine's parts have nothing to read.
          continue;
        }
        if (fault === "drawing" && /box |camera:|^  [ab] /.test(l)) {
          continue;
        }
        assert.ok(r.snapshot.includes(l), `${fault} lost: ${l}`);
      }
      // And the beat is committed, in memory and in the store.
      assert.equal(s.record.beats.length, 1);
      assert.equal((await stored(s)).beats.length, 1, fault);
    }
  });

  void test("the steps after a commit, failing, are said apart and never undo it", async () => {
    for (const fault of ["broadcast", "speech"] as const) {
      const s = await open({ faults: [fault] });
      const r = await s.submit(BEAT);
      assert.ok(r.ok, JSON.stringify(r));
      assert.deepEqual(r.faults, [AFTER_COMMIT[fault]]);
      assert.doesNotMatch(r.snapshot, new RegExp(UNREADABLE));
      assert.equal((await stored(s)).beats.length, 1);
    }
    // A viewer channel that really fails, made to by nothing.
    const s = await open({
      channel: {
        broadcast() {
          throw new TypeError("Cannot read properties of undefined");
        },
        viewers: () => 1,
      },
    });
    const r = await s.submit(BEAT);
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.faults, [AFTER_COMMIT.broadcast]);
    // A replacement, the same.
    const again = await s.submit({ ...BEAT, replace: "b1" });
    assert.ok(again.ok, JSON.stringify(again));
    assert.equal(again.beat, "b1");
    assert.deepEqual(again.faults, [AFTER_COMMIT.broadcast]);
    assert.equal((await stored(s)).beats.length, 1);
  });

  void test("a series that fails after the commit, or in the readout, never undoes the beat", async () => {
    // Weighed before, refused only after: the beat is stored.
    const keeper = localHost({
      session: "unused",
      shaper,
      root,
      tts: null,
    }).series!;
    /** This computer's series, but for what `over` makes fail. */
    const failing = (over: Partial<SeriesKeeper>): SeriesKeeper => ({
      list: () => keeper.list(),
      find: (name) => keeper.find(name),
      of: (story) => keeper.of(story),
      create: (title, description) => keeper.create(title, description),
      describe: (id, change) => keeper.describe(id, change),
      order: (id, stories) => keeper.order(id, stories),
      place: (story, id) => keeper.place(story, id),
      remove: (id) => keeper.remove(id),
      ...over,
    });
    const s = await open({
      series: failing({
        create: () => Promise.reject(new Error("the disk is full")),
      }),
    });
    const r = await s.submit({
      ...BEAT,
      story: { ...BEAT.story, series: "Never made" },
    });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(r.faults, [AFTER_COMMIT.series]);
    assert.equal(r.notes, undefined);
    assert.doesNotMatch(r.snapshot, /^series:/m);
    assert.equal((await stored(s)).beats.length, 1);
    // A readout that cannot read the series says so, and only that.
    const blind = await open({
      series: failing({ of: () => Promise.reject(new Error("unreadable")) }),
    });
    const b = await blind.submit(BEAT);
    assert.ok(b.ok, JSON.stringify(b));
    assert.match(b.snapshot, new RegExp(`^series: ${UNREADABLE}$`, "m"));
    assert.deepEqual(b.faults, ["the readout's series"]);
    assert.match(b.snapshot, /^story: "Faults after the commit"/m);
  });

  void test("a readout that fails as a whole still answers that the beat committed", async () => {
    // A host whose faults cannot even be read, once the beat is stored:
    // every guard around the readout's parts is passed by.
    let saved = 0;
    const base = host(`f${++counter}`);
    const s = await Session.open(
      `f${counter}`,
      new Proxy(base, {
        get(target, key, receiver) {
          // One save stores the beat and its story together (#149).
          if (key === "faults" && saved > 0) {
            throw new Error("the host broke after the commit");
          }
          if (key === "store") {
            const store = target.store;
            return {
              ...store,
              load: () => store.load(),
              save: async (r: SessionRecord) => {
                await store.save(r);
                saved++;
              },
              readEvents: () => store.readEvents(),
              appendEvent: (e: never) => store.appendEvent(e),
              getAsset: (k: string) => store.getAsset(k),
              putAsset: (k: string, b: Uint8Array, t: string) =>
                store.putAsset(k, b, t),
              clearEvents: () => store.clearEvents(),
            };
          }
          return Reflect.get(target, key, receiver) as unknown;
        },
      }),
    );
    const r = await s.submit(BEAT);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.beat, "b1");
    clean(r.snapshot);
    assert.match(r.snapshot, new RegExp(`^session: ${s.record.id}$`, "m"));
    assert.ok((r.faults ?? []).length > 0);
  });

  void test("a beat whose save fails is not committed, in the store or in memory", async () => {
    /** Which save fails: the one that would store the change tried. */
    let fails: (r: SessionRecord) => boolean = () => false;
    const id = `f${++counter}`;
    const base = host(id);
    const s = await Session.open(id, {
      ...base,
      store: {
        ...base.store,
        load: () => base.store.load(),
        save: async (r: SessionRecord) => {
          if (fails(r)) {
            throw new Error("disk full");
          }
          await base.store.save(r);
        },
        readEvents: () => base.store.readEvents(),
        appendEvent: (e) => base.store.appendEvent(e),
        getAsset: (k) => base.store.getAsset(k),
        putAsset: (k, b, t) => base.store.putAsset(k, b, t),
        clearEvents: () => base.store.clearEvents(),
      },
    });
    fails = (r) => r.beats.length > 0;
    const r = await s.submit(BEAT);
    assert.equal(r.ok, false, "said as a failure, which it is");
    assert.equal(s.record.beats.length, 0, "and nothing of it in memory");
    assert.match(await s.snapshot(), /empty session: no beats yet/);
    fails = () => false;
    const first = await s.submit(BEAT);
    assert.ok(first.ok && first.beat === "b1", JSON.stringify(first));
    // A replacement and a removal whose saves fail leave b1 as it was.
    const was = JSON.stringify(s.record.beats);
    fails = (r) => r.beats[0]?.lines[0]?.text === "Not stored.";
    const replaced = await s.submit({
      ...BEAT,
      replace: "b1",
      script: [{ say: "Not stored." }],
    });
    assert.equal(replaced.ok, false);
    assert.equal(JSON.stringify(s.record.beats), was);
    fails = (r) => r.beats.length === 0;
    const removed = await s.remove("b1");
    assert.equal(removed.ok, false);
    assert.equal(JSON.stringify(s.record.beats), was);
    await assert.rejects(s.reset());
    assert.equal(JSON.stringify(s.record.beats), was, "nor a reset");
    fails = () => false;
    assert.equal((await stored(s)).beats.length, 1);
  });

  void test("a removal and a reset that are stored say so, whatever fails after", async () => {
    const s = await open({ faults: ["broadcast", "params"] });
    assert.ok((await s.submit(BEAT)).ok);
    const removed = await s.remove("b1");
    assert.ok(removed.ok, JSON.stringify(removed));
    assert.deepEqual(removed.faults, [
      AFTER_COMMIT.broadcast,
      "the readout's params",
    ]);
    assert.equal((await stored(s)).beats.length, 0);
    assert.ok((await s.submit(BEAT)).ok);
    const reset = await open({ faults: ["broadcast", "clear events"] });
    assert.ok((await reset.submit(BEAT)).ok);
    const r = await reset.reset();
    assert.deepEqual(r.faults, [
      AFTER_COMMIT["clear events"],
      AFTER_COMMIT.broadcast,
    ]);
    assert.equal((await stored(reset)).beats.length, 0);
  });
});

/** Whether a line of the whole readout is the one a faulted part gave. */
function lineOf(line: string, shown: string, fault: string): boolean {
  if (shown === "nodes" || fault === "node a") {
    return (
      /^nodes |^  a /.test(line) || (shown === "nodes" && /^  b /.test(line))
    );
  }
  if (shown === "story") {
    return line.startsWith("story:");
  }
  if (shown === "viewer events") {
    return false;
  }
  return line.startsWith(`${shown}:`) || line.startsWith(`${shown} `);
}

void suite("the tools say a stored change is stored", () => {
  /** scene_* over MCP, in this process, on the session given. */
  async function connect(
    s: Session,
    options: Partial<ToolOptions> = {},
    start?: () => Promise<Session>,
  ): Promise<Client> {
    const server = new McpServer({ name: "vizmode", version: "0" });
    let current = s;
    const sessions: Sessions = {
      get current() {
        return current;
      },
      open: () => Promise.resolve(null),
      start: async () => {
        current = await (start ?? (() => open()))();
        return { session: current };
      },
    };
    registerTools(server, sessions, {
      viewerUrl: (id) => `http://localhost/s/${id}`,
      ...options,
    });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await server.connect(a);
    const client = new Client({ name: "test", version: "0" });
    await client.connect(b);
    return client;
  }

  async function call(
    client: Client,
    name: string,
    args: Record<string, unknown> = {},
  ): Promise<{ text: string; isError: boolean }> {
    const r = (await client.callTool({ name, arguments: args })) as {
      content: { type: string; text?: string }[];
      isError?: boolean;
    };
    return {
      text: r.content.map((c) => c.text ?? "").join("\n"),
      isError: r.isError === true,
    };
  }

  void test("scene_beat: committed, with the fault said apart and the readout's rest", async () => {
    const s = await open({ faults: ["params"] });
    const client = await connect(s);
    const r = await call(client, "scene_beat", BEAT);
    assert.equal(r.isError, false, r.text);
    clean(r.text);
    assert.match(r.text, /^ok: committed b1\./);
    assert.ok(
      r.text.includes(
        "note: b1 is committed, but after that VizMode failed at the readout's params. That is a fault in VizMode, not in the beat: do not send it again. scene_get reads the scene, and scene_feedback reports the fault.",
      ),
      r.text,
    );
    assert.ok(r.text.includes(`params: ${UNREADABLE}`));
    assert.match(r.text, /^nodes \(in draw order/m);
  });

  void test("scene_beat: an answer that cannot be built still says the beat committed", async () => {
    const s = await open();
    const client = await connect(s, {
      viewerUrl: () => {
        throw new TypeError("Cannot read properties of undefined");
      },
    });
    const r = await call(client, "scene_beat", BEAT);
    assert.equal(r.isError, false, r.text);
    clean(r.text);
    assert.equal(
      r.text,
      `ok: b1 is committed, but its answer could not be built, a fault in VizMode, not in the beat: do not send it again. scene_get reads the scene, and scene_feedback reports the fault.\n\nsession: ${s.record.id}`,
    );
    assert.equal((await stored(s)).beats.length, 1);
  });

  void test("scene_remove_beat and scene_reset: stored, and the fault said apart", async () => {
    const s = await open({ faults: ["broadcast"] });
    const client = await connect(s);
    assert.equal((await call(client, "scene_beat", BEAT)).isError, false);
    const removed = await call(client, "scene_remove_beat", { beat: "b1" });
    assert.equal(removed.isError, false, removed.text);
    clean(removed.text);
    assert.match(removed.text, /^ok: removed b1;/);
    assert.ok(
      removed.text.includes(
        `note: b1 is removed, but after that VizMode failed at ${AFTER_COMMIT.broadcast}.`,
      ),
      removed.text,
    );
    assert.equal((await call(client, "scene_beat", BEAT)).isError, false);
    const reset = await call(client, "scene_reset");
    assert.equal(reset.isError, false, reset.text);
    assert.ok(
      reset.text.includes(
        `note: the reset is stored, but after it VizMode failed at ${AFTER_COMMIT.broadcast}. That is a fault in VizMode: do not reset again.`,
      ),
      reset.text,
    );
  });

  void test("scene_new: a story made is said to be made, whatever its answer meets", async () => {
    const s = await open();
    let made: Session | undefined;
    const client = await connect(
      s,
      {
        viewsRender: () => {
          throw new TypeError("Cannot read properties of undefined");
        },
      },
      async () => (made = await open()),
    );
    const r = await call(client, "scene_new");
    assert.equal(r.isError, false, r.text);
    clean(r.text);
    assert.ok(made !== undefined);
    assert.equal(
      r.text,
      `ok: a new story is made, and this conversation is on it, but its answer could not be built, a fault in VizMode. Do not call scene_new again; scene_get reads the story.\n\nsession: ${made.record.id}`,
    );
  });

  void test("scene_feedback: a report that could not be kept says so, in words", async () => {
    const s = await open({
      feedback: {
        record: () => Promise.reject(new Error("EACCES: /x/feedback.jsonl")),
      },
    });
    const client = await connect(s);
    const r = await call(client, "scene_feedback", { message: "a report" });
    assert.equal(r.isError, true);
    clean(r.text);
    assert.doesNotMatch(r.text, /EACCES/);
    assert.match(r.text, /^the report could not be kept, a fault in VizMode/);
  });
});
