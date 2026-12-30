/**
 * The layout lint: warnings about what a frame shows, measured from its
 * marks rather than from layout boxes. Each warning names the nodes, says
 * what is wrong and by how much where that can be measured, and says what
 * to do, because the reader is the model that placed them.
 */

import type { InkMark, Library } from "./component.ts";
import { standardLibrary } from "./component.ts";
import type { RGBA } from "./color.ts";
import { BACKGROUND, contrast, parseColor } from "./color.ts";
import type { PartShown } from "./badge.ts";
import {
  AMID_CELLS,
  BADGE_HIDES,
  badgeGround,
  badgeCovers,
  badgeCoversPiece,
  boxShown,
  hidesParts,
  isGround,
  longRun,
  partShown,
  runsUnder,
} from "./badge.ts";
import { FAINT_CONTRAST, lintContrast } from "./contrast.ts";
import { dependencies, isExpression, parse } from "./expr.ts";
import type { Box, Vec } from "./geometry.ts";
import {
  EMPTY_BOX,
  FRAME,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  apply,
  boxHeight,
  boxWidth,
  intersects,
  invert,
  isEmpty,
  multiply,
  overlapArea,
  rotate,
  scale,
  transformBox,
  translate,
  union,
} from "./geometry.ts";
import type { Rendered } from "./element.ts";
import type { Direction } from "./graph.ts";
import { graphSize } from "./graph.ts";
import {
  lintArrowLabels,
  lintChannels,
  lintDashes,
  lintGroupRoutes,
  lintNoSize,
} from "./lint-small.ts";
import type { Clip, Issue, Mark, NodeInfo, View } from "./mark.ts";
import { exactMarkBox, inkBoxes, markBox, moveMark, shows } from "./mark.ts";
import {
  chainTo,
  elementKeys,
  elementMarks,
  inElement,
  marksBox,
  marksWithin,
  pieceName,
} from "./parts.ts";
import { pathBounds } from "./path.ts";
import { longestRoute, routeLength } from "./spread.ts";
import {
  SKIM,
  SKIM_RUN,
  ON_EDGE,
  ROUND,
  anchorPart,
  coversLeader,
  crossings,
  encloses,
  hidesAt,
  holdsStart,
  inked,
  inside,
  isSolid,
  longWayOut,
  isSpeck,
  runAlong,
} from "./outline.ts";
import type { Region } from "./region.ts";
import {
  Regions,
  clipLinesOf,
  contains,
  edgeDistance,
  markLines,
  outlinePoints,
  visible,
} from "./region.ts";
import type { Scene, SceneNode } from "./scene.ts";
import { placesOf, splitPart } from "./scene.ts";

/** Text smaller than this, in scene units at zoom 1, is hard to read. */
export const MIN_TEXT_SIZE = 0.2;

/** Space a node should keep from the edge of the screen, at any zoom. */
export const EDGE_ROOM = 0.25;

/** The band at the bottom of the frame that two lines of captions cover. */
export const CAPTION_ROOM = 1.1;

/**
 * How opaque a later fill must be, its color's alpha times its opacity,
 * to hide the text beneath it. A fainter one is a tint the text shows
 * through, like a highlight band or a focus-dimmed shape.
 */
export const COVER_ALPHA = 0.4;

/**
 * How many points along a part's outline the check samples to tell
 * whether any of it can be seen (`unseen`); Callouts sample as many.
 */
export const SAMPLES = 48;

/**
 * How far past a limit a drawing may go before it counts, in scene
 * units: enough to forgive outlines that touch, and flattened curves.
 */
const TOUCH = 0.02;

/** The part of the scene the camera shows, in scene units. */
export function viewBox(view: View): Box {
  const w = FRAME_WIDTH / view.zoom / 2;
  const h = FRAME_HEIGHT / view.zoom / 2;
  return {
    x0: view.center[0] - w,
    y0: view.center[1] - h,
    x1: view.center[0] + w,
    y1: view.center[1] + h,
  };
}

/**
 * Warnings about legibility and layout: tiny text, overlapping text,
 * nodes off camera, text across shapes and lines, text or a drawing
 * under a later shape, parts that leave the container they are
 * declared within or placed inside, arrows too short to show a shaft,
 * Callouts leaders that cross or run through or along other parts, and
 * connectors that run through nodes they do not join. A node's own
 * drawing is held to itself as well: its lines, shapes and dots over
 * or through its own words, and its shapes out of its own boxes. And
 * the small checks (lint-small.ts): dashes too fine, a label at its
 * arrowhead, a lit part of no size, connectors out of their group or
 * run together. Two nodes a step declared to overlap ("overlap") are
 * not warned of for lying on each other (`meant`). `backdrops` are the
 * nodes that are background, by their component or their own
 * "backdrop": texture that may run off the frame and lie under text.
 * `dimmed` are the marks a focus dims, with the share of their opacity
 * it leaves them.
 */
export function lint(
  scene: Scene,
  given: readonly Mark[],
  drawnInfos: ReadonlyMap<string, NodeInfo>,
  view: View,
  arranged: ReadonlyMap<string, readonly string[]>,
  backdrops: ReadonlySet<string>,
  issues: Issue[],
  drawnDimmed: ReadonlyMap<Mark, number> = new Map(),
  minText: number = MIN_TEXT_SIZE,
  library?: Library,
): void {
  // A node is held to the frame as it is drawn, a fixed one in screen
  // units against the frame and the rest in scene units against what
  // the camera shows. Every other check compares one node's drawing
  // with another's, so it needs both in one space: once the camera has
  // moved, a fixed node, such as the title, is taken into the scene to
  // where it shows, so a title over labels a zoom has brought under it
  // is seen to be over them.
  const start = issues.length;
  const drawn = measure(given);
  const into = still(view)
    ? null
    : intoScene(given, drawnInfos, drawnDimmed, view);
  const shown = into === null ? drawn : measure(into.marks);
  const infos = into?.infos ?? drawnInfos;
  const dimmed = into?.dimmed ?? drawnDimmed;
  const { marks, bounds, halos } = shown;
  const regions = new Regions(marks, bounds);
  const opaque = new Opaque(marks, bounds, regions, dimmed);
  // Letters a node's own opaque fill, drawn after them, hides whole: a
  // label under the panel its component lays over it is not seen, so
  // it collides with nothing and is too small for no one.
  const hidden = ownHidden(marks, bounds, opaque);
  // Text is boxed per element, not per node: one node's labels may sit
  // far apart, as bands' labels down a stack do, with others' between.
  const textBoxes = new Map<string, { node: string; box: Box }>();
  const smallest = new Map<string, { size: number; mark: Mark }>();
  // How strongly each text element is drawn, as it would be with no
  // focus dimming it, for telling a crossfade from an overlap.
  const strength = new Map<string, number>();
  marks.forEach((mark, i) => {
    if (mark.textSize === undefined || mark.opacity === 0 || hidden.has(i)) {
      return;
    }
    const element = mark.key.slice(0, mark.key.lastIndexOf("/"));
    strength.set(
      element,
      Math.max(
        strength.get(element) ?? 0,
        mark.opacity / (dimmed.get(mark) ?? 1),
      ),
    );
    // In scene units, a fixed text's too: with the camera still they
    // are screen units, and moved, it was taken into the scene.
    const size = mark.textSize * view.zoom;
    if (size < (smallest.get(mark.node)?.size ?? Infinity)) {
      smallest.set(mark.node, { size, mark });
    }
    const run = mark.key.slice(0, mark.key.lastIndexOf("/"));
    textBoxes.set(run, {
      node: mark.node,
      box: union(textBoxes.get(run)?.box ?? EMPTY_BOX, bounds[i]!),
    });
  });
  const runs = textRuns(marks, bounds, halos, hidden);
  for (const [node, { size, mark }] of smallest) {
    if (size < minText) {
      issues.push({
        severity: "warning",
        node,
        message: tooSmall(
          scene,
          library,
          infos,
          view,
          runs,
          mark,
          size,
          minText,
        ),
        measure: { subject: "text size", excess: minText - size },
      });
    }
  }
  const overflowed = lintOverflow(
    marks,
    bounds,
    runs,
    regions,
    backdrops,
    issues,
  );
  lintTextOverlap(bounds, textBoxes, runs, infos, strength, issues);
  lintFraming(
    scene,
    drawn.marks,
    drawn.bounds,
    drawnInfos,
    viewBox(view),
    shown === drawn ? runs : textRuns(drawn.marks, drawn.bounds, drawn.halos),
    arranged,
    backdrops,
    issues,
  );
  const covered = lintCovered(marks, bounds, runs, opaque, issues);
  lintCrossings(
    marks,
    bounds,
    runs,
    opaque,
    covered,
    backdrops,
    infos,
    overflowed,
    library,
    issues,
  );
  lintOwnFills(marks, bounds, runs, opaque, infos, library, issues);
  lintHidden(
    marks,
    bounds,
    opaque,
    covered,
    arranged,
    backdrops,
    new Set([
      ...mounted(scene),
      ...[...overlapping(scene)].flatMap(([a, bs]) =>
        [...bs].map((b) => `${a}>${b}`),
      ),
    ]),
    issues,
  );
  lintOutlines(marks, bounds, runs, regions, opaque, backdrops, issues);
  lintWrappedBoxes(scene, runs, infos, arranged, issues);
  lintWithin(scene, marks, bounds, regions, infos, issues);
  lintInside(scene, marks, bounds, infos, arranged, overflowed, issues);
  lintOwnOverflow(marks, bounds, regions, backdrops, infos, library, issues);
  lintArrows(scene, marks, bounds, issues);
  lintDashes(marks, view, issues);
  lintArrowLabels(marks, bounds, runs, issues);
  lintNoSize(scene, marks, bounds, issues);
  lintGroupRoutes(scene, marks, bounds, infos, arranged, issues);
  lintChannels(scene, marks, bounds, infos, runs, issues);
  lintCalloutTargets(scene, marks, bounds, infos, opaque, issues);
  const reader = partReader(marks, bounds, infos);
  lintBadges(scene, marks, bounds, infos, reader, issues);
  lintLeaders(scene, marks, bounds, infos, backdrops, opaque, reader, issues);
  lintRoutes(scene, marks, bounds, infos, backdrops, issues);
  lintContrast(
    marks,
    bounds,
    regions,
    infos,
    backdrops,
    (i, x, y) => opaque.hides(i, x, y),
    issues,
    (node) => library?.get(infos.get(node)?.component ?? "")?.fixes?.outline,
  );
  meant(scene, issues, start);
}

/**
 * The clause a warning of two nodes lying on each other ends with, for
 * an overlap that is meant: "overlap" quiets it (`meant`), and the
 * manual has no room to teach it, so the warnings it quiets offer it.
 */
export function meantClause(other: string | readonly string[]): string {
  const named = JSON.stringify(
    typeof other === "string" || other.length > 1 ? other : other[0],
  );
  return `; if it is meant to, "overlap": ${named} on the step that places it says so`;
}

/**
 * Each node's partners in an overlap a step declared ("overlap"), both
 * ways: the nodes it passes over or into on purpose, and those passing
 * over or into it.
 */
function overlapping(scene: Scene): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  const add = (a: string, b: string) => {
    const set = out.get(a) ?? new Set<string>();
    set.add(b);
    out.set(a, set);
  };
  for (const node of scene.nodes) {
    for (const other of node.overlap ?? []) {
      add(node.id, other);
      add(other, node.id);
    }
  }
  return out;
}

/**
 * Takes out the warnings, from `start` on, between two nodes a step
 * declared to overlap: those on one that name the other, whole or by a
 * part. A bill dropped into its hopper, or a copy flown onto the one it
 * merges with, overlaps by design, and every warning of the two lying
 * over, under, through or near each other is of that.
 */
function meant(scene: Scene, issues: Issue[], start: number): void {
  const partners = overlapping(scene);
  if (partners.size === 0) {
    return;
  }
  for (let k = issues.length - 1; k >= start; k--) {
    const issue = issues[k]!;
    const others =
      issue.node === undefined ? undefined : partners.get(issue.node);
    if (
      issue.severity === "warning" &&
      others !== undefined &&
      [...others].some(
        (o) =>
          issue.message.includes(`"${o}"`) || issue.message.includes(`"${o}.`),
      )
    ) {
      issues.splice(k, 1);
    }
  }
}

/**
 * The warning for a node's smallest text, too small to read: which
 * text, by its part and its words; how tall it is, cut down to the
 * hundredth so it never reads as the floor itself; and what would make
 * it legible: the prop its size follows, where its component names
 * one, else the scale its place would need, else how many times as
 * large it must be drawn, and how far the camera would have to zoom.
 */
function tooSmall(
  scene: Scene,
  library: Library | undefined,
  infos: ReadonlyMap<string, NodeInfo>,
  view: View,
  runs: readonly TextRun[],
  mark: Mark,
  size: number,
  minText: number,
): string {
  const key = mark.key.slice(0, mark.key.lastIndexOf("/"));
  const run = runs.find((r) => r.key === key);
  const part = elementKeys(mark).join(".");
  const named = [
    run === undefined || run.text === "" ? "" : `"${quote(run)}"`,
    part === "" ? "" : `(${mark.node}.${part})`,
  ]
    .filter((s) => s !== "")
    .join(" ");
  const shown = Math.floor(size * 100) / 100;
  const below =
    minText === MIN_TEXT_SIZE
      ? `under the legible minimum of ${MIN_TEXT_SIZE}`
      : `under the ${minText} this story's audience reads easily`;
  // How much larger it must be drawn, rounded up to a hundredth.
  const k = minText / size;
  const up = (v: number) => Math.ceil(v * 100 - 1e-9) / 100;
  const info = infos.get(mark.node);
  const scaled = info !== undefined && !info.fixed && info.scale < 1 - 1e-6;
  const node = scene.nodes.find((n) => n.id === mark.node);
  const fitted =
    node !== undefined && placesOf(node).some((p) => "fit" in p || "fill" in p);
  // A component may hold a text at the floor whatever its size prop, as
  // a Card holds its kicker: then the prop does not lift it, and only
  // the scale it is drawn at or the camera does. Read where its size
  // is, in its own drawing's units, before its node's scale.
  const own = (mark.textSize ?? 0) / (info?.scale ?? 1);
  const floored = Math.abs(own - MIN_TEXT_SIZE) < 1e-6;
  const fix = floored
    ? undefined
    : sizeFix(scene, library, mark, size, minText);
  const how =
    scaled && fitted
      ? `it is fitted to its room at scale ${round(info.scale)} and needs ${up(info.scale * k)}: give it more room, or less to hold`
      : fix !== undefined && !scaled
        ? fix.how
        : scaled
          ? `it is drawn at scale ${round(info.scale)}, and a "scale" of ${up(info.scale * k)} in its "place" would make it legible${fix === undefined ? "" : `, or ${fix.how}`}`
          : floored
            ? "it is drawn at the floor already"
            : `draw it ${up(k)} times as large`;
  const zoom =
    !mark.fixed && view.zoom < 1 - 1e-6
      ? `, or zoom the camera to ${up(view.zoom * k)}`
      : mark.fixed
        ? ""
        : ", or zoom in";
  return `its text${named === "" ? "" : ` ${named}`} is ${shown} tall on screen, ${below}; ${how}${zoom}`;
}

/**
 * For text too small to read, the prop its size follows, where its
 * component names one, and the value that makes it legible: a figure
 * scaled down shrinks its name with it, and "make it larger" names
 * nothing its author can set. Undefined where the component names none.
 */
function sizeFix(
  scene: Scene,
  library: Library | undefined,
  mark: Mark,
  size: number,
  minText: number,
): { text: string; how: string } | undefined {
  const node = scene.nodes.find((n) => n.id === mark.node);
  const spec = node === undefined ? undefined : library?.get(node.use);
  const text = elementKeys(mark).at(-1);
  const prop = text === undefined ? undefined : spec?.fixes?.sizes?.[text];
  if (node === undefined || spec === undefined || prop === undefined) {
    return undefined;
  }
  const given = node.props?.[prop];
  const parsed =
    typeof given === "number"
      ? given
      : (
          spec.props.safeParse(node.props ?? {}).data as
            | Record<string, unknown>
            | undefined
        )?.[prop];
  if (typeof parsed !== "number") {
    return { text: text!, how: `make "${prop}" larger` };
  }
  // Text is drawn in proportion to its prop, so the prop scales by
  // what the size falls short by, rounded up to a twentieth.
  const enough = Math.ceil(((parsed * minText) / size) * 20 - 1e-9) / 20;
  return { text: text!, how: `give it "${prop}": ${round(enough)}` };
}

/** A frame's marks as the checks measure them. */
interface Measured {
  /** The marks, less halos. */
  readonly marks: readonly Mark[];
  /** Each mark's box, as much of it as its clips let show. */
  readonly bounds: readonly Box[];
  /**
   * The texts with a halo, by element, and its width: a halo is part
   * of its text, the color of what lies beneath, not a shape or a line
   * of its own, so the checks only need to know which have one.
   */
  readonly halos: ReadonlyMap<string, number>;
}

function measure(frame: readonly Mark[]): Measured {
  const halos = new Map<string, number>();
  for (const m of frame) {
    if (m.halo === true && m.opacity > 0.05) {
      const run = m.key.slice(0, m.key.lastIndexOf("/"));
      halos.set(run, Math.max(halos.get(run) ?? 0, m.width));
    }
  }
  const marks = frame.filter((m) => m.halo !== true);
  return { marks, bounds: marks.map(markBox), halos };
}

/** Whether the camera shows the scene as laid out, unmoved. */
function still(view: View): boolean {
  return (
    view.zoom === 1 &&
    view.rotate === 0 &&
    view.center[0] === 0 &&
    view.center[1] === 0
  );
}

/**
 * A frame with its fixed nodes taken from screen units into the scene,
 * to where the camera shows them: their marks, their strokes' widths,
 * their text's size, their boxes and points, and the dimming a focus
 * gives their marks, which is keyed by mark.
 */
function intoScene(
  frame: readonly Mark[],
  infos: ReadonlyMap<string, NodeInfo>,
  dimmed: ReadonlyMap<Mark, number>,
  view: View,
): {
  marks: Mark[];
  infos: ReadonlyMap<string, NodeInfo>;
  dimmed: ReadonlyMap<Mark, number>;
} {
  const back = invert(
    multiply(
      multiply(scale(view.zoom), rotate((-view.rotate * Math.PI) / 180)),
      translate(-view.center[0], -view.center[1]),
    ),
  );
  const k = 1 / view.zoom;
  const clips = new Map<Clip, Clip>();
  const out = new Map<Mark, number>();
  const marks = frame.map((m) => {
    if (!m.fixed) {
      return m;
    }
    const moved = moveMark(m, back, clips);
    const taken: Mark = {
      ...moved,
      width: m.width * k,
      ...(m.dash === null ? {} : { dash: m.dash.map((d) => d * k) }),
      ...(m.textSize === undefined ? {} : { textSize: m.textSize * k }),
    };
    const share = dimmed.get(m);
    if (share !== undefined) {
      out.set(taken, share);
    }
    return taken;
  });
  for (const [m, share] of dimmed) {
    if (!m.fixed) {
      out.set(m, share);
    }
  }
  const points = (r: Readonly<Record<string, Vec>>) =>
    Object.fromEntries(
      Object.entries(r).map(([name, p]) => [name, apply(back, p[0], p[1])]),
    );
  const boxes = (r: Readonly<Record<string, Box>>) =>
    Object.fromEntries(
      Object.entries(r).map(([name, b]) => [name, transformBox(back, b)]),
    );
  const nodes = new Map<string, NodeInfo>();
  for (const [id, info] of infos) {
    nodes.set(
      id,
      info.fixed
        ? {
            ...info,
            box: transformBox(back, info.box),
            anchors: points(info.anchors),
            parts: boxes(info.parts),
            scale: info.scale * k,
          }
        : info,
    );
  }
  return { marks, infos: nodes, dimmed: out };
}

/**
 * As a share of the smaller text's size: how far two letters may lie
 * apart up and down and still touch, and how much of a letter's width
 * one must stand over another by to collide rather than sit beside it.
 */
const COLLIDE = 0.1;

/**
 * As a share of the smaller text's size, how near texts of two nodes
 * may come before they read as one: along a line, twice a word space,
 * so "…faces in" and "Outer wall: …" side by side do not read as one
 * phrase; one above the other, less than a paragraph's own lines keep
 * between them, so two captions do not read as one paragraph.
 */
export const RUN_ON = 0.5;
export const STACKED = 0.4;

/**
 * Warns where text overlaps other text, or crowds it. Two measures of
 * overlap, since each misses what the other sees. Elements whose boxes
 * share more than 15% of the smaller one's area overlap, even where
 * their letters fall between each other's. And two elements overlap
 * where a letter of one stands over a letter of the other and touches
 * it, however little of either box that is: a label whose end sits on
 * the tops of the line below, or a title drawn down over a sentence's
 * capitals, share a sliver of each box, too little for the first
 * measure, yet read as one smudge on screen.
 *
 * Texts of two nodes that do not overlap may still crowd each other,
 * closer than RUN_ON along a line or STACKED one above the other.
 *
 * One node's texts are compared too, element by element, as a custom
 * component may draw one label on another; but only for overlap, since
 * a component sets its own words close on purpose, as Code sets tokens
 * edge to edge. A Callouts node's labels are each placed for their own
 * part, so they are held to crowding as well.
 *
 * Every overlap is looked for before any crowding, and a pair of nodes
 * that crowd is still told when they also overlap: a town's name only
 * near a tribe's must not hide another town's name lying on it. Labels
 * a labeler places are told of one by one, since each is moved on its
 * own; other nodes once a pair, as two paragraphs are moved as wholes.
 */
