import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { SOURCE_ID, isAssetTable } from "../src/catalog.ts";
import { SOURCES } from "../src/sources.ts";
import type { PaperRecord } from "../scripts/source-records.ts";
import {
  doiOf,
  faultsOf,
  journalsIn,
  namesOnlyJournal,
  recordIdOf,
} from "../scripts/source-records.ts";

void suite("the catalog's sources", () => {
  void test("are each keyed by their id, of a source id's form", () => {
    for (const [key, source] of Object.entries(SOURCES)) {
      assert.equal(source.id, key);
      assert.match(key, SOURCE_ID);
    }
  });

  void test("are named in a pin by their ids' form, known here or not", () => {
    const pin = (sources: unknown[]) => ({
      red_fox: { version: "0123456789abcdef", sources },
    });
    assert.equal(isAssetTable(pin(["bodyparts3d"])), true);
    // A story made where a newer source was known still forks.
    assert.equal(isAssetTable(pin(["named_after_this_build"])), true);
    for (const bad of ["", "Upper", "1927_fisher", "a b", 7, null]) {
      assert.equal(isAssetTable(pin([bad])), false, String(bad));
    }
  });

  void test("are titled by their own names, never by a journal's", () => {
    const journals = journalsIn(Object.values(SOURCES).map((s) => s.by));
    const named = Object.values(SOURCES)
      .filter((s) => namesOnlyJournal(s.title, journals))
      .map((s) => `${s.id}: ${s.title}`);
    assert.deepEqual(named, [], "give the article's title (check-sources.ts)");
  });
});

void suite("a title that is only a journal's", () => {
  const journals = journalsIn([
    "S. Heckwolf and others, Plant Methods 11: 26, 2015",
    "Y. Forterre and others, Nature 433: 421-425, 2005",
  ]);

  void test("has a volume, or a year alone after a journal's name", () => {
    for (const title of [
      "Nature 433: 421 (2005)",
      "Science 353: 587 (2016), the authors' manuscript",
      "Ciencias Marinas 22(1): 57-72, 1996",
      "Scientific Reports 14 (2024)",
      "Plant Methods (2017)",
    ]) {
      assert.equal(namesOnlyJournal(title, journals), true, title);
    }
  });

  void test("isn't a book's or an article's with a year or a number", () => {
    for (const title of [
      "Insectivorous Plants (1875)",
      "How the Venus flytrap snaps",
      "Standardization of Spirometry 2019 Update",
      "Flora of Southern Africa 5(1,1): Aloe (2000)",
      "Pacific Enewetak Atoll Crater Exploration (PEACE) program, Part 1",
    ]) {
      assert.equal(namesOnlyJournal(title, journals), false, title);
    }
  });
});

void suite("a source held to its paper's record", () => {
  const record: PaperRecord = {
    title: "How the Venus flytrap snaps",
    authors: [
      { given: "Yoël", family: "Forterre" },
      { given: "Jan M.", family: "Skotheim" },
    ],
    journals: ["Nature"],
    volume: "433",
    page: "421-425",
    years: [2005],
  };
  const right = {
    title: "How the Venus Flytrap snaps",
    by: "Y. Forterre and others, Nature 433: 421-425, 2005",
  };

  void test("agrees whatever the case, the accents or the markup", () => {
    assert.deepEqual(faultsOf(right, record), []);
    const marked = { ...record, title: "How the <i>Venus</i> flytrap snaps." };
    assert.deepEqual(faultsOf(right, marked), []);
  });

  void test('knows a group by its whole name, an "and" in it too', () => {
    const group = {
      ...record,
      authors: [{ given: "", family: "Flytrap and Sundew Study Group" }],
    };
    const by = "Flytrap and Sundew Study Group (2005). Nature 433:421-425";
    assert.deepEqual(faultsOf({ ...right, by }, group), []);
    assert.match(
      faultsOf({ ...right, by: "Flytrap Group (2005)" }, group).join("; "),
      /first author/,
    );
  });

  void test("names each thing that differs", () => {
    const faults = (change: Partial<typeof right>) =>
      faultsOf({ ...right, ...change }, record).join("; ");
    assert.match(faults({ title: "How sundews curl" }), /title differs/);
    assert.match(faults({ title: "Nature 433: 421 (2005)" }), /only a journal/);
    assert.match(
      faults({ by: "A. Darwin and others, Nature 433: 421-425, 2005" }),
      /first author/,
    );
    assert.match(
      faults({ by: "K. Forterre and others, Nature 433: 421-425, 2005" }),
      /another initial: K. Forterre/,
    );
    assert.match(
      faults({ by: "Y. Forterre and others, Nature 433: 421-425, 2015" }),
      /year/,
    );
  });
});

void suite("the paper a link names", () => {
  void test("is its DOI, without a page's own endings", () => {
    for (const [url, doi] of [
      ["https://doi.org/10.1038/nature03185", "10.1038/nature03185"],
      [
        "https://www.frontiersin.org/articles/10.3389/fpls.2020.00545/full",
        "10.3389/fpls.2020.00545",
      ],
      ["https://www.biorxiv.org/content/10.1101/292896v3", "10.1101/292896"],
      ["https://example.org/a-page", undefined],
    ] as const) {
      assert.equal(doiOf(url), doi, url);
    }
  });

  void test("is a PubMed or PMC number, or is only a page", () => {
    const kind = (url: string) => recordIdOf(url).kind;
    assert.notEqual(
      kind("https://pmc.ncbi.nlm.nih.gov/articles/PMC1692540"),
      "page",
    );
    assert.equal(kind("https://example.org/a-page"), "page");
  });
});
