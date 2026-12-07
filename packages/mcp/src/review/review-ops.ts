/**
 * The maintainer's import: a story made on their own computer, put in
 * the gallery's review as any submitted story is. It seeds the gallery
 * with stories the maintainer chose, and goes through review like
 * every other.
 *
 * The story arrives as its public form with its assets inside, read and
 * checked as review-upload.ts says. It becomes a new explainer of one
 * curated studio, CURATED, made exactly as a fork is made (core's
 * forkedRecord, crediting nothing), so it is a story like any other:
 * its narration is never voiced again, its page and poster are made by
 * its own StoryDomain, and its submission is what review approves.
 * The studio is never shown; the gallery credits the name the import
 * gives, VizMode unless it says another, under the license it gives,
 * CC BY 4.0 unless it says another, which a copy's original limits as
 * it limits any copy's (site-ops.ts's weighOriginal).
 */

import { licenseOf } from "@vizmode/core/licenses";
import type { Env } from "../cloudflare.ts";
import * as MediaR2 from "../media/media-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import { weighOriginal } from "../site/site-ops.ts";
import type { Submission } from "../publication/publication-ops.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import type { Upload } from "./review-upload.ts";

/**
 * The studio the maintainer's imports are made in. A person's studio
 * is named by 32 hex digits (vizmode-auth's personIdOf), which this
 * can never be, so no one signs in as it.
 */
export const CURATED: Studio.Ref = { studioId: "vizmode-curated" };

/** An import's outcome: its submission, or why not, as a route answers it. */
export type Imported =
  | { readonly ok: true; readonly submission: Submission }
  | { readonly ok: false; readonly status: 400 | 409; readonly error: string };

/**
 * Imports the upload: its assets into the bucket, a new explainer of
 * CURATED copied from it, and that submitted for review in its
 * category. Refused, before anything is made, for a title already
 * imported unless the upload says `again`.
 */
export async function importStory(env: Env, upload: Upload): Promise<Imported> {
  const pd = publicDomain(env);
  const title = upload.form.title ?? "";
  const had = (await pd.submissionTitled(
    CURATED.studioId,
    title,
  )) as Submission | null;
  if (had !== null && !upload.again) {
    return {
      ok: false,
      status: 409,
      error: `"${title}" was imported already, as ${had.galleryId} (${had.state}); import it again only with --again`,
    };
  }
  const weighed = await weighOriginal(env, CURATED.studioId, upload.forkedFrom);
  if (!weighed.licenses.includes(upload.license)) {
    return {
      ok: false,
      status: 400,
      error:
        weighed.licenses.length === 0
          ? "it is a copy of a story that was never published, so it has no license to publish it under"
          : `its original's license carries to copies: --license ${weighed.licenses.join(" or ")}`,
    };
  }
  const chosen = licenseOf(upload.license)!;
  const curated = studio(env, CURATED);
  await curated.ensure(CURATED);
  const storyId = await curated.start();
  const ref = { storyId };
  // Held for the new story before they are stored, as every story
  // holds an asset before relying on it (asset/asset.ts).
  await StoryClient.holdAssets(env, ref, CURATED, [...upload.assets.keys()]);
  await putAssets(env.media, upload.assets);
  await StoryClient.fork(
    env,
    ref,
    CURATED,
    { ...upload.form, category: upload.category },
    null,
  );
  const submitted = await StoryClient.submit(env, ref, CURATED);
  if (!submitted.ok) {
    return {
      ok: false,
      status: 400,
      error: `the story was copied as ${storyId}, and could not be submitted: ${submitted.problems.join(" ")}`,
    };
  }
  const { standing, prepare } = await pd.submit({
    storyId,
    studioId: CURATED.studioId,
    category: submitted.category,
    revision: submitted.revision,
    entry: submitted.entry,
    forkedFrom: weighed.galleryId,
    license: { id: chosen.id, version: chosen.version, credit: upload.credit },
    // The maintainer chose the story and its pictures.
    pictures: false,
    origin: weighed.origin,
  });
  // Ready for the maintainer to approve as the import answers.
  if (prepare) {
    await StoryClient.prepareNow(env, ref, CURATED, submitted.revision);
  }
  const submission = (await pd.submission(
    standing.galleryId,
  )) as Submission | null;
  if (submission === null) {
    throw new Error(`the submission ${standing.galleryId} is gone`);
  }
  return { ok: true, submission };
}

/**
 * Puts each asset in the bucket under its key, unless one is there
 * already: keys are content, shared by every story, so what is there
 * is what every story that names it plays, and an upload never
 * replaces it.
 */
async function putAssets(
  media: R2Bucket,
  assets: Upload["assets"],
): Promise<void> {
  for (const [key, asset] of assets) {
    if (!(await MediaR2.hasAsset(media, key))) {
      await MediaR2.putAsset(media, key, asset.bytes, asset.type);
    }
  }
}
