/**
 * Small checks of the layout lint, each cheap and each speaking only
 * where a reader would see the fault: dashes too fine to read, an
 * arrow's label crowding its own head, a part the beat lights that is
 * drawn at no size, a connector that leaves the group holding both its
 * ends, and connectors that run together out of one node.
 */

import type { Box, Vec } from "./geometry.ts";
import { apply, boxHeight, boxWidth, intersects } from "./geometry.ts";
import type { Issue, Mark, NodeInfo, View } from "./mark.ts";
import { elementKeys, elementMarks } from "./parts.ts";
import { SKIM, SKIM_RUN, runAlong } from "./outline.ts";
import { markLines } from "./region.ts";
import type { Scene } from "./scene.ts";
import { splitPart } from "./scene.ts";

/** A run of text as the lint reads it: its element's key, box and size. */
export interface Words {
  readonly key: string;
  readonly node: string;
  readonly text: string;
  readonly box: Box;
  readonly size: number;
}

/** Whether a mark puts any paint on screen. */
function shows(m: Mark): boolean {
  return (
    m.opacity > 0.05 &&
    ((m.fill !== null && m.fill[3] > 0) ||
      (m.stroke !== null && m.stroke[3] > 0 && m.width > 0))
  );
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Rounded up to the hundredth. */
function up(v: number): number {
  return Math.ceil(v * 100 - 1e-9) / 100;
}

/** A part's name for a message: its keys, or "a line of it". */
function partOf(m: Mark): string {
  const keys = elementKeys(m).join(".");
  return keys === "" ? "a dashed line of it" : `its "${keys}"`;
}

/**
 * The least a dash and its gap together may span on screen, and the
 * least a gap may show once round or square ends have eaten into it,
 * in scene units at zoom 1: about five pixels of a 1280-wide frame,
 * under which dashes run into a fuzzy line, and a pixel, under which a
 * gap closes up into a solid line. A gap of 0.02, under two pixels,
 * still reads in the stories made so far.
 */
const DASH_PERIOD = 0.06;
const DASH_GAP = 0.015;

/** What a dash suggested in their place spans, and its gap shows: plainly dashed. */
const GOOD_PERIOD = 0.12;
const GOOD_GAP = 0.04;

/**
 * Warns where a dashed line is dashed too finely to read as dashes at
 * the size the frame shows it: its dashes and gaps so short that it
 * reads as a fuzzy or solid line, which a dash meant to say "planned",
 * "optional" or "boundary" no longer says. Round and square ends reach
 * half the line's width past each dash, into the gaps.
 */
export function lintDashes(
  marks: readonly Mark[],
  view: View,
  issues: Issue[],
): void {
  const told = new Set<string>();
  for (const m of marks) {
    if (
      m.dash === null ||
      m.dash.length === 0 ||
      m.glyph !== undefined ||
      m.stroke === null ||
      m.stroke[3] === 0 ||
      m.width <= 0 ||
      m.opacity <= 0.05 ||
      told.has(m.node)
    ) {
      continue;
    }
    const zoom = m.fixed ? 1 : view.zoom;
    const pattern = m.dash.length % 2 === 0 ? m.dash : [...m.dash, ...m.dash];
    const period = pattern.reduce((a, b) => a + b, 0);
    if (!(period > 0)) {
      continue;
    }
    const ends = m.cap === "butt" ? 0 : m.width;
    const gaps = pattern.filter((_, i) => i % 2 === 1);
    const gap = Math.min(...gaps) - ends;
    const fine = period * zoom < DASH_PERIOD;
    const shut = gap * zoom < DASH_GAP;
    if (!fine && !shut) {
      continue;
    }
    // The pattern scaled up until both hold, as written, in the units
    // the mark is drawn in.
    const k = Math.max(
      GOOD_PERIOD / (period * zoom),
      (GOOD_GAP / zoom + ends) / Math.min(...gaps),
      1,
    );
    told.add(m.node);
    issues.push({
      severity: "warning",
      node: m.node,
      message: `${partOf(m)} is dashed ${JSON.stringify(m.dash.map(round))}, too fine to read at the size it is shown: ${shut ? `its gaps close to ${round(Math.max(gap, 0) * zoom)} on screen, under its ${round(m.width)} width's round ends, so it reads as a solid line` : `a dash and its gap span ${round(period * zoom)} on screen, so it reads as a fuzzy line`}; give it a "dash" of at least ${JSON.stringify(pattern.map((d) => up(d * k)))}`,
      measure: { subject: "fine dash", excess: k - 1 },
    });
  }
}

/** As a share of a label's size, how near it may come to an arrowhead. */
const HEAD_ROOM = 0.25;

/**
 * Warns where an arrow's own label crowds its head: an arrow too short
 * for its label, or a label set along it too near its end, so the
 * words and the point run together. An arrow's label is the text keyed
 * "label" beside its head, as arrow() and the Arrow node draw it, or
 * "<key>Label" beside an arrow keyed "<key>", as labelAlong keys it,
 * or a Connector's "label".
 */
export function lintArrowLabels(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly Words[],
  issues: Issue[],
): void {
  const byKey = new Map(runs.map((r) => [r.key, r]));
  const told = new Set<string>();
  marks.forEach((m, i) => {
    if (!m.key.endsWith("/head") || !shows(m)) {
      return;
    }
    const arrow = m.key.slice(0, -"/head".length);
    const parent = arrow.slice(0, arrow.lastIndexOf("/"));
    const label =
      byKey.get(`${arrow}/label`) ??
      byKey.get(`${arrow}Label`) ??
      (arrow.endsWith("/arrow") ? byKey.get(`${parent}/label`) : undefined);
    if (
      label === undefined ||
      told.has(label.key) ||
      issues.some((s) => s.measure?.subject === `crosses ${label.key}`)
    ) {
      return;
    }
    const head = bounds[i]!;
    const room = HEAD_ROOM * label.size;
    const dx = Math.max(head.x0 - label.box.x1, label.box.x0 - head.x1, 0);
    const dy = Math.max(head.y0 - label.box.y1, label.box.y0 - head.y1, 0);
    const gap = Math.hypot(dx, dy);
    if (gap >= room || !besideHead(m, label.box)) {
      return;
    }
    told.add(label.key);
    const along = label.key.endsWith("Label");
    issues.push({
      severity: "warning",
      node: m.node,
      message: `its label "${label.text}" ${gap === 0 ? "touches" : `comes within ${round(gap)} of`} its arrowhead, so the words and the point run together; ${along ? "set the label further back along the arrow (a smaller t), or make the arrow longer" : "make the arrow longer, or the label shorter or smaller"}`,
      measure: { subject: `label at head ${label.key}`, excess: room - gap },
    });
  });
}

/**
 * Whether a label reaches up beside the front half of an arrowhead,
 * toward its tip, measured along the way the head points: a label
 * beside a short arrow's shaft whose corner meets the head's base is
 * set beside the arrow, not run into its point.
 */
function besideHead(head: Mark, box: Box): boolean {
  const corners: Vec[] = [];
  for (const sub of head.path) {
    for (let k = 0; k + 1 < sub.pts.length; k += 6) {
      corners.push(apply(head.matrix, sub.pts[k]!, sub.pts[k + 1]!));
    }
  }
  const tip = corners[0];
  if (tip === undefined || corners.length < 3) {
    return false;
  }
  const rest = corners.slice(1);
  const bx = rest.reduce((sum, p) => sum + p[0], 0) / rest.length;
  const by = rest.reduce((sum, p) => sum + p[1], 0) / rest.length;
  const length = Math.hypot(tip[0] - bx, tip[1] - by);
  if (length < 1e-6) {
    return false;
  }
  const ux = (tip[0] - bx) / length;
  const uy = (tip[1] - by) / length;
  // How far along from the head's base the label reaches, at most.
  const reach = Math.max(
    ...[
      [box.x0, box.y0],
      [box.x1, box.y0],
      [box.x0, box.y1],
      [box.x1, box.y1],
    ].map(([x, y]) => (x! - bx) * ux + (y! - by) * uy),
  );
  return reach > 0.5 * length;
}

/**
 * Warns where a part the beat lights, by a focus or the camera's focus,
 * shows but is drawn at no size: its marks paint, yet a part with no
 * width or height draws nothing to look at, so the light falls on
 * nothing. A part that is not drawn at all is the check's error; one
 * drawn transparent is dimmed on purpose, a reveal still to come.
 */
export function lintNoSize(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  issues: Issue[],
): void {
  const index = new Map(marks.map((m, i) => [m, i]));
  const named = [
    ...(scene.focus ?? []).map((name) => ({ name, by: "the focus" })),
    ...[scene.camera.focus ?? []]
      .flat()
      .map((name) => ({ name, by: "the camera's focus" })),
  ];
  const told = new Set<string>();
  for (const { name, by } of named) {
    const { node, part } = splitPart(name);
    if (part === undefined || told.has(name)) {
      continue;
    }
    const drawn = elementMarks(marks, node, part).filter(shows);
    if (drawn.length === 0) {
      continue;
    }
    const sized = drawn.some((m) => {
      const b = bounds[index.get(m)!]!;
      const stroke =
        m.stroke !== null && m.stroke[3] > 0 && m.width > 0 ? m.width : 0;
      return (
        (boxWidth(b) > 1e-3 || stroke > 0) &&
        (boxHeight(b) > 1e-3 || stroke > 0) &&
        Math.max(boxWidth(b), boxHeight(b)) + stroke > 1e-3
      );
    });
    if (sized) {
      continue;
    }
    told.add(name);
    issues.push({
      severity: "warning",
      node,
      message: `${by} lights "${name}", which is drawn at no size at this moment, so it lights nothing to see; light it once it has grown, or light what holds it`,
      measure: { subject: `no size ${name}`, excess: 1 },
    });
  }
}

/** A connector's line as drawn: its node, its shaft's points and width. */
interface Line {
  readonly node: string;
  readonly mark: Mark;
  readonly points: Vec[];
  /** The nodes it joins. */
  readonly ends: readonly string[];
  /** Its ends as written, a part named: "bar.s2". */
  readonly named: readonly string[];
}

function connectorLines(
  marks: readonly Mark[],
  infos: ReadonlyMap<string, NodeInfo>,
  scene: Scene,
): Line[] {
  const out: Line[] = [];
  for (const m of marks) {
    if (
      !m.key.endsWith("/shaft") ||
      infos.get(m.node)?.component !== "Connector" ||
      !shows(m)
    ) {
      continue;
    }
    const line = markLines(m)[0];
    if (line === undefined || line.length < 4) {
      continue;
    }
    const points: Vec[] = [];
    for (let k = 0; k + 1 < line.length; k += 2) {
      points.push([line[k]!, line[k + 1]!]);
    }
    const props = scene.nodes.find((n) => n.id === m.node)?.props ?? {};
    const named = [props.from, props.to].filter(
      (e): e is string => typeof e === "string",
    );
    const ends = named.map((e) => splitPart(e).node);
    out.push({ node: m.node, mark: m, points, ends, named });
  }
  return out;
}

/**
 * Warns where a Connector joining two nodes of one Group runs outside
 * the Group's frame: a route around a row, "above" or "below", taken
 * out past the frame and back, so the line reads as leaving the group.
 * A connector whose ends lie in different groups is meant to cross.
 */
export function lintGroupRoutes(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  arranged: ReadonlyMap<string, readonly string[]>,
  issues: Issue[],
): void {
  const lines = connectorLines(marks, infos, scene);
  if (lines.length === 0) {
    return;
  }
  // Every node each Group holds, nested layouts' items too.
  const held = (id: string): string[] =>
    (arranged.get(id) ?? []).flatMap((m) => [m, ...held(m)]);
  const groups = [...arranged.keys()]
    .filter((id) => infos.get(id)?.component === "Group")
    .map((id) => ({ id, holds: new Set(held(id)) }));
  for (const line of lines) {
    if (line.ends.length !== 2) {
      continue;
    }
    // The innermost group that holds both its ends.
    const group = groups
      .filter((g) => line.ends.every((e) => g.holds.has(e)))
      .sort((a, b) => a.holds.size - b.holds.size)[0];
    if (group === undefined) {
      continue;
    }
    let frame: Box | undefined;
    marks.forEach((m, i) => {
      if (m.node === group.id && m.glyph === undefined && shows(m)) {
        const b = bounds[i]!;
        frame =
          frame === undefined
            ? b
            : {
                x0: Math.min(frame.x0, b.x0),
                y0: Math.min(frame.y0, b.y0),
                x1: Math.max(frame.x1, b.x1),
                y1: Math.max(frame.y1, b.y1),
              };
      }
    });
    if (frame === undefined) {
      continue;
    }
    const f = frame;
    const half = line.mark.width / 2;
    const past = {
      left: Math.max(0, ...line.points.map(([x]) => f.x0 - (x - half))),
      right: Math.max(0, ...line.points.map(([x]) => x + half - f.x1)),
      bottom: Math.max(0, ...line.points.map(([, y]) => f.y0 - (y - half))),
      top: Math.max(0, ...line.points.map(([, y]) => y + half - f.y1)),
    };
    const [side, by] = Object.entries<number>(past).reduce((a, b) =>
      b[1] > a[1] ? b : a,
    );
    if (by <= 0.02) {
      continue;
    }
    issues.push({
      severity: "warning",
      node: line.node,
      message: `its line runs ${round(by)} outside "${group.id}" at its ${side}, though "${group.id}" holds both its ends, so it reads as leaving the group; route it another way ("route"), or give "${group.id}" more "pad"`,
      measure: { subject: `outside ${group.id}`, excess: by },
    });
  }
}

/** How long two connectors' lines may run together before they read as one. */
const CHANNEL = SKIM_RUN;

/**
 * Warns where two Connectors that share a node run along each other out
 * of it, in one channel, so their lines read as one and their labels,
 * set at their middles, smear together. Connectors that cross, or
 * leave one side and part at once, are told apart.
 */
export function lintChannels(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  runs: readonly Words[],
  issues: Issue[],
): void {
  const lines = connectorLines(marks, infos, scene);
  const index = new Map(marks.map((m, i) => [m, i]));
  const label = new Map(
    runs.filter((r) => r.key === `${r.node}/label`).map((r) => [r.node, r]),
  );
  for (let a = 0; a < lines.length; a++) {
    for (let b = a + 1; b < lines.length; b++) {
      const one = lines[a]!;
      const two = lines[b]!;
      // One end both join as written: connectors to two parts of one
      // node, segments of a bar side by side, fan out to each.
      const shared = one.named.filter((e) => two.named.includes(e));
      const ba = bounds[index.get(one.mark)!]!;
      const bb = bounds[index.get(two.mark)!]!;
      if (
        shared.length === 0 ||
        !intersects(
          {
            x0: ba.x0 - SKIM,
            y0: ba.y0 - SKIM,
            x1: ba.x1 + SKIM,
            y1: ba.y1 + SKIM,
          },
          bb,
        )
      ) {
        continue;
      }
      const run = runAlong(two.points, two.mark.width, {
        key: one.mark.key,
        box: ba,
        lines: markLines(one.mark),
        area: false,
        filled: false,
        width: one.mark.width,
        text: false,
      });
      if (run < CHANNEL) {
        continue;
      }
      const la = label.get(one.node);
      const lb = label.get(two.node);
      const smeared =
        la !== undefined && lb !== undefined && intersects(la.box, lb.box);
      issues.push({
        severity: "warning",
        node: two.node,
        message: `its line runs along the line of "${one.node}" for ${round(run)}, out of "${shared[0]}" which both join, so the two read as one${smeared ? `, and their labels "${la.text}" and "${lb.text}" lie on each other` : ""}; join "${shared[0]}" at another side or part ("${shared[0]}.<part>"), or route one of them another way ("route")`,
        measure: { subject: `channel ${one.node}`, excess: run },
      });
    }
  }
}
