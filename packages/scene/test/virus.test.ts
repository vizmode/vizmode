import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Element } from "../src/draw.ts";
import type { Vec } from "../src/geometry.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import {
  drawVirus,
  largerBy,
  virusAnchors,
  virusBounds,
  virusBuild,
} from "../src/virus.ts";
import { crossed, spilled } from "../src/virus-infect.ts";
import { inside, rodOutline } from "../src/cell-geom.ts";
import { INFECT_STEPS } from "../src/virus-types.ts";

const shaper = await testShaper();

const NAMES = [
  "adenovirus",
  "bacteriophage_t4",
  "hiv_1",
  "influenza_a_virus",
  "sars_cov_2",
] as const; // Lambda, which waits in its cell, is lysogeny.test.ts's.

const asset = (name: string) =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../rigs/species/${name}.json`, import.meta.url),
      "utf8",
    ),
  ) as { body: { build: Record<string, unknown> }; parts: { key: string }[] };

const buildOf = (name: string) => asset(name).body.build;
const LAST = INFECT_STEPS.length - 1;
/** Every step, and between them. */
const STEPS = Array.from({ length: LAST * 10 + 1 }, (_, i) => i / 10);

function draw(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "v", use: "Virus", props, place: [{ center: [0, 0] }] },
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

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

/** A part's extent, over every mark of it; nothing when none is drawn. */
function box(
  f: Frame,
  key: string,
): { x0: number; y0: number; x1: number; y1: number } | undefined {
  const all = f.marks
    .filter((m) => m.node === "v" && m.key.split("/").includes(key))
    .map(markBox);
  return all.length === 0
    ? undefined
    : {
        x0: Math.min(...all.map((b) => b.x0)),
        y0: Math.min(...all.map((b) => b.y0)),
        x1: Math.max(...all.map((b) => b.x1)),
        y1: Math.max(...all.map((b) => b.y1)),
      };
}

function keys(els: readonly Element[], out = new Set<string>()): Set<string> {
  for (const e of els) {
    if (e.key !== undefined) {
      out.add(e.key);
    }
    if (e.kind === "group") {
      keys(e.children, out);
    }
  }
  return out;
}

const drawn = (name: string, props: Record<string, unknown> = {}) =>
  keys(drawVirus(virusBuild({ ...buildOf(name), ...props })));

void suite("viruses", () => {
  void test("each has its genome in its shell, and only a phage a tail", () => {
    for (const name of NAMES) {
      const all = drawn(name);
      assert.ok(all.has("dna") !== all.has("rna"), name);
      assert.ok(all.has("capsid") || all.has("nucleocapsid"), name);
      assert.equal(all.has("tail"), name === "bacteriophage_t4", name);
      assert.equal(
        all.has("envelope"),
        ["hiv_1", "influenza_a_virus", "sars_cov_2"].includes(name),
        name,
      );
      // Whole, nothing of its inside shows.
      const whole = drawn(name, { whole: true });
      for (const k of ["dna", "rna", "nucleocapsid", "matrix"]) {
        assert.ok(!whole.has(k), `${name}: ${k}`);
      }
    }
  });

  void test("the cell holds its place, and the frame its size, from near it to leaving", () => {
    for (const name of NAMES) {
      const build = buildOf(name);
      const held =
        name === "bacteriophage_t4"
          ? ["hostCytoplasm", "hostWall"]
          : name === "adenovirus"
            ? // Its nucleus swells as it fills.
              ["hostDna"]
            : ["hostNucleus", "hostDna"];
      const frame = virusBounds(virusBuild({ ...build, infect: 0 }));
      const first = draw({ ...build, infect: 0 });
      assert.equal(errors(first), "");
      for (const infect of STEPS) {
        const b = virusBuild({ ...build, infect });
        assert.deepEqual(virusBounds(b), frame, `${name} ${infect}`);
        const f = draw({ ...build, infect });
        assert.equal(errors(f), "", `${name} ${infect}`);
        for (const key of held) {
          const [was, now] = [box(first, key), box(f, key)];
          assert.ok(was !== undefined && now !== undefined, `${name} ${key}`);
          // Once it bursts its wall is broken at the ends, and stands
          // above and below, and what was in it runs out.
          const burst = infect > 3 && name === "bacteriophage_t4";
          if (burst && key === "hostCytoplasm") {
            continue;
          }
          for (const side of burst
            ? (["y0", "y1"] as const)
            : (["x0", "y0", "x1", "y1"] as const)) {
            assert.ok(
              // A broken wall is drawn through points of its own.
              Math.abs(was[side] - now[side]) < (burst ? 1e-3 : 1e-6),
              `${name} ${infect}: ${key} ${side} ${was[side]} to ${now[side]}`,
            );
          }
        }
        // Nothing but a new virus on its way leaves the frame.
        const all = f.marks.filter((m) => m.node === "v").map(markBox);
        for (const m of all) {
          assert.ok(
            m.x0 > frame[0] - 0.25 &&
              m.x1 < frame[2] + 0.25 &&
              m.y0 > frame[1] - 0.25 &&
              m.y1 < frame[3] + 0.25,
            `${name} ${infect}: ${JSON.stringify(m)}`,
          );
        }
      }
    }
  });

  void test("a virus moves in on its cell without a jump", () => {
    for (const name of NAMES) {
      let was: Vec | undefined;
      for (let i = 0; i <= 200; i++) {
        const b = virusBuild({ ...buildOf(name), infect: i / 100 });
        const at = virusAnchors(b)["virus"]!;
        if (was !== undefined) {
          const step = Math.hypot(at[0] - was[0], at[1] - was[1]);
          assert.ok(step < 0.05, `${name} ${i / 100}: ${step}`);
        }
        was = at;
      }
    }
  });

  void test("each goes through its own life: what it enters by, where it is copied, how it leaves", () => {
    const at = (name: string, infect: number) => drawn(name, { infect });
    // A phage's DNA goes in, and its capsid stays outside, empty.
    assert.ok(at("bacteriophage_t4", 1).has("dna"));
    assert.ok(!at("bacteriophage_t4", 1).has("genomeCopies"));
    assert.ok(at("bacteriophage_t4", 2).has("genomeCopies"));
    assert.ok(!at("bacteriophage_t4", 2).has("dna"));
    assert.ok(at("bacteriophage_t4", 2).has("capsid"));
    // Its own cut up, the cell has none.
    assert.ok(at("bacteriophage_t4", 2).has("hostDna"));
    assert.ok(!at("bacteriophage_t4", 3).has("hostDna"));
    // Taken in by the membrane folding round it, or fused with it.
    for (const name of ["adenovirus", "influenza_a_virus"]) {
      assert.ok(at(name, 1.7).has("endosome"), name);
    }
    for (const name of ["hiv_1", "sars_cov_2"]) {
      for (const infect of STEPS) {
        assert.ok(!at(name, infect).has("endosome"), name);
      }
      assert.ok(at(name, 2).has("shed"), name);
    }
    // HIV's RNA made into DNA, and that set in the cell's.
    assert.ok(at("hiv_1", 2.4).has("viralDna"));
    assert.ok(at("hiv_1", 3).has("provirus"));
    assert.ok(!at("hiv_1", 3).has("viralDna"));
    // Only a coronavirus's are carried out in vesicles.
    for (const name of NAMES) {
      assert.equal(at(name, 3).has("vesicles"), name === "sars_cov_2", name);
      // Each is copied before any leaves, and from when it has entered to
      // the copying its genome is somewhere to be seen.
      assert.ok(!at(name, 2).has("copies"), name);
      assert.ok(at(name, 3).has("copies"), name);
      for (const infect of [2.1, 2.2, 2.3, 2.4, 2.5, 2.6]) {
        const all = at(name, infect);
        assert.ok(
          ["genomeCopies", "viralDna", "provirus", "dna", "rna"].some((k) =>
            all.has(k),
          ),
          `${name} ${infect}`,
        );
      }
    }
  });

  void test("the phage's sheath contracts and its head comes down, its tube through the wall", () => {
    const b = buildOf("bacteriophage_t4");
    const [up, down] = [1, 2].map((infect) => draw({ ...b, infect }));
    const tall = (f: Frame) => {
      const s = box(f, "sheath")!;
      return s.y1 - s.y0;
    };
    assert.ok(tall(down!) < 0.6 * tall(up!), `${tall(up!)} ${tall(down!)}`);
    assert.ok(box(down!, "capsid")!.y0 < box(up!, "capsid")!.y0);
    const { tailed } = virusBuild(b);
    assert.ok(
      tailed.contracted < tailed.tail && tailed.swollen > tailed.sheath,
    );
    // Below the inner side of the wall, so into the cell.
    const inner = box(down!, "hostMembrane")!.y1 - 0.06;
    assert.ok(box(down!, "tube")!.y0 < inner);
  });

  void test("a phage's cell is e_coli's, and an HIV's a lymphocyte's", () => {
    const { host } = virusBuild(buildOf("bacteriophage_t4"));
    const ecoli = buildOf("e_coli");
    assert.equal(host.size, ecoli["size"]);
    assert.equal(host.width, ecoli["width"]);
    const hiv = virusBuild(buildOf("hiv_1")).host;
    const lymphocyte = buildOf("lymphocyte");
    assert.equal(hiv.size, lymphocyte["size"]);
  });

  void test("the guide says how far out of scale each is beside its cell", () => {
    const by = Object.fromEntries(
      NAMES.map((n) => [n, Math.round(largerBy(virusBuild(buildOf(n))))]),
    );
    assert.deepEqual(by, {
      adenovirus: 21,
      bacteriophage_t4: 2,
      hiv_1: 9,
      influenza_a_virus: 17,
      sars_cov_2: 23,
    });
  });

  void test("every part it lists can be labeled where it is drawn, and refused in words where it is not", () => {
    for (const name of NAMES) {
      const build = buildOf(name);
      const alone = [...drawn(name)];
      const offered = asset(name).parts.map((p) => p.key);
      const here = offered.filter((k) => alone.includes(k));
      assert.equal(errors(draw(build, here)), "", name);
      const gone = offered.filter((k) => !alone.includes(k));
      for (const k of gone) {
        const said = errors(draw(build, [k]));
        assert.match(said, new RegExp(`"${k}" is `), `${name} ${k}`);
        assert.match(said, /"infect"/, `${name} ${k}`);
      }
    }
  });

  void test("a bud joins the loop it crosses, a pit is taken from it, and neither leaves it open", () => {
    const loop = Array.from({ length: 60 }, (_, i): Vec => [
      Math.cos((i / 60) * 2 * Math.PI),
      Math.sin((i / 60) * 2 * Math.PI),
    ]);
    const area = (l: readonly Vec[]) =>
      l.reduce((s, [x, y], i) => {
        const [u, v] = l[(i + 1) % l.length]!;
        return s + (x * v - u * y) / 2;
      }, 0);
    const disc = { at: [1, 0] as Vec, r: 0.2 };
    assert.ok(area(crossed(loop, disc, "bud")) > area(loop) + 0.03);
    assert.ok(area(crossed(loop, disc, "pit")) < area(loop) - 0.03);
    // One that does not cross it changes nothing.
    for (const x of [0, 2]) {
      assert.deepEqual(crossed(loop, { at: [x, 0], r: 0.2 }, "bud"), loop);
    }
  });

  void test("a burst cell empties: it draws in, runs out at each breach, and takes what was in it along", () => {
    const cell = rodOutline(1, 0.42, 0, 0, 0.066)[0]!;
    const breach = { at: [0.2, 0.42] as Vec, half: 0.25 };
    const area = (l: readonly Vec[]) =>
      l.reduce((s, [x, y], i) => {
        const [u, v] = l[(i + 1) % l.length]!;
        return s + (x * v - u * y) / 2;
      }, 0);
    const top = (l: readonly Vec[]) => Math.max(...l.map((p) => p[1]));
    const at = (s: number) => spilled(cell, [breach], s, [0, 0]);
    assert.deepEqual(at(0).pool, [cell]);
    for (const s of [0.25, 0.5, 0.75, 1]) {
      const [pool, ...beyond] = at(s).pool;
      assert.ok(area(pool!) < area(cell), `${s}`);
      assert.ok(beyond.length > 0 && top(beyond.flat()) > top(cell), `${s}`);
      // Whatever was inside is inside still.
      for (let x = -0.9; x <= 0.9; x += 0.1) {
        for (let y = -0.3; y <= 0.3; y += 0.1) {
          if (inside(cell, [x, y])) {
            assert.ok(inside(pool!, at(s).flow([x, y])), `${x} ${y} at ${s}`);
          }
        }
      }
    }
    assert.ok(area(at(1).pool[0]!) < 0.8 * area(cell));
  });

  void test("a burst cell is never thinned by fading it", () => {
    for (const name of ["adenovirus", "bacteriophage_t4"]) {
      for (const infect of [3.3, 3.6, 4]) {
        const marks = draw({ ...buildOf(name), infect }).marks.filter(
          (m) => m.node === "v" && m.key.includes("hostCytoplasm"),
        );
        assert.equal(marks.length, 1, `${name} ${infect}`);
        assert.equal(marks[0]!.opacity ?? 1, 1, `${name} ${infect}`);
      }
    }
  });

  void test("what it can't draw is refused in words naming the prop", () => {
    const refused: [Record<string, unknown>, RegExp][] = [
      [{ infect: 5 }, /"infect" runs from 0 to 4 \(0 near the cell, .*not 5/],
      [{ infect: 1, whole: true }, /give one or the other/],
      [{ form: "phage", spikes: [] }, /"spikes" is its envelope's/],
      [
        { form: "icosahedral", edge: 2.5 },
        /"edge" counts the steps .*not 2\.5/,
      ],
      [{ core: "segments" }, /"segments" lists the bases/],
      [{ form: "phage", host: { form: "round" } }, /a phage injects its DNA/],
      [{ life: { enter: "injected" } }, /only a phage injects/],
      [
        { form: "icosahedral", life: { leave: "budding" } },
        /takes an envelope/,
      ],
      [
        {
          spikes: [
            {
              part: "spikes",
              shape: "club",
              count: 0,
              length: 9,
              color: "red",
            },
          ],
        },
        /"spikes" gives each kind's "count"/,
      ],
    ];
    for (const [props, said] of refused) {
      assert.match(errors(draw(props)), said, JSON.stringify(props));
    }
  });
});
