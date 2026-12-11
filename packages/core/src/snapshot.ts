/**
 * The snapshot: what Claude reads about the scene each turn.
 *
 * One line per node, props inline, placement in words, a coarse box so
 * Claude can reason about space, and never raw geometry. Then params,
 * the library, warnings, and what the viewer did since Claude last
 * looked. Dense and stable: the same scene always reads the same.
 */

import type {
  Box,
  Expression,
  Frame,
  Place,
  Scene,
  SceneNode,
  Vec,
} from "@vizmode/scene";
import {
  STANDARD_COMPONENTS,
  citationOf,
  formatIssue,
  inkBoxes,
  isCiteMark,
  isDerived,
  isExpression,
  isModuleName,
  isRingMark,
  offered,
  placesOf,
} from "@vizmode/scene";
import { lineCount, sourceHash } from "./library.ts";
import type { EditEntry, LibraryVersion, ViewerEvent } from "./session.ts";

export interface SnapshotInput {
  readonly scene: Scene;
  /**
   * The scene evaluated; absent when evaluating it failed, a fault in
   * VizMode, and then what only a drawing tells is read out as missing.
   */
  readonly frame: Frame | undefined;
  readonly beat: string | null;
  readonly beats: number;
  readonly library: LibraryVersion;
  readonly events: readonly ViewerEvent[];
  /** Beats replaced or removed, to date what the user did against them. */
  readonly edits?: readonly EditEntry[];
  /**
   * Whether to give what is the same on every readout in full: every
   * standard component by name, the steps, and how to read a box. A
   * conversation needs them once for a story, on the first readout it
   * gets of it (#157); every other readout says where they are.
   */
  readonly full?: boolean;
  /**
   * Parts of the readout to fail on purpose, by name (READOUT_PARTS):
   * for the tests that prove each part is built on its own. Never set
   * outside tests.
   */
  readonly faults?: readonly string[];
}

/**
 * What stands in the readout for a part of it that could not be built.
 * A readout answers a beat already committed, so a failure in it is
 * VizMode's, and must never read as the beat's.
 */
export const UNREADABLE =
  "could not be read out, a fault in VizMode and not in any beat";

/**
 * The parts of the readout built here, each on its own, as faults name
 * them; a node's own line is `node <id>`.
 */
export const READOUT_PARTS = [
  "drawing",
  "scene",
  "library",
  "params",
  "camera",
  "focus",
  "nodes",
  "earlier scenes",
  "issues",
  "the viewer",
] as const;

/** The parts a readout says it could not build, by the names it gives them. */
export function unreadParts(readout: string): string[] {
  return readout
    .split("\n")
    .filter((line) => line.endsWith(UNREADABLE))
    .map((line) => line.slice(0, -UNREADABLE.length).trim().replace(/:$/, ""));
}

/**
 * One part of a readout, which `faults` may name to fail on purpose: a
 * part that throws gives the one line saying it could not be read out,
 * and the rest of the readout goes on.
 */
export function readoutPart(
  name: string,
  faults: readonly string[] | undefined,
  build: () => readonly string[],
  indent = "",
): readonly string[] {
  try {
    if (faults?.includes(name) === true) {
      throw new Error(`a fault made on purpose in ${name}`);
    }
    return build();
  } catch {
    return [`${indent}${name}: ${UNREADABLE}`];
  }
}

/** The steps a beat's script takes, as a full readout names them. */
const STEPS_LINE =
  "steps: say, add, set, remove, animate, camera, focus, pulse, flow, play, shake, flash (scene_library lists every component's props)";

/**
 * The standard components as a readout gives them: every name, or, on a
 * readout after the first a conversation got of the story, how many and
 * where they are listed, which is most of what a full readout repeats.
 */
export function standardLine(full: boolean): string {
  const names = offered(STANDARD_COMPONENTS);
  return full
    ? `standard: ${names.join(", ")}`
    : `standard: ${names.length} components, as listed before (scene_library lists them)`;
}

/**
 * The nodes of earlier scenes that are not on screen, each under the
 * latest scene that ended with it, which is where a carry takes it
 * from: `intro: glass, tag · abstract: abs`.
 */
