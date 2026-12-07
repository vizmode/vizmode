/**
 * A submission's content, as the gallery's player loads it, kept beside
 * the submission in R2 (publication-r2.ts): served as kept, and, for a
 * submission kept before contents were, made once from what it kept,
 * its public form or its page, then kept, so the stories published
 * then get the site's current player without being published again.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { PublicStory, SessionRecord } from "@vizmode/core/hosted";
import {
  publicContent,
  publicStory,
  storyContent,
  storyPage,
} from "@vizmode/core/hosted";
import * as PublicationR2 from "../src/publication/publication-r2.ts";

/** As much of an R2 bucket as the submission's content uses. */
class Bucket {
  readonly objects = new Map<string, string>();
  gets = 0;
  puts = 0;

  get(key: string): Promise<R2ObjectBody | null> {
    this.gets++;
    const text = this.objects.get(key);
    if (text === undefined) {
      return Promise.resolve(null);
    }
    const body = new Response(text).body!;
    return Promise.resolve({
      key,
      etag: `etag-${text.length}`,
      body,
      text: () => Promise.resolve(text),
      json: <T>() => Promise.resolve(JSON.parse(text) as T),
    } as unknown as R2ObjectBody);
  }

  put(key: string, value: string): Promise<R2Object> {
    this.puts++;
    this.objects.set(key, value);
    return Promise.resolve({ key } as R2Object);
  }

  delete(keys: string | string[]): Promise<void> {
    for (const k of typeof keys === "string" ? [keys] : keys) {
      this.objects.delete(k);
    }
    return Promise.resolve();
  }

  asR2(): R2Bucket {
    return this as unknown as R2Bucket;
  }
}

const REF = { storyId: "20261206-101010-aabbccdd" };
const REVISION = "r1";
const PREFIX = `publications/${REF.storyId}/${REVISION}`;

function record(): SessionRecord {
  return {
    id: REF.storyId,
    created: "2026-12-06T10:10:10.000Z",
    eventsSeen: 0,
    edits: [],
    title: "Gears",
    poster: { beat: "b1", at: "end" },
    libraries: [
      { version: 1, sources: { Gear: "// v1" }, compiled: { Gear: "v1" } },
    ],
    beats: [
      {
        id: "b1",
        beat: { script: [{ say: "Two gears mesh." }] },
        library: 1,
        scene: "main",
        committed: "2026-12-06T10:11:00.000Z",
        lines: [{ id: "l1", text: "Two gears mesh.", audio: "audio/aaa" }],
      },
    ],
  };
}

const TEMPLATE =
  '<!doctype html><html><head><!--vizmode:head--></head><body><script type="application/json" id="vizmode-story"></script></body></html>';

void suite("a submission's content", () => {
  void test("is served as kept, with its ETag, and unchanged answers 304", async () => {
    const media = new Bucket();
    const content = storyContent(record(), { beat: "b1", at: "end" });
    await PublicationR2.putContent(media.asR2(), REF, REVISION, content);
    const r = await PublicationR2.serveContent(media.asR2(), REF, REVISION);
    assert.ok(r !== null);
    assert.equal(r.headers.get("cache-control"), "no-cache");
    assert.deepEqual(await r.json(), content);
    const etag = r.headers.get("etag")!;
    const again = await PublicationR2.serveContent(
      media.asR2(),
      REF,
      REVISION,
      etag,
    );
    assert.equal(again?.status, 304);
  });

  void test("kept before contents were, is made once from its public form", async () => {
    const media = new Bucket();
    const form: PublicStory = publicStory(record());
    await media.put(`${PREFIX}.fork.json`, JSON.stringify(form));
    const made = await PublicationR2.getContent(media.asR2(), REF, REVISION);
    assert.deepEqual(made, publicContent(form));
    assert.ok(media.objects.has(`${PREFIX}.content.json`), "and kept");
    const puts = media.puts;
    await PublicationR2.getContent(media.asR2(), REF, REVISION);
    assert.equal(media.puts, puts, "made once");
  });

  void test("kept before forms were, is made from the page review saw", async () => {
    const media = new Bucket();
    const content = storyContent(record(), { beat: "b1", at: "end" });
    const page = storyPage(
      TEMPLATE,
      {
        ...content,
        audio: { "audio/aaa": { type: "audio/mpeg", data: "AA" } },
      },
      {},
    );
    await media.put(`${PREFIX}.html`, page);
    assert.deepEqual(
      await PublicationR2.getContent(media.asR2(), REF, REVISION),
      content,
    );
    assert.ok(media.objects.has(`${PREFIX}.content.json`), "and kept");
  });

  void test("of a revision that kept nothing, is none", async () => {
    const media = new Bucket();
    assert.equal(
      await PublicationR2.serveContent(media.asR2(), REF, REVISION),
      null,
    );
    assert.equal(media.puts, 0);
  });

  void test("goes with the rest of the submission", async () => {
    const media = new Bucket();
    await PublicationR2.putContent(
      media.asR2(),
      REF,
      REVISION,
      storyContent(record(), undefined),
    );
    await PublicationR2.deleteSnapshot(media.asR2(), REF, REVISION);
    assert.equal(media.objects.size, 0);
  });
});
