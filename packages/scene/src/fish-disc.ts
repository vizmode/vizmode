/**
 * A ray: Fish's `"body": "disc"`, the flattened body of a stingray, a
 * skate or a guitarfish seen as it is drawn in a field guide, from
 * above or from below (notebooks/assets.md, "Cartilaginous fish").
 *
 * A ray's pectoral fins are joined to its head and its body in one flat
 * disc, so its outline is the disc's: a snout, the front margins out to
 * the wingtips, and the back margins curving in to the tail's root,
 * the pelvic fins showing behind them. The tail is a whip, and may
 * carry a sting near its root. From above are the eyes, raised on the
 * head, and behind each a spiracle, the opening a ray breathes in by
 * while it lies on the bottom. From below are what the field guide
 * shows of its underside: the nostrils, the mouth across it, the five
 * pairs of gill slits, the cloaca between the pelvic fins, and the
 * pores of the ampullae of Lorenzini over the snout.
 *
 * A ray swims by waves running back along its wings. Seen from above,
 * a wave is a band of light and shade travelling to the tail, and the
 * margins draw in a little where the wing tips up or down; `swim`
 * counts waves, as it counts a shark's tailbeats, the disc flat on
 * whole numbers. One that flies, `winged`, as a manta does, beats its
 * pointed wings up and down instead, and from above they shorten as they
 * rise and as they fall. Fleeing, the waves are deeper; alert, the tail rises
 * over the back, shortened as it is seen end on, and feeding, the
 * mouth opens.
 *
 * Its scale is a profile fish's: the disc is as long as a fish's body,
 * snout at +x, the tail running back along -x.
 *
 * Of each pair, the part keyed without a number is the ray's right one
 * and the one keyed 2 its left, from above and from below alike, so a
 * key names the same fin, eye or slit however the ray is turned: facing
 * right, the right side lies at -y from above and at +y from below.
 * Its anchors name the right side's too.
 */

import { painted, tonesOf, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, curve, group, mix, path, polygon } from "./draw.ts";
import type { FishBuild } from "./fish.ts";
import type { Vec } from "./geometry.ts";
import { fading, linear } from "./gradient.ts";
import { clamp, cycle, lerp } from "./kit.ts";
import { drawnKeys, unseenIn } from "./unseen.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const PEN = 0.016;
const DARK = "#1d1512";
const SCLERA = "#fbfaf7";
const GAPE = "#3d1a1e";
/** A sting's bone, pale whatever the ray's color. */
const BONE = "#ddd3bc";

/** A disc's length, snout to the tail's root, at proportions 1. */
const DISC = 1.3;

/** Points along a quadratic Bézier, its start left out. */
function quad(a: Vec, c: Vec, z: Vec, n = 8): Vec[] {
  const out: Vec[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n;
    const u = 1 - t;
    out.push([
      u * u * a[0] + 2 * u * t * c[0] + t * t * z[0],
      u * u * a[1] + 2 * u * t * c[1] + t * t * z[1],
    ]);
  }
  return out;
}

/** A band of width `w(s)`, s from 0 to 1, either side of a polyline. */
function tube(pts: readonly Vec[], w: (s: number) => number): Vec[] {
  const left: Vec[] = [];
  const right: Vec[] = [];
  const n = pts.length - 1;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const z = pts[Math.min(n, i + 1)]!;
    const dx = z[0] - a[0];
    const dy = z[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    const h = w(i / n);
    left.push([p[0] - (dy / d) * h, p[1] + (dx / d) * h]);
    right.push([p[0] + (dy / d) * h, p[1] - (dx / d) * h]);
  });
  return [...left, ...right.reverse()];
}

/** An oval about `c`, `rx` along x and `ry` across. */
function oval(c: Vec, rx: number, ry: number, n = 20): Vec[] {
  return Array.from({ length: n }, (_, i) => {
    const u = (2 * Math.PI * i) / n;
    return [c[0] + rx * libm.cos(u), c[1] + ry * libm.sin(u)] as Vec;
  });
}

const mirror = (pts: readonly Vec[]): Vec[] =>
  pts.map(([x, y]): Vec => [x, -y]);

/** What the moods and counts ask of the disc, at this moment. */
interface DiscMotion {
  /** The swim's phase, 0 to 1, at rest on whole waves. */
  readonly phase: number;
  /** How deep the waves on the wings are, 0 at rest. */
  readonly wave: number;
  /** How far the tail rises over the back, 0 to 1. */
  readonly raise: number;
  readonly open: number;
}

