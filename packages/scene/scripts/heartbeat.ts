/**
 * A heart beating, from its own section (motion.ts), four counts a beat,
 * both its sides together:
 *
 *   0  the ventricles filling, the valves into them open: as it is drawn
 *   1  the atria have squeezed
 *   2  every valve is shut, and the ventricles are tightening
 *   3  the ventricles have squeezed, the arteries' valves open
 *   4  as at 0
 *
 * One warp carries all the heart's muscle, so its chambers never part.
 * Each ventricle's floor, between its valve's hinges, is drawn down
 * toward the tip, which holds still; its cavity narrows about its own
 * axis; and its wall thickens by what keeps its muscle's volume. A
 * valve's leaflets keep their length: each turns on its hinge as their
 * ring narrows, until they meet just below it, and what is spare of them
 * is pressed together along a strip.
 */

import type { FigureMotion, MovingPart } from "../src/figure.ts";
import { decodeLoop } from "../src/figure.ts";
import type { FigureSide } from "./anatomy.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  apart,
  bendable,
  denser,
  dist,
  dot,
  ease,
  endsOf,
  endsOfStrip,
  loopsOf,
  mid,
  pieceOf,
  piecesWhere,
  runsAlong,
  sub,
  unit,
  warpBy,
  within,
} from "./motion.ts";

// What notebooks/anatomy.md has a source for, in millimeters or shares.
/** How far the mitral valve's ring is drawn toward the tip, at each hinge. */
const MITRAL_DOWN = 14;
/** And the tricuspid's, at the free wall: it goes farther. */
const TRICUSPID_DOWN = 22;
/** How much narrower the left ventricle's cavity is squeezed than full. */
const LEFT_IN = 0.33;
/** How much narrower the mitral valve's ring is squeezed than full. */
const MITRAL_RING = 0.32;
/** And the tricuspid's. */
const TRICUSPID_RING = 0.21;
/**
 * How much wider still each ventricle is with its valves shut: what its
 * narrower ring gives up its walls take, since no blood has left it.
 */
const LEFT_ROUNDS = 0.135;
const RIGHT_ROUNDS = 0.015;
/** How much wider the atria's squeeze makes the ventricles. */
const KICK = 0.075;

// Judged, as the notebook says.
/** How much narrower the right ventricle's cavity is squeezed. */
const RIGHT_IN = 0.3;
/** How much narrower an atrium's squeeze makes it. */
const ATRIUM_IN = 0.2;
/**
 * How much longer a valve's two leaflets are than the way across its
 * ring when they shut: the ring narrows until they are.
 */
const SPARE = 1.04;
/** How much less of the squeeze the cavity's end takes, to keep its round. */
const ROUND_TIP = 0.6;
/** How near an open cusp's free edge comes to the wall behind it. */
const CUSP_GAP = 0.22;

/** The counts of a beat, and the moments its warps are known at. */
const BEAT = 4;
/** When the valves between the chambers are shut and nothing squeezes yet. */
const SHUT = 2;
const KEYS = 21;

/** How far through its work each thing is at a count, from 0 to 1. */
export const TIMES = {
  /** The atria's squeeze. */
  atria: (t: number) => ease(t, 0, 1) - ease(t, 1.2, 3),
  /** The ventricles are full, as they are till they have emptied. */
  full: (t: number) => ease(t, 0.2, 1) - ease(t, 3.4, 4),
  /** The valves into the ventricles shut. */
  inlets: (t: number) => ease(t, 1, 1.8) - ease(t, 3.4, 3.8),
  /** The ventricles' squeeze. */
  ventricles: (t: number) => ease(t, 2, 3) - ease(t, 3.4, 4),
  /** The valves into the arteries open. */
  outlets: (t: number) => ease(t, 2, 2.4) - ease(t, 3, 3.4),
} as const;

// ----- The valves into the ventricles --------------------------------------------

/** One leaflet's cut: its hinge on the ring, and its free edge. */
interface Leaflet {
  readonly loop: string;
  readonly hinge: Pt;
  readonly edge: Pt;
}

/**
 * Two leaflets by their cuts, the one on the image's left first. Each
 * hangs by its end farther from the heart's tip, the farthest point of
 * `wall` from them.
 */
