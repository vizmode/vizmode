/**
 * A crocodilian up close (Reptile's `organ`): its heart, and its head
 * cut down the middle through the secondary palate (notebooks/assets.md,
 * "Crocodilians").
 *
 * The heart is drawn as a diagram draws it, from below and cut open
 * from the front, so the animal's right is on the left. It has four
 * chambers, as a bird's or a mammal's has: the right atrium takes the
 * body's blood from the vena cava, the left atrium the lungs' from the
 * pulmonary veins, and a complete septum parts the two ventricles. Then
 * it differs from every other heart: three arteries leave it, not two.
 * The right ventricle sends out the pulmonary artery, to the lungs, and
 * the left aorta, which crosses over to the animal's left and runs back
 * to the gut as the celiac artery; the left ventricle sends out the
 * right aorta, which crosses to the right, gives off the arteries of the
 * head and forelimbs, and runs back as the dorsal aorta. Where the two
 * aortas cross, just past their valves, a hole in their shared wall
 * joins them: the foramen of Panizza. Breathing, the left ventricle's
 * pressure is the higher, so the left aorta fills from the right aorta
 * through the foramen and every artery carries the lungs' blood. Under
 * water the cog-tooth valve in the mouth of the pulmonary artery closes,
 * its nodules interlocking; the right ventricle's pressure rises, opens
 * the left aorta's valve, and its blood, past the lungs, goes out by the
 * left aorta to the gut. `shunt` drives that from 0, breathing, to 1.
 *
 * The head is drawn facing right, cut down its midline, the skin a rim
 * round the cut face. The nostrils open at the tip of the snout, on top,
 * and from them the nasal passage runs back over the secondary palate,
 * a shelf of bone that floors it the length of the snout, to open, as
 * the internal nostrils, into the throat behind the palatal valve. The
 * valve is two folds: the velum palati hanging from the back of the
 * palate, and the gular valve rising from the base of the tongue to
 * meet it. Shut, they part the mouth from the throat, so a crocodilian
 * can hold its jaws open under water, on its prey, and still breathe
 * through the nostrils it keeps at the surface, the air passing over
 * the palate and the valve to the glottis and the windpipe. `gape`
 * opens the jaws, and the valve stays shut.
 *
 * Its scale is the head's: about 3.2 units long, the heart about as
 * wide. It reads its build's colors and nothing of the body.
 */

import { toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import { oval, tube } from "./fish-cut.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type { ReptileBuild } from "./reptile.ts";

/** The tissues' own colors, kept in both themes as the body's are. */
const TISSUE = {
  myocardium: "#b54f57",
  atrium: "#c76a6d",
  arterial: "#d23c3c",
  venous: "#4f5aa6",
  valve: "#f2e6d2",
  hole: "#2c1416",
  bone: "#ecdfc2",
  boneEdge: "#b9a682",
  palate: "#f4ead2",
  muscle: "#e7c0b0",
  brain: "#e8a99c",
  air: "#d5e7f1",
  airFlow: "#4f86ab",
  mouth: "#a9555e",
  tongue: "#d98489",
  fold: "#e3a0a0",
  pharynx: "#a85560",
  esophagus: "#d39a8e",
  trachea: "#efe4d3",
  ring: "#c3b196",
  cord: "#f6eedb",
  tooth: "#f4f0e2",
} as const;

const PEN = 0.012;
const SCLERA = "#fbfaf7";
const DARK = "#17120f";

/** A smooth line through `pts`, `per` points to each span, its ends kept. */
function spline(pts: readonly Vec[], per = 10): Vec[] {
  const out: Vec[] = [pts[0]!];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let j = 1; j <= per; j++) {
      const t = j / per;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number): number =>
        0.5 *
        (2 * b +
          (-a + c) * t +
          (2 * a - 5 * b + 4 * c - d) * t2 +
          (-a + 3 * b - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  return out;
}

/** A shape filled, its edge drawn a little darker. */
const walled = (
  key: string,
  pts: readonly Vec[],
  fill: string,
  pen = PEN,
): Element =>
  path(P.smooth(pts, true), {
    key,
    fill,
    color: toned(fill, -0.25),
    width: 0,
    pen,
    join: "round",
  });

/** A shape filled flat, its points joined straight. */
const plain = (key: string, pts: readonly Vec[], fill: string): Element =>
  polygon(pts, { key, fill, stroke: null });

/** The point `u` of the way along a polyline, and its direction there. */
function along(line: readonly Vec[], u: number): { p: Vec; d: Vec } {
  const lens = [0];
  for (let i = 1; i < line.length; i++) {
    lens.push(
      lens[i - 1]! +
        Math.hypot(
          line[i]![0] - line[i - 1]![0],
          line[i]![1] - line[i - 1]![1],
        ),
    );
  }
  const want = clamp(u) * lens[lens.length - 1]!;
  let i = 1;
  while (i < line.length - 1 && lens[i]! < want) {
    i++;
  }
  const a = line[i - 1]!;
  const z = line[i]!;
  const span = lens[i]! - lens[i - 1]! || 1;
  const t = (want - lens[i - 1]!) / span;
  const n = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1;
  return {
    p: [lerp(a[0], z[0], t), lerp(a[1], z[1], t)],
    d: [(z[0] - a[0]) / n, (z[1] - a[1]) / n],
  };
}

/** Chevrons along a line, pointing the way it runs: which way the blood or air goes. */
function arrows(
  key: string,
  line: readonly Vec[],
  at: readonly number[],
  size: number,
  color: string,
  opacity: number,
): Element {
  const marks = at.map((u) => {
    const { p, d } = along(line, u);
    const n: Vec = [-d[1], d[0]];
    return P.polyline([
      [p[0] - size * (d[0] - n[0]), p[1] - size * (d[1] - n[1])],
      p,
      [p[0] - size * (d[0] + n[0]), p[1] - size * (d[1] + n[1])],
    ]);
  });
  return path(marks.flat(), {
    key,
    color,
    width: 0,
    pen: 0.016,
    cap: "round",
    join: "round",
    opacity: clamp(opacity),
  });
}

// ----- The heart ----------------------------------------------------------------

/** Each vessel's center line, from the heart outward or the body inward. */
const VESSELS = {
  venaCava: spline([
    [-1.3, 0.12],
    [-1.0, 0.2],
    [-0.78, 0.3],
  ]),
  pulmonaryVeins: spline([
    [1.32, 0.72],
    [1.0, 0.55],
    [0.72, 0.38],
  ]),
  pulmonaryArtery: spline([
    [-0.36, 0.04],
    [-0.42, 0.5],
    [-0.5, 0.95],
    [-0.58, 1.42],
  ]),
  leftAorta: spline([
    [-0.12, 0.04],
    [0.04, 0.35],
    [0.3, 0.72],
    [0.78, 0.82],
    [1.02, 0.45],
    [1.02, -0.5],
  ]),
  celiacArtery: spline([
    [1.02, -0.5],
    [1.1, -0.78],
    [1.34, -1.02],
  ]),
  anastomosis: spline([
    [1.02, -0.5],
    [0.92, -1.05],
    [0.5, -1.45],
    [0.08, -1.6],
  ]),
  rightAorta: spline([
    [0.2, 0.04],
    [0.04, 0.35],
    [-0.2, 0.72],
    [-0.72, 0.84],
    [-1.02, 0.45],
    [-1.02, -0.5],
    [-0.78, -1.25],
    [-0.08, -1.6],
  ]),
  carotid: spline([
    [-0.86, 0.82],
    [-1.0, 1.1],
    [-1.12, 1.42],
  ]),
  dorsalAorta: spline([
    [0.0, -1.58],
    [0.0, -1.8],
    [0.0, -2.02],
  ]),
} as const;

/** The two aortas cross here, and the foramen of Panizza joins them. */
const FORAMEN: Vec = [0.04, 0.35];

function vessel(
  key: string,
  line: readonly Vec[],
  r: (u: number) => number,
  blood: string,
): Element {
  const n = line.length - 1;
  return walled(
    key,
    tube(line, (i) => r(i / n)),
    blood,
  );
}

/** The cog-tooth valve: nodules from either wall of the pulmonary artery's mouth, apart breathing and interlocked shut. */
function cogTeeth(shunt: number): Element {
  const line = VESSELS.pulmonaryArtery;
  const r = 0.1;
  const reach = lerp(0.04, 0.12, shunt);
  const teeth: Element[] = [];
  for (const [i, u] of [0.05, 0.1, 0.15, 0.2].entries()) {
    const { p, d } = along(line, u);
    const side = i % 2 === 0 ? 1 : -1;
    const n: Vec = [-d[1] * side, d[0] * side];
    const root: Vec = [p[0] + n[0] * r, p[1] + n[1] * r];
    const tip: Vec = [root[0] - n[0] * reach, root[1] - n[1] * reach];
    const mid: Vec = [(root[0] + tip[0]) / 2, (root[1] + tip[1]) / 2];
    const deg = (libm.atan2(n[1], n[0]) * 180) / Math.PI;
    teeth.push(
      walled(
        `tooth${i}`,
        oval(mid, reach / 2 + 0.014, 0.032, deg, 14),
        TISSUE.valve,
        0.008,
      ),
    );
  }
  return group({ key: "cogToothValve" }, teeth);
}

function heartOf(b: ReptileBuild): Element[] {
  const shunt = b.shunt;
  const A = TISSUE.arterial;
  const V = TISSUE.venous;
  const left = mix(A, V, shunt);
  const dorsal = mix(A, V, 0.3 * shunt);
  const v = VESSELS;
  const out: Element[] = [];
  // Behind the heart: the veins coming in, and the atria they fill.
  out.push(vessel("venaCava", v.venaCava, () => 0.1, V));
  out.push(vessel("pulmonaryVeins", v.pulmonaryVeins, () => 0.075, A));
  out.push(
    walled("rightAtrium", oval([-0.48, 0.36], 0.38, 0.3, 8, 28), TISSUE.atrium),
    walled("rightAtriumBlood", oval([-0.5, 0.36], 0.3, 0.22, 8, 28), V, 0),
    walled("leftAtrium", oval([0.5, 0.33], 0.31, 0.26, -10, 28), TISSUE.atrium),
    walled("leftAtriumBlood", oval([0.51, 0.33], 0.23, 0.18, -10, 28), A, 0),
  );
  // The ventricles, their muscle parted by a complete septum.
  const wall: Vec[] = [
    [-0.66, 0.06],
    [-0.74, -0.42],
    [-0.5, -1.0],
    [0.04, -1.32],
    [0.5, -1.0],
    [0.72, -0.42],
    [0.64, 0.06],
    [0.0, 0.12],
  ];
  out.push(
    group({ key: "heart" }, [
      walled("ventricles", wall, TISSUE.myocardium),
      walled(
        "rightVentricle",
        [
          [-0.56, 0.0],
          [-0.62, -0.4],
          [-0.42, -0.86],
          [-0.08, -1.1],
          [-0.06, -0.5],
          [-0.06, 0.0],
        ],
        V,
        0,
      ),
      walled(
        "leftVentricle",
        [
          [0.14, -0.04],
          [0.14, -0.6],
          [0.16, -1.0],
          [0.4, -0.84],
          [0.54, -0.42],
          [0.48, -0.04],
        ],
        A,
        0,
      ),
      plain(
        "septum",
        [
          [-0.06, 0.04],
          [0.14, 0.04],
          [0.16, -1.0],
          [0.04, -1.2],
          [-0.08, -1.1],
        ],
        toned(TISSUE.myocardium, -0.08),
      ),
    ]),
  );
  // The arteries out of it: the right aorta behind, crossing the left
  // aorta just past their roots, and the pulmonary artery.
  out.push(
    vessel("anastomosis", v.anastomosis, (u) => lerp(0.06, 0.04, u), left),
    vessel("rightAorta", v.rightAorta, () => 0.09, A),
    vessel("carotid", v.carotid, () => 0.055, A),
    vessel("dorsalAorta", v.dorsalAorta, () => 0.1, dorsal),
    vessel("celiacArtery", v.celiacArtery, () => 0.065, left),
    vessel("leftAorta", v.leftAorta, () => 0.085, left),
    vessel("pulmonaryArtery", v.pulmonaryArtery, () => 0.1, V),
    walled(
      "foramenOfPanizza",
      oval(FORAMEN, 0.032, 0.05, 30, 16),
      TISSUE.hole,
      0.01,
    ),
    cogTeeth(shunt),
  );
  // Which way the blood goes: to the lungs while it breathes, and past
  // them, out of the right ventricle by the left aorta, shunted.
  const ink = "#fbf6ee";
  out.push(
    group({ key: "flow" }, [
      arrows("venaCavaFlow", v.venaCava, [0.4], 0.04, ink, 0.85),
      arrows("pulmonaryVeinsFlow", v.pulmonaryVeins, [0.4], 0.035, ink, 0.85),
      arrows(
        "pulmonaryFlow",
        v.pulmonaryArtery,
        [0.45, 0.8],
        0.045,
        ink,
        0.85 * (1 - shunt),
      ),
      arrows(
        "rightAortaFlow",
        v.rightAorta,
        [0.33, 0.6, 0.86],
        0.045,
        ink,
        0.85,
      ),
      arrows("leftAortaFlow", v.leftAorta, [0.45, 0.8], 0.042, ink, 0.85),
      arrows("shuntFlow", v.leftAorta, [0.1], 0.042, ink, 0.85 * shunt),
      arrows("celiacFlow", v.celiacArtery, [0.6], 0.035, ink, 0.85),
      arrows("dorsalFlow", v.dorsalAorta, [0.6], 0.045, ink, 0.85),
    ]),
  );
  return out;
}

const HEART_BOX = [-1.42, -2.1, 1.44, 1.5] as const;

function heartAnchors(): Record<string, Vec> {
  const end = (line: readonly Vec[]): Vec => line[line.length - 1]!;
  const v = VESSELS;
  return {
    heart: [0.0, -0.5],
    lungs: end(v.pulmonaryArtery),
    head: end(v.carotid),
    gut: end(v.celiacArtery),
    body: end(v.dorsalAorta),
    foramen: FORAMEN,
    valve: along(v.pulmonaryArtery, 0.12).p,
  };
}

// ----- The head, cut --------------------------------------------------------------

/** The jaw's hinge, about which the lower jaw opens. */
const HINGE: Vec = [-1.02, -0.15];
/** How far the jaws open at gape 1, in degrees. */
const GAPE_DEG = 26;

/** The head's top, from the tip of the snout back along the neck. */
const TOP: readonly Vec[] = [
  [1.24, 0.0],
  [1.21, 0.08],
  [1.13, 0.135],
  [1.02, 0.1],
  [0.6, 0.12],
  [0.2, 0.16],
  [-0.18, 0.22],
  [-0.3, 0.3],
  [-0.42, 0.37],
  [-0.56, 0.32],
  [-0.8, 0.3],
  [-1.1, 0.28],
  [-1.5, 0.27],
  [-1.9, 0.27],
];
/** The upper jaw's edge, the lips' line, from the tip back to the hinge. */
const LIP: readonly Vec[] = [
  [1.24, 0.0],
  [1.0, -0.025],
  [0.5, -0.03],
  [0.0, -0.04],
  [-0.5, -0.06],
  [-0.85, -0.1],
  HINGE,
];
/** The lower jaw, closed: its lips' line from the tip back, then its underside forward. */
const JAW: readonly Vec[] = [
  [1.22, -0.035],
  [1.0, -0.05],
  [0.5, -0.055],
  [0.0, -0.065],
  [-0.5, -0.085],
  [-0.85, -0.12],
  HINGE,
  [-1.2, -0.16],
  [-1.22, -0.24],
  [-0.9, -0.33],
  [-0.4, -0.3],
  [0.3, -0.2],
  [0.9, -0.12],
  [1.18, -0.08],
];
/** The mouth's roof, under the palate, from the front back to the valve. */
const ROOF: readonly Vec[] = [
  [1.08, -0.02],
  [0.6, -0.025],
  [0.0, -0.03],
  [-0.45, -0.035],
  [-0.66, -0.045],
];
/** The mouth's floor, the tongue's root and the jaw between, closed. */
const FLOOR: readonly Vec[] = [
  [1.08, -0.045],
  [0.6, -0.06],
  [0.0, -0.09],
  [-0.4, -0.15],
  [-0.66, -0.2],
];
/** The nasal passage, from the nostril back over the palate to the internal nostrils. */
const PASSAGE = spline([
  [1.14, 0.13],
  [1.06, 0.06],
  [0.6, 0.06],
  [0.0, 0.08],
  [-0.45, 0.09],
  [-0.72, 0.06],
  [-0.84, -0.02],
  [-0.86, -0.07],
]);
/** The windpipe, from the glottis back down the neck. */
const TRACHEA = spline([
  [-1.0, -0.2],
  [-1.3, -0.22],
  [-1.9, -0.22],
]);
/** The gullet, from the throat back above the windpipe. */
const GULLET = spline([
  [-1.12, -0.06],
  [-1.4, -0.07],
  [-1.9, -0.07],
]);
/** Where the velum palati hangs and the gular valve meets it. */
const VALVE: Vec = [-0.72, -0.135];

function rotation(deg: number): (p: Vec) => Vec {
  const a = (deg * Math.PI) / 180;
  const c = libm.cos(a);
  const s = libm.sin(a);
  return (p) => {
    const x = p[0] - HINGE[0];
    const y = p[1] - HINGE[1];
    return [HINGE[0] + x * c - y * s, HINGE[1] + x * s + y * c];
  };
}

/** Conical teeth along a line, pointing `dir` (1 down, -1 up). */
function teethAlong(
  key: string,
  line: readonly Vec[],
  from: number,
  to: number,
  count: number,
  dir: 1 | -1,
  turn: (p: Vec) => Vec,
): Element {
  const pts: Vec[][] = [];
  for (let i = 0; i < count; i++) {
    const u = lerp(from, to, (i + 0.5) / count);
    const { p } = along(line, u);
    const big = i === 3 || i === count - 5 ? 1.4 : 1;
    const len = 0.05 * big * lerp(1, 0.75, u);
    const w = 0.018 * big;
    const tooth: Vec[] = [
      [p[0] - w, p[1]],
      [p[0] + 0.004, p[1] - dir * len],
      [p[0] + w, p[1]],
    ];
    pts.push(tooth.map(turn));
  }
  return path(
    pts.flatMap((q) => P.polyline(q, true)),
    {
      key,
      fill: TISSUE.tooth,
      color: toned(TISSUE.tooth, -0.3),
      width: 0,
      pen: 0.006,
      join: "round",
    },
  );
}

/** Points `d` in from a closed outline, along each point's normal. */
function inset(pts: readonly Vec[], d: number): Vec[] {
  const n = pts.length;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!;
    const z = pts[(i + 1) % n]!;
    area += a[0] * z[1] - z[0] * a[1];
  }
  const s = area > 0 ? 1 : -1;
  return pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n]!;
    const z = pts[(i + 1) % n]!;
    const dx = z[0] - a[0];
    const dy = z[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    return [p[0] - (s * dy * d) / len, p[1] + (s * dx * d) / len];
  });
}

