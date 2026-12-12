import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { Beat } from "../src/beat.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Box, Vec } from "../src/geometry.ts";
import { transformBox } from "../src/geometry.ts";
import type { Frame, Mark } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { pathBounds } from "../src/path.ts";
import type { PlayFrame } from "../src/player.ts";
import { Player } from "../src/player.ts";
import type { SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";

const shaper = await testShaper();

function run(nodes: SceneNode[], params: Record<string, number> = {}): Frame {
  return evaluateScene(
    {
      name: "test",
      nodes,
      params: Object.fromEntries(
        Object.entries(params).map(([k, v]) => [k, { value: v }]),
      ),
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

function errors(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "error").map(formatIssue);
}

function warnings(f: Frame): string[] {
  return f.issues.filter((i) => i.severity === "warning").map(formatIssue);
}

function mark(f: { marks: readonly Mark[] }, key: string): Mark {
  const m = f.marks.find((x) => x.key === key);
  assert.ok(
    m !== undefined,
    `no mark ${key}; have ${f.marks.map((x) => x.key).join(", ")}`,
  );
  return m;
}

function box(m: Mark): Box {
  return transformBox(m.matrix, pathBounds(m.path));
}

function center(b: Box): Vec {
  return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
}

function near(actual: number, expected: number, tolerance = 1e-6): void {
  assert.ok(
    Math.abs(actual - expected) <= tolerance,
    `expected ${expected}, got ${actual}`,
  );
}

function play(...beats: Beat[]): Player {
  const p = new Player(shaper);
  beats.forEach((beat, i) =>
    p.push({ id: `b${i + 1}`, library: STANDARD_COMPONENTS, beat }),
  );
  return p;
}

const STEPS = ["Setup", "First idea", "Second idea", "Payoff"];

void suite("a rundown across the frame (#140a)", () => {
  const rundown = (props: Record<string, unknown>) =>
    run([
      {
        id: "run",
        use: "Checklist",
        props: { direction: "row", steps: STEPS, ...props },
      },
    ]);

  void test("runs the steps left to right, their badges level", () => {
    const f = rundown({ current: 2 });
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const badges = [1, 2, 3, 4].map((i) =>
      center(box(mark(f, `run/s${i}/badge`))),
    );
    for (let i = 1; i < badges.length; i++) {
      assert.ok(badges[i]![0] > badges[i - 1]![0] + 0.5);
      assert.ok(Math.abs(badges[i]![1] - badges[0]![1]) < 1e-9);
    }
    // Each text starts right of its own badge and ends before the next.
    for (let i = 1; i <= 3; i++) {
      const text = f.marks.filter((m) => m.key.startsWith(`run/s${i}/text/`));
      const right = Math.max(...text.map((m) => box(m).x1));
      assert.ok(right < box(mark(f, `run/s${i + 1}/badge`)).x0);
    }
  });

  void test("the highlight slides along the strip as current runs between steps", () => {
    const at = (current: number) =>
      box(mark(rundown({ current }), "run/highlight"));
    const one = at(1);
    const half = at(1.5);
    const two = at(2);
    assert.ok(half.x0 > one.x0 && half.x0 < two.x0);
    // It holds the step it is on, and never reaches the next badge.
    const f = rundown({ current: 2 });
    assert.ok(two.x0 <= box(mark(f, "run/s2/badge")).x0);
    assert.ok(two.x1 < box(mark(f, "run/s3/badge")).x0);
    assert.ok(two.x0 > box(mark(f, "run/s1/badge")).x1);
  });

  void test("a width shares the strip out in equal cells", () => {
    const f = rundown({ width: 12, current: 1 });
    assert.deepEqual(warnings(f), []);
    const lefts = [1, 2, 3, 4].map((i) => box(mark(f, `run/s${i}/badge`)).x0);
    const steps = lefts.slice(1).map((x, i) => x - lefts[i]!);
    for (const s of steps) {
      assert.ok(Math.abs(s - steps[0]!) < 1e-9);
    }
    const info = f.nodes.get("run")!.box;
    assert.ok(Math.abs(info.x1 - info.x0 - 12 - 2 * 0.36 * 0.45) < 1e-6);
  });

  void test("a strip wider than the frame says what width to give", () => {
    const f = run([
      {
        id: "run",
        use: "Checklist",
        props: {
          direction: "row",
          steps: STEPS.map((s) => `${s} and a great deal more`),
        },
      },
    ]);
    assert.match(
      warnings(f).join("\n"),
      /give "width": [\d.]+ to share it out/,
    );
  });

  // A session's rundown of a series (feedback 2026-12-07): with equal
  // cells, "Evaluator" ran into "4" and "Contributing" past the frame,
  // and the width the warning gave did not fix it.
  const SERIES = [
    "The loop",
    "A beat",
    "Evaluator",
    "Time",
    "Viewer",
    "Hosting",
    "Sharing",
    "Contributing",
  ];
  const series = (props: Record<string, unknown>) =>
    run([
      {
        id: "run",
        use: "Checklist",
        props: { direction: "row", steps: SERIES, current: 2, ...props },
      },
    ]);
  /** Each step's text ends before the next step's badge begins. */
  const contained = (f: Frame) => {
    for (let i = 1; i < SERIES.length; i++) {
      const text = f.marks.filter((m) => m.key.startsWith(`run/s${i}/text/`));
      const right = Math.max(...text.map((m) => box(m).x1));
      const next = box(mark(f, `run/s${i + 1}/badge`)).x0;
      assert.ok(
        right < next,
        `${SERIES[i - 1]} ends at ${right}, past ${next}`,
      );
    }
  };

  void test("a cell widens to hold its longest word, and the others narrow to pay for it", () => {
    // A size at which the steps just fit the frame, wrapped where they
    // can be: the strip is then about as narrow as its words.
    const size = 0.28;
    const width = 15.5 - 2 * size * 0.45 - 0.1;
    const f = series({ size, width });
    assert.deepEqual(warnings(f), []);
    contained(f);
    const info = f.nodes.get("run")!.box;
    near(info.x1 - info.x0, width + 2 * size * 0.45);
    // The cells are not all equal: the long words' are wider.
    const lefts = SERIES.map((_, i) => box(mark(f, `run/s${i + 1}/badge`)).x0);
    const cells = lefts.slice(1).map((x, i) => x - lefts[i]!);
    assert.ok(
      cells[2]! > cells[3]! + 0.1,
      `Evaluator ${cells[2]}, Time ${cells[3]}`,
    );
  });

  void test("steps whose words overflow the frame name a size that fits them, not a width that cannot", () => {
    for (const width of [13.2, 15, undefined]) {
      const f = series({
        size: 0.32,
        ...(width === undefined ? {} : { width }),
      });
      contained(f);
      const said = warnings(f).join("\n");
      const advice = /give "size": (0\.\d+) with "width": ([\d.]+)/.exec(said);
      assert.ok(advice !== null, said);
      const fits = series({
        size: Number(advice[1]),
        width: Number(advice[2]),
      });
      assert.deepEqual(warnings(fits), [], `${width}: ${advice[0]}`);
      contained(fits);
    }
  });

  void test("a width narrower than the steps' words is drawn as wide as they need, and says so", () => {
    const f = series({ size: 0.25, width: 10 });
    contained(f);
    const said = warnings(f).join("\n");
    const need =
      /"width" is 10, but its steps' longest words, which do not wrap, need ([\d.]+), so it is drawn that wide/.exec(
        said,
      );
    assert.ok(need !== null, said);
    const info = f.nodes.get("run")!.box;
    near(info.x1 - info.x0, Number(need[1]) + 2 * 0.25 * 0.45, 0.01);
    const column = run([
      {
        id: "run",
        use: "Checklist",
        props: { steps: ["Contributing", "A beat"], width: 1 },
      },
    ]);
    const text = column.marks.filter((m) => m.key.startsWith("run/s1/text/"));
    const right = Math.max(...text.map((m) => box(m).x1));
    assert.ok(right <= column.nodes.get("run")!.box.x1, `${right}`);
    assert.match(
      warnings(column).join("\n"),
      /"width" is 1, but its steps' longest words/,
    );
  });

  void test("each step stays a part, and the column form is unchanged", () => {
    const f = rundown({ current: 1 });
    assert.ok(f.marks.some((m) => m.key.startsWith("run/s3/")));
    const column = run([
      { id: "run", use: "Checklist", props: { steps: STEPS, current: 2 } },
    ]);
    const badges = [1, 2].map((i) =>
      center(box(mark(column, `run/s${i}/badge`))),
    );
    assert.ok(Math.abs(badges[0]![0] - badges[1]![0]) < 1e-9);
    assert.ok(badges[0]![1] > badges[1]![1]);
  });
});

void suite("a Card whose words change (#140b)", () => {
  const card = (props: Record<string, unknown>) =>
    run([{ id: "card", use: "Card", props }]);

  void test("sets kicker, headline and deck top down, left-aligned", () => {
    const f = card({
      kicker: "PART ONE",
      headline: "The setup",
      deck: "What we start from",
    });
    assert.deepEqual(errors(f), []);
    assert.deepEqual(warnings(f), []);
    const rank = (k: string) => {
      const ms = f.marks.filter((m) => m.key.startsWith(`card/${k}/`));
      assert.ok(ms.length > 0, `no ${k}`);
      const bs = ms.map(box);
      return {
        left: Math.min(...bs.map((b) => b.x0)),
        top: Math.max(...bs.map((b) => b.y1)),
      };
    };
    const kicker = rank("kicker");
    const headline = rank("headline");
    const deck = rank("deck");
    assert.ok(kicker.top > headline.top && headline.top > deck.top);
    assert.ok(Math.abs(kicker.left - headline.left) < 0.06);
    assert.ok(Math.abs(deck.left - headline.left) < 0.06);
    // Inside the panel, right of the accent edge.
    const panel = box(mark(f, "card/panel"));
    const edge = box(mark(f, "card/edge"));
    assert.ok(Math.abs(edge.x0 - panel.x0) < 1e-9);
    assert.ok(headline.left > edge.x1);
  });

  void test("a height holds the panel still, and too little of one is warned of", () => {
    const a = card({ headline: "Short", height: 2 });
    const b = card({
      headline: "A much longer headline than that",
      deck: "and more",
      height: 2,
    });
    assert.deepEqual(box(mark(a, "card/panel")), box(mark(b, "card/panel")));
    const tight = card({
      headline: "One",
      deck: "Two lines of deck that wrap at this width",
      width: 3,
      height: 1,
    });
    assert.match(
      warnings(tight).join("\n"),
      /more than its "height" of 1 holds; give "height": [\d.]+/,
    );
  });

  void test("made small, its kicker and deck stay legible, never larger than the headline", () => {
    const words = {
      kicker: "PART TWO",
      headline: "The valve",
      deck: "and the flow",
    };
    const sizeOf = (f: Frame, k: string) =>
      f.marks.find((m) => m.key.startsWith(`card/${k}/`))!.textSize!;
    // At 0.37 the kicker was set at 0.185, under the legible 0.2.
    const small = card({ ...words, size: 0.37 });
    assert.deepEqual(warnings(small), []);
    assert.ok(Math.abs(sizeOf(small, "kicker") - 0.2) < 1e-9);
    assert.ok(Math.abs(sizeOf(small, "deck") - 0.37 * 0.62) < 1e-9);
    const tiny = card({ ...words, size: 0.3 });
    assert.ok(Math.abs(sizeOf(tiny, "deck") - 0.2) < 1e-9);
    const smaller = card({ ...words, size: 0.15 });
    assert.ok(Math.abs(sizeOf(smaller, "kicker") - 0.15) < 1e-9);
    // At the usual sizes the ranks keep their proportions.
    const usual = card(words);
    assert.ok(Math.abs(sizeOf(usual, "kicker") - 0.25) < 1e-9);
    assert.ok(Math.abs(sizeOf(usual, "deck") - 0.31) < 1e-9);
  });

  void test("its ranks are parts", () => {
    const f = run([
      {
        id: "card",
        use: "Card",
        props: { kicker: "K", headline: "H", deck: "D" },
      },
      {
        id: "tag",
        use: "Text",
        props: { text: "x" },
        place: { beside: "card.headline", side: "right" },
      },
    ]);
    assert.deepEqual(errors(f), []);
  });
});

void suite("text a set changes in place (#140b)", () => {
  const cardBeat = (headline: string, kicker: string): Beat => ({
    script: [
      {
        add: {
          id: "card",
          use: "Card",
          props: { kicker, headline, height: 2 },
          place: { center: [0, 0] },
        },
      },
    ],
  });
  const change = (
    headline: string,
    kicker: string,
    style: "roll" | "fade",
  ): Beat => ({
    script: [
      { say: "It changes now." },
      {
        set: "card",
        props: { kicker, headline },
        style,
        at: "changes",
        over: "line",
      },
    ],
  });
  const midway = (p: Player): PlayFrame => {
    const { start, end } = p.schedule(1).changes[0]!;
    return p.frame(1, (start + end) / 2, "alone");
  };

  void test("a rewritten headline rolls whole, keeping no letter that happens to match", () => {
    const p = play(
      cardBeat("The question", "PART ONE"),
      change("What changed", "PART ONE", "roll"),
    );
    const mid = midway(p);
    const before = p.end(0);
    // "h" is the second letter of both; rolled whole, it moves.
    const was = mark(
      before,
      before.marks.find((m) => m.node === "card" && m.glyph === "h")!.key,
    );
    const letters = mid.marks.filter(
      (m) => m.node === "card" && m.glyph === "h",
    );
    for (const m of letters) {
      assert.ok(Math.abs(center(box(m))[1] - center(box(was))[1]) > 0.05);
    }
  });

  void test('"fade" crossfades the changed letters where they stand, and keeps the rest', () => {
    const p = play(
      cardBeat("The setup", "PART ONE"),
      change("The setup", "PART TWO", "fade"),
    );
    const mid = midway(p);
    const before = p.end(0);
    const kicker = (f: { marks: readonly Mark[] }) =>
      f.marks.filter(
        (m) => m.key.startsWith("card/kicker/") && m.glyph !== undefined,
      );
    // "PART " stays put and whole.
    for (const g of ["P", "A", "R"]) {
      const a = kicker(before).find((m) => m.glyph === g)!;
      const b = kicker(mid).find((m) => m.glyph === g)!;
      assert.deepEqual(center(box(b)), center(box(a)));
      assert.equal(b.opacity, a.opacity);
    }
    // The old "O" fades where it stood rather than sliding to the new one's place.
    const oldO = kicker(before).find((m) => m.glyph === "O")!;
    const os = kicker(mid).filter((m) => m.glyph === "O");
    assert.ok(
      os.some(
        (m) =>
          Math.abs(center(box(m))[0] - center(box(oldO))[0]) < 1e-9 &&
          m.opacity < 1,
      ),
    );
  });

  /** Frames across a beat's one change, at fine steps. */
  const across = (p: Player, n = 24): PlayFrame[] => {
    const { start, end } = p.schedule(1).changes[0]!;
    return Array.from({ length: n + 1 }, (_, i) =>
      p.frame(1, start + ((end - start) * i) / n, "alone"),
    );
  };

  /** The rank a mark of the card belongs to: kicker, headline or deck. */
  const rank = (m: Mark) => m.key.split("/")[1]!;

  void test("each rank rolls within its own line, never over a neighbor", () => {
    const p = play(
      {
        script: [
          {
            add: {
              id: "card",
              use: "Card",
              props: {
                kicker: "PART TWO",
                headline: "Three answers",
                deck: "Each one tested",
                height: 2.4,
              },
              place: { center: [0, 0] },
            },
          },
        ],
      },
      {
        script: [
          { say: "It changes now." },
          {
            set: "card",
            props: {
              kicker: "PART THREE",
              headline: "What changed",
              deck: "And why it took so long",
            },
            style: "roll",
            at: "changes",
            over: "line",
          },
        ],
      },
    );
    let rolledSeen = 0;
    for (const f of across(p)) {
      const windows = new Map<string, Box>();
      for (const m of f.marks) {
        const roll = m.clip?.at(-1);
        if (m.glyph === undefined || roll?.key.endsWith("/roll") !== true) {
          continue;
        }
        rolledSeen++;
        const w = transformBox(roll.matrix, pathBounds(roll.path));
        const r = rank(m);
        const was = windows.get(r);
        windows.set(
          r,
          was === undefined
            ? w
            : {
                x0: Math.min(was.x0, w.x0),
                y0: Math.min(was.y0, w.y0),
                x1: Math.max(was.x1, w.x1),
                y1: Math.max(was.y1, w.y1),
              },
        );
      }
      const ranks = [...windows];
      for (let i = 0; i < ranks.length; i++) {
        for (let j = i + 1; j < ranks.length; j++) {
          const [a, wa] = ranks[i]!;
          const [b, wb] = ranks[j]!;
          assert.ok(
            wa.y1 <= wb.y0 + 1e-9 || wb.y1 <= wa.y0 + 1e-9,
            `the ${a} rolls through ${wa.y0}..${wa.y1}, into the ${b}'s ${wb.y0}..${wb.y1}`,
          );
        }
      }
    }
    assert.ok(rolledSeen > 0, "nothing rolled");
  });

  void test("the kicker starts rolling before the headline", () => {
    const p = play(
      cardBeat("Three answers", "PART TWO"),
      change("What changed", "PART THREE", "roll"),
    );
    const rest = p.end(0);
    const moved = (f: PlayFrame, r: string) =>
      f.marks.some(
        (m) =>
          m.glyph !== undefined &&
          rank(m) === r &&
          rest.marks.some(
            (x) =>
              x.key === m.key &&
              Math.abs(center(box(x))[1] - center(box(m))[1]) > 1e-6,
          ),
      );
    const first = across(p).find(
      (f) => moved(f, "kicker") || moved(f, "headline"),
    )!;
    assert.ok(moved(first, "kicker"));
    assert.ok(!moved(first, "headline"));
  });

  void test("a rank whose lines change fades its old words out before the new come in", () => {
    const p = play(
      {
        script: [
          {
            add: {
              id: "card",
              use: "Card",
              props: {
                headline: "The setup",
                deck: "What we start from",
                width: 5,
              },
              place: { center: [0, 0] },
            },
          },
        ],
      },
      {
        script: [
          { say: "It changes now." },
          {
            set: "card",
            props: {
              headline: "A much longer headline that wraps",
              deck: "And more",
            },
            style: "roll",
            at: "changes",
            over: "line",
          },
        ],
      },
    );
    const shows = (f: PlayFrame, r: string, g: string) =>
      f.marks.some((m) => rank(m) === r && m.glyph === g && m.opacity > 0.01);
    for (const f of across(p)) {
      // "T" is only in the old headline, "A" only in the new.
      assert.ok(
        !(shows(f, "headline", "T") && shows(f, "headline", "A")),
        "old and new show at once",
      );
      // The old deck lies where the new headline's second line goes.
      assert.ok(
        !(shows(f, "deck", "W") && shows(f, "headline", "A")),
        "the old deck shows under the new headline",
      );
    }
  });

  void test("a Text's lines roll each in its own line", () => {
    const p = play(
      {
        script: [
          {
            add: {
              id: "note",
              use: "Text",
              props: { text: "First line\nSecond line" },
              place: { center: [0, 0] },
            },
          },
        ],
      },
      {
        script: [
          { say: "It changes now." },
          {
            set: "note",
            props: { text: "Other words\nNew second" },
            style: "roll",
            at: "changes",
            over: "line",
          },
        ],
      },
    );
    const mid = across(p, 8)[4]!;
    const windows = mid.marks
      .filter((m) => m.glyph !== undefined && m.clip?.at(-1) !== undefined)
      .map((m) => {
        const w = m.clip!.at(-1)!;
        return transformBox(w.matrix, pathBounds(w.path));
      });
    const rows = [...new Set(windows.map((w) => w.y0.toFixed(6)))];
    assert.equal(rows.length, 2);
    const [a, b] = rows.map((y) => windows.find((w) => w.y0.toFixed(6) === y)!);
    assert.ok(a!.y1 <= b!.y0 + 1e-9 || b!.y1 <= a!.y0 + 1e-9);
  });
});

void suite("ring markers that ripple (#140d)", () => {
  void test("a ring is hollow and takes the room a filled dot does", () => {
    const f = run([
      { id: "a", use: "Dot", props: { r: 0.2 } },
      { id: "b", use: "Dot", props: { r: 0.2, ring: true } },
    ]);
    assert.deepEqual(errors(f), []);
    const filled = mark(f, "a/dot");
    const ring = mark(f, "b/dot");
    assert.equal(ring.fill, null);
    assert.ok(ring.stroke !== null && ring.width > 0.05);
    const outer = (m: Mark) => {
      const b = box(m);
      return b.x1 - b.x0 + m.width;
    };
    assert.ok(Math.abs(outer(ring) - (box(filled).x1 - box(filled).x0)) < 1e-9);
  });

  void test("a ripple spreads and fades as its value runs to the next whole number", () => {
    const at = (t: number) =>
      run(
        [
          {
            id: "d",
            use: "Dot",
            props: { r: 0.2, ring: true, ripple: { $: "t" } },
          },
        ],
        { t },
      );
    const early = mark(at(0.2), "d/ripple");
    const late = mark(at(0.7), "d/ripple");
    assert.ok(
      box(late).x1 - box(late).x0 > box(early).x1 - box(early).x0 + 0.2,
    );
    assert.ok(late.opacity < early.opacity);
    // A whole turn later it is the same ripple again.
    const again = mark(at(1.2), "d/ripple");
    assert.ok(Math.abs(box(again).x1 - box(early).x1) < 1e-9);
    assert.ok(Math.abs(again.opacity - early.opacity) < 1e-9);
  });

  void test("a rippling dot's box holds still, so what is placed beside it does not move", () => {
    const beside = (t: number) =>
      center(
        run(
          [
            {
              id: "d",
              use: "Dot",
              props: { r: 0.2, label: "here", ripple: { $: "t" } },
            },
            {
              id: "tag",
              use: "Text",
              props: { text: "next" },
              place: { beside: "d", side: "right" },
            },
          ],
          { t },
        ).nodes.get("tag")!.box,
      );
    assert.deepEqual(beside(0.1), beside(0.8));
    const still = run([
      { id: "d", use: "Dot", props: { r: 0.2, label: "here" } },
      {
        id: "tag",
        use: "Text",
        props: { text: "next" },
        place: { beside: "d", side: "right" },
      },
    ]);
    assert.deepEqual(center(still.nodes.get("tag")!.box), beside(0.1));
  });

  void test("Dots draw rings, for the node or for one dot", () => {
    const f = run([
      {
        id: "pins",
        use: "Dots",
        props: {
          ring: true,
          dots: [
            { at: [0, 0], label: "A" },
            { at: [2, 0], label: "B", ring: false },
          ],
        },
      },
    ]);
    assert.equal(mark(f, "pins/A/dot").fill, null);
    assert.notEqual(mark(f, "pins/B/dot").fill, null);
  });
});

void suite("labels over later markers (#140e)", () => {
  void test("a marker drawn over a label's edge suggests the z that keeps the words on top", () => {
    const f = run([
      {
        id: "pins",
        use: "Dots",
        props: { dots: [{ at: [0, 0], label: "Somewhere", side: "right" }] },
      },
      { id: "now", use: "Dot", props: { r: 0.3, at: [0.9, 0], ring: true } },
    ]);
    // The ring holds none of the word, which runs well past it, so it
    // is no box the label sits in: it is a line drawn over the label.
    assert.match(
      warnings(f).join("\n"),
      /node "now": a line of it runs over the haloed text "Somewhere" of "pins", drawn after it, .*give it a lower "z" than "pins"/,
    );
    const fixed = run([
      {
        id: "pins",
        use: "Dots",
        props: { dots: [{ at: [0, 0], label: "Somewhere", side: "right" }] },
        z: 1,
      },
      { id: "now", use: "Dot", props: { r: 0.3, at: [0.9, 0], ring: true } },
    ]);
    assert.doesNotMatch(warnings(fixed).join("\n"), /"z"/);
  });
});
