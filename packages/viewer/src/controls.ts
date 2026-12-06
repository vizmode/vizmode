/**
 * The scene's controls, made interactive. A Slider or Toggle is drawn by
 * the scene like any node; here each visible one gets an invisible,
 * focusable element over its box that takes the pointer, the keyboard
 * and assistive technology, and sets the param it is bound to.
 */

import type { Control, NodeInfo, PlayFrame, Vec, View } from "@vizmode/scene";
import { apply, screenMatrix } from "@vizmode/scene";

export interface ControlActions {
  /** The param moved: the scene answers at once. */
  set(name: string, value: number | boolean): void;
  /** The param settled: the end of a drag, a key press, a flip. */
  commit(name: string, value: number | boolean): void;
}

interface Live {
  readonly el: HTMLDivElement;
  kind: Control["kind"];
  control: Control;
  /** The track's ends on screen, in client coordinates, for sliders. */
  start: Vec;
  end: Vec;
  dragging: boolean;
  last: number | boolean;
}

/** How far outside a control's box it still takes the pointer, in px. */
const PAD = 6;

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
      const control = info.control;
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
    const style = live.el.style;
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
    const c = live.control;
    live.el.setAttribute("aria-label", c.label);
    if (c.kind === "slider") {
      live.el.setAttribute("aria-valuemin", String(c.min));
      live.el.setAttribute("aria-valuemax", String(c.max));
      live.el.setAttribute("aria-valuenow", String(c.value));
    } else {
      live.el.setAttribute("aria-checked", String(c.value));
    }
  }

  #create(control: Control): Live {
    const el = document.createElement("div");
    el.className = "scene-control";
    el.tabIndex = 0;
    el.setAttribute("role", control.kind === "slider" ? "slider" : "switch");
    this.#host.appendChild(el);
    const live: Live = {
      el,
      kind: control.kind,
      control,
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
      if (live.control.kind !== "slider") {
        return;
      }
      e.preventDefault();
      el.focus();
      el.setPointerCapture(e.pointerId);
      live.dragging = true;
      send(this.#valueAt(live, e.clientX, e.clientY), false);
    });
    el.addEventListener("pointermove", (e) => {
      if (live.dragging) {
        send(this.#valueAt(live, e.clientX, e.clientY), false);
      }
    });
    const release = () => {
      if (live.dragging) {
        live.dragging = false;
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

  /** The value under a point: its projection onto the track, snapped to the step. */
  #valueAt(live: Live, x: number, y: number): number {
    const c = live.control;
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

function snap(v: number, min: number, max: number, step: number): number {
  const stepped = min + Math.round((v - min) / step) * step;
  return Number(Math.min(max, Math.max(min, stepped)).toPrecision(12));
}
