import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { siteBuildDirs } from "../../site/scripts/build-dir.ts";
import { tempDir } from "../../host-local/test/temp.ts";
import {
  CHECKOUT_BUILDS,
  changedBuilds,
  digestBuilds,
  keepFile,
  keepFolder,
} from "../scripts/checkout-builds.ts";

const root = fileURLToPath(new URL("../../../", import.meta.url));

void suite(
  "the checkout's builds, which a deploy leaves as it found them (#212)",
  () => {
    void test("are the folders the site's local build writes, and the viewer's and vizmode-mcp's", () => {
      const dev = siteBuildDirs({});
      for (const dir of [dev.public, dev.out, dev.output]) {
        assert.ok(
          CHECKOUT_BUILDS.includes(path.relative(root, dir)),
          `${path.relative(root, dir)} is digested`,
        );
      }
      assert.ok(CHECKOUT_BUILDS.includes("packages/viewer/dist"));
      assert.ok(CHECKOUT_BUILDS.includes("packages/mcp/dist"));
    });

    void test("a file made, changed or removed under them is named", async () => {
      const dir = await tempDir("vizmode-builds-");
      const file = (rel: string, text: string) => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), text);
      };
      file("site/dist/server/entry.mjs", `export const A = "local";`);
      file("site/dist/client/index.html", "home");
      file("site/public/old.txt", "old");
      file("elsewhere/x.txt", "not a build");
      const paths = ["site/dist", "site/public", "site/absent"];
      const before = digestBuilds(dir, paths);
      assert.deepEqual(
        [...before.keys()],
        [
          "site/dist/client/index.html",
          "site/dist/server/entry.mjs",
          "site/public/old.txt",
        ],
      );
      assert.deepEqual(changedBuilds(before, digestBuilds(dir, paths)), []);

      file("site/dist/server/entry.mjs", `export const A = "production";`);
      file("site/public/new.txt", "new");
      fs.rmSync(path.join(dir, "site/public/old.txt"));
      file("elsewhere/x.txt", "changed, but not a build");
      assert.deepEqual(changedBuilds(before, digestBuilds(dir, paths)), [
        "site/dist/server/entry.mjs",
        "site/public/new.txt",
        "site/public/old.txt",
      ]);
    });

    void test("a file kept is put back as it was, or removed where there was none", async () => {
      const dir = await tempDir("vizmode-builds-");
      const pointer = path.join(dir, ".wrangler/deploy/config.json");
      fs.mkdirSync(path.dirname(pointer), { recursive: true });
      fs.writeFileSync(
        pointer,
        `{"configPath":"../../dist/server/wrangler.json"}`,
      );
      const restore = keepFile(pointer);
      fs.writeFileSync(pointer, `{"configPath":"/tmp/deploy/wrangler.json"}`);
      restore();
      assert.equal(
        fs.readFileSync(pointer, "utf8"),
        `{"configPath":"../../dist/server/wrangler.json"}`,
      );

      const none = path.join(dir, "absent/config.json");
      const remove = keepFile(none);
      fs.mkdirSync(path.dirname(none), { recursive: true });
      fs.writeFileSync(none, "made by a build");
      remove();
      assert.equal(fs.existsSync(none), false);
    });

    void test("a folder kept is out of a build's way, and put back as it was, once", async () => {
      const dir = await tempDir("vizmode-builds-");
      const output = path.join(dir, "site/.cloudflare/output");
      const aside = path.join(dir, "deploy/checkout-output");
      const config = path.join(output, "v1/config.json");
      fs.mkdirSync(path.dirname(config), { recursive: true });
      fs.writeFileSync(config, `{"buildContext":{"mode":"development"}}`);
      const restore = keepFolder(output, aside);
      assert.equal(fs.existsSync(output), false, "out of the build's way");
      fs.mkdirSync(path.dirname(config), { recursive: true });
      fs.writeFileSync(config, `{"buildContext":{"mode":"production"}}`);
      fs.writeFileSync(path.join(output, "v1/extra.json"), "{}");
      restore();
      assert.equal(
        fs.readFileSync(config, "utf8"),
        `{"buildContext":{"mode":"development"}}`,
      );
      assert.equal(fs.existsSync(path.join(output, "v1/extra.json")), false);
      assert.equal(fs.existsSync(aside), false);
      restore();
      assert.equal(fs.existsSync(config), true, "put back only once");

      // A run that ended before it put the folder back: the next puts
      // it back first, and keeps it.
      keepFolder(output, aside);
      fs.mkdirSync(path.dirname(config), { recursive: true });
      fs.writeFileSync(config, `{"buildContext":{"mode":"production"}}`);
      keepFolder(output, aside)();
      assert.equal(
        fs.readFileSync(config, "utf8"),
        `{"buildContext":{"mode":"development"}}`,
      );

      const none = path.join(dir, "absent/output");
      const remove = keepFolder(none, path.join(dir, "deploy/none"));
      fs.mkdirSync(none, { recursive: true });
      remove();
      assert.equal(fs.existsSync(none), false);
    });
  },
);
