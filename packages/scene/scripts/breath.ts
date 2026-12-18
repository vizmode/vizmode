/**
 * A breath, in the chest cut from side to side (motion.ts), two counts
 * of it: 0, breathed out; 1, as deep a breath in as there is; 2, out
 * again.
 *
 * Each rib turns on its own end at the spine: up, and out.
 * The diaphragm's domes are drawn down toward where it fastens low on
 * the ribs. A lung has no say: it stays on the ribs and the diaphragm
 * wherever they go, so its edges are found from theirs.
 */

import type { FigureMotion, MovingPart } from "../src/figure.ts";
import type { Handle, Pt, Still } from "./motion.ts";
import {
  add,
  apart,
  ease,
  loopsOf,
  mid,
  pieceOf,
  sub,
  warpBy,
} from "./motion.ts";

// What notebooks/anatomy.md has a source for.
/** How far the diaphragm's domes go down in the deepest breath, in millimeters. */
const DOME_DOWN = 54;
/** How much of that the heart goes, and the middle it lies on. */
const HEART_SHARE = 0.65;
/** How far a rib turns, in degrees, about the line from side to side and the one from front to back: the third's, and the seventh's. */
const THIRD = [11, 13] as const;
const SEVENTH = [7, 10] as const;

// What it judges.
/** How far before the ribs' ends at the spine the cut lies, in millimeters: this body's. */
const BEFORE = 100;

const BREATH = 2;
const KEYS = 13;
/** How much of the breath is in at a count. */
const IN = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

/** How far the nth rib turns, in radians: those past the third and the seventh by the same step, the first two as the third. */
const turnOf = (n: number) => {
  const by = (Math.max(3, n) - 3) / 4;
  return THIRD.map(
    (a, i) => ((a + (SEVENTH[i]! - a) * by) * Math.PI) / 180,
  ) as [number, number];
};

