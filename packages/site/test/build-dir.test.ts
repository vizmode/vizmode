import assert from "node:assert/strict";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { SITE_BUILD, siteBuildDirs } from "../scripts/build-dir.ts";

const site = fileURLToPath(new URL("../", import.meta.url));

void suite("where a build of the site writes (#212)", () => {
  void test("local development's build writes in the package, and keeps no live chunks", () => {
    assert.deepEqual(siteBuildDirs({}), {
      public: path.join(site, "public"),
      out: path.join(site, "dist"),
      kept: null,
    });
  });

  void test("a build in a folder of its own writes nothing in the package", () => {
    const dir = path.join(path.parse(site).root, "elsewhere", "deploy-1");
    const dirs = siteBuildDirs({
      [SITE_BUILD]: dir,
      CLOUDFLARE_ENV: "production",
    });
    assert.deepEqual(dirs, {
      public: path.join(dir, "public"),
      out: path.join(dir, "dist"),
      kept: path.join(dir, "kept-chunks"),
    });
    for (const p of [dirs.public, dirs.out, dirs.kept]) {
      assert.ok(
        path.relative(site, p).startsWith(".."),
        `${p} is outside the package`,
      );
    }
  });

  void test("a build for production into the package's own folders is refused", () => {
    assert.throws(
      () => siteBuildDirs({ CLOUDFLARE_ENV: "production" }),
      /CLOUDFLARE_ENV=production goes to a folder of its own.*VIZMODE_SITE_BUILD/,
    );
    for (const inside of [site, path.join(site, "dist")]) {
      assert.throws(
        () => siteBuildDirs({ [SITE_BUILD]: inside }),
        /in the site's package/,
        inside,
      );
    }
  });
});
