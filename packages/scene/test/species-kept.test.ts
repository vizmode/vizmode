import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { PLAN_SHOWS } from "../src/species.ts";
import type { Species } from "./species-drawn.ts";
import {
  KEPT,
  drawn,
  errors,
  keptText,
  read,
  text,
  versionOf,
} from "./species-drawn.ts";

void suite("species, the versions kept", () => {
  void test("a replaced version is kept, and draws with all the parts it listed", async () => {
    assert.ok(KEPT.length > 0);
    setAssetLoader(read);
    for (const k of KEPT) {
      const t = keptText(k.name, k.version);
      assert.equal(versionOf(t), k.version, k.name);
      assert.notEqual(versionOf(text(k.name)), k.version, k.name);
      const s = JSON.parse(t) as Species;
      const pins: AssetTable = {
        [k.name]: { version: k.version, sources: s.sources.map((x) => x.id) },
      };
      const keys = new Set<string>();
      for (const shown of [{}, ...(PLAN_SHOWS[s.body.plan] ?? [])]) {
        const f = await drawn(s.body.plan, { asset: k.name, ...shown }, pins);
        if (Object.keys(shown).length === 0) {
          assert.deepEqual(errors(f), [], k.name);
        }
        for (const key of f.marks.flatMap((m) => m.key.split("/"))) {
          keys.add(key);
        }
      }
      // What a story pointed at in it is there still, in it and in the
      // version that follows it.
      const now = new Set(
        (JSON.parse(text(k.name)) as Species).parts.map((p) => p.key),
      );
      for (const p of s.parts) {
        assert.ok(keys.has(p.key), `${k.name}@${k.version} draws ${p.key}`);
        assert.ok(now.has(p.key), `${k.name} still has ${p.key}`);
      }
    }
  });
});
