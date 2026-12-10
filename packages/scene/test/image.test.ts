import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { testShaper } from "./fixtures.ts";
import type { ImageTable } from "../src/component.ts";
import { evaluateScene } from "../src/evaluate.ts";
import { formatIssue, markBox } from "../src/mark.ts";
import type { Frame } from "../src/mark.ts";
import type { Scene, SceneNode } from "../src/scene.ts";
import { STANDARD_COMPONENTS } from "../src/std.ts";
import { frameToSvg } from "../src/svg.ts";

const shaper = await testShaper();

const IMAGES: ImageTable = {
  dog: { key: "image-abc.jpg", width: 1200, height: 800 },
};

function run(props: Record<string, unknown>, images = IMAGES): Frame {
  const node: SceneNode = { id: "pic", use: "Image", props };
  const s: Scene = { name: "test", nodes: [node], params: {}, camera: {} };
  return evaluateScene(s, STANDARD_COMPONENTS, shaper, { images });
}

function pixels(f: Frame) {
  return f.marks.find((m) => m.image !== undefined)!;
}

void suite("Image", () => {
  void test("keeps the picture's proportions from either size", () => {
    const tall = markBox(pixels(run({ src: "dog", height: 2 })));
    assert.ok(Math.abs(tall.x1 - tall.x0 - 3) < 1e-9);
    const wide = markBox(pixels(run({ src: "dog", width: 6 })));
    assert.ok(Math.abs(wide.y1 - wide.y0 - 4) < 1e-9);
    // Unsized, it stands 3 high.
    const plain = run({ src: "dog" }).nodes.get("pic")!.box;
    assert.ok(Math.abs(plain.y1 - plain.y0 - 3) < 1e-9);
  });

  void test("given both sizes, it is cropped to fill them", () => {
    const f = run({ src: "dog", width: 2, height: 2 });
    const { clip, ...m } = pixels(f);
    // The picture covers the square at its own proportions, clipped to it.
    assert.ok(clip !== undefined);
    const drawn = markBox(m);
    assert.ok(Math.abs(drawn.x1 - drawn.x0 - 3) < 1e-9);
    assert.deepEqual(f.nodes.get("pic")!.box, { x0: -1, y0: -1, x1: 1, y1: 1 });
  });

  void test("keeps its true colors, and its caption sits under it", () => {
    const f = run({ src: "dog", height: 2, caption: "Rex, at two" });
    assert.equal(pixels(f).trueColor, true);
    const caption = f.marks.filter((m) => m.key.includes("/caption/"));
    assert.ok(caption.length > 0);
    assert.ok(caption.every((m) => markBox(m).y1 < -1));
  });

  void test("a picture the session lacks is an error naming those it holds", () => {
    assert.match(
      run({ src: "cat" }).issues.map(formatIssue).join("\n"),
      /node "pic": prop "src": there is no picture "cat"; the session holds "dog"; give as "src" a PNG, JPEG, GIF or WebP by its https address \(one that opens without signing in\), as a data: URL if it is small, or by the name scene_picture stored it under$/m,
    );
    assert.match(
      run({ src: "cat" }, {}).issues.map(formatIssue).join("\n"),
      /there is no picture "cat": the session holds none yet/,
    );
  });

  void test("is written as an image where its picture is to hand, else as a gray frame", () => {
    const f = run({ src: "dog", height: 2, radius: 0.2 });
    const href = "data:image/jpeg;base64,AAAA";
    const svg = frameToSvg(f, {
      width: 160,
      images: (k) => (k === "image-abc.jpg" ? href : undefined),
    });
    // The clip goes on a group around it, in screen space like the clip.
    assert.match(
      svg,
      /<g clip-path="url\(#clip0\)"><image href="data:image\/jpeg;base64,AAAA" x="0" y="0" width="1" height="1" preserveAspectRatio="none" transform="matrix\(/,
    );
    const bare = frameToSvg(f, { width: 160 });
    assert.ok(!bare.includes("<image"));
    assert.match(
      bare,
      /<path clip-path="url\(#clip0\)" d="[^"]+" fill="#2e2e2e"/,
    );
  });
});
