/**
 * Airway (airway.ts): that its wall is as thick as measured for its
 * width, that the membrane under the lining thickens in asthma as
 * measured, that an attack folds the lining without stretching it, what
 * each inhaler undoes and what it can't, that chronic bronchitis's glands pass the measure for it, and what is
 * refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  AIRWAY_BOUNDS,
  ASTHMA_MEMBRANE,
  ASTHMA_STEPS,
  COPD_STEPS,
  LAYERS,
  LUMEN,
  MM,
  membraneLine,
  reidOf,
  stripOf,
  wallOf,
} from "../src/airway.ts";
import type { Wall } from "../src/airway.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "t", use: "Airway", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const keys = (f: Frame): Set<string> =>
  new Set(f.marks.flatMap((m) => (m.key ?? "").split("/")));
const areaOf = (loop: readonly (readonly [number, number])[]): number =>
  Math.abs(
    loop.reduce((sum, p, i) => {
      const q = loop[(i + 1) % loop.length]!;
      return sum + p[0] * q[1] - q[0] * p[1];
    }, 0),
  ) / 2;
const lengthOf = (loop: readonly (readonly [number, number])[]): number =>
  loop.reduce((sum, p, i) => {
    const q = loop[(i + 1) % loop.length]!;
    return sum + Math.hypot(q[0] - p[0], q[1] - p[1]);
  }, 0);

void suite("airway", () => {
  void test("has nothing wrong at any count, within its box", () => {
    const [x0, y0, x1, y1] = AIRWAY_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    assert.equal(ASTHMA_STEPS.length, 5);
    assert.equal(COPD_STEPS.length, 4);
    for (const props of [
      {},
      ...[0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4].map((asthma) => ({ asthma })),
      ...[0.5, 1, 1.5, 2, 2.5, 3].map((copd) => ({ copd })),
    ]) {
      const f = draw(props);
      assert.deepEqual(f.issues.map(formatIssue), []);
      for (const m of f.marks) {
        const b = markBox(m);
        assert.ok(
          b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
          `${JSON.stringify(props)} ${m.key}: ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("has a wall 10 to 20% of its width, healthy", () => {
    const w = wallOf(0, 0);
    const lumen = w.membraneAtRest - LAYERS.lining;
    assert.ok(Math.abs(lumen - LUMEN) < 1e-9, `the lumen: ${lumen}`);
    const outside =
      lumen +
      LAYERS.lining +
      LAYERS.membrane +
      LAYERS.propria +
      LAYERS.muscle +
      LAYERS.submucosa +
      LAYERS.cartilage;
    const share = (outside - lumen) / (2 * outside);
    assert.ok(share > 0.1 && share < 0.2, `${share}`);
    assert.equal(MM, 1);
  });

  void test("thickens the membrane under the lining in asthma, as measured", () => {
    assert.equal(wallOf(0, 0).membrane, LAYERS.membrane);
    assert.equal(wallOf(1, 0).membrane, ASTHMA_MEMBRANE);
    const healthy = stripOf(wallOf(0, 0));
    const asthma = stripOf(wallOf(1, 0));
    const thick = (s: typeof healthy) => s.membrane - s.propria;
    assert.ok(Math.abs(thick(asthma) / thick(healthy) - 6.5 / 4.77) < 0.01);
    // And its muscle is thicker, and more of its cells make mucus.
    assert.ok(wallOf(1, 0).muscle > wallOf(0, 0).muscle);
    assert.ok(wallOf(1, 0).goblets > wallOf(0, 0).goblets);
    assert.ok(keys(draw({ asthma: 1 })).has("eosinophils"));
    assert.ok(!keys(draw({})).has("eosinophils"));
  });

  void test("folds the lining in an attack, never stretching it", () => {
    const rest = wallOf(1, 0);
    const attack = wallOf(2, 0);
    assert.ok(attack.muscleIn < 0.8 * rest.muscleIn, "the muscle squeezes");
    const atRest = lengthOf(membraneLine(rest, 720));
    const folded = lengthOf(membraneLine(attack, 720));
    assert.ok(
      Math.abs(folded / atRest - 1) < 0.03,
      `the membrane is ${folded} long folded, ${atRest} at rest`,
    );
    assert.ok(attack.fold > rest.fold);
    assert.ok(attack.mucus > rest.mucus);
    assert.ok(keys(draw({ asthma: 2 })).has("mucus"));
    assert.ok(!keys(draw({})).has("mucus"));
  });

  void test("lets the muscle go with a reliever, and only calms the swelling with a preventer", () => {
    const [before, attack, reliever, preventer] = [1, 2, 3, 4].map((a) =>
      wallOf(a, 0),
    ) as [Wall, Wall, Wall, Wall];
    assert.equal(reliever.squeezed, 0);
    assert.ok(Math.abs(reliever.muscleIn - before.muscleIn) < 1e-9);
    for (const k of ["swollen", "inflamed", "mucus"] as const) {
      assert.equal(reliever[k], attack[k], `a reliever leaves it ${k}`);
      assert.ok(preventer[k] < 0.2 * reliever[k], `a preventer, ${k}`);
    }
    // Neither thins the wall asthma thickened.
    assert.equal(preventer.muscle, before.muscle);
    assert.equal(preventer.membrane, ASTHMA_MEMBRANE);
  });

  void test("draws the lung round the bronchus, and not as part of it", () => {
    for (const props of [{}, { copd: 2 }]) {
      const paths = draw(props).marks.map((m) => (m.key ?? "").split("/"));
      const sacs = paths.filter((k) => /airSacs|emphysema/.test(k.join("/")));
      assert.ok(sacs.length > 0);
      assert.ok(sacs.every((k) => !k.includes("bronchus")));
      assert.ok(paths.some((k) => k.includes("bronchus")));
    }
  });

  void test("opens COPD's airway a little, and mends none of its broken walls", () => {
    const [ill, inhaler] = [wallOf(0, 2), wallOf(0, 3)];
    const asthma = wallOf(3, 0).muscleIn / wallOf(2, 0).muscleIn;
    const copd = inhaler.muscleIn / ill.muscleIn;
    assert.ok(copd > 1 && copd - 1 < 0.25 * (asthma - 1), `${copd}, ${asthma}`);
    for (const k of ["emphysema", "mucus", "glands", "cilia"] as const) {
      assert.equal(inhaler[k], ill[k], k);
    }
    // Its lumen gains about a tenth in area, a share judged, as no source
    // gives one: the scar the inhaler leaves still folds the lining.
    const gain = areaOf(membraneLine(inhaler)) / areaOf(membraneLine(ill));
    assert.ok(gain > 1.05 && gain < 1.15, `${gain}`);
    assert.ok(inhaler.fold > 0 && inhaler.fold < 0.7 * ill.fold);
    const lung = (copdAt: number) =>
      draw({ copd: copdAt }).marks.filter((m) =>
        /airSacs|emphysema/.test(m.key ?? ""),
      );
    assert.deepEqual(lung(3), lung(2));
    // An attack leaves the air sacs as they are.
    for (const asthmaAt of [0, 1, 2, 3, 4]) {
      assert.ok(!keys(draw({ asthma: asthmaAt })).has("emphysema"));
    }
  });

  void test("passes the measure of chronic bronchitis by its glands, and not before", () => {
    assert.ok(reidOf(wallOf(0, 0)) < 0.4, `healthy: ${reidOf(wallOf(0, 0))}`);
    assert.ok(
      reidOf(wallOf(0, 1)) > 0.5,
      `bronchitis: ${reidOf(wallOf(0, 1))}`,
    );
    assert.ok(wallOf(0, 1).cilia < wallOf(0, 0).cilia);
    assert.ok(keys(draw({ copd: 2 })).has("emphysema"));
    assert.ok(!keys(draw({ copd: 1 })).has("emphysema"));
  });

  void test("refuses a count there is none of, and two diseases at once, in words", () => {
    assert.match(
      draw({ asthma: 5 }).issues.map(formatIssue).join(" "),
      /"asthma" goes from 0, a healthy airway/,
    );
    assert.match(
      draw({ copd: -1 }).issues.map(formatIssue).join(" "),
      /"copd" goes from 0, a healthy airway/,
    );
    assert.match(
      draw({ asthma: 1, copd: 1 }).issues.map(formatIssue).join(" "),
      /two diseases, drawn one at a time/,
    );
  });
});
