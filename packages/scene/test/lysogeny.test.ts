import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Path } from "../src/path.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";
import {
  drawVirus,
  largerBy,
  virusAnchors,
  virusBounds,
  virusBuild,
} from "../src/virus.ts";
import { longOf } from "../src/virus-infect.ts";
import { stepsOf } from "../src/virus-types.ts";

const shaper = await testShaper();

const asset = (name: string) =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../rigs/species/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as { body: { build: Record<string, unknown> }; parts: { key: string }[] };
const lambda = asset("bacteriophage_lambda");
const T4 = asset("bacteriophage_t4").body.build;

const build = (props: Record<string, unknown> = {}) =>
  virusBuild({ ...lambda.body.build, ...props });
const drawn = (infect: number) => drawVirus(build({ infect }));
const keys = (infect: number) => drawnKeys(drawn(infect));
const LAST = stepsOf(build().life).length - 1;
const STEPS = Array.from({ length: LAST * 10 + 1 }, (_, i) => i / 10);

function draw(props: Record<string, unknown>, labels: readonly string[] = []) {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "v",
          use: "Virus",
          props: { ...lambda.body.build, ...props },
          place: [{ center: [0, 0] }],
        },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((k) => ({ to: `v.${k}`, text: k })),
                },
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
const errors = (f: ReturnType<typeof draw>): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

/** A part's lines at a step, each as its points. */
function lines(infect: number, part: string): Vec[][] {
  const seek = (els: readonly Element[]): Element | undefined => {
    for (const e of els) {
      if (e.key === part) {
        return e;
      }
      const under = e.kind === "group" ? seek(e.children) : undefined;
      if (under !== undefined) {
        return under;
      }
    }
    return undefined;
  };
  const found = seek(drawn(infect)) as
    | { readonly children: readonly { readonly d?: Path }[] }
    | undefined;
  return (found?.children[0]?.d ?? []).map(({ pts }) =>
    Array.from({ length: pts.length / 2 }, (_, i): Vec => [
      pts[2 * i]!,
      pts[2 * i + 1]!,
    ]),
  );
}
const far = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ends = (l: readonly Vec[]): Vec[] => [l[0]!, l.at(-1)!];

