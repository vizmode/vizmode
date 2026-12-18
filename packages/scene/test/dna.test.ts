import fs from "node:fs";
import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import { Dna, dnaBuild } from "../src/dna.ts";
import {
  APART,
  PAIRS_A_TURN,
  PIECE,
  PRIMER,
  RADIUS,
  RISE,
  copying,
  drawDna,
  parents,
  reading,
  roomOf,
} from "../src/dna-draw.ts";
import { evaluateScene } from "../src/evaluate.ts";
import {
  AMINO_ACIDS,
  asRna,
  basesOf,
  isLarge,
  pairOf,
  readCodon,
} from "../src/genetics.ts";
import type { Base } from "../src/genetics.ts";
import type { Frame } from "../src/mark.ts";
import { formatIssue } from "../src/mark.ts";
import { Ribosome, ribosomeBuild } from "../src/ribosome.ts";
import {
  countOf,
  drawRibosome,
  moment,
  roomOf as ribosomeRoom,
} from "../src/ribosome-draw.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { drawnKeys } from "../src/unseen.ts";

const shaper = await testShaper();

const buildIn = (name: string): Record<string, unknown> =>
  (
    JSON.parse(
      fs.readFileSync(
        new URL(`../rigs/species/${name}.json`, import.meta.url),
        "utf8",
      ),
    ) as { body: { build: Record<string, unknown> } }
  ).body.build;

const dna = (props: Record<string, unknown> = {}) =>
  dnaBuild({ ...buildIn("dna"), ...props });
const ribosome = (props: Record<string, unknown> = {}) =>
  ribosomeBuild({ ...buildIn("ribosome"), ...props });

const through = (last: number, per: number): number[] =>
  Array.from({ length: Math.round(last * per) + 1 }, (_, i) => i / per);

