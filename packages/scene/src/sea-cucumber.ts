/**
 * The sea cucumber, Echinoderm's fourth form (notebooks/assets.md, "Sea
 * cucumber"). It is a sea star drawn out along the axis from its mouth
 * to its anus: the five ambulacra run the body's length from the mouth
 * at the front to the anus at the back, three on the underside (the
 * trivium) and two on the back (the bivium), and the animal lies on its
 * side, its mouth ahead. Along each ambulacrum run the tube feet; on
 * a sea cucumber with a sole, those of the trivium walk and those of the
 * bivium are papillae. Round the mouth, tube feet grown into feeding
 * tentacles: branched, held out into the current to catch what drifts
 * by (dendritic), or short and shield-tipped, shovelling the sediment
 * (peltate). Each is pushed into the mouth in turn and wiped clean.
 *
 * The body is a tube in 3D (tube.ts), its stations from the mouth to
 * the anus. When it eviscerates, the gut and the respiratory trees are
 * thrown out through the cloaca and the anus, or the front tears and
 * the tentacles, the pharynx and the gut go out through it; the animal
 * grows them again.
 *
 * Cut along its length (`section`), it is seen from the side through
 * its middle: the body wall over its ventral muscle band, radial canal
 * and nerve, the calcareous ring round the pharynx, the ring canal and
 * a Polian vesicle, the tentacles' ampullae, the gut looping three times
 * down the body to the cloaca, the respiratory trees branching from the
 * cloaca forward through the coelom, and the gonad's tufts on the dorsal
 * mesentery, its duct opening behind the tentacles.
 */

