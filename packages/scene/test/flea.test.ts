import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Asset, AssetTable } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { bellyAt, FUR, HOME_BOUNDS, HOME_FLOOR } from "../src/flea-home.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const DIR = new URL("../rigs/species/", import.meta.url);

const versionOf = (text: string): string =>
  createHash("sha256").update(text).digest("hex").slice(0, 16);
const text = (name: string): string =>
  fs.readFileSync(new URL(`${name}.json`, DIR), "utf8");

const SPECIES = ["cat_flea", "house_fly"];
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

async function drawn(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Promise<Frame> {
  const scene = {
    name: "t",
    nodes: [
      { id: "n", use: "Insect", props },
      ...(labels.length === 0
        ? []
        : [
            {
              id: "c",
              use: "Callouts",
              props: { labels: labels.map((k) => ({ to: `n.${k}`, text: k })) },
            },
          ]),
    ],
    params: {},
    camera: {},
  };
  const draw = () =>
    evaluateScene(scene, STANDARD_COMPONENTS, shaper, { assets: PINS });
  await draw().pending;
  return draw();
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => m.key.split("/")));

const FLEA = { asset: "cat_flea" };

/** What each stage draws of a flea's young, and the carpet round them. */
const AT = {
  egg: ["egg", "carpet", "fleaDirt"],
  larva: [
    "larvaBody",
    "larvaHead",
    "bristles",
    "analStruts",
    "larvaGut",
    "carpet",
    "fleaDirt",
  ],
  pupa: ["cocoon", "debris", "pupa", "carpet", "fleaDirt"],
} as const;

void suite(
  "a flea's young in the carpet: eggs fallen from the pet, a bristled larva eating flea dirt, a pupa in its cocoon",
  () => {
    void test("each stage draws its parts in the carpet, and labels to them end on them", async () => {
      for (const [stage, parts] of Object.entries(AT)) {
        const f = await drawn({ ...FLEA, stage }, parts);
        assert.deepEqual(errors(f), [], stage);
        const k = keys(f);
        for (const p of parts) {
          assert.ok(k.has(p), `${stage} ${p}`);
        }
      }
    });

    void test("the larva has a ring of bristles a segment, thirteen, and two anal struts", async () => {
      const f = await drawn({ ...FLEA, stage: "larva" });
      const under = (part: string, leaf: RegExp) =>
        new Set(
          f.marks
            .map((m) => m.key.split("/"))
            .filter((p) => p.includes(part))
            .map((p) => p[p.length - 1]!)
            .filter((k) => leaf.test(k)),
        ).size;
      assert.equal(under("bristles", /^b\d+$/), 13);
      assert.equal(under("analStruts", /^strut\d$/), 2);
      assert.equal(under("larvaBody", /^seg\d+$/), 12);
    });

    void test("its crawl moves the larva and comes back to rest on a whole count", async () => {
      const at = async (stride: number) =>
        (await drawn({ ...FLEA, stage: "larva", stride })).marks
          .filter((m) => m.key.split("/").includes("larvaBody"))
          .map((m) => m.matrix);
      const [a, b, c] = await Promise.all([at(0), at(0.5), at(1)]);
      assert.equal(a.length, b.length);
      assert.deepEqual(a, c);
    });

    void test("names a part of the young only at a stage that draws it, and says which", async () => {
      const said = async (props: Record<string, unknown>, to: string) =>
        errors(await drawn(props, [to])).join(" ");
      assert.match(
        await said({ ...FLEA, stage: "larva" }, "cocoon"),
        /drawn with the flea's pupa, in the carpet: give "stage": "pupa"/,
      );
      assert.match(
        await said({ ...FLEA, stage: "pupa" }, "bristles"),
        /give "stage": "larva"/,
      );
      assert.match(await said(FLEA, "fleaDirt"), /give "stage": "egg"/);
      assert.match(
        await said({ asset: "house_fly", stage: "larva" }, "carpet"),
        /a flea's young/,
      );
      // Between two stages, the parts of both.
      assert.equal(await said({ ...FLEA, stage: 1.5 }, "cocoon"), "");
      assert.equal(await said({ ...FLEA, stage: 1.5 }, "bristles"), "");
    });

    void test("draws no key inside the young that names another part of an insect", async () => {
      const named = new Set(PLAN_PARTS["Insect"]!.map(([k]) => k));
      const own = new Set<string>(Object.values(AT).flat());
      for (const stage of Object.keys(AT)) {
        for (const m of (await drawn({ ...FLEA, stage })).marks) {
          const p = m.key.split("/");
          if (!p.some((k) => own.has(k))) {
            continue;
          }
          for (const k of p) {
            assert.ok(own.has(k) || !named.has(k), `${stage} ${m.key}`);
          }
        }
      }
    });
  },
);