void suite("a phage that waits in its cell", () => {
  void test("its life has the steps the guide gives, and T4's has not", () => {
    assert.equal(LAST, 7);
    assert.equal(stepsOf(virusBuild(T4).life).length - 1, 4);
    assert.match(errors(draw({ infect: 8 })), /from 0 to 7 .*not 8/);
  });

  void test("its DNA goes in, joins the cell's own, and comes out again only where that is damaged", () => {
    assert.ok(keys(1).has("dna") && !keys(1).has("genomeCopies"));
    assert.ok(keys(2).has("genomeCopies") && !keys(2).has("prophage"));
    assert.ok(keys(3).has("prophage") && !keys(3).has("genomeCopies"));
    assert.ok(keys(3).has("repressor") && !keys(2.5).has("repressor"));
    assert.equal(lines(3, "prophage").length, 1);
    assert.equal(lines(4, "prophage").length, 2);
    for (const t of [5, 6, 7]) {
      const held = lines(t, "prophage");
      assert.equal(held.length, 1, `infect ${t}`);
      assert.ok(
        held[0]!.every(([x]) => x > 0),
        "the other cell keeps its own",
      );
    }
    assert.ok(!keys(4).has("damage") && keys(5).has("damage"));
    assert.ok(keys(5).has("genomeCopies") && !keys(5).has("copies"));
    assert.ok(keys(6).has("copies"));
  });

  void test("joined, the two are one circle: each end of its DNA is an end of the cell's", () => {
    for (const t of [2.6, 3, 4.2]) {
      const [mine] = lines(t, "prophage");
      const [own] = lines(t, "first");
      assert.ok(mine !== undefined && own !== undefined);
      const all = lines(t, "first").flatMap(ends);
      for (const e of ends(mine)) {
        assert.ok(Math.min(...all.map((p) => far(p, e))) < 1e-6, `infect ${t}`);
      }
    }
    // Apart, the cell's own closes on itself.
    const [own] = lines(2, "first");
    assert.ok(far(...(ends(own!) as [Vec, Vec])) < 1e-6);
  });

  void test("never without its DNA somewhere, and never two steps in one", () => {
    for (const t of STEPS) {
      const all = keys(t);
      assert.ok(
        ["dna", "genomeCopies", "prophage"].some((k) => all.has(k)),
        `infect ${t}`,
      );
    }
  });

  void test("one cell becomes two as long as it was, in a frame that holds", () => {
    const wide = (t: number): number => {
      const f = draw({ infect: t });
      const all = f.marks
        .filter((m) => m.node === "v" && m.key.includes("hostWall"))
        .map(markBox);
      return (
        Math.max(...all.map((b) => b.x1)) - Math.min(...all.map((b) => b.x0))
      );
    };
    const one = wide(0);
    assert.ok(Math.abs(wide(3) - one) < 1e-6);
    assert.ok(Math.abs(wide(4) - 2 * one) < 0.12, `${wide(4)} ${one}`);
    const frame = virusBounds(build({ infect: 0 }));
    for (const t of STEPS) {
      const f = draw({ infect: t });
      assert.equal(errors(f), "", `infect ${t}`);
      assert.deepEqual(virusBounds(build({ infect: t })), frame);
      for (const b of f.marks.filter((m) => m.node === "v").map(markBox)) {
        assert.ok(
          b.x0 > frame[0] - 0.05 &&
            b.x1 < frame[2] + 0.05 &&
            b.y0 > frame[1] - 0.05 &&
            b.y1 < frame[3] + 0.05,
          `infect ${t}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("its tail bends and never contracts, and is as long as it is said to be", () => {
    const b = build();
    assert.equal(b.tailed.tail, 135);
    assert.ok(!drawnKeys(drawVirus(b)).has("sheath"));
    assert.ok(drawnKeys(drawVirus(b)).has("tailTip"));
    // Along its bends, in nanometers: the drawing is 2 from end to end.
    const seek = (els: readonly Element[]): Element | undefined =>
      els
        .flatMap((e) =>
          e.key === "tail" ? [e] : e.kind === "group" ? [seek(e.children)] : [],
        )
        .find((e) => e !== undefined);
    const tail = seek(drawVirus(b)) as unknown as {
      readonly children: readonly { readonly d: Path }[];
    };
    const { pts } = tail.children[0]!.d[0]!;
    let long = 0;
    for (let i = 2; i < pts.length; i += 2) {
      long += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!);
    }
    const nm = (long * longOf(b)) / 2;
    assert.ok(nm > 130 && nm < 145, `${nm}`);
    assert.equal(Math.round(largerBy(b)), 2);
  });

  void test("nothing jumps from step to step", () => {
    const virus = (t: number) => virusAnchors(build({ infect: t }))["virus"]!;
    /** The middle of its DNA in the cell, joined or free. */
    const dna = (t: number): Vec => {
      const l = (lines(t, "prophage")[0] ?? lines(t, "genomeCopies")[0])!;
      return [
        l.reduce((s, p) => s + p[0], 0) / l.length,
        l.reduce((s, p) => s + p[1], 0) / l.length,
      ];
    };
    for (let i = 0; i < LAST * 100; i++) {
      const [a, b] = [i / 100, (i + 1) / 100];
      assert.ok(far(virus(a), virus(b)) < 0.05, `infect ${a}`);
      // Until it is copied, and while the first of two is the left cell's.
      if (a >= 2 && b < 4.6) {
        assert.ok(far(dna(a), dna(b)) < 0.05, `its DNA, infect ${a}`);
      }
    }
  });

  void test("a label on the prophage stands on the one there is", () => {
    const f = draw({ infect: 5 }, ["prophage"]);
    assert.equal(errors(f), "");
    const dot = f.marks
      .filter((m) => m.node === "c")
      .map(markBox)
      .some((b) => b.x1 > 0.1 && b.x0 < 1.2 && b.y0 < 0.3 && b.y1 > -0.3);
    assert.ok(dot);
  });

  void test("every part it lists is drawn at some step, or refused in words", () => {
    const offered = lambda.parts.map((p) => p.key);
    const alone = drawnKeys(drawVirus(build()));
    assert.equal(
      errors(
        draw(
          {},
          offered.filter((k) => alone.has(k)),
        ),
      ),
      "",
    );
    for (const k of offered.filter((o) => !alone.has(o))) {
      const said = errors(draw({}, [k]));
      assert.match(said, /"infect"/, k);
    }
  });

  void test("only a phage waits, and only a phage has a tail", () => {
    const refuse = (props: Record<string, unknown>, said: RegExp) =>
      assert.throws(() => virusBuild(props), said);
    refuse({ life: { lysogenic: true } }, /"lysogenic" is a phage's life/);
    refuse({ tail: "flexible" }, /"tail" is a phage's/);
  });
});
