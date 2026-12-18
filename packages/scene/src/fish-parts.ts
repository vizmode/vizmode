/**
 * What some fish have that others don't, and the one thing each is asked
 * about: a porcupinefish's coat of spines and the ball it swells to, an
 * anglerfish's lure and its upright mouth, and a hammerhead's head seen
 * from the side (notebooks/assets.md, "Five fish, and the one thing each
 * is asked about"). The hammerhead from above and below is fish-top.ts's,
 * and the electric eel's organs are fish-electric.ts's.
 */

import { painted, toned } from "./anatomy.ts";
import type { Element } from "./draw.ts";
import { circle, group, mix, path, polygon } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { fading, radial } from "./gradient.ts";
import { clamp, cycle, lerp, smoothstep } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const PEN = 0.016;
const GAPE = "#3d1a1e";

/** The body as these parts see it. */
export interface BodyFrame {
  /** Its length, snout to the tail's root, and its greatest half-depth. */
  readonly S: number;
  readonly D: number;
  /** A point a share `t` along it, `k` of the way from its middle to its edge. */
  readonly at: (t: number, k: number) => Vec;
}

// ----- The ball it swells to ------------------------------------------------------

/** Where the ball is on the body, and how far it reaches either side. */
const BALL = { at: 0.5, half: 0.46, radius: 0.405 } as const;
/** How much more of the ball is above the midline than below: the stomach is below. */
export const BALL_ARCH = -0.14;

/** The ball's half-depth at `t`, over its radius: 0 before it and behind it. */
export function ballAt(t: number): number {
  const u = (t - BALL.at) / BALL.half;
  return Math.abs(u) >= 1 ? 0 : Math.sqrt(1 - u * u);
}

/**
 * The half-depth of a body at `t`, its own `rest` or, as it swells by
 * `puff`, the ball's: the snout and the tail stand out of it as they
 * were, for only the stomach has filled.
 */
export function swollen(rest: number, t: number, S: number, puff: number) {
  const ball = BALL.radius * S * ballAt(t) * puff;
  return libm.cbrt(rest * rest * rest + ball * ball * ball);
}

// ----- The spines over it -----------------------------------------------------------

const ROWS = [-84, -62, -40, -18, 4, 26, 48, 70, 88] as const;
const COLUMNS = 11;

/**
 * The spines of a fish covered in them, each on two roots, so it lies
 * back against the skin and is stood straight out as the skin stretches.
 * The body is round, so one pointing at you is seen end on. `clear` keeps
 * them off the eye and the fin.
 */
export function drawCoat(
  f: BodyFrame,
  puff: number,
  color: string,
  outline: string | undefined,
  clear: (p: Vec) => boolean,
): Element {
  const fill = painted(outline);
  const L = 0.088 * f.S;
  const w = 0.0075 * f.S;
  const out: Element[] = [];
  const up = smoothstep(puff * 1.15);
  const half = (t: number): number => (f.at(t, 1)[1] - f.at(t, -1)[1]) / 2;
  ROWS.map((deg, row) => ({ deg, row }))
    // The ones at the rim first, so those nearer you lie over them.
    .sort((a, b) => Math.abs(b.deg) - Math.abs(a.deg))
    .forEach(({ deg, row }) => {
      const phi = (deg * Math.PI) / 180;
      const s = libm.sin(phi);
      const c = libm.cos(phi);
      for (let i = 0; i < COLUMNS; i++) {
        const t = 0.13 + (0.75 * (i + (row % 2) / 2)) / COLUMNS;
        const p = f.at(t, s);
        if (clear(p)) {
          continue;
        }
        // How the skin slopes there, a surface round the body's length.
        const e = 0.012;
        const slope = clamp((half(t + e) - half(t - e)) / (2 * e * f.S), -4, 4);
        const n = 1 / Math.sqrt(1 + slope * slope);
        // Toward the tail along the skin, and straight out of it; x is
        // forward, y up and z toward you.
        const back: Vec = [-n, slope * n * s];
        const forth: Vec = [slope * n, n * s];
        // Lying back, its tip stands a little off the skin.
        const lie = lerp(0.16, 1, up);
        const dx = lerp(back[0], forth[0], lie);
        const dy = lerp(back[1], forth[1], lie);
        const dz = lerp(slope * n * c, n * c, lie);
        const m = L / Math.sqrt(dx * dx + dy * dy + dz * dz);
        const tip: Vec = [p[0] + dx * m, p[1] + dy * m];
        const reach = Math.hypot(dx, dy) || 1;
        const across: Vec = [(-dy / reach) * w, (dx / reach) * w];
        out.push(
          path(
            P.polyline(
              [
                [p[0] + across[0], p[1] + across[1]],
                tip,
                [p[0] - across[0], p[1] - across[1]],
                [p[0] - (dx / reach) * w, p[1] - (dy / reach) * w],
              ],
              true,
            ),
            { key: `spine${row}x${i}`, ...fill(color) },
          ),
        );
      }
    });
  return group({ key: "spines" }, out);
}

