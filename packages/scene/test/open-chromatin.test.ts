import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { dist } from "../src/cell-geom.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { openChromatinBuild } from "../src/open-chromatin.ts";
import {
  BEAD,
  CLOSED,
  DNA,
  GENE,
  NANOMETERS,
  OPEN_MOST,
  ROOM,
  beadsAt,
  drawOpenChromatin,
  momentAt,
} from "../src/open-chromatin-draw.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const { parts } = JSON.parse(
  fs.readFileSync(
    new URL(
      "../rigs/species/euchromatin_and_heterochromatin.json",
      import.meta.url,
    ),
    "utf8",
  ),
) as { parts: { key: string }[] };

const STEPS = Array.from({ length: OPEN_MOST * 10 + 1 }, (_, i) => i / 10);

const draw = (open: number): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [
        {
          id: "p",
          use: "OpenChromatin",
          props: { open },
          place: [{ center: [0, 0] }],
        },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const marksOf = (f: Frame): Mark[] => f.marks.filter((m) => m.node === "p");
const mean = (list: readonly number[]): number =>
  list.reduce((a, b) => a + b, 0) / list.length;
/** How far each nucleosome is from the nearest other, in nanometers. */
const nearest = (apart: number): number[] => {
  const all = beadsAt(apart);
  return all.map(
    (a, i) =>
      NANOMETERS *
      Math.min(...all.filter((_, j) => j !== i).map((b) => dist(a, b))),
  );
};

void suite("closed and open chromatin", () => {
  void test("nucleosomes and DNA are to one scale, 11 and 2 nanometers across", () => {
    assert.ok(Math.abs(2 * BEAD * NANOMETERS - 11) < 0.01);
    assert.ok(Math.abs(DNA * NANOMETERS - 2) < 0.01);
  });

  void test("closed, they lie side by side; open, the gene's are apart, and only they", () => {
    const [shut, open] = [nearest(0), nearest(1)];
    assert.ok(mean(shut) < 13.5, `${mean(shut)}`);
    assert.ok(mean(open.slice(CLOSED)) > 1.35 * mean(shut.slice(CLOSED)));
    const [before, after] = [beadsAt(0), beadsAt(1)];
    assert.equal(after.length, CLOSED + GENE);
    assert.deepEqual(after.slice(0, CLOSED), before.slice(0, CLOSED));
  });

  void test("no two nucleosomes overlap, packed, open or on the way", () => {
    for (let apart = 0; apart <= 1; apart += 0.01) {
      const near = Math.min(...nearest(apart));
      assert.ok(near > 10.5, `${apart}: ${near}`);
    }
  });

  void test("the gene is tagged, then opened, and only then read", () => {
    for (const step of STEPS) {
      const m = momentAt(step);
      assert.ok(m.apart === 0 || m.tagged === 1, `${step}`);
      assert.ok(m.on === 0 || m.apart === 1, `${step}`);
      assert.ok(m.read === 0 || m.on === 1, `${step}`);
    }
  });

  void test("its tags are on the gene's nucleosomes and no others", () => {
    const closed = beadsAt(0).slice(0, CLOSED);
    const right = Math.max(...closed.map(([x]) => x));
    const tags = marksOf(draw(2)).find((m) =>
      m.key.includes("/acetylGroups/"),
    )!;
    // Once open, all of the gene lies past the closed stretch.
    assert.ok(markBox(tags).x0 + (ROOM[0] + ROOM[2]) / 2 > right - 0.2);
  });

  void test("nothing jumps", () => {
    let was = new Map<string, ReturnType<typeof markBox>>();
    for (let i = 0; i <= OPEN_MOST * 100; i++) {
      const now = new Map(
        marksOf(draw(i / 100))
          .filter((m) =>
            /\/(euchromatin|gene|rnaPolymerase|messengerRna)\//.test(m.key),
          )
          .map((m) => [m.key, markBox(m)]),
      );
      for (const [key, b] of now) {
        const a = was.get(key);
        for (const side of ["x0", "y0", "x1", "y1"] as const) {
          assert.ok(
            a === undefined || Math.abs(a[side] - b[side]) < 0.08,
            `${key} ${side} at ${i / 100}`,
          );
        }
      }
      was = now;
    }
  });

  void test("it stays in its frame, and draws without complaint", () => {
    const [x, y] = [(ROOM[0] + ROOM[2]) / 2, (ROOM[1] + ROOM[3]) / 2];
    for (const step of STEPS) {
      const f = draw(step);
      assert.equal(
        f.issues
          .filter((i) => i.severity === "error")
          .map(formatIssue)
          .join(" "),
        "",
        `${step}`,
      );
      for (const m of marksOf(f)) {
        const b = markBox(m);
        assert.ok(
          b.x0 + x > ROOM[0] &&
            b.y0 + y > ROOM[1] &&
            b.x1 + x < ROOM[2] &&
            b.y1 + y < ROOM[3],
          `${step} ${m.key} ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("every part it lists is drawn at some step", () => {
    const seen = new Set(
      STEPS.flatMap((open) => [
        ...drawnKeys(drawOpenChromatin(openChromatinBuild({ open })).els),
      ]),
    );
    for (const { key } of parts) {
      assert.ok(seen.has(key), key);
    }
  });

  void test("a step it doesn't have is refused in words naming the prop", () => {
    assert.throws(() => openChromatinBuild({ open: 4 }), /"open" counts/);
  });
});