function leafletsBy(
  cuts: readonly string[],
  { whole }: Ground,
  wall: string,
): { leaflets: readonly [Leaflet, Leaflet]; apex: Pt } {
  if (cuts.length !== 2) {
    throw new Error(`a valve is cut in ${cuts.length}, not its two leaflets`);
  }
  const ends = cuts.map((enc) => endsOfStrip(decodeLoop(enc) as Pt[]));
  const middle = mid(mid(...ends[0]!), mid(...ends[1]!));
  const apex = loopsOf(whole, wall, "section")
    .flat()
    .reduce((a, b) => (dist(b, middle) > dist(a, middle) ? b : a));
  const found = ends.map(([a, b], i): Leaflet => {
    const [hinge, edge] = dist(a, apex) > dist(b, apex) ? [a, b] : [b, a];
    return { loop: cuts[i]!, hinge, edge };
  });
  found.sort((a, b) => a.hinge[0] - b.hinge[0]);
  return { leaflets: [found[0]!, found[1]!], apex };
}

/**
 * Where two leaflets of their own lengths meet, hung from hinges `a` and
 * `b`, on the side `down` points to: the corner of a triangle.
 */
function meeting(a: Pt, b: Pt, la: number, lb: number, down: Pt): Pt {
  const base = dist(a, b);
  const along = (base * base + la * la - lb * lb) / (2 * base);
  const drop = Math.sqrt(Math.max(0, la * la - along * along));
  const u = unit(sub(b, a));
  const n: Pt = dot([-u[1], u[0]], down) > 0 ? [-u[1], u[0]] : [u[1], -u[0]];
  return add(add(a, u, along), n, drop);
}

/** A valve's two cut leaflets, and where their hinges and lines go. */
interface Valve {
  readonly leaflets: readonly [Leaflet, Leaflet];
  readonly ring: readonly [Handle, Handle];
  /** Each leaflet's line, as a point of it goes. */
  readonly lines: readonly [Line, Line];
  /** Where their edges meet, shut. */
  readonly shut: (t: number) => Pt;
  /** The ring's middle at rest, and the way from it to the heart's tip. */
  readonly floor: Pt;
  readonly down: Pt;
}

/**
 * A leaflet as a line from its hinge: where the point `s` along it and
 * `off` to its side is at a count, and how much of its end, at most, is
 * pressed against the other's.
 */
interface Line {
  readonly long: number;
  /** Half how thick it is. */
  readonly half: number;
  readonly pressed: number;
  readonly handle: (s: number, off: number) => Handle;
  /**
   * How far to its side the place behind it lies, `s` along it, where the
   * curtain's edge is hidden: within it, nearer the ventricle's face.
   */
  readonly behind: (s: number) => number;
}

/**
 * A valve hung from the heart: its ring goes toward the tip as the
 * ventricles squeeze, each hinge by `by` millimeters, and narrows as it
 * shuts, by the share `narrower`. Each leaflet turns on its hinge, its
 * length kept. They meet as deep below the ring as two that only just
 * reached would, and what the ring leaves spare of them lies face to face
 * below.
 */
