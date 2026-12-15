/**
 * scene_share's answers and the words around it (sharing.ts,
 * primer.ts): what the model is told of a story's or a series' link,
 * and that only a host with links says the model may share one.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { STANDARD_COMPONENTS } from "@vizmode/scene";
import {
  SHARE_PRIMER,
  manual,
  seriesChangePrimer,
  seriesReach,
} from "../src/primer.ts";
import {
  seriesSharingText,
  storyRefusal,
  storySharingText,
} from "../src/sharing.ts";
import { DESCRIPTION_BUDGET } from "../src/tools.ts";

const URL_ = "https://vizmode.ai/story/abcdefghijklmnopqrstuv";

void suite("sharing by link, as the model reads it", () => {
  void test("a shared story gives its link and embed code, and a work account's says who it reaches", () => {
    const shared = {
      url: URL_,
      shared: true,
      published: false,
      account: "personal" as const,
      embed: "<iframe></iframe>",
    };
    const text = storySharingText("Tides", shared);
    assert.equal(
      text,
      `ok: "Tides" is shared by link: anyone who has it can watch the story as it stands, with each beat added later, and copy it.\nlink: ${URL_}\nembed code, for a web page: <iframe></iframe>`,
    );
    assert.match(
      storySharingText("Tides", { ...shared, account: "work" }),
      /and copy it, people outside the user's organization too\./,
    );
  });

  void test("an unshared story's link is said to work for the user alone, with no embed", () => {
    const text = storySharingText(undefined, {
      url: URL_,
      shared: false,
      published: false,
      account: "personal",
      embed: null,
    });
    assert.match(text, /^ok: the story, untitled, is not shared/);
    assert.match(text, /works for the user alone until it is shared/);
    assert.doesNotMatch(text, /embed/);
  });

  void test("a shared series names the stories its link won't show", () => {
    const text = seriesSharingText("Course", {
      url: "https://vizmode.ai/series/x",
      shared: true,
      published: false,
      account: "personal",
      hidden: ["s1", "s2"],
    });
    assert.match(
      text,
      /2 of its stories are private, so people with the link won't see them: s1, s2\./,
    );
    assert.match(text, /A series has no embed code\.$/);
  });

  void test("refusals say what to do", () => {
    assert.match(storyRefusal("empty"), /commit a beat first/);
    assert.match(storyRefusal("unknown"), /scene_open finds by its title/);
  });

  void test("only a host with links says the model may share; publishing stays the user's", () => {
    assert.ok(SHARE_PRIMER.length <= DESCRIPTION_BUDGET);
    assert.match(SHARE_PRIMER, /never on your own initiative/);
    assert.match(SHARE_PRIMER, /Publishing to the gallery is the user's/);
    const local = manual(STANDARD_COMPONENTS);
    const hosted = manual(STANDARD_COMPONENTS, "developers", true);
    assert.ok(local.includes(seriesReach(false)));
    assert.ok(hosted.includes(seriesReach(true)));
    assert.doesNotMatch(local, /scene_share/);
    assert.doesNotMatch(seriesChangePrimer(false), /scene_share/);
    assert.match(
      seriesChangePrimer(true),
      /scene_share shares one when the user asks/,
    );
    assert.ok(seriesChangePrimer(true).length <= DESCRIPTION_BUDGET);
  });
});
