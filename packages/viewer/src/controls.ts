/**
 * The scene's controls, made interactive. A Slider or Toggle is drawn by
 * the scene like any node, and any node can be made draggable; here each
 * visible one gets an invisible, focusable element that takes the
 * pointer, the keyboard and assistive technology, and sets its param.
 *
 * A slider's pointer is projected onto its track. A dragged node's is
 * projected onto the path its handle traces as the param sweeps its
 * range, sampled when the drag starts, so a point dragged along a curve
 * stays on the curve whatever expression puts it there.
 */

import type {
  Control,
  DragHandle,
  NodeInfo,
  PlayFrame,
  Vec,
  View,
} from "@vizmode/scene";
import { apply, screenMatrix } from "@vizmode/scene";

export interface ControlActions {
  /** The param moved: the scene answers at once. */
  set(name: string, value: number | boolean): void;
  /** The param settled: the end of a drag, a key press, a flip. */
  commit(name: string, value: number | boolean): void;
  /**
   * Where a node's anchor would be, in scene space, for each value of a
   * param, at the moment on screen; null where it would not be drawn.
   */
  trace(
    node: string,
    anchor: string,
    param: string,
    values: readonly number[],
  ): (Vec | null)[];
}

/** A slider, a toggle, or a draggable node, as one kind of control. */
type Handle =
  | Control
  | (DragHandle & {
      readonly kind: "drag";
      readonly node: string;
      readonly fixed: boolean;
    });

interface Live {
  readonly el: HTMLDivElement;
  kind: Handle["kind"];
  control: Handle;
  view: View;
  width: number;
  /** For a drag: the path on screen, and the values along it. */
  path: { points: Vec[]; values: number[] } | null;
  /** For a drag: where the pointer grabbed, relative to the handle. */
  grab: Vec;
  /** The track's ends on screen, in client coordinates, for sliders. */
  start: Vec;
  end: Vec;
  dragging: boolean;
  last: number | boolean;
}

/** How far outside a control's box it still takes the pointer, in px. */
const PAD = 6;

/** The side of the square a drag handle takes the pointer in, in px. */
const HANDLE = 36;

/** Samples of a dragged node's path, across its param's range. */
const SAMPLES = 48;

export class SceneControls {
  readonly #host: HTMLElement;
  readonly #svg: SVGSVGElement;
  readonly #actions: ControlActions;
  readonly #live = new Map<string, Live>();

  constructor(host: HTMLElement, svg: SVGSVGElement, actions: ControlActions) {
    this.#host = host;
    this.#svg = svg;
    this.#actions = actions;
  }

  /** Follows the frame just drawn: controls that are visible take input. */
  update(frame: PlayFrame, width: number): void {
    const visible = new Set<string>();
    for (const m of frame.marks) {
      if (m.opacity > 0.5) {
        visible.add(m.node);
      }
    }
    const host = this.#host.getBoundingClientRect();
    const svg = this.#svg.getBoundingClientRect();
    const seen = new Set<string>();
    for (const [id, info] of frame.nodes) {
      const control: Handle | undefined =
        info.control ??
        (info.drag === undefined
          ? undefined
          : { ...info.drag, kind: "drag", node: id, fixed: info.fixed });
      if (control === undefined || !visible.has(id)) {
        continue;
      }
      seen.add(id);
      let live = this.#live.get(id);
      if (live !== undefined && live.kind !== control.kind) {
        live.el.remove();
        this.#live.delete(id);
        live = undefined;
      }
      if (live === undefined) {
        live = this.#create(control);
        this.#live.set(id, live);
      }
      live.control = control;
      live.view = frame.view;
      live.width = width;
      this.#place(live, info, frame.view, width, svg, host);
    }
    for (const [id, live] of this.#live) {
      if (!seen.has(id) && !live.dragging) {
        live.el.remove();
        this.#live.delete(id);
      }
    }
  }

