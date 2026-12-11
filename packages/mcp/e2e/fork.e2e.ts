/**
 * Forking a shared story (#102), through the whole local stack:
 * vizmode-mcp, vizmode-auth and the site as `pnpm build` built them,
 * the site behind a real port. Ada commits a voiced story with a
 * component of her own and shares it on the site, as a browser does.
 * Eve, on the hosted service, pastes the link into her conversation
 * and gets a copy of her own; then a local `vizmode serve`, as Claude
 * Code runs it, copies the same link over HTTP from the site, once
 * the user trusts its author. Neither voices anything again, and once
 * Ada unshares, neither can copy it.
 *
 * Needs `pnpm build` (the viewer, vizmode-mcp's isolates and the site).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { after, before, suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import type { SessionRecord } from "@vizmode/core";
import type { MyStory, Outcome } from "@vizmode/site/contract";
import { createTestHarness } from "wrangler";
import type { TestHarness } from "wrangler";
import type { Browser } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import {
  MODEL,
  VOICE,
  narrated,
  recordNarration,
  replay,
  seed,
} from "../test/narration.ts";
import type { Stack } from "../test/stack.ts";
import {
  AUTH,
  MCP,
  RING,
  authConfig,
  built,
  call,
  mcpConfig,
  person,
  refused,
  sessionOf,
  viewPage,
} from "../test/stack.ts";
import { tempDir } from "../../host-local/test/temp.ts";

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
const siteBuilt = built && fs.existsSync(siteConfig);
const cli = fileURLToPath(
  new URL("../../host-local/src/cli.ts", import.meta.url),
);

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Names in a ring",
      description: "A story shared, then copied twice.",
      category: "math",
    },
    library: { Ring: RING },
    script: [
      { say: "Three names stand in a ring." },
      { add: { id: "r", use: "Ring", props: { names: ["a", "b", "c"] } } },
      { say: "Each one waits its turn." },
    ],
  },
];

void suite(
  "forking a shared story through the site",
  { skip: !siteBuilt && "run pnpm build first" },
  () => {
    let harness: TestHarness;
    let s: Stack;
    let SITE: string;
    let port: http.Server;
    let home: string;

    before(async () => {
      const recorded = await recordNarration(STEPS);
      port = http.createServer();
      await new Promise<void>((r) => port.listen(0, "127.0.0.1", r));
      SITE = `http://localhost:${(port.address() as AddressInfo).port}`;
      harness = createTestHarness({
        workers: [
          {
            configPath: mcpConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_TTS: "",
              VIZMODE_VOICE: VOICE,
              VIZMODE_MODEL: MODEL,
            },
            secrets: {
              ELEVENLABS_API_KEY: "a-key-the-network-guard-never-lets-out",
              ANTHROPIC_API_KEY: "",
            },
          },
          {
            configPath: authConfig,
            vars: {
              VIZMODE_NO_NETWORK: "1",
              VIZMODE_STANDIN: "1",
              VIZMODE_SITE_ORIGIN: SITE,
            },
            secrets: {
              VIZMODE_AUTH_KEY: randomBytes(32).toString("base64"),
              VIZMODE_CONSENT_SECRET: randomBytes(32).toString("base64"),
              GOOGLE_CLIENT_ID: "",
              GOOGLE_CLIENT_SECRET: "",
              GITHUB_CLIENT_ID: "",
              GITHUB_CLIENT_SECRET: "",
            },
          },
          {
            configPath: siteConfig,
            vars: { VIZMODE_STORIES: "service", VIZMODE_ORIGIN: SITE },
          },
        ],
      });
      const { url } = await harness.listen();
      const mcp = harness.getWorker("vizmode-mcp");
      const auth = harness.getWorker("vizmode-auth");
      const site = harness.getWorker("vizmode");
      const fetch: Fetch = (input, init) => {
        const u = new URL(input);
        const w =
          u.origin === AUTH
            ? auth
            : u.origin === MCP
              ? mcp
              : u.origin === SITE
                ? site
                : undefined;
        if (w === undefined) {
          throw new Error(`a test reached for ${u.origin}`);
        }
        return w.fetch(u, init as never) as unknown as Promise<Response>;
      };
      s = {
        server: harness,
        fetch,
        url,
        site: (input, init) => fetch(new URL(input, SITE), init),
      };
      // The local server reaches the site through the port, as it would
      // reach vizmode.ai.
      port.on("request", (req, res) => {
        void (async () => {
          const r = await site.fetch(new URL(req.url ?? "/", SITE), {
            method: req.method ?? "GET",
          });
          const headers: Record<string, string> = {};
          (r.headers as unknown as Headers).forEach((v, k) => {
            headers[k] = v;
          });
          const body = Buffer.from(await r.arrayBuffer());
          res.writeHead(r.status, headers);
          res.end(body);
        })().catch((err: unknown) => {
          // A failure after the head was sent can only cut the reply off.
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.writeHead(500);
          res.end(String(err));
        });
      });
      await seed(s, recorded);
      home = await tempDir("vizmode-fork-e2e-");
    });

    after(async () => {
      port?.close();
      await harness?.close();
      await fsp.rm(home, { recursive: true, force: true });
    });

    void test("one person shares; another copies it hosted, and Claude Code copies it locally", async () => {
      const ada = await person(s, "ada@example.com", true, "claude-ai");
      const id = await replay(ada.client, STEPS);
      await viewPage(ada.browser, `/s/${id}`);
      await narrated(ada.browser, id);
      const act = async (
        who: Browser,
        story: string,
        fields: Record<string, string>,
      ): Promise<MyStory> => {
        const r = await who.request(`${SITE}/mine/${story}`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
            origin: SITE,
          },
          body: new URLSearchParams(fields).toString(),
        });
        assert.equal(r.status, 200, `${fields["action"]}: ${r.status}`);
        const o = (await r.json()) as Outcome;
        assert.ok(o.ok, JSON.stringify(o));
        return o.story;
      };
      const shareId = (await act(ada.browser, id, { action: "share" })).share!
        .shareId;

      // The site serves its public form to anyone with the link, and
      // nothing of Ada's with it.
      const form = await fetch(`${SITE}/shared/${shareId}/fork.json`);
      assert.equal(form.status, 200);
      assert.match(form.headers.get("content-type") ?? "", /application\/json/);
      assert.equal(form.headers.get("cache-control"), "no-store");
      assert.match(
        form.headers.get("content-security-policy") ?? "",
        /sandbox/,
      );
      const body = await form.text();
      assert.ok(!body.includes(id), "the form names Ada's story");
      assert.match(body, /"Ring"/);

      // Eve, hosted, pastes the link: a copy in her own studio.
      const eve = await person(s, "eve@example.com", true, "claude-ai");
      const hosted = await call(eve.client, "scene_new", {
        from: `${MCP}/shared/${shareId}`,
      });
      assert.equal(hosted.isError, false, hosted.text);
      assert.match(hosted.text, /copied from "Names in a ring": 1 beat /);
      const copy = sessionOf(hosted.text);
      await viewPage(eve.browser, `/s/${copy}`);
      await narrated(eve.browser, copy);
      const mine = await eve.browser.request(`${SITE}/mine`);
      assert.match(await mine.text(), /Names in a ring/);

      // Claude Code, locally, pastes the link the site gave.
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [cli, "serve", "--no-open", "--port", "0"],
        env: {
          ...process.env,
          VIZMODE_HOME: home,
          VIZMODE_TTS: "off",
          VIZMODE_SITE: SITE,
        },
        stderr: "pipe",
      });
      const local = new Client({ name: "claude-code", version: "0" });
      await local.connect(transport);
      try {
        const link = `${SITE}/shared/${shareId}`;
        const asking = await call(local, "scene_new", { from: link });
        assert.equal(asking.isError, true);
        assert.match(
          asking.text,
          /^trust: "Names in a ring" has a component of its own \(Ring\)/,
        );
        const copied = await call(local, "scene_new", {
          from: link,
          trust: true,
        });
        assert.equal(copied.isError, false, copied.text);
        assert.match(copied.text, /copied from "Names in a ring": 1 beat /);
        const localId = sessionOf(copied.text);
        const record = JSON.parse(
          await fsp.readFile(
            path.join(home, "sessions", localId, "session.json"),
            "utf8",
          ),
        ) as SessionRecord;
        // Voiced as Ada's was, with her audio, which this server, with
        // no voice, could not have made.
        const lines = record.beats.flatMap((b) => b.lines);
        assert.equal(lines.length, 2);
        for (const line of lines) {
          assert.ok(line.audio !== undefined, "the line keeps its audio");
          const bytes = await fsp.readFile(
            path.join(home, "sessions", localId, "assets", line.audio),
          );
          assert.ok(bytes.length > 44, "a recording, not an empty file");
        }
        const frame = await call(local, "scene_frame", {});
        assert.equal(frame.isError, false, frame.text);

        // Unshared, the link copies nothing, here or hosted.
        await act(ada.browser, id, { action: "unshare" });
        const gone = await call(local, "scene_new", {
          from: link,
          trust: true,
        });
        assert.equal(gone.isError, true);
        assert.match(gone.text, /^from: no story is shared at that link/);
        const hostedGone = await call(eve.client, "scene_new", {
          from: `${MCP}/shared/${shareId}`,
        });
        assert.equal(hostedGone.isError, true);
        assert.match(hostedGone.text, /^from: no story is shared at that link/);
      } finally {
        await local.close();
      }
      await ada.client.close();
      await eve.client.close();
      assert.deepEqual(refused(harness), [], "nothing voiced again");
    });
  },
);
