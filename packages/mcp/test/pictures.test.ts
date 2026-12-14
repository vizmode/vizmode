/**
 * Pictures on the hosted service, in workerd: by https address, fetched
 * by the story's object (picture/), checked and stored as any asset is,
 * held in the registry first, and carried by the story's export, its
 * share snapshot and its review, and asked of its author when it is
 * published (the outside pictures' consent). What must not be fetched
 * is refused, in words for the model that name the address and what
 * works here, which on the hosted service is never a file. Pictures
 * given as data, in a beat's data: URL or by scene_picture, are stored
 * the same way and count against the same hourly limit; scene_picture
 * alone may carry a picture's whole data, past what any other call may.
 *
 * The web here is the Worker's test web (util/test-faults.ts's
 * testWeb), which logs every address it is asked for, so a test sees
 * that a refused one was never reached; the network guard refuses
 * anything that leaves the machine.
 *
 * Needs `pnpm build` (the viewer, then this package's isolates).
 */

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, suite, test } from "node:test";
import { crc32, deflateSync } from "node:zlib";
import type { StoryContent } from "@vizmode/core/story";
import { LIMITS } from "@vizmode/auth/usage";
import type { Outcome, StoryView } from "@vizmode/site/contract";
import { runReview } from "../scripts/review.ts";
import type { SubmissionPage } from "../scripts/review.ts";
import { addressRefusal } from "../src/picture/picture.ts";
import { TEST_PNG, TEST_WEB_ASKED } from "../src/picture/picture-test-web.ts";
import { narrated, rowsOf } from "./narration.ts";
import type { Stack } from "./stack.ts";
import {
  LICENSED,
  MCP,
  afterPrepared,
  built,
  call,
  person,
  refused,
  sessionOf,
  stack,
  viewPage,
} from "./stack.ts";

const TOKEN = "review-token-for-the-tests-0123456789abcdef";
const WEB = "https://images.example.com";
const DOT = `${WEB}/dot.png`;

/** What every hosted failure to take a picture in ends with. */
const WORKS =
  "What works here: a PNG, JPEG, GIF or WebP by its https address (one that opens without signing in), as a data: URL if it is small, or by the name scene_picture stored it under";

/**
 * A PNG of `w` by `h` pixels, RGB, each row `row(y)`'s bytes: one
 * color, or noise, which does not compress, for a picture of a size.
 */
