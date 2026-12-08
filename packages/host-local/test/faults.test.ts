/**
 * VizMode's own failures, said to the model (#149). A failure before a
 * commit reads as a sentence: what failed, that nothing was committed,
 * that the fault is VizMode's, and what to do. Its stack goes to the
 * server's error log (Host.fault), and no tool's answer ever carries a
 * stack frame or a source position, whatever is thrown inside it. And
 * a beat whose save fails takes its story with it: the title, the
 * description, the category and the rest are stored with the beat as
 * one change, or not at all.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { suite, test } from "node:test";
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { McpServer } from "@modelcontextprotocol/server";
import type { Host, SessionRecord, Sessions } from "@vizmode/core";
import {
  DESCRIPTION_BUDGET,
  RESET_FAILED,
  STACK_FRAME,
  Session,
  escaped,
  failedBefore,
  guardTools,
  registerShowTool,
  registerTools,
  registerViewTools,
  toModel,
  withoutFrames,
} from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { NullChannel, localHost } from "../src/host.ts";

const shaper = await loadShaper();
const root = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-faults-"));
let counter = 0;

/** What a model must never read: a stack frame or a source position. */
const FRAMES = /\.(?:js|ts):\d|^\s*at\s/m;

/** An error as a crash inside VizMode throws one, frames and all. */
function crash(kind: "type" | "plain" = "type"): Error {
  const err =
    kind === "type"
      ? new TypeError("Cannot read properties of undefined (reading 'end')")
      : new Error(
          "the engine went away\n    at fold (/app/packages/core/src/session.ts:120:7)",
        );
  err.stack = `${err.name}: ${err.message}\n    at Session.#plan (file:///app/packages/core/src/session.ts:1180:22)\n    at async Session.submit (file:///app/dist/core.js:3:9)`;
  return err;
}

const BEAT = {
  story: {
    title: "A story that was never stored",
    description: "What a failed save must not leave behind.",
    category: "math",
    pronounce: { dots: "dahts" },
    sources: { s1: { title: "A source", by: "Someone", year: 2026 } },
    audience: "expert",
    poster: { at: "end" },
  },
  library: { Mark: mark(0.3) },
  script: [
    { say: "Two dots." },
    {
      add: [
        { id: "a", use: "Dot", props: { at: [-1, 0] }, cite: ["s1"] },
        { id: "b", use: "Dot", props: { at: [1, 0] } },
        { id: "m", use: "Mark" },
      ],
    },
  ],
};

/** A component of the story's own, a circle of radius `r`. */
function mark(r: number): string {
  return `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => circle(${r}) });`;
}

/** A local host, as `vizmode serve` makes one, with its error log kept. */
function host(
  id: string,
  more: Partial<Host> = {},
): { host: Host; errors: string[] } {
  const errors: string[] = [];
  return {
    errors,
    host: {
      ...localHost({
        session: id,
        shaper,
        channel: new NullChannel(),
        root,
        tts: null,
        fault: (line) => errors.push(line),
      }),
      ...more,
    },
  };
}

