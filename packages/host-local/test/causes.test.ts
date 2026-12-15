/**
 * Warnings and errors that name the cause and the fix (#192): each case
 * is one the test sessions' reports met, in a few small beats, with the
 * message it gave before written above what it says now.
 *
 * A layout warning names the node whose change caused it, what changed
 * and in which step, where that can be traced, and says nothing more
 * where it cannot. A word in another line says which line. An ordering
 * error names the words both steps start on. A remove ahead of the set
 * that re-places a node on it says to write the set first. A bare value
 * in a check's "params" points to "sweep". A crossing says how far the
 * words clear the line. Parts are named by their whole paths.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { Session } from "@vizmode/core";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-causes-");
let counter = 0;

async function session(): Promise<Session> {
  const id = `c${++counter}`;
  return Session.open(id, localHost({ session: id, shaper, tts: null, root }));
}

/** Commits every beat but the last, checks the last, and gives its lines. */
async function lastSaid(
  beats: readonly unknown[],
): Promise<{ errors: readonly string[]; warnings: readonly string[] }> {
  const s = await session();
  for (const beat of beats.slice(0, -1)) {
    const r = await s.submit(beat);
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
  }
  const r = await s.draft({ ...(beats.at(-1) as object), draft: true });
  return { errors: r.ok ? [] : r.errors, warnings: r.warnings };
}

/** The one line that matches, failing with every line when none does. */
function line(lines: readonly string[], pattern: RegExp): string {
  const found = lines.find((l) => pattern.test(l));
  assert.ok(found !== undefined, lines.join("\n"));
  return found;
}

/** A title at the top, a box at the bottom and a formula above the box. */
const STACKED = {
  script: [
    { say: "Money grows when interest compounds." },
    {
      add: {
        id: "title",
        use: "Text",
        props: { text: "Compound interest", size: 0.5 },
        place: { at: "top", margin: 0.4 },
      },
    },
    {
      add: {
        id: "chart",
        use: "Box",
        props: { label: "balance", width: 6, height: 2 },
        place: { at: "bottom", margin: 1.4 },
      },
    },
    {
      add: {
        id: "eq",
        use: "Text",
        props: { text: "A = P(1 + r)^t", size: 0.4 },
        place: { beside: "chart", side: "above", gap: 0.3 },
      },
    },
  ],
};

