import assert from "node:assert/strict";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BUILD_OUTPUT,
  SITE_BUILD,
  buildOutput,
  modeProblem,
  siteBuildDirs,
} from "../scripts/build-dir.ts";

const site = fileURLToPath(new URL("../", import.meta.url));

void suite("where a build of the site writes (#212)", () => {
  void test("local development's build writes in the package, and keeps no live chunks", () => {
    assert.deepEqual(siteBuildDirs({}), {
      public: path.join(site, "public"),
      out: path.join(site, "dist"),
      output: path.join(site, ".cloudflare", "output"),
      kept: null,
    });
  });

  void test("a build in a folder of its own writes nothing in the package, and its Build Output goes there", () => {
    const dir = path.join(path.parse(site).root, "elsewhere", "deploy-1");
    const dirs = siteBuildDirs({ [SITE_BUILD]: dir });
    assert.deepEqual(dirs, {
      public: path.join(dir, "public"),
      out: path.join(dir, "dist"),
      output: path.join(dir, ".cloudflare", "output"),
      kept: path.join(dir, "kept-chunks"),
    });
    for (const p of [dirs.public, dirs.out, dirs.output, dirs.kept]) {
      assert.ok(
        path.relative(site, p).startsWith(".."),
        `${p} is outside the package`,
      );
    }
  });

  void test("a build for production into the package's own folders is refused", () => {
    assert.match(
      modeProblem("production", siteBuildDirs({})) ?? "",
      /production goes to a folder of its own.*VIZMODE_SITE_BUILD/,
    );
    for (const inside of [site, path.join(site, "dist")]) {
      assert.throws(
        () => siteBuildDirs({ [SITE_BUILD]: inside }),
        /in the site's package/,
        inside,
      );
    }
  });

  void test("local development's build goes in the package, and production's in a folder of its own", () => {
    assert.equal(modeProblem("development", siteBuildDirs({})), null);
    const dir = path.join(path.parse(site).root, "elsewhere", "deploy-1");
    assert.equal(
      modeProblem("production", siteBuildDirs({ [SITE_BUILD]: dir })),
      null,
    );
  });

  void test("the Build Output is the Cloudflare plugin's, under the package, one Worker's", () => {
    assert.equal(BUILD_OUTPUT, path.join(site, ".cloudflare", "output"));
    const worker = path.join(BUILD_OUTPUT, "v1", "workers", "default");
    assert.deepEqual(buildOutput(BUILD_OUTPUT), {
      config: path.join(BUILD_OUTPUT, "v1", "config.json"),
      worker: path.join(worker, "worker.config.json"),
      bundle: path.join(worker, "bundle"),
      assets: path.join(worker, "assets"),
    });
  });
});