import { isDark, painted, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { group, mix, path, polygon as exactly } from "./draw.ts";
import type { EchinodermBuild, EchinodermState } from "./echinoderm.ts";
import type { Vec } from "./geometry.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";
import type {
  Camera,
  Drawn as Segment,
  SegmentStyle,
  Station,
  V3,
} from "./tube.ts";
import {
  add3,
  cross3,
  depthOf,
  drawOrder,
  drawSegments,
  facingAt,
  framed,
  norm3,
  project,
  scale3,
  strip,
  sub3,
  surface,
  tonerOf,
} from "./tube.ts";

/** The body's length at rest, mouth to anus. */
export const LENGTH = 4;
const STATIONS = 64;
/** How far a drawn outline may stray from its sampled points. */
const TOL = 0.004;
/** Degrees above the ground the side view looks from: judged, as one is photographed. */
export const CUCUMBER_ELEVATION = 18;
/** How far a crawl carries it, over its length, before it is set back. */
export const CUCUMBER_STRIDE = 0.05;
/** The ambulacra, in degrees round from the middle of the back toward the left: the bivium either side of it, the trivium below. */
const BIVIUM = [36, -36] as const;
const TRIVIUM = [108, 180, -108] as const;

const polygon = (
  pts: readonly Vec[],
  opts?: Parameters<typeof exactly>[1],
): ReturnType<typeof exactly> => exactly(P.simplifiedLoop(pts, TOL), opts);

/** What a drawing of a sea cucumber returns to Echinoderm. */
export interface CucumberDrawn {
  readonly els: Element[];
  readonly pts: Vec[];
  readonly anchors: Record<string, Vec>;
}

function cameraOf(b: EchinodermBuild): Camera {
  if (b.view === "above") {
    return { cos: 0, sin: 1 };
  }
  if (b.view === "below") {
    return { cos: 0, sin: -1 };
  }
  const e = (CUCUMBER_ELEVATION * Math.PI) / 180;
  return { cos: libm.cos(e), sin: libm.sin(e) };
}

const aboutZ = (p: V3, a: number): V3 => [
  p[0] * libm.cos(a) - p[1] * libm.sin(a),
  p[0] * libm.sin(a) + p[1] * libm.cos(a),
  p[2],
];

/** The pose's numbers: the body drawn in, its feet out, its counts. */
interface Pose {
  readonly L: number;
  readonly W: number;
  readonly H: number;
  /** How square its ends are: rounder drawn in. */
  readonly ends: number;
  /** How far the feet hold the body up. */
  readonly foot: number;
  readonly extend: number;
  readonly evisc: number;
  /** Ahead, from a crawl. */
  readonly carried: number;
  readonly crawl: number;
  readonly feed: number;
}

function poseOf(b: EchinodermBuild): Pose {
  const s: EchinodermState = b.state;
  // Drawn in, it shortens and fattens toward a ball; a sea cucumber
  // that has thrown out its gut is drawn in too.
  const c = clamp(s.contract + 0.45 * smoothstep(s.eviscerate));
  const L = LENGTH * (1 - 0.42 * c);
  const W = LENGTH * b.shape.width * (1 + 0.4 * c);
  const H = W * b.shape.height;
  const { phase } = cycle(b.crawl);
  return {
    L,
    W,
    H,
    ends: 2.6 - 0.7 * c,
    foot: b.shape.feet * LENGTH * (0.25 + 0.75 * s.feet),
    extend:
      s.extend *
      (1 -
        smoothstep(s.eviscerate / 0.4) * (b.eviscerates === "front" ? 1 : 0)),
    evisc: b.eviscerates === "none" ? 0 : s.eviscerate,
    carried: b.crawl === 0 ? 0 : CUCUMBER_STRIDE * LENGTH * phase,
    crawl: phase,
    feed: b.feed,
  };
}

/** The body's half width at u, 0 at the mouth to 1 at the anus, over W / 2: rounded at both ends. */
function widthAt(u: number, ends = 2.6): number {
  const x = Math.abs(2 * u - 1);
  return libm.pow(Math.max(0, 1 - libm.pow(x, ends)), 1 / ends);
}

interface Body {
  readonly cam: Camera;
  readonly pose: Pose;
  readonly st: Station[];
  /** Each station's place along the body, 0 at the mouth. */
  readonly us: number[];
  readonly heading: number;
}

/** The body in 3D, its mouth toward its heading, lying on its sole. */
function bodyOf(b: EchinodermBuild): Body {
  const cam = cameraOf(b);
  const pose = poseOf(b);
  const us: number[] = [];
  const pts: V3[] = [];
  const rx: number[] = [];
  const ry: number[] = [];
  const lift = (b.sole ? 0.15 : 0.3) * pose.foot;
  for (let i = 0; i <= STATIONS; i++) {
    const u = i / STATIONS;
    const w = Math.max(0.012, widthAt(u, pose.ends));
    us.push(u);
    rx.push((pose.W / 2) * w);
    ry.push((pose.H / 2) * w);
    // The center over the ground by its own half height, the back
    // curved a little where the body is deepest.
    const x = pose.L / 2 - u * pose.L + pose.carried;
    const z =
      pose.H / 2 + lift + (b.sole ? 0 : 0.04 * pose.H * widthAt(u, pose.ends));
    pts.push(aboutZ([x, 0, z], b.heading));
  }
  const st = framed(pts, rx, ry, Math.round(STATIONS / 2));
  return { cam, pose, st, us, heading: b.heading };
}

function stationAt(body: Body, u: number): Station {
  return body.st[Math.round(clamp(u) * STATIONS)]!;
}

/** The outward direction of the surface at theta on a station. */
function normalAt(x: Station, theta: number): V3 {
  const a = (theta * Math.PI) / 180;
  return norm3(
    add3(scale3(x.l, libm.sin(a) / x.rx), scale3(x.u, libm.cos(a) / x.ry)),
  );
}

// ----- Tube feet and papillae ----------------------------------------------------

interface Rod {
  readonly key: string;
  readonly base: V3;
  readonly tip: V3;
  readonly r0: number;
  readonly r1: number;
  /** Whether it stands on the side toward the viewer. */
  readonly near: boolean;
}

/**
 * The tube feet: down the trivium on a sea cucumber with a sole, in
 * three rows across it, else down all five ambulacra, each in a wide
 * row. A crawl steps them in waves running back along the body.
 */
function feetOf(b: EchinodermBuild, body: Body): Rod[] {
  const { pose, cam } = body;
  const rows: { theta: number; along: number }[] = [];
  if (b.sole) {
    // Three rows across the sole, the middle one the trivium's middle
    // ambulacrum's, the others the lateral ones' (Woo and others 2017).
    for (const [k, theta] of [150, 180, 210].entries()) {
      rows.push({ theta, along: k * 0.33 });
    }
  } else {
    for (const [k, r] of [...BIVIUM, ...TRIVIUM].entries()) {
      for (const d of [-9, 9]) {
        rows.push({ theta: r + d, along: k * 0.2 + (d > 0 ? 0.5 : 0) });
      }
    }
  }
  const n = b.sole ? 16 : 14;
  const out: Rod[] = [];
  for (const [j, row] of rows.entries()) {
    for (let i = 0; i < n; i++) {
      const u = 0.1 + (0.8 * (i + 0.5 * (row.along % 1))) / n;
      const x = stationAt(body, u);
      const base = surface(x, row.theta, 0.97);
      const out3 = normalAt(x, row.theta);
      // Feet under the body, within a foot's reach of the ground, stand
      // on it; the rest reach out.
      const down = out3[2] < -0.5 && base[2] < 1.5 * pose.foot;
      let len = pose.foot * (down ? 1 : 0.6);
      if (b.crawl !== 0) {
        // A wave of steps from the front back, each foot lifted and
        // set down ahead in its turn.
        const ph = (pose.crawl - u * 2 + 4) % 1;
        len *= 0.75 + 0.25 * libm.cos(2 * Math.PI * ph);
      }
      const tip = down
        ? [base[0] + 0.15 * len * x.t[0], base[1] + 0.15 * len * x.t[1], 0]
        : add3(base, scale3(out3, len));
      const dir = sub3(tip as V3, base);
      if (Math.hypot(...dir) < 1e-6) {
        continue;
      }
      out.push({
        key: `foot${j}_${i}`,
        base,
        tip: tip as V3,
        r0: 0.012 * LENGTH,
        r1: 0.009 * LENGTH,
        near: facingAt(cam, x, row.theta) > 0.05,
      });
    }
  }
  return out;
}

/**
 * Papillae: on a sea cucumber with a sole, the bivium's tube feet are
 * cones, large in two loose zigzag rows down the back and two along the
 * sole's edges (Woo and others 2017; Purcell and others 2012).
 */
function papillaeOf(b: EchinodermBuild, body: Body): Rod[] {
  if (!b.papillae) {
    return [];
  }
  const { cam } = body;
  const len0 = b.shape.papillae * LENGTH;
  const out: Rod[] = [];
  const rows = [
    ...BIVIUM.flatMap((r) => [
      { theta: r - 7, shift: 0, k: 1 },
      { theta: r + 7, shift: 0.5, k: 1 },
    ]),
    { theta: 98, shift: 0.25, k: 0.8 },
    { theta: -98, shift: 0.75, k: 0.8 },
  ];
  const n = 9;
  for (const [j, row] of rows.entries()) {
    for (let i = 0; i < n; i++) {
      const u = 0.12 + (0.76 * (i + row.shift)) / n;
      const x = stationAt(body, u);
      const base = surface(x, row.theta, 0.96);
      // Sizes vary by a fixed rule, as they do along a body.
      const len =
        len0 *
        row.k *
        (0.75 + 0.25 * libm.sin(i * 2.7 + j * 1.3)) *
        widthAt(u, body.pose.ends);
      out.push({
        key: `papilla${j}_${i}`,
        base,
        tip: add3(base, scale3(normalAt(x, row.theta), len)),
        r0: 0.45 * len,
        r1: 0,
        near: facingAt(cam, x, row.theta) > 0.05,
      });
    }
  }
  return out;
}

function drawRods(
  cam: Camera,
  rods: readonly Rod[],
  key: string,
  fill: string,
  tipFill: string | undefined,
  outline: string | undefined,
): Element | null {
  if (rods.length === 0) {
    return null;
  }
  const sorted = [...rods].sort(
    (a, z) => depthOf(cam, a.tip) - depthOf(cam, z.tip),
  );
  const els: Element[] = [];
  for (const r of sorted) {
    const a = project(cam, r.base);
    const z = project(cam, r.tip);
    const dx = z[0] - a[0];
    const dy = z[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    const nx = -dy / d;
    const ny = dx / d;
    if (r.r1 === 0) {
      // A cone: its base across, its point out.
      els.push(
        polygon(
          [
            [a[0] + nx * r.r0, a[1] + ny * r.r0],
            z,
            [a[0] - nx * r.r0, a[1] - ny * r.r0],
          ],
          { key: r.key, ...painted(outline)(fill) },
        ),
      );
      continue;
    }
    els.push(
      group({ key: r.key, container: false }, [
        polygon(
          [
            [a[0] + nx * r.r0, a[1] + ny * r.r0],
            [z[0] + nx * r.r1, z[1] + ny * r.r1],
            [z[0] - nx * r.r1, z[1] - ny * r.r1],
            [a[0] - nx * r.r0, a[1] - ny * r.r0],
          ],
          { key: "stem", ...painted(outline)(fill) },
        ),
        ...(tipFill === undefined
          ? []
          : [
              polygon(ovalAt(z, r.r1 * 1.5, r.r1 * 1.5), {
                key: "sucker",
                ...painted(outline)(tipFill),
              }),
            ]),
      ]),
    );
  }
  return group({ key }, els);
}

const ovalAt = (c: Vec, rx: number, ry: number, n = 10): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 2 * Math.PI;
    return [c[0] + rx * libm.cos(t), c[1] + ry * libm.sin(t)];
  });