export function chestBreath(still: Still): FigureMotion {
  const { fig } = still;
  const mm = 1 / fig.unit!;
  const spine = still.draw({ parts: ["spine"] });
  const spineAt = loopsOf(spine, "spine", "d").flat();
  const middle =
    (Math.min(...spineAt.map(([x]) => x)) +
      Math.max(...spineAt.map(([x]) => x))) /
    2;
  /** How far out from the middle a point is, on either side. */
  const out = ([x]: Pt) => Math.abs(x - middle);
  const sideOf = ([x]: Pt) => (x < middle ? -1 : 1);

  // Each rib alone, with its end at the spine and its cut.
  const ribs = ([-1, 1] as const).flatMap((s) => {
    const all = Array.from({ length: 24 }, (_, i) => {
      const side = still.draw({ parts: ["ribs"], mesh: { ribs: i } });
      const pts = loopsOf(side, "ribs", "d").flat();
      const cut = loopsOf(side, "ribs", "section").flat();
      const head = pts.reduce((a, b) => (out(b) < out(a) ? b : a));
      const end =
        cut.length > 0
          ? mid(
              [
                Math.min(...cut.map(([x]) => x)),
                Math.min(...cut.map(([, y]) => y)),
              ],
              [
                Math.max(...cut.map(([x]) => x)),
                Math.max(...cut.map(([, y]) => y)),
              ],
            )
          : pts.reduce((a, b) => (out(b) > out(a) ? b : a));
      return { side, head, end, cut };
    });
    return all
      .filter((r) => sideOf(r.end) === s)
      .sort((a, b) => a.head[1] - b.head[1])
      .map((r, i) => {
        const [forth, round] = turnOf(i + 1);
        // Lifted by how far before its end at the spine a point is and
        // how far out, and put out by how far below.
        const moved =
          (p: Pt, before = BEFORE * mm) =>
          (t: number): Pt => {
            const [f, b] = [Math.sin(forth * IN(t)), Math.sin(round * IN(t))];
            return [
              p[0] + s * b * (p[1] - r.head[1]),
              p[1] - f * before - b * (out(p) - out(r.head)),
            ];
          };
        return { ...r, s, moved };
      });
  });

  // The ribs' inner faces, as the cut shows them: where the wall is.
  const wall = ribs.flatMap((r) =>
    r.cut.length === 0
      ? []
      : [
          {
            s: r.s,
            to: r.moved(r.cut.reduce((a, b) => (out(b) < out(a) ? b : a))),
          },
        ],
  );
  const wallAt = (s: number, y: number, t: number) => {
    const on = wall.filter((w) => w.s === s).map((w) => w.to(t));
    const i = Math.min(
      on.length - 1,
      Math.max(
        1,
        on.findIndex((p) => p[1] > y) === -1
          ? on.length - 1
          : on.findIndex((p) => p[1] > y),
      ),
    );
    const [a, b] = [on[i - 1]!, on[i]!];
    const f = Math.min(1, Math.max(0, (y - a[1]) / (b[1] - a[1])));
    return out(mid(a, b, f));
  };

  // The diaphragm: each side from where it fastens to its dome's top.
  const whole = still.draw({ parts: ["diaphragm", "ribs"] });
  const muscle = loopsOf(whole, "diaphragm", "d").flat();
  const cut = loopsOf(whole, "diaphragm", "section").flat();
  const domes = new Map(
    [-1, 1].map((s) => {
      const on = cut.filter((p) => sideOf(p) === s);
      return [
        s,
        {
          top: Math.min(...on.map(([, y]) => y)),
          foot: Math.max(...on.map(([, y]) => y)),
          wide: Math.max(...on.map(out)),
        },
      ];
    }),
  );
  const drawn =
    (p: Pt) =>
    (t: number): Pt => {
      const s = sideOf(p);
      const { top, foot, wide } = domes.get(s)!;
      const high = Math.min(1, Math.max(0, (foot - p[1]) / (foot - top)));
      // Its middle goes as far as the heart on it does.
      const share =
        1 - (1 - HEART_SHARE) * (1 - ease(out(p), 10 * mm, 95 * mm));
      const aside = ease(out(p), 0.6 * wide, 0.95 * wide);
      // Its rim rises with the ribs it fastens to.
      const fast = ease(out(p), 0.3 * wide, 0.7 * wide);
      const low = ribs.filter((r) => r.s === s && r.cut.length > 0).at(-1)!;
      const rise = low.end[1] - low.moved(low.end)(t)[1];
      const y =
        p[1] + DOME_DOWN * mm * share * high * IN(t) - rise * fast * (1 - high);
      const wider = wallAt(s, y, t) - wallAt(s, p[1], 0);
      return [p[0] + s * aside * wider, y];
    };

  // A lung: up the ribs, over the top, down beside the middle, and back
  // along the diaphragm.
  const lungs = (["right_lung", "left_lung"] as const).map((key) => {
    const side = still.draw({ parts: [key] });
    const loop = loopsOf(side, key, "d")[0]!;
    const by = (f: (p: Pt) => number) =>
      loop.reduce((a, b) => (f(b) > f(a) ? b : a));
    const top = by(([, y]) => -y);
    const foot = by((p) => out(p) + p[1]);
    const inner = by((p) => p[1] - out(p));
    const s = sideOf(foot);
    const first = ribs.find((r) => r.s === s)!;
    // Its top stays under the first rib.
    const up = (t: number) => first.moved(first.end)(t)[1] - first.end[1];
    const line = (p: Pt, a: Pt, b: Pt) => {
      const d = sub(b, a);
      const q = sub(p, a);
      return d[0] * q[1] - d[1] * q[0];
    };
    const handles = loop.map((at): Handle => {
      // Along the diaphragm: on the far side from the top of the line
      // between its two low corners, or near it.
      const base =
        Math.sign(line(at, inner, foot)) !==
          Math.sign(line(top, inner, foot)) ||
        Math.abs(line(at, inner, foot)) / Math.hypot(...sub(foot, inner)) <
          4 * mm ||
        drawnOver(at);
      if (base) {
        return { at, to: drawn(at) };
      }
      const outer =
        out(at) > out(mid(top, inner, 0.5)) + 8 * mm &&
        out(at) > out(top) - 4 * mm;
      const end = outer ? foot : inner;
      const down = Math.min(
        1,
        Math.max(0, (at[1] - top[1]) / (end[1] - top[1])),
      );
      return {
        at,
        to: (t) => {
          const y =
            at[1] + (drawn(end)(t)[1] - end[1]) * down + up(t) * (1 - down);
          return outer
            ? [at[0] + s * (wallAt(s, y, t) - wallAt(s, at[1], 0)), y]
            : [at[0], y];
        },
      };
    });
    return { key, side, handles: apart(handles, 8 * mm) };
  });
  /** Whether a point of a lung's edge lies just over the diaphragm's cut. */
  function drawnOver([x, y]: Pt): boolean {
    return cut.some(
      ([u, v]) => Math.abs(u - x) < 6 * mm && v - y > -mm && v - y < 8 * mm,
    );
  }

  // The windpipe, held in the neck, stretches down to where the heart is.
  const airways = still.draw({ parts: ["airways"] });
  const heart = still.draw({ parts: ["heart"] });
  const heartAt = loopsOf(heart, "heart", "d").flat();
  const pipe = loopsOf(airways, "airways", "d").flat();
  const [high, low] = [
    Math.min(...pipe.map(([, y]) => y)),
    Math.max(...pipe.map(([, y]) => y)),
  ];
  const heartDown = (t: number): Pt => [
    0,
    DOME_DOWN * mm * HEART_SHARE * IN(t),
  ];
  const stretched = [-1, 1].flatMap((s): Handle[] => {
    const [a, b]: [Pt, Pt] = [
      [middle + s * 40 * mm, high],
      [middle + s * 40 * mm, low],
    ];
    return [
      { at: a, to: () => a },
      { at: b, to: (t) => add(b, heartDown(t)) },
    ];
  });

  const center: Pt = mid(
    heartAt.reduce((a, b) => (b[0] < a[0] ? b : a)),
    heartAt.reduce((a, b) => (b[0] > a[0] ? b : a)),
  );
  const cage = still.draw({ parts: ["ribs"] });
  const muscles = still.draw({ parts: ["rib_muscles"] });
  const below = (p: Pt): Pt => [p[0], p[1] + 10 * mm];
  const warps = [warpBy([{ at: center, to: () => center }], BREATH, KEYS)];
  const push = (handles: readonly Handle[]) =>
    warps.push(warpBy(handles, BREATH, KEYS)) - 1;
  const parts: MovingPart[] = [
    { key: "spine", pieces: [pieceOf(spine, "spine", 0)] },
    {
      key: "ribs",
      pieces: [
        pieceOf(
          cage,
          "ribs",
          push(
            ribs.flatMap((r) => [
              { at: r.head, to: () => r.head },
              { at: r.end, to: r.moved(r.end) },
              { at: below(r.end), to: r.moved(below(r.end)) },
            ]),
          ),
        ),
      ],
    },
    {
      key: "rib_muscles",
      pieces: [
        pieceOf(
          muscles,
          "rib_muscles",
          push(
            ribs
              .filter((r) => r.cut.length > 0)
              .flatMap((r) => [
                { at: r.end, to: r.moved(r.end) },
                { at: below(r.end), to: r.moved(below(r.end)) },
              ]),
          ),
        ),
      ],
    },
    {
      key: "diaphragm",
      pieces: [
        pieceOf(
          whole,
          "diaphragm",
          push(
            apart(
              [...cut, ...muscle].map((at) => ({ at, to: drawn(at) })),
              10 * mm,
            ),
          ),
        ),
      ],
    },
    ...lungs.map((l) => ({
      key: l.key,
      pieces: [pieceOf(l.side, l.key, push(l.handles))],
    })),
    { key: "airways", pieces: [pieceOf(airways, "airways", push(stretched))] },
    {
      key: "heart",
      pieces: [
        pieceOf(
          heart,
          "heart",
          push([{ at: center, to: (t) => add(center, heartDown(t)) }]),
        ),
      ],
    },
  ];
  return { prop: "breath", to: BREATH, round: true, parts, warps };
}
