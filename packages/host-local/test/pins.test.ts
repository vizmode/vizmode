/**
 * A story's pins (notebooks/assets.md): the version of each asset its
 * beats draw. They change only when a call commits: a call refused
 * leaves them exactly as they were, a draft pins nothing until it
 * commits, and then it commits the versions it was checked and drawn
 * with. `{"story": {"assets": "newest"}}` takes the catalog's newest
 * versions only with the beat that asks.
 *
 * The catalog here is a fixture, and the newer version of the knee a
 * copy of today's with another title, kept in this run's cache as the
 * site's would be.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import type { Catalog, SubmitResult } from "@vizmode/core";
import { Session } from "@vizmode/core";
import type { AssetPin } from "@vizmode/scene/catalog";
import { LEGACY_PINS, assetFile } from "@vizmode/scene/catalog";
import { FIGURE_DIR, assetVersion, catalogDir } from "../src/figures.ts";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

// Before the engine reads the cache: every version this run makes.
process.env.VIZMODE_HOME = await tempDir("vizmode-pins-home-");
const shaper = await loadShaper();
const root = await tempDir("vizmode-pins-");
let counter = 0;

/** A version of a seed figure with another title: the same drawing. */
function redrawn(name: string, title: string): AssetPin {
  const asset = JSON.parse(
    fs.readFileSync(path.join(FIGURE_DIR, `${name}.json`), "utf8"),
  ) as { title: string };
  const text = JSON.stringify({ ...asset, title });
  const version = assetVersion(text);
  const file = path.join(catalogDir(), "objects", assetFile(name, version));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  return { version, sources: LEGACY_PINS[name]!.sources };
}

/** A catalog whose current versions are what `current` says. */
function catalogOf(current: Record<string, AssetPin>): Catalog {
  return {
    resolve: (names) =>
      Promise.resolve(
        Object.fromEntries(
          names.flatMap((n) =>
            Object.hasOwn(current, n) ? [[n, current[n]!]] : [],
          ),
        ),
      ),
    search: () => Promise.resolve([]),
  };
}

async function session(catalog: Catalog) {
  const id = `p${++counter}`;
  const s = await Session.open(
    id,
    localHost({
      session: id,
      shaper,
      tts: null,
      root,
      catalog,
      inProcess: true,
    }),
  );
  return { s, id };
}

/** The story's pins as its stored record holds them. */
function stored(id: string): unknown {
  const record = JSON.parse(
    fs.readFileSync(path.join(root, id, "session.json"), "utf8"),
  ) as { assets?: unknown };
  return record.assets;
}

function ok(r: SubmitResult): void {
  assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
}

function refused(r: { ok: boolean; errors?: readonly string[] }): string {
  assert.equal(r.ok, false, "expected a refusal");
  return (r.errors ?? []).join("\n");
}

const figure = (id: string, name: string, x = 0) => ({
  add: {
    id,
    use: "Anatomy",
    props: { figure: name, size: 3 },
    place: { center: [x, 0] },
  },
});

/** A node no library has, so the beat is refused after its pins. */
const NOPE = { add: { id: "nope", use: "NoSuchThing" } };

void suite("a story's pins", () => {
  void test("a refused call that asks for the newest versions leaves them as they were", async () => {
    const current: Record<string, AssetPin> = { knee: LEGACY_PINS.knee! };
    const { s, id } = await session(catalogOf(current));
    ok(await s.submit({ script: [{ say: "The knee." }, figure("k", "knee")] }));
    const before = structuredClone(s.assets());
    assert.deepEqual(before, { knee: LEGACY_PINS.knee });

    current.knee = redrawn("knee", "The knee, redrawn");
    const r = await s.submit({
      story: { assets: "newest" },
      script: [{ say: "And more." }, NOPE],
    });
    assert.match(refused(r), /NoSuchThing/);
    assert.deepEqual(s.assets(), before, "the pins are as they were");
    assert.deepEqual(stored(id), before, "and stored as they were");
    assert.deepEqual(
      s.record.beats.map((b) => b.assets),
      [before],
      "every beat keeps its table",
    );

    // Asked again, with a beat that commits, the story takes them.
    ok(
      await s.submit({
        story: { assets: "newest" },
        script: [{ say: "The knee again." }, figure("k2", "knee", 4)],
      }),
    );
    assert.deepEqual(s.assets(), { knee: current.knee });
    assert.deepEqual(stored(id), { knee: current.knee });
    assert.deepEqual(
      s.record.beats.map((b) => b.assets),
      [{ knee: current.knee }, { knee: current.knee }],
      "every beat restamped",
    );
  });

  void test("a refused beat pins nothing it named", async () => {
    const { s, id } = await session(catalogOf({ ...LEGACY_PINS }));
    ok(await s.submit({ script: [{ say: "The knee." }, figure("k", "knee")] }));
    const r = await s.submit({
      script: [{ say: "The heart." }, figure("h", "heart", 4), NOPE],
    });
    refused(r);
    assert.deepEqual(s.assets(), { knee: LEGACY_PINS.knee });
    assert.deepEqual(stored(id), { knee: LEGACY_PINS.knee });
  });

  void test("a draft pins nothing until it commits, and commits the version it showed", async () => {
    const current: Record<string, AssetPin> = { heart: LEGACY_PINS.heart! };
    const { s } = await session(catalogOf(current));
    ok(
      await s.submit({
        script: [{ say: "A dot." }, { add: { id: "d", use: "Dot" } }],
      }),
    );
    const d = await s.draft({
      draft: true,
      script: [{ say: "The heart." }, figure("h", "heart", 4)],
    });
    assert.ok(d.ok, d.ok ? "" : d.errors.join("\n"));
    assert.deepEqual(s.assets(), {}, "the draft pinned nothing");
    // The catalog moves on before the draft commits.
    current.heart = redrawn("heart", "The heart, redrawn");
    ok(await s.submit({ commit: d.draft!.id }));
    assert.deepEqual(
      s.assets(),
      { heart: LEGACY_PINS.heart },
      "the version the draft was drawn with",
    );
  });
});
