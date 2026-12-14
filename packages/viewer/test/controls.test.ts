/**
 * A scene's controls take the keyboard: each key steps from the value
 * the control has, counting steps the user took that no frame has drawn
 * yet. Frames are drawn when the browser draws, and a slow one may come
 * after two presses: both must count (issue #175).
 *
 * The page here is a stand-in, as much of the DOM as the controls touch.
 */

import assert from "node:assert/strict";
import { beforeEach, suite, test } from "node:test";
import type { Glide, NodeInfo, PlayFrame } from "@vizmode/scene";
import type { ControlActions } from "../src/controls.ts";
import { SceneControls } from "../src/controls.ts";

type Listener = (e: unknown) => void;

/** An element, as far as the controls use one. */
class Element {
  readonly style: Record<string, string> = {};
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly listeners = new Map<string, Listener[]>();
  readonly children: Element[] = [];
  readonly classList = {
    add: () => undefined,
    remove: () => undefined,
    toggle: () => false,
    contains: () => false,
  };
  className = "";
  textContent = "";
  tabIndex = 0;
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  removeEventListener(): void {}
  appendChild(child: Element): Element {
    this.children.push(child);
    return child;
  }
  append(...children: Element[]): void {
    this.children.push(...children);
  }
  remove(): void {}
  focus(): void {}
  blur(): void {}
  contains(): boolean {
    return false;
  }
  closest(): null {
    return null;
  }
  querySelector(): null {
    return null;
  }
  getBoundingClientRect() {
    return {
      left: 0,
      top: 0,
      right: 960,
      bottom: 540,
      width: 960,
      height: 540,
    };
  }
  /** Presses a key on it, as the browser would. */
  press(key: string): void {
    this.#fire("keydown", { key, repeat: false });
  }
  /** Clicks it. */
  click(): void {
    this.#fire("click", {});
  }
  setPointerCapture(): void {}
  /** A pointer event on it, the primary button's unless said. */
  pointer(type: string, x = 0, button = 0): void {
    this.#fire(type, { pointerId: 1, button, clientX: x, clientY: 270 });
  }
  #fire(type: string, fields: object): void {
    const e = {
      ...fields,
      preventDefault: () => undefined,
      stopPropagation: () => undefined,
    };
    for (const listener of this.listeners.get(type) ?? []) {
      listener(e);
    }
  }
}

const made: Element[] = [];
Object.assign(globalThis, {
  document: {
    createElement: () => {
      const el = new Element();
      made.push(el);
      return el;
    },
    activeElement: null,
  },
  ResizeObserver: class {
    observe(): void {}
    disconnect(): void {}
  },
  addEventListener: () => undefined,
});

/**
 * A frame showing a slider at `value`, a toggle at `on`, and a toggle
 * on a number param, a lever nearer its upper end when `thrown`.
 */
function frame(value: number, on = false, thrown = false): PlayFrame {
  const node = (id: string, control: NodeInfo["control"]): NodeInfo => ({
    id,
    component: control?.kind === "toggle" ? "Toggle" : "Slider",
    box: { x0: -2, y0: -0.25, x1: 2, y1: 0.25 },
    anchors: { start: [-2, 0], end: [2, 0] },
    parts: {},
    scale: 1,
    fixed: false,
    ...(control === undefined ? {} : { control }),
  });
  const nodes: NodeInfo[] = [
    node("ratio", {
      kind: "slider",
      param: "ratio",
      value,
      min: 1,
      max: 2,
      step: 0.01,
      label: "Ratio",
    }),
    node("sound", {
      kind: "toggle",
      param: "sound",
      value: on,
      label: "Sound",
    }),
    node("lever", {
      kind: "toggle",
      param: "lever",
      value: thrown,
      label: "Lever",
      ends: [0, 1],
      glide: { seconds: 0.5, ease: "smooth" },
    }),
  ];
  return {
    marks: nodes.map((n) => ({ node: n.id, opacity: 1 })),
    view: { center: [0, 0], zoom: 1, rotate: 0 },
    nodes: new Map(nodes.map((n) => [n.id, n])),
    caption: null,
    issues: [],
    paramsRead: new Set(["ratio", "sound", "lever"]),
  } as unknown as PlayFrame;
}