function palateOf(b: ReptileBuild): Element[] {
  const gape = clamp(b.open ?? b.feeling.gape);
  const low = rotation(-GAPE_DEG * gape);
  const skin = b.colors.skin;
  const rim = 0.028;
  const out: Element[] = [];
  // The upper head: the top, the neck's end and underside, up to the
  // hinge and forward along the lips.
  const upper: Vec[] = [
    ...spline(TOP, 4),
    [-1.9, -0.36],
    [-1.4, -0.36],
    [-1.12, -0.3],
    ...[...LIP].reverse(),
  ];
  const jaw = spline(JAW, 4).map(low);
  // The throat's skin, stretched from the neck to the jaw as it opens.
  const throat: Vec[] = [
    [-1.4, -0.36],
    [-1.12, -0.3],
    HINGE,
    low([-1.22, -0.24]),
    low([-0.9, -0.33]),
    low([-0.4, -0.3]),
    [-1.0, -0.36],
  ];
  out.push(
    plain("throat", throat, skin),
    path(P.smooth(jaw, true), {
      key: "jaw",
      fill: skin,
      stroke: null,
    }),
    path(P.smooth(upper, true), { key: "head", fill: skin, stroke: null }),
  );
  // The cut faces, inset by the skin.
  const face = inset(spline(upper, 1), rim);
  const jawFace = inset(spline(JAW, 4), rim).map(low);
  out.push(
    path(P.smooth(jawFace, true), {
      key: "jawFace",
      fill: TISSUE.muscle,
      stroke: null,
    }),
    path(P.smooth(face, true), {
      key: "face",
      fill: TISSUE.muscle,
      stroke: null,
    }),
  );
  // The lower jaw's bone, seen past the cut, and its teeth.
  const dentary = spline(
    [
      [1.16, -0.075],
      [0.6, -0.12],
      [0.0, -0.19],
      [-0.6, -0.25],
      [-1.15, -0.2],
    ],
    6,
  );
  out.push(
    walled(
      "dentary",
      tube(dentary, (i) => lerp(0.03, 0.05, i / (dentary.length - 1))).map(low),
      TISSUE.bone,
      0.008,
    ),
  );
  // The mouth: its roof under the palate, its floor on the jaw.
  const mouth: Vec[] = [
    ...spline(ROOF, 4),
    VALVE,
    ...spline([...FLOOR].reverse(), 4).map(low),
  ];
  out.push(
    path(P.smooth(mouth, true), {
      key: "mouth",
      fill: TISSUE.mouth,
      stroke: null,
    }),
  );
  const tongue: Vec[] = [
    ...spline(
      [
        [0.62, -0.062],
        [0.3, -0.05],
        [-0.2, -0.085],
        [-0.55, -0.15],
        [-0.66, -0.2],
      ],
      4,
    ),
    ...spline(
      [
        [-0.66, -0.22],
        [-0.3, -0.15],
        [0.3, -0.09],
        [0.62, -0.066],
      ],
      4,
    ),
  ].map(low);
  out.push(walled("tongue", tongue, TISSUE.tongue, 0.008));
  // The skull: the snout's bone and the braincase, the passage through
  // it and the secondary palate under the passage.
  const skull: Vec[] = [
    ...spline(
      [
        [1.2, 0.02],
        [1.16, 0.09],
        [1.02, 0.075],
        [0.6, 0.095],
        [0.2, 0.135],
        [-0.18, 0.19],
        [-0.3, 0.25],
        [-0.56, 0.27],
        [-0.8, 0.27],
        [-1.1, 0.25],
      ],
      4,
    ),
    [-1.14, 0.12],
    [-1.1, 0.02],
    [-0.9, 0.0],
    ...spline(
      [
        [-0.7, 0.0],
        [-0.62, -0.035],
        [-0.45, -0.025],
        [0.0, -0.02],
        [0.6, -0.015],
        [1.08, -0.01],
      ],
      4,
    ),
  ];
  out.push(walled("skullBone", skull, TISSUE.bone, 0.008));
  out.push(
    walled(
      "brain",
      oval([-0.86, 0.16], 0.2, 0.065, 3, 24),
      TISSUE.brain,
      0.008,
    ),
  );
  const shelf = spline(
    [
      [1.06, 0.022],
      [0.6, 0.02],
      [0.0, 0.028],
      [-0.45, 0.033],
      [-0.66, 0.02],
    ],
    6,
  );
  out.push(
    walled(
      "secondaryPalate",
      tube(shelf, (i) => (i < 3 ? 0.012 + 0.006 * i : 0.026)),
      TISSUE.palate,
      0.008,
    ),
  );
  out.push(
    walled(
      "nasalPassage",
      tube(PASSAGE, (i) => (i < 4 ? 0.022 : 0.03)),
      TISSUE.air,
      0.008,
    ),
  );
  // Behind the palate, the throat: the pharynx, the internal nostrils
  // opening into its roof, the gullet and the windpipe out of it.
  out.push(
    walled(
      "pharynx",
      [
        [-0.74, -0.06],
        [-0.86, -0.02],
        [-1.1, -0.01],
        [-1.16, -0.06],
        [-1.08, -0.17],
        [-0.92, -0.2],
        [-0.78, -0.17],
      ],
      TISSUE.pharynx,
      0.008,
    ),
    walled(
      "esophagus",
      tube(GULLET, () => 0.035),
      TISSUE.esophagus,
      0.008,
    ),
    walled(
      "trachea",
      tube(TRACHEA, () => 0.04),
      TISSUE.trachea,
      0.008,
    ),
    path(
      Array.from({ length: 12 }, (_, i) => {
        const { p, d } = along(TRACHEA, 0.08 + 0.075 * i);
        const n: Vec = [-d[1], d[0]];
        return P.polyline([
          [p[0] + n[0] * 0.036, p[1] + n[1] * 0.036],
          [p[0] - n[0] * 0.036, p[1] - n[1] * 0.036],
        ]);
      }).flat(),
      { key: "rings", color: TISSUE.ring, width: 0, pen: 0.009 },
    ),
    walled(
      "choana",
      oval([-0.86, -0.06], 0.045, 0.02, 0, 14),
      TISSUE.air,
      0.008,
    ),
    walled(
      "glottis",
      oval([-1.0, -0.19], 0.05, 0.016, -5, 14),
      toned(TISSUE.pharynx, -0.45),
      0.006,
    ),
  );
  // The neck's vertebrae, and the cord over them.
  const spine = spline(
    [
      [-1.14, 0.16],
      [-1.5, 0.15],
      [-1.9, 0.15],
    ],
    6,
  );
  out.push(
    path(
      [0, 1, 2, 3].flatMap((i) => {
        const x0 = -1.18 - 0.19 * i;
        return P.polyline(
          [
            [x0, 0.08],
            [x0, 0.16],
            [x0 - 0.16, 0.16],
            [x0 - 0.16, 0.08],
          ],
          true,
        );
      }),
      {
        key: "vertebrae",
        fill: TISSUE.bone,
        color: TISSUE.boneEdge,
        width: 0,
        pen: 0.008,
      },
    ),
    walled(
      "spinalCord",
      tube(
        spine.map((p): Vec => [p[0], p[1] + 0.045]),
        () => 0.022,
      ),
      TISSUE.cord,
      0.006,
    ),
  );
  // The palatal valve, shut whatever the jaws do: the velum hanging
  // from the palate's end, the gular valve rising from the tongue's
  // root, on the jaw, to meet it.
  const root = low([-0.7, -0.21]);
  const root2 = low([-0.6, -0.18]);
  out.push(
    group({ key: "palatalValve" }, [
      walled(
        "velumPalati",
        [
          [-0.66, -0.04],
          [-0.69, -0.1],
          [-0.71, -0.14],
          [-0.76, -0.135],
          [-0.77, -0.06],
          [-0.74, -0.02],
        ],
        TISSUE.fold,
        0.008,
      ),
      walled(
        "gularValve",
        [
          root2,
          [-0.67, -0.14],
          [-0.71, -0.128],
          [-0.75, -0.14],
          root,
          [(root[0] + root2[0]) / 2, (root[1] + root2[1]) / 2 - 0.02],
        ],
        toned(TISSUE.tongue, -0.06),
        0.008,
      ),
    ]),
  );
  // Teeth: the upper hanging past the cut from the palate's edge, the
  // lower rising from the jaw's.
  out.push(
    group({ key: "teeth" }, [
      teethAlong("upperTeeth", spline(ROOF, 4), 0.02, 0.8, 15, 1, (p) => p),
      teethAlong(
        "lowerTeeth",
        spline(
          [
            [1.06, -0.05],
            [0.6, -0.06],
            [0.0, -0.075],
            [-0.45, -0.1],
          ],
          4,
        ),
        0.04,
        0.95,
        14,
        -1,
        low,
      ),
    ]),
  );
  // The eye, on top of the head beside the cut, and the nostril's
  // opening at the snout's tip.
  out.push(
    group({ key: "eye", at: [-0.4, 0.33] }, [
      circle(0.058, {
        key: "eyeball",
        fill: SCLERA,
        color: DARK,
        width: 0,
        pen: 0.008,
      }),
      circle(0.046, { key: "iris", fill: b.colors.iris, stroke: null }),
      path(P.ellipse(0, 0, 0.012, 0.042), {
        key: "pupil",
        fill: DARK,
        stroke: null,
      }),
    ]),
    walled(
      "nostrils",
      oval([1.135, 0.13], 0.03, 0.014, -15, 12),
      toned(skin, -0.45),
      0.006,
    ),
  );
  // The air's way: in at the nostrils, over the palate, past the shut
  // valve to the glottis and down the windpipe.
  const air = spline([
    ...PASSAGE.filter((_, i) => i % 6 === 0),
    [-0.9, -0.11],
    [-0.98, -0.18],
    [-1.1, -0.21],
    [-1.6, -0.22],
  ]);
  out.push(
    arrows(
      "air",
      air,
      [0.08, 0.28, 0.48, 0.66, 0.8, 0.93],
      0.028,
      TISSUE.airFlow,
      0.9,
    ),
  );
  return out;
}