void suite("a layout warning names the node whose change caused it", () => {
  void test("a box that grows and pushes the node placed above it", async () => {
    const { warnings } = await lastSaid([
      STACKED,
      {
        script: [
          { say: "Over thirty years the balance climbs." },
          { set: "chart", props: { height: 5.75 }, at: "climbs" },
        ],
      },
    ]);
    // Before: node "title": its text "Compound interest" comes within
    // 0.14 of the text of "eq" one above the other, so the two read as
    // one; move them at least 0.03 further apart
    assert.match(
      line(warnings, /"title".* of "eq" one above the other/),
      /; "eq" moved 3\.75 up because "chart" grew 3\.75 taller in step 2 \(set "chart"\)$/,
    );
  });

  void test("a plot whose curve labels close in as a param animates keeps its box, so nothing it stands under moves", async () => {
    const { warnings } = await lastSaid([
      {
        params: { r: { value: 0.07, min: 0, max: 0.1 } },
        script: [
          { say: "Money grows when interest compounds." },
          {
            add: {
              id: "title",
              use: "Text",
              props: { text: "Compound interest vs. inflation", size: 0.45 },
              place: { at: "top", margin: 0.35 },
            },
          },
          {
            add: {
              id: "plot",
              use: "Plot",
              props: {
                x: [0, 30],
                y: [0, 10],
                xLabel: "years",
                width: 9,
                height: 4.6,
                f: [
                  { f: "pow(1 + r, x)", label: "balance", color: "green" },
                  { f: "pow(1.03, x)", label: "prices", color: "orange" },
                  {
                    f: "pow(1 + r, x) / pow(1.03, x)",
                    label: "real value",
                    color: "teal",
                  },
                ],
              },
              place: { at: "bottom", margin: 1.4 },
            },
          },
          {
            add: {
              id: "eq",
              use: "Math",
              props: { tex: "A = P(1+r)^t", size: 0.5 },
              place: { beside: "plot", side: "above", gap: 0.2 },
            },
          },
        ],
      },
      {
        script: [
          { say: "With no interest at all, inflation eats the balance." },
          { animate: "r", to: 0, at: "no" },
        ],
      },
    ]);
    // Before #196, "real value" went under the x axis, the plot grew
    // taller, and "eq" moved up into the title, which this warning
    // traced. The plot now holds the room beside its axes where its
    // curve labels stand from the start, so its box holds and there is
    // nothing to trace.
    assert.deepEqual(
      warnings.filter((w) => /"eq"|moved .* because "plot"/.test(w)),
      [],
    );
  });

  void test("a counter added beside a set of labels takes the room one stood in", async () => {
    const { warnings } = await lastSaid([
      {
        script: [
          { say: "Electrons pass through two slits." },
          {
            add: {
              id: "lab",
              use: "Box",
              props: { label: "screen", width: 1.2, height: 6.2 },
              place: { at: "left", margin: 1.6 },
            },
          },
          {
            add: {
              id: "names",
              use: "Callouts",
              props: {
                labels: [{ to: "lab", text: "two slits", side: "above" }],
              },
            },
          },
        ],
      },
      {
        params: { n: { value: 0, min: 0, max: 500 } },
        script: [
          { say: "We fire them one at a time and count." },
          {
            add: {
              id: "count",
              use: "Text",
              props: {
                text: {
                  $: "'electrons fired so far in this run: ' + format(n)",
                },
                size: 0.35,
              },
              place: { at: "topLeft", margin: 0.3 },
            },
            at: "fire",
          },
          { animate: "n", to: 500, at: "count" },
        ],
      },
    ]);
    // Callouts once moved the label past the camera's left edge to keep
    // clear of "count", and the cause was traced onto that warning. It
    // now keeps every label in view, standing it beside its part, and
    // the warning on the side it could not keep names "count" itself
    // and says to move it, which is what a traced cause is for. A prop
    // warning takes no traced cause: most are about the prop as given.
    assert.match(
      line(warnings, /"names": prop "labels\[0\]\.side"/),
      /not above as its "side" asks: above it would lie over "count"; move "count" away/,
    );
    assert.ok(
      !warnings.some((w) => /past the left edge/.test(w)),
      warnings.join("\n"),
    );
  });

  void test("says nothing of a cause when the node was changed itself", async () => {
    const { warnings } = await lastSaid([
      STACKED,
      {
        script: [
          { say: "Over thirty years the balance climbs." },
          {
            set: "eq",
            place: { at: "top", margin: 0.9 },
            at: "climbs",
          },
        ],
      },
    ]);
    const crowded = line(warnings, /"title".*"eq"/);
    assert.doesNotMatch(crowded, /moved|because|makes room/);
  });
});

