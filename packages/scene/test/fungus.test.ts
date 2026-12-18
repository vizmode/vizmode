import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { encodeAsset } from "../src/catalog.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
} from "../src/color.ts";
import type { Element } from "../src/draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { shows } from "../src/fungus-close.ts";
import {
  FUNGUS_FORMS,
  drawFungus,
  fungusAnchors,
  fungusBounds,
  fungusBuild,
} from "../src/fungus.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Scene } from "../src/scene.ts";
import type { SpeciesBody } from "../src/species.ts";
import { BUILD_PROPS, speciesProblems } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { TAXA, TAXON_NAMES } from "../src/taxa.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);
const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

/** Those a person might pick: each must say no drawing tells it is safe. */
const PICKED = [
  "field_mushroom",
  "fly_agaric",
  "penny_bun",
  "turkey_tail",
  "common_puffball",
];
const SPECIES = [...PICKED, "black_bread_mold", "common_orange_lichen"];

const PINS: AssetTable = Object.fromEntries(
  SPECIES.map((n) => [
    n,
    {
      version: versionOf(text(n)),
      sources: (JSON.parse(text(n)) as Asset).sources.map((s) => s.id),
    },
  ]),
);

setAssetLoader((name, version) => {
  const t = text(name);
  return versionOf(t) === version ? (JSON.parse(t) as Asset) : undefined;
});

function draw(nodes: Scene["nodes"]): Frame {
  return evaluateScene(
    { name: "t", nodes, params: {}, camera: {} },
    STANDARD_COMPONENTS,
    shaper,
    { assets: PINS },
  );
}

