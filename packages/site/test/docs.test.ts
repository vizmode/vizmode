import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { DOCS, OLD_ANCHORS, docAt } from "../src/docs.ts";

const pages = new URL("../src/pages/", import.meta.url);

/** The page file that serves a docs path. */
function fileOf(href: string): URL {
  return new URL(
    href === "/docs" ? "docs/index.astro" : `${href.slice(1)}.astro`,
    pages,
  );
}

void suite("the docs", () => {
  void test("every page listed is a page, and every page is listed", () => {
    for (const d of DOCS) {
      assert.ok(fs.existsSync(fileOf(d.href)), d.href);
    }
    const files = fs
      .readdirSync(new URL("docs/", pages))
      .filter((f) => f.endsWith(".astro"))
      .map((f) =>
        f === "index.astro" ? "/docs" : `/docs/${f.replace(/\.astro$/, "")}`,
      );
    assert.deepEqual(files.sort(), DOCS.map((d) => d.href).sort());
  });

  void test("what a person using VizMode reads comes before the reference", () => {
    const groups = DOCS.map((d) => d.group);
    assert.equal(groups[0], "Using VizMode");
    assert.equal(
      groups.lastIndexOf("Using VizMode") < groups.indexOf("Reference"),
      true,
    );
  });

  void test("each page knows its neighbors, by the path as the build names it too", () => {
    assert.equal(docAt("/docs").previous, undefined);
    assert.equal(docAt("/docs").next?.href, "/docs/asking");
    assert.equal(docAt("/docs/asking.html").page?.href, "/docs/asking");
    assert.equal(docAt("/docs/help").next, undefined);
    assert.equal(docAt("/docs/nothing").page, undefined);
  });

  void test("every anchor of the old single page lands on a page that has it", () => {
    for (const [anchor, to] of Object.entries(OLD_ANCHORS)) {
      const [path, hash] = to.split("#") as [string, string | undefined];
      const d = DOCS.find((x) => x.href === path);
      assert.ok(d !== undefined, `${anchor} → ${to}`);
      if (hash !== undefined) {
        const source = fs.readFileSync(fileOf(path), "utf8");
        assert.match(source, new RegExp(`id="${hash}"`), `${anchor} → ${to}`);
      }
    }
  });
});
