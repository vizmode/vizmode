/**
 * Photosynthesis (photosynthesis.ts): that no atom is lost, that the
 * oxygen let go is the water's, where `make` rests, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { misnamed, testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Atom } from "../src/photosynthesis.ts";
import {
  MAKE_STEPS,
  PHOTOSYNTHESIS_VIEWS,
  photosynthesisAtoms,
  photosynthesisBounds,
  photosynthesisBuild,
} from "../src/photosynthesis.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function draw(props: Record<string, unknown>, label?: string): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "n", use: "Photosynthesis", props, place: [{ center: [0, 0] }] },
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
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

const atoms = (view: string, make: number): Atom[] =>
  photosynthesisAtoms(photosynthesisBuild({ view, make }));

/** The molecules at a count, each as its atoms: "carbonDioxide" to "CRR". */
function molecules(view: string, make: number): Record<string, string[]> {
  const letter = {
    carbon: "C",
    hydrogen: "H",
    oxygenOfWater: "W",
    oxygenOfCarbonDioxide: "R",
  } as const;
  const all = new Map<string, string[]>();
  for (const a of atoms(view, make)) {
    const key = `${a.of} ${a.which}`;
    all.set(key, [...(all.get(key) ?? []), letter[a.element]]);
  }
  const out: Record<string, string[]> = {};
  for (const [key, of] of all) {
    (out[key.split(" ")[0]!] ??= []).push(of.toSorted().join(""));
  }
  return out;
}