function lintTextOverlap(
  bounds: readonly Box[],
  textBoxes: ReadonlyMap<string, { node: string; box: Box }>,
  runs: readonly TextRun[],
  infos: ReadonlyMap<string, NodeInfo>,
  strength: ReadonlyMap<string, number>,
  issues: Issue[],
): void {
  // Two texts in one place, one fading out as the other fades in, as
  // a word is changed for another where it stands: each partly drawn,
  // the two together no stronger than one, is a crossfade under way,
  // not two words on each other.
  const fading = (ka: string, kb: string): boolean => {
    const a = strength.get(ka) ?? 1;
    const b = strength.get(kb) ?? 1;
    return a < 0.95 && b < 0.95 && a + b <= 1.1;
  };
  // Labels a node places one by one, each for its own part or point.
  const callouts = (node: string) =>
    LABELERS.has(infos.get(node)?.component ?? "");
  // Each pair once, whichever measure finds it: by node, or by element
  // for two texts of one node or a labeler's label. An overlap is kept
  // apart from crowding, so being told of the lesser fault never hides
  // the greater.
  const reported = new Set<string>();
  const crowded = new Set<string>();
  const pairOf = (a: string, ka: string, b: string, kb: string) =>
    a === b || callouts(a) || callouts(b)
      ? [`${a}:${ka}`, `${b}:${kb}`].sort().join("|")
      : [a, b].sort().join("|");
  // A label is the Callouts node's to move, so a pair with one names
  // that node first.
  const order = (ra: Said, rb: Said): [Said, Said] =>
    callouts(rb.node) && !callouts(ra.node) ? [rb, ra] : [ra, rb];
  const name = (r: Said) =>
    callouts(r.node)
      ? `label "${labelOf(r.key)}"`
      : r.text === ""
        ? "text"
        : `text "${r.text}"`;
  const report = (ra: Said, rb: Said): void => {
    const pair = pairOf(ra.node, ra.key, rb.node, rb.key);
    if (reported.has(pair)) {
      return;
    }
    reported.add(pair);
    const [one, other] = order(ra, rb);
    // One of them part way faded: a crossfade that shows both at once.
    const fades =
      (strength.get(ra.key) ?? 1) < 0.95 || (strength.get(rb.key) ?? 1) < 0.95
        ? "; or, if one fades out as the other fades in, let their opacities add up to no more than 1 at every moment, as between() phases that share an end do"
        : "";
    issues.push({
      severity: "warning",
      node: one.node,
      message:
        (one.node === other.node
          ? `its ${name(one)} overlaps its ${name(other)}; ${callouts(one.node) ? 'give one of them another "side", or "around" a larger figure' : "move one of them in the drawing"}`
          : callouts(one.node)
            ? `its ${name(one)} overlaps the ${name(other)} of "${other.node}"; give the label another "side", or move "${other.node}" clear of it`
            : `its ${name(one)} overlaps the ${name(other)} of "${other.node}"; place one beside the other`) +
        fades,
    });
  };
  // What each text element reads, to name both sides of an overlap.
  const words = new Map(runs.map((r) => [r.key, quote(r)]));
  const texts = [...textBoxes];
  // Only texts whose boxes meet can overlap, and only runs within half
  // an em of each other can collide or crowd (collide, crowd): each
  // loop visits those pairs alone, in the order it always has, rather
  // than every pair, which a long Code block made millions of.
  for (const [i, j] of nearPairs(
    texts.map(([, t]) => t.box),
    () => 0,
  )) {
    const [ka, { node: a, box: ba }] = texts[i]!;
    const [kb, { node: b, box: bb }] = texts[j]!;
    if (
      (a === b && !callouts(a)) ||
      reported.has(pairOf(a, ka, b, kb)) ||
      fading(ka, kb)
    ) {
      continue;
    }
    const area = overlapArea(ba, bb);
    const smaller = Math.min(
      boxWidth(ba) * boxHeight(ba),
      boxWidth(bb) * boxHeight(bb),
    );
    if (area > 0.15 * smaller) {
      report(
        { node: a, key: ka, text: words.get(ka) ?? "" },
        { node: b, key: kb, text: words.get(kb) ?? "" },
      );
    }
  }
  const nearRuns = nearPairs(
    runs.map((r) => r.box),
    (i) => runs[i]!.size / 2,
  );
  for (const [i, j] of nearRuns) {
    const ra = runs[i]!;
    const rb = runs[j]!;
    const own = ra.node === rb.node && !callouts(ra.node);
    if (
      reported.has(pairOf(ra.node, ra.key, rb.node, rb.key)) ||
      fading(ra.key, rb.key)
    ) {
      continue;
    }
    const said = (r: TextRun): Said => ({
      node: r.node,
      key: r.key,
      text: quote(r),
    });
    if (collide(ra, rb, !own)) {
      report(said(ra), said(rb));
    }
  }
  for (const [i, j] of nearRuns) {
    const ra = runs[i]!;
    const rb = runs[j]!;
    const pair = pairOf(ra.node, ra.key, rb.node, rb.key);
    if (
      (ra.node === rb.node && !callouts(ra.node)) ||
      reported.has(pair) ||
      crowded.has(pair) ||
      fading(ra.key, rb.key)
    ) {
      continue;
    }
    crowd(
      ra,
      rb,
      { node: ra.node, key: ra.key, text: quote(ra) },
      { node: rb.node, key: rb.key, text: quote(rb) },
    );
  }

  // Letters meet when one stands over another by a share of a letter's
  // width and the two come closer up and down than a hair, or, within
  // one drawing, cross by that much each way.
  function collide(ra: TextRun, rb: TextRun, touch: boolean): boolean {
    const share = Math.min(ra.size, rb.size) * COLLIDE;
    if (!intersects(grown(ra.box, share), grown(rb.box, share))) {
      return false;
    }
    const reach = (g: number): Box => {
      const b = bounds[g]!;
      return touch
        ? { x0: b.x0, y0: b.y0 - share, x1: b.x1, y1: b.y1 + share }
        : b;
    };
    return ra.glyphs.some((g) => {
      const bg = reach(g);
      return (
        intersects(bg, grown(rb.box, share)) &&
        rb.glyphs.some((h) => {
          const shared = overlapBox(bg, bounds[h]!);
          return (
            shared !== null &&
            boxWidth(shared) >= share &&
            (touch || boxHeight(shared) >= share)
          );
        })
      );
    });
  }

  // Two texts, each line by each, closer than they read apart.
  function crowd(ra: TextRun, rb: TextRun, sa: Said, sb: Said): void {
    const em = Math.min(ra.size, rb.size);
    for (const a of ra.rows) {
      for (const b of rb.rows) {
        const up = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        const across = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        let gap: number;
        let near: number;
        let how: string;
        if (up >= 0.5 * Math.min(boxHeight(a), boxHeight(b))) {
          gap = -across;
          near = RUN_ON * em;
          how = "along a line";
        } else if (across >= COLLIDE * em) {
          gap = -up;
          near = STACKED * em;
          how = "one above the other";
        } else if (up > 0) {
          // Beside each other but offset, sharing some of their height,
          // as a plot's axis label ending a hair short of a readout set
          // a little higher: still one smudge at the corner they nearly
          // share.
          gap = -across;
          near = RUN_ON * em;
          how = "side by side";
        } else {
          continue;
        }
        if (gap < 0 || gap >= near) {
          continue;
        }
        crowded.add(pairOf(ra.node, ra.key, rb.node, rb.key));
        const [one, other] = order(sa, sb);
        const theirs =
          one.node === other.node
            ? `its ${name(other)}`
            : `the text of "${other.node}"`;
        issues.push({
          severity: "warning",
          node: one.node,
          message: `its ${name(one)} comes within ${round(gap)} of ${theirs} ${how}, so the two read as one; ${callouts(one.node) ? 'give the label another "side", or ' : ""}move them at least ${round(near - gap + 0.01)} further apart`,
          measure: {
            subject: `crowds ${[ra.key, rb.key].sort().join(" ")}`,
            excess: near - gap,
          },
        });
        return;
      }
    }
  }
}

/**
 * The pairs `[i, j]`, i before j, of boxes that come within the sum of
 * their margins of each other, in the order a loop over every pair
 * visits them. A grid of cells about a box's size finds them, so boxes
 * spread out, as a page of code's words are, cost about their number,
 * not its square. A box that is not finite, or spans many cells, is
 * tried against every other, as the loop over every pair would.
 */
export function nearPairs(
  boxes: readonly Box[],
  margin: (i: number) => number,
): [number, number][] {
  const n = boxes.length;
  const grown: (Box | null)[] = boxes.map((b, i) => {
    const m = margin(i);
    return Number.isFinite(b.x0 + b.x1 + b.y0 + b.y1 + m) && b.x0 <= b.x1
      ? { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m }
      : null;
  });
  const sizes = grown
    .flatMap((g) => (g === null ? [] : [Math.max(g.x1 - g.x0, g.y1 - g.y0)]))
    .sort((a, b) => a - b);
  const cell = Math.max(sizes[sizes.length >> 1] ?? 1, 1e-9);
  const found = new Set<number>();
  const meet = (i: number, j: number): void => {
    const a = grown[i]!;
    const b = grown[j]!;
    if (
      a === null ||
      b === null ||
      (a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1)
    ) {
      found.add(i < j ? i * n + j : j * n + i);
    }
  };
  const cells = new Map<string, number[]>();
  const wide: number[] = [];
  grown.forEach((g, i) => {
    if (g === null) {
      wide.push(i);
      return;
    }
    const cx0 = Math.floor(g.x0 / cell);
    const cx1 = Math.floor(g.x1 / cell);
    const cy0 = Math.floor(g.y0 / cell);
    const cy1 = Math.floor(g.y1 / cell);
    if ((cx1 - cx0 + 1) * (cy1 - cy0 + 1) > 16) {
      wide.push(i);
      return;
    }
    for (let x = cx0; x <= cx1; x++) {
      for (let y = cy0; y <= cy1; y++) {
        const k = `${x},${y}`;
        const list = cells.get(k);
        if (list === undefined) {
          cells.set(k, [i]);
        } else {
          list.push(i);
        }
      }
    }
  });
  for (const list of cells.values()) {
    for (let s = 0; s < list.length; s++) {
      for (let t = s + 1; t < list.length; t++) {
        meet(list[s]!, list[t]!);
      }
    }
  }
  for (const w of wide) {
    for (let i = 0; i < n; i++) {
      if (i !== w) {
        meet(w, i);
      }
    }
  }
  return [...found]
    .sort((p, q) => p - q)
    .map((k) => [Math.floor(k / n), k % n]);
}

/** Components whose labels are each placed on their own, and may be moved. */
const LABELERS: ReadonlySet<string> = new Set(["Callouts", "Dots"]);

/** A text named in a warning: its node, its element's key, its words. */
interface Said {
  readonly node: string;
  readonly key: string;
  readonly text: string;
}

/** A box grown by `d` on every side. */
function grown(b: Box, d: number): Box {
  return { x0: b.x0 - d, y0: b.y0 - d, x1: b.x1 + d, y1: b.y1 + d };
}

/** A Callouts label's key, from its text's key: "labels/ears/text". */
function labelOf(key: string): string {
  return key.split("/")[1] ?? key;
}

/**
 * Warns where a Callouts label points at a part that cannot be seen at
 * this moment: drawn transparent, at no size, or hidden under a fill
 * drawn after it, as a tongue drawn at zero opacity until it flicks
 * out. A leader to nothing reads as a mistake in the figure. Labels
 * are read from the node's props as the beat writes them; one given by
 * an expression is not checked.
 */
function lintCalloutTargets(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  opaque: Opaque,
  issues: Issue[],
): void {
  const index = new Map(marks.map((m, i) => [m, i]));
  for (const node of scene.nodes) {
    if (infos.get(node.id)?.component !== "Callouts") {
      continue;
    }
    const labels = node.props?.labels;
    for (const label of Array.isArray(labels) ? (labels as unknown[]) : []) {
      if (typeof label !== "object" || label === null) {
        continue;
      }
      const { to, key } = label as { to?: unknown; key?: unknown };
      // Each part it names: a point names none, so it is never unseen.
      const named = calloutNames(to);
      const name = typeof key === "string" ? key : labelName(named);
      // A label that does not show points at nothing either.
      if (
        name === undefined ||
        !elementMarks(marks, node.id, name).some(shows)
      ) {
        continue;
      }
      for (const each of named) {
        const { node: target, part } = splitPart(each);
        const why = unseen(target, part, marks, bounds, infos, index, opaque);
        if (why !== undefined) {
          issues.push({
            severity: "warning",
            node: node.id,
            message: `its label "${name}" points at "${each}", which cannot be seen: ${why}; leave the label out until it shows, or point it at what does`,
            measure: { subject: `unseen ${each}`, excess: 1 },
          });
        }
      }
    }
  }
}

/**
 * Warns where a numbered label's badge tells the reader something
 * false. A badge names what it sits on, so its middle must lie on its
 * part where the part shows, and it must leave most of that part to be
 * seen, or of the piece of it the badge sits on where it is drawn
 * scattered (BADGE_HIDES). Where it covers about as much of other parts'
 * outlines, as where vessels cross, it could mean any of them
 * (`badgeGround`). One beside its part, for a part too small to sit
 * on, has a tick to it, and must sit on no other part. And no badge may
 * hide most of a part another label names. An anchor or a point draws
 * nothing, so its badge must lie over it. Where its tick runs is the
 * leaders' check's (`lintLeaders`).
 */
function lintBadges(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  reader: PartReader,
  issues: Issue[],
): void {
  const { drawn, shownOf, nameFor } = reader;
  for (const node of scene.nodes) {
    if (infos.get(node.id)?.component !== "Callouts") {
      continue;
    }
    const badges = badgesOf(node, marks, bounds);
    if (badges.length === 0) {
      continue;
    }
    const labeled = calloutLabels(node).filter(({ name }) =>
      elementMarks(marks, node.id, name).some(shows),
    );
    for (const { label, to, at, r, ticked } of badges) {
      const warn = (what: string, subject: string, excess: number) =>
        issues.push({
          severity: "warning",
          node: node.id,
          message: `the badge of its label "${label}" ${what}`,
          measure: { subject: `badge ${label} ${subject}`, excess },
        });
      const instead = `give the label "numbered": false to name it with a leader, or point it at a part with room for a badge`;
      const shown = shownOf(to);
      if (shown?.pieces.length === 0) {
        // Nothing of it shows: the check of what labels point at says so.
        continue;
      }
      const { node: target, part } = splitPart(to);
      const under = drawn().findLast(
        ({ m, ink }) =>
          m.glyph === undefined &&
          isSolid(ink) &&
          m.opening === undefined &&
          inked(ink, at[0], at[1]),
      )?.m;
      const other =
        under === undefined ||
        (under.node === target &&
          (part === undefined || inElement(under, part)))
          ? undefined
          : nameFor(to)(under);
      const anchor =
        part === undefined ? undefined : infos.get(target)?.anchors[part];
      if (ticked) {
        if (other !== undefined) {
          warn(
            `stands beside "${to}" on "${other}", so it reads as naming that part; ${instead}`,
            "beside",
            1,
          );
        }
      } else if (
        shown === undefined
          ? anchor !== undefined &&
            Math.hypot(anchor[0] - at[0], anchor[1] - at[1]) > r
          : !shown.at(at[0], at[1])
      ) {
        warn(
          `has its middle off "${to}" as it shows, ${other === undefined ? "over nothing it names" : `on "${other}"`}, so it reads as naming ${other === undefined ? "nothing" : "that part"}; ${instead}`,
          "off",
          1,
        );
      }
      const both =
        ticked || shown === undefined || !shown.at(at[0], at[1])
          ? undefined
          : reader.amid(to, at, r);
      if (both !== undefined) {
        warn(
          `lies among other parts, "${both}" the most, and covers about as much of their outlines as of that of "${to}", so it could mean either; draw the figure larger, or ${instead}`,
          "amid",
          1,
        );
      }
      const hides = (each: string, what: string, share: number) =>
        warn(
          `covers ${Math.round(100 * share)}% of what shows of ${what}, so it is hard to see; draw the figure larger, or ${instead}`,
          `hides ${each}`,
          share,
        );
      const hidden = new Set<string>();
      if (shown !== undefined) {
        const share = badgeCoversPiece(shown, at, r);
        if (share > BADGE_HIDES) {
          hidden.add(to);
          hides(
            to,
            shown.pieces.length > 1
              ? `the piece of "${to}" it sits on`
              : `"${to}", the part it names`,
            share,
          );
        }
      }
      for (const { name, named } of labeled) {
        for (const each of named) {
          if (!reader.reaches(each, at, r)) {
            continue;
          }
          const share = badgeCovers(shownOf(each) ?? NOTHING, at, r);
          if (share > BADGE_HIDES && !hidden.has(each)) {
            hidden.add(each);
            hides(each, `"${each}", which its label "${name}" names`, share);
          }
        }
      }
    }
  }
}

/** Reads a figure's parts as they show, each once however often it is asked for. */
interface PartReader {
  /** What the figure draws, in order, without any labels' own marks. */
  readonly drawn: () => readonly { readonly m: Mark; readonly ink: InkMark }[];
  /** What shows of a part, by its name as a label gives it; undefined for an anchor that keys nothing. */
  readonly shownOf: (each: string) => PartShown | undefined;
  /** Whether a badge comes near enough to a part to cover any of it. */
  readonly reaches: (each: string, at: Vec, r: number) => boolean;
  /** How a message about a part names other marks (`pieceName`). */
  readonly nameFor: (each: string) => (m: Mark) => string;
  /** The part a badge on a part could as well mean (`badgeGround`). */
  readonly amid: (each: string, at: Vec, r: number) => string | undefined;
}

function partReader(
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
): PartReader {
  let inks: { m: Mark; ink: InkMark }[] | undefined;
  const drawn = () =>
    (inks ??= marks.flatMap((m, i) =>
      infos.get(m.node)?.component === "Callouts" ||
      m.halo === true ||
      m.spill === true ||
      !shows(m)
        ? []
        : [{ m, ink: asInk(m, bounds[i]!) }],
    ));
  const owner = (each: string) => {
    const { node, part } = splitPart(each);
    return (m: Mark) =>
      m.node === node && (part === undefined || inElement(m, part));
  };
  const parts = new Map<string, PartShown | undefined>();
  const shownOf = (each: string): PartShown | undefined => {
    if (!parts.has(each)) {
      const { node, part } = splitPart(each);
      const own = owner(each);
      const box = part === undefined ? undefined : infos.get(node)?.parts[part];
      parts.set(
        each,
        partShown(
          drawn().map(({ m, ink }) => ({
            ink,
            own: own(m),
            samples: () => outlinePoints(m, SAMPLES),
          })),
        ) ?? (box === undefined ? undefined : boxShown(box)),
      );
    }
    return parts.get(each);
  };
  let cutaways: Set<string> | undefined;
  const nameFor = (each: string) => {
    const { node, part } = splitPart(each);
    const own =
      part === undefined ? undefined : drawn().find(({ m }) => owner(each)(m));
    const chain = own === undefined ? [] : chainTo(elementKeys(own.m), part!);
    cutaways ??= new Set(
      marks
        .filter((m) => m.opening !== undefined)
        .map((m) => `${m.node}/${elementKeys(m)[0] ?? ""}`),
    );
    const windows = cutaways;
    return (m: Mark): string =>
      pieceName(m.node, elementKeys(m), m.node === node ? chain : [], windows);
  };
  const amid = (each: string, at: Vec, r: number): string | undefined => {
    const own = owner(each);
    const name = nameFor(each);
    const size = r / AMID_CELLS;
    const box = grown({ x0: at[0], y0: at[1], x1: at[0], y1: at[1] }, r + size);
    const near = drawn().filter(({ ink }) =>
      intersects(grown(ink.box, ink.width / 2), box),
    );
    return badgeGround(at, r, size, (i, j) => {
      const [x, y] = [(i + 0.5) * size, (j + 0.5) * size];
      for (let k = near.length - 1; k >= 0; k--) {
        const { m, ink } = near[k]!;
        if (own(m) && m.glyph === undefined && inked(ink, x, y)) {
          return true;
        }
        if (hidesParts(ink) && hidesAt(ink, x, y)) {
          return name(m);
        }
      }
      return undefined;
    }).amid;
  };
  const partBoxes = new Map<string, Box>();
  const reaches = (each: string, at: Vec, r: number): boolean => {
    let b = partBoxes.get(each);
    if (b === undefined) {
      const own = owner(each);
      b = drawn().reduce<Box>(
        (u, { m, ink }) =>
          own(m) ? union(u, grown(ink.box, ink.width / 2)) : u,
        EMPTY_BOX,
      );
      const { node, part } = splitPart(each);
      const declared =
        part === undefined ? undefined : infos.get(node)?.parts[part];
      b = declared === undefined ? b : union(b, declared);
      partBoxes.set(each, b);
    }
    return intersects(
      b,
      grown({ x0: at[0], y0: at[1], x1: at[0], y1: at[1] }, r),
    );
  };
  return { drawn, shownOf, reaches, nameFor, amid };
}

/** A part that shows nowhere. */
const NOTHING: PartShown = { pieces: [], points: [], at: () => false };

/** A numbered label's badge as drawn on one of its parts, or beside it. */
interface DrawnBadge {
  readonly label: string;
  /** What it numbers, as written: "nucleus.rim". */
  readonly to: string;
  readonly at: Vec;
  readonly r: number;
  /** Whether it stands beside its part, with a tick to it. */
  readonly ticked: boolean;
}

/** The labels of a Callouts node, by key, each with the names it gives; those given by an expression are left out. */
function calloutLabels(node: SceneNode): { name: string; named: string[] }[] {
  const labels = node.props?.labels;
  return (Array.isArray(labels) ? (labels as unknown[]) : []).flatMap(
    (label) => {
      if (typeof label !== "object" || label === null) {
        return [];
      }
      const { to, key } = label as { to?: unknown; key?: unknown };
      const named = calloutNames(to);
      const name = typeof key === "string" ? key : labelName(named);
      return name === undefined ? [] : [{ name, named }];
    },
  );
}

