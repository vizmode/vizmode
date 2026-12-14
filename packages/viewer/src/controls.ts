/**
 * The scene's controls, made interactive. A Slider, Toggle or Button is
 * drawn by the scene like any node, and any node can be made draggable
 * or clickable; here each visible one gets an invisible, focusable
 * element that takes the pointer, the keyboard and assistive
 * technology, and sets its param.
 *
 * A slider's pointer is projected onto its track, and snaps to a named
 * stop it comes near. A dragged node's is projected onto the path its
 * handle traces as the param sweeps its range, sampled when the drag
 * starts, so a point dragged along a curve stays on the curve whatever
 * expression puts it there. A clickable node takes the pointer over
 * all it draws, and acts on the press, not the release, so a treadmill
 * worked by clicking answers at once.
 *
 * A node the user plays, as a Keyboard is, gets an element per key,
 * over the key's part: a note sounds as the key goes down and lets go
 * as it comes up, as on a piano. The keys of one node are one stop for
 * Tab, and the arrow keys walk them by pitch.
 */

import type {
  Box,
  Citation,
  ClickHandle,
  Control,
  DragHandle,
  Glide,
  NodeInfo,
  OrbitHandle,
  ParamHandle,
  PlayFrame,
  PlayKey,
  Vec,
  View,
  Voice,
} from "@vizmode/scene";
import { CITE_KEY, apply, screenMatrix, markBox, union } from "@vizmode/scene";

export interface ControlActions {
  /**
   * The param moved: the scene answers at once. `node` is the node
   * whose control moved it, if one did, which a param that scrubs the
   * story reaches only as far as that node stays on screen.
   */
  set(
    name: string,
    value: number | boolean,
    node?: string,
    glide?: Glide,
  ): void;
  /** The param settled: the end of a drag, a key press, a flip. */
  commit(name: string, value: number | boolean): void;
  /**
   * A control taken in hand, or let go: a pointer down on a slider, a
   * switch, a button or a dragged node, a drawing being turned, but not
   * on a key, an instrument played along with the story. While one is
   * in hand, the story holds (playback.ts's inHand).
   */
  hold?(inHand: boolean): void;
  /**
   * The value the user last set param `name` to, while it holds over
   * the script's: where a toggle thrown on a number param is headed.
   */
  held(name: string): number | boolean | undefined;
  /**
   * A node was clicked, or a Button pressed, setting its param to
   * `value`; a restarted clock has none, as it reads the time since.
   */
  press(
    node: string,
    param: string,
    value: number | boolean | null,
    notes?: string,
  ): void;
  /**
   * A key went down: it sounds now, and the function returned lets it
   * go. `held` is false for a press with no release to wait for, which
   * lets go by itself.
   */
  strike(key: PlayKey, voice: Voice, held: boolean): () => void;
  /** A key of a node the user plays was played: Claude hears of it. */
  played(node: string, key: PlayKey): void;
  /** A Slider landed on a value, and plays what it sounds there. */
  land(play: SliderPlay): void;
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

/** Only addresses a browser opens as pages; a scene links nowhere else. */
const WEB = /^https?:\/\//i;

/** What a Slider plays when it lands, as its control describes it. */
type SliderPlay = NonNullable<Extract<Control, { kind: "slider" }>["play"]>;

/** A key the user plays, with the voice its node plays in. */
interface KeyHandle extends PlayKey {
  readonly node: string;
  readonly voice: Voice;
}

/**
 * A slider, a toggle, a draggable node, something pressed (a Button,
 * or a clickable node), or a key played, as one kind of control.
 */
type Handle =
  | Exclude<Control, { kind: "button" }>
  | (DragHandle & {
      readonly kind: "drag";
      readonly node: string;
      readonly fixed: boolean;
    })
  | (ClickHandle & {
      readonly kind: "press";
      readonly node: string;
      /** A Button, which draws its own press, or a node clicked. */
      readonly button: boolean;
      /** What the press sounds too, for a node that also plays. */
      readonly sounds?: KeyHandle;
    })
  | (KeyHandle & { readonly kind: "key" });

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
  /**
   * Whether a pointer is down on it, from the press until it lifts:
   * the story holds meanwhile (ControlActions.hold).
   */
  gripped: boolean;
  last: number | boolean;
  /**
   * The value the control last set, until a frame shows it, so that two
   * presses between frames both count: a Button's or a clicked node's,
   * and a slider's or a dragged node's, whose keys step from it.
   */
  pending: number | boolean | null;
  /** For a key held down: what lets its note go. */
  release: (() => void) | null;
  /**
   * For a slider: the value it landed on, until a frame drawn with it
   * says what to play there.
   */
  landed: number | null;
}

/** How far outside a control's box it still takes the pointer, in px. */
const PAD = 6;

/** The least size of a badge's link, in pixels, to take a finger. */
const CITE_TARGET = 28;

/** The side of the square a drag handle takes the pointer in, in px. */
const HANDLE = 36;

