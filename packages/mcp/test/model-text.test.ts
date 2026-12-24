/**
 * What the model reads, hosted and local: the hosted service, as
 * claude.ai reaches it, and `vizmode serve`, as Claude Desktop runs it,
 * must teach Claude in the same words. Each is asked for everything a
 * model reads of it (the server's instructions, every tool's name,
 * title, description and input schema, the manual and every guide, the
 * component list, a readout, a rejection, warnings and scene_show's
 * answer), and the two must match exactly, but for the `session`
 * argument the hosted service adds to every tool, the explainer's name
 * and the viewer's address, and how a picture gets in, which says what
 * works on each (the local server also reads the person's files).
 * Tools only the view may call are no text the model reads: a host
 * lists them to the view alone, and the hosted view has some the local
 * one lacks (share-tools.ts). The hosted service also lists
 * scene_share, since its stories and series have links, which the
 * local server's lack, and so its manual and scene_series_change say
 * the model shares one when the user asks (seriesReach,
 * seriesChangePrimer).
 *
 * The sandbox, `/sandbox`, is read the same way, and says what the
 * root does, but where a voice is promised or a picture fetched from
 * the web: its descriptions and instructions are their unvoiced
 * versions, scene_picture's takes data alone, and its manual, guides
 * and answers are the root's as unvoicedText says them, with how a
 * picture gets in said for a host that fetches nothing.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, suite, test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { isToolVisibilityAppOnly } from "@modelcontextprotocol/ext-apps/app-bridge";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  BEAT_PRIMER_UNVOICED,
  DESCRIPTION_BUDGET,
  FILM_PRIMER_UNVOICED,
  GUIDE_PAGES,
  GUIDE_PRIMER_UNVOICED,
  PICTURE_PRIMER_DATA,
  PICTURE_SRC_DATA,
  PICTURE_SRC_LOCAL,
  PICTURE_WAYS,
  PICTURE_WAYS_DATA,
  PICTURE_WAYS_LOCAL,
  SERVER_INFO_UNVOICED,
  SERVER_INSTRUCTIONS_UNVOICED,
  exportPrimer,
  feedbackLine,
  feedbackPrimer,
  seriesChangePrimer,
  seriesReach,
  unvoicedText,
} from "@vizmode/core";
import { PICTURE_SRC } from "@vizmode/scene/fold";
import type { Stack } from "./stack.ts";
import { BEAT, SANDBOX_URL, built, person, refused, stack } from "./stack.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const cli = fileURLToPath(
  new URL("../../host-local/src/cli.ts", import.meta.url),
);

/** A client that renders MCP Apps, as claude.ai and Claude Desktop are. */
const CLAUDE_AI = { name: "claude-ai", version: "0" };

/** A first beat that is wrong in two ways. */
const BAD = {
  script: [
    { say: "A broken beat." },
    { add: { id: "x", use: "Dott", props: {} } },
    { add: { id: "y", use: "Dot", props: { colour: "red", at: [1, 0] } } },
  ],
};

/** A beat that commits with warnings. */
const WARN = {
  script: [
    { say: "A beat with warnings." },
    {
      add: {
        id: "t",
        use: "Text",
        props: {
          text: "A long line of text that runs well past the edge of the frame",
          at: [7.5, 4.3],
          size: 0.1,
        },
      },
    },
  ],
};

interface Read {
  readonly instructions: string | undefined;
  /** What the server says of itself (its serverInfo). */
  readonly description: string | undefined;
  readonly tools: readonly Record<string, unknown>[];
  /** Each call's name and its answer, in order. */
  readonly calls: readonly [string, string][];
}

/**
 * Everything a model reads of a server, in the order a conversation
 * would meet it. `session` passes the explainer's name back, as Claude
 * does on the hosted service once a readout has named it.
 */
