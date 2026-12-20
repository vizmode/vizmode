/**
 * DrugReceptor (drug-receptor.ts), against what people get wrong: a drug
 * doesn't know where to go, it reaches every cell and acts only where
 * its receptor is; a blocker fits the receptor and turns nothing on,
 * rather than turning it off by force; the signal it keeps out is still
 * there; and the dose decides how many receptors it takes, which nears
 * all of them and never reaches it.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Element } from "../src/draw.ts";
import {
  DrugReceptor,
  JOIN,
  MOST_DOSE,
  drawDrug,
  drugAnchors,
  drugBuild,
  onAt,
  responseAt,
  shareAt,
  takenAt,
} from "../src/drug-receptor.ts";
import { NM } from "../src/membrane-types.ts";
import { PLAN_PARTS } from "../src/species.ts";
import { drawnKeys } from "../src/unseen.ts";

const within = (els: readonly Element[], key: string): readonly Element[] =>
  els.flatMap((e) =>
    e.kind !== "group"
      ? []
      : e.key === key
        ? e.children
        : within(e.children, key),
  );
/** Every point a part's paths pass through. */
const points = (els: readonly Element[]): [number, number][] =>
  els.flatMap((e) =>
    e.kind === "group"
      ? points(e.children)
      : e.kind === "path" && typeof e.d !== "string"
        ? e.d.flatMap((sub) =>
            Array.from(
              { length: sub.pts.length / 2 },
              (_, i): [number, number] => [
                sub.pts[2 * i]!,
                sub.pts[2 * i + 1]!,
              ],
            ),
          )
        : [],
  );
/** How many shapes a keyed element of a part draws. */
const shapesIn = (els: readonly Element[], key: string): number =>
  els
    .flatMap((e) =>
      e.kind === "group"
        ? [shapesIn(e.children, key)]
        : e.kind === "path" && e.key === key && typeof e.d !== "string"
          ? [e.d.length]
          : [],
    )
    .reduce((s, n) => s + n, 0);
const whole = (xs: readonly number[]): number =>
  xs.filter((v) => v > 0.5).length;

