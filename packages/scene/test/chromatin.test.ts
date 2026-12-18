import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import {
  ACROSS,
  CHROMATID,
  FOLDED,
  HIGH,
  LAST,
  LONG,
  NUCLEUS,
  OCTAMER,
  STOPS,
  TERRITORIES,
  TURNS,
  VIEW,
  WOUND,
  barAt,
  drawChromatin,
  piecesAt,
  roomOf,
  shownAt,
  wideAt,
  windingAt,
} from "../src/chromatin-draw.ts";
import { Chromatin, chromatinBuild } from "../src/chromatin.ts";
import { PAIRS_A_TURN, RISE } from "../src/dna-draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const through = (last: number, per: number): number[] =>
  Array.from({ length: Math.round(last * per) + 1 }, (_, i) => i / per);

function draw(props: Record<string, unknown>): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [
        { id: "d", use: "Chromatin", props, place: [{ center: [0, 0] }] },
      ],
      params: {},
      camera: {},
    },
    STANDARD_COMPONENTS,
    shaper,
  );
}

const errors = (f: Frame): string =>
  f.issues
    .filter((i) => i.severity === "error")
    .map(formatIssue)
    .join(" ");

void suite("DNA on its histones", () => {
  void test("147 letters go 1.65 times round, left-handed, in a disk 11 nanometers across", () => {
    const on = windingAt(1, 20).filter((p) => p.wound);
    const letters = on.at(-1)!.letter - on[0]!.letter;
    assert.ok(Math.abs(letters - WOUND) < 1e-6);
    let turned = 0;
    for (let i = 1; i < on.length; i++) {
      const [a, b] = [on[i - 1]!.at, on[i]!.at];
      // Counterclockwise as seen from above, which is how "away" is laid.
      const cross = a[0] * b[1] - a[1] * b[0];
      const dot = a[0] * b[0] + a[1] * b[1];
      turned += Math.atan2(cross, dot) / (2 * Math.PI);
    }
    assert.ok(Math.abs(turned - TURNS) < 1e-6, `${turned}`);
    // A left-handed winding goes down as it turns counterclockwise.
    assert.ok(on.at(-1)!.at[2] < on[0]!.at[2]);
    // Its DNA is 2 across, so its middle line is in by 1 all round.
    const r = Math.max(...on.map((p) => Math.hypot(p.at[0], p.at[1])));
    assert.ok(Math.abs(2 * (r + 1) - ACROSS) < 1e-6);
    const tall = on[0]!.at[2] - on.at(-1)!.at[2] + 2;
    assert.ok(tall < HIGH + 1 && tall > HIGH - 1, `${tall}`);
  });

  void test("there are eight histones, two of each kind, each half the other turned over", () => {
    assert.equal(OCTAMER.length, 8);
    for (const kind of ["h2a", "h2b", "h3", "h4"] as const) {
      const [a, b, ...more] = OCTAMER.filter((h) => h.kind === kind);
      assert.equal(more.length, 0);
      assert.equal(a!.round, -b!.round);
      assert.equal(a!.up, -b!.up);
    }
  });

  void test("the DNA winds without a break or a jump", () => {
    let before = windingAt(0, 30);
    assert.ok(before.every((p) => Math.abs(p.at[1] - before[0]!.at[1]) < 1e-9));
    for (const w of through(1, 100)) {
      const now = windingAt(w, 30);
      for (let i = 1; i < now.length; i++) {
        const [a, b] = [now[i - 1]!.at, now[i]!.at];
        const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
        assert.ok(d < 0.5, `wound ${w}: ${d} between two letters`);
      }
      before = now;
    }
  });
});

