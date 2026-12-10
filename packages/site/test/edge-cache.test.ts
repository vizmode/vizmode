/**
 * The edge cache (src/edge-cache.ts): what is kept, under what key, for
 * whom, and what the visitor is told. A mistake here would show one
 * person's page to another, or keep a story at the edge where a purge
 * can't reach it, so each rule is tried against a store that records
 * every read and write.
 */

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import type { EdgeStore, Through } from "../src/edge-cache.ts";
import {
  CACHE_STATUS,
  EDGE_HEADER,
  REVISION_SECONDS,
  UNPURGED_SECONDS,
  cacheKey,
  keptForGood,
  markEdge,
  readEdge,
  sameForEveryone,
  throughEdge,
} from "../src/edge-cache.ts";

const ORIGIN = "https://vizmode.ai";

/** A store in memory that says what it was asked. */
function memoryStore(): EdgeStore & {
  readonly kept: Map<string, Response>;
  readonly asked: string[];
} {
  const kept = new Map<string, Response>();
  const asked: string[] = [];
  return {
    kept,
    asked,
    match(key) {
      asked.push(key);
      const r = kept.get(key);
      return Promise.resolve(r?.clone());
    },
    put(key, response) {
      kept.set(key, response);
      return Promise.resolve();
    },
  };
}

/** A page that asks to be kept, as a story's page does. */
function page(
  body: string,
  o: {
    readonly tags?: readonly string[];
    readonly headers?: Record<string, string>;
  } = {},
): () => Promise<Response> {
  return () => {
    const headers = new Headers({
      "content-type": "text/html",
      "cache-control": "private, no-store",
      vary: "cookie",
      ...o.headers,
    });
    markEdge(headers, { seconds: 60, tags: o.tags ?? ["p:abc"] });
    return Promise.resolve(new Response(body, { headers }));
  };
}

async function through(
  store: EdgeStore,
  path: string,
  render: () => Promise<Response>,
  o: Partial<Pick<Through, "signedIn" | "enabled">> & {
    readonly method?: string;
  } = {},
): Promise<{ response: Response; later: Promise<unknown>[] }> {
  const url = new URL(path, ORIGIN);
  const later: Promise<unknown>[] = [];
  const response = await throughEdge({
    request: new Request(url, { method: o.method ?? "GET" }),
    url,
    origin: ORIGIN,
    enabled: o.enabled ?? true,
    signedIn: o.signedIn ?? false,
    store,
    render,
    later: (p) => later.push(p),
  });
  await Promise.all(later);
  return { response, later };
}

