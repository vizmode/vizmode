/**
 * The sandbox, `/sandbox` (notebooks/hosting.md, 2026-12-11, "The
 * sandbox"): a protected resource of its own, whose tokens the root
 * refuses and which refuses the root's, and MCP that calls no one
 * outside VizMode. It asks for no speech, from a beat or from anything
 * else it sets off, and fetches no picture by address, taking pictures
 * as data alone; narration a story already has still plays there.
 *
 * The first stack has a speech service whose every use the network
 * guard refuses and logs (stack.ts's `speechKey`): a TTS that fails the
 * test if called. The root asks it for a beat's speech, so the guard is
 * seen to catch one; the sandbox must never. Its pictures come from the
 * test web, which logs every address asked for. `refused` counts the
 * sandbox's own fetch refusing as the network guard's, so every test
 * here, and every other suite that reaches the sandbox, fails if a
 * sandbox call reached for another origin.
 *
 * The second stack keeps the picture fetcher at the sandbox, and its
 * fetch is the Worker's own (test fault `sandbox-fetches`, no test web),
 * so a beat there reaches for a web address: the sandbox's fetch is
 * seen to refuse it, in the story's object, before the network guard.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { PICTURE_SRC_DATA } from "@vizmode/core";
import { Browser } from "../../auth/test/browser.ts";
import { TEST_PNG, TEST_WEB_ASKED } from "../src/picture/picture-test-web.ts";
import { SANDBOX_REFUSED } from "../src/sandbox/sandbox.ts";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import type { Recorded } from "./narration.ts";
import { MODEL, VOICE, recordNarration, seed } from "./narration.ts";
import { connectSignedIn } from "./oauth-client.ts";
import type { Stack } from "./stack.ts";
import {
  AUTH,
  BEAT,
  MCP,
  MCP_URL,
  SANDBOX_URL,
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

/** A picture on the test web. */
const DOT = "https://images.example.com/dot.png";

/** A picture as data. */
const DATA = `data:image/png;base64,${Buffer.from(TEST_PNG).toString("base64")}`;

/** A beat showing a picture from `src`. */
const showing = (src: string, session?: string) => ({
  ...(session === undefined
    ? { story: { title: "A dot", description: "A picture." } }
    : { session }),
  script: [
    { say: "A picture of a red dot." },
    { add: { id: "p", use: "Image", props: { src, height: 2 } } },
  ],
});

/** What the sandbox says of a picture by address. */
const NO_FETCH = `the picture ${DOT} cannot be fetched here: this server fetches nothing from the web, so send the picture as data instead. What works here: ${PICTURE_SRC_DATA}`;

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

/** The view's beats' lines, as scene_view_state gives them. */
async function linesOf(
  client: Awaited<ReturnType<typeof person>>["client"],
  session: string,
): Promise<{
  lines: { audio?: string }[];
  speaking: unknown;
  speech: unknown;
  voice: unknown;
}> {
  const state = await call(client, "scene_view_state", { session });
  const beats = (state.structured?.["beats"] ?? []) as {
    lines: { audio?: string }[];
  }[];
  return {
    lines: beats.flatMap((b) => b.lines),
    speaking: state.structured?.["speaking"],
    speech: state.structured?.["speech"],
    voice: state.structured?.["voice"],
  };
}

/** Every log line of the stack's that holds `marker`. */
function logged(s: Stack, marker: string): string[] {
  return s.server
    .getLogs()
    .map((l) => JSON.stringify(l))
    .filter((l) => l.includes(marker));
}

