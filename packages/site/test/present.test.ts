/**
 * The site's wording of what the service answers, and the install
 * links: the words a person reads, and links that must decode to the
 * one endpoint.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  MCP_ENDPOINT,
  byWay,
  claudeCodeCommand,
  claudeConnectorLink,
  claudeOrgConnectorLink,
  clients,
  codexCommand,
  geminiCommand,
  grokBuildLink,
  textParts,
  vscodeLink,
} from "../src/install/clients.ts";
import {
  audienceLabel,
  duration,
  narrationWords,
  publishRequirements,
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
      prepared: true,
      change: null,
    };
    assert.deepEqual(
      statuses({ share, publication }).map((s) => [s.label, s.tone]),
      [
        ["Not accepted", "attention"],
        ["Shared by link", "quiet"],
      ],
    );
  });

  void test("a published story's changes are said beside it while review decides", () => {
    const published = {
      state: "published" as const,
      category: "science" as const,
      submittedAt: "2026-12-06T00:00:00Z",
      galleryId: "g1",
      reason: null,
      license: null,
      prepared: true,
    };
    const change = (
      state: "in-review" | "held" | "declined",
      prepared = true,
    ) => ({
      state,
      submittedAt: "2026-12-07T00:00:00Z",
      reason: state === "in-review" ? null : "A link goes nowhere.",
      license: null,
      prepared,
    });
    const shown = (c: ReturnType<typeof change> | null) =>
      statuses({
        share: null,
        publication: { ...published, change: c },
      }).map((s) => [s.label, s.tone]);
    assert.deepEqual(shown(null), [["In the gallery", "cue"]]);
    assert.deepEqual(shown(change("in-review")), [
      ["In the gallery", "cue"],
      ["Changes in review", "quiet"],
    ]);
    assert.deepEqual(shown(change("held")), [
      ["In the gallery", "cue"],
      ["Changes held for a person", "quiet"],
    ]);
    assert.deepEqual(shown(change("declined")), [
      ["In the gallery", "cue"],
      ["Changes not accepted", "attention"],
    ]);
    // Being kept for review is still in review; never kept, it asks to
    // be submitted again.
    assert.deepEqual(shown(change("in-review", false)), [
      ["In the gallery", "cue"],
      ["Changes in review", "quiet"],
    ]);
    assert.deepEqual(shown(change("held", false)), [
      ["In the gallery", "cue"],
      ["Changes not submitted", "attention"],
    ]);
  });

  void test("a story that could not be kept for review asks to be submitted again", () => {
    const publication = (state: "in-review" | "held", prepared: boolean) => ({
      state,
      category: "science" as const,
      submittedAt: "2026-12-06T00:00:00Z",
      galleryId: null,
      reason: prepared
        ? null
        : "The story changed while it was being submitted.",
      license: null,
      prepared,
      change: null,
    });
    const shown = (p: ReturnType<typeof publication>) =>
      statuses({ share: null, publication: p }).map((s) => [s.label, s.tone]);
    assert.deepEqual(shown(publication("in-review", false)), [
      ["In review", "quiet"],
    ]);
    assert.deepEqual(shown(publication("held", true)), [
      ["Held for a person", "quiet"],
    ]);
    assert.deepEqual(shown(publication("held", false)), [
      ["Not submitted", "attention"],
    ]);
  });

  void test("says before publishing what a story still needs, and what the person can do about each", () => {
    const met = publishRequirements({
      title: "T",
      description: "D",
      voiced: true,
    });
    assert.ok(met.every((r) => r.met));
    const unmet = publishRequirements({
      title: null,
      description: null,
      voiced: false,
    });
    assert.deepEqual(
      unmet.map((r) => [r.key, r.met]),
      [
        ["title", false],
        ["description", false],
        ["voiced", false],
      ],
    );
    // Never a dead end: nothing sends the person off to their AI. A
    // title and a description are theirs to add, from the sheet.
    for (const r of unmet) {
      assert.doesNotMatch(r.help ?? "", /assistant|\bAI\b/i, r.label);
    }
    assert.equal(unmet[0]?.help, undefined);
    assert.equal(unmet[1]?.help, undefined);
  });
});

void suite("install links", () => {
  void test("each names the one endpoint, as its client documents", () => {
    // Claude's: the URL percent-encoded, as Anthropic's example shows it.
    assert.equal(
      claudeConnectorLink(),
      "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=VizMode&connectorUrl=https%3A%2F%2Fmcp.vizmode.ai",
    );
    const org = new URL(claudeOrgConnectorLink());
    assert.equal(org.pathname, "/admin-settings/connectors");
    assert.equal(org.searchParams.get("connectorUrl"), MCP_ENDPOINT);
    // Grok Build's: the entry without its name, base64, under `config`.
    const grok = new URL(grokBuildLink());
    assert.equal(grok.protocol, "cursor:");
    assert.equal(grok.searchParams.get("name"), "vizmode");
    assert.deepEqual(JSON.parse(atob(grok.searchParams.get("config")!)), {
      url: MCP_ENDPOINT,
    });
    // VS Code's: the entry with its name, as URL-encoded JSON.
    const vscode = vscodeLink();
    assert.deepEqual(
      JSON.parse(
        decodeURIComponent(vscode.slice("vscode:mcp/install?".length)),
      ),
      { name: "vizmode", type: "http", url: MCP_ENDPOINT },
    );
    assert.equal(
      claudeCodeCommand(),
      "claude mcp add --transport http --scope user vizmode https://mcp.vizmode.ai",
    );
    assert.equal(
      codexCommand(),
      "codex mcp add vizmode --url https://mcp.vizmode.ai",
    );
    assert.equal(
      geminiCommand(),
      "gemini mcp add --transport http vizmode https://mcp.vizmode.ai",
    );
  });

  void test("every client has a way, and the documentation it follows", () => {
    const all = clients();
    assert.equal(all[0]?.name, "Claude");
    assert.equal(new Set(all.map((c) => c.id)).size, all.length);
    for (const c of all) {
      assert.ok(
        c.link !== undefined ||
          c.command !== undefined ||
          (c.steps?.length ?? 0) > 0,
        c.id,
      );
      assert.ok(c.source.startsWith("https://"), c.id);
    }
    // A link opens a dialog that may not open, so its steps stand by.
    for (const c of all.filter((c) => c.link !== undefined)) {
      assert.ok((c.steps?.length ?? 0) > 0, `${c.id} has steps by hand`);
    }
  });

  void test("the ways list each client once, quickest first", () => {
    const ways = byWay();
    assert.deepEqual(
      ways.click.map((c) => c.id),
      ["claude", "grok-build", "vscode"],
    );
    assert.deepEqual(
      ways.command.map((c) => c.id),
      ["claude-code", "codex", "gemini-cli"],
    );
    // By hand: ChatGPT, which has no other way, first; any other AI last.
    assert.deepEqual(
      ways.hand.map((c) => c.id),
      ["chatgpt", "claude", "grok-build", "vscode", "other"],
    );
  });

  void test("code in a sentence is marked off by backticks", () => {
    assert.deepEqual(textParts("Then run `/mcp` to sign in."), [
      { code: false, text: "Then run " },
      { code: true, text: "/mcp" },
      { code: false, text: " to sign in." },
    ]);
    assert.deepEqual(textParts("`a`"), [{ code: true, text: "a" }]);
  });
});

void suite("how much of a story is narrated, as its page says it", () => {
  void test("all, some, none, and before its studio knew the counts", () => {
    const say = (
      narration: { lines: number; narrated: number } | null,
      voiced: boolean | null = null,
    ) => narrationWords({ voiced, narration });
    assert.equal(say({ lines: 12, narrated: 12 }), "Narrated");
    assert.equal(say({ lines: 12, narrated: 9 }), "9 of 12 lines narrated");
    assert.equal(say({ lines: 12, narrated: 0 }), "Captions only");
    assert.equal(say({ lines: 0, narrated: 0 }), null);
    assert.equal(say(null, true), "Narrated");
    assert.equal(say(null, false), "Not all narrated");
    assert.equal(say(null), null);
  });
});