function earlierScenes(scene: Scene): string {
  const here = new Set(scene.nodes.map((n) => n.id));
  const taken = new Set<string>();
  const out: string[] = [];
  for (const past of [...(scene.past ?? [])].reverse()) {
    const ids = past.nodes
      .map((n) => n.id)
      .filter((id) => !here.has(id) && !taken.has(id));
    for (const id of ids) {
      taken.add(id);
    }
    if (ids.length > 0) {
      out.unshift(`${past.name}: ${ids.join(", ")}`);
    }
  }
  return out.join(" · ");
}

/** How many of the dropped params the scene line names before "and N more". */
const DROPPED_NAMED = 6;

/**
 * What the scene line says of the params the scene dropped as it
 * opened, briefly: a few names, and how many more.
 */
function droppedLine(dropped: readonly string[]): string {
  if (dropped.length === 0) {
    return "";
  }
  const named = dropped.slice(0, DROPPED_NAMED).join(", ");
  const more = dropped.length - DROPPED_NAMED;
  return ` · dropped as it opened, read by nothing here: ${named}${more > 0 ? ` and ${more} more` : ""} (declare one to use it again)`;
}

/**
 * The readout, each part built on its own (readoutPart), so a part that
 * fails reads as one line saying so and the rest still shows.
 */
export function snapshot(s: SnapshotInput): string {
  const part = (name: string, build: () => readonly string[]) =>
    readoutPart(name, s.faults, build);
  const frame = s.frame;
  const drawn = (): Frame => {
    if (frame === undefined) {
      throw new Error("the scene was not evaluated");
    }
    return frame;
  };
  // The params this scene dropped as it opened (#178), but one the
  // drawing reads after all, through a component's formula, say.
  const dropped = (s.scene.dropped ?? []).filter(
    (name) => frame?.paramsRead.has(name) !== true,
  );
  return [
    ...part("scene", () => [
      s.beat === null
        ? "empty session: no beats yet"
        : `scene "${s.scene.name}" after ${s.beat} (${s.beats} beat${s.beats === 1 ? "" : "s"})${droppedLine(dropped)}`,
    ]),
    ...part("library", () => {
      const names = Object.keys(s.library.sources);
      // Each with a mark of its source and its length, so a copy the
      // author holds can be seen to differ, and a part of it read by
      // its lines (scene_library).
      const marked = (n: string) => {
        const src = s.library.sources[n]!;
        const lines = lineCount(src);
        return `${n} ${sourceHash(src)} (${lines} line${lines === 1 ? "" : "s"})`;
      };
      const own = names.filter((n) => !isModuleName(n)).map(marked);
      const shared = names.filter(isModuleName).map(marked);
      return [
        `library v${s.library.version}: ${own.length > 0 ? own.join(", ") : "none of its own"}${shared.length > 0 ? ` · modules: ${shared.join(", ")}` : ""} · ${standardLine(s.full === true)}`,
      ];
    }),
    // Named here too, so a conversation holding an older tool description
    // still learns what a newer server offers.
    ...(s.full === true ? [STEPS_LINE] : []),
    // The scene evaluated, which where nodes are drawn and the issues
    // need: its absence is said once, here.
    ...(frame === undefined ? [`drawing: ${UNREADABLE}`] : []),
    ...part("params", () => {
      const params = Object.entries(s.scene.params).filter(
        ([name]) => !dropped.includes(name),
      );
      return params.length === 0
        ? []
        : [
            `params: ${params.map(([name, p]) => describeParam(name, p, frame)).join(" · ")}`,
          ];
    }),
    ...part("camera", () => {
      const cam = s.scene.camera;
      if (
        cam.focus === undefined &&
        cam.zoom === undefined &&
        cam.center === undefined
      ) {
        return [];
      }
      const v = drawn().view;
      return [
        `camera: ${cam.focus !== undefined ? `focus ${[cam.focus].flat().join(", ")} · ` : ""}center ${num(v.center[0])},${num(v.center[1])} · zoom ${num(v.zoom)}`,
      ];
    }),
    ...part("focus", () =>
      s.scene.focus === undefined
        ? []
        : [`focus: ${s.scene.focus.join(", ")} (everything else dimmed)`],
    ),
    ...part("nodes", () => {
      if (s.scene.nodes.length === 0) {
        return [];
      }
      const width = Math.max(...s.scene.nodes.map((n) => n.id.length));
      return [
        s.full === true
          ? "nodes (in draw order; boxes are x0,y0..x1,y1 in a 16×9 frame centered on 0,0):"
          : "nodes (in draw order):",
        // A node that cannot be described leaves the others their lines.
        ...s.scene.nodes.flatMap((node) =>
          readoutPart(
            `node ${node.id}`,
            s.faults,
            () => [`  ${node.id.padEnd(width)}  ${describeNode(node, frame)}`],
            "  ",
          ),
        ),
      ];
    }),
    ...part("earlier scenes", () => {
      const earlier = earlierScenes(s.scene);
      return earlier === ""
        ? []
        : [`earlier scenes, whose nodes "carry" can bring back: ${earlier}`];
    }),
    ...part("issues", () => {
      const warnings = (frame?.issues ?? []).map(
        (i) => `${i.severity}: ${formatIssue(i)}`,
      );
      return warnings.length === 0
        ? []
        : ["issues:", ...warnings.map((w) => `  ${w}`)];
    }),
    ...part("the viewer", () => {
      const events = describeEvents(s.events, s.edits);
      return events.length === 0
        ? []
        : [
            "the viewer, since you last looked:",
            ...events.map((e) => `  ${e}`),
          ];
    }),
  ].join("\n");
}