/** Samples of a dragged node's path, across its param's range. */
const SAMPLES = 48;

/** How near a slider's stop the pointer must come to snap to it, in px. */
const SNAP = 10;

/**
 * What a node lets the user do with it, if anything, keyed apart so a
 * node may be both dragged and clicked: the drag handle sits on its
 * anchor, over the area that takes clicks.
 */
function handlesOf(id: string, info: NodeInfo): [string, Handle][] {
  const out: [string, Handle][] = [];
  const c = info.control;
  if (c?.kind === "button") {
    out.push([
      id,
      {
        kind: "press",
        node: id,
        button: true,
        param: c.param,
        does: "restart",
        value: 0,
        label: c.label,
      },
    ]);
  } else if (c !== undefined) {
    out.push([id, c]);
  } else if (info.drag !== undefined) {
    out.push([id, { ...info.drag, kind: "drag", node: id, fixed: info.fixed }]);
  }
  const play = info.play;
  const whole = play?.keys.length === 1 && play.keys[0]!.part === "";
  if (info.click !== undefined) {
    out.push([
      `${id}#click`,
      {
        ...info.click,
        kind: "press",
        node: id,
        button: false,
        // A node that changes a param and plays its own notes does both
        // at one press.
        ...(whole
          ? { sounds: { ...play.keys[0]!, node: id, voice: play.voice } }
          : {}),
      },
    ]);
  } else if (play !== undefined) {
    for (const key of play.keys) {
      out.push([
        `${id}#key:${key.part}`,
        { ...key, kind: "key", node: id, voice: play.voice },
      ]);
    }
  }
  return out;
}

export class SceneControls {
  readonly #host: HTMLElement;
  readonly #svg: SVGSVGElement;
  readonly #actions: ControlActions;
  readonly #live = new Map<string, Live>();
  readonly #orbits = new Map<string, Orbit>();
  readonly #links = new Map<string, HTMLAnchorElement>();
  readonly #citeLinks = new Map<string, HTMLAnchorElement>();
  /**
   * Where a cited node's badge leads: the first of its sources that is
   * online, with its title, or nothing. The viewer sets it as the
   * story's sources come and go.
   */
  sourceOf: (
    cite: Citation,
  ) => { readonly url: string; readonly title: string } | undefined = () =>
    undefined;
  /** Draggable nodes already introduced with a hint, once a page. */
  readonly #hinted = new Set<string>();
  /** For each played node, the key that takes Tab. */
  readonly #current = new Map<string, string>();

  /**
   * Where the controls' layer and the drawing sit on the page. They move
   * only when the page lays out again, never because a frame changed the
   * drawing, so they are measured once and kept until something resizes
   * or scrolls. Measuring them on every frame, after the renderer's
   * writes, forced a layout per frame.
   */
  #rects: { host: DOMRect; svg: DOMRect } | null = null;

  constructor(host: HTMLElement, svg: SVGSVGElement, actions: ControlActions) {
    this.#host = host;
    this.#svg = svg;
    this.#actions = actions;
    const stale = (): void => {
      this.#rects = null;
    };
    const resized = new ResizeObserver(stale);
    resized.observe(host);
    resized.observe(svg);
    addEventListener("resize", stale);
    addEventListener("scroll", stale, { capture: true, passive: true });
  }

