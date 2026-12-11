/**
 * A story's data on the hosted service, in workerd (#200): JSON a beat
 * sends beside "library", stored by its content in the asset store as
 * pictures are, held by the story, and imported by its components as
 * "data:coasts" in the engine's isolate; carried by the viewer's state,
 * the exported page and the shared content; carried with a component
 * into a new story by scene_new; and a file's path refused, since this
 * server is not the person's computer.
 *
 * Captions only, so nothing is voiced; the network guard refuses
 * anything that leaves the machine, and each test checks nothing did.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import type { StoryContent } from "@vizmode/core/story";
import type { Outcome, StoryView } from "@vizmode/site/contract";
import { rowsOf, stateOf } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  MCP,
  afterPrepared,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

const COAST = (fill: string, name = "coasts") => `
import coasts from "data:${name}";
import { component, z, polygon } from "vizmode";
export default component({
  props: z.object({}),
  render: () => coasts.map((c, i) => polygon(c, { key: "c" + i, fill: "${fill}" })),
});`;

const ISLANDS = [
  [
    [-3, -1],
    [-1, -1.5],
    [-0.5, 1],
    [-2.5, 1.5],
  ],
  [
    [1, -1],
    [3, -0.5],
    [2, 1.5],
  ],
];
const GROWN = ISLANDS.map((c) => c.map(([x, y]) => [x! * 2, y! * 2]));

const FIRST = {
  story: {
    title: "Two islands",
    description: "A coastline drawn from the story's data.",
    category: "science",
  },
  script: [
    { say: "Two islands." },
    { add: { id: "map", use: "Coast", props: {} } },
  ],
  library: { Coast: COAST("teal") },
  data: { coasts: ISLANDS },
};

/** Where the readout says the map is drawn. */
const box = (readout: string) => /^ {2}map .* box (\S+)/m.exec(readout)?.[1];

/** The JSON a served version's data module carries, as JSON.parse reads it. */
const carried = (code: string | undefined): unknown =>
  JSON.parse(
    JSON.parse(
      /JSON\.parse\(("(?:[^"\\]|\\.)*")\)/.exec(code ?? "")?.[1] ?? '""',
    ) as string,
  );