const HOME = { ...FLEA, home: true };

/**
 * A set of marks' box in the home's own coordinates, found from the
 * carpet's backing, which spans the home's width, and the lowest the
 * cat's skin comes over that box.
 */
const homeOf = (f: Frame) => {
  const backing = markBox(
    f.marks.find((m) => m.key.endsWith("carpet/backing"))!,
  );
  const k = (backing.x1 - backing.x0) / (HOME_BOUNDS[2] - HOME_BOUNDS[0]);
  const x = (v: number) => HOME_BOUNDS[0] + (v - backing.x0) / k;
  const y = (v: number) => HOME_FLOOR + (v - backing.y1) / k;
  return (ms: readonly Frame["marks"][number][]) => {
    const bs = ms.map(markBox);
    const box = {
      x0: x(Math.min(...bs.map((b) => b.x0))),
      x1: x(Math.max(...bs.map((b) => b.x1))),
      y0: y(Math.min(...bs.map((b) => b.y0))),
      y1: y(Math.max(...bs.map((b) => b.y1))),
    };
    const skin = Math.min(
      ...Array.from({ length: 21 }, (_, i) =>
        bellyAt(box.x0 + ((box.x1 - box.x0) * i) / 20),
      ),
    );
    return { ...box, skin };
  };
};

/** The marks drawn under a key, by the key just beneath it. */
const under = (
  f: Frame,
  part: string,
  leaf: RegExp,
): Map<string, Frame["marks"][number][]> => {
  const out = new Map<string, Frame["marks"][number][]>();
  for (const m of f.marks) {
    const p = m.key.split("/");
    const at = p.indexOf(part);
    if (at >= 0 && at + 1 < p.length && leaf.test(p[at + 1]!)) {
      out.set(p[at + 1]!, [...(out.get(p[at + 1]!) ?? []), m]);
    }
  }
  return out;
};

