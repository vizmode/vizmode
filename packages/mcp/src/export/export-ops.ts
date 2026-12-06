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
import { storyBundle, storyFileName } from "@vizmode/core/hosted";
import { BUILDS, IsolateExporter } from "../engine/isolates.ts";
import type * as Story from "../story/story.ts";
import { digestOf } from "../util/digest.ts";
import type { StoredPage } from "./export-r2.ts";
import * as ExportR2 from "./export-r2.ts";

interface ExportContextAccess {
  readonly context: Story.Context;
}

/**
 * What scene_export answers when asked for a video, and a download of
 * one: the Container that makes videos is the hosted service's next
 * step.
 */
export const VIDEO_UNAVAILABLE =
  'video export is not available on the hosted VizMode service yet; export with format "html" for a standalone web page that plays the story with its voice, captions and controls, or make the video with VizMode run on the user\'s own computer';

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
  // Narration still being made lands in the page, as storyBundle waits
  // for it; waiting first lets the revision see it.
  await Promise.all(record.beats.map((b) => session.speech(b.id)));
  const revision = await revisionOf(session);
  const had = await ExportR2.headPage(context.env.media, ref);
  if (had?.revision === revision) {
    return had;
  }
  const bundle = await storyBundle(session);
  let page: Uint8Array;
  try {
    page = await new IsolateExporter(context.env.LOADER, ref.storyId).page(
      await template(context),
      bundle,
    );
  } catch (err) {
    // An isolate past its memory, most likely, on a very long story:
    // said as what failed, not as the runtime's words alone.
    throw new Error(
      `the story's page could not be made here: ${(err as Error).message}`,
      { cause: err },
    );
  }
  return ExportR2.putPage(context.env.media, ref, page, {
    name: storyFileName(record.title, record.id, "html"),
    revision,
  });
}

/**
 * What the page shows, as a digest: the beats (with their narration
 * and pictures, by content key), the components they use, the story's
 * name, description and poster, and the builds of the viewer and the
 * fonts the page carries.
 */
async function revisionOf(session: Session): Promise<string> {
  const record = session.record;
  const used = new Set(record.beats.map((b) => b.library));
  return digestOf(
    JSON.stringify({
      viewer: BUILDS.viewer ?? null,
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
