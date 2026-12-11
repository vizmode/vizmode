/**
 * The hosted server's tools carry the annotations the Connectors
 * Directory reviews (notebooks/hosting.md, 2026-12-10), as a signed-in
 * client lists them from the Worker in workerd: the model's tools, and
 * for a client that shows views, scene_show, the view's tools and its
 * sharing tools too, at the root and at the unvoiced endpoint alike. The
 * list is the one tools/list answers, so a wrapper that dropped a hint
 * would fail here as a missing one would.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { feedbackPrimer } from "@vizmode/core/hosted";
import { annotationProblems } from "../../core/test/annotations.ts";
import type { Stack } from "./stack.ts";
import {
  MCP_URL,
  UNVOICED_URL,
  built,
  person,
  refused,
  stack,
} from "./stack.ts";

/** The tools only a client that shows views is given. */
const VIEW_TOOLS = [
  "scene_show",
  "scene_view_state",
  "scene_view_asset",
  "scene_view_chunk",
  "scene_view_event",
  "scene_view_report",
  "scene_view_narrate",
  "scene_view_sharing",
  "scene_view_set_sharing",
  "scene_view_embed",
  "scene_view_site_link",
];

void suite(
  "the hosted tools' annotations",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    for (const [client, views, endpoint] of [
      ["claude-code", false, MCP_URL],
      ["claude-ai", true, MCP_URL],
      ["claude-code", false, UNVOICED_URL],
      ["claude-ai", true, UNVOICED_URL],
    ] as const) {
      void test(`every tool ${endpoint.pathname} lists to ${client} has its title in annotations, readOnlyHint, and destructiveHint where it writes`, async () => {
        const p = await person(s, "ada@example.com", true, client, endpoint);
        try {
          const { tools } = await p.client.listTools();
          const names = tools.map((t) => t.name);
          assert.ok(names.includes("scene_series"));
          assert.ok(names.includes("scene_series_change"));
          for (const name of VIEW_TOOLS) {
            assert.equal(names.includes(name), views, name);
          }
          assert.deepEqual(annotationProblems(tools), []);
          // A report reaches the developers from here, so it is offered
          // only when the person asks.
          assert.equal(
            tools.find((t) => t.name === "scene_feedback")?.description,
            feedbackPrimer("developers"),
          );
        } finally {
          await p.client.close();
        }
        assert.deepEqual(refused(s.server), []);
      });
    }
  },
);