function png(w: number, h: number, row: (y: number) => Uint8Array): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const raw = Buffer.concat(
    Array.from({ length: h }, (_, y) =>
      Buffer.concat([Buffer.from([0]), row(y)]),
    ),
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 1 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A PNG of one color. */
const solid = (w: number, h: number, rgb: readonly number[]) =>
  png(w, h, () => Uint8Array.from({ length: w * 3 }, (_, i) => rgb[i % 3]!));

/** A PNG of noise, about `w * h * 3` bytes. */
const noise = (w: number, h: number) =>
  png(w, h, () => new Uint8Array(randomBytes(w * 3)));

const image = (bytes: Uint8Array) => ({
  type: "image",
  data: Buffer.from(bytes).toString("base64"),
  mimeType: "image/png",
});

const dataUrl = (bytes: Uint8Array) =>
  `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`;

const showing = (...srcs: string[]) => ({
  script: [
    { say: "A picture of a red dot." },
    ...srcs.map((src, i) => ({
      add: { id: `p${i}`, use: "Image", props: { src, height: 2 } },
    })),
  ],
});

void suite("which addresses a picture is fetched from", () => {
  const own = ["mcp.vizmode.ai", "localhost"];
  const refusal = (url: string) => addressRefusal(new URL(url), own);

  void test("a public https name is fetched", () => {
    for (const url of [
      DOT,
      "https://upload.wikimedia.org/a/b.png",
      "https://cdn.example.org./c.webp",
    ]) {
      assert.equal(refusal(url), null, url);
    }
  });

  void test("anything else is refused before it is fetched", () => {
    const cases: [string, RegExp][] = [
      ["http://images.example.com/a.png", /only https addresses/],
      ["ftp://images.example.com/a.png", /only https addresses/],
      ["https://user:pw@images.example.com/a.png", /name or password/],
      ["https://images.example.com:8443/a.png", /standard https port/],
      ["https://93.184.216.34/a.png", /is an IP address/],
      ["https://127.0.0.1/a.png", /is an IP address/],
      ["https://0x7f.1/a.png", /127\.0\.0\.1 is an IP address/],
      ["https://2130706433/a.png", /127\.0\.0\.1 is an IP address/],
      ["https://[::1]/a.png", /\[::1\] is an IP address/],
      ["https://169.254.169.254/latest", /is an IP address/],
      ["https://localhost/a.png", /localhost is not a public host/],
      ["https://intranet/a.png", /intranet is not a public host/],
      ["https://printer.local/a.png", /private or reserved name/],
      ["https://metadata.google.internal/a", /private or reserved name/],
      ["https://router.home.arpa/a.png", /private or reserved name/],
      ["https://a.localhost/a.png", /private or reserved name/],
      ["https://x.onion/a.png", /private or reserved name/],
      ["https://vizmode.ai/a.png", /vizmode\.ai is VizMode's own/],
      ["https://VIZMODE.AI./a.png", /vizmode\.ai is VizMode's own/],
      ["https://auth.vizmode.ai/a.png", /is VizMode's own/],
      ["https://mcp.vizmode.ai/a.png", /is VizMode's own/],
    ];
    for (const [url, why] of cases) {
      assert.match(refusal(url) ?? "fetched", why, url);
    }
  });
});

void suite(
  "pictures on the hosted service",
  { skip: !built && "run pnpm build first" },
  () => {
    let s: Stack;
    type Person = Awaited<ReturnType<typeof person>> & { readonly id: string };
    let ada: Person;

    const raw = (method: string, ...args: unknown[]) =>
      s.site(`/stories/${method}`, {
        method: "POST",
        body: JSON.stringify(args),
      });
    const stories = async <T>(method: string, ...args: unknown[]) => {
      const r = await raw(method, ...args);
      assert.equal(r.status, 200, `${method}: ${r.status}`);
      return afterPrepared(s, method, args, (await r.json()) as T);
    };
    const signedIn = async (email: string): Promise<Person> => {
      const p = await person(s, email, true, "claude-ai");
      const named = sessionOf((await call(p.client, "scene_get")).text);
      await viewPage(p.browser, `/s/${named}`);
      const token = p.browser.cookie(MCP, "__Host-vizmode-viewer") ?? "";
      return { ...p, id: token.split(".")[0]! };
    };
    /** The addresses the test web was asked for. */
    const asked = () =>
      s.server
        .getLogs()
        .map((l) => JSON.stringify(l))
        .flatMap((l) => {
          const at = l.indexOf(TEST_WEB_ASKED);
          return at < 0
            ? []
            : [
                l
                  .slice(at + TEST_WEB_ASKED.length)
                  .split(/["\\]/)[0]!
                  .trim(),
              ];
        });
    /** A draft's errors, each a line without its "error: ", for a story of Ada's. */
    const checked = async (session: string, ...srcs: string[]) => {
      const r = await call(ada.client, "scene_beat", {
        draft: true,
        session,
        ...showing(...srcs),
      });
      assert.equal(r.isError, true, r.text);
      return r.text
        .split("\n")
        .flatMap((l) => (l.startsWith("error: ") ? [l.slice(7)] : []))
        .join("\n");
    };

    /**
     * Leaves the person whose story this is `left` pictures of their
     * hourly limit, as taking the rest would (usage-limit.ts), so a test
     * reaches the limit without taking hundreds. The bucket fills again
     * by one picture in six seconds, longer than a test takes from here.
     */
    const leaving = async (storyId: string, left: number) => {
      const [story] = await rowsOf(
        s,
        "StoryDomain",
        storyId,
        "SELECT studioId FROM Story",
      );
      const person = await s.server
        .getWorker("vizmode-auth")
        .getDurableObjectStorage("PersonDomain", {
          name: String(story!["studioId"]),
        });
      await person.exec(
        `INSERT OR REPLACE INTO LimitBucket (personId, kind, tokens, updatedAt) VALUES ('${String(story!["studioId"])}', 'picture', ${left}, ${Date.now()})`,
      );
    };

    /** A draft's errors, as `checked`, for another person's story. */
    const checked2 = async (p: Person, session: string, ...srcs: string[]) => {
      const r = await call(p.client, "scene_beat", {
        draft: true,
        session,
        ...showing(...srcs),
      });
      assert.equal(r.isError, true, r.text);
      return r.text;
    };

    before(async () => {
      s = await stack({
        mcpVars: {
          VIZMODE_TTS: "",
          VIZMODE_TEST_FAULTS: "test-voice,test-web,picture-ms:300",
          VIZMODE_REVIEW_TOKEN: TOKEN,
          VIZMODE_REVIEWER: "fixture",
          VIZMODE_REVIEW_RETRY_MS: "100",
          REVIEW_DAILY_PER_PERSON: "100",
        },
      });
      ada = await signedIn("ada.pictures@example.com");
    });

    after(async () => {
      await ada?.client.close();
      await s?.server.close();
    });

    void test("a PNG by address is fetched on each submission, held, and carried by the share, the export and review", async () => {
      const r = await call(ada.client, "scene_beat", {
        story: {
          title: "A red dot",
          description: "A picture fetched by its address.",
          category: "math",
        },
        ...showing(`${WEB}/to-dot.png`),
      });
      assert.equal(r.isError, false, r.text);
      assert.match(r.text, /^ok: committed b1 at \d\d:\d\d:\d\d\./);
      const id = sessionOf(r.text);
      // Stored with the story under a name, which the beat gives.
      const stored = `the picture ${WEB}/to-dot.png is stored as "to-dot", and the beat names it so`;
      assert.ok(r.text.includes(stored), r.text);
      assert.match(r.text, /^pictures \(Image "src"\): to-dot \(4×3\)$/m);
      const b1 = await call(ada.client, "scene_get", {
        session: id,
        beat: "b1",
      });
      assert.match(b1.text, /"src": ?"to-dot"/, b1.text);
      assert.ok(!b1.text.includes("images.example.com"), b1.text);
      // Fetched by the redirect on each submission that gives the
      // address: the same bytes from it keep the name they have.
      const again = await call(ada.client, "scene_beat", {
        session: id,
        script: [
          { say: "Larger." },
          { set: "p0", props: { src: `${WEB}/to-dot.png`, height: 3 } },
        ],
      });
      assert.equal(again.isError, false, again.text);
      assert.ok(again.text.includes(stored), again.text);
      assert.deepEqual(asked(), [
        `${WEB}/to-dot.png`,
        DOT,
        `${WEB}/to-dot.png`,
        DOT,
      ]);

      // Shared, its snapshot names the picture by its key, and serves
      // it at its revision's address, as the bytes fetched.
      const shared = await stories<Outcome>("share", ada.id, id);
      assert.ok(shared.ok, JSON.stringify(shared));
      const page = shared.story.share!.shareId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "shared" && view.revision !== null);
      const content = (await (
        await raw("revision", page, view.revision, "story")
      ).json()) as StoryContent;
      const key = content.beats.at(-1)!.images!["to-dot"]!.key;
      assert.match(key, /^image-[0-9a-f]{20}\.png$/);
      const served = await raw("revisionAsset", page, view.revision, key);
      assert.equal(served.status, 200);
      assert.equal(served.headers.get("content-type"), "image/png");
      assert.deepEqual(
        new Uint8Array(await served.arrayBuffer()),
        TEST_PNG,
        "the bytes fetched",
      );

      // The exported page carries it, as a local export does.
      await viewPage(ada.browser, `/s/${id}`);
      // Held by the story, which serves its owner only what it holds.
      const own = await ada.browser.request(
        `${MCP}/api/sessions/${id}/assets/${key}`,
      );
      assert.equal(own.status, 200);
      assert.deepEqual(new Uint8Array(await own.arrayBuffer()), TEST_PNG);
      await narrated(ada.browser, id);
      const exported = await call(ada.client, "scene_export", {
        session: id,
        format: "html",
      });
      assert.equal(exported.isError, false, exported.text);
      const html = await (
        await ada.browser.request(`${MCP}/api/sessions/${id}/export.html`)
      ).text();
      assert.ok(
        html.includes(Buffer.from(TEST_PNG).toString("base64")),
        "the page holds the picture's bytes",
      );

      // Publishing asks the author's word on it, as on a file's.
      const owner = await stories<StoryView>("story", page, ada.id);
      assert.ok(owner.access === "owner");
      assert.deepEqual(owner.publishing.pictures, [
        { name: "to-dot", from: `${WEB}/to-dot.png` },
      ]);
      const unsaid = await stories<Outcome>("publish", ada.id, id, LICENSED);
      assert.ok(!unsaid.ok);
      assert.match(
        JSON.stringify(unsaid),
        /Say that you have the right to publish the pictures it shows from outside VizMode\./,
      );
      const said = await stories<Outcome>("publish", ada.id, id, {
        ...LICENSED,
        pictures: true,
      });
      assert.ok(said.ok, JSON.stringify(said));

      // Review sees it among the story's own pictures.
      const review = async (...argv: string[]) => {
        let out = "";
        let err = "";
        const code = await runReview(argv, {
          fetch: (url, init) => s.fetch(url, init),
          origin: MCP,
          token: TOKEN,
          out: (t) => (out += t),
          err: (t) => (err += t),
        });
        return { code, out, err };
      };
      let gid: string | undefined;
      for (const state of ["in-review", "published", "held", "declined"]) {
        const listed = await review("list", "--state", state, "--json");
        assert.equal(listed.code, 0, listed.err);
        gid ??= (JSON.parse(listed.out) as SubmissionPage).submissions.find(
          (x) => x.storyId === id,
        )?.galleryId;
      }
      assert.ok(gid !== undefined, "submitted");
      let kinds: string[] = [];
      for (let i = 0; i < 300 && !kinds.includes("picture"); i++) {
        const v = await s.fetch(`${MCP}/review/submissions/${gid}/verdicts`, {
          headers: { authorization: `Bearer ${TOKEN}` },
        });
        assert.equal(v.status, 200);
        kinds = (
          (await v.json()) as { pictures: readonly { kind: string }[] }
        ).pictures.map((p) => p.kind);
        await new Promise((res) => setTimeout(res, 100));
      }
      assert.ok(kinds.includes("picture"), `review saw ${kinds.join(", ")}`);
      assert.deepEqual(refused(s.server), []);
    });

    void test("a picture a story holds under its address, as stories once did, is kept, and a new beat giving the address fetches it again and names it", async () => {
      const dee = await signedIn("dee.pictures@example.com");
      try {
        const r = await call(dee.client, "scene_beat", showing(DOT));
        assert.equal(r.isError, false, r.text);
        const id = sessionOf(r.text);
        // Made as a story stored a fetched picture before: under its
        // address, which its beat gives.
        const fetched = asked().length;
        const rows = (query: string) => rowsOf(s, "StoryDomain", id, query);
        await rows(
          `UPDATE Image SET name = '${DOT}' WHERE storyId = '${id}' AND name = 'dot'`,
        );
        await rows(
          `UPDATE Beat SET entry = replace(replace(entry, '"src":"dot"', '"src":"${DOT}"'), '"dot":{', '"${DOT}":{') WHERE storyId = '${id}'`,
        );
        await s.server.getWorker().evictDurableObject("StoryDomain", {
          name: id,
          webSockets: "close",
        });
        const legacy = await call(dee.client, "scene_get", {
          session: id,
          beat: "b1",
        });
        assert.ok(legacy.text.includes(`"src":"${DOT}"`), legacy.text);
        const [before] = await rows(
          `SELECT entry FROM Image WHERE storyId = '${id}' AND name = '${DOT}'`,
        );
        assert.ok(before !== undefined);

        const again = await call(dee.client, "scene_beat", {
          session: id,
          script: [
            { say: "Larger." },
            { set: "p0", props: { src: DOT, height: 3 } },
          ],
        });
        assert.equal(again.isError, false, again.text);
        assert.ok(
          again.text.includes(
            `the picture ${DOT} is stored as "dot", and the beat names it so`,
          ),
          again.text,
        );
        // Fetched again, as every submission's sources are: the same
        // bytes, which take the name "dot".
        assert.equal(asked().length, fetched + 1);
        // The old entry is as it was; the name is beside it, for the
        // same bytes, from the same address; the readout says the name.
        const images = await rows(
          `SELECT name, entry FROM Image WHERE storyId = '${id}' ORDER BY name`,
        );
        assert.deepEqual(
          images.map((i) => i["name"]),
          ["dot", DOT],
        );
        assert.equal(images[1]!["entry"], before["entry"]);
        const was = JSON.parse(String(before["entry"])) as {
          key: string;
          from: string;
        };
        const now = JSON.parse(String(images[0]!["entry"])) as typeof was;
        assert.equal(now.key, was.key);
        assert.equal(now.from, DOT);
        assert.match(again.text, /^pictures \(Image "src"\): dot \(4×3\)$/m);
        const b2 = await call(dee.client, "scene_get", {
          session: id,
          beat: "b2",
        });
        assert.match(b2.text, /"src": ?"dot"/, b2.text);
        // Its first beat, kept, still draws the picture by its address.
        const frame = await call(dee.client, "scene_frame", {
          session: id,
          beat: "b1",
        });
        assert.equal(frame.isError, false, frame.text);
      } finally {
        await dee.client.close();
      }
    });

    void test("what must not be fetched is refused, the address named, and what works said", async () => {
      const first = await call(ada.client, "scene_beat", {
        script: [{ say: "A story for pictures that fail." }],
      });
      assert.equal(first.isError, false, first.text);
      const id = sessionOf(first.text);
      const before = asked().length;

      const fetched = await checked(
        id,
        `${WEB}/drawing.svg`,
        `${WEB}/page.html`,
        `${WEB}/wide.png`,
        `${WEB}/huge.png`,
        `${WEB}/endless.png`,
        `${WEB}/missing.png`,
        `${WEB}/slow.png`,
        `${WEB}/loop.png`,
      );
      for (const [url, why] of [
        [
          "drawing.svg",
          "it is an SVG, which is not taken: it can carry scripts and reach for other files; export it as a PNG",
        ],
        [
          "page.html",
          "the server calls it text/html, not a picture; give the address of the image itself",
        ],
        [
          "wide.png",
          "it is 10000 by 3 pixels, more than a picture may be (8192 a side, 40 million in all); make it smaller",
        ],
        ["huge.png", /more than the 8\.0 MB a picture may be/],
        [
          "endless.png",
          "it is more than the 8.0 MB a picture may be; make it smaller",
        ],
        ["missing.png", "the server answered 404"],
        ["slow.png", "it took more than 0.3 seconds to arrive"],
        ["loop.png", "it redirects more than 3 times"],
      ] as const) {
        const line = fetched
          .split("\n")
          .find((l) =>
            l.startsWith(`the picture ${WEB}/${url} could not be used: `),
          );
        assert.ok(line !== undefined, `${url} in ${fetched}`);
        if (typeof why === "string") {
          assert.equal(
            line,
            `the picture ${WEB}/${url} could not be used: ${why}. ${WORKS}`,
          );
        } else {
          assert.match(line, why);
          assert.ok(line.endsWith(`. ${WORKS}`), line);
        }
      }

      const refusedHere = await checked(
        id,
        `http://images.example.com/dot.png`,
        `${WEB}/to-http.png`,
        `${WEB}/to-own.png`,
        "https://vizmode.ai/dot.png",
        "https://mcp.vizmode.ai/dot.png",
        "https://93.184.216.34/dot.png",
        "https://localhost/dot.png",
        "https://metadata.google.internal/dot.png",
      );
      for (const line of [
        `the picture http://images.example.com/dot.png could not be used: only https addresses are fetched, not http. ${WORKS}`,
        `the picture ${WEB}/to-http.png could not be used: it redirects to http://images.example.com/to-http.png, and only https addresses are fetched, not http. ${WORKS}`,
        `the picture ${WEB}/to-own.png could not be used: it redirects to https://mcp.vizmode.ai/dot.png, and mcp.vizmode.ai is VizMode's own, which is not fetched; give the address where the picture itself is published. ${WORKS}`,
        `the picture https://vizmode.ai/dot.png could not be used: vizmode.ai is VizMode's own, which is not fetched; give the address where the picture itself is published. ${WORKS}`,
        `the picture https://mcp.vizmode.ai/dot.png could not be used: mcp.vizmode.ai is VizMode's own, which is not fetched; give the address where the picture itself is published. ${WORKS}`,
        `the picture https://93.184.216.34/dot.png could not be used: 93.184.216.34 is an IP address, which is not fetched; give the picture's address by name. ${WORKS}`,
        `the picture https://localhost/dot.png could not be used: localhost is not a public host. ${WORKS}`,
        `the picture https://metadata.google.internal/dot.png could not be used: metadata.google.internal is a private or reserved name, not a public host. ${WORKS}`,
      ]) {
        assert.ok(
          refusedHere.split("\n").includes(line),
          `${line}\nin\n${refusedHere}`,
        );
      }
      // Only the two that redirect were asked for, and never where
      // they redirect to.
      assert.deepEqual(asked().slice(before), [
        ...[
          "drawing.svg",
          "page.html",
          "wide.png",
          "huge.png",
          "endless.png",
          "missing.png",
          "slow.png",
        ].map((p) => `${WEB}/${p}`),
        ...Array<string>(4).fill(`${WEB}/loop.png`),
        `${WEB}/to-http.png`,
        `${WEB}/to-own.png`,
      ]);
      assert.ok(!asked().some((a) => /vizmode\.ai|localhost|93\.184/.test(a)));

      // A name the story does not hold is told as the hosted service
      // takes pictures: by address, never by the local file command.
      const unknown = await checked(id, "dog");
      assert.match(
        unknown,
        /node "p0": prop "src": there is no picture "dog": the session holds none yet; give as "src" a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), as a data: URL if it is small, or by the name scene_picture stored it under$/m,
      );
      for (const text of [fetched, refusedHere, unknown]) {
        assert.doesNotMatch(text, /vizmode image|file:/);
      }

      // Nothing was kept of any of it.
      const got = await call(ada.client, "scene_get", { session: id });
      assert.doesNotMatch(got.text, /^pictures/m);
      assert.deepEqual(refused(s.server), []);
    });

    void test("each person fetches at most so many pictures an hour", async () => {
      const bob = await signedIn("bob.pictures@example.com");
      try {
        const first = await call(bob.client, "scene_beat", {
          script: [{ say: "A story for many pictures." }],
        });
        assert.equal(first.isError, false, first.text);
        const id = sessionOf(first.text);
        const limit = LIMITS.picture.capacity;
        await leaving(id, 3);
        const r = await call(bob.client, "scene_beat", {
          draft: true,
          session: id,
          ...showing(...[0, 1, 2, 3].map((i) => `${WEB}/gone-${i}.png`)),
        });
        assert.equal(r.isError, true, r.text);
        assert.match(
          r.text,
          new RegExp(
            `^error: the picture ${WEB}/gone-3\\.png could not be used: ${limit} pictures were added from outside VizMode in the last hour, VizMode's limit, so this one was not taken\\. Try again in about a minute; pictures the story holds already show at once\\. ${WORKS.replace(/[()]/g, "\\$&")}$`,
            "m",
          ),
        );
        assert.ok(!asked().includes(`${WEB}/gone-3.png`));
        assert.ok(asked().includes(`${WEB}/gone-2.png`));
        // Ada's own allowance is her own.
        const hers = await call(ada.client, "scene_beat", {
          draft: true,
          ...showing(`${WEB}/gone-ada.png`),
        });
        assert.match(
          hers.text,
          /gone-ada\.png could not be used: the server answered 404/,
        );
      } finally {
        await bob.client.close();
      }
    });

    void test("a picture given as data, in a beat or by scene_picture, is stored, shown and asked of its author as a fetched one is", async () => {
      const red = solid(6, 4, [255, 0, 0]);
      const blue = solid(5, 5, [0, 0, 255]);
      const stored = await call(ada.client, "scene_picture", {
        name: "rex",
        image: image(red),
      });
      assert.equal(stored.isError, false, stored.text);
      const id = sessionOf(stored.text);
      assert.match(
        stored.text,
        /^ok: stored "rex" \(6 by 4 pixels, PNG, \d+ KB\)\. Show it with \{"use": "Image", "props": \{"src": "rex"\}\}\.$/m,
      );
      const r = await call(ada.client, "scene_beat", {
        session: id,
        story: {
          title: "Two pictures",
          description: "Pictures given as data.",
          category: "math",
        },
        ...showing("rex", dataUrl(blue)),
      });
      assert.equal(r.isError, false, r.text);
      const named =
        /is stored as "(picture-[0-9a-f]{10})", and the beat names it so/.exec(
          r.text,
        )?.[1];
      assert.ok(named !== undefined, r.text);
      assert.match(
        r.text,
        new RegExp(
          `^pictures \\(Image "src"\\): rex \\(6×4\\) · ${named} \\(5×5\\)$`,
          "m",
        ),
      );
      const beat = await call(ada.client, "scene_get", {
        session: id,
        beat: "b1",
      });
      assert.match(beat.text, new RegExp(`"src": ?"${named}"`), beat.text);
      assert.ok(!beat.text.includes("base64"), "the beat keeps no data");

      // A name a committed beat shows keeps its picture.
      const replaced = await call(ada.client, "scene_picture", {
        session: id,
        name: "rex",
        image: image(blue),
      });
      assert.equal(replaced.isError, true);
      assert.match(
        replaced.text,
        /^error: name: b1 shows the picture "rex", so the name keeps that picture; give this one another name$/m,
      );

      // Shared and published as a fetched picture is: held, served,
      // and listed for the author's word, by where it came from.
      const shared = await stories<Outcome>("share", ada.id, id);
      assert.ok(shared.ok, JSON.stringify(shared));
      const page = shared.story.share!.shareId;
      const view = await stories<StoryView>("story", page, null);
      assert.ok(view.access === "shared" && view.revision !== null);
      const content = (await (
        await raw("revision", page, view.revision, "story")
      ).json()) as StoryContent;
      const key = content.beats.at(-1)!.images!["rex"]!.key;
      const served = await raw("revisionAsset", page, view.revision, key);
      assert.equal(served.status, 200);
      assert.deepEqual(
        new Uint8Array(await served.arrayBuffer()),
        new Uint8Array(red),
      );
      const owner = await stories<StoryView>("story", page, ada.id);
      assert.ok(owner.access === "owner");
      assert.deepEqual(
        [...owner.publishing.pictures].sort((a, b) =>
          a.name.localeCompare(b.name),
        ),
        [
          { name: named, from: "data" },
          { name: "rex", from: "data" },
        ].sort((a, b) => a.name.localeCompare(b.name)),
      );
      const unsaid = await stories<Outcome>("publish", ada.id, id, LICENSED);
      assert.ok(!unsaid.ok);
      assert.match(
        JSON.stringify(unsaid),
        /Say that you have the right to publish the pictures it shows from outside VizMode\./,
      );
      assert.deepEqual(refused(s.server), []);
    });

    void test("a file: address is refused here, and a data: URL past a call's cap is told to scene_picture", async () => {
      const first = await call(ada.client, "scene_beat", {
        script: [{ say: "A story for pictures given otherwise." }],
      });
      const id = sessionOf(first.text);
      assert.equal(
        await checked(id, "file:///Users/ada/rex.png"),
        "the picture file:///Users/ada/rex.png cannot be used: this server can't read your computer; give the picture's https address, or its data with scene_picture",
      );
      // Its data URL is past 256 KB, and the request within 1 MB.
      const large = noise(300, 300);
      assert.ok(large.length > (256 * 1024 * 3) / 4);
      const over = await call(ada.client, "scene_beat", {
        draft: true,
        session: id,
        ...showing(dataUrl(large)),
      });
      assert.equal(over.isError, true);
      assert.match(
        over.text,
        /^scene_beat: this call's arguments are \d+ KB, past the 256 KB one call may carry, so nothing was done\. A picture's data goes in with scene_picture, which takes one up to 8 MB under a name; then give that name as the Image's "src"\.$/m,
      );
      // The same picture by scene_picture is stored, and shows.
      const stored = await call(ada.client, "scene_picture", {
        session: id,
        name: "noise",
        image: image(large),
      });
      assert.equal(stored.isError, false, stored.text);
      const shown = await call(ada.client, "scene_beat", {
        draft: true,
        session: id,
        ...showing("noise"),
      });
      assert.equal(shown.isError, false, shown.text);
    });

    void test("scene_picture alone carries a picture past the request's cap and the SDK's, and no other call does", async () => {
      // About 5.8 MB of base64: past the 1 MB a request may be, and the
      // 4 MB the MCP handler reads by default.
      const big = noise(1200, 1200);
      assert.ok((big.length * 4) / 3 > 5 * 1024 * 1024);
      const stored = await call(ada.client, "scene_picture", {
        name: "big",
        image: image(big),
      });
      assert.equal(stored.isError, false, stored.text);
      assert.match(
        stored.text,
        /ok: stored "big" \(1200 by 1200 pixels, PNG, 4\.\d MB\)/,
      );
      const id = sessionOf(stored.text);
      const got = await call(ada.client, "scene_get", { session: id });
      assert.match(got.text, /^pictures \(Image "src"\): big \(1200×1200\)$/m);
      // Any other call that large is refused before it is read (its
      // words are security.test.ts's), and nothing changes.
      await assert.rejects(
        call(ada.client, "scene_beat", {
          draft: true,
          session: id,
          script: [{ say: "word ".repeat(300_000).trim() }],
        }),
      );
      const after = await call(ada.client, "scene_get", { session: id });
      assert.match(
        after.text,
        /^pictures \(Image "src"\): big \(1200×1200\)$/m,
      );
    });

    void test("each picture given as data counts against the hourly limit, with fetches", async () => {
      const cy = await signedIn("cy.pictures@example.com");
      try {
        const limit = LIMITS.picture.capacity;
        let id: string | undefined;
        for (let n = 0; n < 3; n++) {
          const r = await call(cy.client, "scene_picture", {
            ...(id === undefined ? {} : { session: id }),
            name: `p${n}`,
            image: image(solid(1, 1, [n, 1, 2])),
          });
          assert.equal(r.isError, false, r.text);
          if (id === undefined) {
            id = sessionOf(r.text);
            await leaving(id, 2);
          }
        }
        const over = await call(cy.client, "scene_picture", {
          session: id!,
          name: "one-more",
          image: image(solid(1, 1, [9, 9, 9])),
        });
        assert.equal(over.isError, true);
        assert.match(
          over.text,
          new RegExp(
            `^error: ${limit} pictures were added from outside VizMode in the last hour, VizMode's limit, so this one was not taken\\. Try again in about a minute; pictures the story holds already show at once$`,
            "m",
          ),
        );
        // A fetch is refused too, never reached, and a picture held
        // already still shows.
        const fetched = await checked2(cy, id!, `${WEB}/after-limit.png`);
        assert.match(
          fetched,
          /pictures were added from outside VizMode in the last hour/,
        );
        assert.ok(!asked().includes(`${WEB}/after-limit.png`));
        const held = await call(cy.client, "scene_beat", {
          draft: true,
          session: id!,
          ...showing("p0"),
        });
        assert.equal(held.isError, false, held.text);
      } finally {
        await cy.client.close();
      }
    });

    void test("more than so many pictures by address in one call take none", async () => {
      const r = await call(ada.client, "scene_beat", {
        draft: true,
        ...showing(
          ...Array.from({ length: 17 }, (_, i) => `${WEB}/many-${i}.png`),
        ),
      });
      assert.equal(r.isError, true, r.text);
      assert.match(
        r.text,
        /this call gives 17 pictures by address to fetch or read, and one call takes at most 16, so none was taken/,
      );
      assert.ok(!asked().some((a) => a.includes("/many-")));
    });
  },
);
