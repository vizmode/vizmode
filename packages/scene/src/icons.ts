/**
 * Icon: a small vocabulary of things, places, living things and signs,
 * drawn in the house style, for explainers that would otherwise spend a
 * hundred lines drawing a bowl before saying anything. Every drawing is
 * this file's own, under the project's license; none comes from an
 * icon library. An icon is a form, never a subject: a cave, a spear, a
 * cradle, not a particular one.
 *
 * Every icon is drawn on the 24-unit grid icon sets use, y down, then
 * mapped into a square `size` units across centered on 0,0. The style
 * is Box's: an outline in the icon's color around a fill tinted from
 * it, with details as lines or solid shapes in the same color, and an
 * accent color for what the thing holds or gives off (water, a flame).
 * Since they are all palette colors, a light theme restates them as it
 * does a Box. Stroke widths grow with `size`, so a large icon is not
 * spindly and a small one stays legible, rather than being scaled
 * after drawing, which would keep the stroke fixed.
 *
 * Shapes that overlap and read as one, the fingers and palm of a hand,
 * are drawn as a union: each shape's outline at twice the width, then
 * every fill over the inner halves, so only the outside edge shows.
 *
 * A vessel's `level` (0 to 1) fills it with its accent, a burner's or a
 * fire's sizes its flames, a factory's or a reactor's its smoke or
 * steam, a timer's or an hourglass's is the share of time gone, a
 * clock's is the hour (once round its face), a thermometer's is its
 * reading, a candle's is how much of it is left, footprints' is how
 * many have been made, and a chest's is how far it is open.
 *
 * Names and piece keys are identity: a committed story names them, and
 * transitions match on them, so they never change. New icons go after
 * the old ones, and new words for them go in ALIASES.
 */

import { PALETTE } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element } from "./draw.ts";
import { group, mix, path, text } from "./draw.ts";
import { RenderError } from "./flatten.ts";
import type { Matrix, Vec } from "./geometry.ts";
import { multiply, rotate, scale, translate } from "./geometry.ts";
import * as P from "./path.ts";
import { editDistance } from "./suggest.ts";

// ----- Drawing on the grid ------------------------------------------------

/**
 * How a shape is painted: `body` outlined over a tint, `line` stroked
 * only, `solid` filled in the color, `accent` filled in the accent,
 * `accentLine` stroked in the accent.
 */
type Role = "body" | "line" | "solid" | "accent" | "accentLine";

interface Shape {
  readonly key: string;
  readonly role: Role;
  /** Grid units, y down. */
  readonly d: P.Path;
  /** A heavier stroke, as a check mark or a pole wants. */
  readonly heavy?: boolean;
}

/** Shapes outlined as one: only the edge round all of them shows. */
interface Union {
  readonly key: string;
  readonly union: readonly P.Path[];
  readonly accent?: boolean;
}

/** An accent filling a vessel up to its level, clipped to its inside. */
interface Fill {
  readonly key: string;
  readonly fill: P.Path;
  /** The grid y of the vessel's bottom and of its brim. */
  readonly bottom: number;
  readonly brim: number;
  /** How full, 0 to 1, when it is not the icon's level. */
  readonly amount?: number;
  /** False leaves out the outline drawn again over the fill. */
  readonly edge?: boolean;
}

type Piece = Shape | Union | Fill;

const d = (svg: string): P.Path => P.parseSvgPath(svg);
const circle = (x: number, y: number, r: number): P.Path => P.circle(x, y, r);
const ellipse = (x: number, y: number, rx: number, ry: number): P.Path =>
  P.ellipse(x, y, rx, ry);
/** A rounded rectangle by its top-left corner on the grid. */
const box = (x: number, y: number, w: number, h: number, r = 0): P.Path =>
  P.rect(x, y, w, h, r);

const body = (key: string, p: P.Path): Shape => ({ key, role: "body", d: p });
const line = (key: string, p: P.Path, heavy = false): Shape => ({
  key,
  role: "line",
  d: p,
  heavy,
});
const solid = (key: string, p: P.Path): Shape => ({ key, role: "solid", d: p });
const accent = (key: string, p: P.Path): Shape => ({
  key,
  role: "accent",
  d: p,
});
const accentLine = (key: string, p: P.Path, heavy = false): Shape => ({
  key,
  role: "accentLine",
  d: p,
  heavy,
});

/** A path moved and scaled about a point, for flames sized by level. */
function grown(p: P.Path, about: Vec, sx: number, sy: number): P.Path {
  return P.transformPath(
    p,
    multiply(
      translate(about[0], about[1]),
      multiply(scale(sx, sy), translate(-about[0], -about[1])),
    ),
  );
}

/** A flame standing on `base`, `h` tall: a teardrop with a pointed top. */
function flame(cx: number, base: number, h: number, w: number): P.Path {
  const s = (v: number) => v.toFixed(3);
  return d(
    `M${s(cx)} ${s(base)} C${s(cx - w)} ${s(base)} ${s(cx - w)} ${s(base - h * 0.45)} ${s(cx - w * 0.55)} ${s(base - h * 0.62)} C${s(cx - w * 0.2)} ${s(base - h * 0.78)} ${s(cx)} ${s(base - h * 0.85)} ${s(cx)} ${s(base - h)} C${s(cx + w * 0.35)} ${s(base - h * 0.8)} ${s(cx + w)} ${s(base - h * 0.55)} ${s(cx + w)} ${s(base - h * 0.32)} C${s(cx + w)} ${s(base - h * 0.08)} ${s(cx + w * 0.6)} ${s(base)} ${s(cx)} ${s(base)} Z`,
  );
}

/** The shapes of a hand, palm up, fingers spread a little. */
function handShapes(): P.Path[] {
  return [
    box(6.5, 10, 10.5, 11, 3.5),
    box(6.6, 4.2, 2.6, 9, 1.3),
    box(9.4, 2.6, 2.6, 10, 1.3),
    box(12.2, 3.2, 2.6, 10, 1.3),
    box(15, 5.4, 2.4, 8, 1.2),
    P.transformPath(box(3.2, 11.5, 2.6, 7.5, 1.3), rotAbout([4.5, 18], 35)),
  ];
}

function rotAbout(c: Vec, degrees: number): Matrix {
  // Degrees clockwise on the y-down grid, as an icon is drawn.
  return multiply(
    translate(c[0], c[1]),
    multiply(rotate((degrees * Math.PI) / 180), translate(-c[0], -c[1])),
  );
}

/** A person as a pictogram: a head over shoulders, at x, scaled by s. */
function figure(x: number, s: number, top: number): P.Path[] {
  const k = (v: number) => v * s;
  return [
    circle(x, top + k(3.2), k(3)),
    d(
      `M${x - k(6)} ${top + k(17.5)} V${top + k(12)} C${x - k(6)} ${top + k(9)} ${x - k(3.5)} ${top + k(7.6)} ${x} ${top + k(7.6)} C${x + k(3.5)} ${top + k(7.6)} ${x + k(6)} ${top + k(9)} ${x + k(6)} ${top + k(12)} V${top + k(17.5)} Z`,
    ),
  ];
}

/** A shield, its top edge at y, centered on x. */
function shieldAt(x: number, y: number, w: number): P.Path {
  const h = w * 1.25;
  return d(
    `M${x - w / 2} ${y} H${x + w / 2} V${y + h * 0.45} C${x + w / 2} ${y + h * 0.78} ${x + w * 0.22} ${y + h * 0.92} ${x} ${y + h} C${x - w * 0.22} ${y + h * 0.92} ${x - w / 2} ${y + h * 0.78} ${x - w / 2} ${y + h * 0.45} Z`,
  );
}

// ----- The vocabulary -----------------------------------------------------

interface Def {
  /** Default colors: the outline's, and the accent's. */
  readonly color: string;
  readonly accent?: string;
  /** What `level` means to it, for the author; absent, it reads none. */
  readonly level?: number;
  /** Turns the drawing on the grid, degrees clockwise. */
  readonly turn?: number;
  draw(level: number): Piece[];
}

const BOWL = "M3 10.5 H21 C21 16.4 17 20 12 20 C7 20 3 16.4 3 10.5 Z";
const POT =
  "M4.5 9 H19.5 V17.5 C19.5 19.2 18.2 20.5 16.5 20.5 H7.5 C5.8 20.5 4.5 19.2 4.5 17.5 Z";
const CUP =
  "M5 8 H16 V16.5 C16 18.8 14.3 20.5 12 20.5 H9 C6.7 20.5 5 18.8 5 16.5 Z";
const BOTTLE =
  "M9.5 6 H14.5 V7 C14.5 8 17 8.8 17 11 V19.5 C17 20.6 16.1 21.5 15 21.5 H9 C7.9 21.5 7 20.6 7 19.5 V11 C7 8.8 9.5 8 9.5 7 Z";
const SPRAY =
  "M6.5 11 H14 V19.8 C14 20.8 13.3 21.5 12.3 21.5 H8.2 C7.2 21.5 6.5 20.8 6.5 19.8 Z";
const BUCKET =
  "M4.5 9 H19.5 L18 20 C17.9 20.8 17.2 21.4 16.4 21.4 H7.6 C6.8 21.4 6.1 20.8 6 20 Z";

/**
 * A bare right foot's print about 0,0, toes up: the sole, narrow at the
 * arch on its inner side, and its toes, the big one innermost.
 */
