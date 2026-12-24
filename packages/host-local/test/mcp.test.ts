import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import {
  BEAT_META,
  DESCRIPTION_BUDGET,
  GUIDE_ALIASES,
  GUIDE_ANSWER_BUDGET,
  GUIDE_PAGES,
  STORY_TITLE_LIMIT,
  feedbackPrimer,
  listedPages,
  pagesNamed,
} from "@vizmode/core";
import { annotationProblems } from "../../core/test/annotations.ts";
import { tempDir } from "./temp.ts";

const cli = fileURLToPath(new URL("../src/cli.ts", import.meta.url));
const home = await tempDir("vizmode-mcp-");

type Content = { type: string; text?: string; data?: string };

function textOf(r: { content?: unknown }): string {
  return ((r.content ?? []) as Content[])
    .filter((c) => c.type === "text")
    .map((c) => c.text ?? "")
    .join("\n");
}

/** What scene_beat's result says, for a program, it committed. */
function committedOf(r: { _meta?: unknown }): {
  beat: string;
  session: string;
  viewer: string;
} {
  const meta = (r._meta ?? {}) as Record<string, unknown>;
  return meta[BEAT_META] as { beat: string; session: string; viewer: string };
}

/** Every description in a JSON Schema, by where it is. */
function schemaDescriptions(schema: unknown, at: string): [string, string][] {
  if (schema === null || typeof schema !== "object") {
    return [];
  }
  return Object.entries(schema).flatMap(([k, v]): [string, string][] =>
    k === "description" && typeof v === "string"
      ? [[at, v]]
      : schemaDescriptions(v, `${at}.${k}`),
  );
}

