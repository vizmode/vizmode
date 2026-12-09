import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { forkedRecord, originLabel, readPublicStory } from "../src/fork.ts";
import {
  CREDIT_LIMIT,
  LICENSE_IDS,
  adaptationLicenses,
  closestLicense,
  creditOf,
  defaultLicense,
  isLicenseId,
  licenseFor,
  licenseOf,
  readStoryLicense,
} from "../src/licenses.ts";

void suite("the licenses publishing offers", () => {
  void test("one license for a series' stories: the chosen one where it may be, else the nearest allowed", () => {
    const own = adaptationLicenses(null);
    for (const id of LICENSE_IDS) {
      assert.equal(closestLicense(id, own), id, "a story of its own takes any");
    }
    // A copy of a ShareAlike story keeps its original's license.
    assert.equal(closestLicense("by", adaptationLicenses("by-sa")), "by-sa");
    assert.equal(closestLicense("cc0", adaptationLicenses("by-sa")), "by-sa");
    // NonCommercial carries forward: the nearest keeps ShareAlike as chosen.
    assert.equal(closestLicense("by", adaptationLicenses("by-nc")), "by-nc");
    assert.equal(
      closestLicense("by-sa", adaptationLicenses("by-nc")),
      "by-nc-sa",
    );
    assert.equal(closestLicense("cc0", adaptationLicenses("by-nc")), "by-nc");
    // Attribution carries, so CC0 becomes CC BY.
    assert.equal(closestLicense("cc0", adaptationLicenses("by")), "by");
    // A copy of a story never published takes none.
    assert.equal(closestLicense("by", []), undefined);
  });

  void test("the five that allow adaptation, CC BY first, and never NoDerivatives", () => {
    assert.deepEqual(LICENSE_IDS, ["by", "by-sa", "by-nc", "by-nc-sa", "cc0"]);
    assert.equal(isLicenseId("by-nd"), false);
    assert.equal(isLicenseId("by-nc-nd"), false);
    assert.equal(isLicenseId("BY"), false);
    assert.equal(licenseOf("by")?.name, "CC BY 4.0");
    assert.equal(licenseOf("by-nc-sa")?.spdx, "CC-BY-NC-SA-4.0");
    assert.equal(
      licenseOf("by-sa")?.deed,
      "https://creativecommons.org/licenses/by-sa/4.0/",
    );
    assert.equal(licenseOf("cc0")?.name, "CC0 1.0");
    assert.equal(
      licenseOf("cc0")?.deed,
      "https://creativecommons.org/publicdomain/zero/1.0/",
    );
    assert.equal(licenseOf("cc0")?.attribution, false);
    // A version that is not the set's is no license at all.
    assert.equal(licenseOf("by", "3.0"), undefined);
    assert.equal(licenseFor({ id: "cc0", version: "4.0" }), undefined);
  });

  void test("a copy may take what Creative Commons' chart allows an adaptation", () => {
    // Nothing to follow: a story of its own, or a CC0 original.
    assert.deepEqual(adaptationLicenses(null), LICENSE_IDS);
    assert.deepEqual(adaptationLicenses("cc0"), LICENSE_IDS);
    // Attribution carries, so no CC0.
    assert.deepEqual(adaptationLicenses("by"), [
      "by",
      "by-sa",
      "by-nc",
      "by-nc-sa",
    ]);
    // ShareAlike keeps the original's license.
    assert.deepEqual(adaptationLicenses("by-sa"), ["by-sa"]);
    assert.deepEqual(adaptationLicenses("by-nc-sa"), ["by-nc-sa"]);
    // NonCommercial carries forward.
    assert.deepEqual(adaptationLicenses("by-nc"), ["by-nc", "by-nc-sa"]);
  });

  void test("CC BY is offered first where it may be, else the first allowed", () => {
    assert.equal(defaultLicense(LICENSE_IDS), "by");
    assert.equal(defaultLicense(adaptationLicenses("by-sa")), "by-sa");
    assert.equal(defaultLicense(adaptationLicenses("by-nc")), "by-nc");
  });
});

