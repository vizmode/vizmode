/**
 * Where the visit statistics beacon goes, and the CSP that lets it:
 * only the site's public pages, only with a token, and never a page a
 * person is signed in on, the embed page, a story's player, or
 * vizmode-auth's pages.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BEACON_REPORTS,
  BEACON_SCRIPT,
  BEACON_SOURCE,
  analyticsAllowed,
  beacon,
} from "../src/analytics.ts";
import { STORY_CSP, headersFile, headersFor } from "../src/security.ts";

const TOKEN = "0123456789abcdef0123456789abcdef";
const PUBLIC = [
  "/",
  "/mcp",
  "/privacy",
  "/terms",
  "/gallery",
  "/gallery/paper-crane",
  "/shared/abc",
  "/404",
];
const NEVER = [
  // The Account page shows who is signed in, with their email.
  "/account",
  "/account/handle",
  "/mine",
  "/mine/abc",
  "/s/abc",
  "/story/abc",
  "/story/abc/play",
  "/series/abc",
  "/series/abc/card.png",
  "/embed/abc",
  "/auth/callback",
  "/api/explainers",
  "/viewer/0123456789abcdef/frame",
  "/stories/conversation/story.json",
  "/oembed",
];

void suite("analytics", () => {
  void test("the beacon goes on the public pages, with the token", () => {
    for (const p of PUBLIC) {
      assert.deepEqual(
        beacon(TOKEN, p),
        { src: BEACON_SCRIPT, config: `{"token":"${TOKEN}"}` },
        p,
      );
    }
  });

  void test("never without a token", () => {
    for (const token of [undefined, "", "not a token!", "x".repeat(65)]) {
      assert.equal(beacon(token, "/"), null, String(token));
    }
  });

  void test("never on a signed-in page, the embed, a player, or the API", () => {
    for (const p of NEVER) {
      assert.ok(!analyticsAllowed(p), p);
      assert.equal(beacon(TOKEN, p), null, p);
    }
    // A public path that only begins like one of them is still public.
    assert.ok(analyticsAllowed("/mineral"));
    assert.ok(analyticsAllowed("/shared/s"));
    assert.ok(analyticsAllowed("/storybook"));
  });

  void test("the CSP names Cloudflare's hosts on the public pages, and only there", () => {
    for (const p of PUBLIC) {
      const csp = headersFor(p)["content-security-policy"] ?? "";
      assert.match(
        csp,
        new RegExp(`script-src 'self' 'unsafe-inline' ${BEACON_SOURCE}(;|$)`),
        p,
      );
      assert.match(
        csp,
        new RegExp(`connect-src 'self' ${BEACON_REPORTS}(;|$)`),
        p,
      );
    }
    for (const p of NEVER) {
      const csp = headersFor(p)["content-security-policy"] ?? "";
      assert.doesNotMatch(csp, /cloudflareinsights/, p);
    }
    assert.equal(
      BEACON_SCRIPT,
      "https://static.cloudflareinsights.com/beacon.min.js",
    );
    assert.equal(BEACON_SOURCE, "https://static.cloudflareinsights.com");
    assert.equal(BEACON_REPORTS, "https://cloudflareinsights.com");
    // The static pages are public; the story documents among them keep
    // the story CSP, which reaches nothing.
    assert.match(
      headersFile(),
      /^\/\*\n.*script-src 'self' 'unsafe-inline' https:\/\/static\.cloudflareinsights\.com;/,
    );
    assert.doesNotMatch(STORY_CSP, /cloudflareinsights/);
  });

  void test("only the site's layout carries it, and no page without the layout", () => {
    const repo = fileURLToPath(new URL("../../../", import.meta.url));
    const uses: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (
            ![
              "node_modules",
              "dist",
              "dist-shell",
              "dist-export",
              ".astro",
              "public",
            ].includes(e.name)
          ) {
            walk(p);
          }
        } else if (/\.(astro|tsx?|html|css)$/.test(e.name)) {
          const text = fs.readFileSync(p, "utf8");
          if (/cloudflareinsights|<Analytics\b/.test(text)) {
            uses.push(path.relative(repo, p));
          }
        }
      }
    };
    // vizmode-auth's pages and the viewer (the player and its frame)
    // never mention it; in the site, only these do.
    for (const pkg of ["auth", "viewer", "site"]) {
      walk(path.join(repo, "packages", pkg));
    }
    assert.deepEqual(uses.sort(), [
      "packages/site/src/analytics.ts",
      "packages/site/src/layouts/Layout.astro",
      "packages/site/test/analytics.test.ts",
    ]);
    // The pages without the layout: the player's and the embed's.
    for (const page of [
      "src/pages/s/[id].astro",
      "src/pages/embed/[id].astro",
    ]) {
      const text = fs.readFileSync(
        path.join(repo, "packages/site", page),
        "utf8",
      );
      assert.doesNotMatch(text, /Layout|Analytics/, page);
    }
  });
});