function valveOf(
  leaflets: readonly [Leaflet, Leaflet],
  apex: Pt,
  mm: number,
  by: readonly [number, number],
  narrower: number,
): Valve {
  const [a, b] = leaflets;
  const long = leaflets.map((l) => dist(l.hinge, l.edge));
  const base = dist(a.hinge, b.hinge);
  const reach = (long[0]! + long[1]!) / SPARE;
  const narrows = Math.max(narrower, 1 - reach / base);
  const floor = mid(a.hinge, b.hinge);
  const down = sub(apex, floor);
  const toTip = unit(down);
  const ringAt = (i: 0 | 1): Handle => {
    const { hinge } = leaflets[i];
    return {
      at: hinge,
      to: (t) =>
        add(
          add(hinge, toTip, by[i] * mm * TIMES.ventricles(t)),
          sub(floor, hinge),
          narrows * TIMES.inlets(t),
        ),
    };
  };
  const ring = [ringAt(0), ringAt(1)] as const;
  /** The ring's line at a count, and square to it, into the ventricle. */
  const across = (t: number) => {
    const [p, q] = [ring[0].to(t), ring[1].to(t)];
    const u = unit(sub(q, p));
    const n: Pt = dot([-u[1], u[0]], down) > 0 ? [-u[1], u[0]] : [u[1], -u[0]];
    return { p, q, u, n };
  };
  // Where they would just meet, across a ring as wide as they reach.
  const met = meeting([0, 0], [reach, 0], long[0]!, long[1]!, [0, 1]);
  const shut = (t: number) => {
    const { p, q, u, n } = across(t);
    return add(add(p, u, (met[0] / reach) * dist(p, q)), n, met[1]);
  };
  const lineOf = (i: 0 | 1): Line => {
    const { hinge, edge, loop } = leaflets[i];
    const l = long[i]!;
    const points = decodeLoop(loop) as Pt[];
    const half = areaOf(points) / l / 2;
    const open = unit(sub(edge, hinge));
    // How far off the line its face toward the other lies, by its edge.
    const faces = denser(points, 3)
      .map((p) => sub(p, hinge))
      .filter((p) => dot(p, open) > 0.9 * l)
      .map((p) => (i === 0 ? -1 : 1) * dot(p, [-open[1], open[0]]))
      .filter((d) => d > 0);
    const face = faces.reduce((a, b) => a + b, 0) / Math.max(1, faces.length);
    const a0 = Math.atan2(open[1], open[0]);
    const pose = (t: number) => {
      const h = ring[i].to(t);
      const { u, n } = across(t);
      const m = shut(t);
      // Pressed together, each lies on its own side of where they meet.
      const aside = face * ease(l - dist(h, m), 0, 12);
      const meets = add(m, u, i === 0 ? -aside : aside);
      const closed = sub(meets, h);
      let turn = Math.atan2(closed[1], closed[0]) - a0;
      turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
      const at = a0 + turn * TIMES.inlets(t);
      const way: Pt = [Math.cos(at), Math.sin(at)];
      const spare = Math.max(0, l - Math.hypot(...closed)) * TIMES.inlets(t);
      return { h, way, spare, bent: unit(mid(way, n, TIMES.inlets(t))) };
    };
    const behind = (s: number) => {
      const offs = denser(points, 3)
        .map((p) => sub(p, hinge))
        .filter((p) => Math.abs(dot(p, open) - s) < 6)
        .map((p) => dot(p, [-open[1], open[0]]));
      const [low, high] = [Math.min(...offs), Math.max(...offs)];
      return i === 0
        ? low + BEHIND * (high - low)
        : high - BEHIND * (high - low);
    };
    return {
      long: l,
      half,
      behind,
      pressed: pose(SHUT).spare,
      handle: (s, off) => ({
        at: add(add(hinge, open, s), [-open[1], open[0]], off),
        to: (t) => {
          const { h, way, spare, bent } = pose(t);
          const past = Math.max(0, s - (l - spare));
          const on = add(add(h, way, s - past), bent, past);
          // Where it bends, its thickness is square to both its parts.
          const along =
            past === 0 ? way : past < 1 ? unit(add(way, bent)) : bent;
          return add(on, [-along[1], along[0]], off);
        },
      }),
    };
  };
  return { leaflets, ring, lines: [lineOf(0), lineOf(1)], shut, floor, down };
}

/** A loop's area. */
const areaOf = (loop: readonly Pt[]) =>
  Math.abs(
    loop.reduce((sum, [x, y], i) => {
      const [u, v] = loop[(i + 1) % loop.length]!;
      return sum + (x * v - u * y) / 2;
    }, 0),
  );

/** A leaflet's line held on both its faces, along it and where it bends. */
const ribbon = ({ long, half, pressed, handle }: Line): Handle[] =>
  [
    0,
    (long - pressed) / 2,
    long - pressed,
    ...(pressed > 4 ? [long] : []),
  ].flatMap((s) => [handle(s, half), handle(s, -half)]);

// ----- The walls -------------------------------------------------------------------

/** What the walls are found on: their cut faces, and the cavities. */
interface Ground {
  readonly whole: FigureSide;
  readonly tissue: (p: Pt) => boolean;
  readonly mm: number;
}

function groundOf(still: Still, walls: readonly string[]): Ground {
  const whole = still.draw({ parts: walls });
  const cut = walls.map((k) => loopsOf(whole, k, "section"));
  return {
    whole,
    tissue: (p) => cut.some((l) => within(l, p)),
    mm: 1 / still.fig.unit!,
  };
}

/** A cavity's end: the middle of what of it lies farthest from its valve. */
function endOf({ whole, tissue }: Ground, key: string, from: Pt): Pt {
  const outline = loopsOf(whole, key, "d");
  const cavity: Pt[] = [];
  for (let y = 0; y < whole.height; y += 4) {
    for (let x = 0; x < whole.width; x += 4) {
      if (within(outline, [x, y]) && !tissue([x, y])) {
        cavity.push([x, y]);
      }
    }
  }
  const most = Math.max(...cavity.map((p) => dist(p, from)));
  const last = cavity.filter((p) => dist(p, from) > 0.92 * most);
  return last
    .reduce((a, b) => add(a, b), [0, 0] as Pt)
    .map((c) => c / last.length) as unknown as Pt;
}

