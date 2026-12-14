import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { DOCS, OLD_ANCHORS, docAt } from "../src/docs.ts";

const pages = new URL("../src/pages/", import.meta.url);
const shots = new URL("../shots/", import.meta.url);

/** The docs' column on a desktop, in CSS pixels: no shot is wider. */
const COLUMN = 748;

/** Every file under a folder, its path relative to it. */
function filesUnder(dir: URL): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((f) => fs.statSync(new URL(f, dir)).isFile());
}

/** A PNG's size, from its header. */
function sizeOf(png: Buffer): { width: number; height: number } {
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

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

  void test("every shot a page shows is drawn in both themes, and every shot drawn is shown", () => {
    const shown = new Set<string>();
    for (const file of filesUnder(pages).filter((f) => f.endsWith(".astro"))) {
      const source = fs.readFileSync(new URL(file, pages), "utf8");
      for (const m of source.matchAll(/<Shot\b[^>]*?\bname="([\w-]+)"/g)) {
        shown.add(m[1]!);
      }
    }
    const drawn = new Set(
      fs
        .readdirSync(shots)
        .filter((f) => f.endsWith(".png"))
        .map((f) => f.replace(/(-light)?\.png$/, "")),
    );
    assert.deepEqual([...shown].sort(), [...drawn].sort());
    for (const name of drawn) {
      const dark = sizeOf(fs.readFileSync(new URL(`${name}.png`, shots)));
      const light = sizeOf(
        fs.readFileSync(new URL(`${name}-light.png`, shots)),
      );
      assert.deepEqual(light, dark, `${name}: the two themes' sizes`);
      // Drawn at twice the CSS pixel, and shown at its size: never wider
      // than the column, so never scaled down on a desktop.
      assert.equal(dark.width % 2, 0, `${name}: drawn at 2x`);
      assert.ok(dark.width / 2 <= COLUMN, `${name}: ${dark.width / 2} px wide`);
    }
  });
});