/** A session whose store fails the saves `fails` picks, and every save it tried. */
async function failing(): Promise<{
  s: Session;
  fails: { when: (r: SessionRecord) => boolean };
  tried: SessionRecord[];
  errors: string[];
}> {
  const id = `f${++counter}`;
  const fails = { when: (_: SessionRecord) => false };
  const tried: SessionRecord[] = [];
  const { host: base, errors } = host(id);
  const s = await Session.open(id, {
    ...base,
    store: {
      ...base.store,
      load: () => base.store.load(),
      save: async (r: SessionRecord) => {
        tried.push(structuredClone(r));
        if (fails.when(r)) {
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
  return { s, fails, tried, errors };
}

/** The record as stored, read back by a fresh session. */
async function stored(id: string): Promise<SessionRecord> {
  return (await Session.open(id, host(id).host)).record;
}

/** The story's own fields, as a record holds them. */
function story(r: SessionRecord): unknown {
  return {
    title: r.title,
    description: r.description,
    category: r.category,
    pronounce: r.pronounce,
    sources: r.sources,
    confidence: r.confidence,
    sourcesCard: r.sourcesCard,
    audience: r.audience,
    poster: r.poster,
    libraries: r.libraries.length,
    beats: r.beats.map((b) => ({ ...b })),
  };
}

void suite("a fault before a commit is said in words (#149)", () => {
  void test("a crash while checking a beat: a sentence for the model, the stack on the error log", async () => {
    const id = `f${++counter}`;
    const { host: base, errors } = host(id);
    // An engine that crashes as the beat is validated.
    const engine = new Proxy(base.engine, {
      get(target, key, receiver) {
        if (key === "validate") {
          return () => Promise.reject(crash());
        }
        const value: unknown = Reflect.get(target, key, receiver);
        return typeof value === "function"
          ? (value as (...args: unknown[]) => unknown).bind(target)
          : value;
      },
    });
    const s = await Session.open(id, { ...base, engine });
    for (const how of ["submit", "check"] as const) {
      const r = how === "submit" ? await s.submit(BEAT) : await s.check(BEAT);
      assert.equal(r.ok, false, how);
      assert.ok(!r.ok && r.fault === true, how);
      assert.deepEqual(r.errors, [failedBefore(how, false)], how);
      assert.doesNotMatch(r.errors.join("\n"), FRAMES, how);
      assert.doesNotMatch(r.errors.join("\n"), /Cannot read properties/, how);
    }
    assert.equal(s.record.beats.length, 0);
    assert.equal(s.record.title, undefined, "nothing of the story either");
    // The stack, every frame of it, is on the error log.
    assert.equal(errors.length, 2, errors.join("\n---\n"));
    for (const line of errors) {
      assert.match(line, new RegExp(`^fault in ${id}: (submit|check): `));
      assert.match(line, /at Session\.#plan \(file:.*session\.ts:1180:22\)/);
    }
  });

  void test("a save that fails: said as not stored, and to send it once more", async () => {
    const { s, fails, errors } = await failing();
    fails.when = (r) => r.beats.length > 0;
    const r = await s.submit(BEAT);
    assert.ok(!r.ok && r.fault === true, JSON.stringify(r));
    assert.deepEqual(r.errors, [failedBefore("submit", true)]);
    assert.match(errors.join("\n"), /caused by: Error: disk full/);
    fails.when = () => false;
    assert.ok((await s.submit(BEAT)).ok, "the same beat, sent again, commits");
    fails.when = () => true;
    const removed = await s.remove("b1");
    assert.ok(!removed.ok && removed.fault === true);
    assert.deepEqual(removed.errors, [failedBefore("remove", true, "b1")]);
  });

  void test("every sentence is plain, and within the budget", () => {
    const sentences = [
      failedBefore("submit", false),
      failedBefore("submit", true),
      failedBefore("check", false),
      failedBefore("remove", false, "b3"),
      failedBefore("remove", true, "b3"),
      RESET_FAILED,
      escaped("scene_frame"),
      toModel(crash(), "drawing the frame", undefined),
    ];
    for (const s of sentences) {
      assert.ok(s.length <= DESCRIPTION_BUDGET, `${s.length}: ${s}`);
      assert.doesNotMatch(s, FRAMES, s);
      assert.match(s, /fault in VizMode/, s);
    }
    // A verdict written for the model keeps its words, not its frames.
    assert.equal(
      toModel(crash("plain"), "drawing the frame", undefined),
      "the engine went away",
    );
    assert.equal(withoutFrames("no beat b9"), "no beat b9");
  });
});

void suite("no tool's answer carries a stack frame (#149)", () => {
  /** Arguments a tool's input schema takes, so the call reaches it. */
  function argsFor(schema: {
    properties?: Record<string, { type?: unknown; enum?: unknown[] }>;
    required?: string[];
  }): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const name of schema.required ?? []) {
      const p = schema.properties?.[name] ?? {};
      out[name] =
        p.enum?.[0] ??
        (p.type === "number" || p.type === "integer"
          ? 1
          : p.type === "boolean"
            ? true
            : p.type === "array"
              ? []
              : p.type === "object"
                ? {}
                : "b1");
    }
    return out;
  }

  for (const kind of ["type", "plain"] as const) {
    void test(`every tool, with a session that throws ${kind === "type" ? "a TypeError" : "an Error with frames in its message"} at every touch`, async () => {
      const errors: string[] = [];
      let touched = 0;
      // Every property of the session, and of what it holds, throws.
      const throwing: Session = new Proxy({} as Session, {
        get() {
          touched++;
          throw crash(kind);
        },
      });
      const sessions: Sessions = {
        get current() {
          return throwing;
        },
        open: () => {
          touched++;
          return Promise.reject(crash(kind));
        },
        start: () => {
          touched++;
          return Promise.reject(crash(kind));
        },
      };
      const server = new McpServer({ name: "vizmode", version: "0" });
      guardTools(server, (line) => errors.push(line));
      registerTools(server, sessions, {
        viewerUrl: (id) => `http://localhost/s/${id}`,
        exportStory: () => Promise.reject(crash(kind)),
      });
      registerShowTool(server, sessions, "ui://vizmode/scene");
      registerViewTools(server, sessions, () => {
        throw crash(kind);
      });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const client = new Client({ name: "test", version: "0" });
      await client.connect(b);
      const { tools } = await client.listTools();
      assert.ok(tools.length >= 15, tools.map((t) => t.name).join(", "));
      const reached: string[] = [];
      for (const tool of tools) {
        const before = touched;
        const r = (await client.callTool({
          name: tool.name,
          arguments: {
            ...argsFor(tool.inputSchema as never),
            ...(tool.name === "scene_beat" || tool.name === "scene_check"
              ? { script: [{ say: "A line." }] }
              : {}),
          },
        })) as { content: { type: string; text?: string }[] };
        const said = r.content.map((c) => c.text ?? "").join("\n");
        assert.doesNotMatch(said, FRAMES, `${tool.name}: ${said}`);
        if (kind === "type") {
          assert.doesNotMatch(said, /Cannot read properties/, tool.name);
        }
        if (touched > before) {
          reached.push(tool.name);
        }
      }
      // The calls reached the tools, past their input schemas: every
      // tool met the crash.
      assert.deepEqual(
        tools.map((t) => t.name).filter((n) => !reached.includes(n)),
        [],
      );
      // And every escape left its stack on the error log.
      assert.ok(errors.length > 0);
      for (const line of errors) {
        assert.match(line, /session\.ts:1180:22/, line);
      }
      await client.close();
    });
  }
});

void suite(
  "a beat's story is stored with the beat, or not at all (#149)",
  () => {
    void test("a first beat whose save fails leaves no title, in memory or stored", async () => {
      const { s, fails, tried } = await failing();
      const before = story(s.record);
      fails.when = (r) => r.beats.length > 0 || r.title !== undefined;
      const r = await s.submit(BEAT);
      assert.equal(r.ok, false, JSON.stringify(r));
      assert.deepEqual(story(s.record), before, "nothing of it in memory");
      assert.ok(
        tried.every((t) => t.title === undefined || t.beats.length > 0),
        "the title was only ever saved with its beat",
      );
      fails.when = () => false;
      const kept = await stored(s.record.id);
      assert.equal(kept.title, undefined, "nor stored");
      assert.equal(kept.beats.length, 0);
      assert.match(await s.snapshot(), /story: untitled/);
      // Sent again, it commits, story and all, in one save.
      const saves = tried.length;
      const again = await s.submit(BEAT);
      assert.ok(again.ok, JSON.stringify(again));
      assert.equal(
        tried.length - saves,
        1,
        "one save for the beat and its story",
      );
      const now = await stored(s.record.id);
      assert.equal(now.title, BEAT.story.title);
      assert.equal(now.category?.id, "math");
      assert.equal(now.beats.length, 1);
    });

    void test("a replacement whose save fails leaves the story, and the lines' audio, as they were", async () => {
      const { s, fails } = await failing();
      const first = await s.submit(BEAT);
      assert.ok(first.ok, JSON.stringify(first));
      // As if its narration had been spoken.
      const line = s.record.beats[0]!.lines[0]!;
      line.audio = "audio-key";
      const before = story(s.record);
      fails.when = () => true;
      const r = await s.submit({
        ...BEAT,
        replace: "b1",
        story: {
          title: "Another title",
          description: "Another description.",
          category: "science",
          // Each takes the line's audio, to be spoken again.
          pronounce: { dots: "dots" },
          audience: "child",
          sources: { s2: { title: "Another", by: "Else", year: 2025 } },
          confidence: "contested",
          // Restamps every beat.
          sourcesCard: true,
          poster: { at: "start" },
        },
        library: { Mark: mark(0.4) },
      });
      assert.equal(r.ok, false, JSON.stringify(r));
      assert.deepEqual(story(s.record), before);
      assert.equal(line.audio, "audio-key", "the line keeps its audio");
      assert.equal(s.record.beats[0]!.lines[0], line, "the same line");
      fails.when = () => false;
      const kept = await stored(s.record.id);
      assert.equal(kept.title, BEAT.story.title);
      assert.equal(kept.audience, "expert");
    });

    void test("a category the person chose, not stored, is not chosen", async () => {
      const { s, fails } = await failing();
      assert.ok((await s.submit(BEAT)).ok);
      fails.when = () => true;
      await assert.rejects(s.setCategory("history"));
      assert.deepEqual(s.record.category, { id: "math", by: "model" });
    });

    void test("a name the person gave, not stored, is not given", async () => {
      const { s, fails } = await failing();
      assert.ok((await s.submit(BEAT)).ok);
      const before = story(s.record);
      fails.when = () => true;
      await assert.rejects(
        s.rename({ title: "Theirs", description: "" }),
        /disk full/,
      );
      assert.deepEqual(story(s.record), before);
      assert.equal(s.record.named, undefined);
    });

    void test("scene_beat and scene_reset say a save that failed in words", async () => {
      const { s, fails } = await failing();
      const server = new McpServer({ name: "vizmode", version: "0" });
      const sessions: Sessions = {
        current: s,
        open: () => Promise.resolve(null),
        start: () => Promise.resolve({ session: s }),
      };
      registerTools(server, sessions, { viewerUrl: (id) => id });
      const [a, b] = InMemoryTransport.createLinkedPair();
      await server.connect(a);
      const client = new Client({ name: "test", version: "0" });
      await client.connect(b);
      const call = async (name: string, args: Record<string, unknown> = {}) => {
        const r = (await client.callTool({ name, arguments: args })) as {
          content: { text?: string }[];
          isError?: boolean;
        };
        return { text: r.content.map((c) => c.text ?? "").join("\n"), r };
      };
      fails.when = () => true;
      const beat = await call("scene_beat", BEAT);
      assert.equal(beat.r.isError, true);
      assert.equal(beat.text, failedBefore("submit", true));
      fails.when = () => false;
      assert.equal((await call("scene_beat", BEAT)).r.isError, undefined);
      fails.when = () => true;
      const reset = await call("scene_reset");
      assert.equal(reset.text, RESET_FAILED);
      assert.equal(s.record.beats.length, 1);
      await client.close();
    });
  },
);

// The patterns agree: what the tools strip is what the tests forbid.
void test("STACK_FRAME finds what a stack holds", () => {
  for (const line of crash().stack!.split("\n").slice(1)) {
    assert.match(line, STACK_FRAME, line);
  }
  assert.doesNotMatch("at 0.5 s the dot moves", STACK_FRAME);
});
