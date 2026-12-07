/**
 * The gallery standards page shows core's standards whole and verbatim:
 * the words the review agent's prompt gives Claude (packages/mcp's
 * reviewer.test.ts holds the prompt to the same module), so the page
 * and the review can't say different things.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { STANDARDS } from "@vizmode/core/standards";
import { RESERVED } from "../src/contract/handles.ts";
import {
  NEVER_DECLINED,
  anchorOf,
  rowsOf,
  updatedOf,
} from "../src/standards-page.ts";

void suite("the gallery standards page", () => {
  void test("shows every standard's three lines, in core's own words", () => {
    for (const s of STANDARDS) {
      const rows = rowsOf(s);
      assert.deepEqual(
        rows.map((r) => r.label),
        ["Welcome", "Held for a person", "Declined"],
      );
      assert.equal(rows[0]!.text, s.welcome);
      assert.equal(rows[1]!.text, s.held);
      assert.equal(rows[2]!.text, s.declined ?? NEVER_DECLINED);
    }
  });

  void test("renders from that module, not words of its own", () => {
    const page = fs.readFileSync(
      new URL("../src/pages/standards.astro", import.meta.url),
      "utf8",
    );
    assert.match(page, /STANDARDS\.map/);
    assert.match(page, /rowsOf\(s\)/);
    assert.match(page, /GALLERY_AUDIENCE/);
    assert.match(page, /STANDARDS_NOTES/);
    assert.match(page, /STANDARDS_PRINCIPLE/);
    for (const s of STANDARDS) {
      assert.ok(!page.includes(s.held), `${s.id}'s words are not copied in`);
    }
  });

  void test("gives each standard its own anchor, and a date", () => {
    const anchors = STANDARDS.map(anchorOf);
    assert.equal(new Set(anchors).size, anchors.length);
    assert.equal(anchorOf(STANDARDS[0]!), "sexual-content");
    assert.equal(updatedOf("2026-12-07"), "December 7, 2026");
    // A second change on one day is a suffix the page doesn't show.
    assert.equal(updatedOf("2026-12-07.2"), "December 7, 2026");
  });

  void test("its address can't be anyone's handle", () => {
    assert.ok(RESERVED.has("standards"));
  });
});