const PALATE_BOX = [-1.96, -1.22, 1.3, 0.46] as const;

function palateAnchors(b: ReptileBuild): Record<string, Vec> {
  const gape = clamp(b.open ?? b.feeling.gape);
  const low = rotation(-GAPE_DEG * gape);
  const front = low([1.0, -0.05]);
  return {
    nose: [1.135, 0.13],
    mouth: [(1.0 + front[0]) / 2, (-0.02 + front[1]) / 2],
    eye: [-0.4, 0.33],
    head: [-0.6, 0.31],
    palate: [0.2, 0.03],
    throat: VALVE,
    lungs: TRACHEA[TRACHEA.length - 1]!,
  };
}

// ----- The close-up -------------------------------------------------------------

/** A crocodilian's organ up close, facing right, unplaced. */
export function drawClose(b: ReptileBuild): Element[] {
  return b.organ === "heart" ? heartOf(b) : palateOf(b);
}

/** Its anchors, facing right. */
export function closeAnchors(b: ReptileBuild): Record<string, Vec> {
  return b.organ === "heart" ? heartAnchors() : palateAnchors(b);
}

/** Its box, facing right: the same at any gape or shunt, so it never moves. */
export function closeBounds(
  b: ReptileBuild,
): readonly [number, number, number, number] {
  return b.organ === "heart" ? HEART_BOX : PALATE_BOX;
}