void suite("photosynthesis", () => {
  void test("keeps every atom, and lets go only the water's oxygen", () => {
    assert.equal(MAKE_STEPS.length, 5);
    for (const view of PHOTOSYNTHESIS_VIEWS) {
      const before = {
        water: Array<string>(6).fill("HHW"),
        carbonDioxide: Array<string>(3).fill("CRR"),
      };
      const split = {
        oxygen: Array<string>(3).fill("WW"),
        hydrogen: Array<string>(6).fill("HH"),
        carbonDioxide: before.carbonDioxide,
      };
      assert.deepEqual(molecules(view, 0), before);
      assert.deepEqual(molecules(view, 1), before);
      assert.deepEqual(molecules(view, 2), split);
      assert.deepEqual(molecules(view, 3), split);
      assert.deepEqual(molecules(view, 4), {
        oxygen: split.oxygen,
        sugar: ["CCCHHHHHHRRR"],
        newWater: Array<string>(3).fill("HHR"),
      });
      // None comes or goes between, and none jumps.
      for (let i = 0; i < 200; i++) {
        const [a, b] = [atoms(view, i / 50), atoms(view, (i + 1) / 50)];
        assert.equal(a.length, 27);
        for (const [n, { at }] of a.entries()) {
          const [x, y] = b[n]!.at;
          assert.ok(
            Math.hypot(x - at[0], y - at[1]) < 0.35,
            `${view} ${i / 50} ${n}`,
          );
        }
      }
    }
  });

  void test("splits water in the thylakoids and lets its oxygen out of the leaf", () => {
    const parts = (view: string, make: number, key: string) =>
      draw({ view, make }).marks.filter((m) => m.key.includes(`/${key}/`));
    const box = (view: string, make: number, key: string) => {
      const all = parts(view, make, key).map((m) => markBox(m));
      return {
        x0: Math.min(...all.map((b) => b.x0)),
        x1: Math.max(...all.map((b) => b.x1)),
        y0: Math.min(...all.map((b) => b.y0)),
        y1: Math.max(...all.map((b) => b.y1)),
      };
    };
    const inside = (
      a: ReturnType<typeof box>,
      b: ReturnType<typeof box>,
    ): boolean => a.x0 > b.x0 && a.x1 < b.x1 && a.y0 > b.y0 && a.y1 < b.y1;
    for (const [make, key] of [
      [1, "water"],
      [2, "oxygen"],
    ] as const) {
      assert.ok(
        inside(
          box("chloroplast", make, key),
          box("chloroplast", make, "thylakoids"),
        ),
        key,
      );
    }
    assert.ok(
      inside(
        box("chloroplast", 3, "carbonDioxide"),
        box("chloroplast", 3, "calvinCycle"),
      ),
    );
    // In the leaf, carbon dioxide starts and oxygen ends under its skin.
    const skin = box("leaf", 0, "stoma").y0;
    assert.ok(box("leaf", 0, "carbonDioxide").y1 < skin);
    assert.ok(box("leaf", 1, "carbonDioxide").y0 > skin);
    assert.ok(box("leaf", 3, "oxygen").y1 < skin);
    // Water starts in the xylem, and the sugar ends in the phloem.
    assert.ok(inside(box("leaf", 0, "water"), box("leaf", 0, "bundleSheath")));
    const [sugar, phloem] = [box("leaf", 4, "sugar"), box("leaf", 4, "phloem")];
    const middle = (b: typeof sugar) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const [x, y] = middle(sugar) as [number, number];
    assert.ok(x > phloem.x0 && x < phloem.x1 && y > phloem.y0 && y < phloem.y1);
  });

  void test("draws within one box at every count, and points at what it names", () => {
    for (const view of PHOTOSYNTHESIS_VIEWS) {
      const [x0, y0, x1, y1] = photosynthesisBounds(
        photosynthesisBuild({ view }),
      );
      for (let t = 0; t <= 4; t += 0.25) {
        const f = draw({ view, make: t });
        assert.equal(errors(f), "");
        const n = f.nodes.get("n")!;
        assert.ok(Math.abs(n.box.x1 - n.box.x0 - (x1 - x0)) < 1e-9);
        assert.ok(Math.abs(n.box.y1 - n.box.y0 - (y1 - y0)) < 1e-9);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 > n.box.x0 - 1e-6 &&
              b.x1 < n.box.x1 + 1e-6 &&
              b.y0 > n.box.y0 - 1e-6 &&
              b.y1 < n.box.y1 + 1e-6,
            `${view} ${t} ${m.key}`,
          );
        }
      }
    }
    const drawn = (props: Record<string, unknown>, label: string): string =>
      errors(draw(props, label));
    assert.equal(drawn({ view: "chloroplast", make: 2 }, "nadph"), "");
    assert.equal(drawn({ make: 4 }, "sugar"), "");
    assert.match(
      drawn({ make: 1 }, "oxygen"),
      /not there at this count: it is drawn at "make" 2, 3, 4/,
    );
    assert.match(drawn({}, "calvinCycle"), /"view" "chloroplast" draws it/);
    assert.match(drawn({ view: "chloroplast" }, "stoma"), /"view" "leaf"/);
  });

  void test("refuses a count past the sugar, and a part it has not", () => {
    for (const make of [-1, 5]) {
      assert.match(errors(draw({ make })), /"make" runs from 0 to 4/);
    }
    assert.notEqual(errors(draw({}, "mitochondria")), "");
  });

  void test("its labels point at what they name", () => {
    const looks: [Record<string, unknown>, string[]][] = [
      [
        { make: 0 },
        [
          "water",
          "carbonDioxide",
          "xylem",
          "phloem",
          "stoma",
          "palisade",
          "spongy",
          "chloroplasts",
          "epidermis",
          "greenLight",
        ],
      ],
      [{ make: 4 }, ["sugar", "oxygen", "newWater"]],
      [
        { view: "chloroplast", make: 1 },
        ["water", "carbonDioxide", "stroma", "thylakoids", "grana"],
      ],
      [
        { view: "chloroplast", make: 2 },
        ["oxygen", "hydrogen", "nadph", "atp", "calvinCycle", "lamellae"],
      ],
    ];
    const wrong = looks.flatMap(([props, parts]) =>
      parts.flatMap((part) =>
        misnamed(draw(props, part), "c", "n", [part], {
          water: ["xylem", "thylakoids"],
          oxygen: ["thylakoids"],
          hydrogen: ["nadph"],
        }).map((m) => `${JSON.stringify(props)} ${m}`),
      ),
    );
    assert.deepEqual(wrong, []);
  });
});
