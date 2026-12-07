/**
 * Gathers the site's static files into public/, before every dev and
 * build: the favicon set and the social card from brand/kit, the
 * MCP server's icons, the story frames the empty gallery and the
 * fixtures show, the home page's featured stories' posters, the fonts,
 * cut to the characters a page can use, the site's player and its
 * chunks, and the home page's conversation: its story's content and
 * narration, and a picture of each turn made from the session in
 * stories/ with the vizmode CLI.
 *
 * They are copied rather than committed again so brand/ and docs/
 * stay the one place each file lives. public/ is therefore generated
 * and ignored by git.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { SessionRecord } from "@vizmode/core";
import { contentKeys, storyContent } from "@vizmode/core/story";
import subsetFont from "subset-font";
import {
  CONVERSATION,
  CONVERSATION_STORY,
  CONVERSATION_SESSION,
  turnPoster,
} from "../src/conversation.ts";
import { FEATURED, featuredPoster } from "../src/featured.ts";
import { FIXTURE_STORIES } from "../src/fixtures/catalog.ts";
import { lightPoster } from "../src/poster.ts";
import { headersFile } from "../src/security.ts";
import { placeChunks } from "./chunks.ts";
import { PLAYER_FILE, playerBuild } from "./player-build.ts";

const site = fileURLToPath(new URL("../", import.meta.url));
const repo = path.join(site, "../..");
const pub = path.join(site, "public");

/** Files copied as they are: from the repo, to a path under public/. */
const COPIES: readonly (readonly [string, string])[] = [
  // The favicon set, at the root, where browsers and the manifest look.
  ...[
    "favicon.ico",
    "favicon.svg",
    "favicon-16.png",
    "favicon-32.png",
    "apple-touch-icon.png",
    "icon-192.png",
    "icon-512.png",
    "icon-maskable-192.png",
    "icon-maskable-512.png",
    "site.webmanifest",
  ].map((f) => [`brand/kit/favicon/${f}`, f] as const),
  ["brand/kit/png/social/vizmode-social-card-1200x630.png", "social-card.png"],
  // The MCP server's icon tiles, for a directory listing or a page that
  // shows the server's mark. The server's own `serverInfo.icons` point
  // at the copies on mcp.vizmode.ai, its own origin (#105).
  ...[
    "vizmode-mcp-icon-dark.svg",
    "vizmode-mcp-icon-light.svg",
    "vizmode-mcp-icon-dark-48.png",
    "vizmode-mcp-icon-dark-96.png",
    "vizmode-mcp-icon-light-48.png",
    "vizmode-mcp-icon-light-96.png",
  ].map((f) => [`brand/kit/upload/${f}`, `icons/${f}`] as const),
  // Frames of stories already public in the README, and the crane,
  // public in the brand's mocks, whose poster the fixtures keep.
  ...[
    "cell.png",
    "sewing-machine.png",
    "6502.png",
    "address-space.png",
    "bloom.png",
    "scrambled-eggs.png",
  ].map((f) => [`docs/images/${f}`, `stories/${f}`] as const),
  ["packages/site/fixtures/posters/paper-crane.png", "stories/paper-crane.png"],
  // The owl pellet's poster, which the fixtures draw for the gallery.
  [
    "packages/site/fixtures/posters/how-an-owl-makes-a-pellet.png",
    "stories/owl-pellet.png",
  ],
  [
    "brand/fonts/InterDisplay-SemiBold.woff2",
    "type/InterDisplay-SemiBold.woff2",
  ],
  // The home page's featured stories' posters, dark and light, which
  // scripts/featured.ts fetched from the gallery and committed.
  ...FEATURED.flatMap((id) =>
    [featuredPoster(id), lightPoster(featuredPoster(id))].map(
      (to) => [`packages/site${to}`, to.slice(1)] as const,
    ),
  ),
];

/**
 * The text faces, cut to Latin, its punctuation and the few symbols the
 * pages use, as WOFF2: about a tenth of the full files.
 */
const FONTS: readonly (readonly [string, string])[] = [
  ["Inter-Regular.ttf", "Inter-Regular.woff2"],
  ["Inter-SemiBold.ttf", "Inter-SemiBold.woff2"],
  ["JetBrainsMono-Regular.ttf", "JetBrainsMono-Regular.woff2"],
];

function range(from: number, to: number): string {
  let s = "";
  for (let c = from; c <= to; c++) {
    s += String.fromCodePoint(c);
  }
  return s;
}

const CHARACTERS =
  range(0x20, 0x7e) +
  range(0xa0, 0xff) +
  range(0x2010, 0x2027) +
  "→←↗×−·•…€£©®™";

async function newer(from: string, to: string): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([fs.stat(from), fs.stat(to)]);
    return a.mtimeMs > b.mtimeMs;
  } catch {
    return true;
  }
}

/**
 * Each story picture's light one, beside it (src/poster.ts): a
 * fixture's own, drawn by scripts/fixtures.ts of the same moment, and
 * for any other picture the dark one itself, so a light page never
 * shows a broken image.
 */