void suite("the sandbox", { skip: !built && "run pnpm build first" }, () => {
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
        VIZMODE_TEST_FAULTS: "test-web",
      },
    });
    await seed(s, recorded);
  });

  after(async () => {
    await s?.server.close();
  });

  void test("it is a protected resource of its own, with its own metadata and challenge", async () => {
    const challenge = await s.fetch(SANDBOX_URL, {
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
      `${MCP}/.well-known/oauth-protected-resource/sandbox`,
    );
    const resource = (await (await s.fetch(metadataUrl)).json()) as Record<
      string,
      unknown
    >;
    assert.equal(resource["resource"], `${MCP}/sandbox`);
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
    assert.deepEqual(as["protected_resources"], [MCP, `${MCP}/sandbox`]);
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
    const sandbox = await signIn(SANDBOX_URL, "both@example.com");
    const full = await signIn(MCP_URL, "both@example.com");
    for (const [token, at, ok] of [
      [sandbox, SANDBOX_URL, true],
      [full, MCP_URL, true],
      [sandbox, MCP_URL, false],
      [full, SANDBOX_URL, false],
    ] as const) {
      const r = await s.fetch(at, initialize(token));
      const what = `${token === sandbox ? "the sandbox's" : "the root's"} token at ${at.pathname}`;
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

  void test("a beat there asks for no speech, claims none and queues none; it stays captioned until voiced at the root", async () => {
    const email = "captions@example.com";
    const p = await person(s, email, true, "claude-ai", SANDBOX_URL);
    let id: string;
    try {
      const first = await call(p.client, "scene_beat", FRESH);
      assert.equal(first.isError, false, first.text);
      id = sessionOf(first.text);
      assert.doesNotMatch(first.text, /\bvoice|minutes|narrated/i);
      // A second beat, replacing the first: neither asks.
      const again = await call(p.client, "scene_beat", {
        ...FRESH,
        replace: "b1",
        session: id,
      });
      assert.equal(again.isError, false, again.text);
      // The view opening and playing, which elsewhere voices what it
      // can, asks for nothing here, and says no line is on its way.
      const opened = await linesOf(p.client, id);
      assert.equal(opened.speech, false);
      // Its view is told the story's narration, as the owner's is: no
      // voice here, no minutes, and its line kept as made there.
      const voice = opened.voice as {
        speaks: boolean;
        why: Record<string, number>;
        minutes?: unknown;
      };
      assert.deepEqual(
        { speaks: voice.speaks, why: voice.why, minutes: voice.minutes },
        { speaks: false, why: { sandbox: 1 }, minutes: undefined },
      );
      assert.deepEqual(opened.speaking ?? [], []);
      assert.ok(opened.lines.every((l) => l.audio === undefined));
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
      // Nothing was voiced since, nor is on its way.
      const later = await linesOf(p.client, id);
      assert.deepEqual(later.speaking ?? [], []);
      assert.ok(later.lines.every((l) => l.audio === undefined));
      // The view's page says it makes no narration.
      const shell = await p.client.readResource({
        uri: "ui://vizmode/scene.html",
      });
      assert.match(
        (shell.contents[0] as { text: string }).text,
        /<meta name="vizmode-sandbox" content="1">/,
      );
    } finally {
      await p.client.close();
    }
    // Exported at the root, the full connector, which voices every line
    // still without voice first: the root asks the speech service, which
    // the guard catches.
    const root = await person(s, email, true, "claude-ai");
    try {
      await call(root.client, "scene_export", { session: id });
      for (let i = 0; i < 100 && refused(s.server).length === 0; i++) {
        await new Promise((r) => setTimeout(r, 50));
      }
      assert.ok(
        refused(s.server).some((l) => l.includes("api.elevenlabs.io")),
        "the root asked ElevenLabs for the sandbox's lines",
      );
      assert.deepEqual(logged(s, SANDBOX_REFUSED), []);
    } finally {
      await root.client.close();
    }
  });

  void test("narration a story already has plays there", async () => {
    // Made at the root, from the recording: every line voiced, and
    // nothing asked for, since every line was voiced before.
    const root = await person(s, "both-ways@example.com", true, "claude-ai");
    const had = refused(s.server).length;
    let id: string;
    try {
      const r = await call(root.client, "scene_beat", BEAT);
      assert.equal(r.isError, false, r.text);
      id = sessionOf(r.text);
      let lines: { audio?: string }[] = [];
      for (let i = 0; i < 100; i++) {
        lines = (await linesOf(root.client, id)).lines;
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
    // The same person, at the sandbox, on the same story.
    const p = await person(
      s,
      "both-ways@example.com",
      true,
      "claude-ai",
      SANDBOX_URL,
    );
    try {
      const opened = await call(p.client, "scene_open", { session: id });
      assert.equal(opened.isError, false, opened.text);
      const { lines } = await linesOf(p.client, id);
      assert.ok(
        lines.length > 0 && lines.every((l) => l.audio !== undefined),
        "its narration is there to play",
      );
      const asset = await call(p.client, "scene_view_asset", {
        session: id,
        key: lines[0]!.audio!,
      });
      assert.equal(asset.isError, false, asset.text);
      // The recorded audio itself, from the story's own store.
      assert.match(String(asset.structured?.["type"]), /^audio\//);
      assert.ok(Number(asset.structured?.["size"]) > 100, "the recording");
      assert.ok(String(asset.structured?.["data"]).length > 100);
    } finally {
      await p.client.close();
    }
    assert.equal(refused(s.server).length, had);
  });

  void test("a picture by address is refused there, for the model, and fetched at the root; one as data is taken there", async () => {
    const asked = () => logged(s, TEST_WEB_ASKED).length;
    const p = await person(
      s,
      "pictures@example.com",
      true,
      "claude-ai",
      SANDBOX_URL,
    );
    let id: string;
    try {
      const before = asked();
      const r = await call(p.client, "scene_beat", showing(DOT));
      assert.equal(r.isError, true, r.text);
      assert.ok(r.text.includes(NO_FETCH), r.text);
      assert.equal(asked(), before, "nothing was fetched");
      // The same picture as data, in the beat and by scene_picture.
      const data = await call(p.client, "scene_beat", showing(DATA));
      assert.equal(data.isError, false, data.text);
      id = sessionOf(data.text);
      assert.match(data.text, /is stored as "[\w-]+"/);
      const stored = await call(p.client, "scene_picture", {
        session: id,
        name: "dot",
        image: {
          type: "image",
          data: DATA.split(",")[1],
          mimeType: "image/png",
        },
      });
      assert.equal(stored.isError, false, stored.text);
      assert.match(stored.text, /"dot"/);
      // The manual says so too: no address is offered.
      const guide = await call(p.client, "scene_guide", {
        session: id,
        topic: "diagrams",
      });
      assert.doesNotMatch(guide.text, /by its https address/);
    } finally {
      await p.client.close();
    }
    // The root fetches it, from the test web.
    const root = await person(s, "pictures@example.com", true, "claude-ai");
    try {
      const before = asked();
      const r = await call(root.client, "scene_beat", showing(DOT));
      assert.equal(r.isError, false, r.text);
      assert.ok(asked() > before, "the root fetched it");
    } finally {
      await root.client.close();
    }
    assert.deepEqual(logged(s, SANDBOX_REFUSED), []);
  });
});

void suite(
  "the sandbox's fetch",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_TEST_FAULTS: "sandbox-fetches" } });
    });

    after(async () => {
      await s?.server.close();
    });

    void test("refuses every origin but the service's own, in the story's object, and only for the sandbox", async () => {
      const p = await person(
        s,
        "reach@example.com",
        true,
        "claude-ai",
        SANDBOX_URL,
      );
      try {
        const r = await call(p.client, "scene_beat", showing(DOT));
        assert.equal(r.isError, true, r.text);
        assert.match(r.text, /the sandbox calls no one outside VizMode/);
      } finally {
        await p.client.close();
      }
      const caught = logged(s, SANDBOX_REFUSED);
      assert.equal(caught.length, 1, caught.join("\n"));
      assert.ok(caught[0]!.includes("https://images.example.com/dot.png"));
      // The sandbox refused it before the tests' network guard saw it.
      assert.deepEqual(logged(s, NETWORK_REFUSED), []);
      // The root's fetch is the Worker's own: the network guard, here,
      // is what stops it.
      const root = await person(s, "reach@example.com", true, "claude-ai");
      try {
        const r = await call(root.client, "scene_beat", showing(DOT));
        assert.equal(r.isError, true, r.text);
      } finally {
        await root.client.close();
      }
      assert.equal(logged(s, SANDBOX_REFUSED).length, 1);
      assert.equal(logged(s, NETWORK_REFUSED).length, 1);
    });
  },
);
