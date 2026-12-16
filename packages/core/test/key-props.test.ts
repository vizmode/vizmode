/**
 * The manual's line for each standard component names the props a
 * first use needs, read from its schema (key-props.ts): every name it
 * gives is one the component takes, and every component has a line.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS, isBodyPlan, offered } from "@vizmode/scene";
import { KEY_PROPS, keyProps, missingKeyProps } from "../src/key-props.ts";
import { CORE, manual } from "../src/primer.ts";

void suite("key props", () => {
  void test("every prop a manual line names is in its component's schema", () => {
    for (const name of Object.keys(KEY_PROPS)) {
      const comp = STANDARD_COMPONENTS.get(name);
      assert.ok(comp !== undefined, `${name} is no standard component`);
      assert.deepEqual(missingKeyProps(name, comp), [], name);
    }
  });

  void test("a name the schema lacks is caught, an item key too", () => {
    const callouts = STANDARD_COMPONENTS.get("Callouts")!;
    assert.deepEqual(
      missingKeyProps("Callouts", callouts, [
        "labels{to,txt}",
        "sides",
        "open",
      ]),
      ["Callouts.labels.txt", "Callouts.sides"],
    );
  });

  void test("every standard component but the core and the body plans has a line with its key props", () => {
    const m = manual(STANDARD_COMPONENTS);
    for (const name of offered(STANDARD_COMPONENTS)) {
      if (CORE.includes(name) || isBodyPlan(name)) {
        assert.equal(KEY_PROPS[name], undefined, `${name} needs none`);
        continue;
      }
      assert.ok(KEY_PROPS[name] !== undefined, `${name} has no key props`);
      const props = keyProps(name, STANDARD_COMPONENTS.get(name)!)!;
      assert.ok(
        m.includes(`\n  ${name}(${props}): `),
        `${name}'s line gives its key props`,
      );
    }
  });

  void test("kinds come from the schema: ids, items of a list, defaults, meanings", () => {
    const line = (name: string) =>
      keyProps(name, STANDARD_COMPONENTS.get(name)!);
    assert.equal(
      line("Callouts"),
      "labels: [{to, text, side?}], around?: id|ids, open?: id|ids (leaders may cross them), size=0.3",
    );
    assert.equal(
      line("Row"),
      'items: ids, gap=0.6, align="center" (center|start|end)',
    );
    assert.equal(
      line("Dial"),
      "stages: [string|{…}], value=0 (turns from the first stage's start), start=90 (where that is, in degrees counterclockwise from the right)",
    );
    assert.match(line("Slider")!, /^param: string, label\?: string, width=3, /);
    assert.match(line("Icon")!, /^name: string \(one figures\/things lists\)/);
    assert.match(line("Math")!, /colors\?: \{…\} \(by \\cssId key\)/);
  });

  void test("the manual sends a first use to search for every prop, as models use what the manual names (notebooks/authoring.md, 2026-12-12)", () => {
    assert.match(
      manual(STANDARD_COMPONENTS),
      /Not all: before a component's first use, scene_guide \{"search": "Callouts"\} gives every prop and its guide\./,
    );
  });
});
