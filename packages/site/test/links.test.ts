/**
 * The links a story's frame may ask the page around it to open: a
 * wrong answer here would let code in a story send a signed-in person
 * to a page of this site's of its choosing.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { storyLink } from "../src/links.ts";

const SITE = "https://vizmode.ai";
const own = (p: string) => /^\/api\/sessions\/abc\/export\.(html|mp4)$/.test(p);

void suite("story links", () => {
  void test("pages elsewhere open", () => {
    assert.equal(
      storyLink("https://en.wikipedia.org/wiki/Hemoglobin", SITE)?.href,
      "https://en.wikipedia.org/wiki/Hemoglobin",
    );
    assert.ok(storyLink("http://example.com/", SITE));
  });

  void test("the story's own downloads open, and nothing else of the site's", () => {
    assert.ok(storyLink(`${SITE}/api/sessions/abc/export.html`, SITE, own));
    for (const href of [
      `${SITE}/authorize?client_id=x`,
      `${SITE}/signout`,
      `${SITE}/api/sessions/other/export.html`,
      `${SITE}/mine`,
      `${SITE}/`,
    ]) {
      assert.equal(storyLink(href, SITE, own), null, href);
    }
  });

  void test("anything that is not an http address is refused", () => {
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,<script>1</script>",
      "blob:https://vizmode.ai/x",
      "file:///etc/passwd",
      "/authorize",
      "not a url",
      "https://user:pw@example.com/",
      `https://example.com/${"x".repeat(2000)}`,
      42,
      null,
      { href: "https://example.com" },
    ]) {
      assert.equal(storyLink(href, SITE), null, JSON.stringify(href));
    }
  });
});