// ----- The mouth and its tentacles ------------------------------------------------

interface Crown {
  /** The mouth's center. */
  readonly m: V3;
  /** Out of the mouth. */
  readonly n: V3;
  /** Across it, two ways. */
  readonly a: V3;
  readonly c: V3;
  /** The ring the tentacles stand on. */
  readonly r: number;
}

/**
 * The mouth: at the front's end, or under it on a sea cucumber with a
 * sole, its tentacles turned down to the sediment.
 */
function crownOf(b: EchinodermBuild, body: Body): Crown {
  const x0 = body.st[0]!;
  const x1 = stationAt(body, 0.06);
  const t = x0.t;
  const n = b.sole
    ? norm3(add3(scale3(t, 0.55), scale3(x1.u, -0.85)))
    : norm3(add3(scale3(t, 0.95), scale3(x1.u, 0.15)));
  const m = b.sole ? surface(x1, 180, 0.7) : add3(x0.p, scale3(t, 0.01));
  const a = norm3(cross3(n, [0, 0, 1]));
  const c = norm3(cross3(a, n));
  return { m, n, a, c, r: 0.32 * Math.min(x1.rx, x1.ry) + 0.04 * body.pose.W };
}

interface Tentacle {
  readonly i: number;
  /** The stalk, base to tip. */
  readonly stalk: V3[];
  /** Branches off the stalk, for a dendritic one. */
  readonly branches: V3[][];
  /** A peltate one's shield. */
  readonly shield?: V3;
  readonly depth: number;
}

