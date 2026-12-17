/**
 * What the integration tests share: the hosted stack in workerd under
 * wrangler's test harness (vizmode-mcp and vizmode-auth, joined by their
 * real service binding, at the origins their configs name), people
 * signed in on Claude's side and the viewer's, and the network guard's
 * log. See worker.test.ts for why the harness and not vitest-pool-workers.
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { Client } from "@modelcontextprotocol/client";
import type { TestHarness, TestHarnessOptions } from "wrangler";
import { createTestHarness } from "wrangler";
import { BUILD_OUTPUT, buildOutput } from "../../site/scripts/build-dir.ts";
import { builtSite } from "../scripts/production.ts";
import { BEAT_META } from "@vizmode/core/hosted";
import { NETWORK_REFUSED } from "../src/util/net.ts";
import { SANDBOX_REFUSED } from "../src/sandbox/sandbox.ts";
import { Browser, signInThroughStandin } from "../../auth/test/browser.ts";
import type { Fetch } from "../../auth/test/browser.ts";
import type { ClientName } from "./oauth-client.ts";
import { connectSignedIn } from "./oauth-client.ts";

export const mcpConfig = new URL("../wrangler.jsonc", import.meta.url);
export const authConfig = new URL("../../auth/wrangler.jsonc", import.meta.url);
/** The web app's stand-in, bound to ViewerRpc (fixtures/site.ts). */
export const siteFixture = new URL("./fixtures/site.ts", import.meta.url);
export const built = fs.existsSync(
  new URL("../dist/builds.txt", import.meta.url),
);
/**
 * Whether the site is built, as `pnpm build` builds it, into its Build
 * Output, which `stack({ web })` and the suites run (builtSiteWorker).
 */
export const webBuilt =
  built && fs.existsSync(buildOutput(BUILD_OUTPUT).worker);
/** The built site's origin, as its local config names it. */
export const WEB = "http://localhost:4321";

/**
 * A build of the site for production sends sign-in to vizmode.ai, which
 * the tests' network guard refuses with a puzzling error. A deploy
 * builds it in a folder of its own and puts the checkout's back (#212,
 * the site's scripts/build-dir.ts), and the site refuses to build for
 * production into its own folders, but a checkout a deploy or a stray
 * build left so may still hold one: said plainly, before any test runs
 * on it.
 */
if (webBuilt) {
  const { mode } = builtSite(BUILD_OUTPUT);
  if (mode !== "development") {
    throw new Error(
      `the site's build is ${mode === undefined ? "of no mode" : `production's (mode ${mode})`}; run pnpm build before the tests`,
    );
  }
}

/**
 * The site as `pnpm build` built it, as a Worker of wrangler's test
 * harness, with `vars` over its own: its Build Output's settings and
 * bindings, its bundle as built, and its static assets. The harness
 * reads wrangler's config, not a Build Output, which only `cf` deploys.
 */
export function builtSiteWorker(
  vars: Record<string, string>,
): TestHarnessOptions["workers"][number] {
  const { raw } = builtSite(BUILD_OUTPUT);
  const files = buildOutput(BUILD_OUTPUT);
  return {
    config: {
      ...raw,
      main: path.join(files.bundle, "entry.mjs"),
      // Built already: its modules as Vite wrote them.
      no_bundle: true,
      rules: [{ type: "ESModule", globs: ["**/*.js", "**/*.mjs"] }],
      assets: { binding: "ASSETS", directory: files.assets },
      vars: { ...raw.vars, ...vars },
    },
  };
}

/** The origins the configs name, as local development has them. */
export const MCP = "http://localhost:8787";
export const AUTH = "http://localhost:8788";
/** MCP's endpoint: the origin's root. */
export const MCP_URL = new URL("/", MCP);
/** The sandbox, a protected resource of its own (service.ts). */
export const SANDBOX_URL = new URL("/sandbox", MCP);

export interface Content {
  readonly type: string;
  readonly text?: string;
  readonly data?: string;
}

export interface Stack {
  readonly server: TestHarness;
  /** Reaches each Worker at its own origin. */
  readonly fetch: Fetch;
  /** The harness's own address, for real WebSockets. */
  readonly url: URL;
  /** Reaches the web app's stand-in (fixtures/site.ts). */
  readonly site: Fetch;
  /** Reaches the site as `pnpm build` built it, at WEB, where asked for. */
  readonly web?: Fetch;
}

