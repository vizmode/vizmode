/**
 * The read path, measured (notebooks/hosting.md, "Public reads leave
 * the PublicDomain"): the local stack in workerd (vizmode-mcp,
 * vizmode-auth and the built site, as the e2e runs them), a published
 * story, a story shared by link and a shared series of both, then page
 * views as an anonymous visitor's browser makes them, through the
 * site's own Worker:
 *
 * - each kind of page: a published story's (its HTML, then the content
 *   its player loads), the gallery, a search, a series, and a shared
 *   story's; for each, the Durable Object calls the site's service
 *   made (VIZMODE_COUNT_DO), and the latency of its requests;
 * - a load: `--concurrent` page views of the published story at once
 *   (200 unless said), with the calls into Durable Objects they made.
 *
 *     node packages/mcp/e2e/read-bench.ts [--views 20] [--concurrent 200]
 *         [--edge] [--json]
 *
 * `--edge` turns the site's edge cache on (VIZMODE_EDGE_CACHE), as in
 * production: views after the first are answered by the Cache API.
 * Locally, workerd's cache and D1 are on this computer, so latencies
 * compare the paths' work, not Cloudflare's network.
 *
 * Needs `pnpm build`. Nothing reaches the network: the stack's guard
 * refuses it, and the narration is recorded on this computer.
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs";
import { parseArgs } from "node:util";
import { createTestHarness } from "wrangler";
import type { Fetch } from "../../auth/test/browser.ts";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import type { Recorded } from "../test/narration.ts";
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
  LICENSED,
  MCP,
  authConfig,
  call,
  mcpConfig,
  person,
  siteFixture,
  viewPage,
} from "../test/stack.ts";

const { values } = parseArgs({
  options: {
    views: { type: "string", default: "20" },
    concurrent: { type: "string", default: "200" },
    edge: { type: "boolean", default: false },
    json: { type: "boolean", default: false },
  },
});
const VIEWS = Number(values.views);
const CONCURRENT = Number(values.concurrent);

const siteConfig = new URL(
  "../../site/dist/server/wrangler.json",
  import.meta.url,
);
if (!fs.existsSync(siteConfig)) {
  console.error("read-bench: run pnpm build first");
  process.exit(2);
}

const TOKEN = "review-token-for-the-read-bench-0123456789";
const SITE = "http://localhost:4321";

const STEPS: readonly Record<string, unknown>[] = [
  {
    story: {
      title: "Dots for the bench",
      description: "A story the read path is measured with.",
      category: "math",
    },
    script: [
      { say: "A dot in the middle of the frame." },
      { add: { id: "a", use: "Dot", props: { at: [0, 0] } } },
    ],
  },
  {
    script: [
      { say: "Another dot to its right." },
      { add: { id: "b", use: "Dot", props: { at: [2, 0] } } },
    ],
  },
];

const recorded: Map<string, Recorded> = await recordNarration(STEPS);
const harness = createTestHarness({
  workers: [
    {
      configPath: mcpConfig,
      vars: {
        VIZMODE_NO_NETWORK: "1",
        VIZMODE_TTS: "",
        VIZMODE_VOICE: VOICE,
        VIZMODE_MODEL: MODEL,
        VIZMODE_COUNT_DO: "1",
      },
      secrets: {
        ELEVENLABS_API_KEY: "a-key-the-network-guard-never-lets-out",
        ANTHROPIC_API_KEY: "",
        VIZMODE_REVIEW_TOKEN: TOKEN,
      },
    },
    {
      configPath: authConfig,
      vars: { VIZMODE_NO_NETWORK: "1", VIZMODE_STANDIN: "1" },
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
      vars: {
        VIZMODE_STORIES: "service",
        VIZMODE_ORIGIN: SITE,
        VIZMODE_EDGE_CACHE: values.edge ? "on" : "off",
      },
    },
    {
      // The story service as the tests call it, and its count of calls
      // into Durable Objects (test/fixtures/site.ts).
      config: {
        name: "probe",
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
  ],
});
const { url } = await harness.listen();
const mcp = harness.getWorker("vizmode-mcp");
const auth = harness.getWorker("vizmode-auth");
const site = harness.getWorker("vizmode");
const probe = harness.getWorker("probe");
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
    throw new Error(`the bench reached for ${u.origin}`);
  }
  return w.fetch(u, init as never) as unknown as Promise<Response>;
};
const s: Stack = {
  server: harness,
  fetch,
  url,
  site: (input, init) => fetch(new URL(input, SITE), init),
};
await seed(s, recorded);

/** A call of the story service, as the site makes it. */
async function stories<T>(method: string, ...args: unknown[]): Promise<T> {
  const r = (await probe.fetch(`http://probe/stories/${method}`, {
    method: "POST",
    body: JSON.stringify(args),
  })) as unknown as Response;
  if (r.status !== 200) {
    throw new Error(`${method}: ${r.status} ${await r.text()}`);
  }
  return (await r.json()) as T;
}
const doCalls = () => stories<Record<string, number>>("doCalls", true);

