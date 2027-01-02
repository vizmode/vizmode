import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { suite, test } from "node:test";
import type { Asset } from "@vizmode/scene/catalog";
import {
  FMA_CLASSES,
  FMA_CLASS_NAMES,
  FMA_UNCLASSED,
} from "@vizmode/scene/fma-classes";
import type { CatalogDb, CatalogEntry } from "../src/catalog.ts";
import {
  ASSETS_MAX,
  CANDIDATES,
  entryOf,
  parseQuery,
  publishStatements,
  schemaStatements,
  scoreOf,
  searchAnswer,
  sqlCatalog,
} from "../src/catalog.ts";
import { QUESTIONS as ANATOMY } from "./anatomy-questions.ts";
import { QUESTIONS } from "./species-questions.ts";

const FIGURES = new URL("../../scene/anatomy/figures/", import.meta.url);
const SPECIES = new URL("../../scene/rigs/species/", import.meta.url);

/** The catalog's index in memory, as a computer keeps it. */
function index(entries: readonly CatalogEntry[]): CatalogDb {
  const db = new DatabaseSync(":memory:");
  for (const sql of schemaStatements()) {
    db.exec(sql);
  }
  for (const e of entries) {
    for (const { sql, params } of publishStatements(e, "2026-12-14")) {
      db.prepare(sql).run(...params);
    }
  }
  return {
    all: (sql, params) =>
      Promise.resolve(
        db.prepare(sql).all(...params) as Record<string, unknown>[],
      ),
  };
}

/** Today's figures, or another folder's assets, as the index holds them. */
function figures(dir: URL = FIGURES): CatalogEntry[] {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const text = fs.readFileSync(new URL(f, dir), "utf8");
      return entryOf(
        JSON.parse(text) as Asset,
        "0123456789abcdef",
        text.length,
      );
    });
}

const catalog = sqlCatalog(index(figures()));

async function names(query: string, limit = 3): Promise<string[]> {
  return (await catalog.search(query, { limit })).map((c) => c.name);
}

/** A figure's entry, by name. */
function entry(name: string): CatalogEntry {
  const found = figures().find((e) => e.name === name);
  assert.ok(found !== undefined, name);
  return found;
}