const BARE_FOOT: P.Path = [
  ...d(
    "M-0.2 -4 C-2.2 -4 -2.6 -2 -2.2 0 C-1.9 1.5 -1.2 2.2 -1.4 3.4 C-1.6 4.6 -0.8 5.2 0.2 5.2 C1.4 5.2 2 4.4 1.9 3 C1.8 1.6 2.4 0.4 2.3 -1.2 C2.2 -3 1.4 -4 -0.2 -4 Z",
  ),
  ...circle(-1.35, -5.35, 0.8),
  ...circle(0.25, -5.75, 0.62),
  ...circle(1.4, -5.3, 0.52),
  ...circle(2.25, -4.4, 0.45),
];

const ICONS: Readonly<Record<string, Def>> = {
  // Kitchen
  bowl: {
    color: "ink",
    accent: "yellow",
    level: 0,
    draw: () => [
      body("body", d(BOWL)),
      { key: "liquid", fill: d(BOWL), bottom: 20, brim: 11.5 },
      line("base", d("M9 20.5 H15")),
    ],
  },
  pan: {
    color: "ink",
    draw: () => [
      body(
        "handle",
        d("M16.8 12.4 L22.2 10.6 C22.8 10.4 23.3 11.6 22.7 11.9 L17.4 14.4 Z"),
      ),
      body(
        "body",
        d(
          "M1.5 11.5 H18 L17 15.3 C16.7 16.4 15.9 17 14.8 17 H4.7 C3.6 17 2.8 16.4 2.5 15.3 Z",
        ),
      ),
    ],
  },
  pot: {
    color: "ink",
    accent: "blue",
    level: 0,
    draw: () => [
      line("handleL", d("M4.5 11.5 H2.5")),
      line("handleR", d("M19.5 11.5 H21.5")),
      body("body", d(POT)),
      { key: "liquid", fill: d(POT), bottom: 20.5, brim: 10 },
      line("lid", d("M3.5 9 H20.5 M10.5 9 C10.5 6.8 13.5 6.8 13.5 9"), true),
    ],
  },
  burner: {
    color: "ink",
    accent: "orange",
    level: 1,
    draw: (level) => {
      const h = 9 * level;
      const flames =
        h <= 0.05
          ? []
          : [
              accent("flameL", flame(7.5, 15.5, h * 0.72, 2)),
              accent("flameM", flame(12, 15.5, h, 2.4)),
              accent("flameR", flame(16.5, 15.5, h * 0.72, 2)),
            ];
      return [
        ...flames,
        line("grate", d("M3 16 H21"), true),
        body("body", box(4, 17.5, 16, 4, 1)),
        solid("knob", circle(12, 19.5, 1)),
      ];
    },
  },
  cup: {
    color: "ink",
    accent: "orange-dark",
    level: 0,
    draw: () => [
      line("handle", d("M16 10.5 H17.5 C20 10.5 20 15.5 17.5 15.5 H16")),
      body("body", d(CUP)),
      { key: "liquid", fill: d(CUP), bottom: 20.5, brim: 9 },
    ],
  },
  bottle: {
    color: "ink",
    accent: "teal",
    level: 0,
    draw: () => [
      body("body", d(BOTTLE)),
      { key: "liquid", fill: d(BOTTLE), bottom: 21.5, brim: 9 },
      solid("cap", box(9, 2.5, 6, 3.5, 0.8)),
      line("band", box(7, 13, 10, 4.5)),
    ],
  },
  board: {
    color: "orange-light",
    draw: () => [
      {
        key: "board",
        union: [box(2, 6.5, 16, 11, 2), box(16, 9.5, 6, 5, 1.6)],
      },
      line("hole", circle(19.6, 12, 0.9)),
      line("grain", d("M4.5 10 H12.5 M6 14 H14")),
    ],
  },
  knife: {
    color: "ink",
    turn: -25,
    draw: () => [
      body(
        "blade",
        d("M1.8 11.2 L15.5 9.2 V14.6 H7.5 C4.8 14.6 2.6 13.4 1.8 11.2 Z"),
      ),
      solid("handle", box(15.5, 10, 7, 3.8, 1.6)),
    ],
  },
  spoon: {
    color: "ink",
    turn: -30,
    draw: () => [
      body("bowl", ellipse(7, 12, 4.8, 3.2)),
      solid(
        "handle",
        d(
          "M11.5 11 H21.2 C22 11 22.5 11.5 22.5 12 C22.5 12.5 22 13 21.2 13 H11.5 Z",
        ),
      ),
    ],
  },
  whisk: {
    color: "ink",
    draw: () => [
      line(
        "wires",
        d("M12 2 C18 2 18 13.5 12 14 C6 13.5 6 2 12 2 Z M12 2 V14"),
      ),
      solid("handle", box(10.8, 14, 2.4, 8, 1.2)),
    ],
  },
  egg: {
    color: "ink",
    draw: () => [
      body(
        "shell",
        d(
          "M12 3 C16 3 18.5 9 18.5 14 C18.5 18 15.5 21 12 21 C8.5 21 5.5 18 5.5 14 C5.5 9 8 3 12 3 Z",
        ),
      ),
      line("shine", d("M8.5 13 C8.5 10.5 9.4 8.4 10.6 7")),
    ],
  },
  // Cleaning
  spray: {
    color: "ink",
    accent: "teal",
    level: 0.6,
    draw: () => [
      body("body", d(SPRAY)),
      { key: "liquid", fill: d(SPRAY), bottom: 21.5, brim: 12 },
      body("neck", box(8, 8.5, 4.5, 2.5)),
      body("head", d("M6.5 4 H15 L17 5.5 V8.5 H6.5 Z")),
      line("trigger", d("M12.5 8.5 L14 11.5")),
      accent("mist", [
        ...circle(19.5, 4.5, 0.7),
        ...circle(21.3, 6.5, 0.7),
        ...circle(19.6, 8.5, 0.7),
      ]),
    ],
  },
  glove: {
    color: "yellow",
    draw: () => [
      { key: "glove", union: handShapes() },
      body("cuff", box(6, 19, 11.5, 3.5, 1)),
    ],
  },
  brush: {
    color: "ink",
    draw: () => [
      line(
        "bristles",
        d(
          "M6 14 V19.5 M8.4 14 V19.5 M10.8 14 V19.5 M13.2 14 V19.5 M15.6 14 V19.5 M18 14 V19.5",
        ),
      ),
      body("handle", d("M7.5 9.5 C7.5 4.5 16.5 4.5 16.5 9.5")),
      body("block", box(4, 9, 16, 5, 1.5)),
    ],
  },
  sponge: {
    color: "yellow",
    draw: () => [
      body("body", box(3.5, 7, 17, 10.5, 2.5)),
      line("pores", [
        ...circle(8, 10.5, 0.9),
        ...circle(12.5, 12.8, 1.1),
        ...circle(16.5, 10, 0.8),
        ...circle(9, 14.8, 0.7),
        ...circle(16, 14.8, 0.9),
      ]),
    ],
  },
  cloth: {
    color: "blue",
    draw: () => [
      body(
        "body",
        d(
          "M3.5 7.5 L19.5 5.5 C20.3 5.4 20.8 5.9 20.9 6.6 L21.8 15.4 C21.9 16.2 21.4 16.8 20.6 16.9 L5 18.5 C4.2 18.6 3.6 18 3.5 17.2 Z",
        ),
      ),
      line("stripes", d("M4.5 9.5 L20.2 7.5 M5 15.5 L21 13.6")),
    ],
  },
  bucket: {
    color: "ink",
    accent: "blue",
    level: 0.6,
    draw: () => [
      line("handle", d("M5 9 C5 2.5 19 2.5 19 9")),
      body("body", d(BUCKET)),
      { key: "liquid", fill: d(BUCKET), bottom: 21.4, brim: 10 },
      line("rim", d("M4 9 H20"), true),
    ],
  },
  // Body and feeling
  hand: {
    color: "ink",
    draw: () => [{ key: "hand", union: handShapes() }],
  },
  heart: {
    color: "red",
    draw: () => [
      body(
        "heart",
        d(
          "M12 20.5 C12 20.5 3 15 3 8.8 C3 6 5.2 3.8 7.8 3.8 C9.6 3.8 11.2 4.8 12 6.3 C12.8 4.8 14.4 3.8 16.2 3.8 C18.8 3.8 21 6 21 8.8 C21 15 12 20.5 12 20.5 Z",
        ),
      ),
    ],
  },
  paw: {
    color: "ink",
    draw: () => [
      solid(
        "pad",
        d(
          "M12 11.5 C15.6 11.5 18.3 15.2 17.8 17.8 C17.3 20.4 14.2 19.6 12 19.6 C9.8 19.6 6.7 20.4 6.2 17.8 C5.7 15.2 8.4 11.5 12 11.5 Z",
        ),
      ),
      solid("toes", [
        ...P.transformPath(
          ellipse(4.8, 10.6, 1.9, 2.5),
          rotAbout([4.8, 10.6], -25),
        ),
        ...ellipse(9.4, 6, 2, 2.7),
        ...ellipse(14.6, 6, 2, 2.7),
        ...P.transformPath(
          ellipse(19.2, 10.6, 1.9, 2.5),
          rotAbout([19.2, 10.6], 25),
        ),
      ]),
    ],
  },
  person: {
    color: "ink",
    draw: () => {
      const [head, torso] = figure(12, 1.15, 1.5);
      return [body("body", torso!), body("head", head!)];
    },
  },
  people: {
    color: "ink",
    draw: () => {
      const [h1, t1] = figure(7.5, 0.85, 5.5);
      const [h2, t2] = figure(16.5, 0.85, 5.5);
      const [h3, t3] = figure(12, 1, 3.5);
      return [
        body("bodyL", t1!),
        body("headL", h1!),
        body("bodyR", t2!),
        body("headR", h2!),
        body("body", t3!),
        body("head", h3!),
      ];
    },
  },
  // Signs
  check: {
    color: "green",
    draw: () => [line("check", d("M4.5 12.5 L9.5 17.5 L19.5 6.5"), true)],
  },
  cross: {
    color: "red",
    draw: () => [line("cross", d("M6 6 L18 18 M18 6 L6 18"), true)],
  },
  warning: {
    color: "yellow",
    draw: () => [
      body(
        "sign",
        d(
          "M10.3 4 C11 2.7 13 2.7 13.7 4 L21.6 18.3 C22.3 19.6 21.4 21 19.9 21 H4.1 C2.6 21 1.7 19.6 2.4 18.3 Z",
        ),
      ),
      line("bar", d("M12 9 V14"), true),
      solid("dot", circle(12, 17.3, 1.1)),
    ],
  },
  star: {
    color: "yellow",
    draw: () => [
      body(
        "star",
        d(
          "M12 2.8 L14.8 8.6 L21.2 9.4 L16.5 13.8 L17.7 20.2 L12 17.1 L6.3 20.2 L7.5 13.8 L2.8 9.4 L9.2 8.6 Z",
        ),
      ),
    ],
  },
  timer: {
    color: "ink",
    accent: "red",
    level: 0.25,
    draw: (level) => {
      const c: Vec = [12, 13.5];
      const r = 8;
      // Clockwise from twelve o'clock on the y-down grid.
      const at = (t: number): Vec => [
        c[0] + r * 0.78 * Math.sin(2 * Math.PI * t),
        c[1] - r * 0.78 * Math.cos(2 * Math.PI * t),
      ];
      const gone = Math.min(Math.max(level, 0), 1);
      const wedge: Piece[] = [];
      if (gone > 0.002) {
        const pts: Vec[] = [c];
        const steps = Math.max(2, Math.ceil(gone * 48));
        for (let i = 0; i <= steps; i++) {
          pts.push(at((gone * i) / steps));
        }
        wedge.push(accent("elapsed", P.polyline(pts, true)));
      }
      return [
        solid("button", box(10.5, 2, 3, 2.5, 0.6)),
        line("stem", d("M12 4.5 V5.5")),
        body("face", circle(c[0], c[1], r)),
        ...wedge,
        line("hand", P.polyline([c, at(gone)]), true),
        solid("pin", circle(c[0], c[1], 1)),
      ];
    },
  },
  bell: {
    color: "yellow",
    draw: () => [
      solid("clapper", circle(12, 20, 1.6)),
      body(
        "bell",
        d(
          "M6 16.5 V11 C6 7.5 8.7 5 12 5 C15.3 5 18 7.5 18 11 V16.5 L19.5 18.5 H4.5 Z",
        ),
      ),
      solid("knob", circle(12, 3.8, 1.1)),
    ],
  },
  bulb: {
    color: "yellow",
    draw: () => [
      body(
        "glass",
        d(
          "M12 2.5 C15.9 2.5 19 5.5 19 9.3 C19 11.8 17.6 13.5 16 14.9 V16.5 H8 V14.9 C6.4 13.5 5 11.8 5 9.3 C5 5.5 8.1 2.5 12 2.5 Z",
        ),
      ),
      line("filament", d("M10 13.5 V11 L12 9 L14 11 V13.5")),
      line("base", d("M8.5 18.8 H15.5 M9.5 21.2 H14.5"), true),
    ],
  },
  lock: {
    color: "ink",
    draw: () => [
      line(
        "shackle",
        d("M8 11 V8 C8 5.5 9.8 3.6 12 3.6 C14.2 3.6 16 5.5 16 8 V11"),
        true,
      ),
      body("body", box(5, 11, 14, 10, 2)),
      solid("keyhole", [...circle(12, 15, 1.3), ...box(11.4, 15, 1.2, 3, 0.4)]),
    ],
  },
  key: {
    color: "gold",
    draw: () => [
      line("shaft", d("M10.5 12 H21 M17.5 12 V15 M20.5 12 V14.5"), true),
      body("bow", circle(7, 12, 4)),
      line("hole", circle(6, 12, 1.3)),
    ],
  },
  flag: {
    color: "red",
    draw: () => [
      body("flag", d("M5.5 4 H19 L16 8.5 L19 13 H5.5 Z")),
      line("pole", d("M5 21.5 V2.5"), true),
    ],
  },
  // Home and nature
  house: {
    color: "ink",
    draw: () => [
      body("house", d("M4.5 11 L12 4 L19.5 11 V20.5 H4.5 Z")),
      line("roof", d("M2.5 12.5 L12 3.8 L21.5 12.5"), true),
      line("door", box(10, 14.5, 4, 6, 0.5)),
    ],
  },
  phone: {
    color: "ink",
    draw: () => [
      body("body", box(7, 2.5, 10, 19, 2)),
      line("screen", box(8.6, 5, 6.8, 12, 0.5)),
      solid("button", circle(12, 19.2, 0.8)),
    ],
  },
  book: {
    color: "ink",
    draw: () => [
      body(
        "pages",
        d(
          "M12 6 C9.5 4.5 6 4.2 3 5 V19 C6 18.2 9.5 18.5 12 20 C14.5 18.5 18 18.2 21 19 V5 C18 4.2 14.5 4.5 12 6 Z",
        ),
      ),
      line("spine", d("M12 6 V20")),
    ],
  },
  camera: {
    color: "ink",
    draw: () => [
      body(
        "body",
        d(
          "M3 8.5 C3 7.7 3.7 7 4.5 7 H7.5 L9 4.5 H15 L16.5 7 H19.5 C20.3 7 21 7.7 21 8.5 V18 C21 18.8 20.3 19.5 19.5 19.5 H4.5 C3.7 19.5 3 18.8 3 18 Z",
        ),
      ),
      line("lens", circle(12, 13, 4)),
      solid("flash", circle(18, 9.8, 0.7)),
    ],
  },
  leaf: {
    color: "green",
    draw: () => [
      body(
        "leaf",
        d("M4.5 19.5 C4.5 10.5 10 4 20 4 C20 13.5 14 19.5 5.5 19.5 Z"),
      ),
      line("vein", d("M4.5 19.5 C8 15.5 11.5 12 16 8")),
    ],
  },
  sun: {
    color: "yellow",
    draw: () => {
      const rays: string[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const p = (r: number) =>
          `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
        rays.push(`M${p(7)} L${p(9.6)}`);
      }
      return [
        line("rays", d(rays.join(" ")), true),
        body("disc", circle(12, 12, 4.5)),
      ];
    },
  },
  moon: {
    color: "yellow-light",
    draw: () => [
      body(
        "moon",
        d(
          "M14.5 3 C9.5 3.5 6 7.7 6 12.5 C6 17.5 10 21.2 15 21.2 C17.3 21.2 19.4 20.4 21 19 C15.6 18.6 12 15 12 10.8 C12 7.6 12.9 5 14.5 3 Z",
        ),
      ),
    ],
  },
  cloud: {
    color: "blue-light",
    draw: () => [
      body(
        "cloud",
        d(
          "M7 18.5 C4.5 18.5 2.8 16.7 2.8 14.5 C2.8 12.4 4.4 10.8 6.5 10.7 C7.2 7.6 9.5 5.5 12.4 5.5 C15.6 5.5 18 7.8 18.4 10.9 C20.2 11.2 21.5 12.7 21.5 14.7 C21.5 16.8 19.9 18.5 17.9 18.5 Z",
        ),
      ),
    ],
  },
  drop: {
    color: "blue",
    draw: () => [
      body(
        "drop",
        d(
          "M12 2.8 C12 2.8 5.5 10.5 5.5 14.5 C5.5 18.1 8.4 21 12 21 C15.6 21 18.5 18.1 18.5 14.5 C18.5 10.5 12 2.8 12 2.8 Z",
        ),
      ),
    ],
  },
  bolt: {
    color: "yellow",
    draw: () => [
      body("bolt", d("M13.5 2.5 L5 13.5 H11 L10 21.5 L19 10 H13 Z")),
    ],
  },
  coin: {
    color: "gold",
    draw: () => [
      body("coin", circle(12, 12, 8.5)),
      line("rim", circle(12, 12, 5.8)),
    ],
  },
  fire: {
    color: "orange",
    accent: "yellow",
    level: 1,
    draw: (level) => {
      if (level <= 0.02) {
        return [line("logs", d("M5 21 L19 18.5 M5 18.5 L19 21"), true)];
      }
      const grow = (p: P.Path) =>
        grown(p, [12, 20.5], 0.6 + 0.4 * level, level);
      return [
        body(
          "flame",
          grow(
            d(
              "M12 20.5 C7.8 20.5 5.5 17.8 5.5 14.6 C5.5 10.8 8.3 9 9.2 5.5 C10.6 6.8 11.2 8.4 11.2 10.3 C12.6 8.8 13.6 6.4 13.1 3 C17 5.5 18.8 9.8 18.8 14.2 C18.8 18 16.2 20.5 12 20.5 Z",
            ),
          ),
        ),
        accent(
          "core",
          grow(
            d(
              "M12 20.3 C10.2 20.3 9.2 19 9.2 17.5 C9.2 15.6 10.6 14.6 11.1 12.8 C12.5 14.1 13 15.2 13 16.6 C13.8 16 14.3 15.3 14.4 14.3 C15 15.3 15.1 16.5 15.1 17.4 C15.1 19.2 13.8 20.3 12 20.3 Z",
            ),
          ),
        ),
        line("logs", d("M5 21.5 L19 19.5 M5 19.5 L19 21.5")),
      ];
    },
  },
  // Science: weather, food and power
  thermometer: {
    color: "ink",
    accent: "red",
    level: 0.5,
    draw: (level) => {
      // The column rises from the bulb up the stem with the reading.
      const top = 15 - level * 11;
      return [
        line("ticks", d("M15.8 4.5 H18 M15.8 8 H17.3 M15.8 11.5 H18")),
        {
          key: "body",
          union: [box(9.5, 2, 5, 15, 2.5), circle(12, 18.2, 3.7)],
        },
        accent("bulb", circle(12, 18.2, 2.1)),
        accent("column", box(11, top, 2, 18.2 - top, 1)),
      ];
    },
  },
  snowflake: {
    color: "blue-light",
    draw: () => {
      const arms: string[] = [];
      const p = (r: number, a: number) =>
        `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
      for (let i = 0; i < 6; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 3;
        arms.push(`M${p(0, a)} L${p(9.5, a)}`);
        // Two pairs of barbs along each arm, swept out toward its tip.
        for (const [at, len] of [
          [4.6, 2.8],
          [7, 2.1],
        ] as const) {
          for (const side of [-1, 1]) {
            const b = a + (side * Math.PI) / 3.6;
            const x = 12 + at * Math.cos(a);
            const y = 12 + at * Math.sin(a);
            arms.push(
              `M${x.toFixed(2)} ${y.toFixed(2)} L${(x + len * Math.cos(b)).toFixed(2)} ${(y + len * Math.sin(b)).toFixed(2)}`,
            );
          }
        }
      }
      return [line("flake", d(arms.join(" ")))];
    },
  },
  tree: {
    color: "green",
    accent: "orange-dark",
    draw: () => [
      accent("trunk", d("M10.6 21.5 L11 14 H13 L13.4 21.5 Z")),
      accent("branch", d("M12 16.5 L15 13.6 L15.9 14.4 L12.6 17.6 Z")),
      {
        key: "crown",
        union: [
          circle(12, 8.2, 5.6),
          circle(7.4, 11.6, 4),
          circle(16.6, 11.6, 4),
          box(7.4, 11, 9.2, 4.6, 2.3),
        ],
      },
      line("ground", d("M5.5 21.5 H18.5")),
    ],
  },
  grain: {
    color: "gold",
    draw: () => {
      // A wheat ear: kernels in pairs up a stalk, leaning out.
      const kernel = (x: number, y: number, lean: number) =>
        P.transformPath(ellipse(x, y, 1.75, 2.9), rotAbout([x, y], lean));
      const kernels: Piece[] = [];
      [17, 13.4, 9.8].forEach((y, i) => {
        kernels.push(
          body(`l${i}`, kernel(9.4, y, -32)),
          body(`r${i}`, kernel(14.6, y, 32)),
        );
      });
      return [
        line("stalk", d("M12 22.5 V6.5")),
        ...kernels,
        body("top", ellipse(12, 5.2, 1.75, 3)),
        line("awns", d("M12 2.2 V0.8 M10.3 3.6 L9.2 1.8 M13.7 3.6 L14.8 1.8")),
      ];
    },
  },
  fish: {
    color: "blue",
    draw: () => [
      {
        key: "body",
        union: [
          d("M2.5 12 C5.5 6.6 12.6 5.6 17.6 12 C12.6 18.4 5.5 17.4 2.5 12 Z"),
          d("M16.4 12 L21.6 7.2 C22.1 9.9 22.1 14.1 21.6 16.8 Z"),
        ],
      },
      line("gill", d("M9.8 8.6 C11 10.8 11 13.2 9.8 15.4")),
      solid("eye", circle(6.6, 11.1, 1)),
    ],
  },
  cow: {
    color: "ink",
    draw: () => [
      // Horns sweep out from the poll, then up to a point.
      body(
        "hornL",
        d("M8.6 6.6 C6.2 6.8 4.2 5.6 4 2.8 C5.2 4.2 6.8 4.6 9.2 4.8 Z"),
      ),
      body(
        "hornR",
        d("M15.4 6.6 C17.8 6.8 19.8 5.6 20 2.8 C18.8 4.2 17.2 4.6 14.8 4.8 Z"),
      ),
      body(
        "earL",
        P.transformPath(ellipse(4.6, 9.4, 3, 1.5), rotAbout([4.6, 9.4], 18)),
      ),
      body(
        "earR",
        P.transformPath(ellipse(19.4, 9.4, 3, 1.5), rotAbout([19.4, 9.4], -18)),
      ),
      body(
        "head",
        d(
          "M8.2 5.6 H15.8 C17.2 5.6 18 6.8 17.8 8.2 L16.8 15.5 H7.2 L6.2 8.2 C6 6.8 6.8 5.6 8.2 5.6 Z",
        ),
      ),
      body("muzzle", box(6.3, 14.2, 11.4, 7.3, 3.4)),
      solid("nostrils", [
        ...ellipse(9.6, 17.9, 0.95, 1.2),
        ...ellipse(14.4, 17.9, 0.95, 1.2),
      ]),
      solid("eyes", [...circle(9.3, 10.4, 1), ...circle(14.7, 10.4, 1)]),
    ],
  },
  factory: {
    color: "ink",
    accent: "gray",
    level: 1,
    draw: (level) => {
      // Smoke from the chimney, as much as the level says.
      const smoke: Piece[] =
        level <= 0.02
          ? []
          : [
              accent(
                "smoke",
                grown(
                  [
                    ...circle(19.3, 3.6, 1.5),
                    ...circle(21.6, 2.1, 1.15),
                    ...circle(17.4, 2.4, 0.95),
                  ],
                  [19.3, 5],
                  level,
                  level,
                ),
              ),
            ];
      return [
        ...smoke,
        body("chimney", box(17.6, 5.4, 3.4, 16)),
        body(
          "hall",
          d("M2.5 21.4 V12.2 L7.4 9 V12.2 L12.3 9 V12.2 L17.6 9 V21.4 Z"),
        ),
        line("windows", [
          ...box(4.4, 14.2, 2.4, 2.4),
          ...box(8.8, 14.2, 2.4, 2.4),
          ...box(13.2, 14.2, 2.4, 2.4),
        ]),
      ];
    },
  },
  reactor: {
    color: "ink",
    accent: "gray-light",
    level: 1,
    draw: (level) => {
      // Steam over the cooling tower, as much as the level says.
      const steam: Piece[] =
        level <= 0.02
          ? []
          : [
              accent(
                "steam",
                grown(
                  [
                    ...circle(9.4, 3.4, 2.2),
                    ...circle(12.6, 2.6, 1.9),
                    ...circle(6.6, 3.3, 1.6),
                  ],
                  [9.8, 5.4],
                  level,
                  level,
                ),
              ),
            ];
      return [
        ...steam,
        body(
          "dome",
          d(
            "M15.6 21.4 V15.6 C15.6 12.9 17.5 11.3 19.5 11.3 C21.5 11.3 23.4 12.9 23.4 15.6 V21.4 Z",
          ),
        ),
        // A cooling tower's waist: wide at its foot, narrowest a third
        // of the way down from its flared lip.
        body(
          "tower",
          d(
            "M2.8 21.4 C5.4 17 6.6 13.2 6.3 10.6 C6.1 8.8 5.6 7.2 5.3 5.8 H14.3 C14 7.2 13.5 8.8 13.3 10.6 C13 13.2 14.2 17 16.8 21.4 Z",
          ),
        ),
      ];
    },
  },
  // History and stories
  fort: {
    color: "ink",
    draw: () => [
      body(
        "walls",
        d(
          "M3 21 V8.5 H5.6 V10.5 H8.2 V8.5 H10.8 V10.5 H13.2 V8.5 H15.8 V10.5 H18.4 V8.5 H21 V21 Z",
        ),
      ),
      line(
        "gate",
        d(
          "M9.8 21 V16.6 C9.8 15.4 10.8 14.4 12 14.4 C13.2 14.4 14.2 15.4 14.2 16.6 V21",
        ),
      ),
      accentLine("pole", d("M12 8.5 V2.5")),
      accent("pennant", d("M12 2.5 L16 3.8 L12 5.2 Z")),
    ],
  },
  tent: {
    color: "ink",
    draw: () => [
      body("tent", d("M2.5 20.5 L12 4.5 L21.5 20.5 Z")),
      line("door", d("M9 20.5 L12 13 L15 20.5")),
      line("poles", d("M12 4.5 L10.3 2.3 M12 4.5 L13.7 2.3")),
    ],
  },
  army: {
    color: "ink",
    draw: () => [
      line("spears", d("M6.5 4.5 V12 M12 3 V10.5 M17.5 4.5 V12")),
      solid(
        "heads",
        d(
          "M6.5 2 L7.6 4.8 H5.4 Z M12 0.5 L13.1 3.3 H10.9 Z M17.5 2 L18.6 4.8 H16.4 Z",
        ),
      ),
      body("shieldL", shieldAt(6.5, 11, 5.2)),
      body("shieldR", shieldAt(17.5, 11, 5.2)),
      body("shield", shieldAt(12, 9.5, 5.6)),
    ],
  },
  horse: {
    color: "ink",
    draw: () => [
      body(
        "horse",
        d(
          "M7 21 H18 C18 17.5 16.4 15.6 15.6 13.2 C17.6 13.4 19.4 12.4 19.8 10.4 L16.3 5.3 C15.3 3.8 13.4 3.1 11.8 3.5 L10.6 1.8 L9.6 4.4 C7.6 6 6.4 8.4 6.5 11.1 L9.8 13.2 C8.2 15.7 7 18 7 21 Z",
        ),
      ),
      solid("eye", circle(13.3, 7.2, 0.8)),
    ],
  },
  crown: {
    color: "gold",
    draw: () => [
      body(
        "crown",
        d("M3.5 17 L2.5 7 L8 11.2 L12 4 L16 11.2 L21.5 7 L20.5 17 Z"),
      ),
      body("band", box(3.5, 17.5, 17, 3, 0.8)),
    ],
  },
  sword: {
    color: "ink",
    turn: 45,
    draw: () => [
      body("blade", d("M12 1.5 L14 4.5 V15 H10 V4.5 Z")),
      solid("guard", box(6.5, 15, 11, 2, 1)),
      solid("grip", box(11, 17, 2, 3.5)),
      solid("pommel", circle(12, 21.5, 1.3)),
    ],
  },
  shield: {
    color: "blue",
    draw: () => [
      body(
        "shield",
        d(
          "M12 2.5 L20 5.5 V11 C20 16 16.5 19.5 12 21.5 C7.5 19.5 4 16 4 11 V5.5 Z",
        ),
      ),
      line("cross", d("M12 6.5 V17.5 M7.5 10.5 H16.5")),
    ],
  },
  // People
  baby: {
    color: "ink",
    draw: () => [
      // Swaddled: the blanket wraps it whole and hoods its face.
      body(
        "blanket",
        d(
          "M12 2 C15.8 2 18.2 4.8 18.2 8.4 V15.6 C18.2 19.4 15.6 22 12 22 C8.4 22 5.8 19.4 5.8 15.6 V8.4 C5.8 4.8 8.2 2 12 2 Z",
        ),
      ),
      body("face", circle(12, 8.4, 3.6)),
      line("fold", d("M6 15.4 C9 13.6 13.4 13.8 18 16.6")),
    ],
  },
  cradle: {
    color: "ink",
    draw: () => [
      body("baby", circle(13.6, 9.6, 2.9)),
      line("legs", d("M6.5 17.5 L5 21 M17.5 17.5 L19 21")),
      line("rocker", d("M1.8 20 C7 23.2 17 23.2 22.2 20"), true),
      body(
        "basket",
        d(
          "M3 11 H21 V12.5 C21 15.6 18.6 18 15.5 18 H8.5 C5.4 18 3 15.6 3 12.5 Z",
        ),
      ),
      body("hood", d("M3 11 V7.5 C3 5 5 3 7.5 3 H9.5 V11 Z")),
    ],
  },
  child: {
    color: "ink",
    draw: () => [
      // A whole small figure, not a bust: a big head over a short body,
      // stubby arms held out and short legs.
      body(
        "body",
        d(
          "M9.8 11.8 H14.2 C15.2 11.8 15.9 12.2 16.4 13 L18.9 16.6 C19.3 17.2 19.1 18 18.5 18.3 C17.9 18.6 17.3 18.4 16.9 17.8 L15.6 15.9 V21.3 C15.6 22 15.1 22.5 14.4 22.5 H13.6 C12.9 22.5 12.4 22 12.4 21.3 V18.9 H11.6 V21.3 C11.6 22 11.1 22.5 10.4 22.5 H9.6 C8.9 22.5 8.4 22 8.4 21.3 V15.9 L7.1 17.8 C6.7 18.4 6.1 18.6 5.5 18.3 C4.9 18 4.7 17.2 5.1 16.6 L7.6 13 C8.1 12.2 8.8 11.8 9.8 11.8 Z",
        ),
      ),
      body("head", circle(12, 6.3, 4.6)),
    ],
  },
  family: {
    color: "ink",
    draw: () => {
      const [h1, t1] = figure(6.3, 0.95, 4.4);
      const [h2, t2] = figure(17.7, 0.95, 4.4);
      const [h3, t3] = figure(12, 0.62, 10.2);
      return [
        body("bodyL", t1!),
        body("headL", h1!),
        body("bodyR", t2!),
        body("headR", h2!),
        body("body", t3!),
        body("head", h3!),
      ];
    },
  },
  elder: {
    color: "ink",
    draw: () => {
      const [head, torso] = figure(10, 1.02, 3.6);
      return [
        body("body", torso!),
        body("head", head!),
        line("cane", d("M19 21.5 V11.5 C19 9.6 16.6 9.4 16.2 11"), true),
      ];
    },
  },
  // Places and shelter
  cave: {
    color: "ink",
    draw: () => [
      body(
        "rock",
        d(
          "M1.5 21 C1.8 15.2 3.6 10.2 7 7.4 C9 5.8 11 6 12.8 4.8 C16.4 2.6 20 5.6 21.4 10 C22.4 13.4 22.6 17.2 22.5 21 Z",
        ),
      ),
      solid(
        "mouth",
        d("M7.2 21 C7.2 16 9.2 12 12 12 C14.8 12 16.8 16 16.8 21 Z"),
      ),
      line("crack", d("M17.6 7.4 L18.6 10 M5.4 12.4 L4.2 14.6")),
    ],
  },
  hut: {
    color: "ink",
    draw: () => [
      body("wall", box(5, 12, 14, 9)),
      solid(
        "door",
        d(
          "M10 21 V17.2 C10 16.1 10.9 15.2 12 15.2 C13.1 15.2 14 16.1 14 17.2 V21 Z",
        ),
      ),
      body("roof", d("M1.8 14 L12 3 L22.2 14 Z")),
      line("thatch", d("M8.4 9.2 L6.6 14 M12 4.8 V14 M15.6 9.2 L17.4 14")),
    ],
  },
  temple: {
    color: "ink",
    draw: () => [
      line(
        "columns",
        d("M5.5 11 V17.8 M9.8 11 V17.8 M14.2 11 V17.8 M18.5 11 V17.8"),
        true,
      ),
      body("roof", d("M2.5 9.5 L12 3 L21.5 9.5 Z")),
      body("lintel", box(3, 9.5, 18, 1.8)),
      body("steps", box(2, 18.3, 20, 3.2, 0.4)),
    ],
  },
  bridge: {
    color: "ink",
    accent: "blue",
    draw: () => [
      accentLine(
        "water",
        d("M6.8 20.2 C8.6 19 10.2 19 12 20.2 C13.8 21.4 15.4 21.4 17.2 20.2"),
      ),
      line(
        "rail",
        d("M1.5 5.5 H22.5 M4.5 5.5 V9 M9.5 5.5 V9 M14.5 5.5 V9 M19.5 5.5 V9"),
      ),
      body(
        "bridge",
        d(
          "M1.5 9 H22.5 V21 H19.5 C19.5 16.4 16.2 13.2 12 13.2 C7.8 13.2 4.5 16.4 4.5 21 H1.5 Z",
        ),
      ),
    ],
  },
  grave: {
    color: "ink",
    draw: () => [
      body(
        "stone",
        d("M6 20.5 V9 C6 5.4 8.7 2.8 12 2.8 C15.3 2.8 18 5.4 18 9 V20.5 Z"),
      ),
      line("lines", d("M9.2 9.8 H14.8 M9.2 13 H14.8 M9.2 16.2 H13")),
      line("ground", d("M2.5 21 H21.5"), true),
    ],
  },
  // Travel
  footprints: {
    color: "ink",
    level: 1,
    draw: (level) => {
      // Steps up the square, left and right in turn: as many as the
      // level says, first step first.
      const shown = Math.round(Math.min(Math.max(level, 0), 1) * 4);
      const steps: [number, number, number][] = [
        [8.4, 18.4, -1],
        [15.6, 14, 1],
        [8.4, 9.6, -1],
        [15.6, 5.2, 1],
      ];
      return steps
        .slice(0, shown)
        .map(([x, y, side], i) =>
          solid(
            `print${i}`,
            P.transformPath(
              BARE_FOOT,
              multiply(
                translate(x, y),
                multiply(
                  rotate((side * 10 * Math.PI) / 180),
                  scale(side * 0.95, 0.78),
                ),
              ),
            ),
          ),
        );
    },
  },
  map: {
    color: "ink",
    accent: "red",
    draw: () => [
      body(
        "sheet",
        d(
          "M2.5 5.5 L8.5 3.5 L15.5 5.5 L21.5 3.5 V18.5 L15.5 20.5 L8.5 18.5 L2.5 20.5 Z",
        ),
      ),
      line("folds", d("M8.5 3.5 V18.5 M15.5 5.5 V20.5")),
      accentLine(
        "route",
        d("M5 16.5 C6.8 13 9.6 15.6 11.6 12 C13.2 9.2 15.4 11.2 17.4 8.6"),
      ),
      accent("mark", circle(18.4, 7.8, 1.5)),
    ],
  },
  compass: {
    color: "ink",
    accent: "red",
    draw: () => [
      body("face", circle(12, 12, 9.5)),
      line("ticks", d("M12 4 V5.6 M12 18.4 V20 M4 12 H5.6 M18.4 12 H20")),
      accent("north", d("M12 6 L14.3 12 H9.7 Z")),
      solid("south", d("M12 18 L14.3 12 H9.7 Z")),
      body("pin", circle(12, 12, 1.1)),
    ],
  },
  boat: {
    color: "ink",
    draw: () => [
      line("mast", d("M11.5 15 V2.5")),
      body("sail", d("M12.8 3.2 L20.5 13.6 H12.8 Z")),
      body("jib", d("M10.2 5.4 L4.2 13.6 H10.2 Z")),
      body(
        "hull",
        d(
          "M2.2 15.4 H21.8 L18.9 20.2 C18.6 20.8 18 21.2 17.3 21.2 H6.7 C6 21.2 5.4 20.8 5.1 20.2 Z",
        ),
      ),
    ],
  },
  cart: {
    color: "ink",
    draw: () => [
      line("pole", d("M18.6 12.4 L22.8 15.4"), true),
      body("bed", d("M2 6.5 H20.5 L19 13.5 H3.5 Z")),
      line("plank", d("M2.8 10 H19.8")),
      body("wheelL", circle(6.8, 17.4, 4)),
      line("spokesL", d("M6.8 13.4 V21.4 M2.8 17.4 H10.8")),
      solid("hubL", circle(6.8, 17.4, 1.1)),
      body("wheelR", circle(16.2, 17.4, 4)),
      line("spokesR", d("M16.2 13.4 V21.4 M12.2 17.4 H20.2")),
      solid("hubR", circle(16.2, 17.4, 1.1)),
    ],
  },
  wheel: {
    color: "ink",
    draw: () => {
      const spokes: string[] = [];
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4 + Math.PI / 8;
        const p = (r: number) =>
          `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`;
        spokes.push(`M${p(2.2)} L${p(6.8)}`);
      }
      return [
        body("rim", circle(12, 12, 9.6)),
        line("inner", circle(12, 12, 6.8)),
        line("spokes", d(spokes.join(" "))),
        body("hub", circle(12, 12, 2.2)),
      ];
    },
  },
  // Tools and weapons
  spear: {
    color: "ink",
    turn: 45,
    draw: () => [
      // Not "shaft" and "head": those keys mark an arrow, to the check.
      solid("pole", box(11, 9, 2, 13.8, 1)),
      body(
        "point",
        d("M12 1.2 C14 3.6 14.4 6.4 13.4 9 H10.6 C9.6 6.4 10 3.6 12 1.2 Z"),
      ),
      solid("binding", box(10.6, 9, 2.8, 1.8, 0.5)),
    ],
  },
  bow: {
    color: "ink",
    turn: -45,
    draw: () => [
      line("string", d("M7 2.8 V21.2")),
      line("shaft", d("M3 12 H19.5")),
      line(
        "fletching",
        d("M2.4 9.6 L4.6 12 L2.4 14.4 M4.6 9.6 L6.8 12 L4.6 14.4"),
      ),
      solid("tip", d("M22.6 12 L18.8 9.8 V14.2 Z")),
      line("limb", d("M7 2.8 C17.2 5 17.2 19 7 21.2"), true),
    ],
  },
  ax: {
    color: "ink",
    turn: 30,
    draw: () => [
      solid("handle", box(11.6, 3, 2, 19.8, 1)),
      // The bit flares to a curved edge, its horns above and below.
      body(
        "head",
        d(
          "M14.4 4.6 V11.6 H10.4 L6 14.6 C4.4 12.6 3.6 10.4 3.6 8.1 C3.6 5.8 4.4 3.6 6 1.6 L10.4 4.6 Z",
        ),
      ),
    ],
  },
  hammer: {
    color: "ink",
    turn: 30,
    draw: () => [
      solid("handle", box(11, 6, 2, 16.5, 1)),
      // A claw hammer, not a mallet: a narrow head with a squared face
      // at one end and a claw curving back toward the handle at the other.
      body(
        "head",
        d(
          "M18.6 3.5 C19.1 3.5 19.4 3.8 19.4 4.3 V8.5 C19.4 9 19.1 9.3 18.6 9.3 H16.6 C16.1 9.3 15.8 9 15.8 8.5 V8.3 H7.8 C5.8 8.3 4.2 8.8 3 9.8 C4 6.2 6.2 4.5 8.8 4.5 H15.8 V4.3 C15.8 3.8 16.1 3.5 16.6 3.5 Z",
        ),
      ),
    ],
  },
  shovel: {
    color: "ink",
    turn: 25,
    draw: () => [
      line("grip", d("M9 2.2 H15"), true),
      solid("shaft", box(11.1, 2.2, 1.8, 11.8, 0.9)),
      body(
        "blade",
        d(
          "M7 13.2 H17 V17.2 C17 19.6 14.8 21.6 12 22.6 C9.2 21.6 7 19.6 7 17.2 Z",
        ),
      ),
    ],
  },
  chain: {
    color: "ink",
    turn: -30,
    draw: () => [
      // Rings seen flat, and between them rings seen edge on.
      line("rings", [
        ...box(0.8, 9.6, 7, 4.8, 2.4),
        ...box(8.5, 9.6, 7, 4.8, 2.4),
        ...box(16.2, 9.6, 7, 4.8, 2.4),
      ]),
      line("links", d("M5.6 12 H10.6 M13.4 12 H18.4"), true),
    ],
  },
  // Writing and light
  scroll: {
    color: "ink",
    draw: () => [
      body("sheet", box(5.5, 4.5, 13, 15)),
      line("writing", d("M8.5 8.8 H15.5 M8.5 12 H15.5 M8.5 15.2 H13.2")),
      body("top", box(3.5, 2.2, 17, 3.6, 1.8)),
      body("bottom", box(3.5, 18.2, 17, 3.6, 1.8)),
    ],
  },
  candle: {
    color: "ink",
    accent: "orange",
    level: 1,
    draw: (level) => {
      // What is left of it: a full candle at 1, burned away at 0.
      const top = 19.5 - 10.5 * level;
      const lit =
        level <= 0.02
          ? []
          : [
              line("wick", d(`M12 ${top} V${top - 1.4}`)),
              accent("flame", flame(12, top - 1.1, 6.2, 2.1)),
            ];
      return [
        ...lit,
        body("wax", box(9, top, 6, 20.5 - top, 0.6)),
        body(
          "holder",
          d(
            "M4.5 20.5 H19.5 C19.5 21.8 18.5 22.6 17 22.6 H7 C5.5 22.6 4.5 21.8 4.5 20.5 Z",
          ),
        ),
      ];
    },
  },
  // Time
  hourglass: {
    color: "ink",
    accent: "gold",
    level: 0.35,
    draw: (level) => {
      const glass =
        "M7 4.2 H17 C17 8.6 13.4 10.4 13 12 C13.4 13.6 17 15.4 17 19.8 H7 C7 15.4 10.6 13.6 11 12 C10.6 10.4 7 8.6 7 4.2 Z";
      const top =
        "M7 4.2 H17 C17 8.6 13.4 10.4 13 12 H11 C10.6 10.4 7 8.6 7 4.2 Z";
      const under =
        "M11 12 H13 C13.4 13.6 17 15.4 17 19.8 H7 C7 15.4 10.6 13.6 11 12 Z";
      const gone = Math.min(Math.max(level, 0), 1);
      const falling =
        gone > 0.01 && gone < 0.99
          ? [accentLine("stream", d("M12 11.5 V19.4"))]
          : [];
      // The sand left above sinks toward the neck as the sand below
      // rises: level is the share of the time gone.
      return [
        body("glass", d(glass)),
        {
          key: "sandTop",
          fill: d(top),
          bottom: 12,
          brim: 5.5,
          amount: 1 - gone,
          edge: false,
        },
        {
          key: "sandBottom",
          fill: d(under),
          bottom: 19.8,
          brim: 13.5,
          amount: gone,
          edge: false,
        },
        ...falling,
        line("edge", d(glass)),
        solid("top", box(5, 2, 14, 2.4, 1)),
        solid("bottom", box(5, 19.6, 14, 2.4, 1)),
      ];
    },
  },
  clock: {
    color: "ink",
    // Ten past ten, as clocks in pictures show.
    level: (10 + 10 / 60) / 12,
    draw: (level) => {
      const at = (turns: number, r: number): Vec => [
        12 + r * Math.sin(2 * Math.PI * turns),
        12 - r * Math.cos(2 * Math.PI * turns),
      ];
      const ticks: string[] = [];
      for (let i = 0; i < 12; i++) {
        const [x0, y0] = at(i / 12, i % 3 === 0 ? 6.6 : 7.3);
        const [x1, y1] = at(i / 12, 8);
        ticks.push(
          `M${x0.toFixed(2)} ${y0.toFixed(2)} L${x1.toFixed(2)} ${y1.toFixed(2)}`,
        );
      }
      return [
        body("face", circle(12, 12, 9.6)),
        line("ticks", d(ticks.join(" "))),
        line("hour", P.polyline([[12, 12], at(level, 4.4)]), true),
        line("minute", P.polyline([[12, 12], at(level * 12, 6.4)])),
        solid("pin", circle(12, 12, 1.1)),
      ];
    },
  },
  // Living things and land
  animal: {
    color: "ink",
    draw: () => [
      // No kind in particular: a level back, a head held low with a
      // small round ear, a tail hanging, and its legs in two pairs.
      // Outlined, not a union, so the gaps between thin legs stay open.
      body(
        "body",
        d(
          "M7.6 8.8 H15.2 C16.2 8.8 16.8 8.2 17.2 7.4 C17.1 6.3 17.6 5.4 18.4 5.4 C19.2 5.4 19.6 6.1 19.5 6.9 C20.6 7.1 21.6 7.8 22.1 8.8 C22.6 10 22.1 11.3 20.9 11.4 C19.9 11.5 19.2 11.8 18.8 12.4 C18.5 12.9 18.4 13.6 18.4 14.2 L18.8 20.9 C18.8 21.2 18.6 21.4 18.3 21.4 H18.1 C17.8 21.4 17.6 21.2 17.6 20.9 V16 C17.6 15.7 17.3 15.4 17 15.4 H15.8 C15.5 15.4 15.2 15.7 15.2 16 V20.9 C15.2 21.2 15 21.4 14.7 21.4 H14.5 C14.2 21.4 14 21.2 14 20.9 V16 C14 15.7 13.7 15.4 13.4 15.4 H10.6 C10.3 15.4 10 15.7 10 16 V20.9 C10 21.2 9.8 21.4 9.5 21.4 H9.3 C9 21.4 8.8 21.2 8.8 20.9 V16 C8.8 15.7 8.5 15.4 8.2 15.4 H7 C6.7 15.4 6.4 15.7 6.4 16 V20.9 C6.4 21.2 6.2 21.4 5.9 21.4 H5.7 C5.4 21.4 5.2 21.2 5.2 20.9 L5.6 12.4 C5.5 11.6 5.3 11 5 10.6 C4 11.4 3.2 12.6 2.9 14.2 L2.1 14 C2.4 11.6 3.6 9.4 5.6 9 C6.2 8.9 6.9 8.8 7.6 8.8 Z",
        ),
      ),
      solid("eye", circle(20.2, 8.9, 0.8)),
    ],
  },
  bird: {
    color: "ink",
    accent: "orange",
    draw: () => [
      accentLine("legs", d("M10.6 17.6 V21.4 M13.4 17.4 V21.4")),
      accent("beak", d("M19.6 7.4 L23 8.8 L19.6 10.4 Z")),
      {
        key: "body",
        union: [
          d(
            "M3 9.4 C6.2 10.2 8 11 9.4 11.8 L8.6 15.6 C5.8 14.6 3.8 12.6 3 9.4 Z",
          ),
          ellipse(11.8, 13.4, 6.6, 4.8),
          circle(16.6, 8.8, 3.6),
        ],
      },
      line("wing", d("M7.6 12.4 C10 10.8 13.4 11.4 15.4 14.2")),
      solid("eye", circle(17.4, 8.2, 0.8)),
    ],
  },
  dove: {
    color: "ink",
    accent: "green",
    draw: () => [
      body(
        "wingFar",
        d(
          "M12.6 11.4 C13.4 7.6 15.4 4.6 18.6 2.6 C18.4 6.4 17.4 9.4 15.6 11.8 Z",
        ),
      ),
      {
        key: "body",
        union: [
          d(
            "M1.4 15.8 L5.4 13.4 C7.6 12.2 10.2 11.6 12.8 11.6 C14.6 11.6 15.8 10.4 16.8 9 C17.6 7.9 18.8 7.5 20 7.9 L22.6 9 L20.4 9.8 C20.2 13.6 17.6 17.6 12.4 18 C9.4 18.2 6.8 17.4 5 16.6 L2.2 18.2 Z",
          ),
          d(
            "M7.4 13 C4.6 10.6 3 7 3 2.8 C6.4 4.2 10 6.2 13.2 9.4 L13.4 12.4 Z",
          ),
        ],
      },
      line("feathers", d("M5.4 6.2 L8.6 9.8 M8.2 5.4 L10.8 9.6")),
      solid("eye", circle(18.9, 9.2, 0.65)),
      // A sprig hanging from the beak.
      accentLine("sprig", d("M22 9.4 C22.6 11.4 22.2 13.6 20.8 15.6")),
      accent("leaves", [
        ...P.transformPath(
          ellipse(23, 12.8, 0.75, 1.5),
          rotAbout([23, 12.8], -30),
        ),
        ...P.transformPath(
          ellipse(20.6, 12.6, 0.75, 1.5),
          rotAbout([20.6, 12.6], 40),
        ),
        ...P.transformPath(
          ellipse(22.2, 15.8, 0.75, 1.5),
          rotAbout([22.2, 15.8], -55),
        ),
      ]),
    ],
  },
  flower: {
    color: "pink",
    accent: "green",
    draw: () => {
      const petals: P.Path[] = [];
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        petals.push(
          circle(12 + 3.4 * Math.cos(a), 8.6 + 3.4 * Math.sin(a), 2.9),
        );
      }
      return [
        accentLine("stem", d("M12 12 V22")),
        accent(
          "leaf",
          d("M12 19 C12 15.6 14.6 14 18 14.2 C17.8 17.4 15.4 19.2 12 19 Z"),
        ),
        { key: "petals", union: petals },
        solid("center", circle(12, 8.6, 1.9)),
      ];
    },
  },
  bone: {
    color: "ink",
    turn: -45,
    draw: () => [
      {
        key: "bone",
        union: [
          box(5.5, 10.4, 13, 3.2),
          circle(4.8, 9.6, 2.5),
          circle(4.8, 14.4, 2.5),
          circle(19.2, 9.6, 2.5),
          circle(19.2, 14.4, 2.5),
        ],
      },
    ],
  },
  mountain: {
    color: "ink",
    draw: () => [
      body("far", d("M10.5 20.5 L16.5 8.5 L22.8 20.5 Z")),
      body("near", d("M1.2 20.5 L9.2 4 L17.4 20.5 Z")),
      line("snow", d("M6.4 9.8 L7.9 11.2 L9.2 9.8 L10.6 11.2 L12 9.8")),
    ],
  },
  wave: {
    color: "blue",
    draw: () => [
      body(
        "wave",
        d(
          "M1.5 20.5 V15 C2.6 9.6 6.6 5.2 12.4 5.2 C16.8 5.2 19.8 7.6 20.4 11 C18.2 9.4 14.8 9.8 13.8 12.6 C13 14.8 14.6 16.6 17 16.2 C19.4 15.8 21 14.6 22.5 13 V20.5 Z",
        ),
      ),
      line("curl", d("M5 17.4 C5.6 13 8.6 9.6 12.6 9.2")),
    ],
  },
  // Keeping and finding
  chest: {
    color: "ink",
    accent: "gold",
    level: 1,
    draw: (level) => {
      // Open by the level: the lid lifts and tips back, and what the
      // chest holds rises into view.
      const open = Math.min(Math.max(level, 0), 1);
      const lid = P.transformPath(
        d(
          "M3 13 V10.5 C3 8.2 4.8 6.6 7.2 6.6 H16.8 C19.2 6.6 21 8.2 21 10.5 V13 Z",
        ),
        multiply(translate(0, -1.4 * open), rotAbout([3, 13], -24 * open)),
      );
      const treasure: Piece[] =
        open <= 0.02
          ? []
          : [
              accent(
                "treasure",
                grown(
                  d(
                    "M4.4 13.4 C5.6 10.4 8.4 9.4 12 9.6 C15.6 9.4 18.4 10.4 19.6 13.4 Z",
                  ),
                  [12, 13.4],
                  1,
                  open,
                ),
              ),
            ];
      return [
        ...treasure,
        body("lid", lid),
        body("base", box(3, 13, 18, 8.5, 1)),
        line("bands", d("M7 13 V21.5 M17 13 V21.5")),
        solid("lock", box(10.6, 12.2, 2.8, 3.6, 0.6)),
      ];
    },
  },
};

