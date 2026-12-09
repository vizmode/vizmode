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
 *
 * Imported `into` a curated story already made, by its gallery id, the
 * story becomes a new revision of that one instead (importInto): the
 * same story, page and gallery id, so its votes, views, series and
 * links stay. It is submitted again exactly as a person's own story is
 * when they publish a change: while it is published, the gallery and
 * its page go on showing the version review approved, and the new one
 * waits in review as its change, taking its place at a new revision
 * address once approved (publication.ts's `submitted`).
 */

import type { CategoryId } from "@vizmode/core/categories";
import type { PublicStory } from "@vizmode/core/hosted";
import type { LicenseId, StoryLicense } from "@vizmode/core/licenses";
import { licenseOf } from "@vizmode/core/licenses";
import type { Env } from "../cloudflare.ts";
import * as MediaR2 from "../media/media-r2.ts";
import { publicDomain } from "../public/public-client.ts";
import type * as Publication from "../publication/publication.ts";
import * as PublicationR2 from "../publication/publication-r2.ts";
import type { Submission } from "../publication/publication-ops.ts";
import type { Mode } from "../reviewer/reviewer.ts";
import { weighOriginal } from "../site/site-ops.ts";
import * as StoryClient from "../story/story-client.ts";
import type * as Studio from "../studio/studio.ts";
import { studio } from "../studio/studio-client.ts";
import type { Upload } from "./review-upload.ts";
import { CURATED_CREDIT, CURATED_LICENSE } from "./review-upload.ts";

/**
 * The studio the maintainer's imports are made in. A person's studio
 * is named by 32 hex digits (vizmode-auth's personIdOf), which this
 * can never be, so no one signs in as it.
 */
export const CURATED: Studio.Ref = { studioId: "vizmode-curated" };

/** What changes from one version to the next, as a dry run says it. */
export interface Change<T> {
  readonly from: T;
  readonly to: T;
}

/**
 * What an import into a curated story would change, as `--dry-run`
 * answers it, changing nothing. Each `from` is the version review last
 * approved, or for a story never approved, its own submission.
 */
export interface Plan {
  readonly dryRun: true;
  readonly galleryId: string;
  /** Where the story's own submission stands. */
  readonly state: Publication.State;
  /** A change already waiting on it, which the import would replace; null for none. */
  readonly waiting: Publication.ChangeState | null;
  readonly beats: Change<number>;
  /**
   * What the beats say and do, weighed beat by beat against the version
   * review last approved: beats whose content differs, beats added and
   * removed, and lines new or rewritten. Null where that version's
   * public form is not kept, so nothing could be compared.
   */
  readonly content: Content | null;
  /** Every line is voiced, as an import requires. */
  readonly lines: { readonly voiced: number; readonly total: number };
  readonly title: Change<string>;
  readonly description: Change<string>;
  readonly category: Change<CategoryId>;
  readonly license: Change<StoryLicense | null>;
  /**
   * What review would read: a change to the published story, which the
   * gallery shows meanwhile, or the story's own submission anew.
   */
  readonly as: "change" | "submission";
}

/** How the beats differ from the approved version's, as a dry run counts them. */
export interface Content {
  /** Beats in both, by id, whose script or settings differ. */
  readonly changed: number;
  /** Beats the import has and the approved version doesn't. */
  readonly added: number;
  /** Beats the approved version has and the import doesn't. */
  readonly removed: number;
  /** Lines whose words no line of the same beat said before. */
  readonly lines: number;
}

/**
 * Who decides what an import sends to review, as the import's answer
 * says it: the review agent's mode, and whether it has a key to run
 * with. In auto it decides, approving only when every check passes; in
 * assist it may hold or decline, and approving is the maintainer's; in
 * shadow or off, or without a key, the decision is the maintainer's.
 */
export interface Reviewing {
  readonly mode: Mode;
  readonly agent: boolean;
}

/** An import's outcome: its submission, or why not, as a route answers it. */
export type Imported =
  | { readonly ok: true; readonly submission: Submission }
  | { readonly ok: true; readonly plan: Plan }
  | {
      readonly ok: false;
      readonly status: 400 | 404 | 409;
      readonly error: string;
    };

/** Why a copy's license can't be the one asked for, or null if it can. */
function licenseRefusal(
  licenses: readonly LicenseId[],
  asked: LicenseId,
): string | null {
  if (licenses.includes(asked)) {
    return null;
  }
  return licenses.length === 0
    ? "it is a copy of a story that was never published, so it has no license to publish it under"
    : `its original's license carries to copies: --license ${licenses.join(" or ")}`;
}

/**
 * Imports the upload: its assets into the bucket, a new explainer of
 * CURATED copied from it, and that submitted for review in its
 * category. Refused, before anything is made, for a title already
 * imported unless the upload says `again`. An upload `into` a curated
 * story is importInto's.
 */
export async function importStory(env: Env, upload: Upload): Promise<Imported> {
  if (upload.into !== null) {
    return importInto(env, upload, upload.into);
  }
  const pd = publicDomain(env);
  const title = upload.form.title ?? "";
  const category = upload.category;
  if (category === null) {
    return { ok: false, status: 400, error: "a new story needs a category" };
  }
  const had = (await pd.submissionTitled(
    CURATED.studioId,
    title,
  )) as Submission | null;
  if (had !== null && !upload.again) {
    return {
      ok: false,
      status: 409,
      error: `"${title}" was imported already, as ${had.galleryId} (${had.state}); import it again only with --again, or as its new revision with --into ${had.galleryId}`,
    };
  }
  const weighed = await weighOriginal(env, CURATED.studioId, upload.forkedFrom);
  const refusal = licenseRefusal(
    weighed.licenses,
    upload.license ?? CURATED_LICENSE,
  );
  if (refusal !== null) {
    return { ok: false, status: 400, error: refusal };
  }
  const chosen = licenseOf(upload.license ?? CURATED_LICENSE)!;
  const curated = studio(env, CURATED);
  await curated.ensure(CURATED);
  const storyId = await curated.start();
  const ref = { storyId };
  // Held for the new story before they are stored, as every story
  // holds an asset before relying on it (asset/asset.ts).
  await StoryClient.holdAssets(env, ref, CURATED, [...upload.assets.keys()]);
  await putAssets(env.media, upload.assets);
  await StoryClient.fork(env, ref, CURATED, { ...upload.form, category }, null);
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
    license: {
      id: chosen.id,
      version: chosen.version,
      credit: upload.credit ?? CURATED_CREDIT,
    },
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
 * Imports the upload as a new revision of the curated story `galleryId`
 * names: its assets into the bucket, the story's content replaced by
 * the upload's (StoryDomain's replace), and the story submitted again as
 * its owner would submit it. Its category, license and credit stay
 * unless the upload names others. Refused, before anything changes,
 * for a gallery id that names no story, or another studio's; and with
 * `dryRun`, answers what would change and changes nothing.
 */
async function importInto(
  env: Env,
  upload: Upload,
  galleryId: string,
): Promise<Imported> {
  const pd = publicDomain(env);
  const own = (await pd.submission(galleryId, "story")) as Submission | null;
  if (own === null) {
    return {
      ok: false,
      status: 404,
      error: `no story has the gallery id ${galleryId}`,
    };
  }
  if (own.author !== CURATED.studioId) {
    return {
      ok: false,
      status: 400,
      error: `${galleryId} is not a curated story: --into takes the gallery id of a story imported into VizMode's own account`,
    };
  }
  const kept = own.license;
  const id = upload.license ?? kept?.id ?? CURATED_LICENSE;
  const weighed = await weighOriginal(env, CURATED.studioId, upload.forkedFrom);
  const refusal = licenseRefusal(weighed.licenses, id);
  if (refusal !== null) {
    return { ok: false, status: 400, error: refusal };
  }
  // The version it was published under, while the license stays.
  const chosen =
    (id === kept?.id ? licenseOf(id, kept.version) : undefined) ??
    licenseOf(id)!;
  const license: StoryLicense = {
    id: chosen.id,
    version: chosen.version,
    credit: upload.credit ?? kept?.credit ?? CURATED_CREDIT,
  };
  const category = upload.category ?? own.category;
  if (upload.dryRun) {
    const approved = await PublicationR2.getPublicStory(
      env.media,
      { storyId: own.storyId },
      own.revision,
    );
    return {
      ok: true,
      plan: planOf(own, upload, category, license, approved),
    };
  }
  const ref = { storyId: own.storyId };
  await StoryClient.holdAssets(env, ref, CURATED, [...upload.assets.keys()]);
  await putAssets(env.media, upload.assets);
  await StoryClient.replace(env, ref, CURATED, { ...upload.form, category });
  const submitted = await StoryClient.submit(env, ref, CURATED);
  if (!submitted.ok) {
    return {
      ok: false,
      status: 400,
      error: `the story ${galleryId} took the new revision, and could not be submitted; the gallery still shows the version approved before: ${submitted.problems.join(" ")}`,
    };
  }
  const { prepare, superseded } = await pd.submit({
    storyId: own.storyId,
    studioId: CURATED.studioId,
    category: submitted.category,
    revision: submitted.revision,
    entry: submitted.entry,
    forkedFrom: weighed.galleryId,
    license,
    pictures: false,
    origin: weighed.origin,
  });
  if (prepare) {
    await StoryClient.prepareNow(env, ref, CURATED, submitted.revision);
  }
  // A change it replaced, waiting before, is shown by nothing now.
  for (const revision of superseded) {
    await StoryClient.dropSnapshot(env, ref, CURATED, revision).catch(
      (err: unknown) => console.error(err),
    );
  }
  const submission = (await pd.submission(galleryId)) as Submission | null;
  if (submission === null) {
    throw new Error(`the submission ${galleryId} is gone`);
  }
  return { ok: true, submission };
}

/** What importInto would change of `own`, the story's own submission. */
function planOf(
  own: Submission,
  upload: Upload,
  category: CategoryId,
  license: StoryLicense,
  approved: PublicStory | null,
): Plan {
  const lines = upload.form.beats.flatMap((b) => b.lines);
  return {
    dryRun: true,
    galleryId: own.galleryId,
    state: own.state,
    waiting: own.change?.state ?? null,
    beats: { from: own.entry.beats, to: upload.form.beats.length },
    content: approved === null ? null : contentOf(approved, upload.form),
    lines: {
      voiced: lines.filter((l) => l.audio !== undefined).length,
      total: lines.length,
    },
    title: { from: own.entry.title, to: upload.form.title ?? "" },
    description: {
      from: own.entry.description,
      to: upload.form.description ?? "",
    },
    category: { from: own.category, to: category },
    license: { from: own.license, to: license },
    as: own.state === "published" ? "change" : "submission",
  };
}

/**
 * How `next`'s beats differ from `approved`'s, beat by beat by id: a
 * beat counts as changed when its beat, as sent, differs in anything
 * (compared with its keys in order, so the order a store kept them in
 * never counts), and a line as new or rewritten when no line of the
 * same beat before said its words.
 */
export function contentOf(approved: PublicStory, next: PublicStory): Content {
  const before = new Map(approved.beats.map((b) => [b.id, b]));
  const ids = new Set(next.beats.map((b) => b.id));
  let changed = 0;
  let added = 0;
  let lines = 0;
  for (const b of next.beats) {
    const was = before.get(b.id);
    if (was === undefined) {
      added += 1;
      lines += b.lines.length;
      continue;
    }
    if (canonical(was.beat) !== canonical(b.beat)) {
      changed += 1;
    }
    const said = new Set(was.lines.map((l) => l.text));
    lines += b.lines.filter((l) => !said.has(l.text)).length;
  }
  const removed = approved.beats.filter((b) => !ids.has(b.id)).length;
  return { changed, added, removed, lines };
}

/** JSON with every object's keys in order, so equal values read the same. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v as Record<string, unknown>).sort(([a], [b]) =>
            a < b ? -1 : a > b ? 1 : 0,
          ),
        )
      : v,
  );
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
