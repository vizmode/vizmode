import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { path } from "../src/draw.ts";
import { makerOf } from "../src/element.ts";
import { apply, placeMatrix } from "../src/geometry.ts";
import type { Vec } from "../src/geometry.ts";
import type { Carry } from "../src/kept-shapes.ts";
import { carried, carry, restyled } from "../src/kept-shapes.ts";
import * as P from "../src/path.ts";

const close = (a: Vec, b: Vec) =>
  assert.ok(
    Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9,
    `${JSON.stringify(a)} against ${JSON.stringify(b)}`,
  );

void suite("kept shapes", () => {
  void test("a carry turns, sizes and moves points, and an element placed by it lands where they do", () => {
    // A quarter turn about [1, 0], doubled, landing it at [0, 1].
    const c: Carry = { pivot: [1, 0], to: [0, 1], rotate: 90, scale: 2 };
    close(carried(c, [1, 0]), [0, 1]);
    close(carried(c, [2, 0]), [0, 3]);
    for (const at of [undefined, [0.5, -0.25] as Vec]) {
      const e = path(
        P.polyline(
          [
            [1, 0],
            [2, 0],
          ],
          false,
        ),
        {
          key: "bone",
          ...(at === undefined ? {} : { at }),
        },
      );
      const moved = carry(e, c);
      const m = placeMatrix(moved.at, moved.pivot, moved.rotate, moved.scale);
      const off = at ?? [0, 0];
      close(apply(m, 1, 0), carried(c, [1 + off[0], off[1]]));
      close(apply(m, 2, 0), carried(c, [2 + off[0], off[1]]));
      assert.equal(moved.d, e.d, "the outline is held, not copied");
    }
  });

  void test("a still carry leaves the element itself, and a turned one is refused", () => {
    const e = path(
      P.polyline(
        [
          [0, 0],
          [1, 0],
        ],
        false,
      ),
      { key: "a" },
    );
    assert.equal(
      carry(e, { pivot: [0.5, 0], to: [0.5, 0], rotate: 0, scale: 1 }),
      e,
    );
    const turned = path(
      P.polyline(
        [
          [0, 0],
          [1, 0],
        ],
        false,
      ),
      { key: "b", rotate: 30 },
    );
    assert.throws(() =>
      carry(turned, { pivot: [0, 0], to: [0, 1], rotate: 0, scale: 1 }),
    );
  });

  void test("a restyled copy keeps what made it and the outline it holds", () => {
    const e = path(
      P.polyline(
        [
          [0, 0],
          [1, 0],
        ],
        false,
      ),
      { key: "a", fill: "#000000" },
    );
    const r = restyled(e, { fill: "#ffffff" });
    assert.notEqual(r, e);
    assert.equal(r.d, e.d);
    assert.equal(r.fill, "#ffffff");
    assert.equal(makerOf(r), makerOf(e) ?? "path");
  });
});
