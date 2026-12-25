/**
 * The sandbox a story runs in on vizmode.ai, pinned. A story carries
 * code Claude wrote, and the site embeds it as Claude embeds the in-chat
 * view (security.ts): if any of this changes, this fails, so the change
 * is made on purpose and the sandbox e2e (packages/host-local/e2e/
 * sandbox.e2e.ts) is run again.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  astroPolicy,
  embedCsp,
  headersWithHashes,
  scriptHashes,
  STORY_ALLOW,
  PLAYER_CACHE,
  STORY_CSP,
  STORY_SANDBOX,
  headersFile,
  headersFor,
  pageHeaders,
  toHttps,
  withoutEdgeInjection,
} from "../src/security.ts";
import { BEACON_SOURCE } from "../src/analytics.ts";
import { sessionPlayer, storyPlayer, videoPlayer } from "../src/player.ts";
import { contentVideo, ownVideo } from "../src/video.ts";
import { asViewerData } from "../src/viewer.ts";
import { playerBuild } from "../scripts/player-build.ts";

const src = fileURLToPath(new URL("../src/", import.meta.url));

/** Every source file of the site's, with its text. */
function sources(dir = src): [string, string][] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory()
      ? sources(p)
      : /\.(astro|tsx?)$/.test(e.name)
        ? [
            [path.relative(src, p), fs.readFileSync(p, "utf8")] as [
              string,
              string,
            ],
          ]
        : [];
  });
}

