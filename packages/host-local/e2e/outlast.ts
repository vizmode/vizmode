/**
 * Turns that outlast the test playing them. A test that does something
 * while a turn plays, and then says it still does, must not depend on
 * how fast the machine works through the steps between: a line a
 * sentence long was over before a slow runner had looked
 * (notebooks/ci.md, 2026-12-17). So the turn is longer than the test may
 * run, and the test that needs its end goes there itself
 * (`playOnFromNear`, or a key on the scrubber).
 */

import type { Frame } from "playwright-core";

/**
 * How long a test may run at all, in seconds: `--test-timeout` in the
 * workspace's `pnpm e2e` and in `.github/workflows/e2e.yml`.
 */
const TEST_SECONDS = 300;

/**
 * `step`, a line and whatever it cites, said over and over until the
 * turn outlasts any test: many lines, not one long one, so each caption
 * is as it would be. `pace` is the voice's, in characters a second. What
 * the test looks at is added after the first of them, as a step starts
 * with the line before it.
 */
export function outlasting<T extends { readonly say: string }>(
  step: T,
  pace: number,
): T[] {
  const times = Math.ceil((TEST_SECONDS * pace) / step.say.length);
  return Array.from({ length: times }, () => step);
}

/** How long before the end `playOnFromNear` goes, in seconds. */
const NEAR = 3;

/**
 * Takes a story playing in `view` to just before `end`, in seconds into
 * it, by the scrubber, as a person does: it plays on from there and
 * reaches the end by itself, if it was playing. Shift keeps the press
 * from snapping to the turn boundary beside it.
 */
export async function playOnFromNear(view: Frame, end: number): Promise<void> {
  const bar = view.locator(".scrubber");
  const total = await lengthOf(view);
  const box = await bar.boundingBox();
  if (box === null) {
    throw new Error("the view shows no scrubber");
  }
  await bar.click({
    modifiers: ["Shift"],
    position: { x: (box.width * (end - NEAR)) / total, y: box.height / 2 },
  });
}

/**
 * Where an `outlasting` turn, the story's last, ends, in seconds into
 * it, once the view shows it. The server hears that a turn plays before
 * the view has drawn its scrubber again, which until then shows the
 * story without it, or none.
 */
export async function endOfOutlasting(view: Frame): Promise<number> {
  await view.waitForFunction(
    (least) =>
      Number(
        document
          .querySelector(".scrubber [role=slider]")
          ?.getAttribute("aria-valuemax"),
      ) > least,
    // Far longer than any other turn, and short of this one whatever its
    // voice makes of the pace.
    TEST_SECONDS / 2,
  );
  return lengthOf(view);
}

/** How long the story a view shows is, in seconds. */
function lengthOf(view: Frame): Promise<number> {
  return view.evaluate(() =>
    Number(
      document
        .querySelector(".scrubber [role=slider]")
        ?.getAttribute("aria-valuemax"),
    ),
  );
}