void suite(
  "a flea's home: one adult on the pet to nineteen young in the carpet, each stage's days, and treating the pet alone",
  () => {
    void test("draws every part of the home at its moment, and labels to them end on them", async () => {
      const at = {
        0: [
          "petCoat",
          "onPet",
          "falling",
          "carpet",
          "egg",
          "larvaBody",
          "cocoon",
          "timeline",
          "eggDays",
          "larvaDays",
          "pupaDays",
          "adultDays",
        ],
        1.5: ["emerging", "stir", "petCoat", "cocoon"],
      } as const;
      for (const [treat, parts] of Object.entries(at)) {
        const f = await drawn({ ...HOME, treat: Number(treat) }, parts);
        assert.deepEqual(errors(f), [], treat);
      }
    });

    void test("one adult is on the pet and nineteen eggs, larvae and pupae are below it, as about 5% of a home's fleas are adults on the pet", async () => {
      const f = await drawn(HOME);
      assert.equal(under(f, "onPet", /^biting$/).size, 1);
      const young = under(f, "young", /^(egg|larva|pupa)\d+$/).size;
      const falling = under(f, "falling", /^e\d+$/).size;
      assert.equal(young + falling, 19);
      // Each kind is there.
      for (const kind of ["egg", "larva", "pupa"]) {
        assert.ok(
          [...under(f, "young", /./).keys()].some((k) => k.startsWith(kind)),
          kind,
        );
      }
    });

    void test("treating the pet kills the adult on it and leaves the carpet as it was; then adults come out of three cocoons onto the pet", async () => {
      const [before, treated, after] = [
        await drawn(HOME),
        await drawn({ ...HOME, treat: 1 }),
        await drawn({ ...HOME, treat: 2 }),
      ];
      const youngOf = (f: Frame) =>
        f.marks
          .filter((m) => m.key.split("/").includes("young"))
          .map((m) => [m.key, m.matrix, m.opacity]);
      assert.deepEqual(youngOf(treated), youngOf(before));
      const biting = (f: Frame) =>
        f.marks.filter((m) => m.key.split("/").includes("biting"));
      assert.ok(biting(treated)[0]!.opacity < biting(before)[0]!.opacity);
      // Three cocoons are left empty, each faded whole, and their adults
      // stand on the skin.
      const brightest = (f: Frame) => {
        const out = new Map<string, number>();
        for (const m of f.marks) {
          const k = /young\/(pupa\d+)\//.exec(m.key)?.[1];
          if (k !== undefined) {
            out.set(k, Math.max(out.get(k) ?? 0, m.opacity));
          }
        }
        return out;
      };
      const was = brightest(before);
      const opened = [...brightest(after)].filter(([k, o]) => o < was.get(k)!);
      assert.equal(was.size, 4);
      assert.equal(opened.length, 3);
      // They cling in the fur, under the skin, and the one treated has
      // dropped off: it lies low, in the carpet.
      const home = homeOf(after);
      const landed = under(after, "emerging", /^new\d$/);
      assert.equal(landed.size, 3);
      for (const [k, ms] of landed) {
        const b = home(ms);
        assert.ok(
          b.y1 < b.skin && b.y1 > b.skin - FUR,
          `${k} ${b.y1} ${b.skin}`,
        );
      }
      const dead = home(
        after.marks.filter((m) => m.key.split("/").includes("biting")),
      );
      assert.ok(dead.y1 < HOME_FLOOR + 1.2, `${dead.y1}`);
      // It lies on what is under it, not over it.
      const below = [...under(after, "young", /^(egg|larva|pupa)\d+$/)]
        .map(([, ms]) => home(ms))
        .filter((b) => b.x0 < dead.x1 && b.x1 > dead.x0);
      assert.ok(dead.y0 <= Math.max(...below.map((b) => b.y1)), `${dead.y0}`);
      // The cat's tail comes out of its rump.
      const tail = home(
        after.marks.filter((m) => m.key.split("/").includes("tail")),
      );
      assert.ok(tail.y1 > bellyAt(tail.x0), `${tail.y1}`);
      assert.equal(under(before, "emerging", /^new\d$/).size, 3);
      assert.ok(
        before.marks
          .filter((m) => m.key.includes("/emerging/"))
          .every((m) => m.opacity === 0),
      );
    });

    void test("at every quarter count each falling egg and each leaping adult is outside the cat's skin, and an egg starts in the fur", async () => {
      for (let q = 0; q <= 8; q++) {
        const treat = q / 4;
        const f = await drawn({ ...HOME, treat });
        const home = homeOf(f);
        const moving = [
          ...under(f, "falling", /^e\d$/),
          ...(treat > 1 ? [...under(f, "emerging", /^new\d$/)] : []),
        ];
        assert.equal(moving.length, treat > 1 ? 6 : 3);
        for (const [k, ms] of moving) {
          const b = home(ms);
          assert.ok(
            b.y1 < b.skin,
            `treat ${treat} ${k}: ${b.y1} over the skin at ${b.skin}`,
          );
        }
      }
      const first = homeOf(await drawn(HOME))(
        under(await drawn(HOME), "falling", /^e0$/).get("e0")!,
      );
      assert.ok(first.y1 > first.skin - FUR, `${first.y1} ${first.skin}`);
    });

    void test("no strand of a cocoon's silk reaches outside the cocoon", async () => {
      for (const props of [{ ...FLEA, stage: "pupa" }, HOME]) {
        const f = await drawn(props);
        const cocoons = new Map<string, Frame["marks"][number][]>();
        for (const m of f.marks) {
          const at = m.key.lastIndexOf("/cocoon/");
          if (at >= 0) {
            const k = m.key.slice(0, at);
            cocoons.set(k, [...(cocoons.get(k) ?? []), m]);
          }
        }
        assert.ok(cocoons.size >= 1);
        for (const [k, ms] of cocoons) {
          const silk = markBox(ms.find((m) => m.key.endsWith("cocoon/silk"))!);
          const threads = ms.filter((m) => m.key.includes("cocoon/threads/"));
          assert.equal(threads.length, 3, k);
          for (const t of threads) {
            const b = markBox(t);
            assert.ok(
              b.x0 >= silk.x0 - 1e-9 &&
                b.x1 <= silk.x1 + 1e-9 &&
                b.y0 >= silk.y0 - 1e-9 &&
                b.y1 <= silk.y1 + 1e-9,
              t.key,
            );
          }
        }
      }
    });

    void test("each stage's bar is solid to its shortest days and pale on to its longest, on one scale, the adult's in its own color", async () => {
      const f = await drawn(HOME);
      const bar = (stage: string, part: string) =>
        f.marks.find(
          (x) => x.key.includes(`/${stage}Days/`) && x.key.endsWith(`/${part}`),
        )!;
      // The adult lives on the pet, always warm: its bar is not the key's.
      assert.ok(bar("adult", "warm").key.includes("/adultDays/own/"));
      assert.notDeepEqual(bar("adult", "warm").fill, bar("egg", "warm").fill);
      const width = (stage: string, part: string) => {
        const m = bar(stage, part);
        const b = markBox(m);
        return b.x1 - b.x0;
      };
      const day = width("egg", "warm") / 2;
      assert.ok(Math.abs(width("egg", "cool") - 3 * day) < 1e-6);
      assert.ok(Math.abs(width("larva", "warm") - 8 * day) < 1e-6);
      assert.ok(Math.abs(width("larva", "cool") - 7 * day) < 1e-6);
      assert.ok(Math.abs(width("adult", "warm") - 30 * day) < 1e-6);
      // The pupa can wait months: its bar runs off the scale.
      assert.ok(Math.abs(width("pupa", "warm") - 5 * day) < 1e-6);
      assert.ok(f.marks.some((m) => m.key.endsWith("pupaDays/months")));
    });

    void test("refuses a home, a treatment or a part of either where none is drawn, and says what draws it", async () => {
      const said = async (
        props: Record<string, unknown>,
        to: readonly string[] = [],
      ) => errors(await drawn(props, to)).join(" ");
      assert.match(
        await said({ asset: "house_fly", home: true }),
        /this insect's young are not a flea's/,
      );
      assert.match(await said({ ...FLEA, treat: 1 }), /give "home": true too/);
      assert.match(
        await said({ ...HOME, stage: "larva" }),
        /leave "stage" out/,
      );
      assert.match(
        await said({ ...HOME, facing: "left" }),
        /read from left to right: leave "facing" out/,
      );
      assert.match(
        await said(FLEA, ["petCoat"]),
        /drawn in a flea's home.*give "home": true/,
      );
      assert.match(
        await said(HOME, ["emerging"]),
        /animate "treat" past 1, and treat is 0 here/,
      );
      assert.match(
        await said({ ...HOME, treat: 2 }, ["falling"]),
        /give "treat" under 1/,
      );
      assert.match(await said(HOME, ["stir"]), /animate "treat" from 1 to 2/);
      assert.match(await said(HOME, ["head"]), /no one flea's "head"/);
    });
  },
);
