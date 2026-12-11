/**
 * The unvoiced endpoint, `/unvoiced` (notebooks/hosting.md, 2026-12-10):
 * a protected resource of its own, whose tokens the root refuses and
 * which refuses the root's, and MCP that asks for no speech, from a beat
 * or from anything else it sets off, while narration a story already
 * has still plays there.
 *
 * The stack has a speech service whose every use the network guard
 * refuses and logs (stack.ts's `speechKey`): a TTS that fails the test
 * if called. The root asks it for a beat's speech, so the guard is seen
 * to catch one; the unvoiced endpoint must never.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { Browser } from "../../auth/test/browser.ts";
import type { Recorded } from "./narration.ts";
import { MODEL, VOICE, recordNarration, seed } from "./narration.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  MCP_URL,
  UNVOICED_URL,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
} from "./stack.ts";

/** A beat whose lines no recording holds, so the root would voice them. */
const FRESH = {
  story: { title: "Fresh words", description: "Lines heard by no one." },
  script: [
    { say: "These words were never spoken by anyone before now." },
    { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
  ],
};

/** An initialize, as a client's first request. */
function initialize(token: string): RequestInit {
  return {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "claude-code", version: "0" },
      },
    }),
  };
}

/** Lets speech set off by a commit reach the network, if it would. */
const settle = () => new Promise((r) => setTimeout(r, 1500));

