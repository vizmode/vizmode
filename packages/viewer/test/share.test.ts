import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  embedOf,
  sharingOf,
  shareLink,
  siteLinkOf,
  siteName,
  siteOf,
} from "../src/share.ts";
import { shareAtOf } from "../src/relay.ts";

void suite("share", () => {
  void test("the site is an origin: https, or http on this machine", () => {
    assert.equal(siteOf("https://vizmode.ai"), "https://vizmode.ai");
    assert.equal(siteOf("https://vizmode.ai/"), "https://vizmode.ai");
    assert.equal(siteOf("http://localhost:8787"), "http://localhost:8787");
    assert.equal(siteOf("http://127.0.0.1:4321"), "http://127.0.0.1:4321");
    for (const named of [
      undefined,
      null,
      "",
      "vizmode.ai",
      "http://vizmode.ai",
      "javascript:alert(1)",
      "data:text/html,hi",
      "https://user:pw@vizmode.ai",
      "https://vizmode.ai/mine",
      "https://vizmode.ai/?x=1",
      "https://vizmode.ai/#x",
      `https://${"a".repeat(200)}.ai`,
    ]) {
      assert.equal(siteOf(named), null, String(named));
    }
  });

  void test("a session's link is its own page on the site, the sheet asked open", () => {
    assert.equal(
      shareLink("https://vizmode.ai", "s-2026-abc_1"),
      "https://vizmode.ai/mine/s-2026-abc_1?share",
    );
    assert.equal(
      shareLink("http://localhost:8787", "x"),
      "http://localhost:8787/mine/x?share",
    );
  });

  void test("a session that is not a server's name makes no link", () => {
    for (const session of [
      "",
      "../signout",
      "a/b",
      "a?b",
      "a#b",
      "//evil.example",
      "%2e%2e",
      "a b",
      "x".repeat(65),
    ]) {
      assert.equal(shareLink("https://vizmode.ai", session), null, session);
    }
  });

  void test("the popover names the site by its host", () => {
    assert.equal(siteName("https://vizmode.ai"), "vizmode.ai");
    assert.equal(siteName("http://localhost:4321"), "localhost:4321");
  });

  const PAGE = "Ab3dE_f-0123456789abcd";

  void test("the service's answer is taken only as a story's page on the site", () => {
    assert.deepEqual(
      sharingOf(
        {
          url: `https://vizmode.ai/story/${PAGE}`,
          shared: true,
          published: false,
        },
        "https://vizmode.ai",
      ),
      {
        url: `https://vizmode.ai/story/${PAGE}`,
        shared: true,
        published: false,
        account: "personal",
      },
    );
    assert.equal(
      sharingOf(
        {
          url: `https://vizmode.ai/story/${PAGE}`,
          shared: false,
          published: false,
          account: "work",
        },
        "https://vizmode.ai",
      )?.account,
      "work",
    );
    for (const answer of [
      {
        url: `https://vizmode.ai/story/${PAGE}`,
        shared: true,
        published: false,
        account: "admin",
      },
      null,
      undefined,
      "https://vizmode.ai/story/x",
      {
        url: `https://vizmode.ai/story/${PAGE}`,
        shared: "yes",
        published: false,
      },
      { url: `https://vizmode.ai/story/${PAGE}`, shared: true },
      {
        url: `https://evil.example/story/${PAGE}`,
        shared: true,
        published: false,
      },
      {
        url: `http://vizmode.ai/story/${PAGE}`,
        shared: true,
        published: false,
      },
      {
        url: `https://vizmode.ai/mine/${PAGE}`,
        shared: true,
        published: false,
      },
      { url: `https://vizmode.ai/story/a/b`, shared: true, published: false },
      { url: `https://vizmode.ai/story/`, shared: true, published: false },
      {
        url: `https://vizmode.ai/story/${PAGE}?x=1`,
        shared: true,
        published: false,
      },
      {
        url: `https://vizmode.ai/story/${PAGE}#x`,
        shared: true,
        published: false,
      },
      { url: "javascript:alert(1)", shared: true, published: false },
      { url: "not a url", shared: true, published: false },
    ]) {
      assert.equal(
        sharingOf(answer, "https://vizmode.ai"),
        null,
        JSON.stringify(answer),
      );
    }
  });

  void test("Open on vizmode.ai opens the story's own page, or a work account's sign-in link, and nothing else", () => {
    const site = "https://vizmode.ai";
    const code = `${"a".repeat(32)}.${"B".repeat(43)}`;
    const session = "s_story-1";
    assert.equal(
      siteLinkOf({ url: `${site}/mine/${session}?share` }, site, site, session),
      `${site}/mine/${session}?share`,
    );
    // Asked to narrate, the page opening on its Narrate choice, and only
    // that: the Share sheet's address is not what was asked for.
    assert.equal(
      siteLinkOf(
        { url: `${site}/mine/${session}?narrate` },
        site,
        site,
        session,
        "narrate",
      ),
      `${site}/mine/${session}?narrate`,
    );
    assert.equal(
      siteLinkOf(
        { url: `${site}/mine/${session}?share` },
        site,
        site,
        session,
        "narrate",
      ),
      null,
    );
    assert.equal(
      siteLinkOf(
        { url: `${site}/signin/claude?code=${code}` },
        site,
        site,
        session,
      ),
      `${site}/signin/claude?code=${code}`,
    );
    // Where sign-in is elsewhere, as in local development, only there.
    const signin = "http://localhost:8788";
    assert.equal(
      siteLinkOf(
        { url: `${signin}/signin/claude?code=${code}` },
        "http://localhost:4321",
        signin,
        session,
      ),
      `${signin}/signin/claude?code=${code}`,
    );
    for (const url of [
      `${site}/mine/another?share`,
      `${site}/mine/${session}`,
      `https://evil.example/signin/claude?code=${code}`,
      `${site}/signin/google?code=${code}`,
      `${site}/signin/claude?code=${code}&return_to=https://evil.example`,
      `${site}/signin/claude?code=not-a-code`,
      `${site}/signin/claude?code=${code}#x`,
      `${site}/signin/claude`,
      "javascript:alert(1)",
      "not a url",
    ]) {
      assert.equal(siteLinkOf({ url }, site, site, session), null, url);
    }
    for (const bad of [null, {}, { url: 3 }]) {
      assert.equal(siteLinkOf(bad, site, site, session), null);
    }
  });

  void test("embed code is taken only as one iframe of the site's embed page", () => {
    const code = `<iframe src="https://vizmode.ai/embed/${PAGE}" title="Three dots" width="960" height="600" style="width: 100%;" allow="autoplay; fullscreen" allowfullscreen loading="lazy"></iframe>`;
    assert.equal(embedOf({ code }, "https://vizmode.ai"), code);
    for (const bad of [
      null,
      {},
      { code: 3 },
      { code: code.replace("vizmode.ai", "evil.example") },
      { code: code.replace("/embed/", "/story/") },
      { code: `${code}<script>alert(1)</script>` },
      { code: `<script src="https://vizmode.ai/embed/x"></script>` },
      { code: `${code} `.repeat(30) },
    ]) {
      assert.equal(
        embedOf(bad, "https://vizmode.ai"),
        null,
        JSON.stringify(bad),
      );
    }
  });
});