/** The badges a Callouts node draws on its parts, or "entry", the numbers of its legend, one for each label. */
function badgesOf(
  node: SceneNode,
  marks: readonly Mark[],
  bounds: readonly Box[],
  where: "badge" | "entry" = "badge",
): DrawnBadge[] {
  const at = new Map<string, number>();
  for (const [i, m] of marks.entries()) {
    if (m.node === node.id && shows(m)) {
      at.set(m.key, i);
    }
  }
  return calloutLabels(node).flatMap(({ name, named }) =>
    (where === "entry" ? named.slice(0, 1) : named).flatMap(
      (to, k): DrawnBadge[] => {
        const n = k === 0 ? "" : String(k);
        const i = at.get(`${node.id}/${name}/${where}${n}`);
        if (i === undefined) {
          return [];
        }
        const b = bounds[i]!;
        return [
          {
            label: name,
            to,
            at: [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2],
            r: (b.x1 - b.x0) / 2,
            ticked: at.has(`${node.id}/${name}/tick${n}`),
          },
        ];
      },
    ),
  );
}

/** Nodes that draw lines between others, which lines may cross. */
const LINES = new Set(["Connector", "Arrow", "Line", "Callouts"]);

/**
 * Warns where a Connector's line runs through a node it does not join:
 * through a filled shape or a heavy stroke of it, as a straight route
 * along a row runs through the boxes between its ends. A shape that
 * holds either end of the line is what the line runs inside, as a
 * group's frame holds the boxes it joins, and does not count; nor do
 * other lines, which may cross, nor letters, which the crossings lint
 * speaks for, nor backdrops. An Arrow runs between points its author
 * chose, often with things set on it on purpose, as dots on a number
 * line, and is left to the author.
 */
function lintRoutes(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  backdrops: ReadonlySet<string>,
  issues: Issue[],
): void {
  const byId = new Map(scene.nodes.map((n) => [n.id, n]));
  const reported = new Set<string>();
  for (const shaft of marks) {
    const node = byId.get(shaft.node);
    if (
      node === undefined ||
      infos.get(shaft.node)?.component !== "Connector" ||
      !shaft.key.endsWith("/shaft") ||
      !shows(shaft)
    ) {
      continue;
    }
    const line = markLines(shaft)[0];
    if (line === undefined || line.length < 4) {
      continue;
    }
    const points: [number, number][] = [];
    for (let i = 0; i + 1 < line.length; i += 2) {
      points.push([line[i]!, line[i + 1]!]);
    }
    const [x0, y0] = points[0]!;
    const [x1, y1] = points.at(-1)!;
    const ends = endsOf(node);
    const long = longRouteIssue(node, points, ends);
    if (long !== undefined) {
      issues.push(long);
    }
    const box = bounds[marks.indexOf(shaft)]!;
    for (const [i, m] of marks.entries()) {
      const key = `${shaft.node}>${m.node}`;
      if (
        m.node === shaft.node ||
        reported.has(key) ||
        ends.includes(m.node) ||
        m.glyph !== undefined ||
        !shows(m) ||
        backdrops.has(m.node) ||
        LINES.has(infos.get(m.node)?.component ?? "") ||
        !intersects(box, bounds[i]!)
      ) {
        continue;
      }
      const piece = asInk(m, bounds[i]!);
      if (
        !isSolid(piece) ||
        (piece.area && (inside(piece, x0, y0) || inside(piece, x1, y1)))
      ) {
        continue;
      }
      let through = false;
      for (let k = 1; k < points.length && !through; k++) {
        through = crossings([piece], points[k - 1]!, points[k]!).length > 0;
      }
      if (!through) {
        continue;
      }
      reported.add(key);
      issues.push({
        severity: "warning",
        node: shaft.node,
        message: `its line runs through "${m.node}", which it does not join; route it around ("route": "above", "below", "left" or "right", with "around": ["${m.node}"]), or move one of them`,
        measure: { subject: `route through ${m.node}`, excess: 1 },
      });
    }
  }
}

/**
 * A warning for a Connector whose route, as drawn, runs much longer
 * than the way between its ends (`longestRoute`): a detour round what
 * lies between them, or round the far side of the picture (#232). None
 * for a connector from a node to itself, which must go out and back.
 */
function longRouteIssue(
  node: SceneNode,
  points: readonly (readonly [number, number])[],
  ends: readonly string[],
): Issue | undefined {
  if (ends.length === 2 && ends[0] === ends[1]) {
    return undefined;
  }
  const from = points[0]!;
  const to = points.at(-1)!;
  const length = routeLength(points);
  const limit = longestRoute(from, to);
  if (length <= limit) {
    return undefined;
  }
  const apart = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const given = node.props?.["route"];
  const side = typeof given === "string" && given !== "auto" ? given : null;
  const runs = `runs ${round(length)} long to join ends ${round(apart)} apart`;
  return {
    severity: "warning",
    node: node.id,
    prop: "route",
    message:
      side === null
        ? `its route ${runs}, a detour round what lies between them; move what is in its way, or give "route" the side to go around ("above", "below", "left" or "right"), the nearer one`
        : `its route "${side}" ${runs}, round the far side of what lies between them; give "route" the nearer side, or move what is in its way`,
    measure: { subject: "long route", excess: length - limit },
  };
}

/** One Callouts label's leader, as drawn. */
interface Leader {
  readonly node: string;
  readonly label: string;
  /**
   * What this leader of the label names, as written: "nucleus.rim".
   * None for a label to a point, which no part owns.
   */
  readonly to?: string;
  readonly points: readonly (readonly [number, number])[];
  readonly width: number;
  /** The label's place in the Callouts' "labels", for a warning on one of its props. */
  readonly index: number;
  /** Every name the label gives, whose nodes it stands off. */
  readonly names: readonly string[];
  /** Whether the label sets where its leader ends, "at". */
  readonly at: boolean;
  /** Whether it is the tick from a numbered label's badge to its part. */
  readonly tick?: true;
}

/**
 * Warns where a Callouts leader misleads: where it crosses another
 * leader, so the eye follows the wrong one to its label; where it runs
 * through another part of the drawing, a filled shape or a heavy
 * stroke, so it reads as pointing there; and where it runs along the
 * edge of a part, so the two read as one line. A leader may cross the
 * shapes that hold its part, as a leader to the nucleus crosses the
 * cell, and hairlines and specks, as figures' leaders cross fibers and
 * dots. Lines through text are the crossings lint's. Callouts place
 * their leaders clear of all this where they can; what is left here is
 * what no side or start point the label may take avoids.
 */
function lintLeaders(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  backdrops: ReadonlySet<string>,
  opaque: Opaque,
  reader: PartReader,
  issues: Issue[],
): void {
  const leaders = leadersOf(scene, marks, infos);
  if (leaders.length === 0) {
    return;
  }
  const name = (l: Leader) =>
    `label "${l.label}"${leaders.some((o) => o.node !== l.node) ? ` of "${l.node}"` : ""}`;
  /** A label's line, as a message names it: its leader, or its badge's tick. */
  const lineOf = (l: Leader) => (l.tick ? "tick of the badge" : "leader");
  // Crossings, each pair once, on the later leader's node.
  for (let i = 0; i < leaders.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = leaders[j]!;
      const b = leaders[i]!;
      // The leaders of one label to several parts meet by design.
      if (
        (a.node === b.node && a.label === b.label) ||
        !polylinesCross(a.points, b.points)
      ) {
        continue;
      }
      const same = a.node === b.node;
      issues.push({
        severity: "warning",
        node: b.node,
        message: same
          ? `the leaders of its labels "${a.label}" and "${b.label}" cross, so the eye can follow either to the wrong label, and no other place either label can take keeps them apart; give the Callouts "numbered": true to badge the parts and list the labels beside the drawing, or give the figure more room around it`
          : `the leader of its label "${b.label}" crosses the leader of ${name(a)}, so the eye can follow either to the wrong label; move one set of labels to another side`,
        measure: {
          subject: `leaders ${a.node}.${a.label} ${b.label}`,
          excess: 1,
        },
      });
    }
  }
  // A leader under another label's badge, which is drawn over it, reads
  // as ending there: each once for each badge.
  for (const node of scene.nodes) {
    if (infos.get(node.id)?.component !== "Callouts") {
      continue;
    }
    for (const b of [
      ...badgesOf(node, marks, bounds),
      ...badgesOf(node, marks, bounds, "entry").map((e) => ({
        ...e,
        entry: true,
      })),
    ]) {
      const under = new Set(
        leaders.flatMap((l) =>
          l.node === node.id &&
          (l.label !== b.label || "entry" in b) &&
          runsUnder(l.points, l.width, b)
            ? [l.label]
            : [],
        ),
      );
      for (const label of under) {
        issues.push({
          severity: "warning",
          node: node.id,
          message: `the leader of its label "${label}" runs under ${"entry" in b ? `the legend's number for "${b.label}"` : `the badge of its label "${b.label}"`}, so it reads as naming that part; give "${label}" "numbered": true as well, or name fewer parts at once`,
          measure: {
            subject: `leader ${label} under ${"entry" in b ? "entry " : ""}${b.label}`,
            excess: 1,
          },
        });
      }
    }
  }
  // Leaders other components draw, a Scale's to a stage too narrow for
  // its name, Notes' to their parts, mislead the same way when a label's
  // leader crosses one: the eye follows either to the wrong text.
  for (const [i, m] of marks.entries()) {
    if (
      !m.key.endsWith("/leader") ||
      !shows(m) ||
      infos.get(m.node)?.component === "Callouts"
    ) {
      continue;
    }
    const line = markLines(m)[0];
    if (line === undefined || line.length < 4) {
      continue;
    }
    const points: [number, number][] = [];
    for (let k = 0; k + 1 < line.length; k += 2) {
      points.push([line[k]!, line[k + 1]!]);
    }
    const whose = m.key.split("/").at(-2) ?? m.node;
    for (const l of leaders) {
      if (
        !intersects(bounds[i]!, pointsBox(l.points)) ||
        !polylinesCross(l.points, points)
      ) {
        continue;
      }
      issues.push({
        severity: "warning",
        node: l.node,
        message: `the leader of its label "${l.label}" crosses the leader of "${whose}" of "${m.node}", so the eye can follow either to the wrong text; give the label another "side", or move "${m.node}" clear of it`,
        measure: {
          subject: `leaders ${m.node}.${whose} ${l.label}`,
          excess: 1,
        },
      });
    }
  }
  // Parts a leader runs through or along: the marks that read as parts,
  // of nodes that are not Callouts or backdrops.
  const ink = new Map<number, InkMark>();
  const inkAt = (i: number): InkMark => {
    let m = ink.get(i);
    if (m === undefined) {
      m = asInk(marks[i]!, bounds[i]!);
      ink.set(i, m);
    }
    return m;
  };
  // A cutaway is a window onto its parts, so they are named by their
  // own keys rather than all as the cutaway (`pieceName`).
  const cutaways = new Set(
    marks
      .filter((m) => m.opening !== undefined)
      .map((m) => `${m.node}/${elementKeys(m)[0] ?? ""}`),
  );
  let index: Map<Mark, number> | undefined;
  const indexOf = (): ReadonlyMap<Mark, number> =>
    (index ??= new Map(marks.map((m, i) => [m, i])));
  const numbered = new Map(scene.nodes.map((n) => [n.id, n.props?.numbered]));
  // The figure each leader's label stands off: what "around" names, or
  // else the nodes the label does.
  const boxes = new Map<string, Box>();
  const boxOf = (id: string): Box => {
    let b = boxes.get(id);
    if (b === undefined) {
      b = marks.reduce<Box>(
        (u, m) =>
          m.node === id && shows(m) && m.halo !== true && m.spill !== true
            ? union(u, exactMarkBox(m))
            : u,
        EMPTY_BOX,
      );
      boxes.set(id, b);
    }
    return b;
  };
  const figureOf = (l: Leader): Box => {
    const around = scene.nodes.find((n) => n.id === l.node)?.props?.around;
    const ids =
      typeof around === "string"
        ? [around]
        : Array.isArray(around)
          ? around.filter((a): a is string => typeof a === "string")
          : l.names.map((name) => splitPart(name).node);
    return ids.map(boxOf).reduce(union, EMPTY_BOX);
  };
  for (const l of leaders) {
    const open = openOf(scene, l.node);
    // A leader to a point ends on no part: none of the drawing is its own.
    const { node: target, part } =
      l.to === undefined
        ? { node: undefined, part: undefined }
        : splitPart(l.to);
    const info = target === undefined ? undefined : infos.get(target);
    const anchor =
      info !== undefined &&
      info.parts[part!] === undefined &&
      info.anchors[part!] !== undefined;
    // A keyed element is its own part, and so is the element drawn at an
    // anchor that keys none, as Callouts read it (callouts.ts,
    // `End.under`); a leader to a whole node or a declared part, such as
    // a TeX term, owns the node.
    const element =
      part === undefined
        ? undefined
        : marks.some((m) => m.node === target && inElement(m, part))
          ? part
          : anchor
            ? anchorPart(
                marks.flatMap((m, i) =>
                  m.node === target &&
                  shows(m) &&
                  m.halo !== true &&
                  m.spill !== true
                    ? [inkAt(i)]
                    : [],
                ),
                info.anchors[part]!,
              )
            : undefined;
    const own =
      element === undefined
        ? undefined
        : marks.find((m) => m.node === target && inElement(m, element));
    const keyed = own !== undefined;
    // The keys above the labeled part: a part beside it in the same
    // group, the intestine beside the gizzard, is named by its path to
    // its own key rather than by the group they share.
    const chain = own === undefined ? [] : chainTo(elementKeys(own), element!);
    const nameOf = (m: Mark): string =>
      pieceName(
        m.node,
        elementKeys(m),
        m.node === target ? chain : [],
        cutaways,
      );
    const box = l.points.reduce<Box>(
      (b, [x, y]) => union(b, { x0: x, y0: y, x1: x, y1: y }),
      EMPTY_BOX,
    );
    const start = l.points[0]!;
    // A leader that leaves its part where another part of its node is
    // drawn over it ends on that part, and names it, as Callouts read it
    // (callouts.ts, `Drawing.over`): that part is no ground the leader
    // is drawn on, but what it points at. A part nothing of which shows
    // is warned of as unseen instead. An anchor is the point its node
    // names for itself, the middle of an eye, which Callouts keep.
    const on =
      keyed && !anchor
        ? endsOn(marks, inkAt, target!, part!, start, l.width)
        : undefined;
    const onName =
      on === undefined ||
      unseen(target!, part, marks, bounds, infos, indexOf(), opaque) !==
        undefined
        ? undefined
        : nameOf(marks[on]!);
    const lies = (m: Mark): boolean =>
      onName !== undefined && m.node === target && nameOf(m) === onName;
    // A leader from inside a cutaway leaves through the drawing the
    // window is cut into, by design: what its node draws beneath the
    // window is hidden there, so it is measured only against the
    // stretches of the leader outside the window.
    const cutInto = new Map<string, number>();
    for (const [i, m] of marks.entries()) {
      if (
        m.opening === "window" &&
        !cutInto.has(m.node) &&
        bounds[i]!.x0 <= start[0] &&
        start[0] <= bounds[i]!.x1 &&
        bounds[i]!.y0 <= start[1] &&
        start[1] <= bounds[i]!.y1 &&
        inside(inkAt(i), start[0], start[1])
      ) {
        cutInto.set(m.node, i);
      }
    }
    const outside = new Map<string, Vec[][]>();
    for (const [node, w] of cutInto) {
      outside.set(node, runsOutside(l.points, inkAt(w)));
    }
    // A leader may cross the outline of a shape that holds its part, as
    // one to the nucleus crosses the cell; and so a line that lines
    // that outline, a membrane drawn just inside a shell or a crack
    // along it, which a leader from inside crosses as it must.
    let holders: InkMark[] | undefined;
    const lines = (piece: InkMark): boolean => {
      if (piece.area) {
        return false;
      }
      holders ??= marks.flatMap((x, j) => {
        const b = bounds[j]!;
        if (
          x.glyph !== undefined ||
          start[0] < b.x0 ||
          start[0] > b.x1 ||
          start[1] < b.y0 ||
          start[1] > b.y1
        ) {
          return [];
        }
        const ink = inkAt(j);
        return holdsStart(ink, start) ? [ink] : [];
      });
      return holders.some((h) => liningOf(piece, h));
    };
    // Where the leader leaves a shape that holds its part, the body the
    // part is drawn on, it crosses the rest of that body's own part too,
    // its tones and markings, but must leave by the short way
    // (longWayOut), as Callouts lays it out.
    const last = l.points.at(-1)!;
    const leaves = (piece: InkMark): boolean =>
      holdsStart(piece, start) && !encloses(piece, last[0], last[1]);
    const skipped = (m: Mark): boolean =>
      m.glyph !== undefined ||
      lies(m) ||
      !shows(m) ||
      m.opening !== undefined ||
      backdrops.has(m.node) ||
      infos.get(m.node)?.component === "Callouts" ||
      isOpen(open, m.node, m.key.slice(m.node.length + 1)) ||
      (m.node === target && (!keyed || inElement(m, element!))) ||
      // What a lens shows around the part labeled in it is the lens's
      // background, which the leader must cross to get out.
      (m.node === target && m.enlarged === true);
    const bodies = new Set<string>();
    for (const [i, m] of marks.entries()) {
      const b = bounds[i]!;
      if (
        start[0] < b.x0 ||
        start[0] > b.x1 ||
        start[1] < b.y0 ||
        start[1] > b.y1 ||
        skipped(m) ||
        !leaves(inkAt(i))
      ) {
        continue;
      }
      const named = nameOf(m);
      // An unkeyed node's marks share its name, and are no one body.
      if (named !== m.node) {
        bodies.add(named);
      }
    }
    const through = new Set<string>();
    const along = new Map<string, number>();
    for (const [i, m] of marks.entries()) {
      if (skipped(m) || !intersects(grown(box, SKIM + m.width), bounds[i]!)) {
        continue;
      }
      const piece = inkAt(i);
      const named = nameOf(m);
      if (isSpeck(piece) || lines(piece)) {
        continue;
      }
      const holds = holdsStart(piece, start);
      const beneath = i < (cutInto.get(m.node) ?? -1);
      const runs = beneath ? outside.get(m.node)! : [l.points];
      if (
        holds &&
        isSolid(piece) &&
        leaves(piece) &&
        longWayOut(piece, l.points, runs)
      ) {
        through.add(named);
      }
      if (
        isSolid(piece) &&
        !holds &&
        !bodies.has(named) &&
        !through.has(named)
      ) {
        for (const pts of runs) {
          for (let k = 1; k < pts.length; k++) {
            if (crossings([piece], pts[k - 1]!, pts[k]!).length > 0) {
              through.add(named);
              break;
            }
          }
        }
      }
      if (!through.has(named)) {
        const run = Math.max(
          0,
          ...runs.map((pts) =>
            pts.length < 2 ? 0 : runAlong(pts, l.width, piece),
          ),
        );
        if (run >= SKIM_RUN) {
          along.set(named, Math.max(along.get(named) ?? 0, run));
        }
      }
    }
    // Callouts try every place a label may take, so what is left here
    // is what none of them clears.
    const elsewhere =
      target === undefined
        ? "move its point to where a leader runs clear"
        : `point the label at a part of "${target}" that lies in the open`;
    const fix = l.tick
      ? `give the label "numbered": false to name it with a leader, or ${elsewhere}`
      : numbered.get(l.node) === "auto"
        ? `no side of the figure, no place inside it beside its part and no spot near its part runs clear among the other labels, so name fewer parts at once, give the label "numbered": true to badge its part all the same, or ${elsewhere}`
        : `no side of the figure, no place inside it beside its part and no spot near its part runs clear, so give the Callouts "numbered": "auto" to badge the parts no leader suits, where there are several, the label "numbered": true to badge its part alone, or the Callouts "numbered": true to badge every part, each listed beside the drawing, or ${elsewhere}`;
    if (through.size > 0) {
      // Crossing parts of the figure the label is on, its whole node
      // may be opened at once.
      const whole =
        target !== undefined &&
        [...through].every((t) => splitPart(t).node === target)
          ? `, or "${target}" to let its leaders cross any part of it`
          : "";
      issues.push({
        severity: "warning",
        node: l.node,
        message: `the ${lineOf(l)} of its label "${l.label}" runs through ${quoteAll([...through])}, ${through.size === 1 ? "another part" : "other parts"} of the drawing, so it reads as pointing there too; ${fix}; or, where crossing ${through.size === 1 ? "it" : "them"} is meant, as a leader crosses a thin arc or a rim to reach what lies within, add ${[...through].map((t) => JSON.stringify(t)).join(", ")} to the Callouts' "open"${whole}`,
        measure: { subject: `leader ${l.label} through`, excess: through.size },
      });
    }
    let others: InkMark[] | undefined;
    const long = l.tick
      ? undefined
      : longRun(
          l.points,
          figureOf(l),
          (x, y) => {
            others ??= marks.flatMap((m, i) =>
              skipped(m) || m.halo === true || m.spill === true
                ? []
                : [inkAt(i)].filter(
                    (ink) => isGround(ink) && !holdsStart(ink, start),
                  ),
            );
            return others.some((ink) => inked(ink, x, y));
          },
          () => {
            const shown = l.to === undefined ? undefined : reader.shownOf(l.to);
            return shown !== undefined
              ? shown.points
              : [anchor ? info.anchors[part!]! : start];
          },
        );
    if (long !== undefined) {
      issues.push({
        severity: "warning",
        node: l.node,
        message: `the leader of its label "${l.label}" runs over ${round(long.run)} of other parts of the drawing to a part that comes within ${round(long.best)} of its edge, so it reads as pointing along all it crosses; give the label a "side" nearer its part, or give the figure more room there`,
        measure: { subject: `leader ${l.label} long`, excess: long.run },
      });
    }
    if (onName !== undefined) {
      issues.push({
        severity: "warning",
        node: l.node,
        prop: `labels[${l.index}].${l.at ? "at" : "to"}`,
        message: `the ${lineOf(l)} of its label "${l.label}" ends on "${onName}", which is drawn over "${l.to}" there, so it names that part instead; ${l.at ? `set its "at" to a point of "${l.to}" that shows, or leave "at" out to let the leader end where the part shows` : `point the label at a part of "${target}" that shows`}`,
        measure: { subject: `leader ${l.label} on`, excess: 1 },
      });
    }
    const skimmed = [...along].filter(([p]) => !through.has(p));
    if (skimmed.length > 0) {
      const run = Math.max(...skimmed.map(([, r]) => r));
      issues.push({
        severity: "warning",
        node: l.node,
        message: `the ${lineOf(l)} of its label "${l.label}" runs along the edge of ${quoteAll(skimmed.map(([p]) => p))} for up to ${round(run)}, so they read as one line; ${fix}`,
        measure: { subject: `leader ${l.label} along`, excess: run },
      });
    }
  }
}