/** A param as the readout lists it: `k=3 (0..10, "speed")`. */
function describeParam(
  name: string,
  p: Scene["params"][string],
  frame: Frame | undefined,
): string {
  if (isDerived(p)) {
    // Its value now, and what it follows, which nothing sets.
    const v = frame?.derived?.[name];
    return `${name}=${v === undefined ? "?" : value(v)} (derived: ${p.$})`;
  }
  const extra: string[] = [];
  if (typeof p.integrate === "string") {
    // Its value is where it starts: the player integrates on from it.
    extra.push(`integrates ${p.integrate}`);
  }
  if (p.clock === true) {
    // Its value is where it starts: the player counts on from it.
    extra.push(
      p.rate === undefined || p.rate === 1
        ? "clock"
        : `clock at rate ${num(p.rate)}`,
    );
  }
  if (p.min !== undefined || p.max !== undefined) {
    extra.push(
      `${p.min === undefined ? "" : num(p.min)}..${p.max === undefined ? "" : num(p.max)}`,
    );
  }
  if (p.scrub === true) {
    // Its value is where the story stands: a control on it moves the
    // story rather than setting it.
    extra.push("scrubs the story");
  }
  if (p.relax !== undefined) {
    // Its value is where it was last left: it drains from there.
    extra.push(`relaxes to ${num(p.relax.to)} at ${num(p.relax.rate)}/s`);
  }
  if (p.label !== undefined) {
    extra.push(JSON.stringify(p.label));
  }
  return `${name}=${typeof p.value === "number" ? num(p.value) : String(p.value)}${extra.length > 0 ? ` (${extra.join(", ")})` : ""}`;
}

const inks = new WeakMap<Frame, Map<string, Box>>();

/**
 * How far, on some side, where a node is drawn must lie from its layout
 * box for the readout to give both: more than a line of text's leading,
 * so a Text, drawn a little inside its line, gives one box.
 */
const DRAWN_APART = 0.2;

/**
 * Each node's ink box in a frame (inkBoxes), less the citation badges
 * and rings drawn over nodes, which the checks do not see.
 */
function inkOf(frame: Frame): Map<string, Box> {
  let ink = inks.get(frame);
  if (ink === undefined) {
    ink = inkBoxes(frame.marks, (m) => !isCiteMark(m) && !isRingMark(m));
    inks.set(frame, ink);
  }
  return ink;
}

