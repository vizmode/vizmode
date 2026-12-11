/**
 * Exporting an explainer as one standalone page, as the local server
 * does: core assembles it (storyBundle, storyText, storyPage) and the
 * host supplies what differs, here the viewer's export template from
 * the Worker's static assets and the fonts cut by HarfBuzz. The same
 * code on the same story makes the same bytes as the local export,
 * which the integration test and scripts/exports.ts check.
 *
 * The story's object gathers the bundle, since only its session can,
 * and the story's exporter isolate joins the page (exporter/entry.ts):
 * joining it holds several strings of its size at once, which in the
 * isolate every explainer's object shares would count against all of
 * them (scripts/export-memory.ts measured it).
 *
 * The page goes to R2 with the revision of the story it shows, and a
 * download streams from there, so a story exported twice unchanged is
 * made once, and the page never passes through the Worker's memory.
 */

import type { Session } from "@vizmode/core/hosted";
import { WorkLimit, storyBundle, storyFileName } from "@vizmode/core/hosted";
import { BUILDS, CPU_MS, IsolateExporter } from "../engine/isolates.ts";
import type * as Story from "../story/story.ts";
import * as UsageOps from "../usage/usage-ops.ts";
import { exportRefused } from "../usage/usage-text.ts";
import { digestOf } from "../util/digest.ts";
import { HttpError } from "../util/http.ts";
import type { StoredPage } from "./export-r2.ts";
import * as ExportR2 from "./export-r2.ts";

interface ExportContextAccess {
  readonly context: Story.Context;
}

/**
 * What a download of a video answers here: the hosted service makes no
 * videos itself. The person's own browser makes them, from the story's
 * page on the site (packages/site's video.ts).
 */
export const VIDEO_UNAVAILABLE =
  "a video is made in the browser, from the story's page on VizMode's site: open the story there and choose Share, then Video";

/**
 * What scene_export answers when asked for a video: where the person
 * makes it, since the video is drawn and encoded in their own browser.
 */
export function videoElsewhere(origin: string, storyId: string): string {
  return `the hosted VizMode service makes a story's video in the user's own browser, not here: send the user to ${origin}/mine/${storyId}, where Share, then Video, makes and downloads the MP4 with the story's voice, sound and captions. For a file now, scene_export makes one web page that plays the story with its voice, captions and controls`;
}

/**
 * The story's page in R2, made now if the story changed since it was
 * last made, and its name and size.
 */
export async function exportPage(
  access: ExportContextAccess,
  session: Session,
): Promise<StoredPage> {
  const { context } = access;
  const ref = context.entity;
  const record = session.record;
  if (record.beats.length === 0) {
    throw new Error(
      "the story has no beats yet, so there is nothing to export",
    );
  }
  // Narration still being made lands in the page; waiting first lets the
  // revision see it. Nothing more is narrated: lines without narration
  // show captions, unless the owner narrates the story first, from the
  // player, which says what it costs (notebooks/costs.md, 2026-12-11).
  await session.speechDone();
  const revision = await revisionOf(session);
  const had = await ExportR2.headPage(context.env.media, ref);
  if (had?.revision === revision) {
    return had;
  }
  // A page made afresh is costly work, limited and counted for the
  // story's person; one made before downloads at once, whoever asks.
  const admitted = await UsageOps.admit(access, { kind: "export", amount: 1 });
  if (admitted.refusal !== null) {
    throw new HttpError(429, exportRefused(admitted.refusal, Date.now()));
  }
  const bundle = await storyBundle(session);
  let page: Uint8Array;
  try {
    page = await new IsolateExporter(
      context.env.LOADER,
      ref.storyId,
      CPU_MS.exporter,
    ).page(await template(context), bundle);
  } catch (err) {
    if (err instanceof WorkLimit) {
      throw err;
    }
    // An isolate past its memory, most likely, on a very long story:
    // said as what failed, not as the runtime's words alone.
    throw new Error(
      `the story's page could not be made here: ${(err as Error).message}`,
      { cause: err },
    );
  }
  const stored = await ExportR2.putPage(context.env.media, ref, page, {
    // Untitled, "vizmode-story": never the story's id, which says when
    // it was begun and is what its share link keeps to itself.
    name: storyFileName(record.title, "story", "html"),
    revision,
  });
  UsageOps.record(access, "export", 1);
  UsageOps.flushSoon(access);
  return stored;
}

/**
 * What the page shows, as a digest: the beats (with their narration
 * and pictures, by content key), the components they use, the story's
 * name, description and poster, and the builds of the viewer and the
 * fonts the page carries. Read from the session as the call is made,
 * before it awaits anything.
 */
export async function revisionOf(session: Session): Promise<string> {
  const record = session.record;
  const used = new Set(record.beats.map((b) => b.library));
  return digestOf(
    JSON.stringify({
      viewer: BUILDS.viewer ?? null,
      // Pages made before beats left undated (core's UNDATED) are made again.
      undated: true,
      exporter: BUILDS.exporter,
      title: record.title ?? null,
      description: record.description ?? null,
      poster: session.poster() ?? null,
      beats: record.beats,
      libraries: record.libraries
        .filter((v) => used.has(v.version))
        .map((v) => [v.version, v.compiled]),
    }),
  );
}

/**
 * The viewer's export template, a static asset (scripts/build.ts),
 * fetched when a page is made, so that no isolate holds its megabytes
 * between exports, and passed on as bytes, which are not on the heap.
 */
async function template(context: Story.Context): Promise<ArrayBuffer> {
  const res = await context.env.ASSETS.fetch(
    new URL("/viewer/export.html", context.env.VIZMODE_ORIGIN).toString(),
  );
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(
      `the viewer's export page is not built (${res.status}), so there is no page to export into`,
    );
  }
  return res.arrayBuffer();
}

export type { ExportContextAccess as ContextAccess };