function motionOf(b: FishBuild): DiscMotion {
  const { alert, flee, feed } = b.feeling;
  const phase = cycle(b.swim).phase;
  const bite = b.gulp === 0 ? 0 : libm.sin(Math.PI * cycle(b.gulp).phase);
  return {
    phase,
    wave: phase === 0 ? 0 : libm.sin(Math.PI * phase) * (1 + 0.6 * flee),
    raise: clamp(alert),
    open: clamp(b.open ?? 0.85 * feed + (feed > 0 ? 0.15 : 1) * bite),
  };
}

/** The disc's frame: its length, half-width and where its snout is. */
interface Frame {
  readonly L: number;
  readonly half: number;
  readonly x0: number;
  /** The disc's back, where the tail's root is. */
  readonly xr: number;
}

function frameOf(b: FishBuild): Frame {
  const L = DISC * b.q.length;
  // A southern stingray's disc is 1.2 times as broad as it is long (ADW).
  const half = (b.winged ? 1.12 : 0.6) * L * b.q.depth;
  const x0 = 0.5 * L;
  return { L, half, x0, xr: x0 - L };
}

/** The disc's upper half, snout to the tail's root, at rest. */
function halfOutline(f: Frame): Vec[] {
  const { L, half, x0, xr } = f;
  const a: Vec = [x0 - 0.06 * L, 0.08 * L];
  const z: Vec = [x0 - 0.42 * L, 0.96 * half];
  const d: Vec = [z[0] - a[0], z[1] - a[1]];
  const n = Math.hypot(d[0], d[1]);
  const m: Vec = [
    (a[0] + z[0]) / 2 + (0.03 * L * d[1]) / n,
    (a[1] + z[1]) / 2 - (0.03 * L * d[0]) / n,
  ];
  const corner: Vec = [x0 - 0.48 * L, 0.96 * half];
  const rear: Vec = [xr + 0.05 * L, 0.17 * half];
  const root: Vec = [xr - 0.01 * L, 0.05 * half];
  return [
    [x0, 0],
    ...quad([x0, 0], [x0 - 0.015 * L, 0.045 * L], a, 4),
    ...quad(a, m, z, 10),
    ...quad(z, [x0 - 0.45 * L, half], corner, 4),
    ...quad(corner, [x0 - 0.8 * L, 0.66 * half], rear, 14),
    ...quad(rear, [xr + 0.005 * L, 0.1 * half], root, 4),
    [xr - 0.01 * L, 0],
  ];
}

/**
 * The same of a ray that flies: a broad head squared off in front, and
 * long wings swept back to points.
 */
function wingedHalf(f: Frame): Vec[] {
  const { L, half, x0, xr } = f;
  const corner: Vec = [x0 - 0.03 * L, 0.18 * L];
  const tip: Vec = [x0 - 0.66 * L, half];
  const root: Vec = [xr - 0.01 * L, 0.035 * L];
  const rear: Vec = [xr + 0.08 * L, 0.2 * L];
  return [
    [x0, 0],
    ...quad([x0, 0], [x0, 0.15 * L], corner, 6),
    ...quad(corner, [x0 - 0.11 * L, 0.2 * L], [x0 - 0.17 * L, 0.29 * L], 6),
    ...quad([x0 - 0.17 * L, 0.29 * L], [x0 - 0.31 * L, 0.68 * half], tip, 20),
    ...quad(tip, [x0 - 0.6 * L, 0.5 * half], rear, 18),
    ...quad(rear, [xr + 0.005 * L, 0.14 * L], root, 5),
    [xr - 0.01 * L, 0],
  ];
}

/**
 * Whether its mouth is at the very front: a ray that flies has it there
 * unless told, and one on the bottom has it underneath whatever is said.
 */
const headOn = (b: FishBuild): boolean => b.winged && b.mouthAt === "front";

/** How far a ray that flies has its wings up, in degrees, down below none. */
const beatOf = (mo: DiscMotion): number =>
  mo.phase === 0 ? 0 : 48 * libm.sin(2 * Math.PI * mo.phase);

/**
 * One of the two fins on a manta's head, its left when `side` is 1:
 * rolled into a horn as it travels, and unrolled to feed, to turn the
 * water into its mouth.
 */
