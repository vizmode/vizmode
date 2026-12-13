import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type {
  FullscreenHost,
  PageFill,
  SafeInsets,
} from "../src/fullscreen.ts";
import {
  NO_INSETS,
  fullscreenButton,
  hostOffersFullscreen,
  inChatFullscreen,
  pageFill,
  safeInsetsOf,
} from "../src/fullscreen.ts";

/** A document with or without fullscreen of an element, which records asks. */
function fakeDocument(enabled: boolean) {
  const asked: string[] = [];
  const doc = {
    // Read only where it must be: WebKit logs an error when it is.
    get fullscreenEnabled() {
      asked.push("enabled?");
      return enabled;
    },
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: () => {
        asked.push("element");
        return Promise.resolve();
      },
    },
    exitFullscreen: () => Promise.resolve(),
    addEventListener: () => undefined,
  } as unknown as Document;
  return { doc, asked };
}

/** The host's display modes, offering fullscreen or not, which record asks. */
function fakeHost(offers: boolean) {
  const asked: string[] = [];
  const host: FullscreenHost = {
    active: () => false,
    available: () => offers,
    toggle: () => asked.push("host"),
    onChange: () => undefined,
  };
  return { host, asked };
}

void suite("fullscreen in the in-chat view", () => {
  for (const enabled of [true, false]) {
    void test(`where the host offers its fullscreen, it is used, and the browser is never asked (browser's own: ${enabled})`, () => {
      const page = fakeDocument(enabled);
      const host = fakeHost(true);
      const chosen = inChatFullscreen(host.host, page.doc);
      assert.deepEqual(fullscreenButton(chosen), { active: false });
      chosen.toggle();
      assert.deepEqual(host.asked, ["host"]);
      assert.deepEqual(page.asked, [], "fullscreenEnabled never read");
    });
  }

  void test("where the host offers none, the browser's own, where the frame has it", () => {
    const page = fakeDocument(true);
    const host = fakeHost(false);
    const chosen = inChatFullscreen(host.host, page.doc);
    assert.deepEqual(fullscreenButton(chosen), { active: false });
    chosen.toggle();
    assert.deepEqual(page.asked.slice(-1), ["element"]);
    assert.deepEqual(host.asked, []);
  });

  void test("with neither, no button", () => {
    const chosen = inChatFullscreen(
      fakeHost(false).host,
      fakeDocument(false).doc,
    );
    assert.equal(fullscreenButton(chosen), null);
  });
});

/** A page around the frame that fills its window when asked, or never. */
function fakePage(able: boolean) {
  let tell: ((filling: boolean, insets: SafeInsets) => void) | null = null;
  const asked: boolean[] = [];
  const page: PageFill = {
    able: (onChange) => {
      tell = onChange;
      return Promise.resolve(able);
    },
    fill: (on) => asked.push(on),
  };
  return {
    page,
    asked,
    say: (filling: boolean, insets: SafeInsets = NO_INSETS) =>
      tell?.(filling, insets),
  };
}

/** The player's root, which keeps its attributes and custom properties. */
function fakeRoot() {
  const props = new Map<string, string>();
  let filled = false;
  const root = {
    toggleAttribute: (name: string, on: boolean) => {
      assert.equal(name, "data-filled");
      filled = on;
      return on;
    },
    style: {
      setProperty: (name: string, value: string) => props.set(name, value),
      removeProperty: (name: string) => props.delete(name),
    },
  } as unknown as HTMLElement;
  return { root, props, filled: () => filled };
}

/** A window that holds its keydown listeners, to press keys at. */
function fakeWindow() {
  const listeners: ((e: KeyboardEvent) => void)[] = [];
  const win = {
    addEventListener: (_: string, f: (e: KeyboardEvent) => void) =>
      listeners.push(f),
  } as unknown as Window;
  const press = (key: string, defaultPrevented = false) => {
    for (const f of listeners) {
      f({ key, defaultPrevented } as KeyboardEvent);
    }
  };
  return { win, press };
}

