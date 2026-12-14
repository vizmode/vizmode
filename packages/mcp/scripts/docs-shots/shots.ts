/**
 * The docs' screenshots (scripts/docs-shots.ts): the stories the person
 * in them has, and each shot, what state it shows and what it crops to.
 *
 * Every shot is drawn at twice the CSS pixel, in light and in dark, and
 * shown by the site at its CSS size, so the interface in it is the size
 * it is on the reader's screen. None is wider than the docs' column
 * (748 px), so none is scaled down on a desktop. Each crops to what its
 * paragraph talks about, with a margin of the page around it, and shows
 * the interface at rest: no focus ring, no hover, no caret, the player
 * paused at a moment that is drawn.
 */

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Browser as Chrome, Locator, Page } from "playwright-core";
import { pageFile } from "../../../auth/e2e/page-files.ts";
import { account, contextFor, SETTINGS } from "../../e2e/minutes-stack.ts";
import { pageAwake } from "../../e2e/island.ts";
import { openStoryShare } from "../../e2e/story-share.ts";
import { AUTH } from "../../test/stack.ts";

/**
 * A story of VizMode's own, published on vizmode.ai under CC BY: the
 * person's stories are copies of these, so every shot shows real work.
 */
export interface Story {
  /** Its session's name on this computer, and how a shot names it. */
  readonly key: string;
  /** Its gallery id on vizmode.ai. */
  readonly gallery: string;
  /**
   * How the person has it: a copy, as scene_new makes one from a
   * gallery link, voice and credit and all; or their own, its beats
   * sent again by their AI as the story's were, which in a stack with
   * no voice shows captions alone, as a story past its minutes does.
   */
  readonly made: "copied" | "own";
}

export const STORIES: readonly Story[] = [
  // Lessons of the series "How VizMode works", for a series of the
  // person's own.
  { key: "question", gallery: "uhn8neMCyoew", made: "copied" },
  { key: "beat", gallery: "PMT6t2TKtgi7", made: "copied" },
  { key: "timing", gallery: "xYfAp_Q9HL4K", made: "copied" },
  // Made last, so My stories, newest first, opens on these.
  { key: "eggs", gallery: "aORUaN8z22wx", made: "copied" },
  { key: "sewing", gallery: "RXqzvWv0ydUm", made: "own" },
  { key: "heart", gallery: "n71J_d6GstAV", made: "copied" },
];

/** The person's series, of three of their stories, in order. */
export const SERIES = {
  title: "How VizMode works",
  description: "From a question to a story, one beat at a time.",
  stories: ["question", "beat", "timing"],
} as const;

/** The stack once seeded, as every shot starts from it. */
export interface Seeded {
  /** The site's origin, behind a real port. */
  readonly site: string;
  /** The person's series, its page. */
  readonly series: string;
  /** The person's session cookies, for the browser. */
  readonly cookies: readonly (readonly [string, string])[];
  /** Each story's gallery id in the stack, by key. */
  readonly published: Readonly<Record<string, string>>;
  /** The person's copy of each, its story id, by key. */
  readonly mine: Readonly<Record<string, string>>;
}

/** What a shot is drawn with. */
export interface Drawing {
  readonly chrome: Chrome;
  readonly scheme: "light" | "dark";
  readonly seeded: Seeded;
}

/** A screenshot of the docs, drawn the same way in either theme. */
export interface Shot {
  /** Its file's name, and how a docs page asks for it. */
  readonly name: string;
  readonly draw: (d: Drawing) => Promise<Buffer>;
}

/** The docs' column, the widest a shot may be. */
const COLUMN = 748;
/** The page around what a shot shows. */
const MARGIN = 16;

/**
 * A page in the person's browser, `width` wide. The viewport is tall,
 * so whatever a shot crops is on screen, and a crop's coordinates are
 * the page's.
 */
