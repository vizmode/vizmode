/**
 * Drives a running vizmode-mcp as Claude Code does, with the MCP SDK's
 * client over Streamable HTTP: it signs in through vizmode-auth's
 * stand-in provider with the SDK's OAuth support, commits a short story
 * of two beats, drafts a third, reads the scene, and draws a frame and
 * a film, and writes the pictures to a folder to be looked at.
 *
 * Run `pnpm dev` first, then
 *   node scripts/drive.ts [--url http://localhost:8787] [--out <dir>]
 *     [--email ada@example.com]
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import { Browser } from "../../auth/test/browser.ts";
import { connectSignedIn } from "../test/oauth-client.ts";

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:8787" },
    out: { type: "string" },
    email: { type: "string", default: "ada@example.com" },
  },
});
const out =
  values.out ?? (await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-drive-")));
await fs.mkdir(out, { recursive: true });

/** A first beat: a title, a ring of steps, and narration. */
export const STORY = [
  {
    story: {
      title: "The water cycle",
      description: "How water moves between sea, sky and land.",
    },
    script: [
      { say: "Water never stays put: it cycles between sea, sky and land." },
      {
        add: {
          id: "title",
          use: "Text",
          props: { text: "The water cycle", size: 0.5 },
          place: { at: "top" },
        },
      },
      { say: "The sun warms the sea, and water rises as vapor." },
      {
        add: [
          {
            id: "sea",
            use: "Box",
            props: { label: "Sea", width: 2, height: 0.8 },
          },
          {
            id: "sky",
            use: "Box",
            props: { label: "Clouds", width: 2, height: 0.8 },
          },
          {
            id: "land",
            use: "Box",
            props: { label: "Land", width: 2, height: 0.8 },
          },
          {
            id: "cycle",
            use: "Cycle",
            props: { items: ["sea", "sky", "land"] },
            place: { at: "center" },
          },
        ],
        at: ["sun", "sea", "vapor"],
      },
    ],
  },
  {
    script: [
      { say: "Rain falls on the land, and rivers carry it home." },
      { focus: ["land"], at: "Rain" },
      { pulse: "sea", at: "home" },
    ],
  },
];

type Content = { type: string; text?: string; data?: string };

const browser = new Browser((input, init) => fetch(input, init));
const { client, provider } = await connectSignedIn(new URL(values.url), {
  browser,
  email: values.email,
});
console.log(
  `signed in as ${values.email}, client ${provider.client?.client_id ?? "?"}`,
);
for (const step of browser.visited) {
  console.log(`  ${step.length > 150 ? `${step.slice(0, 150)}…` : step}`);
}

async function call(
  name: string,
  args: Record<string, unknown> = {},
): Promise<Content[]> {
  const t0 = performance.now();
  const r = (await client.callTool({ name, arguments: args })) as {
    content: Content[];
    isError?: boolean;
  };
  const ms = Math.round(performance.now() - t0);
  const text = r.content
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  console.log(
    `${r.isError === true ? "ERROR " : ""}${name} (${ms} ms): ${text.split("\n").slice(0, 3).join(" | ")}`,
  );
  if (r.isError === true) {
    throw new Error(`${name} failed:\n${text}`);
  }
  return r.content;
}

async function save(name: string, content: Content[]): Promise<void> {
  const image = content.find((c) => c.type === "image");
  if (image?.data !== undefined) {
    const file = path.join(out, name);
    await fs.writeFile(file, Buffer.from(image.data, "base64"));
    console.log(`  wrote ${file}`);
  }
}

const { tools } = await client.listTools();
console.log(`tools: ${tools.map((t) => t.name).join(", ")}`);
for (const beat of STORY) {
  await call("scene_beat", beat);
}
await save(
  "draft.png",
  await call("scene_beat", {
    draft: true,
    script: [{ say: "A draft, never committed." }, { pulse: "sky" }],
  }),
);
await call("scene_get");
await save("frame.png", await call("scene_frame", { beat: "b1" }));
await save(
  "frame-at.png",
  await call("scene_frame", { beat: "b1", at: "vapor" }),
);
await save("film.png", await call("scene_film", { beat: "b2", frames: 6 }));
await client.close();
console.log(`pictures in ${out}`);