function draw(use: string, props: Record<string, unknown>): Frame {
  return evaluateScene(
    {
      name: "t",
      nodes: [{ id: "d", use, props, place: [{ center: [0, 0] }] }],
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

/** A protein by its letters, as the RNA is read. */
const proteinOf = (codons: string): string =>
  ribosomeBuild({ sequence: codons }).protein;

void suite("what a sequence says", () => {
  void test("A pairs with T and C with G, a large base with a small one", () => {
    for (const b of ["A", "C", "G", "T"] as const) {
      assert.equal(pairOf(pairOf(b)), b);
      assert.notEqual(isLarge(b), isLarge(pairOf(b)));
    }
    assert.equal(pairOf("A"), "T");
    assert.equal(pairOf("G"), "C");
    assert.equal(pairOf("U"), "A");
  });

  void test("each of the 64 codons is read by the standard code", () => {
    const all = "UCAG"
      .split("")
      .flatMap((a) =>
        "UCAG".split("").flatMap((b) => "UCAG".split("").map((c) => a + b + c)),
      );
    assert.equal(new Set(all).size, 64);
    const read = Map.groupBy(all, readCodon);
    assert.deepEqual(read.get("*")!.toSorted(), ["UAA", "UAG", "UGA"]);
    assert.deepEqual(read.get("M"), ["AUG"]);
    assert.deepEqual(read.get("W"), ["UGG"]);
    // Twenty amino acids and stop, and how many codons each has.
    assert.equal(read.size, 21);
    for (const [acid, n] of Object.entries({
      L: 6,
      S: 6,
      R: 6,
      A: 4,
      G: 4,
      P: 4,
      T: 4,
      V: 4,
      I: 3,
      F: 2,
      Y: 2,
      H: 2,
      Q: 2,
      N: 2,
      K: 2,
      D: 2,
      E: 2,
      C: 2,
    })) {
      assert.equal(read.get(acid)!.length, n, acid);
    }
    for (const [codon, acid] of [
      ["GAG", "E"],
      ["GUG", "V"],
      ["UUU", "F"],
      ["AAA", "K"],
      ["CAC", "H"],
      ["GGG", "G"],
      ["AGA", "R"],
      ["AGC", "S"],
      ["AUA", "I"],
    ] as const) {
      assert.equal(readCodon(codon), acid, codon);
    }
    for (const a of read.keys()) {
      assert.ok(a === "*" || AMINO_ACIDS[a] !== undefined, a);
    }
  });

  void test("the DNA's gene and the ribosome's RNA are one gene, and the sickle cell's letter changes one amino acid", () => {
    const b = dna();
    const rna = b.bases.slice(b.gene[0]).map(asRna).join("");
    const codons = ribosome().codons;
    assert.equal(codons.slice(0, 8).join(""), rna.slice(0, 24));
    assert.equal(ribosome().protein, "MVHLTPEE");
    assert.equal(proteinOf("AUG GUG CAU CUG ACU CCU GUG GAG UAA"), "MVHLTPVE");
    // A letter that changes nothing, and one that ends it early.
    assert.equal(proteinOf("AUG GUG CAU CUG ACU CCU GAA GAG UAA"), "MVHLTPEE");
    assert.equal(proteinOf("AUG GUG CAU CUG ACU CCU UAG GAG UAA"), "MVHLTP");
  });
});

void suite("DNA", () => {
  void test("winds to its measured proportions, right-handed", () => {
    assert.equal(PAIRS_A_TURN, 10.5);
    assert.equal(RISE, 0.34);
    assert.equal(2 * RADIUS, 2);
    // The minor groove is 1.2 of a turn's 3.4 nanometers.
    const turn = PAIRS_A_TURN * RISE;
    assert.ok(Math.abs((APART / (2 * Math.PI)) * turn - 1.2) < 0.08);
    // Right-handed, lying along x: in front, a strand runs down to the right.
    for (const spin of [0, 40, 200]) {
      const b = dna({ spin });
      let fronts = 0;
      for (const i of through(b.bases.length - 1, 10)) {
        const [was, now, next] = [i - 0.1, i, i + 0.1].map((k) =>
          parents(b, k),
        );
        for (const s of ["a", "b"] as const) {
          if (now![s].z > was![s].z && now![s].z > next![s].z) {
            fronts++;
            assert.ok(next![s].y < was![s].y, `${s} ${i}`);
          }
        }
      }
      assert.ok(fronts >= 6, `${fronts}`);
    }
  });

  void test("its strands run opposite ways", () => {
    const named = (f: Frame, part: string) =>
      f.marks.filter((m) => m.key.includes(`/${part}/`));
    const f = draw("Dna", { ...buildIn("dna"), unwind: 1 });
    assert.equal(errors(f), "");
    const at = (part: string) =>
      named(f, part)
        .filter((m) => m.matrix[4] !== 0)
        .map((m) => [Math.sign(m.matrix[4]), Math.sign(m.matrix[5])] as const)
        .map(([x, y]) => x * y);
    // Each end named on the left above is named on the right below.
    const [five, three] = [at("fivePrimeEnds"), at("threePrimeEnds")];
    assert.ok(five.length > 0 && three.length > 0);
    assert.equal(new Set(five).size, 1);
    assert.equal(new Set(three).size, 1);
    assert.notEqual(five[0], three[0]);
  });

  void test("copies itself one way along each strand: one new strand in one piece, the other in pieces", () => {
    const n = dna().bases.length;
    let last = copying(dna({ copy: 0 }));
    for (const t of through(1, 400)) {
      const c = copying(dna({ copy: t }));
      const what = `copy ${t}`;
      // The fork only opens, and no new strand is made ahead of it.
      assert.ok(c.fork >= last.fork, what);
      assert.ok(
        c.leading >= last.leading && c.leading <= Math.max(0, c.fork),
        what,
      );
      c.pieces.forEach((p, k) => {
        // Begun at the fork's side, with RNA, and made away from the fork.
        assert.equal(p.right, PIECE * (k + 1), what);
        assert.ok(p.right <= c.fork, what);
        const before = last.pieces[k];
        if (before !== undefined) {
          assert.ok(p.left <= before.left + 1e-9, what);
          // Joined once, and its primer never comes back.
          assert.ok(p.joined || !before.joined, what);
          assert.ok(p.primer[1] <= before.primer[1] + 1e-9, what);
        }
        // Nothing is joined while the piece it joins is unfinished.
        if (p.joined && k > 0) {
          assert.ok(p.left <= PIECE * k - PRIMER + 1e-9, what);
        }
      });
      last = c;
    }
    const end = copying(dna({ copy: 1 }));
    assert.equal(end.leading, n);
    assert.equal(end.wound, 1);
    for (const p of end.pieces) {
      assert.ok(p.joined || p.right >= n, JSON.stringify(p));
    }
    // Two wholes: every base, twice, and no RNA left in either.
    const keys = drawnKeys(drawDna(dna({ copy: 1 })).els);
    assert.ok(!keys.has("uracil") && !keys.has("primers"));
    assert.ok(!keys.has("okazakiFragments") && !keys.has("helicase"));
  });

  void test("its gene is read once, from its start to its end, and it closes again", () => {
    let at = -Infinity;
    for (const t of through(1, 100)) {
      const r = reading(dna({ read: t }));
      assert.ok(r.at >= at, `read ${t}`);
      at = r.at;
    }
    const b = dna();
    assert.equal(reading(dna({ read: 0 })).at, b.gene[0]);
    assert.equal(at, b.gene[1]);
    assert.equal(reading(dna({ read: 1 })).open, 0);
    const keys = (read: number) => drawnKeys(drawDna(dna({ read })).els);
    assert.ok(!keys(0).has("messengerRna"));
    assert.ok(keys(0.5).has("messengerRna") && keys(0.5).has("rnaPolymerase"));
    assert.ok(keys(1).has("messengerRna"));
  });

  void test("every moment draws, in one frame, with nothing that jumps", () => {
    for (const k of ["unwind", "copy", "read"] as const) {
      const room = roomOf(dna({ [k]: 0 }));
      for (const t of through(1, 24)) {
        const props = { ...buildIn("dna"), [k]: t };
        assert.deepEqual(roomOf(dna({ [k]: t })), room, `${k} ${t}`);
        const f = draw("Dna", props);
        assert.equal(errors(f), "", `${k} ${t}`);
      }
      // Where the work is done moves a little at a time.
      let before = drawDna(dna({ [k]: 0 })).anchors["at"]!;
      for (const t of through(1, 200)) {
        const now = drawDna(dna({ [k]: t })).anchors["at"]!;
        assert.ok(
          Math.hypot(now[0] - before[0], now[1] - before[1]) < 0.06,
          `${k} ${t}`,
        );
        before = now;
      }
    }
  });

  void test("refuses what it can't draw, in words that say what to do", () => {
    for (const [props, said] of [
      [{ sequence: "ACGUACGUACGU" }, /T where RNA has U: write T for each U/],
      [{ sequence: "ACGTXCGTACGT" }, /has "X"/],
      [{ sequence: "ACGT" }, /4 letters long; give from 12 to 60/],
      [{ copy: 2 }, /from 0 to 1, not 2/],
      [{ copy: 0.5, read: 0.5 }, /not both at once/],
      [{ copy: 0.5, unwind: 1 }, /leave out "unwind"/],
      [{ read: 0.5, grooves: true }, /leave out "grooves"/],
      [{ gene: [30, 4] }, /"gene" is the stretch that is read/],
    ] as const) {
      assert.match(errors(draw("Dna", props)), said);
    }
    // A part not drawn now says what draws it.
    const absent = Dna.absent!(Dna.props.parse(buildIn("dna")), {
      theme: undefined,
    } as never) as Record<string, string>;
    assert.match(absent["helicase"]!, /"copy"/);
    assert.match(absent["messengerRna"]!, /"read"/);
    assert.match(absent["majorGroove"]!, /"grooves": true/);
  });
});

void suite("a ribosome", () => {
  void test("reads a codon at a time from the start codon, and is let go at the stop", () => {
    const b = ribosome();
    const last = countOf(b);
    assert.equal(last, b.protein.length + 1);
    let joined = 0;
    let middle = 0;
    for (const t of through(last, 40)) {
      const m = moment(ribosome({ translate: t }));
      const what = `translate ${t}`;
      // The chain grows by one at a time, and it never goes back.
      assert.ok(m.joined >= joined && m.joined <= joined + 1, what);
      assert.ok(m.middle >= middle - 1e-9, what);
      // No transfer RNA answers the stop codon.
      for (const x of m.transfers) {
        assert.ok(x.codon < b.protein.length, what);
        // One still holding its own amino acid has not given it yet.
        assert.ok(!x.loaded || x.codon >= m.joined, what);
      }
      // At most three places are filled.
      assert.ok(m.transfers.length <= 3, what);
      ({ joined, middle } = m);
    }
    const end = moment(ribosome({ translate: last }));
    assert.equal(end.joined, b.protein.length);
    assert.equal(end.transfers.length, 0);
    assert.equal(end.free, 1);
    // With no stop codon it stays on the RNA, its chain held.
    const open = ribosome({ sequence: "AUG GUG CAU CUG", translate: 4 });
    assert.equal(moment(open).free, 0);
    assert.equal(moment(open).transfers.length, 2);
  });

  void test("each anticodon pairs with its codon", () => {
    // The first transfer RNA answers AUG with UAC.
    const f = draw("Ribosome", { sequence: "AUG AUG AUG", translate: 1 });
    assert.equal(errors(f), "");
    const keys = drawnKeys(
      drawRibosome(ribosomeBuild({ sequence: "AUG AUG AUG", translate: 1 }))
        .els,
    );
    // C is in no codon here, and in the anticodon.
    assert.ok(keys.has("cytosine") && keys.has("anticodons"));
    const anti = "AUG"
      .split("")
      .map((l) => asRna(pairOf(l as Base)))
      .join("");
    assert.equal(anti, "UAC");
  });

  void test("every moment draws, in one frame, with every amino acid named", () => {
    const b = ribosome();
    const room = ribosomeRoom(b);
    for (const t of through(countOf(b), 12)) {
      assert.deepEqual(ribosomeRoom(ribosome({ translate: t })), room);
      const f = draw("Ribosome", { ...buildIn("ribosome"), translate: t });
      assert.equal(errors(f), "", `translate ${t}`);
    }
  });

  void test("refuses what it can't read, in words that say what to do", () => {
    for (const [props, said] of [
      [{ sequence: "ATG GTG CAT" }, /U where DNA has T: write U for each T/],
      [{ sequence: "AUG GU" }, /three letters at a time, and has 5/],
      [{ sequence: "AUG GUG" }, /2 codons; give from 3 to 14/],
      [{ sequence: "GUG AUG CAU" }, /begins with GUG/],
      [{ translate: 12 }, /from 0 to 9, the last the stop codon, not 12/],
    ] as const) {
      assert.match(errors(draw("Ribosome", props)), said);
    }
    assert.deepEqual(basesOf("au g", "RNA", "sequence"), ["A", "U", "G"]);
    const absent = Ribosome.absent!(
      Ribosome.props.parse({ sequence: "AUG GUG CAU" }),
      { theme: undefined } as never,
    ) as Record<string, string>;
    assert.match(absent["stopCodon"]!, /no stop codon/);
    assert.match(absent["protein"]!, /"translate", from 1/);
  });
});