async function opened(d: Drawing, width: number): Promise<Page> {
  const setting = SETTINGS.find((s) => !s.phone && s.scheme === d.scheme)!;
  const context = await contextFor(
    d.chrome,
    setting,
    d.seeded.cookies.map(([n, v]) => [n, v] as [string, string]),
  );
  const page = await context.newPage();
  await page.setViewportSize({ width, height: 1400 });
  return page;
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function boxOf(l: Locator): Promise<Box> {
  const box = await l.boundingBox();
  if (box === null) {
    throw new Error(`${l.toString()} is not on screen`);
  }
  return box;
}

/**
 * The page at rest, then the smallest box holding every one of `around`
 * with MARGIN about it, and as wide as every one of `across` (a list's
 * card, whose rows past the crop don't count), no wider than the
 * column: a crop wider than that is a shot that would be scaled down.
 * `cut` ends it at the bottom of what it holds, for a shot of the top
 * of something that goes on, which the docs fade.
 */
async function crop(
  page: Page,
  around: readonly Locator[],
  o: {
    readonly across?: readonly Locator[];
    readonly cut?: boolean;
    /**
     * Shows this alone, where it is, on the page's own ground: for what
     * opens over the page, whose edges would otherwise show slivers of
     * whatever it opened over.
     */
    readonly alone?: Locator;
    /** Puts back what the shot changed, once it is drawn. */
    readonly then?: () => Promise<void>;
  } = {},
): Promise<Buffer> {
  await settled(page);
  const boxes = await Promise.all(around.map(boxOf));
  const wide = [...boxes, ...(await Promise.all((o.across ?? []).map(boxOf)))];
  const m = o.alone === undefined ? undefined : await shadowOf(o.alone);
  const left =
    Math.min(...wide.map((b) => b.x)) - Math.max(MARGIN, m?.left ?? 0);
  const right =
    Math.max(...wide.map((b) => b.x + b.width)) +
    Math.max(MARGIN, m?.right ?? 0);
  const top =
    Math.min(...boxes.map((b) => b.y)) - Math.max(MARGIN, m?.top ?? 0);
  const bottom =
    Math.max(...boxes.map((b) => b.y + b.height)) +
    (o.cut === true ? 0 : Math.max(MARGIN, m?.bottom ?? 0));
  const clip = {
    x: Math.max(0, Math.floor(left)),
    y: Math.max(0, Math.floor(top)),
    width: Math.ceil(right - Math.max(0, left)),
    height: Math.ceil(bottom - Math.max(0, top)),
  };
  if (clip.width > COLUMN) {
    throw new Error(
      `${page.url()}: a crop ${clip.width} px wide, wider than the docs' ${COLUMN}`,
    );
  }
  await asVizmode(page, new URL(page.url()).origin);
  const alone =
    o.alone === undefined
      ? undefined
      : await o.alone
          .evaluate((e) => e.setAttribute("data-shot-alone", ""))
          .then(() =>
            page.addStyleTag({
              content:
                "body * { visibility: hidden !important; } [data-shot-alone], [data-shot-alone] * { visibility: visible !important; }",
            }),
          );
  await atRest(page);
  const png = await page.screenshot({
    clip,
    animations: "disabled",
    caret: "hide",
  });
  // The page whole again, for whatever puts back what the shot changed.
  await alone?.evaluate((style) => (style as Element).remove());
  await o.then?.();
  await page.context().close();
  return png;
}

/**
 * How far `l`'s shadows reach past its edges, each shadow its blur and
 * spread about its offset: a shot of it alone holds them whole, so the
 * docs page shows no edge where a shadow was cut.
 */
async function shadowOf(
  l: Locator,
): Promise<{ top: number; right: number; bottom: number; left: number }> {
  const shadow = await l.evaluate((e) => getComputedStyle(e).boxShadow);
  const reach = { top: 0, right: 0, bottom: 0, left: 0 };
  // Each shadow's lengths, outside its color: x, y, blur and spread.
  for (const one of shadow.split(/,(?![^(]*\))/)) {
    if (one.includes("inset")) {
      continue;
    }
    const [x = 0, y = 0, blur = 0, spread = 0] = [
      ...one.replace(/\([^)]*\)/g, "").matchAll(/(-?[\d.]+)px/g),
    ].map((n) => Number(n[1]));
    const out = blur + spread;
    reach.top = Math.max(reach.top, out - y);
    reach.bottom = Math.max(reach.bottom, out + y);
    reach.left = Math.max(reach.left, out - x);
    reach.right = Math.max(reach.right, out + x);
  }
  return reach;
}

/**
 * The stack's address as vizmode.ai's, wherever the page shows it, in
 * a field or in text: the stack stands in for vizmode.ai, and a link in
 * a shot is the link a reader gets.
 */
async function asVizmode(page: Page, site: string): Promise<void> {
  const from = new URL(site);
  for (const frame of page.frames()) {
    await frame.evaluate(
      ([origin, host]) => {
        const swap = (t: string) =>
          t
            .replaceAll(origin, "https://vizmode.ai")
            .replaceAll(host, "vizmode.ai");
        for (const field of document.querySelectorAll("input, textarea")) {
          const f = field as HTMLInputElement;
          f.value = swap(f.value);
        }
        const walk = document.createTreeWalker(
          document.body,
          NodeFilter.SHOW_TEXT,
        );
        while (walk.nextNode()) {
          const node = walk.currentNode;
          node.textContent = swap(node.textContent ?? "");
        }
      },
      [from.origin, from.host] as const,
    );
  }
}

