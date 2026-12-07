/**
 * Which paths the site passes to vizmode-mcp's viewer API, and where a
 * returning sign-in may go: a path read wrongly here would send a
 * person's requests, or a person, somewhere they should not go.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { isViewerApi, localPath, pagePath } from "../src/routes.ts";

void suite("routes", () => {
  void test("the viewer's API, and nothing else of the site's", () => {
    for (const p of [
      "/api/explainers",
      "/api/sessions/abc",
      "/api/sessions/abc/live",
      "/api/sessions/abc/assets/audio/0123abcd",
      "/api/sessions/abc/export.html",
      "/api/sessions/abc/poster.png",
    ]) {
      assert.ok(isViewerApi(p), p);
    }
    for (const p of [
      "/",
      "/s/abc",
      "/shared/abc",
      "/mine/abc",
      "/api/sessions/abc/other",
      "/api/sessions/a.b",
      "/api/gallery",
      "/viewer/0123456789abcdef/frame",
      "/gallery.json",
    ]) {
      assert.ok(!isViewerApi(p), p);
    }
  });

  void test("a returning sign-in goes only to a path on this site", () => {
    assert.equal(localPath("/s/abc?x=1", "/mine"), "/s/abc?x=1");
    assert.equal(localPath("/", "/mine"), "/");
    for (const to of [
      null,
      "",
      "//evil.example/",
      "/\\evil.example",
      "https://evil.example/",
      "s/abc",
      "/\tevil",
      "/a b",
    ]) {
      assert.equal(localPath(to, "/mine"), "/mine", String(to));
    }
  });
  void test("a prerendered page's address is the one people see", () => {
    assert.equal(pagePath("/index.html"), "/");
    assert.equal(pagePath("/"), "/");
    assert.equal(pagePath("/privacy.html"), "/privacy");
    assert.equal(pagePath("/mcp"), "/mcp");
    assert.equal(pagePath("/gallery/abc"), "/gallery/abc");
    assert.equal(pagePath("/stories/index.html"), "/stories/");
  });
});
