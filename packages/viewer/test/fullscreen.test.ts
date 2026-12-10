import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { PageFill } from "../src/fullscreen.ts";
import { pageFill } from "../src/fullscreen.ts";

/** A page around the frame that fills its window when asked, or never. */
function fakePage(able: boolean) {
  let tell: ((filling: boolean) => void) | null = null;
  const asked: boolean[] = [];
  const page: PageFill = {
    able: (onChange) => {
      tell = onChange;
      return Promise.resolve(able);
    },
    fill: (on) => asked.push(on),
  };
  return { page, asked, say: (filling: boolean) => tell?.(filling) };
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
});
