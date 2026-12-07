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
  EMBED_CSP,
  STORY_ALLOW,
  STORY_CSP,
  STORY_SANDBOX,
  headersFile,
  headersFor,
  pageHeaders,
  withoutEdgeInjection,
} from "../src/security.ts";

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

  void test("the static story documents are served under the story CSP alone", () => {
    const file = headersFile();
    for (const route of ["/stories/*", "/viewer/frame*"]) {
      assert.ok(
        file.includes(
          `${route}\n  ! content-security-policy\n  content-security-policy: ${STORY_CSP}\n  cache-control: no-transform\n`,
        ),
        route,
      );
    }
  });

  void test("the exported pages the Worker serves carry it too", () => {
    const media = fs.readFileSync(path.join(src, "media.ts"), "utf8");
    assert.match(media, /headers\.set\("content-security-policy", STORY_CSP\)/);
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
    assert.equal(
      EMBED_CSP,
      "frame-ancestors *; object-src 'none'; base-uri 'self'; form-action 'none'",
    );
  });
});

void suite("framing by route", () => {
  void test("the embed page alone may be framed by other sites", () => {
    const issuer = "http://localhost:8788";
    for (const p of ["/embed/Qd3vK8mTz1", "/embed/Qd3vK8mTz1/"]) {
      const h = headersFor(p, issuer);
      assert.equal(h["content-security-policy"], EMBED_CSP, p);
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
