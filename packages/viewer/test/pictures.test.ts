import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { ContentSource } from "../src/content-source.ts";
import { PictureUrls, pictureDataUrl, pictureType } from "../src/pictures.ts";
import { assetKey } from "../src/relay.ts";

/** A 1 by 1 PNG's bytes. */
const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC",
  ),
  (c) => c.charCodeAt(0),
);

const bytes = () => PNG.slice().buffer;

void suite("an asset's key, as the page takes it from the frame", () => {
  void test("narration's and pictures' keys are taken", () => {
    for (const key of [
      "audio/959f9c07580495f43386570f87476bbc",
      "image-86fd0aee98e515f585e7.png",
      "image-a32ee87136ecdb8a63ba.webp",
    ]) {
      assert.equal(assetKey(key), key);
    }
  });

  void test("anything that could climb out, or is no key, is refused", () => {
    for (const key of [
      "..",
      "../story.json",
      "audio/../../x",
      ".",
      "audio/./x",
      "/audio/x",
      "audio/",
      "https://images.example.com/dot.png",
      "a b.png",
      "",
      "x".repeat(301),
      42,
      null,
    ]) {
      assert.throws(() => assetKey(key), /not an asset key/, String(key));
    }
  });
});

void suite("pictures from their bytes", () => {
  void test("a picture's type is the one given, or its signature's", () => {
    assert.equal(
      pictureType({ bytes: bytes(), type: "image/png" }),
      "image/png",
    );
    assert.equal(
      pictureType({ bytes: bytes(), type: "IMAGE/PNG; charset=binary" }),
      "image/png",
    );
    assert.equal(pictureType({ bytes: bytes(), type: "" }), "image/png");
    assert.equal(
      pictureType({ bytes: bytes(), type: "application/octet-stream" }),
      "image/png",
    );
    const jpeg = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]).buffer;
    assert.equal(pictureType({ bytes: jpeg, type: "" }), "image/jpeg");
    const gif = new TextEncoder().encode("GIF89a").buffer;
    assert.equal(pictureType({ bytes: gif, type: "" }), "image/gif");
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ").buffer;
    assert.equal(pictureType({ bytes: webp, type: "" }), "image/webp");
    const svg = new TextEncoder().encode("<svg>").buffer;
    assert.equal(
      pictureType({ bytes: svg, type: "image/svg+xml" }),
      "application/octet-stream",
    );
  });

  void test("a data: URL carries the picture's own bytes", () => {
    const url = pictureDataUrl({ bytes: bytes(), type: "" });
    assert.ok(url.startsWith("data:image/png;base64,"));
    assert.deepEqual(
      Uint8Array.from(atob(url.split(",")[1]!), (c) => c.charCodeAt(0)),
      PNG,
    );
  });

  void test("one blob: URL is made for each picture, from its bytes, and let go at the end", async () => {
    const urls = new PictureUrls();
    let loads = 0;
    const load = () => {
      loads++;
      return Promise.resolve({ bytes: bytes(), type: "image/png" });
    };
    const a = await urls.url("image-a.png", load);
    assert.match(a, /^blob:/);
    assert.equal(await urls.url("image-a.png", load), a);
    assert.equal(loads, 1);
    const blob = await (await fetch(a)).blob();
    assert.equal(blob.type, "image/png");
    assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), PNG);

    // A load that fails is tried again.
    await assert.rejects(
      urls.url("image-b.png", () => Promise.reject(new Error("gone"))),
      /gone/,
    );
    assert.match(await urls.url("image-b.png", load), /^blob:/);

    urls.revoke();
    await assert.rejects(fetch(a));
  });
});

void suite("a finished story's pictures, on the site's page", () => {
  void test("are fetched by the page as bytes, each made a blob: URL once, and never given as their address", async () => {
    const asked: string[] = [];
    const real = globalThis.fetch;
    globalThis.fetch = (input: RequestInfo | URL) => {
      const url = input instanceof Request ? input.url : input.toString();
      if (url.startsWith("blob:")) {
        return real(input);
      }
      asked.push(url);
      return Promise.resolve(
        new Response(PNG.slice(), {
          headers: { "content-type": "image/png" },
        }),
      );
    };
    try {
      const source = new ContentSource("/story/abc/");
      const picture = await source.picture("image-86fd0aee98e515f585e7.png");
      assert.equal(picture.type, "image/png");
      assert.deepEqual(new Uint8Array(picture.bytes), PNG);
      const url = await source.image("image-86fd0aee98e515f585e7.png");
      assert.match(url, /^blob:/);
      assert.equal(await source.image("image-86fd0aee98e515f585e7.png"), url);
      assert.deepEqual(asked, [
        "/story/abc/assets/image-86fd0aee98e515f585e7.png",
        "/story/abc/assets/image-86fd0aee98e515f585e7.png",
      ]);
    } finally {
      globalThis.fetch = real;
    }
  });
});