void suite("a control's keys and clicks", () => {
  let set: number[];
  let committed: number[];
  let flipped: boolean[];
  let thrown: { value: number; glide: Glide | undefined }[];
  let held: Map<string, number | boolean>;
  /** What the controls told the playback of a hand, in order. */
  let hands: boolean[];
  let controls: SceneControls;
  let slider: Element;
  let toggle: Element;
  let lever: Element;

  beforeEach(() => {
    set = [];
    committed = [];
    flipped = [];
    thrown = [];
    held = new Map();
    hands = [];
    const actions = {
      set: (
        name: string,
        value: number | boolean,
        _node?: string,
        glide?: Glide,
      ) => {
        if (name === "ratio") {
          set.push(value as number);
        } else if (name === "lever") {
          // As the playback holds what the user set, at once.
          held.set(name, value);
          thrown.push({ value: value as number, glide });
        } else {
          flipped.push(value as boolean);
        }
      },
      commit: (name: string, value: number | boolean) => {
        if (name === "ratio") {
          committed.push(value as number);
        }
      },
      held: (name: string) => held.get(name),
      hold: (inHand: boolean) => {
        hands.push(inHand);
      },
      press: () => undefined,
      strike: () => () => undefined,
      played: () => undefined,
      land: () => undefined,
      trace: () => [],
    } satisfies ControlActions;
    made.length = 0;
    controls = new SceneControls(
      new Element() as unknown as HTMLElement,
      new Element() as unknown as SVGSVGElement,
      actions,
    );
    controls.update(frame(1.5), 960);
    const labeled = (label: string): Element => {
      const el = made.find((e) => e.attributes.get("aria-label") === label);
      assert.ok(el !== undefined, `${label} has its element`);
      return el;
    };
    slider = labeled("Ratio");
    toggle = labeled("Sound");
    lever = labeled("Lever");
  });

  void test("two presses before the next frame make two steps", () => {
    slider.press("ArrowRight");
    slider.press("ArrowRight");
    assert.deepEqual(set, [1.51, 1.52]);
    assert.deepEqual(committed, [1.51, 1.52]);
  });

  void test("five presses, a frame drawn after only some of them, make five steps", () => {
    slider.press("ArrowRight");
    slider.press("ArrowRight");
    controls.update(frame(1.52), 960);
    slider.press("ArrowRight");
    slider.press("ArrowRight");
    slider.press("ArrowRight");
    assert.equal(set.at(-1), 1.55);
    // And back down the same way.
    slider.press("ArrowLeft");
    slider.press("ArrowLeft");
    assert.equal(set.at(-1), 1.53);
  });

  void test("a frame drawn with the value steps from it", () => {
    slider.press("ArrowRight");
    controls.update(frame(1.51), 960);
    slider.press("ArrowRight");
    assert.deepEqual(set, [1.51, 1.52]);
  });

  void test("the ends hold however fast the presses come", () => {
    slider.press("End");
    slider.press("ArrowRight");
    slider.press("ArrowRight");
    assert.deepEqual(set, [2, 2, 2]);
    slider.press("Home");
    slider.press("ArrowLeft");
    assert.deepEqual(set.slice(3), [1, 1]);
  });

  void test("two clicks on a toggle before the next frame flip it twice", () => {
    toggle.click();
    toggle.click();
    assert.deepEqual(flipped, [true, false]);
    // And by the keyboard, Space and Enter, the same.
    toggle.press(" ");
    toggle.press("Enter");
    toggle.press(" ");
    assert.deepEqual(flipped.slice(2), [true, false, true]);
  });

  void test("a toggle flips from the value a frame drew", () => {
    toggle.click();
    controls.update(frame(1.5, true), 960);
    toggle.click();
    assert.deepEqual(flipped, [true, false]);
  });

  void test("a toggle on a number throws it to the other end, gliding, and back mid-glide (#197)", () => {
    const glide = { seconds: 0.5, ease: "smooth" };
    lever.click();
    // A frame mid-glide still draws it nearer 0, but it is headed for 1.
    controls.update(frame(1.5, false, false), 960);
    lever.click();
    lever.press(" ");
    assert.deepEqual(thrown, [
      { value: 1, glide },
      { value: 0, glide },
      { value: 1, glide },
    ]);
    // With nothing the user set holding, the end the frame draws it
    // nearer decides: drawn thrown, it goes back to 0.
    held.clear();
    controls.update(frame(1.5, false, true), 960);
    lever.click();
    assert.deepEqual(thrown.at(-1), { value: 0, glide });
    // The true/false toggle beside it flips as it always has.
    assert.deepEqual(flipped, []);
  });

  void test("a pointer down on a control holds the story until it lifts; a tap holds only for the press; keys hold nothing (#219)", () => {
    // A slider dragged: one hold for the whole drag, let go once.
    slider.pointer("pointerdown", 300);
    slider.pointer("pointermove", 400);
    slider.pointer("pointermove", 500);
    assert.deepEqual(hands, [true]);
    slider.pointer("pointerup", 500);
    assert.deepEqual(hands, [true, false]);
    assert.ok(set.length > 0, "the drag moved it");
    // Its capture lost after the lift lets go of nothing more.
    slider.pointer("lostpointercapture", 500);
    assert.deepEqual(hands, [true, false]);
    // A switch tapped: held for the press, thrown by the click after.
    toggle.pointer("pointerdown");
    assert.deepEqual(hands.slice(2), [true]);
    toggle.pointer("pointerup");
    toggle.click();
    assert.deepEqual(hands.slice(2), [true, false]);
    assert.deepEqual(flipped, [true]);
    // A hand that goes without a pointerup, as when the element goes,
    // still lets go.
    toggle.pointer("pointerdown");
    toggle.pointer("lostpointercapture");
    assert.deepEqual(hands.slice(4), [true, false]);
    // Another button than the primary's takes no switch in hand.
    toggle.pointer("pointerdown", 0, 2);
    toggle.pointer("pointerup", 0, 2);
    assert.deepEqual(hands.length, 6);
    // The keyboard moves a control without holding anything.
    slider.press("ArrowRight");
    toggle.press(" ");
    assert.equal(hands.length, 6);
  });

  void test("a control in hand left out of a frame still lets go when the hand lifts (#219)", () => {
    lever.pointer("pointerdown");
    const without = frame(1.5);
    (without.nodes as Map<string, unknown>).delete("lever");
    controls.update(without, 960);
    lever.pointer("pointerup");
    lever.click();
    assert.deepEqual(hands, [true, false]);
    assert.equal(thrown.length, 1, "the click still throws it");
  });
});
