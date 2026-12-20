/**
 * Pregnancy (pregnancy.ts): that the baby is as long as measured, that
 * what it reads off an ultrasound is what it drew, that the baby lies in
 * the waters and the womb clear of her bones, and what is refused.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { evaluateScene } from "../src/evaluate.ts";
import type { Vec } from "../src/geometry.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import {
  DROP,
  FOREWATERS,
  PREGNANCY_BOUNDS,
  PUBIC_BONE,
  Pregnancy,
  SIZES,
  babyAt,
  crownRump,
  drawPregnancy,
  lyingAt,
  outlineOf,
  pregnancyBuild,
  spineAt,
  WATERS,
  wombAt,
} from "../src/pregnancy.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { testShaper } from "./fixtures.ts";

const shaper = await testShaper();

const draw = (props: Record<string, unknown>): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "t", use: "Pregnancy", props, place: [{ center: [0, 0] }] },
      ],
      params: {},
      camera: {},
    },
    new Map([...STANDARD_COMPONENTS, ["Pregnancy", Pregnancy]]),
    shaper,
  );
/** How far inside a loop a point is, or outside it, less than 0. */
function depthIn(loop: readonly Vec[], [x, y]: Vec): number {
  let least = Infinity;
  let inside = false;
  for (const [i, a] of loop.entries()) {
    const b = loop[(i + 1) % loop.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
    const u = Math.max(0, Math.min(1, t));
    least = Math.min(least, Math.hypot(x - a[0] - u * dx, y - a[1] - u * dy));
    if (a[1] > y !== b[1] > y && x < a[0] + ((y - a[1]) / dy) * dx) {
      inside = !inside;
    }
  }
  return inside ? least : -least;
}
const WEEKS = [8, 10, 12, 14, 16, 18, 19, 20, 24, 28, 32, 36, 37, 38, 40];

/** Whether a point is inside a loop. */
function inside(loop: readonly Vec[], [x, y]: Vec): boolean {
  let is = false;
  for (const [i, a] of loop.entries()) {
    const b = loop[(i + 1) % loop.length]!;
    if (
      a[1] > y !== b[1] > y &&
      x < a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    ) {
      is = !is;
    }
  }
  return is;
}
/** The waters seen round the baby in a week, the womb's space less the baby (cm², to a grid of 2 mm). */
function watersSeen(week: number): number {
  const lying = lyingAt(week);
  const cavity = Array.from({ length: 160 }, (_, i) =>
    lying.cavity((i / 160) * 2 * Math.PI),
  );
  const { body, limbs } = outlineOf(lying);
  const trunk = body.slice(0, lying.baby.trunk.length);
  const head = body.slice(lying.baby.trunk.length);
  const inLimb = ([x, y]: Vec): boolean =>
    limbs.some(([a, b, thick]) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const along =
        ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const t = Math.max(0, Math.min(1, along));
      return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy) < thick / 2;
    });
  const xs = cavity.map(([x]) => x);
  const ys = cavity.map(([, y]) => y);
  const step = 0.2;
  let seen = 0;
  for (let x = Math.min(...xs); x < Math.max(...xs); x += step) {
    for (let y = Math.min(...ys); y < Math.max(...ys); y += step) {
      const p: Vec = [x, y];
      if (
        inside(cavity, p) &&
        !inside(trunk, p) &&
        !inside(head, p) &&
        !inLimb(p)
      ) {
        seen++;
      }
    }
  }
  return seen * step * step;
}

