/**
 * What the server says of itself: its icons are the brand's MCP tiles,
 * from the hosted server's own origin as the specification asks, each
 * the size and type it claims, for a dark theme and a light.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { SERVER_ICONS, SERVER_INFO } from "../src/tools.ts";

const UPLOAD = new URL("../../../brand/kit/upload/", import.meta.url);

/** A PNG's width and height, from its IHDR chunk. */
function pngSize(bytes: Buffer): string {
  assert.equal(bytes.toString("latin1", 1, 4), "PNG");
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
}

void suite("serverInfo", () => {
  void test("names VizMode for people and for programs", () => {
    assert.equal(SERVER_INFO.name, "vizmode");
    assert.equal(SERVER_INFO.title, "VizMode");
    assert.equal(SERVER_INFO.websiteUrl, "https://vizmode.ai");
    assert.ok(SERVER_INFO.description.length > 0);
    assert.equal(SERVER_INFO.icons, SERVER_ICONS);
  });

  void test("each icon is a brand file at the server's origin, as it says", () => {
    for (const icon of SERVER_ICONS) {
      const url = new URL(icon.src);
      assert.equal(url.origin, "https://mcp.vizmode.ai", icon.src);
      const name = url.pathname.replace(/^\/icons\//, "");
      const bytes = fs.readFileSync(new URL(name, UPLOAD));
      if (icon.mimeType === "image/png") {
        assert.deepEqual(icon.sizes, [pngSize(bytes)], icon.src);
      } else {
        assert.equal(icon.mimeType, "image/svg+xml");
        assert.deepEqual(icon.sizes, ["any"]);
        assert.match(bytes.toString("utf8"), /^<svg /);
      }
      assert.ok(
        name.includes(`-${icon.theme}`),
        `${icon.src} is ${icon.theme}`,
      );
    }
  });

  void test("both themes, and a PNG first, which every client reads", () => {
    assert.deepEqual([...new Set(SERVER_ICONS.map((i) => i.theme))].sort(), [
      "dark",
      "light",
    ]);
    assert.equal(SERVER_ICONS[0]?.mimeType, "image/png");
    assert.equal(SERVER_ICONS[0]?.theme, "dark");
  });
});