void suite("timing errors that say where the words are", () => {
  void test("a word of another line names the line and how to write it", async () => {
    const { errors } = await lastSaid([
      {
        script: [
          { say: "Long before birds, there was Anchiornis." },
          { say: "All this came before flight." },
          {
            add: {
              id: "time",
              use: "Text",
              props: { text: "160 million years" },
              place: { at: "center" },
            },
            at: "Anchiornis",
          },
        ],
      },
    ]);
    // Before: step 3 (add "time"): "Anchiornis" is not a word of line
    // l2. Its words: all, this, came, before, flight
    assert.deepEqual(errors, [
      'step 3 (add "time"): "Anchiornis" is not a word of line l2; it is in l1, so write "l1:Anchiornis" to time it there',
    ]);
  });

  void test("an ordering error names the word each step starts on", async () => {
    const { errors } = await lastSaid([
      {
        script: [
          { say: "The speaker refers it to a committee for review." },
          {
            add: {
              id: "committee",
              use: "Box",
              props: { label: "committee" },
              place: { at: "right" },
            },
            at: "committee",
          },
          {
            add: {
              id: "refers",
              use: "Text",
              props: { text: "refers" },
              place: { beside: "committee", side: "above" },
            },
            at: "refers",
          },
        ],
      },
    ]);
    // Before: as played, after step 3 (add "refers"): node "refers": is
    // placed relative to "committee", but there is no such node; it
    // plays before step 2 (add "committee"), written ahead of it. Time
    // it later, or move what it needs earlier
    assert.match(
      line(errors, /^as played, after step 3/),
      /; it starts at "refers" \(word 3 of l1\), so it plays before step 2 \(add "committee"\) at "committee" \(word 7 of l1\), written ahead of it\. Time it later/,
    );
  });

  const switched = {
    script: [
      { say: "A flashlight has a switch." },
      {
        add: {
          id: "names",
          use: "Text",
          props: { text: "flashlight" },
          place: { at: "center" },
        },
      },
      {
        add: {
          id: "swToggle",
          use: "Box",
          props: { label: "switch" },
          place: { beside: "names", side: "below", gap: 0.7 },
        },
      },
    ],
  };

  void test("a remove written ahead of the set that re-places a node on it", async () => {
    const say = { say: "Close it and current flows, as the circuit says." };
    const remove = { remove: "names", at: "flows" };
    const set = { set: "swToggle", place: { at: "left" }, at: "flows" };
    const { errors } = await lastSaid([
      switched,
      { script: [say, remove, set] },
    ]);
    // Before: after step 2 (remove "names"): node "swToggle": is placed
    // relative to "names", but there is no such node
    assert.deepEqual(errors, [
      `after step 2 (remove "names"): node "swToggle": is placed relative to "names", but there is no such node; step 3 (set "swToggle") places it anew, but is written after this remove; write that set before the remove, at the remove's word or an earlier one`,
    ]);
    // As it says, the set written first on the same word passes.
    const fixed = await lastSaid([switched, { script: [say, set, remove] }]);
    assert.deepEqual(fixed.errors, []);
    // With no set to re-place it, it is told to find another place.
    const alone = await lastSaid([switched, { script: [say, remove] }]);
    assert.match(
      alone.errors.join("\n"),
      /no such node; place "swToggle" against another node in a step before this remove, or remove it too$/,
    );
  });
});

