/**
 * What scene_guide answers, page by page: every answer within the
 * budget, so no client keeps it out of the model's context as a file of
 * escaped JSON, and a guide in parts losing nothing to its parts.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS, isBodyPlan, offered } from "@vizmode/scene";
import { kindOf } from "@vizmode/scene/fold";
import { PLAN_MOTIONS } from "@vizmode/scene/plan-motions";
import {
  DRAWINGS_PAGES,
  GUIDE_ALIASES,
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
  isDrawingsPage,
  PAGE_NAME_MAX,
  listedPages,
  noPage,
  quotedName,
  pagesNamed,
  whichPage,
} from "../src/guides.ts";
import type { Topic } from "../src/guides.ts";
import { searchAnswer } from "../src/catalog.ts";
import { CORE, DRAWN_BY_NAME, manual, standardList } from "../src/primer.ts";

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

  // scene_library with no names gives each component one line, its
  // description's first sentence, and grows with every component.
  void test("each component's first sentence is a line of the list", () => {
    const long = [...STANDARD_COMPONENTS]
      .filter(([, c]) => c.aliasOf === undefined)
      .map(([n, c]) => [n, (c.describe ?? "").split(/(?<=\.)\s/)[0]!] as const)
      .filter(([, first]) => first.length > 200)
      .map(([n, first]) => `${n}'s is ${first.length} characters`);
    assert.deepEqual(long, []);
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

  void test("a page's former name answers as the page, and is listed nowhere", () => {
    assert.equal(GUIDE_ALIASES["figures/birds-and-bats"], "figures/birds");
    assert.equal(GUIDE_ALIASES["figures/frogs"], "figures/amphibians");
    for (const [old, now] of Object.entries(GUIDE_ALIASES)) {
      assert.ok(GUIDE_PAGES.includes(now), now);
      assert.ok(!GUIDE_PAGES.includes(old), old);
      assert.equal(page(old), page(now));
      for (const listed of [
        page(old.split("/")[0]!),
        manual(STANDARD_COMPONENTS),
      ]) {
        assert.doesNotMatch(listed, new RegExp(`${old}\\b(?!-)`), old);
      }
      // Nor by its own name, as the contents print the others, on a
      // line of its own or among the drawings' pages.
      assert.doesNotMatch(
        page(old.split("/")[0]!),
        new RegExp(
          `\\n {2}${old.split("/")[1]!}(?::|\\n)|[:,] ${old.split("/")[1]!}(?:,|\\n|$)`,
        ),
        old,
      );
    }
  });

  void test("a topic in parts answers with its contents alone, small; a part with itself", () => {
    const diagrams = page("diagrams");
    assert.match(
      diagrams,
      /^GUIDE: diagrams, in parts, each with its components' full props\. This answer is the contents, each part by its name after "diagrams\/": read the parts you need, starting with scene_guide \{"topic": "diagrams\/layout"\}, which the rest build on\.\n {2}layout: [^\n]* \(Box, Row, Column, Grid, Group, Bundle\)\n/,
    );
    for (const p of guideParts("diagrams")) {
      assert.match(diagrams, new RegExp(`\\n {2}${p.name}: `));
    }
    // A line is the page's name alone exactly when the part holds what
    // its name says and names no component; every other line says what
    // the page holds after a colon, but for the pages of drawings ready
    // by name, named together on one line and on no other. The guide's
    // name is said once, above them, and on no line.
    for (const topic of ["components", "diagrams", "figures"] as const) {
      const lines = page(topic).split("\n");
      const drawn = lines.filter((l) => l.startsWith(`  ${DRAWINGS_PAGES}: `));
      const pages = guideParts(topic).filter(isDrawingsPage);
      assert.equal(drawn.length, pages.length > 0 ? 1 : 0, topic);
      if (pages.length > 0) {
        assert.deepEqual(
          drawn[0]!.slice(`  ${DRAWINGS_PAGES}: `.length).split(", "),
          pages.map((p) => p.name),
          topic,
        );
      }
      for (const p of guideParts(topic)) {
        if (isDrawingsPage(p)) {
          // Search names it with each drawing, so it says nothing of
          // what it holds, and a new drawing adds nothing here.
          assert.equal(p.holds, undefined, p.name);
          assert.ok(!lines.includes(`  ${p.name}`), p.name);
          assert.ok(!lines.some((l) => l.startsWith(`  ${p.name}: `)), p.name);
          continue;
        }
        const bare =
          p.holds === p.name && p.components.every((c) => isBodyPlan(c));
        const at = `  ${p.name}`;
        assert.equal(lines.includes(at), bare, at);
        assert.equal(
          lines.some((l) => l.startsWith(`${at}: `)),
          !bare,
          at,
        );
      }
      assert.ok(lines[0]!.includes(`by its name after "${topic}/"`), topic);
      assert.deepEqual(
        lines.slice(1).filter((l) => l.includes(`${topic}/`)),
        [],
        topic,
      );
    }
    assert.ok(page("figures").includes(", ticks, "));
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
      /\nThe diagrams guide's other parts, each after "diagrams\/": layout, shapes, [^\n]*; scene_guide \{"topic": "diagrams"\} says what each covers\.$/,
    );
    // A guide in one piece answers whole, as it always has.
    assert.equal(page("motion"), guideText("motion", STANDARD_COMPONENTS));
    assert.equal(guidePageFor("Belt"), "motion");
  });

  void test("scene_guide's schema lists the guides and the pages read from the contents, as long with one page of drawings as with all", () => {
    const drawn = GUIDE_PAGES.filter((p) => {
      const [t, name] = p.split("/") as [Topic, string | undefined];
      const part = guideParts(t).find((q) => q.name === name);
      return part !== undefined && isDrawingsPage(part);
    });
    assert.ok(drawn.length > 1);
    assert.deepEqual(
      listedPages(),
      GUIDE_PAGES.filter((p) => !drawn.includes(p)),
    );
    for (const t of TOPICS) {
      assert.ok(listedPages().includes(t), t);
    }
    const one = GUIDE_PAGES.filter((p) => p === drawn[0] || !drawn.includes(p));
    assert.equal(
      JSON.stringify(listedPages(one)).length,
      JSON.stringify(listedPages()).length,
    );
    // A name that is no page is told the pages nearest it.
    assert.match(
      noPage("figures/brids"),
      /^no guide page "figures\/brids"; the nearest are "figures\/birds", /,
    );
    assert.match(noPage("sequnce"), /the nearest are "diagrams\/sequence", /);
    // No page's name, nor a former one, is longer than PAGE_NAME_MAX, and
    // a name past twice that is near none, measured or not.
    assert.ok(
      [...GUIDE_PAGES, ...Object.keys(GUIDE_ALIASES)].every(
        (n) => n.length <= PAGE_NAME_MAX,
      ),
    );
    assert.ok(
      [...GUIDE_PAGES, ...Object.keys(GUIDE_ALIASES)].some(
        (n) => n.length === PAGE_NAME_MAX,
      ),
    );
    const long = "x".repeat(1 << 20);
    assert.deepEqual(pagesNamed(long), []);
    assert.equal(
      noPage(long),
      `no guide page "${"x".repeat(PAGE_NAME_MAX)}…": no page's name is longer than ${PAGE_NAME_MAX} characters, and this is ${1 << 20}. Leave "topic" out for the manual, which lists the guides; a guide in parts lists its pages, as {"topic": "figures"} does, and search names the page of each drawing it finds.`,
    );
    assert.equal(quotedName("figures/birds"), "figures/birds");
  });

  void test("a part's own name, as the contents print it, answers as the part", () => {
    for (const t of TOPICS) {
      for (const p of guideParts(t)) {
        const full = `${t}/${p.name}`;
        assert.deepEqual(pagesNamed(full), [full]);
        // Each is the only page of its name, so what is printed is enough.
        assert.deepEqual(pagesNamed(p.name), [full]);
        assert.equal(page(p.name), page(full));
      }
      assert.deepEqual(pagesNamed(t), [t]);
    }
    assert.match(
      page("birds"),
      /^GUIDE: figures\/birds, a part of the figures/,
    );
    assert.deepEqual(pagesNamed("birds-and-bats"), ["figures/birds"]);
    for (const none of ["nothing", "figures/nothing", "constructor", ""]) {
      assert.deepEqual(pagesNamed(none), [], none);
      assert.throws(() => page(none), /no guide "/);
    }
  });

  void test("a name two guides have a page of needs the full name, and is told which there are", () => {
    const pages = ["code", "a", "a/maps", "a/code", "b", "b/maps", "b/waves"];
    const former = { "a/tides": "b/waves", "b/surf": "b/waves", "b/old": "a" };
    const named = (name: string) => pagesNamed(name, pages, former);
    assert.deepEqual(named("maps"), ["a/maps", "b/maps"]);
    assert.equal(
      whichPage("maps", named("maps")),
      'more than one guide has a page named "maps"; ask for one by its full name: a/maps, b/maps',
    );
    assert.deepEqual(named("a/maps"), ["a/maps"]);
    assert.deepEqual(named("b/maps"), ["b/maps"]);
    // A whole guide's name is the guide's, and the part has its full one.
    assert.deepEqual(named("code"), ["code"]);
    assert.deepEqual(named("a/code"), ["a/code"]);
    // A former name counts only where no page has it now.
    assert.deepEqual(named("waves"), ["b/waves"]);
    assert.deepEqual(named("tides"), ["b/waves"]);
    assert.deepEqual(named("a/tides"), ["b/waves"]);
    assert.deepEqual(named("surf"), ["b/waves"]);
  });

  void test("scene_library's list has a line for each component, and one for all that draw a thing by name, which no plan lengthens", () => {
    const list = standardList(STANDARD_COMPONENTS);
    assert.equal(list.filter((l) => l === DRAWN_BY_NAME).length, 1);
    // It says how one is found, and where the pages are listed.
    assert.match(DRAWN_BY_NAME, /scene_library \{"assets": "octopus"\}/);
    assert.match(DRAWN_BY_NAME, /scene_guide \{"topic": "figures"\}/);
    for (const name of offered(STANDARD_COMPONENTS)) {
      const page = guidePageFor(name);
      const line = `standard  ${name}: `;
      const at = list.filter((l) => l.startsWith(line));
      if (isBodyPlan(name)) {
        assert.deepEqual(at, [], name);
      } else {
        assert.equal(at.length, 1, name);
        assert.ok(
          at[0]!.endsWith(page === undefined ? "." : `(${page})`),
          at[0],
        );
      }
    }
    // One plan in the library or all of them, the list is as long.
    const one = new Map(
      [...STANDARD_COMPONENTS].filter(([n]) => !isBodyPlan(n)),
    );
    assert.ok(!standardList(one).includes(DRAWN_BY_NAME));
    one.set("Quadruped", STANDARD_COMPONENTS.get("Quadruped")!);
    assert.equal(standardList(one).join("\n").length, list.join("\n").length);
  });

  void test("the manual lists each component under the page that covers it", () => {
    const m = manual(STANDARD_COMPONENTS);
    const index = m.slice(m.indexOf("\nMore, under"), m.indexOf("\n\nGUIDES"));
    // Each page's heading, then its components, a line each.
    const under = new Map<string, string>();
    let page = "";
    for (const line of index.split("\n").slice(2)) {
      // The one entry for every drawing ready by name, which the next test reads.
      if (
        /^drawn by name \(|^ {2}Any animal, plant, fungus, cell or virus /.test(
          line,
        )
      ) {
        continue;
      }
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
        assert.equal(
          under.get(name),
          isBodyPlan(name) ? undefined : guidePageFor(name),
          name,
        );
      }
    }
    assert.equal(under.get("Sequence"), "diagrams/sequence");
    assert.equal(under.get("Plot"), "math");
  });

  void test("the manual has one entry for every drawing ready by name, whose length no body plan adds to, and which leads to each plan's page", () => {
    const m = manual(STANDARD_COMPONENTS);
    const entry =
      /\ndrawn by name \((.*)\):\n {2}(Any animal, plant, fungus, cell or virus .*)\n/.exec(
        m,
      );
    assert.ok(entry !== null, "the manual's entry for the drawings by name");
    assert.ok(m.indexOf(entry[0]) > m.indexOf("\nfigures/people:"));
    assert.ok(m.indexOf(entry[0]) < m.indexOf("\nfigures/things:"));
    // It says how one is found, and where each plan is taught.
    assert.match(entry[2]!, /scene_library \{"assets": "horse"\}/);
    // It says that how things work is drawn too, as the library's list
    // does, and the first thing read sends a process to search as well.
    assert.match(entry[2]!, /, and how [^.]*works\./);
    assert.match(entry[2]!, /\("how taste works"\)/);
    assert.match(entry[1]!, /scene_guide \{"topic": "figures"\}/);
    assert.match(
      m,
      /Animals, plants and the body's organs do: look for one, or for how a thing works, [^\n]*"assets"/,
    );
    const contents = page("figures");
    const plans = offered(STANDARD_COMPONENTS).filter(isBodyPlan);
    assert.ok(plans.length >= 13);
    // What scene_library doesn't find, the contents name.
    assert.match(contents, /\n {2}people: [^\n]*\(Person, Bubble\)/);
    const drawn = contents
      .split("\n")
      .find((l) => l.startsWith(`  ${DRAWINGS_PAGES}: `))!
      .slice(`  ${DRAWINGS_PAGES}: `.length)
      .split(", ");
    for (const name of plans) {
      // Its page is named in the contents, among the drawings' pages, and
      // not what draws it; scene_library, finding a drawing, names both.
      const at = guidePageFor(name)!;
      assert.ok(drawn.includes(at.replace("figures/", "")), name);
      assert.match(
        searchAnswer("it", [
          { name: "it", title: "It", views: [], parts: [], use: name },
        ] as unknown as Parameters<typeof searchAnswer>[1]),
        new RegExp(`drawn by ${name} \\(guide: ${at}\\)`),
      );
      // What the entry says of every one of them is true of it.
      const { props } = STANDARD_COMPONENTS.get(name)!;
      const shape = (props as unknown as { shape: Record<string, unknown> })
        .shape;
      assert.ok("asset" in shape, name);
      // A mood is an animal's and a plant's: a cell, a virus, a
      // feather, a gill, an alveolus, an ear, a molar, the skin, a trait, a
      // disease, a crowd, the body's responses, medicine, a process, a
      // stretch of life's history, a laboratory's measurement, a look
      // inside the body and a fungus have their counts instead, if they move
      // at all. An animal or a plant always moves, by its mood or, drawn for
      // one thing it does, by that.
      const moodless =
        [
          "cell",
          "virus",
          "feather",
          "gill",
          "alveolus",
          "ear",
          "molar",
          "trait",
          "disease",
          "injury",
          "integument",
          "crowd",
          "response",
          "medicine",
          "process",
          "history",
          "cycle",
          "measurement",
          "imaging",
          "procedure",
        ].includes(kindOf(name)) || at === guidePageFor("Fungus");
      assert.ok(
        moodless
          ? !("mood" in shape)
          : "mood" in shape || PLAN_MOTIONS[name]!.length > 0,
        name,
      );
    }
    // One plan in the library or all of them, the entry is the same.
    const one = new Map(
      [...STANDARD_COMPONENTS].filter(([n]) => !isBodyPlan(n)),
    );
    assert.doesNotMatch(manual(one), /\ndrawn by name \(/);
    one.set("Quadruped", STANDARD_COMPONENTS.get("Quadruped")!);
    assert.equal(manual(one).length, m.length);
  });
});
