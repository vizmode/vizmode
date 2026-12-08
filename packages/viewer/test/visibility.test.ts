import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Observers, Signals } from "../src/visibility.ts";
import { NEAR_MARGIN, Sight, near, seen, watch } from "../src/visibility.ts";

const ALL: Signals = { inView: true, nearView: true, shown: true, sized: true };

void suite("whether a story can be seen", () => {
  void test("only in view, its page shown, and with size", () => {
    assert.equal(seen(ALL), true);
    assert.equal(seen({ ...ALL, inView: false }), false, "scrolled away");
    assert.equal(seen({ ...ALL, shown: false }), false, "another tab");
    assert.equal(seen({ ...ALL, sized: false }), false, "a frame of 0×0");
  });

  void test("near within a screen of the viewport, but never hidden or without size", () => {
    assert.equal(near({ ...ALL, inView: false }), true);
    assert.equal(near({ ...ALL, inView: false, nearView: false }), false);
    assert.equal(near({ ...ALL, shown: false }), false);
    assert.equal(near({ ...ALL, sized: false }), false);
  });
});

void suite("Sight", () => {
  void test("says each change of whether it can be seen, once", () => {
    const sight = new Sight(ALL);
    const heard: boolean[] = [];
    sight.onChange((v) => heard.push(v));
    sight.update({ inView: false });
    sight.update({ shown: false });
    sight.update({ inView: true });
    sight.update({ shown: true });
    sight.update({ sized: true });
    assert.deepEqual(heard, [false, true]);
  });

  void test("is near from the first time it is, and stays so", async () => {
    const sight = new Sight({
      inView: false,
      nearView: false,
      shown: true,
      sized: true,
    });
    assert.equal(sight.neared, false);
    let resolved = false;
    void sight.nearing().then(() => (resolved = true));
    sight.update({ nearView: true, shown: false });
    await Promise.resolve();
    assert.equal(resolved, false, "hidden, it is not near");
    sight.update({ shown: true });
    await Promise.resolve();
    assert.equal(resolved, true);
    sight.update({ nearView: false });
    assert.equal(sight.neared, true);
    await sight.nearing();
  });
});

/** Observers run by hand, each callback kept to call. */
function fakes(o: { observes?: boolean; sized?: boolean; shown?: boolean }) {
  const told: Record<string, (v: boolean) => void> = {};
  const margins: string[] = [];
  const observers: Observers = {
    intersection: (_target, margin, callback) => {
      margins.push(margin);
      told[margin] = callback;
      return o.observes ?? true;
    },
    size: (_target, callback) => {
      told.size = callback;
      return o.sized ?? true;
    },
    page: (callback) => {
      told.page = callback;
      return o.shown ?? true;
    },
  };
  return { observers, told, margins };
}

const TARGET = {} as Element;

void suite("watch", () => {
  void test("takes a story as out of view until the observer first says", () => {
    const { observers, told, margins } = fakes({});
    const sight = watch(TARGET, observers);
    assert.deepEqual(margins, ["0px", NEAR_MARGIN]);
    assert.equal(sight.visible, false);
    assert.equal(sight.neared, false);
    told[NEAR_MARGIN]!(true);
    assert.equal(sight.neared, true, "near, a screen away");
    assert.equal(sight.visible, false);
    told["0px"]!(true);
    assert.equal(sight.visible, true);
  });

  void test("goes out of sight with its page hidden, or its size gone", () => {
    const { observers, told } = fakes({});
    const sight = watch(TARGET, observers);
    told["0px"]!(true);
    told[NEAR_MARGIN]!(true);
    told.page!(false);
    assert.equal(sight.visible, false);
    told.page!(true);
    told.size!(false);
    assert.equal(sight.visible, false);
    told.size!(true);
    assert.equal(sight.visible, true);
  });

  void test("where nothing can tell whether it is in view, takes it as in view", () => {
    const { observers } = fakes({ observes: false });
    const sight = watch(TARGET, observers);
    assert.equal(sight.visible, true);
    assert.equal(sight.neared, true);
  });

  void test("a story hidden or 0×0 from the start is neither near nor seen", () => {
    const hidden = fakes({ shown: false, observes: false });
    assert.equal(watch(TARGET, hidden.observers).neared, false);
    const empty = fakes({ sized: false, observes: false });
    assert.equal(watch(TARGET, empty.observers).visible, false);
  });
});