function cephalicFin(f: Frame, side: 1 | -1, open: number): Vec[] {
  const { L, x0 } = f;
  const base: Vec = [x0 - 0.05 * L, 0.165 * L];
  const tip: Vec = [x0 + 0.17 * L, lerp(0.135, 0.2, open) * L];
  const bow: Vec = [x0 + 0.08 * L, lerp(0.2, 0.235, open) * L];
  const line = [base, ...quad(base, bow, tip, 10)];
  const wide = lerp(0.022, 0.07, open) * L;
  return tube(
    line,
    (s) => wide * Math.sqrt(Math.max(0, 1 - s * s * s * s)) + 0.004 * L,
  ).map(([x, y]): Vec => [x, side * y]);
}

/** The half-width of the disc at x, from its upper half's outline. */
function widthAt(half: readonly Vec[], x: number): number {
  for (let i = 1; i < half.length; i++) {
    const [x1, y1] = half[i - 1]!;
    const [x2, y2] = half[i]!;
    if ((x <= x1 && x >= x2) || (x >= x1 && x <= x2)) {
      const k = x1 === x2 ? 0 : (x - x1) / (x2 - x1);
      return lerp(y1, y2, k);
    }
  }
  return 0;
}

/** The disc solved: every part's geometry, facing right. */
function solve(b: FishBuild) {
  const f = frameOf(b);
  const mo = motionOf(b);
  const { L, half, x0, xr } = f;
  const rest = b.winged ? wingedHalf(f) : halfOutline(f);
  const beat = (beatOf(mo) * Math.PI) / 180;
  // A wave on the wings: where it stands at a share u back along the
  // disc, its height growing out from the body.
  const arg = (u: number): number => 2 * Math.PI * (1.2 * u - 2 * mo.phase);
  const u = (x: number): number => (x0 - x) / L;
  // Where a wing tips up or down, its margin draws in, seen from above.
  const drawn = (p: Vec): Vec => {
    const s = Math.abs(p[1]) / half;
    if (b.winged) {
      const root = 0.2 * half;
      return mo.phase === 0 || Math.abs(p[1]) < root
        ? p
        : [
            p[0],
            Math.sign(p[1]) * (root + (Math.abs(p[1]) - root) * libm.cos(beat)),
          ];
    }
    if (mo.wave === 0 || s < 0.4) {
      return p;
    }
    const lift = 0.24 * mo.wave * libm.sin(arg(u(p[0])));
    const k = 1 / Math.sqrt(1 + lift * lift);
    const y = 0.4 * half + (Math.abs(p[1]) - 0.4 * half) * k;
    return [p[0], Math.sign(p[1]) * y];
  };
  const upper = rest.map(drawn);
  const outline = [...upper, ...mirror(upper).reverse().slice(1, -1)];
  // The tail: a whip from under the disc's back, swaying as the waves
  // pass, and shortened as it rises over the back.
  const rise = 50 * mo.raise;
  const T = 1.45 * L * b.q.tail * libm.cos((rise * Math.PI) / 180);
  const sway = mo.phase === 0 ? 0 : libm.sin(2 * Math.PI * mo.phase);
  const tailLine: Vec[] = Array.from({ length: 33 }, (_, i) => {
    const s = i / 32;
    const wag =
      0.07 * T * sway * s * s +
      0.015 * T * mo.wave * libm.sin(2 * Math.PI * (1.5 * s - 2 * mo.phase));
    return [xr + 0.06 * L - (T + 0.06 * L) * s, wag];
  });
  const tailW = (s: number): number =>
    0.042 * L * libm.pow(1 - s, 1.4) + 0.003 * L;
  const tail = tube(tailLine, tailW);
  const along = (s: number): Vec => {
    const i = Math.min(31, Math.floor(s * 32));
    const k = s * 32 - i;
    const a = tailLine[i]!;
    const z = tailLine[i + 1]!;
    return [lerp(a[0], z[0], k), lerp(a[1], z[1], k)];
  };
  // The pelvic fins, rounded lobes either side of the tail's root.
  const pelvic: Vec[] = [
    [xr + 0.08 * L, 0.04 * half],
    ...quad(
      [xr + 0.08 * L, 0.04 * half],
      [xr - 0.02 * L, 0.27 * half],
      [xr - 0.11 * L, 0.16 * half],
      8,
    ),
    ...quad(
      [xr - 0.11 * L, 0.16 * half],
      [xr - 0.15 * L, 0.06 * half],
      [xr - 0.09 * L, 0.03 * half],
      6,
    ),
  ];
  const s = b.q.pelvic;
  const scaled = (pts: readonly Vec[]): Vec[] =>
    pts.map(([x, y]): Vec => [xr + 0.08 * L + (x - xr - 0.08 * L) * s, y * s]);
  const eye: Vec = b.winged
    ? [x0 - 0.075 * L, 0.19 * L]
    : [x0 - 0.25 * L, 0.07 * 2 * half];
  const eyeR = clamp(0.024 * L * b.q.eye, 0.008, 0.2);
  const spiracle: Vec = [
    eye[0] - 0.07 * L,
    eye[1] + (b.winged ? -0.02 : 0.012) * L,
  ];
  const mouthX = x0 - (headOn(b) ? 0.035 : 0.27) * L;
  return {
    b,
    f,
    mo,
    rest,
    upper,
    outline,
    arg,
    u,
    tail,
    tailLine,
    tailW,
    along,
    tip: tailLine[32]!,
    drawn,
    pelvic: scaled(pelvic),
    eye,
    eyeR,
    spiracle,
    mouthX,
    wingtip: drawn(
      b.winged ? [x0 - 0.645 * L, 0.96 * half] : [x0 - 0.45 * L, 0.985 * half],
    ),
  };
}