function tentaclesOf(b: EchinodermBuild, body: Body): Tentacle[] {
  const { pose } = body;
  if (pose.extend < 0.04) {
    return [];
  }
  const k = crownOf(b, body);
  const n = b.tentacles;
  const reach = b.shape.tentacles * LENGTH * pose.extend;
  const active = pose.feed > 0 ? Math.floor(pose.feed) % n : -1;
  const into = pose.feed > 0 ? libm.sin(Math.PI * cycle(pose.feed).phase) : 0;
  const out: Tentacle[] = [];
  const dendritic = b.tentacleShape === "dendritic";
  for (let i = 0; i < n; i++) {
    // In pairs on a dendritic crown, five of them, a little apart.
    const phi =
      (2 * Math.PI * (dendritic ? Math.floor(i / 2) + (i % 2) * 0.32 : i)) /
      (dendritic ? n / 2 : n);
    const radial = add3(scale3(k.a, libm.cos(phi)), scale3(k.c, libm.sin(phi)));
    const base = add3(k.m, scale3(radial, k.r));
    const spread = ((dendritic ? 48 : 75) * Math.PI) / 180;
    const len = reach * (dendritic && i % 2 === 1 ? 0.8 : 1);
    const bend = i === active ? into : 0;
    const stalk: V3[] = [];
    for (let s = 0; s <= 6; s++) {
      const q = s / 6;
      // Out and curling back at the tip, or folded into the mouth.
      const open = add3(
        scale3(k.n, len * q * libm.cos(spread * (0.6 + 0.6 * q))),
        scale3(radial, len * q * libm.sin(spread * (0.6 + 0.6 * q))),
      );
      const fold = add3(
        scale3(k.n, 0.35 * len * libm.sin(Math.PI * q) + 0.02),
        scale3(radial, k.r * (1 - q) * 0.5 - k.r * q),
      );
      const p = add3(base, add3(scale3(open, 1 - bend), scale3(fold, bend)));
      stalk.push([p[0], p[1], Math.max(0.005, p[2])]);
    }
    const branches: V3[][] = [];
    if (dendritic) {
      // Branching twice, the crown a bush held into the current.
      for (let s = 2; s <= 6; s++) {
        const at = stalk[s]!;
        const prev = stalk[s - 1]!;
        const dir = norm3(sub3(at, prev));
        const side = norm3(cross3(dir, radial));
        const bl = 0.22 * len * (1 - 0.1 * s) * (1 - 0.7 * bend);
        for (const sd of [-1, 1]) {
          const tip = add3(
            at,
            add3(scale3(side, sd * bl), scale3(dir, 0.5 * bl)),
          );
          branches.push([at, tip]);
          for (const sd2 of [-1, 1]) {
            branches.push([
              tip,
              add3(
                tip,
                add3(scale3(radial, sd2 * 0.4 * bl), scale3(dir, 0.35 * bl)),
              ),
            ]);
          }
        }
      }
    }
    out.push({
      i,
      stalk,
      branches,
      ...(dendritic ? {} : { shield: stalk[6]! }),
      depth: depthOf(body.cam, stalk[3]!),
    });
  }
  return out.sort((a, z) => a.depth - z.depth);
}

function drawTentacles(
  b: EchinodermBuild,
  body: Body,
  ts: readonly Tentacle[],
  tone: (c: string, k: number) => string,
): Element | null {
  if (ts.length === 0) {
    return null;
  }
  const { cam } = body;
  const color = b.colors.oral;
  const w = 0.022 * LENGTH * (b.tentacleShape === "dendritic" ? 1 : 0.7);
  const els: Element[] = ts.map((t) => {
    const k = clamp(t.depth * 2, -0.6, 0.4);
    const c = tone(color, k);
    const parts: Element[] = [
      path(P.smooth(t.stalk.map((p) => project(cam, p))), {
        key: "stalk",
        color: c,
        width: w,
        cap: "round",
      }),
    ];
    if (t.branches.length > 0) {
      parts.push(
        path(
          t.branches.flatMap((br) =>
            P.polyline(br.map((p) => project(cam, p))),
          ),
          { key: "branches", color: c, width: w * 0.45, cap: "round" },
        ),
      );
    }
    if (t.shield !== undefined) {
      const s = project(cam, t.shield);
      parts.push(
        polygon(ovalAt(s, 1.8 * w, 1.2 * w), {
          key: "shield",
          ...painted(b.outline)(toned(c, -0.08)),
        }),
      );
    }
    return group({ key: `t${t.i}` }, parts);
  });
  return group({ key: "tentacles" }, els);
}

// ----- Evisceration ---------------------------------------------------------------

/**
 * What a sea cucumber throws out: from its anus, the gut trailing over
 * the ground and the two respiratory trees beside it; from the torn
 * front, the tentacles, pharynx and gut, and one respiratory tree.
 */
function viscera(
  b: EchinodermBuild,
  body: Body,
): { gut: V3[]; trees: V3[][][] } | null {
  const e = body.pose.evisc;
  if (e < 0.02) {
    return null;
  }
  const front = b.eviscerates === "front";
  const st = body.st;
  const end = front ? st[0]! : st[st.length - 1]!;
  const away = front ? end.t : scale3(end.t, -1);
  const across = norm3(cross3(away, [0, 0, 1]));
  const L = LENGTH * 0.7 * smoothstep(e);
  const gut: V3[] = [];
  for (let i = 0; i <= 40; i++) {
    const q = i / 40;
    // Out and down to the ground, then in loops over it, a tangle by
    // the opening it came through.
    const p = add3(
      end.p,
      add3(
        scale3(away, L * q),
        scale3(across, 0.2 * LENGTH * libm.sin(q * 11) * q),
      ),
    );
    gut.push([p[0], p[1], lerp(end.p[2], 0.02 * LENGTH, smoothstep(q / 0.25))]);
  }
  const trees: V3[][][] = [];
  for (const sd of front ? [1] : [1, -1]) {
    const branches: V3[][] = [];
    const root = gut[2]!;
    const tl = 0.55 * L;
    const trunkEnd = add3(
      root,
      add3(scale3(away, tl), scale3(across, sd * 0.18 * tl)),
    );
    const trunk: V3[] = [root, [trunkEnd[0], trunkEnd[1], 0.03 * LENGTH]];
    branches.push(trunk);
    for (let s = 1; s <= 5; s++) {
      const at = add3(root, scale3(sub3(trunk[1]!, root), s / 6));
      const bl = 0.2 * tl * (1 - 0.12 * s);
      for (const sd2 of [-1, 1]) {
        const tip = add3(
          at,
          add3(scale3(across, sd2 * bl), scale3(away, 0.5 * bl)),
        );
        branches.push([at, [tip[0], tip[1], 0.03 * LENGTH]]);
      }
    }
    trees.push(branches);
  }
  return { gut, trees };
}