async function drawn(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Promise<Frame> {
  const nodes = [
    { id: "n", use: "Fungus", props },
    ...(labels.length === 0
      ? []
      : [
          {
            id: "c",
            use: "Callouts",
            props: {
              labels: labels.map((p) => ({ to: `n.${p}`, text: p })),
            },
          },
        ]),
  ];
  await draw(nodes).pending;
  return draw(nodes);
}

const asset = (name: string): Asset<SpeciesBody> =>
  JSON.parse(text(name)) as Asset<SpeciesBody>;
const of = (name: string, props: Record<string, unknown> = {}) =>
  fungusBuild({ ...asset(name).body.build, ...props });
const said = (f: Frame): string[] => f.issues.map(formatIssue);

type Drawn = { key?: string; children?: readonly Element[] };
/** Every key drawn, with the elements under it as text. */
function parts(els: readonly Element[], out = new Map<string, string>()) {
  for (const e of els as readonly Drawn[]) {
    if (e.key !== undefined) {
      out.set(e.key, (out.get(e.key) ?? "") + JSON.stringify(e));
    }
    parts(e.children ?? [], out);
  }
  return out;
}
const partsOf = (name: string, props: Record<string, unknown> = {}) =>
  parts(drawFungus(of(name, props)));

void suite("fungus", () => {
  void test("each species is an asset that keeps the contract", () => {
    for (const name of SPECIES) {
      const t = text(name);
      const s = asset(name);
      assert.equal(s.body.plan, "Fungus");
      assert.deepEqual(speciesProblems(s, STANDARD_COMPONENTS), [], name);
      assert.equal(encodeAsset(s), t);
      for (const key of Object.keys(s.body.build)) {
        assert.ok(BUILD_PROPS.Fungus!.includes(key), `${name} ${key}`);
      }
    }
    assert.deepEqual(
      [...new Set(SPECIES.map((n) => of(n).form))].sort(),
      [...FUNGUS_FORMS].sort(),
    );
  });

  void test("says of every mushroom that no drawing tells it is safe to eat", () => {
    for (const name of PICKED) {
      const notes = (asset(name).notes ?? []).join(". ");
      assert.match(
        notes,
        /Never use this drawing to decide whether a wild \w+ is safe to eat: no drawing can tell/,
        name,
      );
      // And names what it is mistaken for.
      assert.match(notes, /mistaken|look like|look much like|have pores/, name);
    }
    assert.match(asset("fly_agaric").notes!.join(" "), /Poisonous/);
    assert.match(
      STANDARD_COMPONENTS.get("Fungus")?.describe ?? "",
      /Never a guide to picking/,
    );
  });

  void test("is filed under the fungi, never the plants", () => {
    for (const name of SPECIES) {
      const id = asset(name).terms!.ncbitaxon![0]!.slice("NCBITaxon:".length);
      const groups = TAXA[id]!.map((i) => TAXON_NAMES[i]!);
      assert.ok(groups.includes("fungi"), name);
      assert.ok(!groups.some((g) => /plant/.test(g)), name);
    }
  });

  void test("grows from a spore to a ripe fruiting body, in a frame that holds still", () => {
    for (const name of SPECIES) {
      const box = fungusBounds(of(name));
      const seen = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((grow) => {
        assert.deepEqual(fungusBounds(of(name, { grow })), box, name);
        return new Set(partsOf(name, { grow }).keys());
      });
      const lichen = name === "common_orange_lichen";
      // A spore alone, then its threads, then the mycelium; only then
      // what it puts up.
      assert.ok(seen[0]!.has("spores") && !seen[0]!.has("hyphae"), name);
      assert.ok(seen[2]!.has("hyphae") && !seen[2]!.has("mycelium"), name);
      const body = {
        mushroom: "stipe",
        bracket: "cap",
        puffball: "skin",
        mold: "sporangia",
        lichen: "apothecia",
      }[of(name).form];
      if (!lichen) {
        assert.ok(seen[4]!.has("mycelium") && !seen[4]!.has("lens"), name);
      }
      assert.ok(!seen[4]!.has(body), name);
      assert.ok(seen[8]!.has(body), name);
    }
    // No step of the growth is a jump: near stages draw near the same.
    for (const name of SPECIES) {
      const top = (grow: number) => {
        const t = fungusAnchors(of(name, { grow }))["top"];
        return t?.[1] ?? 0;
      };
      for (let g = 2.02; g < 3.97; g += 0.02) {
        assert.ok(Math.abs(top(g + 0.02) - top(g)) < 0.12, `${name} ${g}`);
      }
    }
  });

  void test("opens its cap and tears its veil to a ring", () => {
    const veil = partsOf("fly_agaric", { grow: 3 });
    assert.ok(veil.has("veil") && !veil.has("ring"));
    const ring = partsOf("fly_agaric");
    assert.ok(ring.has("ring") && !ring.has("veil"));
    const wide = (grow: number): number => {
      const a = fungusAnchors(of("fly_agaric", { grow }));
      return a["cap"]![0] * 2;
    };
    assert.ok(wide(4) > 1.8 * wide(3));
  });

  void test("cut open, shows where its spores form", () => {
    const inside: Record<string, readonly string[]> = {
      field_mushroom: ["gills", "flesh", "lens", "basidia", "sterigmata"],
      penny_bun: ["tubes", "flesh", "lens", "basidia"],
      turkey_tail: ["tubes", "flesh", "lens", "basidia"],
      common_puffball: ["gleba", "base", "lens", "capillitium", "spores"],
      black_bread_mold: ["lens", "sporangium", "columella", "spores"],
      common_orange_lichen: [
        "algae",
        "fungus",
        "medulla",
        "upperCortex",
        "lowerCortex",
        "rhizines",
        "asci",
      ],
    };
    for (const [name, keys] of Object.entries(inside)) {
      const got = partsOf(name, { section: true });
      for (const k of keys) {
        assert.ok(got.has(k), `${name} ${k}`);
      }
    }
    // A puffball's basidia are gone once it is ripe.
    assert.ok(!partsOf("common_puffball", { section: true }).has("basidia"));
    assert.ok(
      partsOf("common_puffball", { section: true, grow: 3 }).has("basidia"),
    );
    // A bread mold's threads have no cross-walls; a mushroom's do.
    assert.ok(!partsOf("black_bread_mold", { organ: "hypha" }).has("septa"));
    assert.ok(partsOf("field_mushroom", { organ: "hypha" }).has("septa"));
  });

  void test("opens a lens beside the drawing, which stays as it was", () => {
    for (const name of SPECIES.filter((n) => n !== "common_orange_lichen")) {
      const was = partsOf(name);
      const now = partsOf(name, { feed: 0 });
      assert.ok(now.has("lens"), name);
      for (const k of ["mycelium", "cap", "stipe", "skin", "sporangia"]) {
        assert.equal(now.get(k), was.get(k), `${name} ${k}`);
      }
      const [x0, y0, x1, y1] = fungusBounds(of(name));
      const wide = fungusBounds(of(name, { feed: 0 }));
      assert.deepEqual([wide[0], wide[1], wide[3]], [x0, y0, y1], name);
      assert.ok(wide[2] > x1, name);
    }
  });

  void test("counts release, feeding and exchange alike at every whole number", () => {
    for (const [name, prop] of [
      ["common_puffball", "release"],
      ["black_bread_mold", "release"],
      ["field_mushroom", "feed"],
      ["turkey_tail", "feed"],
      ["fly_agaric", "exchange"],
    ] as const) {
      const at = (n: number) =>
        JSON.stringify(drawFungus(of(name, { [prop]: n })));
      assert.equal(at(1), at(0), name);
      assert.equal(at(2), at(1), name);
      assert.notEqual(at(0.5), at(0), name);
    }
    const at = (n: number) => partsOf("common_puffball", { release: n });
    assert.ok(at(0.1).has("raindrop") && !at(0.1).has("spores"));
    assert.ok(at(0.5).has("spores") && !at(0.5).has("raindrop"));
    const feed = (n: number) => partsOf("field_mushroom", { feed: n });
    assert.ok(feed(0.3).has("enzymes") && !feed(0.3).has("sugars"));
    assert.ok(feed(0.7).has("sugars") && !feed(0.7).has("enzymes"));
    const trade = partsOf("fly_agaric", { exchange: 0.5 });
    for (const k of ["sugars", "minerals", "mantle", "hartigNet"]) {
      assert.ok(trade.has(k), k);
    }
  });

  void test("draws spores that show on either page", () => {
    for (const name of SPECIES) {
      const c = parseColor(shows(of(name).colors.spore));
      for (const page of [BACKGROUND, LIGHT_BACKGROUND].map(parseColor)) {
        assert.ok(contrast(c, page) > 2.4, `${name} ${contrast(c, page)}`);
      }
    }
  });

  void test("is drawn within its bounds, with no word said against it", async () => {
    for (const name of SPECIES) {
      for (const props of [
        {},
        { grow: 0.8 },
        { grow: 3 },
        { section: true },
        ...(name === "common_orange_lichen"
          ? [{ exchange: 0.4 }]
          : [{ release: 0.45 }, { feed: 0.4 }]),
      ]) {
        const what = `${name} ${JSON.stringify(props)}`;
        const f = await drawn({ asset: name, ...props });
        assert.deepEqual(said(f), [], what);
        const [x0, y0, x1, y1] = fungusBounds(of(name, props));
        for (const m of f.marks) {
          const b = markBox(m);
          if (b !== undefined && m.key.startsWith("n")) {
            // A root enters, and a shelf's rim rounds, just past the edge.
            assert.ok(
              b.x0 > x0 - 0.16 &&
                b.x1 < x1 + 0.16 &&
                b.y0 > y0 - 0.16 &&
                b.y1 < y1 + 0.16,
              `${what} ${m.key} ${JSON.stringify(b)}`,
            );
          }
        }
      }
    }
  });

  void test("labels what people point at, each leader clear", async () => {
    for (const [name, props, labels] of [
      ["field_mushroom", {}, ["cap", "gills", "stipe", "mycelium"]],
      ["fly_agaric", {}, ["cap", "gills", "root"]],
      ["penny_bun", {}, ["cap", "pores", "stipe"]],
      ["turkey_tail", {}, ["cap", "mycelium"]],
      ["common_puffball", {}, ["ostiole", "mycelium"]],
      ["black_bread_mold", {}, ["sporangia", "stolons"]],
      ["common_orange_lichen", {}, ["lobes", "apothecia"]],
      ["field_mushroom", { section: true }, ["gills", "flesh", "basidia"]],
      [
        "common_orange_lichen",
        { section: true },
        ["algae", "upperCortex", "rhizines"],
      ],
    ] as const) {
      const f = await drawn({ asset: name, ...props }, labels);
      assert.deepEqual(said(f), [], `${name} ${JSON.stringify(props)}`);
    }
  });

  void test("a part's label ends where that part shows, whatever lies over it", () => {
    const sides = ["left", "right", "above", "below"];
    const found: string[] = [];
    let labels = 0;
    for (const name of SPECIES) {
      for (const props of [
        {},
        { section: true },
        { grow: 2 },
        { feed: 0.5 },
        ...[
          "basidia",
          "sporangium",
          "gleba",
          "hypha",
          "root",
          "thallus",
        ].flatMap((organ) => [{ organ }, { organ, release: 0.6 }]),
      ]) {
        const node = {
          id: "n",
          use: "Fungus",
          props: { asset: name, ...props },
        };
        const bare = draw([node]);
        if (bare.issues.length > 0) {
          // Not an organ of this one.
          continue;
        }
        const keys = new Set(
          bare.marks.flatMap((m) => m.key.split("/").slice(1)),
        );
        const named = new Set([
          ...asset(name)
            .parts.map((p) => p.key)
            .filter((k) => keys.has(k)),
          ...Object.keys(fungusAnchors(of(name, props))),
        ]);
        // A lens is not a part it lies over.
        named.delete("lens");
        for (const part of named) {
          for (const side of [undefined, sides[labels % 4]]) {
            const f = draw([
              node,
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: [
                    {
                      to: `n.${part}`,
                      text: part,
                      ...(side === undefined ? {} : { side }),
                    },
                  ],
                },
              },
            ]);
            labels++;
            found.push(
              ...misnamed(
                f,
                "c",
                "n",
                [part],
                {
                  // Cut open, a cap and a stalk are their flesh, and a pore is
                  // the mouth of its tube. A basidium bears its sterigmata, an
                  // ascus holds its spores and a thread its nuclei.
                  cap: ["flesh"],
                  stipe: ["flesh"],
                  pores: ["tubes"],
                  basidia: ["sterigmata"],
                  asci: ["spores"],
                  hyphae: ["nuclei", "septa"],
                  tip: ["hyphae"],
                  top: ["cap", "skin", "warts", "flesh", "ostiole"],
                },
                ["wall"],
              ).map(
                (m) => `${name} ${JSON.stringify(props)} ${side ?? ""} ${m}`,
              ),
            );
          }
        }
      }
    }
    assert.ok(labels > 700, String(labels));
    assert.deepEqual(found, []);
  });

  void test("says what it can't draw, and where a part not drawn is", async () => {
    for (const [props, why] of [
      [{ organ: "sporangium" }, /a mushroom has no "sporangium" to draw/],
      [{ organ: "root" }, /give "partner": true/],
      [{ exchange: 0.5 }, /this one lives alone/],
      [{ form: "lichen", feed: 0.5 }, /fed by its alga/],
      [{ form: "lichen", partner: true }, /a lichen's partner is its alga/],
      [{ form: "mold", partner: true }, /this is a mold/],
      [{ form: "lichen", release: 1 }, /in its cups/],
      [{ partner: true, feed: 1, exchange: 1 }, /one thing at a time/],
      [{ grow: 1, section: true }, /from "grow" 2/],
      [{ grow: 3, release: 0.5 }, /not ripe until its cap is open/],
      [{ count: 9 }, /at most 3/],
    ] as const) {
      const f = await drawn(props);
      assert.match(said(f).join("\n"), why, JSON.stringify(props));
    }
    for (const [props, part, why] of [
      [{}, "basidia", /"section": true cuts it open/],
      [{ underground: false }, "mycelium", /"underground": true/],
      [{ grow: 1 }, "cap", /comes up after \\?"grow\\?" 2/],
      [{ form: "lichen" }, "algae", /cuts the lichen across/],
    ] as const) {
      const f = await drawn(props, [part]);
      assert.match(said(f).join("\n"), why, part);
    }
  });
});