function describeNode(node: SceneNode, frame: Frame | undefined): string {
  const parts = [node.use];
  const props = Object.entries(node.props ?? {});
  if (props.length > 0) {
    parts.push(props.map(([k, v]) => `${k}:${value(v)}`).join(" "));
  }
  const places = placesOf(node).map(describePlace);
  if (places.length > 0) {
    parts.push(`· ${places.join(", ")}`);
  }
  const flags: string[] = [];
  if (node.orbit !== undefined) {
    flags.push(
      `orbit ${[node.orbit.yaw, node.orbit.pitch, node.orbit.zoom].filter((x) => x !== undefined).join("/")}`,
    );
  }
  if (node.drag !== undefined) {
    flags.push(
      `drag ${node.drag.param}${node.drag.anchor === undefined ? "" : ` by ${node.drag.anchor}`}`,
    );
  }
  if (node.click !== undefined) {
    const c = node.click;
    if (c.param !== undefined) {
      flags.push(
        `click ${c.param}${c.add !== undefined ? ` ${c.add < 0 ? "-" : "+"}${num(Math.abs(c.add))}` : c.set !== undefined ? ` = ${String(c.set)}` : c.toggle === true ? " toggles" : " restarts"}`,
      );
    }
    if (c.play !== undefined) {
      const notes = c.play === true ? undefined : c.play.notes;
      flags.push(
        notes === undefined
          ? "click plays"
          : `click plays ${(Array.isArray(notes) ? notes : [notes]).map(String).join("+")}`,
      );
    }
  }
  if (node.fixed === true) {
    flags.push("fixed");
  }
  if (node.versions !== undefined) {
    const each = node.versions.map((v) => {
      const set = Object.entries(v.params ?? {})
        .map(([k, x]) => `${k} ${value(x)}`)
        .join(", ");
      return set === "" ? v.name : `${v.name} (${set})`;
    });
    flags.push(`versions ${each.join(", ")}`);
  }
  if (node.within !== undefined) {
    flags.push(`within ${node.within}`);
  }
  if (node.backdrop === true) {
    flags.push("backdrop");
  }
  if (node.space !== undefined) {
    flags.push(`space ${node.space}`);
  }
  // A node's own link, or the one its component makes, as a Code
  // panel's to its file.
  const link = node.link ?? frame?.nodes.get(node.id)?.link;
  if (link !== undefined) {
    flags.push(`link ${link}`);
  }
  const cite = citationOf(node.cite, node.confidence);
  if (cite !== undefined) {
    flags.push(
      `${cite.sources.length === 0 ? "" : `cites ${cite.sources.join(", ")}, `}${cite.confidence}`,
    );
  }
  if (node.z !== undefined) {
    flags.push(`z ${node.z}`);
  }
  if (node.opacity !== undefined && node.opacity !== 1) {
    flags.push(`opacity ${value(node.opacity)}`);
  }
  if (node.rotate !== undefined && node.rotate !== 0) {
    flags.push(
      `rotate ${typeof node.rotate === "number" ? num(node.rotate) : value(node.rotate)}`,
    );
  }
  if (node.hidden !== undefined && node.hidden.length > 0) {
    flags.push(
      `removed ${node.hidden.map((part) => `${node.id}.${part}`).join(", ")}`,
    );
  }
  if (flags.length > 0) {
    parts.push(`· ${flags.join(", ")}`);
  }
  const info = frame?.nodes.get(node.id);
  if (frame === undefined) {
    parts.push("· where it is drawn could not be read out");
  } else if (info === undefined) {
    parts.push("· NOT DRAWN (see issues)");
  } else {
    // Its layout box, which placing and sizing go by, and where that
    // differs, where it is drawn, as the checks measure it against the
    // edges and the captions: bounds() wider than the drawing, or parts
    // at opacity 0 held in the box.
    const b = info.box;
    const ink = inkOf(frame).get(node.id);
    const corners = (q: Box) =>
      `${num(q.x0, 1)},${num(q.y0, 1)}..${num(q.x1, 1)},${num(q.y1, 1)}`;
    const apart =
      ink !== undefined &&
      Math.max(
        Math.abs(ink.x0 - b.x0),
        Math.abs(ink.y0 - b.y0),
        Math.abs(ink.x1 - b.x1),
        Math.abs(ink.y1 - b.y1),
      ) > DRAWN_APART;
    // A node that draws nothing, as a Tone, has no box to give.
    parts.push(
      b.x0 > b.x1
        ? "· draws nothing"
        : `· box ${corners(b)}${apart ? ` (drawn ${corners(ink)})` : ""}`,
    );
    if (info.sound !== undefined) {
      parts.push(
        `· sounds ${num(info.sound.freq, 1)} Hz${info.sound.pluck === true ? ", struck as its gain rises from 0" : ""}`,
      );
    }
    const named = Object.keys(info.parts);
    if (named.length > 0) {
      parts.push(`· parts ${named.join(", ")}`);
    }
  }
  return parts.join(" ");
}