/**
 * Every animation that ends has ended, in the page and its frames: a
 * sheet measured while it opens is measured at the size it passes
 * through.
 */
async function settled(page: Page): Promise<void> {
  for (const frame of page.frames()) {
    await frame.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter((a) => a.effect?.getTiming().iterations !== Infinity)
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
  }
}

/** No focus ring, no hover, every font and picture loaded, painted. */
async function atRest(page: Page): Promise<void> {
  // Out of the page in steps: a frame in a process of its own, the
  // player's, sees the pointer leave only by its moves.
  await page.mouse.move(1, 1, { steps: 12 });
  for (const frame of page.frames()) {
    await frame.evaluate(async () => {
      (document.activeElement as HTMLElement | null)?.blur();
      await document.fonts.ready;
      await Promise.all(
        [...document.images].map((i) => i.decode().catch(() => undefined)),
      );
    });
  }
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))),
  );
}

/** A story's page, its player ready. */
async function storyPage(d: Drawing, key: string, width: number) {
  const page = await opened(d, width);
  await page.goto(`${d.seeded.site}/mine/${d.seeded.mine[key]}`);
  await page
    .frameLocator("[data-shares] iframe")
    .locator(".transport")
    .waitFor({
      timeout: 60_000,
    });
  await pageAwake(page);
  return page;
}

/**
 * The player paused `at` seconds into the story, its scene drawn there:
 * a press on the scrubber, which plays from the start of the turn it
 * lands in, a pause, then Shift and the arrow keys, a second a step, to
 * the moment. A moment, not a time waited: the same frame on any
 * computer, and checked.
 */
async function pausedAt(page: Page, at: number): Promise<void> {
  const frame = page.frameLocator("[data-shares] iframe");
  const thumb = frame.locator(".scrubber [role=slider]");
  const read = async (name: string) => Number(await thumb.getAttribute(name));
  // The story's length, once its timeline is read.
  await frame
    .locator('.scrubber [role=slider]:not([aria-valuemax="0"])')
    .waitFor();
  const total = await read("aria-valuemax");
  const bar = await boxOf(frame.locator(".scrubber"));
  await page.mouse.click(
    bar.x + (bar.width * at) / total,
    bar.y + bar.height / 2,
  );
  // Paused: the transport's first button plays and pauses, and says
  // which it does.
  const toggle = frame.locator(".transport button").first();
  const paused = async () =>
    (await toggle.getAttribute("aria-label"))?.startsWith("Play") === true;
  for (let tries = 0; tries < 5 && !(await paused()); tries++) {
    await toggle.click();
    await page.waitForTimeout(250);
  }
  if (!(await paused())) {
    throw new Error("the player would not pause");
  }
  // Where the playhead is once the view has drawn twice: the scrubber
  // takes a pause, or a step, on the view's next frame.
  const now = async () => {
    await thumb.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        ),
    );
    return read("aria-valuenow");
  };
  for (let tries = 0; tries < 4; tries++) {
    const off = at - (await now());
    if (Math.abs(off) <= 0.5) {
      break;
    }
    for (let i = 0; i < Math.abs(Math.round(off)); i++) {
      await thumb.press(off > 0 ? "Shift+ArrowRight" : "Shift+ArrowLeft");
    }
  }
  const landed = await now();
  if (Math.abs(landed - at) > 1) {
    throw new Error(`the player paused at ${landed} s, not ${at} s`);
  }
  // A seek draws the end of the transitions under way at the moment.
  await page.waitForTimeout(500);
}

/** A desktop's page, tall, where what opens in the player opens below it. */
const WIDE = 1280;
/**
 * The Share sheet of a story not shared by link, as each shot finds it:
 * a run that stopped part way may have left the link on.
 */
async function sharedNot(page: Page): Promise<Locator> {
  await openStoryShare(page);
  const sheet = page.getByRole("dialog", { name: "Share" });
  if (await sheet.getByRole("button", { name: "Stop sharing" }).isVisible()) {
    await stopSharing(page, sheet);
  }
  return sheet;
}

/** Stops the link from Share, confirmed as the page asks. */
async function stopSharing(page: Page, sheet: Locator): Promise<void> {
  await sheet.getByRole("button", { name: "Stop sharing" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Stop sharing" })
    .click();
  await sheet.getByRole("button", { name: "Create link" }).waitFor();
}

/** vizmode-auth's consent page for Claude on the web (consent-shot.ts). */
function consent(): { headers: Record<string, string>; body: string } {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [
        fileURLToPath(
          new URL("../../../auth/e2e/consent-shot.ts", import.meta.url),
        ),
      ],
      { encoding: "utf8" },
    ),
  ) as { headers: Record<string, string>; body: string };
}