/** Square to an axis, toward the image's left. */
function leftOf(axis: Pt): Pt {
  const n = unit([-axis[1], axis[0]]);
  return n[0] < 0 ? n : [-n[0], -n[1]];
}
const back = (p: Pt): Pt => [-p[0], -p[1]];

/** A cavity's width, as a share of its own at rest. */
const squeezed = (t: number, by: number, rounds: number) =>
  (1 +
    KICK * TIMES.full(t) +
    rounds * Math.max(0, TIMES.inlets(t) - TIMES.ventricles(t))) *
  (1 - by * TIMES.ventricles(t));

/**
 * How far out a wall's outer face lies once its inner has gone from `ri`
 * to `now` and its length has lost a share `short`: its muscle's volume,
 * a ring's, is what it was.
 */
const outOf = (ri: number, ro: number, now: number, short: number) =>
  Math.sqrt(now * now + (ro * ro - ri * ri) / (1 - short));

/** How many rays the left ventricle's walls are found by. */
const RAYS = 20;

/**
 * The left ventricle's walls, where rays out of its cavity's middle meet
 * them, all but its floor. Each point keeps its place along the axis but
 * for the shortening, most at the floor and none at the tip, and goes in
 * toward the axis by the squeeze. What lies past a wall is the right
 * ventricle's: `septum` is the faces toward it, and `beyond` its free
 * wall as these rays meet it.
 */
function leftVentricle(
  { tissue, mm, whole }: Ground,
  floor: Pt,
  end: Pt,
): { handles: Handle[]; septum: Handle[]; beyond: Handle[] } {
  const axis = sub(end, floor);
  const along = unit(axis);
  const out = leftOf(axis);
  const length = Math.hypot(...axis);
  const short = (MITRAL_DOWN * mm) / length;
  const middle = mid(floor, end);
  const handles: Handle[] = [];
  const septum: Handle[] = [];
  const beyond: Handle[] = [];
  /** A point by its place along the axis, shortened, and off it. */
  const at = (far: number, off: number, t: number) =>
    add(
      add(
        add(floor, along, far),
        along,
        MITRAL_DOWN *
          mm *
          Math.min(1, Math.max(0, 1 - far / length)) *
          TIMES.ventricles(t),
      ),
      out,
      off,
    );
  for (let i = 0; i < RAYS; i++) {
    const turn = (2 * Math.PI * i) / RAYS;
    const way = add(
      [along[0] * Math.cos(turn), along[1] * Math.cos(turn)],
      out,
      Math.sin(turn),
    );
    const [run, past] = runsAlong(tissue, middle, way, whole.width);
    // The floor and the arteries' roots have landmarks of their own.
    if (run === undefined || Math.cos(turn) < -0.6) {
      continue;
    }
    const placed = run.map((r) => {
      const p = sub(add(middle, way, r), floor);
      return { far: dot(p, along), off: dot(p, out) };
    });
    const [i0, o0] = [placed[0]!, placed[1]!];
    // Less near the tip, which keeps its round.
    const by = LEFT_IN * (1 - ROUND_TIP * ease(i0.far / length, 0.7, 1.05));
    const narrow = (t: number) => squeezed(t, by, LEFT_ROUNDS);
    const inner: Handle = {
      at: at(i0.far, i0.off, 0),
      to: (t) => at(i0.far, i0.off * narrow(t), t),
    };
    const outer: Handle = {
      at: at(o0.far, o0.off, 0),
      to: (t) =>
        at(
          o0.far,
          Math.sign(o0.off) *
            outOf(
              Math.abs(i0.off),
              Math.max(Math.abs(i0.off), Math.abs(o0.off)),
              Math.abs(i0.off) * narrow(t),
              short * TIMES.ventricles(t),
            ),
          t,
        ),
    };
    handles.push(inner, outer);
    if (past !== undefined) {
      septum.push(outer);
      const wide = past[0] - run[1];
      for (const r of past) {
        beyond.push({
          at: add(middle, way, r),
          to: (t) =>
            add(
              outer.to(t),
              way,
              wide * squeezed(t, RIGHT_IN, RIGHT_ROUNDS) +
                (r - past[0]) * (1 + RIGHT_IN * TIMES.ventricles(t)),
            ),
        });
      }
    }
  }
  return { handles, septum, beyond };
}

/**
 * The right ventricle's free wall, at levels down its own axis: drawn in
 * toward the septum, wherever that has gone, and down by what its own
 * floor goes farther.
 */