void suite("vizmode serve over MCP", () => {
  void test("every text the model reads before a call fits the budget, and sends it to the manual", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "budget", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    // As claude.ai is: a client that renders MCP Apps, and so is shown
    // scene_show and the view's tools too.
    const client = new Client(
      { name: "claude-ai", version: "0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": {
              mimeTypes: ["text/html;profile=mcp-app"],
            },
          },
        },
      },
    );
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      assert.ok(tools.some((t) => t.name === "scene_show"));
      const texts: [string, string][] = [
        ["instructions", client.getInstructions() ?? ""],
        ...tools.flatMap((t): [string, string][] => [
          [t.name, t.description ?? ""],
          ...schemaDescriptions(t.inputSchema, t.name),
        ]),
      ];
      for (const [where, text] of texts) {
        assert.ok(
          text.length <= DESCRIPTION_BUDGET,
          `${where} is ${text.length} characters, over ${DESCRIPTION_BUDGET}`,
        );
      }
      // The title's limit is said where the title is given, not found
      // only by a refusal.
      for (const tool of ["scene_beat"]) {
        assert.match(
          texts.find(
            ([where]) => where === `${tool}.properties.story.properties.title`,
          )?.[1] ?? "",
          new RegExp(`up to ${STORY_TITLE_LIMIT} characters`),
          tool,
        );
      }
      // The instructions say first what a scene is and where to start,
      // within the 512 characters ChatGPT reads closest.
      const instructions = client.getInstructions() ?? "";
      assert.match(instructions.slice(0, 512), /drawing[\s\S]*scene_guide/);
      for (const name of ["scene_beat", "scene_guide"]) {
        assert.match(
          tools.find((t) => t.name === name)?.description ?? "",
          /scene_guide with no topic/,
          `${name} sends the model to the manual`,
        );
      }
      // A client that shows tool names only until it searches shows
      // this first: what the tool gives, and that a first beat needs it.
      assert.match(
        tools.find((t) => t.name === "scene_guide")?.description ?? "",
        /^Returns the manual and its guides, how to write a VizMode scene: what a first beat in a conversation is written from\./,
      );
    } finally {
      await client.close();
    }
  });

  void test("every tool it lists carries the annotations the directory reviews, to Claude Code and to a client that shows views", async () => {
    for (const [name, views] of [
      ["claude-code", false],
      ["claude-ai", true],
    ] as const) {
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "-s", `hints-${name}`, "--port", "0"],
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "pipe",
      });
      const client = new Client(
        { name, version: "0" },
        views
          ? {
              capabilities: {
                extensions: {
                  "io.modelcontextprotocol/ui": {
                    mimeTypes: ["text/html;profile=mcp-app"],
                  },
                },
              },
            }
          : {},
      );
      await client.connect(transport);
      try {
        const { tools } = await client.listTools();
        const names = tools.map((t) => t.name);
        assert.ok(names.includes("scene_series_change"), name);
        for (const shown of [
          "scene_show",
          "scene_view_state",
          "scene_view_asset",
          "scene_view_chunk",
          "scene_view_event",
          "scene_view_report",
          "scene_view_narrate",
        ]) {
          assert.equal(names.includes(shown), views, `${name}: ${shown}`);
        }
        assert.deepEqual(annotationProblems(tools), [], name);
        // A report stays on this computer, so it is offered when
        // something blocks the work too.
        assert.equal(
          tools.find((t) => t.name === "scene_feedback")?.description,
          feedbackPrimer("computer"),
        );
      } finally {
        await client.close();
      }
    }
  });

  void test("lists the tools, checks, commits, reads and draws", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "mcp", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    // Named as Claude Code is: a client that does not render MCP Apps.
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map((t) => t.name).sort(), [
        "scene_beat",
        "scene_export",
        "scene_feedback",
        "scene_film",
        "scene_frame",
        "scene_get",
        "scene_guide",
        "scene_library",
        "scene_new",
        "scene_open",
        "scene_picture",
        "scene_series",
        "scene_series_change",
      ]);
      const beatTool = tools.find((t) => t.name === "scene_beat")!;
      // Claude Code shows no views: scene_show is left out, and a beat
      // never declares a view of its own.
      assert.equal(beatTool._meta?.ui, undefined);
      // The description sends Claude to the manual, scene_guide with no
      // topic, which carries the core: the common components' props, an
      // index of the rest, whose props come with their guide, and when
      // to show the scene.
      assert.match(beatTool.description ?? "", /scene_guide with no topic/);
      const manual = textOf(
        await client.callTool({ name: "scene_guide", arguments: {} }),
      );
      assert.match(manual, /^VizMode: explain with a live/);
      assert.match(manual, /If a scene_show tool is available/);
      assert.match(
        manual,
        /COMPONENTS[\s\S]*Box\([\s\S]*^math:\n(?: {2}.*\n)* {2}Plot\(f\?: /m,
      );
      // Search finds a component's every prop by its name, and the
      // sections that answer a few words; a topic with it is refused.
      const plot = textOf(
        await client.callTool({
          name: "scene_guide",
          arguments: { search: "Plot" },
        }),
      );
      assert.match(
        plot,
        /^SEARCH "Plot": [^\n]*\n\n\[math › Plot\]\nPlot\(f\?: /,
      );
      const both = await client.callTool({
        name: "scene_guide",
        arguments: { topic: "math", search: "Plot" },
      });
      assert.equal(both.isError, true);
      assert.match(textOf(both), /^give "topic" or "search", not both/);
      // A guide in parts answers its topic with its contents, small,
      // and a part by its name, each as one plain text, within the
      // budget, so no client files it away as escaped JSON.
      const guide = await client.callTool({
        name: "scene_guide",
        arguments: { topic: "diagrams" },
      });
      assert.equal(guide.structuredContent, undefined);
      assert.deepEqual(
        ((guide.content ?? []) as Content[]).map((c) => c.type),
        ["text"],
      );
      assert.match(
        textOf(guide),
        /^GUIDE: diagrams, in parts,[^\n]*\n {2}layout: [^\n]*\n[\s\S]*\n {2}sequence: [^\n]*\(Sequence\)\n/,
      );
      assert.ok(textOf(guide).length < 4_000, `${textOf(guide).length}`);
      const graphs = textOf(
        await client.callTool({
          name: "scene_guide",
          arguments: { topic: "diagrams/graphs" },
        }),
      );
      assert.match(
        graphs,
        /^GUIDE: diagrams\/graphs, a part of the diagrams guide/,
      );
      assert.match(graphs, /Connector\(from: string, to: string/);
      for (const t of [textOf(guide), graphs]) {
        assert.ok(t.length <= GUIDE_ANSWER_BUDGET, `${t.length}`);
      }
      // A page's former name, as an older manual or a shared story's
      // guide link may give it, is answered as the page, and the
      // schema lists only the pages' names.
      const formerly = await client.callTool({
        name: "scene_guide",
        arguments: { topic: "figures/birds-and-bats" },
      });
      assert.notEqual(formerly.isError, true, textOf(formerly));
      assert.equal(
        textOf(formerly),
        textOf(
          await client.callTool({
            name: "scene_guide",
            arguments: { topic: "figures/birds" },
          }),
        ),
      );
      assert.match(textOf(formerly), /^GUIDE: figures\/birds, /);
      // So is a part's own name, as the contents print it.
      const own = await client.callTool({
        name: "scene_guide",
        arguments: { topic: "birds" },
      });
      assert.notEqual(own.isError, true, textOf(own));
      assert.equal(textOf(own), textOf(formerly));
      // A name that is no page is answered in words, with the pages
      // nearest it, never with the schema's own error.
      for (const [asked, near] of [
        ["nothing", undefined],
        ["figures/brids", "figures/birds"],
        ["diagrams/graph", "diagrams/graphs"],
      ] as const) {
        const none = await client.callTool({
          name: "scene_guide",
          arguments: { topic: asked },
        });
        assert.equal(none.isError, true, asked);
        assert.match(
          textOf(none),
          new RegExp(
            `^no guide page "${asked}"; the nearest are "[^"]+", "[^"]+", "[^"]+"\\. `,
          ),
          asked,
        );
        assert.doesNotMatch(textOf(none), /validation|Invalid/, asked);
        if (near !== undefined) {
          assert.match(
            textOf(none),
            new RegExp(`nearest are "${near}"`),
            asked,
          );
        }
      }
      // A name far longer than any page's, as long as a call may carry,
      // is quoted only in part, and answered as soon, alone or beside a
      // search.
      const long = "figures/".padEnd(200_000, "x");
      for (const args of [{ topic: long }, { topic: long, search: "ear" }]) {
        const none = await client.callTool({
          name: "scene_guide",
          arguments: args,
        });
        assert.equal(none.isError, true);
        assert.ok(textOf(none).length < 600, textOf(none).slice(0, 600));
        assert.match(textOf(none), /"figures\/x+…"/);
        assert.doesNotMatch(textOf(none), /validation|Invalid/);
      }
      // The schema lists the guides and the pages the contents describe;
      // every page, and every former name, is taken all the same.
      const topic = (
        tools.find((t) => t.name === "scene_guide")!.inputSchema as unknown as {
          properties: { topic: { anyOf: { enum?: string[] }[] } };
        }
      ).properties.topic;
      assert.deepEqual(
        topic.anyOf.find((a) => a.enum !== undefined)!.enum,
        listedPages(),
      );
      assert.ok(listedPages().includes("figures/bodies"));
      assert.ok(!listedPages().includes("figures/birds"));
      assert.doesNotMatch(JSON.stringify(topic), /"figures\/birds-and-bats"/);
      assert.match(
        JSON.stringify(topic),
        /a drawing's page, as search names it/i,
      );
      for (const asked of [...GUIDE_PAGES, ...Object.keys(GUIDE_ALIASES)]) {
        const read = await client.callTool({
          name: "scene_guide",
          arguments: { topic: asked },
        });
        assert.notEqual(read.isError, true, `${asked}: ${textOf(read)}`);
        assert.match(
          textOf(read),
          new RegExp(`^GUIDE: ${pagesNamed(asked)[0]!}\\b`),
          asked,
        );
      }

      const beat = {
        script: [
          { say: "Here is a dot." },
          {
            add: { id: "dot", use: "Dot", props: { at: [1, 1], label: "dot" } },
            at: "dot",
          },
        ],
      };
      const check = await client.callTool({
        name: "scene_beat",
        arguments: { ...beat, draft: true },
      });
      assert.match(
        textOf(check),
        /^ok: draft d[0-9a-f]{6} would commit with no warnings \(checked as the first beat\)\. Commit it: scene_beat \{"commit": "d[0-9a-f]{6}"\}\./,
      );
      assert.ok(
        ((check.content ?? []) as Content[]).some((c) => c.type === "image"),
      );
      // An anchor said twice is told in a note, not warned of.
      const twice = textOf(
        await client.callTool({
          name: "scene_beat",
          arguments: {
            draft: true,
            script: [
              { say: "A dot, and then a dot beside it." },
              {
                add: { id: "dot", use: "Dot", props: { at: [1, 1] } },
                at: "dot",
              },
            ],
          },
        }),
      );
      assert.match(
        twice,
        /^ok: draft d[0-9a-f]{6} would commit with no warnings .*\nnote: step 2 \(add "dot"\): "at": "dot" bound to its first of 2 in line l1, /,
      );
      assert.doesNotMatch(twice, /warning:/);
      // A draft commits nothing, and the scene readout lists it.
      const empty = textOf(
        await client.callTool({ name: "scene_get", arguments: {} }),
      );
      assert.match(
        empty,
        /^drafts \(the user sees none\): d[0-9a-f]{6} \("Here is a dot\.", as the first beat\) · d[0-9a-f]{6} \("A dot, and then a dot beside it\.", as the first beat\); /m,
      );
      assert.match(
        textOf(await client.callTool({ name: "scene_get", arguments: {} })),
        /empty session/,
      );

      // The story's keys pass through the tool's schema to the session.
      const committed = await client.callTool({
        name: "scene_beat",
        arguments: {
          ...beat,
          story: { title: "A dot", poster: { at: "dot" } },
        },
      });
      assert.match(
        textOf(committed),
        /^ok: committed b1 at \d\d:\d\d:\d\d\. The user is watching it play now/,
      );
      assert.match(
        textOf(await client.callTool({ name: "scene_get", arguments: {} })),
        /\nstory: "A dot"\nposter: b1 at "dot"\n/,
      );
      // A draft after a rejected beat, as when the two are sent together,
      // says what it was checked after, and that the rejected beat is
      // not in the scene.
      const refused = await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "Nothing." }, { add: { id: "x", use: "Nope" } }],
        },
      });
      assert.equal(refused.isError, true);
      const after = await client.callTool({
        name: "scene_beat",
        arguments: {
          draft: true,
          script: [
            { say: "The dot moves." },
            { set: "dot", props: { at: [2, 1] } },
          ],
        },
      });
      assert.match(
        textOf(after),
        /^ok: draft d[0-9a-f]{6} would commit with no warnings \(checked after b1, the latest committed; the latest scene_beat was rejected, so none of it is in the scene\)\./,
      );
      const replaced = await client.callTool({
        name: "scene_beat",
        arguments: {
          ...beat,
          draft: true,
          replace: "b1",
          script: [{ say: "Nope." }, { pulse: "zzz" }],
        },
      });
      assert.match(
        textOf(replaced),
        /^draft d[0-9a-f]{6} would be rejected \(checked in place of b1; the latest scene_beat was rejected, so none of it is in the scene\):/,
      );
      // Some clients show a model only the structured result, so it
      // carries the warnings, the note and the readout too.
      const warned = await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A box past the edge." },
            {
              add: {
                id: "wide",
                use: "Box",
                props: { label: "wide", width: 20 },
                place: { at: "right" },
              },
            },
          ],
        },
      });
      // The text alone, which every client shows a model when there is
      // no structured result (#174); what a program needs is in _meta.
      assert.equal(warned.structuredContent, undefined);
      assert.match(
        textOf(warned),
        /^ok: committed b2 at \d\d:\d\d:\d\d\. The user is watching it play now[^\n]*\nwarning: node "wide": extends .* past the left edge[\s\S]*\n\nsession: mcp\n/,
      );
      assert.deepEqual(Object.keys(warned._meta ?? {}), [BEAT_META]);
      assert.equal(committedOf(warned).beat, "b2");
      await client.callTool({
        name: "scene_beat",
        arguments: { remove: "b2" },
      });

      // Feedback says where it went: kept on this computer, reaching the
      // developers only if the user shares it.
      const fed = await client.callTool({
        name: "scene_feedback",
        arguments: { message: "The arrowheads are too large." },
      });
      assert.match(
        textOf(fed),
        /saved on this computer, in .*feedback\.jsonl, and VizMode's developers see it only if the user shares it/,
      );
      const kept = await fs.readFile(path.join(home, "feedback.jsonl"), "utf8");
      assert.match(kept, /"message":"The arrowheads are too large\."/);

      assert.match(
        committedOf(committed).viewer,
        /^http:\/\/127\.0\.0\.1:\d+\/s\/mcp/,
      );
      assert.equal(committedOf(committed).beat, "b1");
      assert.equal(committedOf(committed).session, "mcp");

      const bad = await client.callTool({
        name: "scene_beat",
        arguments: { script: [{ set: "dott", props: { r: 1 } }] },
      });
      assert.equal(bad.isError, true);
      // Text only: Codex shows a model the structured result of an error
      // in place of its text, and Gemini CLI both.
      assert.equal(bad.structuredContent, undefined);
      assert.match(
        textOf(bad),
        /error: step 1 \(set "dott"\): there is no node "dott" \(did you mean "dot"\?\)/,
      );

      const get = textOf(
        await client.callTool({ name: "scene_get", arguments: {} }),
      );
      assert.match(get, /after b1 \(1 beat\)/);
      assert.match(get, /dot +Dot at:\[1,1\]/);

      const frame = await client.callTool({
        name: "scene_frame",
        arguments: { beat: "b1" },
      });
      // What it drew is said beside the picture, and which version.
      assert.match(
        textOf(frame),
        /^b1 at its end, after all 2 steps\.\nversions drawn: b1 of \d\d:\d\d:\d\d\.$/,
      );
      assert.equal(((frame.content ?? []) as Content[])[1]?.type, "image");

      const lib = textOf(
        await client.callTool({ name: "scene_library", arguments: {} }),
      );
      assert.match(lib, /^standard {2}Arrow: .* \(diagrams\/graphs\)$/m);
      // One line each, not each one's whole props.
      assert.doesNotMatch(lib, /Arrow\(/);
      assert.ok(lib.length <= GUIDE_ANSWER_BUDGET, `${lib.length}`);
      // The drawings ready by name are one line, and each is still
      // answered by its name.
      assert.match(lib, /^drawn by name {2}.*"assets"/m);
      assert.doesNotMatch(lib, /^standard {2}Quadruped:/m);
      const plan = textOf(
        await client.callTool({
          name: "scene_library",
          arguments: { names: ["Quadruped"], props: true },
        }),
      );
      assert.match(plan, /^Quadruped\(.*asset/);
      // Several at once, whole or their props alone.
      const several = textOf(
        await client.callTool({
          name: "scene_library",
          arguments: { names: ["Dot", "Arrow"] },
        }),
      );
      assert.match(several, /^Dot\([^\n]* — [\s\S]*\n\nArrow\([^\n]* — /);
      const bare = textOf(
        await client.callTool({
          name: "scene_library",
          arguments: { names: ["Dot", "Arrow", "Nope"], props: true },
        }),
      );
      const [dot, arrow, nope] = bare.split("\n");
      assert.match(dot!, /^Dot\(.*\)$/);
      assert.doesNotMatch(dot!, / — /);
      assert.match(arrow!, /^Arrow\(.*\)$/);
      assert.equal(nope, 'no component "Nope"');
    } finally {
      await client.close();
    }
  });

  void test("films a beat and draws it at a word, with params overridden", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "film", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const committed = await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { x: { value: 0, min: -4, max: 4 } },
          script: [
            { say: "A dot rolls to the right, slowly." },
            {
              add: { id: "dot", use: "Dot", props: { at: { $: "[x, 0]" } } },
            },
            { animate: "x", to: 3, at: "rolls", over: "slowly" },
          ],
        },
      });
      assert.equal(committed.isError ?? false, false, textOf(committed));

      const film = await client.callTool({
        name: "scene_film",
        arguments: { frames: 4 },
      });
      assert.equal(film.isError ?? false, false, textOf(film));
      const sheet = ((film.content ?? []) as Content[]).find(
        (c) => c.type === "image",
      );
      assert.ok(sheet?.data !== undefined, "the film is an image");
      // Four frames sit side by side in one row, about 1600 px wide.
      const png = Buffer.from(sheet.data, "base64");
      const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
      assert.ok(width > 1580 && width <= 1600, `${width} px wide`);
      assert.ok(height > 200 && height < 300, `${height} px high`);
      assert.match(textOf(film), /^b1: 4 frames .* estimate/);

      const at = await client.callTool({
        name: "scene_frame",
        arguments: { at: "slowly", params: { x: -2 } },
      });
      assert.equal(at.isError ?? false, false, textOf(at));
      assert.match(
        textOf(at),
        /^b1 at "slowly" \(\d+\.\d\d s of \d+\.\d\d s, timed by an estimate until its narration has audio\), with x = -2\.\nversions drawn: b1 of \d\d:\d\d:\d\d\.$/,
      );
      assert.equal(((at.content ?? []) as Content[])[1]?.type, "image");

      const step = await client.callTool({
        name: "scene_frame",
        arguments: { step: 1 },
      });
      assert.match(
        textOf(step),
        /^b1 after step 1 of 3 \(say "A dot rolls to the right, slowly\."\)\.\nversions drawn: b1 of \d\d:\d\d:\d\d\.$/,
      );

      const miss = await client.callTool({
        name: "scene_frame",
        arguments: { at: "rols" },
      });
      assert.equal(miss.isError, true);
      assert.match(
        textOf(miss),
        /^at: "rols" is not a word of the beat's narration \(did you mean "rolls"\?\)\. Its words: a, dot, rolls/,
      );

      const bad = await client.callTool({
        name: "scene_film",
        arguments: { params: { y: 1, x: true } },
      });
      assert.equal(bad.isError, true);
      assert.equal(
        textOf(bad),
        [
          'params: b1 has no param "y"; its params: x',
          'params: "x" is a number param, so true cannot set it',
        ].join("\n"),
      );
      // The session, not the schema, judges values, so the error can
      // name the param and say what it takes.
      assert.equal(
        textOf(
          await client.callTool({
            name: "scene_frame",
            arguments: { params: { x: "far" } },
          }),
        ),
        'params: "x" is a number param, so "far" cannot set it',
      );
    } finally {
      await client.close();
    }
  });

  void test("replaces a committed beat, checked first, and takes back the latest", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "edit", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      // The manual teaches when to edit, and the beat's shape shows how.
      assert.match(
        textOf(await client.callTool({ name: "scene_guide", arguments: {} })),
        /EDITING\n[\s\S]*\{"replace": "fetch", …beat\}   ← in its place, keeping its id[\s\S]*\{"undo": true\}/,
      );
      const beat = (say: string, x: number) => ({
        script: [
          { say },
          { add: { id: `d${x}`, use: "Dot", props: { at: [x, 0] } } },
        ],
      });
      for (const [say, x] of [
        ["A dot.", 0],
        ["Another.", 2],
        ["A third.", -2],
      ] as const) {
        const r = await client.callTool({
          name: "scene_beat",
          arguments: beat(say, x),
        });
        assert.equal(r.isError ?? false, false, textOf(r));
      }
      // b2 placed against b1's dot cannot survive an edit that drops it.
      await client.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "A label." },
            {
              add: {
                id: "label",
                use: "Text",
                props: { text: "zero" },
                place: { beside: "d0", side: "above" },
              },
            },
          ],
        },
      });
      const fix = {
        replace: "b2",
        script: [
          { say: "Another, further right." },
          { add: { id: "d2", use: "Dot", props: { at: [4, 0] } } },
        ],
      };
      const check = await client.callTool({
        name: "scene_beat",
        arguments: { ...fix, draft: true },
      });
      assert.match(
        textOf(check),
        /^ok: draft d[0-9a-f]{6} would replace b2 with no warnings, and the beats after it still work with it \(checked in place of b2, after b1\)\. Commit it: scene_beat \{"commit": "d[0-9a-f]{6}"\}\. Its end:/,
      );
      const replaced = await client.callTool({
        name: "scene_beat",
        arguments: fix,
      });
      assert.match(
        textOf(replaced),
        /^ok: replaced b2 at \d\d:\d\d:\d\d, which keeps its id\. b3, b4 were checked again after it and still work\. beats: b1, b2, b3, b4\. The user is watching it play now/,
      );
      assert.equal(committedOf(replaced).beat, "b2");
      assert.match(textOf(replaced), /d2 +Dot at:\[4,0\]/);

      const broken = await client.callTool({
        name: "scene_beat",
        arguments: { replace: "b1", ...beat("No dot here.", 9) },
      });
      assert.equal(broken.isError, true);
      assert.match(
        textOf(broken),
        /^rejected; nothing was committed\. Fix these and resubmit:\nerror: b4, as committed: after step 2 \(add "label"\): node "label": is placed relative to "d0", but there is no such node\nerror: the beats after b1 stay as they were committed/,
      );

      // b1's dot is what b4's label stands beside, so b1 cannot go.
      const early = await client.callTool({
        name: "scene_beat",
        arguments: { remove: "b1" },
      });
      assert.equal(early.isError, true);
      assert.match(textOf(early), /error: b4, as committed: /);
      const removed = await client.callTool({
        name: "scene_beat",
        arguments: { remove: "b4" },
      });
      assert.match(
        textOf(removed),
        /^ok: removed b4, as one change\. beats: b1, b2, b3\. [^\n]*\nRead each join as the listener hears it;[^\n]*\nseam b3→\(end\): [^\n]*\n\nsession: edit\nstory: untitled[^\n]*\ncategory: none; [^\n]*\nbeats: b1, b2, b3\ndrafts \(the user sees none\): d[0-9a-f]{6} \("Another, further right\.", in place of b2; b2 was replaced and b4 was removed since, so its commit checks it again\); [^\n]*\nscene "main" after b3 \(3 beats\)/,
      );
    } finally {
      await client.close();
    }
  });

  void test("patches a committed beat with edits, read first with scene_get", async () => {
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "patch", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client({ name: "claude-code", version: "0" });
    await client.connect(transport);
    try {
      const first = await client.callTool({
        name: "scene_beat",
        arguments: {
          params: { s: { value: 0, min: 0, max: 1 } },
          script: [
            { say: "Two boxes." },
            {
              add: [
                { id: "r1", use: "Box", props: { label: "one", width: 2 } },
                {
                  id: "r2",
                  use: "Box",
                  props: { label: "two", width: 2 },
                  place: { beside: "r1", gap: 0.4 },
                },
              ],
            },
          ],
        },
      });
      assert.equal(first.isError ?? false, false, textOf(first));
      const read = textOf(
        await client.callTool({ name: "scene_get", arguments: { beat: "b1" } }),
      );
      assert.equal(
        read,
        [
          'b1 as committed, one step per line, steps counted from 1. To change it, send scene_beat "replace": "b1" with "edits": [{"old", "new"}] to this text.',
          "",
          '{"params": {"s":{"value":0,"min":0,"max":1}},',
          ' "script": [',
          '  {"say":"Two boxes."},',
          '  {"add":[{"id":"r1","use":"Box","props":{"label":"one","width":2}},{"id":"r2","use":"Box","props":{"label":"two","width":2},"place":{"beside":"r1","gap":0.4}}]}',
          " ]}",
        ].join("\n"),
      );
      const missing = await client.callTool({
        name: "scene_get",
        arguments: { beat: "b4" },
      });
      assert.equal(missing.isError, true);
      assert.equal(
        textOf(missing),
        'beat: there is no beat or draft "b4"; the beats are b1',
      );
      // Drafted, then committed with the same edits sent again.
      const patch = {
        replace: "b1",
        edits: [
          { old: '"width": 2', new: '"width": 1.6', all: true },
          { old: '"gap": 0.4', new: '"gap": 0.8' },
        ],
      };
      const check = await client.callTool({
        name: "scene_beat",
        arguments: { ...patch, draft: true },
      });
      assert.match(
        textOf(check),
        /^ok: draft d[0-9a-f]{6} would replace b1 with no warnings, and the beats after it still work with it \(checked in place of b1\)\./,
      );
      const committed = await client.callTool({
        name: "scene_beat",
        arguments: patch,
      });
      assert.match(
        textOf(committed),
        /^ok: replaced b1 at \d\d:\d\d:\d\d, which keeps its id\./,
      );
      assert.match(textOf(committed), /r2 +Box .*width:1\.6/);
      const refused = await client.callTool({
        name: "scene_beat",
        arguments: { replace: "b1", edits: [{ old: '"gap": 0.4', new: "" }] },
      });
      assert.equal(refused.isError, true);
      assert.equal(
        textOf(refused),
        [
          "rejected; nothing was committed. Fix these and resubmit:",
          `error: edits[0]: "old" is not in b1's JSON. The nearest text there, in step 2 (node "r2", place.gap), is "\\"gap\\":0.8". scene_get with "beat": "b1" shows it as committed`,
        ].join("\n"),
      );
    } finally {
      await client.close();
    }
  });

  void test("hands the view its fonts and MathJax in pieces no host keeps out of the conversation", async (t) => {
    const manifest = await fs
      .readFile(
        new URL("../../viewer/dist-chunks/manifest.json", import.meta.url),
        "utf8",
      )
      .catch(() => null);
    if (manifest === null) {
      t.skip("run pnpm build");
      return;
    }
    const files = Object.values(JSON.parse(manifest) as Record<string, string>);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "chunks", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const client = new Client(
      { name: "claude-ai", version: "0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": {
              mimeTypes: ["text/html;profile=mcp-app"],
            },
          },
        },
      },
    );
    await client.connect(transport);
    try {
      const chunk = async (file: string, encoding: "gzip" | "identity") => {
        const pieces: Buffer[] = [];
        let size = Infinity;
        for (let offset = 0; offset < size;) {
          const r = await client.callTool({
            name: "scene_view_chunk",
            arguments: { file, offset, encoding },
          });
          assert.notEqual(r.isError, true, textOf(r));
          // claude.ai keeps a result over about 150,000 characters out
          // of the conversation, and the view would never see it.
          assert.ok(JSON.stringify(r).length < 140_000);
          const p = r.structuredContent as { size: number; data: string };
          size = p.size;
          const bytes = Buffer.from(p.data, "base64");
          assert.ok(bytes.length > 0);
          pieces.push(bytes);
          offset += bytes.length;
        }
        const whole = Buffer.concat(pieces);
        return encoding === "gzip" ? zlib.gunzipSync(whole) : whole;
      };
      for (const file of files) {
        const bytes = await chunk(file, "gzip");
        const digest = createHash("sha256")
          .update(bytes)
          .digest("hex")
          .slice(0, 16);
        assert.equal(file.split("-")[1]?.split(".")[0], digest, file);
      }
      assert.deepEqual(
        await chunk(files[0]!, "identity"),
        await chunk(files[0]!, "gzip"),
      );
      // A build's chunk this server lacks, and a name no chunk has.
      const missing = await client.callTool({
        name: "scene_view_chunk",
        arguments: { file: "math-0000000000000000.js" },
      });
      assert.equal(missing.isError, true);
      assert.match(textOf(missing), /no chunk math-0000000000000000\.js/);
      const odd = await client.callTool({
        name: "scene_view_chunk",
        arguments: { file: "../shell.html" },
      });
      assert.equal(odd.isError, true);
    } finally {
      await client.close();
    }
  });

  void test("serves a session's view from another process than the one that committed it", async () => {
    // Claude Desktop starts more than one server process and may send the
    // view's calls to a different one than the call that made the turn.
    const ui = {
      extensions: {
        "io.modelcontextprotocol/ui": {
          mimeTypes: ["text/html;profile=mcp-app"],
        },
      },
    };
    const start = async (name: string) => {
      const t = new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "--port", "0"],
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "pipe",
      });
      const c = new Client({ name, version: "0" }, { capabilities: ui });
      await c.connect(t);
      return c;
    };
    const a = await start("claude-ai");
    const b = await start("local-agent-mode");
    try {
      const committed = await a.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "One dot." }, { add: { id: "dot", use: "Dot" } }],
        },
      });
      const session = committedOf(committed).session;
      // Captions turned off in a view served by one process reach a view
      // served by another: the setting is kept by the host, not the
      // process, and the state's stamp moves with it.
      const viewState = async (known?: string) =>
        (
          await b.callTool({
            name: "scene_view_state",
            arguments: { session, ...(known === undefined ? {} : { known }) },
          })
        ).structuredContent as {
          stamp: string;
          same?: boolean;
          prefs?: unknown;
        };
      const before = await viewState();
      await a.callTool({
        name: "scene_view_event",
        arguments: {
          session,
          kind: "prefs",
          beat: "b1",
          captionsOn: false,
          muted: true,
        },
      });
      const after = await viewState(before.stamp);
      assert.notEqual(after.same, true, "the stamp moved, so views catch up");
      assert.deepEqual(after.prefs, { captionsOn: false, muted: true });
      // A setting is the person's, not the session's: nothing for Claude.
      assert.doesNotMatch(
        textOf(await a.callTool({ name: "scene_get", arguments: {} })),
        /prefs|caption/i,
      );
      const state = await b.callTool({
        name: "scene_view_state",
        arguments: { session },
      });
      assert.deepEqual(
        (state.structuredContent as { beats: { id: string }[] }).beats.map(
          (x) => x.id,
        ),
        ["b1"],
      );
      // A view watching for edits sends the stamp it has, and while
      // nothing changed gets only that back.
      const stamp = (state.structuredContent as { stamp: string }).stamp;
      const same = await b.callTool({
        name: "scene_view_state",
        arguments: { session, known: stamp },
      });
      assert.deepEqual(same.structuredContent, { stamp, same: true });
      await b.callTool({
        name: "scene_view_event",
        arguments: { session, kind: "param", beat: "b1", param: "x", value: 2 },
      });
      assert.match(
        textOf(await a.callTool({ name: "scene_get", arguments: {} })),
        /set x 2 \(on b1\)/,
      );
    } finally {
      await a.close();
      await b.close();
    }
  });

  void test("scene_show opens one view per reply, and the record keeps where each reply begins", async () => {
    const t = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "-s", "replies", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    // A client that renders MCP Apps, as Claude Desktop does.
    const c = new Client(
      { name: "claude-ai", version: "0" },
      {
        capabilities: {
          extensions: {
            "io.modelcontextprotocol/ui": {
              mimeTypes: ["text/html;profile=mcp-app"],
            },
          },
        },
      },
    );
    await c.connect(t);
    const dot = (say: string, id: string) => ({
      script: [{ say }, { add: { id, use: "Dot", place: { at: "center" } } }],
    });
    const beat = async (args: Record<string, unknown>) => {
      const r = await c.callTool({ name: "scene_beat", arguments: args });
      assert.equal(r.isError ?? false, false, textOf(r));
      return r;
    };
    const show = async () => {
      const r = await c.callTool({ name: "scene_show", arguments: {} });
      assert.equal(r.isError ?? false, false, textOf(r));
      return r.structuredContent as {
        ok: boolean;
        session: string;
        reply: number;
        from: string;
      };
    };
    const record = async () =>
      JSON.parse(
        await fs.readFile(
          path.join(home, "sessions", "replies", "session.json"),
          "utf8",
        ),
      ) as { replies?: number[]; beats: { id: string; reply?: number }[] };
    try {
      // The view hangs on scene_show alone; scene_beat declares none, so
      // adding a beat never opens another view.
      const { tools } = await c.listTools();
      const uri = (name: string) =>
        (
          tools.find((x) => x.name === name)?._meta as
            | { ui?: { resourceUri?: string } }
            | undefined
        )?.ui?.resourceUri;
      assert.equal(uri("scene_show"), "ui://vizmode/scene.html");
      assert.equal(uri("scene_beat"), undefined);

      // The first reply: one scene_show, then two beats.
      const first = await show();
      assert.equal(first.ok, true);
      assert.equal(first.session, "replies");
      assert.equal(first.reply, 0);
      assert.equal(first.from, "b1");
      const b1 = await beat(dot("One dot.", "a"));
      // Where views render, the note says where the beat plays, and asks
      // for a scene_show in a reply that has not called it.
      assert.match(
        textOf(b1),
        /plays in the view this reply's scene_show opened; if this reply has not called scene_show, call it now/,
      );
      await beat(dot("Another dot.", "b"));

      // The second reply: its view starts at b3. A replacement of b1
      // made in it is its own too, so it plays in the view the user is
      // reading rather than one far up the conversation.
      const second = await show();
      assert.equal(second.reply, 1);
      assert.equal(second.from, "b3");
      await beat(dot("A third dot.", "c"));
      await beat({ ...dot("One dot, again.", "a"), replace: "b1" });

      // A third reply forgets scene_show: its beat goes to the second
      // reply's view, the latest, which follows it.
      await beat(dot("A fourth dot.", "d"));

      const r = await record();
      assert.deepEqual(r.replies, [0, 2]);
      assert.deepEqual(
        r.beats.map((b) => [b.id, b.reply]),
        [
          ["b1", 1],
          ["b2", 0],
          ["b3", 1],
          ["b4", 1],
        ],
      );
      // The view reads the replies, and when each one's view last
      // appeared, so the next reply's view can wait for it to play.
      await c.callTool({
        name: "scene_view_event",
        arguments: {
          session: "replies",
          kind: "open",
          beat: "b1",
          reply: 0,
        },
      });
      const state = (
        await c.callTool({
          name: "scene_view_state",
          arguments: { session: "replies" },
        })
      ).structuredContent as {
        stamp: string;
        replies: { first: number; opened?: string }[];
      };
      assert.equal(state.replies.length, 2);
      assert.deepEqual(state.replies[1], { first: 2 });
      assert.equal(state.replies[0]!.first, 0);
      assert.ok(state.replies[0]!.opened !== undefined);
      // A new reply moves the stamp before any beat of it, so the view
      // of the reply before learns its own is over.
      await show();
      const later = (
        await c.callTool({
          name: "scene_view_state",
          arguments: { session: "replies", known: state.stamp },
        })
      ).structuredContent as { same?: boolean };
      assert.notEqual(later.same, true);
      assert.deepEqual((await record()).replies, [0, 2, 4]);
    } finally {
      await c.close();
    }
  });

  void test("a restarted server reopens the session a conversation was using", async () => {
    const start = async () => {
      const t = new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "--port", "0"],
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
        stderr: "pipe",
      });
      const c = new Client({ name: "claude-code", version: "0" });
      await c.connect(t);
      return c;
    };
    const before = await start();
    const first = await before.callTool({
      name: "scene_beat",
      arguments: {
        library: {
          Mark: `import { component, z, circle } from "vizmode";
export default component({ props: z.object({}), render: () => circle(0.3) });`,
        },
        script: [{ say: "A mark." }, { add: { id: "m", use: "Mark" } }],
      },
    });
    const name = /^session: ([\w-]+)$/m.exec(textOf(first))?.[1];
    assert.ok(name !== undefined, "the commit's readout names the session");
    await before.close();

    // The app restarts: a new process, a new, empty session.
    const after = await start();
    try {
      const empty = textOf(
        await after.callTool({ name: "scene_get", arguments: {} }),
      );
      assert.doesNotMatch(empty, new RegExp(name));
      assert.match(empty, /reopen that story with scene_open/);

      const missing = await after.callTool({
        name: "scene_open",
        arguments: { session: "../elsewhere" },
      });
      assert.equal(missing.isError, true);

      const reopened = await after.callTool({
        name: "scene_open",
        arguments: { session: name },
      });
      assert.match(textOf(reopened), /reopened: 1 turns/);
      const next = await after.callTool({
        name: "scene_beat",
        arguments: {
          script: [
            { say: "Another mark." },
            { add: { id: "n", use: "Mark", place: { at: [2, 0] } } },
          ],
        },
      });
      assert.equal(next.isError ?? false, false, textOf(next));
      assert.equal(committedOf(next).beat, "b2");
      assert.equal(committedOf(next).session, name);
    } finally {
      await after.close();
    }
  });

  void test("checks a mechanism over several values, and edits a component in place", async () => {
    const home = await tempDir("vizmode-mcp-");
    const t = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const c = new Client({ name: "claude-code", version: "0" });
    await c.connect(t);
    const crank = `
import { component, z, group, line, circle, cycle, window, polar, blob, scatter } from "vizmode";
export default component({
  props: z.object({ s: z.number() }),
  render(p) {
    const { phase } = cycle(p.s);
    const cell = blob(1.5, 1, { key: "cell", seed: 2, fill: "teal-dark" });
    const dots = scatter(8, cell, { seed: 1, margin: 0.1 });
    return [
      cell,
      group({ key: "dots" }, dots.map((q, i) => circle(0.05, { key: "d" + i, at: q, fill: "gold" }))),
      group({ key: "arm", clip: [-1.5, -1, 1.5, 1], opacity: 0.5 + 0.5 * window(phase, 0.2, 0.4) }, [line([0, 0], polar(2, 360 * phase), { key: "l", color: "gold" })]),
    ];
  },
});`;
    try {
      const committed = await c.callTool({
        name: "scene_beat",
        arguments: {
          library: { Crank: crank },
          params: { s: { value: 0, min: 0, max: 4 } },
          script: [
            { say: "A crank." },
            { add: { id: "k", use: "Crank", props: { s: { $: "s" } } } },
          ],
        },
      });
      assert.equal(committed.isError ?? false, false, textOf(committed));
      // A sweep is scene_frame's; a beat has none.
      const unswept = await c.callTool({
        name: "scene_beat",
        arguments: {
          script: [{ say: "It turns." }],
          sweep: { s: [0.1, 0.35, 0.6] },
        },
      });
      assert.equal(unswept.isError, true);
      assert.match(
        textOf(unswept),
        /^error: beat: unknown key "sweep"; .*"sweep" goes to scene_frame/m,
      );
      const drafted = await c.callTool({
        name: "scene_beat",
        arguments: {
          draft: true,
          script: [
            { say: "It turns once, and stops." },
            { animate: "s", to: 1, over: "line" },
          ],
        },
      });
      const id = /draft (d[0-9a-f]{6})/.exec(textOf(drafted))?.[1];
      assert.ok(id !== undefined, textOf(drafted));
      const sweep = await c.callTool({
        name: "scene_frame",
        arguments: { beat: id, sweep: { s: [0.1, 0.35, 0.6] } },
      });
      assert.match(
        textOf(sweep),
        /at each of s = 0\.1; s = 0\.35; s = 0\.6, as it would commit now/,
      );
      assert.ok(
        ((sweep.content ?? []) as Content[]).some((x) => x.type === "image"),
      );
      // A region shapes each tile of a sweep, as it does a single frame:
      // a region taller than wide makes a sheet taller than the whole's.
      const shapeOf = (r: Awaited<ReturnType<typeof c.callTool>>) => {
        const image = ((r.content ?? []) as Content[]).find(
          (x) => x.type === "image",
        ) as { data: string } | undefined;
        assert.ok(image !== undefined, textOf(r));
        const png = Buffer.from(image.data, "base64");
        return png.readUInt32BE(20) / png.readUInt32BE(16);
      };
      const tall = await c.callTool({
        name: "scene_frame",
        arguments: {
          beat: id,
          sweep: { s: [0.1, 0.35, 0.6] },
          region: [-2, -4, 2, 4],
        },
      });
      assert.ok(shapeOf(tall) > 1.5 * shapeOf(sweep), textOf(tall));
      // The middle of a draft, and the parts a node draws, before commit.
      const moments = await c.callTool({
        name: "scene_frame",
        arguments: { beat: id, at: ["once", "stops"] },
      });
      assert.match(
        textOf(moments),
        /as each of "once", "stops" begins, then its end, left to right/,
      );
      const parts = await c.callTool({
        name: "scene_frame",
        arguments: { beat: id, parts: "k" },
      });
      assert.match(
        textOf(parts),
        /\n"k" \(Crank\): its keyed elements[^]*\n {2}arm {2}at /,
      );
      const edited = await c.callTool({
        name: "scene_beat",
        arguments: {
          library: {
            Crank: { edits: [{ old: 'color: "gold"', new: 'color: "red"' }] },
          },
          script: [{ say: "Now red." }],
        },
      });
      assert.equal(edited.isError ?? false, false, textOf(edited));
      const source = textOf(
        await c.callTool({
          name: "scene_library",
          arguments: { name: "Crank" },
        }),
      );
      assert.match(source, /key: "l", color: "red"/);
      // Part of it, by its lines or a text it holds, under its mark,
      // which the readout's library line gives too.
      const part = textOf(
        await c.callTool({
          name: "scene_library",
          arguments: { name: "Crank", find: 'color: "red"' },
        }),
      );
      const mark =
        /^Crank (#[0-9a-f]{8}), \d+ lines; 1 line holds "color: \\"red\\"":\n/.exec(
          part,
        )?.[1];
      assert.ok(mark !== undefined, part);
      assert.match(part, /\n {2,3}\d+\| .*key: "l", color: "red"/);
      const get = textOf(
        await c.callTool({ name: "scene_get", arguments: {} }),
      );
      assert.ok(get.includes(`Crank ${mark} (`), get);
      const head = textOf(
        await c.callTool({
          name: "scene_library",
          arguments: { name: "Crank", lines: [1, 2] },
        }),
      );
      assert.match(head, /; lines 1 to 2:\n {3}1\| \n {3}2\| import /);
    } finally {
      await c.close();
    }
  });

  void test("a beat's keys arrive as sent: unknown ones named, not dropped, and ones that differ only in case kept apart", async () => {
    const home = await tempDir("vizmode-mcp-");
    const t = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const c = new Client({ name: "claude-code", version: "0" });
    await c.connect(t);
    try {
      const r = await c.callTool({
        name: "scene_beat",
        arguments: { storry: { title: "x" }, script: [{ say: "Hi." }] },
      });
      assert.equal(r.isError, true);
      assert.match(textOf(r), /beat: unknown key "storry"/);
      // Keys that differ only in case are two keys, on the way in and
      // in the lexicon: "pronounce" takes both, each matching the line
      // that writes it so.
      const both = await c.callTool({
        name: "scene_beat",
        arguments: {
          story: {
            pronounce: { scoliosis: "skoh-lee", Scoliosis: "Skoh-lee" },
          },
          script: [{ say: "Scoliosis bends; scoliosis curves." }],
        },
      });
      assert.notEqual(both.isError, true, textOf(both));
      assert.match(
        textOf(both),
        /^pronounced: scoliosis as "skoh-lee" · Scoliosis as "Skoh-lee"$/m,
      );
    } finally {
      await c.close();
    }
  });

  void test("exports the story as a web page, never over an existing file", async () => {
    const home = await tempDir("vizmode-mcp-");
    const t = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const c = new Client({ name: "claude-code", version: "0" });
    await c.connect(t);
    const exported = (args: Record<string, unknown>) =>
      c.callTool({ name: "scene_export", arguments: args });
    try {
      assert.match(textOf(await exported({ format: "html" })), /no beats yet/);
      const r = await c.callTool({
        name: "scene_beat",
        arguments: {
          story: { title: "A dot" },
          script: [
            { say: "Here is a dot." },
            { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
          ],
        },
      });
      assert.equal(r.isError ?? false, false, textOf(r));
      const done = textOf(await exported({ format: "html" }));
      const file = /to (\/\S+\/a-dot\.html)\. It plays with no server/.exec(
        done,
      )?.[1];
      assert.ok(file !== undefined, done);
      assert.match(
        done,
        /downloads from http:\/\/127\.0\.0\.1:\d+\/api\/sessions\/[\w-]+\/export\.html/,
      );
      assert.match(await fs.readFile(file, "utf8"), /<title>A dot<\/title>/);
      const again = await exported({ format: "html", path: file });
      assert.equal(again.isError, true);
      assert.match(textOf(again), /already exists; name a new file/);
      const relative = await exported({ format: "html", path: "dot.html" });
      assert.match(textOf(relative), /not an absolute path to an \.html file/);
      const chosen = path.join(home, "chosen.html");
      assert.match(
        textOf(await exported({ format: "html", path: chosen })),
        /standalone web page/,
      );
      assert.ok((await fs.stat(chosen)).size > 1_000_000);
      await fs.rm(path.dirname(file), { recursive: true });
    } finally {
      await c.close();
    }
  });

  void test("exports the story as a video, telling of its progress", async () => {
    const home = await tempDir("vizmode-mcp-");
    const t = new StdioClientTransport({
      command: process.execPath,
      args: [cli, "serve", "--no-open", "--port", "0"],
      env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      stderr: "pipe",
    });
    const c = new Client({ name: "claude-code", version: "0" });
    await c.connect(t);
    const exported = (args: Record<string, unknown>) =>
      c.callTool({ name: "scene_export", arguments: args });
    try {
      const committed = await c.callTool({
        name: "scene_beat",
        arguments: {
          story: { title: "Dots" },
          script: [
            { say: "A dot." },
            { add: { id: "d", use: "Dot", props: { at: [0, 0] } } },
          ],
        },
      });
      assert.equal(committed.isError ?? false, false, textOf(committed));
      const bad = await exported({ format: "video", width: 1001 });
      assert.equal(bad.isError, true);
      assert.match(textOf(bad), /^width: 1001 won't do/);
      const html = await exported({
        format: "video",
        path: path.join(home, "dots.html"),
      });
      assert.match(textOf(html), /not an absolute path to an \.mp4 file/);

      const progress: { progress: number; message?: string | undefined }[] = [];
      const r = await c.callTool(
        {
          name: "scene_export",
          arguments: { format: "video", width: 640, fps: 10 },
        },
        { onprogress: (p) => progress.push(p) },
      );
      assert.equal(r.isError ?? false, false, textOf(r));
      const done = textOf(r);
      const file =
        /as a video to (\/\S+\/dots\.mp4): 0:0\d, 640×360 at 10 fps, [\d.]+ MB, silent, .*captions as a track/.exec(
          done,
        )?.[1];
      assert.ok(file !== undefined, done);
      assert.match(
        done,
        /downloads from http:\/\/127\.0\.0\.1:\d+\/api\/sessions\/[\w-]+\/export\.mp4/,
      );
      assert.ok((await fs.stat(file)).size > 0);
      assert.ok(progress.length >= 2, `${progress.length} notifications`);
      assert.equal(progress.at(-1)?.message, "finishing the file");
      const again = await exported({ format: "video", path: file });
      assert.match(textOf(again), /already exists; name a new file/);
      await fs.rm(path.dirname(file), { recursive: true });
    } finally {
      await c.close();
    }
  });
});
