/**
 * Scanner: a CT scanner and an MRI scanner side by side, each doing what
 * it does (notebooks/anatomy.md, "a CT scanner and an MRI scanner").
 *
 * CT is drawn end on, as the body goes into it: an X-ray tube and a row
 * of detectors across from it turn round the body together, and under
 * it what the detectors read at that angle, how much of each ray the
 * body took. "turn" turns them. MRI is drawn cut along its length, the
 * body lying in it: a magnet round the bore, the coils inside it, and
 * enlarged, a few of the body's protons, which line up with the field,
 * are tipped by a radio pulse, and give back a signal as they relax.
 * "spin" goes through those steps.
 *
 * The machines' sizes are judged, a unit about 30 centimeters. The
 * protons are a few standing for the body's billions, and the signal is
 * drawn slowed some ten million times.
 */

import { SILHOUETTE, silhouetteOf } from "./anatomy.ts";
import { lined, part } from "./cell-draw.ts";
import { TAU, dots, facets } from "./cell-geom.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, named, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Vec } from "./geometry.ts";
import { PALETTE as RESPONSE } from "./immune-response.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import { eased } from "./photosynthesis.ts";
import { hashed } from "./plant-geom.ts";
import { drawnKeys } from "./unseen.ts";

const HUES = {
  housing: "#d6d9de",
  rotor: "#aeb3bb",
  tube: "#5f6673",
  beam: "#f2c43d",
  detector: "#3f7fc4",
  body: "#dca088",
  spine: "#f1e7cc",
  table: "#8d939c",
  helium: "#bfdfee",
  coil: "#b8743a",
  gradient: "#e2a548",
  rf: "#4fae68",
  field: "#4f8fd6",
  proton: "#d24b3f",
  axis: RESPONSE.axis,
} as const;

// ----- Shapes -----------------------------------------------------------------------

/** A circle's outline, `n` points, counterclockwise, or clockwise when `back`. */
const round = (c: Vec, r: number, n = 96, back = false): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => {
    const a = ((back ? -1 : 1) * TAU * i) / n;
    return [c[0] + r * libm.cos(a), c[1] + r * libm.sin(a)];
  });
/** A ring, its hole left open. */
const ring = (c: Vec, r0: number, r1: number): Vec[][] => [
  round(c, r1),
  round(c, r0, 96, true),
];
const oval = (c: Vec, rx: number, ry: number, n = 72): Vec[] =>
  Array.from({ length: n }, (_, i): Vec => [
    c[0] + rx * libm.cos((TAU * i) / n),
    c[1] + ry * libm.sin((TAU * i) / n),
  ]);
