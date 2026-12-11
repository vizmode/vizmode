/**
 * Series on this computer (#173), through `vizmode serve` as Claude
 * drives it: a beat's "story": {"series"} makes, joins, describes and
 * leaves one, scene_series lists, scene_series_change renames,
 * reorders, adds and removes, and the readout names the story's series. Every use that cannot be
 * is refused whole, with nothing committed or changed; what the person
 * chose stays theirs. The series live in series.json beside the
 * sessions, shared by every server process, so a second process, and
 * a conversation resumed with scene_open, find them.
 */

import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { SERIES_LIMIT, SERIES_STORY_LIMIT } from "@vizmode/core";
import { FileSeries } from "../src/series.ts";
import { tempDir } from "./temp.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const run = promisify(execFile);

interface Content {
  readonly type: string;
  readonly text?: string;
}

/** A story's first beat, named, in a series if `series` says. */
function first(title: string, series?: unknown): Record<string, unknown> {
  return {
    story: {
      title,
      description: `${title}, a test.`,
      category: "math",
      ...(series === undefined ? {} : { series }),
    },
    script: [{ say: `This is ${title}.` }, { add: { id: "a", use: "Dot" } }],
  };
}

const MORE = { script: [{ say: "And a little more." }] };

const SERIES_LINE = /^series: .*$/m;

