import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { Antibody, antibodyBuild } from "../src/antibody.ts";
import {
  drawAntibody,
  heldAt,
  jTies,
  neighborTies,
  roomOf,
  sitesOf,
  unitsOf,
} from "../src/antibody-draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { ImmuneResponse, responseBuild } from "../src/immune-response.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import {
  FIRSTS,
  LAST,
  STEPS,
  antibodyOn,
  cellsAt,
  daysAt,
  drawResponse,
  germsAt,
  roomOf as responseRoom,
} from "../src/response-draw.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const buildIn = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/species/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { body: { build: Record<string, unknown> } }
  ).body.build;

const antibody = (props: Record<string, unknown> = {}) =>
  antibodyBuild({ ...buildIn("antibody"), ...props });
const response = (props: Record<string, unknown> = {}) =>
  responseBuild({ ...buildIn("immune_response"), ...props });

const through = (last: number, per: number): number[] =>
  Array.from({ length: Math.round(last * per) + 1 }, (_, i) => i / per);

function draw(use: string, props: Record<string, unknown>): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [{ id: "d", use, props, place: [{ center: [0, 0] }] }],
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

void suite("an antibody", () => {
  void test("has two places alike to bind, and an IgM ten", () => {
    assert.equal(sitesOf(antibody()).length, 2);
    const [right, left] = sitesOf(antibody());
    assert.ok(Math.abs(right!.at[0] + left!.at[0]) < 1e-9);
    assert.ok(Math.abs(right!.at[1] - left!.at[1]) < 1e-9);
    const m = antibody({ class: "IgM" });
    assert.equal(unitsOf(m).length, 5);
    assert.equal(sitesOf(m).length, 10);
    // Each faces out from the middle, and none is where another is.
    const at = sitesOf(m).map((s) => s.at);
    at.forEach((p, i) => {
      at.slice(i + 1).forEach((q) => {
        assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) > 2, `${i}`);
      });
    });
  });

  void test("an IgM is a hexagon with a place empty, and its J chain there holds the two units beside it", () => {
    const m = antibody({ class: "IgM" });
    const units = unitsOf(m);
    const round = units
      .map((u) => (Math.atan2(u.at[1], u.at[0]) * 180) / Math.PI)
      .map((a) => Math.round((a + 450) % 360))
      .toSorted((a, b) => a - b);
    // Counted from the foot, where the empty one is.
    assert.deepEqual(round, [60, 120, 180, 240, 300]);
    const ties = jTies(m);
    assert.deepEqual(
      ties.map((t) => t.units),
      [[0], [4]],
    );
    // Each arm ends in its unit's tail, and nearer it than any other's.
    const tail = (k: number): readonly [number, number] => {
      const u = units[k]!;
      const far = Math.hypot(...u.at);
      const r = (far - 5.8) / far;
      return [u.at[0] * r, u.at[1] * r];
    };
    for (const t of ties) {
      const off = units.map((_, k) =>
        Math.hypot(tail(k)[0] - t.to[0], tail(k)[1] - t.to[1]),
      );
      assert.ok(off[t.units[0]!]! < 1.9, `${off[t.units[0]!]}`);
      assert.equal(off.indexOf(Math.min(...off)), t.units[0]);
    }
    // The units are bonded each to the next, and never across the gap.
    assert.deepEqual(
      [...new Set(neighborTies(m).map((t) => t.units.join("-")))],
      ["0-1", "1-2", "2-3", "3-4"],
    );
    for (const t of neighborTies(m)) {
      const long = Math.hypot(t.from[0] - t.to[0], t.from[1] - t.to[1]);
      assert.ok(long < 3.5, `${t.units.join("-")}: ${long}`);
    }
    assert.equal(jTies(antibody()).length, 0);
    assert.equal(neighborTies(antibody()).length, 0);
  });

  void test("takes one antigen at each place, in turn, and lets none go", () => {
    for (const c of ["IgG", "IgM"] as const) {
      let before = heldAt(antibody({ class: c, bind: 0 }));
      assert.ok(before.every((x) => x === 1));
      for (const t of through(1, 60)) {
        const now = heldAt(antibody({ class: c, bind: t }));
        now.forEach((x, k) => {
          assert.ok(x <= before[k]! + 1e-9, `${c} ${t}`);
          // The first is held before the next.
          assert.ok(k === 0 || x >= now[k - 1]! - 1e-9, `${c} ${t}`);
        });
        before = now;
      }
      assert.ok(before.every((x) => x === 0));
    }
  });

  void test("keeps its frame, draws every moment, and refuses in words", () => {
    for (const c of ["IgG", "IgM", "IgE"] as const) {
      const room = roomOf(antibody({ class: c, bind: 0 }));
      for (const t of through(1, 8)) {
        assert.deepEqual(roomOf(antibody({ class: c, bind: t })), room);
        assert.equal(errors(draw("Antibody", { class: c, bind: t })), "");
      }
    }
    assert.match(
      errors(draw("Antibody", { bind: 2 })),
      /from 0 with none to 1 with one at every site, not 2/,
    );
    const absent = Antibody.absent!(Antibody.props.parse({}), {
      part: () => undefined,
    } as never) as Record<string, string>;
    assert.match(absent["antigen"]!, /"bind"/);
    assert.match(absent["jChain"]!, /"class": "IgM"/);
    assert.ok(drawnKeys(drawAntibody(antibody()).els).has("bindingSites"));
  });

  void test("an IgE is one unit, with no hinge, and may be drawn many times where it is put", () => {
    const e = antibody({ class: "IgE" });
    assert.equal(unitsOf(e).length, 1);
    assert.ok(!drawnKeys(drawAntibody(e).els).has("jChain"));
    const units = [
      { at: [0, 0] as const, turn: 0 },
      { at: [20, 0] as const, turn: 1 },
    ];
    const two = drawAntibody(e, { units, scale: 0.05 });
    assert.equal(sitesOf(e, units).length, 4);
    assert.ok(
      Math.abs(two.anchors["hinge"]![0] - 1) < 1e-9,
      "its second unit's hinge, at 20 nanometers",
    );
  });
});

