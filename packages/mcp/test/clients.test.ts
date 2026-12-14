/**
 * What each client is shown, in workerd: views in the conversation for
 * a client that advertises MCP Apps, as Claude Desktop and claude.ai do;
 * for one that advertises none, as Claude Code, Codex's CLI and Gemini
 * CLI in a terminal do, no views, and the story's page instead, which
 * the first beat's readout hands the model to give the user once, and
 * which opens for its owner alone. Each client connects with the name
 * and capabilities it really sends (CLIENTS), over the 2025 protocol,
 * which says them once, and the 2026 one, which says them on every
 * request.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { APP_MIME_TYPE } from "@vizmode/core/hosted";
import { Browser } from "../../auth/test/browser.ts";
import { rowsOf } from "./narration.ts";
import type { ClientName } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  BEAT,
  MCP,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

/** A second beat, after BEAT's. */
const LATER = {
  script: [
    { say: "And a third, below them." },
    { add: { id: "c", use: "Dot", props: { at: [0, -1.5] } } },
  ],
};

/** The words before the link, which ends its line. */
const NO_VIEW =
  "This client shows no view of the story, so the user watches it on the story's own page, which opens only for them, signed in to VizMode, and plays each beat as it commits.";

/** Every tool only a client that shows views is given. */
const VIEW_TOOLS = [
  "scene_show",
  "scene_view_state",
  "scene_view_asset",
  "scene_view_chunk",
  "scene_view_event",
  "scene_view_report",
  "scene_view_sharing",
  "scene_view_set_sharing",
  "scene_view_embed",
  "scene_view_site_link",
];

const CASES: readonly (readonly [ClientName, boolean])[] = [
  ["claude-ai", true],
  ["codex-app", true],
  ["claude-code", false],
  ["codex", false],
  ["gemini-cli", false],
];

