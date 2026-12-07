/**
 * Builds the site's fixtures from stories on this computer: the six
 * whose frames are already public (the README's examples and the
 * crane in the brand's mocks) and the owl pellet the user chose for
 * the gallery, and no others, since the fixtures are committed and the
 * site shows them.
 *
 *   pnpm --filter @vizmode/site fixtures            metadata and pages
 *   pnpm --filter @vizmode/site fixtures --pages    pages only
 *
 * It writes src/fixtures/stories.json, committed: each story's title,
 * description, audience, sources, narration (for search), length and
 * whether every line is voiced, read from the session the way the
 * hosted service will read it. Then it writes each story's content and
 * narration, which the site's player plays, and its exported page, into
 * fixtures/play/, ignored by git (each is several megabytes), which
 * `pnpm dev` serves so the fixtures' stories play. A computer without
 * these sessions still runs the site: their stories show their posters
 * and say they can't be played here.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Session } from "@vizmode/core";
import { contentKeys, storyContent } from "@vizmode/core/story";
import { storyTimeline } from "@vizmode/core/timeline";
import { loadShaper, localHost } from "@vizmode/host-local";
import { FIXTURE_STORIES } from "../src/fixtures/catalog.ts";
import type { FixtureRecord } from "../src/fixtures/catalog.ts";

const site = fileURLToPath(new URL("../", import.meta.url));
const cli = path.join(site, "../host-local/src/cli.ts");
const { values } = parseArgs({
  options: { pages: { type: "boolean", default: false } },
});

function vizmode(args: string[]): void {
  const r = spawnSync(process.execPath, [cli, ...args], {
    encoding: "utf8",
    env: { ...process.env, VIZMODE_TTS: "off" },
  });
  if (r.status !== 0) {
    throw new Error(`vizmode ${args.join(" ")}: ${r.stderr}`);
  }
}

const shaper = await loadShaper();
const records: FixtureRecord[] = [];
for (const f of FIXTURE_STORIES) {
  const page = path.join(site, "fixtures/play", `${f.slug}.html`);
  await fs.mkdir(path.dirname(page), { recursive: true });
  vizmode(["export", "html", "-o", page, "-s", f.session]);
  console.log(`${f.slug}: ${path.relative(site, page)}`);
  // No speech: this only reads what is there.
  const session = await Session.open(
    f.session,
    localHost({ session: f.session, shaper, tts: null }),
  );
  const r = session.record;
  // What the site's player plays: the content and its narration.
  const story = path.join(site, "fixtures/play", f.slug);
  const content = storyContent(r, session.poster());
  await fs.rm(story, { recursive: true, force: true });
  await fs.mkdir(story, { recursive: true });
  await fs.writeFile(path.join(story, "story.json"), JSON.stringify(content));
  for (const key of contentKeys(content)) {
    const asset = await session.host.store.getAsset(key);
    if (asset !== null) {
      const to = path.join(story, "assets", key);
      await fs.mkdir(path.dirname(to), { recursive: true });
      await fs.writeFile(to, asset.bytes);
    }
  }
  if (values.pages) {
    continue;
  }
  await fs.mkdir(path.join(site, "fixtures/posters"), { recursive: true });
  if (f.renderPoster === true) {
    const poster = path.join(site, "fixtures/posters", `${f.slug}.png`);
    vizmode(["poster", "-o", poster, "--width", "960", "-s", f.session]);
  }
  // Every fixture's poster for a light page (src/poster.ts), of the same
  // moment as its dark one: the README's frame, where it is one.
  const light = path.join(site, "fixtures/posters", `${f.slug}-light.png`);
  vizmode([
    ...(f.frameBeat === undefined
      ? ["poster"]
      : ["frame", "--beat", f.frameBeat]),
    "-o",
    light,
    "--width",
    "960",
    "--light",
    "-s",
    f.session,
  ]);
  const lines = r.beats.flatMap((b) => b.lines);
  records.push({
    slug: f.slug,
    title: r.title ?? f.slug,
    description: r.description ?? "",
    audience: r.audience ?? f.audience ?? "general",
    sources: Object.values(r.sources ?? {}).map((s) => ({
      title: s.title,
      ...(s.by === undefined ? {} : { by: s.by }),
      ...(s.year === undefined ? {} : { year: String(s.year) }),
      ...(s.url === undefined ? {} : { url: s.url }),
    })),
    narration: lines.map((l) => l.text),
    beats: r.beats.length,
    durationSeconds: Math.round(storyTimeline(session.player()).total),
    voiced: lines.every((l) => l.audio !== undefined),
  });
}

if (!values.pages) {
  const out = path.join(site, "src/fixtures/stories.json");
  await fs.writeFile(out, `${JSON.stringify(records, null, 2)}\n`);
  console.log(`wrote ${path.relative(site, out)}`);
}
