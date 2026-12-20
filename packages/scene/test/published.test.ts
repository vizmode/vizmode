import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { fileURLToPath } from "node:url";
import { tempDirSync } from "../../host-local/test/temp.ts";
import { versionOf } from "../scripts/figure-asset.ts";
import {
  keep,
  keptAt,
  published,
  successor,
  versionsOnMain,
  writeSuccessor,
} from "../scripts/published.ts";
import { unkept } from "../scripts/unkept.ts";
import type { Asset } from "../src/catalog.ts";
import { ASSET_FORMAT, assetProblems } from "../src/catalog.ts";

/** An asset whose drawing is a word. */
type Word = Asset<string>;

/** A folder of assets, written as the generators write them. */
function folder(): {
  readonly file: string;
  readonly git: (...args: string[]) => void;
  /** Writes the asset again with this drawing; the version written. */
  readonly write: (body: string) => ReturnType<typeof successor<string>> & {
    readonly version: string;
  };
} {
  const dir = tempDirSync("vizmode-published-");
  const file = path.join(dir, "shapes", "shape.json");
  fs.mkdirSync(path.dirname(file));
  return {
    file,
    git: (...args) => {
      execFileSync(
        "git",
        [
          ...["-c", "user.name=test", "-c", "user.email=test@example.com"],
          ...["-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null"],
          ...args,
        ],
        { cwd: dir, stdio: "ignore" },
      );
    },
    write: (body) => {
      const made = successor<string>(
        file,
        (by): Word => ({
          format: ASSET_FORMAT,
          name: "shape",
          family: "test",
          kind: "shape",
          title: "A shape",
          views: ["front"],
          terms: {},
          parts: [],
          sources: [],
          provenance: { made: by },
          standing: "draft",
          body,
        }),
        "a test",
      );
      return { ...made, version: writeSuccessor(file, made).version };
    },
  };
}

/** A folder in a git repository whose main branch has one commit. */
function repository(onMain: string | undefined) {
  const at = folder();
  const published = onMain === undefined ? undefined : at.write(onMain);
  at.git("init", "--initial-branch=main");
  at.git("add", "-A");
  at.git("commit", "--allow-empty", "-m", "main");
  at.git("checkout", "-b", "branch");
  return { ...at, published };
}