void suite(
  "a story's data on the hosted service",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };
    let ada: Person;
    /** The first test's story, whose latest beat holds GROWN. */
    let islands: string | undefined;

    const raw = (method: string, ...args: unknown[]) =>
      s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await raw(method, ...args);
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_TTS: "" } });
      const p = await person(s, "ada.data@example.com", true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      ada = { ...p, id: token.split(".")[0]! };
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("is stored by its content, held by the story, imported by its components, and leaves with it", async () => {
      const r = await call(ada.client, "scene_beat", FIRST);
      assert.equal(r.isError, false, r.text);
      const id = sessionOf(r.text);
      islands = id;
      assert.match(
        r.text,
        /^data \(import "data:<name>"\): coasts 67 B #[0-9a-f]{6}$/m,
      );
      assert.equal(box(r.text), "-3,-1.5..3,1.5");
      // The story's record names the key; the asset store holds the
      // JSON, and the story holds the key as its own (media-sql.ts).
      const [library] = await rowsOf(
        s,
        "StoryDomain",
        id,
        "SELECT sources FROM Library WHERE version = 1",
      );
      const key = (
        JSON.parse(String(library!["sources"])) as Record<string, string>
      )["data:coasts"]!;
      assert.match(key, /^data-[0-9a-f]{20}\.json$/);
      const held = await rowsOf(
        s,
        "StoryDomain",
        id,
        `SELECT key FROM Asset WHERE key = '${key}'`,
      );
      assert.equal(held.length, 1, "held by the story");

      // A viewer's state carries the JSON, not the key.
      await viewPage(ada.browser, `/s/${id}`);
      const state = await stateOf(ada.browser, id);
      const served = state.libraries[0] as { compiled: Record<string, string> };
      assert.deepEqual(carried(served.compiled["data:coasts"]), ISLANDS);

      // Sent again, it replaces it from that beat on; the first beat
      // keeps its own.
      const grown = await call(ada.client, "scene_beat", {
        session: id,
        script: [{ say: "Grown." }],
        data: { coasts: GROWN },
      });
      assert.equal(grown.isError, false, grown.text);
      assert.equal(box(grown.text), "-6,-3..6,3");
      assert.match(grown.text, /b1 would look different with the new one/);
      const versions = (await stateOf(ada.browser, id)).libraries as {
        version: number;
        compiled: Record<string, string>;
      }[];
      assert.deepEqual(carried(versions[0]!.compiled["data:coasts"]), ISLANDS);
      assert.deepEqual(carried(versions[1]!.compiled["data:coasts"]), GROWN);

      // The exported page carries it.
      const exported = await call(ada.client, "scene_export", { session: id });
      assert.equal(exported.isError, false, exported.text);
      const html = await (
        await ada.browser.request(`${MCP}/api/sessions/${id}/export.html`)
      ).text();
      assert.ok(
        html.includes(JSON.stringify(JSON.stringify(GROWN)).slice(1, 30)),
        "the page holds the data",
      );

      // Shared, its content carries it, for every player and poster.
      const shared = await stories<Outcome>("share", ada.id, id);
      assert.ok(shared.ok, JSON.stringify(shared));
      const page = shared.story.share!.shareId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "shared" && view.revision !== null);
      const content = (await (
        await raw("revision", page, view.revision, "story")
      ).json()) as StoryContent;
      assert.deepEqual(
        carried(content.libraries.at(-1)!.compiled["data:coasts"]),
        GROWN,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("drafts hold it, an import it lacks is named, null removes it, and a file's path is refused", async () => {
      const made = await call(ada.client, "scene_new", {});
      assert.equal(made.isError, false, made.text);
      const id = sessionOf(made.text);
      const first = await call(ada.client, "scene_beat", {
        ...FIRST,
        session: id,
        draft: true,
      });
      assert.equal(first.isError, false, first.text);
      const draft = /"commit": "(d[0-9a-f]+)"/.exec(first.text)?.[1];
      assert.ok(draft !== undefined, first.text);
      // Beside the draft's id, it joins the draft's own.
      const revised = await call(ada.client, "scene_beat", {
        session: id,
        draft,
        data: { coasts: GROWN },
      });
      assert.equal(revised.isError, false, revised.text);
      const committed = await call(ada.client, "scene_beat", {
        session: id,
        commit: draft,
      });
      assert.equal(committed.isError, false, committed.text);
      assert.equal(box(committed.text), "-6,-3..6,3");

      const rivers = await call(ada.client, "scene_beat", {
        session: id,
        script: [{ say: "Rivers." }],
        library: { Rivers: COAST("navy", "rivers") },
      });
      assert.equal(rivers.isError, true);
      assert.match(
        rivers.text,
        /library Rivers: imports "data:rivers", but the story holds no data "rivers" \(the story's data: coasts\)/,
      );
      const gone = await call(ada.client, "scene_beat", {
        session: id,
        script: [{ say: "Gone?" }],
        data: { coasts: null },
      });
      assert.equal(gone.isError, true);
      assert.match(
        gone.text,
        /library Coast: imports "data:coasts", but the story holds no data "coasts"/,
      );

      const file = await call(ada.client, "scene_beat", {
        session: id,
        script: [{ say: "From a file." }],
        data: { coasts: { file: "/Users/ada/coasts.json" } },
      });
      assert.equal(file.isError, true);
      assert.match(
        file.text,
        /data\.coasts: this server can't read your computer, so it can't read \/Users\/ada\/coasts\.json; send the JSON itself/,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("comes with a component scene_new carries into a new story", async () => {
      assert.ok(islands !== undefined, "the first test made its story");
      const carried = await call(ada.client, "scene_new", {
        library: ["Coast"],
        session: islands,
      });
      assert.equal(carried.isError, false, carried.text);
      assert.match(
        carried.text,
        new RegExp(
          `^ok: a new story, empty, with 1 component and 1 data set from "Two islands" \\(${islands}\\): Coast, with data "coasts", which it uses\\. They are carried: `,
        ),
      );
      // The readout's components line names the component alone.
      assert.match(
        carried.text,
        /^components: Coast carried from the story before\. /m,
      );
      const fresh = sessionOf(carried.text);
      assert.notEqual(fresh, islands);
      // Its first beat draws with them: the data as the story it came from
      // holds it now, GROWN.
      const drawn = await call(ada.client, "scene_beat", {
        session: fresh,
        script: [
          { say: "The islands again." },
          { add: { id: "map", use: "Coast", props: {} } },
        ],
      });
      assert.equal(drawn.isError, false, drawn.text);
      assert.equal(box(drawn.text), "-6,-3..6,3");
      assert.match(
        drawn.text,
        /^data \(import "data:<name>"\): coasts \d+ B #[0-9a-f]{6}$/m,
      );
      // Held by the new story too, by the same key.
      const [library] = await rowsOf(
        s,
        "StoryDomain",
        fresh,
        "SELECT sources FROM Library WHERE version = 1",
      );
      const key = (
        JSON.parse(String(library!["sources"])) as Record<string, string>
      )["data:coasts"]!;
      assert.match(key, /^data-[0-9a-f]{20}\.json$/);
      const held = await rowsOf(
        s,
        "StoryDomain",
        fresh,
        `SELECT key FROM Asset WHERE key = '${key}'`,
      );
      assert.equal(held.length, 1, "held by the new story");
      assert.deepEqual(refused(s.server), []);
    });
  },
);
