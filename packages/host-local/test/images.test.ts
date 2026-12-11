import assert from "node:assert/strict";
import { PassThrough } from "node:stream";
import { suite, test } from "node:test";
import { Resvg } from "@resvg/resvg-js";
import type { Host, ImageFetcher } from "@vizmode/core";
import { MAX_IMAGE_FETCHES, Session, storyBundle } from "@vizmode/core";
import { frameToSvg } from "@vizmode/scene";
import { loadShaper } from "../src/fonts.ts";
import { localHost } from "../src/host.ts";
import { WebImages, isPublicAddress, readBounded } from "../src/images.ts";
import { tempDir } from "./temp.ts";

const shaper = await loadShaper();
const root = await tempDir("vizmode-images-");
let counter = 0;

async function session(images?: ImageFetcher): Promise<Session> {
  const id = `i${++counter}`;
  const host: Host = {
    // In this process: these tests evaluate the scene themselves.
    ...localHost({ session: id, shaper, tts: null, root, inProcess: true }),
    ...(images === undefined ? {} : { images }),
  };
  return Session.open(id, host);
}

/** A real PNG, `w` by `h`, of one color, drawn by resvg. */
function picture(w: number, h: number, fill: string): Uint8Array {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="${fill}"/></svg>`;
  return new Uint8Array(new Resvg(svg).render().asPng());
}

const RED = picture(40, 20, "#ff0000");

function errorsOf(r: Awaited<ReturnType<Session["submit"]>>): string {
  assert.equal(r.ok, false, "expected the beat to be rejected");
  return r.ok ? "" : r.errors.join("\n");
}

/** A host as the hosted service has it: no files on the person's computer. */
function hostedLike(host: Host): Host {
  const { imageFiles: _, ...rest } = host;
  return rest;
}

const showing = (src: string, props: Record<string, unknown> = {}) => ({
  script: [
    { say: "A picture." },
    { add: { id: "pic", use: "Image", props: { src, height: 2, ...props } } },
  ],
});

void suite("picture addresses", () => {
  void test("only public addresses count as public", () => {
    for (const ip of [
      "93.184.216.34",
      "8.8.8.8",
      "2606:4700::6810:84e5",
      "::ffff:8.8.8.8",
    ]) {
      assert.equal(isPublicAddress(ip), true, ip);
    }
    for (const ip of [
      "127.0.0.1",
      "10.1.2.3",
      "172.20.0.1",
      "192.168.1.10",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "::ffff:7f00:1",
      "64:ff9b::a00:1",
      "not an address",
    ]) {
      assert.equal(isPublicAddress(ip), false, ip);
    }
  });

  void test("a body that drips slowly is cut off at the deadline, and one too large at its size", async () => {
    // A byte every 50 ms for ever: the socket is never silent long
    // enough for its own timeout.
    const drip = new PassThrough();
    const timer = setInterval(() => drip.write(Buffer.from([0])), 50);
    const t0 = Date.now();
    try {
      await assert.rejects(
        readBounded(drip, Date.now() + 400),
        /it took too long to arrive/,
      );
    } finally {
      clearInterval(timer);
    }
    assert.ok(Date.now() - t0 < 2000);
    const big = new PassThrough();
    const read = readBounded(big, Date.now() + 5000, 10);
    big.write(Buffer.alloc(11));
    await assert.rejects(read, /more than the 10 bytes/);
    const whole = new PassThrough();
    const ok = readBounded(whole, Date.now() + 5000, 10);
    whole.end(Buffer.from([1, 2, 3]));
    assert.deepEqual([...(await ok)], [1, 2, 3]);
  });

  void test("the fetcher refuses what it must not reach, before connecting", async () => {
    const web = new WebImages();
    const refused = async (url: string, message: RegExp) => {
      await assert.rejects(web.fetch(url), message);
    };
    await refused(
      "http://example.com/a.png",
      /only https addresses are fetched, not http/,
    );
    await refused(
      "https://127.0.0.1/a.png",
      /127\.0\.0\.1 is a private address/,
    );
    await refused("https://[::1]/a.png", /::1 is a private address/);
    await refused("https://169.254.169.254/latest", /is a private address/);
    // A name is checked where it resolves, in the connection's own lookup.
    await refused(
      "https://localhost/a.png",
      /localhost is a private address \(/,
    );
    await refused(
      "file:///etc/passwd",
      /only https addresses are fetched, not file/,
    );
  });
});

void suite("Image", () => {
  void test("shows a picture added from a file, and the scene names it", async () => {
    const s = await session();
    const added = await s.addImage("red", RED, "red.png");
    assert.equal(added.width, 40);
    assert.equal(added.height, 20);
    const r = await s.submit(showing("red"));
    assert.deepEqual(r.ok ? [] : r.errors, []);
    assert.deepEqual(s.record.beats[0]!.images, {
      red: { key: added.key, width: 40, height: 20 },
    });
    assert.match(await s.snapshot(), /pictures \(Image "src"\): red \(40×20\)/);
    const frame = s.evaluate(s.scene());
    const box = frame.nodes.get("pic")!.box;
    // Height 2 keeps its proportions: 4 wide.
    assert.ok(Math.abs(box.x1 - box.x0 - 4) < 1e-6);
    // Rasterized as the server draws it, 20 pixels to a unit: red where
    // the picture is, and not beside it.
    const img = new Resvg(
      frameToSvg(frame, { width: 320, images: await s.imageHrefs() }),
    ).render();
    const at = (x: number, y: number) => {
      const i =
        (Math.round((4.5 - y) * 20) * img.width + Math.round((x + 8) * 20)) * 4;
      return [...img.pixels.subarray(i, i + 3)];
    };
    const mid = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2] as const;
    assert.deepEqual(at(mid[0], mid[1]), [255, 0, 0]);
    assert.deepEqual(at(box.x1 - 0.2, box.y1 - 0.2), [255, 0, 0]);
    assert.notDeepEqual(at(box.x1 + 0.3, mid[1]), [255, 0, 0]);
  });

  void test("an unknown picture is an error that lists those the session holds", async () => {
    const s = await session();
    await s.addImage("red", RED, "red.png");
    assert.match(
      errorsOf(await s.submit(showing("rde"))),
      /node "pic": prop "src": there is no picture "rde" \(did you mean "red"\?\); the session holds "red"; give as "src" a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), by its file's absolute file:\/\/\/ address on this computer, as a data: URL if it is small, or by the name scene_picture or `vizmode image <file> --name <name>` stored it under/,
    );
  });

  void test("an error about a picture names the file command only where it works", async () => {
    const local = await session({
      fetch: () => Promise.reject(new Error("the server answered 404")),
    });
    const hosted = await Session.open(
      `hosted${++counter}`,
      hostedLike(local.host),
    );
    const gone = showing("https://example.com/gone.png");
    assert.match(
      errorsOf(await local.submit(gone)),
      /^the picture https:\/\/example\.com\/gone\.png could not be used: the server answered 404\. What works here: a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), by its file's absolute file:\/\/\/ address on this computer, as a data: URL if it is small, or by the name scene_picture or `vizmode image <file> --name <name>` stored it under$/m,
    );
    assert.match(
      errorsOf(await hosted.submit(gone)),
      /^the picture https:\/\/example\.com\/gone\.png could not be used: the server answered 404\. What works here: a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), as a data: URL if it is small, or by the name scene_picture stored it under$/m,
    );
    assert.match(
      errorsOf(await local.submit(showing("cat"))),
      /there is no picture "cat": the session holds none yet; give as "src" a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), by its file's absolute file:\/\/\/ address on this computer, as a data: URL if it is small, or by the name scene_picture or `vizmode image <file> --name <name>` stored it under$/m,
    );
    const unknown = errorsOf(await hosted.submit(showing("cat")));
    assert.match(
      unknown,
      /there is no picture "cat": the session holds none yet; give as "src" a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), as a data: URL if it is small, or by the name scene_picture stored it under$/m,
    );
    assert.doesNotMatch(unknown, /vizmode image|file:/);
  });

  void test("one call fetches at most a few pictures, and more fetch none", async () => {
    const asked: string[] = [];
    const s = await session({
      fetch: (url) => {
        asked.push(url);
        return Promise.resolve(RED);
      },
    });
    const many = Array.from(
      { length: MAX_IMAGE_FETCHES + 1 },
      (_, i) => `https://example.com/${i}.png`,
    );
    const beat = {
      script: [
        { say: "Pictures." },
        ...many.map((src, i) => ({
          add: { id: `p${i}`, use: "Image", props: { src, height: 1 } },
        })),
      ],
    };
    assert.match(
      errorsOf(await s.submit(beat)),
      new RegExp(
        `^this call gives ${MAX_IMAGE_FETCHES + 1} pictures by address to fetch or read, and one call takes at most ${MAX_IMAGE_FETCHES}, so none was taken: .*\\(https://example\\.com/${MAX_IMAGE_FETCHES}\\.png\\)$`,
      ),
    );
    assert.deepEqual(asked, []);
    assert.equal(s.record.beats.length, 0);
  });

  void test("a picture given by URL is fetched on each draft and submission, stored under a name, and the beat names it so", async () => {
    const asked: string[] = [];
    const s = await session({
      fetch: (url) => {
        asked.push(url);
        return Promise.resolve(RED);
      },
    });
    const url = "https://example.com/pictures/Red%20Dot.png?size=large";
    const stored = `the picture ${url} is stored as "red-dot", and the beat names it so`;
    const checked = await s.draft({ ...showing(url), draft: true });
    assert.ok(checked.ok, checked.ok ? "" : checked.errors.join("\n"));
    assert.deepEqual(checked.notes, [stored]);
    const r = await s.submit(showing(url));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.notes, [stored]);
    // Stored with the story under its name, from the address; the beat
    // gives the name, never the address.
    assert.deepEqual(Object.keys(s.record.images ?? {}), ["red-dot"]);
    const entry = s.record.images!["red-dot"]!;
    assert.equal(entry.from, url);
    assert.equal(entry.width, 40);
    assert.equal(
      (await s.host.store.getAsset(entry.key))?.bytes.length,
      RED.length,
    );
    assert.ok(!JSON.stringify(s.record.beats).includes("example.com"));
    assert.match(
      await s.snapshot(),
      /^pictures \(Image "src"\): red-dot \(40×20\)$/m,
    );
    // The same address again is fetched again, as every submission
    // resolves its sources; the same bytes keep their name.
    const again = await s.submit({
      script: [
        { say: "Again." },
        { set: "pic", props: { src: url, height: 3 } },
      ],
    });
    assert.ok(again.ok);
    assert.deepEqual(again.notes, [stored]);
    assert.deepEqual(asked, [url, url, url]);
    assert.deepEqual(Object.keys(s.record.images ?? {}), ["red-dot"]);
    // An exported page carries the picture's bytes.
    const bundle = await storyBundle(s);
    assert.deepEqual(Object.keys(bundle.images ?? {}), [entry.key]);
  });

  void test("a picture an older story holds under its URL is kept, and a new beat giving the URL is fetched and named, the same bytes taking one name", async () => {
    const asked: string[] = [];
    const s = await session({
      fetch: (url) => {
        asked.push(url);
        return Promise.resolve(RED);
      },
    });
    const url = "https://example.com/red.png";
    // As a story stored a fetched picture before: under its address.
    const legacy = await s.addImage(url, RED, url);
    const r = await s.submit(showing(url));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    assert.deepEqual(r.notes, [
      `the picture ${url} is stored as "red", and the beat names it so`,
    ]);
    assert.deepEqual(asked, [url]);
    // The old entry is kept as it was, beside the name for its bytes.
    assert.deepEqual(s.record.images?.[url], legacy);
    assert.equal(s.record.images?.["red"]?.key, legacy.key);
    assert.equal(s.record.images?.["red"]?.from, url);
    // The beat gives the name; its table of pictures still holds the old
    // entry, for the beats that show it by its address.
    assert.ok(
      !JSON.stringify(s.record.beats.map((b) => b.beat)).includes("example"),
    );
    // The readout names the picture once, by its name.
    assert.match(
      await s.snapshot(),
      /^pictures \(Image "src"\): red \(40×20\)$/m,
    );
    // And the next beat giving the address is that name again.
    const again = await s.submit({
      script: [{ say: "Again." }, { set: "pic", props: { src: url } }],
    });
    assert.ok(again.ok);
    assert.deepEqual(asked, [url, url]);
    assert.deepEqual(Object.keys(s.record.images ?? {}).sort(), [url, "red"]);
  });

  void test("a picture changed at its URL is a new picture, and the beats before keep theirs", async () => {
    let bytes = RED;
    const s = await session({ fetch: () => Promise.resolve(bytes) });
    const url = "https://example.com/dot.png";
    const r = await s.submit(showing(url));
    assert.ok(r.ok, r.ok ? "" : r.errors.join("\n"));
    const red = s.record.images!["dot"]!;
    bytes = picture(30, 30, "#0000ff");
    const again = await s.submit({
      script: [{ say: "Changed." }, { set: "pic", props: { src: url } }],
    });
    assert.ok(again.ok, again.ok ? "" : again.errors.join("\n"));
    assert.deepEqual(again.notes, [
      `the picture ${url} is stored as "dot-2", and the beat names it so`,
    ]);
    assert.deepEqual(s.record.images!["dot"], red);
    assert.equal(s.record.images!["dot-2"]!.width, 30);
    assert.equal(s.record.images!["dot-2"]!.from, url);
    const shows = (i: number) => JSON.stringify(s.record.beats[i]!.beat);
    assert.match(shows(0), /"src":"dot"/);
    assert.match(shows(1), /"src":"dot-2"/);
  });

  void test("a picture an older story holds under its URL stands in only when the URL no longer answers", async () => {
    let answers = true;
    const asked: string[] = [];
    const s = await session({
      fetch: (url) => {
        asked.push(url);
        return answers
          ? Promise.resolve(picture(10, 10, "#00ff00"))
          : Promise.reject(new Error(`${url}: the server answered 404`));
      },
    });
    const url = "https://example.com/old.png";
    const legacy = await s.addImage(url, RED, url);
    // Answering, the address's bytes now are what the beat shows.
    const fresh = await s.draft({ ...showing(url), draft: true });
    assert.ok(fresh.ok, fresh.ok ? "" : fresh.errors.join("\n"));
    assert.match(
      await s.snapshot(),
      /^pictures \(Image "src"\): old \(10×10\)$/m,
    );
    // Gone, the bytes the story holds under the address stand in.
    answers = false;
    const gone = await s.submit(showing(url));
    assert.ok(gone.ok, gone.ok ? "" : gone.errors.join("\n"));
    const name = JSON.stringify(s.record.beats.at(-1)!.beat).match(
      /"src":"([^"]+)"/,
    )![1]!;
    assert.equal(s.record.images![name]!.key, legacy.key);
    assert.deepEqual(asked, [url, url]);
    // A story that never held it has nothing to stand in.
    const bare = await session({
      fetch: (u) => Promise.reject(new Error(`${u}: the server answered 404`)),
    });
    assert.match(
      errorsOf(await bare.submit(showing(url))),
      /could not be used: the server answered 404/,
    );
  });

  void test("a URL that fails, or is no picture, rejects the beat in words for Claude", async () => {
    const failing = await session({
      fetch: () => Promise.reject(new Error("the server answered 404")),
    });
    assert.match(
      errorsOf(await failing.submit(showing("https://example.com/gone.png"))),
      /the picture https:\/\/example\.com\/gone\.png could not be used: the server answered 404/,
    );
    const page = await session({
      fetch: () =>
        Promise.resolve(new TextEncoder().encode("<!doctype html><p>hi")),
    });
    assert.match(
      errorsOf(await page.submit(showing("https://example.com/page"))),
      /could not be used: it is a web page, not a picture/,
    );
    const none = await session();
    const host: Host = { ...none.host };
    delete (host as { images?: ImageFetcher }).images;
    const bare = await Session.open(`bare${++counter}`, host);
    assert.match(
      errorsOf(await bare.submit(showing("https://example.com/red.png"))),
      /cannot be fetched here: this server fetches nothing from the web, so send the picture as data instead/,
    );
  });

  void test("a file that is not a picture is refused by name", async () => {
    const s = await session();
    await assert.rejects(
      s.addImage("notes", new TextEncoder().encode("plain words"), "notes.txt"),
      /notes\.txt: it is not a PNG, JPEG, GIF or WebP/,
    );
    await assert.rejects(
      s.addImage("two words", RED, "red.png"),
      /cannot name a picture/,
    );
  });
});
