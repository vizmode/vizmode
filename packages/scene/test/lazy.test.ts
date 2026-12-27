import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { Component } from "../src/component.ts";
import { DESCRIBED, component, z } from "../src/component.ts";
import {
  describedBy,
  lazyComponent,
  lazyNamed,
  lazyNames,
  loadComponents,
  loadDescriptions,
  loadedNames,
  takeMissed,
} from "../src/lazy.ts";
import { PendingError, retryOthers } from "../src/pending.ts";
import { RenderError } from "../src/render-error.ts";
import { isUnloaded } from "../src/shape.ts";

const BRAND = Symbol.for("vizmode.component");

/** A component and a stand-in for it, with how often it was loaded. */
function standIn(name: string): {
  real: Component;
  lazy: Component;
  loads: () => number;
  fail: (yes: boolean) => void;
} {
  const real = component({
    describe: `${name}, drawn`,
    aliasOf: "Quadruped",
    props: z.object({ size: z.number().default(1) }),
    render: () => [],
  }) as unknown as Component;
  let loads = 0;
  let failing = false;
  const lazy = lazyComponent(
    name,
    Object.keys(real),
    { describe: `${name}, drawn`, aliasOf: "Quadruped" },
    () => {
      loads++;
      return failing
        ? Promise.reject(new Error("the chunk did not load"))
        : Promise.resolve(real);
    },
  );
  return {
    real,
    lazy,
    loads: () => loads,
    fail: (yes) => {
      failing = yes;
    },
  };
}

/** What a stand-in throws when it is drawn. */
function asked(lazy: Component): unknown {
  try {
    lazy.render({}, {} as never);
  } catch (err) {
    return err;
  }
  return undefined;
}

void suite("a stand-in component", () => {
  void test("answers its data and its keys without loading", () => {
    const { real, lazy, loads } = standIn("Alpha");
    const fields = lazy as unknown as Record<string | symbol, unknown>;
    assert.equal(fields[BRAND], true);
    assert.equal(fields.describe, "Alpha, drawn");
    assert.equal(fields.aliasOf, "Quadruped");
    assert.equal(fields.arranges, undefined);
    assert.ok("render" in lazy);
    assert.ok(!("arranges" in lazy));
    assert.deepEqual(Object.keys(lazy), Object.keys(real));
    assert.equal(loads(), 0);
    assert.deepEqual(takeMissed(), []);
  });

  void test("asked for its code, starts loading, waits, and is noted as missed", async () => {
    const { real, lazy, loads } = standIn("Beta");
    let pending: unknown;
    try {
      lazy.render([] as never, {} as never);
    } catch (err) {
      pending = err;
    }
    assert.ok(pending instanceof PendingError);
    assert.match(pending.message, /the Beta drawing/);
    assert.deepEqual(takeMissed(), ["Beta"]);
    assert.deepEqual(takeMissed(), []);
    await pending.ready;
    assert.equal(Reflect.get(lazy, "render"), Reflect.get(real, "render"));
    assert.equal(lazy.props, real.props);
    assert.equal(loads(), 1);
    assert.deepEqual(takeMissed(), []);
  });

  void test("loads once however often it is asked, and again after a failure", async () => {
    const { real, lazy, loads, fail } = standIn("Gamma");
    fail(true);
    await assert.rejects(loadComponents(["Gamma"]), /did not load/);
    fail(false);
    await Promise.all([
      loadComponents(["Gamma", "Gamma"]),
      loadComponents(["Gamma"]),
    ]);
    assert.equal(Reflect.get(lazy, "render"), Reflect.get(real, "render"));
    assert.equal(loads(), 2);
    await loadComponents(["Gamma", "NoSuchPlan"]);
    assert.equal(loads(), 2);
  });

  void test("failed, says why its node is left out, and asks again only at a real need", async (t) => {
    t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"] });
    const { real, lazy, loads, fail } = standIn("Epsilon");
    fail(true);
    // Loaded ahead, a failure is no one's yet: drawn, it is tried again.
    await assert.rejects(loadComponents(["Epsilon"]), /did not load/);
    const waiting = asked(lazy);
    assert.ok(waiting instanceof PendingError);
    await assert.rejects(waiting.ready, /did not load/);
    t.mock.timers.tick(3_600_000);
    for (let i = 0; i < 3; i++) {
      assert.ok(lazy.props.safeParse({ any: "props" }).success);
      const said = asked(lazy);
      assert.ok(said instanceof RenderError);
      assert.match(said.message, /^the code of Epsilon did not load/);
      assert.ok(isUnloaded(said.message));
    }
    assert.equal(lazy.bounds, undefined);
    assert.equal(loads(), 2);
    fail(false);
    assert.ok(retryOthers());
    assert.ok(!retryOthers(), "nothing failed any more");
    const again = asked(lazy);
    assert.ok(again instanceof PendingError);
    await again.ready;
    assert.equal(loads(), 3);
    assert.equal(lazy.props, real.props);
    assert.deepEqual(takeMissed(), ["Epsilon"]);
  });

  void test("is found in a text by its whole name", () => {
    standIn("Delta");
    assert.ok(lazyNames().includes("Delta"));
    assert.deepEqual(lazyNamed('{"use":"Delta","props":{}}'), ["Delta"]);
    assert.deepEqual(lazyNamed('{"use":"Deltas","id":"aDelta"}'), []);
  });

  void test("is described by its description made at build, once loaded, asking nothing of its code", async () => {
    const { lazy, loads } = standIn("Described");
    const c = lazy as unknown as Record<symbol, unknown>;
    assert.equal(c[DESCRIBED], undefined, "not before the descriptions load");
    let fetched = 0;
    describedBy(() => {
      fetched++;
      return Promise.resolve({ Described: { signature: "Described()" } });
    });
    await loadDescriptions();
    await loadDescriptions();
    assert.equal(fetched, 1, "loaded once");
    assert.deepEqual(c[DESCRIBED], { signature: "Described()" });
    assert.equal(loads(), 0);
    assert.deepEqual(takeMissed(), []);
    assert.ok(!loadedNames().includes("Described"));
    await loadComponents(["Described"]);
    assert.ok(loadedNames().includes("Described"));
    assert.deepEqual(c[DESCRIBED], { signature: "Described()" });
  });
});
