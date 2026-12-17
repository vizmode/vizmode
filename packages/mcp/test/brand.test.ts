/**
 * The brand kit (scripts/brand.ts): every file in `brand/kit/png`,
 * `favicon` and `upload` is one the generator makes, at its planned size,
 * and nothing else is there; the copies of masters are the masters; the
 * light masters are the dark ones restated for the light ground; and each
 * upload file meets the requirement of the place it goes, as
 * brand/kit/README.md cites them.
 *
 * The PNGs' bytes are not compared: resvg's last bits can differ between
 * machines (notebooks/ci.md, #168). `pnpm --filter @vizmode/mcp brand`
 * writes them, and the sizes here say it was run.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import { KEPT, KIT, master, plan, pngSize, toLight } from "../scripts/brand.ts";

const planned = plan();

function walk(dir: string): string[] {
  return fs
    .readdirSync(path.join(KIT, dir), { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? walk(path.join(dir, e.name))
        : e.name === ".DS_Store"
          ? []
          : [path.join(dir, e.name)],
    );
}

const file = (f: string): Buffer => fs.readFileSync(path.join(KIT, f));

void suite("the brand kit", () => {
  void test("holds exactly the files the generator makes, at their sizes", () => {
    const names = new Set(planned.map((p) => p.file));
    const there = ["png", "favicon", "upload"].flatMap(walk);
    const stray = there.filter((f) => !names.has(f) && !KEPT.has(f));
    assert.deepEqual(stray, [], "files nothing makes: run the generator");
    for (const p of planned) {
      assert.ok(
        fs.existsSync(path.join(KIT, p.file)),
        `${p.file} is missing: run pnpm --filter @vizmode/mcp brand`,
      );
      if (p.size !== undefined) {
        assert.deepEqual(pngSize(file(p.file)), [...p.size], p.file);
      }
    }
  });

  void test("its copies of masters are the masters", async () => {
    for (const p of planned.filter((x) => x.file.endsWith(".svg"))) {
      assert.equal(
        file(p.file).toString("utf8"),
        new TextDecoder().decode(await p.make()),
        p.file,
      );
    }
  });

  void test("a light master is its dark one on the light ground", () => {
    const strip = (s: string) =>
      s.replace(/<!--[\s\S]*?-->/g, "").replace(/\s+/g, " ");
    for (const name of [
      "symbol",
      "wordmark",
      "lockup",
      "lockup-stacked",
      "icon",
      "icon-square",
    ]) {
      assert.equal(
        strip(master(`vizmode-${name}-light.svg`)),
        strip(toLight(master(`vizmode-${name}-dark.svg`))),
        name,
      );
    }
  });

  void test("the favicon file holds the 16, 32 and 48 px tiles as PNGs", () => {
    const ico = file("favicon/favicon.ico");
    assert.equal(ico.readUInt16LE(2), 1);
    const sizes: number[] = [];
    for (let i = 0; i < ico.readUInt16LE(4); i++) {
      const at = 6 + 16 * i;
      const off = ico.readUInt32LE(at + 12);
      const png = ico.subarray(off, off + ico.readUInt32LE(at + 8));
      assert.deepEqual(pngSize(png), [ico[at]!, ico[at]!]);
      sizes.push(ico[at]!);
    }
    assert.deepEqual(sizes, [16, 32, 48]);
  });

  // Each place's requirement, as brand/kit/README.md cites it.
  const MIB = 1024 * 1024;
  const uploads: [string, (w: number, h: number, bytes: number) => boolean][] =
    [
      // Google: square 120 × 120, at most 1 MB.
      [
        "upload/vizmode-oauth-google-120.png",
        (w, h, b) => w === 120 && h === 120 && b <= MIB,
      ],
      // GitHub OAuth app: square, at least 200 px, under 1 MB.
      [
        "upload/vizmode-oauth-github-512.png",
        (w, h, b) => w === h && w >= 200 && b < MIB,
      ],
      // GitHub profile picture: under 3000 px and 1 MB, about 500 px.
      [
        "upload/vizmode-github-org-avatar-500.png",
        (w, h, b) => w === h && w === 500 && b < MIB,
      ],
      // Open Graph: 1200 × 630.
      [
        "png/social/vizmode-social-card-1200x630.png",
        (w, h) => w === 1200 && h === 630,
      ],
      // Apple's touch icon: 180 × 180.
      ["favicon/apple-touch-icon.png", (w, h) => w === 180 && h === 180],
    ];
  for (const [name, meets] of uploads) {
    void test(`${name} meets its place's requirement`, () => {
      const bytes = file(name);
      const [w, h] = pngSize(bytes);
      assert.ok(
        meets(w, h, bytes.length),
        `${name}: ${w} × ${h}, ${bytes.length} bytes`,
      );
    });
  }

  void test("GitHub's OAuth logo has no ground: the badge is its ground", () => {
    const logo = planned.find(
      (p) => p.file === "upload/vizmode-oauth-github-512.png",
    );
    const drawn = new Resvg(logo!.svg!(), {
      fitTo: { mode: "width", value: 512 },
    }).render();
    const alpha = (x: number, y: number) =>
      drawn.pixels[(y * drawn.width + x) * 4 + 3];
    // Transparent corners and edges above and below the symbol, and the
    // symbol running edge to edge across its middle.
    assert.equal(alpha(0, 0), 0);
    assert.equal(alpha(511, 511), 0);
    assert.equal(alpha(256, 10), 0);
    assert.ok(alpha(2, 256 + 60)! > 0, "the word reaches the left edge");
    assert.ok(alpha(509, 256)! > 0, "the picture reaches the right edge");
  });
});
