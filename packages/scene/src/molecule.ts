/**
 * Molecule: atoms as balls and bonds as sticks, drawn in 3D.
 *
 * The author states what they know and the component derives the
 * geometry. The first form is a central atom, its ligands and its lone
 * pairs, {"center": "O", "ligands": ["H", "H"], "lonePairs": 2}, from
 * which VSEPR gives the electron geometry (here tetrahedral) and the
 * molecule's shape (bent). An "angle" sets a real bond angle over
 * VSEPR's ideal, where lone pairs bend the bonds. The second form, for
 * anything VSEPR does not cover, is atoms at 3D positions in ångströms
 * with bonds between them, and lone pairs on any atom set where VSEPR
 * would put them, as far from its bonds and each other as they can be.
 *
 * Lone pairs are lobes, drawn where they point; partial charges,
 * bond dipoles, the net dipole and angle arcs with their readouts are
 * there to ask for. Every atom is a part by name, every bond (bond1, …)
 * and lone pair (pair1, …) too, and an atom's center is an anchor.
 *
 * It is drawn through the camera the other 3D components share: world
 * x right, y away, z up, turned by yaw and pitch, about the central atom
 * or the middle of the atoms given. Atoms given by position are read as
 * a molecule's coordinates are written, x right, y up, z toward the
 * viewer, and turned into that world.
 */