  #measured(): { host: DOMRect; svg: DOMRect } {
    return (this.#rects ??= {
      host: this.#host.getBoundingClientRect(),
      svg: this.#svg.getBoundingClientRect(),
    });
  }

  /** Follows the frame just drawn: controls that are visible take input. */
  update(frame: PlayFrame, width: number): void {
    const visible = new Set<string>();
    for (const m of frame.marks) {
      if (m.opacity > 0.5) {
        visible.add(m.node);
      }
    }
    const { host, svg } = this.#measured();
    const seen = new Set<string>();
    for (const [id, info] of frame.nodes) {
      if (!visible.has(id)) {
        continue;
      }
      for (const [key, control] of handlesOf(id, info)) {
        seen.add(key);
        let live = this.#live.get(key);
        if (live !== undefined && live.kind !== control.kind) {
          live.el.remove();
          this.#live.delete(key);
          live = undefined;
        }
        if (live === undefined) {
          live = this.#create(control, id);
          this.#live.set(key, live);
        }
        live.control = control;
        live.view = frame.view;
        live.width = width;
        // This frame shows what the control last set: a frame is drawn
        // from the params as they are when it is drawn.
        live.pending = null;
        this.#place(live, info, frame, width, svg, host);
        if (
          control.kind === "slider" &&
          live.landed !== null &&
          control.value === live.landed
        ) {
          // Drawn at the value it landed on: what it plays there is known.
          live.landed = null;
          if (control.play !== undefined) {
            this.#actions.land(control.play);
          }
        }
      }
    }
    for (const [id, live] of this.#live) {
      if (!seen.has(id) && !live.dragging && !live.gripped) {
        live.release?.();
        live.el.remove();
        this.#live.delete(id);
      }
    }
    this.#rove();
    const orbiting = new Set<string>();
    for (const [id, info] of frame.nodes) {
      if (info.orbit === undefined || !visible.has(id)) {
        continue;
      }
      orbiting.add(id);
      let o = this.#orbits.get(id);
      if (o === undefined) {
        o = new Orbit(this.#actions);
        // Beneath every other control: a slider inside the drawing still slides.
        this.#host.prepend(o.el);
        this.#orbits.set(id, o);
      }
      o.handle = info.orbit;
      const m = screenMatrix(frame.view, width, info.fixed);
      // What the node draws, not its declared box: a turned 3D drawing
      // spills past its bounds, and every visible part should take a drag.
      const b = drawnBox(frame, id) ?? info.box;
      const corners = [apply(m, b.x0, b.y0), apply(m, b.x1, b.y1)];
      const style = o.el.style;
      style.left = `${svg.left - host.left + Math.min(corners[0]![0], corners[1]![0])}px`;
      style.top = `${svg.top - host.top + Math.min(corners[0]![1], corners[1]![1])}px`;
      style.width = `${Math.abs(corners[1]![0] - corners[0]![0])}px`;
      style.height = `${Math.abs(corners[1]![1] - corners[0]![1])}px`;
    }
    for (const [id, o] of this.#orbits) {
      if (!orbiting.has(id) && !o.active) {
        o.el.remove();
        this.#orbits.delete(id);
      }
    }
    this.#updateLinks(frame, visible, width, svg, host);
    this.#updateCiteLinks(frame, width, svg, host);
  }

  /**
   * A cited node's badge, where its source is online, opens the source
   * when tapped: a small real anchor over the badge, larger than it to
   * take a finger, which names the source and shows it leads away when
   * hovered or focused. Nothing is added to the picture: a still or a
   * video shows the badge as it was. A node that is a link itself is
   * one all over, its badge too, so its own link wins.
   */
  #updateCiteLinks(
    frame: PlayFrame,
    width: number,
    svg: DOMRect,
    host: DOMRect,
  ): void {
    const seen = new Set<string>();
    const rings = new Map<string, Box>();
    for (const m of frame.marks) {
      if (m.opacity > 0.5 && m.key === `${m.node}/${CITE_KEY}/ring`) {
        rings.set(m.node, markBox(m));
      }
    }
    for (const [id, ring] of rings) {
      const info = frame.nodes.get(id);
      if (
        info?.cite === undefined ||
        (info.link !== undefined && WEB.test(info.link))
      ) {
        continue;
      }
      const source = this.sourceOf(info.cite);
      if (source === undefined) {
        continue;
      }
      seen.add(id);
      let a = this.#citeLinks.get(id);
      if (a === undefined) {
        a = document.createElement("a");
        a.className = "cite-link";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        // The scene's own click pauses; this one opens the source.
        a.addEventListener("click", (e) => e.stopPropagation());
        this.#host.appendChild(a);
        this.#citeLinks.set(id, a);
      }
      if (a.getAttribute("href") !== source.url) {
        a.href = source.url;
        a.dataset.title = source.title;
        a.setAttribute("aria-label", `Source: ${source.title}, opens a page`);
      }
      const m = screenMatrix(frame.view, width, info.fixed);
      const c0 = apply(m, ring.x0, ring.y0);
      const c1 = apply(m, ring.x1, ring.y1);
      const cx = (c0[0] + c1[0]) / 2;
      const cy = (c0[1] + c1[1]) / 2;
      // A finger's width at least, centered on the badge.
      const size = Math.max(CITE_TARGET, Math.abs(c1[0] - c0[0]) + 12);
      const style = a.style;
      style.left = `${svg.left - host.left + cx - size / 2}px`;
      style.top = `${svg.top - host.top + cy - size / 2}px`;
      style.width = `${size}px`;
      style.height = `${size}px`;
      // Its name shows beside it, to the left where the right is short.
      a.classList.toggle("flip", cx > svg.width * 0.66);
    }
    for (const [id, a] of this.#citeLinks) {
      if (!seen.has(id)) {
        a.remove();
        this.#citeLinks.delete(id);
      }
    }
  }

  /**
   * A linked node takes the click over all it draws, as a link: a real
   * anchor, so it reads as one to assistive technology, shows where it
   * goes, and opens in a new tab. A node that is also clicked for a
   * param, or is a control, keeps that instead.
   */
  #updateLinks(
    frame: PlayFrame,
    visible: ReadonlySet<string>,
    width: number,
    svg: DOMRect,
    host: DOMRect,
  ): void {
    const seen = new Set<string>();
    for (const [id, info] of frame.nodes) {
      const url = info.link;
      if (
        url === undefined ||
        !WEB.test(url) ||
        !visible.has(id) ||
        handlesOf(id, info).length > 0
      ) {
        continue;
      }
      seen.add(id);
      let a = this.#links.get(id);
      if (a === undefined) {
        a = document.createElement("a");
        a.className = "scene-link";
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        // The scene's own click pauses and resumes; this one leaves,
        // in a new tab, or where the viewer's host opens links.
        a.addEventListener("click", (e) => e.stopPropagation());
        this.#host.appendChild(a);
        this.#links.set(id, a);
      }
      if (a.getAttribute("href") !== url) {
        a.href = url;
        a.title = url;
        a.setAttribute("aria-label", `${id}: open ${url}`);
      }
      const m = screenMatrix(frame.view, width, info.fixed);
      const b = drawnBox(frame, id) ?? info.box;
      const corners = [apply(m, b.x0, b.y0), apply(m, b.x1, b.y1)];
      const style = a.style;
      style.left = `${svg.left - host.left + Math.min(corners[0]![0], corners[1]![0]) - PAD}px`;
      style.top = `${svg.top - host.top + Math.min(corners[0]![1], corners[1]![1]) - PAD}px`;
      style.width = `${Math.abs(corners[1]![0] - corners[0]![0]) + 2 * PAD}px`;
      style.height = `${Math.abs(corners[1]![1] - corners[0]![1]) + 2 * PAD}px`;
    }
    for (const [id, a] of this.#links) {
      if (!seen.has(id)) {
        a.remove();
        this.#links.delete(id);
      }
    }
  }

  #place(
    live: Live,
    info: NodeInfo,
    frame: PlayFrame,
    width: number,
    svg: DOMRect,
    host: DOMRect,
  ): void {
    const m = screenMatrix(frame.view, width, info.fixed);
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
    // A clicked node takes the click over all it draws, not only its
    // declared box: the word "praise" is the thing to press, wherever
    // its drawing spills. A key takes exactly its own part, since its
    // neighbors take theirs.
    const b =
      c.kind === "key" && c.part !== ""
        ? c.box
        : (c.kind === "press" && !c.button) || c.kind === "key"
          ? (drawnBox(frame, info.id) ?? info.box)
          : info.box;
    const pad = c.kind === "key" && c.part !== "" ? 0 : PAD;
    const corners = [
      apply(m, b.x0, b.y0),
      apply(m, b.x1, b.y0),
      apply(m, b.x0, b.y1),
      apply(m, b.x1, b.y1),
    ];
    const xs = corners.map((p) => p[0]);
    const ys = corners.map((p) => p[1]);
    const left = svg.left - host.left + Math.min(...xs) - pad;
    const top = svg.top - host.top + Math.min(...ys) - pad;
    style.left = `${left}px`;
    style.top = `${top}px`;
    style.width = `${Math.max(...xs) - Math.min(...xs) + 2 * pad}px`;
    style.height = `${Math.max(...ys) - Math.min(...ys) + 2 * pad}px`;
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

  /**
   * Says a point can be dragged the first time it shows: its ring
   * pulses and a "Drag" hint stands over it, both gone at the first
   * touch or after a few seconds. Between times the ring stays, faint,
   * so a still frame shows what moves, as a slider's thumb does.
   */
  #introduce(el: HTMLDivElement): void {
    const hint = document.createElement("div");
    hint.className = "drag-hint";
    hint.textContent = "Drag";
    hint.setAttribute("aria-hidden", "true");
    el.appendChild(hint);
    el.classList.add("fresh");
    const dismiss = () => {
      hint.classList.add("gone");
      el.classList.remove("fresh");
    };
    setTimeout(dismiss, 5000);
    el.addEventListener("pointerdown", dismiss, { once: true });
    el.addEventListener("keydown", dismiss, { once: true });
  }

  #aria(live: Live): void {
    const c = live.control;
    live.el.setAttribute(
      "aria-label",
      c.kind === "key"
        ? `${c.node}: play ${c.label.replaceAll("+", " ")}`
        : c.label,
    );
    if (c.kind === "slider" || c.kind === "drag") {
      live.el.setAttribute("aria-valuemin", String(c.min));
      live.el.setAttribute("aria-valuemax", String(c.max));
      live.el.setAttribute("aria-valuenow", String(stepped(c.value, c.step)));
      // At a named stop, a screen reader says its name with the value.
      const stop =
        c.kind === "slider"
          ? c.stops?.find(
              (s) =>
                s.label !== undefined &&
                Math.abs(s.value - c.value) <= c.step / 2,
            )
          : undefined;
      // Between two poles, it says which end the value lies toward.
      const poles = c.kind === "slider" ? c.poles : undefined;
      const toward =
        poles === undefined
          ? ""
          : `, on a scale from ${poles[0]} to ${poles[1]}`;
      // A formatted value is said as it is shown, "5.0%" or "March".
      const words = c.kind === "slider" ? c.valueText : undefined;
      const value = words ?? String(stepped(c.value, c.step));
      if (stop?.label !== undefined) {
        live.el.setAttribute(
          "aria-valuetext",
          `${value}, ${stop.label}${toward}`,
        );
      } else if (poles !== undefined || words !== undefined) {
        live.el.setAttribute("aria-valuetext", `${value}${toward}`);
      } else {
        live.el.removeAttribute("aria-valuetext");
      }
    } else if (c.kind === "toggle") {
      live.el.setAttribute("aria-checked", String(c.value));
    }
  }

  #create(control: Handle, node: string): Live {
    const el = document.createElement("div");
    el.className =
      control.kind === "drag"
        ? "scene-control handle"
        : control.kind === "press"
          ? `scene-control press${control.button ? " button" : ""}`
          : control.kind === "key"
            ? `scene-control key${control.round ? " round" : ""}`
            : "scene-control";
    el.tabIndex = 0;
    el.setAttribute(
      "role",
      control.kind === "toggle"
        ? "switch"
        : control.kind === "press" || control.kind === "key"
          ? "button"
          : "slider",
    );
    this.#host.appendChild(el);
    if (control.kind === "drag" && !this.#hinted.has(control.node)) {
      this.#hinted.add(control.node);
      this.#introduce(el);
    }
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
      gripped: false,
      last: control.kind === "key" ? false : control.value,
      pending: null,
      release: null,
      landed: null,
    };
    const send = (value: number | boolean, commit: boolean, glide?: Glide) => {
      const c = live.control;
      if (c.kind === "key") {
        return;
      }
      live.last = value;
      live.pending = value;
      this.#actions.set(c.param, value, node, glide);
      if (commit) {
        this.#actions.commit(c.param, value);
        if (c.kind === "slider" && typeof value === "number") {
          live.landed = value;
        }
      }
    };
    /** Sounds a key, letting go of one still held first. */
    const strike = (key: KeyHandle, held: boolean) => {
      live.release?.();
      if (live.control.kind === "key") {
        this.#actions.played(key.node, key);
      }
      const release = this.#actions.strike(key, key.voice, held);
      el.classList.add("down");
      live.release = () => {
        live.release = null;
        el.classList.remove("down");
        release();
      };
      if (!held) {
        // Shown down for as long as a tap is heard, roughly.
        const shown = live.release;
        setTimeout(() => {
          if (live.release === shown) {
            shown();
          }
        }, 180);
      }
    };
    const press = () => {
      const c = live.control;
      if (c.kind !== "press") {
        return;
      }
      if (c.sounds !== undefined) {
        strike(c.sounds, false);
      }
      const next = pressed(c, live.pending ?? c.value);
      live.pending = next;
      this.#actions.press(
        c.node,
        c.param,
        c.does === "restart" ? null : next,
        c.sounds?.label,
      );
      // A ring goes out from a clicked node at each press, started over
      // by the next; a Button draws its own dip and ring in the scene.
      if (
        !c.button &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches
      ) {
        el.animate(
          [
            { opacity: 0.9, boxShadow: "0 0 0 0 var(--accent)" },
            { opacity: 0, boxShadow: "0 0 0 12px var(--accent)" },
          ],
          { duration: 450, easing: "ease-out", pseudoElement: "::after" },
        );
      }
    };
    /**
     * Flips a toggle from the value it has: the one it last set, until
     * a frame shows it, so that two clicks before the next frame flip it
     * twice. A toggle on a number param throws it to the other end,
     * gliding there: away from the end the user last threw it to, while
     * that holds, even mid-glide, and otherwise from the end it stands
     * nearer.
     */
    const flip = () => {
      const c = live.control;
      if (c.kind !== "toggle") {
        return;
      }
      if (c.ends === undefined) {
        send(
          !(typeof live.pending === "boolean" ? live.pending : c.value),
          true,
        );
        return;
      }
      const [lo, hi] = c.ends;
      const held = this.#actions.held(c.param);
      const on = typeof held === "number" ? held > (lo + hi) / 2 : c.value;
      send(on ? lo : hi, true, c.glide);
    };
    // Clicks on a control are the control's, never the scene's.
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      flip();
    });
    /**
     * A pointer down on the control holds the story until it lifts,
     * wherever it lifts: captured, its release comes here.
     */
    const grip = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      if (!live.gripped) {
        live.gripped = true;
        this.#actions.hold?.(true);
      }
    };
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      const c = live.control;
      if (c.kind === "toggle") {
        // Thrown by the click that follows; a tap holds only for the press.
        if (e.button === 0) {
          grip(e);
        }
        return;
      }
      if (c.kind === "key") {
        // Down as the finger lands, and held until it lifts, so a key
        // plays as long or as short as it is pressed.
        e.preventDefault();
        focusByPointer(el);
        this.#current.set(c.node, keyId(c));
        if (e.button === 0) {
          strike(c, true);
        }
        return;
      }
      if (live.control.kind === "press") {
        // On the press, not the release: a moment set off by a button,
        // or a top-up, should answer the finger as it lands.
        e.preventDefault();
        focusByPointer(el);
        if (e.button === 0) {
          grip(e);
          press();
        }
        return;
      }
      e.preventDefault();
      focusByPointer(el);
      grip(e);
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
      live.release?.();
      const c = live.control;
      if (live.dragging && c.kind !== "key") {
        live.dragging = false;
        live.path = null;
        if (
          c.kind === "slider" &&
          c.snap === true &&
          typeof live.last === "number"
        ) {
          // Let go between stops, it settles on the nearest.
          const at = live.last;
          const nearest = (c.stops ?? []).reduce((a, s) =>
            Math.abs(s.value - at) < Math.abs(a.value - at) ? s : a,
          );
          live.last = nearest.value;
          this.#actions.set(c.param, nearest.value, node);
        }
        this.#actions.commit(c.param, live.last);
        if (c.kind === "slider" && typeof live.last === "number") {
          live.landed = live.last;
        }
      }
      // Its value settled, the story goes on from here.
      if (live.gripped) {
        live.gripped = false;
        this.#actions.hold?.(false);
      }
    };
    el.addEventListener("pointerup", release);
    el.addEventListener("pointercancel", release);
    // A hand that lets go where no pointerup reaches this element, as when
    // the element goes, still lets go.
    el.addEventListener("lostpointercapture", release);
    // A key slid off lets go, and a mouse held down and swept onto the
    // next key plays it, as a glissando does.
    el.addEventListener("pointerleave", () => {
      if (live.control.kind === "key") {
        live.release?.();
      }
    });
    el.addEventListener("pointerenter", (e) => {
      const c = live.control;
      if (c.kind === "key" && e.pointerType === "mouse" && e.buttons === 1) {
        this.#current.set(c.node, keyId(c));
        strike(c, true);
      }
    });
    el.addEventListener("keyup", (e) => {
      if (live.control.kind === "key" && (e.key === " " || e.key === "Enter")) {
        live.release?.();
      }
    });
    el.addEventListener("keydown", (e) => {
      const c = live.control;
      if (c.kind === "key") {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) {
            strike(c, true);
          }
          return;
        }
        const step =
          e.key === "ArrowRight" || e.key === "ArrowUp"
            ? 1
            : e.key === "ArrowLeft" || e.key === "ArrowDown"
              ? -1
              : 0;
        if (step !== 0) {
          e.preventDefault();
          this.#walk(c, step);
        }
        return;
      }
      if (c.kind === "toggle") {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          flip();
        }
        return;
      }
      if (c.kind === "press") {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          if (!e.repeat) {
            press();
          }
        }
        return;
      }
      // Each key steps from the value the control has: the one it last
      // set, until a frame shows it, so that two presses before the next
      // frame make two steps.
      const value = typeof live.pending === "number" ? live.pending : c.value;
      // Page keys go from one named stop to the next, where there are
      // stops, and otherwise by a tenth of the range.
      const stops =
        c.kind === "slider"
          ? [...(c.stops ?? [])].sort((a, b) => a.value - b.value)
          : [];
      const big = Math.max(c.step, (c.max - c.min) / 10);
      const near = c.step / 2;
      const up = stops.find((s) => s.value > value + near)?.value;
      const down = stops.findLast((s) => s.value < value - near)?.value;
      // A slider that lands only on stops steps from one to the next.
      const snaps = c.kind === "slider" && c.snap === true;
      // Left and right move the thumb the way they point, so on a track
      // that runs from max at its left, right lowers the value.
      const leftward = c.kind === "slider" && live.end[0] < live.start[0];
      const more = leftward ? "ArrowLeft" : "ArrowRight";
      const less = leftward ? "ArrowRight" : "ArrowLeft";
      const next =
        e.key === more || e.key === "ArrowUp"
          ? snaps
            ? (up ?? value)
            : value + c.step
          : e.key === less || e.key === "ArrowDown"
            ? snaps
              ? (down ?? value)
              : value - c.step
            : e.key === "PageUp"
              ? stops.length > 0
                ? (up ?? c.max)
                : value + big
              : e.key === "PageDown"
                ? stops.length > 0
                  ? (down ?? c.min)
                  : value - big
                : e.key === "Home"
                  ? c.min
                  : e.key === "End"
                    ? c.max
                    : null;
      if (next !== null) {
        e.preventDefault();
        const isStop = stops.some((s) => s.value === next);
        send(isStop ? next : snap(next, c.min, c.max, c.step), true);
      }
    });
    return live;
  }

  /** Each played node's keys in order of pitch, by their live elements. */
  #keysOf(node: string): { id: string; live: Live; pitch: number }[] {
    const out: { id: string; live: Live; pitch: number }[] = [];
    for (const [id, live] of this.#live) {
      const c = live.control;
      if (c.kind === "key" && c.node === node) {
        out.push({ id, live, pitch: c.pitch });
      }
    }
    return out.sort((a, b) => a.pitch - b.pitch);
  }

  /**
   * One key of each played node takes Tab, the last one used or else
   * the lowest, so a keyboard of 24 keys is one stop, not 24.
   */
  #rove(): void {
    const nodes = new Set<string>();
    for (const live of this.#live.values()) {
      if (live.control.kind === "key") {
        nodes.add(live.control.node);
      }
    }
    for (const node of nodes) {
      const keys = this.#keysOf(node);
      const current = this.#current.get(node);
      const stop = keys.some((k) => k.id === current) ? current : keys[0]?.id;
      for (const k of keys) {
        const index = k.id === stop ? 0 : -1;
        if (k.live.el.tabIndex !== index) {
          k.live.el.tabIndex = index;
        }
      }
    }
  }

  /** Moves the focus to the next key up or down in pitch. */
  #walk(from: KeyHandle, step: number): void {
    const keys = this.#keysOf(from.node);
    const at = keys.findIndex((k) => k.id === keyId(from));
    const next = keys[Math.min(keys.length - 1, Math.max(0, at + step))];
    if (next === undefined) {
      return;
    }
    this.#current.set(from.node, next.id);
    this.#rove();
    next.live.el.focus();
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
    const { svg } = this.#measured();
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

  /**
   * The value under a point: its projection onto the track, snapped to
   * a stop within a few pixels of it, or else to the step.
   */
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
    // The track's length on screen turns a stop's pull into pixels, so
    // it pulls as hard on a short slider as on a long one.
    const length = Math.sqrt(len2);
    let near: { value: number; d: number } | null = null;
    for (const s of c.stops ?? []) {
      const d = Math.abs(t - (s.value - c.min) / (c.max - c.min)) * length;
      if (d <= SNAP && (near === null || d < near.d)) {
        near = { value: s.value, d };
      }
    }
    return near !== null
      ? near.value
      : snap(c.min + t * (c.max - c.min), c.min, c.max, c.step);
  }
}