void suite("the catalog", () => {
  void test("reads a query's side and view apart from its words", () => {
    const q = parseQuery("the left femur, side view");
    assert.equal(q.side, "left");
    assert.equal(q.view, "lateral");
    assert.deepEqual(q.words, [["femur"]]);
    assert.deepEqual(parseQuery("heart inside").view, "section");
    // A limb's inner side, and the views from above and below.
    assert.equal(parseQuery("foot from the inner side").view, "medial");
    assert.equal(parseQuery("pelvis from above").view, "top");
    assert.equal(parseQuery("skull base").view, "bottom");
    assert.deepEqual(parseQuery("skull base").words, [["skull"]]);
    // "side" alone is a word to find, not a view.
    assert.equal(parseQuery("side").view, undefined);
    assert.deepEqual(parseQuery("leg bones").words, [
      ["leg", "lower limb"],
      ["bones", "skeletal"],
    ]);
  });

  void test("reads a contraction as one word, and an I that names a thing as a word", () => {
    const words = (text: string) => parseQuery(text).words.map((g) => g[0]);
    // No stray letters: "I'm", "what's", "it's", "I've", "won't".
    assert.deepEqual(words("why do I get a fever when I'm sick"), [
      "fever",
      "sick",
    ]);
    assert.deepEqual(words("what's a red blood cell made of"), [
      "red",
      "blood",
      "cell",
      "made",
    ]);
    assert.deepEqual(words("it's cold, I've got a fever"), [
      "cold",
      "got",
      "fever",
    ]);
    assert.deepEqual(words("why won't a penguin swim"), ["penguin", "swim"]);
    // "Can't" is "cannot", which says what a thing doesn't do.
    assert.deepEqual(words("why can't chickens fly"), ["chickens", "wing"]);
    // A possessive keeps its noun.
    assert.deepEqual(words("what's under a ladybug's shell"), [
      "under",
      "ladybug",
      "shell",
    ]);
    // "I" after a noun, or before one, names a thing.
    assert.deepEqual(words("what's a type I allergy"), [
      "type",
      "i",
      "allergy",
    ]);
    assert.deepEqual(words("MHC class I"), ["mhc", "class", "i"]);
    assert.deepEqual(words("the I band"), ["i", "band"]);
    assert.deepEqual(words("why am I cold"), ["cold"]);
  });

  void test("finds the figures a query describes, best first", async () => {
    // Whatever figures there are, the first are side views with a left
    // and a femur: today the hip's and the knee's.
    const femur = await names("left femur side view");
    for (const name of femur.slice(0, 2)) {
      const e = entry(name);
      assert.ok(e.views.includes("lateral"), name);
      assert.ok(e.sides?.includes("left") === true, name);
      assert.ok(
        e.parts.some((p) => p.key === "femur"),
        name,
      );
      // A cut seen from the side halves the femur: the whole side
      // views come first, and the cut when a cut is asked for.
      assert.ok(!e.views.includes("section"), name);
    }
    assert.equal((await names("knee inside"))[0], "knee_cruciates");
    assert.equal((await names("heart chambers"))[0], "heart_chambers");
    assert.equal((await names("heart valves"))[0], "heart_valves");
    assert.equal((await names("heart"))[0], "heart");
    assert.equal((await names("knee"))[0], "knee");
    assert.equal((await names("knee from the side"))[0], "knee_side");
    // The kneecap is in the knee's bones and in its joint, from the front.
    const kneecap = entry((await names("kneecap"))[0] ?? "");
    assert.ok(kneecap.views.includes("front"), kneecap.name);
    assert.ok(
      kneecap.parts.some((p) => p.key === "patella"),
      kneecap.name,
    );
    // The figures whose subject is the thing asked for come first: the
    // bronchial tree before the airways, the bile ducts before the gut.
    assert.equal((await names("bronchi"))[0], "bronchial_tree");
    assert.ok((await names("bronchi")).includes("airways"));
    assert.equal((await names("lungs inside"))[0], "lungs_inside");
    assert.equal((await names("gallbladder"))[0], "bile_ducts");
    assert.equal((await names("liver lobes"))[0], "liver");
    // The brain's figures by lobe each have it, by side or not.
    const [lobe] = await names("frontal lobe", 1);
    assert.ok(
      entry(lobe!).parts.some((p) =>
        /^((right|left)_)?frontal_lobe$/.test(p.key),
      ),
      lobe,
    );
    assert.equal((await names("retina"))[0], "retina");
    assert.equal((await names("eye in section"))[0], "eye_inside");
    // The bladder: first a figure of the urinary tract that draws it.
    const bladder = entry((await names("bladder"))[0]!);
    assert.ok(
      bladder.parts.some((p) => p.key === "bladder"),
      bladder.name,
    );
    assert.ok(bladder.systems?.includes("urinary") === true, bladder.name);
    assert.ok((await names("leg bones", 5)).includes("leg"));
    // A figure wholly of the parts named, over one they are only in.
    assert.deepEqual(await names("radius and ulna", 2), [
      "forearm",
      "forearm_side",
    ]);
    assert.equal((await names("humerus"))[0], "upper_arm");
    assert.equal((await names("femur"))[0], "thigh");
    // No figure of the skeleton has the hyoid. The larynx, which hangs
    // from it, and the thyroid gland's figure draw it alike, as the bone
    // they are set on, and either answers it.
    const hung = /^(larynx|thyroid_gland)$/;
    assert.match((await names("hyoid"))[0]!, hung);
    // A system's word in a part's own name is of the name, so a figure
    // of another system that has the part answers it.
    assert.match((await names("hyoid bone"))[0]!, hung);
    assert.equal((await names("papillary muscles"))[0], "heart_inside");
    // A figure of another system draws bones to set it on, and is no
    // figure of them, however much of it they are.
    assert.equal((await names("shin bone"))[0], "lower_leg");
    assert.equal((await names("heel bone"))[0], "ankle");
    for (const name of await names("mandible", 3)) {
      assert.ok(entry(name).systems?.includes("skeletal") === true, name);
    }
    for (const name of await names("teeth", 3)) {
      assert.match(name, /^teeth/);
    }
    // In the plural it asks for the system, as no one bone is meant.
    for (const name of await names("foot bones", 3)) {
      assert.ok(entry(name).systems?.includes("skeletal") === true, name);
    }
    // The mouth and throat.
    for (const [query, name] of [
      ["swallowing", "throat_inside"],
      ["throat", "throat_inside"],
      ["tongue", "throat_side"],
      ["salivary glands", "throat_side"],
      ["vocal cords", "vocal_folds"],
      ["throat from behind", "throat_back"],
    ] as const) {
      assert.equal((await names(query))[0], name, query);
    }
    assert.equal((await names("kidneys from behind"))[0], "kidneys_back");
    // A system asked for alone: the figure of it alone, and of the most
    // of the body.
    assert.equal((await names("skeletal system"))[0], "skeleton");
    for (const name of await names("circulatory system", 2)) {
      assert.deepEqual(entry(name).systems, ["cardiovascular"], name);
    }
    assert.equal((await names("bones"))[0], "skeleton");
    // A system's word is met by a figure of that system, never by its
    // parts' names alone.
    for (const name of await names("bones of the back", 3)) {
      assert.ok(entry(name).systems?.includes("skeletal") === true, name);
    }
    // "Of the back" is a place; "from the back" is a view.
    const ofBack = await names("bones of the back", 3);
    assert.ok(
      ofBack.every((n) => entry(n).regions?.includes("back") === true),
      ofBack.join(", "),
    );
    // By a source's term for a part: every figure with the right femur.
    const withFemur = figures().filter((e) => e.terms.includes("FMA24474"));
    assert.ok(withFemur.length >= 5);
    const byTerm = await names("FMA24474", 12);
    assert.equal(byTerm.length, Math.min(12, withFemur.length));
    for (const name of byTerm) {
      assert.ok(entry(name).terms.includes("FMA24474"), name);
    }
    // By a cell's type in the Cell Ontology, however its id is written:
    // the hepatocyte's figures, and none with only some other CL type.
    const withHepatocyte = figures().filter((e) =>
      e.terms.includes("CL:0000182"),
    );
    assert.ok(withHepatocyte.length >= 2);
    for (const q of ["CL:0000182", "CL_0000182", "cl 0000182"]) {
      assert.deepEqual(
        (await names(q, 12)).sort(),
        withHepatocyte.map((e) => e.name).sort(),
        q,
      );
    }
  });

  void test("finds a tissue's figure by its cells", async () => {
    assert.equal((await names("liver lobule"))[0], "liver_lobule");
    assert.ok((await names("hepatocytes")).includes("liver_lobule"));
    assert.ok((await names("podocytes")).includes("renal_corpuscle"));
    assert.ok((await names("goblet cells")).includes("intestinal_villus"));
  });

  void test("reads a plural, and the singular anatomy gives it", () => {
    const q = parseQuery("the vertebrae");
    assert.deepEqual(q.words, [["vertebrae", "vertebra"]]);
    assert.equal(q.many, true);
    assert.deepEqual(parseQuery("phalanges").words, [["phalanges", "phalanx"]]);
    assert.equal(parseQuery("carpal bones").many, true);
    // Singular words that end as plurals do.
    assert.equal(parseQuery("pelvis").many, undefined);
    assert.equal(parseQuery("radius").many, undefined);
    assert.equal(parseQuery("femur").many, undefined);
  });

  void test("files each part under its FMA classes when the index is built, not in the figure", () => {
    const text = fs.readFileSync(new URL("wrist.json", FIGURES), "utf8");
    const asset = JSON.parse(text) as Asset;
    // The figure names the hamate and its FMA concepts, no class.
    const part = asset.parts.find((p) => p.key === "hamate")!;
    assert.deepEqual(Object.keys(part).sort(), [
      "key",
      "name",
      "system",
      "terms",
    ]);
    assert.ok(!text.includes("carpal bone"));
    const hamate = entryOf(asset, "0123456789abcdef", text.length).parts.find(
      (p) => p.key === "hamate",
    )!;
    const classes = hamate.classes!.split(" ");
    assert.ok(classes.includes("carpal"), hamate.classes);
    // Its own name's words, and FMA's frame, are not repeated.
    assert.ok(!classes.includes("hamate"), hamate.classes);
    for (const word of ["organ", "anatomical", "entity", "structure"]) {
      assert.ok(!classes.includes(word), hamate.classes);
    }
  });

  void test("files a place in a whole under its whole, never under the word for the place alone", () => {
    const words = (id: string): Set<string> =>
      new Set(
        (FMA_CLASSES[id] ?? []).flatMap((i) => FMA_CLASS_NAMES[i]!.split(" ")),
      );
    // The body of the sternum, the medial head of the triceps and the
    // cervix, the neck of the uterus: no body, head or neck.
    for (const [id, place] of [
      ["FMA7487", "body"],
      ["FMA37695", "head"],
      ["FMA17740", "neck"],
    ]) {
      assert.ok(!words(id!).has(place!), `${id} ${[...words(id!)].join(" ")}`);
    }
    // Their other names stay, and what said which whole.
    assert.ok(words("FMA7487").has("sternal"));
    assert.ok(words("FMA7487").has("mesosternum"));
    assert.ok(words("FMA17740").has("cervix"));
  });

  void test("weighs a part's class below its own name", async () => {
    const figure = (name: string, part: { name: string; classes?: string }) =>
      ({
        name,
        family: "anatomy",
        kind: "figure",
        title: name,
        views: ["front"],
        parts: [
          { key: "a", ...part, share: 0.5 },
          { key: "b", name: "Something else", share: 0.5 },
        ],
        terms: [],
        sources: ["bodyparts3d"],
        standing: "checked",
        version: "0123456789abcdef",
        bytes: 1,
      }) satisfies CatalogEntry;
    const c = sqlCatalog(
      index([
        figure("by_class", { name: "Hamate", classes: "carpal bone" }),
        figure("by_name", { name: "Carpal" }),
      ]),
    );
    assert.deepEqual(
      (await c.search("carpal")).map((x) => x.name),
      ["by_name", "by_class"],
    );
  });

  void test("finds a part by what it is a kind of, and the figure that is most of them first", async () => {
    // What someone asking would expect first, by the figures there are.
    const first = async (query: string) => (await names(query, 1))[0]!;
    const draws = (name: string, keys: readonly string[]) => {
      const have = new Set(entry(name).parts.map((p) => p.key));
      return keys.every((k) => have.has(k));
    };
    // The wrist is its carpal bones; the hand, which has them too, is
    // mostly its fingers; the skeleton has them but is little of them.
    assert.equal(await first("carpal bones"), "wrist");
    assert.ok(!(await names("carpal bones", 3)).includes("skeleton"));
    assert.equal(await first("bones of the wrist"), "wrist");
    const metacarpals = await first("metacarpals");
    assert.ok(
      draws(
        metacarpals,
        [1, 2, 3, 4, 5].map((n) => `metacarpal_${n}`),
      ),
      metacarpals,
    );
    // Every finger's bones, or every toe's.
    const phalanges = await first("phalanges");
    assert.ok(
      entry(phalanges).parts.filter((p) => p.key.includes("phalanx")).length >=
        14,
      phalanges,
    );
    // The vertebrae: the whole spine, not a figure of two of them.
    for (const query of ["vertebrae", "the vertebrae"]) {
      const spine = await first(query);
      assert.ok(spine.startsWith("spine"), spine);
      assert.ok(draws(spine, ["c1", "t12", "l5"]), spine);
    }
    assert.equal(await first("cervical vertebrae"), "cervical_spine");
    assert.equal(await first("ribs"), "thorax");
    const tarsals = await first("tarsal bones");
    assert.ok(
      draws(tarsals, [
        "talus",
        "calcaneus",
        "navicular_bone_of_foot",
        "cuboid_bone",
        "medial_cuneiform_bone",
        "intermediate_cuneiform_bone",
        "lateral_cuneiform_bone",
      ]),
      tarsals,
    );
    assert.equal(await first("cranial bones"), "skull");
    // The cuff's own figure, the deltoid over it taken away.
    const cuff = await first("rotator cuff");
    assert.ok(cuff.startsWith("rotator_cuff"), cuff);
    assert.ok(
      ["supraspinatus", "infraspinatus", "teres_minor", "subscapularis"].filter(
        (k) => draws(cuff, [k]),
      ).length >= 2,
      cuff,
    );
    assert.equal(await first("quadriceps"), "thigh_muscles");
    assert.equal(await first("hamstrings"), "thigh_muscles_back");
    assert.equal(await first("chambers of the heart"), "heart_chambers");
    assert.equal(await first("lobes of the brain"), "brain_lobes");
    // The figure that draws the most cranial nerves, all twelve pairs,
    // before the eye's, which draws branches of three.
    assert.equal(await first("cranial nerves"), "cranial_nerves");
    assert.ok((await names("cranial nerves", 3)).includes("eye_nerves"));
  });

  void test("has the classes of every FMA concept the figures name", () => {
    // A figure added without running scene's scripts/fma-classes.ts is
    // found by none of its parts' classes.
    const known = new Set([...Object.keys(FMA_CLASSES), ...FMA_UNCLASSED]);
    const missing = new Set(
      [...figures(), ...figures(SPECIES)]
        .flatMap((e) => e.terms)
        .filter((t) => /^FMA\d+$/.test(t) && !known.has(t)),
    );
    assert.deepEqual([...missing], []);
  });

  void test("files a part under the groups someone would ask for it by", () => {
    const classes = (figure: string, key: string) =>
      entry(figure)
        .parts.find((p) => p.key === key)
        ?.classes?.split(" ") ?? [];
    const has = (figure: string, key: string, ...words: string[]) => {
      const have = classes(figure, key);
      for (const word of words) {
        assert.ok(have.includes(word), `${figure}.${key}: ${have.join(" ")}`);
      }
    };
    has("thigh", "femur", "long");
    has("wrist", "scaphoid", "carpal", "appendicular");
    has("wrist", "lunate", "carpal");
    has("thigh_muscles_back", "biceps_femoris", "hamstrings");
    // A bone of the facial skeleton, and so of the axial one.
    has("skull", "left_maxilla", "facial", "axial");
    // The groups FMA names and leaves empty.
    has("back_muscles", "iliocostalis_lumborum", "erector", "spinae");
    has("pancreas", "pancreas", "endocrine", "gland");
    has("male_reproductive", "left_testis", "gonad", "endocrine");
    assert.ok(!classes("skull", "left_parietal_bone").includes("facial"));
    // The semispinalis is no erector spinae.
    assert.ok(
      !classes("back_muscles", "semispinalis_capitis").includes("erector"),
    );
  });

  void test("finds the figure that is of a class, in the plural and the singular", async () => {
    // The figures that answer each: more than one where they are the
    // same thing seen from different sides.
    const cases: readonly [readonly string[], RegExp][] = [
      [["carpal bones", "carpal bone"], /^wrist/],
      [["tarsal bones", "tarsal bone"], /^(foot|ankle)/],
      [["facial bones", "facial bone"], /^(skull|jaw)/],
      [["axial skeleton"], /^(skeleton|spine|skull|thorax)/],
      [["hamstring muscles", "hamstring muscle"], /^thigh_muscles_back$/],
      [["calf muscles", "calf muscle"], /^leg_muscles/],
      [["gluteal muscles", "gluteal muscle", "glutes"], /^hip_muscles/],
      [["extraocular muscles", "extraocular muscle"], /^eye_muscles/],
      [["erector spinae"], /^(back_muscles|muscles_back)$/],
      [["cerebral arteries"], /^brain_arteries$/],
      // The neck's arteries, drawn up into the head, are mostly these.
      [["cerebral artery"], /^(brain|neck)_arteries$/],
      [["heart valves", "heart valve"], /^heart_valves$/],
      [["lobes of the lung", "lobe of the lung"], /^lungs/],
      [["cranial nerves", "cranial nerve"], /^cranial_nerves$/],
      [["veins of the leg"], /^leg_veins$/],
      [["epiglottis"], /^larynx(_back)?$/],
      [
        ["anal sphincter", "external anal sphincter"],
        /^(torso_muscles|muscles|muscles_back)$/,
      ],
    ];
    for (const [queries, figure] of cases) {
      for (const query of queries) {
        const [first] = await names(query, 1);
        assert.match(first ?? "nothing", figure, query);
      }
    }
    // Each gland of the endocrine system a figure draws.
    for (const name of await names("endocrine glands", 3)) {
      assert.ok(
        entry(name).parts.some(
          (p) => p.classes?.includes("endocrine") === true,
        ),
        name,
      );
    }
  });

  void test("finds a word in us or is by its plural", async () => {
    const [first] = await names("sinuses", 1);
    assert.ok(
      entry(first!).parts.some((p) => /\bsinus\b/i.test(p.name)),
      first,
    );
  });

  void test("finds nothing for what it has nothing of", async () => {
    assert.deepEqual(await names("spaceship"), []);
    assert.deepEqual(await names("the of a"), []);
    // A pacemaker has both in it, and is no answer to either.
    // Nor a colonoscopy to a camera.
    for (const asked of [
      "battery",
      "how does a battery work",
      "circuit",
      "camera",
      "how does a camera work",
    ]) {
      assert.deepEqual(await names(asked), [], asked);
    }
    // An operator in a query is a word, never FTS5 syntax.
    const quoted = await names('heart" OR "*', 3);
    assert.equal(quoted[0], "heart");
    for (const name of quoted) {
      assert.ok(
        entry(name).title.toLowerCase().includes("heart") ||
          entry(name).parts.some((p) => p.key.includes("heart")),
        name,
      );
    }
  });

  void test("measures how much of a figure each part is", () => {
    const forearm = entry("forearm");
    const shares = forearm.parts.map((p) => p.share ?? 0);
    assert.ok(
      Math.abs(shares.reduce((a, b) => a + b, 0) - 1) < 0.01,
      "the shares make the whole",
    );
    const share = (key: string) =>
      forearm.parts.find((p) => p.key === key)!.share!;
    assert.ok(
      share("radius") + share("ulna") > 0.5,
      "the forearm is its bones",
    );
    assert.ok(share("radius") > share("capitate"));
  });

  void test("resolves names to their current versions, and no others", async () => {
    const found = await catalog.resolve(["heart", "nowhere", "knee"]);
    assert.deepEqual(Object.keys(found).sort(), ["heart", "knee"]);
    assert.deepEqual(found.knee, {
      version: "0123456789abcdef",
      sources: ["bodyparts3d"],
    });
  });

  void test("a part kept for old stories is in the index, and offered to none", async () => {
    const species = figures(SPECIES);
    const mouse = species.find((e) => e.name === "house_mouse")!;
    assert.deepEqual(mouse.kept, ["legsFar"]);
    assert.ok(!mouse.parts.some((p) => p.key === "legsFar"));
    const answer = searchAnswer(
      "house_mouse",
      await sqlCatalog(index(species)).search("house_mouse"),
    );
    assert.match(answer, /legFrontFar/);
    assert.doesNotMatch(answer, /legsFar/);
  });

  void test("an answer says what a figure doesn't draw, and no search finds it by that", async () => {
    const answer = searchAnswer(
      "salivary glands",
      await catalog.search("salivary glands"),
    );
    assert.match(answer, /\n {3}not drawn: the parotid gland/);
    // What no figure lacks, none says.
    assert.ok(
      !searchAnswer("femur", await catalog.search("femur")).includes(
        "not drawn",
      ),
    );
    assert.deepEqual(await names("tonsils"), []);
  });

  void test("an answer says which parts are laid by landmark, not modeled", async () => {
    const answer = async (query: string) =>
      searchAnswer(query, await catalog.search(query, { limit: 1 }));
    assert.match(
      await answer("sciatic nerve"),
      /\n {3}laid by landmark, not modeled from a body \(say so where it matters\): sciatic_nerve, tibial_nerve, common_fibular_nerve/,
    );
    assert.doesNotMatch(await answer("femur"), /laid by landmark/);
  });

  void test("a part that only places another brings a figure no condition", async () => {
    const first = async (query: string) =>
      (await catalog.search(query, { limit: 1 }))[0]?.name;
    assert.notEqual(await first("stomach ulcer"), "vagus_nerves");
    const vagus = figures().find((e) => e.name === "vagus_nerves")!;
    assert.equal(
      vagus.parts.find((p) => p.key === "stomach")!.conditions,
      undefined,
    );
  });

  void test("files a condition at the part it happens in, drawn or traced", () => {
    const at = (dir: URL, figure: string, key: string) =>
      figures(dir)
        .find((e) => e.name === figure)!
        .parts.find((p) => p.key === key)!.conditions ?? [];
    for (const [dir, figure, key, condition] of [
      [SPECIES, "ear_inside", "middleEar", "otitis media"],
      [SPECIES, "ear_inside", "earCanal", "swimmer's ear"],
      [SPECIES, "ear_inside", "cochlea", "sensorineural hearing loss"],
      [SPECIES, "gas_exchange", "capillaryWall", "ARDS"],
      [FIGURES, "nephron", "renal_corpuscle", "nephrotic syndrome"],
      [FIGURES, "stomach", "stomach", "indigestion"],
    ] as const) {
      assert.ok(at(dir, figure, key).includes(condition), `${figure}.${key}`);
    }
    // What is drawn to explain is no structure, and nothing happens in it.
    assert.deepEqual(at(SPECIES, "ear_inside", "scaleBar"), []);
  });

  void test("an answer says what a reader must be told of a figure, and no search finds it by that", async () => {
    const species = sqlCatalog(index(figures(SPECIES)));
    const answer = searchAnswer(
      "velociraptor",
      await species.search("velociraptor"),
    );
    assert.match(answer, /\n {3}to say: Extinct.*[Ii]nferred.*\.$/m);
    const chicken = await species.search("chicken");
    assert.doesNotMatch(
      searchAnswer("chicken", chicken.slice(0, 1)),
      /to say:/,
    );
    const { notes } = figures(SPECIES).find((e) => e.name === "velociraptor")!;
    assert.ok(notes !== undefined && notes.length > 0);
    assert.deepEqual(
      (await species.search("inferred")).map((c) => c.name),
      [],
    );
  });

  void test("answers with each candidate's name, views, sides and parts", async () => {
    const found = await catalog.search("left femur side view");
    const answer = searchAnswer("left femur side view", found);
    assert.match(answer, /^Assets for "left femur side view", best first\./);
    assert.match(answer, /"props": \{"figure": "\w+_side"\}/);
    assert.match(
      answer,
      /sides: right, left \("side": "left" draws the left\)/,
    );
    assert.match(answer, /femur \(Thigh bone \(femur\)\)/);
    assert.match(
      searchAnswer("spaceship", []),
      /No asset answers "spaceship"[^]*scene_guide \{"topic": "figures"\}/,
    );
  });

  void test("a living thing's name alone finds its species before any figure that holds it", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const order = async (query: string) =>
      (await both.search(query, { limit: 8 })).map((c) => c.name);
    // Each name, singular and plural, the species it names, and a figure
    // that holds that species, where one does.
    for (const [names, species, holds] of [
      [["dog", "dogs"], "dog", "heartworm"],
      [["mosquito", "mosquitos"], "yellow_fever_mosquito", "heartworm"],
      [["finch", "finches"], "medium_ground_finch", "natural_selection"],
      [["thrush", "thrushes"], "american_robin", "bird_migration"],
      [["cat", "cats"], "cat", undefined],
      [["flea", "fleas"], "cat_flea", undefined],
    ] as const) {
      for (const name of names) {
        const got = await order(name);
        assert.equal(got[0], species, name);
        if (holds !== undefined) {
          assert.ok(got.indexOf(holds) > got.indexOf(species), name);
        }
      }
    }
  });

  void test("where a cell's energy comes from is respiration, with ATP near; what ATP is, is ATP; and a plant's is light", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string) => both.search(query, { limit: 8 });
    for (const query of [
      "how do cells make energy",
      "where do cells get energy",
      "how do cells make ATP",
    ]) {
      const all = await found(query);
      assert.equal(all[0]?.name, "cellular_respiration", query);
      const atp = all.find((c) => c.name === "atp");
      assert.ok(atp !== undefined && all[0].score - atp.score < 1, query);
    }
    for (const [query, name] of [
      ["what do mitochondria do", "cellular_respiration"],
      ["energy from food", "cellular_respiration"],
      ["how do cells get energy from food", "cellular_respiration"],
      ["how does food give us energy", "cellular_respiration"],
      ["Where does my food go after I eat it?", "digestion"],
      ["what is ATP", "atp"],
      ["how does ATP give cells energy", "atp"],
      ["how is ATP recharged", "atp"],
      ["how is ATP made", "cellular_respiration"],
      ["how is energy made", "cellular_respiration"],
      ["how is sugar made", "photosynthesis"],
      ["how do plants make sugar", "photosynthesis"],
      ["insulin and sugar", "insulin_uptake"],
      // What insulin does is seen at a cell, and the balance in the body.
      ["insulin", "insulin_uptake"],
      ["what does insulin do", "insulin_uptake"],
      ["how does insulin work", "insulin_uptake"],
      ["where does insulin come from", "insulin_uptake"],
      ["type 1 diabetes", "insulin_uptake"],
      ["type 2 diabetes", "insulin_uptake"],
      ["insulin resistance", "insulin_uptake"],
      ["high blood sugar", "insulin_uptake"],
      ["hyperglycemia", "insulin_uptake"],
      [
        "why is there too much sugar in the blood in diabetes",
        "insulin_uptake",
      ],
      ["how does diabetes affect blood sugar", "insulin_uptake"],
      ["blood sugar", "blood_sugar_balance"],
      ["low blood sugar", "blood_sugar_balance"],
      ["hypoglycemia", "blood_sugar_balance"],
      ["how is blood sugar controlled", "blood_sugar_balance"],
      ["insulin and glucagon", "blood_sugar_balance"],
      ["glucagon", "blood_sugar_balance"],
      ["negative feedback", "blood_sugar_balance"],
      ["homeostasis", "blood_sugar_balance"],
      // What a test finds in blood is not what blood, its cells or
      // diabetes are.
      ["A1C", "a1c_test"],
      ["what does HbA1c mean", "a1c_test"],
      ["glycated hemoglobin", "a1c_test"],
      ["what is prediabetes", "a1c_test"],
      ["average blood sugar", "a1c_test"],
      ["diabetes", "insulin_uptake"],
      ["what is a normal blood sugar", "blood_sugar_balance"],
      ["red blood cell", "red_blood_cell"],
      ["how long do red blood cells live", "red_blood_cell"],
      // Hemoglobin's curve is not what hemoglobin, blood or a lung is.
      ["oxygen dissociation curve", "oxygen_dissociation_curve"],
      ["Bohr effect", "oxygen_dissociation_curve"],
      ["what does myoglobin do", "oxygen_dissociation_curve"],
      ["cooperative binding", "oxygen_dissociation_curve"],
      ["oxygen saturation", "oxygen_dissociation_curve"],
      // Blood pressure is what it pushes on and wears, and none of them is it.
      ["what is high blood pressure?", "high_blood_pressure"],
      ["blood pressure", "high_blood_pressure"],
      ["hypertension", "high_blood_pressure"],
      ["systolic and diastolic", "high_blood_pressure"],
      ["arteries", "arteries"],
      ["clogged arteries", "atherosclerosis"],
      ["heart", "heart"],
      ["how does the heart work", "heart_inside"],
      ["heartbeat", "beating_heart"],
      ["stroke", "stroke"],
      ["kidney", "kidneys"],
      ["how does the kidney filter blood", "renal_corpuscle"],
      ["retina", "retina"],
      ["body", "arteries_veins"],
      // Nor is fatty liver disease what the liver, its lobule or hepatitis is.
      ["fatty liver disease", "fatty_liver"],
      ["MASLD", "fatty_liver"],
      ["NAFLD", "fatty_liver"],
      ["MASH", "fatty_liver"],
      ["NASH", "fatty_liver"],
      ["cirrhosis", "fatty_liver"],
      ["liver", "liver"],
      ["what does the liver do", "liver"],
      ["how does the liver work", "liver"],
      ["how does fatty liver disease work", "fatty_liver"],
      ["whole liver", "liver"],
      ["liver lobule", "liver_lobule"],
      ["liver cells", "liver_lobule"],
      ["hepatitis", "liver_segments_back"],
      // IVF is not fertilization, an embryo, the womb or a pregnancy.
      ["IVF", "ivf"],
      ["in vitro fertilization", "ivf"],
      ["embryo transfer", "ivf"],
      ["fertilization", "apple"],
      ["embryo", "baby_in_womb"],
      ["ovary", "female_reproductive_side"],
      ["uterus", "uterus_inside"],
      ["pregnancy", "baby_in_womb"],
      ["how is a baby made", "baby_in_womb"],
      ["why do we get shots", "vaccination"],
      // A migraine is not the brain, sight, the visual cortex or a stroke.
      ["migraine", "migraine"],
      ["migraine aura", "migraine"],
      ["trigeminal nerve", "migraine"],
      ["brain", "brain_base"],
      ["vision", "retina"],
      ["visual cortex", "brain_areas"],
      ["stroke", "stroke"],
      // Asked in fear, perhaps, so of a person's lung and no dog's.
      ["why a clot in the lung can kill you", "pulmonary_embolism"],
      ["is a blood clot in my lung dangerous", "pulmonary_embolism"],
      ["hypothalamus", "brain_inside"],
      // Drawn at its size and in its place before one that enlarges it,
      // which shows what it does.
      ["where the pituitary gland is", "brain_inside"],
      ["pituitary gland", "brain_inside"],
      ["what does the pituitary gland do", "stress_hormones"],
      // A nerve's signals are what a neuron carries along its axon.
      ["nerve signals", "neuron"],
      ["nerve impulse", "neuron"],
      // Sepsis is not an infection, a fever, inflammation, a white cell,
      // the blood pressure, a clot or the immune system.
      ["sepsis", "sepsis"],
      ["what is sepsis", "sepsis"],
      ["septic shock", "sepsis"],
      ["capillary leak", "sepsis"],
      ["infection", "herd_immunity"],
      ["fever", "fever"],
      ["inflammation", "fatty_liver"],
      ["white blood cells", "lymphocyte"],
      ["blood pressure", "high_blood_pressure"],
      ["blood clot", "blood_clot"],
      ["immune system", "immune_response"],
      ["blood vessels", "arteries"],
      // Nor is osteoporosis what a bone, the skeleton or a bone's healing is.
      ["osteoporosis", "osteoporosis"],
      ["osteopenia", "osteoporosis"],
      ["bone density", "osteoporosis"],
      ["bone loss", "osteoporosis"],
      ["DXA scan", "osteoporosis"],
      ["bone", "skeleton"],
      ["skeleton", "skeleton"],
      ["how do bones heal", "ear_inside"],
      ["what are bones made of", "ear_inside"],
      // A pacemaker is not the heart's own wiring, a beat or an ECG.
      ["pacemaker", "pacemaker"],
      ["artificial pacemaker", "pacemaker"],
      ["what does a pacemaker do", "pacemaker"],
      ["sinus node", "heart_conduction"],
      ["AV node", "heart_conduction"],
      ["heart conduction", "heart_conduction"],
      ["natural pacemaker", "heart_conduction"],
      ["the heart's natural pacemaker", "heart_conduction"],
      ["arrhythmia", "heart_conduction"],
      ["heart block", "heart_conduction"],
      ["how does the heart beat", "beating_heart"],
      ["heart chambers", "heart_chambers"],
      ["upper chambers of the heart", "beating_heart"],
      ["wait", "cell_cycle"],
      // A colonoscopy is not the bowel it goes round, nor its cancer.
      ["colonoscopy", "colonoscopy"],
      ["what happens during a colonoscopy", "colonoscopy"],
      ["colon", "intestines"],
      ["large intestine", "intestines"],
      ["intestines", "intestines"],
      ["small intestine", "intestines"],
      ["how does poop move through the intestines", "digestion"],
      ["digestive system", "digestive_system"],
      ["appendix", "digestive"],
      ["rectum", "digestive"],
      ["colon cancer", "intestines"],
      ["bowel cancer", "cancer"],
      ["coral polyp", "mountainous_star_coral"],
      ["loop", "blood_sugar_balance"],
      // Radiation therapy is not a cancer, nor what else is done for one,
      // nor DNA, an X-ray or a scan.
      ["radiation therapy", "radiation_therapy"],
      ["how does radiotherapy work", "radiation_therapy"],
      ["does radiation therapy hurt", "radiation_therapy"],
      ["cancer", "cancer"],
      ["tumor", "cancer"],
      ["radiation treatment", "radiation_therapy"],
      ["how do cells repair DNA", "dna"],
      ["X-ray", "mri_scanner"],
      ["CT scan", "mri_scanner"],
      ["why a CT scan gives a dose of radiation", "mri_scanner"],
      ["chemotherapy", "chemotherapy"],
      ["immunotherapy", "immunotherapy"],
      ["adaptive radiation", "cambrian_explosion"],
      // How a memory is stored is not the brain, nor its parts, nor sleep,
      // nor what the immune system remembers.
      ["memory", "memory"],
      ["where are memories stored", "memory"],
      ["long-term memory", "memory"],
      ["synaptic plasticity", "memory"],
      ["brain", "brain_base"],
      ["hippocampus", "brain_deep"],
      ["neuron", "neuron"],
      ["synapse", "synapse"],
      ["neurotransmitter", "synapse"],
      ["sleep", "sleep_stages"],
      ["why do we sleep", "sleep_stages"],
      // Sleep apnea takes its own names, snoring, CPAP and breath that stops
      // in sleep, and leaves sleep, the throat and breathing where they were.
      ["what is sleep apnea", "sleep_apnea"],
      ["sleep apnoea", "sleep_apnea"],
      ["why do I snore", "sleep_apnea"],
      ["how does a CPAP machine work", "sleep_apnea"],
      ["what is central sleep apnea", "sleep_apnea"],
      ["why do I stop breathing in my sleep", "sleep_apnea"],
      ["what happens in my brain while I sleep", "sleep_stages"],
      ["deep sleep", "sleep_stages"],
      ["throat", "throat_inside"],
      ["soft palate", "throat_inside"],
      ["tongue", "throat_side"],
      ["how breathing works", "gas_exchange"],
      ["airway", "airways"],
      ["Alzheimer's disease", "alzheimers_disease"],
      ["immune memory", "vaccination"],
      ["memory T cells", "immune_response"],
      // Why a fuller heart squeezes harder is not what a heart, its beat or
      // its muscle is, nor a stroke.
      ["Frank-Starling mechanism", "frank_starling"],
      ["preload", "frank_starling"],
      ["why does the heart pump harder when it fills more", "frank_starling"],
      ["heart", "heart"],
      ["beating heart", "beating_heart"],
      ["how does the heart beat", "beating_heart"],
      ["heart failure", "heart_chambers"],
      ["stroke", "stroke"],
      // What a heartbeat sends out is named with a condition's word, and is
      // no stroke.
      ["stroke volume", "frank_starling"],
      ["What is stroke volume?", "frank_starling"],
      ["blood pressure", "high_blood_pressure"],
      ["why does taking more medicine make it work more", "antihistamine"],
      // How a tooth decays takes decay, cavities, fluoride and the film on
      // teeth, and leaves the teeth, the tooth and its layers, toothache,
      // the root canal, baby teeth, the acids and the arteries' plaque.
      ["How does a tooth decay?", "tooth_decay"],
      ["why does sugar rot teeth", "tooth_decay"],
      ["how do cavities form", "tooth_decay"],
      ["cavity", "tooth_decay"],
      ["cavities", "tooth_decay"],
      ["tooth decay", "tooth_decay"],
      ["dental caries", "tooth_decay"],
      ["can a cavity heal", "tooth_decay"],
      ["fluoride", "tooth_decay"],
      ["what does fluoride do", "tooth_decay"],
      ["dental plaque", "tooth_decay"],
      ["demineralization", "tooth_decay"],
      ["Streptococcus mutans", "tooth_decay"],
      ["Stephan curve", "tooth_decay"],
      ["teeth", "teeth"],
      ["tooth", "tooth_inside"],
      ["enamel", "tooth_inside"],
      ["dentin", "tooth_inside"],
      ["root canal", "tooth_inside"],
      ["tooth abscess", "tooth_inside"],
      ["toothache", "teeth_lower"],
      ["why does a tooth hurt", "tooth_inside"],
      ["gum disease", "throat_inside"],
      ["baby teeth", "baby_teeth"],
      ["lactic acid", "fermentation"],
      // Acids have a lesson of their own, with the stomach's next after it.
      ["acid", "reactions"],
      ["nucleic acid", "dna"],
      ["plaque", "atherosclerosis"],
      // Eczema takes its own names, and the skin's barrier, and leaves the
      // skin and its layers, itch, allergy, and other rashes to what they find.
      ["what is eczema?", "eczema"],
      ["eczema", "eczema"],
      ["atopic dermatitis", "eczema"],
      ["why does eczema itch?", "eczema"],
      ["is eczema contagious?", "eczema"],
      ["eczema on dark skin", "eczema"],
      ["eczema in babies", "eczema"],
      ["filaggrin", "eczema"],
      ["skin barrier", "eczema"],
      ["skin", "skin_layers"],
      ["layers of the skin", "skin_layers"],
      ["skin rash", "skin_layers"],
      ["dermatitis herpetiformis", "celiac_disease"],
      ["itchy skin", "skin_layers"],
      ["psoriasis", "skin_layers"],
      ["acne", "skin_layers"],
      ["itch", "allergy"],
      ["why do I itch", "allergy"],
      ["hives", "allergy"],
      ["allergy", "allergy"],
      // The cladogram takes the tree of life by its names, and leaves trees,
      // families, evolution, fossils, DNA and every animal where they were.
      ["phylogenetic tree", "cladogram"],
      ["how to read a phylogenetic tree", "cladogram"],
      ["what is the tree of life?", "cladogram"],
      ["cladogram", "cladogram"],
      ["phylogeny", "cladogram"],
      ["evolutionary tree", "cladogram"],
      ["clade", "cladogram"],
      ["is a fish a real group", "cladogram"],
      ["are mushrooms closer to animals or plants", "cladogram"],
      ["tree", "english_oak"],
      ["family tree", "english_oak"],
      ["common ancestor", "homologous_limbs"],
      ["evolution", "eye_evolution"],
      ["fossil", "rock_cycle"],
      ["history of life", "mass_extinctions"],
      ["history of life on earth", "mass_extinctions"],
      ["DNA", "dna"],
      ["chimpanzee", "chimpanzee"],
      ["whale", "blue_whale"],
      // Genetic drift takes change by luck and the Hardy-Weinberg square, and
      // leaves evolution, selection, species, inheritance and genes.
      ["genetic drift", "genetic_drift"],
      ["what is genetic drift", "genetic_drift"],
      ["founder effect", "genetic_drift"],
      ["population bottleneck", "genetic_drift"],
      ["Hardy-Weinberg", "genetic_drift"],
      ["Hardy-Weinberg equilibrium", "genetic_drift"],
      ["allele frequency", "genetic_drift"],
      ["gene pool", "genetic_drift"],
      ["why do small populations lose genetic diversity", "genetic_drift"],
      ["natural selection", "natural_selection"],
      ["survival of the fittest", "natural_selection"],
      ["Darwin's finches", "natural_selection"],
      ["speciation", "speciation"],
      ["inheritance", "inheritance"],
      ["Punnett square", "inheritance"],
      ["alleles", "inheritance"],
      ["gene", "dna"],
      ["beetle", "stag_beetle"],
      ["island", "coral_reef"],
      ["fruit fly", "fruit_fly"],
      // Biomes takes ecosystems, biomes and biodiversity, and leaves food webs,
      // reefs, the savanna, the forest, the desert and a pond's animals.
      ["what is an ecosystem", "biomes"],
      ["ecosystem", "biomes"],
      ["biome", "biomes"],
      ["what are the world's biomes", "biomes"],
      ["biodiversity", "biomes"],
      ["how many species are there", "biomes"],
      ["taiga", "biomes"],
      ["tundra", "biomes"],
      ["grassland", "biomes"],
      ["ocean", "biomes"],
      ["ocean zones", "biomes"],
      ["food web", "food_web"],
      ["savanna", "food_web"],
      ["coral reef", "coral_reef"],
      ["forest", "ecological_succession"],
      ["desert", "desert_locust"],
      ["pond", "north_american_beaver"],
      ["tree", "english_oak"],
      ["extinction", "mass_extinctions"],
      // Concussion takes its own names and a knock to the head, and leaves the
      // brain, the skull, headache, memory, stroke and scans where they were.
      ["what is a concussion?", "concussion"],
      ["concussion", "concussion"],
      ["mild traumatic brain injury", "concussion"],
      ["hit on the head", "concussion"],
      ["bump on the head", "concussion"],
      ["can you have a concussion without passing out", "concussion"],
      ["how long does a concussion last", "concussion"],
      ["second impact syndrome", "concussion"],
      ["CTE", "concussion"],
      ["skull", "skull"],
      ["headache", "migraine"],
      ["why do I have a headache", "migraine"],
      ["stroke", "stroke"],
      ["memory", "memory"],
      ["what does the fluid around the brain do", "ventricles_front"],
      ["brain scan", "stroke"],
      ["CT scan", "mri_scanner"],
      // Pneumonia takes its own names, and leaves the lungs, breathing and the
      // air sacs, what treats and prevents it, and infection by itself.
      ["what is pneumonia?", "pneumonia"],
      ["pneumonia", "pneumonia"],
      ["what does pneumonia do to the lungs?", "pneumonia"],
      ["why does pneumonia make it hard to breathe?", "pneumonia"],
      ["what causes pneumonia", "pneumonia"],
      ["pneumonia x-ray", "pneumonia"],
      ["chest x-ray", "pneumonia"],
      ["x-ray", "mri_scanner"],
      ["lobar pneumonia", "pneumonia"],
      ["viral pneumonia", "pneumonia"],
      ["lung infection", "pneumonia"],
      ["lungs", "lungs"],
      ["breathing", "chest_inside"],
      ["hard to breathe", "throat_inside"],
      ["alveoli", "gas_exchange"],
      ["air sacs", "airway_wall"],
      ["oxygen", "great_oxidation"],
      ["cough", "cough"],
      ["antibiotics", "antibiotic"],
      ["bronchitis", "airway_wall"],
      ["infection", "herd_immunity"],
      // Iron in the body takes "iron" by its title, and leaves the rocks
      // that oxygen rusted, how a cell takes iron in, and the blood's own.
      ["What is anemia?", "iron_deficiency"],
      ["anemia", "iron_deficiency"],
      ["iron deficiency", "iron_deficiency"],
      ["iron deficiency anemia", "iron_deficiency"],
      ["low iron", "iron_deficiency"],
      ["ferritin", "iron_deficiency"],
      ["hepcidin", "iron_deficiency"],
      ["transferrin saturation", "iron_deficiency"],
      ["what does iron do in the body", "iron_deficiency"],
      ["why does low iron make you tired", "iron_deficiency"],
      ["iron", "iron_deficiency"],
      ["banded iron formation", "great_oxidation"],
      ["great oxidation event", "great_oxidation"],
      ["iron deficiency in plants", "zucchini"],
      ["sickle cell", "sickle_cell"],
      ["why does malaria cause anemia", "plasmodium_falciparum"],
      ["bone marrow", "cancer"],
      // Why the heart is on the left takes the question, the names for organs
      // that lie the other way around, and the embryo's flow, and leaves the
      // heart and its sides, the organs, cilia at work and the embryo.
      [
        "Why is the heart on the left and the body asymmetrical?",
        "left_right_asymmetry",
      ],
      ["why is the heart on the left", "left_right_asymmetry"],
      ["situs inversus", "left_right_asymmetry"],
      ["left-right asymmetry", "left_right_asymmetry"],
      ["heterotaxy", "left_right_asymmetry"],
      ["dextrocardia", "left_right_asymmetry"],
      ["primary ciliary dyskinesia", "left_right_asymmetry"],
      ["Kartagener syndrome", "left_right_asymmetry"],
      ["nodal flow", "left_right_asymmetry"],
      ["Nodal", "left_right_asymmetry"],
      ["bilateral symmetry", "left_right_asymmetry"],
      ["body symmetry", "left_right_asymmetry"],
      ["mirror image", "left_right_asymmetry"],
      ["heart looping", "left_right_asymmetry"],
      ["how does an embryo tell left from right", "left_right_asymmetry"],
      ["heart", "heart"],
      ["heart left side", "heart_left_side"],
      ["why is my heart on the left side", "heart"],
      ["heart defects", "heart"],
      ["beating heart", "beating_heart"],
      ["cilia", "paramecium"],
      ["what do cilia do", "paramecium"],
      ["gastrulation", "gastrulation"],
      ["primitive streak", "gastrulation"],
      ["embryo", "baby_in_womb"],
      ["how does an embryo develop", "baby_in_womb"],
      ["lungs", "lungs"],
      ["lung lobes", "lungs_inside"],
      ["liver", "liver"],
      ["stomach", "stomach"],
      ["spleen", "pancreas"],
      ["embryonic node", "placenta"],
      ["body", "arteries_veins"],
      ["why does milk upset some people's stomachs", "lactase"],
      // Fermentation takes lactic acid, which it draws being made, and
      // anaerobic respiration, which it draws beside itself, and leaves
      // respiration, glycolysis, yeast, sore muscles and the stomach's acid.
      ["How does fermentation work?", "fermentation"],
      ["fermentation", "fermentation"],
      ["lactic acid", "fermentation"],
      ["lactic acid fermentation", "fermentation"],
      ["alcoholic fermentation", "fermentation"],
      ["anaerobic respiration", "fermentation"],
      ["how does yeast make bread rise", "fermentation"],
      ["why does dough rise", "fermentation"],
      ["fermented food", "fermentation"],
      ["why does bread go moldy", "black_bread_mold"],
      ["bread", "black_bread_mold"],
      ["sauerkraut", "fermentation"],
      ["yogurt", "fermentation"],
      ["ethanol", "fermentation"],
      ["cellular respiration", "cellular_respiration"],
      ["aerobic respiration", "cellular_respiration"],
      ["electron transport chain", "cellular_respiration"],
      ["glycolysis", "gluconeogenesis"],
      ["Cori cycle", "gluconeogenesis"],
      ["yeast", "budding_yeast"],
      ["budding yeast", "budding_yeast"],
      ["baker's yeast", "budding_yeast"],
      ["muscle soreness", "muscle_repair"],
      ["does lactic acid make your muscles sore", "muscle_repair"],
      ["lactate soreness", "muscle_repair"],
      ["stomach acid", "stomach_acid"],
      ["carbon dioxide", "photosynthesis"],
      // The gut and the brain takes the ways between them, and what makes a
      // person hungry or full, and leaves the nerve, digestion, the gut's
      // parts, the brain and the microbes.
      ["How does the gut talk to the brain?", "gut_brain_axis"],
      ["gut-brain axis", "gut_brain_axis"],
      ["enteric nervous system", "gut_brain_axis"],
      ["second brain", "gut_brain_axis"],
      ["serotonin", "gut_brain_axis"],
      ["hunger", "gut_brain_axis"],
      ["why do I feel full", "gut_brain_axis"],
      ["ghrelin", "gut_brain_axis"],
      ["cholecystokinin", "gut_brain_axis"],
      ["gut hormones", "gut_brain_axis"],
      ["myenteric plexus", "gut_brain_axis"],
      ["vagus nerve", "vagus_nerves"],
      ["what does the vagus nerve do", "vagus_nerves"],
      ["nervous system", "nervous_system"],
      ["autonomic nervous system", "nervous_system"],
      ["digestion", "digestion"],
      ["digestive system", "digestive_system"],
      ["peristalsis", "digestive_system"],
      ["stomach acid", "stomach_acid"],
      ["brain", "brain_base"],
      ["neuron", "neuron"],
      // Atrial fibrillation takes the uneven beat, and leaves the heart, its
      // usual beat, its wiring, the pacemaker, the lungs' veins and the clot.
      ["What is atrial fibrillation?", "atrial_fibrillation"],
      ["what is AFib?", "atrial_fibrillation"],
      ["AF", "atrial_fibrillation"],
      ["why does my heart beat irregularly?", "atrial_fibrillation"],
      ["why does my heart beat unevenly?", "atrial_fibrillation"],
      ["irregular heartbeat", "atrial_fibrillation"],
      ["what causes atrial fibrillation", "atrial_fibrillation"],
      ["P wave", "atrial_fibrillation"],
      ["left atrial appendage", "atrial_fibrillation"],
      ["heart", "heart"],
      ["heartbeat", "beating_heart"],
      ["pacemaker", "pacemaker"],
      ["sinus node", "heart_conduction"],
      ["AV node", "heart_conduction"],
      ["arrhythmia", "heart_conduction"],
      ["pulmonary vein", "pulmonary_vessels"],
      ["blood clot", "blood_clot"],
      // Autoimmune disease takes the attack on the body itself, and leaves the
      // immune system, its cells, and the diseases drawn on their own.
      ["What is an autoimmune disease?", "autoimmune_disease"],
      ["why does the immune system attack the body?", "autoimmune_disease"],
      ["autoimmune", "autoimmune_disease"],
      ["autoimmunity", "autoimmune_disease"],
      ["autoantibodies", "autoimmune_disease"],
      [
        "why are autoimmune diseases more common in women",
        "autoimmune_disease",
      ],
      ["lupus", "autoimmune_disease"],
      ["Graves' disease", "autoimmune_disease"],
      ["Hashimoto's disease", "autoimmune_disease"],
      ["Canis lupus", "gray_wolf"],
      // Celiac disease takes its own names and gluten, which it shows the
      // grains of, and leaves the gut, villi, wheat, bread, allergies and the
      // artery of the same name where they were.
      ["what is celiac disease?", "celiac_disease"],
      ["coeliac disease", "celiac_disease"],
      ["gluten", "celiac_disease"],
      ["what does gluten do to the gut", "celiac_disease"],
      ["gluten sensitivity", "celiac_disease"],
      ["are oats gluten free", "celiac_disease"],
      ["small intestine", "intestines"],
      ["villi", "placenta_exchange"],
      ["intestinal lining", "intestinal_villus"],
      ["wheat", "common_wheat"],
      ["wheat allergy", "allergy"],
      ["food allergy", "allergy"],
      ["why does bread rise", "fermentation"],
      ["celiac trunk", "abdominal_arteries"],
      ["immune system", "immune_response"],
      ["regulatory T cells", "autoimmune_disease"],
      ["killer T cell", "killer_t_cell"],
      ["T cell", "lymphocyte"],
      ["type 1 diabetes", "insulin_uptake"],
      ["rheumatoid arthritis", "rheumatoid_arthritis"],
      ["thyroid", "thyroid_gland"],
      ["thymus", "thymus"],
      // A stroke takes its two kinds, its signs, its care and the TIA, and
      // leaves the brain and its arteries, the arteries' plaque, the clot,
      // the headache and the heart's rhythm where they were.
      ["What happens in a stroke?", "stroke"],
      ["ischemic stroke", "stroke"],
      ["hemorrhagic stroke", "stroke"],
      ["brain bleed", "stroke"],
      ["TIA", "stroke"],
      ["mini-stroke", "stroke"],
      ["signs of a stroke", "stroke"],
      ["why does a stroke affect one side of the body", "stroke"],
      ["thrombectomy", "stroke"],
      ["stroke recovery", "stroke"],
      ["brain arteries", "brain_arteries"],
      ["circle of Willis", "brain_arteries"],
      ["plaque", "atherosclerosis"],
      ["heart attack", "atherosclerosis"],
      ["carotid artery stenosis", "atherosclerosis"],
      ["blood clot", "blood_clot"],
      ["headache", "migraine"],
      ["CT scan", "mri_scanner"],
      ["fast", "ketosis"],
      // Multiple sclerosis takes the disease and the loss of myelin, and leaves
      // the nerve cell, its myelin and its signal where they were.
      ["What happens in multiple sclerosis?", "multiple_sclerosis"],
      ["multiple sclerosis", "multiple_sclerosis"],
      ["MS disease", "multiple_sclerosis"],
      ["demyelination", "multiple_sclerosis"],
      ["demyelinating disease", "multiple_sclerosis"],
      ["relapsing-remitting MS", "multiple_sclerosis"],
      ["why do MS symptoms come and go", "multiple_sclerosis"],
      ["myelin", "neuron"],
      ["nerve signal", "neuron"],
      // Cystic fibrosis takes the disease, CFTR and its changes, and leaves
      // mucus, the lungs, sweat, the pancreas and carriers where they were.
      ["What is cystic fibrosis?", "cystic_fibrosis"],
      ["cystic fibrosis", "cystic_fibrosis"],
      ["CFTR", "cystic_fibrosis"],
      ["F508del", "cystic_fibrosis"],
      ["what do CFTR modulators do", "cystic_fibrosis"],
      ["how is cystic fibrosis inherited", "cystic_fibrosis"],
      ["mucus", "airway_wall"],
      ["sweat gland", "skin_layers"],
      ["genetic carrier", "inheritance"],
      ["chloride channel", "cell_membrane"],
      // Ketosis takes fasting and the burning of fat, and leaves diabetes,
      // insulin, blood sugar, the liver and its fat, and hunger where they were.
      ["What is ketosis, and is it the same as ketoacidosis?", "ketosis"],
      ["ketosis", "ketosis"],
      ["ketones", "ketosis"],
      ["ketone bodies", "ketosis"],
      ["ketogenic diet", "ketosis"],
      ["keto diet", "ketosis"],
      ["ketoacidosis", "ketosis"],
      ["diabetic ketoacidosis", "ketosis"],
      ["fat burning", "ketosis"],
      ["what happens when you fast", "ketosis"],
      ["fasting", "ketosis"],
      ["starvation", "ketosis"],
      ["fatty liver", "fatty_liver"],
      // The kidney stone takes stones and their pain, and leaves the kidney,
      // its tubes, urine and what makes it where they were.
      ["How do kidney stones form and pass?", "kidney_stone"],
      ["kidney stone", "kidney_stone"],
      ["kidney stones", "kidney_stone"],
      ["why do kidney stones hurt", "kidney_stone"],
      ["renal colic", "kidney_stone"],
      ["nephrolithiasis", "kidney_stone"],
      ["ureteral stone", "kidney_stone"],
      ["calcium oxalate", "kidney_stone"],
      ["Randall's plaque", "kidney_stone"],
      ["kidney", "kidneys"],
      ["kidneys", "kidneys"],
      ["ureter", "kidneys"],
      ["inside the kidney", "kidney_inside"],
      ["urine", "kidney_inside"],
      ["how is urine made", "kidney_inside"],
      ["renal papilla", "kidney_inside"],
      ["bladder", "urinary_tract_side"],
      ["how does urine get to the bladder", "urinary_tract_side"],
      ["nephron", "nephron"],
      ["dialysis", "dialysis"],
      // Gallstones take their own names, and what the gallbladder does, and
      // leave the gallbladder, the ducts, the organs beside it, bile and
      // cholesterol, and the other stones, where they were.
      ["what are gallstones?", "gallstones"],
      ["gallstones", "gallstones"],
      ["why do gallstones hurt?", "gallstones"],
      ["what does the gallbladder do?", "gallstones"],
      ["gallbladder attack", "gallstones"],
      ["gallbladder removal", "gallstones"],
      ["inflamed gallbladder", "gallstones"],
      ["blocked bile duct", "gallstones"],
      ["gallbladder", "bile_ducts"],
      ["where is the gallbladder", "bile_ducts"],
      ["bile duct", "bile_ducts"],
      ["liver", "liver"],
      ["pancreas", "pancreas"],
      ["bile", "digestive_enzymes"],
      ["kidney stone", "kidney_stone"],
      ["cholesterol", "atherosclerosis"],
      // Appendicitis takes its own names, a burst appendix and the pain that
      // moves, and leaves the appendix, the bowel, belly pain, pain and
      // antibiotics where they were.
      ["what is appendicitis?", "appendicitis"],
      ["why does appendix pain move?", "appendicitis"],
      ["burst appendix", "appendicitis"],
      ["ruptured appendix", "appendicitis"],
      ["appendectomy", "appendicitis"],
      ["appendix removal", "appendicitis"],
      ["can appendicitis be treated without surgery", "appendicitis"],
      ["what is the appendix", "digestive"],
      ["where is the appendix", "digestive"],
      ["belly pain", "abdominal_muscles"],
      ["why my belly hurts", "abdominal_muscles"],
      ["stomach pain", "stomach"],
      ["referred pain", "reflex_arc"],
      ["abscess", "tooth_inside"],
      ["how does the body use antibiotics", "antibiotic"],
      ["calcium", "synapse"],
      // Endocytosis takes the vesicles and the receptor's trip, and leaves
      // cholesterol, eating, letting go and the cell's parts where they were.
      ["How does receptor-mediated endocytosis work", "endocytosis"],
      ["endocytosis", "endocytosis"],
      ["clathrin-coated pit", "endocytosis"],
      ["dynamin", "endocytosis"],
      ["vesicle", "endocytosis"],
      ["endosome", "endocytosis"],
      ["LDL receptor", "endocytosis"],
      ["familial hypercholesterolemia", "endocytosis"],
      ["transferrin", "endocytosis"],
      ["receptor recycling", "endocytosis"],
      ["cholesterol", "atherosclerosis"],
      ["high cholesterol", "atherosclerosis"],
      ["LDL", "atherosclerosis"],
      ["phagocytosis", "amoeba"],
      ["how do cells eat", "amoeba"],
      ["exocytosis", "synapse"],
      ["synaptic vesicle", "synapse"],
      ["lysosome", "animal_cell"],
      ["cell membrane", "cell_membrane"],
      ["insulin receptor", "insulin_uptake"],
      ["receptor", "antihistamine"],
      // Gluconeogenesis takes glycolysis with it, and leaves glucose, ATP,
      // respiration and what blood sugar does where they were.
      ["gluconeogenesis", "gluconeogenesis"],
      ["glycolysis", "gluconeogenesis"],
      ["How does gluconeogenesis differ from glycolysis", "gluconeogenesis"],
      ["how does the liver make glucose", "gluconeogenesis"],
      ["making new glucose", "gluconeogenesis"],
      ["Cori cycle", "gluconeogenesis"],
      ["futile cycle", "gluconeogenesis"],
      ["hexokinase", "gluconeogenesis"],
      ["PEPCK", "gluconeogenesis"],
      ["glycerol", "gluconeogenesis"],
      ["glucose", "blood_sugar_balance"],
      ["blood sugar", "blood_sugar_balance"],
      ["glucagon", "blood_sugar_balance"],
      ["diabetes", "insulin_uptake"],
      ["glycogen", "insulin_uptake"],
      ["ATP", "atp"],
      ["how is ATP made", "cellular_respiration"],
      ["respiration", "cellular_respiration"],
      ["pyruvate", "cellular_respiration"],
      ["citric acid cycle", "cellular_respiration"],
      ["how is sugar made", "photosynthesis"],
      // Water going around has a drawing of its own, with each change in it
      // by name, and leaves the other cycles, a plant drinking or giving off
      // water, osmosis, the sea's animals and a beaver's dam where they were.
      ["water cycle", "water_cycle"],
      ["hydrologic cycle", "water_cycle"],
      ["evaporation", "water_cycle"],
      ["condensation", "water_cycle"],
      ["precipitation", "water_cycle"],
      ["groundwater", "water_cycle"],
      ["why does it rain", "water_cycle"],
      ["rain", "water_cycle"],
      ["cloud", "water_cycle"],
      ["river", "water_cycle"],
      ["how much water is on earth", "water_cycle"],
      ["carbon cycle", "carbon_cycle"],
      ["nitrogen cycle", "nitrogen_cycle"],
      ["how do plants drink", "raffles_pitcher_plant"],
      ["what is transpiration", "apple"],
      ["osmosis", "osmosis"],
      ["dam", "north_american_beaver"],
      ["sea", "nitrogen_cycle"],
      // Camouflage and mimicry has a drawing of its own, and leaves each of
      // its animals, selection in the finches and evolution where they were.
      ["mimicry", "mimicry"],
      ["what is camouflage", "mimicry"],
      ["camouflage", "mimicry"],
      ["how do animals hide", "mimicry"],
      ["warning colors", "mimicry"],
      ["viceroy", "mimicry"],
      ["peppered moth", "mimicry"],
      ["Batesian mimicry", "mimicry"],
      ["Müllerian mimicry", "mimicry"],
      ["countershading", "mimicry"],
      ["coral snake rhyme", "mimicry"],
      ["animals that change color", "mimicry"],
      ["how a chameleon changes color", "veiled_chameleon"],
      ["snake", "common_garter_snake"],
      ["octopus", "common_octopus"],
      ["how does an octopus change color", "common_octopus"],
      ["monarch butterfly", "monarch_butterfly"],
      ["chameleon", "veiled_chameleon"],
      ["cuttlefish", "common_cuttlefish"],
      ["tiger", "tiger"],
      ["wasp", "common_wasp"],
      ["natural selection", "natural_selection"],
      ["evolution", "eye_evolution"],
      // Living together, and pollination, have one drawing, and leave each
      // partner, and a flower, where they were.
      ["symbiosis", "symbiosis"],
      ["mutualism", "symbiosis"],
      ["commensalism", "symbiosis"],
      ["parasitism", "symbiosis"],
      ["symbiotic relationships", "symbiosis"],
      ["pollination", "symbiosis"],
      ["how does pollination work", "symbiosis"],
      ["how do flowers reproduce", "symbiosis"],
      ["are the bees dying out", "symbiosis"],
      ["Darwin's orchid", "symbiosis"],
      ["cleaner fish", "symbiosis"],
      ["whistling thorn", "symbiosis"],
      ["acacia", "symbiosis"],
      ["symbiosis between a fungus and an alga", "common_orange_lichen"],
      ["how ants carry heavy things", "red_wood_ant"],
      ["corn pollination", "maize"],
      ["bumblebee nest", "buff_tailed_bumblebee"],
      ["how do trees reproduce", "english_oak"],
      ["what gives skin its color", "skin_layers"],
      ["lichen", "common_orange_lichen"],
      ["clownfish", "clownfish"],
      ["clownfish and anemone", "clownfish"],
      ["bee", "western_honey_bee"],
      ["honey bee", "western_honey_bee"],
      ["bumblebee", "buff_tailed_bumblebee"],
      ["flower", "moth_orchid"],
      ["orchid", "moth_orchid"],
      ["coral reef", "coral_reef"],
      ["parasite", "plasmodium_falciparum"],
      ["ant", "red_wood_ant"],
      ["gut bacteria", "gut_microbiome"],
      // Who eats whom has a drawing of its own, and leaves each animal, the
      // cycles of matter and a spider's web where they were.
      ["food chain", "food_web"],
      ["food web", "food_web"],
      ["what is a food chain", "food_web"],
      ["trophic level", "food_web"],
      ["keystone species", "food_web"],
      ["energy pyramid", "food_web"],
      ["producers and consumers", "food_web"],
      ["what does an owl eat", "barn_owl"],
      ["what do lions eat", "lion"],
      ["sea otter", "sea_otter"],
      ["sea urchin", "purple_sea_urchin"],
      ["spider web", "european_garden_spider"],
      ["decomposition", "compost_heap"],
      // Sorting DNA by length in a gel has a drawing of its own, with what it
      // is used for, and leaves the blot, its proteins' gel, PCR, DNA itself
      // and plasmids where they were.
      ["gel electrophoresis", "gel_electrophoresis"],
      ["agarose gel", "gel_electrophoresis"],
      ["DNA ladder", "gel_electrophoresis"],
      // Alone it found the helix, which is only like one: a gel's is called
      // a ladder.
      ["ladder", "gel_electrophoresis"],
      ["how to read a gel", "gel_electrophoresis"],
      ["restriction enzyme", "gel_electrophoresis"],
      ["restriction digest", "gel_electrophoresis"],
      ["DNA fingerprinting", "gel_electrophoresis"],
      ["DNA profiling", "gel_electrophoresis"],
      ["short tandem repeat", "gel_electrophoresis"],
      ["western blot", "western_blot"],
      ["SDS-PAGE", "western_blot"],
      ["blot", "western_blot"],
      ["PCR", "pcr"],
      ["PCR test", "pcr"],
      // Of whose it is, as people ask for one, before a virus looked for.
      ["DNA test", "gel_electrophoresis"],
      ["paternity test", "gel_electrophoresis"],
      ["DNA", "dna"],
      ["plasmid", "e_coli"],
      ["how CRISPR cuts DNA", "dna"],
      ["enzyme", "enzyme_action"],
      // Why the year has seasons, where a torn knee was found, with the day,
      // the Sun's path and the rains; and a day of a cycle, a night's sleep,
      // the body's axes, leaves and the birds that go by day length stay.
      ["why do we have seasons", "seasons"],
      ["season", "seasons"],
      ["four seasons", "seasons"],
      ["summer", "seasons"],
      ["winter", "seasons"],
      ["why is it hot in summer", "seasons"],
      ["why are days longer in summer", "seasons"],
      ["earth's tilt", "seasons"],
      ["equinox", "seasons"],
      ["solstice", "seasons"],
      ["midnight sun", "seasons"],
      ["day length", "seasons"],
      ["sunrise", "seasons"],
      ["sun", "seasons"],
      ["monsoon", "seasons"],
      ["rainy season", "seasons"],
      ["how far away is the sun", "seasons"],
      ["spring", "common_field_grasshopper"],
      ["day", "menstrual_cycle"],
      ["night", "sleep_stages"],
      ["axis", "gut_brain_axis"],
      ["why do leaves change color", "dog_rose"],
      ["migration", "bird_migration"],
      ["how do birds know when to migrate", "bird_migration"],
      // The Moon, its eclipses and the tides, where a jellyfish and nothing
      // were found. The jellyfish keep their own, and so do a phase of
      // mitosis, a cycle that is as long as a month, and the Sun.
      ["moon", "moon"],
      ["phases of the moon", "moon"],
      ["why does the moon change shape", "moon"],
      ["full moon", "moon"],
      ["dark side of the moon", "moon"],
      ["how far away is the moon", "moon"],
      ["eclipse", "moon"],
      ["solar eclipse", "moon"],
      ["lunar eclipse", "moon"],
      ["blood moon", "moon"],
      ["tides", "moon"],
      ["tide", "moon"],
      ["high tide", "moon"],
      ["shadow", "moon"],
      ["how far away is the sun", "seasons"],
      ["moon jelly", "moon_jelly"],
      ["jellyfish", "lions_mane_jellyfish"],
      ["menstrual cycle and the moon", "menstrual_cycle"],
      ["coronavirus", "sars_cov_2"],
      ["What happens in each phase of mitosis?", "animal_cell"],
      ["month", "heartworm"],
      // The planets and what goes around the Sun with them, each by its name,
      // where most found nothing. The Sun, Earth, the Moon, a cloud
      // and a plant that shares a planet's name keep what they found.
      ["solar system", "solar_system"],
      ["planets", "solar_system"],
      ["planet", "solar_system"],
      ["mercury", "solar_system"],
      ["venus", "solar_system"],
      ["mars", "solar_system"],
      ["jupiter", "solar_system"],
      ["saturn", "solar_system"],
      ["uranus", "solar_system"],
      ["neptune", "solar_system"],
      ["pluto", "solar_system"],
      ["why is pluto not a planet", "solar_system"],
      ["retrograde", "solar_system"],
      ["do the planets line up", "solar_system"],
      ["how big is the sun", "solar_system"],
      ["comet", "solar_system"],
      ["asteroid", "solar_system"],
      ["asteroid belt", "solar_system"],
      ["red spot", "solar_system"],
      ["saturn's rings", "solar_system"],
      ["sun", "seasons"],
      ["earth", "solar_system"],
      ["how big is the earth", "solar_system"],
      ["what is inside the earth", "plate_tectonics"],
      ["layers of the earth", "plate_tectonics"],
      ["plates", "plate_tectonics"],
      ["how plates move", "plate_tectonics"],
      ["seasons", "seasons"],
      ["moon", "moon"],
      ["orbit", "seasons"],
      ["rings", "disk_inside"],
      ["cloud", "water_cycle"],
      ["venus flytrap", "venus_flytrap"],
      ["retrograde menstruation", "endometriosis"],
      ["what killed the dinosaurs", "stegosaurus"],
      // A star is one in the sky, and a sea star is asked for by its whole
      // name. What the Sun, helium, iron and a lung's hole found they keep.
      ["star", "stars"],
      ["stars", "stars"],
      ["why do stars shine", "stars"],
      ["life cycle of a star", "stars"],
      ["black hole", "stars"],
      ["black holes", "stars"],
      ["supernova", "stars"],
      ["red giant", "stars"],
      ["white dwarf", "stars"],
      ["neutron star", "stars"],
      ["nuclear fusion", "stars"],
      ["how long will the sun last", "stars"],
      ["how do stars die", "stars"],
      ["what are stars made of", "stars"],
      ["how brittle stars move", "common_brittle_star"],
      ["how do sea stars eat", "ochre_star"],
      ["can't see", "eye_inside"],
      ["end of life", "mass_extinctions"],
      // To the search this is "atoms", which has a drawing of its own, whose
      // last view answers it and hands over to the stars.
      ["where do atoms come from", "atoms"],
      ["where does gold come from", "stars"],
      ["event horizon", "stars"],
      ["gravitational waves", "stars"],
      ["night sky", "stars"],
      ["light year", "stars"],
      ["betelgeuse", "stars"],
      ["sirius", "stars"],
      ["sea star", "ochre_star"],
      ["starfish", "common_starfish"],
      ["dwarf planet", "solar_system"],
      ["helium", "mri_scanner"],
      ["carbon", "carbon_cycle"],
      // Why things move and fall, where most found nothing. The Moon, sleep, a
      // muscle, the blood and an apple keep what they found.
      ["gravity", "forces"],
      ["friction", "forces"],
      ["force", "forces"],
      ["forces", "forces"],
      ["newton's laws", "forces"],
      ["newton's first law", "forces"],
      ["laws of motion", "forces"],
      ["inertia", "forces"],
      ["acceleration", "forces"],
      ["speed and velocity", "forces"],
      ["momentum", "forces"],
      ["why do things fall", "forces"],
      ["mass and weight", "forces"],
      ["why do astronauts float", "forces"],
      ["free fall", "forces"],
      ["terminal velocity", "forces"],
      ["air resistance", "forces"],
      ["seat belt", "forces"],
      ["how do rockets work", "forces"],
      ["zero gravity", "forces"],
      ["falling asleep", "sleep_apnea"],
      ["muscle force", "muscles"],
      ["feather", "flight_feather"],
      ["whiplash", "cervical_spine"],
      ["antibiotic resistance", "antibiotic_resistance"],
      ["frank starling", "frank_starling"],
      ["kepler's laws", "solar_system"],
      ["swimmer's ear", "ear"],
      // Galaxies and the universe, where "galaxy" and "universe" found nothing
      // and "the big bang" a mention in the stars. A star, a black hole, the
      // planets, the Earth's story, a light year and milk are where they were.
      ["galaxy", "cosmos"],
      ["galaxies", "cosmos"],
      ["milky way", "cosmos"],
      ["andromeda", "cosmos"],
      ["the big bang", "cosmos"],
      ["big bang theory", "cosmos"],
      ["universe", "cosmos"],
      ["how big is the universe", "cosmos"],
      ["expansion of the universe", "cosmos"],
      ["redshift", "cosmos"],
      ["dark matter", "cosmos"],
      ["dark energy", "cosmos"],
      ["cosmic microwave background", "cosmos"],
      ["how old is the universe", "cosmos"],
      ["stars", "stars"],
      ["black hole", "stars"],
      ["light year", "stars"],
      ["how far is the nearest star", "stars"],
      ["supernova", "stars"],
      ["solar system", "solar_system"],
      ["milk", "lactase"],
      ["spider web", "european_garden_spider"],
      // Heat and the states of matter, where "states of matter" found the
      // brain. Evaporation outdoors is the water cycle's, and a fever, the
      // heart's conduction, a stroke and a cancer's radiation are where they
      // were.
      ["states of matter", "heat"],
      ["solid liquid gas", "heat"],
      ["melting", "heat"],
      ["boiling", "heat"],
      ["boiling point", "heat"],
      ["temperature", "heat"],
      ["heat", "heat"],
      ["heat transfer", "heat"],
      ["conduction", "heat"],
      ["convection", "heat"],
      ["why does ice float", "heat"],
      ["why does metal feel cold", "heat"],
      ["why do things cool down", "heat"],
      ["absolute zero", "heat"],
      ["thermometer", "heat"],
      ["entropy", "heat"],
      ["evaporation", "water_cycle"],
      ["fever", "fever"],
      ["burns", "plant_cell"],
      ["heart conduction", "heart_conduction"],
      ["heat stroke", "stroke"],
      ["radiation therapy", "radiation_therapy"],
      ["gas exchange", "gas_exchange"],
      ["compost", "compost_heap"],
      // Hunter and hunted rising and falling together: this, with a lynx in
      // it, for a predator of no kind named, where a hundred animals tied and
      // the alphabet gave a penguin. Each animal, the birds of prey, food
      // webs and the cycles of matter are where they were.
      ["predator and prey populations", "population_cycle"],
      ["predator and prey", "population_cycle"],
      ["why do predator and prey numbers go up and down", "population_cycle"],
      ["Lotka-Volterra", "population_cycle"],
      ["hare and lynx cycle", "population_cycle"],
      ["population cycle", "population_cycle"],
      ["boom and bust", "population_cycle"],
      // How one kind grows and what limits it has a drawing of its own, which
      // is what "population" asks for. Hunter and hunted, how a cell divides,
      // bacteria and their division, and growth elsewhere are where they were.
      ["population", "population_growth"],
      ["population growth", "population_growth"],
      ["how do populations grow", "population_growth"],
      ["exponential growth", "population_growth"],
      ["logistic growth", "population_growth"],
      ["carrying capacity", "population_growth"],
      ["doubling time", "population_growth"],
      ["overshoot", "population_growth"],
      ["population pyramid", "population_growth"],
      ["demographic transition", "population_growth"],
      ["world population", "population_growth"],
      ["birth rate", "population_growth"],
      ["r and K selection", "population_growth"],
      ["cell division", "animal_cell"],
      ["mitosis", "animal_cell"],
      ["binary fission", "e_coli"],
      ["bacteria", "e_coli"],
      ["how fast do bacteria multiply", "e_coli"],
      ["herd immunity", "herd_immunity"],
      ["natural selection", "natural_selection"],
      ["salmon", "atlantic_salmon"],
      ["elephant", "african_bush_elephant"],
      ["predator", "population_cycle"],
      ["prey", "bald_eagle"],
      ["raptors", "bald_eagle"],
      ["hunter", "food_web"],
      ["hare", "snowshoe_hare"],
      ["lynx", "canada_lynx"],
      ["rabbit", "rabbit"],
      ["cat", "cat"],
      ["cycle", "carbon_cycle"],
      // How electricity works found the electric eel, and a battery nothing.
      ["electricity", "electricity"],
      ["how does electricity work", "electricity"],
      ["electric current", "electricity"],
      ["voltage", "electricity"],
      ["resistance", "electricity"],
      ["Ohm's law", "electricity"],
      ["how does a battery work", "electricity"],
      ["battery", "electricity"],
      ["series and parallel circuits", "electricity"],
      ["static electricity", "electricity"],
      ["electric circuit", "electricity"],
      ["light bulb", "electricity"],
      ["power lines", "electricity"],
      ["electric shock", "electricity"],
      ["ocean current", "biomes"],
      ["what to do for an electric shock", "electricity"],
      ["nerve", "nervous_system"],
      ["how the heart's electrical system works", "heart_conduction"],
      ["antibiotic resistance", "antibiotic_resistance"],
      // Simple machines found dialysis, and a pulley a finger's tendons.
      ["simple machines", "simple_machines"],
      ["lever", "simple_machines"],
      ["pulley", "simple_machines"],
      ["inclined plane", "simple_machines"],
      ["wedge", "simple_machines"],
      ["screw", "simple_machines"],
      ["wheel and axle", "simple_machines"],
      ["gears", "simple_machines"],
      ["mechanical advantage", "simple_machines"],
      ["kinetic energy", "simple_machines"],
      ["potential energy", "simple_machines"],
      ["conservation of energy", "simple_machines"],
      ["power", "simple_machines"],
      ["pendulum", "simple_machines"],
      ["roller coaster", "simple_machines"],
      ["how do bicycle gears work", "simple_machines"],
      ["work", "simple_machines"],
      ["energy", "simple_machines"],
      ["elbow", "elbow"],
      ["finger tendons", "finger_tendons"],
      ["ATP", "atp"],
      ["cellular respiration", "cellular_respiration"],
      ["energy in food", "cellular_respiration"],
      ["food web", "food_web"],
      // Magnets found the hospital's scanner.
      ["magnet", "magnetism"],
      ["magnets", "magnetism"],
      ["how do magnets work", "magnetism"],
      ["magnetism", "magnetism"],
      ["magnetic field", "magnetism"],
      ["electromagnet", "magnetism"],
      ["motor", "magnetism"],
      ["electric motor", "magnetism"],
      ["how does an electric motor work", "magnetism"],
      ["generator", "magnetism"],
      ["compass", "magnetism"],
      ["electromagnetic induction", "magnetism"],
      ["why does a compass point north", "magnetism"],
      ["MRI", "mri_scanner"],
      ["bird migration", "bird_migration"],
      ["motor neuron", "neuron"],
      ["motor unit", "neuromuscular_junction"],
      ["motor cortex", "brain_areas"],
      ["motor protein", "cell_membrane"],
      ["wire", "pacemaker"],
      // Hurricane found nothing, and lightning a firefly.
      ["thunderstorm", "storms"],
      ["thunder", "storms"],
      ["storm", "storms"],
      ["lightning", "storms"],
      ["how does lightning form", "storms"],
      ["tornado", "storms"],
      ["how do tornadoes form", "storms"],
      ["hurricane", "storms"],
      ["how do hurricanes form", "storms"],
      ["typhoon", "storms"],
      ["storm surge", "storms"],
      ["eye of the storm", "storms"],
      ["cone of uncertainty", "storms"],
      ["what to do in a tornado", "storms"],
      ["cone", "volcano"],
      ["pine cone", "scots_pine"],
      ["firefly", "common_eastern_firefly"],
      ["electric charge", "electric_eel"],
      // The greenhouse effect found an antihistamine, and climate change
      // genetic drift. Where carbon goes, body heat and the carbon dioxide
      // that leaves take in are where they were.
      ["greenhouse effect", "climate_change"],
      ["how does the greenhouse effect work", "climate_change"],
      ["greenhouse gas", "climate_change"],
      ["greenhouse gases", "climate_change"],
      ["climate change", "climate_change"],
      ["what causes climate change", "climate_change"],
      ["is climate change caused by humans", "climate_change"],
      ["global warming", "climate_change"],
      ["climate", "climate_change"],
      ["sea level rise", "climate_change"],
      ["why is the sea level rising", "climate_change"],
      ["why is the earth getting warmer", "climate_change"],
      ["why is the earth warming", "climate_change"],
      ["earth's core", "plate_tectonics"],
      ["sea ice", "climate_change"],
      ["ice core", "climate_change"],
      ["Keeling curve", "climate_change"],
      ["global temperature", "climate_change"],
      ["climate sensitivity", "climate_change"],
      ["infrared", "climate_change"],
      ["ozone hole", "climate_change"],
      ["weather vs climate", "climate_change"],
      ["carbon cycle", "carbon_cycle"],
      ["carbon dioxide", "photosynthesis"],
      ["fossil fuels", "carbon_cycle"],
      ["succession", "ecological_succession"],
      ["sunlight", "euglena_gracilis"],
      ["carbon", "carbon_cycle"],
      ["feedback", "blood_sugar_balance"],
      ["why is down so warm", "down_feather"],
      ["why the flu changes every year", "influenza_a_virus"],
      ["genetic drift", "genetic_drift"],
      ["antihistamine", "antihistamine"],
      // How an epidemic goes through a crowd has a drawing of its own. Who a
      // germ can reach past the vaccinated, what a vaccine does, each virus
      // and a cancer's spread are where they were.
      ["epidemic", "epidemic"],
      ["how does an epidemic spread", "epidemic"],
      ["how do diseases spread", "epidemic"],
      ["how do germs spread", "epidemic"],
      ["R0", "epidemic"],
      ["basic reproduction number", "epidemic"],
      ["contagious", "epidemic"],
      ["how contagious is measles", "epidemic"],
      ["outbreak", "epidemic"],
      ["pandemic", "epidemic"],
      ["flatten the curve", "epidemic"],
      ["SIR model", "epidemic"],
      ["superspreader", "epidemic"],
      ["herd immunity", "herd_immunity"],
      ["herd immunity threshold", "herd_immunity"],
      ["infection", "herd_immunity"],
      ["crowd", "herd_immunity"],
      ["vaccine", "vaccination"],
      ["virus", "influenza_a_virus"],
      ["how does a virus spread", "influenza_a_virus"],
      ["flu", "influenza_a_virus"],
      ["covid-19 pandemic", "sars_cov_2"],
      ["is eczema contagious", "eczema"],
      // Enzymes in general have a drawing of their own, by what they do and
      // the names it goes by, and leave lactase, digestion's enzymes, and
      // what heat or acid is elsewhere, where they were.
      ["how do enzymes work", "enzyme_action"],
      ["enzyme", "enzyme_action"],
      ["what do enzymes do", "enzyme_action"],
      ["Michaelis-Menten", "enzyme_action"],
      ["Km and Vmax", "enzyme_action"],
      ["activation energy", "enzyme_action"],
      ["competitive inhibitor", "enzyme_action"],
      ["induced fit", "enzyme_action"],
      ["feedback inhibition", "enzyme_action"],
      ["lactase", "lactase"],
      ["digestive enzyme", "digestive_enzymes"],
      ["pepsin", "digestive_enzymes"],
      ["protein", "cell_membrane"],
      ["what does the liver do", "liver"],
      ["heart bypass", "coronary_arteries"],
      // The loop of Henle concentrates urine, and is not all that is said
      // of urine, the kidney, a gradient or a countercurrent.
      ["loop of Henle", "loop_of_henle"],
      ["How do kidneys concentrate urine", "loop_of_henle"],
      ["concentrated urine", "loop_of_henle"],
      ["dilute urine", "loop_of_henle"],
      ["countercurrent multiplier", "loop_of_henle"],
      ["countercurrent multiplication", "loop_of_henle"],
      ["medullary gradient", "loop_of_henle"],
      ["corticomedullary gradient", "loop_of_henle"],
      ["vasa recta", "loop_of_henle"],
      ["antidiuretic hormone", "loop_of_henle"],
      ["vasopressin", "loop_of_henle"],
      ["urine", "kidney_inside"],
      ["how we make urine", "kidney_inside"],
      ["how much of what the kidneys filter becomes urine", "nephron"],
      ["nephron", "nephron"],
      ["collecting duct", "nephron"],
      ["thick ascending limb", "nephron"],
      ["kidneys", "kidneys"],
      ["how does the kidney filter blood", "renal_corpuscle"],
      ["osmotic gradient", "cell_membrane"],
      ["countercurrent", "gill"],
      ["countercurrent flow", "gill"],
      ["countercurrent exchange", "gill"],
      ["how do gills work", "gill"],
      // Apoptosis is not every pathway, nor what a mitochondrion or a T cell is for.
      ["apoptosis", "apoptosis_pathways"],
      ["programmed cell death", "apoptosis_pathways"],
      ["caspase", "apoptosis_pathways"],
      ["cytochrome c", "apoptosis_pathways"],
      ["death receptor", "apoptosis_pathways"],
      ["intrinsic pathway", "apoptosis_pathways"],
      ["extrinsic pathway", "apoptosis_pathways"],
      // Clotting's two have the same names.
      ["intrinsic clotting pathway", "blood_clot"],
      ["extrinsic clotting pathway", "blood_clot"],
      ["intrinsic pathway of coagulation", "blood_clot"],
      ["extrinsic coagulation pathway", "blood_clot"],
      ["alternative pathway", "complement"],
      ["classical pathway", "complement"],
      ["how do T cells kill", "killer_t_cell"],
      ["mitochondria", "cellular_respiration"],
      ["cell cycle", "cell_cycle"],
      ["cancer", "cancer"],
      ["chemotherapy", "chemotherapy"],
      ["how does DNA fit inside the nucleus", "chromatin"],
      ["visual pathway", "visual_pathway"],
      // The Western blot is no western animal, nor every protein, antibody or membrane.
      ["western blot", "western_blot"],
      ["Western blotting", "western_blot"],
      ["immunoblot", "western_blot"],
      ["SDS-PAGE", "western_blot"],
      ["loading control", "western_blot"],
      ["western", "western_diamondback_rattlesnake"],
      ["western gorilla", "western_gorilla"],
      ["western honey bee", "western_honey_bee"],
      ["protein", "cell_membrane"],
      ["protein folding", "cell_membrane"],
      ["membrane", "gas_exchange"],
      ["band", "iliotibial_band"],
      ["PCR", "pcr"],
      // Complement is not all of immunity, nor complementary strands, nor a vertebra.
      ["complement system", "complement"],
      ["complement cascade", "complement"],
      ["C3", "complement"],
      ["membrane attack complex", "complement"],
      ["opsonization", "complement"],
      ["alternative pathway", "complement"],
      ["C4b2a", "complement"],
      ["C3 vertebra", "cervical_spine"],
      ["immune system", "immune_response"],
      ["antibody", "antibody"],
      ["white blood cell", "lymphocyte"],
      ["white blood cells", "lymphocyte"],
      ["inflammation", "fatty_liver"],
      ["allergy", "allergy"],
      ["sepsis", "sepsis"],
      ["fever", "fever"],
      ["base pairing", "dna"],
      ["complementary base pairing", "dna"],
      ["complementary DNA", "dna"],
      // An embryo's layers are not the skin's, nor a pregnancy, nor a stem cell.
      ["what is gastrulation", "gastrulation"],
      ["germ layers", "gastrulation"],
      ["primitive streak", "gastrulation"],
      ["ectoderm", "gastrulation"],
      ["mesoderm", "gastrulation"],
      ["endoderm", "gastrulation"],
      ["embryo", "baby_in_womb"],
      ["pregnancy", "baby_in_womb"],
      ["skin layers", "skin_layers"],
      ["layers", "skin_layers"],
      ["disc", "thoracic_vertebra"],
      // Air and blood that don't meet is not the lungs, nor how oxygen crosses.
      ["V/Q", "ventilation_perfusion"],
      ["V/Q mismatch", "ventilation_perfusion"],
      ["ventilation perfusion", "ventilation_perfusion"],
      ["shunt", "ventilation_perfusion"],
      ["alveolar dead space", "ventilation_perfusion"],
      ["gas exchange", "gas_exchange"],
      ["alveoli", "gas_exchange"],
      ["how does oxygen get into the blood", "pulmonary_alveolus"],
      ["pulse oximeter", "arm_arteries"],
      ["oxygen saturation", "oxygen_dissociation_curve"],
      ["ratio", "inheritance"],
      // What a test of the lungs measures is not the lungs, nor breathing,
      // nor what can go wrong with them.
      ["what is spirometry", "spirometry"],
      ["what happens in a lung function test", "spirometry"],
      ["asthma", "airway_wall"],
      // COPD is drawn, and leaves asthma, the air sacs, the lungs and the
      // test of them where they were.
      ["copd", "copd"],
      ["chronic obstructive pulmonary disease", "copd"],
      ["emphysema", "copd"],
      ["chronic bronchitis", "copd"],
      ["barrel chest", "copd"],
      ["trapped air", "copd"],
      ["smoking", "copd"],
      ["how the lungs take in air", "lungs"],
      ["asthma attack", "airway_wall"],
      ["lung", "lungs"],
      ["pneumonia", "pneumonia"],
      ["collapsed lung", "collapsed_lung"],
      ["spirometry", "spirometry"],
      ["lungs", "lungs"],
      ["how do lungs work", "lungs_inside"],
      ["breathing", "chest_inside"],
      ["how does breathing work", "gas_exchange"],
      ["breath", "chest_inside"],
      ["inhaler", "airway_wall"],
      ["blood oxygen", "pulmonary_alveolus"],
      ["blow", "lugworm"],
      // What is done to a sample is not what it is a sample of, nor what
      // it may be looked at for.
      ["what happens to a biopsy sample", "biopsy"],
      ["what does a pathologist do", "biopsy"],
      ["why do biopsy results take so long", "biopsy"],
      ["cancer", "cancer"],
      ["tumor", "cancer"],
      ["tissue", "wound_healing"],
      ["skin", "skin_layers"],
      ["wax", "western_honey_bee"],
      ["microscope", "ivf"],
      ["blood sample", "blood_types"],
      ["colonoscopy", "colonoscopy"],
      // What arthritis is, of two kinds, is not what a joint is, nor a
      // hand, nor the immune system at its usual work.
      ["what happens in rheumatoid arthritis", "rheumatoid_arthritis"],
      ["arthritis", "rheumatoid_arthritis"],
      // Osteoarthritis is drawn in the knee now, and leaves arthritis alone
      // to the drawing of two kinds, and the knee's parts where they were.
      ["osteoarthritis", "osteoarthritis"],
      ["what is osteoarthritis", "osteoarthritis"],
      ["knee osteoarthritis", "osteoarthritis"],
      ["knee replacement", "osteoarthritis"],
      ["bone spurs", "osteoarthritis"],
      ["rheumatoid arthritis", "rheumatoid_arthritis"],
      ["knee", "knee"],
      ["knee joint", "knee_joint"],
      ["cartilage", "larynx"],
      ["joint pain", "shoulder_capsule"],
      ["the fluid inside the knee joint", "knee_effusion"],
      ["knee pain", "knee"],
      ["why do my knees crack", "knee"],
      ["meniscus", "knee_menisci"],
      ["synovium", "rheumatoid_arthritis"],
      ["hip replacement", "hip"],
      // Back pain is drawn, and leaves the spine, its parts and the disc
      // that herniates where they were.
      ["back pain", "sciatica"],
      ["why does my back hurt", "sciatica"],
      ["backache", "sciatica"],
      ["sciatica", "sciatica"],
      ["what sciatica is", "sciatica"],
      ["pain", "reflex_arc"],
      ["herniated disc", "herniated_disk"],
      ["slipped disc", "herniated_disk"],
      ["pinched nerve", "neck_pinched_nerve"],
      ["nerve pain", "reflex_arc"],
      ["nerve", "nervous_system"],
      ["sciatic nerve", "sciatic_nerve"],
      ["spine", "spine"],
      ["lumbar spine", "lumbar_spine"],
      ["vertebra", "cervical_vertebra_side"],
      ["back muscles", "back_muscles"],
      ["low back pain", "sciatica"],
      ["lower back pain", "sciatica"],
      ["which muscles hurt in lower back pain", "sciatica"],
      ["osteoporosis", "osteoporosis"],
      ["MRI", "mri_scanner"],
      // Atoms and the elements are drawn, and leave the molecules of life,
      // the cycles and the blood's oxygen where they were.
      ["atom", "atoms"],
      ["atoms", "atoms"],
      ["periodic table", "atoms"],
      ["element", "atoms"],
      ["elements", "atoms"],
      ["proton", "atoms"],
      ["electron", "atoms"],
      ["neutron", "atoms"],
      ["isotope", "atoms"],
      ["ionic bond", "atoms"],
      ["covalent bond", "atoms"],
      ["chemical bonds", "atoms"],
      ["what are things made of", "atoms"],
      ["Bohr model", "atoms"],
      ["gold foil experiment", "atoms"],
      ["how big is an atom", "atoms"],
      ["atomic nucleus", "atoms"],
      ["nucleus", "basal_ganglia"],
      ["DNA", "dna"],
      ["hydrogen bond", "dna"],
      ["carbon", "carbon_cycle"],
      ["carbon cycle", "carbon_cycle"],
      ["iron", "iron_deficiency"],
      ["oxygen", "great_oxidation"],
      ["oxygen in the blood", "pulmonary_alveolus"],
      ["molecule", "atp"],
      ["radiation therapy", "radiation_therapy"],
      ["ion channel", "cell_membrane"],
      ["shell", "common_whelk"],
      ["third degree burn", "skin_layers"],
      // Reactions, acids and bases are drawn, and leave the body's own acids,
      // enzymes, allergies and burns where they were.
      ["chemical reaction", "reactions"],
      ["chemical reactions", "reactions"],
      ["what is a chemical reaction", "reactions"],
      ["balancing equations", "reactions"],
      ["chemical equation", "reactions"],
      ["combustion", "reactions"],
      ["fire", "reactions"],
      ["methane", "reactions"],
      ["catalyst", "reactions"],
      ["base", "reactions"],
      ["acids and bases", "reactions"],
      ["pH", "reactions"],
      ["pH scale", "reactions"],
      ["neutralization", "reactions"],
      ["rust", "reactions"],
      ["corrosion", "reactions"],
      ["exothermic", "reactions"],
      ["endothermic", "reactions"],
      ["baking soda and vinegar", "reactions"],
      ["chemical equilibrium", "reactions"],
      ["bleach", "reactions"],
      ["activation energy", "enzyme_action"],
      ["enzyme", "enzyme_action"],
      ["stomach acid", "stomach_acid"],
      ["acid reflux", "acid_reflux"],
      ["neutralize an acid", "acid_reflux"],
      ["amino acid", "digestive_enzymes"],
      ["fatty acid", "ketosis"],
      ["lactic acid", "fermentation"],
      ["ketoacidosis", "ketosis"],
      ["allergic reaction", "allergy"],
      ["base of the skull", "skull_base"],
      ["fire salamander", "fire_salamander"],
      ["volcano", "volcano"],
      // A hernia is drawn, and leaves the places, what comes with one and
      // the disc that has its name where they were.
      ["hernia", "hernia"],
      ["what a hernia is", "hernia"],
      ["inguinal hernia", "hernia"],
      ["femoral hernia", "hernia"],
      ["umbilical hernia", "hernia"],
      ["hiatal hernia", "hernia"],
      ["hernia mesh", "hernia"],
      ["groin", "inguinal_canal"],
      ["inguinal canal", "inguinal_canal"],
      ["groin pain", "thigh_muscles"],
      ["why are my legs sore two days after a hike", "muscle_repair"],
      ["abdomen", "abdominal_arteries"],
      ["acid reflux", "acid_reflux"],
      ["diaphragm", "diaphragm"],
      ["stomach", "stomach"],
      ["herniated disc", "herniated_disk"],
      ["cough", "cough"],
      // Menopause is drawn, and leaves the cycle, its parts and what comes
      // after where they were.
      ["menopause", "menopause"],
      ["perimenopause", "menopause"],
      ["hot flashes", "menopause"],
      ["what a hot flash is", "menopause"],
      ["hormone replacement therapy", "menopause"],
      ["postmenopausal bleeding", "menopause"],
      ["early menopause", "menopause"],
      ["menstrual cycle", "menstrual_cycle"],
      ["estrogen", "menstrual_cycle"],
      ["FSH", "menstrual_cycle"],
      ["follicles", "menstrual_cycle"],
      ["period pain", "menstrual_cycle"],
      ["ovary", "female_reproductive_side"],
      ["osteoporosis", "osteoporosis"],
      ["thermostat", "fever"],
      ["bleeding", "blood_clot"],
      // A torn ACL and a torn meniscus are drawn, and leave the whole parts,
      // the knee, its pain and its arthritis where they were.
      ["torn ACL", "knee_injuries"],
      ["torn meniscus", "knee_injuries"],
      ["knee injury", "knee_injuries"],
      ["torn", "knee_injuries"],
      ["ACL", "knee_cruciates"],
      ["what the menisci do", "knee_menisci"],
      ["knee inside", "knee_cruciates"],
      ["why does my knee hurt", "knee"],
      ["knee arthritis", "osteoarthritis"],
      ["swollen knee", "knee_effusion"],
      ["injury", "knee_injuries"],
      ["head injury", "concussion"],
      ["shoulder injury", "shoulder"],
      ["tears", "tear_system"],
      ["what a torn MCL is", "knee_joint"],
      ["torn biceps", "arm_muscles"],
      ["why do my knees crack", "knee"],
      // Someone may ask in the middle of an emergency, in any of these words.
      ["cardiac arrest", "cardiac_arrest"],
      ["CPR", "cardiac_arrest"],
      ["how to do CPR", "cardiac_arrest"],
      ["AED", "cardiac_arrest"],
      ["how does a defibrillator work", "cardiac_arrest"],
      ["first aid", "cardiac_arrest"],
      ["someone collapsed and is not breathing", "cardiac_arrest"],
      ["ventricular fibrillation", "cardiac_arrest"],
      ["why does the heart stop", "cardiac_arrest"],
      ["heart", "heart"],
      ["heart attack", "atherosclerosis"],
      ["heartbeat", "beating_heart"],
      ["how fast does the heart beat", "atrial_fibrillation"],
      ["pacemaker", "pacemaker"],
      ["atrial fibrillation", "atrial_fibrillation"],
      ["sleep apnea", "sleep_apnea"],
      ["shock", "sepsis"],
      // A collapsed lung leaves the lungs, breathing and pneumonia alone, and
      // never answers for a person who has collapsed.
      ["collapsed lung", "collapsed_lung"],
      ["pneumothorax", "collapsed_lung"],
      ["punctured lung", "collapsed_lung"],
      ["atelectasis", "collapsed_lung"],
      ["lungs", "lungs"],
      ["lung", "lungs"],
      ["breathing", "chest_inside"],
      ["pneumonia", "pneumonia"],
      ["pleurisy", "lungs_inside"],
      ["chest X-ray", "pneumonia"],
      ["joint", "shoulder_capsule"],
      ["hand", "hand"],
      ["finger", "hand"],
      ["wrist", "wrist"],
      ["cartilage", "larynx"],
      ["synovial fluid", "knee_effusion"],
      ["knee effusion", "knee_effusion"],
      ["immune system", "immune_response"],
      ["how do immune cells attack", "lymphocyte"],
      ["inflammation", "fatty_liver"],
      // What glaucoma does is not what an eye is, nor its nerve, its
      // pupil, or what else can go wrong with it.
      ["what is glaucoma doing to my eye", "glaucoma"],
      ["glaucoma", "glaucoma"],
      ["eye pressure", "glaucoma"],
      ["eye", "eye_inside"],
      ["how does the eye work", "eye_inside"],
      ["optic nerve", "eye_nerves"],
      ["pupil", "eye_pupil"],
      ["iris", "eye_pupil"],
      ["cornea", "eye_angle"],
      // A cataract takes its own names and its operation, and leaves the
      // eye, its lens and what else can go wrong with sight where they were.
      ["cataract", "cataract"],
      ["what is a cataract", "cataract"],
      ["cataract surgery", "cataract"],
      ["cloudy lens", "cataract"],
      ["artificial lens", "cataract"],
      ["lens", "eye_evolution"],
      ["blurry vision", "retina"],
      ["how the eye focuses", "eye_focus"],
      ["how the lens changes shape to see up close", "eye_focus"],
      ["nearsighted", "eye_inside"],
      ["old age", "osteoporosis"],
      ["vision", "retina"],
      ["nerve damage", "nervous_system"],
      ["pressure", "high_blood_pressure"],
      // How the stomach makes its acid is not what a stomach is, nor how
      // food is digested, nor what goes wrong with it.
      ["how does the stomach secrete acid", "stomach_acid"],
      ["how does the stomach make acid", "stomach_acid"],
      ["stomach acid", "stomach_acid"],
      ["parietal cell", "stomach_acid"],
      ["why doesn't the stomach digest itself", "stomach_acid"],
      ["stomach", "stomach"],
      ["what does the stomach do", "stomach"],
      ["how does the stomach work", "esophagus"],
      ["stomach ulcer", "stomach"],
      ["acid reflux", "acid_reflux"],
      ["why stomach acid comes up into my throat", "acid_reflux"],
      ["acid coming up into my throat", "acid_reflux"],
      ["digestion", "digestion"],
      ["digestive enzymes", "digestive_enzymes"],
      ["vagus nerve", "vagus_nerves"],
      ["histamine", "allergy"],
      // Where a nerve meets a muscle is not a synapse between two nerve
      // cells, nor what a muscle, its fiber, a nerve or a reflex is.
      ["neuromuscular junction", "neuromuscular_junction"],
      ["how does a nerve move a muscle", "neuromuscular_junction"],
      ["motor end plate", "neuromuscular_junction"],
      ["acetylcholine", "neuromuscular_junction"],
      ["how does a synapse work", "synapse"],
      ["muscle contraction", "muscle_fiber"],
      ["how do muscles contract", "muscle_fiber"],
      ["sarcomere", "sarcomere"],
      ["muscle", "muscles"],
      ["muscle fiber", "muscle_fiber"],
      ["motor neuron", "neuron"],
      ["action potential", "neuron"],
      ["reflex", "reflex_arc"],
      ["T tubules", "muscle_fiber"],
      // How a copy in RNA is spliced is not how DNA is read or copied,
      // nor how a ribosome reads an mRNA, nor what a gene is.
      ["How does mRNA splicing work?", "rna_splicing"],
      ["alternative splicing", "rna_splicing"],
      ["spliceosome", "rna_splicing"],
      ["intron", "rna_splicing"],
      ["gene", "dna"],
      ["DNA", "dna"],
      ["transcription", "dna"],
      ["translation", "ribosome"],
      ["protein synthesis", "ribosome"],
      ["how is DNA copied", "cell_cycle"],
      ["how CRISPR cuts DNA", "dna"],
      ["mRNA vaccine", "vaccination"],
      // How bacteria switch on the lactose genes is not what lactose does
      // to a person, nor what a gene, DNA or a bacterium is, nor lambda's
      // repressor, nor a mushroom's cap.
      ["lac operon", "lac_operon"],
      ["how do bacteria switch on genes", "lac_operon"],
      ["what is an operon", "lac_operon"],
      // "Turn" and "switch" are one word with "on" or "off", and a person's
      // genes are the chromatin's, which says more of them. "Turn" without
      // either is what a caterpillar does.
      ["how do bacteria turn genes on and off", "lac_operon"],
      ["how do bacteria turn on their genes", "lac_operon"],
      ["what turns a gene off", "euchromatin_and_heterochromatin"],
      ["what switches a gene off", "euchromatin_and_heterochromatin"],
      ["how are genes turned on and off", "euchromatin_and_heterochromatin"],
      ["how is a gene switched on", "euchromatin_and_heterochromatin"],
      ["how does a caterpillar turn into a butterfly", "monarch_butterfly"],
      ["lac repressor", "lac_operon"],
      ["allolactose", "lac_operon"],
      ["lactose intolerance", "lactase"],
      ["lactose", "lactase"],
      ["bacteria", "e_coli"],
      ["E. coli", "e_coli"],
      ["lambda repressor", "bacteriophage_lambda"],
      ["mushroom cap", "field_mushroom"],
      // The two kinds of bacterial wall take the Gram stain by any asking,
      // and leave a stain, a bacterium, a cell wall, which plants have
      // too, and antibiotics where they were.
      [
        "Gram positive vs gram negative bacteria cell walls?",
        "gram_positive_negative",
      ],
      ["gram stain", "gram_positive_negative"],
      ["how does a gram stain work", "gram_positive_negative"],
      [
        "difference between gram positive and gram negative",
        "gram_positive_negative",
      ],
      ["peptidoglycan", "gram_positive_negative"],
      ["stain", "hard_clam"],
      ["staining", "biopsy"],
      ["bacterial cell wall", "e_coli"],
      ["antibiotics", "antibiotic"],
      // Nor is sickle cell disease what hemoglobin, a mutation or malaria is.
      ["sickle cell disease", "sickle_cell"],
      ["sickle cell anemia", "sickle_cell"],
      ["sickle cell trait", "sickle_cell"],
      ["HbS", "sickle_cell"],
      ["what is a mutation", "ribosome"],
      ["how does a mutation change a protein", "ribosome"],
      ["malaria", "plasmodium_falciparum"],
      ["how does natural selection work", "natural_selection"],
      ["hemoglobin", "plasmodium_falciparum"],
      ["what does hemoglobin do", "plasmodium_falciparum"],
      ["how does oxygen get into the blood", "pulmonary_alveolus"],
      ["what happens to oxygen in the lungs", "gas_exchange"],
      ["how do red blood cells carry oxygen", "red_blood_cell"],
      ["oxygen", "great_oxidation"],
      ["what does the pancreas do", "pancreas"],
      ["what does the liver do", "liver"],
      ["What is down made of?", "down_feather"],
      ["how do plants make energy", "photosynthesis"],
      ["how do plants make food", "photosynthesis"],
      ["electric eel", "electric_eel"],
      ["how do electric eels make electricity", "electric_eel"],
    ] as const) {
      assert.equal((await found(query))[0]?.name, name, query);
    }
  });

  void test("that a thing is made says nothing of which, so an entry that says only that is no answer, and it still tells two that have the thing apart", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string) =>
      (await both.search(query, { limit: 8 })).map((c) => c.name);
    for (const [query, name] of [
      ["how is honey made", "western_honey_bee"],
      ["how is a pearl made", "pearl_oyster"],
      ["how is urine made", "kidney_inside"],
      ["how is ATP made", "cellular_respiration"],
      ["how is sugar made", "photosynthesis"],
      ["how is cerebrospinal fluid made", "ventricles_front"],
      ["What is down made of?", "down_feather"],
    ] as const) {
      assert.equal((await found(query))[0], name, query);
    }
    // The ventricles say where a fluid is made, and nothing of these.
    for (const query of [
      "how is honey made",
      "how is a pearl made",
      "how is urine made",
      "how is silk made",
      "how is bread made",
    ]) {
      assert.ok(!(await found(query)).includes("ventricles_front"), query);
    }
    // Nothing drawn has anything of these, however "make" is said.
    for (const query of [
      "how is glass made",
      "how is cheese made",
      "making cheese",
      "how do you make cheese",
    ]) {
      assert.deepEqual(await found(query), [], query);
    }
    // What a thing is made of is no matter of where another is made:
    // respiration says that ATP is, and HIV that its DNA is, from its RNA.
    for (const [query, name] of [
      ["what is a cell made of", "animal_cell"],
      ["what is a cell membrane made of", "cell_membrane"],
      ["what is a cell membrane made up of", "cell_membrane"],
      ["what is DNA made of", "dna"],
    ] as const) {
      assert.equal((await found(query))[0], name, query);
    }
    // Asked for alone, the word finds those that say it.
    assert.ok((await found("made")).includes("ventricles_front"));
  });

  void test("a vaccine is what prevents an illness, and a worm's prevention is still the worm's", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 8 }))[0]?.name;
    for (const query of [
      "how do vaccines prevent diseases",
      "how do vaccines prevent the spread of disease",
      "how do vaccines prevent illness",
      "how do vaccines work",
    ]) {
      assert.equal(await first(query), "vaccination", query);
    }
    assert.equal(await first("what prevents heartworm"), "heartworm");
    assert.equal(
      await first("how do I prevent heartworm in my dog"),
      "heartworm",
    );
    assert.equal(await first("prevent malaria"), "plasmodium_falciparum");
    assert.equal(await first("prevent Rh disease"), "rh_pregnancy");
  });

  void test("a word that only says what sort of thing is meant carries no answer alone, and is still asked for alone", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const find = (query: string) => both.search(query, { limit: 8 });
    const first = async (query: string) => (await find(query))[0]?.name;
    // A disease by its whole name, and one it isn't said to be.
    assert.equal(await first("heartworm disease"), "heartworm");
    assert.equal(await first("caisson disease"), "decompression_sickness");
    assert.equal(await first("heart disease"), "atherosclerosis");
    assert.equal(await first("Down syndrome"), "inheritance");
    const vaccine = (await find("does a vaccine give you the disease")).map(
      (c) => c.name,
    );
    assert.equal(vaccine[0], "vaccination");
    assert.ok(!vaccine.includes("heartworm"));
    // Asked for alone, the word is what is asked for.
    assert.deepEqual(
      (await find("disease")).map((c) => c.name),
      [
        "celiac_disease",
        "autoimmune_disease",
        "alzheimers_disease",
        "parkinsons_disease",
        "fatty_liver",
        "sickle_cell",
        "heartworm",
        "rh_pregnancy",
      ],
    );
    // What names a thing drawn finds that, and nothing that is only a disease.
    assert.deepEqual(
      (
        await find(
          "How does spirometry distinguish obstructive and restrictive disease?",
        )
      ).map((c) => c.name),
      ["spirometry"],
    );
    // Nothing drawn is of a prion, so nothing that is only a disease
    // answers, and the answer says that nothing is drawn.
    for (const query of ["What is a prion and how does it cause disease?"]) {
      const found = await find(query);
      assert.deepEqual(found, [], query);
      assert.ok(
        searchAnswer(query, found).startsWith(
          `No asset answers "${query}": nothing in the library is drawn under those words.`,
        ),
      );
    }
    // In the plural it asks for several of the sort, which is the answer.
    // Each is a disease by its kind, or has the word in one of its names, as
    // Rh in pregnancy has in "Rh disease".
    for (const query of [
      "infectious diseases",
      "examples of diseases",
      "diseases",
    ]) {
      const several = await find(query);
      assert.equal(several.length, 8, query);
      for (const { name, kind, terms } of several) {
        assert.ok(
          kind === "disease" ||
            [name.replaceAll("_", " "), ...terms].some((n) =>
              /\bdiseases?\b/i.test(n),
            ),
          `${query}: ${name}`,
        );
      }
    }
    const syndromes = (await find("genetic syndromes")).map((c) => c.name);
    assert.ok(syndromes.includes("inheritance"));
    assert.ok(!syndromes.includes("heartworm"));
    // Another word's plural asks for no several of it.
    for (const query of [
      "how do antibiotics treat a disease",
      "do vaccines give you the disease",
    ]) {
      const names = (await find(query)).map((c) => c.name);
      assert.ok(names.length > 0, query);
      assert.ok(!names.includes("heartworm"), query);
    }
    // "Cancer" ends as many names, and something is called that.
    assert.equal(await first("cancer"), "cancer");
    assert.equal(await first("how does cancer spread"), "cancer");
    assert.equal(await first("skin cancer"), "cancer");
    assert.equal(await first("blood cell"), "red_blood_cell");
    for (const query of ["cell", "what is a cell"]) {
      assert.equal((await find(query))[0]?.kind, "cell", query);
    }
  });

  void test("finds a species by its names and by what it is a kind of, and says what draws it", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string) =>
      (await both.search(query, { limit: 5 })).map((c) => c.name).sort();
    // The kinds come from its NCBI taxon's lineage (taxa.ts).
    assert.deepEqual(await found("rodents"), [
      "brown_rat",
      "eastern_gray_squirrel",
      "golden_hamster",
      "guinea_pig",
      "house_mouse",
    ]);
    assert.deepEqual(await found("raptor"), [
      "bald_eagle",
      "barn_owl",
      "peregrine_falcon",
    ]);
    // Nineteen carnivores, more than one answer lists: each it lists is
    // one.
    const carnivores = new Set([
      "brown_bear",
      "california_sea_lion",
      "canada_lynx",
      "cat",
      "cheetah",
      "dog",
      "giant_panda",
      "gray_wolf",
      "harbor_seal",
      "jaguar",
      "leopard",
      "lion",
      "polar_bear",
      "red_fox",
      "sea_otter",
      "smilodon",
      "striped_skunk",
      "tiger",
      "walrus",
    ]);
    const hunters = await both.search("carnivores", { limit: 20 });
    assert.equal(hunters.length, 12);
    assert.deepEqual(
      hunters.map((c) => c.name).filter((n) => !carnivores.has(n)),
      [],
    );
    // Snakes, the sprawling reptiles and the turtles, by the kinds a
    // person asks for: "reptile" and "lizard" name no one taxon, so
    // taxa.ts gives them to the groups they gather.
    // The snakes, and the white-legged snake millipede, a snake by its
    // name alone.
    assert.deepEqual(await found("snake"), [
      "ball_python",
      "common_garter_snake",
      "king_cobra",
      "western_diamondback_rattlesnake",
      "white_legged_snake_millipede",
    ]);
    assert.deepEqual(await found("viper"), ["western_diamondback_rattlesnake"]);
    assert.deepEqual(await found("python"), ["ball_python"]);
    assert.deepEqual(await found("lizards"), [
      "green_iguana",
      "komodo_dragon",
      "leopard_gecko",
      "tokay_gecko",
      "veiled_chameleon",
    ]);
    // NCBI names the chameleons only as a family.
    assert.deepEqual(await found("chameleons"), ["veiled_chameleon"]);
    assert.deepEqual(await found("Chamaeleo calyptratus"), [
      "veiled_chameleon",
    ]);
    assert.deepEqual(await found("crocodilian"), [
      "american_alligator",
      "nile_crocodile",
      "saltwater_crocodile",
    ]);
    // A crocodilian's heart and palate, by their parts' names.
    for (const query of ["foramen of Panizza", "secondary palate"]) {
      const first = await both.search(query, { limit: 3 });
      assert.deepEqual(first.map((c) => c.name).sort(), [
        "american_alligator",
        "nile_crocodile",
        "saltwater_crocodile",
      ]);
    }
    for (const query of ["estuarine crocodile", "Crocodylus porosus"]) {
      assert.equal(
        (await both.search(query, { limit: 1 }))[0]?.name,
        "saltwater_crocodile",
        query,
      );
    }
    // Twenty reptiles, five of them dinosaurs, more than one answer lists:
    // each it lists is one.
    const reptiles = new Set([
      "american_alligator",
      "ball_python",
      "brachiosaurus",
      "common_garter_snake",
      "eastern_box_turtle",
      "galapagos_tortoise",
      "green_iguana",
      "green_sea_turtle",
      "king_cobra",
      "komodo_dragon",
      "leopard_gecko",
      "nile_crocodile",
      "red_eared_slider",
      "saltwater_crocodile",
      "stegosaurus",
      "tokay_gecko",
      "triceratops",
      "tyrannosaurus_rex",
      "veiled_chameleon",
      "velociraptor",
      "western_diamondback_rattlesnake",
    ]);
    const listed = await both.search("reptile", { limit: 20 });
    assert.equal(listed.length, 12);
    assert.ok(listed.every((c) => reptiles.has(c.name)));
    // Whales and dolphins, turtles and tortoises, by the kinds NCBI names
    // and by their own names.
    const whales = [
      "blue_whale",
      "bottlenose_dolphin",
      "humpback_whale",
      "orca",
      "sperm_whale",
    ];
    for (const query of ["whale", "whales", "cetacean"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 12 })).map((c) => c.name).sort(),
        whales,
        query,
      );
    }
    assert.deepEqual(await found("dolphin"), ["bottlenose_dolphin", "orca"]);
    // Every whale answers "baleen whales", the baleen whales first.
    assert.deepEqual(
      (await both.search("baleen whales", { limit: 2 }))
        .map((c) => c.name)
        .sort(),
      ["blue_whale", "humpback_whale"],
    );
    for (const [query, name] of [
      ["orca", "orca"],
      ["killer whale", "orca"],
      ["sperm whale", "sperm_whale"],
      ["Megaptera novaeangliae", "humpback_whale"],
      ["sea turtle", "green_sea_turtle"],
      ["box turtle", "eastern_box_turtle"],
      ["slider", "red_eared_slider"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    assert.deepEqual(await found("turtle"), [
      "eastern_box_turtle",
      "galapagos_tortoise",
      "green_sea_turtle",
      "red_eared_slider",
    ]);
    assert.deepEqual(await found("tortoise"), ["galapagos_tortoise"]);
    // Frogs and toads, by the kinds NCBI names (Anura's "frogs", Amphibia's
    // "amphibians", Hylidae's "tree frogs"), by their own names, and by a
    // stage of their life: every one draws its tadpole.
    const frogs = [
      "african_clawed_frog",
      "american_bullfrog",
      "common_toad",
      "red_eyed_tree_frog",
      "strawberry_poison_frog",
    ];
    for (const query of ["frog", "frogs", "tadpole"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 12 })).map((c) => c.name).sort(),
        frogs,
        query,
      );
    }
    // Every amphibian, the salamanders with the frogs.
    assert.deepEqual(
      (await both.search("amphibian", { limit: 15 })).map((c) => c.name).sort(),
      [...frogs, "axolotl", "fire_salamander", "smooth_newt"].sort(),
    );
    for (const [query, name] of [
      ["toad", "common_toad"],
      ["tree frog", "red_eyed_tree_frog"],
      ["bullfrog", "american_bullfrog"],
      ["Xenopus", "african_clawed_frog"],
      ["poison dart frog", "strawberry_poison_frog"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Apes, monkeys and a lemur, by the kinds NCBI names (Primates'
    // "primates", Hominoidea's "apes", Hominidae's "great apes",
    // Cercopithecidae's and Platyrrhini's "monkeys", Lemuridae's
    // "lemurs") and their own names. "Primate" finds the seven species
    // and nothing human: a person is drawn by Person, never an asset.
    const sorted = async (query: string, limit = 12) =>
      (await both.search(query, { limit }))
        .filter((c) => c.kind === "species")
        .map((c) => c.name)
        .sort();
    assert.deepEqual(await sorted("primate"), [
      "black_handed_spider_monkey",
      "bornean_orangutan",
      "chimpanzee",
      "lar_gibbon",
      "olive_baboon",
      "ring_tailed_lemur",
      "western_gorilla",
    ]);
    assert.deepEqual(
      (await both.search("primate", { limit: 12 })).filter(
        (c) => c.kind !== "species",
      ),
      [],
    );
    // Drawn from the front as well as the side, a primate gains nothing
    // over a species drawn only in profile: they tie for "mammal".
    const mammal = parseQuery("mammal");
    const scoreOfName = (name: string) =>
      scoreOf(
        figures(SPECIES).find((e) => e.name === name)!,
        mammal,
      );
    assert.equal(scoreOfName("chimpanzee"), scoreOfName("house_mouse"));
    // The apes first; a snail's aperture begins with the word too, and
    // ranks below them, met only as the start of a part's name.
    for (const query of ["ape", "apes"]) {
      assert.deepEqual(
        await sorted(query, 4),
        ["bornean_orangutan", "chimpanzee", "lar_gibbon", "western_gorilla"],
        query,
      );
    }
    // "Great ape" names the three first, ahead of what only shares a word.
    assert.deepEqual(await sorted("great ape", 3), [
      "bornean_orangutan",
      "chimpanzee",
      "western_gorilla",
    ]);
    for (const query of ["monkey", "monkeys"]) {
      assert.deepEqual(
        await sorted(query),
        ["black_handed_spider_monkey", "olive_baboon"],
        query,
      );
    }
    for (const [query, name] of [
      ["chimp", "chimpanzee"],
      ["gorilla", "western_gorilla"],
      ["orangutan", "bornean_orangutan"],
      ["gibbon", "lar_gibbon"],
      ["baboon", "olive_baboon"],
      ["spider monkey", "black_handed_spider_monkey"],
      ["lemur", "ring_tailed_lemur"],
      ["Pan troglodytes", "chimpanzee"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Octopuses, squid, a cuttlefish and a nautilus, by the kinds NCBI
    // names (Cephalopoda's "cephalopods", Mollusca's "mollusks" and
    // "molluscs", Sepiidae's "cuttlefish") and the English it lacks
    // (Octopoda's "octopuses" and "octopi", Myopsida's "squids").
    const cephalopods = [
      "california_two_spot_octopus",
      "chambered_nautilus",
      "common_cuttlefish",
      "common_octopus",
      "giant_squid",
      "longfin_inshore_squid",
    ];
    for (const query of ["cephalopod", "cephalopods"]) {
      assert.deepEqual(await sorted(query), cephalopods, query);
    }
    // The mollusks are the cephalopods with the snails, slugs and
    // bivalves, more than one answer lists: each it lists is one.
    const mollusks = new Set([
      ...cephalopods,
      "bay_scallop",
      "blue_mussel",
      "common_whelk",
      "garden_snail",
      "hard_clam",
      "leopard_slug",
      "pearl_oyster",
      "sea_lemon",
    ]);
    for (const query of ["mollusk", "mollusc", "molluscs"]) {
      const found = await sorted(query, 20);
      assert.equal(found.length, 12, query);
      assert.deepEqual(
        found.filter((n) => !mollusks.has(n)),
        [],
        query,
      );
    }
    for (const query of ["octopus", "octopuses", "octopi"]) {
      assert.deepEqual(
        await sorted(query),
        ["california_two_spot_octopus", "common_octopus"],
        query,
      );
    }
    for (const [query, name] of [
      ["giant squid", "giant_squid"],
      ["squids", "longfin_inshore_squid"],
      ["cuttlefish", "common_cuttlefish"],
      ["nautilus", "chambered_nautilus"],
      ["two-spot octopus", "california_two_spot_octopus"],
      ["Octopus vulgaris", "common_octopus"],
      ["Loligo pealeii", "longfin_inshore_squid"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    for (const query of ["cuttlefish", "nautilus"]) {
      assert.equal((await sorted(query)).length, 1, query);
    }
    const squids = ["giant_squid", "longfin_inshore_squid"];
    assert.deepEqual(await sorted("squid"), squids);
    // Crabs, a lobster, a crayfish and a prawn, by the kinds NCBI names
    // and the English it lacks (Brachyura's "crabs", Nephropidae's
    // "lobsters", Dendrobranchiata's "prawns" and "shrimps").
    const crabs = ["atlantic_sand_fiddler_crab", "blue_crab", "dungeness_crab"];
    const crustaceans = [
      ...crabs,
      "american_lobster",
      "common_hermit_crab",
      "giant_tiger_prawn",
      "red_swamp_crayfish",
    ].toSorted();
    // A pill bug is a crustacean, an isopod, and no decapod.
    for (const query of ["crustacean", "crustaceans"]) {
      assert.deepEqual(
        await sorted(query),
        [...crustaceans, "common_pill_woodlouse"].toSorted(),
        query,
      );
    }
    // Ten-armed squid are NCBI's Decapodiformes, which "decapod" may be
    // the start of; the plural is a word whole, the crustaceans' own.
    assert.deepEqual(
      await sorted("decapod"),
      [...crustaceans, "common_cuttlefish", ...squids].toSorted(),
    );
    assert.deepEqual(await sorted("decapods"), crustaceans);
    // A hermit crab is a crab by name, though it is none of Brachyura's.
    for (const query of ["crab", "crabs"]) {
      assert.deepEqual(
        await sorted(query),
        [...crabs, "common_hermit_crab"].toSorted(),
        query,
      );
    }
    for (const [query, name] of [
      ["fiddler crab", "atlantic_sand_fiddler_crab"],
      ["fiddler crabs", "atlantic_sand_fiddler_crab"],
      ["lobster", "american_lobster"],
      ["lobsters", "american_lobster"],
      ["Maine lobster", "american_lobster"],
      ["crayfish", "red_swamp_crayfish"],
      ["crawfish", "red_swamp_crayfish"],
      ["shrimp", "giant_tiger_prawn"],
      ["shrimps", "giant_tiger_prawn"],
      ["prawn", "giant_tiger_prawn"],
      ["prawns", "giant_tiger_prawn"],
      ["swimming crab", "blue_crab"],
      ["swimming leg", "blue_crab"],
      ["Callinectes sapidus", "blue_crab"],
      ["Metacarcinus magister", "dungeness_crab"],
      ["Leptuca pugilator", "atlantic_sand_fiddler_crab"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Jellyfish, box jellyfish, anemones and a hydra, by the kinds NCBI
    // names and the English it lacks.
    const jellies = [
      "lions_mane_jellyfish",
      "moon_jelly",
      "pacific_sea_nettle",
    ];
    const swimmers = [...jellies, "australian_box_jellyfish"].toSorted();
    const anemones = ["beadlet_anemone", "giant_green_anemone"];
    for (const query of ["jellyfish", "jellyfishes", "jellies"]) {
      assert.deepEqual(await sorted(query), swimmers, query);
    }
    const corals = [
      "grooved_brain_coral",
      "mountainous_star_coral",
      "staghorn_coral",
      "table_coral",
    ];
    for (const query of ["cnidarian", "cnidarians"]) {
      assert.deepEqual(
        await sorted(query),
        [...swimmers, ...anemones, "brown_hydra", ...corals].toSorted(),
        query,
      );
    }
    // Corals, by NCBI's "stony corals" and the English it lacks.
    for (const query of ["coral", "corals", "stony corals"]) {
      assert.deepEqual(await sorted(query), corals, query);
    }
    assert.deepEqual(await sorted("hard corals", 4), corals);
    // Sponges, by NCBI's "sponges", and the classes it names only in Latin.
    const sponges = [
      "breadcrumb_sponge",
      "giant_barrel_sponge",
      "leucosolenia_botryoides",
      "mermaids_glove",
      "sycon_ciliatum",
      "yellow_tube_sponge",
    ];
    for (const query of ["sponge", "sponges"]) {
      assert.deepEqual(await sorted(query), sponges, query);
    }
    // A class's name puts its own first.
    assert.deepEqual(await sorted("calcareous sponges", 2), [
      "leucosolenia_botryoides",
      "sycon_ciliatum",
    ]);
    assert.deepEqual(await sorted("demosponges", 4), [
      "breadcrumb_sponge",
      "giant_barrel_sponge",
      "mermaids_glove",
      "yellow_tube_sponge",
    ]);
    for (const query of ["sea anemone", "sea anemones", "anemones"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 2 })).map((c) => c.name).toSorted(),
        anemones,
        query,
      );
    }
    for (const [query, name] of [
      ["moon jelly", "moon_jelly"],
      ["moon jellies", "moon_jelly"],
      ["moon jellyfish", "moon_jelly"],
      ["lion's mane", "lions_mane_jellyfish"],
      ["sea nettle", "pacific_sea_nettle"],
      ["sea nettles", "pacific_sea_nettle"],
      ["box jellyfish", "australian_box_jellyfish"],
      ["box jelly", "australian_box_jellyfish"],
      ["sea wasp", "australian_box_jellyfish"],
      ["hydra", "brown_hydra"],
      ["hydras", "brown_hydra"],
      ["Aurelia aurita", "moon_jelly"],
      ["Chironex fleckeri", "australian_box_jellyfish"],
      ["Actinia equina", "beadlet_anemone"],
      ["staghorn", "staghorn_coral"],
      ["brain coral", "grooved_brain_coral"],
      ["star coral", "mountainous_star_coral"],
      ["table coral", "table_coral"],
      ["Acropora cervicornis", "staghorn_coral"],
      ["Diploria labyrinthiformis", "grooved_brain_coral"],
      ["barrel sponge", "giant_barrel_sponge"],
      ["tube sponge", "yellow_tube_sponge"],
      ["breadcrumb sponge", "breadcrumb_sponge"],
      ["mermaid's glove", "mermaids_glove"],
      ["Xestospongia muta", "giant_barrel_sponge"],
      ["Halichondria panicea", "breadcrumb_sponge"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Plants, by the kinds NCBI names (Viridiplantae's "plants" and
    // "green plants", Magnoliopsida's "flowering plants") and the
    // English it lacks for the oaks, tulips and legumes. A fern and a
    // moss are plants that do not flower.
    const flowering = [
      "aloe_vera",
      "banana",
      "apple",
      "common_dandelion",
      "common_duckweed",
      "common_sunflower",
      "common_wheat",
      "dog_rose",
      "english_oak",
      "garden_pea",
      "garden_strawberry",
      "garden_tulip",
      "highbush_blueberry",
      "maize",
      "moth_orchid",
      "potato",
      "raffles_pitcher_plant",
      "rice",
      "saguaro",
      "tomato",
      "venus_flytrap",
      "white_water_lily",
      "zucchini",
    ];
    // A pine bears seeds but no flowers. The giant kelp is drawn by
    // Plant but is a brown alga, not a plant: no search for plants
    // finds it.
    const plants = [
      ...flowering,
      "common_haircap_moss",
      "male_fern",
      "scots_pine",
    ].sort();
    // More plants than a search returns (ASSETS_MAX): every one it
    // returns is a plant, none a "plantar" figure.
    for (const query of ["plants", "plant", "green plants"]) {
      const got = await sorted(query, 12);
      assert.equal(got.length, 12, query);
      assert.ok(
        got.every((n) => plants.includes(n)),
        `${query}: ${got.join(", ")}`,
      );
    }
    // More flowering plants than a search returns, too.
    const flowered = await sorted("flowering plants", 12);
    assert.equal(flowered.length, 12);
    assert.ok(
      flowered.every((n) => flowering.includes(n)),
      flowered.join(", "),
    );
    // The cereals, by the family NCBI names.
    for (const query of ["grass family", "Poaceae"]) {
      assert.deepEqual(
        await sorted(query, 3),
        ["common_wheat", "maize", "rice"],
        query,
      );
    }
    // The daisy family's two, before anything else.
    for (const query of ["daisy family", "Asteraceae"]) {
      assert.deepEqual(
        await sorted(query, 2),
        ["common_dandelion", "common_sunflower"],
        query,
      );
    }
    for (const [query, name] of [
      ["potato", "potato"],
      ["Solanum tuberosum", "potato"],
      ["tomato", "tomato"],
      ["Solanum lycopersicum", "tomato"],
      ["apple", "apple"],
      ["apple tree", "apple"],
      ["Malus domestica", "apple"],
      ["dandelion", "common_dandelion"],
      ["Taraxacum officinale", "common_dandelion"],
      ["strawberry", "garden_strawberry"],
      ["strawberry plant", "garden_strawberry"],
      ["oak", "english_oak"],
      ["oaks", "english_oak"],
      ["oak tree", "english_oak"],
      ["Quercus robur", "english_oak"],
      ["pedunculate oak", "english_oak"],
      ["sunflower", "common_sunflower"],
      ["Helianthus annuus", "common_sunflower"],
      ["tulip", "garden_tulip"],
      ["tulips", "garden_tulip"],
      ["Tulipa gesneriana", "garden_tulip"],
      ["pea", "garden_pea"],
      ["legumes", "garden_pea"],
      ["Pisum sativum", "garden_pea"],
      ["Scots pine", "scots_pine"],
      ["Pinus sylvestris", "scots_pine"],
      ["conifers", "scots_pine"],
      ["Venus flytrap", "venus_flytrap"],
      ["Dionaea muscipula", "venus_flytrap"],
      ["water lily", "white_water_lily"],
      ["Nymphaea alba", "white_water_lily"],
      ["rose", "dog_rose"],
      ["rose hip", "dog_rose"],
      ["Rosa canina", "dog_rose"],
      ["blueberry", "highbush_blueberry"],
      ["Vaccinium corymbosum", "highbush_blueberry"],
      ["wheat", "common_wheat"],
      ["bread wheat", "common_wheat"],
      ["Triticum aestivum", "common_wheat"],
      ["rice", "rice"],
      ["Oryza sativa", "rice"],
      ["duckweed", "common_duckweed"],
      ["common duckweed", "common_duckweed"],
      ["lesser duckweed", "common_duckweed"],
      ["Lemna minor", "common_duckweed"],
      ["arum family", "common_duckweed"],
      ["aloe vera", "aloe_vera"],
      ["aloe", "aloe_vera"],
      ["Aloe vera", "aloe_vera"],
      ["Barbados aloe", "aloe_vera"],
      ["true aloe", "aloe_vera"],
      ["Asphodelaceae", "aloe_vera"],
      ["banana", "banana"],
      ["Cavendish banana", "banana"],
      ["Grand Nain", "banana"],
      ["Musa acuminata", "banana"],
      ["Musaceae", "banana"],
      ["banana family", "banana"],
      ["giant kelp", "giant_kelp"],
      ["bladder kelp", "giant_kelp"],
      ["Macrocystis pyrifera", "giant_kelp"],
      ["bull kelp", "bull_kelp"],
      ["bullwhip kelp", "bull_kelp"],
      ["ribbon kelp", "bull_kelp"],
      ["Nereocystis luetkeana", "bull_kelp"],
      ["Nereocystis", "bull_kelp"],
      ["moth orchid", "moth_orchid"],
      ["moon orchid", "moth_orchid"],
      ["Phalaenopsis amabilis", "moth_orchid"],
      ["Phalaenopsis", "moth_orchid"],
      ["orchid", "moth_orchid"],
      ["Orchidaceae", "moth_orchid"],
      ["pitcher plant", "raffles_pitcher_plant"],
      ["Raffles' pitcher plant", "raffles_pitcher_plant"],
      ["tropical pitcher plant", "raffles_pitcher_plant"],
      ["Nepenthes rafflesiana", "raffles_pitcher_plant"],
      ["Nepenthes", "raffles_pitcher_plant"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // The kelps, by the words for their kind: both, first.
    for (const query of ["kelp", "brown algae", "Phaeophyceae", "seaweed"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 2 })).map((a) => a.name).sort(),
        ["bull_kelp", "giant_kelp"],
        query,
      );
    }
    // Segmented worms, by the kinds NCBI names and the English it lacks.
    const worms = [
      "common_earthworm",
      "lugworm",
      "medicinal_leech",
      "peacock_worm",
      "ragworm",
      "red_wiggler",
    ];
    assert.deepEqual(await sorted("annelids"), worms);
    // The flatworms are worms too, and not segmented ones: they come after.
    const flatworms = ["planarian", "pork_tapeworm"];
    const segmented = (await both.search("segmented worms", { limit: 12 }))
      .filter((c) => c.kind === "species")
      .map((c) => c.name);
    assert.deepEqual(segmented.slice(0, worms.length).toSorted(), worms);
    assert.deepEqual(segmented.slice(worms.length).toSorted(), flatworms);
    assert.deepEqual(
      await sorted("worms"),
      [...worms, ...flatworms].toSorted(),
    );
    for (const query of ["flatworms", "flatworm"]) {
      assert.deepEqual(await sorted(query), flatworms, query);
    }
    for (const [query, name] of [
      ["tapeworm", "pork_tapeworm"],
      ["tapeworms", "pork_tapeworm"],
      ["pork tapeworm", "pork_tapeworm"],
      ["Taenia solium", "pork_tapeworm"],
      ["planarian", "planarian"],
      ["planarians", "planarian"],
      ["Dugesia", "planarian"],
      ["Girardia tigrina", "planarian"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    for (const query of ["earthworm", "earthworms"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 2 })).map((c) => c.name).toSorted(),
        ["common_earthworm", "red_wiggler"],
        query,
      );
    }
    for (const [query, name] of [
      ["leech", "medicinal_leech"],
      ["leeches", "medicinal_leech"],
      ["ragworm", "ragworm"],
      ["ragworms", "ragworm"],
      ["clam worm", "ragworm"],
      ["lugworm", "lugworm"],
      ["lugworms", "lugworm"],
      ["blow lug", "lugworm"],
      ["fan worm", "peacock_worm"],
      ["feather duster worm", "peacock_worm"],
      ["peacock worm", "peacock_worm"],
      ["nightcrawler", "common_earthworm"],
      ["red wiggler", "red_wiggler"],
      ["Lumbricus terrestris", "common_earthworm"],
      ["Hirudo medicinalis", "medicinal_leech"],
      ["Hediste diversicolor", "ragworm"],
      ["Arenicola marina", "lugworm"],
      ["Sabella pavonina", "peacock_worm"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Snails, slugs and the bivalves, by the names English gives them.
    // A slug is a land snail to NCBI, so "snails" finds it, after the snails.
    for (const query of ["snail", "snails"]) {
      const found = (await both.search(query, { limit: 3 })).map((c) => c.name);
      assert.equal(found[0], "garden_snail", query);
      assert.ok(found.includes("common_whelk"), query);
      assert.ok(!found.includes("sea_lemon"), query);
    }
    for (const [query, names] of [
      ["slugs", ["leopard_slug", "sea_lemon"]],
      ["slug", ["leopard_slug", "sea_lemon"]],
      [
        "gastropods",
        ["common_whelk", "garden_snail", "leopard_slug", "sea_lemon"],
      ],
      ["bivalves", ["bay_scallop", "blue_mussel", "hard_clam", "pearl_oyster"]],
      [
        "seashells",
        [
          "bay_scallop",
          "blue_mussel",
          "common_whelk",
          "hard_clam",
          "pearl_oyster",
        ],
      ],
      [
        "seashell",
        [
          "bay_scallop",
          "blue_mussel",
          "common_whelk",
          "hard_clam",
          "pearl_oyster",
        ],
      ],
    ] as const) {
      assert.deepEqual(await sorted(query), [...names], query);
    }
    // "Clams" are the bivalves, the hard clam first, and a ragworm is a clam worm.
    for (const query of ["clam", "clams"]) {
      const found = await sorted(query);
      assert.deepEqual(
        found,
        ["bay_scallop", "blue_mussel", "hard_clam", "pearl_oyster", "ragworm"],
        query,
      );
      assert.equal(
        (await both.search(query, { limit: 1 }))[0]?.name,
        "hard_clam",
        query,
      );
    }
    for (const [query, name] of [
      ["garden snail", "garden_snail"],
      ["land snail", "garden_snail"],
      ["whelk", "common_whelk"],
      ["whelks", "common_whelk"],
      ["sea snail", "common_whelk"],
      ["leopard slug", "leopard_slug"],
      ["nudibranch", "sea_lemon"],
      ["nudibranchs", "sea_lemon"],
      ["sea slug", "sea_lemon"],
      ["clam", "hard_clam"],
      ["quahog", "hard_clam"],
      ["mussel", "blue_mussel"],
      ["mussels", "blue_mussel"],
      ["scallop", "bay_scallop"],
      ["scallops", "bay_scallop"],
      ["pearl oyster", "pearl_oyster"],
      ["black-lip pearl oyster", "pearl_oyster"],
      ["Pinctada margaritifera", "pearl_oyster"],
      ["Cornu aspersum", "garden_snail"],
      ["Buccinum undatum", "common_whelk"],
      ["Limax maximus", "leopard_slug"],
      ["Doris pseudoargus", "sea_lemon"],
      ["Mercenaria mercenaria", "hard_clam"],
      ["Mytilus edulis", "blue_mussel"],
      ["Argopecten irradians", "bay_scallop"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // The echinoderms, by their classes' plain names and the urchins'
    // and brittle stars' others.
    for (const [query, names] of [
      [
        "echinoderms",
        [
          "common_brittle_star",
          "common_starfish",
          "japanese_sea_cucumber",
          "ochre_star",
          "orange_footed_sea_cucumber",
          "purple_sea_urchin",
        ],
      ],
      ["starfish", ["common_starfish", "ochre_star"]],
      ["urchins", ["purple_sea_urchin"]],
      ["marsupials", ["koala", "red_kangaroo"]],
      // The hoofed mammals, the ostrich and the pinnipeds.
      // The guinea pig is one by its name; the pig comes first, below.
      ["pigs", ["guinea_pig", "pig"]],
      ["goats", ["goat"]],
      ["ostriches", ["common_ostrich"]],
      ["pinnipeds", ["california_sea_lion", "harbor_seal", "walrus"]],
      ["walruses", ["walrus"]],
      ["kangaroos", ["red_kangaroo"]],
      ["koalas", ["koala"]],
      ["seahorses", ["lined_seahorse"]],
      ["seadragons", ["leafy_seadragon"]],
      ["syngnathidae", ["leafy_seadragon", "lined_seahorse"]],
      ["monotremes", ["platypus", "short_beaked_echidna"]],
      ["theropods", ["tyrannosaurus_rex", "velociraptor"]],
      ["echidnas", ["short_beaked_echidna"]],
      ["myriapods", ["brown_centipede", "white_legged_snake_millipede"]],
      ["centipedes", ["brown_centipede"]],
      ["millipedes", ["white_legged_snake_millipede"]],
      ["chilopoda", ["brown_centipede"]],
      ["diplopoda", ["white_legged_snake_millipede"]],
      ["holothurians", ["japanese_sea_cucumber", "orange_footed_sea_cucumber"]],
    ] as const) {
      assert.deepEqual(await sorted(query), [...names], query);
    }
    // The dinosaurs of old come first, and then the birds, which are
    // dinosaurs too.
    const dinosaurs = (await both.search("dinosaurs", { limit: 12 })).map(
      (c) => c.name,
    );
    assert.deepEqual(dinosaurs.slice(0, 5).sort(), [
      "brachiosaurus",
      "stegosaurus",
      "triceratops",
      "tyrannosaurus_rex",
      "velociraptor",
    ]);
    assert.ok(
      dinosaurs
        .slice(5)
        .every(
          (n) =>
            (
              JSON.parse(
                fs.readFileSync(new URL(`${n}.json`, SPECIES), "utf8"),
              ) as { body: { plan: string } }
            ).body.plan === "Avian",
        ),
    );
    // Cells, by what they are, by an organelle, and by NCBI's kinds.
    const cells = [
      "amoeba",
      "animal_cell",
      "antibody",
      "budding_yeast",
      "cell_membrane",
      "chromatin",
      "dna",
      "e_coli",
      "euchromatin_and_heterochromatin",
      "euglena_gracilis",
      "germ_cell",
      "intestinal_epithelium",
      "killer_t_cell",
      "lactase",
      "lymphocyte",
      "muscle_fiber",
      "neuron",
      "neutrophil",
      "paramecium",
      "pcr",
      "plant_cell",
      "plasmodium_falciparum",
      "red_blood_cell",
      "ribosome",
      "sarcomere",
      "sodium_glucose_symporter",
      "sodium_potassium_pump",
      "synapse",
      "telomere",
    ];
    // Parts of a cell up close, with no organelle in them.
    const close = [
      "antibody",
      "cell_membrane",
      "chromatin",
      "dna",
      "euchromatin_and_heterochromatin",
      "lactase",
      "pcr",
      "sodium_glucose_symporter",
      "sodium_potassium_pump",
      "telomere",
    ];
    const first = async (query: string, limit: number): Promise<string[]> =>
      (await both.search(query, { limit })).map((c) => c.name);
    assert.deepEqual(
      figures(SPECIES)
        .filter((e) => e.kind === "cell")
        .map((e) => e.name)
        .toSorted(),
      cells,
    );
    // An answer holds as many as it may, every one a cell.
    const full = async (query: string, of: string[]): Promise<void> => {
      const names = await first(query, cells.length);
      assert.equal(names.length, Math.min(ASSETS_MAX, of.length), query);
      for (const n of names) {
        assert.ok(of.includes(n), `${query}: ${n}`);
      }
    };
    for (const query of ["cell", "cells"]) {
      await full(query, cells);
      // Those called a cell and no more, before the sorts of one.
      assert.deepEqual(
        (await first(query, 6)).toSorted(),
        [
          "amoeba",
          "animal_cell",
          "budding_yeast",
          "e_coli",
          "paramecium",
          "plant_cell",
        ],
        query,
      );
    }
    await full(
      "organelles",
      cells.filter((c) => c !== "sarcomere" && !close.includes(c)),
    );
    // What draws one mitochondrion, then the cells that have them, as
    // many as an answer holds. Twelve are drawn with them, the killer T
    // cell's among them, so two are left out: last comes the drawing of
    // how one is opened, which is no cell.
    const [one, ...rest] = await first("mitochondria", 12);
    assert.equal(one, "cellular_respiration");
    assert.equal(rest.length, 11);
    assert.equal(rest.at(-1), "apoptosis_pathways");
    const having = rest.slice(0, -1);
    const drawnWith = cells.filter(
      (c) =>
        // Neither a bacterium nor a red blood cell has any, and in a
        // sarcomere or these three single cells none is drawn.
        ![
          "amoeba",
          "e_coli",
          "paramecium",
          "plasmodium_falciparum",
          "red_blood_cell",
          "sarcomere",
          "ribosome",
          ...close,
        ].includes(c),
    );
    assert.equal(drawnWith.length, 12);
    for (const name of having) {
      assert.ok(drawnWith.includes(name), name);
    }
    for (const [query, name] of [
      ["animal cell", "animal_cell"],
      ["plant cell", "plant_cell"],
      ["leaf cell", "plant_cell"],
      // One cut open, before a cell that holds some.
      ["chloroplasts", "photosynthesis"],
      ["lysosome", "animal_cell"],
      ["bacteria", "e_coli"],
      ["bacterium", "e_coli"],
      ["E. coli", "e_coli"],
      ["Escherichia coli", "e_coli"],
      ["nucleoid", "e_coli"],
      ["yeast", "budding_yeast"],
      ["Saccharomyces cerevisiae", "budding_yeast"],
      ["paramecium", "paramecium"],
      ["ciliates", "paramecium"],
      ["Euglena gracilis", "euglena_gracilis"],
      ["flagellate", "euglena_gracilis"],
      ["amoeba", "amoeba"],
      ["pseudopods", "amoeba"],
      ["neurons", "neuron"],
      ["motor neuron", "neuron"],
      ["nodes of Ranvier", "neuron"],
      ["myelin sheath", "neuron"],
      ["synapses", "synapse"],
      ["neurotransmitters", "synapse"],
      ["red blood cells", "red_blood_cell"],
      ["erythrocyte", "red_blood_cell"],
      ["neutrophils", "neutrophil"],
      ["lymphocytes", "lymphocyte"],
      ["T cells", "lymphocyte"],
      ["muscle fiber", "muscle_fiber"],
      ["myofibrils", "muscle_fiber"],
      ["sarcomeres", "sarcomere"],
      ["myosin", "sarcomere"],
      ["epithelium", "intestinal_epithelium"],
      ["tight junctions", "intestinal_epithelium"],
      ["microvilli", "intestinal_epithelium"],
      ["basement membrane", "intestinal_epithelium"],
      ["cell membrane", "cell_membrane"],
      ["plasma membrane", "cell_membrane"],
      ["phospholipid bilayer", "cell_membrane"],
      // Osmosis has a drawing of its own, of why the water crosses and what
      // stops it. The membrane keeps its proteins and diffusion alone, and
      // each cell what salt water does to it.
      ["osmosis", "osmosis"],
      ["what is osmosis", "osmosis"],
      ["osmotic pressure", "osmosis"],
      ["reverse osmosis", "osmosis"],
      ["hypotonic", "osmosis"],
      ["hypertonic", "osmosis"],
      ["isotonic", "osmosis"],
      ["difference between diffusion and osmosis", "osmosis"],
      ["why can't you drink seawater", "osmosis"],
      ["pickling", "osmosis"],
      ["diffusion", "cell_membrane"],
      ["passive transport", "cell_membrane"],
      ["red blood cell", "red_blood_cell"],
      ["plant cell", "plant_cell"],
      ["what happens to a red blood cell in salt water", "red_blood_cell"],
      ["why too much fertilizer burns plants", "plant_cell"],
      ["crossing over", "germ_cell"],
      ["aquaporins", "cell_membrane"],
      ["sodium-potassium pump", "sodium_potassium_pump"],
      ["symporter", "sodium_glucose_symporter"],
      ["DNA", "dna"],
      ["double helix", "dna"],
      ["DNA replication", "dna"],
      ["transcription", "dna"],
      ["Okazaki fragments", "dna"],
      ["ribosome", "ribosome"],
      ["translation", "ribosome"],
      ["protein synthesis", "ribosome"],
      ["how are proteins made", "ribosome"],
      ["where are proteins made in a cell", "ribosome"],
      // Its title says that proteins are made, and no question of what a
      // thing is made of is one of where proteins are.
      ["what are genes made of", "dna"],
      // RNA is made where a gene is read, though the ribosome reads it.
      ["how is RNA made", "dna"],
      ["how is messenger RNA made", "dna"],
      ["what is the skin of a cell made of", "cell_membrane"],
      ["genetic code", "ribosome"],
      ["anticodons", "ribosome"],
      ["plasmolysis", "plant_cell"],
      ["turgor", "plant_cell"],
      ["crenation", "red_blood_cell"],
      ["hemolysis", "red_blood_cell"],
      ["chromatin", "chromatin"],
      ["histones", "chromatin"],
      ["nucleosome", "chromatin"],
      ["chromosome", "chromatin"],
      ["centromere", "chromatin"],
      ["condensin", "chromatin"],
      ["chromosome territories", "chromatin"],
      ["antibody", "antibody"],
      ["immunoglobulin", "antibody"],
      ["epitope", "antibody"],
      ["immune response", "immune_response"],
      ["immune system", "immune_response"],
      ["vaccines", "vaccination"],
      ["booster shots", "vaccination"],
      ["memory cells", "immune_response"],
      ["plasma cells", "immune_response"],
      ["killer T cell", "killer_t_cell"],
      ["cytotoxic T cells", "killer_t_cell"],
      ["cell death by a killer T cell", "killer_t_cell"],
      ["granzymes", "killer_t_cell"],
      ["malaria", "plasmodium_falciparum"],
      ["merozoites", "plasmodium_falciparum"],
      ["schizont", "plasmodium_falciparum"],
      ["PCR", "pcr"],
      ["telomere", "telomere"],
      ["heterochromatin", "euchromatin_and_heterochromatin"],
      ["epigenetics", "euchromatin_and_heterochromatin"],
      ["telomerase", "telomere"],
      ["polymerase chain reaction", "pcr"],
    ]) {
      assert.deepEqual(await first(query!, 1), [name], query);
    }
    // Hemoglobin is a part of the red blood cell, and of the malaria
    // parasite's drawing, which is of a red blood cell it eats it from.
    // They tie on all an entry says, and come before a transfusion's
    // "hemoglobin, spilled", a state of it.
    assert.deepEqual((await first("hemoglobin", 2)).toSorted(), [
      "plasmodium_falciparum",
      "red_blood_cell",
    ]);
    for (const query of ["protozoa", "protists"]) {
      assert.deepEqual(
        (await first(query, 2)).toSorted(),
        ["amoeba", "paramecium"],
        query,
      );
    }
    // The fungi are a kingdom of their own: "fungi" finds them and no
    // plant, and "plants" finds none of them.
    const fungi = [
      "black_bread_mold",
      "common_orange_lichen",
      "common_puffball",
      "field_mushroom",
      "fly_agaric",
      "penny_bun",
      "turkey_tail",
    ];
    for (const query of ["fungi", "fungus"]) {
      assert.deepEqual(await sorted(query), fungi, query);
    }
    // The yeast is one too, filed as a cell.
    assert.ok(
      (await both.search("fungi", { limit: 12 })).some(
        (c) => c.name === "budding_yeast",
      ),
    );
    assert.ok(
      (await both.search("plants", { limit: 20 })).every(
        (c) => !fungi.includes(c.name),
      ),
    );
    // "Sea" finds every animal of the sea, the sea stars first.
    for (const query of ["sea star", "sea stars"]) {
      const found = (await both.search(query, { limit: 2 })).map((c) => c.name);
      assert.deepEqual(found.sort(), ["common_starfish", "ochre_star"], query);
    }
    for (const query of ["sea cucumber", "sea cucumbers"]) {
      const found = (await both.search(query, { limit: 2 })).map((c) => c.name);
      assert.deepEqual(
        found.sort(),
        ["japanese_sea_cucumber", "orange_footed_sea_cucumber"],
        query,
      );
    }
    for (const [query, name] of [
      ["common starfish", "common_starfish"],
      ["ochre star", "ochre_star"],
      ["sea urchin", "purple_sea_urchin"],
      ["purple urchin", "purple_sea_urchin"],
      ["brittle star", "common_brittle_star"],
      ["brittle stars", "common_brittle_star"],
      ["brittlestar", "common_brittle_star"],
      ["serpent star", "common_brittle_star"],
      ["Asterias rubens", "common_starfish"],
      ["Pisaster ochraceus", "ochre_star"],
      ["Strongylocentrotus purpuratus", "purple_sea_urchin"],
      ["Ophiothrix fragilis", "common_brittle_star"],
      ["lined seahorse", "lined_seahorse"],
      ["Hippocampus erectus", "lined_seahorse"],
      ["pig", "pig"],
      ["pigs", "pig"],
      ["hog", "pig"],
      ["swine", "pig"],
      ["Sus domesticus", "pig"],
      ["sheep", "sheep"],
      ["ram", "sheep"],
      ["ewe", "sheep"],
      ["lamb", "sheep"],
      ["Ovis aries", "sheep"],
      ["goat", "goat"],
      ["billy goat", "goat"],
      ["Capra hircus", "goat"],
      ["camel", "dromedary"],
      ["dromedary", "dromedary"],
      ["Camelus dromedarius", "dromedary"],
      ["hippo", "hippopotamus"],
      ["hippopotamus", "hippopotamus"],
      ["rhino", "white_rhinoceros"],
      ["rhinoceros", "white_rhinoceros"],
      ["Ceratotherium simum", "white_rhinoceros"],
      ["ostrich", "common_ostrich"],
      ["Struthio camelus", "common_ostrich"],
      ["seal", "harbor_seal"],
      ["harbour seal", "harbor_seal"],
      ["Phoca vitulina", "harbor_seal"],
      ["sea lion", "california_sea_lion"],
      // Over the lion, and everything else of the sea.
      ["sea lions", "california_sea_lion"],
      ["eared seals", "california_sea_lion"],
      ["true seals", "harbor_seal"],
      ["Zalophus californianus", "california_sea_lion"],
      ["walrus", "walrus"],
      ["Odobenus rosmarus", "walrus"],
      ["red kangaroo", "red_kangaroo"],
      ["Osphranter rufus", "red_kangaroo"],
      ["koala", "koala"],
      ["Phascolarctos cinereus", "koala"],
      ["leafy seadragon", "leafy_seadragon"],
      ["Phycodurus eques", "leafy_seadragon"],
      ["T. rex", "tyrannosaurus_rex"],
      ["Velociraptor mongoliensis", "velociraptor"],
      ["feathered dinosaur", "velociraptor"],
      ["horned dinosaur", "triceratops"],
      ["plated dinosaur", "stegosaurus"],
      ["long-necked dinosaur", "brachiosaurus"],
      ["mushroom", "field_mushroom"],
      ["Agaricus campestris", "field_mushroom"],
      ["toadstool", "fly_agaric"],
      ["Amanita muscaria", "fly_agaric"],
      ["porcini", "penny_bun"],
      ["bracket fungus", "turkey_tail"],
      ["puffball", "common_puffball"],
      ["bread mold", "black_bread_mold"],
      ["lichen", "common_orange_lichen"],
      ["platypus", "platypus"],
      ["duck-billed platypus", "platypus"],
      ["Ornithorhynchus anatinus", "platypus"],
      ["short-beaked echidna", "short_beaked_echidna"],
      ["spiny anteater", "short_beaked_echidna"],
      ["Tachyglossus aculeatus", "short_beaked_echidna"],
      ["brown centipede", "brown_centipede"],
      ["stone centipede", "brown_centipede"],
      ["Lithobius forficatus", "brown_centipede"],
      ["white-legged snake millipede", "white_legged_snake_millipede"],
      ["Tachypodoiulus niger", "white_legged_snake_millipede"],
      ["Japanese sea cucumber", "japanese_sea_cucumber"],
      ["manamako", "japanese_sea_cucumber"],
      ["Apostichopus japonicus", "japanese_sea_cucumber"],
      ["orange-footed sea cucumber", "orange_footed_sea_cucumber"],
      ["northern sea cucumber", "orange_footed_sea_cucumber"],
      ["Cucumaria frondosa", "orange_footed_sea_cucumber"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // The bats, by the order's plain name and the families'. "Bat"
    // begins "Batrachia", the frogs' clade, so they follow, but after.
    for (const [query, names] of [
      ["bats", ["egyptian_fruit_bat", "little_brown_bat"]],
      ["chiroptera", ["egyptian_fruit_bat", "little_brown_bat"]],
      ["vesper bats", ["little_brown_bat"]],
      ["megabats", ["egyptian_fruit_bat"]],
    ] as const) {
      const first = (await both.search(query, { limit: names.length }))
        .map((c) => c.name)
        .sort();
      assert.deepEqual(first, [...names], query);
    }
    for (const [query, name] of [
      ["little brown bat", "little_brown_bat"],
      ["Myotis lucifugus", "little_brown_bat"],
      ["fruit bat", "egyptian_fruit_bat"],
      ["Egyptian rousette", "egyptian_fruit_bat"],
      ["Rousettus aegyptiacus", "egyptian_fruit_bat"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // Salamanders and newts, by the order's names and the families'.
    for (const [query, names] of [
      ["salamanders", ["axolotl", "fire_salamander", "smooth_newt"]],
      ["caudata", ["axolotl", "fire_salamander", "smooth_newt"]],
      ["newts", ["smooth_newt"]],
      ["salamandridae", ["fire_salamander", "smooth_newt"]],
    ] as const) {
      const first = (await both.search(query, { limit: names.length }))
        .map((c) => c.name)
        .sort();
      assert.deepEqual(first, [...names], query);
    }
    for (const [query, name] of [
      ["fire salamander", "fire_salamander"],
      ["Salamandra salamandra", "fire_salamander"],
      ["smooth newt", "smooth_newt"],
      ["common newt", "smooth_newt"],
      ["Lissotriton vulgaris", "smooth_newt"],
      ["axolotl", "axolotl"],
      ["Mexican salamander", "axolotl"],
      ["Ambystoma mexicanum", "axolotl"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    const prey = await both.search("bird of prey", { limit: 5 });
    assert.deepEqual(
      prey
        .slice(0, 2)
        .map((c) => c.name)
        .sort(),
      ["bald_eagle", "barn_owl"],
    );
    // By its plain and scientific names.
    for (const [query, name] of [
      ["fox", "red_fox"],
      ["Vulpes vulpes", "red_fox"],
      // A word met whole over one it only begins: "hen", not "Henle".
      ["hen", "chicken"],
      ["Henle", "loop_of_henle"],
      // The goldfish is a carp; the forearm's "carpi" only begins so.
      ["carp", "goldfish"],
      ["cruciate ligaments", "knee_cruciates"],
      ["owl", "barn_owl"],
      ["shark", "great_white_shark"],
      ["anemonefish", "clownfish"],
      ["Salmo salar", "atlantic_salmon"],
    ]) {
      assert.equal((await both.search(query!, { limit: 1 }))[0]?.name, name);
    }
    // The brain's hippocampus first, then what it does, the seahorses'
    // genus after them.
    assert.deepEqual(
      (await both.search("hippocampus", { limit: 4 })).map((c) => c.name),
      ["brain_deep", "brain_deep_top", "memory", "lined_seahorse"],
    );
    // Fish, by the ranks NCBI gives them, seahorses among them: as many
    // as one answer holds, and nothing else before them. There are more
    // than that now; the cartilaginous ones are asked for just below.
    const fish = (await both.search("fish", { limit: 12 })).map((c) => c.name);
    assert.equal(fish.length, 12);
    const all = [
      "atlantic_bluefin_tuna",
      "atlantic_salmon",
      "clownfish",
      "electric_eel",
      "european_plaice",
      "giant_oceanic_manta_ray",
      "goldfish",
      "great_white_shark",
      "humpback_anglerfish",
      "leafy_seadragon",
      "lined_seahorse",
      "longspined_porcupinefish",
      "megalodon",
      "scalloped_hammerhead",
      "southern_stingray",
      "spiny_dogfish",
      "zebrafish",
    ];
    assert.deepEqual(
      fish.filter((name) => !all.includes(name)),
      [],
    );
    assert.ok(fish.includes("lined_seahorse"));
    for (const name of all) {
      const asked = `${name.replaceAll("_", " ")} fish`;
      const [first] = await both.search(asked, { limit: 1 });
      assert.equal(first?.name, name, asked);
    }
    assert.deepEqual(await found("sharks"), [
      "great_white_shark",
      "megalodon",
      "scalloped_hammerhead",
      "spiny_dogfish",
    ]);
    // The cartilaginous fish, the rays by their English name, and a
    // shark's insides by theirs.
    assert.deepEqual(
      (await both.search("elasmobranchs", { limit: 6 }))
        .map((c) => c.name)
        .sort(),
      [
        "giant_oceanic_manta_ray",
        "great_white_shark",
        "megalodon",
        "scalloped_hammerhead",
        "southern_stingray",
        "spiny_dogfish",
      ],
    );
    assert.deepEqual(await found("batoids"), [
      "giant_oceanic_manta_ray",
      "southern_stingray",
    ]);
    assert.deepEqual(
      (await both.search("skates and rays", { limit: 2 }))
        .map((c) => c.name)
        .sort(),
      ["giant_oceanic_manta_ray", "southern_stingray"],
    );
    assert.deepEqual(await found("stingray"), ["southern_stingray"]);
    assert.deepEqual(await found("dogfish"), ["spiny_dogfish"]);
    assert.deepEqual(
      (await both.search("spiral valve", { limit: 3 }))
        .map((c) => c.name)
        .sort(),
      ["great_white_shark", "megalodon", "spiny_dogfish"],
    );
    assert.deepEqual(
      (await both.search("ampullae of Lorenzini", { limit: 5 }))
        .map((c) => c.name)
        .sort(),
      [
        "great_white_shark",
        "megalodon",
        "scalloped_hammerhead",
        "southern_stingray",
        "spiny_dogfish",
      ],
    );
    assert.deepEqual(await found("salmonid"), ["atlantic_salmon"]);
    assert.deepEqual(await found("flatfish"), ["european_plaice"]);
    assert.deepEqual(await found("damselfish"), ["clownfish"]);
    assert.equal(
      (await both.search("carp family", { limit: 1 }))[0]?.name,
      "goldfish",
    );
    // Insects and arachnids, by the kinds NCBI names. A word met whole
    // answers before one only begun: "bee" finds the honey bee before
    // the beetle, and "ant" the ant before every insect's antenna.
    const kinds = async (query: string) =>
      (await both.search(query, { limit: 12 })).map((c) => c.name).sort();
    // Twenty insects, more than one answer lists: each it lists is one,
    // and the bees, wasp and ants are all found by their own kind.
    const insects = [
      "american_cockroach",
      "argentine_ant",
      "buff_tailed_bumblebee",
      "cat_flea",
      "common_eastern_firefly",
      "common_field_grasshopper",
      "common_green_darner",
      "common_wasp",
      "desert_locust",
      "european_mantis",
      "fruit_fly",
      "house_cricket",
      "house_fly",
      "monarch_butterfly",
      "pea_aphid",
      "red_wood_ant",
      "seven_spot_ladybird",
      "stag_beetle",
      "western_honey_bee",
      "yellow_fever_mosquito",
    ];
    const twelve = await kinds("insect");
    assert.equal(twelve.length, 12);
    assert.deepEqual(
      twelve.filter((n) => !insects.includes(n)),
      [],
    );
    assert.deepEqual(await kinds("hymenoptera"), [
      "argentine_ant",
      "buff_tailed_bumblebee",
      "common_wasp",
      "red_wood_ant",
      "western_honey_bee",
    ]);
    for (const [query, name] of [
      ["bee", "western_honey_bee"],
      ["ant", "red_wood_ant"],
      ["ladybird", "seven_spot_ladybird"],
      ["Apis mellifera", "western_honey_bee"],
    ]) {
      assert.equal((await both.search(query!, { limit: 1 }))[0]?.name, name);
    }
    assert.deepEqual(await found("butterfly"), ["monarch_butterfly"]);
    // The beetles, and the food web, which has a dung beetle in it.
    assert.deepEqual(await found("beetle"), [
      "common_eastern_firefly",
      "food_web",
      "seven_spot_ladybird",
      "stag_beetle",
    ]);
    assert.deepEqual(await found("grasshopper"), [
      "common_field_grasshopper",
      "desert_locust",
    ]);
    assert.deepEqual(await found("flea"), ["cat_flea"]);
    assert.deepEqual(await found("dragonfly"), ["common_green_darner"]);
    // The spiders, and the spider monkey, whose own name holds the word
    // whole and so ranks among them (notebooks/assets.md, "Primate").
    assert.deepEqual(await kinds("spider"), [
      "black_handed_spider_monkey",
      "bold_jumping_spider",
      "european_garden_spider",
      "mexican_red_knee_tarantula",
      "southern_black_widow",
    ]);
    assert.deepEqual(await kinds("arachnid"), [
      "bold_jumping_spider",
      "deer_tick",
      "emperor_scorpion",
      "european_garden_spider",
      "mexican_red_knee_tarantula",
      "southern_black_widow",
    ]);
    assert.deepEqual(await found("scorpion"), ["emperor_scorpion"]);
    assert.deepEqual(await found("tarantula"), ["mexican_red_knee_tarantula"]);
    assert.deepEqual(await found("tick"), ["deer_tick"]);
    assert.deepEqual(await found("blacklegged tick"), ["deer_tick"]);
    assert.deepEqual(await found("Ixodes scapularis"), ["deer_tick"]);
    // "bug" also finds the insects called bugs, after it.
    assert.equal(
      (await both.search("pill bug", { limit: 1 }))[0]?.name,
      "common_pill_woodlouse",
    );
    assert.deepEqual(await found("roly-poly"), ["common_pill_woodlouse"]);
    assert.equal(
      (await both.search("hermit crab", { limit: 1 }))[0]?.name,
      "common_hermit_crab",
    );
    assert.deepEqual(await found("Pagurus bernhardus"), ["common_hermit_crab"]);
    for (const query of ["sea otter", "otters", "Enhydra lutris"]) {
      assert.equal(
        (await both.search(query, { limit: 1 }))[0]?.name,
        "sea_otter",
        query,
      );
    }
    assert.deepEqual(await found("Armadillidium vulgare"), [
      "common_pill_woodlouse",
    ]);
    // The species fleet: model organisms, big mammals, birds and the
    // rest, by their own names and by the kinds a lesson asks for.
    for (const [query, name] of [
      ["zebrafish", "zebrafish"],
      ["Danio rerio", "zebrafish"],
      ["fruit fly", "fruit_fly"],
      ["Drosophila", "fruit_fly"],
      ["house fly", "house_fly"],
      ["Aedes aegypti", "yellow_fever_mosquito"],
      ["elephant", "african_bush_elephant"],
      ["giraffe", "giraffe"],
      ["lion", "lion"],
      ["tiger", "tiger"],
      ["wolf", "gray_wolf"],
      ["polar bear", "polar_bear"],
      ["zebra", "plains_zebra"],
      ["cheetah", "cheetah"],
      ["peregrine", "peregrine_falcon"],
      ["hummingbird", "ruby_throated_hummingbird"],
      ["mallard", "mallard"],
      ["robin", "american_robin"],
      ["alligator", "american_alligator"],
      ["tuna", "atlantic_bluefin_tuna"],
      ["black widow", "southern_black_widow"],
    ]) {
      assert.equal(
        (await both.search(query!, { limit: 1 }))[0]?.name,
        name,
        query,
      );
    }
    // "Big cats" names both words' answers first: the pantherines.
    assert.deepEqual(
      (await both.search("big cats", { limit: 4 })).map((c) => c.name).sort(),
      ["jaguar", "leopard", "lion", "tiger"],
    );
    assert.deepEqual(await kinds("felid"), [
      "canada_lynx",
      "cat",
      "cheetah",
      "jaguar",
      "leopard",
      "lion",
      "smilodon",
      "tiger",
    ]);
    // A plural meets its own word, not the start of another: no goat for
    // its beard, no giraffe for camelopardalis, no seahorse for its
    // Hippocampus, no sea lemon for its rhinophores.
    for (const [query, name] of [
      ["camels", "dromedary"],
      ["hippos", "hippopotamus"],
      ["rhinos", "white_rhinoceros"],
    ] as const) {
      assert.deepEqual(await found(query), [name], query);
    }
    // The last is no bear, but is called one.
    assert.deepEqual(await found("bears"), [
      "brown_bear",
      "giant_panda",
      "polar_bear",
      "water_bear",
    ]);
    assert.deepEqual(await found("tunas"), ["atlantic_bluefin_tuna"]);
    assert.deepEqual(await found("mosquitoes"), ["yellow_fever_mosquito"]);
    // Spelled so, the plural is "mosquito" too, and the heartworm's
    // cycle, which holds one, follows the mosquito.
    assert.deepEqual(
      (await both.search("mosquitos", { limit: 5 })).map((c) => c.name),
      ["yellow_fever_mosquito", "heartworm"],
    );
    assert.deepEqual(await found("flies"), [
      "fruit_fly",
      "house_fly",
      "yellow_fever_mosquito",
    ]);
    assert.deepEqual(await found("diptera"), [
      "fruit_fly",
      "house_fly",
      "yellow_fever_mosquito",
    ]);
    assert.deepEqual(await found("songbirds"), [
      "american_crow",
      "american_robin",
      "medium_ground_finch",
    ]);
    // The duck itself, then the duck-billed platypus; not duckweed, which
    // "ducks" is no start of.
    assert.deepEqual(
      (await both.search("ducks", { limit: 5 })).map((c) => c.name),
      ["mallard", "platypus"],
    );
    assert.deepEqual(await found("penguin"), [
      "adelie_penguin",
      "african_penguin",
      "emperor_penguin",
    ]);
    assert.deepEqual(await found("flamingo"), ["american_flamingo"]);
    assert.deepEqual(await found("heron"), ["great_blue_heron"]);
    assert.deepEqual(await found("stork"), ["white_stork"]);
    // "Wading bird" names no one clade: taxa.ts gives it to the storks,
    // the herons and the flamingos, which answer first, before the birds
    // that answer its second word.
    for (const query of ["wading bird", "wading birds", "waders"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 3 })).map((c) => c.name).sort(),
        ["american_flamingo", "great_blue_heron", "white_stork"],
        query,
      );
    }
    // Every answer to "bird" is a bird: the class names them all, more
    // than an answer holds.
    const birds = await both.search("bird", { limit: 12 });
    assert.equal(birds.length, 12);
    const answered = searchAnswer("bird", birds);
    for (const c of birds) {
      assert.match(
        answered,
        new RegExp(
          `"${c.name}": [^\\n]* · drawn by Avian \\(guide: figures/birds\\)`,
        ),
      );
    }
    assert.deepEqual(await found("falcons"), ["peregrine_falcon"]);
    assert.deepEqual(await found("equid"), ["donkey", "horse", "plains_zebra"]);
    assert.deepEqual(await found("canid"), ["dog", "gray_wolf", "red_fox"]);
    // A figure's search is the figure's: no species is a kind of bone.
    assert.ok(
      !(await found("bones")).some((n) => !figures().some((e) => e.name === n)),
    );
    const answer = searchAnswer("fox", await both.search("fox"));
    assert.match(
      answer,
      /Draw one by its name, \{"use": "Quadruped", "props": \{"asset": "red_fox"\}\}/,
    );
    assert.match(
      answer,
      /"red_fox": Red fox · drawn by Quadruped \(guide: figures\/animals\)/,
    );
    assert.match(answer, /legFront \(foreleg\)/);
    // Species of two plans: each line names its own component.
    assert.match(
      searchAnswer("bird", await both.search("animal", { limit: 12 })),
      /each with the component its line names/,
    );
  });

  void test("weighs what only qualifies a part below what an entry or a part is", async () => {
    const species = figures(SPECIES);
    const both = sqlCatalog(index([...figures(), ...species]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 1 }))[0]?.name;
    const score = (name: string, query: string) =>
      scoreOf(
        species.find((e) => e.name === name)!,
        parseQuery(query),
      );
    // A mushroom that has a "tree root" is no tree, and answers for one
    // less than what has a tree; asked for the root, both words count.
    assert.ok(score("fly_agaric", "tree") < score("koala", "tree"));
    assert.ok(
      score("fly_agaric", "tree") < score("fly_agaric", "tree roots") - 1,
    );
    // So the animal a question names comes before it.
    for (const [query, name] of [
      ["how monkeys swing through trees", "black_handed_spider_monkey"],
      ["how squirrels climb trees", "eastern_gray_squirrel"],
      [
        "how a starfish moves with its water vascular system",
        "common_starfish",
      ],
    ] as const) {
      assert.equal(await first(query), name, query);
    }
    // Every species, for the word before the noun of any of its parts,
    // answers no better than for the two together, but where the noun asks
    // for one of the body's systems or a view, and so for no part.
    const asksElse = /^(bones?|muscles?|vessels|base)$/;
    for (const e of species) {
      // The word put after them is one that no species has.
      assert.ok(!(scoreOf(e, parseQuery("zeppelin")) > 0), e.name);
      for (const p of e.parts) {
        const [word, noun, more] = p.name.split(" ");
        if (noun !== undefined && more === undefined && !asksElse.test(noun)) {
          assert.ok(
            scoreOf(e, parseQuery(`${word} zeppelin`)) <=
              scoreOf(e, parseQuery(`${p.name} zeppelin`)),
            `${e.name}: ${p.name}`,
          );
        }
      }
    }
  });

  void test("reads what a part's name says of it in brackets as said of it, not as its name", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 1 }))[0]?.name;
    // The gullet's figure has "Diaphragm (the breathing muscle)", and
    // "breathing" and "diaphragm" are not the whole name of a part of
    // it: the breath drawn to answer this comes first, and then the
    // figure that breathes, with the diaphragm under the lungs.
    assert.deepEqual(
      (
        await both.search("how does breathing work with the diaphragm", {
          limit: 2,
        })
      ).map((c) => c.name),
      ["air_in_and_out", "chest_inside"],
    );
    // What is in brackets with no article is another name of the part.
    assert.equal(await first("gullet"), "esophagus");
  });

  void test("meets a proper name only by that name, and the word after it as said of it", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string) =>
      (await both.search(query, { limit: 5 })).map((c) => c.name);
    // The down feather is called "down", a common word, and Down
    // syndrome is named for a person.
    assert.ok(
      !(await found("How does nondisjunction cause Down syndrome?")).includes(
        "down_feather",
      ),
    );
    assert.equal((await found("What is down made of?"))[0], "down_feather");
    // The axis of "HPA axis" is HPA's, and no vertebra's name.
    assert.notEqual(
      (await found("How does the HPA axis respond to stress?"))[0],
      "atlas_axis_side",
    );
    // A name written so in the figure is met.
    assert.equal((await found("the circle of Willis"))[0], "brain_arteries");
    assert.equal(
      (await found("what a torn Achilles tendon is"))[0],
      "achilles_tendon",
    );
  });

  void test("finds whooping cough, by either name, where its germ holds on", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    for (const query of ["what whooping cough is", "pertussis"]) {
      assert.deepEqual(
        (await both.search(query, { limit: 3 })).map((c) => c.name),
        ["segmental_bronchi", "bronchial_tree", "airways"],
        query,
      );
    }
  });

  void test("puts first a drawing whose title asks the question", async () => {
    const all = [...figures(), ...figures(SPECIES)];
    const first = async (
      catalog: ReturnType<typeof sqlCatalog>,
      query: string,
    ) => (await catalog.search(query, { limit: 1 }))[0]?.name;
    const today = sqlCatalog(index(all));
    for (const [query, name] of [
      ["How does taste work?", "taste"],
      ["How taste works", "taste"],
      ["how do tastes work", "taste"],
      ["Why do we sneeze?", "sneeze"],
      ["Why we sneeze", "sneeze"],
      ["what is an allergy", "allergy"],
      ["how does a cut heal", "wound_healing"],
      // Before the placenta's two drawings as anatomy, which say more of it.
      ["What does the placenta do?", "placenta_exchange"],
      ["what the placenta does", "placenta_exchange"],
      // No title asks it, and it is found as before.
      ["what does the liver do", "liver"],
    ] as const) {
      assert.equal(await first(today, query), name, query);
    }
    // A drawing that says little of the liver, but whose title asks what
    // it does, is first for that and for nothing else.
    const taste = all.find((e) => e.name === "taste")!;
    const liver: CatalogEntry = {
      ...taste,
      name: "what_the_liver_does",
      title: "What the liver does, in a drawing of the tongue",
    };
    const asked = sqlCatalog(index([...all, liver]));
    assert.equal(
      await first(asked, "what does the liver do"),
      "what_the_liver_does",
    );
    assert.equal(
      await first(asked, "What the liver does"),
      "what_the_liver_does",
    );
    for (const query of ["the liver does what", "what does the liver make"]) {
      assert.equal(await first(asked, query), await first(today, query), query);
    }
    // The asker's "I" and "my" are the reader's "you" and "your".
    const yours = sqlCatalog(
      index([
        ...all,
        {
          ...liver,
          name: "what_your_liver_does",
          title: "What your liver does for you, in a drawing of the tongue",
        },
        {
          ...liver,
          name: "where_your_bile_goes",
          title:
            "Where your bile goes after you eat, in a drawing of the tongue",
        },
      ]),
    );
    for (const query of [
      "what does my liver do for me",
      "What does your liver do for you?",
    ]) {
      assert.equal(await first(yours, query), "what_your_liver_does", query);
    }
    // A verb's "es", as "goes", is its "s".
    assert.equal(
      await first(yours, "Where does my bile go after I eat?"),
      "where_your_bile_goes",
    );
    for (const query of [
      "what does my liver do",
      "what does my liver do for us",
    ]) {
      assert.equal(await first(yours, query), await first(today, query), query);
    }
  });

  void test("puts a treatment asked for first, and where its condition is after it", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    for (const [query, ...first] of [
      ["pneumonia vaccine", "vaccination", "pneumonia"],
      ["whooping cough vaccine", "vaccination", "segmental_bronchi"],
      ["how do antibiotics treat pneumonia", "antibiotic", "pneumonia"],
      ["how is pneumonia treated with antibiotics", "antibiotic", "pneumonia"],
      ["chemotherapy for breast cancer", "chemotherapy", "breast"],
      ["chemotherapy for cancer", "chemotherapy", "cancer"],
      [
        "radiotherapy for prostate cancer",
        "radiation_therapy",
        "prostate_inside",
      ],
      ["does the shingles vaccine cause hives", "vaccination", "allergy"],
      // One said to cause the other, or to have come before it.
      ["can antibiotics cause hives", "allergy"],
      ["does chemotherapy cause cancer", "cancer", "chemotherapy"],
      ["hepatitis B from a blood transfusion", "liver_segments_back"],
      ["pneumonia after chemotherapy", "pneumonia"],
      // The place asked for.
      ["where does chemotherapy go for liver cancer", "liver_segments_back"],
      ["what a hip replacement replaces", "hip"],
      // No drawing is of these, and none is first for having a word of one.
      ["side effects of steroids for asthma", "airway_wall"],
      ["antivirals for hepatitis C", "liver_segments_back"],
      ["statins for a heart attack", "atherosclerosis"],
    ] as const) {
      assert.deepEqual(
        (await both.search(query, { limit: first.length })).map((c) => c.name),
        first,
        query,
      );
    }
  });

  void test("asks for a cough, and for whooping cough where it happens", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string) =>
      (await both.search(query, { limit: 20 })).map((c) => c.name);
    for (const query of ["cough", "why do I cough", "why we cough"]) {
      assert.equal((await found(query))[0], "cough", query);
    }
    // Whooping cough is found by its place, and a cough after it.
    for (const query of [
      "what whooping cough is",
      "how bacteria cause whooping cough",
    ]) {
      assert.equal((await found(query))[0], "segmental_bronchi", query);
    }
    for (const [query, name] of [
      ["what asthma does", "airway_wall"],
      ["what chronic bronchitis is", "copd"],
      ["mucus", "airway_wall"],
      ["breath", "chest_inside"],
    ] as const) {
      assert.equal((await found(query))[0], name, query);
    }
  });

  void test("asks what moves the air of the breath, and takes no other question on breathing", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 3 }))[0]?.name;
    for (const [query, name] of [
      ["why does air go into the lungs", "air_in_and_out"],
      ["inhalation", "air_in_and_out"],
      ["exhalation", "air_in_and_out"],
      ["inhale and exhale", "air_in_and_out"],
      ["how we breathe", "chest_inside"],
      ["why do we breathe", "chest_inside"],
      ["breathing", "chest_inside"],
      ["breath", "chest_inside"],
      ["how the diaphragm moves", "diaphragm"],
      ["diaphragm", "diaphragm"],
      ["how the lungs work", "lungs_inside"],
      ["lungs", "lungs"],
      ["asthma", "airway_wall"],
      ["hiccups", "hiccup"],
      ["how fish breathe", "gill"],
      ["how whales breathe", "blue_whale"],
      ["how do frogs breathe", "red_eyed_tree_frog"],
      ["how do dolphins breathe", "bottlenose_dolphin"],
    ] as const) {
      assert.equal(await first(query), name, query);
    }
  });

  void test("asks how a heart beats of the one that beats, and its parts of the hearts true to life", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 3 }))[0]?.name;
    for (const [query, name] of [
      ["how does blood flow through the heart", "beating_heart"],
      ["why does my heart go thump thump", "beating_heart"],
      ["heart sounds", "beating_heart"],
      ["lub dub", "beating_heart"],
      ["heartbeat", "beating_heart"],
      ["systole and diastole", "beating_heart"],
      ["how the heart pumps blood to the body", "heart_left_side"],
      ["what are the heart valves for", "heart_valves"],
      ["what is a heart murmur", "heart_valves"],
      ["how does the heart know when to beat", "heart_conduction"],
      ["heart", "heart"],
      ["parts of the heart", "heart"],
      ["heart failure", "heart_chambers"],
      ["heart attack", "atherosclerosis"],
      ["how blood gets oxygen", "pulmonary_alveolus"],
      ["pulse", "arm_arteries"],
      // Its valves' cords and its sounds are none of the voice's. What makes
      // a sound was the ear's until sound had a drawing of its own.
      ["how the vocal cords make sound", "vocal_folds"],
      ["what makes a sound", "sound"],
    ] as const) {
      assert.equal(await first(query), name, query);
    }
  });

  void test("asks what tells a cell to divide, and how it divides, of two drawings", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) =>
      (await both.search(query, { limit: 3 }))[0]?.name;
    for (const [query, name] of [
      ["how does a cell know when to divide", "cell_cycle"],
      ["how do cells know when to stop dividing", "cell_cycle"],
      ["the cell cycle", "cell_cycle"],
      ["cell cycle checkpoints", "cell_cycle"],
      ["growth factors", "cell_cycle"],
      ["how do cells divide", "animal_cell"],
      ["cell division", "animal_cell"],
      ["mitosis", "animal_cell"],
      ["what is mitosis", "animal_cell"],
      ["dividing cells", "animal_cell"],
      ["how do cancer cells grow", "cancer"],
      ["why do cancer cells keep dividing", "cancer"],
      ["how do checkpoint inhibitors work", "immunotherapy"],
      ["menstrual cycle", "menstrual_cycle"],
      // Parkinson's disease takes its own names, and leaves the brain, its
      // parts, dopamine, memory, sleep and smell to what draws them.
      ["Parkinson's", "parkinsons_disease"],
      ["what is Parkinson's disease?", "parkinsons_disease"],
      ["why do people with Parkinson's shake", "parkinsons_disease"],
      ["Lewy bodies", "parkinsons_disease"],
      ["deep brain stimulation", "parkinsons_disease"],
      ["Parkinson's treatment", "parkinsons_disease"],
      ["brain", "brain_base"],
      ["basal ganglia", "basal_ganglia"],
      ["substantia nigra", "basal_ganglia"],
      ["dopamine", "basal_ganglia"],
      ["memory", "memory"],
      ["sleep", "sleep_stages"],
      ["smell", "smell"],
      // Dementia and Alzheimer's disease take their own names, and what isn't
      // dementia; memory, the hippocampus and the brain are others' to draw.
      ["what is dementia?", "alzheimers_disease"],
      ["Alzheimer's", "alzheimers_disease"],
      ["is dementia the same as Alzheimer's", "alzheimers_disease"],
      ["forgetting", "alzheimers_disease"],
      ["sudden confusion", "alzheimers_disease"],
      ["amyloid plaques", "alzheimers_disease"],
      ["blood test for Alzheimer's", "alzheimers_disease"],
      ["hippocampus", "brain_deep"],
      ["brain disease", "stroke"],
      ["getting older", "decompression_sickness"],
      // Seizures and epilepsy take their own names and what to do; what can set
      // one off, and what looks like one, are others' to draw.
      ["seizure", "epilepsy"],
      ["what to do when someone has a seizure", "epilepsy"],
      ["what is epilepsy", "epilepsy"],
      ["convulsions", "epilepsy"],
      ["epileptic fit", "epilepsy"],
      ["having a fit", "epilepsy"],
      ["absence seizure", "epilepsy"],
      ["photosensitive epilepsy", "epilepsy"],
      ["fever", "fever"],
      ["migraine", "migraine"],
      ["neuron", "neuron"],
      ["action potential", "neuron"],
      ["brain waves", "sleep_stages"],
      ["flashing lights", "common_eastern_firefly"],
      ["ketogenic diet", "ketosis"],
      ["first aid", "cardiac_arrest"],
      ["head injury", "concussion"],
      ["low blood sugar", "blood_sugar_balance"],
      ["sudden death", "apoptosis_pathways"],
      // Depression takes its own names, and anyone who asks about suicide, who
      // has to find where help is. A cell's death, a migraine's wave and the
      // rest are others' to draw.
      ["depression", "depression"],
      ["what is depression", "depression"],
      ["postpartum depression", "depression"],
      ["seasonal affective disorder", "depression"],
      ["bipolar disorder", "depression"],
      ["antidepressants", "depression"],
      ["SSRI", "depression"],
      ["side effects of antidepressants", "depression"],
      ["chemical imbalance", "depression"],
      ["sadness", "depression"],
      ["mental illness", "depression"],
      ["low mood", "depression"],
      ["how to help someone with depression", "depression"],
      ["suicide", "depression"],
      ["suicidal thoughts", "depression"],
      ["thinking about suicide", "depression"],
      ["suicide prevention", "depression"],
      ["crisis line", "depression"],
      ["cell suicide", "apoptosis_pathways"],
      ["apoptosis", "apoptosis_pathways"],
      ["cortical spreading depression", "migraine"],
      ["long-term depression", "memory"],
      ["migraine", "migraine"],
      ["serotonin", "gut_brain_axis"],
      ["stress", "stress_hormones"],
      ["walking", "muscle_repair"],
      ["exercise", "muscle_repair"],
      ["illness", "decompression_sickness"],
      ["having a baby", "baby_in_womb"],
      // The Earth's plates take earthquakes, volcanoes and tsunamis, which
      // The Earth's plates take earthquakes, magma and tsunamis, which
      // found nothing or the placenta. Drift in genes, the reef, the cycle of
      // carbon and a snail's mantle are others' to draw.
      ["plate tectonics", "plate_tectonics"],
      ["tectonic plates", "plate_tectonics"],
      ["continental drift", "plate_tectonics"],
      ["earthquake", "plate_tectonics"],
      ["why do earthquakes happen", "plate_tectonics"],
      ["what to do in an earthquake", "plate_tectonics"],
      ["richter scale", "plate_tectonics"],
      ["san andreas fault", "plate_tectonics"],
      ["magma", "plate_tectonics"],
      ["tsunami", "plate_tectonics"],
      ["subduction", "plate_tectonics"],
      ["inside the earth", "plate_tectonics"],
      ["how mountains form", "plate_tectonics"],
      ["mountains", "plate_tectonics"],
      ["coral reef", "coral_reef"],
      ["carbon cycle", "carbon_cycle"],
      ["crust", "breadcrumb_sponge"],
      ["mantle", "garden_snail"],
      ["placenta", "placenta"],
      ["waves", "sleep_stages"],
      ["ground", "medium_ground_finch"],
      // A volcano takes its eruption, what comes out of it and its kinds.
      // Magma and mountains stay with the plates, and a cone, a shield and
      // bubbles of other kinds with what they found.
      ["volcano", "volcano"],
      ["why do volcanoes erupt", "volcano"],
      ["how does a volcano erupt", "volcano"],
      ["volcanic eruption", "volcano"],
      ["eruption", "volcano"],
      ["lava", "volcano"],
      ["ash", "volcano"],
      ["magma chamber", "volcano"],
      ["types of volcanoes", "volcano"],
      ["caldera", "volcano"],
      ["stratovolcano", "volcano"],
      ["shield volcano", "volcano"],
      ["mount st. helens", "volcano"],
      ["pyroclastic flow", "volcano"],
      ["lahar", "volcano"],
      ["can eruptions be predicted", "volcano"],
      ["what to do when a volcano erupts", "volcano"],
      ["do volcanoes affect the climate", "volcano"],
      ["hot spot", "plate_tectonics"],
      ["atoll", "coral_reef"],
      ["bubbles", "decompression_sickness"],
      ["shield", "common_brittle_star"],
      ["ear crystals", "ear_crystals"],
      ["layers", "skin_layers"],
      ["chamber", "heart_chambers"],
      ["valley", "grooved_brain_coral"],
      ["sunlight", "euglena_gracilis"],
      ["mask", "sleep_apnea"],
      // Rocks take their kinds and cycle, minerals, crystals and fossils, which
      // found the kelp, the teeth, the ear and the Cambrian. What lived, the
      // plates, the volcano and the reef keep their own.
      ["rock cycle", "rock_cycle"],
      ["rocks", "rock_cycle"],
      ["types of rocks", "rock_cycle"],
      ["igneous", "rock_cycle"],
      ["sedimentary", "rock_cycle"],
      ["metamorphic", "rock_cycle"],
      ["granite", "rock_cycle"],
      ["how do rocks form", "rock_cycle"],
      ["how do fossils form", "rock_cycle"],
      ["fossils", "rock_cycle"],
      ["petrified wood", "rock_cycle"],
      ["amber", "rock_cycle"],
      ["carbon dating", "rock_cycle"],
      ["half-life", "rock_cycle"],
      ["radioactive decay", "rock_cycle"],
      ["how do we know how old rocks are", "rock_cycle"],
      ["minerals", "rock_cycle"],
      ["what is a mineral", "rock_cycle"],
      ["crystals", "rock_cycle"],
      ["how do crystals form", "rock_cycle"],
      ["mohs hardness scale", "rock_cycle"],
      ["grand canyon", "rock_cycle"],
      ["rock layers", "rock_cycle"],
      ["erosion", "rock_cycle"],
      ["dinosaurs", "stegosaurus"],
      ["bone", "skeleton"],
      ["lava", "volcano"],
      ["earthquake", "plate_tectonics"],
      ["limestone", "coral_reef"],
      ["trilobite", "cambrian_explosion"],
      ["cambrian explosion", "cambrian_explosion"],
      ["mass extinction", "mass_extinctions"],
      ["ammonite", "mass_extinctions"],
      ["shells", "common_whelk"],
      ["tooth decay", "tooth_decay"],
      ["kelp", "bull_kelp"],
      ["pigeon", "rock_pigeon"],
      // How old the Earth is, its history and its ages, which found the volcano
      // or a headache. How lands move, what killed the dinosaurs, the burst of
      // animals and oxygen in the air are others'.
      ["how old is the earth", "earth_history"],
      ["age of the earth", "earth_history"],
      ["history of the earth", "earth_history"],
      ["geological time", "earth_history"],
      ["geologic time scale", "earth_history"],
      ["deep time", "earth_history"],
      ["pangaea", "earth_history"],
      ["supercontinent", "earth_history"],
      ["ice age", "earth_history"],
      ["how did the earth form", "earth_history"],
      ["how did the moon form", "earth_history"],
      ["snowball earth", "earth_history"],
      ["first life on earth", "earth_history"],
      ["meteorites", "earth_history"],
      ["lord kelvin", "earth_history"],
      ["mesozoic", "earth_history"],
      ["precambrian", "earth_history"],
      ["future of the earth", "earth_history"],
      ["how continents moved", "earth_history"],
      ["continental drift", "plate_tectonics"],
      ["plate tectonics", "plate_tectonics"],
      ["mass extinction", "mass_extinctions"],
      ["great oxidation", "great_oxidation"],
      ["cambrian explosion", "cambrian_explosion"],
      ["old age", "osteoporosis"],
      ["how old are rocks", "rock_cycle"],
      ["glaciers", "ecological_succession"],
      ["evolution", "eye_evolution"],
      ["dinosaurs", "stegosaurus"],
      // Light and color, the first of physics: "why is the sky blue" found the
      // great oxidation and "rainbow" nothing. A lens by itself is the eye's, and
      // a convex one light's; color blindness, sunburn and waves of other kinds
      // stay where they were.
      ["light", "light"],
      ["what is light", "light"],
      ["why is the sky blue", "light"],
      ["why are sunsets red", "light"],
      ["rainbow", "light"],
      ["how does a rainbow form", "light"],
      ["double rainbow", "light"],
      ["refraction", "light"],
      ["reflection", "light"],
      ["prism", "light"],
      ["spectrum", "light"],
      ["visible light", "light"],
      ["color", "light"],
      ["mixing colors", "light"],
      ["primary colors", "light"],
      ["electromagnetic spectrum", "light"],
      ["wavelength", "light"],
      ["photons", "light"],
      ["double slit", "light"],
      ["how does a mirror work", "light"],
      ["convex lens", "light"],
      ["how does a lens work", "eye_evolution"],
      ["magnifying glass", "light"],
      ["total internal reflection", "light"],
      ["eye", "eye_inside"],
      ["vision", "retina"],
      ["how does the eye work", "eye_inside"],
      ["how does the eye focus", "eye_focus"],
      ["lens of the eye", "eye_evolution"],
      ["color blindness", "inheritance"],
      ["why are boys more likely to be color blind", "inheritance"],
      ["sunburn", "skin_layers"],
      ["photosynthesis", "photosynthesis"],
      ["waves", "sleep_stages"],
      ["why are leaves green", "photosynthesis"],
      ["cataract", "cataract"],
      // Sound, which found the inside of the ear, as it still does for hearing.
      // The voice, bats, ultrasound, an MRI and waves of other kinds stay.
      ["sound", "sound"],
      ["sound waves", "sound"],
      ["how does sound travel", "sound"],
      ["what is sound", "sound"],
      ["pitch", "sound"],
      ["loudness", "sound"],
      ["decibel", "sound"],
      ["how loud is too loud", "sound"],
      ["frequency", "sound"],
      ["echo", "sound"],
      ["doppler effect", "sound"],
      ["speed of sound", "sound"],
      ["sound in space", "sound"],
      ["resonance", "sound"],
      ["musical notes", "sound"],
      ["harmonics", "sound"],
      ["why does thunder come after lightning", "sound"],
      ["violin", "sound"],
      ["wavelength", "light"],
      ["hearing", "ear_inside"],
      ["hearing loss", "ear"],
      ["ear", "ear"],
      ["how do we hear", "ear_inside"],
      ["voice", "vagus_nerves"],
      ["bat", "egyptian_fruit_bat"],
      ["echolocation", "egyptian_fruit_bat"],
      ["ultrasound", "baby_in_womb"],
      ["MRI", "mri_scanner"],
      ["earthquake", "plate_tectonics"],
      // An ear infection takes its own names, and earache; how we hear, the
      // eardrum, balance, a cold and infection are others' to answer.
      ["what is an ear infection?", "otitis_media"],
      ["ear infection", "otitis_media"],
      ["middle ear infection", "otitis_media"],
      ["my child's ear hurts", "otitis_media"],
      ["otitis media", "otitis_media"],
      ["why do kids get ear infections", "otitis_media"],
      ["burst eardrum", "otitis_media"],
      ["glue ear", "otitis_media"],
      ["earache", "otitis_media"],
      ["ear", "ear"],
      ["eardrum", "ear_inside"],
      ["how do we hear", "ear_inside"],
      ["eustachian tube", "ear_inside"],
      ["balance", "ear_balance"],
      ["a cold", "antibiotic"],
      ["antibiotics", "antibiotic"],
      // Endometriosis takes its own names, and leaves the uterus, the ovary,
      // the cycle, a period and its cramps, and pregnancy where they were.
      ["what is endometriosis?", "endometriosis"],
      ["why does endometriosis hurt", "endometriosis"],
      ["can you get pregnant with endometriosis", "endometriosis"],
      ["retrograde menstruation", "endometriosis"],
      ["lining of the uterus", "menstrual_cycle"],
      ["period", "menstrual_cycle"],
      ["period cramps", "menstrual_cycle"],
      ["what does the uterus do", "uterus_inside"],
      ["ovary", "female_reproductive_side"],
      ["pregnancy", "baby_in_womb"],
    ] as const) {
      assert.equal(await first(query), name, query);
    }
  });

  void test("asks who is related to whom of the tree, and all else of the living things named", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string) => (await both.search(query))[0]?.name;
    for (const query of [
      "are birds dinosaurs",
      "is a bird a dinosaur",
      "are birds reptiles",
      "what are whales related to",
      "are whales related to hippos",
      "closest relative of the hippo",
      "what is the closest living relative of the blue whale",
      "is a killer whale related to a dolphin",
      "are humans related to chimpanzees",
      "are lions and tigers in the same family",
    ]) {
      assert.equal(await first(query), "cladogram", query);
    }
    // The things asked about come right after it.
    assert.equal(
      (await both.search("closest relative of the hippo"))[1]?.name,
      "hippopotamus",
    );
    for (const [query, name] of [
      // Nothing is asked of kin.
      ["what does an owl eat", "barn_owl"],
      ["hippo", "hippopotamus"],
      // A thing that is drawn, or two groups the tree doesn't speak of.
      ["is a mushroom a plant", "field_mushroom"],
      ["is a spider an insect", "european_garden_spider"],
      ["is a whale a mammal", "blue_whale"],
      // Related, but not by descent.
      ["are fleas related to plague", "cat_flea"],
      ["is mad cow disease related to cows", "cow"],
      // A virus is on no tree of living things.
      ["is the flu related to a virus", "influenza_a_virus"],
      ["are viruses related to bacteria", "bacteriophage_t4"],
    ] as const) {
      assert.equal(await first(query), name, query);
    }
  });

  void test("asks a person's body, and no living thing the question doesn't name", async () => {
    const person = (query: string) => parseQuery(query).person === true;
    assert.ok(person("how does a baby grow in mommy's tummy"));
    assert.ok(person("why do I shiver"));
    // A type, not a person; anyone, not a person; and any animal's mother.
    assert.ok(!person("MHC class I antigen presentation"));
    assert.ok(!person("a worm that grows back when you cut it"));
    assert.ok(!person("how a mother kangaroo carries her joey"));
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = await both.search("How does a baby grow in mommy's tummy?");
    // A drawing of no kind of living thing may be of a person's body.
    assert.equal(found[0]?.name, "baby_in_womb");
    const kinds = new Set(
      figures(SPECIES)
        .filter((e) => e.terms.some((t) => t.startsWith("NCBITaxon:")))
        .map((e) => e.name),
    );
    assert.deepEqual(
      found.filter((c) => kinds.has(c.name)).map((c) => c.name),
      [],
    );
    // A living thing it names is what it asks about, whoever's it is, and
    // "we" as everyone asks of it too.
    assert.equal((await both.search("fleas on my dog"))[0]?.name, "cat_flea");
    assert.equal(
      (await both.search("How do we know dinosaurs had feathers"))[0]?.name,
      "velociraptor",
    );
    const fish = await both.search("why can't we breathe underwater like fish");
    assert.equal(fish[0]?.name, "gill");
    assert.ok(kinds.has(fish[1]!.name));
    // No drawing is of a fossil or an ape, and none is given for one.
    assert.ok(person("how do we know how old a fossil is"));
    assert.deepEqual(
      (await both.search("our closest relatives")).map((c) => c.name),
      [],
    );
  });

  void test("asks an animal's body of the animal, not of a drawing of a person, however it is filed", async () => {
    const species = figures(SPECIES);
    const of = (name: string) => species.find((e) => e.name === name);
    // A figure of the anatomy family is of a person's body, and so is a
    // drawing that says so; a cell, which people and animals share, isn't.
    assert.equal(entry("heart_inside").person, true);
    assert.equal(of("sneeze")?.person, true);
    assert.equal(of("beating_heart")?.person, true);
    assert.equal(of("animal_cell")?.person, undefined);
    const both = sqlCatalog(index([...figures(), ...species]));
    const first = async (query: string) => (await both.search(query))[0]?.name;
    // Asked of no animal, the person's drawings answer.
    assert.equal(await first("why do we sneeze"), "sneeze");
    // Asked of a dog, the dog comes first, and the child sneezing after.
    const dogs = (await both.search("why do dogs sneeze")).map((c) => c.name);
    assert.equal(dogs[0], "dog");
    assert.ok(dogs.includes("sneeze"));
    // It is what the drawing says of itself that moves it: unsaid, the
    // child sneezing would answer for the dog.
    const unsaid = sqlCatalog(
      index([
        ...figures(),
        ...species.map((e) => {
          if (e.name !== "sneeze") {
            return e;
          }
          const { person: _, ...unsaid } = e;
          return unsaid;
        }),
      ]),
    );
    assert.equal(
      (await unsaid.search("why do dogs sneeze"))[0]?.name,
      "sneeze",
    );
    // A heart beating in a child is no dog's heart.
    const hearts = (await both.search("how does a dog's heart work")).map(
      (c) => c.name,
    );
    const beating = hearts.indexOf("beating_heart");
    assert.ok(hearts.includes("dog"));
    assert.ok(beating === -1 || beating > hearts.indexOf("dog"));
  });

  void test("asks an animal's insides of that animal, or one of its kind, and a cut-open drawing of another gains nothing", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const names = async (query: string) =>
      (await both.search(query)).map((c) => c.name);
    // A whale, drawn whole, before a frog or a fish drawn cut open with a
    // heart, and before the heart of a person.
    const whale = await names("how does a whale's heart work");
    assert.equal(whale[0], "blue_whale");
    for (const other of [
      "heart_inside",
      "african_clawed_frog",
      "atlantic_salmon",
    ]) {
      const at = whale.indexOf(other);
      assert.ok(at === -1 || at > 2, `${other} at ${at}`);
    }
    // One of the kind named answers for it, by any name it goes by.
    assert.equal(
      (await names("how snakes move without legs"))[0],
      "common_garter_snake",
    );
    assert.equal(
      (await names("is a pill bug an insect"))[0],
      "common_pill_woodlouse",
    );
    assert.equal((await names("how do fish breathe"))[0], "gill");
    assert.equal(
      (await names("how does a frog's heart work"))[0],
      "red_eyed_tree_frog",
    );
  });

  void test("asks for feeding by how a thing eats, never by what it eats", async () => {
    assert.deepEqual(parseQuery("how do fungi eat").words, [
      ["fungi"],
      ["feeding"],
    ]);
    assert.deepEqual(parseQuery("what eats what in a pond").words, [["pond"]]);
    assert.deepEqual(parseQuery("what does an owl eat").words, [["owl"]]);
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = await both.search("how do fungi eat", { limit: 6 });
    // The lichen's alga feeds it, so the six that digest come before it.
    for (const e of found) {
      assert.ok(
        (e.motions ?? []).some(([m]) => m === "feed"),
        e.name,
      );
    }
  });

  void test("reads a plural's word as a verb between what does it and what it is done to", async () => {
    // Said of carbon dioxide and done to the blood, "leaves" asks for no
    // leaf. Before a verb, after "the" or after "many", a word is the
    // noun it is.
    for (const [query, words] of [
      [
        "how carbon dioxide leaves the blood",
        ["carbon", "dioxide", "leaving", "blood"],
      ],
      ["when a virus leaves it", ["virus", "leaving"]],
      ["why do leaves lose water", ["leaves", "lose", "water"]],
      ["how many legs a centipede has", ["many", "legs", "centipede"]],
    ] as const) {
      assert.deepEqual(
        parseQuery(query).words.map(([w]) => w),
        words,
        query,
      );
    }
    assert.ok(
      parseQuery("why do leaves lose water").words[0]!.includes("leaf"),
    );
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    assert.equal(
      (
        await both.search("how carbon dioxide leaves the blood", { limit: 1 })
      )[0]?.name,
      "gas_exchange",
    );
  });

  void test("looks for no count of one, and no verb that says nothing of its own", () => {
    for (const [query, words] of [
      ["why flamingos stand on one leg", ["flamingos", "stand", "leg"]],
      ["where do molehills come from", ["molehills"]],
      ["why do we need oxygen", ["oxygen"]],
    ] as const) {
      assert.deepEqual(
        parseQuery(query).words.map(([w]) => w),
        words,
        query,
      );
    }
  });

  void test("a word that only says which, in a kind's name, asks for the kind beside its noun alone", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (q: string): Promise<CatalogEntry> =>
      (await both.search(q, { limit: 1 }))[0]!;
    // Every plant is of the "green plants", and none is what is asked of.
    assert.equal((await first("why are leaves green")).name, "photosynthesis");
    assert.match((await first("green plants")).kinds ?? "", /plants/);
    assert.match((await first("old world monkeys")).kinds ?? "", /monkeys/);
  });

  void test("files a species' part under the parts its drawing holds it within", async () => {
    const rose = figures(SPECIES).find((e) => e.name === "dog_rose")!;
    const classes = (key: string): string =>
      rose.parts.find((p) => p.key === key)?.classes ?? "";
    assert.match(classes("ovary"), /\bflower\b/);
    assert.match(classes("ovary"), /\bpistil\b/);
    assert.doesNotMatch(classes("flower"), /\bflower\b/);
    // "Parts of a flower" asks for one drawn with the parts flowers
    // share, not with the most parts of a flower of its own.
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const [first] = await both.search("parts of a flower", { limit: 1 });
    const inFlower = first!.parts
      .filter((p) => /\bflower\b/.test(p.classes ?? ""))
      .map((p) => p.key);
    for (const part of [/sepal/i, /petal/i, /stamen/i, /pistil/i]) {
      assert.ok(
        inFlower.some((key) => part.test(key)),
        `${first!.name}: ${String(part)}`,
      );
    }
  });

  void test("finds a germ by what it infects only where it is asked about", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const first = async (query: string): Promise<string | undefined> =>
      (await both.search(query, { limit: 1 }))[0]?.name;
    // A host and a sign of what the germ does to it, or its name.
    assert.equal(
      await first("what makes tomato leaves mottled"),
      "tobacco_mosaic_virus",
    );
    assert.equal(await first("flu in pigs"), "influenza_a_virus");
    assert.equal(await first("fleas on my dog"), "cat_flea");
    // The host alone, or with a word that only says which germ.
    assert.equal(await first("parts of a tomato"), "tomato");
    assert.equal(await first("tomato plant"), "tomato");
    assert.equal(await first("parts of a pig"), "pig");
    const [tmv] = figures(SPECIES).filter(
      (e) => e.name === "tobacco_mosaic_virus",
    );
    assert.match(tmv!.hosts ?? "", /\btomato\b/);
    assert.doesNotMatch(tmv!.kinds ?? "", /\btomato\b/);
  });

  void test("a drawing that gains a state is found as before by whatever doesn't ask for it", async () => {
    const entries = [...figures(), ...figures(SPECIES)];
    // None is left out before it is ranked.
    assert.ok(entries.length < CANDIDATES);
    // Every other species can do one thing more, and has the parts for it.
    const more = entries.map((e, i) =>
      e.use === undefined || i % 2 === 1
        ? e
        : {
            ...e,
            motions: [
              ...(e.motions ?? []),
              ["zorb", "zorb zorbing zorbed"] as const,
            ],
            parts: [
              ...e.parts,
              ...["quux", "blarg", "fnord"].map((key) => ({
                key,
                name: `${key} of the zorb`,
              })),
            ],
          },
    );
    const before = sqlCatalog(index(entries));
    const after = sqlCatalog(index(more));
    const asked = [...QUESTIONS, ...ANATOMY].filter((_, i) => i % 20 === 0);
    for (const { ask } of asked) {
      const answer = async (from: typeof before) =>
        (await from.search(ask, { limit: ASSETS_MAX })).map(
          (e) => `${e.name} ${e.score}`,
        );
      assert.deepEqual(await answer(after), await answer(before), ask);
    }
    // And it is found by what it gained.
    const zorbs = await after.search("what zorbs", { limit: ASSETS_MAX });
    assert.equal(zorbs.length, ASSETS_MAX);
  });

  void test("asks for what flies by its flight, and why one can't by its wing", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = (query: string) => both.search(query, { limit: ASSETS_MAX });
    const of = (e: CatalogEntry, kind: string) =>
      (e.kinds ?? "").split(" ").includes(kind);
    // Those that fly, and never a penguin for its wings.
    for (const e of await found("how birds fly")) {
      assert.ok(of(e, "birds"), e.name);
      assert.ok(
        (e.motions ?? []).some(([how]) => how === "flap"),
        e.name,
      );
    }
    for (const e of (await found("why penguins can't fly")).slice(0, 3)) {
      assert.ok(of(e, "penguins"), e.name);
    }
  });

  void test("asks inside a thing by its internal organs, and by no name with the word", () => {
    const q = parseQuery("a fish's internal organs");
    assert.equal(q.inside, true);
    assert.deepEqual(q.words, [["fish"]]);
    for (const query of [
      "the internal carotid artery",
      "internal jugular vein",
      "internal organs",
      "electric organs",
    ]) {
      assert.equal(parseQuery(query).inside, undefined, query);
    }
  });

  void test("finds a member of the group a query names before a figure of the body", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = (query: string) => both.search(query, { limit: ASSETS_MAX });
    // No figure of the body is a fish or a frog, and people are mammals.
    for (const query of ["fish internal organs", "frog organs"]) {
      for (const e of (await found(query)).slice(0, 5)) {
        assert.ok(e.use !== undefined, `${query}: ${e.name}`);
      }
    }
    const heart = await found("how a mammal's heart pumps");
    assert.equal(heart[0]!.name, "heart_chambers");
  });

  void test("a component whose state draws a condition is all of its site, as a figure named for it is", () => {
    const all = [...figures(), ...figures(SPECIES)];
    // Each figure of a site against itself drawn as a component would be,
    // its parts with no share, and a state named for a condition at them.
    for (const name of ["lungs", "knee_joint", "spine"]) {
      const site = all.find((e) => e.name === name)!;
      const conditions = [
        ...new Set(site.parts.flatMap((p) => p.conditions ?? [])),
      ].slice(0, 4);
      assert.ok(conditions.length > 0, name);
      const drawn = (condition?: string): CatalogEntry => ({
        ...site,
        use: "species",
        parts: site.parts.map(({ share: _, ...p }) => p),
        ...(condition === undefined
          ? {}
          : { motions: [["state", condition.toLowerCase()] as const] }),
      });
      for (const condition of conditions) {
        const q = parseQuery(`what ${condition} does to me`);
        const figure = scoreOf(site, q);
        assert.ok(scoreOf(drawn(condition), q) >= figure, condition);
        assert.ok(scoreOf(drawn(), q) < figure, condition);
      }
    }
  });

  void test("puts a still figure before one that moves something not asked about", async () => {
    // Where nothing draws a cataract itself, two eyes answer alike.
    const both = sqlCatalog(
      index(
        [...figures(), ...figures(SPECIES)].filter(
          (f) => f.name !== "cataract",
        ),
      ),
    );
    const asked = await both.search("what is a cataract", { limit: 2 });
    assert.deepEqual(
      asked.map((e) => e.name),
      ["eye_front_inside", "eye_focus"],
    );
    assert.equal(asked[0]!.score, asked[1]!.score);
    assert.equal(
      (await both.search("how the eye focuses", { limit: 1 }))[0]?.name,
      "eye_focus",
    );
    // What a thing does is what one named for it is drawn doing.
    assert.equal(parseQuery("what the semicircular canals do").doing, true);
    assert.equal(parseQuery("do").doing, undefined);
    assert.equal(
      (await both.search("what the semicircular canals do", { limit: 1 }))[0]
        ?.name,
      "ear_balance",
    );
  });

  void test("puts one that moves the thing asked about before others that have it alike", async () => {
    const species = figures(SPECIES);
    const both = sqlCatalog(index([...figures(), ...species]));
    const query = "what do stomata do";
    const opens = (e: CatalogEntry): boolean =>
      (e.motions ?? []).some(([how]) => how === "stomata");
    const asked = await both.search(query, { limit: 12 });
    assert.deepEqual(
      asked.filter((e) => !opens(e)).map((e) => e.name),
      [],
    );
    // Others only have stomata, and score the same.
    const alike = species.filter(
      (e) => scoreOf(e, parseQuery(query)) === asked[0]!.score,
    );
    assert.ok(alike.some((e) => !opens(e)));
  });

  void test("puts one whose title says the thing asked about before others that score alike", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const asked = await both.search("how does oxygen get into cells", {
      limit: 3,
    });
    assert.equal(asked[0]!.score, asked[1]!.score);
    assert.equal(asked[0]!.name, "cell_membrane");
    // A drawing made since can't turn them over, by how often it has the words.
    const others = figures(SPECIES).filter((e) => e.name !== "blood_types");
    const fewer = sqlCatalog(index([...figures(), ...others]));
    assert.equal(
      (await fewer.search("how does oxygen get into cells", { limit: 1 }))[0]
        ?.name,
      "cell_membrane",
    );
  });

  void test("asks how a thing is made of one that shows it forming, where others only have it", async () => {
    assert.equal(parseQuery("how does a flower make a seed").making, true);
    assert.equal(parseQuery("flower and seed").making, undefined);
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const asked = await both.search("how does a flower make a seed", {
      limit: 12,
    });
    const forms = asked.map((e) =>
      (e.motions ?? []).some(([, words]) => words.includes("forming")),
    );
    assert.equal(forms[0], true);
    // It only breaks a tie: no score changes.
    const had = await both.search("flower seed", { limit: 12 });
    assert.deepEqual(
      asked.map((e) => e.score),
      had.map((e) => e.score),
    );
  });

  void test("asks for a cut through one thing, never through many", () => {
    for (const [query, inside] of [
      ["how blood flows through the heart", true],
      ["how light passes through a leaf", true],
      ["how the eye works", true],
      ["how monkeys swing through trees", undefined],
      ["how food moves through the digestive system", undefined],
    ] as const) {
      assert.equal(parseQuery(query).inside, inside, query);
    }
  });

  void test("finds a species by what its drawing can do", async () => {
    const both = sqlCatalog(index([...figures(), ...figures(SPECIES)]));
    const found = async (query: string, limit = 12) =>
      (await both.search(query, { limit })).map((c) => c.name);
    const best = async (query: string, names: readonly string[]) =>
      assert.deepEqual(
        (await found(query, names.length)).toSorted(),
        names,
        query,
      );
    // The cells that divide, each by its own division: a plant cell's
    // cell plate is not drawn, so it is found only as a cell.
    await best("mitosis", ["animal_cell", "budding_yeast", "lymphocyte"]);
    assert.equal((await found("mitosis")).length, 3);
    await best("cell division", [
      "animal_cell",
      "budding_yeast",
      "e_coli",
      "germ_cell",
      "lymphocyte",
    ]);
    await best("meiosis", ["germ_cell"]);
    await best("binary fission", ["e_coli"]);
    await best("metaphase", ["animal_cell", "lymphocyte"]);
    // Any plan's motions, as any: a frog hops, and so do a rabbit, a
    // kangaroo, a cricket and a flea.
    await best("hopping", [
      "american_bullfrog",
      "cat_flea",
      "common_field_grasshopper",
      "common_toad",
      "desert_locust",
      "house_cricket",
      "rabbit",
      "red_eyed_tree_frog",
      "red_kangaroo",
      "snowshoe_hare",
      // The strawberry poison frog hops too: ten is as many as are listed.
    ]);
    await best("hopping mammal", ["rabbit", "red_kangaroo", "snowshoe_hare"]);
    // The hare and the lynx by their names, and the rabbit and the cat by
    // theirs.
    await best("hare", ["snowshoe_hare"]);
    await best("lynx", ["canada_lynx"]);
    await best("why do snowshoe hares turn white", ["snowshoe_hare"]);
    await best("rabbit", ["rabbit"]);
    await best("cat", ["cat"]);
    await best("jumping insect", [
      "cat_flea",
      "common_field_grasshopper",
      "desert_locust",
      "house_cricket",
    ]);
    // Only the one that sings with its legs does.
    await best("grasshopper singing", ["common_field_grasshopper"]);
    await best("echolocation", [
      "bottlenose_dolphin",
      "egyptian_fruit_bat",
      "little_brown_bat",
      "orca",
      "sperm_whale",
    ]);
    // Of its plan, only those with the build for it.
    await best("snake swallowing", [
      "ball_python",
      "common_garter_snake",
      "king_cobra",
      "western_diamondback_rattlesnake",
    ]);
    await best("penguin swimming", [
      "adelie_penguin",
      "african_penguin",
      "emperor_penguin",
    ]);
    // Only what it takes: no penguin flies.
    const fly = await both.search("flying penguin", { limit: 3 });
    for (const c of fly) {
      const motions = (c.motions ?? []).map(([name]) => name);
      assert.ok(!motions.includes("flap"), c.name);
    }
    // The single-celled, by what English calls them all, beside the
    // figure of the gut's microbes, which draws them where most of ours live.
    const microbes = ["amoeba", "budding_yeast", "e_coli", "paramecium"];
    const withGut = [...microbes, "gut_microbiome"].toSorted();
    await best("microbe", withGut);
    await best("microbes", withGut);
    const germs = await found("germs", 5);
    for (const name of microbes) {
      assert.ok(germs.includes(name), `germs: ${germs.join(", ")}`);
    }
    await best("protozoa", ["amoeba", "paramecium"]);
    // So are a malaria parasite, and euglena, which makes nobody ill; one
    // more of "microbes", which finds the gut's first.
    for (const [query, limit] of [
      ["microbes", 7],
      ["microorganisms", 6],
      ["protists", 6],
    ] as const) {
      const all = await found(query, limit);
      for (const name of ["euglena_gracilis", "plasmodium_falciparum"]) {
        assert.ok(all.includes(name), `${query}: ${all.join(", ")}`);
      }
    }
    assert.ok((await found("germs", 5)).includes("plasmodium_falciparum"));
    assert.ok(!(await found("germs", 8)).includes("euglena_gracilis"));
    // A nerve's work is a neuron's, though it is filed under no system of
    // the body, as a nerve is; the nerves are still the nerves' figures.
    await best("how nerves carry signals", ["neuron"]);
    await best("action potential", ["neuron"]);
    await best("how neurons send signals", ["neuron"]);
    assert.ok(!(await found("nerves", 4)).includes("neuron"));
    // So is a muscle's a fiber's and a sarcomere's, and "muscles" are
    // still the muscles' figures.
    await best("how muscles contract", ["muscle_fiber", "sarcomere"]);
    await best("sliding filaments", ["sarcomere"]);
    assert.ok(
      !(await found("muscles", 6)).some((n) =>
        ["muscle_fiber", "sarcomere"].includes(n),
      ),
    );
    await best("white blood cells", ["lymphocyte", "neutrophil"]);
    await best("phagocytosis", ["amoeba", "neutrophil", "paramecium"]);
    await best("how white blood cells fight bacteria", ["neutrophil"]);
    // A virus is of a kind of its own, and is no cell: each is found by
    // its kind, its name and what it does, and none by the parts of the
    // cell it is drawn infecting.
    const viruses = figures(SPECIES)
      .filter((e) => e.kind === "virus")
      .map((e) => e.name)
      .toSorted();
    assert.equal(viruses.length, 8);
    for (const query of ["virus", "viruses", "parts of a virus"]) {
      assert.deepEqual((await found(query, 8)).toSorted(), viruses, query);
    }
    for (const [query, name] of [
      ["coronavirus", "sars_cov_2"],
      ["flu", "influenza_a_virus"],
      ["HIV", "hiv_1"],
      ["retrovirus", "hiv_1"],
      ["bacteriophage", "bacteriophage_t4"],
      ["structure of a bacteriophage", "bacteriophage_t4"],
      ["lytic cycle", "bacteriophage_t4"],
      ["lysogenic cycle", "bacteriophage_lambda"],
      ["prophage", "bacteriophage_lambda"],
      ["icosahedral capsid", "adenovirus"],
      ["helical capsid", "tobacco_mosaic_virus"],
      ["plant virus", "tobacco_mosaic_virus"],
      ["rabies", "rabies_virus"],
      ["bullet-shaped virus", "rabies_virus"],
      ["neuraminidase", "influenza_a_virus"],
      ["reverse transcriptase", "hiv_1"],
    ] as const) {
      await best(query, [name]);
    }
    await best("viral budding", ["hiv_1", "influenza_a_virus", "sars_cov_2"]);
    await best("how bacteria multiply", ["e_coli"]);
    for (const query of [
      "cell",
      "cells",
      "organelles",
      "nucleus",
      "bacteria",
    ]) {
      assert.ok(
        !viruses.includes((await found(query, 1))[0]!),
        `${query} comes to a virus`,
      );
    }
    // An answer says what each can do, as its component asks for it.
    const answer = searchAnswer(
      "mitosis",
      await both.search("mitosis", { limit: 1 }),
    );
    assert.match(answer, /\n {3}motions: divide$/);
  });

  void test("publishes a new version over the old, which stays kept", async () => {
    const db = index(figures());
    const [heart] = figures().filter((e) => e.name === "heart");
    const newer = { ...heart!, version: "fedcba9876543210" };
    for (const { sql, params } of publishStatements(newer, "2026-12-15")) {
      await db.all(sql, params);
    }
    const c = sqlCatalog(db);
    assert.equal(
      (await c.resolve(["heart"])).heart?.version,
      "fedcba9876543210",
    );
    // Indexed once, not twice.
    assert.equal(
      (await c.search("heart", { limit: 12 })).filter((x) => x.name === "heart")
        .length,
      1,
    );
    const kept = await db.all(
      "SELECT version FROM CatalogVersion WHERE name = ? ORDER BY version",
      ["heart"],
    );
    assert.deepEqual(
      kept.map((r) => r.version),
      ["0123456789abcdef", "fedcba9876543210"],
    );
  });

  void test("leaves a retired asset out of search and resolution", async () => {
    // "brain" is retired: it labeled the superior parietal lobule as
    // white matter. Search finds the brain's other figures instead.
    assert.equal(entry("brain").standing, "retired");
    const found = await names("brain", 12);
    assert.ok(!found.includes("brain"), found.join(", "));
    assert.ok(found.includes("brain_lobes"), found.join(", "));
    assert.deepEqual(await catalog.resolve(["brain"]), {});
    assert.deepEqual(Object.keys(await catalog.resolve(["brain_lobes"])), [
      "brain_lobes",
    ]);
  });
});