void suite("the fix, where the message knew it", () => {
  void test('a bare value in "params" points to "sweep"', async () => {
    const s = await session();
    const first = await s.submit({
      params: { t: { value: 0, min: 0, max: 1 } },
      script: [
        { say: "The earth goes round the sun." },
        {
          add: {
            id: "dot",
            use: "Dot",
            props: { at: [{ $: "t * 4" }, 0] },
            place: { at: "center" },
          },
        },
      ],
    });
    assert.ok(first.ok);
    const held = await s.draft({
      script: [{ say: "Halfway round, it is summer." }],
      draft: true,
    });
    assert.ok(held.ok);
    const r = await s.draft({ draft: held.draft!.id, params: { t: 0.5 } });
    // Before: params.t: {"value": a number or a boolean, …}, or {"$":
    // "expression"} for a param derived from others
    assert.deepEqual(r.ok ? [] : r.errors, [
      `params.t: {"value": a number or a boolean, …}, or {"$": "expression"} for a param derived from others. A beat's "params" declare them; to draw it at other values without changing it, a draft takes "sweep": {"t": [0.5]}`,
    ]);
  });

  void test("xStep beside xTicks says to drop it with null", async () => {
    const { warnings } = await lastSaid([
      {
        script: [
          { say: "Ticks at chosen years." },
          {
            add: {
              id: "plot",
              use: "Plot",
              props: {
                f: "x",
                x: [0, 30],
                y: [0, 30],
                xStep: 5,
                xTicks: [10, 20],
              },
              place: { at: "center" },
            },
          },
        ],
      },
    ]);
    // Before: … xStep is ignored beside xTicks, which place the ticks;
    // leave it out
    assert.match(
      line(warnings, /xStep is ignored/),
      /xStep is ignored beside xTicks, which place the ticks; leave it out, or drop it with a set's "xStep": null$/,
    );
  });

  /** A tube ending under its label, `gap` past the end of its paint. */
  const tube = (gap: number) => ({
    library: {
      Vessel: `import { component, z, group, line, text } from 'vizmode';
export default component({
  props: z.object({}),
  render: () => group({ key: 'ivc' }, [
    line([0, -2], [0, 0], { key: 'wall', color: 'blue', width: 0.5, cap: 'butt' }),
    text('from body', { key: 'name', at: [0, ${0.25 + gap}], size: 0.3 }),
  ]),
  bounds: () => [-1.2, -2, 1.6, 1],
});`,
    },
    script: [
      { say: "Blood comes back from the body." },
      { add: { id: "heart", use: "Vessel", place: { at: "center" } } },
    ],
  });

  void test("a crossing says how far the words clear the line", async () => {
    const { warnings } = await lastSaid([tube(-0.3)]);
    // Before: node "heart": its "ivc.wall" runs through its own text
    // "from body"; move one of them apart in its drawing
    assert.deepEqual(warnings, [
      'node "heart": its "ivc.wall" runs through its own text "from body", which clears it 0.07 higher; move one of them apart in its drawing',
    ]);
    // Moved as far as it says, it is clear.
    assert.deepEqual((await lastSaid([tube(-0.23)])).warnings, []);
  });

  void test("a butt cap paints nothing past its end", async () => {
    // Before: node "heart": its "ivc.wall" runs through its own text
    // "from body"; move one of them apart in its drawing, though the
    // words stood clear of the end of the wall's paint.
    assert.deepEqual((await lastSaid([tube(0)])).warnings, []);
  });

  /** A truss whose webs are keyed in a group, labeled by a path. */
  const truss = (open?: readonly string[]) => ({
    library: {
      Truss: `import { component, z, group, line, rect } from 'vizmode';
export default component({
  props: z.object({}),
  render: () => [
    line([-3, -1], [3, -1], { key: 'bottomChord', color: 'gray', width: 0.12 }),
    line([-3, 1], [3, 1], { key: 'topChord', color: 'gray', width: 0.12 }),
    group({ key: 'webs' }, [
      line([-0.2, -1], [-0.2, 1], { key: 'd9', color: 'blue', width: 0.12 }),
      line([0.2, -1], [0.2, 1], { key: 'd10', color: 'blue', width: 0.12 }),
      line([0.6, -1], [0.6, 1], { key: 'd11', color: 'blue', width: 0.12 }),
    ]),
    rect(0.5, 0.4, { key: 'roller', at: [3, -1.3], fill: 'gray' }),
  ],
  bounds: () => [-3.2, -1.6, 3.4, 1.2],
});`,
    },
    script: [
      { say: "A truss carries the load through its webs." },
      { add: { id: "truss", use: "Truss", place: { at: "center" } } },
      {
        add: {
          id: "labels",
          use: "Callouts",
          props: {
            labels: [{ to: "truss.webs.d9", text: "diagonal", side: "right" }],
            ...(open === undefined ? {} : { open }),
          },
        },
      },
    ],
  });

  void test("parts are named by their whole paths, which open takes", async () => {
    const { warnings } = await lastSaid([truss()]);
    // Before: … runs through "truss.d10" and "truss.d11", … add
    // "truss.d10", "truss.d11" to the Callouts' "open" …
    // The label stands beside its part, clear of the webs, and says why
    // it is not on the right, naming each web its leader would have
    // crossed. The first refusal named only "truss.webs.d10": the layout
    // counts the group of webs once, and the message took one name each.
    const refused = line(
      warnings,
      /label "webs\.d9" stands beside its part, not on the right/,
    );
    assert.match(
      refused,
      /run through "truss\.webs\.d10" and "truss\.webs\.d11"/,
    );
    assert.match(
      refused,
      /add "truss\.webs\.d10", "truss\.webs\.d11" to the Callouts' "open"/,
    );
    // Named so in "open", the leader may cross them, and the label
    // stands on the right as asked, saying nothing.
    const opened = await lastSaid([
      truss(["truss.webs.d10", "truss.webs.d11"]),
    ]);
    assert.deepEqual(opened.warnings, []);
  });
});
