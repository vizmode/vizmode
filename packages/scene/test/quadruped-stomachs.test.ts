/**
 * A cow's four stomachs (quadruped-stomachs.ts): their sizes, the way
 * feed takes through them and back, their linings, and what is refused.
 */

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import type { Asset } from "../src/catalog.ts";
import { setAssetLoader } from "../src/catalog-load.ts";
import type { RenderContext } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { Quadruped } from "../src/quadruped.ts";
import {
  DIGEST,
  STOMACHS,
  VOLUMES,
  chewing,
} from "../src/quadruped-stomachs.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();
const text = fs.readFileSync(
  new URL("../rigs/species/cow.json", import.meta.url),
  "utf8",
);
const COW = JSON.parse(text) as Asset;
const version = createHash("sha256").update(text).digest("hex").slice(0, 16);
setAssetLoader((name, v) =>
  name === "cow" && v === version ? COW : undefined,
);
const assets = { cow: { version, sources: COW.sources.map((s) => s.id) } };

async function draw(
  props: Record<string, unknown>,
  label?: string,
): Promise<Frame> {
  const at = (): Frame =>
    evaluateScene(
      {
        name: "t",
        nodes: [
          { id: "n", use: "Quadruped", props: { asset: "cow", ...props } },
          ...(label === undefined
            ? []
            : [
                {
                  id: "c",
                  use: "Callouts",
                  props: { labels: [{ to: `n.${label}`, text: label }] },
                },
              ]),
        ],
        params: {},
        camera: {},
      },
      STANDARD_COMPONENTS,
      shaper,
      { assets },
    );
  await at().pending;
  return at();
}

const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

