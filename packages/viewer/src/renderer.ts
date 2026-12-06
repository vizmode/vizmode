/**
 * Draws marks into an SVG element, keyed: the same mark keeps its DOM
 * node from frame to frame, and only attributes that changed are set.
 */

import type { Clip, Mark, Matrix, View } from "@vizmode/scene";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  formatColor,
  multiply,
  onLight,
  paths,
  screenMatrix,
} from "@vizmode/scene";

const SVG = "http://www.w3.org/2000/svg";

export type Theme = "light" | "dark";

/** Renderers on one page, so each names its clips apart from the others'. */
let renderers = 0;

export class Renderer {
  readonly svg: SVGSVGElement;
  readonly #layer: SVGGElement;
  readonly #defs: SVGDefsElement;
  readonly #prefix = `vz${renderers++}c`;
  /** Clip elements by slot: the clip's key and outer clip, and a count. */
  readonly #clips = new Map<string, SVGClipPathElement>();
  #made = 0;
  readonly #nodes = new Map<string, SVGPathElement | SVGGElement>();
  readonly #attrs = new WeakMap<SVGElement, Map<string, string>>();
  /** Where each picture is, by asset key, once its source has said. */
  readonly #images = new Map<string, string>();
  #order: string[] = [];
  #width = 0;
  #height = 0;
  #theme: Theme = "dark";
  /** Paint strings by color, for the current theme. */
  readonly #paints = new Map<string, string>();

  /**
   * Scenes are authored against the dark background. On a light one every
   * color is restated (see onLight), but for marks that keep their true
   * colors; the next frame drawn shows it.
   */
  set theme(theme: Theme) {
    if (theme !== this.#theme) {
      this.#theme = theme;
      this.#paints.clear();
    }
  }

