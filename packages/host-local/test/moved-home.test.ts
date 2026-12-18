/**
 * VizMode's home moved by VIZMODE_HOME: the engine's own process, which
 * has no environment, draws what was fetched into the home there.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { Session, entryOf } from "@vizmode/core";
import type { Asset } from "@vizmode/scene/catalog";
import { assetFile } from "@vizmode/scene/catalog";
import { LocalCatalog } from "../src/catalog.ts";
import { FIGURE_DIR, assetVersion } from "../src/figures.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

void suite("a home moved by VIZMODE_HOME", () => {
  void test("a figure only fetched into it is drawn", async (t) => {
    const home = await tempDir("vizmode-home-");
    const before = process.env.VIZMODE_HOME;
    process.env.VIZMODE_HOME = home;
    t.after(() => {
      if (before === undefined) {
        delete process.env.VIZMODE_HOME;
      } else {
        process.env.VIZMODE_HOME = before;
      }
    });

    // A figure the site has and the seed has not, fetched before.
    const knee = JSON.parse(
      fs.readFileSync(path.join(FIGURE_DIR, "knee.json"), "utf8"),
    ) as Asset;
    const text = JSON.stringify({ ...knee, name: "knee_study" });
    const version = assetVersion(text);
    const dir = path.join(home, "catalog");
    const file = path.join(dir, "objects", assetFile("knee_study", version));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    const entries = [entryOf(JSON.parse(text) as Asset, version, text.length)];
    fs.writeFileSync(
      path.join(dir, "index.json"),
      JSON.stringify({ format: 1, entries }),
    );

    const host = localHost({
      session: "moved",
      shaper: await loadShaper(),
      tts: null,
      root: path.join(home, "sessions"),
      // No request reaches this site: its index is kept, and fresh.
      catalog: new LocalCatalog({ site: "http://127.0.0.1:9", dir }),
    });
    const s = await Session.open("moved", host);
    const r = await s.submit({
      script: [
        {
          add: { id: "k", use: "Anatomy", props: { figure: "knee_study" } },
        },
      ],
    });
    assert.deepEqual(r.ok ? [] : r.errors, []);
  });
});
