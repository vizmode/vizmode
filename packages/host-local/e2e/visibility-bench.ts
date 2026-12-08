/**
 * Measures what a story costs where it can't be seen (visibility.ts):
 * in view, scrolled out of view, never yet in view, in a hidden page
 * (another tab, a minimized window), in a frame hidden or shrunk to
 * nothing, and twenty to a page; each at rest, at rest with a clock
 * running, at rest with a Tone sounding, and playing. Prints one table
 * in Markdown, a row a case: what the stories on the page did over the
 * window measured, and what they had done before it, since the page
 * opened. Needs Playwright's Chromium; nothing leaves this computer.
 *
 *     node packages/host-local/e2e/visibility-bench.ts [--window 5000] [--only <text>]
 *
 * Sandboxed frames are kept in their page's process, so that CDP's
 * TaskDuration, the page's main-thread time, includes theirs. Headless
 * Chromium never hides a page, so a hidden page is made by hand
 * (visibility.ts's `hide`), as a browser hides one: the document says
 * it is hidden and runs no animation frames.
 */

import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Browser, Frame, Page } from "playwright-core";
import { launchChromium } from "./launch.ts";
import type { Counts, Layout, StoryName } from "./visibility.ts";
import {
  cpu,
  delta,
  hide,
  play,
  playing,
  probe,
  serve,
  stories,
  storyFrames,
  totals,
} from "./visibility.ts";

const args = process.argv.slice(2);
function option(name: string, fallback: string): string {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : (args[i + 1] ?? fallback);
}
const WINDOW = Number(option("window", "5000"));
const only = option("only", "");

/** What the story is doing as the window opens. */
type State = "poster" | "rest" | "clock" | "tone" | "playing";

const STORY: Record<State, StoryName> = {
  poster: "tub",
  rest: "still",
  clock: "tub",
  tone: "tone",
  playing: "long",
};

/** Where the story is while measured. */
type Place =
  | "top, in view"
  | "framed, in view"
  | "framed, scrolled away"
  | "same-origin frame, scrolled away"
  | "hidden page"
  | "framed, then display:none"
  | "framed, then 0×0"
  | "framed, never in view"
  | "framed, display:none from the start"
  | "framed, 0×0 from the start"
  | "20 frames, the first in view";

const PLACES: readonly Place[] = [
  "top, in view",
  "framed, in view",
  "framed, scrolled away",
  "same-origin frame, scrolled away",
  "hidden page",
  "framed, then display:none",
  "framed, then 0×0",
  "framed, never in view",
  "framed, display:none from the start",
  "framed, 0×0 from the start",
  "20 frames, the first in view",
];

/** Places a story is in from the start, never seen, and so never played. */
const UNSEEN = new Set<Place>([
  "framed, never in view",
  "framed, display:none from the start",
  "framed, 0×0 from the start",
  "20 frames, the first in view",
]);

function cases(): { place: Place; state: State }[] {
  const out: { place: Place; state: State }[] = [];
  for (const place of PLACES) {
    const states: State[] = UNSEEN.has(place)
      ? ["poster"]
      : ["poster", "rest", "clock", "tone", "playing"];
    for (const state of states) {
      out.push({ place, state });
    }
  }
  return out.filter((c) => `${c.place}, ${c.state}`.includes(only));
}

const home = await fs.mkdtemp(path.join(os.tmpdir(), "vizmode-visibility-"));
const pages = await stories(home);
const server = await serve(pages);
const browser = await launchChromium({
  args: ["--disable-features=IsolateSandboxedIframes"],
});

interface Row {
  readonly place: Place;
  readonly state: State;
  /** Over the window. */
  readonly during: Counts;
  readonly cpu: number;
  /** Before the window, since the page opened. */
  readonly opened: Counts;
  readonly openedCpu: number;
  readonly note: string;
}

const rows: Row[] = [];
try {
  for (const c of cases()) {
    const r = await measure(browser, c.place, c.state);
    rows.push(r);
    console.error(
      `${c.place}, ${c.state}: ${r.during.evaluations} evaluations, ${r.during.raf} frames, ${r.cpu.toFixed(0)} ms; ${r.note}`,
    );
  }
} finally {
  await browser.close();
  await server.close();
}

