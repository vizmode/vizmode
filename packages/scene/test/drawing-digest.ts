import { createHash } from "node:crypto";
import { settle } from "../src/geometry.ts";

/**
 * A drawing's digest, the same on every machine: its JSON with every
 * number settled to a millionth (geometry.ts), hashed. Every golden of
 * a drawing is made and checked through this.
 *
 * A millionth of a scene unit is a quarter of a thousandth of a pixel
 * at 4K, far finer than anything drawn, and hundreds of millions of
 * times the last-bit difference between V8's Math.sin on arm64 and on
 * x86-64 (#168, notebooks/ci.md). Unsettled, a drawing's JSON differs
 * between the two in about one drawing of sixteen.
 *
 * Keys in `leave` are left out of the digest wherever they appear: what
 * a drawing gained since its golden was made.
 */
export function drawingDigest(
  value: unknown,
  leave: ReadonlySet<string> = new Set(),
): string {
  const text = JSON.stringify(value, (key: string, v: unknown) =>
    leave.has(key) ? undefined : typeof v === "number" ? settle(v) : v,
  );
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}