// ----- The animal -------------------------------------------------------------------

export function drawCucumber(b: EchinodermBuild): CucumberDrawn {
  const body = bodyOf(b);
  const { cam, st, us } = body;
  const tone = tonerOf();
  const n = st.length;
  const items: Segment[] = [];
  for (let j = 0; j < n - 1; j++) {
    const a = st[j]!;
    const z = st[j + 1]!;
    items.push({
      index: j,
      a: project(cam, a.p),
      b: project(cam, z.p),
      r: Math.max(a.rx, a.ry, z.rx, z.ry),
      da: depthOf(cam, a.p),
      db: depthOf(cam, z.p),
      at: us[j]! * body.pose.L,
      reach: body.pose.W + body.pose.L / STATIONS,
    });
  }
  const { order, over } = drawOrder(items);
  const ground = depthOf(cam, [0, 0, body.pose.H / 2]);
  const toneAt = (p: V3): number =>
    clamp((depthOf(cam, p) - ground) / (0.3 * LENGTH), -1, 1);
  const pieces = b.sole ? [strip("sole", "sole", b.colors.oral, 128, 232)] : [];
  const styles: SegmentStyle[] = items.map((_, j) => ({
    part: "body",
    skin: b.colors.body,
    pieces,
    tone: toneAt(st[j]!.p),
  }));
  const segs = drawSegments(cam, st, styles, order, over, tone, b.outline, {
    tol: TOL,
  });
  const feet = feetOf(b, body);
  const pap = papillaeOf(b, body);
  const foot = b.colors.foot;
  const sucker = toned(foot, isDark(foot) ? 0.2 : -0.18);
  const papFill = toned(b.colors.body, isDark(b.colors.body) ? 0.1 : -0.06);
  const els: Element[] = [];
  const v = viscera(b, body);
  const gutColor = b.colors.stomach;
  const treeColor = mix(gutColor, "#f4efe6", 0.5);
  const drawViscera = (): Element[] => {
    if (v === null) {
      return [];
    }
    const w = 0.05 * LENGTH;
    return [
      group({ key: "respiratoryTrees" }, [
        path(
          v.trees.flatMap((t) =>
            t.flatMap((br) => P.polyline(br.map((p) => project(cam, p)))),
          ),
          { key: "branches", color: treeColor, width: 0.35 * w, cap: "round" },
        ),
      ]),
      path(P.smooth(v.gut.map((p) => project(cam, p))), {
        key: "gut",
        color: gutColor,
        width: w,
        cap: "round",
      }),
    ];
  };
  const above = b.view === "above";
  const back = feet.filter((f) => !f.near);
  const front = feet.filter((f) => f.near);
  const farPap = pap.filter((p) => !p.near);
  const nearPap = pap.filter((p) => p.near);
  // What stands on the far side is drawn before the body, what stands
  // on the near side after it, each under its own key.
  const farFeet = drawRods(cam, back, "tubeFeet", foot, sucker, b.outline);
  const farP = drawRods(cam, farPap, "papillae", papFill, undefined, b.outline);
  const under = [above ? null : farFeet, farP].filter(
    (e): e is Element => e !== null,
  );
  if (under.length > 0) {
    els.push(group({ key: "under" }, under));
  }
  els.push(...drawViscera());
  for (const j of order) {
    els.push(segs.get(j)!);
  }
  const nearFeet = drawRods(cam, front, "tubeFeet", foot, sucker, b.outline);
  const nearP = drawRods(
    cam,
    nearPap,
    "papillae",
    papFill,
    undefined,
    b.outline,
  );
  const above3 = [nearFeet, nearP].filter((e): e is Element => e !== null);
  if (above3.length > 0) {
    els.push(group({ key: "over" }, above3));
  }
  // The mouth, and the anus at the back's end.
  const k = crownOf(b, body);
  const ring = (c: V3, r: number): Vec[] =>
    Array.from({ length: 16 }, (_, i) => {
      const t = (i / 16) * 2 * Math.PI;
      return project(
        cam,
        add3(
          c,
          add3(scale3(k.a, r * libm.cos(t)), scale3(k.c, r * libm.sin(t))),
        ),
      );
    });
  const facesUs = (nrm: V3): boolean =>
    depthOf(cam, nrm) - depthOf(cam, [0, 0, 0]) > -0.05;
  const ts = tentaclesOf(b, body);
  const mouthOpen = 0.4 + 0.6 * body.pose.extend;
  const dark = toned(b.colors.body, -0.45);
  if (facesUs(k.n) && !(b.eviscerates === "front" && v !== null)) {
    els.push(
      polygon(ring(k.m, k.r * mouthOpen), {
        key: "mouth",
        ...painted(b.outline)(dark),
      }),
    );
  }
  const tail = st[n - 1]!;
  const anusN = scale3(tail.t, -1);
  if (facesUs(anusN)) {
    const a = add3(tail.p, scale3(anusN, -0.01));
    const r = 0.035 * body.pose.W;
    els.push(
      polygon(
        Array.from({ length: 12 }, (_, i) => {
          const t = (i / 12) * 2 * Math.PI;
          return project(
            cam,
            add3(
              a,
              add3(
                scale3(tail.l, r * libm.cos(t)),
                scale3(tail.u, r * libm.sin(t)),
              ),
            ),
          );
        }),
        { key: "anus", ...painted(b.outline)(dark) },
      ),
    );
  }
  const tent = drawTentacles(b, body, ts, tone);
  if (tent !== null) {
    els.push(tent);
  }
  // Points the box must hold, and the anchors.
  const pts: Vec[] = [];
  for (const x of st) {
    const c = project(cam, x.p);
    const R = Math.max(x.rx, x.ry);
    pts.push([c[0] - R, c[1] - R], [c[0] + R, c[1] + R]);
  }
  for (const r of [...feet, ...pap]) {
    pts.push(project(cam, r.tip));
  }
  for (const t of ts) {
    for (const p of [...t.stalk, ...t.branches.flat()]) {
      pts.push(project(cam, p));
    }
  }
  if (v !== null) {
    for (const p of [...v.gut, ...v.trees.flat(2)]) {
      pts.push(project(cam, p));
    }
  }
  const mid = stationAt(body, 0.5);
  const side = facingAt(cam, mid, -90) >= facingAt(cam, mid, 90) ? -1 : 1;
  const anchors: Record<string, Vec> = {
    center: project(cam, mid.p),
    body: project(cam, surface(mid, side * 60)),
    mouth: project(cam, k.m),
    anus: project(cam, tail.p),
    tubeFeet: project(
      cam,
      (front.length > 0 ? front : feet)[
        Math.floor((front.length || feet.length) / 2)
      ]?.tip ?? mid.p,
    ),
  };
  if (pap.length > 0) {
    anchors["papillae"] = project(cam, (nearPap[4] ?? pap[4]!).tip);
  }
  if (b.sole && !above) {
    anchors["sole"] = project(cam, surface(mid, side * 150));
  }
  if (ts.length > 0) {
    const t = ts.at(-1)!;
    anchors["tentacles"] = project(cam, t.stalk[4]!);
  }
  if (v !== null) {
    anchors["gut"] = project(cam, v.gut[30]!);
    anchors["respiratoryTrees"] = project(cam, v.trees[0]![0]![1]!);
  }
  return { els, pts, anchors };
}

