import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat, Step } from "../src/beat.ts";
import type { RGBA } from "../src/color.ts";
import {
  BACKGROUND,
  LIGHT_BACKGROUND,
  contrast,
  parseColor,
  toOklab,
} from "../src/color.ts";
import { FAINT_CONTRAST, FAINT_DISTANCE } from "../src/contrast.ts";
import { DARK, LIGHT, paintFor } from "../src/effects.ts";
import { evaluateScene, partMarks } from "../src/evaluate.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import {
  Molecule,
  moleculeGeometry,
  placePairs,
  vsepr,
} from "../src/molecule.ts";
import { ELEMENTS } from "../src/periodic.ts";
import { transformBox } from "../src/geometry.ts";
import { pathBounds } from "../src/path.ts";
import { Player } from "../src/player.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import type { Vec3 } from "../src/three.ts";

const shaper = await testShaper();

const WATER = { center: "O", ligands: ["H", "H"], lonePairs: 2 };

function scene(nodes: SceneNode[], params: Scene["params"] = {}): Scene {
  return { name: "t", nodes, params, camera: {} };
}

function draw(
  props: Record<string, unknown>,
  params: Scene["params"] = {},
): Frame {
  return evaluateScene(
    scene([{ id: "m", use: "Molecule", props }], params),
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function keyed(f: Frame, path: string): Mark[] {
  return f.marks.filter(
    (m) => m.key === `m/${path}` || m.key.startsWith(`m/${path}/`),
  );
}

function geometry(props: unknown): ReturnType<typeof moleculeGeometry> {
  return moleculeGeometry(Molecule.props.parse(props));
}

function angle(a: Vec3, b: Vec3): number {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const l = Math.hypot(...a) * Math.hypot(...b);
  return (Math.acos(Math.max(-1, Math.min(1, d / l))) * 180) / Math.PI;
}

function near(a: number, b: number, eps = 0.05): void {
  assert.ok(Math.abs(a - b) <= eps, `${a} is not ${b}`);
}

/** The angles between each two of these directions, sorted. */
function angles(dirs: readonly Vec3[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < dirs.length; i++) {
    for (let j = 0; j < i; j++) {
      out.push(angle(dirs[i]!, dirs[j]!));
    }
  }
  return out.sort((x, y) => x - y);
}

const TETRA = (Math.acos(-1 / 3) * 180) / Math.PI;

/** The smallest angle between electron domains each geometry has. */
const NEAREST: Readonly<Record<number, number>> = {
  2: 180,
  3: 120,
  4: TETRA,
  5: 90,
  6: 90,
};

/** Each pair of ligands and lone pairs, and the shape VSEPR names. */
const SHAPES: readonly [number, number, string, string][] = [
  [2, 0, "linear", "linear"],
  [3, 0, "trigonal planar", "trigonal planar"],
  [2, 1, "trigonal planar", "bent"],
  [4, 0, "tetrahedral", "tetrahedral"],
  [3, 1, "tetrahedral", "trigonal pyramidal"],
  [2, 2, "tetrahedral", "bent"],
  [5, 0, "trigonal bipyramidal", "trigonal bipyramidal"],
  [4, 1, "trigonal bipyramidal", "see-saw"],
  [3, 2, "trigonal bipyramidal", "T-shaped"],
  [2, 3, "trigonal bipyramidal", "linear"],
  [6, 0, "octahedral", "octahedral"],
  [5, 1, "octahedral", "square pyramidal"],
  [4, 2, "octahedral", "square planar"],
  [3, 3, "octahedral", "T-shaped"],
  [2, 4, "octahedral", "linear"],
];

void suite("Molecule", () => {
  void test("VSEPR names every shape from 2 to 6 domains, its domains as far apart as the geometry allows", () => {
    for (const [nL, nE, electron, molecular] of SHAPES) {
      const s = vsepr(nL, nE);
      assert.equal(s.electron, electron, `${nL}+${nE}`);
      assert.equal(s.molecular, molecular, `${nL}+${nE}`);
      assert.equal(s.ligands.length, nL);
      assert.equal(s.pairs.length, nE);
      const all = [...s.ligands, ...s.pairs];
      for (const d of all) {
        near(Math.hypot(...d), 1, 1e-9);
      }
      near(angles(all)[0]!, NEAREST[nL + nE]!, 1e-6);
    }
    // One ligand: the rest are lone pairs, as far from it as they go.
    for (let nE = 0; nE <= 5; nE++) {
      const s = vsepr(1, nE);
      assert.equal(s.molecular, nE === 0 ? "diatomic" : "linear");
      if (nE > 0) {
        near(angles([...s.ligands, ...s.pairs])[0]!, NEAREST[1 + nE]!, 1e-6);
      }
    }
  });

  void test("bond angles: the ideal ones, and a real one where lone pairs bend the bonds", () => {
    const tetra = angles(vsepr(4, 0).ligands);
    assert.equal(tetra.length, 6);
    for (const a of tetra) {
      near(a, TETRA, 1e-6);
    }
    for (const a of angles(vsepr(3, 0).ligands)) {
      near(a, 120, 1e-6);
    }
    // Octahedral: twelve at 90°, three across at 180°.
    const oct = angles(vsepr(6, 0).ligands);
    assert.equal(oct.filter((a) => Math.abs(a - 90) < 1e-6).length, 12);
    assert.equal(oct.filter((a) => Math.abs(a - 180) < 1e-6).length, 3);
    // Bent and pyramidal, at the angle given.
    near(angles(vsepr(2, 2, 104.5).ligands)[0]!, 104.5, 1e-6);
    near(angles(vsepr(2, 1, 119).ligands)[0]!, 119, 1e-6);
    for (const a of angles(vsepr(3, 1, 107).ligands)) {
      near(a, 107, 1e-6);
    }
    // The pyramid's lone pair sits on its axis, as far from each bond.
    const nh3 = vsepr(3, 1, 107);
    const toPair = nh3.ligands.map((l) => angle(l, nh3.pairs[0]!));
    near(Math.min(...toPair), Math.max(...toPair), 1e-6);
    // See-saw: the equatorial pair at the angle, the axial pair straight.
    const sf4 = vsepr(4, 1, 101.6);
    const axial = sf4.axial!;
    const eq = sf4.ligands.filter((_, i) => !axial.includes(i));
    near(angle(eq[0]!, eq[1]!), 101.6, 1e-6);
    near(angle(sf4.ligands[axial[0]!]!, sf4.ligands[axial[1]!]!), 180, 1e-6);
    // T-shaped: each axial bond at the angle from the stem.
    const clf3 = vsepr(3, 2, 87.5);
    near(angle(clf3.ligands[0]!, clf3.ligands[1]!), 87.5, 1e-6);
    near(angle(clf3.ligands[2]!, clf3.ligands[1]!), 87.5, 1e-6);
    // Square pyramidal: each basal bond at the angle from the apex.
    const brf5 = vsepr(5, 1, 84.8);
    for (let i = 0; i < 4; i++) {
      near(angle(brf5.ligands[i]!, brf5.ligands[4]!), 84.8, 1e-6);
    }
    near(angle(brf5.ligands[4]!, brf5.pairs[0]!), 180, 1e-6);
    // Water: its lone pairs spread as its bonds squeeze, in the plane
    // square to theirs.
    const h2o = vsepr(2, 2, 104.5);
    assert.ok(angle(h2o.pairs[0]!, h2o.pairs[1]!) > TETRA);
    const n = [
      h2o.ligands[0]![1] * h2o.ligands[1]![2] -
        h2o.ligands[0]![2] * h2o.ligands[1]![1],
      h2o.ligands[0]![2] * h2o.ligands[1]![0] -
        h2o.ligands[0]![0] * h2o.ligands[1]![2],
      h2o.ligands[0]![0] * h2o.ligands[1]![1] -
        h2o.ligands[0]![1] * h2o.ligands[1]![0],
    ] as const;
    const pairPlane = [
      h2o.pairs[0]![0] - h2o.pairs[1]![0],
      h2o.pairs[0]![1] - h2o.pairs[1]![1],
      h2o.pairs[0]![2] - h2o.pairs[1]![2],
    ] as const;
    near(Math.abs(angle(n, pairPlane)), 0, 1e-6);
  });

  void test("atoms sit at their bond lengths, named by element and order, bonds and lone pairs keyed", () => {
    const g = geometry({
      center: "C",
      ligands: ["H", "H", "Cl", { element: "O", order: 2, name: "Ox" }],
    });
    assert.deepEqual(
      g.atoms.map((a) => a.name),
      ["C", "H1", "H2", "Cl1", "Ox"],
    );
    assert.deepEqual(
      g.bonds.map((b) => b.key),
      ["bond1", "bond2", "bond3", "bond4"],
    );
    // C–H about 1.07 Å, C–Cl 1.74, and a double bond shorter.
    near(Math.hypot(...g.atoms[1]!.at), 1.07, 0.02);
    near(Math.hypot(...g.atoms[3]!.at), 1.74, 0.02);
    assert.ok(Math.hypot(...g.atoms[4]!.at) < 1.38 * 0.9);
    const water = geometry({ ...WATER, angle: 104.5 });
    assert.deepEqual(
      water.pairs.map((p) => p.key),
      ["pair1", "pair2"],
    );
    near(angle(water.atoms[1]!.at, water.atoms[2]!.at), 104.5, 1e-6);
    // Bent's rule: in a trigonal bipyramid, the fluorines go axial.
    const pcl3f2 = geometry({
      center: "P",
      ligands: ["Cl", "Cl", "Cl", "F", "F"],
    });
    const [f1, f2] = pcl3f2.atoms.filter((a) => a.element.symbol === "F");
    near(angle(f1!.at, f2!.at), 180, 1e-6);
  });

  void test("atoms by position, centered, their lone pairs placed away from their bonds", () => {
    // Methanol, in ångströms.
    const g = geometry({
      atoms: [
        { name: "C", element: "C", at: [0, 0, 0] },
        { name: "O", element: "O", at: [1.43, 0, 0], lonePairs: 2 },
        { name: "Ho", element: "H", at: [1.75, 0.9, 0] },
        { name: "H1", element: "H", at: [-0.36, 1.03, 0] },
        { name: "H2", element: "H", at: [-0.36, -0.51, 0.89] },
        { name: "H3", element: "H", at: [-0.36, -0.51, -0.89] },
      ],
      bonds: [
        { a: "C", b: "O" },
        { a: "O", b: "Ho" },
        { a: "C", b: "H1" },
        { a: "C", b: "H2" },
        { a: "C", b: "H3" },
      ],
    });
    // Turned about the middle of the atoms.
    const lo = [0, 1, 2].map((k) => Math.min(...g.atoms.map((a) => a.at[k]!)));
    const hi = [0, 1, 2].map((k) => Math.max(...g.atoms.map((a) => a.at[k]!)));
    for (let k = 0; k < 3; k++) {
      near(lo[k]! + hi[k]!, 0, 1e-9);
    }
    assert.equal(g.pairs.length, 2);
    const O = g.atoms[1]!.at;
    const bonds = [g.atoms[0]!.at, g.atoms[2]!.at].map((a): Vec3 => [
      a[0] - O[0],
      a[1] - O[1],
      a[2] - O[2],
    ]);
    for (const p of g.pairs) {
      assert.equal(p.on, 1);
      for (const b of bonds) {
        assert.ok(angle(p.dir, b) > 100, `${angle(p.dir, b)}`);
      }
    }
    assert.ok(angle(g.pairs[0]!.dir, g.pairs[1]!.dir) > 100);
    // Lone pairs alone round an atom take the shape's own places.
    near(angles(placePairs([], 4))[0]!, TETRA, 1e-6);
    // Two bonds at 180°: two lone pairs go square to them, opposite.
    const two = placePairs(
      [
        [1, 0, 0],
        [-1, 0, 0],
      ],
      2,
    );
    for (const p of two) {
      near(angle(p, [1, 0, 0]), 90, 0.5);
    }
    near(angle(two[0]!, two[1]!), 180, 0.5);
  });

  void test("refusals name the prop and say what would work", () => {
    const refused = (props: Record<string, unknown>) =>
      errors(draw(props)).join("\n");
    assert.match(
      refused({ center: "Q", ligands: ["H"] }),
      /center.*"Q" is not an element this knows; give a symbol such as "H", "C"/,
    );
    assert.match(
      refused({ center: "O", ligands: ["cl"] }),
      /ligands\[0\].*\(did you mean "Cl"\?\)/,
    );
    assert.match(
      refused({ center: "Oxygen", ligands: ["H"] }),
      /"Oxygen" is an element's name; give its symbol, "O"/,
    );
    assert.match(
      refused({
        center: "I",
        ligands: ["F", "F", "F", "F", "F"],
        lonePairs: 2,
      }),
      /lonePairs.*5 ligands and 2 lone pairs make a steric number of 7; VSEPR's shapes run from 2 \(linear\) to 6 \(octahedral\)\. For more, give "atoms"/,
    );
    assert.match(
      refused({ center: "O", ligands: [] }),
      /ligands.*at least one ligand/,
    );
    assert.match(
      refused({ center: "C", ligands: ["H", "H", "H", "H"], angle: 105 }),
      /angle.*a tetrahedral molecule's angles are fixed at 109\.5°; "angle" bends the bonds only where lone pairs push them: bent, trigonal pyramidal, see-saw, T-shaped, square pyramidal/,
    );
    assert.match(
      refused({
        center: "N",
        ligands: ["H", "H", "H"],
        lonePairs: 1,
        angle: 130,
      }),
      /angle.*"angle" 130° cannot be met: .*three bonds around a pyramid meet at most 120° apart, where they lie flat\. Give 30 to 120; VSEPR's ideal here is 109\.5°/,
    );
    assert.match(
      refused({ center: "O", ligands: ["H", "H"], lonePairs: 2, angle: 10 }),
      /below 30° its ligands would run into each other/,
    );
    assert.match(
      refused({ ligands: ["H"] }),
      /give a "center" and its "ligands"/,
    );
    assert.match(
      refused({
        center: "O",
        atoms: [{ name: "O", element: "O", at: [0, 0, 0] }],
      }),
      /center.*give "center" with "ligands", or "atoms" with "bonds", not both/,
    );
    const atoms = [
      { name: "O", element: "O", at: [0, 0, 0] },
      { name: "H1", element: "H", at: [0.96, 0, 0] },
    ];
    assert.match(
      refused({ atoms, bonds: [{ a: "O", b: "H2" }] }),
      /bonds\[0\]\.b.*"H2" names no atom; the atoms are O, H1/,
    );
    assert.match(
      refused({ atoms, bonds: [{ a: "O", b: "O" }] }),
      /joins O to itself/,
    );
    assert.match(
      refused({
        atoms: [...atoms, { name: "H1", element: "H", at: [0, 1, 0] }],
      }),
      /atoms\[2\]\.name.*two atoms are named "H1"/,
    );
    assert.match(
      refused({ atoms: [{ name: "bond1", element: "H", at: [0, 0, 0] }] }),
      /"bond1" names a part the molecule draws/,
    );
    assert.match(
      refused({
        atoms: [...atoms, { name: "H2", element: "H", at: [0.1, 0, 0] }],
      }),
      /H2 sits on O, less than 0\.3 Å away; "at" is in ångströms/,
    );
    assert.match(
      refused({
        atoms: [{ ...atoms[0]!, lonePairs: 6 }, atoms[1]],
        bonds: [{ a: "O", b: "H1" }],
      }),
      /atoms\[0\]\.lonePairs.*O has 1 bonds and 6 lone pairs, a steric number of 7/,
    );
    assert.match(
      refused({ atoms, angle: 104.5 }),
      /"angle" bends a molecule built from a "center"/,
    );
    assert.match(
      refused({ ...WATER, angles: [{ between: ["H1", "O", "H3"] }] }),
      /angles\[0\]\.between\[2\].*"H3" names no atom/,
    );
    assert.match(
      refused({ ...WATER, charges: { Ox: "δ−" } }),
      /charges\.Ox.*"Ox" names no atom/,
    );
    assert.match(
      refused({ ...WATER, ligands: ["H", { element: "H", name: "O" }] }),
      /two atoms are named "O"/,
    );
    // Strict items: a key a ligand does not take is refused, not dropped.
    assert.ok(
      refused({ center: "O", ligands: [{ element: "H", charge: 1 }] }).length >
        0,
    );
  });

  void test("draws keyed parts for focus, pulse and Callouts, its atoms' centers anchors", () => {
    const f = draw({
      ...WATER,
      angle: 104.5,
      angles: [{ between: ["H1", "O", "H2"] }],
      charges: true,
      dipoles: true,
      dipole: true,
      polyhedron: 1,
    });
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const node = f.nodes.get("m")!;
    for (const part of [
      "O",
      "H1",
      "H2",
      "bond1",
      "bond2",
      "pair1",
      "pair2",
      "angle1",
      "polyhedron",
      "dipole",
      "dipoles",
      "charges",
    ]) {
      const lit = partMarks("m", part, node, f.marks);
      assert.ok(
        typeof lit !== "string" && lit.length > 0,
        `${part}: ${typeof lit === "string" ? lit : "nothing"}`,
      );
    }
    for (const a of ["O", "H1", "H2", "pair1", "pair2"]) {
      assert.ok(node.anchors[a] !== undefined, a);
    }
    // The O's anchor is the middle of its ball.
    const ball = transformBox(
      keyed(f, "O/ball")[0]!.matrix,
      pathBounds(keyed(f, "O/ball")[0]!.path),
    );
    const at = node.anchors.O!;
    near((ball.x0 + ball.x1) / 2, at[0], 0.01);
    near((ball.y0 + ball.y1) / 2, at[1], 0.01);
    // The readout says the angle.
    const value = f.marks.filter((mk) => mk.key.startsWith("m/angle1/value"));
    assert.ok(value.length > 0);
    // A Callout reaches an atom by name.
    const withCallout = evaluateScene(
      scene([
        { id: "m", use: "Molecule", props: WATER },
        {
          id: "c",
          use: "Callouts",
          props: {
            around: "m",
            labels: [
              { to: "m.pair1", text: "lone pair" },
              { to: "m.H1", text: "hydrogen" },
            ],
          },
        },
      ]),
      STANDARD_COMPONENTS,
      shaper,
    );
    assert.deepEqual(errors(withCallout), []);
  });

  void test("focus and pulse reach an atom and a lone pair alone", () => {
    const start: Beat["script"] = [
      { add: { id: "m", use: "Molecule", props: WATER } },
    ];
    const play = (steps: Step[]) => {
      const p = new Player(shaper);
      p.push({
        id: "b1",
        library: STANDARD_COMPONENTS,
        beat: { script: start },
      });
      p.push({
        id: "b2",
        library: STANDARD_COMPONENTS,
        beat: { script: steps },
      });
      return p;
    };
    const pulsed = play([
      { say: "This lone pair pushes." },
      { pulse: "m.pair1", at: "pair" },
    ]);
    const change = pulsed.schedule(1).changes.at(-1)!;
    const rest = pulsed.frame(1, 0.01, "alone");
    const mid = pulsed.frame(1, (change.start + change.end) / 2, "alone");
    const size = (f: Frame, k: string) => {
      const ms = f.marks.filter((m) => m.key.startsWith(`m/${k}/`));
      let w = 0;
      for (const m of ms) {
        for (const s of m.path) {
          for (let i = 0; i < s.pts.length; i += 2) {
            const x =
              m.matrix[0] * s.pts[i]! +
              m.matrix[2] * s.pts[i + 1]! +
              m.matrix[4];
            w = Math.max(w, x);
          }
        }
      }
      return w;
    };
    assert.ok(size(mid, "pair1") !== size(rest, "pair1"));
    near(size(mid, "H2"), size(rest, "H2"), 1e-6);
    const focused = play([{ say: "This one." }, { focus: "m.H1", at: "one" }]);
    const ch = focused.schedule(1).changes.at(-1)!;
    const after = focused.frame(1, ch.end + 0.01, "alone");
    const o = after.marks.find((m) => m.key === "m/O/ball")!;
    const h = after.marks.find((m) => m.key === "m/H1/ball")!;
    assert.ok(o.opacity < h.opacity, `${o.opacity} < ${h.opacity}`);
  });

  void test("charges and dipoles: δ− on the more electronegative atom, a net dipole only where the bond dipoles add", () => {
    const water = draw({
      ...WATER,
      charges: true,
      dipole: true,
      dipoles: true,
    });
    assert.deepEqual(errors(water), []);
    assert.ok(keyed(water, "charges/O").length > 0);
    assert.ok(keyed(water, "charges/H1").length > 0);
    assert.ok(keyed(water, "dipole").length > 0);
    assert.equal(keyed(water, "dipoles").length > 0, true);
    // Water's net dipole points up, toward the oxygen: its head above its tail.
    const head = keyed(water, "dipole/head")[0]!;
    const shaft = keyed(water, "dipole/shaft")[0]!;
    const ys = (m: Mark) =>
      m.path.flatMap((s) => {
        const out: number[] = [];
        for (let i = 0; i < s.pts.length; i += 2) {
          out.push(
            m.matrix[1] * s.pts[i]! + m.matrix[3] * s.pts[i + 1]! + m.matrix[5],
          );
        }
        return out;
      });
    assert.ok(Math.min(...ys(head)) > Math.min(...ys(shaft)));
    // Carbon dioxide's two bond dipoles cancel: none drawn for the whole.
    const co2 = draw({
      center: "C",
      ligands: [
        { element: "O", order: 2 },
        { element: "O", order: 2 },
      ],
      charges: true,
      dipole: true,
      dipoles: true,
    });
    assert.deepEqual(errors(co2), []);
    assert.equal(keyed(co2, "dipole/").length, 0);
    assert.ok(keyed(co2, "dipoles/bond1").length > 0);
    assert.ok(keyed(co2, "dipoles/bond2").length > 0);
    // Methane's C–H bonds are not polar: no charges at all.
    const ch4 = draw({
      center: "C",
      ligands: ["H", "H", "H", "H"],
      charges: true,
    });
    assert.equal(keyed(ch4, "charges").length, 0);
    // Charges given by name.
    const given = draw({ ...WATER, charges: { O: "2δ−" } });
    assert.ok(keyed(given, "charges/O").length > 0);
    assert.equal(keyed(given, "charges/H1").length, 0);
  });

  void test("yaw and pitch turn it, from params, in a box that holds at every yaw", () => {
    const at = (yaw: number, pitch = 15) => {
      const f = draw(
        { ...WATER, yaw: { $: "yaw" }, pitch: { $: "pitch" } },
        { yaw: { value: yaw }, pitch: { value: pitch } },
      );
      assert.deepEqual(errors(f), []);
      return f.nodes.get("m")!;
    };
    const a = at(0);
    const b = at(90);
    assert.ok(
      Math.abs(a.anchors.H1![0] - b.anchors.H1![0]) > 0.3,
      "the hydrogens swing round",
    );
    // The oxygen, at the middle, stays put.
    near(a.anchors.O![0], b.anchors.O![0], 1e-6);
    // The box holds the drawing whatever the yaw, and so does not move.
    for (const yaw of [0, 45, 90, 180, 270]) {
      const n = at(yaw);
      near(n.box.x0, a.box.x0, 1e-6);
      near(n.box.x1, a.box.x1, 1e-6);
      near(n.box.y0, a.box.y0, 1e-6);
      near(n.box.y1, a.box.y1, 1e-6);
    }
    // Pitch tips it: from above, the lone pairs, which lean back and
    // forth, part further on screen than seen from level.
    const level = at(0, 0);
    const above = at(0, 60);
    const gap = (n: typeof level) =>
      Math.hypot(
        n.anchors.pair1![0] - n.anchors.pair2![0],
        n.anchors.pair1![1] - n.anchors.pair2![1],
      );
    assert.ok(gap(above) > gap(level));
    // An angle seen edge on fades out.
    const edge = draw(
      { ...WATER, yaw: { $: "yaw" }, angles: [{ between: ["H1", "O", "H2"] }] },
      { yaw: { value: 65 } },
    );
    const faced = draw(
      { ...WATER, yaw: { $: "yaw" }, angles: [{ between: ["H1", "O", "H2"] }] },
      { yaw: { value: 0 } },
    );
    const op = (f: Frame) =>
      Math.max(...keyed(f, "angle1").map((m) => m.opacity));
    assert.ok(op(faced) > 0.99);
    assert.ok(op(edge) < 0.05, `${op(edge)}`);
  });

  void test("reads in both themes: every element's ball against either page, an ink rim that turns with the page", () => {
    const page = {
      dark: parseColor(BACKGROUND),
      light: parseColor(LIGHT_BACKGROUND),
    };
    const lost = (c: RGBA, bg: RGBA) => {
      const a = toOklab(c);
      const b = toOklab(bg);
      return (
        contrast(c, bg) < FAINT_CONTRAST &&
        Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < FAINT_DISTANCE
      );
    };
    // Each element's own color, kept in both themes, shows on both pages.
    for (const e of ELEMENTS.values()) {
      for (const bg of [page.dark, page.light]) {
        assert.ok(
          !lost(parseColor(e.color), bg),
          `${e.symbol} (${e.color}) on ${bg === page.dark ? "dark" : "light"}`,
        );
      }
    }
    // Carbon is no black on the dark page, nor hydrogen white on the light.
    assert.ok(contrast(parseColor(ELEMENTS.get("C")!.color), page.dark) > 3);
    assert.ok(contrast(parseColor(ELEMENTS.get("H")!.color), page.light) > 1.5);
    const f = draw({ center: "C", ligands: ["H", "H", "H", "H"] });
    for (const name of ["C", "H1"]) {
      const ball = keyed(f, `${name}/ball`)[0]!;
      const rim = keyed(f, `${name}/rim`)[0]!;
      assert.equal(ball.trueColor, true, `${name}'s colors are its own`);
      for (const [look, bg] of [
        [DARK, page.dark],
        [LIGHT, page.light],
      ] as const) {
        const ink = paintFor(rim, look)(rim.stroke!);
        assert.ok(
          contrast(ink, bg) > 7,
          `${name}'s rim on ${look.light ? "light" : "dark"}`,
        );
        const fill = paintFor(ball, look)(ball.fill!);
        assert.ok(
          !lost(fill, bg),
          `${name}'s ball on ${look.light ? "light" : "dark"}`,
        );
      }
    }
    // A label on a ball reads against it: dark on hydrogen, light on carbon.
    const label = (k: string) => keyed(f, `${k}/label`)[0]!;
    for (const k of ["C", "H1"]) {
      const ball = keyed(f, `${k}/ball`)[0]!;
      assert.ok(
        contrast(label(k).fill!, ball.fill!) > 3,
        `${k}'s letter on its ball`,
      );
    }
  });

  void test("atoms by position face the viewer as written, x right, y up, z toward the viewer; a letter behind a nearer ball is not drawn", () => {
    const f = draw({
      atoms: [
        { name: "A", element: "C", at: [0, 0, 0] },
        { name: "B", element: "O", at: [1.4, 0, 0] },
        { name: "B2", element: "O", at: [-1.4, 0, 0] },
        { name: "Up", element: "H", at: [0, 1.1, 0] },
        { name: "Down", element: "H", at: [0, -1.1, 0] },
        { name: "Back", element: "N", at: [0, 0, -1.5] },
      ],
      bonds: [
        { a: "A", b: "B" },
        { a: "A", b: "B2" },
        { a: "A", b: "Up" },
        { a: "A", b: "Down" },
        { a: "A", b: "Back" },
      ],
      pitch: 0,
    });
    assert.deepEqual(errors(f), []);
    const at = f.nodes.get("m")!.anchors;
    assert.ok(at.B![0] > at.A![0] + 0.5, "x is to the right");
    assert.ok(at.Up![1] > at.A![1] + 0.5, "y is up");
    // Straight behind A: hidden by it, its letter left out.
    near(at.Back![0], at.A![0], 1e-6);
    assert.equal(keyed(f, "Back/label").length, 0);
    assert.ok(keyed(f, "A/label").length > 0);
  });
});