void suite("the edge cache", () => {
  void test("keeps a page that asks, for no one signed in, tagged, and answers the next from it", async () => {
    const store = memoryStore();
    let rendered = 0;
    const render = () => {
      rendered++;
      return page("a published story", { tags: ["p:abc", "h:ada", "s:xyz"] })();
    };
    const first = await through(store, "/story/abc", render);
    assert.equal(first.response.headers.get(CACHE_STATUS), "miss");
    assert.equal(await first.response.text(), "a published story");
    assert.equal(first.response.headers.get(EDGE_HEADER), null, "never sent");
    assert.equal(
      first.response.headers.get("cache-control"),
      "private, no-store",
    );
    const stored = store.kept.get(`${ORIGIN}/story/abc`)!;
    assert.equal(stored.headers.get("cache-tag"), "p:abc,h:ada,s:xyz");
    assert.equal(stored.headers.get("cache-control"), "public, max-age=60");
    assert.equal(stored.headers.get(EDGE_HEADER), null);

    const second = await through(store, "/story/abc", render);
    assert.equal(rendered, 1, "answered by the edge");
    assert.equal(second.response.headers.get(CACHE_STATUS), "hit");
    assert.equal(await second.response.text(), "a published story");
    // The visitor is told the page's own Cache-Control, never the edge's.
    assert.equal(
      second.response.headers.get("cache-control"),
      "private, no-store",
    );
    assert.equal(second.response.headers.get("cache-tag"), null);
  });

  void test("never reads or fills the cache for someone signed in: an owner's page is theirs alone", async () => {
    const store = memoryStore();
    // A visitor's copy is kept.
    await through(store, "/story/abc", page("anyone's page"));
    // The owner, signed in, is never answered from it, and their page,
    // even one that asks to be kept, is never kept.
    const own = await through(store, "/story/abc", page("the owner's page"), {
      signedIn: true,
    });
    assert.equal(await own.response.text(), "the owner's page");
    assert.equal(own.response.headers.get(CACHE_STATUS), null);
    assert.equal(own.response.headers.get(EDGE_HEADER), null);
    assert.deepEqual(
      store.asked,
      [`${ORIGIN}/story/abc`],
      "one read, the visitor's",
    );
    assert.equal(
      await store.kept.get(`${ORIGIN}/story/abc`)!.clone().text(),
      "anyone's page",
    );
  });

  void test("keeps a revision's parts for everyone, signed in or not: no cookie reads them", async () => {
    assert.ok(sameForEveryone("/story/abc/r/rev1/story.json"));
    assert.ok(sameForEveryone("/story/abc/r/rev1/assets/audio/0a1b"));
    assert.ok(!sameForEveryone("/story/abc/story.json"));
    assert.ok(!sameForEveryone("/story/abc"));
    const store = memoryStore();
    const part = () => {
      const headers = new Headers({
        "content-type": "application/json",
        "cache-control": "public, max-age=31536000, immutable",
      });
      markEdge(headers, { seconds: 86_400, tags: ["p:abc"] });
      return Promise.resolve(new Response("{}", { headers }));
    };
    await through(store, "/story/abc/r/rev1/story.json", part, {
      signedIn: true,
    });
    const again = await through(store, "/story/abc/r/rev1/story.json", part, {
      signedIn: true,
    });
    assert.equal(again.response.headers.get(CACHE_STATUS), "hit");
    assert.equal(
      again.response.headers.get("cache-control"),
      "public, max-age=31536000, immutable",
    );
  });

  /** A revision's part as the service serves it, with this Cache-Control. */
  const revisionPart = (cacheControl: string, served: { n: number }) => () => {
    served.n++;
    const headers = new Headers({
      "content-type": "image/png",
      "cache-control": cacheControl,
    });
    markEdge(headers, { seconds: REVISION_SECONDS, tags: ["p:abc"] });
    return Promise.resolve(new Response("png", { headers }));
  };

  void test("keeps a published revision's part while off, where no purge reaches it, for UNPURGED_SECONDS", async () => {
    const store = memoryStore();
    const served = { n: 0 };
    const part = revisionPart("public, max-age=31536000, immutable", served);
    const path = "/story/abc/r/rev1/poster.png";
    const first = await through(store, path, part, { enabled: false });
    assert.equal(first.response.headers.get(CACHE_STATUS), "miss");
    assert.equal(
      store.kept.get(`${ORIGIN}${path}`)!.headers.get("cache-control"),
      `public, max-age=${UNPURGED_SECONDS}`,
    );
    const again = await through(store, path, part, {
      enabled: false,
      signedIn: true,
    });
    assert.equal(served.n, 1, "answered by the edge");
    assert.equal(again.response.headers.get(CACHE_STATUS), "hit");
    assert.equal(
      again.response.headers.get("cache-control"),
      "public, max-age=31536000, immutable",
    );
    // Where a purge reaches it, until one does: a day at most.
    const purged = memoryStore();
    await through(purged, path, part);
    assert.equal(
      purged.kept.get(`${ORIGIN}${path}`)!.headers.get("cache-control"),
      `public, max-age=${REVISION_SECONDS}`,
    );
    // A page is kept only where a purge reaches it.
    await through(store, "/story/abc", page("a published story"), {
      enabled: false,
    });
    assert.equal(store.kept.has(`${ORIGIN}/story/abc`), false);
  });

  void test("never keeps a revision's private part, a story shared by link alone, in either mode", async () => {
    for (const enabled of [true, false]) {
      const store = memoryStore();
      const served = { n: 0 };
      const part = revisionPart("private, max-age=31536000, immutable", served);
      const path = "/story/abc/r/rev1/story.json";
      await through(store, path, part, { enabled });
      const again = await through(store, path, part, { enabled });
      assert.equal(store.kept.size, 0, `nothing kept, enabled ${enabled}`);
      assert.equal(served.n, 2, "the service asked each time");
      assert.equal(again.response.headers.get(CACHE_STATUS), "miss");
      assert.equal(
        again.response.headers.get("cache-control"),
        "private, max-age=31536000, immutable",
      );
    }
    assert.ok(keptForGood("public, max-age=31536000, immutable, no-transform"));
    assert.ok(!keptForGood("public, max-age=31536000"));
    assert.ok(!keptForGood("private, max-age=31536000, immutable"));
    assert.ok(!keptForGood("public, immutable, no-store"));
    assert.ok(!keptForGood("no-cache"));
    assert.ok(!keptForGood(null));
  });

  void test("keeps only a 200 with no Set-Cookie, of a GET, and no page at all while off", async () => {
    const store = memoryStore();
    const missing = () => {
      const headers = new Headers();
      markEdge(headers, { seconds: 60, tags: ["p:abc"] });
      return Promise.resolve(
        new Response("no story here", { status: 404, headers }),
      );
    };
    await through(store, "/story/gone", missing);
    await through(
      store,
      "/story/abc",
      page("x", { headers: { "set-cookie": "a=b" } }),
    );
    await through(store, "/story/abc", page("x"), { method: "HEAD" });
    await through(store, "/gallery", page("x", { tags: ["lists"] }), {
      enabled: false,
    });
    assert.equal(store.kept.size, 0);
    // A page that asks nothing is not kept either.
    await through(store, "/account", () => Promise.resolve(new Response("x")));
    assert.equal(store.kept.size, 0);
  });

  void test("keys a page by its own origin, path and the parameters it reads, sorted", () => {
    const at = (path: string) =>
      cacheKey(new URL(path, "https://elsewhere.example"), ORIGIN);
    assert.equal(
      at("/gallery?sort=top&q=dots&utm_source=x"),
      `${ORIGIN}/gallery?q=dots&sort=top`,
    );
    assert.equal(
      at("/gallery?q=dots&sort=top"),
      at("/gallery?sort=top&q=dots"),
    );
    assert.equal(at("/story/abc?fbclid=1"), `${ORIGIN}/story/abc`);
    assert.equal(at("/story/abc?play"), `${ORIGIN}/story/abc?play=`);
    assert.equal(
      at("/story/abc/r/rev/story.json?x=1"),
      `${ORIGIN}/story/abc/r/rev/story.json`,
    );
    assert.equal(
      at(
        "/oembed?url=https%3A%2F%2Fvizmode.ai%2Fstory%2Fabc&format=json&callback=x",
      ),
      `${ORIGIN}/oembed?format=json&url=https%3A%2F%2Fvizmode.ai%2Fstory%2Fabc`,
    );
  });

  void test("sends only tags that name public ids, and reads back only what it wrote", () => {
    const headers = new Headers();
    markEdge(headers, {
      seconds: 60,
      tags: ["p:abc", "bad tag", "h:a,b", "lists"],
    });
    assert.deepEqual(readEdge(headers.get(EDGE_HEADER)), {
      seconds: 60,
      tags: ["p:abc", "lists"],
    });
    assert.equal(readEdge("60"), undefined);
    assert.equal(readEdge("soon p:abc"), undefined);
    assert.equal(readEdge(null), undefined);
  });
});