/** The parts a sea cucumber draws at other moments but not now, each with when. */
export function cucumberAbsent(b: EchinodermBuild): Record<string, string> {
  if (b.section === "along") {
    return {};
  }
  const out: Record<string, string> = {};
  const pose = poseOf(b);
  if (b.sole && b.view === "above") {
    out["sole"] =
      `it is under the body, out of sight from above: it shows from the side or from "below"`;
    out["tubeFeet"] =
      `they walk on the sole, under the body, out of sight from above: they show from the side or from "below"`;
  }
  if (pose.extend < 0.04) {
    out["tentacles"] =
      b.eviscerates === "front" && pose.evisc > 0.02
        ? `the tentacles were thrown out with the gut through the torn front, and grow again: leave "eviscerate" out to draw them`
        : `the tentacles are drawn into the mouth now: they show with mood "calm" or "feeding", or as "extend" goes above 0`;
  }
  if (pose.evisc < 0.02) {
    const why =
      b.eviscerates === "none"
        ? `they are inside the body, and this sea cucumber is not drawn throwing them out ("eviscerates": "none"): cut it open with "section": "along" to show them`
        : `they are inside the body until it eviscerates: animate "eviscerate" from 0 to 1, or cut it open with "section": "along"`;
    out["gut"] = why;
    out["respiratoryTrees"] = why;
  }
  return out;
}

// ----- Cut along ---------------------------------------------------------------------

/**
 * The sea cucumber cut down its middle and seen square from the side,
 * mouth to the right: the body wall, and inside it the coelom with the
 * organs it holds, each a flat part, keyed and anchored.
 */
