/**
 * Module: a box with named ports on its sides, for architecture
 * diagrams, and the rule that makes a port a port to whatever joins it.
 *
 * A port is a part that straddles one edge of its node's box: it lies
 * partly outside the box, across exactly one side. Module draws each
 * port as a small square centered on its side, so its part sits that
 * way; the box is the module's rectangle, not counting the squares'
 * outer halves. A Connector or a Graph edge that ends on such a part
 * meets it at its outer edge, coming straight in along the side's
 * normal, rather than leaving sideways as it does from a line of code.
 * The rule asks nothing of the component but where its part is, so any
 * component that draws a part across its edge, a socket on a device or
 * a pin on a chip, gets the same.
 */

import { PALETTE, formatColor, lerpColor, parseColor } from "./color.ts";
import type { RenderContext } from "./component.ts";
import { component, z } from "./component.ts";
import type { Element, TextElement } from "./element.ts";
import { RenderError } from "./flatten.ts";
import type { Box, Vec } from "./geometry.ts";
import * as P from "./path.ts";

// ----- Ports, for whatever joins them -------------------------------------

/** A port: the middle of its outer edge, and the way out of it. */
export interface Port {
  readonly at: Vec;
  readonly dir: Vec;
}

/**
 * The port a part makes of its node, or undefined when it is not one:
 * a part that crosses exactly one side of the node's box, its middle
 * within a hair of that side, faces out through it.
 */
export function portOf(node: Box, part: Box): Port | undefined {
  const e = 1e-6;
  const cx = (part.x0 + part.x1) / 2;
  const cy = (part.y0 + part.y1) / 2;
  const tol = Math.max(part.x1 - part.x0, part.y1 - part.y0) * 0.1 + 1e-6;
  const sides: Port[] = [];
  if (
    part.x0 < node.x0 - e &&
    part.x1 > node.x0 + e &&
    Math.abs(cx - node.x0) <= tol
  ) {
    sides.push({ at: [part.x0, cy], dir: [-1, 0] });
  }
  if (
    part.x0 < node.x1 - e &&
    part.x1 > node.x1 + e &&
    Math.abs(cx - node.x1) <= tol
  ) {
    sides.push({ at: [part.x1, cy], dir: [1, 0] });
  }
  if (
    part.y0 < node.y0 - e &&
    part.y1 > node.y0 + e &&
    Math.abs(cy - node.y0) <= tol
  ) {
    sides.push({ at: [cx, part.y0], dir: [0, -1] });
  }
  if (
    part.y0 < node.y1 - e &&
    part.y1 > node.y1 + e &&
    Math.abs(cy - node.y1) <= tol
  ) {
    sides.push({ at: [cx, part.y1], dir: [0, 1] });
  }
  return sides.length === 1 ? sides[0] : undefined;
}

/** The port a connector's end names, "api.http", if that part is one. */
export function endPort(name: string, ctx: RenderContext): Port | undefined {
  const dot = name.indexOf(".");
  if (dot < 0) {
    return undefined;
  }
  const info = ctx.nodeInfo(name.slice(0, dot));
  const part = info?.parts[name.slice(dot + 1)];
  return info === undefined || part === undefined
    ? undefined
    : portOf(info.box, part);
}

/** How far a line runs straight out of a port before it turns. */
export const PORT_STUB = 0.35;

/**
 * A route from one end to the other, either of them a port: straight
 * out of each port for a stub, then across in runs along the axes, so
 * the line meets each port square on and turns only between them. An
 * end that is not a port is a box, which the route enters on the side
 * facing where it comes from.
 */
export function portRoute(
  a: Box,
  aPort: Port | undefined,
  b: Box,
  bPort: Port | undefined,
): Vec[] {
  const middle = (q: Box): Vec => [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2];
  // An end with no port faces the other end across its longer gap.
  const facing = (q: Box, toward: Vec): Port => {
    const c = middle(q);
    const dx = toward[0] - c[0];
    const dy = toward[1] - c[1];
    const w = (q.x1 - q.x0) / 2;
    const h = (q.y1 - q.y0) / 2;
    if (Math.abs(dx) - w >= Math.abs(dy) - h) {
      return dx >= 0
        ? { at: [q.x1, c[1]], dir: [1, 0] }
        : { at: [q.x0, c[1]], dir: [-1, 0] };
    }
    return dy >= 0
      ? { at: [c[0], q.y1], dir: [0, 1] }
      : { at: [c[0], q.y0], dir: [0, -1] };
  };
  const s = aPort ?? facing(a, bPort?.at ?? middle(b));
  const t = bPort ?? facing(b, s.at);
  const S: Vec = [
    s.at[0] + s.dir[0] * PORT_STUB,
    s.at[1] + s.dir[1] * PORT_STUB,
  ];
  const T: Vec = [
    t.at[0] + t.dir[0] * PORT_STUB,
    t.at[1] + t.dir[1] * PORT_STUB,
  ];
  const across = (d: Vec) => d[1] === 0;
  let corners: Vec[];
  if (across(s.dir) && across(t.dir)) {
    // Out sideways at both ends: turn halfway between, or beyond
    // both when the ports face the same way or away from each other.
    let x = (S[0] + T[0]) / 2;
    const ahead = (d: Vec, from: Vec) => d[0] * (x - from[0]) >= -1e-9;
    if (!ahead(s.dir, S) || !ahead(t.dir, T)) {
      x =
        s.dir[0] > 0
          ? Math.max(S[0], T[0])
          : s.dir[0] < 0
            ? Math.min(S[0], T[0])
            : x;
    }
    corners = [
      [x, S[1]],
      [x, T[1]],
    ];
  } else if (!across(s.dir) && !across(t.dir)) {
    let y = (S[1] + T[1]) / 2;
    const ahead = (d: Vec, from: Vec) => d[1] * (y - from[1]) >= -1e-9;
    if (!ahead(s.dir, S) || !ahead(t.dir, T)) {
      y =
        s.dir[1] > 0
          ? Math.max(S[1], T[1])
          : s.dir[1] < 0
            ? Math.min(S[1], T[1])
            : y;
    }
    corners = [
      [S[0], y],
      [T[0], y],
    ];
  } else if (across(s.dir)) {
    corners = [[T[0], S[1]]];
  } else {
    corners = [[S[0], T[1]]];
  }
  return simplify([s.at, S, ...corners, T, t.at]);
}

