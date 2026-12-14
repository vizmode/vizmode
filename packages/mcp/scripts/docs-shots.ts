/**
 * The docs' screenshots, drawn from the real interface: the whole local
 * stack (vizmode-mcp, vizmode-auth and the site as `pnpm build` built
 * them, billing off and the free minutes production gives) with a
 * person signed in whose stories are VizMode's own published ones,
 * copied or made again, and each shot cropped to what its page talks
 * about, in light and in dark.
 *
 *   pnpm build
 *   pnpm --filter @vizmode/mcp docs-shots [name…]
 *
 * It fetches the stories' public forms from vizmode.ai (each story's
 * /gallery/<id>/fork.json, what scene_new copies), and nothing
 * else leaves this computer: the stack runs as the e2e suites run it,
 * behind their network guard. It writes packages/site/shots/<name>.png
 * (dark) and <name>-light.png beside it, which the site's Shot
 * component serves in the reader's theme; the site's test holds the
 * docs to the files. Name shots to draw only those.
 *
 * To work on a shot, `--serve <file>` seeds the stack and keeps it up
 * until stopped, its address and the person's cookies in <file>, and
 * `--against <file>` draws against it, in seconds rather than minutes.
 */

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { forkInto } from "../../host-local/src/fork.ts";
import { launchChromium } from "../../host-local/e2e/launch.ts";
import { tempDir } from "../../host-local/test/temp.ts";
import { REVIEW_TOKEN, running, siteBuilt } from "../e2e/minutes-stack.ts";
import type { Running } from "../e2e/minutes-stack.ts";
import { AUTH, MCP, call, person } from "../test/stack.ts";
import { runReview } from "./review.ts";
import { SERIES, SHOTS, STORIES } from "./docs-shots/shots.ts";
import type { Seeded, Story } from "./docs-shots/shots.ts";

const PUBLIC = "https://vizmode.ai";
const OUT = fileURLToPath(new URL("../../site/shots/", import.meta.url));

function fail(message: string): never {
  console.error(`vizmode docs-shots: ${message}`);
  process.exit(1);
}

const { values: flags, positionals: only } = parseArgs({
  allowPositionals: true,
  options: { serve: { type: "string" }, against: { type: "string" } },
});
if (!siteBuilt) {
  fail("run pnpm build first: the shots are of the site as it builds");
}
const unknown = only.filter((n) => !SHOTS.some((s) => s.name === n));
if (unknown.length > 0) {
  fail(`no shot is named ${unknown.join(", ")}`);
}

if (flags.against !== undefined) {
  const seeded = JSON.parse(await fs.readFile(flags.against, "utf8")) as Seeded;
  await draw(seeded);
} else {
  const r = await started();
  try {
    const seeded = await seed(r);
    if (flags.serve === undefined) {
      await draw(seeded);
    } else {
      await fs.writeFile(flags.serve, JSON.stringify(seeded));
      console.log(`serving at ${r.site}; seeded state in ${flags.serve}`);
      await new Promise<void>((done) => {
        process.once("SIGINT", done);
        process.once("SIGTERM", done);
      });
    }
  } finally {
    r.port.close();
    await r.harness.close();
  }
}

/** The stack as production runs it: billing off, and its free minutes. */
async function started(): Promise<Running> {
  const deployed = await fs.readFile(
    fileURLToPath(new URL("../../auth/wrangler.deploy.jsonc", import.meta.url)),
    "utf8",
  );
  const free = /"production":[\s\S]*?"VIZMODE_FREE_MINUTES": "(\d+)"/.exec(
    deployed,
  )?.[1];
  if (free === undefined) {
    fail("auth's wrangler.deploy.jsonc names no production free minutes");
  }
  return running(Number(free), { billing: false });
}

/**
 * VizMode's own stories in the stack's gallery, a person with a copy of
 * each, and a series of three of them.
 */