void suite(
  "the unvoiced endpoint",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let recorded: Map<string, Recorded>;

    before(async () => {
      recorded = await recordNarration([BEAT]);
      s = await stack({
        speechKey: "a-key-the-network-guard-never-lets-out",
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_VOICE: VOICE,
          VIZMODE_MODEL: MODEL,
        },
      });
      await seed(s, recorded);
    });

    after(async () => {
      await s?.server.close();
    });

    void test("it is a protected resource of its own, with its own metadata and challenge", async () => {
      const challenge = await s.fetch(UNVOICED_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      assert.equal(challenge.status, 401);
      const header = challenge.headers.get("www-authenticate") ?? "";
      assert.match(header, /^Bearer /);
      assert.match(header, /scope="explainers"/);
      const metadataUrl = /resource_metadata="([^"]+)"/.exec(header)?.[1];
      // RFC 9728: the resource's path follows the well-known path.
      assert.equal(
        metadataUrl,
        `${MCP}/.well-known/oauth-protected-resource/unvoiced`,
      );
      const resource = (await (await s.fetch(metadataUrl)).json()) as Record<
        string,
        unknown
      >;
      assert.equal(resource["resource"], `${MCP}/unvoiced`);
      assert.deepEqual(resource["authorization_servers"], [AUTH]);
      assert.deepEqual(resource["scopes_supported"], ["explainers"]);
      // The root's is the root's still.
      const root = (await (
        await s.fetch(`${MCP}/.well-known/oauth-protected-resource`)
      ).json()) as Record<string, unknown>;
      assert.equal(root["resource"], MCP);
      // The authorization server issues for both.
      const as = (await (
        await s.fetch(`${AUTH}/.well-known/oauth-authorization-server`)
      ).json()) as Record<string, unknown>;
      assert.deepEqual(as["protected_resources"], [MCP, `${MCP}/unvoiced`]);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a token for one endpoint is refused at the other", async () => {
      const signIn = async (endpoint: URL, email: string) => {
        const browser = new Browser(s.fetch);
        const { client, provider } = await connectSignedIn(endpoint, {
          browser,
          email,
          fetch: s.fetch,
        });
        await client.close();
        const token = provider.saved?.access_token;
        assert.ok(token !== undefined, `a token for ${endpoint.pathname}`);
        return token;
      };
      const unvoiced = await signIn(UNVOICED_URL, "both@example.com");
      const voiced = await signIn(MCP_URL, "both@example.com");
      for (const [token, at, ok] of [
        [unvoiced, UNVOICED_URL, true],
        [voiced, MCP_URL, true],
        [unvoiced, MCP_URL, false],
        [voiced, UNVOICED_URL, false],
      ] as const) {
        const r = await s.fetch(at, initialize(token));
        const what = `${token === unvoiced ? "/unvoiced's" : "the root's"} token at ${at.pathname}`;
        if (ok) {
          assert.equal(r.status, 200, what);
        } else {
          assert.equal(r.status, 401, what);
          assert.match(
            r.headers.get("www-authenticate") ?? "",
            /invalid_token/,
            what,
          );
        }
        await r.body?.cancel();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a beat there asks for no speech, and a view there voices nothing, says nothing of minutes, and keeps its lines as made there", async () => {
      const p = await person(
        s,
        "captions@example.com",
        true,
        "claude-ai",
        UNVOICED_URL,
      );
      try {
        const first = await call(p.client, "scene_beat", FRESH);
        assert.equal(first.isError, false, first.text);
        const id = sessionOf(first.text);
        assert.doesNotMatch(first.text, /\bvoice|minutes|narrated/i);
        // A second beat, replacing the first: neither asks.
        const again = await call(p.client, "scene_beat", {
          ...FRESH,
          replace: "b1",
          session: id,
        });
        assert.equal(again.isError, false, again.text);
        // The view opening and playing, which elsewhere voices what it
        // can, asks for nothing here.
        const state = await call(p.client, "scene_view_state", {
          session: id,
        });
        assert.equal(state.structured?.["speech"], false);
        // The story's narration, as the sandbox's own view is told: no
        // voice here, no minutes, and its line kept as made there.
        const voice = state.structured?.["voice"] as {
          speaks: boolean;
          why: Record<string, number>;
          minutes?: unknown;
        };
        assert.deepEqual(
          { speaks: voice.speaks, why: voice.why, minutes: voice.minutes },
          { speaks: false, why: { sandbox: 1 }, minutes: undefined },
        );
        const play = await call(p.client, "scene_view_event", {
          session: id,
          kind: "play",
          beat: "b1",
        });
        assert.equal(play.isError, false, play.text);
        const read = await call(p.client, "scene_get", { session: id });
        assert.doesNotMatch(read.text, /\bvoice|minutes/i);
        const exported = await call(p.client, "scene_export", {
          session: id,
        });
        assert.equal(exported.isError, false, exported.text);
        await settle();
        assert.deepEqual(refused(s.server), [], "no speech was asked for");
        // The view's page says it plays with captions only.
        const shell = await p.client.readResource({
          uri: "ui://vizmode/scene.html",
        });
        assert.match(
          (shell.contents[0] as { text: string }).text,
          /<meta name="vizmode-unvoiced" content="1">/,
        );
      } finally {
        await p.client.close();
      }
    });

    void test("narration a story already has plays there", async () => {
      // Made at the root, from the recording: every line voiced, and
      // nothing asked for, since every line was voiced before.
      const root = await person(s, "both-ways@example.com", true, "claude-ai");
      let id: string;
      try {
        const r = await call(root.client, "scene_beat", BEAT);
        assert.equal(r.isError, false, r.text);
        id = sessionOf(r.text);
        let lines: { audio?: string }[] = [];
        for (let i = 0; i < 100; i++) {
          const state = await call(root.client, "scene_view_state", {
            session: id,
          });
          const beats = (state.structured?.["beats"] ?? []) as {
            lines: { audio?: string }[];
          }[];
          lines = beats.flatMap((b) => b.lines);
          if (lines.every((l) => l.audio !== undefined)) {
            break;
          }
          await new Promise((r) => setTimeout(r, 50));
        }
        assert.ok(
          lines.every((l) => l.audio !== undefined),
          "voiced",
        );
      } finally {
        await root.client.close();
      }
      // The same person, at the unvoiced endpoint, on the same story.
      const p = await person(
        s,
        "both-ways@example.com",
        true,
        "claude-ai",
        UNVOICED_URL,
      );
      try {
        const opened = await call(p.client, "scene_open", { session: id });
        assert.equal(opened.isError, false, opened.text);
        const state = await call(p.client, "scene_view_state", {
          session: id,
        });
        const beats = state.structured?.["beats"] as {
          lines: { audio?: string }[];
        }[];
        assert.ok(
          beats.flatMap((b) => b.lines).every((l) => l.audio !== undefined),
          "its narration is there to play",
        );
        const audio = beats[0]!.lines[0]!.audio!;
        const asset = await call(p.client, "scene_view_asset", {
          session: id,
          key: audio,
        });
        assert.equal(asset.isError, false, asset.text);
      } finally {
        await p.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("the root asks the same speech service, which the guard catches", async () => {
      const p = await person(s, "voiced@example.com", true, "claude-ai");
      try {
        const r = await call(p.client, "scene_beat", FRESH);
        assert.equal(r.isError, false, r.text);
      } finally {
        await p.client.close();
      }
      for (let i = 0; i < 100 && refused(s.server).length === 0; i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(
        refused(s.server).some((l) => l.includes("api.elevenlabs.io")),
        "the root asked ElevenLabs, which the guard refused",
      );
    });
  },
);