void suite("the page's share sheet, asked from the player", () => {
  void test("the player's Share is taken where the frame says it is, and only so", () => {
    assert.deepEqual(
      shareAtOf({ right: 48, bottom: 6, width: 32, height: 32 }),
      { right: 48, bottom: 6, width: 32, height: 32 },
    );
    assert.deepEqual(
      shareAtOf({ right: 0, bottom: 0, width: 0, height: 0, extra: "x" }),
      { right: 0, bottom: 0, width: 0, height: 0 },
    );
    for (const bad of [
      undefined,
      null,
      "share",
      { right: 1, bottom: 1, width: 1 },
      { right: -1, bottom: 1, width: 1, height: 1 },
      { right: 1, bottom: Number.NaN, width: 1, height: 1 },
      { right: 1, bottom: 1, width: Infinity, height: 1 },
      { right: 1, bottom: 1, width: 1, height: 20_000 },
      { right: "1", bottom: 1, width: 1, height: 1 },
    ]) {
      assert.equal(shareAtOf(bad), null, JSON.stringify(bad));
    }
  });

  void test("when its press began is taken where it is a time, and left out where it isn't", () => {
    const at = { right: 48, bottom: 6, width: 32, height: 32 };
    assert.deepEqual(shareAtOf({ ...at, pressedAt: 1_800_000_000_000.5 }), {
      ...at,
      pressedAt: 1_800_000_000_000.5,
    });
    for (const pressedAt of [0, -1, Number.NaN, Infinity, "1", null]) {
      assert.deepEqual(
        shareAtOf({ ...at, pressedAt }),
        at,
        JSON.stringify(pressedAt),
      );
    }
  });
});