type Solved = ReturnType<typeof solve>;

/** The waves on the wings, as bands of light and shade. */
function wavesOf(r: Solved, lit: string, shade: string): Element[] {
  const { f, mo, rest } = r;
  if (r.b.winged) {
    return beatsOf(r, lit, shade);
  }
  if (mo.wave === 0) {
    return [];
  }
  // Narrow strips across each wing, from the body out past the margin,
  // each as light or as dark as the wing's slope there.
  const cells: Element[] = [];
  const n = 40;
  const [s0, s1] = [0.34, 1.05];
  for (const side of [1, -1]) {
    for (let i = 0; i < n; i++) {
      const xa = lerp(f.x0 - 0.04 * f.L, f.xr, i / n);
      const xb = lerp(f.x0 - 0.04 * f.L, f.xr, (i + 1) / n);
      const v = mo.wave * libm.cos(r.arg(r.u((xa + xb) / 2)));
      // Every strip is drawn while it swims, however faint, so its
      // parts are the same from one moment to the next.
      const a = Math.min(0.5, Math.abs(v) * 0.42);
      const wa = widthAt(rest, xa);
      const wb = widthAt(rest, xb);
      cells.push(
        polygon(
          [
            [xa, side * s0 * wa],
            [xb, side * s0 * wb],
            [xb, side * s1 * wb],
            [xa, side * s1 * wa],
          ],
          {
            key: `w${side > 0 ? "n" : "f"}${i}`,
            fill: v > 0 ? lit : shade,
            stroke: null,
            opacity: a,
          },
        ),
      );
    }
  }
  return cells;
}

/** A beat of pointed wings, lit as they tip up and shaded as they fall. */
function beatsOf(r: Solved, lit: string, shade: string): Element[] {
  const { f, mo, upper } = r;
  if (mo.phase === 0) {
    return [];
  }
  const up = libm.sin(2 * Math.PI * mo.phase);
  const edge = upper.filter((p) => p[1] >= 0.2 * f.half);
  const wing: Vec[] = [
    ...edge,
    [edge[edge.length - 1]![0], 0.2 * f.half],
    [edge[0]![0], 0.2 * f.half],
  ];
  return ([1, -1] as const).map((side) =>
    polygon(side > 0 ? wing : mirror(wing), {
      key: `beat${side > 0 ? "n" : "f"}`,
      // Little at the body, which doesn't tip, and more out along it.
      fill: linear(
        [0, side * f.half],
        [0, side * 0.2 * f.half],
        fading(up > 0 ? lit : shade, 0.9 * Math.abs(up)),
      ),
      stroke: null,
    }),
  );
}

/** A manta's pale patches, one over each shoulder. */
function shouldersOf(r: Solved): Element[] {
  const { b, f } = r;
  const { L, x0 } = f;
  const patch = (
    [
      [x0 - 0.2 * L, 0.06 * L],
      [x0 - 0.15 * L, 0.2 * L],
      [x0 - 0.22 * L, 0.42 * L],
      [x0 - 0.35 * L, 0.6 * L],
      [x0 - 0.33 * L, 0.4 * L],
      [x0 - 0.36 * L, 0.24 * L],
      [x0 - 0.28 * L, 0.12 * L],
    ] as Vec[]
  ).map(r.drawn);
  return ([1, -1] as const).map((side) =>
    path(P.smooth(side > 0 ? patch : mirror(patch), true), {
      key: paired("shoulder", side, rightOf(b)),
      fill: b.colors.accent,
      stroke: null,
    }),
  );
}