void suite("drug-receptor", () => {
  void test("takes a share of the receptors by the dose, half at 1, and never all", () => {
    assert.equal(shareAt(1), 0.5);
    let last = -1;
    for (let d = 0; d <= MOST_DOSE; d += 0.25) {
      const n = takenAt(drugBuild({ drug: "antagonist", dose: d })).reduce(
        (s, v) => s + v,
        0,
      );
      assert.ok(n >= last - 1e-9, `more of the drug takes no fewer, at ${d}`);
      last = n;
    }
    assert.equal(whole(takenAt(drugBuild({ drug: "antagonist", dose: 1 }))), 4);
    assert.equal(whole(takenAt(drugBuild({ drug: "antagonist", dose: 3 }))), 6);
    assert.ok(
      takenAt(drugBuild({ drug: "antagonist", dose: MOST_DOSE })).some(
        (v) => v < 1,
      ),
      "the most there is leaves a receptor not wholly taken",
    );
    assert.deepEqual(
      takenAt(drugBuild({ drug: "antagonist", dose: 0 })).filter((v) => v > 0),
      [],
    );
  });

  void test("turns a receptor on with the signal or an agonist, and never with an antagonist", () => {
    for (const receptor of ["H1", "beta1"]) {
      for (let d = 0; d <= MOST_DOSE; d += 0.5) {
        const blocker = drugBuild({
          receptor,
          drug: "antagonist",
          signal: false,
          dose: d,
        });
        assert.equal(responseAt(blocker), 0, `an antagonist alone, at ${d}`);
        const agonist = drugBuild({
          receptor,
          drug: "agonist",
          signal: false,
          dose: d,
        });
        const taken = takenAt(agonist);
        onAt(agonist).forEach((v, i) =>
          assert.ok(
            Math.abs(v - taken[i]!) < 1e-9,
            `an agonist turns on what it takes, at ${d}`,
          ),
        );
      }
      assert.equal(responseAt(drugBuild({ receptor })), 1, "the signal alone");
      assert.equal(
        responseAt(drugBuild({ receptor, drug: "agonist", dose: 3 })),
        1,
        "the signal and an agonist together",
      );
      assert.equal(
        responseAt(drugBuild({ receptor, signal: false })),
        0,
        "nothing",
      );
    }
  });

  void test("keeps the signal off each receptor an antagonist takes, and the cell answers less as the dose grows", () => {
    let last = 2;
    for (let d = 0; d <= MOST_DOSE; d += 0.5) {
      const b = drugBuild({ drug: "antagonist", dose: d });
      const taken = takenAt(b);
      onAt(b).forEach((v, i) =>
        assert.ok(
          Math.abs(v - (1 - taken[i]!)) < 1e-9,
          `receptor ${i} at ${d}`,
        ),
      );
      const r = responseAt(b);
      assert.ok(r <= last + 1e-9, `no more of an answer at ${d}`);
      last = r;
    }
    // The signal it keeps out is still there, at the lid over the pocket.
    const b = drugBuild({ drug: "antagonist", dose: 3 });
    const els = drawDrug(b);
    const lids = points(within(els, "blocked"));
    assert.ok(lids.length > 0, "the signal kept out is drawn");
    assert.ok(
      lids.every(([, y]) => y > 9 * NM),
      "the signal kept out stays above the pocket",
    );
  });

  void test("reaches the cell without the receptor as it reaches the one with it, and does nothing there", () => {
    for (const drug of ["agonist", "antagonist"]) {
      for (const dose of [1, 3, 7, MOST_DOSE]) {
        const b = drugBuild({ drug, dose, elsewhere: true });
        const els = drawDrug(b);
        assert.ok(
          points(within(els, "drug")).some(([x]) => x > JOIN * NM),
          `${drug} at ${dose} is in the water over the other cell`,
        );
        // Turned on are only the first cell's receptors, those its drug or
        // the signal takes: a G protein with a GTP for each.
        const on = onAt(b).filter((v) => v >= 0.02).length;
        assert.equal(shapesIn(within(els, "gProteins"), "gtp"), on);
        assert.equal(shapesIn(within(els, "gProteins"), "alpha"), 10);
      }
    }
  });

  void test('comes to the receptors as "bound" goes from 0 to 1, and only then turns them on', () => {
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const b = drugBuild({ drug: "antagonist", dose: 1, bound: t });
      const r = responseAt(b);
      if (t < 0.78) {
        assert.equal(r, 0, `nothing is on before the molecules come, at ${t}`);
      }
    }
    assert.equal(responseAt(drugBuild({ drug: "antagonist", dose: 1 })), 0.5);
  });

  void test("answers as the cell it is on does: a vessel's lining without stripes, drawing off its neighbor, and heart muscle in sarcomeres", () => {
    const span = (els: readonly Element[], key: string) =>
      els
        .flatMap((e) => (e.kind === "path" && e.key === key ? [e] : []))
        .flatMap((e) =>
          typeof e.d === "string"
            ? []
            : e.d.map((sub) => Math.abs(sub.pts.at(-2)! - sub.pts[0]!)),
        );
    const edge = (els: readonly Element[]) =>
      Math.min(...points(within(els, "cytoplasm")).map(([x]) => x));
    const beyond = (els: readonly Element[]) =>
      Math.max(...points(within(els, "neighbor")).map(([x]) => x));
    for (const elsewhere of [false, true]) {
      let gap = -1;
      let wide = Infinity;
      let drops = -1;
      let long: number[] | undefined;
      for (const dose of [MOST_DOSE, 7, 3, 1, 0]) {
        const set = { drug: "antagonist", dose, elsewhere };
        const heart = drawDrug(drugBuild({ ...set, receptor: "beta1" }));
        assert.equal(shapesIn(within(heart, "response"), "discs"), 7);
        assert.deepEqual(within(heart, "neighbor"), []);
        assert.deepEqual(within(heart, "leakedFluid"), []);

        const els = drawDrug(drugBuild({ ...set, receptor: "H1" }));
        const pulls = within(els, "response");
        assert.equal(shapesIn(pulls, "discs"), 0, "no Z-lines in a lining");
        const actin = span(pulls, "actin");
        assert.ok(actin.length > 0 && span(pulls, "myosin").length > 0);
        // Its filaments slide, none of them shorter, and the bundle is.
        long ??= actin;
        actin.forEach((l, i) => assert.ok(Math.abs(l - long![i]!) < 1e-9));
        const xs = points(pulls).map(([x]) => x);
        const w = Math.max(...xs) - Math.min(...xs);
        assert.ok(w < wide, `the bundle is shorter at dose ${dose}`);
        wide = w;
        // The fewer blocked, the wider the gap and the more that leaks.
        const g = edge(els) - beyond(els);
        assert.ok(g > gap, `the gap is wider at dose ${dose}`);
        gap = g;
        const n = points(within(els, "leakedFluid")).length;
        assert.ok(n >= drops, `no less leaks at dose ${dose}`);
        drops = n;
      }
      assert.ok(drops > 0, "fluid leaks with no receptor blocked");
      const quiet = drawDrug(drugBuild({ signal: false, elsewhere }));
      assert.deepEqual(within(quiet, "leakedFluid"), []);
    }
  });

  void test("keeps the drug's molecules apart, in the water and on the receptors", () => {
    for (const elsewhere of [false, true]) {
      for (const bound of [0, 1]) {
        for (const dose of [0.1, 1, 3, 7, MOST_DOSE]) {
          const b = drugBuild({ drug: "antagonist", dose, bound, elsewhere });
          const at = within(drawDrug(b), "drug").flatMap((e) =>
            e.kind === "path" && typeof e.d !== "string"
              ? e.d.map((sub) => {
                  const xs = sub.pts.filter((_, i) => i % 2 === 0);
                  const ys = sub.pts.filter((_, i) => i % 2 === 1);
                  return [
                    (Math.min(...xs) + Math.max(...xs)) / 2,
                    (Math.min(...ys) + Math.max(...ys)) / 2,
                  ] as const;
                })
              : [],
          );
          assert.ok(at.length > 0);
          at.forEach((p, i) =>
            at.slice(i + 1).forEach((q) => {
              const d = Math.hypot(p[0] - q[0], p[1] - q[1]) / NM;
              assert.ok(d > 8, `${d} apart, at dose ${dose}, bound ${bound}`);
            }),
          );
        }
      }
    }
  });

  void test("points to every part drawn, and says when the rest are", () => {
    const parts = PLAN_PARTS["DrugReceptor"]!.map(([k]) => k);
    for (const set of [
      {},
      { drug: "agonist", signal: false },
      { drug: "agonist" },
      { drug: "antagonist" },
      { drug: "antagonist", dose: 0 },
      { drug: "antagonist", dose: 0.05 },
      { drug: "antagonist", signal: false },
      { drug: "antagonist", elsewhere: true, receptor: "beta1" },
      { signal: false },
      { receptor: "beta1" },
    ]) {
      for (let i = 0; i <= 20; i++) {
        const p = { ...set, bound: i / 20 };
        const b = drugBuild(p);
        const here = drawnKeys(drawDrug(b));
        const a = drugAnchors(b);
        const gone = DrugReceptor.absent!(DrugReceptor.props.parse(p), {
          theme: undefined,
        } as never);
        for (const k of parts) {
          const said = `${JSON.stringify(p)}: ${k}`;
          assert.equal(here.has(k), k in a, `${said} is drawn and anchored`);
          assert.equal(here.has(k), !(k in gone), `${said} is drawn or absent`);
        }
      }
    }
  });

  void test("refuses what it can't draw, in words", () => {
    assert.throws(
      () => drugBuild({ dose: 21 }),
      /"dose" counts the doses that take half the receptors, from 0 to 20, not 21/,
    );
    assert.throws(() => drugBuild({ dose: -1 }), /from 0 to 20, not -1/);
    assert.throws(
      () => drugBuild({ bound: 1.5 }),
      /"bound" goes from 0, the molecules in the water, to 1, each on its receptor, not 1.5/,
    );
  });
});