function rightVentricle(
  { tissue, mm, whole }: Ground,
  floor: Pt,
  end: Pt,
  way: Pt,
  septum: readonly Handle[],
  levels: readonly number[],
): Handle[] {
  const axis = sub(end, floor);
  const short = (TRICUSPID_DOWN * mm) / Math.hypot(...axis);
  return levels.flatMap((f) => {
    const at = add(floor, axis, f);
    const run = runsAlong(tissue, at, way, whole.width).at(-1);
    const across = runsAlong(tissue, at, back(way), whole.width)[0];
    if (run === undefined || across === undefined) {
      return [];
    }
    const facing = add(at, way, -across[0]);
    const near = septum.reduce((a, b) =>
      dist(b.at, facing) < dist(a.at, facing) ? b : a,
    );
    const ri = run[0] + across[0];
    const ro = run[1] + across[0];
    const from = (t: number) =>
      add(
        add(facing, sub(near.to(t), near.at)),
        unit(axis),
        (TRICUSPID_DOWN - MITRAL_DOWN) * mm * (1 - f) * TIMES.ventricles(t),
      );
    const inner = (t: number) => ri * squeezed(t, RIGHT_IN, RIGHT_ROUNDS);
    return [
      { at: add(at, way, run[0]), to: (t) => add(from(t), way, inner(t)) },
      {
        at: add(at, way, run[1]),
        to: (t) =>
          add(
            from(t),
            way,
            outOf(ri, ro, inner(t), short * TIMES.ventricles(t)),
          ),
      },
    ];
  });
}

/**
 * Carries what lies above a ventricle's floor down with it: wholly at
 * the floor, and less the higher, to nothing at `held`, what hangs from
 * the great vessels and holds still: an atrium's roof, or a line from it
 * to an artery's far end.
 */
function drawnOut(
  { floor, ring, down }: Valve,
  held: readonly [Pt, Pt | undefined],
): (at: Pt) => (t: number) => Pt {
  const up = back(unit(down));
  const out = leftOf(down);
  const of = (p: Pt) => ({
    high: dot(sub(p, floor), up),
    off: dot(sub(p, floor), out),
  });
  const ends = held.filter((p) => p !== undefined).map(of);
  const [a, b] = [ends[0]!, ends.at(-1)!];
  return (at) => {
    const { high, off } = of(at);
    const f =
      a === b ? 0 : Math.min(1, Math.max(0, (off - a.off) / (b.off - a.off)));
    const tall = a.high + (b.high - a.high) * f;
    const share = Math.min(1, Math.max(0, 1 - high / tall));
    return (t) => add(at, sub(mid(ring[0].to(t), ring[1].to(t)), floor), share);
  };
}

/** The ways out of an atrium's middle to its walls: all but its floor. */
const atriumRays = Array.from(
  { length: 10 },
  (_, i) => 0.5 - (Math.PI + 1) * (i / 9),
);

/** An atrium's walls, which squeeze in about its middle. */
function atrium(
  { whole }: Ground,
  key: string,
  valve: Valve,
  artery?: { readonly far: Pt; readonly outline: readonly Pt[] },
): Handle[] {
  const outline = loopsOf(whole, key, "d")[0]!;
  const cut = loopsOf(whole, key, "section");
  const roof = roofOf(outline);
  const middle = mid(valve.floor, roof);
  const carried = drawnOut(valve, [roof, artery?.far]);
  return atriumRays.flatMap((turn) => {
    const way: Pt = [Math.cos(turn), Math.sin(turn)];
    const run = runsAlong((p) => within(cut, p), middle, way, whole.width).at(
      -1,
    );
    if (run === undefined) {
      return [];
    }
    return run.map((r, face): Handle => {
      const at = add(middle, way, r);
      const to = carried(at);
      // Its outer face gives less, and none where it lies on the artery.
      const held = artery?.outline.some((p) => dist(p, at) < 40) ?? false;
      const by = run[0] * ATRIUM_IN * (face === 0 ? 1 : held ? 0 : 0.6);
      return { at, to: (t) => add(to(t), way, -by * TIMES.atria(t)) };
    });
  });
}

/** An outline's highest point. */
const roofOf = (outline: readonly Pt[]): Pt =>
  outline.reduce((a, b) => (b[1] < a[1] ? b : a));

/** How far apart the points of an outline that bends lie, in pixels. */
const BENDS = 8;
/** How far through a leaflet, from its atrium's face, that edge is held. */
const BEHIND = 0.75;
/** How many places a shut curtain's edge is held along each leaflet. */
const ALONG = 10;
/** How near two of the walls' landmarks may lie, in pixels. */
const NEAR = 14;