  #place(
    live: Live,
    info: NodeInfo,
    view: View,
    width: number,
    svg: DOMRect,
    host: DOMRect,
  ): void {
    const m = screenMatrix(view, width, info.fixed);
    const c = live.control;
    const style = live.el.style;
    if (c.kind === "drag") {
      // A square around the handle: the node's box may be a whole plot.
      const p = apply(m, ...(info.anchors[c.anchor] ?? [0, 0]));
      style.left = `${svg.left - host.left + p[0] - HANDLE / 2}px`;
      style.top = `${svg.top - host.top + p[1] - HANDLE / 2}px`;
      style.width = `${HANDLE}px`;
      style.height = `${HANDLE}px`;
      live.start = [svg.left + p[0], svg.top + p[1]];
      this.#aria(live);
      return;
    }
    const b = info.box;
    const corners = [
      apply(m, b.x0, b.y0),
      apply(m, b.x1, b.y0),
      apply(m, b.x0, b.y1),
      apply(m, b.x1, b.y1),
    ];
    const xs = corners.map((p) => p[0]);
    const ys = corners.map((p) => p[1]);
    const left = svg.left - host.left + Math.min(...xs) - PAD;
    const top = svg.top - host.top + Math.min(...ys) - PAD;
    style.left = `${left}px`;
    style.top = `${top}px`;
    style.width = `${Math.max(...xs) - Math.min(...xs) + 2 * PAD}px`;
    style.height = `${Math.max(...ys) - Math.min(...ys) + 2 * PAD}px`;
    const start = info.anchors.start;
    const end = info.anchors.end;
    if (start !== undefined && end !== undefined) {
      const s = apply(m, start[0], start[1]);
      const e = apply(m, end[0], end[1]);
      live.start = [svg.left + s[0], svg.top + s[1]];
      live.end = [svg.left + e[0], svg.top + e[1]];
    }
    this.#aria(live);
  }

  #aria(live: Live): void {
    const c = live.control;
    live.el.setAttribute("aria-label", c.label);
    if (c.kind === "slider" || c.kind === "drag") {
      live.el.setAttribute("aria-valuemin", String(c.min));
      live.el.setAttribute("aria-valuemax", String(c.max));
      live.el.setAttribute("aria-valuenow", String(c.value));
    } else {
      live.el.setAttribute("aria-checked", String(c.value));
    }
  }

  #create(control: Handle): Live {
    const el = document.createElement("div");
    el.className =
      control.kind === "drag" ? "scene-control handle" : "scene-control";
    el.tabIndex = 0;
    el.setAttribute("role", control.kind === "toggle" ? "switch" : "slider");
    this.#host.appendChild(el);
    const live: Live = {
      el,
      kind: control.kind,
      control,
      view: { center: [0, 0], zoom: 1, rotate: 0 },
      width: 0,
      path: null,
      grab: [0, 0],
      start: [0, 0],
      end: [0, 0],
      dragging: false,
      last: control.value,
    };
    const send = (value: number | boolean, commit: boolean) => {
      live.last = value;
      this.#actions.set(live.control.param, value);
      if (commit) {
        this.#actions.commit(live.control.param, value);
      }
    };
    // Clicks on a control are the control's, never the scene's.
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      if (live.control.kind === "toggle") {
        send(!live.control.value, true);
      }
    });
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      if (live.control.kind === "toggle") {
        return;
      }
      e.preventDefault();
      el.focus();
      el.setPointerCapture(e.pointerId);
      live.dragging = true;
      if (live.control.kind === "drag") {
        // Grabbed where it is: the handle keeps its offset from the pointer.
        live.grab = [e.clientX - live.start[0], e.clientY - live.start[1]];
        live.path = this.#trace(live);
        el.classList.add("dragging");
        return;
      }
      send(this.#valueAt(live, e.clientX, e.clientY), false);
    });
    el.addEventListener("pointermove", (e) => {
      if (live.dragging) {
        send(this.#valueAt(live, e.clientX, e.clientY), false);
      }
    });
    const release = () => {
      el.classList.remove("dragging");
      if (live.dragging) {
        live.dragging = false;
        live.path = null;
        this.#actions.commit(live.control.param, live.last);
      }
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    el.addEventListener("keydown", (e) => {
      const c = live.control;
      if (c.kind === "toggle") {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          send(!c.value, true);
        }
        return;
      }
      const big = Math.max(c.step, (c.max - c.min) / 10);
      const next =
        e.key === "ArrowRight" || e.key === "ArrowUp"
          ? c.value + c.step
          : e.key === "ArrowLeft" || e.key === "ArrowDown"
            ? c.value - c.step
            : e.key === "PageUp"
              ? c.value + big
              : e.key === "PageDown"
                ? c.value - big
                : e.key === "Home"
                  ? c.min
                  : e.key === "End"
                    ? c.max
                    : null;
      if (next !== null) {
        e.preventDefault();
        send(snap(next, c.min, c.max, c.step), true);
      }
    });
    return live;
  }

  /** A dragged node's path on screen, across its param's range. */
  #trace(live: Live): { points: Vec[]; values: number[] } | null {
    const c = live.control;
    if (c.kind !== "drag") {
      return null;
    }
    const values = Array.from(
      { length: SAMPLES + 1 },
      (_, i) => c.min + ((c.max - c.min) * i) / SAMPLES,
    );
    const m = screenMatrix(live.view, live.width, c.fixed);
    const svg = this.#svg.getBoundingClientRect();
    const scene = this.#actions.trace(c.node, c.anchor, c.param, values);
    const points: Vec[] = [];
    const kept: number[] = [];
    scene.forEach((p, i) => {
      if (p !== null) {
        const s = apply(m, p[0], p[1]);
        points.push([svg.left + s[0], svg.top + s[1]]);
        kept.push(values[i]!);
      }
    });
    return points.length > 1 ? { points, values: kept } : null;
  }

  /** The value under a point: its projection onto the track, snapped to the step. */
  #valueAt(live: Live, x: number, y: number): number {
    const c = live.control;
    if (c.kind === "drag") {
      const path = live.path;
      if (path === null) {
        return c.value;
      }
      const v = nearestOnPath(path, x - live.grab[0], y - live.grab[1]);
      return snap(v, c.min, c.max, c.step);
    }
    if (c.kind !== "slider") {
      return 0;
    }
    const [sx, sy] = live.start;
    const dx = live.end[0] - sx;
    const dy = live.end[1] - sy;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : ((x - sx) * dx + (y - sy) * dy) / len2;
    return snap(c.min + t * (c.max - c.min), c.min, c.max, c.step);
  }
}

/**
 * The param value at the point of a sampled path nearest (x, y),
 * interpolated along the nearest segment.
 */
function nearestOnPath(
  path: { points: Vec[]; values: number[] },
  x: number,
  y: number,
): number {
  let best = Infinity;
  let value = path.values[0]!;
  for (let i = 0; i + 1 < path.points.length; i++) {
    const [ax, ay] = path.points[i]!;
    const [bx, by] = path.points[i + 1]!;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t =
      len2 === 0
        ? 0
        : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / len2));
    const d = (ax + dx * t - x) ** 2 + (ay + dy * t - y) ** 2;
    if (d < best) {
      best = d;
      value = path.values[i]! + (path.values[i + 1]! - path.values[i]!) * t;
    }
  }
  return value;
}

function snap(v: number, min: number, max: number, step: number): number {
  const stepped = min + Math.round((v - min) / step) * step;
  return Number(Math.min(max, Math.max(min, stepped)).toPrecision(12));
}