/** The upper and lower teeth grown into one plate each: a beak. */
export function drawBeak(front: Vec, S: number, open: number): Element {
  const h = 0.03 * S;
  const d = open * 0.5 * h;
  const plate = (side: 1 | -1): Vec[] => [
    [front[0] - 1.1 * h, front[1] + side * (d + 1.05 * h)],
    [front[0] - 0.1 * h, front[1] + side * (d + 0.85 * h)],
    [front[0] + 0.5 * h, front[1] + side * (d + 0.04 * h)],
    [front[0] - 1.1 * h, front[1] + side * (0.4 * d + 0.04 * h)],
  ];
  return group({ key: "teeth" }, [
    polygon(
      [
        [front[0] - 1.1 * h, front[1] + 0.2 * h + 0.4 * d],
        [front[0] + 0.15 * h, front[1] + 0.2 * h + d],
        [front[0] + 0.15 * h, front[1] - 0.2 * h - d],
        [front[0] - 1.1 * h, front[1] - 0.2 * h - 0.4 * d],
      ],
      { key: "gape", fill: GAPE, stroke: null },
    ),
    polygon(plate(1), { key: "upper", fill: "#f4f1e8", stroke: null }),
    polygon(plate(-1), { key: "lower", fill: "#e9e4d6", stroke: null }),
  ]);
}

// ----- An upright mouth --------------------------------------------------------------

/** Where an upright mouth's lips meet, its jaws hinge and its chin ends. */
const LIP = 0.035;
const CHIN = 0.3;
const HINGE = { t: 0.215, k: -0.42 } as const;
/** How far it stands open with its long teeth in the way, and how far it opens. */
const AJAR = 7;
const WIDE = 52;

export interface Upright {
  /** The body without its lower jaw, closed. */
  readonly body: readonly Vec[];
  readonly lip: Vec;
  readonly hinge: Vec;
  readonly tip: Vec;
  readonly jaw: readonly Vec[];
}

/**
 * A mouth that stands nearly straight up in the face, the whole front of
 * the fish below it its lower jaw: the body's outline cut back to the
 * hinge, and the jaw, the piece cut off, turned down from it.
 */