/** The two fins on its head, for a ray that has them. */
function hornsOf(r: Solved, color: string): Element[] {
  if (!r.b.cephalicFins) {
    return [];
  }
  const fill = painted(r.b.outline);
  return ([1, -1] as const).map((side) =>
    path(P.smooth(cephalicFin(r.f, side, r.mo.open), true), {
      key: paired("cephalicFin", side, rightOf(r.b)),
      ...fill(color),
    }),
  );
}

/** Spots strewn over the disc, never on the eyes or spiracles. */
function spotsOf(r: Solved): Element[] {
  const { b, f, rest } = r;
  const n = b.marks;
  const R = 0.06 * Math.sqrt((f.L * f.half * 2) / n) * b.q.marks;
  const out: Element[] = [];
  for (let i = 0; out.length < n && i < n * 6; i++) {
    const u = (0.5 + i * 0.7548776662) % 1;
    const v = (0.5 + i * 0.569840291) % 1;
    const x = lerp(f.x0 - 0.1 * f.L, f.xr + 0.06 * f.L, u);
    const y = (2 * v - 1) * 0.82 * widthAt(rest, x);
    const near = [r.eye, r.spiracle].some(
      (p) => Math.hypot(x - p[0], Math.abs(y) - p[1]) < r.eyeR * 2.4 + R,
    );
    if (near) {
      continue;
    }
    out.push(
      circle(R, {
        key: `spot${out.length}`,
        at: [x, y],
        fill: b.colors.accent,
        stroke: null,
      }),
    );
  }
  return out;
}

function drawEye(r: Solved, key: string, at: Vec): Element {
  const { b, eyeR: R } = r;
  const iris = b.colors.iris;
  return group({ key, at }, [
    circle(R * 1.35, {
      key: "lid",
      fill: toned(b.colors.flank, 0.05),
      stroke: null,
    }),
    circle(R, { key: "iris", fill: iris, stroke: null }),
    circle(R * 0.55, { key: "pupil", fill: DARK, stroke: null }),
    circle(R * 0.2, {
      key: "glint",
      at: [R * 0.28, R * 0.28],
      fill: SCLERA,
      stroke: null,
    }),
  ]);
}

/**
 * The side of the drawing a ray's right side lies on, facing right:
 * below the middle from above, and above it from below.
 */
function rightOf(b: FishBuild): 1 | -1 {
  return b.view === "below" ? 1 : -1;
}

/** Of a pair, the right part's key, then the left's. */
function paired(key: string, side: number, right: number): string {
  return side === right ? key : `${key}2`;
}

/** The disc's parts from above. */
function above(r: Solved): Element[] {
  const { b, f } = r;
  const fill = painted(b.outline);
  const tones = tonesOf(b.colors.flank);
  const flank = tones.base;
  const finTones = tonesOf(b.colors.fins);
  const out: Element[] = [];
  out.push(
    path(P.polyline(r.tail, true), { key: "tail", ...fill(finTones.base) }),
  );
  for (const [side, pts] of [
    [1, r.pelvic],
    [-1, mirror(r.pelvic)],
  ] as const) {
    out.push(
      path(P.smooth(pts, true), {
        key: paired("pelvicFin", side, rightOf(b)),
        ...fill(finTones.base),
      }),
    );
  }
  if (b.dorsal === "single" || b.dorsal === "double") {
    const runs: [string, number, number][] =
      b.dorsal === "single"
        ? [["dorsalFin", 0.06, 0.15]]
        : [
            ["dorsalFin", 0.7, 0.78],
            ["dorsalFin2", 0.83, 0.9],
          ];
    for (const [key, s0, s1] of runs) {
      const line = Array.from({ length: 9 }, (_, i) =>
        r.along(lerp(s0, s1, i / 8)),
      );
      out.push(
        polygon(
          tube(
            line,
            (s) => 0.7 * r.tailW(lerp(s0, s1, s)) * libm.sin(Math.PI * s),
          ),
          { key, fill: toned(finTones.base, -0.08), stroke: null },
        ),
      );
    }
  }
  if (b.sting) {
    out.push(stingOf(r));
  }
  out.push(...hornsOf(r, finTones.base));
  const shape = P.polyline(r.outline, true);
  out.push(
    group({ key: "body" }, [
      path(shape, { key: "shape", ...fill(flank) }),
      ...wings(r, flank),
      group({ key: "colors", clip: shape }, [
        // The body under the disc, raised along its middle.
        path(
          P.smooth(
            oval([f.x0 - 0.52 * f.L, 0], 0.42 * f.L, 0.19 * f.half),
            true,
          ),
          { key: "raised", fill: toned(flank, 0.02), stroke: null },
        ),
        ...(b.markings === "spots" ? spotsOf(r) : []),
        ...(b.markings === "shoulders" ? shouldersOf(r) : []),
        ...wavesOf(r, tones.lit, tones.shade),
      ]),
    ]),
  );
  // The head: the eyes raised on it, a spiracle behind each.
  const head: Element[] = [
    path(
      P.smooth(oval([f.x0 - 0.2 * f.L, 0], 0.22 * f.L, 0.2 * f.half), true),
      { key: "shape", fill: flank, stroke: null, opacity: 0 },
    ),
  ];
  if (headOn(b)) {
    head.push(frontMouth(r, toned(flank, -0.12)));
  }
  for (const side of [1, -1]) {
    const sp: Vec = [r.spiracle[0], side * r.spiracle[1]];
    head.push(
      group({ key: paired("spiracle", side, rightOf(b)) }, [
        path(P.smooth(oval(sp, 0.034 * f.L, 0.02 * f.L), true), {
          key: "rim",
          fill: toned(flank, 0.06),
          stroke: null,
        }),
        path(P.smooth(oval(sp, 0.024 * f.L, 0.011 * f.L), true), {
          key: "opening",
          fill: mix(DARK, flank, 0.25),
          stroke: null,
        }),
      ]),
    );
    head.push(
      drawEye(r, paired("eye", side, rightOf(b)), [r.eye[0], side * r.eye[1]]),
    );
  }
  out.push(group({ key: "head" }, head));
  return out;
}

