import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";
import { MISPLACED } from "../scripts/anatomy.ts";
import type { Lists } from "../scripts/bodyparts3d.ts";
import { sided } from "../scripts/bodyparts3d.ts";
import * as digestive from "../scripts/body/digestive.ts";
import * as heart from "../scripts/body/heart.ts";
import { colorOf, naming, tissueOf, wholeOf } from "../scripts/body/keyed.ts";
import * as lungs from "../scripts/body/lungs.ts";
import { paired, together } from "../scripts/body/strays.ts";
import * as urinary from "../scripts/body/urinary.ts";
import type { Figure } from "../src/atlas.ts";

/** Every figure keyed by what shows. */
const DEFS = [heart, lungs, urinary, digestive].flatMap((s) => s.FIGURES);

const DIR = new URL("../anatomy/figures/", import.meta.url);

function read(name: string): Figure {
  return JSON.parse(
    fs.readFileSync(new URL(`${name}.json`, DIR), "utf8"),
  ) as Figure;
}

/** Lists of a few concepts, by name: is-a children and part-of wholes. */
function listsOf(
  isa: Record<string, string[]>,
  partof: Record<string, string[]>,
): Lists {
  const names = new Set([
    ...Object.keys(isa),
    ...Object.values(isa).flat(),
    ...Object.keys(partof),
    ...Object.values(partof).flat(),
  ]);
  const id = new Map([...names].map((n, i) => [n, `FMA${i + 1}`]));
  const of = (n: string) => id.get(n)!;
  return {
    name: new Map([...id].map(([n, i]) => [i, n])),
    id,
    kids: new Map(Object.entries(isa).map(([p, cs]) => [of(p), cs.map(of)])),
    wholes: new Map(
      Object.entries(partof).map(([c, ws]) => [of(c), ws.map(of)]),
    ),
    isa: new Map(),
    partof: new Map(),
  };
}