import { formatColor, lerpColor, luminance, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { linear, radial } from "./gradient.ts";
import * as P from "./path.ts";
import type { ElementData } from "./periodic.ts";
import { ELEMENTS, symbolFor } from "./periodic.ts";
import { suggest } from "./suggest.ts";
import type { Vec3 } from "./three.ts";
import { camera3d, yawBox } from "./three.ts";
import * as libm from "./libm.ts";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const name = z
  .string()
  .regex(
    NAME,
    'an atom\'s name is letters, digits and "_", starting with a letter, such as "H1"',
  );

const order = z.union([
  z.literal(1),
  z.literal(1.5),
  z.literal(2),
  z.literal(3),
]);

const ligandSchema = z.union([
  z.string(),
  z
    .object({
      element: z.string(),
      name: name.optional(),
      order: order.default(1),
    })
    .strict(),
]);

const atomSchema = z
  .object({
    name,
    element: z.string(),
    at: z.tuple([z.number(), z.number(), z.number()]),
    lonePairs: z.number().int().min(0).default(0),
  })
  .strict();

const bondSchema = z
  .object({
    a: z.string(),
    b: z.string(),
    order: order.default(1),
  })
  .strict();

const angleSchema = z
  .object({
    between: z.tuple([z.string(), z.string(), z.string()]),
    label: z.string().optional(),
  })
  .strict();

const moleculeProps = z.object({
  center: z.string().optional(),
  ligands: z.array(ligandSchema).optional(),
  lonePairs: z.number().int().min(0).optional(),
  angle: z.number().optional(),
  atoms: z.array(atomSchema).optional(),
  bonds: z.array(bondSchema).default([]),
  labels: z.enum(["element", "name", "none"]).default("element"),
  charges: z.union([z.boolean(), z.record(z.string(), z.string())]).optional(),
  dipoles: z.boolean().default(false),
  dipole: z.boolean().default(false),
  angles: z.array(angleSchema).default([]),
  polyhedron: z.number().min(0).max(1).default(0),
  balls: z.number().positive().default(1),
  pairColor: z.string().default("purple"),
  size: z.number().positive().default(0.28),
  yaw: z.number().default(0),
  pitch: z.number().default(15),
  /** The camera's distance, Å; by default seven times the molecule's reach. */
  dist: z.number().positive().optional(),
  /** Scene units per ångström; by default the molecule's reach is FIT. */
  scale: z.number().positive().optional(),
});

type MoleculeProps = z.infer<typeof moleculeProps>;

// ----- Vectors ----------------------------------------------------------------

const DEG = Math.PI / 180;

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function mul(a: Vec3, k: number): Vec3 {
  return [a[0] * k, a[1] * k, a[2] * k];
}

function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function norm(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

function unit(a: Vec3): Vec3 {
  const l = norm(a);
  return l < 1e-12 ? [0, 0, 0] : mul(a, 1 / l);
}

/** The angle between two directions, in degrees. */
function between(a: Vec3, b: Vec3): number {
  const c = dot(unit(a), unit(b));
  return libm.acos(Math.max(-1, Math.min(1, c))) / DEG;
}

/** Some direction square to `a`. */
function across(a: Vec3): Vec3 {
  const u = unit(a);
  const t: Vec3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  return unit(cross(u, t));
}

// ----- VSEPR ------------------------------------------------------------------

/** What VSEPR makes of a central atom: its electron domains' directions. */
export interface Shape {
  readonly electron: string;
  readonly molecular: string;
  /** Unit directions of the bonds, in the order ligands fill them. */
  readonly ligands: readonly Vec3[];
  /** Unit directions of the lone pairs. */
  readonly pairs: readonly Vec3[];
  /** Which ligand slots are axial, for a trigonal bipyramid. */
  readonly axial?: readonly number[];
}

const ELECTRON = [
  "",
  "linear",
  "linear",
  "trigonal planar",
  "tetrahedral",
  "trigonal bipyramidal",
  "octahedral",
];

/** The tetrahedral angle, 109.47°. */
const TETRA = libm.acos(-1 / 3) / DEG;

/** A direction in the x-z plane, `deg` from up toward the right. */
function plane(deg: number): Vec3 {
  return [libm.sin(deg * DEG), 0, libm.cos(deg * DEG)];
}

/** A direction `polar` degrees from up, turned `azimuth` from +x toward +y. */
function polarDir(polar: number, azimuth: number): Vec3 {
  const s = libm.sin(polar * DEG);
  return [
    s * libm.cos(azimuth * DEG),
    s * libm.sin(azimuth * DEG),
    libm.cos(polar * DEG),
  ];
}

/** Three legs of a tripod: to the front, back right and back left. */
const TRIPOD = [270, 30, 150];

/**
 * What "angle" sets on each shape it can bend, the range in which that
 * can be met, and why not past it.
 */
interface Bend {
  readonly what: string;
  readonly ideal: number;
  readonly lo: number;
  readonly hi: number;
  readonly high: string;
}

const BENDS: Readonly<Record<string, Bend>> = {
  bent: {
    what: "the angle between its two bonds",
    ideal: 0,
    lo: 30,
    hi: 180,
    high: "two bonds are at most 180° apart, in a line",
  },
  "trigonal pyramidal": {
    what: "the angle between each two of its bonds",
    ideal: TETRA,
    lo: 30,
    hi: 120,
    high: "three bonds around a pyramid meet at most 120° apart, where they lie flat",
  },
  "see-saw": {
    what: "the angle between its two equatorial bonds",
    ideal: 120,
    lo: 45,
    hi: 180,
    high: "two bonds are at most 180° apart, in a line",
  },
  "T-shaped": {
    what: "the angle between each axial bond and the stem",
    ideal: 90,
    lo: 45,
    hi: 135,
    high: "past 135° the two axial bonds would fold back onto each other",
  },
  "square pyramidal": {
    what: "the angle between the apical bond and each basal one",
    ideal: 90,
    lo: 45,
    hi: 135,
    high: "past 135° the basal bonds would fold down past the lone pair",
  },
};

/** The angles VSEPR fixes, for a shape "angle" cannot bend. */
const FIXED: Readonly<Record<string, string>> = {
  linear: "180°",
  "trigonal planar": "120°",
  tetrahedral: "109.5°",
  "trigonal bipyramidal": "90° and 120°",
  octahedral: "90°",
  "square planar": "90°",
};

/**
 * The shape of a central atom with `nL` ligands and `nE` lone pairs, and
 * the directions of each, turned so the shape is seen as it is usually
 * drawn from the default view (yaw 0, pitch 15): a bent molecule open
 * downward, a little turned so its lone pairs stand side by side; a
 * pyramid on its three legs; a see-saw's lone pair to the left. A
 * trigonal bipyramid's family is tilted toward the viewer, so the
 * places round its waist part on screen (a T's two lone pairs, which
 * lie nearly along the line of sight, the most), and an octahedron's
 * family is turned and tilted a little, so its square shows as one.
 * One bond with three or more lone pairs is turned to look a little
 * along the bond, so the lone pairs round it fan out on screen.
 * `angle`, if given, bends the bonds where lone pairs do.
 */
export function vsepr(nL: number, nE: number, angle?: number): Shape {
  const s = rawShape(nL, nE, angle);
  const sn = nL + nE;
  const [turn, tilt] =
    nL === 1
      ? [nE >= 3 ? 35 : 0, 0]
      : sn === 4 && nE === 2
        ? [25, 0]
        : s.molecular === "T-shaped" || (sn === 5 && nE === 3)
          ? [0, 25]
          : sn === 5
            ? [0, 20]
            : sn === 6 && nE === 4
              ? [45, 10]
              : sn === 6
                ? [25, 10]
                : [0, 0];
  if (turn === 0 && tilt === 0) {
    return s;
  }
  const ct = libm.cos(turn * DEG);
  const st = libm.sin(turn * DEG);
  const cl = libm.cos(tilt * DEG);
  const sl = libm.sin(tilt * DEG);
  const orient = (v: Vec3): Vec3 => {
    const x = v[0] * ct - v[1] * st;
    const y = v[0] * st + v[1] * ct;
    return [x, y * cl - v[2] * sl, y * sl + v[2] * cl];
  };
  return {
    ...s,
    ligands: s.ligands.map(orient),
    pairs: s.pairs.map(orient),
  };
}

/** The shape in its own frame, before vsepr turns it for the view. */
function rawShape(nL: number, nE: number, angle?: number): Shape {
  const sn = nL + nE;
  const electron = ELECTRON[sn]!;
  const shape = (
    molecular: string,
    ligands: readonly Vec3[],
    pairs: readonly Vec3[] = [],
    axial?: readonly number[],
  ): Shape => ({
    electron,
    molecular,
    ligands,
    pairs,
    ...(axial === undefined ? {} : { axial }),
  });
  if (nL === 1) {
    // One bond, to the right, and the lone pairs where the rest of the
    // electron geometry puts them.
    const pairs: Vec3[] = (
      [
        [],
        [],
        [[-1, 0, 0]],
        [plane(-30), plane(-150)],
        [0, 120, 240].map((a): Vec3 => {
          const c = libm.cos((180 - TETRA) * DEG);
          const s = libm.sin((180 - TETRA) * DEG);
          return [-c, s * libm.cos(a * DEG), s * libm.sin(a * DEG)];
        }),
        [
          [-1, 0, 0],
          [0, 0, 1],
          [0, libm.sin(120 * DEG), libm.cos(120 * DEG)],
          [0, libm.sin(240 * DEG), libm.cos(240 * DEG)],
        ],
        [
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ],
      ] as Vec3[][]
    )[sn]!;
    return shape(sn === 1 ? "diatomic" : "linear", [[1, 0, 0]], pairs);
  }
  const a = angle;
  switch (sn) {
    case 2:
      return shape("linear", [
        [-1, 0, 0],
        [1, 0, 0],
      ]);
    case 3:
      if (nE === 0) {
        return shape("trigonal planar", [plane(240), plane(120), plane(0)]);
      }
      return shape(
        "bent",
        [plane(180 + (a ?? 120) / 2), plane(180 - (a ?? 120) / 2)],
        [[0, 0, 1]],
      );
    case 4: {
      if (nE === 0) {
        return shape("tetrahedral", [
          ...TRIPOD.map((az) => polarDir(TETRA, az)),
          [0, 0, 1],
        ]);
      }
      if (nE === 1) {
        // Three bonds at `polar` from up meet each other at `a`:
        // cos a = 1 - 1.5 sin² polar.
        const want = a ?? TETRA;
        const s2 = (1 - libm.cos(want * DEG)) / 1.5;
        const polar = 180 - libm.asin(Math.sqrt(Math.min(1, s2))) / DEG;
        return shape(
          "trigonal pyramidal",
          TRIPOD.map((az) => polarDir(polar, az)),
          [[0, 0, 1]],
        );
      }
      // Two bonds open downward in the page, and the lone pairs above
      // in the plane square to it, spread as much wider as the bonds
      // are squeezed.
      const want = a ?? TETRA;
      const spread = Math.max(90, Math.min(150, 2 * TETRA - want));
      return shape(
        "bent",
        [plane(180 + want / 2), plane(180 - want / 2)],
        [
          [0, -libm.sin((spread / 2) * DEG), libm.cos((spread / 2) * DEG)],
          [0, libm.sin((spread / 2) * DEG), libm.cos((spread / 2) * DEG)],
        ],
      );
    }
    case 5: {
      const up: Vec3 = [0, 0, 1];
      const down: Vec3 = [0, 0, -1];
      const eq = (az: number): Vec3 => [
        libm.cos(az * DEG),
        libm.sin(az * DEG),
        0,
      ];
      if (nE === 0) {
        return shape(
          "trigonal bipyramidal",
          [eq(0), eq(120), eq(240), up, down],
          [],
          [3, 4],
        );
      }
      if (nE === 1) {
        const half = (a ?? 120) / 2;
        return shape(
          "see-saw",
          [eq(-half), eq(half), up, down],
          [eq(180)],
          [2, 3],
        );
      }
      if (nE === 2) {
        const t = a ?? 90;
        return shape(
          "T-shaped",
          [
            [libm.cos(t * DEG), 0, libm.sin(t * DEG)],
            [1, 0, 0],
            [libm.cos(t * DEG), 0, -libm.sin(t * DEG)],
          ],
          [eq(120), eq(240)],
        );
      }
      return shape("linear", [up, down], [eq(0), eq(120), eq(240)]);
    }
    default: {
      // Six domains, on the three axes.
      const x: Vec3 = [1, 0, 0];
      const nx: Vec3 = [-1, 0, 0];
      const y: Vec3 = [0, 1, 0];
      const ny: Vec3 = [0, -1, 0];
      const zz: Vec3 = [0, 0, 1];
      const nz: Vec3 = [0, 0, -1];
      if (nE === 0) {
        return shape("octahedral", [nx, x, ny, y, zz, nz]);
      }
      if (nE === 1) {
        const t = (a ?? 90) * DEG;
        const s = libm.sin(t);
        const c = libm.cos(t);
        return shape(
          "square pyramidal",
          [[-s, 0, c], [s, 0, c], [0, -s, c], [0, s, c], zz],
          [nz],
        );
      }
      if (nE === 2) {
        return shape("square planar", [nx, x, ny, y], [zz, nz]);
      }
      if (nE === 3) {
        const t = a ?? 90;
        return shape(
          "T-shaped",
          [
            [libm.cos(t * DEG), 0, libm.sin(t * DEG)],
            x,
            [libm.cos(t * DEG), 0, -libm.sin(t * DEG)],
          ],
          [nx, ny, y],
        );
      }
      return shape("linear", [zz, nz], [nx, x, ny, y]);
    }
  }
}

/** The shape's name with no angle checked, for the messages about one. */
function shapeName(nL: number, nE: number): string {
  return vsepr(nL, nE).molecular;
}

// ----- Building ---------------------------------------------------------------

interface Atom {
  readonly name: string;
  readonly element: ElementData;
  readonly at: Vec3;
  /** The ball's radius, Å. */
  readonly r: number;
}

interface Bond {
  readonly key: string;
  readonly a: number;
  readonly b: number;
  readonly order: 1 | 1.5 | 2 | 3;
}

interface Pair {
  readonly key: string;
  readonly on: number;
  readonly dir: Vec3;
  /** The mean length of its atom's bonds, Å, which sizes its lobe. */
  readonly len: number;
}

interface Built {
  readonly atoms: readonly Atom[];
  readonly byName: ReadonlyMap<string, number>;
  readonly bonds: readonly Bond[];
  readonly pairs: readonly Pair[];
  /** The VSEPR form's shape, absent for atoms given by position. */
  readonly shape?: Shape;
  /** The ends of every electron domain round the central atom. */
  readonly domains: readonly Vec3[];
}

/** A ball's radius as a share of its element's van der Waals radius. */
const BALL = 0.22;

/** How much shorter a double and a triple bond are than a single one. */
const SHORTER: Readonly<Record<number, number>> = {
  1: 1,
  1.5: 0.93,
  2: 0.87,
  3: 0.78,
};

/**
 * A lone pair's lobe, in shares of its atom's bonds' mean length: how
 * far from the nucleus its bulb's middle is, and the bulb's radius. A
 * lobe then reaches about as far as a bond, as the electron geometry
 * has it, on a large atom as on a small one; and its bulb's middle
 * stands at least LOBE_CLEAR past the ball, so it never hides inside.
 */
const LOBE_AT = 0.75;
const LOBE_R = 0.28;
const LOBE_CLEAR = 0.3;

/**
 * Where a lone pair's lobe leaves its ball, its bulb's middle and
 * radius, and its tip.
 */
function lobe(
  b: Built,
  pr: Pair,
): { root: Vec3; bulb: Vec3; r: number; tip: Vec3 } {
  const atom = b.atoms[pr.on]!;
  const at = Math.max(LOBE_AT * pr.len, atom.r + LOBE_CLEAR * pr.len);
  const r = LOBE_R * pr.len;
  return {
    root: add(atom.at, mul(pr.dir, atom.r * 0.85)),
    bulb: add(atom.at, mul(pr.dir, at)),
    r,
    tip: add(atom.at, mul(pr.dir, at + r)),
  };
}

/** How far the molecule reaches from the point it turns about, Å. */
function reachOf(b: Built): number {
  return Math.max(
    ...b.atoms.map((a) => norm(a.at) + a.r),
    ...b.pairs.map((pr) => norm(lobe(b, pr).tip)),
  );
}

/** Scene units the molecule reaches from its middle, unless "scale" says. */
const FIT = 2.2;

/** The camera, with the distance and scale the molecule's size gives by default. */
function viewOf(
  p: MoleculeProps,
  b: Built,
): { yaw: number; pitch: number; dist: number; scale: number } {
  const reach = Math.max(0.5, reachOf(b));
  return {
    yaw: p.yaw,
    pitch: p.pitch,
    dist: p.dist ?? 7 * reach,
    scale: p.scale ?? FIT / reach,
  };
}

const RESERVED = /^(bond|pair|angle)\d+$|^(polyhedron|dipole|dipoles|charges)$/;

function elementOf(given: string, where: string): ElementData {
  const e = ELEMENTS.get(given);
  if (e !== undefined) {
    return e;
  }
  const byName = symbolFor(given);
  if (byName !== undefined) {
    throw new RenderError(
      `"${given}" is an element's name; give its symbol, "${byName}"`,
      where,
    );
  }
  const symbols = [...ELEMENTS.keys()];
  throw new RenderError(
    `"${given}" is not an element this knows${suggest(given, symbols)}; give a symbol such as "H", "C", "N", "O", "F", "S", "Cl" or "Xe" (all ${symbols.length}: ${symbols.join(" ")})`,
    where,
  );
}

function bondLength(a: ElementData, b: ElementData, o: number): number {
  return (a.covalent + b.covalent) * SHORTER[o]!;
}

const built = new WeakMap<object, Built>();

function build(p: MoleculeProps): Built {
  const cached = built.get(p);
  if (cached !== undefined) {
    return cached;
  }
  const b = p.atoms === undefined ? buildVsepr(p) : buildAtoms(p);
  built.set(p, b);
  return b;
}

function buildVsepr(p: MoleculeProps): Built {
  if (p.center === undefined || p.ligands === undefined) {
    throw new RenderError(
      'give a "center" and its "ligands", such as {"center": "O", "ligands": ["H", "H"], "lonePairs": 2}, or "atoms" at positions with "bonds" between them',
      p.center === undefined ? "center" : "ligands",
    );
  }
  if (p.bonds.length > 0) {
    throw new RenderError(
      '"bonds" join "atoms" given by position; a "center" is bonded to each of its "ligands" already (a ligand\'s "order" makes a double bond: {"element": "O", "order": 2})',
      "bonds",
    );
  }
  const center = elementOf(p.center, "center");
  const nL = p.ligands.length;
  const nE = p.lonePairs ?? 0;
  if (nL === 0) {
    throw new RenderError(
      'a central atom needs at least one ligand: "ligands": ["H", "H"]',
      "ligands",
    );
  }
  const sn = nL + nE;
  if (sn > 6) {
    throw new RenderError(
      `${nL} ligands and ${nE} lone pairs make a steric number of ${sn}; VSEPR's shapes run from 2 (linear) to 6 (octahedral). For more, give "atoms" at their positions, with "bonds"`,
      nE > 0 ? "lonePairs" : "ligands",
    );
  }
  let shape: Shape;
  if (p.angle === undefined) {
    shape = vsepr(nL, nE);
  } else {
    const name = shapeName(nL, nE);
    const bend = BENDS[name];
    if (nL === 1) {
      throw new RenderError(
        `one ligand makes no angle between bonds; "angle" bends the bonds of a molecule with two or more`,
        "angle",
      );
    }
    if (bend === undefined) {
      const bendable = Object.keys(BENDS).join(", ");
      throw new RenderError(
        `a ${name} molecule's angles are fixed at ${FIXED[name] ?? "VSEPR's"}; "angle" bends the bonds only where lone pairs push them: ${bendable}. Leave it out`,
        "angle",
      );
    }
    const ideal = name === "bent" ? (sn === 3 ? 120 : TETRA) : bend.ideal;
    if (p.angle > bend.hi || p.angle < bend.lo) {
      const why =
        p.angle > bend.hi
          ? bend.high
          : `below ${bend.lo}° its ligands would run into each other`;
      throw new RenderError(
        `"angle" ${p.angle}° cannot be met: it is ${bend.what}, and ${why}. Give ${bend.lo} to ${bend.hi}; VSEPR's ideal here is ${round1(ideal)}°`,
        "angle",
      );
    }
    shape = vsepr(nL, nE, p.angle);
  }
  // Ligands named by element and order, H1, H2, …, unless named.
  const ligands = p.ligands.map((l, i) => {
    const where = `ligands[${i}]`;
    return typeof l === "string"
      ? { element: elementOf(l, where), order: 1 as const, name: undefined }
      : {
          element: elementOf(l.element, `${where}.element`),
          order: l.order,
          name: l.name,
        };
  });
  const counts = new Map<string, number>();
  const names = ligands.map((l) => {
    if (l.name !== undefined) {
      return l.name;
    }
    const n = (counts.get(l.element.symbol) ?? 0) + 1;
    counts.set(l.element.symbol, n);
    return `${l.element.symbol}${n}`;
  });
  const all = [center.symbol, ...names];
  all.forEach((n, i) => {
    const where = i === 0 ? "center" : `ligands[${i - 1}].name`;
    if (all.indexOf(n) !== i) {
      throw new RenderError(
        `two atoms are named "${n}"; name each ligand its own: {"element": "${i === 0 ? center.symbol : ligands[i - 1]!.element.symbol}", "name": "${n}b"}`,
        where,
      );
    }
    if (RESERVED.test(n)) {
      throw new RenderError(
        `"${n}" names a part the molecule draws; name the atom otherwise`,
        where,
      );
    }
  });
  // Which slot each ligand takes: in a trigonal bipyramid, the axial
  // places go to the most electronegative singly bonded ligands, as
  // Bent's rule has it, and the rest fill the equatorial in order.
  const slotOf = ligands.map((_, i) => i);
  if (shape.axial !== undefined) {
    const pull = (i: number) =>
      ligands[i]!.order === 1 ? (ligands[i]!.element.en ?? 0) : -Infinity;
    const byPull = ligands
      .map((_, i) => i)
      .sort((x, y) => pull(y) - pull(x) || x - y);
    const axialLigands = byPull.slice(0, shape.axial.length);
    const equatorial = shape.ligands
      .map((_, s) => s)
      .filter((s) => !shape.axial!.includes(s));
    let e = 0;
    let ax = 0;
    ligands.forEach((_, i) => {
      slotOf[i] = axialLigands.includes(i)
        ? shape.axial![ax++]!
        : equatorial[e++]!;
    });
  }
  const atoms: Atom[] = [
    {
      name: center.symbol,
      element: center,
      at: [0, 0, 0],
      r: center.vdw * BALL * p.balls,
    },
  ];
  const bonds: Bond[] = [];
  ligands.forEach((l, i) => {
    const d = shape.ligands[slotOf[i]!]!;
    const len = bondLength(center, l.element, l.order);
    atoms.push({
      name: names[i]!,
      element: l.element,
      at: mul(d, len),
      r: l.element.vdw * BALL * p.balls,
    });
    bonds.push({ key: `bond${i + 1}`, a: 0, b: i + 1, order: l.order });
  });
  // The electron geometry's corners: each bond's far atom, and each
  // lone pair as far out as the bonds reach on average.
  const reach =
    atoms.slice(1).reduce((s, a) => s + norm(a.at), 0) / (atoms.length - 1);
  const pairs: Pair[] = shape.pairs.map((dir, i) => ({
    key: `pair${i + 1}`,
    on: 0,
    dir,
    len: reach,
  }));
  const domains = [
    ...atoms.slice(1).map((a) => a.at),
    ...shape.pairs.map((d) => mul(d, reach)),
  ];
  return {
    atoms,
    byName: new Map(atoms.map((a, i) => [a.name, i])),
    bonds,
    pairs,
    shape,
    domains,
  };
}

function buildAtoms(p: MoleculeProps): Built {
  const given = p.atoms!;
  for (const prop of ["center", "ligands", "lonePairs", "angle"] as const) {
    if (p[prop] !== undefined) {
      throw new RenderError(
        prop === "angle"
          ? '"angle" bends a molecule built from a "center"; with "atoms", place each atom where the angle puts it'
          : prop === "lonePairs"
            ? 'with "atoms", lone pairs belong to an atom: {"name": "O", "element": "O", "at": [0, 0, 0], "lonePairs": 2}'
            : `give "${prop === "center" ? "center" : "ligands"}" with ${prop === "center" ? '"ligands"' : 'a "center"'}, or "atoms" with "bonds", not both`,
        prop,
      );
    }
  }
  if (given.length === 0) {
    throw new RenderError(
      'give at least one atom: {"name": "O", "element": "O", "at": [0, 0, 0]}',
      "atoms",
    );
  }
  const byName = new Map<string, number>();
  given.forEach((a, i) => {
    if (byName.has(a.name)) {
      throw new RenderError(
        `two atoms are named "${a.name}"; give each its own "name"`,
        `atoms[${i}].name`,
      );
    }
    if (RESERVED.test(a.name)) {
      throw new RenderError(
        `"${a.name}" names a part the molecule draws; name the atom otherwise`,
        `atoms[${i}].name`,
      );
    }
    byName.set(a.name, i);
  });
  // Turned about the middle of the atoms, so it turns in place.
  const lo = [0, 1, 2].map((k) => Math.min(...given.map((a) => a.at[k]!)));
  const hi = [0, 1, 2].map((k) => Math.max(...given.map((a) => a.at[k]!)));
  const mid: Vec3 = [
    (lo[0]! + hi[0]!) / 2,
    (lo[1]! + hi[1]!) / 2,
    (lo[2]! + hi[2]!) / 2,
  ];
  // Given as a molecule's coordinates are, x right, y up and z toward
  // the viewer, so a flat molecule written with z = 0 faces the viewer;
  // the world the camera sees has y away and z up.
  const atoms: Atom[] = given.map((a, i) => {
    const element = elementOf(a.element, `atoms[${i}].element`);
    const [x, y, z] = sub(a.at, mid);
    return {
      name: a.name,
      element,
      at: [x, -z, y],
      r: element.vdw * BALL * p.balls,
    };
  });
  for (let i = 0; i < atoms.length; i++) {
    for (let j = 0; j < i; j++) {
      if (norm(sub(atoms[i]!.at, atoms[j]!.at)) < 0.3) {
        throw new RenderError(
          `${atoms[i]!.name} sits on ${atoms[j]!.name}, less than 0.3 Å away; "at" is in ångströms, and a bond is about 1 to 2 Å long`,
          `atoms[${i}].at`,
        );
      }
    }
  }
  const names = given.map((a) => a.name);
  const atomOf = (n: string, where: string): number => {
    const i = byName.get(n);
    if (i === undefined) {
      throw new RenderError(
        `"${n}" names no atom${suggest(n, names)}; the atoms are ${names.join(", ")}`,
        where,
      );
    }
    return i;
  };
  const seen = new Set<string>();
  const bonds: Bond[] = p.bonds.map((bd, i) => {
    const a = atomOf(bd.a, `bonds[${i}].a`);
    const b = atomOf(bd.b, `bonds[${i}].b`);
    if (a === b) {
      throw new RenderError(
        `a bond joins two atoms; this one joins ${bd.a} to itself`,
        `bonds[${i}].b`,
      );
    }
    const pair = [bd.a, bd.b].sort().join("-");
    if (seen.has(pair)) {
      throw new RenderError(
        `${bd.a} and ${bd.b} are bonded twice; give one bond with its "order" (2 for a double bond)`,
        `bonds[${i}]`,
      );
    }
    seen.add(pair);
    return { key: `bond${i + 1}`, a, b, order: bd.order };
  });
  const pairs: Pair[] = [];
  given.forEach((a, i) => {
    if (a.lonePairs === 0) {
      return;
    }
    const toward = bonds
      .filter((bd) => bd.a === i || bd.b === i)
      .map((bd) => sub(atoms[bd.a === i ? bd.b : bd.a]!.at, atoms[i]!.at));
    const dirs = toward.map(unit);
    const len =
      toward.length === 0
        ? 1
        : toward.reduce((s, v) => s + norm(v), 0) / toward.length;
    const sn = dirs.length + a.lonePairs;
    if (sn > 6) {
      throw new RenderError(
        `${a.name} has ${dirs.length} bonds and ${a.lonePairs} lone pairs, a steric number of ${sn}; at most 6 electron domains fit round an atom`,
        `atoms[${i}].lonePairs`,
      );
    }
    for (const dir of placePairs(dirs, a.lonePairs)) {
      pairs.push({ key: `pair${pairs.length + 1}`, on: i, dir, len });
    }
  });
  return { atoms, byName, bonds, pairs, domains: [] };
}

/**
 * Directions for `n` lone pairs round an atom whose bonds point along
 * `bonds`: as far from the bonds and from each other as they can be,
 * as VSEPR has it, found by letting them repel one another and the
 * bonds over the sphere until they settle. Lone pairs push a little
 * harder than bonds.
 */
export function placePairs(bonds: readonly Vec3[], n: number): Vec3[] {
  if (bonds.length === 0) {
    return [...vsepr(1, n - 1).ligands, ...vsepr(1, n - 1).pairs].slice(0, n);
  }
  const away = unit(mul(bonds.reduce(add, [0, 0, 0] as Vec3), -1));
  const base: Vec3 = norm(away) > 0.5 ? away : across(bonds[0]!);
  // They start spread round the way away from the bonds, first across
  // the bonds' plane where there is one: two lone pairs beside two
  // bonds settle there, and started in the plane they would stay in it,
  // balanced, short of where they belong.
  const normal =
    bonds.length >= 2 ? unit(cross(bonds[0]!, bonds[1]!)) : ([0, 0, 0] as Vec3);
  const u = unit(
    norm(normal) > 0.5
      ? sub(normal, mul(base, dot(normal, base)))
      : across(base),
  );
  const v = cross(base, u);
  let pairs: Vec3[] = Array.from({ length: n }, (_, k) => {
    if (n === 1) {
      return base;
    }
    const t = (2 * Math.PI * k) / n;
    return unit(
      add(base, add(mul(u, 0.8 * libm.cos(t)), mul(v, 0.8 * libm.sin(t)))),
    );
  });
  for (let step = 0; step < 800; step++) {
    const rate = 0.25 * (1 - step / 800) + 0.02;
    pairs = pairs.map((pi, i) => {
      let f: Vec3 = [0, 0, 0];
      const push = (q: Vec3, w: number) => {
        const d = sub(pi, q);
        const l = Math.max(0.05, norm(d));
        f = add(f, mul(d, w / (l * l * l)));
      };
      for (const b of bonds) {
        push(b, 1);
      }
      pairs.forEach((q, j) => {
        if (j !== i) {
          push(q, 1.2);
        }
      });
      // Along the sphere only.
      const tangent = sub(f, mul(pi, dot(f, pi)));
      return unit(add(pi, mul(tangent, rate)));
    });
  }
  return pairs;
}

// ----- Charges and dipoles ----------------------------------------------------

/** A bond is polar from this difference in electronegativity, as C–H is not. */
const POLAR = 0.4;

/** The partial charge each atom shows, by name: "δ+" or "δ−". */
function partialCharges(
  b: Built,
  given: MoleculeProps["charges"],
): ReadonlyMap<number, string> {
  const out = new Map<number, string>();
  if (given === undefined || given === false) {
    return out;
  }
  if (given !== true) {
    const names = b.atoms.map((a) => a.name);
    for (const [n, text] of Object.entries(given)) {
      const i = b.byName.get(n);
      if (i === undefined) {
        throw new RenderError(
          `"${n}" names no atom${suggest(n, names)}; the atoms are ${names.join(", ")}`,
          `charges.${n}`,
        );
      }
      if (text !== "") {
        out.set(i, text);
      }
    }
    return out;
  }
  const q = b.atoms.map(() => 0);
  for (const bd of b.bonds) {
    const ea = b.atoms[bd.a]!.element.en;
    const eb = b.atoms[bd.b]!.element.en;
    if (ea === undefined || eb === undefined || Math.abs(ea - eb) < POLAR) {
      continue;
    }
    q[bd.a]! += (ea - eb) * bd.order;
    q[bd.b]! += (eb - ea) * bd.order;
  }
  q.forEach((v, i) => {
    if (Math.abs(v) >= POLAR) {
      out.set(i, v > 0 ? "δ−" : "δ+");
    }
  });
  return out;
}

/** A polar bond's dipole: from its δ+ end toward its δ− end, by Δχ. */
function bondDipole(
  b: Built,
  bd: Bond,
): { from: number; to: number; size: number } | undefined {
  const ea = b.atoms[bd.a]!.element.en;
  const eb = b.atoms[bd.b]!.element.en;
  if (ea === undefined || eb === undefined || Math.abs(ea - eb) < POLAR) {
    return undefined;
  }
  return ea > eb
    ? { from: bd.b, to: bd.a, size: ea - eb }
    : { from: bd.a, to: bd.b, size: eb - ea };
}

/** The sum of the bond dipoles, in Δχ along each bond's direction. */
function netDipole(b: Built): Vec3 {
  let net: Vec3 = [0, 0, 0];
  for (const bd of b.bonds) {
    const d = bondDipole(b, bd);
    if (d !== undefined) {
      const dir = unit(sub(b.atoms[d.to]!.at, b.atoms[d.from]!.at));
      net = add(net, mul(dir, d.size));
    }
  }
  return net;
}

// ----- Drawing ----------------------------------------------------------------

/** Ink lines' width, in scene units. */
const LINE = 0.02;

/** A stick's radius, Å: a single bond's, and each of a multiple bond's. */
const STICK = 0.085;
const THIN = 0.055;

function mix(a: string, b: string, t: number): string {
  return formatColor(lerpColor(parseColor(a), parseColor(b), t));
}

/** Shades of a color for a lit sphere or cylinder: highlight, body, limb. */
function shades(color: string): { light: string; base: string; dark: string } {
  return {
    light: mix(color, "#ffffff", 0.55),
    base: color,
    dark: mix(color, "#000000", 0.3),
  };
}

type Projected = readonly [number, number, number];

function round1(x: number): number {
  return Math.round(x * 10) / 10;
}

/** An angle's readout: one decimal where it has one, "104.5°", "90°". */
export function degrees(x: number): string {
  return `${round1(x)}°`;
}

interface Drawn {
  readonly b: Built;
  readonly cam: ReturnType<typeof camera3d>;
  readonly proj: readonly Projected[];
  /** Each atom's ball radius on screen. */
  readonly radii: readonly number[];
  /** The middle of the atoms on screen, for which way is outward. */
  readonly middle: Vec;
}

function drawn(p: MoleculeProps): Drawn {
  const b = build(p);
  const cam = camera3d(viewOf(p, b));
  const proj = b.atoms.map((a) => cam.project(a.at));
  const radii = b.atoms.map((a, i) => a.r * cam.scaleAt(proj[i]![2]));
  const middle: Vec = [
    proj.reduce((s, q) => s + q[0], 0) / proj.length,
    proj.reduce((s, q) => s + q[1], 0) / proj.length,
  ];
  return { b, cam, proj, radii, middle };
}

function normal2(a: Vec, b: Vec): { t: Vec; n: Vec; len: number } {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const t: Vec = len > 1e-9 ? [dx / len, dy / len] : [1, 0];
  return { t, n: [-t[1], t[0]], len };
}

function at2(a: Vec, t: Vec, s: number, n: Vec, o: number): Vec {
  return [a[0] + t[0] * s + n[0] * o, a[1] + t[1] * s + n[1] * o];
}

function drawBond(d: Drawn, bd: Bond): Element | undefined {
  const A = d.b.atoms[bd.a]!;
  const B = d.b.atoms[bd.b]!;
  const dir = unit(sub(B.at, A.at));
  const len = norm(sub(B.at, A.at));
  // From the near side of one ball to the other: where the stick
  // enters each, which a ball in front covers and one behind does not.
  const s3 = add(A.at, mul(dir, Math.min(A.r * 0.8, len / 2)));
  const e3 = sub(B.at, mul(dir, Math.min(B.r * 0.8, len / 2)));
  const m3 = mul(add(s3, e3), 0.5);
  const s = d.cam.project(s3);
  const e = d.cam.project(e3);
  const m = d.cam.project(m3);
  const { t, n, len: shown } = normal2([s[0], s[1]], [e[0], e[1]]);
  const depth = (s[2] + e[2]) / 2;
  if (shown < 1e-4) {
    // End on: the balls cover it.
    return { kind: "group", key: bd.key, depth, children: [] };
  }
  const offsets =
    bd.order === 1 ? [0] : bd.order === 3 ? [-0.15, 0, 0.15] : [-0.09, 0.09];
  const radius = bd.order === 1 ? STICK : THIN;
  const children: Element[] = [];
  const edges: P.Path[] = [];
  offsets.forEach((o3, k) => {
    const dashed = bd.order === 1.5 && k === 1;
    const suffix = offsets.length === 1 ? "" : String(k + 1);
    const halves: [Projected, Projected, Atom, string][] = [
      [s, m, A, "a"],
      [m, e, B, "b"],
    ];
    for (const [from, to, atom, side] of halves) {
      const rf = radius * d.cam.scaleAt(from[2]);
      const rt = radius * d.cam.scaleAt(to[2]);
      const of = o3 * d.cam.scaleAt(from[2]);
      const ot = o3 * d.cam.scaleAt(to[2]);
      const f: Vec = [from[0], from[1]];
      const g: Vec = [to[0], to[1]];
      const sh = shades(atom.element.color);
      if (dashed) {
        children.push({
          kind: "path",
          key: `${side}${suffix}`,
          d: P.polyline([at2(f, t, 0, n, of), at2(g, t, 0, n, ot)]),
          stroke: sh.base,
          width: rf * 1.6,
          dash: [rf * 1.6, rf * 1.4],
          fill: null,
          cap: "butt",
          trueColor: true,
        });
        continue;
      }
      const mid = at2(f, t, 0, n, of);
      children.push({
        kind: "path",
        key: `${side}${suffix}`,
        d: P.polyline(
          [
            at2(f, t, 0, n, of - rf),
            at2(g, t, 0, n, ot - rt),
            at2(g, t, 0, n, ot + rt),
            at2(f, t, 0, n, of + rf),
          ],
          true,
        ),
        fill: linear(at2(mid, t, 0, n, -rf), at2(mid, t, 0, n, rf), [
          [0, sh.dark],
          [0.35, sh.light],
          [0.6, sh.base],
          [1, sh.dark],
        ]),
        stroke: null,
        trueColor: true,
      });
    }
    if (!dashed) {
      const rs = radius * d.cam.scaleAt(s[2]);
      const re = radius * d.cam.scaleAt(e[2]);
      const os = o3 * d.cam.scaleAt(s[2]);
      const oe = o3 * d.cam.scaleAt(e[2]);
      const f: Vec = [s[0], s[1]];
      const g: Vec = [e[0], e[1]];
      for (const side of [-1, 1]) {
        edges.push(
          P.polyline([
            at2(f, t, 0, n, os + side * rs),
            at2(g, t, 0, n, oe + side * re),
          ]),
        );
      }
    }
  });
  if (edges.length > 0) {
    children.push({
      kind: "path",
      key: "edge",
      d: edges.flat(),
      stroke: "ink",
      width: LINE * 0.75,
      fill: null,
      cap: "butt",
    });
  }
  return { kind: "group", key: bd.key, depth, children };
}

function drawAtom(
  d: Drawn,
  i: number,
  labels: MoleculeProps["labels"],
): Element {
  const a = d.b.atoms[i]!;
  const [x, y, depth] = d.proj[i]!;
  const r = d.radii[i]!;
  const sh = shades(a.element.color);
  const children: Element[] = [
    {
      kind: "path",
      key: "ball",
      d: P.circle(x, y, r),
      fill: radial([x - 0.35 * r, y + 0.35 * r], 1.35 * r, [
        [0, sh.light],
        [0.45, sh.base],
        [1, sh.dark],
      ]),
      stroke: null,
      trueColor: true,
    },
    {
      kind: "path",
      key: "rim",
      d: P.circle(x, y, r),
      stroke: "ink",
      width: LINE,
      fill: null,
    },
  ];
  const text =
    labels === "element" ? a.element.symbol : labels === "name" ? a.name : "";
  if (text !== "") {
    const light = luminance(parseColor(a.element.color)) > 0.3;
    const fit =
      text.length === 1 ? 1.0 : text.length === 2 ? 0.8 : 1.6 / text.length;
    const size = r * fit;
    // A letter a nearer ball covers cannot be read, and half of one is
    // noise: it fades as a ball in front comes over it, gone once that
    // ball covers a good part of it.
    const reach = size * 0.3 * Math.max(2, text.length);
    let shown = 1;
    d.proj.forEach((q, j) => {
      if (j === i || q[2] >= depth) {
        return;
      }
      const over = d.radii[j]! + reach - Math.hypot(q[0] - x, q[1] - y);
      shown = Math.min(shown, Math.max(0, 1 - over / (0.5 * reach)));
    });
    if (shown > 0) {
      children.push({
        kind: "text",
        key: "label",
        text,
        at: [x, y],
        size,
        align: "center",
        valign: "middle",
        weight: "semibold",
        color: light ? "#1c1c1c" : "#f6f6f6",
        trueColor: true,
        ...(shown < 1 ? { opacity: shown } : {}),
      });
    }
  }
  return { kind: "group", key: a.name, depth, children };
}

/**
 * A lone pair's lobe: a bulb and the cone to it from where it leaves its
 * atom's ball, so that seen from the side it rises from the ball's
 * edge, and seen end on it lies over the ball, as it does.
 */
function drawPair(d: Drawn, pr: Pair, color: string): Element {
  const l = lobe(d.b, pr);
  const apex = d.cam.project(l.root);
  const bulb = d.cam.project(l.bulb);
  const R = l.r * d.cam.scaleAt(bulb[2]);
  const P0: Vec = [apex[0], apex[1]];
  const C: Vec = [bulb[0], bulb[1]];
  const dx = P0[0] - C[0];
  const dy = P0[1] - C[1];
  const far = Math.hypot(dx, dy);
  // The outline, as points: the bulb round its far side, and the two
  // lines from the root that touch it; or the bulb alone, seen end on.
  let ring: Vec[];
  let across2: Vec;
  if (far <= R * 1.02) {
    ring = Array.from({ length: 48 }, (_, k): Vec => {
      const a = (2 * Math.PI * k) / 48;
      return [C[0] + R * libm.cos(a), C[1] + R * libm.sin(a)];
    });
    across2 = [1, 0];
  } else {
    const toward = libm.atan2(dy, dx);
    const half = libm.acos(R / far);
    const n = 40;
    ring = [P0];
    for (let k = 0; k <= n; k++) {
      const a = toward + half + ((2 * Math.PI - 2 * half) * k) / n;
      ring.push([C[0] + R * libm.cos(a), C[1] + R * libm.sin(a)]);
    }
    across2 = [-dy / far, dx / far];
  }
  const outline = P.polyline(ring, true);
  // Its edge is drawn only off its own atom's ball: where the lobe lies
  // over the ball, its tint alone shows it, and no line crosses the
  // atom's letter.
  const [ax, ay] = d.proj[pr.on]!;
  const ar = d.radii[pr.on]!;
  const off = (q: Vec) => Math.hypot(q[0] - ax, q[1] - ay) > ar;
  const runs: Vec[][] = [];
  let run: Vec[] = [];
  const closed = [...ring, ring[0]!];
  closed.forEach((q, k) => {
    if (off(q)) {
      if (run.length === 0 && k > 0 && !off(closed[k - 1]!)) {
        run.push(edgeOf(closed[k - 1]!, q, ax, ay, ar));
      }
      run.push(q);
    } else if (run.length > 0) {
      run.push(edgeOf(q, closed[k - 1]!, ax, ay, ar));
      runs.push(run);
      run = [];
    }
  });
  if (run.length > 0) {
    // Joined to the first run where the outline closes off the ball.
    if (runs.length > 0 && off(closed[0]!)) {
      runs[0] = [...run, ...runs[0]!.slice(1)];
    } else {
      runs.push(run);
    }
  }
  const e = R * 0.38;
  const er = Math.max(0.018, R * 0.13);
  return {
    kind: "group",
    key: pr.key,
    depth: bulb[2],
    children: [
      {
        kind: "path",
        key: "lobe",
        d: outline,
        fill: color,
        stroke: null,
        opacity: 0.28,
      },
      {
        kind: "path",
        key: "edge",
        d: runs.flatMap((r) => (r.length > 1 ? P.polyline(r) : [])),
        stroke: color,
        width: LINE,
        fill: null,
        opacity: 0.9,
        join: "round",
      },
      {
        kind: "path",
        key: "electrons",
        d: [
          ...P.circle(C[0] + across2[0] * e, C[1] + across2[1] * e, er),
          ...P.circle(C[0] - across2[0] * e, C[1] - across2[1] * e, er),
        ],
        fill: color,
        stroke: null,
      },
    ],
  };
}

/**
 * Where the segment from `inside` to `outside` crosses the circle of
 * radius r round (cx, cy), `inside` lying within it.
 */
function edgeOf(
  inside: Vec,
  outside: Vec,
  cx: number,
  cy: number,
  r: number,
): Vec {
  // Bisection is plenty for a point on a drawn line.
  let a = inside;
  let b = outside;
  for (let k = 0; k < 24; k++) {
    const m: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (Math.hypot(m[0] - cx, m[1] - cy) > r) {
      b = m;
    } else {
      a = m;
    }
  }
  return b;
}

/** An arrow along a 2D line, with a chemist's cross at its tail (δ+). */
function dipoleArrow(
  from: Vec,
  to: Vec,
  key: string,
  width: number,
  color: string,
  depth?: number,
): Element {
  const { t, n, len } = normal2(from, to);
  const head = Math.min(len * 0.4, width * 5);
  const hw = width * 2.6;
  const base = at2(to, t, -head, n, 0);
  const cross = at2(from, t, Math.min(len * 0.18, width * 4), n, 0);
  const bar = width * 2.4;
  return {
    kind: "group",
    key,
    ...(depth === undefined ? {} : { depth }),
    children: [
      {
        kind: "path",
        key: "shaft",
        d: P.polyline([from, base]),
        stroke: color,
        width,
        fill: null,
        cap: "butt",
      },
      {
        kind: "path",
        key: "cross",
        d: P.polyline([at2(cross, t, 0, n, -bar), at2(cross, t, 0, n, bar)]),
        stroke: color,
        width,
        fill: null,
        cap: "butt",
      },
      {
        kind: "path",
        key: "head",
        d: P.polyline(
          [to, at2(base, t, 0, n, hw), at2(base, t, 0, n, -hw)],
          true,
        ),
        fill: color,
        stroke: null,
      },
    ],
  };
}

function drawAngle(
  d: Drawn,
  k: number,
  ang: MoleculeProps["angles"][number],
  size: number,
): Element {
  const where = `angles[${k}].between`;
  const names = d.b.atoms.map((a) => a.name);
  const idx = ang.between.map((n, j) => {
    const i = d.b.byName.get(n);
    if (i === undefined) {
      throw new RenderError(
        `"${n}" names no atom${suggest(n, names)}; the atoms are ${names.join(", ")}`,
        `${where}[${j}]`,
      );
    }
    return i;
  });
  const [ia, im, ib] = idx as [number, number, number];
  if (ia === im || ib === im || ia === ib) {
    throw new RenderError(
      `an angle is between three different atoms, its vertex in the middle: ["H1", "O", "H2"]`,
      where,
    );
  }
  const M = d.b.atoms[im]!;
  const u = unit(sub(d.b.atoms[ia]!.at, M.at));
  const v = unit(sub(d.b.atoms[ib]!.at, M.at));
  const theta = between(u, v);
  const nearest = Math.min(
    norm(sub(d.b.atoms[ia]!.at, M.at)),
    norm(sub(d.b.atoms[ib]!.at, M.at)),
  );
  const rho = Math.min(M.r + 0.24, nearest * 0.75);
  // The arc's second axis: toward v, square to u; for a straight
  // angle, the way square to u that faces the viewer most.
  let w = sub(v, mul(u, dot(u, v)));
  if (norm(w) < 1e-6) {
    // Of two directions square to u, the one that looks longer on
    // screen keeps the arc broadside.
    const cands: Vec3[] = [across(u), cross(u, across(u))];
    const flat = (c: Vec3) => {
      const a0 = d.cam.project(M.at);
      const a1 = d.cam.project(add(M.at, c));
      return Math.hypot(a1[0] - a0[0], a1[1] - a0[1]);
    };
    w = flat(cands[0]!) >= flat(cands[1]!) ? cands[0]! : cands[1]!;
  }
  w = unit(w);
  const point = (frac: number, r: number): Vec3 => {
    const a = theta * DEG * frac;
    return add(M.at, add(mul(u, r * libm.cos(a)), mul(w, r * libm.sin(a))));
  };
  const steps = Math.max(8, Math.ceil(theta / 6));
  const arc = Array.from({ length: steps + 1 }, (_, s) =>
    d.cam.point(point(s / steps, rho)),
  );
  const label = ang.label ?? degrees(theta);
  // The value stands just outside the arc's middle, on screen, as far
  // out as its width needs on that side; where a ball lies there, it
  // steps out further, past it, or else across to the other side of
  // the vertex.
  const vertex = d.cam.point(M.at);
  const mid = d.cam.point(point(0.5, rho));
  let vx = mid[0] - vertex[0];
  let vy = mid[1] - vertex[1];
  const vl = Math.hypot(vx, vy);
  [vx, vy] = vl < 1e-6 ? [0, -1] : [vx / vl, vy / vl];
  const halfW = 0.29 * size * label.length;
  const halfH = 0.5 * size;
  const out = size * 0.65 + Math.abs(vx) * 0.27 * size * label.length;
  const clear = (c: Vec) =>
    d.proj.every((q, i) => {
      const r = d.radii[i]! + 0.04;
      const nx = Math.max(c[0] - halfW, Math.min(q[0], c[0] + halfW));
      const ny = Math.max(c[1] - halfH, Math.min(q[1], c[1] + halfH));
      return Math.hypot(q[0] - nx, q[1] - ny) > r;
    });
  const tries: Vec[] = [];
  for (const way of [1, -1]) {
    for (let step = 0; step < 24; step++) {
      const o = out + step * size * 0.15;
      tries.push(
        way === 1
          ? [mid[0] + vx * o, mid[1] + vy * o]
          : [vertex[0] - vx * (o + vl), vertex[1] - vy * (o + vl)],
      );
    }
  }
  const at: Vec = tries.find(clear) ?? tries[0]!;
  // An angle seen edge on cannot be read, and its value would lie over
  // the atoms: it fades as its plane turns away, gone edge on.
  const pu = sub(d.cam.project(add(M.at, u)), d.cam.project(M.at));
  const pw = sub(d.cam.project(add(M.at, w)), d.cam.project(M.at));
  const s0 = d.cam.scaleAt(d.cam.project(M.at)[2]);
  const broadside = Math.abs(pu[0] * pw[1] - pu[1] * pw[0]) / (s0 * s0);
  const shown = Math.min(1, Math.max(0, (broadside - 0.15) / 0.3));
  const text: TextElement = {
    kind: "text",
    key: "value",
    text: label,
    at,
    size,
    align: "center",
    valign: "middle",
    color: "ink",
    halo: true,
  };
  return {
    kind: "group",
    key: `angle${k + 1}`,
    ...(shown < 1 ? { opacity: shown } : {}),
    children: [
      {
        kind: "path",
        key: "arc",
        d: P.polyline(arc),
        stroke: "yellow",
        width: LINE * 1.2,
        fill: null,
        cap: "round",
      },
      text,
    ],
  };
}

function render(p: MoleculeProps, ctx: RenderContext): Element[] {
  const d = drawn(p);
  const b = d.b;
  if (p.polyhedron > 0 && b.shape === undefined) {
    ctx.warn(
      '"polyhedron" outlines the electron geometry round a "center"; a molecule of "atoms" has none to draw',
      "polyhedron",
    );
  }
  const out: Element[] = [];
  const far = Math.max(...d.proj.map((q) => q[2])) + 10;
  if (b.shape !== undefined && b.domains.length >= 2) {
    // The electron geometry's edges, faint and dashed, behind the rest.
    const ends = b.domains;
    const edges: P.Path[] = [];
    for (let i = 0; i < ends.length; i++) {
      for (let j = 0; j < i; j++) {
        if (ends.length > 2 && between(ends[i]!, ends[j]!) > 170) {
          continue;
        }
        edges.push(P.polyline([d.cam.point(ends[i]!), d.cam.point(ends[j]!)]));
      }
    }
    out.push({
      kind: "group",
      key: "polyhedron",
      depth: far,
      opacity: p.polyhedron,
      children: [
        {
          kind: "path",
          key: "edges",
          d: edges.flat(),
          stroke: "gray-light",
          width: LINE * 0.9,
          dash: [0.07, 0.05],
          fill: null,
        },
      ],
    });
  }
  for (const bd of b.bonds) {
    const el = drawBond(d, bd);
    if (el !== undefined) {
      out.push(el);
    }
  }
  b.pairs.forEach((pr) => out.push(drawPair(d, pr, p.pairColor)));
  b.atoms.forEach((_, i) => out.push(drawAtom(d, i, p.labels)));
  if (p.dipole) {
    const net = netArrow(
      d,
      p.charges !== undefined && p.charges !== false ? p.size * 1.4 : 0,
    );
    if (net !== undefined) {
      out.push(dipoleArrow(net.from, net.to, "dipole", 0.05, "yellow"));
    }
  }
  if (p.dipoles) {
    const arrows: Element[] = [];
    for (const bd of b.bonds) {
      const dp = bondDipole(b, bd);
      if (dp === undefined) {
        continue;
      }
      const A = b.atoms[dp.from]!;
      const B = b.atoms[dp.to]!;
      const dir = unit(sub(B.at, A.at));
      const s = d.cam.project(add(A.at, mul(dir, A.r)));
      const e = d.cam.project(sub(B.at, mul(dir, B.r)));
      const { t, n, len } = normal2([s[0], s[1]], [e[0], e[1]]);
      if (len < 0.25) {
        continue;
      }
      // Beside the bond, on its side away from the middle.
      const mid: Vec = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2];
      const side =
        (mid[0] - d.middle[0]) * n[0] + (mid[1] - d.middle[1]) * n[1] >= 0
          ? 1
          : -1;
      const off = (STICK * d.cam.scaleAt((s[2] + e[2]) / 2) + 0.12) * side;
      const inset = len * 0.08;
      arrows.push(
        dipoleArrow(
          at2([s[0], s[1]], t, inset, n, off),
          at2([e[0], e[1]], t, -inset, n, off),
          bd.key,
          0.028,
          "yellow",
        ),
      );
    }
    out.push({ kind: "group", key: "dipoles", children: arrows });
  }
  const charges = partialCharges(b, p.charges);
  if (charges.size > 0) {
    const labels: Element[] = [];
    for (const [i, text] of charges) {
      const [x, y] = d.proj[i]!;
      const [ox, oy] = clearSide(
        d,
        i,
        p.angles.map((a) => a.between),
      );
      const gap = d.radii[i]! + p.size * 0.8;
      labels.push({
        kind: "text",
        key: b.atoms[i]!.name,
        text,
        at: [x + ox * gap, y + oy * gap],
        size: p.size,
        align: "center",
        valign: "middle",
        color: text.includes("+")
          ? "blue-light"
          : /[−-]/.test(text)
            ? "red-light"
            : "ink",
        halo: true,
      });
    }
    out.push({ kind: "group", key: "charges", children: labels });
  }
  p.angles.forEach((a, k) => out.push(drawAngle(d, k, a, p.size)));
  return out;
}

/** Below this, in Δχ, the bond dipoles cancel and no net one is drawn. */
const NET = 0.25;

/**
 * The net dipole's arrow, on screen: parallel to the dipole as it is
 * seen, beside the molecule rather than through it, so it crosses no
 * atom, label or lobe, and as long as the atoms reach along it. None
 * where the bond dipoles cancel, or where the dipole points so nearly
 * at the viewer that its arrow would be a stub.
 */
function netArrow(d: Drawn, room: number): { from: Vec; to: Vec } | undefined {
  const net = netDipole(d.b);
  if (norm(net) < NET) {
    return undefined;
  }
  const o = d.cam.project([0, 0, 0]);
  const q = d.cam.project(unit(net));
  const ux = q[0] - o[0];
  const uy = q[1] - o[1];
  const ul = Math.hypot(ux, uy);
  if (ul < 0.35 * d.cam.scaleAt(o[2])) {
    return undefined;
  }
  const u: Vec = [ux / ul, uy / ul];
  // To the right of an arrow running up or down, above one running
  // across.
  let n: Vec = [u[1], -u[0]];
  if (Math.abs(u[1]) >= Math.abs(u[0]) ? n[0] < 0 : n[1] < 0) {
    n = [-n[0], -n[1]];
  }
  const discs: { at: Vec; r: number }[] = [
    ...d.proj.map((pq, i) => ({ at: [pq[0], pq[1]] as Vec, r: d.radii[i]! })),
    ...d.b.pairs.map((pr) => {
      const l = lobe(d.b, pr);
      const c = d.cam.project(l.bulb);
      return { at: [c[0], c[1]] as Vec, r: l.r * d.cam.scaleAt(c[2]) };
    }),
  ];
  const along = (c: { at: Vec; r: number }, v: Vec, s: number) =>
    (c.at[0] - o[0]) * v[0] + (c.at[1] - o[1]) * v[1] + s * c.r;
  const atoms = discs.slice(0, d.proj.length);
  const lo = Math.min(...atoms.map((c) => along(c, u, -1)));
  const hi = Math.max(...atoms.map((c) => along(c, u, 1)));
  const off = Math.max(...discs.map((c) => along(c, n, 1))) + 0.3 + room;
  const base: Vec = [o[0] + n[0] * off, o[1] + n[1] * off];
  return {
    from: [base[0] + u[0] * lo, base[1] + u[1] * lo],
    to: [base[0] + u[0] * hi, base[1] + u[1] * hi],
  };
}

/**
 * The way from an atom's middle, on screen, that its bonds and lone
 * pairs leave clearest, for a label beside it: of sixteen ways round,
 * the one farthest in angle from every bond, lobe and angle arc
 * (`vertexOf`, each angle's three atoms) leaving it, and of those near
 * as clear, the one most outward from the molecule.
 */
function clearSide(
  d: Drawn,
  i: number,
  vertexOf: readonly (readonly [string, string, string])[],
): Vec {
  const [x, y] = d.proj[i]!;
  const ways: Vec[] = [];
  const toward = (pt: Projected) => {
    const dx = pt[0] - x;
    const dy = pt[1] - y;
    const l = Math.hypot(dx, dy);
    if (l > 1e-6) {
      ways.push([dx / l, dy / l]);
    }
  };
  for (const bd of d.b.bonds) {
    if (bd.a === i || bd.b === i) {
      toward(d.proj[bd.a === i ? bd.b : bd.a]!);
    }
  }
  for (const pr of d.b.pairs) {
    if (pr.on === i) {
      toward(d.cam.project(lobe(d.b, pr).bulb));
    }
  }
  // An angle arced at the atom, and its value, lie between its bonds.
  for (const between of vertexOf) {
    if (d.b.byName.get(between[1]) === i) {
      const a = d.b.byName.get(between[0]);
      const c = d.b.byName.get(between[2]);
      if (a !== undefined && c !== undefined) {
        const u = unit(sub(d.b.atoms[a]!.at, d.b.atoms[i]!.at));
        const v = unit(sub(d.b.atoms[c]!.at, d.b.atoms[i]!.at));
        toward(d.cam.project(add(d.b.atoms[i]!.at, add(u, v))));
      }
    }
  }
  // Outward from the molecule's middle, or up and right for an atom
  // at the middle.
  let ox = x - d.middle[0];
  let oy = y - d.middle[1];
  const l = Math.hypot(ox, oy);
  [ox, oy] = l < 0.15 ? [0.8, 0.6] : [ox / l, oy / l];
  let best: Vec = [ox, oy];
  let bestScore = -Infinity;
  for (let k = 0; k < 16; k++) {
    const a = (k * Math.PI) / 8;
    const c: Vec = [libm.cos(a), libm.sin(a)];
    const clear = Math.min(
      Math.PI,
      ...ways.map((w) =>
        libm.acos(Math.max(-1, Math.min(1, c[0] * w[0] + c[1] * w[1]))),
      ),
    );
    const score = clear + 0.25 * (c[0] * ox + c[1] * oy);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

function boundsOf(p: MoleculeProps): [number, number, number, number] {
  const b = build(p);
  const box = yawBox(viewOf(p, b));
  for (const a of b.atoms) {
    // A ball's edge, every way round it, at its center's depth.
    for (const o of [
      [a.r, 0, 0],
      [-a.r, 0, 0],
      [0, a.r, 0],
      [0, -a.r, 0],
      [0, 0, a.r],
      [0, 0, -a.r],
    ] as Vec3[]) {
      box.add(...add(a.at, o));
    }
  }
  for (const pr of b.pairs) {
    const { bulb, r, tip } = lobe(b, pr);
    box.add(...tip);
    box.add(...add(bulb, mul(across(pr.dir), r)));
    box.add(...sub(bulb, mul(across(pr.dir), r)));
  }
  // Labels beside the atoms and arrows beside the bonds and the whole
  // are set on screen, past the drawing's edge by about their size.
  const text = p.size * 0.9;
  const pad =
    LINE +
    Math.max(
      p.charges !== undefined && p.charges !== false ? text * 1.8 : 0,
      p.dipoles ? 0.25 : 0,
      p.dipole && norm(netDipole(b)) >= NET
        ? 0.55 +
            (p.charges !== undefined && p.charges !== false ? p.size * 1.4 : 0)
        : 0,
      p.angles.length > 0 ? text : 0,
    );
  return box.box(pad);
}

export const Molecule = component({
  describe:
    'A ball-and-stick molecule in 3D, shaped by VSEPR. Give a "center", its "ligands" and its "lonePairs" ({"center": "O", "ligands": ["H", "H"], "lonePairs": 2} is bent, from a tetrahedral electron geometry); "angle" sets a real bond angle (104.5) where lone pairs bend the bonds. Or give "atoms": [{"name", "element", "at": [x, y, z]}] in ångströms (x right, y up, z toward the viewer), with "bonds": [{"a", "b", "order"}] and an atom\'s own "lonePairs". A ligand is "H" or {"element": "O", "order": 2, "name"}; ligands are named H1, H2, … unless named. Lone pairs are lobes. "charges": true shows δ+ and δ−, "dipoles": true each polar bond\'s dipole, "dipole": true the net one; "angles": [{"between": ["H1", "O", "H2"]}] draws an arc with its value; "polyhedron" (0 to 1) outlines the electron geometry. yaw and pitch take params, for "orbit". Atoms by name, bond1 …, pair1 … and angle1 … are parts; atoms\' centers and pairs are anchors, @m.H1.',
  props: moleculeProps,
  render: (p, ctx) => render(p, ctx),
  bounds: (p) => boundsOf(p),
  anchors: (p) => {
    const d = drawn(p);
    const out: Record<string, Vec> = {};
    d.b.atoms.forEach((a, i) => {
      out[a.name] = [d.proj[i]![0], d.proj[i]![1]];
    });
    for (const pr of d.b.pairs) {
      out[pr.key] = d.cam.point(lobe(d.b, pr).bulb);
    }
    return out;
  },
});

// Exposed for tests: the atoms, bonds and lone pairs a molecule's props make.
export { build as moleculeGeometry };