/**
 * The mark of another part of a node drawn over one of its parts where a
 * leader ends, the topmost there, where that part is drawn beneath it: a
 * claw's arm over a crab's first leg. Over means a fill that hides what
 * lies beneath it (COVER_ALPHA), or a stroke as wide as a leader's dot
 * that does, not a cutaway's window. Undefined where the part shows at
 * the point, or beside it, as on its edge, or is not drawn there.
 */
function endsOn(
  marks: readonly Mark[],
  inkAt: (i: number) => InkMark,
  node: string,
  part: string,
  [x, y]: readonly [number, number],
  width: number,
): number | undefined {
  const drawn = marks.flatMap((m, i) =>
    m.node === node && m.glyph === undefined && shows(m) ? [i] : [],
  );
  /** The mark over the part at a point, "shows", or "off" it. */
  const at = (px: number, py: number): number | "shows" | "off" => {
    const top = drawn.findLast(
      (i) => inElement(marks[i]!, part) && inked(inkAt(i), px, py),
    );
    if (top === undefined) {
      return "off";
    }
    return (
      drawn.findLast(
        (i) =>
          i > top &&
          marks[i]!.opening === undefined &&
          !inElement(marks[i]!, part) &&
          coversLeader(inkAt(i), px, py, width),
      ) ?? "shows"
    );
  };
  const on = at(x, y);
  const e = width * ON_EDGE;
  return typeof on === "string" ||
    ROUND.some(([dx, dy]) => at(x + e * dx, y + e * dy) === "shows")
    ? undefined
    : on;
}

/**
 * Whether a mark is in what the leaders may cross: a node named whole,
 * or a part of one, "owl.inside", whose keyed element it is drawn under,
 * or one named by its path through nested groups, "truss.webs.d9".
 */
export function isOpen(
  open: readonly string[],
  node: string,
  key: string,
): boolean {
  return open.some((name) => {
    const named = splitPart(name);
    if (named.node !== node) {
      return false;
    }
    if (named.part === undefined) {
      return true;
    }
    // Each key of the path inside the one before, as a part's path
    // names it (parts.ts, elementEnd).
    const keys = key.split("/");
    let at = -1;
    for (const k of named.part.split(".")) {
      at = keys.indexOf(k, at + 1);
      if (at < 0) {
        return false;
      }
    }
    return true;
  });
}

/**
 * How near a line must keep to a shape's outline to line it: a wall's
 * own lining, or a crack running along a shell.
 */
const LINING = 0.15;

/**
 * The widest line that lines an outline: a membrane or a crack is thin,
 * where a gut or a vein drawn as a heavy stroke is a part of its own,
 * even curled along the edge of what holds it.
 */
const LINING_WIDTH = 0.12;

/**
 * Whether an open line runs along a shape's outline for nearly all its
 * length, as a membrane lining a shell does: a thin line within
 * LINING, and its own width, of the outline at four in five of its
 * points.
 */
export function liningOf(line: InkMark, shape: InkMark): boolean {
  if (line.width > LINING_WIDTH) {
    return false;
  }
  let known = linings.get(line);
  if (known === undefined) {
    known = new WeakMap();
    linings.set(line, known);
  }
  let out = known.get(shape);
  if (out === undefined) {
    out = runsNear(line, shape);
    known.set(shape, out);
  }
  return out;
}

/**
 * What `liningOf` found for each line and shape: a Callouts layout asks
 * it of the same two for every route it tries, and measuring each point
 * of a frill against each edge of a bell took nearly all its time.
 */
const linings = new WeakMap<InkMark, WeakMap<InkMark, boolean>>();

function runsNear(line: InkMark, shape: InkMark): boolean {
  let near = 0;
  let total = 0;
  for (const run of line.lines) {
    for (let i = 0; i < run.length; i += 2) {
      total++;
      if (edgeGap(shape, run[i]!, run[i + 1]!) <= LINING + line.width / 2) {
        near++;
      }
    }
  }
  return total > 0 && near >= 0.8 * total;
}

/** How far a point lies from a shape's outline. */
function edgeGap(shape: InkMark, x: number, y: number): number {
  let best = Infinity;
  for (const ring of shape.lines) {
    for (let i = 2; i < ring.length; i += 2) {
      const ax = ring[i - 2]!;
      const ay = ring[i - 1]!;
      const dx = ring[i]! - ax;
      const dy = ring[i + 1]! - ay;
      const len = dx * dx + dy * dy;
      const t =
        len === 0
          ? 0
          : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len));
      best = Math.min(best, Math.hypot(x - ax - t * dx, y - ay - t * dy));
    }
  }
  return best;
}

/**
 * The stretches of a polyline that lie outside a closed shape, as
 * polylines of their own, sampled finely enough that a stretch ends
 * within a hair of where the line crosses the outline.
 */
function runsOutside(points: readonly Vec[], shape: InkMark): Vec[][] {
  const runs: Vec[][] = [];
  let run: Vec[] = [];
  const end = () => {
    if (run.length > 1) {
      runs.push(run);
    }
    run = [];
  };
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1]!;
    const b = points[k]!;
    const n = Math.max(
      1,
      Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.02),
    );
    for (let j = k === 1 ? 0 : 1; j <= n; j++) {
      const p: Vec = [
        a[0] + ((b[0] - a[0]) * j) / n,
        a[1] + ((b[1] - a[1]) * j) / n,
      ];
      if (inside(shape, p[0], p[1])) {
        end();
      } else {
        run.push(p);
      }
    }
  }
  end();
  return runs;
}

/** What a Callouts node's leaders may cross: its "open" prop, as given. */
function openOf(scene: Scene, id: string): string[] {
  const open = scene.nodes.find((n) => n.id === id)?.props?.open;
  return typeof open === "string"
    ? [open]
    : Array.isArray(open)
      ? open.filter((o): o is string => typeof o === "string")
      : [];
}

/** Names for a message: "a", "a" and "b", or "a", "b" and "c". */
function quoteAll(names: readonly string[]): string {
  const q = names.map((n) => `"${n}"`);
  return q.length <= 1
    ? (q[0] ?? "")
    : `${q.slice(0, -1).join(", ")} and ${q.at(-1)!}`;
}

/**
 * The leaders of every Callouts node, with the label each belongs to,
 * read from its drawn marks and the labels its props give: a leader is
 * the mark keyed "<label>/leader" under the node.
 */
function leadersOf(
  scene: Scene,
  marks: readonly Mark[],
  infos: ReadonlyMap<string, NodeInfo>,
): Leader[] {
  const out: Leader[] = [];
  for (const node of scene.nodes) {
    if (infos.get(node.id)?.component !== "Callouts") {
      continue;
    }
    const labels = node.props?.labels;
    for (const [index, label] of (Array.isArray(labels)
      ? (labels as unknown[])
      : []
    ).entries()) {
      if (typeof label !== "object" || label === null) {
        continue;
      }
      const { to, key, at } = label as {
        to?: unknown;
        key?: unknown;
        at?: unknown;
      };
      const named = calloutNames(to);
      const name = typeof key === "string" ? key : labelName(named);
      if (name === undefined) {
        continue;
      }
      // A numbered label's badge beside its part has a tick to it, a
      // leader cut short, one for each part it stands beside.
      named.forEach((to, k) => {
        const tick = marks.find(
          (m) => m.key === `${node.id}/${name}/tick${k === 0 ? "" : k}`,
        );
        const line =
          tick === undefined || !shows(tick) ? undefined : markLines(tick)[0];
        if (tick === undefined || line === undefined) {
          return;
        }
        const points: [number, number][] = [];
        for (let i = 0; i + 1 < line.length; i += 2) {
          points.push([line[i]!, line[i + 1]!]);
        }
        out.push({
          node: node.id,
          label: name,
          names: named,
          to,
          points,
          width: tick.width,
          index,
          at: false,
          tick: true,
        });
      });
      const mark = marks.find((m) => m.key === `${node.id}/${name}/leader`);
      if (mark === undefined || !shows(mark)) {
        continue;
      }
      // A label to several parts draws one leader to each, in order,
      // and drawn as a comb, then its spine and tail, which end on no
      // part; a label to a point draws one to a point of no node.
      const lines = markLines(mark);
      lines.forEach((line, k) => {
        const points: [number, number][] = [];
        for (let i = 0; i + 1 < line.length; i += 2) {
          points.push([line[i]!, line[i + 1]!]);
        }
        const target = named[k];
        out.push({
          node: node.id,
          label: name,
          names: named,
          ...(target === undefined ? {} : { to: target }),
          points,
          width: mark.width,
          index,
          at: at !== undefined,
        });
      });
    }
  }
  return out;
}

/**
 * The names a Callouts label's "to" gives, as written: one, several,
 * or none for a point.
 */
export function calloutNames(to: unknown): string[] {
  return typeof to === "string"
    ? [to]
    : Array.isArray(to)
      ? to.filter((t): t is string => typeof t === "string")
      : [];
}

/** A label's key from the one name it gives, if it gives one: its part's, or its node's. */
function labelName(named: readonly string[]): string | undefined {
  if (named.length !== 1) {
    return undefined;
  }
  const { node, part } = splitPart(named[0]!);
  return part ?? node;
}

/** A mark as `outline.ts` measures one, flattened when first asked. */
export function asInk(m: Mark, box: Box): InkMark {
  const filled = m.fill !== null && m.fill[3] > 0;
  let lines: readonly Float64Array[] | undefined;
  return {
    key: m.key.slice(m.node.length + 1),
    box,
    get lines() {
      lines ??= markLines(m);
      return lines;
    },
    ...(m.clip === undefined
      ? {}
      : {
          get clip() {
            return clipLinesOf(m)!;
          },
        }),
    area: filled || m.path.some((sub) => sub.closed),
    filled,
    width: m.stroke !== null && m.stroke[3] > 0 ? m.width : 0,
    text: m.glyph !== undefined,
    ...(m.opening === undefined ? {} : { opening: true }),
    ...(m.glyph === undefined &&
    m.fill !== null &&
    m.fill[3] * m.opacity >= COVER_ALPHA
      ? { cover: true }
      : {}),
    ...(strokeCovers(m) ? { strokeCover: true } : {}),
  };
}

/** Whether a mark's stroke hides what lies beneath it, as a fill at COVER_ALPHA does. */
export function strokeCovers(m: Mark): boolean {
  return (
    m.glyph === undefined &&
    m.stroke !== null &&
    m.width > 0 &&
    m.stroke[3] * m.opacity >= COVER_ALPHA
  );
}

/** The box around a run of points. */
function pointsBox(points: readonly (readonly [number, number])[]): Box {
  return points.reduce<Box>(
    (b, [x, y]) => union(b, { x0: x, y0: y, x1: x, y1: y }),
    EMPTY_BOX,
  );
}