/**
 * The wings, the pectoral fins joined in the disc, for a label to name:
 * drawn over the disc in its own color, so they show only as the disc.
 */
function wings(r: Solved, fill: string): Element[] {
  const { f, upper } = r;
  const edge = upper.filter((p) => p[1] >= 0.4 * f.half);
  if (edge.length < 2) {
    return [];
  }
  const inner: Vec[] = [
    [edge[edge.length - 1]![0], 0.4 * f.half],
    [edge[0]![0], 0.4 * f.half],
  ];
  const wing = [...edge, ...inner];
  return [
    polygon(wing, {
      key: paired("pectoralFin", 1, rightOf(r.b)),
      fill,
      stroke: null,
    }),
    polygon(mirror(wing), {
      key: paired("pectoralFin", -1, rightOf(r.b)),
      fill,
      stroke: null,
    }),
  ];
}

/** The sting: a serrated blade on the tail, near its root, pointing back. */
function stingOf(r: Solved): Element {
  const { f } = r;
  const s0 = 0.18;
  const s1 = 0.33;
  const n = 7;
  const w = 0.016 * f.L;
  const edge = (side: number): Vec[] =>
    Array.from({ length: 2 * n + 1 }, (_, i) => {
      const s = lerp(s0, s1, i / (2 * n));
      const p = r.along(s);
      const taper = 1 - (i / (2 * n)) * 0.85;
      const tooth = i % 2 === 1 ? 1.45 : 1;
      return [p[0], p[1] + side * w * taper * tooth] as Vec;
    });
  const tipPt = r.along(s1 + 0.02);
  return polygon([...edge(1), tipPt, ...edge(-1).reverse()], {
    key: "sting",
    fill: BONE,
    stroke: null,
  });
}

/** A mouth across the very front of the head, wide and square. */
function frontMouth(r: Solved, ink: string): Element {
  const { b, f, mo } = r;
  const w = 0.155 * f.L * b.q.mouth;
  const x = (u: number): number => f.x0 - 0.012 * f.L * u * u * u * u;
  const n = 12;
  const at = (i: number): number => -1 + (2 * i) / n;
  // Open, its floor drops, and the dark inside shows behind the lip:
  // far from below, a little from above.
  const deep = (b.view === "below" ? 0.15 : 0.035) * f.L * mo.open;
  const lip = Array.from({ length: n + 1 }, (_, i): Vec => [
    x(at(i)) - 0.012 * f.L,
    at(i) * w,
  ]);
  const floor = Array.from({ length: n + 1 }, (_, i): Vec => {
    const u = at(i);
    return [
      x(u) - 0.012 * f.L - deep * Math.sqrt(Math.max(0, 1 - u * u * u * u)),
      u * w,
    ];
  });
  return group({ key: "mouth" }, [
    ...(mo.open > 0.02
      ? [
          polygon([...lip, ...floor.reverse()], {
            key: "gape",
            fill: GAPE,
            stroke: null,
          }),
        ]
      : []),
    curve(lip, {
      key: "lip",
      color: ink,
      width: 0,
      pen: PEN * 1.8,
      cap: "round",
    }),
  ]);
}