export function uprightOf(f: BodyFrame, open: number): Upright {
  const n = 40;
  const top = Array.from({ length: n + 1 }, (_, i) =>
    f.at(lerp(LIP, 1, i / n), 1),
  );
  const under = Array.from({ length: n + 1 }, (_, i) =>
    f.at(lerp(1, CHIN - 0.02, i / n), -1),
  );
  const hinge = f.at(HINGE.t, HINGE.k);
  const a = (-(AJAR + WIDE * clamp(open)) * Math.PI) / 180;
  const turnedBy = (p: Vec, share: number): Vec => {
    const [ca, sa] = [libm.cos(a * share), libm.sin(a * share)];
    const d: Vec = [p[0] - hinge[0], p[1] - hinge[1]];
    return [hinge[0] + d[0] * ca - d[1] * sa, hinge[1] + d[0] * sa + d[1] * ca];
  };
  const turned = (p: Vec): Vec => turnedBy(p, 1);
  const lip = top[0]!;
  const m = 18;
  const front = [
    ...Array.from({ length: m + 1 }, (_, i) =>
      f.at(CHIN * (1 - i / m) * (1 - i / m), -1),
    ),
    ...Array.from({ length: 5 }, (_, i) => f.at((LIP * (i + 1)) / 5, 1)),
  ];
  const tip = front[front.length - 1]!;
  return {
    // A little under the jaw's edge, so no seam shows where they meet.
    body: [...top, ...under, f.at(HINGE.t - 0.012, HINGE.k)],
    lip,
    hinge,
    tip: turned(tip),
    // The skin of the throat stays with the body where the chin meets it.
    jaw: [...front.map((p, i) => turnedBy(p, smoothstep(i / 9))), hinge],
  };
}

/** Its mouth drawn: the dark inside, the jaw and the long teeth. */
export function drawUpright(
  u: Upright,
  S: number,
  skin: string,
  ink: string,
  outline: string | undefined,
): Element {
  const fill = painted(outline);
  const along = (a: Vec, z: Vec, k: number): Vec => [
    lerp(a[0], z[0], k),
    lerp(a[1], z[1], k),
  ];
  // The cheek between the jaws, drawn in a little from their tips.
  const cheek = along(along(u.lip, u.tip, 0.5), u.hinge, 0.24);
  const teeth: Element[] = [];
  const n = 8;
  for (const [jaw, root, turn] of [
    ["upper", u.lip, -1],
    ["lower", u.tip, 1],
  ] as const) {
    for (let i = 0; i < n; i++) {
      const k = 0.02 + (0.72 * i) / n;
      const b = along(root, u.hinge, k);
      const d: Vec = [u.hinge[0] - root[0], u.hinge[1] - root[1]];
      const m = Math.hypot(d[0], d[1]);
      // Into the mouth, leaning back down it.
      const into: Vec = [
        (turn * -d[1]) / m + (0.3 * d[0]) / m,
        (turn * d[0]) / m + (0.3 * d[1]) / m,
      ];
      const long = S * (0.075 - 0.004 * i) * (i % 2 === 0 ? 1 : 0.6);
      const w = 0.0062 * S;
      const side: Vec = [(d[0] / m) * w, (d[1] / m) * w];
      teeth.push(
        polygon(
          [
            [b[0] - side[0], b[1] - side[1]],
            [b[0] + into[0] * long, b[1] + into[1] * long],
            [b[0] + side[0], b[1] + side[1]],
          ],
          { key: `${jaw}${i}`, fill: "#e8ecdf", stroke: null },
        ),
      );
    }
  }
  return group({ key: "mouth" }, [
    path(
      P.polyline(
        [
          u.hinge,
          u.lip,
          ...Array.from({ length: 9 }, (_, i): Vec => {
            const t = (i + 1) / 10;
            const v = 1 - t;
            return [
              v * v * u.lip[0] + 2 * v * t * cheek[0] + t * t * u.tip[0],
              v * v * u.lip[1] + 2 * v * t * cheek[1] + t * t * u.tip[1],
            ];
          }),
          u.tip,
        ],
        true,
      ),
      { key: "gape", fill: GAPE, stroke: null },
    ),
    path(P.polyline(u.jaw, true), { key: "jaw", ...fill(skin) }),
    group({ key: "teeth" }, teeth),
    path(P.polyline([u.lip, u.hinge]), {
      key: "lip",
      color: ink,
      width: 0,
      pen: PEN * 1.8,
      cap: "round",
    }),
    path(P.polyline([u.tip, u.hinge]), {
      key: "lowerLip",
      color: ink,
      width: 0,
      pen: PEN * 1.8,
      cap: "round",
    }),
  ]);
}

// ----- The lure ------------------------------------------------------------------------