/** Other words for the same things, so the first word that comes works. */
const ALIASES: Readonly<Record<string, string>> = {
  mug: "cup",
  skillet: "pan",
  stove: "burner",
  flame: "fire",
  campfire: "fire",
  camp: "tent",
  castle: "fort",
  cavalry: "horse",
  standard: "flag",
  banner: "flag",
  soldiers: "army",
  tick: "check",
  x: "cross",
  alert: "warning",
  idea: "bulb",
  lightbulb: "bulb",
  money: "coin",
  water: "drop",
  plant: "leaf",
  home: "house",
  stopwatch: "timer",
  sprayer: "spray",
  rag: "cloth",
  pictogram: "person",
  crowd: "people",
  love: "heart",
  temperature: "thermometer",
  snow: "snowflake",
  frost: "snowflake",
  cold: "snowflake",
  forest: "tree",
  wheat: "grain",
  crops: "grain",
  crop: "grain",
  cattle: "cow",
  livestock: "cow",
  industry: "factory",
  nuclear: "reactor",
  powerplant: "reactor",
  king: "crown",
  queen: "crown",
  ruler: "crown",
  royalty: "crown",
  soldier: "army",
  battle: "army",
  war: "army",
  weapon: "sword",
  night: "moon",
  day: "sun",
  rain: "drop",
  storm: "bolt",
  lightning: "bolt",
  gold: "coin",
  wealth: "coin",
  trade: "coin",
  infant: "baby",
  newborn: "baby",
  crib: "cradle",
  kid: "child",
  youth: "child",
  parents: "family",
  kin: "family",
  clan: "family",
  old: "elder",
  elderly: "elder",
  grandparent: "elder",
  ancestor: "elder",
  den: "cave",
  lair: "cave",
  cavern: "cave",
  grotto: "cave",
  shelter: "hut",
  cabin: "hut",
  shack: "hut",
  cottage: "hut",
  village: "hut",
  columns: "temple",
  pillars: "temple",
  monument: "temple",
  courthouse: "temple",
  crossing: "bridge",
  tomb: "grave",
  tombstone: "grave",
  headstone: "grave",
  burial: "grave",
  death: "grave",
  footprint: "footprints",
  footsteps: "footprints",
  tracks: "footprints",
  trail: "footprints",
  route: "map",
  journey: "map",
  atlas: "map",
  direction: "compass",
  navigation: "compass",
  north: "compass",
  ship: "boat",
  sail: "boat",
  sailboat: "boat",
  voyage: "boat",
  wagon: "cart",
  carriage: "cart",
  caravan: "cart",
  lance: "spear",
  javelin: "spear",
  pike: "spear",
  hunt: "spear",
  archer: "bow",
  archery: "bow",
  axe: "ax",
  hatchet: "ax",
  mallet: "hammer",
  tool: "hammer",
  build: "hammer",
  spade: "shovel",
  dig: "shovel",
  shackles: "chain",
  captive: "chain",
  prison: "chain",
  letter: "scroll",
  parchment: "scroll",
  document: "scroll",
  message: "scroll",
  treaty: "scroll",
  agreement: "scroll",
  contract: "scroll",
  deal: "scroll",
  sandglass: "hourglass",
  time: "clock",
  hour: "clock",
  watch: "clock",
  beast: "animal",
  creature: "animal",
  mammal: "animal",
  quadruped: "animal",
  pet: "animal",
  peace: "dove",
  truce: "dove",
  blossom: "flower",
  bloom: "flower",
  garden: "flower",
  skeleton: "bone",
  fossil: "bone",
  hill: "mountain",
  peak: "mountain",
  summit: "mountain",
  sea: "wave",
  ocean: "wave",
  tide: "wave",
  flood: "wave",
  treasure: "chest",
  trunk: "chest",
  loot: "chest",
};