/** The disc's parts from below. */
function below(r: Solved): Element[] {
  const { b, f, mo } = r;
  const fill = painted(b.outline);
  const flank = tonesOf(b.colors.flank).base;
  const bellyTones = tonesOf(
    b.colors.belly ?? mix(b.colors.flank, "#f6f3ea", 0.6),
  );
  const belly = bellyTones.base;
  const ink = mix(belly, "#140f0c", 0.6);
  const rim = mix(belly, flank, 0.55);
  const out: Element[] = [];
  out.push(
    path(P.polyline(r.tail, true), {
      key: "tail",
      ...fill(mix(belly, flank, 0.35)),
    }),
  );
  for (const [side, pts] of [
    [1, r.pelvic],
    [-1, mirror(r.pelvic)],
  ] as const) {
    out.push(
      path(P.smooth(pts, true), {
        key: paired("pelvicFin", side, rightOf(b)),
        ...fill(belly),
      }),
    );
  }
  out.push(...hornsOf(r, mix(belly, flank, 0.75)));
  const shape = P.polyline(r.outline, true);
  // The underside is pale, its margin the back's color showing round it.
  const inset = r.outline.map(([x, y]): Vec => [
    f.x0 - 0.5 * f.L + (x - (f.x0 - 0.5 * f.L)) * 0.965,
    y * 0.955,
  ]);
  out.push(
    group({ key: "body" }, [
      path(shape, { key: "shape", ...fill(rim) }),
      ...wings(r, rim),
      group({ key: "colors", clip: shape }, [
        path(P.polyline(inset, true), {
          key: "underside",
          fill: belly,
          stroke: null,
        }),
        ...wavesOf(r, bellyTones.lit, bellyTones.shade),
      ]),
    ]),
  );
  // The nostrils, the mouth across behind them, and the gill slits in
  // two rows behind it.
  const mx = r.mouthX;
  const mw = 0.075 * f.L * b.q.mouth;
  const front = headOn(b);
  for (const side of [1, -1]) {
    const at: Vec = front
      ? [mx - 0.03 * f.L, side * 0.15 * f.L]
      : [mx + 0.055 * f.L, side * 0.06 * f.L];
    out.push(
      curve(
        [
          [at[0] + 0.022 * f.L, at[1] - side * 0.008 * f.L],
          [at[0], at[1]],
          [at[0] - 0.018 * f.L, at[1] + side * 0.012 * f.L],
        ],
        {
          key: paired("nostril", side, rightOf(b)),
          color: ink,
          width: 0,
          pen: PEN * 1.6,
          cap: "round",
        },
      ),
    );
  }
  const mouth: Element[] = [];
  if (mo.open > 0.02 && !front) {
    mouth.push(
      path(
        P.smooth(
          oval([mx - 0.012 * f.L * mo.open, 0], 0.03 * f.L * mo.open, mw),
          true,
        ),
        { key: "gape", fill: GAPE, stroke: null },
      ),
    );
  }
  mouth.push(
    curve(
      [
        [mx - 0.006 * f.L, mw],
        [mx + 0.012 * f.L, 0],
        [mx - 0.006 * f.L, -mw],
      ],
      { key: "lip", color: ink, width: 0, pen: PEN * 1.8, cap: "round" },
    ),
  );
  out.push(front ? frontMouth(r, ink) : group({ key: "mouth" }, mouth));
  for (const side of [1, -1]) {
    const slits: Element[] = [];
    for (let i = 0; i < 5; i++) {
      const x = mx - (front ? 0.16 + 0.045 * i : 0.09 + 0.045 * i) * f.L;
      const y = side * (front ? 0.16 - 0.012 * i : 0.2 - 0.014 * i) * f.L;
      const len = (front ? 0.11 - 0.008 * i : 0.05 - 0.004 * i) * f.L;
      slits.push(
        curve(
          [
            [x + 0.008 * f.L, y - side * len * 0.5],
            [x - 0.006 * f.L, y],
            [x + 0.004 * f.L, y + side * len * 0.5],
          ],
          {
            key: `slit${i}`,
            color: ink,
            width: 0,
            pen: PEN * 1.5,
            cap: "round",
          },
        ),
      );
    }
    out.push(group({ key: paired("gillSlits", side, rightOf(b)) }, slits));
  }
  out.push(
    path(
      P.smooth(oval([f.xr - 0.015 * f.L, 0], 0.025 * f.L, 0.011 * f.L), true),
      {
        key: "cloaca",
        fill: mix(ink, belly, 0.3),
        stroke: null,
      },
    ),
  );
  if (b.ampullae) {
    const pores: Element[] = [];
    for (let i = 0; pores.length < 34 && i < 120; i++) {
      const u = (0.5 + i * 0.7548776662) % 1;
      const v = (0.5 + i * 0.569840291) % 1;
      const x = lerp(f.x0 - 0.02 * f.L, mx - 0.02 * f.L, u);
      const y = (2 * v - 1) * 0.86 * widthAt(r.rest, x);
      if (
        (Math.abs(x - mx) < 0.02 * f.L && Math.abs(y) < mw * 1.1) ||
        (Math.abs(x - (mx + 0.055 * f.L)) < 0.03 * f.L &&
          Math.abs(Math.abs(y) - 0.06 * f.L) < 0.025 * f.L)
      ) {
        continue;
      }
      pores.push(
        circle(0.0045 * f.L, {
          key: `pore${pores.length}`,
          at: [x, y],
          fill: mix(ink, belly, 0.15),
          stroke: null,
        }),
      );
    }
    out.push(group({ key: "ampullae" }, pores));
  }
  return out;
}