void suite("DNA as it is drawn, piece by piece", () => {
  const middle = (l: readonly (readonly number[])[]): readonly number[] =>
    l[(l.length - 1) / 2]!;

  void test("straight, it is one piece, and its marks are evenly spaced", () => {
    const pieces = piecesAt(0, 30);
    assert.equal(pieces.length, 1);
    const at = pieces[0]!.marks
      .map((m) => middle(m.line)[0]!)
      .toSorted((a, b) => a - b);
    assert.ok(at.length > 30);
    // Two strands, so every other mark is the same strand's, one turn on.
    for (let i = 2; i < at.length; i++) {
      const d = at[i]! - at[i - 2]!;
      assert.ok(Math.abs(d - PAIRS_A_TURN * RISE) < 1e-6, `${i}: ${d}`);
    }
  });

  void test("wound, its marks keep their spacing from piece to piece", () => {
    const pieces = piecesAt(1, 30);
    assert.ok(pieces.length >= 5);
    const along = windingAt(1, 30);
    const walked = [0];
    for (let i = 1; i < along.length; i++) {
      const [a, b] = [along[i - 1]!.at, along[i]!.at];
      walked.push(
        walked[i - 1]! + Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
      );
    }
    const walkedTo = (letter: number): number => {
      const i = along.findIndex((p) => p.letter >= letter);
      const [a, b] = [along[i - 1]!.letter, along[i]!.letter];
      const u = (letter - a) / (b - a);
      return walked[i - 1]! + (walked[i]! - walked[i - 1]!) * u;
    };
    const at = pieces
      .flatMap((p) => p.marks.map((m) => m.letter))
      .toSorted((a, b) => a - b);
    for (let i = 2; i < at.length; i++) {
      assert.ok(Math.abs(at[i]! - at[i - 2]! - PAIRS_A_TURN) < 1e-6);
      const d = walkedTo(at[i]!) - walkedTo(at[i - 2]!);
      assert.ok(Math.abs(d / (PAIRS_A_TURN * RISE) - 1) < 0.1, `${i}: ${d}`);
    }
  });

  void test("at every moment each mark is whole in one piece, and no edge meets an edge", () => {
    const all = piecesAt(0, 30)[0]!.marks.length;
    for (const w of through(1, 100)) {
      const pieces = piecesAt(w, 30);
      const along = pieces.toSorted((a, b) => a.from - b.from);
      const marks = along.flatMap((p) => p.marks.map((m) => ({ ...m, p })));
      const last = along.at(-1)!.to;
      // As many as its letters hold, and none twice.
      assert.equal(new Set(marks.map((m) => m.letter)).size, marks.length);
      assert.ok(marks.length >= all, `wound ${w}: ${marks.length} of ${all}`);
      for (const m of marks) {
        assert.ok(m.letter - PAIRS_A_TURN / 4 >= m.p.from - 1e-9, `${w}`);
        assert.ok(m.letter + PAIRS_A_TURN / 4 <= m.p.to + 1e-9, `${w}`);
      }
      for (const [i, p] of along.entries()) {
        assert.equal(p.from, i === 0 ? along[0]!.from : along[i - 1]!.to);
        assert.ok(i === 0 || p.front !== along[i - 1]!.front, `${w}`);
      }
      // One before the histones shows its color on past its rim, over one
      // behind them that goes on farther.
      const long = (l: readonly (readonly number[])[]): number =>
        l.slice(1).reduce((s, b, i) => {
          const a = l[i]!;
          return s + Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!);
        }, 0);
      for (const p of along) {
        const open = p.from !== along[0]!.from || p.to !== last;
        if (p.front && open) {
          assert.ok(long(p.fill) > long(p.rim), `wound ${w}`);
        }
      }
      // Those behind are drawn first.
      const order = pieces.map((p) => Number(p.front));
      assert.deepEqual(
        order,
        order.toSorted((a, b) => a - b),
      );
    }
  });
});

