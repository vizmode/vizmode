/**
 * The changelog as a reader scrolls and pages it, in one browser at
 * one width: whatever the entries are, each day's date and its dot on
 * the line are pinned together while its changes scroll by and pushed
 * out together by the next day's; the pages run newest to oldest
 * under a pager, and the last ends at the start of the project.
 */

import assert from "node:assert/strict";
import type { Browser, Page } from "playwright-core";

/** A box's top and bottom in the window, to the pixel. */
interface Span {
  readonly top: number;
  readonly bottom: number;
}

/** Scrolls the window to `y` and waits for the frame that shows it. */
async function scrollTo(page: Page, y: number): Promise<void> {
  await page.evaluate(
    (to) =>
      new Promise<void>((done) => {
        window.scrollTo(0, to);
        requestAnimationFrame(() => requestAnimationFrame(() => done()));
      }),
    y,
  );
}

/**
 * A day's dot on the line, where the layout has one: its top and
 * bottom in the window, its center across, and the line's center
 * across, unrounded.
 */
interface Dot extends Span {
  readonly x: number;
  readonly line: number;
}

/**
 * Row `i` of the timeline (a day, or the start of the project that
 * ends the last page), and a day's head and dot, as the window shows
 * them now.
 */
async function dayAt(
  page: Page,
  i: number,
): Promise<{
  day: boolean;
  section: Span;
  head: Span;
  dot: Dot | null;
  y: number;
}> {
  return page.evaluate((n) => {
    const section = document.querySelectorAll(".timeline > *")[n]!;
    const head = section.querySelector(".day-head");
    const span = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
    };
    const dot = section.querySelector(".day-head .dot");
    const line = getComputedStyle(section, "::before");
    const r = dot?.getBoundingClientRect();
    return {
      day: section.classList.contains("day"),
      section: span(section),
      head: head === null ? span(section) : span(head),
      dot:
        r === undefined || r.width === 0
          ? null
          : {
              top: r.top,
              bottom: r.bottom,
              x: r.left + r.width / 2,
              line:
                section.getBoundingClientRect().left +
                Number.parseFloat(line.left) +
                Number.parseFloat(line.width) / 2,
            },
      y: scrollY,
    };
  }, i);
}

/**
 * A day's dot, where it has one: on the line, centered across it, and
 * as far below the date's head's top as ever, so it pins and is
 * carried off with the date.
 */
function onLine(
  at: { head: Span; dot: Dot | null },
  offset: number | null,
  name: string,
): void {
  if (at.dot === null || offset === null) {
    return;
  }
  assert.ok(
    Math.abs(at.dot.x - at.dot.line) < 0.01,
    `${name}: the dot centered on the line (${at.dot.x} against ${at.dot.line})`,
  );
  assert.ok(
    Math.abs(at.dot.top - at.head.top - offset) <= 1,
    `${name}: the dot moves with its date`,
  );
}

/** Where a day's head is pinned: under the window's top, or at it. */
async function pinnedTop(page: Page): Promise<number> {
  return page.evaluate(() =>
    Number.parseFloat(
      getComputedStyle(document.querySelector(".day-head")!).top,
    ),
  );
}

/**
 * Each day on the page with a day after it, or the start of the
 * project: its date and its dot pinned together while its changes
 * scroll by, pushed up together by the next row, and gone once the
 * next day's are pinned in their place.
 */