const LIGHT = new Map<string, string>(
  FIXTURE_STORIES.map((f) => [
    `stories/${f.poster}`,
    `packages/site/fixtures/posters/${f.slug}-light.png`,
  ]),
);

// Only the posters of stories featured now: an earlier list's go.
await fs.rm(path.join(pub, "featured"), { recursive: true, force: true });
for (const [from, to] of [
  ...COPIES,
  ...COPIES.filter(([, to]) => to.startsWith("stories/")).map(
    ([from, to]) => [LIGHT.get(to) ?? from, lightPoster(to)] as const,
  ),
]) {
  const src = path.join(repo, from);
  const dst = path.join(pub, to);
  if (await newer(src, dst)) {
    await fs.mkdir(path.dirname(dst), { recursive: true });
    await fs.copyFile(src, dst);
  }
}

// The prerendered pages' headers: static assets never reach middleware.
await fs.writeFile(path.join(pub, "_headers"), headersFile());

for (const [from, to] of FONTS) {
  const src = path.join(repo, "packages/scene/fonts", from);
  const dst = path.join(pub, "type", to);
  if (await newer(src, dst)) {
    await fs.mkdir(path.dirname(dst), { recursive: true });
    const cut = await subsetFont(await fs.readFile(src), CHARACTERS, {
      targetFormat: "woff2",
    });
    await fs.writeFile(dst, cut);
  }
}

// The site's one player (src/player.ts): the in-chat view's code
// without the MCP App, one file, at an address named by its digest, so browsers keep it for
// good; and its chunks (scripts/chunks.ts), its fonts and MathJax, which
// the page around its sandboxed frame fetches for it, each at an
// address named by its own digest, with those an earlier deploy still
// serves for pages made before it. Deploy the site and vizmode-mcp
// from one build, since a person's own player says so when its build
// is not the one vizmode-mcp's stories expect.
const player = playerBuild(PLAYER_FILE);
if (player === null) {
  console.error(
    "vizmode site: the viewer is not built, so there is no player to serve; run `pnpm build` at the root first",
  );
  process.exit(1);
}
await fs.rm(path.join(pub, "viewer"), { recursive: true, force: true });
await fs.rm(path.join(pub, "fonts"), { recursive: true, force: true });
await fs.mkdir(path.dirname(path.join(pub, player.file)), { recursive: true });
await fs.copyFile(PLAYER_FILE, path.join(pub, player.file));
await placeChunks(pub);

// The home page's conversation (src/conversation.ts): its story's
// content and narration, which the site's player plays a turn of in
// each reply's view, from the session in stories/, and the end of each
// turn as a picture for its view to show while the player loads, drawn
// by the vizmode CLI. The CLI runs on a copy of the session, so nothing
// it writes reaches git.
const session = path.join(site, "stories/sessions", CONVERSATION_SESSION);
const story = path.join(pub, CONVERSATION_STORY);
await fs.rm(path.join(pub, "stories/conversation.html"), { force: true });
const record = JSON.parse(
  await fs.readFile(path.join(session, "session.json"), "utf8"),
) as SessionRecord;
const content = storyContent(
  record,
  record.poster === undefined
    ? undefined
    : { beat: record.poster.beat, at: record.poster.at ?? "end" },
);
await fs.rm(story, { recursive: true, force: true });
await fs.mkdir(story, { recursive: true });
await fs.writeFile(path.join(story, "story.json"), JSON.stringify(content));
for (const key of contentKeys(content)) {
  const to = path.join(story, "assets", key);
  await fs.mkdir(path.dirname(to), { recursive: true });
  await fs.copyFile(path.join(session, "assets", key), to);
}
// The pictures, dark and light, are remade when the session changes, or
// one is missing.
const stale = await Promise.all(
  CONVERSATION.flatMap(({ turn }) => [
    turnPoster(turn),
    lightPoster(turnPoster(turn)),
  ]).map((p) => newer(path.join(session, "session.json"), path.join(pub, p))),
);
if (stale.some(Boolean)) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-site-"));
  await fs.cp(session, path.join(home, "sessions", CONVERSATION_SESSION), {
    recursive: true,
  });
  const cli = path.join(repo, "packages/host-local/src/cli.ts");
  const vizmode = (args: string[]) => {
    const r = spawnSync(
      process.execPath,
      [cli, ...args, "-s", CONVERSATION_SESSION],
      {
        encoding: "utf8",
        env: { ...process.env, VIZMODE_HOME: home, VIZMODE_TTS: "off" },
      },
    );
    if (r.status !== 0) {
      console.error(`vizmode site: vizmode ${args.join(" ")}\n${r.stderr}`);
      process.exit(1);
    }
  };
  await fs.mkdir(path.join(pub, "stories"), { recursive: true });
  // Each turn's end, dark and light, for the page's theme (src/poster.ts).
  for (const { turn } of CONVERSATION) {
    const poster = turnPoster(turn);
    vizmode(["frame", "--beat", turn, "-o", path.join(pub, poster)]);
    vizmode([
      "frame",
      "--beat",
      turn,
      "--light",
      "-o",
      path.join(pub, lightPoster(poster)),
    ]);
  }
  await fs.rm(home, { recursive: true, force: true });
}