const box = (x0: number, y0: number, x1: number, y1: number): Vec[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
/** A box with its corners rounded by `r`. */
const rounded = (
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  r: number,
): Vec[] =>
  [
    [x1 - r, y1 - r, 0],
    [x0 + r, y1 - r, 1],
    [x0 + r, y0 + r, 2],
    [x1 - r, y0 + r, 3],
  ].flatMap(([cx, cy, q]) =>
    Array.from({ length: 7 }, (_, i): Vec => {
      const a = (TAU / 4) * (q! + i / 6);
      return [cx! + r * libm.cos(a), cy! + r * libm.sin(a)];
    }),
  );
const at = (c: Vec, a: number, r: number): Vec => [
  c[0] + r * libm.cos(a),
  c[1] + r * libm.sin(a),
];
const lines = (
  ls: readonly (readonly Vec[])[],
  stroke: string,
  width: number,
  extra: Record<string, unknown> = {},
): Element =>
  path(
    ls.flatMap((l) => P.polyline(l)),
    { fill: null, stroke, width, cap: "round", join: "round", ...extra },
  );
/** An arrow's head, its tip at `tip`, pointing away from `from`. */
const tipOf = (from: Vec, tip: Vec, long: number): Vec[] => {
  const d = Math.hypot(tip[0] - from[0], tip[1] - from[1]) || 1;
  const [ux, uy] = [(tip[0] - from[0]) / d, (tip[1] - from[1]) / d];
  return [
    tip,
    [
      tip[0] - long * ux - 0.55 * long * uy,
      tip[1] - long * uy + 0.55 * long * ux,
    ],
    [
      tip[0] - long * ux + 0.55 * long * uy,
      tip[1] - long * uy - 0.55 * long * ux,
    ],
  ];
};
const label = (
  key: string,
  s: string,
  p: Vec,
  size = 0.26,
  align: "center" | "right" = "center",
) => text(s, { key, at: p, size, fill: HUES.axis, align });

// ----- CT ---------------------------------------------------------------------------

/** Where CT is, and its sizes: the bore 70 cm across, the tube 50 cm from the middle (judged). */
const CT: Vec = [-3.3, 0.7];
const HOUSING = 2.3;
const ROTOR = [1.28, 2.12] as const;
const BORE = 1.18;
const FOCUS = 1.5;
/** From the tube's focus to the detectors, and the fan's half angle. */
const REACH = 3.0;
const FAN = 0.72;
const DETECTORS = 28;

/** The body cut across, as the ray meets it: an abdomen and its spine (judged). */
const BODY = { c: [0, -0.1] as Vec, rx: 0.66, ry: 0.44 };
const SPINE = { c: [0, -0.33] as Vec, r: 0.11 };
const TABLE_TOP = -0.54;

/** How far a line from `p` along unit `u` runs through an oval centered at the origin of its frame. */
function through(p: Vec, u: Vec, c: Vec, rx: number, ry: number): number {
  const [px, py] = [(p[0] - c[0]) / rx, (p[1] - c[1]) / ry];
  const [ux, uy] = [u[0] / rx, u[1] / ry];
  const a = ux * ux + uy * uy;
  const b = 2 * (px * ux + py * uy);
  const k = px * px + py * py - 1;
  const disc = b * b - 4 * a * k;
  return disc <= 0 ? 0 : Math.sqrt(disc) / a;
}

/**
 * What each detector reads at a turn, from the first to the last: how
 * much of its ray the body took, soft tissue and bone, each by how far
 * the ray goes through it. Bone takes about twice what soft tissue does
 * for the same length (judged from their Hounsfield units).
 */
export function readings(turn: number): number[] {
  const a = TAU / 4 - TAU * turn;
  const focus = at([0, 0], a, FOCUS);
  return Array.from({ length: DETECTORS }, (_, i) => {
    const w = a + Math.PI + FAN * ((2 * i + 1) / DETECTORS - 1);
    const u: Vec = [libm.cos(w), libm.sin(w)];
    return (
      through(focus, u, BODY.c, BODY.rx, BODY.ry) +
      1.6 * through(focus, u, SPINE.c, SPINE.r, SPINE.r)
    );
  });
}

function ct(turn: number): { els: Element[]; anchors: Record<string, Vec> } {
  const o = CT;
  const rel = (p: Vec): Vec => [o[0] + p[0], o[1] + p[1]];
  const a = TAU / 4 - TAU * turn;
  const focus = at(o, a, FOCUS);
  const fanAt = (k: number, r: number): Vec =>
    at(focus, a + Math.PI + FAN * k, r);
  const arc = (r: number, n = 40) =>
    Array.from({ length: n + 1 }, (_, i) => fanAt((2 * i) / n - 1, r));
  const read = readings(turn);
  const most = 2 * BODY.rx + 1.6 * 2 * SPINE.r + 0.2;

  // The tube, a box across the ring at its angle.
  const tube = [
    [-0.28, -0.16],
    [0.28, -0.16],
    [0.28, 0.2],
    [-0.28, 0.2],
  ].map(([s, r]): Vec => {
    const c = at(o, a, FOCUS + 0.18 + r!);
    return [c[0] + s! * -libm.sin(a), c[1] + s! * libm.cos(a)];
  });
  const cells = Array.from({ length: DETECTORS }, (_, i) => {
    const [k0, k1] = [(2 * i) / DETECTORS - 1, (2 * i + 1.7) / DETECTORS - 1];
    return [
      fanAt(k0, REACH),
      fanAt(k1, REACH),
      fanAt(k1, REACH + 0.13),
      fanAt(k0, REACH + 0.13),
    ];
  });

  // What the detectors read, as a chart under the scanner.
  const [cx0, cx1, cy0, cy1] = [o[0] - 2.0, o[0] + 2.0, -2.75, -1.95];
  const chart = read.map((v, i): Vec => [
    lerp(cx0, cx1, (i + 0.5) / DETECTORS),
    cy0 + (cy1 - cy0) * clamp(v / most, 0, 1),
  ]);

  const els = [
    ...part("ctScanner", [
      facets(ring(o, BORE, HOUSING), HUES.housing, { key: "housing" }),
      ...part("gantry", [
        facets(ring(o, ROTOR[0], ROTOR[1]), HUES.rotor, { key: "rotor" }),
      ]),
      ...part("xrayBeam", [
        facets([[focus, ...arc(REACH)]], HUES.beam, {
          key: "fan",
          opacity: 0.3,
        }),
      ]),
      ...part("xrayTube", [
        facets([tube], HUES.tube, { key: "tube" }),
        dots([[...focus, 0.045]], HUES.beam, { key: "focus" }),
      ]),
      ...part("detectors", [facets(cells, HUES.detector, { key: "cells" })]),
      label("title", "CT: X-rays turning round the body", [
        o[0],
        o[1] + HOUSING + 0.3,
      ]),
    ]),
    ...part("ctPatient", [
      facets(
        [
          box(
            o[0] - 1.05,
            o[1] + TABLE_TOP - 0.12,
            o[0] + 1.05,
            o[1] + TABLE_TOP,
          ),
        ],
        HUES.table,
        {
          key: "table",
        },
      ),
      facets([oval(rel(BODY.c), BODY.rx, BODY.ry)], HUES.body, { key: "body" }),
      ...part("spine", [
        facets([round(rel(SPINE.c), SPINE.r, 40)], HUES.spine, { key: "bone" }),
      ]),
    ]),
    ...part("detectorReadings", [
      lines(
        [
          [
            [cx0, cy0],
            [cx1, cy0],
          ],
        ],
        HUES.axis,
        0.02,
        { key: "axis" },
      ),
      facets([[[cx0, cy0], ...chart, [cx1, cy0]]], HUES.detector, {
        key: "read",
        opacity: 0.85,
      }),
      label(
        "title",
        "what the detectors read at this angle",
        [o[0], cy0 - 0.38],
        0.24,
      ),
    ]),
  ];
  return {
    els,
    anchors: {
      tubeFocus: focus,
      detectorMiddle: fanAt(0, REACH),
      ctBody: rel(BODY.c),
    },
  };
}

// ----- MRI --------------------------------------------------------------------------

/** Where MRI is, cut along its bore, and its layers out from the bore (judged). */
const MRI: Vec = [3.1, 0.7];
const HALF = 2.2;
const MAGNET = [1.28, 2.3] as const;
const GRADIENT = [1.12, 1.24] as const;
const RF = [0.98, 1.07] as const;

/** The protons enlarged, and the signal, under the scanner. */
const INSET = { c: [MRI[0] - 1.25, -2.4] as Vec, r: 0.82 };
const PROTONS: readonly Vec[] = [
  [-0.42, 0.38],
  [0.12, 0.47],
  [-0.55, -0.12],
  [-0.05, 0.02],
  [0.44, 0.12],
  [-0.3, -0.48],
  [0.24, -0.4],
];
const ARROW = 0.36;
const TRACE = { x0: MRI[0] - 0.2, x1: MRI[0] + 2.2, y: -2.4 };

/** How fast the protons relax, of the step from tipped to relaxed: back along the field (T1), and out of step across it (T2). */
export const T1 = 2.4;
export const T2 = 6;

/** The steps of "spin". */
export const SPIN = { field: 1, tipped: 2, relaxed: 3 } as const;

/**
 * Each proton's arrow at a step, as an angle from the field (radians)
 * and a length (of the full arrow). Out of the field, every way; in it,
 * lined up, each turning on a cone round the field; tipped across it by
 * the pulse, all in step; then falling out of step across it, which ends
 * the signal (T2), and more slowly growing back along the field (T1). In
 * tissue T1 is some ten times T2; drawn, it is two and a half.
 */
export function arrowOf(
  i: number,
  spin: number,
): { angle: number; long: number } {
  const loose = TAU * hashed(i + 1, 71);
  const cone = 0.35 * libm.cos(TAU * hashed(i + 1, 72));
  if (spin <= SPIN.field) {
    const e = eased(spin, 0, SPIN.field);
    const from = loose > Math.PI ? loose - TAU : loose;
    return { angle: lerp(from, cone, e), long: 1 };
  }
  if (spin <= SPIN.tipped) {
    const e = eased(spin, SPIN.field, SPIN.tipped);
    return { angle: lerp(cone, Math.PI / 2, e), long: 1 };
  }
  const t = clamp(spin - SPIN.tipped, 0, 1);
  // Out of step across the field, fast, and back along it, slowly.
  const along = 1 - libm.exp(-T1 * t);
  const across =
    libm.exp(-T2 * t) * libm.cos((0.7 + 2.4 * hashed(i + 1, 73)) * 6 * t);
  return {
    angle: libm.atan2(across, along) + cone * t,
    long: Math.max(0.55, Math.hypot(along, across)),
  };
}

/** The signal the coil picks up, as the protons fall out of step (from the tipped step to the relaxed). */
export const signalAt = (t: number): number =>
  libm.exp(-T2 * t) * libm.sin(TAU * 7 * t);

function mri(spin: number): { els: Element[]; anchors: Record<string, Vec> } {
  const o = MRI;
  const both = (y0: number, y1: number, x: number): Vec[][] => [
    box(o[0] - x, o[1] + y0, o[0] + x, o[1] + y1),
    box(o[0] - x, o[1] - y1, o[0] + x, o[1] - y0),
  ];
  const coils = [-1.75, -1.05, -0.35, 0.35, 1.05, 1.75].flatMap((x, k) => {
    const w = k === 0 || k === 5 ? 0.3 : 0.22;
    return [1, -1].map((s) =>
      box(o[0] + x - w / 2, o[1] + s * 1.62, o[0] + x + w / 2, o[1] + s * 1.96),
    );
  });

  // The body lying in the bore, its head in the middle (judged).
  const y0 = o[1] - 0.72;
  const torso = rounded(o[0] - 1.55, y0, o[0] + 0.7, y0 + 0.62, 0.24);
  const legs = rounded(o[0] - 3.05, y0, o[0] - 1.3, y0 + 0.4, 0.17);
  const neck = box(o[0] + 0.6, y0 + 0.16, o[0] + 0.95, y0 + 0.42);
  const skull = oval([o[0] + 1.2, y0 + 0.3], 0.3, 0.3);
  const fieldLines = [-0.55, 0.62, 0.84].map((dy): Vec[] => [
    [o[0] - 1.9, o[1] + dy],
    [o[0] + 1.9, o[1] + dy],
  ]);

  // The protons, enlarged from a spot in the body.
  const spot: Vec = [o[0] - 0.4, y0 + 0.32];
  const ic = INSET.c;
  const arrows = PROTONS.map((p, i) => {
    const { angle, long } = arrowOf(i, spin);
    const from: Vec = [ic[0] + p[0], ic[1] + p[1]];
    const tip: Vec = at(from, angle, ARROW * long);
    return { from, tip };
  });

  // The radio pulse, out of the coil into the body as the protons tip;
  // their signal, back to the coil as they relax.
  const t = clamp(spin - SPIN.tipped, 0, 1);
  const pulse = spin > SPIN.field && spin < SPIN.tipped;
  const giving = spin > SPIN.tipped && t < 0.9;
  const squiggle = (x: number, ya: number, yb: number, amp: number): Vec[] =>
    Array.from({ length: 41 }, (_, i): Vec => [
      x + amp * libm.sin((TAU * 3 * i) / 40),
      lerp(ya, yb, i / 40),
    ]);
  const rfIn = o[1] + RF[0] - 0.04;
  const wave = (from: number, to: number): Vec[] =>
    Array.from({ length: 121 }, (_, i): Vec => {
      const u = lerp(from, to, i / 120);
      return [lerp(TRACE.x0, TRACE.x1, u), TRACE.y + 0.55 * signalAt(u)];
    });

  const els = [
    ...part("mriScanner", [
      ...part("magnet", [
        facets(
          both(MAGNET[0], MAGNET[1], HALF).map((l) =>
            rounded(
              Math.min(...l.map((p) => p[0])),
              Math.min(...l.map((p) => p[1])),
              Math.max(...l.map((p) => p[0])),
              Math.max(...l.map((p) => p[1])),
              0.14,
            ),
          ),
          HUES.housing,
          { key: "cryostat" },
        ),
        ...part("liquidHelium", [
          facets(
            both(MAGNET[0] + 0.16, MAGNET[1] - 0.16, HALF - 0.16),
            HUES.helium,
            { key: "helium" },
          ),
        ]),
        ...part("magnetCoils", [facets(coils, HUES.coil, { key: "windings" })]),
      ]),
      ...part("gradientCoils", [
        facets(both(GRADIENT[0], GRADIENT[1], HALF - 0.25), HUES.gradient, {
          key: "coils",
        }),
      ]),
      ...part("rfCoil", [
        facets(both(RF[0], RF[1], 1.45), HUES.rf, { key: "coil" }),
      ]),
      ...part("magneticField", [
        lines(fieldLines, HUES.field, 0.025, {
          key: "lines",
          dash: [0.12, 0.1],
          opacity: 0.8,
        }),
        facets(
          fieldLines.map((l) => tipOf(l[0]!, l[1]!, 0.16)),
          HUES.field,
          { key: "heads" },
        ),
      ]),
      label("title", "MRI: a magnet, and radio waves", [
        o[0],
        o[1] + MAGNET[1] + 0.3,
      ]),
    ]),
    ...part("mriPatient", [
      facets([box(o[0] - 3.15, y0 - 0.1, o[0] + 1.75, y0)], HUES.table, {
        key: "table",
      }),
      facets([legs, torso, neck, skull], HUES.body, { key: "body" }),
    ]),
    ...(pulse
      ? part(
          "radioPulse",
          [
            lines(
              [squiggle(o[0] - 0.4, rfIn, spot[1] + 0.12, 0.07)],
              HUES.rf,
              0.035,
              { key: "wave" },
            ),
          ],
          Math.min(1, 4 * Math.min(spin - SPIN.field, SPIN.tipped - spin)),
        )
      : []),
    ...part("protons", [
      facets([round(ic, INSET.r)], HUES.housing, {
        key: "lens",
        opacity: 0.25,
      }),
      lines(
        [[spot, at(ic, libm.atan2(spot[1] - ic[1], spot[0] - ic[0]), INSET.r)]],
        HUES.axis,
        0.018,
        { key: "from" },
      ),
      lines(
        arrows.map(({ from, tip }) => [from, tip]),
        HUES.proton,
        0.035,
        { key: "arrows" },
      ),
      facets(
        arrows.map(({ from, tip }) => tipOf(from, tip, 0.1)),
        HUES.proton,
        { key: "heads" },
      ),
      dots(
        arrows.map(({ from }) => [...from, 0.055] as [number, number, number]),
        HUES.proton,
        { key: "dots" },
      ),
      lines(
        [
          [
            [ic[0] - 0.35, ic[1] - INSET.r - 0.2],
            [ic[0] + 0.25, ic[1] - INSET.r - 0.2],
          ],
        ],
        HUES.field,
        0.025,
        { key: "field" },
      ),
      facets(
        [
          tipOf(
            [ic[0] - 0.35, ic[1] - INSET.r - 0.2],
            [ic[0] + 0.35, ic[1] - INSET.r - 0.2],
            0.13,
          ),
        ],
        HUES.field,
        { key: "fieldHead" },
      ),
      label(
        "title",
        "protons, enlarged",
        [ic[0] - INSET.r - 0.12, ic[1]],
        0.24,
        "right",
      ),
    ]),
    ...part("mriSignal", [
      lines(
        [
          [
            [TRACE.x0, TRACE.y],
            [TRACE.x1, TRACE.y],
          ],
        ],
        HUES.axis,
        0.015,
        { key: "axis", opacity: 0.6 },
      ),
      lines([wave(0, 1)], HUES.rf, 0.028, { key: "whole", opacity: 0.25 }),
      ...(spin > SPIN.tipped
        ? [lines([wave(0, Math.max(t, 0.01))], HUES.rf, 0.03, { key: "soFar" })]
        : []),
      ...(giving
        ? [
            lines(
              [squiggle(o[0] + 0.25, spot[1] + 0.12, rfIn, 0.07)],
              HUES.rf,
              0.035,
              { key: "back", opacity: 1 - t },
            ),
          ]
        : []),
      label(
        "title",
        "the signal they give back",
        [TRACE.x1, TRACE.y - 0.82],
        0.24,
        "right",
      ),
    ]),
  ];
  return {
    els,
    anchors: {
      protonSpot: spot,
      magnetTop: [o[0], o[1] + (MAGNET[0] + MAGNET[1]) / 2],
      mriBody: [o[0] - 0.4, y0 + 0.3],
    },
  };
}

// ----- The drawing ------------------------------------------------------------------

export type Shown = "both" | "ct" | "mri";

export interface ScannerBuild {
  readonly show: Shown;
  /** CT's tube and detectors, in turns. */
  readonly turn: number;
  /** MRI's protons: 0 out of the field, 1 lined up, 2 tipped, 3 relaxed. */
  readonly spin: number;
  readonly outline?: string | undefined;
}

function drawing(b: ScannerBuild): {
  els: Element[];
  anchors: Record<string, Vec>;
} {
  const parts = [
    ...(b.show === "mri" ? [] : [ct(b.turn)]),
    ...(b.show === "ct" ? [] : [mri(b.spin)]),
  ];
  return {
    els: parts.flatMap((p) => p.els),
    anchors: Object.assign({}, ...parts.map((p) => p.anchors)) as Record<
      string,
      Vec
    >,
  };
}

/** The elements of these keys, wherever they are, drawn solid. */
const keyed = (els: readonly Element[], keys: readonly string[]): Element[] =>
  els.flatMap((e): Element[] =>
    keys.includes(e.key ?? "")
      ? [{ ...e, opacity: 1 }]
      : e.kind === "group"
        ? keyed(e.children, keys)
        : [],
  );

/** The whole, scaled and moved to stand in the view above the captions. */
const FIT = 0.92;
const TOP = MRI[1] + MAGNET[1] + 0.55;
const BOTTOM = -3.55;
const LIFT = (-FIT * (TOP + BOTTOM)) / 2;
const placed = ([x, y]: Vec): Vec => [FIT * x, FIT * y + LIFT];

export const drawScanner = (b: ScannerBuild): Element[] => [
  group(
    {
      key: "scanner",
      trueColor: true,
      scaleWidth: true,
      scale: FIT,
      at: [0, LIFT],
    },
    // The line goes round CT's ring, MRI's magnet and the protons' lens,
    // drawn whole, not round each coil and arrow inside them.
    lined(drawing(b).els, b.outline, ["ctScanner"], ["body"], (color) => [
      ...silhouetteOf(keyed(drawing(b).els, ["cryostat"]), color),
      // The lens is faint, so its line is a ring, not a ground under it.
      ...keyed(drawing(b).els, ["lens"]).flatMap((e): Element[] =>
        e.kind === "path"
          ? [
              {
                ...e,
                fill: null,
                stroke: color,
                width: 0,
                pen: 2 * SILHOUETTE,
                join: "round",
              },
            ]
          : [],
      ),
    ]),
  ),
];

export const SCANNER_BOUNDS: readonly [number, number, number, number] = [
  ...placed([CT[0] - HOUSING - 0.1, BOTTOM]),
  ...placed([MRI[0] + HALF + 0.15, TOP]),
];

// ----- The component ----------------------------------------------------------------

const props = z.object({
  /** A scanner by name (species.ts): its build, under the props given here. */
  asset: z.string().optional(),
  /** "both", side by side; or "ct" or "mri" alone, in its own place. */
  show: z.enum(["both", "ct", "mri"]).default("both"),
  /** CT's X-ray tube and detectors, turned round the body by this many turns. */
  turn: z.number().default(0),
  /** MRI's protons: 0 out of the field, every way; 1 lined up in it; 2 tipped by a radio pulse; 3 relaxed again, having given back their signal. */
  spin: z.number().default(1),
  outline: z.string().optional(),
});
type Props = z.infer<typeof props>;

function buildOf(p: Props): ScannerBuild {
  if (p.spin < 0 || p.spin > SPIN.relaxed) {
    throw new RenderError(
      `"spin" goes from 0, out of the field, to ${SPIN.relaxed}, relaxed, not ${p.spin}`,
      "spin",
    );
  }
  return {
    show: p.show,
    turn: p.turn,
    spin: p.spin,
    outline: p.outline === undefined ? undefined : named(p.outline, {}),
  };
}

export const Scanner = component({
  describe:
    "A CT scanner and an MRI scanner side by side. CT end on: an X-ray tube and detectors across from it turning round the body, and what the detectors read at each angle. MRI cut along its length: the magnet, cooled by liquid helium, its gradient and radio-frequency coils, and the body's protons enlarged, lining up with the field, tipped by a radio pulse, and giving back a signal as they relax.",
  props,
  presets: "asset",
  render: (p: Props) => drawScanner(buildOf(p)),
  anchors: (p: Props) =>
    Object.fromEntries(
      Object.entries(drawing(buildOf(p)).anchors).map(([k, q]) => [
        k,
        placed(q),
      ]),
    ),
  absent: (p: Props): Record<string, string> => {
    const drawn = drawnKeys(drawing(buildOf(p)).els);
    const ct = `CT is left out: give "show": "both" or "ct"`;
    const mr = `MRI is left out: give "show": "both" or "mri"`;
    const why: Record<string, string> = {
      ctScanner: ct,
      xrayTube: ct,
      xrayBeam: ct,
      detectors: ct,
      detectorReadings: ct,
      mriScanner: mr,
      magnet: mr,
      protons: mr,
      mriSignal: mr,
      radioPulse:
        p.show === "ct"
          ? mr
          : `the pulse is drawn only as "spin" goes from ${SPIN.field} to ${SPIN.tipped}`,
    };
    return Object.fromEntries(
      Object.entries(why).filter(([k]) => !drawn.has(k)),
    );
  },
  bounds: () => SCANNER_BOUNDS,
});