void suite("series over MCP on this computer", () => {
  let home: string;
  let client: Client;

  const connect = async () => {
    const env: Record<string, string> = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (v !== undefined && k !== "ELEVENLABS_API_KEY") {
        env[k] = v;
      }
    }
    const c = new Client({ name: "claude-code", version: "0" });
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "--port", "0"],
        env: { ...env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "pipe",
      }),
    );
    return c;
  };
  const callOn = async (
    c: Client,
    name: string,
    args: Record<string, unknown> = {},
  ) => {
    const r = (await c.callTool({ name, arguments: args })) as {
      content: Content[];
      isError?: boolean;
    };
    return {
      text: r.content.map((x) => x.text ?? "").join("\n"),
      isError: r.isError === true,
    };
  };
  const call = (name: string, args: Record<string, unknown> = {}) =>
    callOn(client, name, args);
  const sessionOf = (text: string) => /^session: ([\w-]+)$/m.exec(text)![1]!;
  const book = async () =>
    JSON.parse(await fs.readFile(path.join(home, "series.json"), "utf8")) as {
      series: {
        id: string;
        title: string;
        description: string | null;
        titleBy: string;
        descriptionBy: string | null;
        stories: { session: string; placedBy: string }[];
      }[];
    };
  const write = async (b: unknown) =>
    fs.writeFile(path.join(home, "series.json"), JSON.stringify(b));
  /** A new story, its first beat committed; answers its session. */
  const story = async (title: string, series?: unknown) => {
    await call("scene_new");
    const r = await call("scene_beat", first(title, series));
    assert.ok(!r.isError, r.text);
    return { session: sessionOf(r.text), text: r.text };
  };

  before(async () => {
    home = await tempDir("vizmode-series-");
    client = await connect();
  });

  after(async () => {
    await client?.close();
  });

  void test("a beat makes a series, the next ones join it, and the readout says where each stands", async () => {
    const one = await story("Halves", "Fractions");
    assert.match(
      one.text,
      /^note: made a new series, "Fractions", private, with this story as its first\. Tell the user in one sentence/m,
    );
    assert.match(one.text, /^series: "Fractions" · 1 of 1, private$/m);
    // A title in any case, and a description, join the same series.
    const two = await story("Thirds", {
      title: "fractions",
      description: "A first course in fractions.",
    });
    assert.match(
      two.text,
      /^note: this story joined "Fractions" at its end\.$/m,
    );
    assert.match(two.text, /^series: "Fractions" · 2 of 2, private$/m);
    const three = await story("Quarters", "Fractions");
    assert.match(three.text, /^series: "Fractions" · 3 of 3, private$/m);
    // A later beat says it again, briefly, and asks nothing.
    const later = await call("scene_beat", MORE);
    assert.match(later.text, /^series: "Fractions" · 3 of 3, private$/m);
    assert.doesNotMatch(later.text, /^note:/m);
    const kept = (await book()).series;
    assert.equal(kept.length, 1);
    assert.equal(kept[0]!.description, "A first course in fractions.");
    assert.equal(kept[0]!.descriptionBy, "model");
    assert.match(kept[0]!.id, /^[\w-]{22}$/);
    assert.deepEqual(
      kept[0]!.stories.map((e) => e.session),
      [one.session, two.session, three.session],
    );

    // scene_series lists the series, and its stories with their names.
    const all = await call("scene_series");
    assert.match(
      all.text,
      new RegExp(
        `^- "Fractions" · 3 stories, private · id ${kept[0]!.id} ← this story is 3 of 3$`,
        "m",
      ),
    );
    const listed = await call("scene_series", { series: "Fractions" });
    assert.equal(
      listed.text,
      [
        `series: "Fractions" · 3 stories, private · id ${kept[0]!.id}`,
        "description: A first course in fractions.",
        `1. "Halves" · session ${one.session}`,
        `2. "Thirds" · session ${two.session}`,
        `3. "Quarters" · session ${three.session} ← this story`,
      ].join("\n"),
    );
    // By its id too.
    const byId = await call("scene_series", { series: kept[0]!.id });
    assert.equal(byId.text, listed.text);

    // Reordered only as a whole, each once.
    const partial = await call("scene_series_change", {
      series: "Fractions",
      order: [three.session, one.session],
    });
    assert.ok(partial.isError);
    assert.match(
      partial.text,
      /^error: order: every story of "Fractions" by its session name, each once/m,
    );
    const ordered = await call("scene_series_change", {
      series: "Fractions",
      order: [three.session, one.session, two.session],
    });
    assert.ok(!ordered.isError, ordered.text);
    assert.match(ordered.text, /^ok: Put its stories in the order given\.$/m);
    assert.match(ordered.text, /^1\. "Quarters" .* ← this story$/m);
    assert.match(
      (await call("scene_get")).text,
      /^series: "Fractions" · 1 of 3, private$/m,
    );

    // Renamed and described; the readout follows.
    const renamed = await call("scene_series_change", {
      series: "Fractions",
      title: "Fractions, from halves up",
      description: "",
    });
    assert.match(
      renamed.text,
      /^ok: Renamed it "Fractions, from halves up" and cleared its description\.$/m,
    );
    assert.match(
      (await call("scene_get")).text,
      /^series: "Fractions, from halves up" · 1 of 3, private$/m,
    );
  });

  void test("null takes a story out, the rest close up, and a series the model made by mistake leaves nothing", async () => {
    const one = await story("Tides", "Oceans by mistake");
    assert.match(one.text, /^series: "Oceans by mistake" · 1 of 1/m);
    const out = await call("scene_beat", {
      story: { series: null },
      ...MORE,
    });
    assert.ok(!out.isError, out.text);
    assert.match(out.text, /^note: this story left "Oceans by mistake"\.$/m);
    assert.match(
      out.text,
      /^note: "Oceans by mistake" had no other story, so it is gone\.$/m,
    );
    assert.doesNotMatch(out.text, SERIES_LINE);
    assert.ok(
      !(await book()).series.some((s) => s.title === "Oceans by mistake"),
    );
    // Null again, in no series, is nothing.
    const again = await call("scene_beat", {
      story: { series: null },
      ...MORE,
    });
    assert.doesNotMatch(again.text, /^(note|warning):/m);

    // "story": {"series": null}, alone, takes a story out, and the rest
    // close up.
    const a = await story("Waves 1", "Waves");
    const b = await story("Waves 2", "Waves");
    const c = await story("Waves 3", "Waves");
    await call("scene_open", { session: b.session });
    const removed = await call("scene_beat", { story: { series: null } });
    assert.equal(removed.isError, false, removed.text);
    assert.match(removed.text, /^ok: set the story's fields, as one change\./);
    assert.match(removed.text, /^note: this story left "Waves"\.$/m);
    const waves = (await book()).series.find((s) => s.title === "Waves")!;
    assert.deepEqual(
      waves.stories.map((e) => e.session),
      [a.session, c.session],
    );
    await call("scene_open", { session: c.session });
    assert.match(
      (await call("scene_get")).text,
      /^series: "Waves" · 2 of 2, private$/m,
    );
    // And the series named again puts it back, at the end.
    await call("scene_open", { session: b.session });
    const added = await call("scene_beat", { story: { series: "Waves" } });
    assert.equal(added.isError, false, added.text);
    assert.deepEqual(
      (await book()).series
        .find((s) => s.title === "Waves")!
        .stories.map((e) => e.session),
      [a.session, c.session, b.session],
    );
    // scene_series_change no longer adds or removes, and says where to.
    const old = await call("scene_series_change", {
      series: "Waves",
      add: true,
    });
    assert.ok(old.isError);
    assert.match(old.text, /\{"story": \{"series": "Title"\}\}/);
  });

  void test("what cannot be is refused whole: nothing committed, nothing changed", async () => {
    const s = await story("Refusals");
    const before = await book();
    const beats = async () =>
      (
        JSON.parse(
          await fs.readFile(
            path.join(home, "sessions", s.session, "session.json"),
            "utf8",
          ),
        ) as { beats: unknown[] }
      ).beats.length;
    const cases: [unknown, RegExp][] = [
      [
        "AbCdEfGhIjKlMnOpQrStUv",
        /^error: story\.series: no series of the user's has the id "AbCdEfGhIjKlMnOpQrStUv"; scene_series lists theirs, or give a title to make a new one$/m,
      ],
      [
        "https://vizmode.ai/series/AbCdEfGhIjKlMnOpQrStUv",
        /no series of the user's has the id "AbCdEfGhIjKlMnOpQrStUv"/,
      ],
      [7, /^error: story\.series: "a series' title or id", \{"title"/m],
      [
        { name: "x" },
        /^error: story\.series: .*"name" is not one of its keys$/m,
      ],
      [
        "   ",
        /^error: story\.series: a series' title or id; this one is empty$/m,
      ],
      [
        "x".repeat(81),
        /^error: story\.series: a series' title is at most 80 characters; this one has 81$/m,
      ],
      [
        { title: "Fine", description: "d".repeat(401) },
        /^error: story\.series\.description: at most 400 characters; this one has 401$/m,
      ],
    ];
    for (const [series, error] of cases) {
      const r = await call("scene_beat", { story: { series }, ...MORE });
      assert.ok(r.isError, JSON.stringify(series));
      assert.match(r.text, /^rejected; nothing was committed/m);
      assert.match(r.text, error, r.text);
      // A draft refuses it the same way, and makes nothing either.
      const checked = await call("scene_beat", {
        story: { series },
        ...MORE,
        draft: true,
      });
      assert.ok(checked.isError);
      assert.match(checked.text, error);
    }
    assert.equal(await beats(), 1);
    assert.deepEqual(await book(), before);

    // A draft of a good one weighs it and makes nothing.
    const fine = await call("scene_beat", {
      story: { series: "Checked only" },
      ...MORE,
      draft: true,
    });
    assert.ok(!fine.isError, fine.text);
    assert.deepEqual(await book(), before);

    // scene_series refuses a series that is not, and
    // scene_series_change what it cannot do, changing nothing.
    const unknown = await call("scene_series", { series: "No such" });
    assert.ok(unknown.isError);
    assert.match(
      unknown.text,
      /^error: series: the user has no series called "No such"; scene_series with nothing lists theirs/m,
    );
    for (const [args, error] of [
      [
        { series: "No such", title: "x" },
        /^error: series: the user has no series called "No such"; scene_series lists theirs/m,
      ],
      [{}, /^error: nothing to change: /m],
      [{ series: "Waves" }, /^error: nothing to change: /m],
      [{ title: "x" }, /^error: "series": name the series to change/m],
    ] as const) {
      const r = await call("scene_series_change", args);
      assert.ok(r.isError, JSON.stringify(args));
      assert.match(r.text, error, r.text);
    }
    assert.deepEqual(await book(), before);

    // An empty story joins on its first beat, not before.
    await call("scene_new");
    const empty = await call("scene_beat", { story: { series: "Waves" } });
    assert.ok(empty.isError);
    assert.match(
      empty.text,
      /^error: story\.series: the story has no beats, so it joins a series with its first beat/m,
    );
  });

  void test("the limits: 50 series a person, 100 stories a series", async () => {
    const kept = await book();
    const full = {
      id: "FullFullFullFullFullFu",
      title: "Full",
      description: null,
      titleBy: "model",
      descriptionBy: null,
      createdAt: "2026-12-08T00:00:00.000Z",
      updatedAt: "2026-12-08T00:00:00.000Z",
      stories: [] as { session: string; placedBy: string }[],
    };
    // Stories on disk, as a series holds only those.
    for (let i = 0; i < SERIES_STORY_LIMIT; i++) {
      const session = `full-${i}`;
      await fs.mkdir(path.join(home, "sessions", session), { recursive: true });
      await fs.writeFile(
        path.join(home, "sessions", session, "session.json"),
        JSON.stringify({ id: session, beats: [] }),
      );
      full.stories.push({ session, placedBy: "model" });
    }
    await write({ series: [...kept.series, full] });
    await call("scene_new");
    const r = await call("scene_beat", first("One too many", "Full"));
    assert.ok(r.isError);
    assert.match(
      r.text,
      /^error: story\.series: "Full" holds 100 stories, the most a series holds; start another series, or leave "series" out$/m,
    );

    const many = Array.from({ length: SERIES_LIMIT }, (_, i) => ({
      ...full,
      id: `Many${String(i).padStart(18, "0")}`,
      title: `Many ${i}`,
      stories: [],
    }));
    await write({ series: many });
    const made = await call(
      "scene_beat",
      first("One series too many", "Fresh"),
    );
    assert.ok(made.isError);
    assert.match(
      made.text,
      /^error: story\.series: the user has 50 series, the most one person keeps, so "Fresh" can't be made/m,
    );
    // Joining one of them is still fine.
    const joined = await call("scene_beat", first("Joins", "Many 3"));
    assert.ok(!joined.isError, joined.text);
    assert.match(joined.text, /^series: "Many 3" · 1 of 1, private$/m);
    await write(kept);
  });

  void test("what the person chose stays theirs", async () => {
    const mine = await story("Placed by the user", "Theirs");
    const b = await book();
    const theirs = b.series.find((s) => s.title === "Theirs")!;
    theirs.titleBy = "person";
    theirs.description = "Their own words.";
    theirs.descriptionBy = "person";
    theirs.stories = theirs.stories.map((e) => ({ ...e, placedBy: "person" }));
    await write(b);

    const moved = await call("scene_beat", {
      story: { series: "Elsewhere" },
      ...MORE,
    });
    assert.ok(!moved.isError, moved.text);
    assert.match(
      moved.text,
      /^warning: story\.series: the user put this story in "Theirs", so it stays there; leave "series" out from now on$/m,
    );
    assert.match(moved.text, /^series: "Theirs" · 1 of 1, private$/m);
    const left = await call("scene_beat", { story: { series: null }, ...MORE });
    assert.match(
      left.text,
      /the user put this story in "Theirs", so it stays there/,
    );
    const described = await call("scene_beat", {
      story: { series: { title: "Theirs", description: "The model's words." } },
      ...MORE,
    });
    assert.match(
      described.text,
      /^warning: story\.series\.description: the user wrote "Theirs"'s description, so it stays; leave "description" out from now on$/m,
    );
    const renamed = await call("scene_series_change", {
      series: "Theirs",
      title: "The model's title",
    });
    assert.match(
      renamed.text,
      /^nothing changed:\nwarning: title: the user titled this series "Theirs", so it stays$/m,
    );
    const removed = await call("scene_series_change", { remove: true });
    assert.ok(removed.isError);
    const after = (await book()).series.find((s) => s.id === theirs.id)!;
    assert.equal(after.title, "Theirs");
    assert.equal(after.description, "Their own words.");
    assert.deepEqual(
      after.stories.map((e) => e.session),
      [mine.session],
    );
  });

  void test("another process, a resumed conversation and a deleted story all see the same series", async () => {
    const a = await story("Kept 1", "Kept across processes");
    const b = await story("Kept 2", "Kept across processes");
    const other = await connect();
    try {
      const listed = await callOn(other, "scene_series", {
        series: "Kept across processes",
      });
      assert.match(listed.text, /^1\. "Kept 1"/m);
      assert.match(listed.text, /^2\. "Kept 2"/m);
      const reopened = await callOn(other, "scene_open", {
        session: a.session,
      });
      assert.match(
        reopened.text,
        /^series: "Kept across processes" · 1 of 2, private$/m,
      );
      // Two processes changing it at once lose neither change.
      await Promise.all([
        callOn(other, "scene_series_change", {
          series: "Kept across processes",
          description: "Said by the other process.",
        }),
        call("scene_new").then(() =>
          call("scene_beat", first("Kept 3", "Kept across processes")),
        ),
      ]);
    } finally {
      await other.close();
    }
    const kept = (await book()).series.find(
      (s) => s.title === "Kept across processes",
    )!;
    assert.equal(kept.description, "Said by the other process.");
    assert.equal(kept.stories.length, 3);
    // Deleting a story takes it out; the series stays.
    const deleted = await run(
      process.execPath,
      [cli, "delete", a.session, "--yes"],
      { env: { ...process.env, VIZMODE_HOME: home } },
    );
    assert.match(deleted.stdout, /^deleted /);
    const after = (await book()).series.find((s) => s.id === kept.id)!;
    assert.equal(after.stories[0]!.session, b.session);
    assert.equal(after.stories.length, 2);
    // A session removed by hand is left out as the series is read.
    await fs.rm(path.join(home, "sessions", b.session), {
      recursive: true,
      force: true,
    });
    const keeper = new FileSeries(path.join(home, "sessions"));
    const found = await keeper.find("Kept across processes");
    assert.equal(found?.count, 1);
    assert.equal(found?.stories.length, 1);
  });

  void test("many changes at once from many keepers lose none", async () => {
    const root = path.join(home, "sessions");
    const made = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        new FileSeries(root).create(`Concurrent ${i}`, null),
      ),
    );
    assert.ok(made.every((m) => m.ok));
    const titles = (await new FileSeries(root).list()).map((s) => s.title);
    for (let i = 0; i < 12; i++) {
      assert.ok(titles.includes(`Concurrent ${i}`), `Concurrent ${i}`);
    }
    const again = await new FileSeries(root).create("concurrent 3", null);
    assert.deepEqual(again, {
      ok: false,
      problem: 'the user has a series called "concurrent 3" already',
    });
  });
});
