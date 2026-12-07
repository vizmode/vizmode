/**
 * A published story's license on every surface the site makes: the
 * words the publish step and the notices use, the web page a visitor
 * downloads (its head's rel="license" and its strip), the oEmbed
 * answer, the gallery's fixtures, and the rules publishing keeps.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { MadeFrom } from "../src/contract/contract.ts";
import { LICENSE_IDS } from "../src/contract/licenses.ts";
import { embeddable, oembed } from "../src/embed.ts";
import { FixtureStories } from "../src/fixtures/service.ts";
import {
  LICENSE_OPTIONS,
  LICENSE_WORDS,
  cardLicense,
  carriedWords,
  licenseFooter,
  madeFromText,
  noticeText,
  videoRights,
} from "../src/license.ts";
import { licensedPage } from "../src/licensed-page.ts";

const SITE = "https://vizmode.ai";
const PERSON = "0".repeat(32);
const BY = { id: "by", version: "4.0", credit: "Ada" } as const;
const SA = { id: "by-sa", version: "4.0", credit: "origamist42" } as const;
const CRANE: MadeFrom = { title: "A crane", id: null, license: SA };

void suite("a license in words", () => {
  void test("every license offered is said, in plain words and by name", () => {
    for (const id of LICENSE_IDS) {
      assert.ok(LICENSE_WORDS[id].length > 0, id);
      assert.ok(LICENSE_OPTIONS[id].startsWith("CC"), id);
    }
    assert.match(LICENSE_WORDS["by-nc"], /not commercially/);
    assert.match(LICENSE_WORDS.cc0, /without crediting you/);
  });

  void test("notices follow Creative Commons' chooser", () => {
    assert.equal(
      noticeText("Owls", BY, "2026-12-05T00:00:00Z"),
      "“Owls” © 2026 by Ada is licensed under CC BY 4.0",
    );
    assert.equal(
      noticeText(
        "Owls",
        { id: "cc0", version: "1.0", credit: "Ada" },
        "2026-12-05T00:00:00Z",
      ),
      "“Owls” by Ada is marked with CC0 1.0",
    );
    assert.equal(
      madeFromText(CRANE),
      "Made from “A crane” by origamist42, CC BY-SA 4.0",
    );
    assert.equal(
      madeFromText({ title: null, id: "g", license: null }),
      "Made from another story",
    );
  });

  void test("a copy is told what its original's license carries to it", () => {
    assert.equal(
      carriedWords(CRANE, ["by-sa"]),
      "Made from “A crane” by origamist42 under CC BY-SA 4.0, which carries to copies.",
    );
    assert.match(
      carriedWords({ ...CRANE, license: { ...SA, id: "by-nc" } }, [
        "by-nc",
        "by-nc-sa",
      ])!,
      /stays noncommercial/,
    );
    assert.equal(carriedWords(null, LICENSE_IDS), null);
    assert.equal(
      carriedWords(CRANE, LICENSE_IDS),
      null,
      "the person's own original",
    );
  });

  void test("a video says who made it, its license and its original", () => {
    assert.deepEqual(videoRights(BY, "2026-12-05T00:00:00Z", null), {
      credit: "Ada",
      copyright:
        "© 2026 Ada. Licensed under CC BY 4.0: https://creativecommons.org/licenses/by/4.0/",
      license: "https://creativecommons.org/licenses/by/4.0/",
    });
    assert.match(
      videoRights(SA, "2026-12-05T00:00:00Z", CRANE)!.copyright,
      /\. Made from “A crane” by origamist42, CC BY-SA 4\.0\.$/,
    );
    assert.match(
      videoRights(
        { id: "cc0", version: "1.0", credit: "Ada" },
        "2026-12-05T00:00:00Z",
        null,
      )!.copyright,
      /^Ada marked this work with CC0 1\.0/,
    );
  });
});

/** A page as the export makes one: a head with a title, the player, the story's data. */
const PAGE =
  '<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="utf-8" />\n    <title>Owls</title>\n    <script>const s = "</body>";</script>\n  </head>\n  <body>\n    <script type="application/json" id="vizmode-story">' +
  "x".repeat(20_000) +
  "</script>\n  </body>\n</html>\n";

async function downloaded(page: string, chunk: number): Promise<string> {
  const bytes = new TextEncoder().encode(page);
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (let i = 0; i < bytes.length; i += chunk) {
        c.enqueue(bytes.slice(i, i + chunk));
      }
      c.close();
    },
  });
  const served = licensedPage(
    new Response(body, {
      headers: { "content-length": String(bytes.length), etag: '"x"' },
    }),
    {
      title: "Owls & <friends>",
      url: `${SITE}/story/abc`,
      license: BY,
      publishedAt: "2026-12-05T00:00:00Z",
      madeFrom: { title: "Pellets", id: "g1", license: BY },
      origin: SITE,
    },
  );
  assert.equal(served.headers.get("content-length"), null);
  assert.equal(served.headers.get("etag"), null);
  return served.text();
}