void suite("how DNA is packed", () => {
  void test("each stop is to its own scale, and its bar says which", () => {
    for (const [k, s] of STOPS.entries()) {
      assert.ok(Math.abs(wideAt(k) - s.wide) < 1e-6 * s.wide, `stop ${k}`);
      assert.equal(shownAt(k, k), 1);
      // Nothing of another stop is left, but the DNA that winds at 0.
      for (let j = 1; j <= LAST; j++) {
        if (j !== k && !(k === 0 && j === 1)) {
          assert.equal(shownAt(j, k), 0, `stop ${j} at ${k}`);
        }
      }
      const text = JSON.stringify(
        drawChromatin(chromatinBuild({ pack: k })).els,
      );
      const said = s.bar >= 1000 ? `${s.bar / 1000} µm` : `${s.bar} nm`;
      assert.ok(text.includes(`"${said}"`), `stop ${k} says ${said}`);
    }
    // Two bars are never read at once.
    for (const t of through(LAST, 100)) {
      const bars = STOPS.map((_, k) => (k === 0 ? 0 : barAt(k, t)));
      assert.ok(bars.filter((o) => o > 0.01).length <= 1, `pack ${t}`);
    }
  });

  void test("nowhere is it coiled into a regular fiber", () => {
    // How far it is across, by where it lies, goes from one nucleosome to
    // several, and how it turns from one to the next doesn't repeat.
    const turns: number[] = [];
    for (let i = 2; i < FOLDED.length; i++) {
      const [a, b, c] = [FOLDED[i - 2]!.at, FOLDED[i - 1]!.at, FOLDED[i]!.at];
      const d = (p: readonly number[], q: readonly number[]): number =>
        Math.atan2(q[1]! - p[1]!, q[0]! - p[0]!);
      const by = d(b, c) - d(a, b);
      turns.push(Math.atan2(Math.sin(by), Math.cos(by)));
      const step = Math.hypot(b[0] - c[0], b[1] - c[1]);
      assert.ok(step > 10 && step < 16, `${i}: ${step}`);
    }
    for (let lag = 1; lag <= 8; lag++) {
      const pairs = turns.slice(lag).map((t, i) => t * turns[i]!);
      const own = turns.reduce((s, t) => s + t * t, 0) / turns.length;
      const with_ = pairs.reduce((s, t) => s + t, 0) / pairs.length;
      assert.ok(Math.abs(with_ / own) < 0.5, `it repeats every ${lag}`);
    }
  });

  void test("the nucleus and the chromosome have their sizes", () => {
    assert.equal(NUCLEUS, 6000);
    for (const s of TERRITORIES) {
      assert.ok(Math.hypot(...s.at) + s.r < NUCLEUS / 2, "in the nucleus");
    }
    // A slice meets fewer than there are.
    assert.ok(TERRITORIES.length < 46);
    assert.equal(CHROMATID, 600);
    assert.equal(LONG, 7000);
  });

  void test("every moment draws in one frame, and what isn't drawn is said", () => {
    const room = roomOf(chromatinBuild({}));
    for (const t of through(LAST, 8)) {
      assert.deepEqual(roomOf(chromatinBuild({ pack: t })), room);
      assert.equal(errors(draw({ pack: t })), "", `pack ${t}`);
    }
    assert.ok(room[0] <= -VIEW && room[2] >= VIEW);
    assert.match(errors(draw({ pack: 8 })), /from 0 to 7, not 8/);
    const absentAt = (pack: number) =>
      Chromatin.absent!(Chromatin.props.parse({ pack }), {
        part: () => undefined,
      } as never) as Record<string, string>;
    assert.match(absentAt(0)["cohesin"]!, /"pack" 4/);
    assert.match(absentAt(5)["histones"]!, /"pack" 1/);
    // Each part is drawn at the stop that is said to draw it.
    for (const [key, why] of Object.entries(absentAt(0))) {
      const stop = Number(/"pack" (\d)/.exec(why)![1]);
      assert.ok(
        drawnKeys(drawChromatin(chromatinBuild({ pack: stop })).els).has(key),
        `${key} at ${stop}`,
      );
    }
  });
});