// Ada makes the stories: one published, one shared by link, a series of both.
const ada = await person(s, "ada.bench@example.com", true, "claude-ai");
const first = (await call(ada.client, "scene_get")).text;
await viewPage(ada.browser, `/s/${/^session: ([\w-]+)$/m.exec(first)![1]!}`);
const adaId = (ada.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "").split(
  ".",
)[0]!;
const made = async (steps: readonly Record<string, unknown>[]) => {
  const id = await replay(ada.client, steps);
  await narrated(ada.browser, id);
  return id;
};
const published = await made(STEPS);
const sharedId = await made(STEPS.slice(0, 1));
await stories("publish", adaId, published, LICENSED);
// Its snapshot is kept for review a moment after it is submitted.
let gid: string | undefined;
for (let i = 0; i < 200 && gid === undefined; i++) {
  let out = "";
  await runReview(["list", "--json"], {
    fetch: (u, init) => s.fetch(u, init),
    origin: MCP,
    token: TOKEN,
    out: (t) => (out += t),
    err: () => {},
  });
  const sub = (JSON.parse(out) as SubmissionPage).submissions.find(
    (x) => x.storyId === published,
  );
  if (sub?.prepared !== false) {
    gid = sub?.galleryId;
  } else {
    await new Promise((r) => setTimeout(r, 100));
  }
}
await runReview(["approve", gid!, "--yes"], {
  fetch: (u, init) => s.fetch(u, init),
  origin: MCP,
  token: TOKEN,
  out: () => {},
  err: (t) => process.stderr.write(t),
});
const shareOutcome = await stories<{ story: { share: { shareId: string } } }>(
  "share",
  adaId,
  sharedId,
);
const sharedPage = shareOutcome.story.share.shareId;
const publishedPage = (
  await stories<{ page: string }>("myStory", adaId, published)
).page;
const series = await stories<{ ok: boolean; series: { page: string } }>(
  "createSeries",
  adaId,
  {
    title: "The bench's series",
    description: "Two stories of dots.",
    category: "math",
    stories: [published, sharedId],
  },
);
await stories("shareSeries", adaId, series.series.page, true);

/** The content a visitor's player loads: at the revision the page names, where it names one. */
async function contentPath(page: string): Promise<string> {
  const view = await stories<{ revision?: string | null }>("story", page, null);
  return typeof view.revision === "string"
    ? `/story/${page}/r/${view.revision}/story.json`
    : `/story/${page}/story.json`;
}
// Let the shared story's snapshot settle (the read model's, where there is one).
for (let i = 0; i < 100; i++) {
  const view = await stories<{ revision?: string | null }>(
    "story",
    sharedPage,
    null,
  );
  if (view.revision !== null) {
    break;
  }
  await new Promise((r) => setTimeout(r, 100));
}

const PAGES: Record<string, readonly string[]> = {
  "published story": [
    `/story/${publishedPage}`,
    await contentPath(publishedPage),
  ],
  gallery: ["/gallery"],
  search: ["/gallery?q=dots"],
  series: [`/series/${series.series.page}`],
  "shared story": [`/story/${sharedPage}`, await contentPath(sharedPage)],
};

/** One anonymous page view: its requests, in order; each one's time. */
async function view(paths: readonly string[]): Promise<number[]> {
  const times: number[] = [];
  for (const p of paths) {
    const began = performance.now();
    const r = await s.site(p);
    await r.arrayBuffer();
    if (r.status !== 200) {
      throw new Error(`${p}: ${r.status}`);
    }
    times.push(performance.now() - began);
  }
  return times;
}

function pct(xs: readonly number[], p: number): number {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[
    Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  ]!;
}

interface Row {
  readonly page: string;
  readonly requests: number;
  readonly doCallsPerView: number;
  readonly byObject: Record<string, number>;
  readonly p50ms: number;
  readonly p95ms: number;
}
const rows: Row[] = [];
for (const [name, paths] of Object.entries(PAGES)) {
  await view(paths); // warm: the first view fills caches and isolates
  await doCalls();
  const totals: number[] = [];
  for (let i = 0; i < VIEWS; i++) {
    totals.push((await view(paths)).reduce((a, b) => a + b, 0));
  }
  const calls = await doCalls();
  const sum = Object.values(calls).reduce((a, b) => a + b, 0);
  rows.push({
    page: name,
    requests: paths.length,
    doCallsPerView: sum / VIEWS,
    byObject: Object.fromEntries(
      Object.entries(calls).map(([k, v]) => [k, v / VIEWS]),
    ),
    p50ms: Math.round(pct(totals, 50) * 10) / 10,
    p95ms: Math.round(pct(totals, 95) * 10) / 10,
  });
}

// The load: many anonymous views of the published story at once.
await doCalls();
const began = performance.now();
const all = await Promise.all(
  Array.from({ length: CONCURRENT }, () => view(PAGES["published story"]!)),
);
const wall = performance.now() - began;
const loadCalls = await doCalls();
const load = {
  concurrent: CONCURRENT,
  wallMs: Math.round(wall),
  p50ms: Math.round(
    pct(
      all.map((t) => t.reduce((a, b) => a + b, 0)),
      50,
    ),
  ),
  p95ms: Math.round(
    pct(
      all.map((t) => t.reduce((a, b) => a + b, 0)),
      95,
    ),
  ),
  doCalls: loadCalls,
};

if (values.json) {
  console.log(
    JSON.stringify({ edge: values.edge, views: VIEWS, rows, load }, null, 2),
  );
} else {
  console.log(
    `read path, ${VIEWS} views each, edge cache ${values.edge ? "on" : "off"}`,
  );
  for (const r of rows) {
    console.log(
      `  ${r.page.padEnd(16)} requests ${r.requests}  DO calls/view ${r.doCallsPerView} ${JSON.stringify(r.byObject)}  p50 ${r.p50ms} ms  p95 ${r.p95ms} ms`,
    );
  }
  console.log(
    `  load: ${load.concurrent} concurrent views of the published story in ${load.wallMs} ms, p50 ${load.p50ms} ms, p95 ${load.p95ms} ms, DO calls ${JSON.stringify(load.doCalls)}`,
  );
}
await ada.client.close();
await harness.close();
process.exit(0);
