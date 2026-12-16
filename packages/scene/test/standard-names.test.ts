/**
 * The standard library's names, which a host that draws nothing reads
 * (standard-names.ts), name the components and the "vizmode" module's
 * exports std.ts holds, in their order, which readouts and guides list.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { offered } from "../src/component.ts";
import { STANDARD_NAMES, VIZMODE_NAMES } from "../src/standard-names.ts";
import { STANDARD_COMPONENTS, VIZMODE_MODULE } from "../src/std.ts";

/** What one list has that the other lacks, in words. */
function difference(held: readonly string[], named: readonly string[]): string {
  const missing = held.filter((n) => !named.includes(n));
  const extra = named.filter((n) => !held.includes(n));
  return [
    missing.length > 0 ? `add ${missing.join(", ")}` : "",
    extra.length > 0 ? `remove ${extra.join(", ")}` : "",
    missing.length + extra.length === 0 ? "put them in std.ts's order" : "",
  ]
    .filter((s) => s !== "")
    .join("; ");
}

void suite("the standard library's names", () => {
  void test("are the components STANDARD_COMPONENTS offers, in its order", () => {
    const held = offered(STANDARD_COMPONENTS);
    assert.deepEqual(
      STANDARD_NAMES,
      held,
      `standard-names.ts's STANDARD_NAMES: ${difference(held, STANDARD_NAMES)}`,
    );
  });

  void test("are every name VIZMODE_MODULE exports, in its order", () => {
    const held = Object.keys(VIZMODE_MODULE);
    assert.deepEqual(
      VIZMODE_NAMES,
      held,
      `standard-names.ts's VIZMODE_NAMES: ${difference(held, VIZMODE_NAMES)}`,
    );
  });
});