void suite("the web page a visitor downloads", () => {
  for (const chunk of [1, 7, 4096, 1 << 20]) {
    void test(`carries its license in its head and a strip at its end (chunks of ${chunk})`, async () => {
      const text = await downloaded(PAGE, chunk);
      const head = text.slice(0, text.indexOf("<title>"));
      assert.match(
        head,
        /<link rel="license" href="https:\/\/creativecommons.org\/licenses\/by\/4.0\/" \/>/,
      );
      assert.match(head, /<meta name="author" content="Ada" \/>/);
      assert.ok(
        text.startsWith("<!doctype html>"),
        "nothing before the doctype",
      );
      // The strip comes after the story's data, before the last </body>.
      const strip = text.indexOf('<footer class="vizmode-license"');
      assert.ok(strip > text.indexOf("x".repeat(20_000)));
      assert.ok(strip < text.lastIndexOf("</body>"));
      assert.equal(text.split('<footer class="vizmode-license"').length, 2);
      assert.match(
        text,
        /<a rel="license" href="https:\/\/creativecommons.org\/licenses\/by\/4.0\/">CC BY 4.0<\/a>/,
      );
      assert.match(text, /<span property="cc:attributionName">Ada<\/span>/);
      assert.match(text, /Owls &amp; &lt;friends&gt;/, "the title escaped");
      assert.match(
        text,
        /Made from <a href="https:\/\/vizmode.ai\/gallery\/g1">“Pellets”<\/a> by Ada/,
      );
      // What was there is all still there, in order.
      assert.equal(
        text
          .replace(/<link rel="license"[\s\S]*?(?=<title>)/, "")
          .replace(/<style>[\s\S]*<\/footer>\s*/, ""),
        PAGE,
      );
    });
  }

  void test("a refusal or a redirect passes as it was", async () => {
    const moved = new Response(null, {
      status: 302,
      headers: { location: "/x" },
    });
    assert.equal(licensedPage(moved, {} as never), moved);
  });

  void test("the strip never opens the page's markup to a credit's", () => {
    const html = licenseFooter({
      title: "T",
      url: `${SITE}/story/abc`,
      license: { ...BY, credit: '<img src=x onerror="alert(1)">' },
      publishedAt: "2026-12-05T00:00:00Z",
      madeFrom: null,
      origin: SITE,
    });
    assert.ok(!html.includes("<img"));
    assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  });
});

void suite("oEmbed and the gallery, licensed", () => {
  void test("a published story's answer names its author and license; a shared one's neither", async () => {
    const s = new FixtureStories();
    const cell = (await s.myStory(PERSON, "anatomy-of-a-cell"))!;
    const published = await embeddable(s, cell.page);
    assert.deepEqual(published?.license, {
      id: "by",
      version: "4.0",
      credit: "VizMode",
    });
    const answer = oembed(SITE, published);
    assert.equal(answer.author_name, "VizMode");
    assert.equal(answer.license, "CC BY 4.0");
    assert.equal(
      answer.license_url,
      "https://creativecommons.org/licenses/by/4.0/",
    );

    await s.unpublish(PERSON, "anatomy-of-a-cell");
    const shared = await embeddable(s, cell.page);
    assert.equal(shared?.license, null);
    const plain = oembed(SITE, shared);
    assert.equal("author_name" in plain, false);
    assert.equal("license" in plain, false);
  });

  void test("a card names its license quietly, its credit on hover", async () => {
    const s = new FixtureStories();
    const crane = (await s.galleryStory("paper-crane"))!;
    assert.deepEqual(cardLicense(crane.license), {
      code: "CC BY-SA",
      title: "CC BY-SA 4.0, by VizMode",
    });
    assert.equal(
      cardLicense({ id: "cc0", version: "1.0", credit: "A" })?.code,
      "CC0",
    );
    assert.equal(cardLicense(null), undefined);
    assert.deepEqual(crane.forkedFrom?.license, {
      id: "by-sa",
      version: "4.0",
      credit: "origamist42",
    });
  });
});

void suite("publishing, as the fixtures keep its rules", () => {
  void test("asks for a license of the set and a name to credit", async () => {
    const s = new FixtureStories();
    await s.unpublish(PERSON, "anatomy-of-a-cell");
    for (const [request, problem] of [
      [{ license: "by-nd", credit: "Ada" }, /Creative Commons license/],
      [{ license: "by", credit: "  " }, /name to credit you/],
      [{ license: "by", credit: "x".repeat(81) }, /name to credit you/],
    ] as const) {
      const o = await s.publish(PERSON, "anatomy-of-a-cell", request as never);
      assert.equal(o.ok, false);
      assert.match(o.ok ? "" : o.problems.join(" "), problem);
    }
    const sent = await s.publish(PERSON, "anatomy-of-a-cell", {
      license: "by-nc",
      credit: " Ada ",
    });
    assert.ok(sent.ok);
    assert.deepEqual(sent.story.publication?.license, {
      id: "by-nc",
      version: "4.0",
      credit: "Ada",
    });
  });

  void test("a copy of a ShareAlike story takes its license only, and pictures need the author's word", async () => {
    const s = new FixtureStories();
    await s.unpublish(PERSON, "paper-crane");
    const view = await s.story(
      (await s.myStory(PERSON, "paper-crane"))!.page,
      PERSON,
    );
    assert.equal(view?.access, "owner");
    assert.deepEqual(view?.access === "owner" ? view.publishing.licenses : [], [
      "by-sa",
    ]);
    const wrong = await s.publish(PERSON, "paper-crane", {
      license: "by",
      credit: "Ada",
    });
    assert.equal(wrong.ok, false);
    assert.match(wrong.ok ? "" : wrong.problems[0]!, /CC BY-SA 4\.0/);
    assert.ok(
      (
        await s.publish(PERSON, "paper-crane", {
          license: "by-sa",
          credit: "Ada",
        })
      ).ok,
    );

    await s.unpublish(PERSON, "soft-scrambled-eggs");
    const unsaid = await s.publish(PERSON, "soft-scrambled-eggs", {
      license: "by",
      credit: "Ada",
    });
    assert.equal(unsaid.ok, false);
    assert.match(unsaid.ok ? "" : unsaid.problems[0]!, /pictures/);
    assert.ok(
      (
        await s.publish(PERSON, "soft-scrambled-eggs", {
          license: "by",
          credit: "Ada",
          pictures: true,
        })
      ).ok,
    );
  });
});