export async function stack(
  o: {
    readonly mcpVars?: Record<string, string>;
    readonly authVars?: Record<string, string>;
    /** An ElevenLabs key; the network guard refuses any use of it. */
    readonly speechKey?: string;
    /** Runs the built site too (builtSiteWorker), with these vars. */
    readonly web?: Record<string, string>;
  } = {},
): Promise<Stack> {
  const server = createTestHarness({
    workers: [
      {
        configPath: mcpConfig,
        vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_TTS: "off", ...o.mcpVars },
        // Over whatever .dev.vars holds: no key, no speech.
        // No review agent's key either: the tests that run the agent
        // use its fixture (reviewer-fixture.ts).
        secrets: {
          ELEVENLABS_API_KEY: o.speechKey ?? "",
          ANTHROPIC_API_KEY: "",
        },
      },
      {
        configPath: authConfig,
        // The stand-in, opened as `pnpm dev` opens it: no config does.
        vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_STANDIN: "1", ...o.authVars },
        // Fresh keys, and no Google or GitHub, whatever .dev.vars holds.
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
        // The web app, bound as its binding names it, and once more
        // as a Worker that does not say it is the app.
        config: {
          name: "site",
          main: siteFixture.pathname,
          compatibility_date: "2026-11-20",
          services: [
            {
              binding: "VIEWER",
              service: "vizmode-mcp",
              entrypoint: "ViewerRpc",
              props: { caller: "vizmode" },
            },
            {
              binding: "STRANGER",
              service: "vizmode-mcp",
              entrypoint: "ViewerRpc",
            },
            {
              binding: "STORIES",
              service: "vizmode-mcp",
              entrypoint: "SiteRpc",
              props: { caller: "vizmode" },
            },
            {
              binding: "STRANGER_STORIES",
              service: "vizmode-mcp",
              entrypoint: "SiteRpc",
            },
            {
              binding: "AUTH",
              service: "vizmode-auth",
              entrypoint: "AuthRpc",
              props: { caller: "vizmode" },
            },
          ],
        },
      },
      ...(o.web === undefined
        ? []
        : [builtSiteWorker({ VIZMODE_STORIES: "service", ...o.web })]),
    ],
  });
  const { url } = await server.listen();
  const mcp = server.getWorker("vizmode-mcp");
  const auth = server.getWorker("vizmode-auth");
  const site = server.getWorker("site");
  const web = o.web === undefined ? undefined : server.getWorker("vizmode");
  const fetch: Fetch = (input, init) => {
    const u = new URL(input);
    // The harness's fetch is undici's, typed as Workers' own; the same
    // requests and responses either way.
    if (u.origin === AUTH) {
      return auth.fetch(u, init as never) as unknown as Promise<Response>;
    }
    if (u.origin === MCP) {
      return mcp.fetch(u, init as never) as unknown as Promise<Response>;
    }
    throw new Error(`a test reached for ${u.origin}`);
  };
  return {
    server,
    fetch,
    url,
    site: (input, init) =>
      site.fetch(
        new URL(input, "http://site"),
        init as never,
      ) as unknown as Promise<Response>,
    ...(web === undefined
      ? {}
      : {
          web: (input: string | URL, init?: RequestInit) =>
            web.fetch(new URL(input, WEB), {
              redirect: "manual",
              ...init,
            } as never) as unknown as Promise<Response>,
        }),
  };
}

/** Lines the network guard logged: a test that reached for the network. */
export function refused(server: TestHarness): string[] {
  return server
    .getLogs()
    .map((l) => JSON.stringify(l))
    .filter((l) => l.includes(NETWORK_REFUSED) || l.includes(SANDBOX_REFUSED));
}

/**
 * Sets the clock a person's hourly limits run on to `at`, where it
 * stays, or gives them the wall clock back (null): their object's
 * setLimitClock, reached through the harness's bindings. A test that
 * spends a limit holds it, or the limit refills while a loaded computer
 * runs the test slowly (notebooks/ci.md, 2026-12-15).
 */
export async function setLimitClock(
  s: Stack,
  personId: string,
  at: number | null,
): Promise<void> {
  const { PersonDomain } = await s.server
    .getWorker<{ PersonDomain: PersonNamespace }>("vizmode-auth")
    .getEnv();
  await PersonDomain.get(PersonDomain.idFromName(personId)).setLimitClock(at);
}