function describePlace(p: Place): string {
  if ("beside" in p) {
    const side = p.side ?? "right";
    return `${side === "above" || side === "below" ? side : `${side} of`} ${p.beside}${p.gap !== undefined ? ` gap ${value(p.gap)}` : ""}${p.align !== undefined && p.align !== "center" ? ` align ${p.align}` : ""}${p.with !== undefined ? ` with ${p.with}` : ""}`;
  }
  if ("with" in p) {
    return `${p.align} aligned with ${p.with}${p.offset !== undefined ? ` +${value(p.offset)}` : ""}`;
  }
  const offset =
    "offset" in p && p.offset !== undefined ? ` offset ${point(p.offset)}` : "";
  if ("inside" in p) {
    return `inside ${p.inside} at ${p.at ?? "center"}${offset}`;
  }
  if ("at" in p) {
    return `at frame ${p.at}${offset}`;
  }
  if ("center" in p) {
    return `centered at ${point(p.center)}`;
  }
  if ("origin" in p) {
    const at = typeof p.origin === "string" ? p.origin : point(p.origin);
    return `origin at ${at}${offset}`;
  }
  if ("on" in p) {
    return `on ${p.on}${offset}`;
  }
  if ("width" in p) {
    return `width ${value(p.width)}`;
  }
  if ("height" in p) {
    return `height ${value(p.height)}`;
  }
  if ("scale" in p) {
    return `scale ${value(p.scale)}`;
  }
  if ("within" in p) {
    return `in ${p.within}`;
  }
  if ("fit" in p) {
    return "fit to the frame";
  }
  if ("fill" in p) {
    return "filling the frame";
  }
  if ("along" in p) {
    const path = typeof p.along === "string" ? p.along : p.along.join(" → ");
    return `along ${path} by ${p.param}${p.orient === true ? ", facing along" : ""}`;
  }
  return `same scale as ${p.sameScale}`;
}

/** A point of a relation, `x,y`, or `=…` when computed. */
function point(p: Vec | Expression): string {
  return isExpression(p) ? value(p) : `${num(p[0])},${num(p[1])}`;
}

/** A prop value, short: expressions as `=…`, long strings cut. */
function value(v: unknown): string {
  if (isExpression(v)) {
    return `=${v.$}`;
  }
  if (typeof v === "string") {
    return JSON.stringify(v.length > 60 ? `${v.slice(0, 57)}…` : v);
  }
  if (typeof v === "number") {
    return num(v);
  }
  if (Array.isArray(v)) {
    const items = v.map(value);
    return items.length > 6
      ? `[${items.slice(0, 6).join(",")},…${items.length} items]`
      : `[${items.join(",")}]`;
  }
  if (typeof v === "object" && v !== null) {
    return `{${Object.entries(v)
      .map(([k, x]) => `${k}:${value(x)}`)
      .join(" ")}}`;
  }
  return String(v);
}

/** How many notes the user played on a node the readout lists. */
const PLAYED_SHOWN = 12;

function num(v: number, digits = 3): string {
  return String(Number(v.toFixed(digits)));
}

/**
 * Collapses runs of the same param's drags into one line each. What the
 * user did on a beat that has since been replaced or removed says so,
 * because the beat it names is no longer the one they saw.
 */