void suite("What a generated asset's new version follows", () => {
  void test("one main has never had follows nothing, however often a branch writes or commits it", () => {
    const at = repository(undefined);
    for (const body of ["first", "second"]) {
      const { asset, replaced } = at.write(body);
      assert.equal(asset.follows, undefined, body);
      assert.equal(replaced, undefined, body);
      at.git("add", "-A");
      at.git("commit", "-m", body);
    }
    const third = at.write("third");
    assert.equal(third.asset.follows, undefined);
    assert.equal(third.replaced, undefined);
    assert.equal(published(at.file), undefined);
    assert.deepEqual([...versionsOnMain(at.file)], []);
    assert.ok(!fs.existsSync(path.join(at.file, "..", "..", "kept")));
  });

  void test("one main has follows main's version, however often a branch changes or commits it", () => {
    const at = repository("published");
    const main = fs.readFileSync(at.file, "utf8");
    for (const body of ["first", "second", "third"]) {
      const { asset, replaced } = at.write(body);
      assert.equal(asset.follows, at.published!.version, body);
      assert.deepEqual(
        replaced,
        { version: at.published!.version, text: main },
        body,
      );
      at.git("add", "-A");
      at.git("commit", "-m", body);
    }
    // Main's version is kept beside its folder, and only that.
    const kept = path.join(at.file, "..", "..", "kept", "shape");
    assert.deepEqual(fs.readdirSync(kept), [`${at.published!.version}.json`]);
    assert.equal(
      fs.readFileSync(keptAt(at.file, at.published!.version), "utf8"),
      main,
    );
    assert.deepEqual(
      [...versionsOnMain(at.file)],
      [{ version: at.published!.version, text: main }],
    );
    // Put back as it was, it is main's version again.
    const back = at.write("published");
    assert.equal(back.version, at.published!.version);
    assert.equal(back.replaced, undefined);
  });

  void test("a version main got after the branch left it is found unkept, changed or taken away", () => {
    const at = repository("published");
    const folders = [path.dirname(at.file)];
    const first = at.write("first");
    const text = fs.readFileSync(at.file, "utf8");
    at.git("commit", "-am", "first");
    assert.deepEqual(unkept("main", folders), []);
    // The first commit lands alone, and the branch goes on from there.
    at.git("update-ref", "refs/heads/landed", "HEAD");
    const second = at.write("second");
    assert.equal(second.asset.follows, at.published!.version);
    const lost = [{ file: at.file, was: { version: first.version, text } }];
    assert.deepEqual(unkept("landed", folders), lost);
    fs.rmSync(at.file);
    assert.deepEqual(unkept("landed", folders), lost);
    keep(at.file, lost[0]!.was);
    assert.deepEqual(unkept("landed", folders), []);
    assert.throws(() => unkept("nowhere", folders), /can't compare shapes/);
  });

  void test("main is the remote's where there is one, so a commit on this computer's main publishes nothing", () => {
    const at = repository("published");
    at.git("update-ref", "refs/remotes/origin/main", "main");
    at.git("checkout", "main");
    at.write("first");
    at.git("commit", "-am", "not pushed");
    assert.equal(at.write("second").asset.follows, at.published!.version);
  });

  void test("with no main branch to ask, it says so rather than guess", () => {
    const at = repository("published");
    at.git("branch", "-D", "main");
    assert.throws(() => at.write("first"), /shape\.json: git has no main/);
  });

  void test("with no git to ask, the file is taken as published", () => {
    const at = folder();
    // The temporary directory may itself be in a repository.
    const ceiling = process.env["GIT_CEILING_DIRECTORIES"];
    process.env["GIT_CEILING_DIRECTORIES"] = path.resolve(at.file, "../../..");
    try {
      const first = at.write("first");
      assert.equal(first.asset.follows, undefined);
      assert.equal(at.write("second").asset.follows, first.version);
    } finally {
      if (ceiling === undefined) {
        delete process.env["GIT_CEILING_DIRECTORIES"];
      } else {
        process.env["GIT_CEILING_DIRECTORIES"] = ceiling;
      }
    }
  });
});

/**
 * Assets published before published.ts, each following a version that was
 * only ever on the branch that made it: main never had it, so it can't be
 * kept, and no story pins it. Main had no version of any before the one
 * it has but leg_veins, whose earlier one is kept, though not followed.
 * A new version of one follows main's, and leaves this list.
 */
const NEVER_ON_MAIN: ReadonlyMap<string, string> = new Map([
  ["breast", "d689351c18fc9311"],
  ["female_reproductive_side", "267f0352f87ce4ac"],
  ["leg_veins", "aa77a4e7931b3773"],
  ["uterus_inside", "c4740653c5ac9b73"],
  ["adelie_penguin", "cea2b6b94d796bd4"],
  ["aloe_vera", "bfcc2518d0a61b69"],
  ["atlantic_bluefin_tuna", "49abc433c7e182c0"],
  ["axolotl", "628c972afe476119"],
  ["banana", "afc4ad2e5974f7f5"],
  ["bay_scallop", "78fe06ba4544f2b5"],
  ["black_handed_spider_monkey", "a74bc1092ea99b56"],
  ["blue_mussel", "1faa1e1365f842a0"],
  ["blue_whale", "25fb101c6794df50"],
  ["bold_jumping_spider", "436ce289788db406"],
  ["bornean_orangutan", "57d9a08060ab20ce"],
  ["brown_centipede", "55668d1860c3d1cd"],
  ["bull_kelp", "1ddb4c93dbbf8bd3"],
  ["california_sea_lion", "292e26a0db3617be"],
  ["chambered_nautilus", "ac4a2e3062aa078f"],
  ["chimpanzee", "ccd15092df0a8bbc"],
  ["common_cuttlefish", "5be7d16fd72245a1"],
  ["common_green_darner", "3b168b96a85e260f"],
  ["common_wheat", "73dfb4abaf1652ee"],
  ["common_whelk", "6dea1a22c506a83e"],
  ["eastern_box_turtle", "07ea114c9ca21692"],
  ["emperor_scorpion", "630427a671c9f9f0"],
  ["galapagos_tortoise", "9a177f3701faa42e"],
  ["garden_snail", "8c01e8acaa0a4826"],
  ["giant_barrel_sponge", "3a1a7f125263df23"],
  ["giant_kelp", "a17eb851b63401da"],
  ["harbor_seal", "963b50e55d5e7a33"],
  ["humpback_whale", "18bfa92705268c44"],
  ["koala", "4d4c4ac79a9cb38c"],
  ["lar_gibbon", "0b9ecca9345856f2"],
  ["leopard_slug", "776d6a6cade37b5a"],
  ["leucosolenia_botryoides", "03a4a8b6b4fa3f95"],
  ["longfin_inshore_squid", "54f0c662d234b2be"],
  ["lugworm", "8fcff0f35446ab14"],
  ["medicinal_leech", "1e4fbc9cf25ac538"],
  ["mermaids_glove", "3dbffc80847ecd09"],
  ["mexican_red_knee_tarantula", "1715d40558d57fb3"],
  ["olive_baboon", "64d0ff003f74efbf"],
  ["peacock_worm", "307a9ca4a52ab568"],
  ["ragworm", "5e85c7176690138d"],
  ["red_eared_slider", "373c9a41b8d7a864"],
  ["red_kangaroo", "cac80421d4f7e896"],
  ["red_wiggler", "a28b2d10ad9374b5"],
  ["rice", "b499038c6b3bb33f"],
  ["ring_tailed_lemur", "bffeae45bd1d565f"],
  ["sea_lemon", "aa3d42ac86705dfd"],
  ["smooth_newt", "4a58d5a5f5fcbf0e"],
  ["southern_black_widow", "df7e787e18e329ea"],
  ["sycon_ciliatum", "f3583e630b367200"],
  ["veiled_chameleon", "f1f928e7bb7e07a9"],
  ["walrus", "732672d48601daa7"],
  ["western_gorilla", "183003d1fc086cce"],
  ["white_legged_snake_millipede", "af5b97d300e0224c"],
  ["white_water_lily", "9a546d662f59a87d"],
  ["yellow_fever_mosquito", "4f08d8b5b45280eb"],
  ["yellow_tube_sponge", "060ee069f6287af2"],
  ["zebrafish", "8912e138682f45cb"],
]);

void suite("The version each figure and species follows", () => {
  const SCENE = new URL("../", import.meta.url);
  const followed: { file: string; name: string; asset: Asset }[] = [];
  for (const dir of ["anatomy/figures/", "rigs/species/"]) {
    const at = new URL(dir, SCENE);
    for (const f of fs.readdirSync(at).filter((n) => n.endsWith(".json"))) {
      const file = fileURLToPath(new URL(f, at));
      const asset = JSON.parse(fs.readFileSync(file, "utf8")) as Asset;
      if (asset.follows !== undefined) {
        followed.push({ file, name: asset.name, asset });
      }
    }
  }

  void test("is kept, and has no part its successor lacks", () => {
    assert.ok(followed.length > 100);
    for (const { file, name, asset } of followed) {
      if (NEVER_ON_MAIN.get(name) === asset.follows) {
        continue;
      }
      const at = keptAt(file, asset.follows!);
      assert.ok(fs.existsSync(at), `${name} follows ${asset.follows}, unkept`);
      const text = fs.readFileSync(at, "utf8");
      assert.equal(versionOf(text), asset.follows, name);
      assert.deepEqual(
        assetProblems(JSON.parse(text), { pinned: true }),
        [],
        name,
      );
      const keys = new Set(asset.parts.map((p) => p.key));
      assert.deepEqual(
        (JSON.parse(text) as Asset).parts
          .map((p) => p.key)
          .filter((k) => !keys.has(k)),
        [],
        name,
      );
    }
  });

  void test("was never on main for the few listed, and each listed still follows it", () => {
    const now = new Map(followed.map((f) => [f.name, f]));
    for (const [name, version] of NEVER_ON_MAIN) {
      const f = now.get(name);
      assert.equal(f?.asset.follows, version, `${name}: take it off the list`);
      assert.ok(!fs.existsSync(keptAt(f.file, version)), name);
    }
  });
});
