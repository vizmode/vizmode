/**
 * Draws marks into an SVG element, keyed: the same mark keeps its DOM
 * node from frame to frame, and only attributes that changed are set.
 */

import type { Mark, View } from "@vizmode/scene";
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

export class Renderer {
  readonly svg: SVGSVGElement;
  readonly #layer: SVGGElement;
  readonly #nodes = new Map<string, SVGPathElement>();
  readonly #attrs = new WeakMap<SVGPathElement, Map<string, string>>();
  #order: string[] = [];
  #width = 0;
  #height = 0;
  #theme: Theme = "dark";
  /** Paint strings by color, for the current theme. */
  readonly #paints = new Map<string, string>();

  /**
   * Scenes are authored against the dark background. On a light one every
   * color is restated (see onLight); the next frame drawn shows it.
   */
  set theme(theme: Theme) {
    if (theme !== this.#theme) {
      this.#theme = theme;
      this.#paints.clear();
    }
  }

  #paint(c: readonly [number, number, number, number]): string {
    const key = c.join(",");
    let paint = this.#paints.get(key);
    if (paint === undefined) {
      paint = formatColor(
        this.#theme === "light"
          ? onLight([c[0], c[1], c[2], c[3]])
          : [c[0], c[1], c[2], c[3]],
      );
      this.#paints.set(key, paint);
    }
    return paint;
  }

  constructor(host: HTMLElement) {
    this.svg = document.createElementNS(SVG, "svg");
    this.svg.setAttribute("class", "stage");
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
    for (const mark of marks) {
      if (mark.opacity <= 0.001 || seen.has(mark.key)) {
        continue;
      }
      seen.add(mark.key);
      order.push(mark.key);
      let el = this.#nodes.get(mark.key);
      if (el === undefined) {
        el = document.createElementNS(SVG, "path");
        this.#nodes.set(mark.key, el);
        this.#attrs.set(el, new Map());
      }
      const m = multiply(mark.fixed ? fixed : scene, mark.matrix);
      const zoom = mark.fixed ? 1 : view.zoom;
      this.#set(el, "d", paths.toSvgPath(paths.transformPath(mark.path, m), 2));
      this.#set(
        el,
        "fill",
        mark.fill === null ? "none" : this.#paint(mark.fill),
      );
      if (mark.stroke !== null && mark.width > 0) {
        this.#set(el, "stroke", this.#paint(mark.stroke));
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
    }
    for (const [key, el] of this.#nodes) {
      if (!seen.has(key)) {
        el.remove();
        this.#nodes.delete(key);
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

  #set(el: SVGPathElement, name: string, value: string): void {
    const attrs = this.#attrs.get(el)!;
    if (attrs.get(name) !== value) {
      attrs.set(name, value);
      el.setAttribute(name, value);
    }
  }
}