const still_ = (at: Pt): Handle => ({ at, to: () => at });

// ----- The four chambers --------------------------------------------------------------

/**
 * The four chambers, cut from top to tip through the valves between
 * them: both sides at once. The arteries' valves lie off the cut.
 */
export function chambersBeat(still: Still): FigureMotion {
  const { fig } = still;
  const keys = ["tricuspid_valve", "mitral_valve"] as const;
  const walls = fig.parts
    .map((p) => p.key)
    .filter((k) => k !== "papillary_muscles" && !k.endsWith("_valve"));
  const ground = groundOf(still, walls);
  const { whole, mm } = ground;
  const cutsOf = (key: string) =>
    leafletsBy(
      fig.parts.find((p) => p.key === key)!.section!,
      ground,
      "left_ventricle",
    );
  const { leaflets: right } = cutsOf(keys[0]);
  const { leaflets: left, apex } = cutsOf(keys[1]);
  const floor = mid(left[0].hinge, left[1].hinge);
  const tricuspid = valveOf(
    right,
    apex,
    mm,
    [TRICUSPID_DOWN, MITRAL_DOWN],
    TRICUSPID_RING,
  );
  const mitral = valveOf(
    left,
    apex,
    mm,
    [MITRAL_DOWN, MITRAL_DOWN],
    MITRAL_RING,
  );

  const { handles, septum } = leftVentricle(
    ground,
    floor,
    endOf(ground, "left_ventricle", floor),
  );
  const endR = endOf(ground, "right_ventricle", tricuspid.floor);
  const muscle = apart(
    [
      ...tricuspid.ring,
      ...mitral.ring,
      ...handles,
      ...rightVentricle(
        ground,
        tricuspid.floor,
        endR,
        leftOf(sub(endR, tricuspid.floor)),
        septum,
        [0.2, 0.45, 0.7, 0.92],
      ),
      ...atrium(ground, "right_atrium", tricuspid),
      ...atrium(ground, "left_atrium", mitral),
    ],
    NEAR,
  );
  const warps = [warpBy(muscle, BEAT, KEYS)];
  const papillary = still.draw({ parts: ["papillary_muscles"] });
  const parts: MovingPart[] = [
    ...walls.map((key) => ({ key, pieces: [pieceOf(whole, key, 0)] })),
    {
      key: "papillary_muscles",
      pieces: [pieceOf(papillary, "papillary_muscles", 0)],
    },
  ];

  for (const [key, valve] of [
    [keys[0], tricuspid],
    [keys[1], mitral],
  ] as const) {
    const { leaflets, ring, lines, down } = valve;
    const [a, b] = [ring[0].at, ring[1].at];
    const far = still.draw({ parts: [...walls, key], uncut: [key] });
    // A scrap of it on the wall's side of a leaflet's cut goes with that
    // leaflet; the rest is the curtain.
    const isScrap = (l: readonly Pt[], i: 0 | 1) => {
      const { hinge, edge } = leaflets[i];
      const line = sub(edge, hinge);
      const side = (p: Pt) => {
        const q = sub(p, hinge);
        return Math.sign(line[0] * q[1] - line[1] * q[0]);
      };
      const inner = side(mid(a, b));
      return l.filter((p) => side(p) !== inner).length > l.length * 0.6;
    };
    const scraps = ([0, 1] as const).map((i) =>
      piecesWhere(far, key, (l) => isScrap(l, i)),
    );
    const curtain = piecesWhere(
      far,
      key,
      (l) => !isScrap(l, 0) && !isScrap(l, 1),
    );
    // The curtain hangs from the ring by a frame of two lines, the ring's
    // and its own free edge, which is drawn up to where the leaflets' cuts
    // lie, and out to their hinges, so that nothing shows between.
    const along = unit(sub(b, a));
    const below = unit(add(down, along, -dot(down, along)));
    const wide = dist(a, b);
    const outline = curtain.d
      .flatMap((l) => denser(decodeLoop(l) as Pt[], 3))
      .map((p) => sub(p, a))
      .map((p) => ({ f: dot(p, along) / wide, deep: dot(p, below) }));
    const [f0, f1] = [
      Math.min(...outline.map((p) => p.f)),
      Math.max(...outline.map((p) => p.f)),
    ];
    const frame = Array.from({ length: 2 * ALONG + 1 }, (_, i) => i).flatMap(
      (i): Handle[] => {
        const g = i / (2 * ALONG);
        const f = f0 + (f1 - f0) * g;
        const near = outline.filter((p) => Math.abs(p.f - f) < 0.02);
        const deep = Math.max(...near.map((p) => p.deep));
        const high = Math.min(...near.map((p) => p.deep));
        const on = (t: number, x: number) =>
          mid(ring[0].to(t), ring[1].to(t), x);
        // Behind one leaflet to where they meet, and back along
        // the other's.
        const [line, part] =
          i <= ALONG ? [lines[0], i / ALONG] : [lines[1], 2 - i / ALONG];
        const s = part * (line.long - line.pressed / 2);
        const free = line.handle(s, line.behind(s)).to;
        const at = mid(a, b, f);
        const handle = (d: number, then: (t: number) => Pt): Handle => ({
          at: add(at, below, d),
          to: (t) => mid(add(on(t, f), below, d), then(t), TIMES.inlets(t)),
        });
        return [
          handle(high, (t) => add(on(t, g), below, Math.min(0, high))),
          ...(deep - high > NEAR ? [handle(deep, free)] : []),
        ];
      },
    );
    const n = warps.length;
    warps.push(
      warpBy(frame, BEAT, KEYS),
      ...([0, 1] as const).map((i) => warpBy(ribbon(lines[i]), BEAT, KEYS)),
    );
    parts.push({
      key,
      pieces: [
        bendable({ warp: n, ...curtain }, BENDS),
        ...scraps.flatMap((s, i) =>
          s.d.length === 0 ? [] : [{ warp: n + 1 + i, ...s }],
        ),
        ...leaflets.map((l, i) =>
          bendable({ warp: n + 1 + i, d: [l.loop], section: [l.loop] }, BENDS),
        ),
      ],
    });
  }
  return { prop: "heartbeat", to: BEAT, round: true, parts, warps };
}

