import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { boxOf, dist, inside } from "../src/cell-geom.ts";
import { bulletOutline, coilOf, spacingOf } from "../src/virus-bullet.ts";
import { WHOLE, layersOf, pointsOf } from "../src/virus-draw.ts";
import type { Layer } from "../src/virus-draw.ts";
import { longOf } from "../src/virus-infect.ts";
import { virusAnchors, virusBounds, virusBuild } from "../src/virus.ts";

const shaper = await testShaper();

const asset = (name: string) =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../rigs/species/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as { body: { build: Record<string, unknown> }; parts: { key: string }[] };

const RABIES = asset("rabies_virus");
const buildOf = (props: Record<string, unknown> = {}) =>
  virusBuild({ ...RABIES.body.build, ...props });
const layers = (props: Record<string, unknown> = {}): Layer[] => {
  const b = buildOf(props);
  return layersOf(b, WHOLE, !b.whole);
};

function draw(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "v",
          use: "Virus",
          props: { ...RABIES.body.build, ...props },
          place: [{ center: [0, 0] }],
        },
        {
          id: "c",
          use: "Callouts",
          props: { labels: labels.map((k) => ({ to: `v.${k}`, text: k })) },
        },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}
const errors = (f: Frame): string[] =>
  f.issues.filter((i) => i.severity === "error").map(formatIssue);

void suite("a virus like a bullet", () => {
  void test("it is as long and as broad as measured, round at one end and flat at the other", () => {
    const b = buildOf();
    const [x0, y0, x1, y1] = boxOf(bulletOutline(b));
    assert.ok(Math.abs((x1 - x0) / (y1 - y0) - 180 / 75) < 1e-9);
    const tall = (x: number): number => {
      const at = bulletOutline(b).filter((p) => Math.abs(p[0] - x) < 0.05);
      const ys = at.map((p) => p[1]);
      return Math.max(...ys) - Math.min(...ys);
    };
    assert.ok(tall(-1) > 0.6 * (y1 - y0));
    assert.ok(tall(1) < 0.5 * (y1 - y0));
  });

  void test("its coil has a protein for every nine letters of its RNA, in places they fit", () => {
    const b = buildOf();
    const { proteins, wide } = coilOf(b);
    const { bases, letters, turns } = b.bullet;
    assert.equal(proteins.length, Math.round(bases / letters));
    assert.ok(proteins.every((t, i) => i === 0 || t > proteins[i - 1]!));
    assert.ok(proteins[0]! > 0 && proteins.at(-1)! < turns);
    // A few nanometers each, as a protein is.
    const nm = (wide * b.size) / 2;
    assert.ok(nm > 3 && nm < 5, `${nm}`);
  });

  void test("its coil lies within its matrix, and that within its envelope", () => {
    const b = buildOf();
    const out = bulletOutline(b);
    const lining = layers()
      .filter((l) => l.key === "matrix")
      .flatMap((l) => l.dots!.map(([x, y]): Vec => [x, y]));
    for (const p of lining) {
      assert.ok(inside(out, p), `matrix ${p}`);
    }
    for (const key of [
      "nucleocapsid",
      "nucleoprotein",
      "rna",
      "polymerase",
      "phosphoprotein",
    ]) {
      const points = pointsOf(layers().filter((l) => l.key === key));
      assert.ok(points.length > 0, key);
      for (const p of points) {
        assert.ok(inside(lining, p), `${key} ${p}`);
      }
    }
  });

  void test("its spikes stand out from all of it but the flat end, as near each other as 400 would", () => {
    const b = buildOf();
    const out = bulletOutline(b);
    const heads = layers()
      .filter((l) => l.key === "spikes")
      .flatMap((l) => l.loops ?? []);
    for (const head of heads) {
      for (const p of head) {
        assert.ok(!inside(out, p), `${p}`);
        assert.ok(p[0] > -1, `${p}`);
      }
    }
    const at = heads.map(([p]) => p!);
    const apart = at.slice(1).map((p, i) => dist(at[i]!, p));
    assert.ok(Math.min(...apart) > 0.9 * spacingOf(b));
  });

  void test("cut and whole it keeps one frame, and stays in it", () => {
    const frame = virusBounds(buildOf());
    assert.deepEqual(virusBounds(buildOf({ whole: true })), frame);
    const [x0, y0, x1, y1] = frame;
    for (const whole of [false, true]) {
      assert.deepEqual(errors(draw({ whole })), []);
      for (const [x, y] of pointsOf(layers({ whole }))) {
        assert.ok(x >= x0 && x <= x1 && y >= y0 && y <= y1, `${x} ${y}`);
      }
    }
  });

  void test("every part it lists can be labeled, and whole, what is inside is refused in words", () => {
    const keys = RABIES.parts.map((p) => p.key);
    assert.deepEqual(errors(draw({}, keys)), []);
    assert.deepEqual(errors(draw({ whole: true }, ["envelope", "spikes"])), []);
    for (const k of keys.filter((q) => q !== "envelope" && q !== "spikes")) {
      assert.match(
        errors(draw({ whole: true }, [k])).join(" "),
        new RegExp(`"${k}" is inside it, and this one is whole`),
      );
    }
    assert.ok(!("nucleoprotein" in virusAnchors(buildOf({ whole: true }))));
  });

  void test("what it can't do is refused in words naming the prop", () => {
    for (const [props, says] of [
      [
        { infect: 1 },
        /"infect" is for a virus drawn in the cell.*leave it out$/,
      ],
      [{ life: { copy: "nucleus" } }, /"life" is for/],
      [{ assemble: 0.5 }, /"assemble" is a helical capsid's/],
      [{ bullet: { turns: 2 } }, /"turns" of its coil, 4 to 60, not 2/],
      [
        { studs: [] },
        /"studs" is its envelope's, where the form is "enveloped"/,
      ],
    ] as const) {
      assert.throws(() => buildOf(props), says);
    }
    assert.throws(
      () => virusBuild({ form: "phage", bullet: { width: 75 } }),
      /"bullet" is a bullet-shaped virus's/,
    );
  });

  void test("the guide's heights set the viruses beside each other at one scale", () => {
    const guide = fs.readFileSync(
      new URL("../../core/src/guides.ts", import.meta.url),
      "utf8",
    );
    const said = /in these proportions: (.*)/.exec(guide)![1]!;
    for (const [name, word] of [
      ["rabies_virus", "rabies"],
      ["sars_cov_2", "the coronavirus"],
      ["influenza_a_virus", "the flu"],
      ["adenovirus", "the adenovirus"],
      ["hiv_1", "HIV"],
      ["bacteriophage_lambda", "lambda"],
      ["bacteriophage_t4", "T4"],
      ["tobacco_mosaic_virus", "the tobacco mosaic virus"],
    ] as const) {
      const b = virusBuild(asset(name).body.build);
      const [, y0, , y1] = virusBounds(b);
      // Each is 2 long, or 2 across, in its own drawing.
      const long = b.form === "phage" ? longOf(b) : b.size;
      const height = Math.round(((y1 - y0) * long) / 2);
      assert.ok(said.includes(`${word} ${height}`), `${word} ${height}`);
    }
  });
});