async function handsOver(page: Page, where: string): Promise<void> {
  const rows = await page.locator(".timeline > *").count();
  const pin = await pinnedTop(page);
  // Room under the last day, so the window can scroll as far as any
  // hand-over needs; what the heads do doesn't depend on it.
  await page.evaluate(() => {
    document.body.style.paddingBottom = "100vh";
  });
  for (let i = 0; i + 1 < rows; i++) {
    const at = await dayAt(page, i);
    const top = at.y + at.section.top;
    const height = at.section.bottom - at.section.top;
    const head = at.head.bottom - at.head.top;
    const offset = at.dot === null ? null : at.dot.top - at.head.top;
    const name = `${where}, day ${i + 1}`;
    onLine(at, offset, `${name}, at rest`);
    if (height > head + 200) {
      // Midway through the day: its date and dot are pinned.
      await scrollTo(page, top + 100);
      const mid = await dayAt(page, i);
      assert.equal(mid.head.top, pin, `${name}: pinned while it scrolls`);
      onLine(mid, offset, `${name}, pinned`);
    }
    // The next row reaches the head: it pushes the date and dot up.
    const next = top + height;
    await scrollTo(page, next - pin - Math.round(head / 2));
    const pushed = await dayAt(page, i);
    const after = await dayAt(page, i + 1);
    assert.ok(pushed.head.top < pin, `${name}: pushed up by the next row`);
    assert.ok(
      pushed.head.bottom <= after.section.top + 1,
      `${name}: never over the next row`,
    );
    onLine(pushed, offset, `${name}, pushed`);
    if (pushed.dot !== null) {
      assert.ok(
        pushed.dot.bottom <= after.section.top,
        `${name}: its dot never over the next row`,
      );
    }
    // The next day's date and dot are pinned in their place, and this
    // day's are gone.
    await scrollTo(page, next - pin + 40);
    const gone = await dayAt(page, i);
    const pinned = await dayAt(page, i + 1);
    if (pinned.day) {
      assert.equal(pinned.head.top, pin, `${name}: the next day pinned`);
      onLine(pinned, offset, `${name}, the next day`);
    }
    assert.ok(gone.head.bottom <= pin + 1, `${name}: carried off`);
    if (gone.dot !== null) {
      assert.ok(gone.dot.bottom <= pin, `${name}: its dot carried off`);
    }
  }
  await page.evaluate(() => {
    document.body.style.paddingBottom = "";
  });
}

/**
 * Pages the changelog from /changelog to its last page at `width`:
 * every day hands over as it scrolls, each day's head says its day and
 * nothing more, the lede's total is every change on every page, and
 * the last page ends at the start.
 */
export async function readChangelog(
  browser: Browser,
  site: string,
  width: number,
): Promise<void> {
  const context = await browser.newContext({
    viewport: { width, height: width < 600 ? 844 : 900 },
  });
  try {
    const page = await context.newPage();
    await page.goto(`${site}/changelog`);
    const lede = (await page.locator(".intro .lede").textContent()) ?? "";
    const total = Number(/(\d+) changes? in the/.exec(lede)?.[1]);
    let changes = 0;
    const where = (await page.locator(".pager .where").textContent()) ?? "";
    const pages = Number(/of (\d+)/.exec(where)?.[1]);
    assert.ok(pages >= 1, where);
    for (let n = 1; ; n++) {
      const path = n === 1 ? "/changelog" : `/changelog/${n}`;
      assert.equal(new URL(page.url()).pathname, path);
      assert.equal(
        await page.locator(".pager .where").textContent(),
        `Page ${n} of ${pages}`,
      );
      const entries = await page.locator(".entry").count();
      assert.ok(entries >= 1 && entries <= 10, path);
      changes += entries;
      assert.equal(
        await page.locator('.pager a[rel="prev"]').count(),
        n === 1 ? 0 : 1,
        `${path}: Newer`,
      );
      // A day's head is its weekday, its date and its number: no count,
      // and no link to another page, which the pager is for.
      for (const head of await page.locator(".day-head").evaluateAll((hs) =>
        hs.map((h) =>
          [...h.children]
            .map((c) => c.textContent.replace(/\s+/g, " ").trim())
            .filter((t) => t !== "")
            .join(" "),
        ),
      )) {
        assert.match(head, /^\w+ \w+ \d+ Day \d+$/, `${path}: ${head}`);
      }
      assert.equal(await page.locator(".day-head a").count(), 0, path);
      await handsOver(page, `${path} at ${width}`);
      const older = page.locator('.pager a[rel="next"]');
      if ((await older.count()) === 0) {
        assert.equal(n, pages, "the last page has no Older");
        // The start of the project closes the last page, and no other.
        const last = page.locator(".timeline > *").last();
        assert.equal(await last.getAttribute("class"), "start");
        assert.equal(await page.locator(".timeline .origin").count(), 1);
        break;
      }
      // By key: WebKit's clicks land in the wrong place while this
      // Mac's display sleeps (STATUS.md).
      await older.press("Enter");
      await page.waitForURL(`**/changelog/${n + 1}`);
    }
    assert.equal(changes, total, "the lede's total");
  } finally {
    await context.close();
  }
}