void suite("the name an author is credited by", () => {
  void test("any name, pseudonyms included, trimmed and its spaces single", () => {
    assert.equal(creditOf("  Ada   Lovelace "), "Ada Lovelace");
    assert.equal(creditOf("origamist42"), "origamist42");
    assert.equal(creditOf("Zoë Ångström"), "Zoë Ångström");
    assert.equal(creditOf("佐藤 花子"), "佐藤 花子");
  });

  void test("refused empty, too long, or holding a control", () => {
    assert.equal(creditOf(""), null);
    assert.equal(creditOf("   "), null);
    assert.equal(creditOf("x".repeat(CREDIT_LIMIT)), "x".repeat(CREDIT_LIMIT));
    assert.equal(creditOf("x".repeat(CREDIT_LIMIT + 1)), null);
    assert.equal(creditOf("Ada\u0007"), null, "a control");
    assert.equal(creditOf("\u200B\u202E"), null, "nothing but controls");
  });

  void test("bidirectional controls and zero widths are taken out, and right-to-left names kept", () => {
    assert.equal(creditOf("Ada\u202Eecalevol"), "Adaecalevol");
    assert.equal(creditOf("Ada\u200B"), "Ada");
    assert.equal(creditOf("\uFEFF\u2066Ada\u2069"), "Ada");
    assert.equal(creditOf("עדה לאבלייס"), "עדה לאבלייס");
    assert.equal(creditOf("آدا لوفليس"), "آدا لوفليس");
  });

  void test("a recorded license is read only whole and of the set", () => {
    assert.deepEqual(
      readStoryLicense({ id: "by-sa", version: "4.0", credit: " Ada " }),
      { id: "by-sa", version: "4.0", credit: "Ada" },
    );
    assert.equal(
      readStoryLicense({ id: "by-nd", version: "4.0", credit: "A" }),
      undefined,
    );
    assert.equal(
      readStoryLicense({ id: "by", version: "2.0", credit: "A" }),
      undefined,
    );
    assert.equal(
      readStoryLicense({ id: "by", version: "4.0", credit: "" }),
      undefined,
    );
    assert.equal(readStoryLicense({ id: "by", version: "4.0" }), undefined);
    assert.equal(readStoryLicense(null), undefined);
    assert.equal(readStoryLicense("by"), undefined);
  });
});

void suite("a fork's original, licensed", () => {
  const FORM = {
    format: 1,
    title: "A ring of names",
    beats: [],
    libraries: [],
  };

  void test("a published story's form says its license, which a copy records and never keeps as its own", () => {
    const story = readPublicStory({
      ...FORM,
      license: { id: "by-nc", version: "4.0", credit: "Ada" },
    });
    assert.deepEqual(story.license, {
      id: "by-nc",
      version: "4.0",
      credit: "Ada",
    });
    const from = {
      title: "A ring of names",
      gallery: "g1",
      license: story.license,
    };
    const record = forkedRecord(story, {
      id: "s1",
      created: "2026-12-06T00:00:00Z",
      from,
    });
    assert.deepEqual(record.forkedFrom, from);
    assert.equal("license" in record, false);
  });

  void test("a license that is not one of the set is dropped, not trusted", () => {
    const story = readPublicStory({
      ...FORM,
      license: { id: "by-nd", version: "4.0", credit: "Ada" },
    });
    assert.equal(story.license, undefined);
  });

  void test("the readout names the original's credit and license in one clause", () => {
    assert.equal(
      originLabel({
        title: "A ring of names",
        license: { id: "by-sa", version: "4.0", credit: "Ada" },
      }),
      '"A ring of names", by Ada under CC BY-SA 4.0',
    );
    assert.equal(originLabel({ title: "Shared only" }), '"Shared only"');
    assert.equal(originLabel({}), "an untitled story");
  });
});
