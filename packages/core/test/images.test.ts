import assert from "node:assert/strict";
import { suite, test } from "node:test";
import {
  MAX_IMAGE_BYTES,
  acceptImage,
  dataUrlBytes,
  fileAddressProblem,
  fileImageName,
  imageContentBytes,
  imageName,
  imageNameProblem,
  imageSignature,
  imageUrls,
  renameSrcs,
  sniffImage,
} from "../src/images.ts";

/** The first bytes of a picture of each kind, as large as it says. */
function png(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
  b.set([0x49, 0x48, 0x44, 0x52], 12);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

function jpeg(w: number, h: number): Uint8Array {
  // SOI, an APP0 of 16 bytes, then SOF0 with its height and width.
  const app0 = [0xff, 0xe0, 0x00, 0x10, ...new Array<number>(14).fill(0)];
  const sof = [
    0xff,
    0xc0,
    0x00,
    0x11,
    0x08,
    h >> 8,
    h & 0xff,
    w >> 8,
    w & 0xff,
    3,
  ];
  return Uint8Array.from([
    0xff,
    0xd8,
    ...app0,
    ...sof,
    ...new Array<number>(12).fill(0),
  ]);
}

function gif(w: number, h: number): Uint8Array {
  return Uint8Array.from([
    ...Buffer.from("GIF89a"),
    w & 0xff,
    w >> 8,
    h & 0xff,
    h >> 8,
    0,
    0,
    0,
  ]);
}

function webpX(w: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  b.set(Buffer.from("RIFF"), 0);
  b.set(Buffer.from("WEBPVP8X"), 8);
  const put24 = (at: number, v: number) =>
    b.set([v & 0xff, (v >> 8) & 0xff, (v >> 16) & 0xff], at);
  put24(24, w - 1);
  put24(27, h - 1);
  return b;
}

void suite("pictures", () => {
  void test("are recognized by their own bytes, with their size", () => {
    assert.deepEqual(sniffImage(png(640, 480)), {
      type: "image/png",
      width: 640,
      height: 480,
    });
    assert.deepEqual(sniffImage(jpeg(1200, 800)), {
      type: "image/jpeg",
      width: 1200,
      height: 800,
    });
    assert.deepEqual(sniffImage(gif(120, 90)), {
      type: "image/gif",
      width: 120,
      height: 90,
    });
    assert.deepEqual(sniffImage(webpX(3000, 2000)), {
      type: "image/webp",
      width: 3000,
      height: 2000,
    });
  });

  void test("refuse what is not a raster picture, saying what it is", () => {
    const say = (s: string) => {
      const r = sniffImage(new TextEncoder().encode(s));
      return "error" in r ? r.error : "";
    };
    assert.match(
      say('<svg xmlns="http://www.w3.org/2000/svg"/>'),
      /it is an SVG, which is not taken: it can carry scripts/,
    );
    assert.match(
      say("<!DOCTYPE html><html></html>"),
      /it is a web page, not a picture; give the address of the image itself/,
    );
    assert.match(say("hello"), /it is not a PNG, JPEG, GIF or WebP/);
    assert.match(
      "error" in sniffImage(png(1, 1).slice(0, 12))
        ? (sniffImage(png(1, 1).slice(0, 12)) as { error: string }).error
        : "",
      /its PNG header is cut short/,
    );
  });

  void test("are capped in bytes and in pixels", () => {
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(png(10, 10));
    assert.match(
      (acceptImage(big) as { error: string }).error,
      /more than the 8\.0 MB a picture may be/,
    );
    assert.match(
      (acceptImage(png(9000, 100)) as { error: string }).error,
      /it is 9000 by 100 pixels, more than a picture may be \(8192 a side, 40 million in all\)/,
    );
    assert.match(
      (acceptImage(png(0, 10)) as { error: string }).error,
      /no size/,
    );
    assert.deepEqual(acceptImage(png(4032, 3024)), {
      type: "image/png",
      width: 4032,
      height: 3024,
    });
  });

  void test("a beat's picture addresses are found wherever it gives them", () => {
    const beat = {
      script: [
        {
          add: {
            id: "a",
            use: "Image",
            props: { src: "https://example.com/a.jpg" },
          },
        },
        {
          add: [
            { id: "b", use: "Image", props: { src: "dog" } },
            { id: "c", use: "Image", props: { src: "http://x.org/c.png" } },
          ],
        },
        { set: "a", props: { src: "https://example.com/a.jpg" } },
        { set: "b", props: { src: "https://example.com/b.webp" } },
      ],
      library: { Odd: "props: { src: 'https://not.a/picture' }" },
    };
    assert.deepEqual(imageUrls(beat), [
      "https://example.com/a.jpg",
      "http://x.org/c.png",
      "https://example.com/b.webp",
    ]);
  });

  void test("are named from their files", () => {
    assert.equal(imageName("/photos/My Dog.JPG"), "my-dog");
    assert.equal(imageName("rex_2024-05.png"), "rex-2024-05");
    assert.equal(imageName("....png"), "image");
  });

  void test("given by file or data are told from names, and renamed in the beat alone", () => {
    const beat = {
      script: [
        {
          add: {
            id: "a",
            use: "Image",
            props: { src: "file:///p/Rex%20Photo.png" },
          },
        },
        {
          add: {
            id: "b",
            use: "Image",
            props: { src: "data:image/png;base64,AA==" },
          },
        },
        { set: "a", props: { src: "dog", height: 2 } },
      ],
      library: { Odd: "props: { src: 'file:///p/Rex%20Photo.png' }" },
    };
    assert.deepEqual(imageUrls(beat), [
      "file:///p/Rex%20Photo.png",
      "data:image/png;base64,AA==",
    ]);
    const renamed = renameSrcs(
      beat,
      new Map([
        ["file:///p/Rex%20Photo.png", "rex-photo"],
        ["data:image/png;base64,AA==", "picture-0123456789"],
      ]),
    );
    assert.deepEqual(renamed, {
      script: [
        { add: { id: "a", use: "Image", props: { src: "rex-photo" } } },
        {
          add: { id: "b", use: "Image", props: { src: "picture-0123456789" } },
        },
        { set: "a", props: { src: "dog", height: 2 } },
      ],
      library: beat.library,
    });
    assert.equal(fileImageName("file:///p/Rex%20Photo.png"), "rex-photo");
    assert.equal(fileAddressProblem("file:///p/rex.png"), null);
    assert.equal(fileAddressProblem("file://localhost/p/rex.png"), null);
    assert.match(
      fileAddressProblem("file:rex.png") ?? "",
      /not a whole file address/,
    );
    assert.match(
      fileAddressProblem("file://host/rex.png") ?? "",
      /not a whole file address/,
    );
  });

  void test("given as data are decoded by their type, and never said back", () => {
    const head = png(5, 4);
    const url = `data:image/png;base64,${Buffer.from(head).toString("base64")}`;
    assert.deepEqual(dataUrlBytes(url), head);
    assert.deepEqual(
      imageContentBytes({
        type: "image",
        data: Buffer.from(head).toString("base64"),
        mimeType: "image/png",
      }),
      head,
    );
    for (const [given, why] of [
      ["data:text/plain;base64,U0VDUkVU", /its type is "text\/plain"/],
      ["data:image/png,SECRET", /data:image\/png;base64, then its bytes/],
      ["data:image/png;base64,SEC*RET", /not base64/],
    ] as const) {
      const r = dataUrlBytes(given);
      assert.ok("error" in r);
      assert.match(r.error, why);
      assert.doesNotMatch(r.error, /SECRET|U0VDUkVU/);
    }
    const huge = dataUrlBytes(
      `data:image/png;base64,${"A".repeat(Math.ceil(MAX_IMAGE_BYTES / 3) * 4 + 4)}`,
    );
    assert.ok("error" in huge);
    assert.match(huge.error, /more than the 8\.0 MB a picture may be/);
    assert.ok(imageSignature(head));
    assert.ok(!imageSignature(new TextEncoder().encode("<svg xmlns=")));
  });

  void test("are named by a word or a few, never an address", () => {
    for (const name of ["rex", "rex-2", "My_Dog.v2"]) {
      assert.equal(imageNameProblem(name), null, name);
    }
    for (const name of [
      "",
      "two words",
      "https://x.org/a.png",
      "data:image/png",
      "-x",
      "a".repeat(65),
    ]) {
      assert.match(imageNameProblem(name) ?? "", /cannot name a picture/, name);
    }
    assert.equal(imageName(`${"a".repeat(70)}.png`).length, 64);
  });
});