/** A ray drawn, facing right, and the tilt its group turns it by. */
export function drawDisc(b: FishBuild): {
  readonly parts: Element[];
  readonly tilt: number;
} {
  const r = solve(b);
  return { parts: b.view === "below" ? below(r) : above(r), tilt: b.tilt };
}

/**
 * The anchors a view may hide, each with the keyed part it names: the
 * eyes, spiracles and sting on top, the mouth, gill slits and underside
 * below.
 */
const VIEWED: Readonly<Record<string, string>> = {
  eye: "eye",
  head: "head",
  spiracle: "spiracle",
  sting: "sting",
  mouth: "mouth",
  gills: "gillSlits",
  belly: "underside",
};

/** Which of the anchors a view may hide its drawing draws: those whose part it keys. */
function drawnOf(b: FishBuild, r: Solved): Set<string> {
  const keys = drawnKeys(b.view === "below" ? below(r) : above(r));
  return new Set(Object.keys(VIEWED).filter((a) => keys.has(VIEWED[a]!)));
}

/** The anchors the view hides now, each with the view that draws it. */
export function discAbsent(b: FishBuild): Record<string, string> {
  return unseenIn(
    Object.keys(VIEWED).filter((a) => a !== "sting" || b.sting),
    b.view,
    ["above", "below"] as const,
    (view) => drawnOf({ ...b, view }, solve({ ...b, view })),
  );
}

/** Where its anchors are, facing right: of those a view may hide, the ones it draws. */
export function discAnchors(b: FishBuild): Record<string, Vec> {
  const r = solve(b);
  const { f } = r;
  const right = (p: Vec): Vec => [p[0], rightOf(b) * Math.abs(p[1])];
  const drawn = drawnOf(b, r);
  const out: Record<string, Vec> = {
    nose: [f.x0, 0],
    mouth: [r.mouthX, 0],
    eye: right(r.eye),
    head: [f.x0 - 0.2 * f.L, 0],
    gills: right([
      r.mouthX - (headOn(b) ? 0.25 : 0.18) * f.L,
      (headOn(b) ? 0.14 : 0.18) * f.L,
    ]),
    pectoral: right(r.wingtip),
    tail: r.tip,
    belly: [f.x0 - 0.5 * f.L, 0],
    spiracle: right(r.spiracle),
    ...(b.sting ? { sting: r.along(0.26) } : {}),
  };
  for (const away of Object.keys(VIEWED).filter((a) => !drawn.has(a))) {
    delete out[away];
  }
  return out;
}

/** The layout box: the calm ray's, at rest, facing right. */
export function discBounds(b: FishBuild): [number, number, number, number] {
  const r = solve({
    ...b,
    feeling: { alert: 0, flee: 0, feed: 0 },
    swim: 0,
    gulp: 0,
    open: 0,
  });
  const pts = [
    ...r.outline,
    ...r.tail,
    ...r.pelvic,
    ...mirror(r.pelvic),
    ...(b.cephalicFins ? cephalicFin(r.f, 1, 1) : []),
  ];
  const pad = 0.04;
  return [
    Math.min(...pts.map((p) => p[0])) - pad,
    Math.min(...pts.map((p) => p[1])) - pad,
    Math.max(...pts.map((p) => p[0])) + pad,
    Math.max(...pts.map((p) => p[1])) + pad,
  ];
}
