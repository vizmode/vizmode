/**
 * The site's wording of what the service answers, and the install
 * links: the words a person reads, and links that must decode to the
 * one endpoint.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  MCP_ENDPOINT,
  claudeCodeCommand,
  claudeConnectorLink,
  clients,
  cursorLink,
  vscodeLink,
} from "../src/install/clients.ts";
import {
  audienceLabel,
  duration,
  publishBlockers,
  statuses,
} from "../src/present.ts";

void suite("wording", () => {
  void test("lengths read as a player shows them", () => {
    assert.equal(duration(0), "0:00");
    assert.equal(duration(133), "2:13");
    assert.equal(duration(3725), "1:02:05");
  });

  void test("a general audience goes unsaid", () => {
    assert.equal(audienceLabel("general"), null);
    assert.equal(audienceLabel("child"), "For kids");
  });

  void test("a story's standing: shared and published apart, private when neither", () => {
    const base = { share: null, publication: null };
    assert.deepEqual(
      statuses(base).map((s) => s.label),
      ["Private"],
    );
    const share = { shareId: "x", sharedAt: "2026-12-06T00:00:00Z" };
    const publication = {
      state: "declined" as const,
      category: "science" as const,
      submittedAt: "2026-12-06T00:00:00Z",
      galleryId: null,
      reason: "It names a private person.",
      license: null,
    };
    assert.deepEqual(
      statuses({ share, publication }).map((s) => [s.label, s.tone]),
      [
        ["Not accepted", "attention"],
        ["Shared by link", "quiet"],
      ],
    );
  });

  void test("says before publishing what a story still needs", () => {
    assert.deepEqual(
      publishBlockers({
        title: "T",
        description: "D",
        voiced: true,
        beats: 3,
      }),
      [],
    );
    assert.equal(
      publishBlockers({
        title: null,
        description: null,
        voiced: false,
        beats: 2,
      }).length,
      3,
    );
    assert.deepEqual(
      publishBlockers({
        title: null,
        description: null,
        voiced: false,
        beats: 0,
      }),
      ["It has no beats yet."],
    );
  });
});

void suite("install links", () => {
  void test("each names the one endpoint", () => {
    const claude = new URL(claudeConnectorLink());
    assert.equal(claude.searchParams.get("connectorUrl"), MCP_ENDPOINT);
    const cursor = new URL(cursorLink());
    assert.deepEqual(JSON.parse(atob(cursor.searchParams.get("config")!)), {
      url: MCP_ENDPOINT,
    });
    const vscode = vscodeLink();
    assert.deepEqual(
      JSON.parse(
        decodeURIComponent(vscode.slice("vscode:mcp/install?".length)),
      ),
      { name: "vizmode", type: "http", url: MCP_ENDPOINT },
    );
    assert.equal(
      claudeCodeCommand(),
      "claude mcp add --transport http vizmode https://mcp.vizmode.ai",
    );
  });

  void test("every client is listed with steps, Claude first", () => {
    const all = clients();
    assert.equal(all[0]?.name, "Claude");
    for (const c of all) {
      assert.ok(c.steps.length > 0, c.id);
    }
    assert.ok(
      all.some((c) => c.steps.some((s) => s.code === MCP_ENDPOINT)),
      "the endpoint, to copy",
    );
  });
});