async function readAll(client: Client, hosted: boolean): Promise<Read> {
  // The model's tools, as a host lists them to it.
  const tools = (await client.listTools()).tools.filter(
    (t) => !isToolVisibilityAppOnly(t),
  );
  const guide = tools.find((t) => t.name === "scene_guide");
  // The schema lists the guides and the pages the contents describe,
  // and takes every page by name: each is read, listed or not.
  const topic = guide?.inputSchema.properties?.["topic"] as
    | { anyOf?: { enum?: string[] }[] }
    | undefined;
  const listed = topic?.anyOf?.find((a) => a.enum !== undefined)?.enum;
  assert.ok(listed !== undefined && listed.length > 0, "the topics");
  assert.ok(
    listed.every((p) => GUIDE_PAGES.includes(p)),
    "the topics",
  );
  let session: string | undefined;
  const calls: [string, string][] = [];
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const r = (await client.callTool({
      name,
      arguments: hosted && session !== undefined ? { ...args, session } : args,
    })) as { content: { type: string; text?: string }[]; isError?: boolean };
    // A hosted call that named no explainer is told, last, which one it
    // reached (mcp-ops.ts): the session handle, not something to teach.
    const content =
      hosted && session === undefined && r.content.length > 1
        ? r.content.filter(
            (c, i) =>
              i < r.content.length - 1 ||
              !/^session: [\w-]+$/.test(c.text ?? ""),
          )
        : r.content;
    const text = content
      .map((c) => (c.type === "text" ? c.text : `[${c.type}]`))
      .join("\n");
    session ??= /^session: ([\w-]+)$/m.exec(
      r.content.map((c) => c.text ?? "").join("\n"),
    )?.[1];
    // A draft's id is random, so two servers give the same draft two.
    calls.push([
      `${name} ${JSON.stringify(args).slice(0, 40)}`,
      `${r.isError === true ? "(error) " : ""}${text}`.replace(
        /(?<![\w#])d[0-9a-f]{6}(?!\w)/g,
        "d······",
      ),
    ]);
  };
  await call("scene_guide");
  for (const t of GUIDE_PAGES) {
    await call("scene_guide", { topic: t });
  }
  // Search reads the same manual, guides and components everywhere.
  for (const q of ["Callouts", "Map", "pronounce", "label the parts"]) {
    await call("scene_guide", { search: q });
  }
  await call("scene_get");
  await call("scene_beat", { ...BAD, draft: true });
  await call("scene_beat", BAD);
  await call("scene_show");
  await call("scene_beat", BEAT);
  await call("scene_library");
  await call("scene_library", { name: "Plot" });
  await call("scene_beat", { ...WARN, draft: true });
  await call("scene_beat", WARN);
  await call("scene_get");
  // A new story, and a link that names none: the new story's name is
  // its own, so only the first readout's is the conversation's handle.
  await call("scene_new");
  await call("scene_new", { from: "not a link" });
  return {
    instructions: client.getInstructions(),
    description: (client.getServerVersion() as { description?: string })
      .description,
    tools: tools.map((t) => ({ ...t })),
    calls: calls.map(([k, v]) => [k, normalized(v, session)]),
  };
}

/**
 * An answer without the explainers' names (the conversation's, and any
 * other a readout names, as a new story's), the viewer's address, and
 * the times beats were committed, which name their versions.
 */
function normalized(text: string, session: string | undefined): string {
  const named =
    session === undefined ? text : text.replaceAll(session, "<session>");
  return named
    .replace(/^session: (?!<session>)[\w-]+$/gm, "session: <other>")
    .replace(/https?:\/\/(localhost|127\.0\.0\.1):\d+/g, "<origin>")
    .replace(/https:\/\/vizmode\.ai/g, "<origin>")
    .replace(/\b(at|of) \d\d:\d\d:\d\d\b/g, "$1 <time>");
}

type Schema = {
  $schema?: string;
  properties?: Record<string, { description?: string }>;
};

/**
 * A hosted tool as the local server lists it, where it has no `session`
 * argument of its own: the hosted service adds one to every tool
 * (mcp-ops.ts), naming the explainer a call is for, or, for scene_new,
 * which is for no explainer there is yet, the one it leaves.
 */
function withoutSession(
  tool: Record<string, unknown>,
  local: Record<string, unknown>,
): Record<string, unknown> {
  const { $schema: _, ...schema } = tool["inputSchema"] as Schema;
  if ((local["inputSchema"] as Schema).properties?.["session"] !== undefined) {
    return { ...tool, inputSchema: schema };
  }
  const { session, ...properties } = schema.properties ?? {};
  assert.match(
    session?.description ?? "",
    tool["name"] === "scene_new"
      ? /^The explainer this conversation is on, which the new one follows/
      : /^The explainer this call is for/,
    `${String(tool["name"])} takes the explainer it is for, or leaves`,
  );
  return { ...tool, inputSchema: { ...schema, properties } };
}

/**
 * A local tool as compared: the JSON Schema dialect a schema names is
 * the SDK's to add or leave out, and says nothing to the model.
 */
function comparable(tool: Record<string, unknown>): Record<string, unknown> {
  const { $schema: _, ...schema } = tool["inputSchema"] as Schema;
  return { ...tool, inputSchema: schema };
}

void suite(
  "what the model reads, hosted and local",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let hosted: Read;
    let sandbox: Read;
    let local: Read;

    before(async () => {
      s = await stack();
      const { client } = await person(
        s,
        "words@example.com",
        true,
        "claude-ai",
      );
      try {
        hosted = await readAll(client, true);
      } finally {
        await client.close();
      }
      const other = await person(
        s,
        "captions@example.com",
        true,
        "claude-ai",
        SANDBOX_URL,
      );
      try {
        sandbox = await readAll(other.client, true);
      } finally {
        await other.client.close();
      }
      const home = await tempDir("vizmode-text-");
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "--port", "0"],
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "ignore",
      });
      const localClient = new Client(CLAUDE_AI, {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": {
              mimeTypes: ["text/html;profile=mcp-app"],
            },
          },
        },
      });
      await localClient.connect(transport);
      try {
        local = await readAll(localClient, false);
      } finally {
        await localClient.close();
      }
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the same instructions", () => {
      assert.equal(hosted.instructions, local.instructions);
    });

    void test("the same tools, in the same words, but for the session argument, where a report goes, what an export makes, and sharing by link", () => {
      // Sharing by link is the hosted service's alone: the local server
      // has no links, and lists no scene_share.
      const shared = hosted.tools.filter((t) => t["name"] !== "scene_share");
      assert.equal(shared.length, hosted.tools.length - 1);
      assert.ok(!local.tools.some((t) => t["name"] === "scene_share"));
      assert.deepEqual(
        shared.map((t) => t["name"]),
        local.tools.map((t) => t["name"]),
      );
      for (const [i, tool] of shared.entries()) {
        const listed = comparable(local.tools[i]!);
        // A report leaves the person's computer from here, so it is
        // offered only when they ask (feedbackReach).
        const mine =
          tool["name"] === "scene_feedback"
            ? { ...listed, description: feedbackPrimer("developers") }
            : tool["name"] === "scene_series_change"
              ? { ...listed, description: seriesChangePrimer(true) }
              : tool["name"] === "scene_export"
                ? {
                    ...listed,
                    description: exportPrimer("page"),
                    inputSchema: {
                      type: "object",
                      properties: {},
                      additionalProperties: {},
                    },
                  }
                : listed;
        assert.deepEqual(
          withoutSession(tool, mine),
          mine,
          String(tool["name"]),
        );
      }
    });

    void test("the same manual, guides, components, readouts, rejections and warnings", () => {
      assert.equal(hosted.calls.length, local.calls.length);
      // The differences meant: what a picture's "src" may be, which
      // the local server says with its files, where a report goes, and
      // who shares a series.
      const asHosted = (text: string) =>
        text
          .replaceAll(PICTURE_SRC_LOCAL, PICTURE_SRC)
          .replace(PICTURE_WAYS_LOCAL, PICTURE_WAYS)
          .replace(feedbackLine("computer"), feedbackLine("developers"))
          .replace(seriesReach(false), seriesReach(true));
      for (const [i, [what, text]] of hosted.calls.entries()) {
        assert.equal(text, asHosted(local.calls[i]![1]), what);
      }
      assert.ok(
        local.calls.some(([, text]) => text.includes(PICTURE_WAYS_LOCAL)) &&
          hosted.calls.some(([, text]) => text.includes(PICTURE_WAYS)),
        "each says how a picture gets in as it takes one",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("scene_export offers the page alone, hosted, and a page or a video at a path, locally", () => {
      const exporting = (read: Read) =>
        read.tools.find((t) => t["name"] === "scene_export")!;
      const properties = (tool: Record<string, unknown>) =>
        Object.keys((tool["inputSchema"] as Schema).properties ?? {}).sort();
      // Hosted: nothing but the explainer it is for, and no promise of a
      // video or a path, which it does not make or write.
      const hostedTool = exporting(hosted);
      assert.equal(hostedTool["description"], exportPrimer("page"));
      assert.deepEqual(properties(hostedTool), ["session"]);
      assert.doesNotMatch(
        String(hostedTool["description"]),
        /"video" writes|"html"|absolute path/,
      );
      assert.match(
        String(hostedTool["description"]),
        /a link the user downloads it from while signed in[\s\S]*made on the story's own page on VizMode's site, where Share, then Video/,
      );
      const localTool = exporting(local);
      assert.equal(localTool["description"], exportPrimer("files"));
      assert.deepEqual(properties(localTool), [
        "captions",
        "format",
        "fps",
        "path",
        "width",
      ]);
      // Neither the manual nor any guide tells of exporting.
      for (const [what, text] of hosted.calls) {
        if (what.startsWith("scene_guide")) {
          assert.doesNotMatch(text, /scene_export|\bMP4\b/, what);
        }
      }
    });

    void test("scene_feedback is offered for when the person asks, hosted, and when something blocks too, locally", () => {
      const described = (read: Read) =>
        String(
          read.tools.find((t) => t["name"] === "scene_feedback")?.[
            "description"
          ],
        );
      assert.equal(described(hosted), feedbackPrimer("developers"));
      assert.match(
        described(hosted),
        /It is for when the user asks to report something about VizMode\.$/,
      );
      assert.doesNotMatch(described(hosted), /blocks/);
      assert.equal(described(local), feedbackPrimer("computer"));
      assert.match(
        described(local),
        /stays on the user's computer[\s\S]*or when something in VizMode blocks the work\.$/,
      );
      // The manual says what the tool says, and no guide asks for a
      // report.
      for (const [what, text] of hosted.calls) {
        if (what.startsWith("scene_guide")) {
          assert.deepEqual(
            text.split("\n").filter((l) => l.includes("scene_feedback")),
            what === hosted.calls[0]![0] ? [feedbackLine("developers")] : [],
            what,
          );
        }
      }
      assert.ok(local.calls[0]![1].includes(feedbackLine("computer")));
    });

    void test("the sandbox says what the root does, but where a voice is promised or a picture fetched", () => {
      assert.equal(sandbox.instructions, SERVER_INSTRUCTIONS_UNVOICED);
      assert.equal(sandbox.description, SERVER_INFO_UNVOICED.description);
      assert.deepEqual(
        sandbox.tools.map((t) => t["name"]),
        hosted.tools.map((t) => t["name"]),
      );
      // Each tool's words are the root's, but these, chosen by the host.
      const described: Record<string, string> = {
        scene_beat: BEAT_PRIMER_UNVOICED,
        scene_guide: GUIDE_PRIMER_UNVOICED,
        scene_film: FILM_PRIMER_UNVOICED,
        scene_export: exportPrimer("page", true),
        scene_picture: PICTURE_PRIMER_DATA,
      };
      const pronounce = (tool: Record<string, unknown>) => {
        const story = (tool["inputSchema"] as Schema).properties?.["story"] as
          | { properties?: Record<string, { description?: string }> }
          | undefined;
        return story?.properties?.["pronounce"]?.description;
      };
      for (const [i, tool] of sandbox.tools.entries()) {
        const root = hosted.tools[i]!;
        const name = String(tool["name"]);
        if (name === "scene_beat") {
          assert.doesNotMatch(String(pronounce(tool)), /voice|aloud/, name);
          assert.match(String(pronounce(root)), /The voice reads/, name);
        }
        const { description, inputSchema, ...rest } = tool;
        const { description: was, inputSchema: wasSchema, ...wasRest } = root;
        assert.deepEqual(rest, wasRest, name);
        assert.equal(description, described[name] ?? was, name);
        if (name !== "scene_beat") {
          assert.deepEqual(inputSchema, wasSchema, name);
        }
      }
      // The manual, the guides and every answer: the root's, as a host
      // that voices nothing and fetches nothing says them.
      const asSandbox = (text: string) =>
        unvoicedText(
          text
            .replaceAll(PICTURE_SRC, PICTURE_SRC_DATA)
            .replace(PICTURE_WAYS, PICTURE_WAYS_DATA),
        );
      assert.equal(sandbox.calls.length, hosted.calls.length);
      for (const [i, [what, text]] of sandbox.calls.entries()) {
        assert.equal(text, asSandbox(hosted.calls[i]![1]), what);
      }
      assert.notEqual(sandbox.calls[0]![1], hosted.calls[0]![1]);
      assert.ok(
        sandbox.calls.some(([, text]) => text.includes(PICTURE_WAYS_DATA)),
        "it says how a picture gets in as it takes one",
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("nothing the sandbox says promises a voice, or a picture fetched by its address", () => {
      const promises =
        /narrated|spoken|aloud|ElevenLabs|voice minutes|\bvoiced\b|\bthe voice\b|said as|be said|by its https address|https address, fetched|the address goes in/i;
      const texts: [string, string][] = [
        ["instructions", sandbox.instructions ?? ""],
        ["serverInfo", sandbox.description ?? ""],
        ...sandbox.tools.map((t): [string, string] => [
          String(t["name"]),
          JSON.stringify({
            description: t["description"],
            inputSchema: t["inputSchema"],
          }),
        ]),
        ...sandbox.calls,
      ];
      for (const [where, text] of texts) {
        assert.doesNotMatch(text, promises, where);
      }
      // The root still says them, so the check would see one.
      assert.match(hosted.instructions ?? "", promises);
      assert.match(hosted.calls[0]![1], promises);
    });

    void test("every hosted text read before a call fits the budget, the session argument's too", () => {
      const walk = (schema: unknown, at: string): [string, string][] =>
        schema === null || typeof schema !== "object"
          ? []
          : Object.entries(schema).flatMap(([k, v]): [string, string][] =>
              k === "description" && typeof v === "string"
                ? [[at, v]]
                : walk(v, `${at}.${k}`),
            );
      const texts: [string, string][] = [
        ["instructions", hosted.instructions ?? ""],
        ["sandbox instructions", sandbox.instructions ?? ""],
        ...[...hosted.tools, ...sandbox.tools].flatMap(
          (t): [string, string][] => [
            [
              String(t["name"]),
              typeof t["description"] === "string" ? t["description"] : "",
            ],
            ...walk(t["inputSchema"], String(t["name"])),
          ],
        ),
      ];
      for (const [where, text] of texts) {
        assert.ok(
          text.length <= DESCRIPTION_BUDGET,
          `${where} is ${text.length} characters, over ${DESCRIPTION_BUDGET}`,
        );
      }
    });

    void test("the manual is whole, with the component index and the guides", () => {
      const manual = hosted.calls[0]![1];
      assert.match(manual, /^VizMode: explain with a live/);
      assert.match(manual, /DRAW THE THING/);
      assert.match(manual, /^3d:\n(?: {2}.*\n)* {2}Mesh\(points\?: /m);
      assert.match(manual, /^ {2}components: drawing the thing/m);
      // Search gives a component's every prop, from its manifest.
      const map = hosted.calls.find(([what]) => what.includes('"Map"'));
      assert.match(map?.[1] ?? "", /\n\[diagrams\/maps › Map\]\nMap\(/);
      assert.match(manual, /^EXAMPLE$/m);
    });
  },
);
