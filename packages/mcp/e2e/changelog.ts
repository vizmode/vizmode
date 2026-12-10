/**
 * The changelog as a reader scrolls and pages it, in one browser at
 * one width: whatever the entries are, each day's head is pinned while
 * its changes scroll by and is pushed out by the next day's; each
 * day's count is the whole day's, across the pages a split day runs
 * over, and each part links to the other; the pages run newest to
 * oldest under a pager, and the last ends at the start of the project.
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

/** Day `i`'s section and head, as the window shows them now. */
async function dayAt(
  page: Page,
  i: number,
): Promise<{ section: Span; head: Span; y: number }> {
  return page.evaluate((n) => {
    const section = document.querySelectorAll(".day")[n]!;
    const head = section.querySelector(".day-head")!;
    const span = (e: Element) => {
      const r = e.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
    };
    return { section: span(section), head: span(head), y: scrollY };
  }, i);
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
 * Each day on the page with a day after it: pinned while its changes
 * scroll by, pushed up by the next day's section, and gone once the
 * next day's head is pinned in its place.
 */
async function handsOver(page: Page, where: string): Promise<void> {
  const days = await page.locator(".day").count();
  const pin = await pinnedTop(page);
  // Room under the last day, so the window can scroll as far as any
  // hand-over needs; what the heads do doesn't depend on it.
  await page.evaluate(() => {
    document.body.style.paddingBottom = "100vh";
  });
  for (let i = 0; i + 1 < days; i++) {
    const at = await dayAt(page, i);
    const top = at.y + at.section.top;
    const height = at.section.bottom - at.section.top;
    const head = at.head.bottom - at.head.top;
    const name = `${where}, day ${i + 1}`;
    if (height > head + 200) {
      // Midway through the day: its head is pinned.
      await scrollTo(page, top + 100);
      const mid = await dayAt(page, i);
      assert.equal(mid.head.top, pin, `${name}: pinned while it scrolls`);
    }
    // The next day's section reaches the head: it pushes the head up.
    const next = top + height;
    await scrollTo(page, next - pin - Math.round(head / 2));
    const pushed = await dayAt(page, i);
    const after = await dayAt(page, i + 1);
    assert.ok(pushed.head.top < pin, `${name}: pushed up by the next day`);
    assert.ok(
      pushed.head.bottom <= after.section.top + 1,
      `${name}: never over the next day`,
    );
    // The next day's head is pinned in its place, and this one is gone.
    await scrollTo(page, next - pin + 40);
    const gone = await dayAt(page, i);
    const pinned = await dayAt(page, i + 1);
    assert.equal(pinned.head.top, pin, `${name}: the next day pinned`);
    assert.ok(gone.head.bottom <= pin + 1, `${name}: carried off`);
  }
  await page.evaluate(() => {
    document.body.style.paddingBottom = "";
  });
}

/** A changelog address's page number: /changelog is 1. */
function pageOf(href: string): number {
  const n = /^\/changelog\/(\d+)/.exec(href)?.[1];
  return n === undefined ? 1 : Number(n);
}

/** A page's days, as its heads and lists tell them. */
async function daysOf(page: Page) {
  return page.$$eval(".day", (sections) =>
    sections.map((s) => ({
      id: s.querySelector("h2")!.id,
      tally: s.querySelector(".tally")!.textContent.trim(),
      entries: s.querySelectorAll(".entry").length,
      splits: [...s.querySelectorAll<HTMLAnchorElement>(".split a")].map(
        (a) => ({
          text: a.textContent.trim(),
          href: new URL(a.href).pathname + new URL(a.href).hash,
        }),
      ),
    })),
  );
}

/**
 * Pages the changelog from /changelog to its last page at `width`:
 * every day hands over as it scrolls, each split day's parts link each
 * other, each day's count is its changes on every page, the lede's
 * total is them all, and the last page ends at the start.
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
    const counted = new Map<string, number>();
    const tallies = new Map<string, string>();
    const parts: { from: string; text: string; to: string }[] = [];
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
      assert.ok((await page.locator(".entry").count()) <= 10, path);
      assert.equal(
        await page.locator('.pager a[rel="prev"]').count(),
        n === 1 ? 0 : 1,
        `${path}: Newer`,
      );
      await handsOver(page, `${path} at ${width}`);
      for (const day of await daysOf(page)) {
        counted.set(day.id, (counted.get(day.id) ?? 0) + day.entries);
        const seen = tallies.get(day.id);
        assert.ok(seen === undefined || seen === day.tally, day.id);
        tallies.set(day.id, day.tally);
        for (const s of day.splits) {
          parts.push({ from: `${path}#${day.id}`, ...s, to: s.href });
        }
      }
      const older = page.locator('.pager a[rel="next"]');
      if ((await older.count()) === 0) {
        assert.equal(n, pages, "the last page has no Older");
        // The start of the project closes the last page.
        const last = page
          .locator(".day")
          .last()
          .locator(".entries > li")
          .last();
        assert.equal(await last.getAttribute("class"), "origin");
        break;
      }
      // By key: WebKit's clicks land in the wrong place while this
      // Mac's display sleeps (STATUS.md).
      await older.press("Enter");
      await page.waitForURL(`**/changelog/${n + 1}`);
    }
    // Every day's count is the whole day's, across its pages.
    for (const [id, n] of counted) {
      const tally = tallies.get(id)!;
      const says = /· (\d+) changes?$/.exec(tally);
      assert.equal(says === null ? 0 : Number(says[1]), n, `${id}: ${tally}`);
    }
    assert.equal(
      [...counted.values()].reduce((a, b) => a + b, 0),
      total,
      "the lede's total",
    );
    // Each part of a split day links to the other, which links back.
    for (const p of parts) {
      await page.goto(`${site}${p.to}`);
      const id = p.to.split("#")[1]!;
      const head = page.locator(`h2#${id}`);
      assert.equal(await head.count(), 1, `${p.from} → ${p.to}`);
      const back = page.locator(`.day:has(h2#${id}) .split a`);
      const hrefs = await back.evaluateAll((as) =>
        as.map((a) => {
          const u = new URL((a as HTMLAnchorElement).href);
          return u.pathname + u.hash;
        }),
      );
      assert.ok(hrefs.includes(p.from), `${p.to} links back to ${p.from}`);
      const [to, from] = [pageOf(p.to), pageOf(p.from)];
      assert.equal(Math.abs(to - from), 1, `${p.from} → ${p.to}`);
      assert.equal(
        p.text,
        to > from ? `Continues on page ${to}` : `Continued from page ${to}`,
      );
    }
  } finally {
    await context.close();
  }
}