  #paint(
    c: readonly [number, number, number, number],
    trueColor: boolean | undefined,
  ): string {
    const restate = this.#theme === "light" && trueColor !== true;
    const key = `${c.join(",")}${restate ? "" : "!"}`;
    let paint = this.#paints.get(key);
    if (paint === undefined) {
      paint = formatColor(
        restate ? onLight([c[0], c[1], c[2], c[3]]) : [c[0], c[1], c[2], c[3]],
      );
      this.#paints.set(key, paint);
    }
    return paint;
  }

  /**
   * Gives a picture's address, a URL or a data: URL. Until it has one, a
   * picture mark draws as the gray its path is filled with.
   */
  image(key: string, href: string): void {
    this.#images.set(key, href);
  }

  constructor(host: HTMLElement) {
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("class", "stage");
    this.#defs = document.createElementNS(SVG, "defs");
    this.svg.appendChild(this.#defs);
    this.#layer = document.createElementNS(SVG, "g");
    this.svg.appendChild(this.#layer);
    host.appendChild(this.svg);
    new ResizeObserver(() => this.#resize()).observe(host);
    this.#resize();
  }

  /** The drawn frame's size in CSS pixels: 16:9, fitted inside the host. */
  get size(): { width: number; height: number } {
    return { width: this.#width, height: this.#height };
  }

  #resize(): void {
    const box = this.svg.parentElement!.getBoundingClientRect();
    const width = Math.max(
      1,
      Math.min(box.width, (box.height * FRAME_WIDTH) / FRAME_HEIGHT),
    );
    this.#width = width;
    this.#height = (width * FRAME_HEIGHT) / FRAME_WIDTH;
    this.svg.setAttribute("width", String(this.#width));
    this.svg.setAttribute("height", String(this.#height));
    this.svg.setAttribute("viewBox", `0 0 ${this.#width} ${this.#height}`);
  }

  draw(marks: readonly Mark[], view: View): void {
    const width = this.#width;
    const scene = screenMatrix(view, width, false);
    const fixed = screenMatrix(view, width, true);
    const px = width / FRAME_WIDTH;
    const seen = new Set<string>();
    const order: string[] = [];
    const clips = new FrameClips();
    for (const mark of marks) {
      if (mark.opacity <= 0.001 || seen.has(mark.key)) {
        continue;
      }
      const clip =
        mark.clip === undefined
          ? "none"
          : this.#clip(mark.clip, mark.fixed ? fixed : scene, clips);
      if (clip === "") {
        continue;
      }
      seen.add(mark.key);
      order.push(mark.key);
      const href =
        mark.image === undefined ? undefined : this.#images.get(mark.image);
      const tag = href === undefined ? "path" : "g";
      let el = this.#nodes.get(mark.key);
      if (el !== undefined && el.tagName !== tag) {
        // A picture that has just arrived takes its placeholder's place.
        el.remove();
        el = undefined;
        this.#order = [];
      }
      if (el === undefined) {
        el = document.createElementNS<"path" | "g">(SVG, tag);
        if (href !== undefined) {
          el.appendChild(document.createElementNS(SVG, "image"));
          this.#attrs.set(el.firstChild as SVGElement, new Map());
        }
        this.#nodes.set(mark.key, el);
        this.#attrs.set(el, new Map());
      }
      const m = multiply(mark.fixed ? fixed : scene, mark.matrix);
      if (href !== undefined) {
        this.#picture(el, mark, m, href, clip);
        continue;
      }
      const zoom = mark.fixed ? 1 : view.zoom;
      this.#set(el, "d", paths.toSvgPath(paths.transformPath(mark.path, m), 2));
      this.#set(
        el,
        "fill",
        mark.fill === null ? "none" : this.#paint(mark.fill, mark.trueColor),
      );
      if (mark.stroke !== null && mark.width > 0) {
        this.#set(el, "stroke", this.#paint(mark.stroke, mark.trueColor));
        this.#set(el, "stroke-width", (mark.width * px * zoom).toFixed(2));
        this.#set(el, "stroke-linecap", mark.cap);
        this.#set(el, "stroke-linejoin", mark.join);
        this.#set(
          el,
          "stroke-dasharray",
          mark.dash === null
            ? "none"
            : mark.dash.map((v) => (v * px * zoom).toFixed(2)).join(" "),
        );
      } else {
        this.#set(el, "stroke", "none");
      }
      this.#set(
        el,
        "opacity",
        mark.opacity >= 0.999 ? "1" : mark.opacity.toFixed(3),
      );
      this.#set(el, "clip-path", clip);
    }
    for (const [key, el] of this.#nodes) {
      if (!seen.has(key)) {
        el.remove();
        this.#nodes.delete(key);
      }
    }
    for (const [slot, el] of this.#clips) {
      if (!clips.slots.has(slot)) {
        el.remove();
        this.#clips.delete(slot);
      }
    }
    // Re-append only when the draw order changed.
    if (
      order.length !== this.#order.length ||
      order.some((k, i) => k !== this.#order[i])
    ) {
      for (const key of order) {
        this.#layer.appendChild(this.#nodes.get(key)!);
      }
      this.#order = order;
    }
  }

  /**
   * The clip-path value for a mark's clips, "" when they hide it all.
   * Each clip is a clipPath element, clipped in turn by the one around
   * it, so a mark refers only to its innermost. Elements are kept by
   * slot from frame to frame and only their outlines change, the way
   * marks keep their paths. A slot is the clip's key, its outer clip
   * and a count, since mid-morph the marks of one group can carry
   * different outlines of its clip.
   */
  #clip(chain: readonly Clip[], screen: Matrix, clips: FrameClips): string {
    let outer = "";
    for (const c of chain) {
      const d = paths.toSvgPath(
        paths.transformPath(c.path, multiply(screen, c.matrix)),
        2,
      );
      if (d === "") {
        return "";
      }
      const known = clips.ids.get(`${outer}>${c.key}>${d}`);
      if (known !== undefined) {
        outer = known;
        continue;
      }
      const base = `${outer}>${c.key}`;
      const count = clips.counts.get(base) ?? 0;
      clips.counts.set(base, count + 1);
      const slot = `${base}#${count}`;
      let el = this.#clips.get(slot);
      if (el === undefined) {
        el = document.createElementNS(SVG, "clipPath");
        el.id = `${this.#prefix}${this.#made++}`;
        el.setAttribute("clipPathUnits", "userSpaceOnUse");
        el.appendChild(document.createElementNS(SVG, "path"));
        this.#defs.appendChild(el);
        this.#clips.set(slot, el);
      }
      const path = el.firstChild as SVGPathElement;
      if (path.getAttribute("d") !== d) {
        path.setAttribute("d", d);
      }
      const within = outer === "" ? null : `url(#${outer})`;
      if (el.getAttribute("clip-path") !== within) {
        if (within === null) {
          el.removeAttribute("clip-path");
        } else {
          el.setAttribute("clip-path", within);
        }
      }
      clips.slots.add(slot);
      clips.ids.set(`${outer}>${c.key}>${d}`, el.id);
      outer = el.id;
    }
    return `url(#${outer})`;
  }

  /**
   * A picture: the unit square, y down as pictures are, carried onto
   * the mark's rectangle and on to the screen, as the SVG writer does.
   * The image sits in a group that takes the clip, since a clip on the
   * image would be read in its own transformed space and miss it.
   */
  #picture(
    el: SVGElement,
    mark: Mark,
    m: Matrix,
    href: string,
    clip: string,
  ): void {
    const image = el.firstChild as SVGElement;
    const b = paths.pathBounds(mark.path);
    const t = multiply(m, [b.x1 - b.x0, 0, 0, -(b.y1 - b.y0), b.x0, b.y1]);
    this.#set(image, "href", href);
    this.#set(image, "width", "1");
    this.#set(image, "height", "1");
    this.#set(image, "preserveAspectRatio", "none");
    this.#set(
      image,
      "transform",
      `matrix(${t.map((v) => v.toFixed(4)).join(" ")})`,
    );
    this.#set(
      el,
      "opacity",
      mark.opacity >= 0.999 ? "1" : mark.opacity.toFixed(3),
    );
    this.#set(el, "clip-path", clip);
  }

  #set(el: SVGElement, name: string, value: string): void {
    const attrs = this.#attrs.get(el)!;
    if (attrs.get(name) !== value) {
      attrs.set(name, value);
      el.setAttribute(name, value);
    }
  }
}

/** The clips one frame used, so the ones it did not are taken away. */
class FrameClips {
  /** Clip ids by outer clip, key and outline on screen. */
  readonly ids = new Map<string, string>();
  /** How many outlines each clip key had, under its outer clip. */
  readonly counts = new Map<string, number>();
  readonly slots = new Set<string>();
}