void suite(
  "what each client is shown",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    /** A story service call, as the site makes it. */
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return (await r.json()) as T;
    };

    /** The first line of a readout, where the note is. */
    const noteOf = (readout: string) => readout.split("\n")[0]!;

    before(async () => {
      s = await stack();
    });

    after(async () => {
      await s?.server.close();
    });

    void test("the view's type is ext-apps' own", () => {
      assert.equal(APP_MIME_TYPE, RESOURCE_MIME_TYPE);
    });

    for (const [as, views] of CASES) {
      for (const modern of [false, true]) {
        void test(`${as}, ${modern ? "2026" : "2025"}: ${views ? "views, and no link" : "no views; the first beat hands over the story's page, once"}`, async () => {
          const p = await person(
            s,
            `${as}-${modern ? "2026" : "2025"}@example.com`,
            modern,
            as,
          );
          try {
            const { tools } = await p.client.listTools();
            for (const name of VIEW_TOOLS) {
              assert.equal(
                tools.some((t) => t.name === name),
                views,
                `${name} ${views ? "is" : "is not"} listed`,
              );
            }

            const first = await call(p.client, "scene_beat", BEAT);
            assert.equal(first.isError, false, first.text);
            const id = sessionOf(first.text);
            const link = `${MCP}/s/${id}`;
            if (views) {
              assert.match(
                noteOf(first.text),
                /^ok: committed b1 at \d\d:\d\d:\d\d\. It plays in the view this reply's scene_show opened;/,
              );
              assert.doesNotMatch(first.text, /The link:|\/s\//);
              return;
            }
            // The story's page, last on the note's line, so nothing
            // after it reads as part of it.
            assert.equal(
              noteOf(first.text).replace(/ at \d\d:\d\d:\d\d\./, "."),
              `ok: committed b1. ${NO_VIEW} In chat, write one short sentence that gives the user its link, once in this conversation, and nothing else: no recap of the scene or its narration, no mention of drafts, no list of next steps. The link: ${link}`,
            );
            // No structured result: a client that has one shows the
            // model it in place of the text (#174).
            assert.equal(first.structured, undefined);

            // Later beats, and a replaced first one, give it no more.
            const second = await call(p.client, "scene_beat", {
              ...LATER,
              session: id,
            });
            assert.equal(second.isError, false, second.text);
            assert.equal(
              noteOf(second.text).replace(/ at \d\d:\d\d:\d\d\./, "."),
              "ok: committed b2. It plays on the story's page, at the link the user was given, and it says everything. In chat, write at most one short sentence, or nothing: no recap, no mention of drafts, viewers or links, no next steps.",
            );
            const replaced = await call(p.client, "scene_beat", {
              ...BEAT,
              replace: "b1",
              session: id,
            });
            assert.equal(replaced.isError, false, replaced.text);
            assert.doesNotMatch(replaced.text, /The link:|\/s\//);

            // A conversation that reopens the story gets it again, to
            // give unless it has.
            const reopened = await call(p.client, "scene_open", {
              session: id,
            });
            assert.equal(reopened.isError, false, reopened.text);
            assert.equal(
              noteOf(reopened.text),
              `reopened: 2 turns of "${BEAT.story.title}". New turns continue this scene. ${NO_VIEW} Unless you gave the user this story's link earlier in this conversation, give it to them now in one short sentence. The link: ${link}`,
            );
          } finally {
            await p.client.close();
          }
        });
      }
    }

    void test("the link opens for the story's owner alone, shared or not", async () => {
      const ada = await person(s, "ada.owner@example.com", true, "claude-code");
      const eve = await person(s, "eve.other@example.com", true, "claude-code");
      try {
        const first = await call(ada.client, "scene_beat", BEAT);
        const id = sessionOf(first.text);
        const link = /The link: (\S+)$/m.exec(first.text)?.[1];
        assert.equal(link, `${MCP}/s/${id}`);
        const path = new URL(link).pathname;

        // Signed out, it asks for sign-in; Ada, signed in, gets her
        // story's player.
        const signedOut = await new Browser(s.fetch).request(link);
        assert.equal(signedOut.status, 302);
        assert.match(
          signedOut.headers.get("location") ?? "",
          /^http:\/\/localhost:8788\/signin\?/,
        );
        const page = await viewPage(ada.browser, path);
        assert.equal(page.status, 200);

        // Eve, signed in as herself, finds nothing there, private or
        // shared: sharing gives the story's page, never this address.
        const eves = sessionOf(
          (await call(eve.client, "scene_beat", BEAT)).text,
        );
        await viewPage(eve.browser, `/s/${eves}`);
        assert.equal((await eve.browser.request(link)).status, 404);
        const adaId = await ownerOf(id);
        const eveId = await ownerOf(eves);
        const shared = await stories<{ ok: boolean }>("share", adaId, id);
        assert.equal(shared.ok, true);
        const after = await eve.browser.request(link);
        assert.equal(after.status, 404);
        assert.doesNotMatch(await after.text(), /Two dots/);
        // The site's page at this address (its /s/[id].astro) asks the
        // story service the same, and only the owner gets an answer.
        assert.notEqual(await stories("myStory", adaId, id), null);
        assert.equal(await stories("myStory", eveId, id), null);
        assert.deepEqual(refused(s.server), []);
      } finally {
        await ada.client.close();
        await eve.client.close();
      }
    });

    void test("a story copied into a conversation that shows no view hands over the copy's page at once", async () => {
      const ada = await person(s, "ada.shares@example.com", true, "claude-ai");
      const una = await person(s, "una.copies@example.com", true, "gemini-cli");
      try {
        const adas = sessionOf(
          (await call(ada.client, "scene_beat", BEAT)).text,
        );
        const shareId = (
          await stories<{ ok: boolean; story: { share: { shareId: string } } }>(
            "share",
            await ownerOf(adas),
            adas,
          )
        ).story.share.shareId;
        const forked = await call(una.client, "scene_new", {
          from: `${MCP}/shared/${shareId}`,
        });
        assert.equal(forked.isError, false, forked.text);
        const copy = sessionOf(forked.text);
        assert.notEqual(copy, adas);
        assert.match(
          noteOf(forked.text),
          new RegExp(
            `${escaped(NO_VIEW)} Give the user its link now in one short sentence\\. The link: ${escaped(`${MCP}/s/${copy}`)}$`,
          ),
        );
        // Never the original's.
        assert.ok(!forked.text.includes(`/s/${adas}`));
        // An empty new story gives its link with its first beat.
        const fresh = await call(una.client, "scene_new", { session: copy });
        assert.equal(fresh.isError, false, fresh.text);
        assert.doesNotMatch(fresh.text, /The link:/);
      } finally {
        await ada.client.close();
        await una.client.close();
      }
    });

    /** The person a story belongs to, by its own row. */
    async function ownerOf(storyId: string): Promise<string> {
      const [row] = await rowsOf(
        s,
        "StoryDomain",
        storyId,
        "SELECT studioId FROM Story",
      );
      return String(row!["studioId"]);
    }
  },
);

function escaped(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
