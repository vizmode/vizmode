import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { shareLabel, shareLink, siteOf } from "../src/share.ts";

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

  void test("the button names the site it opens", () => {
    assert.equal(shareLabel("https://vizmode.ai"), "Share on vizmode.ai");
  });
});
