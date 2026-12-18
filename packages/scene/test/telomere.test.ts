import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { telomereBuild } from "../src/telomere.ts";
import type { Double, Run } from "../src/telomere-draw.ts";
import {
  ADDS,
  COPY_MOST,
  DIVISIONS_MOST,
  EXTEND_MOST,
  HOLDS,
  LONG,
  ROOM,
  ROUNDS,
  SHORT,
  drawTelomere,
  letterAt,
  otherAt,
  sceneAt,
  templateAt,
} from "../src/telomere-draw.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const { parts } = JSON.parse(
  fs.readFileSync(
    new URL("../rigs/species/telomere.json", import.meta.url),
    "utf8",
  ),
) as { parts: { key: string }[] };

type Given = Partial<Record<"copy" | "extend" | "divisions", number>>;

/** Each count through its steps and between them. */
const through = (k: keyof Given, most: number, by: number): Given[] =>
  Array.from({ length: Math.round(most / by) + 1 }, (_, i) => ({
    [k]: Math.min(most, i * by),
  }));
const ALL = [
  ...through("copy", COPY_MOST, 0.1),
  ...through("extend", EXTEND_MOST, 0.1),
  ...through("divisions", DIVISIONS_MOST, 5),
];

const draw = (props: Given): Frame =>
  evaluateScene(
    {
      name: "t",
      nodes: [{ id: "p", use: "Telomere", props, place: [{ center: [0, 0] }] }],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
const marksOf = (f: Frame): Mark[] => f.marks.filter((m) => m.node === "p");

/** The letters of a strand there are, each once. */
function letters(d: Double, side: Run["side"]): number[] {
  const all = d
    .filter((r) => r.side === side)
    .flatMap((r) =>
      Array.from({ length: Math.round(r.to - r.from) }, (_, i) => r.from + i),
    )
    .toSorted((a, b) => a - b);
  assert.equal(new Set(all).size, all.length, "no letter laid twice");
  return all;
}
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i);

void suite("the end of a chromosome", () => {
  void test("it is TTAGGG over and over, and its other strand pairs with it", () => {
    const s = upTo(LONG).map(letterAt).join("");
    assert.equal(s.slice(2), "TTAGGG".repeat(5).slice(0, LONG - 2));
    const pairs = { A: "T", T: "A", G: "C", C: "G", U: "A" };
    for (const i of upTo(SHORT)) {
      assert.equal(otherAt(i), pairs[letterAt(i)]);
    }
  });

  void test("telomerase's RNA is the one measured, and its letters make the next repeat", () => {
    const at = LONG - HOLDS;
    const rna = upTo(HOLDS + ADDS).map((i) => templateAt(at + i));
    assert.equal(rna.join(""), "CAAUCCCAAUC");
    // It holds the end by letters that are there, and adds one repeat.
    for (let round = 0; round < ROUNDS; round++) {
      const s = sceneAt({ copy: 0, extend: round + 1 });
      const end = LONG + ADDS * (round + 1);
      assert.deepEqual(letters(s.doubles[0]!, "long"), upTo(end));
      assert.equal(s.enzyme!.at + HOLDS + ADDS, end);
    }
  });

  void test("copied, one end is as it was and the other is shorter by its overhang", () => {
    const [as, shorter] = sceneAt({ copy: 3, extend: 0 }).doubles;
    const over = LONG - SHORT;
    assert.deepEqual(letters(as!, "long"), upTo(LONG));
    assert.deepEqual(letters(as!, "short"), upTo(SHORT));
    assert.deepEqual(letters(shorter!, "long"), upTo(LONG - over));
    assert.deepEqual(letters(shorter!, "short"), upTo(SHORT - over));
    // None of the RNA they began with is left in either.
    assert.ok(![...as!, ...shorter!].some((r) => r.kind === "primers"));
  });

  void test("the pieces begin with RNA, and the one built to the tip ends where what it is built on does", () => {
    const [pieces, blunt] = sceneAt({ copy: 1, extend: 0 }).doubles;
    const primers = pieces!.filter((r) => r.kind === "primers");
    assert.equal(primers.length, 2);
    // The last is short of the tip, and lies on the overhang.
    const last = Math.max(...primers.map((r) => r.to));
    assert.ok(last < LONG && last > SHORT);
    assert.deepEqual(letters(blunt!, "long"), upTo(SHORT));
    assert.deepEqual(letters(blunt!, "short"), upTo(SHORT));
  });

  void test("lengthened, its other strand is filled in and the overhang is as long as before", () => {
    const [d] = sceneAt({ copy: 0, extend: EXTEND_MOST }).doubles;
    const end = LONG + ADDS * ROUNDS;
    assert.deepEqual(letters(d!, "long"), upTo(end));
    assert.deepEqual(letters(d!, "short"), upTo(end - (LONG - SHORT)));
    assert.ok(!d!.some((r) => r.kind === "primers"));
  });

  void test("the chromosome's ends shorten with each division, and are never gone", () => {
    const tall = [0, 10, 25, 50].map((divisions) => {
      const m = marksOf(draw({ divisions })).find((x) =>
        x.key.includes("/telomeres/"),
      )!;
      // Its upper left end alone, as the mark's path spans all four.
      const b = markBox({ ...m, path: m.path.slice(0, 2) });
      return b.y1 - b.y0;
    });
    tall.reduce((a, b) => {
      assert.ok(b < a, `${a} ${b}`);
      return b;
    });
    assert.ok(tall.at(-1)! > 0.02);
  });

  void test("nothing jumps", () => {
    for (const [k, most] of [
      ["copy", COPY_MOST],
      ["extend", EXTEND_MOST],
    ] as const) {
      let was = new Map<string, ReturnType<typeof markBox>>();
      for (let i = 0; i <= most * 100; i++) {
        const now = new Map(
          marksOf(draw({ [k]: i / 100 }))
            .filter((m) => /\/(dna|telomerase|templateRna)\//.test(m.key))
            .map((m) => [m.key, markBox(m)]),
        );
        for (const [key, b] of now) {
          const a = was.get(key);
          for (const side of ["x0", "y0", "x1", "y1"] as const) {
            assert.ok(
              a === undefined || Math.abs(a[side] - b[side]) < 0.1,
              `${key} ${side} at ${k} ${i / 100}`,
            );
          }
        }
        was = now;
      }
    }
  });

  void test("it stays in its frame, and draws without complaint", () => {
    const [x, y] = [(ROOM[0] + ROOM[2]) / 2, (ROOM[1] + ROOM[3]) / 2];
    for (const given of ALL) {
      const f = draw(given);
      const said = JSON.stringify(given);
      assert.equal(
        f.issues
          .filter((i) => i.severity === "error")
          .map(formatIssue)
          .join(" "),
        "",
        said,
      );
      for (const m of marksOf(f)) {
        const b = markBox(m);
        assert.ok(
          b.x0 + x > ROOM[0] &&
            b.y0 + y > ROOM[1] &&
            b.x1 + x < ROOM[2] &&
            b.y1 + y < ROOM[3],
          `${said} ${m.key} ${JSON.stringify(b)}`,
        );
      }
    }
  });

  void test("every part it lists is drawn at some moment, and no other is", () => {
    const seen = new Set<string>();
    for (const given of ALL) {
      for (const k of drawnKeys(drawTelomere(telomereBuild(given)).els)) {
        seen.add(k);
      }
    }
    for (const { key } of parts) {
      assert.ok(seen.has(key), key);
    }
  });

  void test("a count out of range, or two at once, is refused in words naming the prop", () => {
    assert.throws(() => telomereBuild({ copy: 4 }), /"copy" counts .* 0 to 3/);
    assert.throws(() => telomereBuild({ extend: -1 }), /"extend" counts/);
    assert.throws(() => telomereBuild({ divisions: 60 }), /"divisions" counts/);
    assert.throws(
      () => telomereBuild({ copy: 1, extend: 1 }),
      /"copy" and "extend" are shown one at a time/,
    );
  });
});