/** Drops repeated points and the middles of straight runs. */
function simplify(points: readonly Vec[]): Vec[] {
  const out: Vec[] = [];
  for (const q of points) {
    const last = out.at(-1);
    if (
      last !== undefined &&
      Math.hypot(q[0] - last[0], q[1] - last[1]) < 1e-9
    ) {
      continue;
    }
    const before = out.at(-2);
    if (
      last !== undefined &&
      before !== undefined &&
      Math.abs(
        (last[0] - before[0]) * (q[1] - before[1]) -
          (last[1] - before[1]) * (q[0] - before[0]),
      ) < 1e-9 &&
      (last[0] - before[0]) * (q[0] - last[0]) +
        (last[1] - before[1]) * (q[1] - last[1]) >=
        0
    ) {
      out[out.length - 1] = q;
      continue;
    }
    out.push(q);
  }
  return out;
}

// ----- Module -------------------------------------------------------------

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

const portName = z
  .string()
  .regex(
    NAME,
    'a port\'s name is letters, digits and "_", such as "http" or "events"',
  );

const moduleProps = z.object({
  label: z.string(),
  caption: z.string().optional(),
  /** Port names by the side they are on, in order along it. */
  ports: z
    .object({
      left: z.array(portName).default([]),
      right: z.array(portName).default([]),
      top: z.array(portName).default([]),
      bottom: z.array(portName).default([]),
    })
    .default({ left: [], right: [], top: [], bottom: [] }),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
  color: z.string().default("blue"),
  size: z.number().positive().default(0.32),
});

type ModuleProps = z.infer<typeof moduleProps>;

type Side = "left" | "right" | "top" | "bottom";

const SIDES: readonly Side[] = ["left", "right", "top", "bottom"];

/** A port square's side. */
const SQUARE = 0.16;

/** Space between the frame and what it holds. */
const PAD = 0.3;

/** Room along a side for each port. */
const PITCH_ACROSS = 0.9;
const PITCH_DOWN = 0.5;

interface Laid {
  readonly w: number;
  readonly h: number;
  readonly label: TextElement;
  readonly caption: TextElement | null;
  /** Each port's middle, on its side, with its name's text. */
  readonly ports: readonly {
    name: string;
    side: Side;
    at: Vec;
    text: TextElement;
  }[];
}