/**
 * Sets the clock a person's review days are counted on to `at`, where
 * it stays, or gives them the wall clock back (null): the
 * PublicDomain's setReviewClock, reached through the harness's
 * bindings. A test holds a day while it publishes, and turns it when
 * it is ready, however slowly a loaded computer runs it
 * (notebooks/ci.md, 2026-12-15).
 */
export async function setReviewClock(
  s: Stack,
  at: number | null,
): Promise<void> {
  const { PublicDomain } = await s.server
    .getWorker<{ PublicDomain: PublicNamespace }>("vizmode-mcp")
    .getEnv();
  // Its name, public.ts's PUBLIC_NAME: that module brings in the
  // Worker's types, which the tests' project leaves out.
  await PublicDomain.get(PublicDomain.idFromName("public")).setReviewClock(at);
}

/** How long an empty explainer is kept idle: studio-ops.ts's EMPTY_IDLE_MS. */
export const EMPTY_IDLE_MS = 24 * 60 * 60 * 1000;

/** How long a draft never shown is kept idle: studio-ops.ts's DRAFT_IDLE_MS. */
export const DRAFT_IDLE_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Sets the clock a person's clean-up counts their explainers' idle time
 * on to `at`, and has it look at once, or gives it the wall clock back
 * (null): their StudioDomain's setSweepClock, reached through the
 * harness's bindings. A test keeps what it makes for as long as it
 * runs, however slowly a loaded computer runs it, and moves the clock
 * past an idle time when it is ready (notebooks/ci.md, 2026-12-17).
 */
export async function setSweepClock(
  s: Stack,
  personId: string,
  at: number | null,
): Promise<void> {
  const { StudioDomain } = await s.server
    .getWorker<{ StudioDomain: StudioNamespace }>("vizmode-mcp")
    .getEnv();
  await StudioDomain.get(StudioDomain.idFromName(personId)).setSweepClock(at);
}

/** The studios' binding, as much of it as setSweepClock calls. */
interface StudioNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { setSweepClock(at: number | null): Promise<void> };
}

/** The PublicDomain's binding, as much of it as setReviewClock calls. */
interface PublicNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { setReviewClock(at: number | null): Promise<void> };
}

/**
 * The person objects' binding, as much of it as setLimitClock calls:
 * the tests' project leaves Workers' types out (r2-bucket.d.ts).
 */
interface PersonNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { setLimitClock(at: number | null): Promise<void> };
}

/** Someone signed in to Claude's side and to the viewer's, in one browser. */
export async function person(
  s: Stack,
  email: string,
  modern = false,
  /** The client it connects as (CLIENTS); Claude Code by default. */
  as?: ClientName,
  /** The endpoint it adds: the root by default, or SANDBOX_URL. */
  endpoint: URL = MCP_URL,
  /** Calls as sent, never named for the test (connectSignedIn's raw). */
  raw = false,
): Promise<{ client: Client; browser: Browser }> {
  const browser = new Browser(s.fetch);
  const { client } = await connectSignedIn(endpoint, {
    browser,
    email,
    fetch: s.fetch,
    modern,
    raw,
    ...(as === undefined ? {} : { client: as }),
  });
  return { client, browser };
}

export async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<{
  text: string;
  content: Content[];
  isError: boolean;
  structured: Record<string, unknown> | undefined;
  meta: Record<string, unknown> | undefined;
}> {
  const r = (await client.callTool({ name, arguments: args })) as {
    content: Content[];
    isError?: boolean;
    structuredContent?: Record<string, unknown>;
    _meta?: Record<string, unknown>;
  };
  return {
    structured: r.structuredContent,
    meta: r._meta,
    text: r.content
      .filter((c) => c.type === "text")
      .map((c) => c.text)
      .join("\n"),
    content: r.content,
    isError: r.isError === true,
  };
}

/** What scene_beat's result says, for a program, it committed (#174). */
export function beatMeta(r: { meta: Record<string, unknown> | undefined }): {
  beat: string;
  session: string;
  viewer: string;
} {
  return r.meta?.[BEAT_META] as {
    beat: string;
    session: string;
    viewer: string;
  };
}

export function sessionOf(readout: string): string {
  const m = /^session: ([\w-]+)$/m.exec(readout);
  assert.ok(m !== null, `no session line in ${readout.slice(0, 200)}`);
  return m[1]!;
}

export function pngOf(content: Content[]): Buffer {
  const image = content.find((c) => c.type === "image");
  assert.ok(image?.data !== undefined, "no picture");
  const png = Buffer.from(image.data, "base64");
  assert.deepEqual([...png.subarray(1, 4)], [0x50, 0x4e, 0x47], "a PNG");
  return png;
}