/** The key a live element stands for, as `handlesOf` keys it. */
function keyId(key: KeyHandle): string {
  return `${key.node}#key:${key.part}`;
}

/** What a press sets its param to, from the value it has now. */
function pressed(c: ClickHandle, value: number | boolean): number | boolean {
  switch (c.does) {
    case "add": {
      const v = (typeof value === "number" ? value : 0) + (c.amount ?? 0);
      const kept = Math.min(c.max ?? Infinity, Math.max(c.min ?? -Infinity, v));
      return Number(kept.toPrecision(12));
    }
    case "set":
      return c.to ?? value;
    case "toggle":
      return value !== true;
    case "restart":
      return 0;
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

/** Degrees of turn per pixel dragged. */
const TURN = 0.35;

/**
 * A node the user turns by dragging across it: one pointer turns yaw and
 * pitch, two pinch the zoom, as does the wheel. Keys: arrows turn, + and
 * - zoom. Values stay within the params' declared ranges; pitch, when its
 * range is not declared, stops short of turning over.
 */
class Orbit {
  readonly el: HTMLDivElement;
  handle: OrbitHandle | null = null;
  readonly #actions: ControlActions;
  readonly #pointers = new Map<number, Vec>();
  /** Values while the gesture runs, ahead of the frames that show them. */
  #now: { yaw: number; pitch: number; zoom: number } | null = null;
  #spread = 0;

  constructor(actions: ControlActions) {
    this.#actions = actions;
    const el = document.createElement("div");
    el.className = "scene-control orbit";
    el.tabIndex = 0;
    el.setAttribute("role", "group");
    el.setAttribute(
      "aria-label",
      "3D view: drag to turn, pinch or scroll to zoom",
    );
    this.el = el;
    // Nothing else says a drawing can be turned: a hint, the first time it
    // shows, gone at the first touch or after a few seconds.
    const hint = document.createElement("div");
    hint.className = "orbit-hint";
    hint.textContent = "↻ Drag to turn";
    el.appendChild(hint);
    const dismiss = () => hint.classList.add("gone");
    setTimeout(dismiss, 4500);
    el.addEventListener("pointerdown", dismiss, { once: true });
    el.addEventListener("keydown", dismiss, { once: true });
    el.addEventListener("click", (e) => e.stopPropagation());
    el.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      e.preventDefault();
      focusByPointer(el);
      el.setPointerCapture(e.pointerId);
      if (this.#pointers.size === 0) {
        this.#actions.hold?.(true);
      }
      this.#pointers.set(e.pointerId, [e.clientX, e.clientY]);
      this.#begin();
      this.#spread = this.#distance();
    });
    el.addEventListener("pointermove", (e) => {
      const last = this.#pointers.get(e.pointerId);
      if (last === undefined || this.#now === null) {
        return;
      }
      const next: Vec = [e.clientX, e.clientY];
      this.#pointers.set(e.pointerId, next);
      if (this.#pointers.size === 1) {
        this.#turn((next[0] - last[0]) * TURN, (next[1] - last[1]) * TURN);
      } else {
        const spread = this.#distance();
        if (this.#spread > 0 && spread > 0) {
          this.#zoom(spread / this.#spread);
        }
        this.#spread = spread;
      }
    });
    const end = (e: PointerEvent) => {
      if (!this.#pointers.delete(e.pointerId)) {
        return;
      }
      this.#spread = this.#distance();
      if (this.#pointers.size === 0) {
        this.#actions.hold?.(false);
        this.#commit();
      }
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
    el.addEventListener("lostpointercapture", end);
    el.addEventListener(
      "wheel",
      (e) => {
        if (this.handle?.zoom === undefined) {
          return;
        }
        e.preventDefault();
        this.#begin();
        this.#zoom(Math.exp(-e.deltaY * 0.0015));
        this.#commit();
      },
      { passive: false },
    );
    el.addEventListener("keydown", (e) => {
      const turn: Record<string, Vec> = {
        ArrowLeft: [-5, 0],
        ArrowRight: [5, 0],
        ArrowUp: [0, -5],
        ArrowDown: [0, 5],
      };
      const t = turn[e.key];
      if (t === undefined && e.key !== "+" && e.key !== "=" && e.key !== "-") {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      this.#begin();
      if (t !== undefined) {
        this.#turn(t[0], t[1]);
      } else {
        this.#zoom(e.key === "-" ? 1 / 1.1 : 1.1);
      }
      this.#commit();
    });
  }

  get active(): boolean {
    return this.#pointers.size > 0;
  }

  #begin(): void {
    const h = this.handle;
    if (h !== null && this.#now === null) {
      this.#now = {
        yaw: h.yaw.value,
        pitch: h.pitch?.value ?? 0,
        zoom: h.zoom?.value ?? 1,
      };
    }
  }

  #turn(dyaw: number, dpitch: number): void {
    const h = this.handle;
    const now = this.#now;
    if (h === null || now === null) {
      return;
    }
    now.yaw = within(h.yaw, now.yaw + dyaw, -Infinity, Infinity);
    this.#actions.set(h.yaw.param, round(now.yaw));
    if (h.pitch !== undefined) {
      now.pitch = within(h.pitch, now.pitch + dpitch, -89, 89);
      this.#actions.set(h.pitch.param, round(now.pitch));
    }
  }

  #zoom(factor: number): void {
    const h = this.handle;
    const now = this.#now;
    if (h?.zoom === undefined || now === null) {
      return;
    }
    now.zoom = within(h.zoom, now.zoom * factor, 0.1, 10);
    this.#actions.set(h.zoom.param, round(now.zoom));
  }

  #commit(): void {
    const h = this.handle;
    const now = this.#now;
    this.#now = null;
    if (h === null || now === null) {
      return;
    }
    this.#actions.commit(h.yaw.param, round(now.yaw));
    if (h.pitch !== undefined) {
      this.#actions.commit(h.pitch.param, round(now.pitch));
    }
    if (h.zoom !== undefined) {
      this.#actions.commit(h.zoom.param, round(now.zoom));
    }
  }

  #distance(): number {
    const [a, b] = [...this.#pointers.values()];
    return a === undefined || b === undefined
      ? 0
      : Math.hypot(a[0] - b[0], a[1] - b[1]);
  }
}

