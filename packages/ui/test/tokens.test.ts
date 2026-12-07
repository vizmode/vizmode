/**
 * The design system's tokens against the brand's, and the components
 * against the tokens: a color the brand changes must change here too,
 * and a component may take its values only from a token.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import { suite, test } from "node:test";

const read = (rel: string) =>
  fs.readFileSync(new URL(rel, import.meta.url), "utf8");
const tokens = read("../src/tokens.css");
const components = read("../src/components.css");
const brand = read("../../../brand/tokens.css");

/** The brand's value for a token in a theme: its :root, or its light block. */
function brandValue(name: string, theme: "dark" | "light"): string | undefined {
  const light = brand.indexOf('\n[data-theme="light"] {');
  const block = theme === "dark" ? brand.slice(0, light) : brand.slice(light);
  return new RegExp(`--${name}:\\s*([^;]+);`).exec(block)?.[1]?.trim();
}

void suite("tokens", () => {
  void test("every color the brand names is the brand's, in both themes", () => {
    const names = [
      "vm-ground",
      "vm-raised",
      "vm-panel",
      "vm-page",
      "vm-surface",
      "vm-overlay",
      "vm-well",
      "vm-line",
      "vm-ink",
      "vm-dim",
      "vm-dim-text",
      "vm-between",
      "vm-cue",
    ];
    for (const name of names) {
      const m = new RegExp(`--${name}:\\s*light-dark\\((.+)\\);`).exec(tokens);
      assert.ok(m !== null, `${name} is stated for both themes`);
      // The two values, split at the comma between them, not inside rgba().
      const [light, dark] = splitPair(m[1]!);
      assert.equal(dark, brandValue(name, "dark"), `${name} dark`);
      assert.equal(light, brandValue(name, "light"), `${name} light`);
    }
  });

  void test("the components take their values from the tokens", () => {
    // Outside a token, a color is white for a switch's thumb or a shadow.
    const colors = [
      ...components.matchAll(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)/g),
    ].map((m) => m[0]);
    assert.deepEqual([...new Set(colors)].sort(), [
      "#ffffff",
      "rgba(0, 0, 0, 0.3)",
    ]);
    // Every token a component uses is one tokens.css defines.
    const defined = new Set(
      [...tokens.matchAll(/(--vm-[\w-]+):/g)].map((m) => m[1]),
    );
    for (const [, used] of components.matchAll(/var\((--vm-[\w-]+)/g)) {
      assert.ok(defined.has(used), `${used} is defined`);
    }
  });
});

function splitPair(s: string): [string, string] {
  let depth = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    depth += c === "(" ? 1 : c === ")" ? -1 : 0;
    if (c === "," && depth === 0) {
      return [s.slice(0, i).trim(), s.slice(i + 1).trim()];
    }
  }
  throw new Error(`not a pair: ${s}`);
}