/** Signs the browser in to the viewer, from the page it asks for. */
export async function viewPage(
  browser: Browser,
  path: string,
): Promise<Response> {
  const done = await signInThroughStandin(
    browser,
    new URL(path, MCP),
    "unused@example.com",
  );
  return done.response;
}

/** A viewer's live socket, with the browser's cookie, and its messages. */
export async function viewer(
  s: Stack,
  browser: Browser,
  id: string,
  origin: string | null = MCP,
): Promise<{ socket: WebSocket; messages: { type: string }[] }> {
  const live = new URL(`/api/sessions/${id}/live`, s.url);
  live.protocol = "ws:";
  const cookie = [...browser.cookies(MCP)]
    .map(([k, v]) => `${k}=${v}`)
    .join("; ");
  const headers: Record<string, string> = { cookie };
  if (origin !== null) {
    headers["origin"] = origin;
  }
  // Node's WebSocket is undici's, which takes headers as a browser
  // sends its cookie and origin.
  const socket = new WebSocket(live, {
    headers,
  } as unknown as string[]);
  const messages: { type: string }[] = [];
  socket.addEventListener("message", (e: MessageEvent) => {
    messages.push(JSON.parse(String(e.data)) as { type: string });
  });
  await new Promise<void>((resolve, reject) => {
    socket.addEventListener("open", () => resolve());
    socket.addEventListener("error", () => reject(new Error("no socket")));
  });
  return { socket, messages };
}

/**
 * Waits until `done` holds, for up to a minute: what it waits on comes
 * later on a busy machine, and a test asserts on it, not on a time.
 */
export async function until(done: () => boolean, what: string): Promise<void> {
  const by = Date.now() + 60_000;
  while (!done() && Date.now() < by) {
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.ok(done(), `waited for ${what}`);
}

export const BEAT = {
  story: { title: "Two dots", description: "A test of the hosted loop." },
  script: [
    { say: "One dot, and then a second beside it." },
    { add: { id: "a", use: "Dot", props: { at: [-1, 0] } } },
    {
      add: {
        id: "b",
        use: "Dot",
        props: {},
        place: { beside: "a", side: "right", gap: 1 },
      },
      at: "second",
    },
  ],
};

export const RING = `
import { component, z, circle, group } from "vizmode";
export default component({
  props: z.object({ names: z.array(z.string()) }),
  arrivals: (p) => (Array.isArray(p?.names) ? p.names : undefined),
  render: (p) => group(p.names.map((n, i) =>
    circle(0.3, { key: n, at: [i - (p.names.length - 1) / 2, 0] }))),
});`;

/** What publishing asks of an author beyond the story: a license and a name to credit. */
export const LICENSED = { license: "by", credit: "A test author" } as const;

/** Whether a story waits for what it submitted to be kept for review. */
function preparing(story: unknown): boolean {
  const p = (story as { publication?: Publication | null } | null)?.publication;
  return (
    (p?.state === "in-review" && !p.prepared) ||
    (p?.change?.state === "in-review" && !p.change.prepared)
  );
}

interface Publication {
  readonly state: string;
  readonly prepared: boolean;
  readonly change: {
    readonly state: string;
    readonly prepared: boolean;
  } | null;
}

/**
 * A story service call's answer, given back once what it submitted, by
 * publishing or renaming, is
 * kept for review: Submit answers at once, in review, and its story
 * keeps the snapshot review reads a moment after (freeze-ops.ts). A
 * test that reads or decides on the submission next waits for that,
 * as review does. Other calls, and refusals, are given back as they
 * are. The answer is Submit's own, as the author was told.
 */
export async function afterPrepared<T>(
  s: Stack,
  method: string,
  args: readonly unknown[],
  answer: T,
): Promise<T> {
  const told = answer as { ok?: boolean; story?: unknown };
  // A rename of a story in review or published submits it again.
  const submits = method === "publish" || method === "rename";
  if (!submits || told.ok !== true || !preparing(told.story)) {
    return answer;
  }
  for (let i = 0; i < 400; i++) {
    await new Promise((r) => setTimeout(r, 50));
    const r = await s.site("/stories/myStory", {
      method: "POST",
      body: JSON.stringify([args[0], args[1]]),
    });
    if (!preparing(await r.json())) {
      return answer;
    }
  }
  assert.fail(`${String(args[1])} was never kept for review`);
}