export function drawCucumberCut(b: EchinodermBuild): CucumberDrawn {
  const L = LENGTH;
  const W = L * b.shape.width;
  const H = W * b.shape.height;
  const flip = libm.cos(b.heading) < 0 ? -1 : 1;
  const at = (x: number, z: number): Vec => [flip * x, z];
  // The body's outline, its half height at each place along it.
  const n = 48;
  const half = (u: number) => (H / 2) * widthAt(u);
  const cz = H / 2 + 0.05 * W;
  const top: Vec[] = [];
  const bot: Vec[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const x = L / 2 - u * L;
    top.push(at(x, cz + half(u)));
    bot.push(at(x, cz - half(u)));
  }
  const wall = 0.075 * H;
  const inTop: Vec[] = [];
  const inBot: Vec[] = [];
  for (let i = 2; i <= n - 2; i++) {
    const u = i / n;
    const x = L / 2 - u * L;
    const h = Math.max(0, half(u) - wall);
    inTop.push(at(x, cz + h));
    inBot.push(at(x, cz - h));
  }
  const body = b.colors.body;
  const flesh = mix(body, "#f1e2d2", 0.55);
  const cavity = mix(body, "#fbf6ef", 0.8);
  const gutColor = b.colors.stomach;
  const ink = b.outline;
  const fill = painted(ink);
  const els: Element[] = [];
  const anchors: Record<string, Vec> = {};
  const name = (key: string, p: Vec): void => {
    anchors[key] = p;
  };
  els.push(
    polygon([...top, ...bot.toReversed()], { key: "bodyWall", ...fill(flesh) }),
  );
  name("bodyWall", at(0, cz + half(0.5) - wall / 2));
  els.push(
    polygon([...inTop, ...inBot.toReversed()], {
      key: "coelom",
      ...fill(cavity),
    }),
  );
  name("coelom", at(-0.1 * L, cz + 0.25 * H));
  // The skin's color on the outer edge, the cut showing its thickness.
  els.push(
    path(P.polyline([...top, ...bot.toReversed()], true), {
      key: "epidermis",
      color: body,
      width: 0.02 * H,
    }),
  );
  // The ventral radial muscle band, and inside it the radial canal and
  // nerve, running the length of the trivium's middle ambulacrum.
  const band = (dz: number, w: number, key: string, color: string): void => {
    const pts: Vec[] = [];
    for (let i = 4; i <= n - 4; i++) {
      const u = i / n;
      pts.push(at(L / 2 - u * L, cz - Math.max(0, half(u) - wall) + dz));
    }
    els.push(path(P.smooth(pts), { key, color, width: w, cap: "round" }));
    name(key, pts[Math.floor(pts.length * 0.6)]!);
  };
  band(-0.01 * H, 0.035 * H, "radialNerve", "#e9d8a6");
  band(-0.045 * H, 0.03 * H, "radialCanal", "#8fb6c9");
  band(0.035 * H, 0.06 * H, "muscleBand", mix(body, "#c96a5a", 0.5));
  // The mouth and pharynx in front, ringed by the calcareous ring and
  // the ring canal, the Polian vesicle hanging from it.
  const fx = L / 2 - 0.08 * L;
  const ph = 0.16 * H;
  els.push(
    polygon(
      [
        at(L / 2 - 0.05 * L, cz + 0.5 * ph),
        at(fx - 0.08 * L, cz + 0.35 * ph),
        at(fx - 0.08 * L, cz - 0.35 * ph),
        at(L / 2 - 0.05 * L, cz - 0.5 * ph),
      ],
      { key: "pharynx", ...fill(mix(gutColor, "#c98c7a", 0.4)) },
    ),
  );
  name("pharynx", at(fx - 0.02 * L, cz));
  for (const sd of [1, -1]) {
    els.push(
      polygon(ovalAt(at(fx, cz + sd * 0.62 * ph), 0.018 * L, 0.3 * ph), {
        key: sd > 0 ? "calcareousRing" : "calcareousRingLow",
        ...fill("#efe9dc"),
      }),
    );
  }
  name("calcareousRing", at(fx, cz + 0.62 * ph));
  els.push(
    polygon(ovalAt(at(fx - 0.04 * L, cz - 0.95 * ph), 0.014 * L, 0.014 * L), {
      key: "ringCanal",
      ...fill("#8fb6c9"),
    }),
  );
  name("ringCanal", at(fx - 0.04 * L, cz - 0.95 * ph));
  els.push(
    polygon(
      [...ovalAt(at(fx - 0.06 * L, cz - 2.1 * ph), 0.03 * L, 0.06 * L * 0.8)],
      { key: "polianVesicle", ...fill("#b9d3df") },
    ),
  );
  name("polianVesicle", at(fx - 0.06 * L, cz - 2.1 * ph));
  // The tentacles' ampullae, free sacs hanging back beside the pharynx.
  const amp: Element[] = [];
  for (let i = 0; i < 4; i++) {
    const x = fx - 0.05 * L - i * 0.035 * L;
    amp.push(
      polygon(
        ovalAt(at(x, cz + 1.7 * ph + 0.2 * ph * (i % 2)), 0.014 * L, 0.06 * L),
        {
          key: `a${i}`,
          ...fill("#b9d3df"),
        },
      ),
    );
  }
  els.push(group({ key: "ampullae" }, amp));
  name("ampullae", at(fx - 0.08 * L, cz + 1.8 * ph));
  // The tentacles out of the mouth, half drawn in.
  const ts: Vec[][] = [];
  const reach = b.shape.tentacles * L * 0.55;
  for (let i = 0; i < 5; i++) {
    const a = ((-40 + 20 * i) * Math.PI) / 180;
    const base = at(L / 2, cz + (i - 2) * 0.08 * ph);
    ts.push([
      base,
      [
        base[0] + flip * reach * 0.6 * libm.cos(a),
        base[1] + reach * 0.6 * libm.sin(a) + 0.1 * reach,
      ],
      [
        base[0] + flip * reach * libm.cos(a),
        base[1] + reach * libm.sin(a) + 0.25 * reach,
      ],
    ]);
  }
  els.push(
    path(
      ts.flatMap((t) => P.smooth(t)),
      { key: "tentacles", color: b.colors.oral, width: 0.03 * H, cap: "round" },
    ),
  );
  name("tentacles", ts[2]![2]!);
  name("mouth", at(L / 2, cz));
  // The gut: from the pharynx back down the body, forward again, and
  // back to the cloaca, three passes, as a sea cucumber's loops.
  const back = -L / 2 + 0.1 * L;
  const front = fx - 0.1 * L;
  const g: Vec[] = [];
  const pass = (x0: number, x1: number, z0: number, z1: number) => {
    for (let i = 0; i <= 16; i++) {
      const q = i / 16;
      g.push(
        at(
          lerp(x0, x1, q),
          cz + lerp(z0, z1, q) * H + 0.03 * H * libm.sin(q * 7),
        ),
      );
    }
  };
  pass(fx - 0.08 * L, back + 0.05 * L, 0, 0.12);
  pass(back + 0.05 * L, front, 0.12, -0.18);
  pass(front, back - 0.02 * L, -0.18, -0.02);
  els.push(
    path(P.smooth(g), {
      key: "intestine",
      color: gutColor,
      width: 0.07 * H,
      cap: "round",
    }),
  );
  name("intestine", g[24]!);
  // The cloaca and the anus at the back.
  const clx = -L / 2 + 0.06 * L;
  els.push(
    polygon(ovalAt(at(clx, cz), 0.04 * L, 0.11 * H), {
      key: "cloaca",
      ...fill(mix(gutColor, "#9c6a5a", 0.4)),
    }),
  );
  name("cloaca", at(clx, cz));
  name("anus", at(-L / 2, cz));
  // The respiratory trees, from the cloaca forward through the coelom.
  const trees: Vec[][] = [];
  for (const [k, dz] of [
    [0, 0.25],
    [1, -0.28],
  ] as const) {
    const root = at(clx, cz);
    const end = at(lerp(clx, fx - 0.12 * L, 0.85 - 0.1 * k), cz + dz * H);
    trees.push([root, end]);
    for (let s = 1; s <= 7; s++) {
      const p: Vec = [
        lerp(root[0], end[0], s / 8),
        lerp(root[1], end[1], s / 8),
      ];
      const bl = 0.06 * L * (1 - 0.06 * s);
      for (const sd of [-1, 1]) {
        trees.push([p, [p[0] + flip * 0.5 * bl, p[1] + sd * bl * 0.6]]);
      }
    }
  }
  els.push(
    path(
      trees.flatMap((t) => P.polyline(t)),
      {
        key: "respiratoryTrees",
        color: mix(gutColor, "#ffffff", 0.45),
        width: 0.022 * H,
        cap: "round",
      },
    ),
  );
  name("respiratoryTrees", trees[5]![1]!);
  // The gonad's tufts on the dorsal mesentery, its duct to the gonopore
  // behind the tentacles.
  const gx = 0.05 * L;
  const tufts: Element[] = [];
  for (let i = 0; i < 7; i++) {
    const x = gx - i * 0.05 * L;
    tufts.push(
      path(
        P.smooth([
          at(x, cz + 0.36 * H),
          at(x - 0.02 * L, cz + 0.2 * H),
          at(x + 0.01 * L, cz + 0.08 * H),
        ]),
        { key: `g${i}`, color: "#e3b25a", width: 0.035 * H, cap: "round" },
      ),
    );
  }
  els.push(group({ key: "gonad" }, tufts));
  name("gonad", at(gx - 0.15 * L, cz + 0.2 * H));
  const duct: Vec[] = [
    at(gx, cz + 0.36 * H),
    at(fx - 0.04 * L, cz + 0.4 * H),
    at(fx + 0.02 * L, cz + half(0.08)),
  ];
  els.push(
    path(P.smooth(duct), {
      key: "gonoduct",
      color: "#e3b25a",
      width: 0.012 * H,
    }),
  );
  els.push(
    polygon(ovalAt(duct[2]!, 0.012 * L, 0.008 * L), {
      key: "gonopore",
      ...fill(toned(body, -0.4)),
    }),
  );
  name("gonopore", duct[2]!);
  const cut = group({ key: "cut" }, [group({ key: "section" }, els)]);
  const pts: Vec[] = [...top, ...bot, ...ts.flat()];
  name("cut", at(0, cz));
  return { els: [cut], pts, anchors };
}

/** What a sea cucumber's drawing measures at rest, from above: its width over its length. */
export function cucumberMeasures(b: EchinodermBuild): Record<string, number> {
  const body = bodyOf({
    ...b,
    view: "above",
    heading: 0,
    crawl: 0,
    state: { ...b.state, contract: 0, eviscerate: 0 },
  });
  let w = 0;
  for (const x of body.st) {
    w = Math.max(w, 2 * x.rx);
  }
  const a = body.st[0]!.p;
  const z = body.st.at(-1)!.p;
  return {
    width: w / Math.hypot(a[0] - z[0], a[1] - z[1]),
    height: (2 * Math.max(...body.st.map((x) => x.ry))) / w,
  };
}
