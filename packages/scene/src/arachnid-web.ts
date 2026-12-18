/**
 * An orb web, seen flat on, and the spider spinning it (arachnid.ts;
 * notebooks/assets.md, "Measured by what people ask"): first a bridge
 * line and a frame, then the radii from the hub, then a wide spiral of
 * plain silk from the hub out, to walk on, then the sticky spiral from
 * the rim in, the plain one taken up as it comes. The spider draws each
 * thread behind it, then waits at the hub, its head down.
 */

import type { Element } from "./draw.ts";
import { group, path } from "./draw.ts";
import type { Vec } from "./geometry.ts";
import { clamp, lerp } from "./kit.ts";
import * as libm from "./libm.ts";
import * as P from "./path.ts";

const SILK = "#98a1a9";
const STICKY = "#b4a06a";

/** How far out the sticky spiral starts, in the spider's own units. */
const RIM = 3.1;
const HUB = 0.34;
const RADII = 24;
const TURNS = 13;
const PLAIN_TURNS = 4;

/** Where the frame is fixed: each corner's angle, and how far out it is. */
const CORNERS: readonly (readonly [number, number])[] = [
  [141, 4.3],
  [47, 4.6],
  [-24, 3.75],
  [-92, 3.6],
  [-158, 3.85],
];

/** The half width of the room a web takes, with its corners. */
export const WEB_ROOM = 4.2;

const on = (deg: number, r: number): Vec => [
  r * libm.cos((deg * Math.PI) / 180),
  r * libm.sin((deg * Math.PI) / 180),
];

const FRAME: readonly Vec[] = CORNERS.map(([a, r]) => on(a, r));

/** Where a line from the hub at an angle meets the frame. */
function atFrame(deg: number): Vec {
  const d = on(deg, 1);
  let best = WEB_ROOM;
  for (const [i, a] of FRAME.entries()) {
    const b = FRAME[(i + 1) % FRAME.length]!;
    const e: Vec = [b[0] - a[0], b[1] - a[1]];
    const det = d[0] * e[1] - d[1] * e[0];
    if (Math.abs(det) < 1e-9) {
      continue;
    }
    const t = (a[0] * e[1] - a[1] * e[0]) / det;
    const u = (a[0] * d[1] - a[1] * d[0]) / det;
    if (t > 0 && u >= -1e-9 && u <= 1 + 1e-9) {
      best = Math.min(best, t);
    }
  }
  return [d[0] * best, d[1] * best];
}

/** The radii in the order they are spun: each across from the last. */
const ORDER: readonly number[] = Array.from({ length: RADII }, (_, i) => {
  const step = (i * 11) % RADII;
  return 90 + (360 * step) / RADII;
});

/**
 * A spiral between two radii over some turns, straight from radius to
 * radius, drawn in where the frame comes nearer than its rim.
 */
function spiral(r0: number, r1: number, turns: number): Vec[] {
  const n = turns * RADII;
  return Array.from({ length: n + 1 }, (_, i) => {
    const deg = 90 + (360 * i) / RADII;
    const rim = atFrame(deg);
    const room = Math.min(1, (0.92 * Math.hypot(rim[0], rim[1])) / RIM);
    const r = lerp(r0, r1, i / n);
    return on(deg, r * lerp(1, room, clamp(r / RIM)));
  });
}

const PLAIN = spiral(HUB * 1.6, RIM * 0.96, PLAIN_TURNS);
const CAPTURE = spiral(RIM, 0.72, TURNS);

/** When each part of the work ends, of the whole. */
const DONE = {
  bridge: 0.07,
  frame: 0.2,
  radii: 0.45,
  plain: 0.55,
  sticky: 0.95,
};

const share = (t: number, a: number, b: number): number =>
  clamp((t - a) / (b - a));

/** The first points of a line, as far as a share of them, and its end. */
function upTo(pts: readonly Vec[], t: number): Vec[] {
  const k = t * (pts.length - 1);
  const i = Math.min(pts.length - 2, Math.floor(k));
  const f = k - i;
  const a = pts[i]!;
  const b = pts[i + 1]!;
  return [...pts.slice(0, i + 1), [lerp(a[0], b[0], f), lerp(a[1], b[1], f)]];
}

const BRIDGE: readonly Vec[] = [FRAME[1]!, FRAME[0]!];
const ROUND: readonly Vec[] = [
  FRAME[0]!,
  FRAME[4]!,
  FRAME[3]!,
  FRAME[2]!,
  FRAME[1]!,
];