/**
 * The icons by kind, as the figures guide lists them: every icon in
 * exactly one, and kinds of thing, never subjects.
 */
export const ICON_KINDS: Readonly<Record<string, readonly string[]>> = {
  people: [
    "person",
    "people",
    "family",
    "child",
    "baby",
    "cradle",
    "elder",
    "hand",
  ],
  "living things": [
    "animal",
    "bird",
    "dove",
    "fish",
    "horse",
    "cow",
    "paw",
    "bone",
    "tree",
    "leaf",
    "flower",
    "grain",
  ],
  "land, sea and sky": [
    "mountain",
    "wave",
    "sun",
    "moon",
    "cloud",
    "drop",
    "snowflake",
    "bolt",
    "fire",
  ],
  "shelter and places": [
    "house",
    "hut",
    "tent",
    "cave",
    "fort",
    "temple",
    "bridge",
    "grave",
    "factory",
    "reactor",
  ],
  travel: ["footprints", "map", "compass", "boat", "cart", "wheel"],
  "tools and arms": [
    "ax",
    "hammer",
    "shovel",
    "knife",
    "key",
    "lock",
    "chain",
    "spear",
    "bow",
    "sword",
    "shield",
    "army",
  ],
  "time and measure": ["clock", "hourglass", "timer", "candle", "thermometer"],
  "kept and written": [
    "book",
    "scroll",
    "coin",
    "crown",
    "chest",
    "phone",
    "camera",
  ],
  "food and vessels": [
    "bowl",
    "cup",
    "pot",
    "pan",
    "burner",
    "bottle",
    "board",
    "spoon",
    "whisk",
    "egg",
  ],
  "washing and care": ["spray", "glove", "brush", "sponge", "cloth", "bucket"],
  signs: ["check", "cross", "warning", "star", "heart", "flag", "bell", "bulb"],
};

