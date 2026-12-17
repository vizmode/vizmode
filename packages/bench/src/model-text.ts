/**
 * Every text a model reads from VizMode before it writes anything, as a
 * running server gives it: the instructions, each tool's description and
 * its arguments' descriptions, the manual, and every page of every
 * guide. The leakage check (prompts.ts's `leaks`) holds the bench's
 * prompts and claims apart from it.
 */

import { GUIDE_PAGES } from "@vizmode/core";
import type { Client } from "@modelcontextprotocol/client";

/** The descriptions in a JSON schema, each named by its path. */
function schemaTexts(
  schema: unknown,
  where: string,
): { name: string; text: string }[] {
  if (schema === null || typeof schema !== "object") {
    return [];
  }
  const o = schema as Record<string, unknown>;
  return [
    ...(typeof o["description"] === "string"
      ? [{ name: where, text: o["description"] }]
      : []),
    ...Object.entries(o).flatMap(([k, v]) =>
      k === "description" ? [] : schemaTexts(v, `${where}.${k}`),
    ),
  ];
}

function textOf(r: { content?: unknown }): string {
  return (
    (Array.isArray(r.content) ? r.content : []) as {
      type: string;
      text?: string;
    }[]
  )
    .filter((b) => b.type === "text")
    .map((b) => b.text ?? "")
    .join("\n");
}

/** The model-facing texts of the server a client is connected to. */
export async function modelTexts(
  client: Client,
): Promise<{ name: string; text: string }[]> {
  const { tools } = await client.listTools();
  const texts = [
    { name: "the instructions", text: client.getInstructions() ?? "" },
    ...tools.flatMap((t) => [
      { name: `${t.name}'s description`, text: t.description ?? "" },
      ...schemaTexts(t.inputSchema, t.name),
    ]),
    {
      name: "the manual",
      text: textOf(
        await client.callTool({ name: "scene_guide", arguments: {} }),
      ),
    },
  ];
  for (const page of GUIDE_PAGES) {
    texts.push({
      name: `the ${page} guide`,
      text: textOf(
        await client.callTool({
          name: "scene_guide",
          arguments: { topic: page },
        }),
      ),
    });
  }
  return texts;
}