export function describeEvents(
  events: readonly ViewerEvent[],
  edits: readonly EditEntry[] = [],
): string[] {
  const since = (e: ViewerEvent): string => {
    const edit = edits.find((x) => x.beat === e.beat && x.at > e.at);
    return edit === undefined
      ? ""
      : `before ${e.beat} was ${edit.kind === "replace" ? "replaced" : "removed"}`;
  };
  const on = (e: ViewerEvent, more = ""): string => {
    const s = since(e);
    return `(on ${e.beat}${more}${s === "" ? "" : `, ${s}`})`;
  };
  const after = (e: ViewerEvent): string => {
    const s = since(e);
    return s === "" ? "" : ` (${s})`;
  };
  const out: string[] = [];
  let i = 0;
  while (i < events.length) {
    const e = events[i]!;
    if (e.kind === "param" && e.param !== undefined) {
      let j = i;
      const first = e;
      let last = e;
      while (
        j + 1 < events.length &&
        events[j + 1]!.kind === "param" &&
        events[j + 1]!.param === e.param &&
        since(events[j + 1]!) === since(e)
      ) {
        j++;
        last = events[j]!;
      }
      const from = events
        .slice(0, i)
        .reverse()
        .find((x) => x.param === e.param)?.value;
      // A param that scrubs the story takes the story with it, so its
      // moves can end on another beat than they began on.
      const to = last.beat === first.beat ? "" : ` → ${last.beat}`;
      out.push(
        `set ${e.param} ${from !== undefined ? `${String(from)} → ` : ""}${String(last.value)} ${on(first, `${to}${j > i ? `, ${j - i + 1} moves` : ""}`)}`,
      );
      i = j + 1;
      continue;
    }
    if (
      e.kind === "click" &&
      e.node !== undefined &&
      e.param === undefined &&
      e.notes !== undefined
    ) {
      // A tune played on one node reads as one line, its notes in the
      // order played, the first dozen and then how many in all.
      let j = i;
      while (
        j + 1 < events.length &&
        events[j + 1]!.kind === "click" &&
        events[j + 1]!.node === e.node &&
        events[j + 1]!.param === undefined &&
        events[j + 1]!.notes !== undefined &&
        since(events[j + 1]!) === since(e)
      ) {
        j++;
      }
      const notes = events.slice(i, j + 1).map((x) => x.notes!);
      const shown =
        notes.length <= PLAYED_SHOWN
          ? notes.join(" ")
          : `${notes.slice(0, PLAYED_SHOWN).join(" ")} … (${notes.length} in all)`;
      out.push(`played ${shown} on ${e.node} ${on(e)}`);
      i = j + 1;
      continue;
    }
    if (e.kind === "click" && e.node !== undefined && e.param !== undefined) {
      // A run of clicks on one node, as a treadmill is worked, reads as
      // one line: how many, and where the last one left its param. A
      // click with no value restarted a clock, as a Button press does.
      let j = i;
      while (
        j + 1 < events.length &&
        events[j + 1]!.kind === "click" &&
        events[j + 1]!.node === e.node &&
        since(events[j + 1]!) === since(e)
      ) {
        j++;
      }
      const last = events[j]!;
      const times = j > i ? ` ${j - i + 1} times` : "";
      // A node that plays its own chord as it changes a param says so.
      const playing = last.notes === undefined ? "" : `, playing ${last.notes}`;
      out.push(
        last.value === undefined
          ? `pressed ${e.node}${times}, restarting ${e.param}${playing} ${on(e)}`
          : `clicked ${e.node}${times}, leaving ${e.param} at ${typeof last.value === "number" ? num(last.value) : String(last.value)}${playing} ${on(e)}`,
      );
      i = j + 1;
      continue;
    }
    switch (e.kind) {
      case "click":
        out.push(`clicked ${e.node ?? "the scene"} ${on(e)}`);
        break;
      case "replay":
        out.push(`replayed ${e.beat}${after(e)}`);
        break;
      case "seek":
        out.push(`went to ${e.beat}${after(e)}`);
        break;
      case "pause":
        out.push(`paused during ${e.beat}${after(e)}`);
        break;
      case "error":
        out.push(`error on ${e.beat}${after(e)}: ${e.message ?? "unknown"}`);
        break;
      case "play":
        // Claude told the user to watch and listen; a turn that played
        // in silence is worth saying, so it can tell them why.
        if (e.sound === "off") {
          out.push(
            `${e.beat} played without sound: ${e.message ?? "unknown why"}${after(e)}`,
          );
        }
        break;
      default:
        break;
    }
    i++;
  }
  return out;
}