function layOut(p: ModuleProps, ctx: RenderContext): Laid {
  const seen = new Set<string>();
  for (const side of SIDES) {
    p.ports[side].forEach((name, i) => {
      if (seen.has(name)) {
        throw new RenderError(
          `two ports are named "${name}"; give each its own name`,
          `ports.${side}[${i}]`,
        );
      }
      seen.add(name);
    });
  }
  const text = (t: string, size: number, color: string): TextElement => ({
    kind: "text",
    key: "text",
    text: t,
    size,
    color,
  });
  const measure = (t: TextElement) => {
    const b = ctx.measure(t);
    return { w: b.x1 - b.x0, h: b.y1 - b.y0 };
  };
  const label = {
    ...text(p.label, p.size, "ink"),
    key: "label",
    weight: "semibold" as const,
  };
  const caption =
    p.caption === undefined
      ? null
      : { ...text(p.caption, p.size * 0.72, "gray-light"), key: "caption" };
  const lm = measure(label);
  const cm = caption === null ? { w: 0, h: 0 } : measure(caption);
  const portSize = p.size * 0.66;
  const names = (side: Side) =>
    p.ports[side].map((n) => measure(text(n, portSize, "gray-light")));
  const sideRoom = (side: Side) =>
    Math.max(0, ...names(side).map((m) => m.w)) +
    (p.ports[side].length > 0 ? SQUARE / 2 + 0.12 : 0);
  const capRoom = (side: Side) =>
    p.ports[side].length > 0 ? portSize * 1.3 + SQUARE / 2 + 0.06 : 0;
  // The room the ports' names take across and up and down. With names
  // on both sides the label stays in the middle, between the larger
  // of the two; with names on one side, it moves to the room left.
  const room = (a: number, b: number) =>
    a > 0 && b > 0
      ? { total: 2 * Math.max(a, b), shift: 0 }
      : { total: a + b, shift: (a - b) / 2 };
  const across = room(sideRoom("left"), sideRoom("right"));
  const down = room(capRoom("bottom"), capRoom("top"));
  const coreW = Math.max(lm.w, cm.w);
  const coreH = lm.h + (caption === null ? 0 : cm.h + 0.06);
  const w =
    p.width ??
    Math.max(
      1.4,
      coreW + 2 * PAD + across.total,
      ...(["top", "bottom"] as const).map(
        (s) =>
          p.ports[s].length * PITCH_ACROSS +
          Math.max(0, ...names(s).map((m) => m.w)) * 0.5,
      ),
    );
  const h =
    p.height ??
    Math.max(
      0.9,
      coreH + 2 * PAD + down.total,
      ...(["left", "right"] as const).map(
        (s) => p.ports[s].length * PITCH_DOWN + 0.2,
      ),
    );
  const ports = SIDES.flatMap((side) => {
    const list = p.ports[side];
    return list.map((name, i) => {
      // Spread evenly along the side, as a pin header spaces its pins.
      const t = (i + 1) / (list.length + 1);
      const at: Vec =
        side === "left"
          ? [-w / 2, h / 2 - t * h]
          : side === "right"
            ? [w / 2, h / 2 - t * h]
            : side === "top"
              ? [-w / 2 + t * w, h / 2]
              : [-w / 2 + t * w, -h / 2];
      const inset = SQUARE / 2 + 0.08;
      const where: Pick<TextElement, "at" | "align" | "valign"> =
        side === "left"
          ? { at: [at[0] + inset, at[1]], align: "left", valign: "middle" }
          : side === "right"
            ? { at: [at[0] - inset, at[1]], align: "right", valign: "middle" }
            : side === "top"
              ? { at: [at[0], at[1] - inset], align: "center", valign: "top" }
              : {
                  at: [at[0], at[1] + inset],
                  align: "center",
                  valign: "bottom",
                };
      return {
        name,
        side,
        at,
        text: { ...text(name, portSize, "gray-light"), ...where },
      };
    });
  });
  // The label and caption sit together in the room the names leave.
  const dx = across.shift;
  const top = coreH / 2 + down.shift;
  return {
    w,
    h,
    label: {
      ...label,
      align: "center",
      valign: "top",
      at: [dx, top],
    },
    caption:
      caption === null
        ? null
        : {
            ...caption,
            align: "center",
            valign: "top",
            at: [dx, top - lm.h - 0.06],
          },
    ports,
  };
}

function tint(color: string, strength: number): string {
  return formatColor(
    lerpColor(parseColor(color), parseColor(PALETTE.background!), 1 - strength),
  );
}

export const Module = component({
  describe:
    'A box with named ports on its sides, for architecture diagrams. Its "ports" are {"left": ["http"], "right": ["db", "events"], "top": [...], "bottom": [...]}, each drawn as a small square on its side with its name inside. Each port is a part, "api.db", for Connectors, which meet it head on, and for Graph edges ("api.db->store.sql"). label, caption, color; width and height override the size it takes from its label and ports.',
  props: moduleProps,
  render: (p, ctx) => {
    const m = layOut(p, ctx);
    const out: Element[] = [
      {
        kind: "path",
        key: "box",
        d: P.rect(-m.w / 2, -m.h / 2, m.w, m.h, 0.12),
        fill: tint(p.color, 0.18),
        stroke: p.color,
        width: 0.035,
      },
      m.label,
    ];
    if (m.caption !== null) {
      out.push(m.caption);
    }
    for (const port of m.ports) {
      out.push({
        kind: "group",
        key: port.name,
        children: [
          {
            kind: "path",
            key: "square",
            d: P.rect(
              port.at[0] - SQUARE / 2,
              port.at[1] - SQUARE / 2,
              SQUARE,
              SQUARE,
              0.02,
            ),
            fill: p.color,
            stroke: null,
          },
          { ...port.text, key: "name" },
        ],
      });
    }
    return out;
  },
  // The module's rectangle, so each port's square straddles its side.
  bounds: (p, ctx) => {
    const m = layOut(p, ctx);
    return [-m.w / 2, -m.h / 2, m.w / 2, m.h / 2];
  },
  parts: (p, ctx) => {
    const m = layOut(p, ctx);
    return Object.fromEntries(
      m.ports.map((port) => [
        port.name,
        [
          port.at[0] - SQUARE / 2,
          port.at[1] - SQUARE / 2,
          port.at[0] + SQUARE / 2,
          port.at[1] + SQUARE / 2,
        ] as [number, number, number, number],
      ]),
    );
  },
});