function within(h: ParamHandle, v: number, lo: number, hi: number): number {
  return Math.min(h.max ?? hi, Math.max(h.min ?? lo, v));
}

function round(v: number): number {
  return Math.round(v * 1000) / 1000;
}

/**
 * A value as finely as its step is written: a param that scrubs the
 * story stands where the story drew it, 12.000008 for the 12 asked for,
 * which a screen reader should say as 12.
 */
function stepped(v: number, step: number): number {
  const written = String(step);
  const point = written.indexOf(".");
  const tiny = /e-(\d+)$/.exec(written);
  const places =
    tiny !== null
      ? Number(tiny[1])
      : point < 0
        ? 0
        : written.length - point - 1;
  return Number(v.toFixed(Math.min(10, places)));
}

/**
 * Focuses a control the pointer pressed. Focus set from code can count as
 * keyboard focus and show the keyboard ring for the length of a mouse
 * drag; the ring is for keyboard use, so it returns at the first key.
 */
function focusByPointer(el: HTMLElement): void {
  el.classList.add("by-pointer");
  el.focus({ focusVisible: false });
  if (el.dataset.keys === undefined) {
    el.dataset.keys = "watched";
    el.addEventListener("keydown", () => el.classList.remove("by-pointer"));
  }
}

/** The box, in scene space, of what a node draws visibly in a frame. */
function drawnBox(frame: PlayFrame, id: string): Box | null {
  let box: Box | null = null;
  for (const m of frame.marks) {
    if (m.node !== id || m.opacity <= 0.05) {
      continue;
    }
    const b = markBox(m);
    box = box === null ? b : union(box, b);
  }
  return box;
}