// ----- The left side --------------------------------------------------------------------

/**
 * The heart's left side, cut lengthwise through the mitral valve, the
 * aortic valve and the tip: what neither the four chambers' cut nor the
 * valves from above show, that one valve is shut while the other is
 * open.
 */
export function leftSideBeat(still: Still): FigureMotion {
  const walls = ["ventricles", "left_atrium", "aorta"];
  const ground = groundOf(still, walls);
  const { whole, mm } = ground;
  const inner = [...walls, "papillary_muscles"];

  // Each leaflet of the mitral valve alone, its cords with it.
  const drawnLeafs = [0, 1].map((i) =>
    still.draw({
      parts: [...inner, "mitral_valve"],
      mesh: { mitral_valve: i },
    }),
  );
  // A leaflet's own cut hangs from the ring, beneath the atrium; the rest
  // are its cords'.
  const roof = roofOf(loopsOf(whole, "left_atrium", "d")[0]!);
  const cuts = drawnLeafs.map((l) => {
    const near = (enc: string) =>
      Math.min(...(decodeLoop(enc) as Pt[]).map((p) => dist(p, roof)));
    return l.parts
      .find((p) => p.key === "mitral_valve")!
      .section!.reduce((a, b) => (near(b) < near(a) ? b : a));
  });
  const { leaflets, apex } = leafletsBy(cuts, ground, "ventricles");
  const leafs = leaflets.map((l) => drawnLeafs[cuts.indexOf(l.loop)]!);
  const floor = mid(leaflets[0].hinge, leaflets[1].hinge);
  const mitral = valveOf(
    leaflets,
    apex,
    mm,
    [MITRAL_DOWN, MITRAL_DOWN],
    MITRAL_RING,
  );

  // The aortic valve's two cut cusps: each a pocket, hung from the wall
  // behind it and met by the other at the middle.
  const cusps = [0, 1].map((i) =>
    still.draw({
      parts: [...walls, "aortic_valve"],
      mesh: { aortic_valve: i },
    }),
  );
  const pockets = cusps.map((c) => loopsOf(c, "aortic_valve", "section")[0]);
  const met = pockets.filter((p) => p !== undefined);
  if (met.length !== 2) {
    throw new Error(`the cut crosses ${met.length} cusps, not two`);
  }
  const middle = mid(mid(...endsOf(met[0]!)), mid(...endsOf(met[1]!)));
  const root: Handle[] = [];
  const down = unit(sub(apex, floor));
  const aorta = loopsOf(whole, "aorta", "d")[0]!;
  const far = aorta.reduce((a, b) =>
    dist(b, middle) > dist(a, middle) ? b : a,
  );
  const up = unit(sub(far, middle));
  const drawn = drawnOut(mitral, [roof, far]);
  const carried = (at: Pt): Handle => ({ at, to: drawn(at) });
  const folds = pockets.map((pocket): Handle[] => {
    if (pocket === undefined) {
      return [];
    }
    const center = mid(...endsOf(pocket));
    let out = sub(center, middle);
    out = unit(add(out, up, -dot(out, up)));
    const by = (f: (p: Pt) => number) =>
      pocket.reduce((a, b) => (f(b) > f(a) ? b : a));
    // Where it hangs from the wall, its bottom, and its free edge.
    const wall = by((p) => dot(p, out) + dot(p, up));
    const free = by((p) => dot(p, up) - dot(p, out));
    const bottom = by((p) => -dot(p, up));
    const rise = dot(sub(free, bottom), up);
    const wide = dot(sub(wall, free), out);
    const fixed = [wall, bottom, add(wall, up, -rise / 2)].map(carried);
    root.push(...fixed.slice(0, 2));
    const folding = (at: Pt, share: number): Handle => {
      const { to } = carried(at);
      return {
        at,
        to: (t) =>
          add(to(t), out, wide * (1 - CUSP_GAP) * share * TIMES.outlets(t)),
      };
    };
    return [
      ...fixed,
      folding(free, 1),
      folding(add(free, up, -rise / 2), 0.85),
    ];
  });

  // The papillary muscles, which hold the cords' ends.
  const papillary = still.draw({ parts: inner });
  const tips = leafs.map((l, i) => {
    const pts = loopsOf(l, "mitral_valve", "d").flat();
    const { hinge } = leaflets[i]!;
    return pts.reduce((a, b) => (dist(b, hinge) > dist(a, hinge) ? b : a));
  });
  const end = endOf(ground, "ventricles", floor);
  const long = dist(floor, end);
  const holding = tips.map((at): Handle => ({
    at,
    to: (t) =>
      add(
        at,
        down,
        MITRAL_DOWN *
          mm *
          Math.max(0, 1 - dot(sub(at, floor), down) / long) *
          TIMES.ventricles(t),
      ),
  }));
  const { handles, beyond } = leftVentricle(ground, floor, end);
  const muscle = apart(
    [
      ...mitral.ring,
      ...root,
      ...holding,
      ...handles,
      ...beyond,
      ...atrium(ground, "left_atrium", mitral, { far, outline: aorta }),
      ...aorta.filter((p) => dist(p, far) < 2).map(still_),
    ],
    NEAR,
  );
  const warps = [
    warpBy(muscle, BEAT, KEYS),
    ...leaflets.map((l, i) => {
      // Its crown, between hinge and edge, turns with them.
      const ring = mitral.ring[i]!;
      const edge = mitral.lines[i]!.handle(mitral.lines[i]!.long, 0);
      const loop = decodeLoop(l.loop) as Pt[];
      const crown = loop.reduce((a, b) =>
        dist(b, l.hinge) + dist(b, l.edge) > dist(a, l.hinge) + dist(a, l.edge)
          ? b
          : a,
      );
      const turned: Handle = {
        at: crown,
        to: (t) => {
          const u = sub(l.edge, l.hinge);
          const v = sub(edge.to(t), ring.to(t));
          const size = dot(u, u);
          const c = dot(u, v) / size;
          const s = (u[0] * v[1] - u[1] * v[0]) / size;
          const d = sub(crown, l.hinge);
          return add(ring.to(t), [c * d[0] - s * d[1], s * d[0] + c * d[1]]);
        },
      };
      return warpBy([ring, turned, edge, holding[i]!], BEAT, KEYS);
    }),
    ...folds.map((f) =>
      warpBy(f.length === 0 ? root.map((h) => h) : f, BEAT, KEYS),
    ),
  ];
  return {
    prop: "heartbeat",
    to: BEAT,
    round: true,
    parts: [
      ...walls.toReversed().map((key) => ({
        key,
        pieces: [pieceOf(whole, key, 0)],
      })),
      {
        key: "papillary_muscles",
        pieces: [pieceOf(papillary, "papillary_muscles", 0)],
      },
      {
        key: "mitral_valve",
        pieces: leafs.map((l, i) => pieceOf(l, "mitral_valve", i + 1)),
      },
      {
        key: "aortic_valve",
        pieces: cusps
          .map((c, i) => ({ c, i }))
          // The cusp the cut passes by lies behind the two it crosses.
          .sort((a, b) => folds[a.i]!.length - folds[b.i]!.length)
          .map(({ c, i }) => pieceOf(c, "aortic_valve", i + 3)),
      },
    ],
    warps,
  };
}