void suite("pregnancy", () => {
  void test("has nothing wrong in any week, within its box", () => {
    const [x0, y0, x1, y1] = PREGNANCY_BOUNDS;
    const [w, h] = [(x1 - x0) / 2, (y1 - y0) / 2];
    for (const week of WEEKS) {
      for (const scan of ["side", "head", false]) {
        const f = draw({ week, scan });
        assert.deepEqual(f.issues.map(formatIssue), []);
        for (const m of f.marks) {
          const b = markBox(m);
          assert.ok(
            b.x0 >= -w && b.x1 <= w && b.y0 >= -h && b.y1 <= h,
            `week ${week} ${m.key}: ${JSON.stringify(b)}`,
          );
        }
      }
    }
  });

  void test("draws the baby as long as it is measured", () => {
    for (const week of [8, 10, 12, 14, 16]) {
      const { crown, rump } = babyAt(week);
      const drawn = Math.hypot(crown[0] - rump[0], crown[1] - rump[1]);
      assert.ok(
        Math.abs(drawn / crownRump(week) - 1) < 0.02,
        `week ${week}: ${drawn}, not ${crownRump(week)}`,
      );
    }
    // The World Health Organization's medians.
    assert.deepEqual(
      [14, 20, 28, 40].map((w) => SIZES.headRound(w)),
      [10, 17.3, 26.4, 34.2],
    );
    assert.deepEqual(
      [14, 20, 28, 40].map((w) => SIZES.thighbone(w)),
      [1.3, 3.2, 5.2, 7.3],
    );
  });

  void test("holds the baby in the waters, in every week", () => {
    for (let week = 8; week <= 40; week++) {
      const lying = lyingAt(week);
      const cavity = Array.from({ length: 160 }, (_, i) =>
        lying.cavity((i / 160) * 2 * Math.PI),
      );
      const { body, limbs } = outlineOf(lying);
      const least = Math.min(
        ...body.map((p) => depthIn(cavity, p)),
        ...limbs.flatMap(([a, b, thick]) =>
          [a, b].map((p) => depthIn(cavity, p) - thick / 2),
        ),
      );
      // Crosswise as it turns, it is as long as the womb is deep.
      const most = week >= 15 && week <= 18 ? 0.8 : 0.2;
      assert.ok(least > -most, `week ${week}: ${-least} cm outside`);
    }
  });

  void test("drops the head onto the cervix, by 38 weeks", () => {
    const gap = (week: number): number => {
      const lying = lyingAt(week);
      const os = lying.cavity(0);
      const head = outlineOf(lying).body.slice(lying.baby.trunk.length);
      return Math.min(
        ...head.map(([x, y]) => Math.hypot(x - os[0], y - os[1])),
      );
    };
    // High in the womb before it drops, with the waters below its head.
    assert.ok(gap(DROP[0]) > 10, `week ${DROP[0]}: ${gap(DROP[0])} cm`);
    // Dropped, only the waters before it and the womb's wall between.
    for (const week of [DROP[1], 39, 40]) {
      const g = gap(week);
      assert.ok(g > 0 && g < 2 * FOREWATERS, `week ${week}: ${g} cm`);
    }
    // Its widest part come down to the top of her pubic bone, where her
    // pelvis begins: engaged.
    const lying = lyingAt(40);
    const head = lying.lay(lying.baby.head.at);
    assert.ok(head[1] < Math.max(...PUBIC_BONE.map(([, y]) => y)) + 0.5);
  });

  void test("has the waters fall from 34 weeks, as measured", () => {
    const seen = new Map(
      [34, 35, 36, 37, 38, 39, 40].map((week) => [week, watersSeen(week)]),
    );
    for (let week = 35; week <= 40; week++) {
      const [now, was] = [seen.get(week)!, seen.get(week - 1)!];
      assert.ok(now < was, `week ${week}: ${now} cm², from ${was}`);
    }
    // A cut's area goes as the two-thirds power of the volume.
    for (const week of [36, 38, 40]) {
      const drawn = seen.get(week)! / seen.get(34)!;
      const measured = (WATERS(week) / WATERS(34)) ** (2 / 3);
      assert.ok(
        Math.abs(drawn - measured) < 0.05,
        `week ${week}: ${drawn.toFixed(3)} of week 34's, not ${measured.toFixed(3)}`,
      );
    }
  });

  void test("keeps the womb clear of her pubic bone and her spine", () => {
    for (let week = 8; week <= 40; week++) {
      for (let i = 0; i < 160; i++) {
        const p = wombAt(week, 0)((i / 160) * 2 * Math.PI);
        assert.ok(depthIn(PUBIC_BONE, p) < 0, `week ${week}, the pubic bone`);
        assert.ok(p[0] < spineAt(p[1]), `week ${week}, the spine`);
      }
    }
  });

  void test("reads off what it drew", () => {
    const reading = (props: Record<string, unknown>): string =>
      JSON.stringify(drawPregnancy(pregnancyBuild(props)));
    assert.match(reading({ week: 12 }), /55 mm/);
    assert.match(reading({ week: 20, scan: "head" }), /47 mm/);
  });

  void test("says why a part isn't drawn", () => {
    const why = (
      props: Record<string, unknown>,
    ): Readonly<Record<string, string>> =>
      Pregnancy.absent!(Pregnancy.props.parse(props), {} as never);
    assert.deepEqual(why({ week: 12 }), {});
    assert.match(why({ week: 30 })["calipers"]!, /"scan": "head"/);
    assert.match(why({ scan: "head" })["fluidEcho"]!, /"scan": "side"/);
    assert.match(why({ scan: false })["ultrasound"]!, /left out/);
  });

  void test("refuses a week it doesn't draw", () => {
    for (const week of [4, 43]) {
      assert.match(
        draw({ week }).issues.map(formatIssue).join("\n"),
        /"week" is drawn from 8 to 40/,
      );
    }
  });
});
