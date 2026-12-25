import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { suite, test } from "node:test";
import { tempDirSync } from "../../host-local/test/temp.ts";
import { codeOf, drawnOf, readDrawn, titlesApart } from "../scripts/drawn.ts";
import { readSpecs } from "../scripts/specs.ts";
import type { Figure } from "../src/atlas.ts";

const DIR = new URL("../anatomy/figures/", import.meta.url);

/** What puts a figure right, for whoever reads the failure. */
const REDRAW =
  "draw them again where the sources are: pnpm --filter @vizmode/scene redraw";

/** The figures no generator makes: their specs are written by hand, title and all. */
const BY_HAND = [
  "airways",
  "brain",
  "digestive",
  "heart",
  "heart_inside",
  "hip",
  "hip_side",
  "intestinal_villus",
  "kidney_inside",
  "kidneys",
  "knee",
  "knee_side",
  "leg",
  "liver",
  "liver_lobule",
  "lungs",
  "lungs_inside",
  "nephron",
  "portal_triad",
  "pulmonary_alveolus",
  "renal_corpuscle",
  "trunk_muscles",
];

void suite("every figure is what its generator draws", () => {
  const specs = readSpecs();
  const figures = new Map(
    fs.readdirSync(DIR).map((f) => {
      const figure = JSON.parse(
        fs.readFileSync(new URL(f, DIR), "utf8"),
      ) as Figure;
      return [figure.name, figure];
    }),
  );
  const { code, figures: drawn, titles } = readDrawn();

  void test("with the generators as they are", () => {
    assert.equal(
      codeOf(),
      code,
      `the code that draws the figures changed since they were drawn; ${REDRAW}`,
    );
  });

  void test("from its spec as it is, and not touched since", () => {
    const names = specs.map((s) => s.name);
    assert.deepEqual([...figures.keys()].sort(), [...names].sort());
    assert.deepEqual(Object.keys(drawn).sort(), [...names].sort());
    assert.deepEqual(
      specs
        .filter(
          ({ name, spec }) =>
            drawnOf(spec, figures.get(name)!.body) !== drawn[name],
        )
        .map((s) => s.name),
      [],
      `their spec or drawing changed since they were drawn; ${REDRAW}`,
    );
  });

  // A title changed in the spec alone is undone by the next redraw.
  void test("by the title its generator gives it", () => {
    assert.deepEqual(
      specs.map((s) => s.name).filter((n) => titles[n] === undefined),
      BY_HAND,
      `every other figure's generator gives it a title; ${REDRAW}`,
    );
    assert.deepEqual(
      Object.keys(titles).filter((n) => !figures.has(n)),
      [],
    );
    assert.deepEqual(
      titlesApart(specs, titles),
      [],
      `a title is changed in its generator (scripts/body/, scripts/skeleton.ts), not in the spec; then ${REDRAW}`,
    );
    for (const { name, spec } of specs) {
      if (titles[name] !== undefined) {
        const other = { name, spec: { ...spec, title: `${spec.title}, too` } };
        assert.equal(titlesApart([other], titles).length, 1, name);
      }
    }
  });

  void test("with every part its spec names", () => {
    for (const { name, spec } of specs) {
      // A retired figure's spec, written by hand, stays as it was.
      if (spec.retired !== undefined) {
        continue;
      }
      assert.deepEqual(
        new Set(figures.get(name)!.parts.map((p) => p.key)),
        new Set(spec.parts.map((p) => p.key)),
        name,
      );
    }
  });
});

void suite("the generators' digest", () => {
  const dir = tempDirSync("vizmode-drawn-");
  const write = (file: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    fs.writeFileSync(path.join(dir, file), text);
  };
  const digest = () => codeOf([path.join(dir, "draw.ts")]);
  write(
    "draw.ts",
    `import fs from "node:fs";\nimport { EDGE } from "./parts/edge.ts";\nimport type { Shape } from "./shape.ts";\nexport const draw = (s: Shape) => fs.existsSync(s) ? EDGE : 0;\n`,
  );
  write("parts/edge.ts", "/** Pixels. */\nexport const EDGE = 2;\n");
  const was = digest();

  void test("is of what runs, not of its comments, types or lines", () => {
    write("shape.ts", "export type Shape = string;\n");
    write("parts/edge.ts", "// In px.\nexport const EDGE: number =\n  2;\n");
    assert.equal(digest(), was);
  });

  void test("is of every module the command imports", () => {
    write("parts/edge.ts", "export const EDGE = 3;\n");
    assert.notEqual(digest(), was);
    write("parts/edge.ts", "export const EDGE = 2;\n");
    assert.equal(digest(), was);
  });
});