void suite("the story sandbox", () => {
  void test("a story's frame may run scripts and nothing else", () => {
    assert.equal(STORY_SANDBOX, "allow-scripts");
  });

  void test("a story's frame may sound and go fullscreen, whatever its opaque origin", () => {
    // The default allowlist, the frame's own address, never matches the
    // opaque origin a sandboxed frame has in Safari, which then denies
    // fullscreen to the story.
    assert.equal(STORY_ALLOW, "autoplay *; fullscreen *");
  });

  void test("a story's document is sandboxed and reaches nothing", () => {
    assert.equal(
      STORY_CSP,
      "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors *",
    );
  });

  void test("every frame the site draws is a story's, with exactly that sandbox", () => {
    const frames: string[] = [];
    for (const [file, text] of sources()) {
      // embed.ts writes the code other sites paste in, which frames the
      // embed page; the embed page sandboxes the story, checked below.
      const drawn =
        file === "embed.ts" ? [] : text.matchAll(/<iframe\b[^>]*>/g);
      for (const m of drawn) {
        frames.push(file);
        assert.match(m[0], /\bsandbox=\{STORY_SANDBOX\}/, `${file}: ${m[0]}`);
        assert.match(m[0], /\ballow=\{STORY_ALLOW\}/, `${file}: ${m[0]}`);
      }
      // security.ts names them, to say why none is granted.
      if (file !== "security.ts") {
        assert.doesNotMatch(
          text,
          /allow-same-origin|allow-popups|allow-forms|allow-top-navigation|allow-modals/,
          file,
        );
      }
    }
    assert.deepEqual(frames.sort(), ["islands/StoryPlayer.tsx"]);
  });

  void test("the embed page's player, made by its script, has exactly that sandbox", () => {
    const page = fs.readFileSync(
      path.join(src, "pages/embed/[id].astro"),
      "utf8",
    );
    assert.match(page, /data-sandbox=\{STORY_SANDBOX\}/);
    assert.match(page, /data-allow=\{STORY_ALLOW\}/);
    assert.match(page, /frame\.allow = el\.dataset\.allow \?\? ""/);
    assert.match(
      page,
      /frame\.setAttribute\("sandbox", el\.dataset\.sandbox \?\? ""\)/,
    );
    assert.equal(page.match(/createElement\("iframe"\)/g)?.length, 1);
  });

  void test("the static story files are served under the story CSP alone", () => {
    const file = headersFile();
    assert.ok(
      file.includes(
        `/stories/*\n  ! content-security-policy\n  content-security-policy: ${STORY_CSP}\n  cache-control: no-transform\n`,
      ),
      "/stories/*",
    );
    assert.ok(
      file.includes(
        `/viewer/*\n  ! content-security-policy\n  content-security-policy: ${STORY_CSP}\n  cache-control: ${PLAYER_CACHE}, no-transform\n`,
      ),
      "/viewer/*",
    );
    // The player's chunks: kept for good too, but not `no-transform`, so
    // the edge compresses them; readable from any origin; and their
    // index, which each deploy changes, never kept.
    assert.ok(
      file.includes(
        `/viewer/lib/*\n  access-control-allow-origin: *\n  ! cache-control\n  cache-control: ${PLAYER_CACHE}\n`,
      ),
      "/viewer/lib/*",
    );
    assert.ok(
      file.includes(
        "/viewer/lib/chunks.json\n  ! cache-control\n  cache-control: no-cache\n",
      ),
      "/viewer/lib/chunks.json",
    );
  });

  void test("the player is kept for good, at an address of its own digest", () => {
    assert.equal(PLAYER_CACHE, "public, max-age=31536000, immutable");
    const built = playerBuild();
    if (built !== null) {
      assert.match(built.path, /^\/viewer\/[0-9a-f]{16}\/frame$/);
      const beside = built.path.replace(/frame$/, "");
      assert.equal(`/${built.file}`, `${beside}player.html`);
      assert.equal(`/${built.brotli}`, `${beside}player.br`);
      // The rule that keeps it for good covers it, and covers nothing
      // the site's own pages are served at.
      assert.ok(built.path.startsWith("/viewer/"));
    }
  });

  void test("every story page frames the site's one player, told only by the fragment", () => {
    assert.match(storyPlayer(), /^[^?#]+#relay&story$/);
    assert.match(storyPlayer({ turn: "b2" }), /^[^?#]+#relay&story&turn=b2$/);
    // The home page's players never have the page reloaded.
    assert.match(
      storyPlayer({ turn: "b2", stays: true }),
      /^[^?#]+#relay&story&turn=b2&stays$/,
    );
    // A turn is only ever a turn's id, never more of an address.
    assert.equal(storyPlayer({ turn: "b2&x=1" }), storyPlayer());
    assert.match(
      sessionPlayer("abc", "https://vizmode.ai"),
      /^[^?#]+#relay&session=abc&server=https%3A%2F%2Fvizmode\.ai$/,
    );
    // The owner's player, pinned to a turn as a link asks.
    assert.match(
      sessionPlayer("abc", "https://vizmode.ai", "b3"),
      /^[^?#]+#relay&session=abc&server=https%3A%2F%2Fvizmode\.ai&beat=b3$/,
    );
    assert.equal(
      sessionPlayer("abc", "https://vizmode.ai", "b3#x"),
      sessionPlayer("abc", "https://vizmode.ai"),
    );
    for (const [file, text] of sources()) {
      assert.doesNotMatch(
        text,
        /\/play\b[`"']/,
        `${file} frames an exported page`,
      );
    }
  });

  void test("a video's frame loads the same player at an address of its own", () => {
    // The same file, the same for every story, but never the address a
    // player on the page is loading: Chrome fails a load that joins
    // another's still being cached (player.ts).
    const page = storyPlayer().replace(/#.*$/, "");
    assert.equal(videoPlayer(), `${page}?video`);
    for (const video of [ownVideo("abc"), contentVideo("/story/x")]) {
      assert.equal(video.player, videoPlayer());
    }
  });

  void test("a story's data leaves as data no browser runs", () => {
    const media = fs.readFileSync(path.join(src, "media.ts"), "utf8");
    assert.match(media, /const DATA_CSP = "default-src 'none'; sandbox";/);
    assert.equal(
      media.match(/headers\.set\("content-security-policy", DATA_CSP\)/g)
        ?.length,
      // A story's content and form, its assets, and a revision's data.
      3,
    );
  });
});

void suite("transport", () => {
  void test("every page of the site's own tells browsers to keep to HTTPS", () => {
    assert.equal(
      pageHeaders()["strict-transport-security"],
      "max-age=31536000",
    );
    assert.match(
      headersFile(),
      /^\/\*\n(?: {2}[^\n]+\n)* {2}strict-transport-security: max-age=31536000\n/,
    );
  });

  void test("plain HTTP to an https site goes to HTTPS, with its path and query", () => {
    const sent = toHttps(
      "https://vizmode.ai",
      new URL("http://vizmode.ai/mine/abc?share"),
    );
    assert.equal(sent?.status, 308);
    assert.equal(
      sent?.headers.get("location"),
      "https://vizmode.ai/mine/abc?share",
    );
    for (const [origin, url] of [
      ["https://vizmode.ai", "https://vizmode.ai/mine"],
      ["http://localhost:4321", "http://localhost:4321/mine"],
      ["https://vizmode.ai", "http://localhost/mine"],
    ] as const) {
      assert.equal(toHttps(origin, new URL(url)), undefined, url);
    }
  });
});

void suite("the viewer API's answers", () => {
  const answer = (type: string, cache: string | null) =>
    new Response("x", {
      headers: {
        "content-type": type,
        ...(cache === null ? {} : { "cache-control": cache }),
      },
    });

  void test("leave as data no browser runs, never sniffed, never kept by a shared cache", () => {
    for (const [p, type, cache] of [
      ["/api/sessions/abc", "application/json", "no-store"],
      [
        "/api/sessions/abc/assets/image/0123",
        "image/png",
        "public, max-age=31536000, immutable",
      ],
      ["/api/sessions/abc/poster.png", "image/png", null],
    ] as const) {
      const h = asViewerData(p, answer(type, cache)).headers;
      assert.equal(
        h.get("content-security-policy"),
        "default-src 'none'; sandbox",
        p,
      );
      assert.equal(h.get("x-content-type-options"), "nosniff", p);
      assert.doesNotMatch(h.get("cache-control") ?? "", /public/, p);
      assert.match(h.get("cache-control") ?? "", /private|no-store/, p);
    }
    assert.equal(
      asViewerData(
        "/api/sessions/abc/assets/image/0123",
        answer("image/png", "public, max-age=31536000, immutable"),
      ).headers.get("cache-control"),
      "private, max-age=31536000, immutable",
    );
  });

  void test("the page to download stays under the story's sandbox", () => {
    const h = asViewerData(
      "/api/sessions/abc/export.html",
      answer("text/html; charset=utf-8", "no-store"),
    ).headers;
    assert.equal(h.get("content-security-policy"), STORY_CSP);
    assert.equal(h.get("x-content-type-options"), "nosniff");
  });

  void test("every answer of the viewer API passes through it", () => {
    const viewer = fs.readFileSync(path.join(src, "viewer.ts"), "utf8");
    assert.match(
      viewer,
      /return asViewerData\(\s*new URL\(request\.url\)\.pathname,\s*await env\.VIEWER\.fetch\(inner\),/,
    );
  });
});

void suite("framing", () => {
  void test("the site's own pages may be framed only by the site", () => {
    assert.match(
      pageHeaders()["content-security-policy"] ?? "",
      /^frame-ancestors 'self';/,
    );
    assert.match(
      headersFile(),
      /^\/\*\n {2}content-security-policy: frame-ancestors 'self';/,
    );
  });

  void test("the embed page may be framed by any site, and posts nothing", () => {
    const csp = embedCsp();
    assert.match(csp, /^frame-ancestors \*;/);
    assert.match(csp, /; form-action 'none';/);
    assert.match(csp, /; default-src 'self';/);
    assert.doesNotMatch(csp, /'self';.*frame-ancestors 'self'/);
  });
});

void suite("scripts by hash alone", () => {
  const H1 = "'sha256-KyNn6VR43o7NCogH0GxeDuTi0QcyK540YmIt/Dh7Wyw='";
  const H2 = "'sha256-bnU+JPj92e7gmXpC3uIV0LZQ5tG0g3Zes19jZJNELrI='";
  const directive = (csp: string, name: string) =>
    new RegExp(`(?:^|; )${name} ([^;]*)`).exec(csp)?.[1] ?? "";

  void test("no page allows an inline script but by its hash, nor eval, and each starts from the site's own", () => {
    for (const [p, analytics] of [
      ["/", true],
      ["/mine", false],
      ["/embed/Qd3vK8mTz1", false],
    ] as const) {
      const csp =
        headersFor(p, undefined, [H1])["content-security-policy"] ?? "";
      const scripts = directive(csp, "script-src");
      assert.doesNotMatch(scripts, /unsafe-inline|unsafe-eval|\*|data:/, p);
      assert.match(scripts, /^'self'/, p);
      assert.ok(scripts.includes(H1), p);
      assert.equal(scripts.includes(BEACON_SOURCE), analytics, p);
      assert.equal(directive(csp, "default-src"), "'self'", p);
      assert.equal(directive(csp, "object-src"), "'none'", p);
      // Islands set style attributes, which no hash allows.
      assert.equal(directive(csp, "style-src"), "'self' 'unsafe-inline'", p);
    }
  });

  void test("a policy's hashes are read, each once; Astro's page policy is told from a story's", () => {
    assert.deepEqual(
      scriptHashes(`script-src 'self' ${H1} ${H2} ${H1}; style-src 'self'`),
      [H1, H2],
    );
    assert.deepEqual(scriptHashes(null), []);
    assert.equal(
      astroPolicy(`script-src 'self' ${H1}; style-src 'self' 'unsafe-inline'`),
      true,
    );
    assert.equal(astroPolicy(STORY_CSP), false, "a story's own");
    assert.equal(astroPolicy("default-src 'none'; sandbox"), false, "data");
    assert.equal(
      astroPolicy(pageHeaders()["content-security-policy"] ?? ""),
      false,
    );
    assert.equal(astroPolicy(null), false);
  });

  void test("the middleware folds Astro's hashes into the site's policy, in its place", () => {
    const middleware = fs.readFileSync(path.join(src, "middleware.ts"), "utf8");
    assert.match(
      middleware,
      /if \(astroPolicy\(rendered\)\) \{\s*response\.headers\.delete\("content-security-policy"\);/,
    );
    assert.match(
      middleware,
      /astroPolicy\(rendered\) \? scriptHashes\(rendered\) : \[\]/,
    );
    const config = fs.readFileSync(
      path.join(src, "../astro.config.ts"),
      "utf8",
    );
    assert.match(config, /csp: \{\s*algorithm: "SHA-256",/);
  });

  void test("the static pages' hashes go in the static files' CSP, after whatever the adapter added", () => {
    const built = `/_astro/*\n  Cache-Control: public, max-age=31536000, immutable\n\n${headersFile()}`;
    const out = headersWithHashes(built, [H1, H2]);
    assert.ok(out.startsWith("/_astro/*\n  Cache-Control"));
    const first =
      /\n\/\*\n {2}content-security-policy: ([^\n]*)\n/.exec(out)?.[1] ?? "";
    assert.ok(directive(first, "script-src").endsWith(`${H1} ${H2}`));
    // The story files keep their own policy.
    assert.ok(
      out.includes(
        `/viewer/*\n  ! content-security-policy\n  content-security-policy: ${STORY_CSP}`,
      ),
    );
    assert.throws(() => headersWithHashes("/x\n  a: b\n", [H1]));

    // A page's own script gets a rule of its own, whole, and a page with
    // only shared scripts gets none: no line grows with the pages.
    const H3 = `'sha256-${"c".repeat(43)}='`;
    const paged = headersWithHashes(
      built,
      [H1],
      [
        { path: "/docs/tools", hashes: [H1, H3] },
        { path: "/privacy", hashes: [H1] },
        { path: "/", hashes: [H1, H2] },
      ],
    );
    const tools =
      /\n\/docs\/tools\n {2}! content-security-policy\n {2}content-security-policy: ([^\n]*)\n/.exec(
        paged,
      )?.[1] ?? "";
    // Every shared hash, the home page's included, then its own.
    assert.ok(directive(tools, "script-src").endsWith(`${H1} ${H2} ${H3}`));
    assert.match(tools, /(?:^|; )default-src 'self'(;|$)/);
    assert.ok(!paged.includes("\n/privacy\n"));
    assert.ok(
      !directive(
        /\n\/\*\n {2}content-security-policy: ([^\n]*)\n/.exec(paged)?.[1] ??
          "",
        "script-src",
      ).includes(H3),
    );
    // The home page's path sorts before /* in wrangler's order, so a rule
    // of its own could never replace that one: its scripts go in /*.
    assert.ok(!paged.includes("\n/\n"));
    assert.ok(
      directive(
        /\n\/\*\n {2}content-security-policy: ([^\n]*)\n/.exec(paged)?.[1] ??
          "",
        "script-src",
      ).endsWith(`${H1} ${H2}`),
    );

    // Past what Cloudflare reads, the build fails rather than drop a rule.
    const many = Array.from({ length: 120 }, (_, i) => ({
      path: `/p${i}`,
      hashes: [`'sha256-${String(i).padStart(43, "0")}='`],
    }));
    assert.throws(() => headersWithHashes(built, [H1], many), /rules/);
    const wide = Array.from(
      { length: 40 },
      (_, i) => `'sha256-${String(i).padStart(43, "0")}='`,
    );
    assert.throws(() => headersWithHashes(built, wide), /characters/);
    // Both builds, local development's and production's, run it after
    // Astro's.
    const { scripts } = JSON.parse(
      fs.readFileSync(path.join(src, "../package.json"), "utf8"),
    ) as { scripts: Record<string, string> };
    for (const name of ["build", "build:production"]) {
      assert.match(
        scripts[name] ?? "",
        /astro build --mode \w+ && node scripts\/static-csp\.ts$/,
        name,
      );
    }
  });
});

void suite("framing by route", () => {
  void test("the embed page alone may be framed by other sites", () => {
    const issuer = "http://localhost:8788";
    for (const p of ["/embed/Qd3vK8mTz1", "/embed/Qd3vK8mTz1/"]) {
      const h = headersFor(p, issuer);
      assert.equal(h["content-security-policy"], embedCsp(), p);
      assert.equal(h["x-content-type-options"], "nosniff", p);
    }
    for (const p of [
      "/",
      "/gallery",
      "/gallery/anatomy-of-a-cell",
      "/story/Qd3vK8mTz1",
      "/story/Qd3vK8mTz1/export",
      "/shared/Qd3vK8mTz1",
      "/mine",
      "/mine/x",
      "/s/x",
      "/oembed",
      "/embed",
      "/embed/",
      "/embed/x/play",
      "/embedded/x",
      "/x/embed/y",
    ]) {
      assert.match(
        headersFor(p, issuer)["content-security-policy"] ?? "",
        /^frame-ancestors 'self';/,
        p,
      );
    }
  });

  void test("a page whose address is a capability sends only its origin as a referrer", () => {
    // A story's page id is its link: a click from it, even to the
    // site's own gallery, must not carry it on.
    for (const p of [
      "/story/abcdefghijklmnopqrstuv",
      "/story/abcdefghijklmnopqrstuv/play",
      "/mine",
      "/mine/20261208-101500-abcd",
      "/s/20261208-101500-abcd",
      "/series/abcdefghijklmnopqrstuv",
      "/embed/abcdefghijklmnopqrstuv",
    ]) {
      assert.equal(headersFor(p)["referrer-policy"], "strict-origin", p);
    }
    for (const p of ["/", "/gallery", "/storybook", "/mineral", "/@ada"]) {
      assert.equal(
        headersFor(p)["referrer-policy"],
        "strict-origin-when-cross-origin",
        p,
      );
    }
  });

  void test("the middleware sets the headers by route", () => {
    const middleware = fs.readFileSync(path.join(src, "middleware.ts"), "utf8");
    assert.match(middleware, /headersFor\(\s*context\.url\.pathname,/);
  });
});

void suite("the edge's analytics beacon", () => {
  void test("a page it may not go on carries no-transform, which Cloudflare's edge never injects into", () => {
    assert.equal(withoutEdgeInjection(null), "no-transform");
    assert.equal(withoutEdgeInjection(""), "no-transform");
    assert.equal(
      withoutEdgeInjection("private, no-store"),
      "private, no-store, no-transform",
    );
    assert.equal(
      withoutEdgeInjection("no-store, No-Transform"),
      "no-store, No-Transform",
    );
    const middleware = fs.readFileSync(path.join(src, "middleware.ts"), "utf8");
    assert.match(
      middleware,
      /if \(!analyticsAllowed\(context\.url\.pathname\)\)/,
    );
    assert.match(
      middleware,
      /withoutEdgeInjection\(response\.headers\.get\("cache-control"\)\)/,
    );
  });
});
