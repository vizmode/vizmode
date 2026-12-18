import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { pcrBuild } from "../src/pcr.ts";
import {
  CYCLES,
  HEAT,
  LAST,
  ROOM,
  TARGET,
  drawPcr,
  isCopy,
  moment,
  tubeAfter,
} from "../src/pcr-draw.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const { parts } = JSON.parse(
  fs.readFileSync(new URL("../rigs/species/pcr.json", import.meta.url), "utf8"),
) as { parts: { key: string }[] };

/** Every step, and between them. */
const STEPS = Array.from({ length: LAST * 10 + 1 }, (_, i) => i / 10);

function draw(step: number, labels: readonly string[] = []): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "p", use: "Pcr", props: { step }, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((k) => ({ to: `p.${k}`, text: k })),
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
const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");
const marksOf = (f: Frame): Mark[] => f.marks.filter((m) => m.node === "p");

void suite("the polymerase chain reaction", () => {
  void test("the DNA doubles, and the target alone first comes of the third cycle", () => {
    const n = pcrBuild({}).bases.length;
    for (let cycles = 0; cycles <= 12; cycles++) {
      const all = tubeAfter(cycles, n);
      assert.equal(all.length, 2 ** cycles);
      // All but two a cycle are the target alone, once there are any.
      assert.equal(
        all.filter(isCopy).length,
        cycles === 0 ? 0 : 2 ** cycles - 2 * cycles,
      );
    }
    assert.deepEqual(
      [1, 2, 3].map((c) => tubeAfter(c, n).filter(isCopy).length),
      [0, 0, 2],
    );
  });

  void test("a new strand begins at its primer and ends where the one it is built on does", () => {
    const n = pcrBuild({}).bases.length;
    for (const p of tubeAfter(CYCLES, n)) {
      for (const [s, on] of [
        [p.a, p.b],
        [p.b, p.a],
      ] as const) {
        if (!s.made) {
          assert.deepEqual([s.from, s.to], [0, n]);
        } else if (s.side === "a") {
          assert.equal(s.from, TARGET[0]);
          assert.ok(s.to === n || s.to === TARGET[1]);
        } else {
          assert.equal(s.to, TARGET[1]);
          assert.ok(s.from === 0 || s.from === TARGET[0]);
        }
        // The newer of the two lies along the older.
        assert.ok(!s.made || on.from <= s.from || on.to >= s.to);
      }
    }
  });

  void test("each step is at its temperature, and the strands part only in the heat", () => {
    for (let c = 0; c < CYCLES; c++) {
      assert.equal(moment(3 * c + 1).celsius, HEAT.parted);
      assert.equal(moment(3 * c + 2).celsius, HEAT.primed);
      assert.equal(moment(3 * c + 3).celsius, HEAT.copied);
    }
    for (const t of STEPS) {
      const m = moment(t);
      if (m.u <= 1 && m.parted > 0) {
        assert.ok(m.celsius > 90, `${t}: ${m.celsius}`);
      }
      if (m.primed > 0 && m.primed < 1) {
        assert.ok(m.celsius < 60, `${t}: ${m.celsius}`);
      }
    }
  });

  void test("the same polymerases are there all through, the heat too", () => {
    const loops = STEPS.map((step) => {
      const of = marksOf(draw(step)).filter((m) =>
        m.key.includes("polymerase"),
      );
      assert.equal(of.length, 2, `${step}`);
      return of[0]!.path.length;
    });
    assert.equal(new Set(loops).size, 1);
  });

  void test("one cycle's end is the next one's start, and nothing jumps", () => {
    let was: ReturnType<typeof markBox>[] = [];
    const keys = ["dna", "polymerase", "target", "thermometer"];
    for (let i = 0; i <= LAST * 100; i++) {
      const f = draw(i / 100);
      const now = keys.map((k) =>
        markBox(marksOf(f).find((m) => m.key.includes(k))!),
      );
      now.forEach((b, j) => {
        const a = was[j];
        for (const side of ["x0", "y0", "x1", "y1"] as const) {
          assert.ok(
            a === undefined || Math.abs(a[side] - b[side]) < 0.14,
            `${keys[j]} ${side} at ${i / 100}`,
          );
        }
      });
      was = now;
    }
    for (const end of [3, 6]) {
      const boxes = (t: number) =>
        ["dna", "newStrands", "primers", "basePairs"].map((k) =>
          markBox(marksOf(draw(t)).find((m) => m.key.includes(k))!),
        );
      const [a, b] = [boxes(end - 1e-6), boxes(end)];
      a.forEach((box, i) => {
        for (const side of ["x0", "y0", "x1", "y1"] as const) {
          assert.ok(Math.abs(box[side] - b[i]![side]) < 1e-3, `${end} ${side}`);
        }
      });
    }
  });

  void test("it stays in its frame, and draws without complaint", () => {
    // It is placed by its frame's middle.
    const [x, y] = [(ROOM[0] + ROOM[2]) / 2, (ROOM[1] + ROOM[3]) / 2];
    for (const step of STEPS) {
      const f = draw(step);
      assert.equal(errors(f), "", `${step}`);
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

  void test("every part it lists is drawn at some step, or refused in words", () => {
    const seen = new Set<string>();
    for (const step of STEPS) {
      const here = drawnKeys(drawPcr(pcrBuild({ step })).els);
      for (const { key } of parts) {
        if (here.has(key)) {
          seen.add(key);
        }
      }
    }
    assert.deepEqual(
      parts.filter((p) => !seen.has(p.key)).map((p) => p.key),
      [],
    );
    assert.match(errors(draw(1, ["primers"])), /"step" from 2/);
    assert.match(errors(draw(2, ["newStrands"])), /"step" from 3/);
    assert.match(errors(draw(6, ["copies"])), /"step" 9/);
    assert.equal(
      errors(
        draw(
          9,
          parts.map((p) => p.key),
        ),
      ),
      "",
    );
  });

  void test("a step it doesn't have is refused in words naming the prop", () => {
    for (const step of [-1, 9.5]) {
      assert.throws(() => pcrBuild({ step }), /"step" counts .* from 0 to 9/);
    }
  });
});