const seconds = WINDOW / 1000;
const per = (n: number) => (n === 0 ? "0" : (n / seconds).toFixed(1));
console.log(
  `| where | doing | frames/s | evaluations/s | draws/s | timers/s | fetches | audio nodes made | oscillators sounding | narration lines started | main thread ms/s | evaluations before | audio nodes before | main thread ms before | note |`,
);
console.log(`|---|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|---|`);
for (const r of rows) {
  const d = r.during;
  console.log(
    `| ${r.place} | ${r.state} | ${per(d.raf)} | ${per(d.evaluations)} | ${per(d.draws)} | ${per(d.timers)} | ${d.fetches} | ${d.audioNodes} | ${d.oscillators} | ${d.sources} | ${(r.cpu / seconds).toFixed(0)} | ${r.opened.evaluations} | ${r.opened.audioNodes} | ${r.openedCpu.toFixed(0)} | ${r.note} |`,
  );
}

async function measure(b: Browser, where: Place, state: State): Promise<Row> {
  const context = await b.newContext({
    viewport: { width: 1024, height: 700 },
  });
  await context.addInitScript(probe);
  try {
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    await cdp.send("Performance.enable");
    const frame = await put(page, where, STORY[state], state);
    // Let the move away settle: a frame or two, a fade.
    await page.waitForTimeout(1000);
    const before = await totals(page);
    const cpu0 = await cpu(cdp);
    await page.waitForTimeout(WINDOW);
    const after = await totals(page);
    const cpu1 = await cpu(cdp);
    let note = "";
    if (state === "playing") {
      note = `${(await playing(frame)) ? "playing" : "stopped"}, the bar at ${await frame.textContent(".time").catch(() => "?")}`;
    }
    return {
      place: where,
      state,
      during: delta(before, after),
      cpu: cpu1 - cpu0,
      opened: before,
      openedCpu: cpu0,
      note,
    };
  } finally {
    await context.close();
  }
}

/**
 * Opens a story in its place, doing what `state` says, and returns the
 * story's frame.
 */
async function put(
  page: Page,
  where: Place,
  story: StoryName,
  state: State,
): Promise<Frame> {
  const at = (layout: Layout, extra = "") =>
    `${server.url}/host?story=${story}&layout=${layout}${extra}`;
  if (where === "top, in view" || where === "hidden page") {
    await page.goto(`${server.url}/story/${story}`);
  } else if (where === "framed, never in view") {
    await page.goto(at("below"));
  } else if (where === "framed, display:none from the start") {
    await page.goto(at("none"));
  } else if (where === "framed, 0×0 from the start") {
    await page.goto(at("zero"));
  } else if (where === "20 frames, the first in view") {
    await page.goto(at("many", "&n=20"));
  } else {
    await page.goto(
      at("seen", where.startsWith("same-origin") ? "&sandbox=0" : ""),
    );
  }
  const frame: Frame = storyFrames(page)[0]!;
  if (UNSEEN.has(where)) {
    // As long as a story in view takes to show its poster.
    await page.waitForTimeout(2500);
    return frame;
  }
  await frame.waitForSelector(".cover .start", { timeout: 20_000 });
  if (state !== "poster") {
    await play(frame);
    if (state === "playing") {
      await page.waitForTimeout(500);
    } else {
      // Played to its end, where it rests.
      await frame.waitForSelector('.transport button[aria-label^="Replay"]', {
        timeout: 20_000,
      });
    }
  }
  if (where.endsWith("scrolled away")) {
    await page.evaluate(() => scrollTo(0, 2500));
  } else if (where === "hidden page") {
    await hide(frame);
  } else if (where === "framed, then display:none") {
    await page.evaluate(() => {
      document.getElementById("f0")!.style.display = "none";
    });
  } else if (where === "framed, then 0×0") {
    await page.evaluate(() => {
      const f = document.getElementById("f0")!;
      f.style.width = "0";
      f.style.height = "0";
    });
  }
  return frame;
}