export const ICON_NAMES: readonly string[] = Object.keys(ICONS);

/**
 * The icon a name means: its own, another word for it, or either
 * written as a story might, in capitals, with spaces or hyphens, or in
 * the plural ("Light bulb", "spears", "axes", "babies").
 */
export function resolveIcon(name: string): string | undefined {
  const known = (n: string): string | undefined =>
    Object.hasOwn(ICONS, n)
      ? n
      : Object.hasOwn(ALIASES, n)
        ? ALIASES[n]
        : undefined;
  const plain = name.toLowerCase().replace(/[\s_-]+/g, "");
  return (
    known(name) ??
    known(plain) ??
    (plain.endsWith("ies") ? known(`${plain.slice(0, -3)}y`) : undefined) ??
    (plain.endsWith("es") ? known(plain.slice(0, -2)) : undefined) ??
    (plain.endsWith("s") ? known(plain.slice(0, -1)) : undefined)
  );
}

/** Names that sit near a misspelled or unknown one, nearest first. */
export function nearIcons(name: string, count = 3): string[] {
  const all = [...ICON_NAMES, ...Object.keys(ALIASES)];
  const plain = name.toLowerCase().replace(/[\s_-]+/g, "");
  return all
    .map((n) => ({
      n: ALIASES[n] ?? n,
      d: editDistance(plain, n),
    }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.n)
    .filter((n, i, list) => list.indexOf(n) === i)
    .slice(0, count);
}

function lookup(name: string): Def {
  const found = resolveIcon(name);
  const def = found === undefined ? undefined : ICONS[found];
  if (def === undefined) {
    throw new RenderError(
      `there is no icon "${name}"; the nearest are ${nearIcons(name)
        .map((n) => `"${n}"`)
        .join(", ")}. The icons are ${ICON_NAMES.join(", ")}`,
      "name",
    );
  }
  return def;
}

// ----- The component ------------------------------------------------------

const props = z.object({
  name: z.string(),
  /** Width and height of the icon's square, in scene units. */
  size: z.number().positive().default(1),
  color: z.string().optional(),
  accent: z.string().optional(),
  /** How full a vessel is, how high a flame burns, how much time is gone. */
  level: z.number().optional(),
  /** A word under the icon. */
  label: z.string().optional(),
});

type Props = z.infer<typeof props>;

/** The grid's stroke, in grid units, and a heavy one. */
const STROKE = 1.45;
const HEAVY = 2.3;

/** Room between the icon and its label. */
const LABEL_GAP = 0.14;
const LABEL_SIZE = 0.3;

function draw(p: Props): Element[] {
  const def = lookup(p.name);
  const k = p.size / 24;
  // Grid to scene: 24 units to `size`, y flipped, the grid's middle at 0,0.
  let m: Matrix = multiply(scale(k, -k), translate(-12, -12));
  if (def.turn !== undefined) {
    m = multiply(m, rotAbout([12, 12], def.turn));
  }
  const color = p.color ?? def.color;
  const accentColor = p.accent ?? def.accent ?? color;
  const bg = PALETTE.background!;
  const tint = mix(color, bg, 0.78);
  const accentTint = mix(accentColor, bg, 0.72);
  const level = Math.min(Math.max(p.level ?? def.level ?? 0, 0), 1);
  const width = (heavy?: boolean) => (heavy === true ? HEAVY : STROKE) * k;
  const place = (path: P.Path) => P.transformPath(path, m);
  const out: Element[] = [];
  for (const piece of def.draw(level)) {
    if ("union" in piece) {
      const fill = piece.accent === true ? accentTint : tint;
      const stroke = piece.accent === true ? accentColor : color;
      out.push(
        group({ key: piece.key }, [
          ...piece.union.map((s, i) =>
            path(place(s), {
              key: `edge${i}`,
              fill,
              stroke,
              width: 2 * width(),
            }),
          ),
          ...piece.union.map((s, i) =>
            path(place(s), { key: `fill${i}`, fill, stroke: null }),
          ),
        ]),
      );
      continue;
    }
    if ("fill" in piece) {
      const amount = Math.min(Math.max(piece.amount ?? level, 0), 1);
      if (amount <= 0.001) {
        continue;
      }
      const top = piece.bottom - amount * (piece.bottom - piece.brim);
      const surface = P.rect(0, top, 24, 24 - top);
      out.push(
        group({ key: piece.key, clip: place(piece.fill) }, [
          path(place(surface), {
            key: "surface",
            fill: accentColor,
            stroke: null,
          }),
        ]),
      );
      if (piece.edge !== false) {
        // The vessel's outline again, over what fills it.
        out.push(
          path(place(piece.fill), {
            key: `${piece.key}Edge`,
            fill: null,
            stroke: color,
            width: width(),
          }),
        );
      }
      continue;
    }
    const style =
      piece.role === "body"
        ? { fill: tint, stroke: color, width: width() }
        : piece.role === "line"
          ? { fill: null, stroke: color, width: width(piece.heavy) }
          : piece.role === "solid"
            ? { fill: color, stroke: null }
            : piece.role === "accent"
              ? { fill: accentColor, stroke: null }
              : { fill: null, stroke: accentColor, width: width(piece.heavy) };
    out.push(path(place(piece.d), { key: piece.key, ...style }));
  }
  if (p.label !== undefined) {
    out.push(
      text(p.label, {
        key: "label",
        size: LABEL_SIZE,
        at: [0, -p.size / 2 - LABEL_GAP],
        align: "center",
        valign: "top",
        color: "ink",
      }),
    );
  }
  return out;
}

export const Icon = component({
  describe: `A small icon of a thing, a place, a living thing or a sign, in the house style, size units square. name is one of the icons the figures guide lists by kind; plurals and other common words for them work too, and an unknown name is answered with the nearest. color outlines it over a tint of itself; accent colors what it holds or gives off. level (0 to 1) fills bowl, pot, cup, bottle, spray and bucket; sizes the flames of burner and fire and the smoke and steam of factory and reactor; is the time gone on timer and hourglass and the hour on clock, 0 to 1 round its face; is the reading of thermometer, how much of candle is left, how many footprints show and how far chest is open. label puts a word under it. Its pieces are keyed, so "pan.handle", "timer.hand", "clock.minute" and "chest.lid" can be focused, pulsed and labeled.`,
  props,
  render: (p: Props) => draw(p),
  bounds: (p: Props, ctx: RenderContext) => {
    const h = p.size / 2;
    if (p.label === undefined) {
      return [-h, -h, h, h];
    }
    const label = ctx.measure(
      text(p.label, { size: LABEL_SIZE, align: "center", valign: "top" }),
    );
    const w = Math.max(h, (label.x1 - label.x0) / 2);
    return [-w, -h - LABEL_GAP - (label.y1 - label.y0), w, h];
  },
});