/** Where the spider is at a share of the work, and the way it faces, in degrees. */
export function spinnerAt(t: number): {
  readonly at: Vec;
  readonly turn: number;
} {
  const down = -90;
  if (t >= 1) {
    return { at: [0, 0], turn: down };
  }
  const heading = (a: Vec, b: Vec): number =>
    (libm.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  const along = (pts: readonly Vec[], u: number) => {
    const done = upTo(pts, u);
    const end = done[done.length - 1]!;
    const last = done[done.length - 2] ?? pts[0]!;
    const i = Math.min(pts.length - 2, Math.floor(u * (pts.length - 1)));
    return {
      at: end,
      turn: heading(u <= 0 ? pts[0]! : last, u <= 0 ? pts[1]! : pts[i + 1]!),
    };
  };
  if (t < DONE.bridge) {
    return along(BRIDGE, share(t, 0, DONE.bridge));
  }
  if (t < DONE.frame) {
    return along(ROUND, share(t, DONE.bridge, DONE.frame));
  }
  if (t < DONE.radii) {
    const k = share(t, DONE.frame, DONE.radii) * RADII;
    const i = Math.min(RADII - 1, Math.floor(k));
    const f = k - i;
    const rim = atFrame(ORDER[i]!);
    // Out along the last radius, and back spinning this one.
    const out = f < 0.5;
    const u = out ? f * 2 : 2 - f * 2;
    return {
      at: [rim[0] * u, rim[1] * u],
      turn: out ? ORDER[i]! : ORDER[i]! + 180,
    };
  }
  if (t < DONE.plain) {
    return along(PLAIN, share(t, DONE.radii, DONE.plain));
  }
  if (t < DONE.sticky) {
    return along(CAPTURE, share(t, DONE.plain, DONE.sticky));
  }
  const end = CAPTURE[CAPTURE.length - 1]!;
  const u = share(t, DONE.sticky, 1);
  return {
    at: [end[0] * (1 - u), end[1] * (1 - u)],
    turn: down,
  };
}

/** The threads spun so far. */
export function drawWeb(t: number): Element {
  const thread = (
    lines: readonly (readonly Vec[])[],
    key: string,
    width: number,
    color = SILK,
  ): Element[] => {
    const drawn = lines.filter((l) => l.length > 1);
    return drawn.length === 0
      ? []
      : [
          path(
            drawn.flatMap((l) => P.polyline(l)),
            { key, color, width, cap: "round", join: "round" },
          ),
        ];
  };
  const frame: (readonly Vec[])[] = [];
  if (t > 0) {
    frame.push(upTo(BRIDGE, share(t, 0, DONE.bridge)));
  }
  if (t > DONE.bridge) {
    frame.push(upTo(ROUND, share(t, DONE.bridge, DONE.frame)));
  }
  const spun = share(t, DONE.frame, DONE.radii) * RADII;
  const radii = ORDER.flatMap((deg, i): (readonly Vec[])[] => {
    const f = clamp(spun - i);
    if (f <= 0) {
      return [];
    }
    const rim = atFrame(deg);
    // The thread runs from the hub to where the spider carries it.
    const u = Math.min(1, f * 2);
    return [
      [
        [0, 0],
        [rim[0] * u, rim[1] * u],
      ],
    ];
  });
  const sticky = share(t, DONE.plain, DONE.sticky);
  const capture = sticky > 0 ? [upTo(CAPTURE, sticky)] : [];
  // The plain spiral, taken up from the rim in as the sticky one comes.
  const left = lerp(RIM, 0, share(sticky, 0, 0.94));
  const plain =
    t > DONE.radii && sticky < 1
      ? [
          upTo(PLAIN, share(t, DONE.radii, DONE.plain)).filter(
            (p) => sticky === 0 || Math.hypot(p[0], p[1]) < left,
          ),
        ]
      : [];
  const rings =
    t > DONE.radii
      ? [0.45, 0.72, 1].map((k) =>
          Array.from({ length: RADII + 1 }, (_, i) =>
            on((360 * i) / RADII, HUB * k),
          ),
        )
      : [];
  return group({ key: "web" }, [
    ...thread(capture, "stickySpiral", 0.016, STICKY),
    ...thread(plain, "plainSpiral", 0.014),
    ...thread(radii, "radii", 0.014),
    ...thread(rings, "hub", 0.016),
    ...thread(frame, "frame", 0.026),
  ]);
}