const boxOf = (f: Frame, part: string) => {
  const bs = f.marks
    .filter((m) => m.key.split("/").includes(part))
    .map(markBox);
  assert.ok(bs.length > 0, part);
  const [x0, y0] = [
    Math.min(...bs.map((b) => b.x0)),
    Math.min(...bs.map((b) => b.y0)),
  ];
  const [x1, y1] = [
    Math.max(...bs.map((b) => b.x1)),
    Math.max(...bs.map((b) => b.y1)),
  ];
  return { x0, y0, x1, y1, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
};

const has = (f: Frame, part: string): boolean =>
  f.marks.some((m) => m.key.split("/").includes(part));

void suite("a cow's four stomachs", () => {
  void test("lie where they do, by their measured volumes", async () => {
    const f = await draw({ section: true });
    assert.deepEqual(errors(f), []);
    const at = Object.fromEntries(STOMACHS.map((s) => [s, boxOf(f, s)]));
    const { rumen, reticulum, omasum, abomasum } = at as Record<
      (typeof STOMACHS)[number],
      ReturnType<typeof boxOf>
    >;
    // The head is to the right: the reticulum foremost, the abomasum
    // along the floor under the omasum, the rumen back to the hips.
    assert.ok(reticulum.x > omasum.x && omasum.x > rumen.x);
    assert.ok(reticulum.x1 > rumen.x1);
    assert.ok(abomasum.y1 < omasum.y1 && abomasum.y < omasum.y0);
    assert.ok(rumen.x1 - rumen.x0 > 2 * (omasum.x1 - omasum.x0));
    // The round ones are to each other as the cube roots of theirs.
    const wide = omasum.x1 - omasum.x0;
    const round = Math.sqrt(
      (reticulum.x1 - reticulum.x0) * (reticulum.y1 - reticulum.y0),
    );
    const said = Math.cbrt(VOLUMES.reticulum / VOLUMES.omasum);
    assert.ok(Math.abs(round / wide - said) < 0.06, `${round / wide} ${said}`);
    // All of it within the body it is cut in.
    const body = boxOf(f, "body");
    for (const [name, b] of Object.entries(at)) {
      assert.ok(
        b.x0 > body.x0 && b.x1 < body.x1 && b.y0 > body.y0 && b.y1 < body.y1,
        name,
      );
    }
  });

  void test("a mouthful goes down, comes up to be chewed, and goes on", async () => {
    const where = async (digest: number) => {
      const f = await draw({ section: true, digest });
      assert.deepEqual(errors(f), []);
      const cud = has(f, "cud");
      return { f, cud, at: boxOf(f, cud ? "cud" : "feed") };
    };
    const inside = async (digest: number, part: string) => {
      const { f, at } = await where(digest);
      const b = boxOf(f, part);
      assert.ok(
        at.x > b.x0 && at.x < b.x1 && at.y > b.y0 && at.y < b.y1,
        `${digest} in the ${part}`,
      );
    };
    const none = await draw({ section: true, digest: 0 });
    assert.ok(!has(none, "feed") && !has(none, "cud"));
    // Each whole number rests where the guide says it does.
    await inside(1, "rumen");
    await inside(2, "head");
    await inside(3, "reticulum");
    await inside(4, "omasum");
    await inside(5, "abomasum");
    await inside(6, "smallIntestine");
    for (const digest of [1, 2, 3, 4, 5, 6]) {
      assert.equal((await where(digest)).cud, digest === 2, `${digest}`);
    }
    // In the rumen it rests clear of the stomachs in front of it.
    const { f, at } = await where(1);
    for (const part of ["omasum", "abomasum", "smallIntestine"]) {
      const b = boxOf(f, part);
      assert.ok(
        at.x1 < b.x0 || at.x0 > b.x1 || at.y1 < b.y0 || at.y0 > b.y1,
        part,
      );
    }
    // It never leaps: each step is a short one.
    let was = (await where(0.12)).at;
    for (let i = 7; i <= 300; i++) {
      const now = (await where(i / 50)).at;
      const step = Math.hypot(now.x - was.x, now.y - was.y);
      assert.ok(step < 0.2, `${i / 50}: ${step}`);
      was = now;
    }
  });

  void test("chews the cud on the way to 2, at 2 and after it", async () => {
    for (const d of [0, 1, DIGEST.risen, DIGEST.chewed, 3, 4, 5, 6]) {
      assert.ok(chewing(d) < 1e-9, `${d}`);
    }
    assert.ok(chewing(2) > 0.99);
    const drops = (from: number, to: number): number => {
      const at = Array.from({ length: 401 }, (_, i) =>
        chewing(from + ((to - from) * i) / 400),
      );
      return at.filter(
        (v, i) => v > 0.9 && v > (at[i - 1] ?? 1) && v >= (at[i + 1] ?? 1),
      ).length;
    };
    assert.ok(drops(1, 2) >= 4 && drops(2, 3) >= 4);
    // The jaw itself moves: down at 2, shut where it is not chewing.
    const jaw = async (digest: number): Promise<number> =>
      boxOf(await draw({ section: true, digest }), "lowerJaw").y0;
    const [shut, dropped] = [await jaw(1), await jaw(2)];
    assert.ok(dropped < shut - 0.03, `${shut} ${dropped}`);
    assert.ok(Math.abs((await jaw(3)) - shut) < 1e-9);
  });

  void test("opens, feeds and chews in the box it stands in", async () => {
    const bounds = (p: object) =>
      Quadruped.bounds!(
        Quadruped.props.parse({
          ...(COW.body as { build: object }).build,
          ...p,
        }),
        {} as RenderContext,
      );
    const still = bounds({});
    for (const digest of [0, 0.1, 1, 1.5, 2, 2.2, 3, 4, 5, 6]) {
      assert.deepEqual(bounds({ section: true, digest }), still);
    }
  });

  void test("draws each lining alone, by what it is made of", async () => {
    for (const [organ, part] of [
      ["rumen", "papillae"],
      ["reticulum", "honeycomb"],
      ["omasum", "leaves"],
      ["abomasum", "glands"],
    ] as const) {
      const f = await draw({ organ });
      assert.deepEqual(errors(f), []);
      assert.ok(has(f, part) && has(f, organ) && !has(f, "body"), organ);
    }
  });

  void test("refuses, in words, what it cannot show", async () => {
    for (const [props, says] of [
      [{ ruminates: false, section: true }, /prop "section": .*chews the cud/],
      [{ digest: 2 }, /prop "digest": .*give "section": true too/],
      [{ section: true, facing: "left" }, /prop "facing": .*right flank/],
      [{ section: true, age: "young" }, /prop "section": .*calf lives on milk/],
      [{ organ: "rumen", stride: 1 }, /prop "stride": .*without the animal/],
    ] as const) {
      const [e] = errors(await draw(props));
      assert.match(e ?? "", says);
    }
  });

  void test("a label to any part of it ends on that part", async () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [{}, [...STOMACHS, "esophagus", "smallIntestine", "gas", "udder"]],
      [{ digest: 1 }, ["feed", "mat", "fluid"]],
      [{ digest: 2 }, ["cud", "rumen"]],
      [{ digest: 4 }, ["feed", "leaves"]],
      [{ digest: 6 }, ["feed", "abomasum", "omasum"]],
      [{ pose: "graze" }, ["rumen", "reticulum"]],
      [{ organ: "rumen" }, ["papillae", "fluid"]],
      [{ organ: "reticulum" }, ["honeycomb", "papillae"]],
      [{ organ: "omasum" }, ["leaves"]],
      [{ organ: "abomasum" }, ["stomachFolds", "glands"]],
    ];
    const found: string[] = [];
    for (const [props, parts] of looks) {
      const cut = props["organ"] === undefined ? { section: true } : {};
      for (const part of parts) {
        const f = await draw({ ...cut, ...props }, part);
        found.push(
          ...misnamed(f, "c", "n", [part]).map(
            (m) => `${JSON.stringify(props)} ${m}`,
          ),
        );
      }
    }
    assert.deepEqual(found, []);
  });
});