export const SHOTS: readonly Shot[] = [
  {
    // stories: what a story is. The player, paused in the heart's
    // fourth beat, its scene drawn, its line captioned: 1:25, where the
    // cycle's dial starts.
    name: "player",
    async draw(d) {
      const page = await storyPage(d, "heart", COLUMN + 112);
      await pausedAt(page, 85);
      return crop(page, [page.locator("[data-shares]")]);
    },
  },
  {
    // stories: where your stories are. The top of My stories, newest
    // first; the list goes on past the crop, which the docs fade.
    name: "my-stories",
    async draw(d) {
      const page = await opened(d, COLUMN + 112);
      await page.goto(`${d.seeded.site}/mine`);
      await pageAwake(page);
      const rows = page.locator("li[data-story]");
      return crop(page, [page.locator("main h1"), rows.nth(2)], {
        across: [page.locator("ul.mine")],
        cut: true,
      });
    },
  },
  {
    // stories: deleting. A story's menu, open under its title: a story
    // of the person's own, which credits no other.
    name: "story-menu",
    async draw(d) {
      const page = await storyPage(d, "sewing", COLUMN + 96);
      await page.getByRole("button", { name: "More", exact: true }).click();
      const menu = page.getByRole("menu");
      await menu.waitFor();
      return crop(page, [page.locator("main h1"), menu]);
    },
  },
  {
    // stories: series. A series' stories in order, with Reorder.
    name: "series",
    async draw(d) {
      const page = await opened(d, COLUMN + 96);
      await page.goto(`${d.seeded.site}/series/${d.seeded.series}`);
      await pageAwake(page);
      return crop(page, [
        page.getByRole("heading", { name: /^Stories/ }),
        page.locator("ol.episodes > li").first(),
        page.getByRole("button", { name: "Add stories" }),
      ]);
    },
  },
  {
    // sharing: Share, as the story's page opens it from its player.
    name: "share",
    async draw(d) {
      const page = await storyPage(d, "heart", WIDE);
      const sheet = await sharedNot(page);
      return crop(page, [sheet], { alone: sheet });
    },
  },
  {
    // sharing: by link. Share once a link is made, which the shot then
    // stops, so every other shot finds the story private.
    name: "share-link",
    async draw(d) {
      const page = await storyPage(d, "heart", WIDE);
      const sheet = await sharedNot(page);
      await sheet.getByRole("button", { name: "Create link" }).click();
      await sheet.getByRole("button", { name: "Stop sharing" }).waitFor();
      return crop(page, [sheet], {
        alone: sheet,
        then: () => stopSharing(page, sheet),
      });
    },
  },
  {
    // sharing: downloading. Share's Download, its two forms.
    name: "share-download",
    async draw(d) {
      const page = await storyPage(d, "heart", WIDE);
      const sheet = await sharedNot(page);
      await sheet.getByRole("button", { name: /^Download/ }).click();
      const download = page.getByRole("dialog", { name: "Download" });
      await download.getByRole("button", { name: /^Video/ }).waitFor();
      return crop(page, [download], { alone: download });
    },
  },
  {
    // sharing: publishing. The shelf the AI chose, the license and the
    // credit, for a story of the person's own.
    name: "publish",
    async draw(d) {
      const page = await storyPage(d, "sewing", WIDE);
      const sheet = await sharedNot(page);
      await sheet
        .getByRole("button", { name: /^Publish to the gallery/ })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Publish to the gallery",
      });
      await dialog.getByRole("button", { name: /^Submit/ }).waitFor();
      return crop(page, [dialog], { alone: dialog });
    },
  },
  {
    // narration: voice minutes. The Account page's minutes.
    name: "voice-minutes",
    async draw(d) {
      const page = await opened(d, COLUMN + 96);
      await account(page, d.seeded.site);
      return crop(page, [page.locator("#minutes")]);
    },
  },
  {
    // connecting: sign-in. The approval page, as Claude on the web
    // shows it to a person signed in with Google: vizmode-auth's page,
    // its files from this repository.
    name: "consent",
    async draw(d) {
      const page = await opened(d, COLUMN + 96);
      const served = consent();
      await page.route(`${AUTH}/signin/assets/*`, async (route) => {
        const name = new URL(route.request().url()).pathname.split("/").pop();
        const file = name === undefined ? undefined : await pageFile(name);
        return file === undefined
          ? route.fulfill({ status: 404 })
          : route.fulfill({ contentType: file.type, body: file.body });
      });
      await page.route(`${AUTH}/authorize`, (route) =>
        route.fulfill({ status: 200, ...served }),
      );
      await page.goto(`${AUTH}/authorize`);
      return crop(page, [page.locator("main")]);
    },
  },
];
