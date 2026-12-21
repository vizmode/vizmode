/**
 * The catalog of assets, hosted, end to end in workerd: the anatomy
 * figures published by the publish script's code into the bindings'
 * R2 and D1, served to the site, found by search over MCP, pinned by a
 * story as it first draws one, drawn by the engine from R2, and handed
 * to the view through scene_view_chunk.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { after, before, suite, test } from "node:test";
import { LEGACY_PINS } from "@vizmode/scene/catalog";
import { LocalCatalog, seedEntries } from "../../host-local/src/catalog.ts";
import { tempDir } from "../../host-local/test/temp.ts";
import { assetFiles } from "../scripts/catalog.ts";
import type { PublishBindings } from "../src/catalog/catalog-publish.ts";
import {
  bindingsTarget,
  publishCatalog,
  versionOf,
} from "../src/catalog/catalog-publish.ts";
import { stateOf } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

const KNEE = {
  story: { title: "A knee", description: "The knee's bones." },
  script: [
    { say: "Your knee, from the front." },
    { add: { id: "knee", use: "Anatomy", props: { figure: "knee", size: 4 } } },
  ],
};

void suite(
  "the catalog, hosted",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    let target: ReturnType<typeof bindingsTarget>;

    before(async () => {
      s = await stack({ mcpVars: { VIZMODE_TTS: "" } });
      const env = await s.server
        .getWorker<PublishBindings>("vizmode-mcp")
        .getEnv();
      target = bindingsTarget(env);
      await publishCatalog(target, assetFiles(), "2026-12-14T00:00:00Z");
    });

    after(async () => {
      await s?.server.close();
    });

    /** A SiteRpc call, as the site makes it. */
    const site = (method: string, ...args: unknown[]) =>
      s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });

    void test("serves each version for good, and the index, to anyone", async () => {
      const knee = LEGACY_PINS.knee!.version;
      const r = await site("catalog", `knee/${knee}.json`);
      assert.equal(r.status, 200);
      assert.equal(
        r.headers.get("cache-control"),
        "public, max-age=31536000, immutable",
      );
      assert.equal(r.headers.get("access-control-allow-origin"), "*");
      assert.equal(await versionOf(await r.text()), knee);
      const index = (await (await site("catalog", "index.json")).json()) as {
        format: number;
        entries: { name: string; version: string }[];
      };
      assert.equal(index.format, 1);
      // The index names each offered asset's current version; kept and
      // retired ones are served but never listed.
      assert.equal(
        index.entries.length,
        assetFiles().filter(
          (f) =>
            f.current &&
            (JSON.parse(f.text) as { standing: string }).standing !== "retired",
        ).length,
      );
      assert.equal(index.entries.find((e) => e.name === "knee")?.version, knee);
      // A version kept for the stories that pin it is served as well,
      // though the index names only the current one.
      const kept = assetFiles().find((f) => !f.current)!;
      const [, name, version] = /kept\/([^/]+)\/([0-9a-f]+)\.json$/.exec(
        kept.from,
      )!;
      const old = await site("catalog", `${name}/${version}.json`);
      assert.equal(old.status, 200);
      assert.equal(await versionOf(await old.text()), version);
      assert.notEqual(
        index.entries.find((e) => e.name === name)?.version,
        version,
      );
      // A version there is none of, or a file that names none.
      assert.equal(
        await (await site("catalog", "knee/0123456789abcdef.json")).json(),
        null,
      );
      assert.equal(await (await site("catalog", "../secrets")).json(), null);
    });

    void test("publishing again adds nothing, and a version that drops a part is refused", async () => {
      const again = await publishCatalog(
        target,
        assetFiles(),
        "2026-12-15T00:00:00Z",
      );
      assert.equal(again.uploaded, 0);
      assert.deepEqual(again.current, []);
      const knee = assetFiles().find((f) => f.from.endsWith("/knee.json"))!;
      const asset = JSON.parse(knee.text) as {
        parts: { key: string }[];
      };
      const fewer = JSON.stringify({
        ...asset,
        parts: asset.parts.filter((p) => p.key !== "fibula"),
      });
      await assert.rejects(
        publishCatalog(
          target,
          [{ text: `${fewer}\n`, current: true, from: "knee.json" }],
          "2026-12-15T00:00:00Z",
        ),
        /the new version of "knee" has no "fibula"/,
      );
      // So is one that drops a part kept for old stories and not offered.
      const mouse = assetFiles().find((f) =>
        f.from.endsWith("species/house_mouse.json"),
      )!;
      const kept = JSON.parse(mouse.text) as {
        parts: { key: string; offered?: false }[];
      };
      const without = JSON.stringify({
        ...kept,
        parts: kept.parts.filter((p) => p.offered !== false),
      });
      await assert.rejects(
        publishCatalog(
          target,
          [{ text: `${without}\n`, current: true, from: "house_mouse.json" }],
          "2026-12-15T00:00:00Z",
        ),
        /the new version of "house_mouse" has no "legsFar"/,
      );
    });

    void test("searches as the local host does: the same entries, filed by the same tables, in the same order", async () => {
      // Hosting wraps the core's catalog and never forks it: the publish
      // writes core's entryOf of each file, filed by the tables it reads
      // (taxa, fma-classes, fma-filed and the rest), and the isolate
      // searches it with core's searchCatalog, as the local host does
      // over the seed in Node.
      const local = new LocalCatalog({
        dir: await tempDir("vizmode-catalog-"),
      });
      // The drawing of gas exchange is filed with the lungs, under the
      // system and region of its parts, alike in both.
      const [hosted] = await target.all(
        "SELECT entry FROM CatalogAsset WHERE name = ?",
        ["gas_exchange"],
      );
      const mine = seedEntries().find((e) => e.name === "gas_exchange");
      assert.equal(String(hosted?.entry), JSON.stringify(mine));
      assert.deepEqual(mine?.systems, ["respiratory"]);
      assert.deepEqual(mine?.regions, ["thorax"]);
      const ada = await person(s, "ada.parity@example.com", false, "claude-ai");
      try {
        for (const query of [
          "the respiratory membrane",
          "the names of the bones",
          "monocot and dicot leaves",
          "how a bat finds a moth in the dark",
        ]) {
          const found = await call(ada.client, "scene_library", {
            assets: query,
          });
          assert.equal(found.isError, false, found.text);
          const names = [...found.text.matchAll(/^\d+\. "(\w+)"/gm)].map(
            (m) => m[1],
          );
          const want = (await local.search(query)).map((e) => e.name);
          assert.ok(want.length > 0, query);
          assert.deepEqual(names, want, query);
        }
      } finally {
        await ada.client.close();
      }
    });

    void test("finds figures by what they show, a story pins the one it draws, and the view gets it", async () => {
      const ada = await person(
        s,
        "ada.catalog@example.com",
        false,
        "claude-ai",
      );
      try {
        const found = await call(ada.client, "scene_library", {
          assets: "left femur side view",
        });
        assert.equal(found.isError, false, found.text);
        // Side views, whatever figures there are: today the hip's and
        // the knee's, and with the skeleton the thigh's first.
        const first = /^1\. "(\w+)"/m.exec(found.text)?.[1];
        const second = /^2\. "(\w+)"/m.exec(found.text)?.[1];
        assert.match(first ?? "", /_side$/);
        assert.match(second ?? "", /_side$/);
        const chambers = await call(ada.client, "scene_library", {
          assets: "heart chambers",
        });
        assert.match(chambers.text, /^1\. "heart_chambers"/m);

        const r = await call(ada.client, "scene_beat", KNEE);
        assert.equal(r.isError, false, r.text);
        const id = sessionOf(r.text);
        await viewPage(ada.browser, `/s/${id}`);
        const state = await stateOf(ada.browser, id);
        const beats = (
          state as unknown as {
            beats: { assets?: Record<string, { version: string }> }[];
          }
        ).beats;
        // The current version, which the catalog served.
        assert.deepEqual(
          beats[0]?.assets?.knee?.version,
          LEGACY_PINS.knee!.version,
        );
        const frame = await call(ada.client, "scene_frame", {});
        assert.equal(frame.isError, false, frame.text);
        assert.doesNotMatch(frame.text, /could not be (found|loaded)/);

        const piece = await call(ada.client, "scene_view_chunk", {
          file: `knee/${LEGACY_PINS.knee!.version}.json`,
          offset: 0,
          encoding: "identity",
        });
        assert.equal(piece.isError, false, piece.text);
        const data = piece.structured as { size: number; data: string };
        assert.equal(
          data.size,
          Buffer.byteLength(
            assetFiles().find((f) => f.from.endsWith("/knee.json"))!.text,
          ),
        );
      } finally {
        await ada.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });

    void test("a plant's part not drawn yet is refused through its plan's stand-in, as locally", async () => {
      // The engine's isolate holds Plant as a stand-in until a story
      // draws one (scripts/lazy-plans.ts): its `absent` and `parts` are
      // the plan's code, read once it has loaded.
      const ada = await person(s, "ada.plant@example.com", false, "claude-ai");
      try {
        const pine = (grow: number) => ({
          story: { title: "A pine", description: "A pine from its seed." },
          script: [
            { say: "A pine, from its seed." },
            {
              add: {
                id: "n",
                use: "Plant",
                props: { asset: "scots_pine", grow, roots: true, size: 5 },
              },
            },
            {
              add: {
                id: "labels",
                use: "Callouts",
                props: {
                  around: "n",
                  labels: [{ to: "n.crown", text: "Crown" }],
                },
              },
            },
          ],
          draft: true,
        });
        const early = await call(ada.client, "scene_beat", pine(1.5));
        assert.equal(early.isError, true, early.text);
        assert.match(
          early.text,
          /"n\.crown" is not drawn now: .*too small to read.*reads from grow 3/,
        );
        const grown = await call(ada.client, "scene_beat", pine(4));
        assert.equal(grown.isError, false, grown.text);
      } finally {
        await ada.client.close();
      }
      assert.deepEqual(refused(s.server), []);
    });
  },
);