/** Where the lure's light is, held out in front of the mouth. */
export function lureAt(f: BodyFrame, jig: number): Vec {
  const root = f.at(0.12, 0.97);
  const p = cycle(jig).phase;
  const twitch = libm.sin(2 * Math.PI * p) * 0.035 * f.S;
  const dip = libm.sin(4 * Math.PI * p) * 0.016 * f.S;
  return [root[0] + 0.25 * f.S + dip, root[1] + 0.1 * f.S + twitch];
}

/**
 * The first spine of its back fin, grown into a rod, and on its end the
 * bulb the light-making bacteria live in. `glow` is how bright they are.
 */
export function drawLure(
  f: BodyFrame,
  skin: string,
  light: string,
  glow: number,
  jig: number,
): Element {
  const root = f.at(0.12, 0.97);
  const tip = lureAt(f, jig);
  const R = 0.034 * f.S;
  const rod: Vec[] = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    const v = 1 - t;
    const c: Vec = [root[0] + 0.1 * f.S, root[1] + 0.2 * f.S];
    return [
      v * v * root[0] + 2 * v * t * c[0] + t * t * tip[0],
      v * v * root[1] + 2 * v * t * c[1] + t * t * tip[1],
    ];
  });
  return group({ key: "lure" }, [
    ...(glow > 0
      ? [
          circle(R * 3.6, {
            key: "halo",
            at: tip,
            fill: radial([0, 0], R * 3.6, fading(light, 0.8)),
            stroke: null,
            opacity: glow,
          }),
        ]
      : []),
    path(P.smooth(rod), {
      key: "rod",
      color: toned(skin, 0.1),
      width: 0.016 * f.S,
      cap: "round",
    }),
    circle(R, {
      key: "bulb",
      at: tip,
      fill: mix(toned(skin, 0.16), light, 0.25 + 0.75 * glow),
      stroke: null,
    }),
    circle(R * 0.5, {
      key: "spark",
      at: [tip[0] + 0.2 * R, tip[1] + 0.2 * R],
      fill: mix(toned(skin, 0.22), "#ffffff", 0.85 * glow),
      stroke: null,
    }),
  ]);
}

// ----- A hammer from the side -------------------------------------------------------------

const hammerSize = (f: BodyFrame) => ({
  c: f.at(0.05, 0.02),
  rx: 0.088 * f.S,
  ry: 0.035 * f.S,
});

/** Two corners of the room it takes. */
export function hammerBox(f: BodyFrame): Vec[] {
  const { c, rx, ry } = hammerSize(f);
  return [
    [c[0] - rx, c[1] - ry],
    [c[0] + rx, c[1] + ry],
  ];
}

/**
 * The near end of a hammerhead's head, from the side: it comes straight
 * out at you, thin as a wing, with the eye in its very end.
 */
export function drawHammerEnd(
  f: BodyFrame,
  skin: string,
  ink: string,
  outline: string | undefined,
): { readonly part: Element; readonly eye: Vec; readonly r: number } {
  const { c, rx, ry } = hammerSize(f);
  const pts = Array.from({ length: 28 }, (_, i): Vec => {
    const a = (2 * Math.PI * i) / 28;
    // Blunt in front, thinning behind, like a wing cut across.
    const x = libm.cos(a);
    return [
      c[0] + rx * x,
      c[1] + ry * libm.sin(a) * (x > 0 ? 1 : 1 - 0.45 * x * x),
    ];
  });
  return {
    part: group({ key: "hammer" }, [
      path(P.smooth(pts, true), {
        key: "end",
        ...painted(outline)(skin),
      }),
      path(
        P.smooth([
          [c[0] + 0.72 * rx, c[1] + 0.3 * ry],
          [c[0] + 0.5 * rx, c[1] - 0.05 * ry],
          [c[0] + 0.62 * rx, c[1] - 0.42 * ry],
        ]),
        {
          key: "nostril",
          color: ink,
          width: 0,
          pen: PEN * 1.4,
          cap: "round",
        },
      ),
    ]),
    eye: [c[0] - 0.06 * rx, c[1]],
    r: 0.62 * ry,
  };
}
