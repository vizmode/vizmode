import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import { TOPICS, guideFor, guideText } from "../src/guides.ts";
import { CORE, beatPrimer } from "../src/primer.ts";

void suite("guides", () => {
  void test("every standard component is taught: in the core, or in a guide", () => {
    for (const name of STANDARD_COMPONENTS.keys()) {
      assert.ok(
        CORE.includes(name) || guideFor(name) !== undefined,
        `${name} is in neither the core nor a guide`,
      );
    }
  });

  void test("each guide carries its components' full props", () => {
    for (const topic of TOPICS) {
      const text = guideText(topic, STANDARD_COMPONENTS);
      assert.match(text, new RegExp(`^GUIDE: ${topic}`));
    }
    assert.match(
      guideText("code", STANDARD_COMPONENTS),
      /Code\(source: string/,
    );
    const threeD = guideText("3d", STANDARD_COMPONENTS);
    for (const name of [
      "Surface(f: string",
      "Points(n=24",
      "Axes3D(length=2",
    ]) {
      assert.ok(threeD.includes(name), `the 3d guide carries ${name}`);
    }
  });

  void test("the core indexes every guide and every component", () => {
    const core = beatPrimer(STANDARD_COMPONENTS);
    for (const topic of TOPICS) {
      assert.match(core, new RegExp(`  ${topic}: `));
    }
    for (const name of STANDARD_COMPONENTS.keys()) {
      assert.match(core, new RegExp(`  ${name}[(:]`));
    }
  });
});