void suite("an immune response", () => {
  const many = (t: number, kind: string): number =>
    cellsAt(t).filter((c) => c.kind === kind).length;

  void test("only the B cell that fits the germ divides, and all it becomes fit it too", () => {
    assert.equal(STEPS.length, LAST + 1);
    for (const t of through(LAST, 20)) {
      for (const c of cellsAt(t)) {
        assert.ok(c.kind === "naive" || c.shape === 0, `respond ${t}`);
      }
      // The others are there all along.
      assert.equal(
        cellsAt(t).filter((c) => c.shape !== 0).length,
        5,
        `respond ${t}`,
      );
    }
    assert.equal(cellsAt(0).filter((c) => c.shape === 0).length, 1);
  });

  void test("a first meeting leaves memory, and a second leaves more", () => {
    assert.equal(many(3, "plasma"), 5);
    assert.equal(many(3, "memory"), 3);
    // Once the germ is gone, the memory cells are what stays.
    assert.equal(many(4, "plasma"), 0);
    assert.equal(many(4, "memory"), 3);
    assert.ok(many(6, "plasma") > many(3, "plasma"));
    assert.equal(many(7, "plasma"), 0);
    assert.ok(many(7, "memory") > many(4, "memory"));
    for (const first of FIRSTS) {
      for (const t of [4, 7]) {
        assert.equal(germsAt(t, first).length, 0, `${first} ${t}`);
      }
      assert.ok(germsAt(5, first).length > 0);
    }
  });

  void test("the second time there is more antibody, and sooner", () => {
    const days = through(100, 4);
    const second = daysAt(5);
    const peak = (from: number, to: number) =>
      days
        .filter((d) => d >= from && d <= to)
        .reduce((a, d) => (antibodyOn(d) > antibodyOn(a) ? d : a), from);
    const first = peak(0, second - 1);
    const again = peak(second, 100);
    assert.ok(antibodyOn(again) > 4 * antibodyOn(first));
    assert.ok(again - second < first);
    // None is in the blood at the first, until some days have gone.
    assert.equal(antibodyOn(0), 0);
    assert.equal(antibodyOn(4), 0);
    assert.ok(antibodyOn(second) > 0);
    // Its day only goes on.
    let day = -1;
    for (const t of through(LAST, 40)) {
      assert.ok(daysAt(t) > day, `respond ${t}`);
      day = daysAt(t);
    }
  });

  void test("a vaccine is met as its antigens alone, and the second time the germ is whole", () => {
    const keys = (props: Record<string, unknown>) =>
      drawnKeys(drawResponse(response(props)).els);
    assert.ok(keys({ respond: 1 }).has("pathogen"));
    const vaccine = keys({ first: "vaccine", respond: 1 });
    assert.ok(!vaccine.has("pathogen") && vaccine.has("antigens"));
    assert.ok(keys({ first: "vaccine", respond: 5 }).has("pathogen"));
    // A vaccine does not multiply, and the germ does.
    assert.ok(
      germsAt(2.5, "infection").length > germsAt(2.5, "vaccine").length,
    );
  });

  void test("nothing jumps, and every moment draws in one frame", () => {
    for (const first of FIRSTS) {
      const room = responseRoom(response({ first }));
      for (const t of through(LAST, 8)) {
        assert.deepEqual(responseRoom(response({ first, respond: t })), room);
        const f = draw("ImmuneResponse", { first, respond: t });
        assert.equal(errors(f), "", `${first} ${t}`);
      }
    }
    const step = 1 / 200;
    for (const t of through(LAST - step, 200)) {
      const [a, b] = [cellsAt(t), cellsAt(t + step)];
      // Each cell there is close to where one was, unless it has faded.
      for (const c of b.filter((x) => x.opacity > 0.1)) {
        const near = Math.min(
          ...a.map((x) => Math.hypot(x.at[0] - c.at[0], x.at[1] - c.at[1])),
        );
        assert.ok(near < 0.06, `respond ${t}: ${near}`);
      }
      for (const g of germsAt(t + step, "infection").filter(
        (x) => x.size > 0.1,
      )) {
        const near = Math.min(
          ...germsAt(t, "infection").map((x) =>
            Math.hypot(x.at[0] - g.at[0], x.at[1] - g.at[1]),
          ),
        );
        assert.ok(near < 0.06, `respond ${t}: a germ ${near}`);
      }
    }
  });

  void test("refuses what it can't show, in words", () => {
    assert.match(
      errors(draw("ImmuneResponse", { respond: 9 })),
      /from 0 to 7, not 9/,
    );
    const absent = ImmuneResponse.absent!(ImmuneResponse.props.parse({}), {
      part: () => undefined,
    } as never) as Record<string, string>;
    assert.match(absent["plasmaCells"]!, /"respond" 3 or 6/);
  });
});
