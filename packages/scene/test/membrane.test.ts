import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  formatColor,
  parseColor,
} from "../src/color.ts";
import type { RGBA } from "../src/color.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import {
  drawMembrane,
  membraneBounds,
  membraneBuild,
} from "../src/membrane.ts";
import { counts, openness, particles, shiftOf } from "../src/membrane-cross.ts";
import {
  HALF,
  NM,
  PARTICLES,
  PROCESSES,
  PROCESS_NAMES,
  SHOWN,
  TALL,
  THICK,
  places,
  spanOf,
} from "../src/membrane-types.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const NAMES = [
  "cell_membrane",
  "sodium_potassium_pump",
  "sodium_glucose_symporter",
] as const;

const buildOf = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/species/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { body: { build: Record<string, unknown> } }
  ).body.build;

const built = (props: Record<string, unknown> = {}, name = "cell_membrane") =>
  membraneBuild({ ...buildOf(name), ...props });

/** A count's every moment, from 0 to its end. */
const through = (last: number, per = 40): number[] =>
  Array.from({ length: last * per + 1 }, (_, i) => i / per);

function draw(
  props: Record<string, unknown>,
  labels: readonly string[] = [],
): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "m", use: "Membrane", props, place: [{ center: [0, 0] }] },
        ...(labels.length === 0
          ? []
          : [
              {
                id: "c",
                use: "Callouts",
                props: {
                  labels: labels.map((k) => ({ to: `m.${k}`, text: k })),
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

void suite("a membrane", () => {
  void test("what diffuses goes to where there is less of it, until both sides have as much", () => {
    const at = (diffuse: number) => counts(built({ diffuse }), "oxygen");
    const start = at(0);
    assert.ok(start.out > 3 * start.in, JSON.stringify(start));
    const even = at(1);
    assert.equal(even.out, even.in);
    assert.equal(even.crossing, 0);
    assert.equal(even.out + even.in, start.out + start.in);
    // Then as many go each way.
    assert.deepEqual(at(2), even);
    const moving = through(1).map((t) => at(1 + t));
    assert.ok(moving.some((c) => c.crossing > 0));
    // It goes through the lipids, and through no protein.
    const middles = places(built().proteins);
    for (const t of through(2)) {
      const b = built({ diffuse: t });
      for (const p of particles(b)) {
        if (p.kind === "oxygen" && p.side === "crossing") {
          b.proteins.forEach((k, i) => {
            assert.ok(Math.abs(p.at[0] - middles[i]!) > HALF[k], `${t}: ${k}`);
          });
        }
      }
    }
  });

  void test("water goes to where there is more that can't cross, until that is as dilute on both sides", () => {
    for (const tonicity of ["hypotonic", "hypertonic"]) {
      const at = (osmosis: number) => built({ osmosis, tonicity });
      const full = tonicity === "hypotonic" ? "in" : "out";
      const thin = full === "in" ? "out" : "in";
      const solute = counts(at(0), "solute");
      assert.equal(solute[full], 2 * solute[thin]);
      const before = counts(at(0), "water");
      assert.equal(before.in, before.out);
      const after = counts(at(1), "water");
      assert.ok(after[full] > before[full], tonicity);
      assert.equal(after.in + after.out, before.in + before.out);
      // The room on each side, water for water, and the solute in it.
      const shift = shiftOf(at(1));
      const room = {
        out: TALL - THICK - shift,
        in: TALL - THICK + shift,
      };
      assert.ok(Math.abs(room[full] / room[thin] - 2) < 1e-9);
      assert.equal(after[full], 2 * after[thin]);
      for (const t of through(1)) {
        // What can't cross doesn't.
        assert.deepEqual(counts(at(t), "solute"), solute, `${tonicity} ${t}`);
      }
    }
  });

  void test("each turn of the pump sends three sodium out and brings two potassium in, against what there is", () => {
    for (const name of ["cell_membrane", "sodium_potassium_pump"]) {
      const at = (pump: number) => built({ pump }, name);
      for (let n = 0; n < PROCESSES.pump; n++) {
        const [na, k] = (["sodium", "potassium"] as const).map((kind) => [
          counts(at(n), kind),
          counts(at(n + 1), kind),
        ]) as [ReturnType<typeof counts>[], ReturnType<typeof counts>[]];
        assert.equal(na[1]!.out - na[0]!.out, 3, name);
        assert.equal(na[0]!.in - na[1]!.in, 3, name);
        assert.equal(k[1]!.in - k[0]!.in, 2, name);
        assert.equal(k[0]!.out - k[1]!.out, 2, name);
        // From where there is less of it to where there is more.
        assert.ok(na[0]!.out > na[0]!.in, name);
        assert.ok(k[0]!.in > k[0]!.out, name);
      }
    }
  });

  void test("the channel and the carrier pass what goes down its gradient, and the symporter takes glucose up it", () => {
    const flow = (t: number) => counts(built({ flow: t }), "sodium");
    for (let n = 0; n < PROCESSES.flow; n++) {
      assert.ok(flow(n).out > flow(n).in);
      assert.ok(flow(n + 1).in > flow(n).in);
    }
    assert.ok(flow(PROCESSES.flow).out >= flow(PROCESSES.flow).in);
    const carry = (t: number) => counts(built({ carry: t }), "glucose");
    for (let n = 0; n < PROCESSES.carry; n++) {
      assert.ok(carry(n).out > carry(n).in);
      assert.equal(carry(n + 1).in, carry(n).in + 1);
    }
    const with_ = (t: number, kind: "sodium" | "glucose") =>
      counts(built({ cotransport: t }, "sodium_glucose_symporter"), kind);
    for (let n = 0; n < PROCESSES.cotransport; n++) {
      assert.equal(with_(n + 1, "sodium").in, with_(n, "sodium").in + 2);
      assert.equal(with_(n + 1, "glucose").in, with_(n, "glucose").in + 1);
      assert.ok(with_(n, "sodium").out > with_(n, "sodium").in);
      assert.ok(with_(n, "glucose").in > with_(n, "glucose").out);
    }
  });

  void test("nothing in a carrier or a pump is let go on a side it is shut to", () => {
    for (const [by, name, kinds] of [
      ["carry", "cell_membrane", ["glucose"]],
      ["pump", "sodium_potassium_pump", ["sodium", "potassium"]],
      ["cotransport", "sodium_glucose_symporter", ["sodium", "glucose"]],
    ] as const) {
      let before = particles(built({ [by]: 0 }, name));
      for (const t of through(PROCESSES[by], 200)) {
        const b = built({ [by]: t }, name);
        const now = particles(b);
        const open = openness(b, by);
        now.forEach((p, i) => {
          const was = before[i]!;
          if (!(kinds as readonly string[]).includes(p.kind)) {
            return;
          }
          if (was.side !== p.side) {
            const face = was.side === "crossing" ? p.side : was.side;
            assert.ok(
              face === "out" ? open > 0.9 : open < -0.9,
              `${by} ${t}: ${p.kind} at the ${face}side, open ${open}`,
            );
          }
        });
        before = now;
      }
    }
  });

  void test("nothing jumps, and nothing leaves the water", () => {
    for (const name of NAMES) {
      for (const k of PROCESS_NAMES) {
        if (
          (k === "carry" || k === "flow" || k === "osmosis") &&
          name !== "cell_membrane"
        ) {
          continue;
        }
        if (k === "cotransport" && name !== "sodium_glucose_symporter") {
          continue;
        }
        let before = particles(built({ [k]: 0 }, name));
        for (const t of through(PROCESSES[k], 200)) {
          const b = built({ [k]: t }, name);
          const now = particles(b);
          const half = spanOf(b.proteins) / 2;
          now.forEach((p, i) => {
            const [x, y] = p.at;
            assert.ok(
              Math.abs(x) < half && Math.abs(y) < TALL,
              `${name} ${k} ${t}: ${p.kind} at ${x}, ${y}`,
            );
            const was = before[i]!.at;
            assert.ok(
              Math.hypot(x - was[0], y - was[1]) < 3.2,
              `${name} ${k} ${t}: ${p.kind} jumps`,
            );
          });
          before = now;
        }
      }
    }
  });

  void test("its frame is the same whatever crosses, and its layers are 5 nanometers thick", () => {
    for (const name of NAMES) {
      const rest = membraneBounds(built({}, name));
      assert.deepEqual(
        membraneBounds(built({ diffuse: 1.5, drift: 8, pump: 0.6 }, name)),
        rest,
      );
    }
    assert.equal(2 * THICK, 5);
    assert.ok(membraneBounds(built())[3] >= TALL * NM);
  });

  void test("only what is being shown is in the water, and a part not drawn says what draws it", () => {
    const rest = drawnKeys(drawMembrane(built()));
    for (const k of PROCESS_NAMES) {
      for (const what of SHOWN[k]) {
        assert.ok(!rest.has(what), what);
      }
    }
    const comp = STANDARD_COMPONENTS.get("Membrane")!;
    const absent = comp.absent!(comp.props.parse(buildOf("cell_membrane")), {
      part: () => undefined,
    } as never);
    assert.match(absent.oxygen!, /"diffuse"/);
    assert.match(absent.symporter!, /"symporter"/);
    assert.match(absent.atp!, /"pump"/);
    assert.equal(
      errors(draw(buildOf("cell_membrane"), ["heads", "tails", "pump"])),
      "",
    );
  });

  void test("the lipids keep to their own layer as they drift, each as it was", () => {
    const heads = (drift: number) =>
      draw({ drift }).marks.filter((m) => m.key.includes("heads")).length;
    assert.equal(heads(0), heads(7.5));
    for (const t of through(3, 10)) {
      assert.equal(errors(draw({ drift: t })), "");
    }
  });

  void test("what is in the water reads on either page and on the cytoplasm", () => {
    const marks = [
      { osmosis: 0, diffuse: 0 },
      { flow: 0, pump: 0, carry: 0 },
    ]
      .map((props) => draw(props).marks)
      .flat();
    const fillOf = (part: string): RGBA => {
      const m = marks.find(
        (x) => x.key.includes(`/${part}`) && x.fill !== null,
      );
      assert.ok(m, part);
      const [r, g, b, a] = m.fill!;
      return [r, g, b, a * m.opacity];
    };
    // The water outside is a tint: what is behind it is the page.
    const tint = fillOf("outside");
    assert.ok(tint[3] < 0.5, `${tint[3]}`);
    const over = (page: string): RGBA => {
      const p = parseColor(page);
      const at = (i: 0 | 1 | 2) => tint[i] * tint[3] + p[i] * (1 - tint[3]);
      return [at(0), at(1), at(2), 1];
    };
    const waters = [over(BACKGROUND), over(LIGHT_BACKGROUND)];
    for (const part of [...PARTICLES, "sugars", "glycolipids", "betaSubunit"]) {
      const inside = PARTICLES.some((p) => p === part);
      for (const g of [...waters, ...(inside ? [fillOf("cytoplasm")] : [])]) {
        const c = contrast(fillOf(part), g);
        assert.ok(c >= 2.3, `${part}: ${c} on ${formatColor(g)}`);
      }
    }
  });

  void test("what can't be drawn is refused in words that say what to do", () => {
    for (const [props, said] of [
      [{ proteins: ["pump", "pump"] }, /"pump" is there twice/],
      [{ proteins: ["carrier", "symporter"] }, /one membrane, not both/],
      [{ proteins: ["channel"], pump: 1 }, /add "pump" to "proteins"/],
      [{ proteins: ["pump"], osmosis: 1 }, /add "aquaporin" to "proteins"/],
      [{ pump: 3 }, /from 0 to 2, not 3/],
      [{ drift: -1 }, /from 0 to 400, not -1/],
    ] as const) {
      assert.match(errors(draw(props)), said);
    }
  });
});