async function seed(r: Running): Promise<Seeded> {
  // Their public forms, into sessions on this computer, to import.
  const home = await tempDir("vizmode-docs-shots-");
  for (const story of STORIES) {
    await forkInto({
      request: { from: `${PUBLIC}/gallery/${story.gallery}`, trust: true },
      id: story.key,
      site: PUBLIC,
      root: home,
    });
    console.log(`fetched ${story.key}`);
  }

  // Into the stack's gallery, as the maintainer imports VizMode's own,
  // once the read model has its tables, as a deploy makes them.
  let said = "";
  const review = async (...argv: string[]): Promise<void> => {
    said = "";
    const code = await runReview(argv, {
      fetch: (url, init) => r.s.fetch(url, init),
      origin: MCP,
      token: REVIEW_TOKEN,
      out: (t) => (said += t),
      err: (t) => (said += t),
      sessions: home,
    });
    if (code !== 0) {
      fail(`review ${argv.join(" ")}: ${said}`);
    }
  };
  await review("reads", "backfill", "--yes");
  const published: Record<string, string> = {};
  for (const story of STORIES) {
    await review("import", story.key, "--yes");
    const gid = /^([\w-]{12}) {2}in-review /m.exec(said)?.[1];
    if (gid === undefined) {
      fail(`importing ${story.key} said: ${said}`);
    }
    await review("approve", gid, "--yes");
    published[story.key] = gid;
  }

  // A person with a copy of each, as their AI makes one from a gallery
  // link, or a story of their own, its beats sent again.
  const sam = await person(r.s, "sam@example.com", true, "claude-ai");
  const mine: Record<string, string> = {};
  const sessionIn = (story: Story, text: string): string =>
    /^session: ([\w-]+)$/m.exec(text)?.[1] ??
    fail(`${story.key} named no session: ${text}`);
  for (const story of STORIES) {
    if (story.made === "copied") {
      const copied = await call(sam.client, "scene_new", {
        from: `${r.site}/gallery/${published[story.key]}`,
      });
      if (copied.isError) {
        fail(`copying ${story.key}: ${copied.text}`);
      }
      mine[story.key] = sessionIn(story, copied.text);
      continue;
    }
    const form = (await (
      await fetch(`${PUBLIC}/gallery/${story.gallery}/fork.json`)
    ).json()) as {
      title: string;
      description: string;
      category: string;
      beats: { beat: Record<string, unknown> }[];
    };
    const blank = await call(sam.client, "scene_new");
    if (blank.isError) {
      fail(`a new story for ${story.key}: ${blank.text}`);
    }
    // Each beat names its story, as a model's does over the protocol.
    const session = sessionIn(story, blank.text);
    for (const [i, { beat }] of form.beats.entries()) {
      const sent = await call(sam.client, "scene_beat", {
        ...beat,
        session,
        ...(i === 0
          ? {
              story: {
                title: form.title,
                description: form.description,
                category: form.category,
              },
            }
          : {}),
      });
      if (sent.isError) {
        fail(`${story.key}'s beat ${i + 1}: ${sent.text}`);
      }
    }
    mine[story.key] = session;
  }
  await sam.client.close();

  // A series of the person's own, made on the site.
  const form = new URLSearchParams({
    action: "create",
    title: SERIES.title,
    description: SERIES.description,
  });
  for (const key of SERIES.stories) {
    form.append("story", mine[key] ?? "");
  }
  const made = await sam.browser.request(`${r.site}/mine/series`, {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
      origin: r.site,
    },
    body: form.toString(),
  });
  const outcome = (await made.json()) as {
    ok: boolean;
    series?: { page: string };
  };
  if (!outcome.ok || outcome.series === undefined) {
    fail(`making the series: ${JSON.stringify(outcome)}`);
  }
  return {
    site: r.site,
    series: outcome.series.page,
    cookies: [...sam.browser.cookies(AUTH)],
    published,
    mine,
  };
}

/** Each shot asked for, or every one, in dark and in light. */
async function draw(seeded: Seeded): Promise<void> {
  // At the screen's ratio the shots are drawn at: Chrome sizes a frame
  // in a process of its own by the two together (launch.ts).
  const chrome = await launchChromium({ scale: 2 });
  try {
    await fs.mkdir(OUT, { recursive: true });
    for (const shot of SHOTS.filter(
      (s) => only.length === 0 || only.includes(s.name),
    )) {
      for (const scheme of ["dark", "light"] as const) {
        const png = await shot.draw({ chrome, scheme, seeded });
        const file = `${shot.name}${scheme === "light" ? "-light" : ""}.png`;
        await fs.writeFile(path.join(OUT, file), png);
      }
      console.log(`drew ${shot.name}`);
    }
  } finally {
    await chrome.close();
  }
}