/** Whether two polylines cross at a point inside a segment of each. */
function polylinesCross(
  a: readonly (readonly [number, number])[],
  b: readonly (readonly [number, number])[],
): boolean {
  const turn = (
    p: readonly [number, number],
    q: readonly [number, number],
    r: readonly [number, number],
  ) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  for (let i = 1; i < a.length; i++) {
    for (let j = 1; j < b.length; j++) {
      const [p, q, r, s] = [a[i - 1]!, a[i]!, b[j - 1]!, b[j]!];
      if (
        turn(r, s, p) * turn(r, s, q) < 0 &&
        turn(p, q, r) * turn(p, q, s) < 0
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Why a node, or a part of one, cannot be seen, or undefined when some
 * of it shows. An anchor is a point with no drawing of its own, so it is
 * seen when its node is.
 */
function unseen(
  node: string,
  part: string | undefined,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  index: ReadonlyMap<Mark, number>,
  opaque: Opaque,
): string | undefined {
  const info = infos.get(node);
  if (info === undefined) {
    return undefined;
  }
  const own = marks.filter((m) => m.node === node);
  let drawn = own;
  if (part !== undefined && info.anchors[part] === undefined) {
    drawn = elementMarks(marks, node, part);
    const box = info.parts[part];
    if (drawn.length === 0 && box !== undefined) {
      drawn = marksWithin(marks, node, box);
    }
  }
  if (drawn.length === 0) {
    return "nothing is drawn there";
  }
  const painted = drawn.filter(shows);
  if (painted.length === 0) {
    return "it is drawn transparent at this moment";
  }
  const sized = painted.filter((m) => {
    const b = bounds[index.get(m)!]!;
    return boxWidth(b) > 1e-3 || boxHeight(b) > 1e-3;
  });
  if (sized.length === 0) {
    return "it is drawn at no size at this moment";
  }
  let cover: string | undefined;
  for (const m of sized) {
    const i = index.get(m)!;
    const points =
      m.glyph === undefined
        ? outlinePoints(m, SAMPLES)
        : glyphSamples(bounds[i]!);
    if (points.length === 0) {
      return undefined;
    }
    for (const [x, y] of points) {
      const over = opaque.over(i, x, y);
      if (over === undefined) {
        return undefined;
      }
      cover ??= marks[over]!.node;
    }
  }
  return `it is hidden under "${cover}", which is drawn after it`;
}

/**
 * The letters of the texts hidden whole under opaque fills of their own
 * node drawn after them, every letter at every sample point
 * (glyphSamples): a component's own layering, a panel slid over a label
 * until it is revealed. Another node's fill over words is the covering
 * check's to warn of, since no node is meant to hide another's words;
 * a node hiding its own has drawn them away. A text only partly hidden
 * is seen, and its own fill over it is the fill check's (lintOwnFills).
 */
function ownHidden(
  marks: readonly Mark[],
  bounds: readonly Box[],
  opaque: Opaque,
): Set<number> {
  const fills = new Map<string, number[]>();
  for (const j of opaque.indices) {
    const node = marks[j]!.node;
    const list = fills.get(node);
    if (list === undefined) {
      fills.set(node, [j]);
    } else {
      list.push(j);
    }
  }
  const out = new Set<number>();
  if (fills.size === 0) {
    return out;
  }
  // Each text's letters, by element, and those of them still seen.
  const seen = new Set<string>();
  const element = (m: Mark) => m.key.slice(0, m.key.lastIndexOf("/"));
  marks.forEach((m, i) => {
    if (m.glyph === undefined) {
      return;
    }
    const own = fills.get(m.node);
    if (own === undefined || own.at(-1)! < i) {
      seen.add(element(m));
      return;
    }
    const later = own.filter(
      (j) =>
        j > i &&
        intersects(bounds[j]!, bounds[i]!) &&
        opaque.regions.of(j) !== null,
    );
    if (
      later.length > 0 &&
      glyphSamples(bounds[i]!).every(([x, y]) =>
        opaque.regions.cover(later, x, y),
      )
    ) {
      out.add(i);
    } else {
      seen.add(element(m));
    }
  });
  for (const i of out) {
    if (seen.has(element(marks[i]!))) {
      out.delete(i);
    }
  }
  return out;
}

/**
 * The glyphs of one text element, in draw order: a label, a line of
 * code, a TeX term. Lines are told apart in the element's own
 * coordinates, where they stack along y whatever the text's rotation.
 */
interface TextRun {
  /** The element's key: the glyphs' keys less their last part. */
  readonly key: string;
  readonly node: string;
  /** What it reads, for messages: its glyphs, spaced where words part. */
  readonly text: string;
  readonly box: Box;
  /** The box of each line it wraps to, in scene space. */
  readonly rows: readonly Box[];
  /**
   * How tall its tallest line's letters stand, in scene units, measured
   * along the text's own up: a turned line's box in scene space is as
   * tall as the line is long.
   */
  readonly line: number;
  /** Indices of its glyph marks. */
  readonly glyphs: readonly number[];
  /** Its text's size in scene units: an em, as the letters are drawn. */
  readonly size: number;
  /** How wide its halo's stroke is; 0 for text with none. */
  readonly halo: number;
}

function textRuns(
  marks: readonly Mark[],
  bounds: readonly Box[],
  halos: ReadonlyMap<string, number>,
  hidden: ReadonlySet<number> = new Set(),
): TextRun[] {
  const byKey = new Map<string, number[]>();
  marks.forEach((m, i) => {
    if (m.glyph === undefined || m.opacity <= 0.05 || hidden.has(i)) {
      return;
    }
    const key = m.key.slice(0, m.key.lastIndexOf("/"));
    const list = byKey.get(key);
    if (list === undefined) {
      byKey.set(key, [i]);
    } else {
      list.push(i);
    }
  });
  const runs: TextRun[] = [];
  for (const [key, glyphs] of byKey) {
    const rows: Box[] = [];
    let text = "";
    let row = EMPTY_BOX;
    let local = EMPTY_BOX;
    let box = EMPTY_BOX;
    let size = 0;
    let line = 0;
    let scale = 1;
    let slot: readonly [number, number] | undefined;
    let cell: readonly [number, number] | undefined;
    for (const i of glyphs) {
      const m = marks[i]!;
      const own = pathBounds(m.path);
      const mid = (own.y0 + own.y1) / 2;
      // A letter of text knows its line (its slot), so a mark drawn
      // apart from its letter, above it or below, stays on its line.
      const moved =
        m.slot !== undefined && slot !== undefined
          ? m.slot[0] !== slot[0]
          : mid < local.y0 || mid > local.y1;
      slot = m.slot;
      // Glyph outlines are in the element's units, where an em is the
      // text's size before the matrix scales it.
      scale = Math.sqrt(
        Math.abs(m.matrix[0] * m.matrix[3] - m.matrix[1] * m.matrix[2]),
      );
      const em = (m.textSize ?? 0) / (scale || 1);
      if (isEmpty(local)) {
        local = own;
      } else if (moved) {
        rows.push(row);
        line = Math.max(line, boxHeight(local) * scale);
        row = EMPTY_BOX;
        local = own;
        text += " ";
      } else {
        // Letters of one word advance edge to edge, and a space leaves
        // a gap between them: after it, or, in a line read right to
        // left, before it. A monospaced letter's ink is narrow in its
        // cell, so ink alone reads "lib ra ry"; where letters carry no
        // advance (TeX), Inter's space, a quarter of an em, stands well
        // over the ink of two letters in one word apart.
        const apart =
          m.cell !== undefined && cell !== undefined
            ? Math.max(m.cell[0] - cell[1], cell[0] - m.cell[1]) > 0.1 * em
            : own.x0 - local.x1 > 0.18 * em || local.x0 - own.x1 > 0.18 * em;
        if (apart) {
          text += " ";
        }
        local = union(local, own);
      }
      cell = m.cell;
      text += m.glyph;
      size = Math.max(size, m.textSize ?? boxHeight(bounds[i]!));
      row = union(row, bounds[i]!);
      box = union(box, bounds[i]!);
    }
    rows.push(row);
    line = Math.max(line, boxHeight(local) * scale);
    runs.push({
      key,
      node: marks[glyphs[0]!]!.node,
      text,
      box,
      rows,
      line,
      glyphs,
      size,
      halo: halos.get(key) ?? 0,
    });
  }
  return runs;
}

/**
 * Each text a frame's marks draw, by the key its glyphs share: what it
 * says, as the lint quotes it, and its box.
 */
export function textsOf(
  marks: readonly Mark[],
): { key: string; node: string; text: string; box: Box }[] {
  return textRuns(marks, marks.map(markBox), new Map()).map((run) => ({
    key: run.key,
    node: run.node,
    text: quote(run),
    box: run.box,
  }));
}

/** A run's text, cut short for a message. */
function quote(run: TextRun): string {
  return run.text.length > 40 ? `${run.text.slice(0, 39)}…` : run.text;
}

/** How far inside each edge of an area a box lies; negative past it. */
function gapsTo(box: Box, area: Box): [string, number][] {
  return [
    ["left", box.x0 - area.x0],
    ["right", area.x1 - box.x1],
    ["bottom", box.y0 - area.y0],
    ["top", area.y1 - box.y1],
  ];
}

/**
 * Warns where a node is drawn off camera, against an edge, or under the
 * captions. It measures the node's visible marks, not its layout box: a
 * component's bounds() is a fixed box for layout, and what it draws may
 * reach past it, as a 3D drawing does when it turns.
 *
 * A camera that shows less than the whole frame, zoomed in or moved
 * over, frames part of the scene, and a close-up crops what lies around
 * its subject on purpose. So under such a camera a node it does not
 * focus on that runs past an edge, or lies wholly outside, is named in
 * one line rather than warned of, unless the crop cuts through its
 * words. What the shot holds whole, and the nodes and parts the camera
 * focuses on, are held to the edges as ever.
 */
function lintFraming(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  visible: Box,
  runs: readonly TextRun[],
  arranged: ReadonlyMap<string, readonly string[]>,
  backdrops: ReadonlySet<string>,
  issues: Issue[],
): void {
  // A backdrop is meant to run off the edges; only its words must stay
  // in view.
  const drawn = inkBoxes(
    marks,
    (m) => !backdrops.has(m.node) || m.glyph !== undefined,
    bounds,
  );
  const framing =
    visible.x0 > FRAME.x0 + 1e-6 ||
    visible.x1 < FRAME.x1 - 1e-6 ||
    visible.y0 > FRAME.y0 + 1e-6 ||
    visible.y1 < FRAME.y1 - 1e-6;
  const focus = scene.camera.focus;
  const named = focus === undefined ? [] : [focus].flat();
  // The nodes the camera looks at whole, with what the layouts among
  // them hold, and the parts it looks at.
  const subjects = new Set<string>();
  const look = (id: string): void => {
    subjects.add(id);
    (arranged.get(id) ?? []).forEach(look);
  };
  named.filter((name) => !name.includes(".")).forEach(look);
  if (framing) {
    lintFocusParts(
      named.filter((name) => name.includes(".")),
      marks,
      infos,
      visible,
      issues,
    );
  }
  const unseen: string[] = [];
  const cropped: string[] = [];
  // A layout too large for the frame is one warning, on the layout,
  // with its fix, not one on each of its items past an edge.
  const oversized = framing
    ? new Set<string>()
    : lintLayoutSize(scene, infos, visible, arranged, issues);
  for (const node of scene.nodes) {
    const info = infos.get(node.id);
    const box = drawn.get(node.id);
    if (
      info === undefined ||
      box === undefined ||
      isEmpty(box) ||
      oversized.has(node.id)
    ) {
      continue;
    }
    const area = info.fixed ? FRAME : visible;
    const gaps = gapsTo(box, area);
    const crossing = gaps.some(([, gap]) => gap < -1e-6);
    if (framing && !info.fixed && !subjects.has(node.id) && crossing) {
      if (!intersects(box, area)) {
        unseen.push(node.id);
        continue;
      }
      // Cropping a shape shows less of it; cropping a word garbles it.
      const cut = runs.find(
        (run) =>
          run.node === node.id &&
          intersects(run.box, area) &&
          gapsTo(run.box, area).some(([, gap]) => gap < -TOUCH),
      );
      if (cut === undefined) {
        cropped.push(node.id);
        continue;
      }
      const [edge, gap] = gapsTo(cut.box, area).reduce((a, b) =>
        b[1] < a[1] ? b : a,
      );
      issues.push({
        severity: "warning",
        node: node.id,
        message: `its text "${quote(cut)}" is cut ${round(-gap)} by the ${edge} edge of the camera's view; move it into the shot or out of it, or frame the shot wider`,
        measure: { subject: `frame ${edge}`, excess: -gap },
      });
      continue;
    }
    // Captions cover the bottom of the screen: as much of the scene as
    // CAPTION_ROOM of the full frame, whatever the zoom. The margins at
    // the other edges are the screen's too, as a framing camera and
    // Callouts leave them.
    const onScreen = (area.y1 - area.y0) / FRAME_HEIGHT;
    const captions = CAPTION_ROOM * onScreen;
    const margin = EDGE_ROOM * onScreen;
    // How far the node must move in to clear an edge: one scale for
    // crowding an edge and crossing it, so the worse of two frames wins.
    const room = (side: string) => (side === "bottom" ? captions : margin);
    const warn = (side: string, excess: number, message: string) => {
      issues.push({
        severity: "warning",
        node: node.id,
        message,
        measure: { subject: `frame ${side}`, excess },
      });
    };
    const subject = framing && subjects.has(node.id);
    const fix = subject
      ? `the camera focuses on it, so give the camera more "pad" or less "zoom"`
      : "move it in or make it smaller";
    if (!intersects(box, area)) {
      warn(
        "outside",
        Infinity,
        `is entirely outside the camera's view${subject ? `; ${fix}` : ""}`,
      );
      continue;
    }
    // Each edge on its own: a node in a corner, past the bottom and the
    // right, must move both ways, and naming only the worse of the two
    // sends the author back for the other a check later.
    for (const [edge, gap] of gaps) {
      if (gap < -1e-6) {
        // Words cut by the edge are named, since a sliver past it reads
        // as nothing until it is a number's lower half. And past the
        // bottom, the captions want their room as well, so the distance
        // to move is said whole rather than only to the edge.
        const cut = runs.find(
          (run) =>
            run.node === node.id &&
            gapsTo(run.box, area).some(([e, g]) => e === edge && g < -TOUCH),
        );
        const cuts =
          cut === undefined ? "" : `, cutting its text "${quote(cut)}"`;
        const whole =
          edge === "bottom" && !subject
            ? `move it up at least ${round(room(edge) - gap)}, above the captions, or make it smaller`
            : fix;
        warn(
          edge,
          room(edge) - gap,
          `extends ${round(-gap)} past the ${edge} edge of the camera's view${cuts}; ${whole}`,
        );
      } else if (edge === "bottom" && gap < captions) {
        warn(
          "bottom",
          captions - gap,
          `sits ${round(gap)} from the bottom of the view, where the captions cover it; leave at least ${round(captions)}`,
        );
      } else if (gap < margin) {
        warn(
          edge,
          margin - gap,
          `sits ${round(gap)} from the ${edge} edge of the view; leave at least ${round(margin)}`,
        );
      }
    }
  }
  if (unseen.length + cropped.length > 0) {
    const list = (ids: readonly string[]) =>
      ids
        .slice(0, 6)
        .map((id) => `"${id}"`)
        .join(", ") + (ids.length > 6 ? ` and ${ids.length - 6} more` : "");
    const count = (ids: readonly string[], one: string, many: string) =>
      ids.length === 1 ? `1 node ${one}` : `${ids.length} nodes ${many}`;
    const what = [
      cropped.length > 0
        ? `${count(cropped, "runs", "run")} past its edges (${list(cropped)})`
        : "",
      unseen.length > 0
        ? `${count(unseen, "lies", "lie")} wholly outside its view (${list(unseen)})`
        : "",
    ].filter((s) => s !== "");
    const purpose = cropped.length > 0 ? "crops them" : "leaves them out";
    issues.push({
      severity: "warning",
      message: `the camera frames part of the scene, and ${what.join(", and ")}; that is fine if the shot ${purpose} on purpose`,
      measure: {
        subject: "out of the shot",
        excess: unseen.length + cropped.length,
      },
    });
  }
}

/**
 * Warns where a layout is larger than the frame holds clear of its
 * edges and the captions, which no placing of it can mend: its items
 * cannot move on their own, and moving the layout only pushes them past
 * the other edge. The fix is a size on the layout, which shrinks what it
 * holds with it, and for a graph, turning it to run the other way when
 * that fits better. Returns the layouts warned of and every node they
 * hold, whose own warnings about the edges this one stands for.
 */
function lintLayoutSize(
  scene: Scene,
  infos: ReadonlyMap<string, NodeInfo>,
  area: Box,
  arranged: ReadonlyMap<string, readonly string[]>,
  issues: Issue[],
): Set<string> {
  const covered = new Set<string>();
  const held = new Set([...arranged.values()].flat());
  const roomW = boxWidth(area) - 2 * EDGE_ROOM;
  const roomH = boxHeight(area) - CAPTION_ROOM - EDGE_ROOM;
  for (const node of scene.nodes) {
    const info = infos.get(node.id);
    if (info === undefined || !arranged.has(node.id) || held.has(node.id)) {
      continue;
    }
    const w = boxWidth(info.box);
    const h = boxHeight(info.box);
    const fit = Math.min(roomW / w, roomH / h);
    if (!(fit < 1 - 1e-6)) {
      continue;
    }
    const turn =
      info.component === "Graph"
        ? graphTurn(node, info, infos, arranged)
        : null;
    let advice = `add {"fit": true} to its "place", which shrinks it, and what it holds, into the room the frame has for it where it is placed`;
    if (turn !== null) {
      const turned = Math.min(roomW / turn.width, roomH / turn.height);
      if (turned > fit * 1.15) {
        advice = `lay it out ${JSON.stringify({ direction: turn.direction })}, which makes it ${round(turn.width)} wide and ${round(turn.height)} tall${turned < 1 ? `, and add {"fit": true} to its "place"` : ""}; or ${advice}`;
      }
    }
    issues.push({
      severity: "warning",
      node: node.id,
      message: `is laid out ${round(w)} wide and ${round(h)} tall, more than the frame holds clear of its edges and the captions (${round(roomW)} wide, ${round(roomH)} tall), so what it holds runs off the frame; ${advice}`,
      measure: { subject: "layout size", excess: 1 / fit - 1 },
    });
    covered.add(node.id);
    const hold = (id: string): void => {
      for (const m of arranged.get(id) ?? []) {
        covered.add(m);
        hold(m);
      }
    };
    hold(node.id);
  }
  return covered;
}

/**
 * The size a graph would take turned to run the other way, at the
 * scale it has: down the page if it runs across, across if it runs
 * down. Its items keep their sizes; edge labels are estimated.
 */
function graphTurn(
  node: SceneNode,
  info: NodeInfo,
  infos: ReadonlyMap<string, NodeInfo>,
  arranged: ReadonlyMap<string, readonly string[]>,
): { direction: Direction; width: number; height: number } | null {
  const props = node.props ?? {};
  const now = typeof props.direction === "string" ? props.direction : "down";
  const direction: Direction =
    now === "down" || now === "up" ? "right" : "down";
  const sizes = (arranged.get(node.id) ?? []).map((m) => {
    const b = infos.get(m)?.box;
    return b === undefined
      ? { width: 0, height: 0 }
      : { width: boxWidth(b) / info.scale, height: boxHeight(b) / info.scale };
  });
  const size = graphSize(
    { ...props, items: arranged.get(node.id) ?? [] },
    sizes,
    direction,
    estimateText,
  );
  return size === null
    ? null
    : {
        direction,
        width: size.width * info.scale,
        height: size.height * info.scale,
      };
}

/**
 * A text's box from its length alone, for advice where no shaper is at
 * hand: an average letter is a little over half as wide as it is tall.
 */
function estimateText(r: Rendered): Box {
  if (
    r !== null &&
    typeof r === "object" &&
    !Array.isArray(r) &&
    (r as { kind?: unknown }).kind === "text"
  ) {
    const t = r as { text: string; size?: number };
    const size = t.size ?? 0.42;
    return { x0: 0, y0: 0, x1: 0.55 * size * t.text.length, y1: size };
  }
  return EMPTY_BOX;
}

/**
 * Warns where a part the camera focuses on, "kernel.embryo", runs past
 * the edge of its view: the one thing a close-up must show whole. The
 * rest of its node may be cropped.
 */
function lintFocusParts(
  names: readonly string[],
  marks: readonly Mark[],
  infos: ReadonlyMap<string, NodeInfo>,
  visible: Box,
  issues: Issue[],
): void {
  for (const name of names) {
    const { node, part } = splitPart(name);
    const info = infos.get(node);
    if (info === undefined || part === undefined) {
      continue;
    }
    const box =
      marksBox(elementMarks(marks, node, part).filter(shows)) ??
      info.parts[part];
    if (box === undefined) {
      continue;
    }
    for (const [edge, gap] of gapsTo(box, visible)) {
      if (gap < -TOUCH) {
        issues.push({
          severity: "warning",
          node,
          message: `the camera focuses on "${name}", but it extends ${round(-gap)} past the ${edge} edge of the camera's view; give the camera more "pad" or less "zoom"`,
          measure: { subject: `focus ${name} ${edge}`, excess: -gap },
        });
      }
    }
  }
}

/**
 * The marks that may hold text: closed and filled shapes that show,
 * other than a wash, a faint fill with no edge over an area, as a
 * plot's shaded strip is, which numbers and labels lie across; and
 * other than a shape its drawing marks `container: false`. An outline
 * with no fill holds nothing: a cursor drawn round a word, a dashed
 * ring round a group, whose lines through text the crossings check
 * speaks for.
 */
function containers(marks: readonly Mark[]): number[] {
  const out: number[] = [];
  const heads = arrowheads(marks);
  for (const [i, m] of marks.entries()) {
    const wash = m.stroke === null && m.opacity < 0.5;
    if (
      m.opacity > 0.05 &&
      !wash &&
      !heads.has(m) &&
      m.glyph === undefined &&
      m.container !== false &&
      m.fill !== null &&
      m.fill[3] > 0 &&
      m.path.some((sub) => sub.closed)
    ) {
      out.push(i);
    }
  }
  return out;
}

/**
 * The heads of arrows, as every standard arrow draws them: a mark keyed
 * "head" or "tail" beside one keyed "shaft". A head is a point, never
 * a box that words sit in, however large it is drawn.
 */
function arrowheads(marks: readonly Mark[]): Set<Mark> {
  const shafts = new Set<string>();
  for (const m of marks) {
    if (m.key.endsWith("/shaft")) {
      shafts.add(m.key.slice(0, -"shaft".length));
    }
  }
  const out = new Set<Mark>();
  if (shafts.size === 0) {
    return out;
  }
  for (const m of marks) {
    const end = m.key.endsWith("/head")
      ? "head"
      : m.key.endsWith("/tail")
        ? "tail"
        : undefined;
    if (end !== undefined && shafts.has(m.key.slice(0, -end.length))) {
      out.add(m);
    }
  }
  return out;
}

/**
 * The shape a run of text sits in, of the containers given: the
 * smallest that holds the run's middle and at least half its letters at
 * this moment, and that is larger than a line of the run is tall. Of
 * two about as large, as a card and the shadow set off behind it, the
 * one drawn later, which the text is seen on. Paint order comes first:
 * a box is drawn before the words it holds, and a shape drawn after
 * them lies over them, as a lobe swung over an atom's letter does,
 * which the covering checks speak for. And a shape another container
 * covers at the run's middle, drawn after it and before the text, is
 * hidden where the text lies, as a dot under a box is beneath the box's
 * label, and the text is not in it however small it is. Half the
 * letters, not only the middle: an arrowhead under the middle of a
 * word, or a chip passing under it, holds none of it, and a label
 * sliding out of its box is judged by its box only while half of it is
 * still inside.
 *
 * With `spans`, for words that no shape holds most of: the shape drawn
 * beneath them that holds their middle and that they run out of on
 * both sides, a label twice as long as the card it is set on. While
 * things move this is passing, a chip sliding under a word; at rest
 * the words have outgrown it.
 */
function holderOf(
  run: TextRun,
  shapes: readonly number[],
  marks: readonly Mark[],
  bounds: readonly Box[],
  regions: Regions,
  allow: (m: Mark) => boolean = () => true,
  spans = false,
): number | undefined {
  const cx = (run.box.x0 + run.box.x1) / 2;
  const cy = (run.box.y0 + run.box.y1) / 2;
  // Measured by a line, not the whole run: text wrapped to more lines
  // than its box is tall still sits in the box, and overflows it.
  const tall = run.line;
  const area = (b: Box) => boxWidth(b) * boxHeight(b);
  const holds = (i: number) => {
    const b = bounds[i]!;
    if (cx < b.x0 || cx > b.x1 || cy < b.y0 || cy > b.y1) {
      return false;
    }
    const region = regions.of(i);
    return region !== null && contains(region, cx, cy);
  };
  // Covered at the middle by a container drawn over it, beneath the text.
  const first = run.glyphs[0]!;
  const covered = (i: number) =>
    shapes.some((j) => j > i && j < first && holds(j));
  let holder: number | undefined;
  for (const i of shapes) {
    const b = bounds[i]!;
    if (
      cx < b.x0 ||
      cx > b.x1 ||
      cy < b.y0 ||
      cy > b.y1 ||
      boxHeight(b) <= tall ||
      boxWidth(b) <= tall ||
      i > first ||
      !allow(marks[i]!) ||
      covered(i)
    ) {
      continue;
    }
    // Smaller, or about as large and drawn later.
    if (holder !== undefined && area(b) > area(bounds[holder]!) * 1.05) {
      continue;
    }
    const region = regions.of(i);
    if (region === null || !contains(region, cx, cy)) {
      continue;
    }
    if (spans) {
      if (
        i < run.glyphs[0]! &&
        ((run.box.x0 < b.x0 && run.box.x1 > b.x1) ||
          (run.box.y0 < b.y0 && run.box.y1 > b.y1))
      ) {
        holder = i;
      }
      continue;
    }
    let held = 0;
    for (const g of run.glyphs) {
      const gb = bounds[g]!;
      if (contains(region, (gb.x0 + gb.x1) / 2, (gb.y0 + gb.y1) / 2)) {
        held++;
      }
    }
    if (2 * held >= run.glyphs.length) {
      holder = i;
    }
  }
  return holder;
}

/**
 * Warns where a run of text sits in a shape but runs past its edge: a
 * label longer than its box, or wrapped to more lines than it holds. A
 * run is the glyphs of one text element; its shape is the one it sits
 * in (holderOf), of any node. The outline, not its
 * bounding box: a town's name well inside a map's land lies in the box
 * of every province, whose outlines it never meets. Text overhanging a
 * shape it does not start inside is someone else's layout, and is not
 * flagged. Nor is text lying on a backdrop's shape, such as a label on
 * the ground: a backdrop is the ground things stand on, not a box that
 * holds them. Nor is text over a wash, a faint fill with no edge, such
 * as a plot's shaded region.
 *
 * How far text runs past is measured at the middle of each side of each
 * letter, which for a rectangle is exactly how far past its edges the
 * text's box reaches, and which a box's rounded corners do not catch.
 * The warning names the shape's element, "map.province", since a node
 * may draw many. Returns the pairs it warned of, as "text node>shape
 * node".
 */
function lintOverflow(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly TextRun[],
  regions: Regions,
  backdrops: ReadonlySet<string>,
  issues: Issue[],
): Set<string> {
  const pairs = new Set<string>();
  const shapes = containers(marks);
  for (const run of runs) {
    const allow = (m: Mark) => m.node === run.node || !backdrops.has(m.node);
    const holder =
      holderOf(run, shapes, marks, bounds, regions, allow) ??
      holderOf(run, shapes, marks, bounds, regions, allow, true);
    if (holder === undefined) {
      continue;
    }
    // Haloed text over another node's shape drawn beneath it lies on
    // that shape as a map's names lie across its borders: the halo
    // paints out an edge no wider than itself around the letters.
    const shape = marks[holder]!;
    if (
      run.halo > 0 &&
      shape.node !== run.node &&
      holder < run.glyphs[0]! &&
      (shape.stroke === null || shape.width <= run.halo + 1e-9)
    ) {
      continue;
    }
    const region = regions.of(holder)!;
    let across = 0;
    let up = 0;
    const past = ([x, y]: Vec) =>
      contains(region, x, y) ? 0 : edgeDistance(region, x, y);
    for (const g of run.glyphs) {
      const [left, right, bottom, top] = sides(marks[g]!, bounds[g]!);
      across = Math.max(across, past(left), past(right));
      up = Math.max(up, past(bottom), past(top));
    }
    const over = Math.max(across, up);
    if (over > 0.02) {
      const keys = elementKeys(shape);
      const named = keys.length === 0 ? undefined : keys.join(".");
      const edge =
        named === undefined
          ? shape.node === run.node
            ? "the shape it sits in"
            : `"${shape.node}"`
          : `"${shape.node}.${named}"${shape.node === run.node ? ", the shape it sits in" : ""}`;
      pairs.add(`${run.node}>${shape.node}`);
      pairs.add(`text ${run.key}`);
      issues.push({
        severity: "warning",
        node: run.node,
        message:
          shape.node === run.node
            ? `its text "${quote(run)}" runs ${round(over)} past the edge of ${edge}; shorten it, make it smaller, or ${up > across ? "make the shape taller" : "widen the shape"}`
            : `its text "${quote(run)}" lies across the edge of ${edge}; move one of them apart, or fit the text inside${holder > run.glyphs[0]! ? `; or, to keep the words on top, give "${run.node}" a higher "z" than "${shape.node}", which is drawn after it` : ""}`,
        measure: { subject: `overflow ${run.key}`, excess: over },
      });
    }
  }
  return pairs;
}

/**
 * The middles of a letter's left, right, bottom and top sides in scene
 * space, by its own up and along: a turned letter's box in scene space
 * reaches past the letter at every side, by more the more it is turned,
 * so a word lying along a slab at 30° was said to run out of a slab it
 * sat well inside, and one turned upright was measured as tall as it
 * was long. A letter that is not turned has the box it shows, clipped
 * as its clip lets it show.
 */
function sides(m: Mark, shown: Box): [Vec, Vec, Vec, Vec] {
  const [, b, c] = m.matrix;
  if (Math.abs(b) < 1e-9 && Math.abs(c) < 1e-9) {
    const mx = (shown.x0 + shown.x1) / 2;
    const my = (shown.y0 + shown.y1) / 2;
    return [
      [shown.x0, my],
      [shown.x1, my],
      [mx, shown.y0],
      [mx, shown.y1],
    ];
  }
  const own = pathBounds(m.path);
  const mx = (own.x0 + own.x1) / 2;
  const my = (own.y0 + own.y1) / 2;
  return [
    apply(m.matrix, own.x0, my),
    apply(m.matrix, own.x1, my),
    apply(m.matrix, mx, own.y0),
    apply(m.matrix, mx, own.y1),
  ];
}

/**
 * The marks whose fill hides what is drawn before them, in draw order,
 * and the question the checks ask of them: does a fill drawn after a
 * given mark paint over a point?
 */
class Opaque {
  readonly indices: readonly number[];
  readonly regions: Regions;
  readonly #bounds: readonly Box[];

  constructor(
    marks: readonly Mark[],
    bounds: readonly Box[],
    regions: Regions,
    dimmed: ReadonlyMap<Mark, number>,
  ) {
    const indices: number[] = [];
    marks.forEach((m, i) => {
      // A focus fades what it leaves out, the fill and whatever lies
      // under it alike, so a fill it dims still hides what is beneath:
      // it is judged at the strength it has with no focus.
      if (
        m.glyph === undefined &&
        m.fill !== null &&
        (m.fill[3] * m.opacity) / (dimmed.get(m) ?? 1) >= COVER_ALPHA
      ) {
        indices.push(i);
      }
    });
    this.indices = indices;
    this.#bounds = bounds;
    this.regions = regions;
  }

  /** Whether a fill drawn after mark `i` covers the point. */
  hides(i: number, x: number, y: number): boolean {
    return this.over(i, x, y) !== undefined;
  }

  /** The first fill drawn after mark `i` that covers the point. */
  over(i: number, x: number, y: number): number | undefined {
    for (const j of this.indices) {
      if (j <= i) {
        continue;
      }
      const b = this.#bounds[j]!;
      if (x < b.x0 || x > b.x1 || y < b.y0 || y > b.y1) {
        continue;
      }
      const region = this.regions.of(j);
      if (region !== null && contains(region, x, y)) {
        return j;
      }
    }
    return undefined;
  }
}

/**
 * Words a component checks against its own lines itself, by its part
 * keys: a Plot's point labels, which it moves to a clear side or warns
 * of by its "points" prop (std.ts, crossedLabels).
 */
const SELF_CHECKED: Readonly<Record<string, RegExp>> = {
  Plot: /^points\/[^/]+\/label$/,
};

/** The scene's background, as paint. */
const GROUND: RGBA = parseColor(BACKGROUND);

/** `top` laid over `under` at `a`, as opaque paint. */
function blend(under: RGBA, top: RGBA, a: number): RGBA {
  const k = Math.max(0, Math.min(1, a));
  return [
    under[0] + (top[0] - under[0]) * k,
    under[1] + (top[1] - under[1]) * k,
    under[2] + (top[2] - under[2]) * k,
    1,
  ];
}

/** A filled mark no wider or taller than this is a dot, as in a dotted outline. */
export const DOT = 0.12;

/**
 * A stroke no wider or taller than this marks a point, as a ring round
 * a place on a map does: drawn over a label, it is put beneath the
 * label rather than routed around it.
 */
const MARKER = 0.8;

/**
 * Warns where a line or curve runs through text: arrows cutting across
 * labels, the most common defect a picture shows and a box count does
 * not. Another node's line, or the node's own (`meeting` says which of
 * its own lines belong with its words). A row of dots, as a dotted outline draws, counts
 * as a line. Text is boxed per line of each text element, so a plot's
 * axis labels do not make the whole plot count as text, and the space
 * beside a short line of wrapped text is not text either. Each box is
 * shrunk a little, so an arrow may touch the label it points at; its
 * head is a filled mark larger than a dot and is not checked. Where a
 * later fill paints over the line, as a label's own box hides an edge
 * running behind it, the line does not show there and does not count.
 * A pair already warned of as text under a shape is skipped: one
 * defect, one warning. So is a backdrop drawn beneath the text, since
 * texture is meant to lie under the words on it.
 */
function lintCrossings(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly TextRun[],
  opaque: Opaque,
  covered: ReadonlySet<string>,
  backdrops: ReadonlySet<string>,
  infos: ReadonlyMap<string, NodeInfo>,
  overflowed: ReadonlySet<string>,
  library: Library | undefined,
  issues: Issue[],
): void {
  if (runs.length === 0) {
    return;
  }
  // Shrink each line's box a little, so grazing its edge is not a
  // crossing: by a share of the line's height, at both ends too, since
  // a share of a long line's width would excuse its first letters.
  // Boxing a wrapped element whole and shrinking that would excuse
  // half its first and last lines, a share of several lines' height.
  const boxes = runs.flatMap((run, r) =>
    run.rows.map((box) => {
      const { node, glyphs, halo } = run;
      return {
        node,
        halo,
        run: r,
        text: quote(run),
        // Where the text comes in the draw order.
        first: glyphs[0]!,
        row: box,
        box: wordBox(box),
      };
    }),
  );
  const reported = new Set<string>(covered);
  // How a node's own line meets a run of its own words, where it runs
  // through their box: "apart" where it belongs with them, "frame"
  // where it is an outline round them that they have outgrown, and
  // "line" where it runs through them.
  //  - Words the node checks itself (SELF_CHECKED) have said it.
  //  - Words faded to under half the line's strength are set back on
  //    purpose, as a column bypassed is, and the line over them leads.
  //  - A line drawn beneath them in a color that hardly shows on what
  //    it is drawn on, as a plot's grid on its panel, is their ground.
  //  - A closed outline round them: a filled box is the one they sit
  //    in, whose edge the overflow check measures, at any angle; one
  //    that holds no text by its drawing's word ("container": false),
  //    as a cursor, marks them. A box round other words of the node,
  //    as round a token of code, grazes the words beside them, as
  //    emphasis must.
  const outlined = new Map<number, Region | null>();
  const holds = (region: Region, g: number): boolean => {
    const gb = bounds[g]!;
    return contains(region, (gb.x0 + gb.x1) / 2, (gb.y0 + gb.y1) / 2);
  };
  const framesOwn = (i: number, region: Region): boolean =>
    runs.some(
      (r) =>
        r.node === marks[i]!.node &&
        intersects(r.box, bounds[i]!) &&
        r.glyphs.some((g) => holds(region, g)),
    );
  const meeting = (i: number, run: TextRun): "apart" | "frame" | "line" => {
    const m = marks[i]!;
    const first = marks[run.glyphs[0]!]!;
    const checked = SELF_CHECKED[infos.get(m.node)?.component ?? ""];
    if (
      m.key.startsWith(`${run.key}/`) ||
      checked?.test(run.key.slice(m.node.length + 1)) === true ||
      first.opacity < 0.5 * m.opacity ||
      (i < run.glyphs[0]! && faint(i, run))
    ) {
      return "apart";
    }
    let region = outlined.get(i);
    if (region === undefined) {
      region = m.path.some((sub) => sub.closed) ? opaque.regions.of(i) : null;
      outlined.set(i, region);
    }
    if (region === null) {
      return "line";
    }
    const held = run.glyphs.filter((g) => holds(region, g)).length;
    if (2 * held >= run.glyphs.length) {
      // A filled box is a container, the overflow check's to measure.
      // An outline holds no text, but words drawn in one their own
      // node draws round them have outgrown it where they cross it, as
      // a label runs out of the frame drawn round it; one marked
      // "container": false, a cursor, is left to its author.
      return (m.fill === null || m.fill[3] === 0) && m.container !== false
        ? "frame"
        : "apart";
    }
    return framesOwn(i, region) ? "apart" : "line";
  };
  // Whether a line hardly shows on what it is drawn on beneath a run:
  // the last fill drawn before it under the run's middle, or the
  // background.
  const faint = (i: number, run: TextRun): boolean => {
    const m = marks[i]!;
    if (m.stroke === null) {
      return false;
    }
    const cx = (run.box.x0 + run.box.x1) / 2;
    const cy = (run.box.y0 + run.box.y1) / 2;
    let ground = GROUND;
    for (const j of opaque.indices) {
      if (j >= i) {
        break;
      }
      const jb = bounds[j]!;
      const region = opaque.regions.of(j);
      if (
        cx >= jb.x0 &&
        cx <= jb.x1 &&
        cy >= jb.y0 &&
        cy <= jb.y1 &&
        region !== null &&
        contains(region, cx, cy)
      ) {
        ground = blend(
          ground,
          marks[j]!.fill!,
          marks[j]!.fill![3] * marks[j]!.opacity,
        );
      }
    }
    const shown = blend(ground, m.stroke, m.stroke[3] * m.opacity);
    return contrast(shown, ground) < FAINT_CONTRAST;
  };
  for (const [i, m] of marks.entries()) {
    if (m.glyph !== undefined || m.opacity === 0) {
      continue;
    }
    const b = bounds[i]!;
    const dot =
      m.fill !== null &&
      m.fill[3] > 0 &&
      b.x1 - b.x0 <= DOT &&
      b.y1 - b.y0 <= DOT;
    if (!dot && (m.stroke === null || m.width <= 0)) {
      continue;
    }
    // A stroke paints half its width to either side of its path.
    const pad = dot ? 0 : m.width / 2;
    const pts: readonly (readonly [number, number])[] = dot
      ? [[(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]]
      : strokeSamples(m, m.cap === "butt" ? pad : 0).filter(([x, y]) =>
          visible(m, x, y),
        );
    // A wide stroke that a clip cuts, as a lens cuts the walls it
    // enlarges, paints nothing past the clip: it reaches a box only
    // where the box's point nearest it is inside.
    const reaches = (x: number, y: number, box: Box): boolean =>
      m.clip === undefined ||
      visible(
        m,
        Math.min(box.x1, Math.max(box.x0, x)),
        Math.min(box.y1, Math.max(box.y0, y)),
      );
    const backdrop = backdrops.has(m.node);
    const shows = (x: number, y: number, box: Box): boolean =>
      !opaque.hides(i, x, y) && reaches(x, y, box);
    const struck = new Map<number, boolean>();
    const strikes = (r: number): boolean => {
      let hit = struck.get(r);
      if (hit === undefined) {
        const run = runs[r]!;
        hit =
          intersects(grown(b, pad), run.box) &&
          throughLetters(
            pts,
            pad,
            run.glyphs.map((g) => bounds[g]!),
            shows,
          );
        struck.set(r, hit);
      }
      return hit;
    };
    // How far the line reaches, across and up: a line that runs along
    // a row of words is wider than it is tall.
    const lineBox = pointsBox(pts);
    for (const { node, box, row, first, halo, text, run } of boxes) {
      // Texture drawn beneath text is the ground the text stands on.
      // Drawn over it, it is in the way like anything else.
      const beneath = i < first;
      // A halo paints out a line beneath its text around every letter,
      // as a river under a town's name: the words read whole, so the
      // line is no defect. It cannot mask a line drawn over the text,
      // and beside a line wider than itself it leaves letters standing
      // on a band of the line's color.
      const masked = beneath && halo > 0 && (dot || m.width <= halo + 1e-9);
      // A node's own line through its own text is as much in the way as
      // another's, but some of its lines belong to the text: a strike
      // through it, and the outline of the box it sits in, whose
      // crossing the overflow check has said already. Its dots are left
      // alone, as a plot's points lie among its own words.
      const own = node === m.node;
      const key = runs[run]!.key;
      const meets = own
        ? dot ||
          reported.has(`own ${key}`) ||
          overflowed.has(`text ${key}`) ||
          along(lineBox, row, runs[run]!.size)
          ? "apart"
          : meeting(i, runs[run]!)
        : "line";
      if (
        (own ? meets === "apart" : reported.has(`${m.node}>${node}`)) ||
        (backdrop && beneath) ||
        masked ||
        !intersects(grown(b, pad), runs[run]!.box)
      ) {
        continue;
      }
      const inBox = inWords(pts, pad, box, shows);
      if (inBox || (!dot && strikes(run))) {
        // How far the words must go to clear the line, as measured: from
        // the box it entered, or, where it only ran through two letters
        // in the margin the box forgives, from the whole row.
        const clears = clearance(pts, grown(inBox ? box : row, pad));
        if (own) {
          reported.add(`own ${key}`);
          // A component that checks its own labels has said it, by prop.
          const words = runs[run]!.text;
          const part = elementKeys(m).join(".");
          const component = infos.get(node)?.component;

          if (
            issues.some(
              (said) =>
                said.node === node &&
                said.prop !== undefined &&
                said.message.includes(JSON.stringify(words)),
            )
          ) {
            continue;
          }
          issues.push({
            severity: "warning",
            node,
            message:
              meets === "frame"
                ? `its text "${text}" runs out of ${part === "" ? "the outline drawn round it" : `its "${part}", the outline drawn round it`}; ${ownFix(component, library, "shorten it, make it smaller, or widen the outline")}`
                : `${part === "" ? "a line of it" : `its "${part}"`} runs through its own text "${text}"${clears}; ${ownFix(component, library)}`,
            measure: { subject: `crosses ${key}`, excess: 1 },
          });
          continue;
        }
        reported.add(`${m.node}>${node}`);
        const lower = `give it a lower "z" than "${node}"`;
        // A magnifier's line to its lens swings with what it follows.
        const joins =
          infos.get(m.node)?.component === "Magnifier" &&
          /\/line[12]$/.test(m.key);
        issues.push({
          severity: "warning",
          node: m.node,
          message: joins
            ? `a line joining its ring to its lens runs through the text of "${node}"; give it "lines": "stub", which cuts the lines to stubs pointing the way, or "none", or move the lens`
            : backdrop
              ? `it is a backdrop, but ${dot ? "dots it draws lie" : "a line of it runs"} over the text of "${node}", drawn after it; draw it beneath: ${lower}`
              : halo > 0 && !beneath
                ? `${dot ? "dots it draws lie" : "a line of it runs"} over the haloed text "${text}" of "${node}", drawn after it, where the halo cannot paint ${dot ? "them" : "it"} out; draw it beneath: ${lower}`
                : halo > 0
                  ? `a line of it, ${round(m.width)} wide, runs through the text "${text}" of "${node}", wider than the ${round(halo)} its halo paints out; make the line thinner, or move one of them`
                  : dot
                    ? `dots it draws lie on the text of "${node}"; move one of them, or, if the dots are only texture, mark "${m.node}" "backdrop": true${beneath ? "" : ` and ${lower}`}`
                    : `a line of it runs through the text "${text}" of "${node}"${clears}; move one of them${beneath ? (infos.get(node)?.component === "Table" ? `, or, for a table that must lie over a drawing, give "${node}" "backing": true, a panel that hides what lies beneath it` : `, route the line around (an Arrow's bend), or, where text must sit over lines, as a map's names over its rivers, give the text a "halo"`) : b.x1 - b.x0 <= MARKER && b.y1 - b.y0 <= MARKER ? `, or draw the words over it: ${lower}, and give the text a "halo"` : ", or route the line around (an Arrow's bend)"}`,
        });
      }
    }
  }
}

/** The farthest the words of a crossing are said to need to move. */
const CLEAR_REACH = 2;

/**
 * The clause a crossing's warning says its clearance in, which differs
 * from frame to frame of a motion while the warning is the same.
 */
export const CLEARANCE_CLAUSE =
  /, which clears it [\d.]+ (?:higher|lower|further left|further right)/;

/**
 * How far a box must move to hold none of a line's points, said as a
 * clause after the warning, `, which clears it 0.12 higher`: the least
 * of the four ways it can go, each the least move that leaves every
 * point outside, those it reaches on the way too. Empty when no way
 * clears it within CLEAR_REACH, as words a line runs the length of.
 */
function clearance(
  points: readonly (readonly [number, number])[],
  box: Box,
): string {
  // The least move along one axis, by `sign`, that leaves no point of
  // those in the box's span across it inside the box.
  const shift = (axis: 0 | 1, sign: 1 | -1): number => {
    const across = axis === 0 ? 1 : 0;
    const lo = axis === 0 ? box.x0 : box.y0;
    const hi = axis === 0 ? box.x1 : box.y1;
    const [from, to] = across === 0 ? [box.x0, box.x1] : [box.y0, box.y1];
    const on = points
      .filter((p) => p[across] > from && p[across] < to)
      .map((p) => p[axis]);
    let d = 0;
    for (let tries = 0; tries <= on.length; tries++) {
      const inside = on.filter((c) => c > lo + sign * d && c < hi + sign * d);
      if (inside.length === 0) {
        return d;
      }
      // Past the farthest point inside, in the way it moves.
      d =
        sign > 0
          ? Math.max(...inside.map((c) => c - lo))
          : Math.max(...inside.map((c) => hi - c));
      if (d > CLEAR_REACH) {
        return Infinity;
      }
    }
    return Infinity;
  };
  const ways = [
    { d: shift(1, 1), said: "higher" },
    { d: shift(1, -1), said: "lower" },
    { d: shift(0, -1), said: "further left" },
    { d: shift(0, 1), said: "further right" },
  ].sort((a, b) => a.d - b.d);
  const best = ways[0]!;
  return Number.isFinite(best.d) && best.d > 0
    ? `, which clears it ${round(best.d + 0.01)} ${best.said}`
    : "";
}

/** As a share of the text's size, the thickest a strike through it is. */
const STRIKE = 0.3;

/**
 * Warns where a node's own filled shape lies across its own words: a
 * label drawn on an arrowhead, a dot or a bar's end, its edge running
 * through the letters, or a shape drawn after the words over some of
 * them, as a heart's flow dots over its chambers' names or a molecule's
 * lobe over a hydrogen's letter. Between nodes the overflow and
 * covering checks speak for this; within one, the order a component
 * draws in is its own, so the words are held only to what would keep
 * them from being read.
 *
 * A shape drawn beneath the words that holds their middle or most of
 * their letters is their box, the overflow check's, as a badge holds
 * its number; an arrowhead never is. A shape drawn after them is never
 * their box, however large: it lies over them. A letter counts when one
 * of its five sample points lies in a shape drawn over it, and two in
 * one beneath it, whose edge must cross the letter to show; a warning
 * wants one letter under a shape drawn over the words, two over one
 * beneath them. A dot no larger than DOT counts where its middle lies
 * among the letters, a dot on the words, or where it touches two, and
 * not where it grazes a label beside it. Left alone: a thin band along
 * the row drawn over it, a strike; fills too faint to hide anything, a
 * tint or a highlight; a fill that hardly shows on what it is drawn on;
 * a shape marked "container": false; haloed words over a shape beneath
 * them; and words faded back, or checked by their own component
 * (SELF_CHECKED).
 */
function lintOwnFills(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly TextRun[],
  opaque: Opaque,
  infos: ReadonlyMap<string, NodeInfo>,
  library: Library | undefined,
  issues: Issue[],
): void {
  const regions = opaque.regions;
  const heads = arrowheads(marks);
  const fills = new Map<string, number[]>();
  marks.forEach((m, i) => {
    if (
      m.glyph === undefined &&
      m.container !== false &&
      m.fill !== null &&
      m.fill[3] * m.opacity >= COVER_ALPHA &&
      m.path.length > 0
    ) {
      const list = fills.get(m.node);
      if (list === undefined) {
        fills.set(m.node, [i]);
      } else {
        list.push(i);
      }
    }
  });
  const said = new Set(
    issues.flatMap((issue) => {
      const subject = issue.measure?.subject ?? "";
      return subject.startsWith("crosses ") || subject.startsWith("overflow ")
        ? [subject.slice(subject.indexOf(" ") + 1)]
        : [];
    }),
  );
  for (const run of runs) {
    const own = fills.get(run.node);
    if (own === undefined || said.has(run.key)) {
      continue;
    }
    const first = run.glyphs[0]!;
    const last = run.glyphs.at(-1)!;
    const checked = SELF_CHECKED[infos.get(run.node)?.component ?? ""];
    if (checked?.test(run.key.slice(run.node.length + 1)) === true) {
      continue;
    }
    const cx = (run.box.x0 + run.box.x1) / 2;
    const cy = (run.box.y0 + run.box.y1) / 2;
    for (const i of own) {
      const m = marks[i]!;
      const b = bounds[i]!;
      const region = regions.of(i);
      if (
        region === null ||
        !intersects(b, run.box) ||
        (i > first && i < last) ||
        marks[first]!.opacity < 0.5 * m.opacity
      ) {
        continue;
      }
      const beneath = i < first;
      if (
        beneath &&
        (run.halo > 0 ||
          contrast(blend(GROUND, m.fill!, m.fill![3] * m.opacity), GROUND) <
            FAINT_CONTRAST)
      ) {
        continue;
      }
      // A dot is smaller than a letter, so one sample point of a letter
      // in it counts; it lies on the words where its middle is among
      // them, a tag set on a point, and grazes them where it is not.
      const dot = boxWidth(b) <= DOT && boxHeight(b) <= DOT;
      const em = run.size * 0.15;
      const among =
        dot &&
        (b.x0 + b.x1) / 2 > run.box.x0 + em &&
        (b.x0 + b.x1) / 2 < run.box.x1 - em &&
        (b.y0 + b.y1) / 2 > run.box.y0 + em &&
        (b.y0 + b.y1) / 2 < run.box.y1 - em;
      // Drawn over the words, one sample point of a letter under it
      // hides part of the letter; drawn beneath, the letter is drawn
      // over it, and only an edge through two of its points shows.
      const reach = dot || !beneath ? 1 : 2;
      // The words' own box, or one they have outgrown.
      let held = 0;
      let touched = 0;
      for (const g of run.glyphs) {
        const gb = bounds[g]!;
        if (contains(region, (gb.x0 + gb.x1) / 2, (gb.y0 + gb.y1) / 2)) {
          held++;
        }
        const inside = glyphSamples(gb).filter(([x, y]) =>
          contains(region, x, y),
        ).length;
        if (inside >= reach) {
          touched++;
        }
      }
      // A box the words sit in is drawn before them: one drawn after
      // them over their middle is a shape over the words, however
      // large, as another node's fill over them is.
      if (
        beneath &&
        !heads.has(m) &&
        boxWidth(b) > run.line &&
        boxHeight(b) > run.line &&
        (2 * held >= run.glyphs.length || contains(region, cx, cy))
      ) {
        continue;
      }
      // A thin band along the row, drawn over it, marks the words, as a
      // strike does (along); anything thicker over them hides them.
      if (
        !beneath &&
        !dot &&
        boxHeight(b) < STRIKE * run.size &&
        along(b, run.box, run.size)
      ) {
        continue;
      }
      // A dot set among the letters lies on the words, as another
      // node's dot there does, though it falls between the points a
      // letter is sampled at.
      if (!(dot && among) && touched < (dot ? 2 : beneath ? 2 : 1)) {
        continue;
      }
      touched = Math.max(touched, 1);
      const part = elementKeys(m).join(".");
      issues.push({
        severity: "warning",
        node: run.node,
        message: `${part === "" ? "a shape of it" : `its "${part}"`} lies ${beneath ? "under" : "over"} its own text "${quote(run)}" (${run.glyphs.length === 1 ? "1 letter" : touched === run.glyphs.length ? `all ${touched} letters` : `${touched} of ${run.glyphs.length} letters`}), so the two run together; ${ownFix(infos.get(run.node)?.component, library)}`,
        measure: {
          subject: `crosses ${run.key}`,
          excess: touched / run.glyphs.length,
        },
      });
      break;
    }
  }
}

/**
 * Whether a line runs along a row of words rather than across it, as a
 * component marks its own words with a strike, an underline, a squiggle
 * under them, a highlighter's band behind them, or a box drawn tight
 * round a phrase: it stays within half an em of the row, and runs
 * wider than tall. A tick under a number runs across, and is not.
 */
function along(line: Box, row: Box, em: number): boolean {
  const near = em / 2;
  return (
    boxWidth(line) >= boxHeight(line) &&
    line.x0 >= row.x0 - near &&
    line.x1 <= row.x1 + near &&
    line.y0 >= row.y0 - near &&
    line.y1 <= row.y1 + near
  );
}

/**
 * What to do where a node's drawing collides with itself: a component
 * of the story's own is mended in its drawing; a standard one by its
 * props, which give it more room.
 */
function ownFix(
  component: string | undefined,
  library: Library | undefined,
  mend = "move one of them apart in its drawing",
): string {
  return isStandard(component, library)
    ? "change its props to set them apart: its text, a size, a range or a side"
    : mend;
}

/**
 * How far past its bounds() a drawing may reach, in its own units: as
 * far as a fit leaves a node short of the frame's edges for its
 * strokes (layout.ts, FIT_INSET).
 */
const BOUNDS_SLACK = 0.08;

/**
 * Warns where a component of the story's own draws past the bounds()
 * it declares: placing, fitting and the nodes beside it go by that box,
 * so a drawing past it reaches into their room unseen by them, as a
 * tail's feathers past the box toward the frame's edge. Each side is
 * told on its own, by how far in the component's units, with the part
 * reaching farthest and the bound that would hold it. `marks` are the
 * node's own, in its own coordinates; only what shows counts, so a part
 * kept at opacity 0 until it is wanted reaches nowhere. A frame of each
 * value an animate passes through is checked, so a part that swings out
 * on the way is caught too.
 */
export function lintBounds(
  node: string,
  marks: readonly Mark[],
  box: Box,
  issues: Issue[],
): void {
  const sides = [
    { side: "left", bound: "x0", at: box.x0, sign: -1 },
    { side: "right", bound: "x1", at: box.x1, sign: 1 },
    { side: "bottom", bound: "y0", at: box.y0, sign: -1 },
    { side: "top", bound: "y1", at: box.y1, sign: 1 },
  ] as const;
  const worst = sides.map(() => ({ past: BOUNDS_SLACK, mark: -1 }));
  marks.forEach((m, i) => {
    if (m.halo === true || m.spill === true || !shows(m)) {
      return;
    }
    const b = markBox(m);
    if (isEmpty(b)) {
      return;
    }
    const reach = [box.x0 - b.x0, b.x1 - box.x1, box.y0 - b.y0, b.y1 - box.y1];
    reach.forEach((past, k) => {
      if (past > worst[k]!.past) {
        worst[k] = { past, mark: i };
      }
    });
  });
  sides.forEach(({ side, bound, at, sign }, k) => {
    const { past, mark } = worst[k]!;
    if (mark < 0) {
      return;
    }
    const part = elementKeys(marks[mark]!).join(".");
    // Rounded outward, so the bound given holds the drawing.
    const wider =
      sign > 0
        ? Math.ceil((at + past) * 100 - 1e-9) / 100
        : Math.floor((at - past) * 100 + 1e-9) / 100;
    issues.push({
      severity: "warning",
      node,
      message: `its drawing runs ${round(past)} past the ${side} of its bounds(), ${bound} ${round(at)}${part === "" ? "" : `, at its "${part}"`}; placing and fitting go by bounds(), so make ${bound} ${wider}, or draw within them`,
      measure: { subject: `bounds ${side}`, excess: past },
    });
  });
}

/** Whether a component is a standard one, not one the story defines. */
export function isStandard(
  component: string | undefined,
  library: Library | undefined,
): boolean {
  return (
    component !== undefined &&
    library?.get(component) !== undefined &&
    library.get(component) === standardLibrary().get(component)
  );
}

/**
 * Warns where a closed outline, such as a dashed Shape drawn round a
 * group, cuts across a box of another node: a closed shape of that node
 * holding its own text, as a Box holds its label. An outline crossing
 * text is the crossings lint's; this is the outline running through
 * the box around the text, in at one side and out at another, so the
 * box reads as half in the group and half out. An outline that holds a
 * box whole, or lies inside one, does not cross it. Where a fill drawn
 * later hides the outline, as a box drawn over a line hides the line
 * behind it, the outline does not show there and does not count, and a
 * box's own outline touching another's is grazing, not crossing.
 */
function lintOutlines(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly TextRun[],
  regions: Regions,
  opaque: Opaque,
  backdrops: ReadonlySet<string>,
  issues: Issue[],
): void {
  // The boxes: for each run of text, the shape of its own node it sits
  // in (holderOf).
  const boxes = new Map<number, string>();
  // The containers each node shows, in drawing order: a run looks
  // through its own node's alone, not every mark, which a long Code
  // block's glyphs made millions of looks.
  const closed = new Map<string, number[]>();
  for (const i of containers(marks)) {
    const node = marks[i]!.node;
    const list = closed.get(node);
    if (list === undefined) {
      closed.set(node, [i]);
    } else {
      list.push(i);
    }
  }
  for (const run of runs) {
    const holder = holderOf(
      run,
      closed.get(run.node) ?? [],
      marks,
      bounds,
      regions,
    );
    if (holder !== undefined) {
      boxes.set(holder, run.node);
    }
  }
  if (boxes.size === 0) {
    return;
  }
  const reported = new Set<string>();
  for (const [i, m] of marks.entries()) {
    if (
      m.glyph !== undefined ||
      backdrops.has(m.node) ||
      m.opacity <= 0.05 ||
      m.stroke === null ||
      m.stroke[3] === 0 ||
      m.width <= 0 ||
      !m.path.some((sub) => sub.closed) ||
      // A ring marking a point is no outline drawn round anything.
      (boxWidth(bounds[i]!) <= MARKER && boxHeight(bounds[i]!) <= MARKER)
    ) {
      continue;
    }
    const pts = strokeSamples(m).filter(([x, y]) => visible(m, x, y));
    for (const [j, node] of boxes) {
      if (
        node === m.node ||
        reported.has(`${m.node}>${node}`) ||
        !intersects(bounds[i]!, bounds[j]!)
      ) {
        continue;
      }
      const region = regions.of(j)!;
      // Deep enough inside that the stroke clears the box's edge, and
      // shown there, not hidden under a fill drawn after it.
      const depth = m.width / 2 + TOUCH;
      const inside = pts.some(
        ([x, y]) =>
          contains(region, x, y) &&
          edgeDistance(region, x, y) > depth &&
          !opaque.hides(i, x, y),
      );
      const outside = pts.some(([x, y]) => !contains(region, x, y));
      if (inside && outside) {
        reported.add(`${m.node}>${node}`);
        issues.push({
          severity: "warning",
          node: m.node,
          message: `its outline cuts across the box of "${node}", in at one side and out at another; draw it round "${node}" whole or clear of it${meantClause(node)}`,
          measure: { subject: `outline across ${node}`, excess: 1 },
        });
      }
    }
  }
}

/**
 * Warns where a Box in a layout stands taller than a sibling Box
 * because its label or caption wraps: a row of steps with one step
 * twice as tall reads as a mistake, not a design. A Box given its own
 * "height" does not grow, and is left alone.
 */
function lintWrappedBoxes(
  scene: Scene,
  runs: readonly TextRun[],
  infos: ReadonlyMap<string, NodeInfo>,
  arranged: ReadonlyMap<string, readonly string[]>,
  issues: Issue[],
): void {
  const rows = new Map(runs.map((r) => [r.key, r.rows.length]));
  for (const [layout, items] of arranged) {
    const boxes = items.filter(
      (id) =>
        infos.get(id)?.component === "Box" &&
        scene.nodes.find((n) => n.id === id)?.props?.height === undefined,
    );
    for (const id of boxes) {
      const lines = Math.max(
        rows.get(`${id}/label`) ?? 0,
        rows.get(`${id}/caption`) ?? 0,
      );
      if (lines < 2) {
        continue;
      }
      const tall = boxHeight(infos.get(id)!.box);
      const shortest = boxes
        .filter((other) => other !== id)
        .map((other) => ({ other, h: boxHeight(infos.get(other)!.box) }))
        .reduce<{ other: string; h: number } | undefined>(
          (a, b) => (a === undefined || b.h < a.h ? b : a),
          undefined,
        );
      if (shortest === undefined || tall - shortest.h <= TOUCH) {
        continue;
      }
      // The Box has already said its text wraps and the width that
      // cures it; one defect, one warning, so say what it does there.
      const said = issues.findIndex(
        (i) =>
          i.node === id &&
          (i.prop === "label" || i.prop === "caption") &&
          i.message.includes(" wraps to "),
      );
      if (said >= 0) {
        const issue = issues[said]!;
        issues[said] = {
          ...issue,
          message: issue.message.replace(
            /; a width of/,
            `, so it stands ${round(tall - shortest.h)} taller than "${shortest.other}" in "${layout}"; a width of`,
          ),
        };
        continue;
      }
      issues.push({
        severity: "warning",
        node: id,
        message: `its text wraps to ${lines} lines, so it stands ${round(tall - shortest.h)} taller than "${shortest.other}" in "${layout}"; widen it to keep its text on one line, or give the boxes one "height"`,
        measure: { subject: "wrapped box", excess: tall - shortest.h },
      });
    }
  }
}

/**
 * The box a row of words is held to, a line crossing it: shrunk a
 * little, so grazing its edge is not a crossing, by a share of the
 * row's height, at both ends too, since a share of a long row's width
 * would excuse its first letters.
 */
export function wordBox(row: Box): Box {
  const iy = (row.y1 - row.y0) * 0.18;
  const ix = Math.min((row.x1 - row.x0) * 0.04, iy);
  return { x0: row.x0 + ix, y0: row.y0 + iy, x1: row.x1 - ix, y1: row.y1 - iy };
}

/**
 * Whether a line, by points along it and half its width (`pad`), runs
 * into a row of words held to `box` (`wordBox`), where it shows (`shows`).
 */
export function inWords(
  pts: readonly (readonly [number, number])[],
  pad: number,
  box: Box,
  shows: (x: number, y: number, box: Box) => boolean = () => true,
): boolean {
  return pts.some(
    ([x, y]) =>
      x > box.x0 - pad &&
      x < box.x1 + pad &&
      y > box.y0 - pad &&
      y < box.y1 + pad &&
      shows(x, y, box),
  );
}

/**
 * Whether a line runs into the ink of two of a run of words' letters,
 * by their boxes. The margin each row's box forgives is a share of its
 * height, and a line run along a title's foot through the bottoms of
 * all its letters, as a Connector routed "above" was, stays inside it.
 * So a line also crosses text where it enters the ink of two of its
 * letters: touching one is an arrow meeting the label it points at, and
 * running on through a second is a line through the words.
 */
export function throughLetters(
  pts: readonly (readonly [number, number])[],
  pad: number,
  letters: readonly Box[],
  shows: (x: number, y: number, box: Box) => boolean = () => true,
): boolean {
  let met = 0;
  for (const letter of letters) {
    const ink = grown(letter, pad - TOUCH);
    if (
      pts.some(
        ([x, y]) =>
          x > ink.x0 &&
          x < ink.x1 &&
          y > ink.y0 &&
          y < ink.y1 &&
          shows(x, y, letter),
      ) &&
      ++met >= 2
    ) {
      return true;
    }
  }
  return false;
}

/**
 * How far apart the check samples a stroke along its path, so no label
 * is small enough to fall between two samples.
 */
export const STROKE_STEP = 0.08;

/**
 * Points along a stroke in scene space. `trim` takes that much off both
 * ends of each open subpath: a butt cap ends its paint square across
 * the path's end, so a point there padded by half the stroke's width
 * would reach past the paint by as much.
 */
function strokeSamples(m: Mark, trim = 0): [number, number][] {
  const out: [number, number][] = [];
  for (const sub of m.path) {
    const p = sub.pts;
    const own: [number, number][] = [];
    for (let i = 2; i + 5 < p.length; i += 6) {
      // Space samples STROKE_STEP apart along the control polygon.
      const polygon =
        Math.hypot(p[i]! - p[i - 2]!, p[i + 1]! - p[i - 1]!) +
        Math.hypot(p[i + 2]! - p[i]!, p[i + 3]! - p[i + 1]!) +
        Math.hypot(p[i + 4]! - p[i + 2]!, p[i + 5]! - p[i + 3]!);
      const n = Math.min(400, Math.max(2, Math.ceil(polygon / STROKE_STEP)));
      for (let k = 0; k <= n; k++) {
        const t = k / n;
        const u = 1 - t;
        const x =
          u * u * u * p[i - 2]! +
          3 * u * u * t * p[i]! +
          3 * u * t * t * p[i + 2]! +
          t * t * t * p[i + 4]!;
        const y =
          u * u * u * p[i - 1]! +
          3 * u * u * t * p[i + 1]! +
          3 * u * t * t * p[i + 3]! +
          t * t * t * p[i + 5]!;
        own.push([...apply(m.matrix, x, y)]);
      }
    }
    out.push(...(trim > 0 && !sub.closed ? trimmed(own, trim) : own));
  }
  return out;
}

/**
 * Points along a polyline less `d` at either end, by length along it,
 * with a point where each cut falls; its middle alone when it is no
 * longer than the two cuts.
 */
function trimmed(
  pts: readonly [number, number][],
  d: number,
): [number, number][] {
  const along = [0];
  for (let k = 1; k < pts.length; k++) {
    along.push(
      along[k - 1]! +
        Math.hypot(pts[k]![0] - pts[k - 1]![0], pts[k]![1] - pts[k - 1]![1]),
    );
  }
  const length = along.at(-1) ?? 0;
  // The point at a length along the polyline.
  const at = (s: number): [number, number] => {
    const k = Math.max(
      1,
      along.findIndex((a) => a >= s),
    );
    const a = along[k - 1]!;
    const span = along[k]! - a;
    const t = span > 0 ? (s - a) / span : 0;
    const [x0, y0] = pts[k - 1]!;
    const [x1, y1] = pts[k]!;
    return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
  };
  if (pts.length < 2) {
    return [...pts];
  }
  if (length <= 2 * d) {
    return [at(length / 2)];
  }
  return [
    at(d),
    ...pts.filter((_, k) => along[k]! > d && along[k]! < length - d),
    at(length - d),
  ];
}

/**
 * Five points inside a glyph's box: its middle and four points between
 * the middle and the corners, clear of the box's edges, where a shape
 * that only touches a letter does not reach.
 */
export function glyphSamples(b: Box): [number, number][] {
  const at = (u: number, v: number): [number, number] => [
    b.x0 + u * (b.x1 - b.x0),
    b.y0 + v * (b.y1 - b.y0),
  ];
  return [
    at(0.5, 0.5),
    at(0.25, 0.25),
    at(0.75, 0.25),
    at(0.25, 0.75),
    at(0.75, 0.75),
  ];
}

/**
 * Warns where another node's filled shape, drawn after a run of text,
 * hides it: a later node draws over an earlier one, so a diagram added
 * after its title covers the title wherever they meet. A letter counts
 * as hidden when most of its sample points lie under the fill.
 *
 * Only fills whose bounds meet the text's are tested, and only at the
 * letters their bounds meet, so a scene of thousands of polygons costs a
 * few box comparisons per polygon. Returns the pairs it warned of, as
 * "shape node>text node".
 */
function lintCovered(
  marks: readonly Mark[],
  bounds: readonly Box[],
  runs: readonly TextRun[],
  opaque: Opaque,
  issues: Issue[],
): Set<string> {
  const pairs = new Set<string>();
  const fills = opaque.indices;
  const regions = opaque.regions;
  if (fills.length === 0) {
    return pairs;
  }
  for (const run of runs) {
    const last = run.glyphs.at(-1)!;
    const over = new Map<string, number[]>();
    for (const i of fills) {
      const m = marks[i]!;
      if (
        i > last &&
        m.node !== run.node &&
        intersects(bounds[i]!, run.box) &&
        regions.of(i) !== null
      ) {
        const list = over.get(m.node);
        if (list === undefined) {
          over.set(m.node, [i]);
        } else {
          list.push(i);
        }
      }
    }
    for (const [node, shapes] of over) {
      let hidden = 0;
      for (const g of run.glyphs) {
        const near = regions.near(shapes, bounds[g]!);
        if (near.length === 0) {
          continue;
        }
        const under = glyphSamples(bounds[g]!).filter(([x, y]) =>
          regions.cover(near, x, y),
        ).length;
        if (under >= 3) {
          hidden++;
        }
      }
      if (hidden === 0) {
        continue;
      }
      const total = run.glyphs.length;
      pairs.add(`${node}>${run.node}`);
      issues.push({
        severity: "warning",
        node: run.node,
        message: `its text "${quote(run)}" is hidden under "${node}", which is drawn after it (${hidden === total ? `all ${total}` : `${hidden} of ${total}`} letters covered); move them apart, or draw the text later: add it after "${node}" or give it a higher "z"${meantClause(node)}`,
        measure: {
          subject: `under ${node} ${run.key}`,
          excess: hidden / total,
        },
      });
    }
  }
  return pairs;
}

/**
 * The pairs of nodes one sits "on" the other, a rider and its mount, a
 * child and the shoulder it sits on, as "a>b" both ways. Each is meant
 * to cover part of the other, a rider's legs down its mount's side, or
 * a child behind the head of the one carrying it, so neither is hidden
 * by the other.
 */
function mounted(scene: Scene): Set<string> {
  const out = new Set<string>();
  for (const node of scene.nodes) {
    for (const place of placesOf(node)) {
      if (
        typeof place === "object" &&
        place !== null &&
        "on" in place &&
        typeof place.on === "string"
      ) {
        const other = splitPart(place.on).node;
        out.add(`${node.id}>${other}`);
        out.add(`${other}>${node.id}`);
      }
    }
  }
  return out;
}

/**
 * As a share of a node's outline: how much of it a later node's fill
 * must cover for the node to count as hidden. Less is an overlap, which
 * a figure often wants, a badge on a corner or one card over the next;
 * more and the drawing is lost, which no figure wants.
 */
const HIDDEN = 0.5;

/** A fill no wider and no taller than this is a dot or a head, a mark. */
const SPOT = 0.3;

/**
 * Warns where another node's filled shape, drawn after a drawing, hides
 * most of it: a dog drawn before the box that lands on it, a person
 * under a panel added later. Text under a fill has its own warning;
 * this is the rest of a drawing, which a reader cannot know is there.
 *
 * A drawing is measured by the outlines of its shapes, its closed and
 * its filled paths, since an outline that shows is a shape that reads,
 * even with a smaller shape over its middle. Open lines are left out:
 * an edge drawn into the nodes it joins, under their fills, is meant to
 * run beneath them. A backdrop is ground and is meant to lie under
 * things, and a layout's own drawing, a Staircase's treads or a Group's
 * panel, under the nodes it holds. A dot over a dot is a crowded plot,
 * as darts land on darts, not a drawing hidden, so a cover no larger
 * than SPOT hides nothing here. A node whose text the same cover
 * already hides is warned of once, for its text.
 */
function lintHidden(
  marks: readonly Mark[],
  bounds: readonly Box[],
  opaque: Opaque,
  covered: ReadonlySet<string>,
  arranged: ReadonlyMap<string, readonly string[]>,
  backdrops: ReadonlySet<string>,
  together: ReadonlySet<string>,
  issues: Issue[],
): void {
  const fills = opaque.indices;
  if (fills.length === 0) {
    return;
  }
  const shapes = new Map<string, number[]>();
  marks.forEach((m, i) => {
    if (
      m.glyph === undefined &&
      shows(m) &&
      ((m.fill !== null && m.fill[3] > 0) || m.path.some((s) => s.closed))
    ) {
      const list = shapes.get(m.node);
      if (list === undefined) {
        shapes.set(m.node, [i]);
      } else {
        list.push(i);
      }
    }
  });
  const members = (id: string): string[] =>
    (arranged.get(id) ?? []).flatMap((m) => [m, ...members(m)]);
  for (const [node, own] of shapes) {
    if (backdrops.has(node)) {
      continue;
    }
    const box = own.reduce((b, i) => union(b, bounds[i]!), EMPTY_BOX);
    const held = new Set(members(node));
    const covers = fills.filter((j) => {
      const m = marks[j]!;
      const b = bounds[j]!;
      return (
        j > own[0]! &&
        m.node !== node &&
        !held.has(m.node) &&
        !together.has(`${m.node}>${node}`) &&
        (boxWidth(b) > SPOT || boxHeight(b) > SPOT) &&
        intersects(b, box)
      );
    });
    if (covers.length === 0) {
      continue;
    }
    let total = 0;
    const under = new Map<number, number>();
    for (const i of own) {
      for (const [x, y] of outlinePoints(marks[i]!, 64)) {
        if (!visible(marks[i]!, x, y)) {
          continue;
        }
        total++;
        const j = covers.find(
          (k) =>
            k > i &&
            x >= bounds[k]!.x0 &&
            x <= bounds[k]!.x1 &&
            y >= bounds[k]!.y0 &&
            y <= bounds[k]!.y1 &&
            opaque.regions.of(k) !== null &&
            contains(opaque.regions.of(k)!, x, y),
        );
        if (j !== undefined) {
          under.set(j, (under.get(j) ?? 0) + 1);
        }
      }
    }
    const hidden = [...under.values()].reduce((a, b) => a + b, 0);
    if (total === 0 || hidden < HIDDEN * total) {
      continue;
    }
    // The nodes whose shapes hide it, the one that hides the most first,
    // named by that shape, since a node may draw many.
    const byNode = new Map<
      string,
      { most: number; count: number; n: number }
    >();
    for (const [j, count] of under) {
      const id = marks[j]!.node;
      const was = byNode.get(id);
      byNode.set(id, {
        most: was === undefined || count > was.count ? j : was.most,
        count: Math.max(count, was?.count ?? 0),
        n: (was?.n ?? 0) + count,
      });
    }
    const nodes = [...byNode].sort((a, b) => b[1].n - a[1].n);
    const [first, { most }] = nodes[0]!;
    if (covered.has(`${first}>${node}`)) {
      continue;
    }
    const named = elementKeys(marks[most]!).at(-1);
    const hiders = [
      `"${first}"${named === undefined ? "" : ` (its "${named}")`}`,
      ...nodes.slice(1).map(([id]) => `"${id}"`),
    ];
    const listed =
      hiders.length === 1
        ? hiders[0]!
        : `${hiders.slice(0, -1).join(", ")} and ${hiders.at(-1)!}`;
    issues.push({
      severity: "warning",
      node,
      message: `its drawing is hidden under ${listed}, drawn after it: ${Math.round((100 * hidden) / total)}% of its outline is covered; move them apart, or draw it later: add it after ${hiders.length === 1 ? `"${first}"` : "them"} or give it a higher "z"${meantClause(first)}`,
      measure: {
        subject: `hidden under ${first}`,
        excess: hidden / total,
      },
    });
  }
}

/**
 * Checks the nodes that declare a container with "within": each must
 * stay inside the container's area, the paint of its filled and closed
 * shapes, and two nodes within the same container must not overlap. It
 * tests sampled points of each node's drawing against the shapes, so an
 * irregular outline, a cell's membrane, holds what it holds exactly.
 * Stroke width is not counted: an outline drawn on the container's edge
 * is inside it.
 */
function lintWithin(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  regions: Regions,
  infos: ReadonlyMap<string, NodeInfo>,
  issues: Issue[],
): void {
  const contained = scene.nodes.filter(
    (n) =>
      n.within !== undefined &&
      n.within !== n.id &&
      infos.has(n.id) &&
      infos.has(n.within),
  );
  if (contained.length === 0) {
    return;
  }
  const visible = new Map<string, number[]>();
  marks.forEach((m, i) => {
    if (shows(m)) {
      const list = visible.get(m.node);
      if (list === undefined) {
        visible.set(m.node, [i]);
      } else {
        list.push(i);
      }
    }
  });
  const areas = new Map<string, number[]>();
  const areaOf = (id: string): number[] => {
    let area = areas.get(id);
    if (area === undefined) {
      area = (visible.get(id) ?? []).filter(
        (i) => marks[i]!.glyph === undefined && regions.of(i) !== null,
      );
      areas.set(id, area);
    }
    return area;
  };
  const drawn = (id: string): Box =>
    (visible.get(id) ?? []).reduce((b, i) => union(b, bounds[i]!), EMPTY_BOX);
  // Points along everything a node draws; text by points in its letters.
  const drawing = (id: string): [number, number][] =>
    (visible.get(id) ?? []).flatMap((i) =>
      marks[i]!.glyph === undefined
        ? outlinePoints(marks[i]!, 200)
        : glyphSamples(bounds[i]!),
    );

  const byContainer = new Map<string, string[]>();
  for (const node of contained) {
    const container = node.within!;
    const area = areaOf(container);
    const own = visible.get(node.id) ?? [];
    if (own.length === 0) {
      continue;
    }
    const siblings = byContainer.get(container);
    if (siblings === undefined) {
      byContainer.set(container, [node.id]);
    } else {
      siblings.push(node.id);
    }
    if (area.length === 0) {
      issues.push({
        severity: "warning",
        node: node.id,
        message: `is declared within "${container}", but "${container}" draws no filled or closed shape to hold it, so nothing is checked; name the node whose shape it sits inside`,
      });
      continue;
    }
    // Only the container's shapes that reach the node can hold its
    // points; how far a point strays is measured against them all.
    const reach = regions.near(area, drawn(node.id));
    const out: [number, number, number][] = [];
    for (const [x, y] of drawing(node.id)) {
      if (regions.cover(reach, x, y)) {
        continue;
      }
      const gap = regions.gap(area, x, y);
      if (gap > TOUCH) {
        out.push([x, y, gap]);
      }
    }
    if (out.length === 0) {
      continue;
    }
    const depth = Math.max(...out.map((p) => p[2]));
    const box = drawn(node.id);
    const dx =
      out.reduce((s, p) => s + p[0], 0) / out.length - (box.x0 + box.x1) / 2;
    const dy =
      out.reduce((s, p) => s + p[1], 0) / out.length - (box.y0 + box.y1) / 2;
    // Where the stray points gather, seen from the node's middle: a
    // side, or a corner when they lean about as far both ways.
    const lean = Math.max(Math.abs(dx), Math.abs(dy)) * 0.5;
    const side =
      [
        Math.abs(dy) >= lean ? (dy < 0 ? "bottom" : "top") : "",
        Math.abs(dx) >= lean ? (dx < 0 ? "left" : "right") : "",
      ]
        .filter((s) => s !== "")
        .join(" ") || "edge";
    issues.push({
      severity: "warning",
      node: node.id,
      message: `pokes ${round(depth)} out of "${container}" at its ${side}, though it is declared within it; move it inside or make it smaller`,
      measure: { subject: `within ${container}`, excess: depth },
    });
  }

  // Two parts in one container overlap where either's outline enters
  // the other's area; a part wholly inside another has its whole
  // outline there. A part with no area of its own offers its drawing.
  for (const [container, ids] of byContainer) {
    const outline = new Map<string, [number, number][]>();
    const outlineOf = (id: string) => {
      let pts = outline.get(id);
      if (pts === undefined) {
        const area = areaOf(id);
        pts =
          area.length === 0
            ? drawing(id)
            : area.flatMap((i) => outlinePoints(marks[i]!, 200));
        outline.set(id, pts);
      }
      return pts;
    };
    for (let a = 0; a < ids.length; a++) {
      for (let b = a + 1; b < ids.length; b++) {
        const [one, two] = [ids[a]!, ids[b]!];
        const meet = overlapBox(drawn(one), drawn(two));
        if (meet === null) {
          continue;
        }
        let depth = 0;
        for (const [from, into] of [
          [one, two],
          [two, one],
        ] as const) {
          const area = regions.near(areaOf(into), meet);
          for (const [x, y] of outlineOf(from)) {
            if (x >= meet.x0 && x <= meet.x1 && y >= meet.y0 && y <= meet.y1) {
              depth = Math.max(depth, regions.depth(area, x, y));
            }
          }
        }
        if (depth > TOUCH) {
          issues.push({
            severity: "warning",
            node: one,
            message: `overlaps "${two}" by ${round(depth)}, though both are declared within "${container}"; move them apart`,
            measure: { subject: `overlap ${two}`, excess: depth },
          });
        }
      }
    }
  }
}

/**
 * Warns where a node placed {"inside": X} is drawn past X's box: a grid
 * of boxes taller than the box it was put in. The placement already
 * says the node belongs inside, so this needs no opt-in. A layout
 * draws nothing itself, so it is measured by what its items draw. An
 * offset moves a node on purpose, as a badge hangs over a corner, so a
 * node placed with one is left alone, and so is text the overflow check
 * has already warned of.
 */
function lintInside(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  infos: ReadonlyMap<string, NodeInfo>,
  arranged: ReadonlyMap<string, readonly string[]>,
  overflowed: ReadonlySet<string>,
  issues: Issue[],
): void {
  const own = new Map<string, Box>();
  marks.forEach((m, i) => {
    if (shows(m)) {
      own.set(m.node, union(own.get(m.node) ?? EMPTY_BOX, bounds[i]!));
    }
  });
  // Layouts nest, but never in a cycle: a node belongs to one layout.
  const drawn = (id: string): Box =>
    (arranged.get(id) ?? []).reduce(
      (b, item) => union(b, drawn(item)),
      own.get(id) ?? EMPTY_BOX,
    );
  for (const node of scene.nodes) {
    for (const place of placesOf(node)) {
      if (!("inside" in place) || place.offset !== undefined) {
        continue;
      }
      const target = place.inside;
      const dot = target.indexOf(".");
      const info = infos.get(dot < 0 ? target : target.slice(0, dot));
      const holder = dot < 0 ? info?.box : info?.parts[target.slice(dot + 1)];
      const box = drawn(node.id);
      if (
        holder === undefined ||
        isEmpty(box) ||
        !infos.has(node.id) ||
        overflowed.has(`${node.id}>${target}`)
      ) {
        continue;
      }
      const sides = (
        [
          ["top", box.y1 - holder.y1],
          ["bottom", holder.y0 - box.y0],
          ["left", holder.x0 - box.x0],
          ["right", box.x1 - holder.x1],
        ] as const
      ).filter(([, over]) => over > TOUCH);
      if (sides.length === 0) {
        continue;
      }
      const past = sides
        .map(([side, over]) => `${round(over)} past its ${side}`)
        .join(" and ");
      const wide = sides.some(([side]) => side === "left" || side === "right");
      const tall = sides.some(([side]) => side === "top" || side === "bottom");
      const room =
        wide && tall ? "width and height" : wide ? "width" : "height";
      issues.push({
        severity: "warning",
        node: node.id,
        message: `is placed inside "${target}" but is drawn ${past}; give "${target}" more ${room}, or make what is inside it smaller: a layout with fewer rows or columns, or smaller gaps`,
        measure: {
          subject: `inside ${target}`,
          excess: Math.max(...sides.map(([, over]) => over)),
        },
      });
    }
  }
}

/**
 * How much of an element's own width or height may lie past the box it
 * sits in before it reads as its own overhang, a tab or a badge, rather
 * than an element made too large for its box.
 */
const SLIVER = 1 / 3;

/**
 * Whether a shape running past the box it sits in, on these sides, has
 * outgrown it rather than being drawn over its edge on purpose. Past
 * one side, unless what lies past it lies in another box beside, as a
 * piano's black key straddles two white ones. Past two opposite sides,
 * as a chip wider than its panel, unless it is a rim along the box's
 * edge, as a lid wider than its can: thin across the other way, or
 * reaching the box's edge there. Past two sides at a corner it is a
 * badge hung there, and past three it is a layer of its own over the
 * box, as water in a jar over the towel inside it.
 */
function outgrown(
  sides: readonly string[],
  e: Box,
  b: Box,
  boxed: (x: number, y: number) => boolean,
): boolean {
  if (sides.length === 1) {
    const side = sides[0]!;
    const x =
      side === "left"
        ? (e.x0 + b.x0) / 2
        : side === "right"
          ? (e.x1 + b.x1) / 2
          : (e.x0 + e.x1) / 2;
    const y =
      side === "bottom"
        ? (e.y0 + b.y0) / 2
        : side === "top"
          ? (e.y1 + b.y1) / 2
          : (e.y0 + e.y1) / 2;
    return !boxed(x, y);
  }
  if (sides.length !== 2) {
    return false;
  }
  const across = sides.includes("left") && sides.includes("right");
  const up = sides.includes("top") && sides.includes("bottom");
  if (!across && !up) {
    return false;
  }
  // The other way: how thick it is, and whether it keeps off the edges.
  const [lo, hi, blo, bhi] = across
    ? [e.y0, e.y1, b.y0, b.y1]
    : [e.x0, e.x1, b.x0, b.x1];
  return hi - lo >= 0.25 * (bhi - blo) && lo > blo + TOUCH && hi < bhi - TOUCH;
}

/**
 * Warns where a component's shape runs out of a box of its own drawing
 * it sits in: a chip wider than its panel, a bar past its track. Both
 * are boxes, closed and filled shapes that fill their bounding boxes,
 * not turned, since an organic drawing's parts overlap their outlines
 * on purpose, an ear over a head's edge. The shape is drawn after its
 * box and has its middle and most of its area inside it, and it
 * reaches out by a sliver, less than SLIVER of its own size each way:
 * a tab or a badge hung on an edge reaches out by half itself or more,
 * on purpose, as a marker centered on a thin bar does both ways. Text
 * has the overflow check, and nodes in nodes have "within" and
 * "inside".
 */
function lintOwnOverflow(
  marks: readonly Mark[],
  bounds: readonly Box[],
  regions: Regions,
  backdrops: ReadonlySet<string>,
  infos: ReadonlyMap<string, NodeInfo>,
  library: Library | undefined,
  issues: Issue[],
): void {
  const boxes = new Map<string, number[]>();
  const rectLike = (i: number): boolean => {
    const m = marks[i]!;
    const b = bounds[i]!;
    if (
      Math.abs(m.matrix[1]) > 1e-9 ||
      Math.abs(m.matrix[2]) > 1e-9 ||
      m.path.length !== 1 ||
      boxWidth(b) < TOUCH ||
      boxHeight(b) < TOUCH
    ) {
      return false;
    }
    const ring = regions.of(i)?.rings[0];
    if (ring === undefined) {
      return false;
    }
    let twice = 0;
    for (let k = 0; k + 3 < ring.length; k += 2) {
      twice += ring[k]! * ring[k + 3]! - ring[k + 2]! * ring[k + 1]!;
    }
    const n = ring.length;
    twice += ring[n - 2]! * ring[1]! - ring[0]! * ring[n - 1]!;
    return Math.abs(twice) / 2 >= 0.85 * boxWidth(b) * boxHeight(b);
  };
  for (const i of containers(marks)) {
    const m = marks[i]!;
    if (!backdrops.has(m.node) && rectLike(i)) {
      const list = boxes.get(m.node);
      if (list === undefined) {
        boxes.set(m.node, [i]);
      } else {
        list.push(i);
      }
    }
  }
  const area = (b: Box) => boxWidth(b) * boxHeight(b);
  const reported = new Set<string>();
  for (const [node, own] of boxes) {
    for (const j of own) {
      const e = bounds[j]!;
      const cx = (e.x0 + e.x1) / 2;
      const cy = (e.y0 + e.y1) / 2;
      // The smallest box drawn before it that holds its middle.
      let holder: number | undefined;
      for (const i of own) {
        const b = bounds[i]!;
        if (
          i < j &&
          area(b) > area(e) &&
          cx > b.x0 &&
          cx < b.x1 &&
          cy > b.y0 &&
          cy < b.y1 &&
          (holder === undefined || area(b) < area(bounds[holder]!))
        ) {
          holder = i;
        }
      }
      if (holder === undefined) {
        continue;
      }
      const b = bounds[holder]!;
      const shared = overlapBox(b, e);
      if (shared === null || area(shared) < 0.5 * area(e)) {
        continue;
      }
      const past = {
        left: b.x0 - e.x0,
        right: e.x1 - b.x1,
        bottom: b.y0 - e.y0,
        top: e.y1 - b.y1,
      };
      const across = Math.max(past.left, 0) + Math.max(past.right, 0);
      const up = Math.max(past.bottom, 0) + Math.max(past.top, 0);
      const sides = Object.entries<number>(past).filter(
        ([side, over]) =>
          over > TOUCH &&
          (side === "left" || side === "right"
            ? across < SLIVER * boxWidth(e)
            : up < SLIVER * boxHeight(e)),
      );
      const shape = marks[j]!;
      const name = elementKeys(shape).join(".");
      const box = elementKeys(marks[holder]!).join(".");
      if (
        sides.length === 0 ||
        name === "" ||
        name === box ||
        reported.has(`${node}/${name}`) ||
        !outgrown(
          sides.map(([side]) => side),
          e,
          b,
          (x, y) =>
            own.some((k) => {
              const kb = bounds[k]!;
              return (
                k !== holder &&
                k < j &&
                x > kb.x0 &&
                x < kb.x1 &&
                y > kb.y0 &&
                y < kb.y1
              );
            }),
        )
      ) {
        continue;
      }
      reported.add(`${node}/${name}`);
      const most = Math.max(...sides.map(([, over]) => over));
      issues.push({
        severity: "warning",
        node,
        message: `its "${name}" runs ${sides.map(([side, over]) => `${round(over)} past the ${side}`).join(" and ")} of ${box === "" ? "the box it sits in" : `its "${box}", the box it sits in`}; ${ownFix(infos.get(node)?.component, library, `make "${name}" smaller, or ${box === "" ? "its box" : `"${box}"`} larger, in its drawing`)}`,
        measure: { subject: `outgrows ${shape.key}`, excess: most },
      });
    }
  }
}

/**
 * Warns where an arrow is so short that its head is most of it: two
 * nodes a Connector joins set a quarter apart leave a lone arrowhead.
 * Arrows are found by their parts' keys, a shaft and a head side by
 * side, as every standard arrow draws them. The shaft that shows is the
 * shorter of its path and the run from its start to the head's tip less
 * the head, since a head longer than its arrow turns the shaft back on
 * itself. A standard arrow's head shrinks to fit a short arrow, so this
 * speaks only when even its smallest head leaves no shaft, and how much
 * further apart it asks for the ends is what that head needs.
 */
function lintArrows(
  scene: Scene,
  marks: readonly Mark[],
  bounds: readonly Box[],
  issues: Issue[],
): void {
  const heads = new Map<string, number>();
  marks.forEach((m, i) => {
    if (m.key.endsWith("/head") && shows(m)) {
      heads.set(m.key.slice(0, -"/head".length), i);
    }
  });
  if (heads.size === 0) {
    return;
  }
  const reported = new Set<string>();
  for (const m of marks) {
    if (!m.key.endsWith("/shaft") || reported.has(m.node)) {
      continue;
    }
    const h = heads.get(m.key.slice(0, -"/shaft".length));
    const first = h === undefined ? undefined : marks[h]!.path[0]?.pts;
    const pts = strokeSamples(m);
    if (h === undefined || first === undefined || pts.length < 2) {
      continue;
    }
    const size = headLength(marks[h]!);
    const tip = apply(marks[h]!.matrix, first[0]!, first[1]!);
    let length = 0;
    for (let k = 1; k < pts.length; k++) {
      length += Math.hypot(
        pts[k]![0] - pts[k - 1]![0],
        pts[k]![1] - pts[k - 1]![1],
      );
    }
    const reach = Math.hypot(tip[0] - pts[0]![0], tip[1] - pts[0]![1]) - size;
    const shaft = Math.max(0, Math.min(length, reach));
    if (shaft > size - TOUCH) {
      continue;
    }
    reported.add(m.node);
    const node = scene.nodes.find((n) => n.id === m.node);
    const ends = endsOf(node);
    // Its ends are trimmed by its gap, so they must part by that too.
    const gap = node?.props?.gap;
    const trims = 2 * (typeof gap === "number" ? gap : 0.1);
    const between =
      ends.length === 2
        ? `between "${ends[0]}" and "${ends[1]}"`
        : "between its ends";
    issues.push({
      severity: "warning",
      node: m.node,
      message: `its shaft shows ${round(shaft)} beside a head ${round(size)} long, so it reads as ${shaft < 0.05 ? "a lone arrowhead" : "little more than its head"} ${between}; set them at least ${round(Math.max(size - reach, 0.05) + trims)} further apart, or leave the arrow out`,
      measure: { subject: "short arrow", excess: size - shaft },
    });
  }
}

/**
 * How long an arrowhead is from its tip, the first point it is drawn
 * from, to its base: the farthest any corner lies back along the line
 * from the corners' middle to the tip.
 */
function headLength(head: Mark): number {
  const corners: [number, number][] = [];
  for (const sub of head.path) {
    // The start, then each segment's end, six numbers on.
    for (let i = 0; i + 1 < sub.pts.length; i += 6) {
      corners.push([...apply(head.matrix, sub.pts[i]!, sub.pts[i + 1]!)]);
    }
  }
  const [tip] = corners;
  if (tip === undefined) {
    return 0;
  }
  const mx = corners.reduce((s, c) => s + c[0], 0) / corners.length;
  const my = corners.reduce((s, c) => s + c[1], 0) / corners.length;
  const d = Math.hypot(tip[0] - mx, tip[1] - my) || 1;
  const ux = (tip[0] - mx) / d;
  const uy = (tip[1] - my) / d;
  return Math.max(
    ...corners.map(([x, y]) => (tip[0] - x) * ux + (tip[1] - y) * uy),
  );
}

/**
 * The nodes an arrow joins: a Connector's named ends, or the nodes an
 * Arrow's "from" and "to" read. Either end may name none.
 */
function endsOf(node: SceneNode | undefined): string[] {
  const ends: string[] = [];
  for (const prop of ["from", "to"]) {
    const value = node?.props?.[prop];
    let named: string | undefined;
    if (typeof value === "string") {
      named = value.split(".")[0];
    } else if (isExpression(value)) {
      try {
        named = [...dependencies(parse(value.$)).nodes][0];
      } catch {
        named = undefined;
      }
    }
    if (named !== undefined && named !== node?.id) {
      ends.push(named);
    }
  }
  return ends;
}

/** Where two boxes meet, or null when they do not. */
function overlapBox(a: Box, b: Box): Box | null {
  const box = {
    x0: Math.max(a.x0, b.x0),
    y0: Math.max(a.y0, b.y0),
    x1: Math.min(a.x1, b.x1),
    y1: Math.min(a.y1, b.y1),
  };
  return isEmpty(box) ? null : box;
}

function round(v: number): number {
  return Math.round(v * 100) / 100;
}