void suite("the figures keyed by what shows", () => {
  void test("a term's tissue reads the whole term, not a word in it", () => {
    assert.equal(tissueOf("gallbladder"), "bile");
    assert.equal(tissueOf("urinary bladder"), "urinary");
    assert.equal(tissueOf("mesentery of small intestine"), "mesentery");
    assert.equal(tissueOf("hepatovenous segment iv"), "liver");
    assert.equal(tissueOf("right hepatic vein"), "vein");
    assert.equal(tissueOf("arteria princeps pollicis"), "artery");
    assert.equal(tissueOf("great cardiac vein"), "cardiac_vein");
    assert.equal(tissueOf("cavity of left ventricle"), undefined);
  });

  void test("blood's color is what it carries: the lungs' vessels the other way", () => {
    assert.equal(colorOf("artery", false), "oxygenated");
    assert.equal(colorOf("artery", true), "deoxygenated");
    assert.equal(colorOf("vein", false), "deoxygenated");
    assert.equal(colorOf("vein", true), "oxygenated");
  });

  void test("a side that names part of one organ is not the body's side", () => {
    assert.deepEqual(sided("right femoral artery"), {
      side: "right",
      kind: "femoral artery",
    });
    assert.deepEqual(
      sided("lateral branch of right superior cerebellar artery").side,
      "right",
    );
    assert.equal(sided("left coronary artery").side, null);
    assert.equal(sided("circumflex branch of left coronary artery").side, null);
    assert.equal(sided("right portal vein").side, null);
    assert.equal(sided("wall of right atrium").side, null);
    assert.equal(sided("left gastric artery").side, null);
    assert.equal(sided("medial head of right gastrocnemius").side, "right");
    assert.equal(sided("right posterior cusp of aortic valve").side, null);
  });

  void test("a lay name replaces a term a patient would misread", () => {
    assert.deepEqual(naming("hepatovenous segment vii"), {
      key: "liver_segment_vii",
      name: "Liver segment VII",
    });
    assert.equal(
      naming("right apical segmental bronchial tree").name,
      "Right apical segmental bronchus",
    );
    assert.equal(naming("urinary bladder").name, "Bladder");
    assert.equal(naming("right ureter").key, "right_ureter");
  });

  void test("a whole is the nearest of the same tissue, by part-of, else by the class that names it, on its side", () => {
    const lists = listsOf(
      {
        "tributary of popliteal vein": ["genicular vein"],
        "genicular vein": ["right genicular vein", "left genicular vein"],
        vein: ["popliteal vein"],
        "popliteal vein": ["right popliteal vein", "left popliteal vein"],
      },
      {
        "trunk of right coronary artery": ["right coronary artery"],
        "right coronary artery": ["coronary arterial tree"],
      },
    );
    const id = (n: string) => lists.id.get(n)!;
    assert.equal(
      wholeOf(lists, id("trunk of right coronary artery"), null),
      id("right coronary artery"),
    );
    // A tree every vessel is part of is no whole.
    assert.equal(wholeOf(lists, id("right coronary artery"), null), null);
    assert.equal(
      wholeOf(lists, id("right genicular vein"), "right"),
      id("right popliteal vein"),
    );
    assert.equal(
      wholeOf(lists, id("left genicular vein"), "left"),
      id("left popliteal vein"),
    );
  });

  void test("every figure is an asset filed for search, its parts keyed and named, each with its FMA concepts", () => {
    for (const def of DEFS) {
      const f = read(def.name);
      assert.equal(f.name, def.name);
      assert.equal(f.sources[0]!.id, "bodyparts3d");
      assert.ok((f.regions ?? []).length > 0, `${def.name} has no region`);
      assert.ok((f.systems ?? []).length > 0, `${def.name} has no system`);
      const keys = f.parts.map((p) => p.key);
      assert.equal(new Set(keys).size, keys.length, `${def.name}: a key twice`);
      for (const p of f.parts) {
        assert.match(p.key, /^[a-z0-9_]+$/, `${def.name}.${p.key}`);
        assert.match(p.name, /^[A-Z]/, `${def.name}.${p.key}`);
        assert.ok(
          (p.terms?.fma ?? []).length > 0,
          `${def.name}.${p.key} has no concept`,
        );
      }
      for (const d of f.body.left === undefined
        ? [f.body]
        : [f.body, f.body.left]) {
        assert.deepEqual(
          d.parts.map((p) => p.key).sort(),
          [...keys].sort(),
          `${def.name}: a drawing's keys differ from its head's`,
        );
      }
    }
  });

  void test("the Human Reference Atlas's parts each have FMA concepts, every one checked", () => {
    for (const [name, { terms }] of [
      ["lungs", lungs.SYSTEM],
      ["lungs_inside", lungs.SYSTEM],
      ["airways", lungs.SYSTEM],
      ["kidney_inside", urinary.SYSTEM],
      ["liver", digestive.SYSTEM],
    ] as const) {
      const f = read(name);
      assert.equal(f.sources[0]!.id, "hra", name);
      for (const p of f.parts) {
        const fma = p.terms?.fma ?? [];
        assert.ok(fma.length > 0, `${name}.${p.key} has no concept`);
        for (const id of fma) {
          assert.ok(id in terms!, `${name}.${p.key}: ${id} unchecked`);
        }
      }
    }
  });

  void test("boxes lie together within STRAY, the largest set first, each other set with its distance", () => {
    const at = (x: number, z: number): [number[], number[]] => [
      [x, 0, z],
      [x + 10, 10, z + 50],
    ];
    // A vessel down the calf in three pieces, and one in the other thigh.
    const sets = together([at(0, 0), at(0, 60), at(0, 120), at(200, 400)]);
    assert.deepEqual(
      sets.map((s) => [...s]),
      [[0, 1, 2], [3]],
    );
    assert.equal(sets[0]!.distance, 0);
    assert.ok(Math.abs(sets[1]!.distance - Math.hypot(190, 230)) < 1e-9);
    // One in each arm is a pair; one above the other is not.
    assert.ok(paired(at(200, 400), at(-212, 403)));
    assert.ok(!paired(at(200, 400), at(-212, 500)));
    assert.ok(!paired(at(200, 400), at(200, 400)));
  });

  void test("no figure draws a mesh that lies where its concept is not", () => {
    const specs = new URL("../anatomy/specs/", import.meta.url);
    for (const file of fs.readdirSync(specs)) {
      const text = fs.readFileSync(new URL(file, specs), "utf8");
      for (const el of Object.keys(MISPLACED)) {
        assert.ok(!text.includes(`"${el}"`), `${file} draws ${el}`);
      }
    }
  });

  void test("a figure with the skeleton behind it draws it as one faint context part", () => {
    for (const def of DEFS.filter((d) => d.context !== undefined)) {
      const ctx = read(def.name).parts.filter((p) => p.system === "context");
      assert.equal(ctx.length, 1, def.name);
      assert.equal(ctx[0]!.key, "skeleton");
    }
  });
});