void suite("fullscreen as the page around the frame fills its window", () => {
  void test("offered once the page says it can, and active only as the page says", async () => {
    const { page, asked, say } = fakePage(true);
    const { win } = fakeWindow();
    const host = pageFill(page, win);
    let changes = 0;
    host.onChange(() => changes++);
    assert.equal(host.available?.(), false, "not before the page answers");
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(host.available?.(), true);
    assert.ok(changes >= 1, "the button learns it");
    host.toggle();
    assert.deepEqual(asked, [true]);
    assert.equal(host.active(), false, "asked is not filled");
    say(true);
    assert.equal(host.active(), true);
    host.toggle();
    assert.deepEqual(asked, [true, false]);
    say(false);
    assert.equal(host.active(), false);
  });

  void test("never offered where the page can't, as an embed on another site", async () => {
    const { page } = fakePage(false);
    const host = pageFill(page, fakeWindow().win);
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(host.available?.(), false);
  });

  void test("Escape leaves it, unless something in the player took the key", async () => {
    const { page, asked, say } = fakePage(true);
    const { win, press } = fakeWindow();
    pageFill(page, win);
    await Promise.resolve();
    press("Escape");
    assert.deepEqual(asked, [], "not filling: nothing to leave");
    say(true);
    press("Escape", true);
    assert.deepEqual(asked, [], "a menu closed on it");
    press("Enter");
    assert.deepEqual(asked, []);
    press("Escape");
    assert.deepEqual(asked, [false]);
  });

  void test("the safe area the page measures is the player's to keep clear of, and gone when it leaves", async () => {
    const { page, say } = fakePage(true);
    const { root, props, filled } = fakeRoot();
    pageFill(page, fakeWindow().win, root);
    await Promise.resolve();
    say(true, { top: 59, right: 0, bottom: 34, left: 0 });
    assert.equal(filled(), true);
    assert.deepEqual(Object.fromEntries(props), {
      "--vm-safe-top": "59px",
      "--vm-safe-right": "0px",
      "--vm-safe-bottom": "34px",
      "--vm-safe-left": "0px",
    });
    // Turned on its side.
    say(true, { top: 0, right: 59, bottom: 21, left: 59 });
    assert.equal(props.get("--vm-safe-left"), "59px");
    assert.equal(props.get("--vm-safe-bottom"), "21px");
    say(false);
    assert.equal(filled(), false);
    assert.equal(props.size, 0);
  });

  void test("a page's insets are taken only as numbers from 0 to 200", () => {
    assert.deepEqual(safeInsetsOf(null), NO_INSETS);
    assert.deepEqual(
      safeInsetsOf({ top: 59, right: -3, bottom: "34", left: 9999 }),
      { top: 59, right: 0, bottom: 0, left: 200 },
    );
  });
});

void suite("whether a host offers its own fullscreen", () => {
  void test("one that lists its display modes is taken at its list", () => {
    assert.equal(
      hostOffersFullscreen({
        mode: "inline",
        modes: ["inline", "fullscreen"],
        refused: false,
      }),
      true,
    );
    assert.equal(
      hostOffersFullscreen({
        mode: "inline",
        modes: ["inline"],
        refused: false,
      }),
      false,
    );
  });

  void test("one that lists none, as Microsoft 365 Copilot, is offered it until it answers with another mode", () => {
    assert.equal(
      hostOffersFullscreen({
        mode: "inline",
        modes: undefined,
        refused: false,
      }),
      true,
    );
    assert.equal(
      hostOffersFullscreen({
        mode: undefined,
        modes: undefined,
        refused: true,
      }),
      false,
    );
  });

  void test("a view shown fullscreen is, whatever the host listed", () => {
    assert.equal(
      hostOffersFullscreen({
        mode: "fullscreen",
        modes: ["inline"],
        refused: true,
      }),
      true,
    );
  });
});
