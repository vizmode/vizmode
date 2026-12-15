/**
 * What scene_guide answers, page by page: every answer within the
 * budget, so no client keeps it out of the model's context as a file of
 * escaped JSON, and a guide in parts losing nothing to its parts.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS, offered } from "@vizmode/scene";
import {
  GUIDE_ANSWER_BUDGET,
  GUIDE_PAGES,
  MANUAL_BUDGET,
  TOPICS,
  guideFor,
  guidePage,
  guidePageFor,
  guideParts,
  guideSections,
  guideText,
} from "../src/guides.ts";
import { CORE, manual } from "../src/primer.ts";

const page = (name: string) => guidePage(name, STANDARD_COMPONENTS);

void suite("guide pages", () => {
  void test("every answer fits the budget, and the manual its own", () => {
    for (const name of GUIDE_PAGES) {
      const text = page(name);
      assert.ok(
        text.length <= GUIDE_ANSWER_BUDGET,
        `${name} is ${text.length} characters, over ${GUIDE_ANSWER_BUDGET}`,
      );
    }
    // Locally, and as the hosted service says it, with sharing by link.
    for (const links of [false, true]) {
      const m = manual(STANDARD_COMPONENTS, "developers", links).length;
      assert.ok(m <= MANUAL_BUDGET, `the manual is ${m} characters`);
    }
    const m = manual(STANDARD_COMPONENTS).length;
    assert.ok(m <= MANUAL_BUDGET, `the manual is ${m} characters`);
  });

  void test("every topic still answers, and the large ones come in parts", () => {
    for (const t of TOPICS) {
      assert.ok(GUIDE_PAGES.includes(t), t);
    }
    assert.deepEqual(
      TOPICS.filter((t) => guideParts(t).length > 0),
      ["components", "diagrams", "figures"],
    );
    assert.ok(GUIDE_PAGES.includes("diagrams/sequence"));
    assert.throws(
      () => page("diagrams/nothing"),
      /no guide "diagrams\/nothing"; the guides are components, components\/writing, components\/changing, diagrams, diagrams\/layout/,
    );
  });

  void test("a guide in parts puts each of its sections and components in exactly one part", () => {
    for (const t of TOPICS) {
      const parts = guideParts(t);
      if (parts.length === 0) {
        continue;
      }
      const { sections } = guideSections(t);
      const held = parts.flatMap((p) => p.sections);
      assert.deepEqual(
        [...held].sort(),
        [...sections.keys()].sort(),
        `${t}'s parts hold its sections once each`,
      );
      const comps = parts.flatMap((p) => p.components);
      assert.equal(new Set(comps).size, comps.length, `${t}: once each`);
      for (const name of comps) {
        assert.equal(guideFor(name), t, name);
      }
      // Nothing of the whole is lost: each section's text is in its part.
      const whole = guideText(t, STANDARD_COMPONENTS);
      for (const p of parts) {
        const text = page(`${t}/${p.name}`);
        for (const h of p.sections) {
          assert.ok(text.includes(sections.get(h)!), `${t}/${p.name}: ${h}`);
          assert.ok(whole.includes(sections.get(h)!));
        }
        for (const name of p.components) {
          assert.match(text, new RegExp(`\\n {2}${name}\\(`), name);
          assert.equal(guidePageFor(name), `${t}/${p.name}`);
        }
      }
    }
  });

  void test("a topic in parts answers with its contents alone, small; a part with itself", () => {
    const diagrams = page("diagrams");
    assert.match(
      diagrams,
      /^GUIDE: diagrams, in parts, each with its components' full props\. This answer is the contents: read the parts you need by name, starting with scene_guide \{"topic": "diagrams\/layout"\}, which the rest build on\.\n {2}diagrams\/layout: [^\n]* \(Box, Row, Column, Grid, Group, Bundle\)\n/,
    );
    for (const p of guideParts("diagrams")) {
      assert.match(diagrams, new RegExp(`\\n {2}diagrams/${p.name}: `));
    }
    assert.doesNotMatch(diagrams, /COMPONENTS|\nLAYOUT\n/);
    for (const topic of ["components", "diagrams", "figures"]) {
      const n = page(topic).length;
      assert.ok(n < 3_000, `${topic}'s contents are ${n} characters`);
    }
    const sequence = page("diagrams/sequence");
    assert.match(
      sequence,
      /^GUIDE: diagrams\/sequence, a part of the diagrams guide: who sends what to whom/,
    );
    assert.match(sequence, /\n {2}Sequence\(/);
    assert.match(sequence, /\nWHO SENDS WHAT TO WHOM\n/);
    assert.doesNotMatch(sequence, /\nLAYOUT\n/);
    assert.match(
      sequence,
      /\nThe diagrams guide's other parts: diagrams\/layout, diagrams\/shapes, [^\n]*; scene_guide \{"topic": "diagrams"\} says what each covers\.$/,
    );
    // A guide in one piece answers whole, as it always has.
    assert.equal(page("motion"), guideText("motion", STANDARD_COMPONENTS));
    assert.equal(guidePageFor("Belt"), "motion");
  });

  void test("the manual lists each component under the page that covers it", () => {
    const m = manual(STANDARD_COMPONENTS);
    const index = m.slice(m.indexOf("\nMore, under"), m.indexOf("\nYour own"));
    // Each page's heading, then its components, a line each.
    const under = new Map<string, string>();
    let page = "";
    for (const line of index.split("\n").slice(2)) {
      const heading = /^([a-z0-9/]+):$/.exec(line);
      if (heading !== null) {
        page = heading[1]!;
        continue;
      }
      const name = /^ {2}([A-Z]\w*)\(/.exec(line)?.[1];
      assert.ok(name !== undefined, `not a component's line: ${line}`);
      under.set(name, page);
    }
    for (const name of offered(STANDARD_COMPONENTS)) {
      if (!CORE.includes(name)) {
        assert.equal(under.get(name), guidePageFor(name), name);
      }
    }
    assert.equal(under.get("Sequence"), "diagrams/sequence");
    assert.equal(under.get("Quadruped"), "figures/animals");
    assert.equal(under.get("Plot"), "math");
  });
});
