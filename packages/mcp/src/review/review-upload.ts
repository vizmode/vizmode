/**
 * A story the maintainer uploads to the gallery from their own
 * computer (review-ops.ts), read and checked before anything is made of
 * it. It is a story's public form (core's fork.ts), as a fork reads one
 * from elsewhere, with its narration and pictures inside: the same
 * format, checked by the same reader, and then checked again for what
 * an upload adds, since its assets go into the bucket every story's are
 * read from, by content key.
 *
 * - Every asset is one the story names (transferKeys), and every one it
 *   names is there.
 * - Narration is audio of a type a story plays, under a key of the shape
 *   core gives it, and its timing is the timing a line needs.
 * - A picture is the picture its key names: its bytes are the image its
 *   type says, and their digest is the key's.
 * - Nothing is larger than a story needs to be.
 *
 * What a story may say is review's, as for any story submitted.
 *
 * Pure: no Workers APIs, so its rules are tested under Node.
 */

import type { CategoryId } from "@vizmode/core/categories";
import { CATEGORY_IDS, isCategoryId } from "@vizmode/core/categories";
import type { ForkOrigin, PublicStory } from "@vizmode/core/hosted";
import {
  acceptImage,
  imageKey,
  readPublicStory,
  transferKeys,
} from "@vizmode/core/hosted";
import type { LicenseId } from "@vizmode/core/licenses";
import {
  CREDIT_LIMIT,
  LICENSE_IDS,
  creditOf,
  isLicenseId,
  readStoryLicense,
} from "@vizmode/core/licenses";

/**
 * What a curated story is published under unless the import says
 * otherwise: CC BY 4.0, credited to VizMode (PLAN.md).
 */
export const CURATED_LICENSE: LicenseId = "by";
export const CURATED_CREDIT = "VizMode";

/** The most bytes an upload's body may have, its assets in base64 inside. */
export const MAX_UPLOAD_BYTES = 32 * 1024 * 1024;

/** The most bytes one asset may have: a picture's limit, and ample for a line. */
export const MAX_ASSET_BYTES = 8 * 1024 * 1024;

/** The most assets one story may carry. */
export const MAX_ASSETS = 2000;

/** A gallery id, as share.ts's isPublicId reads one. */
const GALLERY_ID = /^[\w-]{1,64}$/;

/** A line's audio, as core keys it: `audio/` and 32 hex digits. */
const AUDIO_KEY = /^audio\/[0-9a-f]{32}$/;

/** What a line's audio may be: what ElevenLabs gives, and plain WAV. */
const AUDIO_TYPES: ReadonlySet<string> = new Set(["audio/mpeg", "audio/wav"]);

/** An upload, read: the story without its assets, and the assets apart. */
export interface Upload {
  readonly form: PublicStory;
  /**
   * Its shelf: the one the upload or its story names. Null only for an
   * import `into` a story that names none, which keeps the story's.
   */
  readonly category: CategoryId | null;
  /** Import it even if a story of the same title was imported before. */
  readonly again: boolean;
  /**
   * The curated story whose new revision it is, by gallery id
   * (review-ops.ts's importInto); null for a new story.
   */
  readonly into: string | null;
  /** Say what an import `into` would change, and change nothing. */
  readonly dryRun: boolean;
  /**
   * The license to publish it under, and the name to credit; each null
   * where the upload names none: CURATED_LICENSE and CURATED_CREDIT for
   * a new story, and what the story has for an import `into` it.
   */
  readonly license: LicenseId | null;
  readonly credit: string | null;
  /**
   * The story it was copied from, as the local session recorded it,
   * whose license it then follows; null for one made on its own.
   */
  readonly forkedFrom: Omit<ForkOrigin, "share"> | null;
  readonly assets: ReadonlyMap<
    string,
    { readonly type: string; readonly bytes: Uint8Array }
  >;
}

/** What is wrong with an upload, said for the maintainer. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UploadError";
  }
}

/**
 * The upload, read and checked, or an UploadError saying what is wrong
 * with it. `value` is the parsed body: `{"story", "category"?,
 * "again"?, "into"?, "dryRun"?, "license"?, "credit"?, "forkedFrom"?}`.
 * Into a curated story, only the category, license and credit the body
 * names change the story's; the story's own category is not read.
 */
export async function readUpload(value: unknown): Promise<Upload> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    fail('the body is {"story": <a story\'s public form>, "category"?: …}');
  }
  const body = value as Record<string, unknown>;
  let story: PublicStory;
  try {
    story = readPublicStory(body["story"]);
  } catch (err) {
    fail((err as Error).message);
  }
  const into = body["into"] ?? null;
  if (into !== null && (typeof into !== "string" || !GALLERY_ID.test(into))) {
    fail("into: the gallery id of a curated story");
  }
  const category =
    body["category"] ?? (into === null ? story.category : undefined) ?? null;
  if (category !== null && !isCategoryId(category)) {
    fail(`category: one of ${CATEGORY_IDS.join(", ")}`);
  }
  if (category === null && into === null) {
    fail(
      `category: one of ${CATEGORY_IDS.join(", ")}; the story has ${story.category === undefined ? "none" : JSON.stringify(story.category)}`,
    );
  }
  if ((story.title ?? "").trim() === "") {
    fail("the story has no title");
  }
  if ((story.description ?? "").trim() === "") {
    fail("the story has no description");
  }
  if (story.beats.length === 0) {
    fail("the story has no beats");
  }
  const silent = story.beats.flatMap((b) =>
    b.lines.filter((l) => l.audio === undefined).map((l) => `${b.id} ${l.id}`),
  );
  if (silent.length > 0) {
    fail(
      `gallery stories are voiced, and ${silent.length === 1 ? "this line has" : "these lines have"} no audio: ${silent.slice(0, 10).join(", ")}${silent.length > 10 ? "…" : ""}`,
    );
  }
  const given = Object.entries(story.assets ?? {});
  if (given.length > MAX_ASSETS) {
    fail(
      `${given.length} assets, more than the ${MAX_ASSETS} a story may carry`,
    );
  }
  const wanted = new Set(transferKeys(story));
  const assets = new Map<string, { type: string; bytes: Uint8Array }>();
  for (const [key, asset] of given) {
    if (!wanted.has(key)) {
      fail(`asset ${key}: the story names no such asset`);
    }
    const bytes = fromBase64(asset.data);
    if (bytes.length > MAX_ASSET_BYTES) {
      fail(`asset ${key}: ${bytes.length} bytes, more than ${MAX_ASSET_BYTES}`);
    }
    const why = await assetProblem(key, asset.type, bytes);
    if (why !== undefined) {
      fail(`asset ${key}: ${why}`);
    }
    assets.set(key, { type: asset.type, bytes });
  }
  const missing = [...wanted].filter((k) => !assets.has(k));
  if (missing.length > 0) {
    fail(
      `the story names assets it does not carry: ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? "…" : ""}`,
    );
  }
  const license = body["license"] ?? null;
  if (license !== null && !isLicenseId(license)) {
    fail(`license: one of ${LICENSE_IDS.join(", ")}`);
  }
  const credit =
    body["credit"] === undefined
      ? null
      : typeof body["credit"] === "string"
        ? creditOf(body["credit"])
        : null;
  if (body["credit"] !== undefined && credit === null) {
    fail(`credit: a name of 1 to ${CREDIT_LIMIT} characters`);
  }
  const { assets: _, license: __, ...form } = story;
  return {
    form,
    category,
    again: body["again"] === true,
    into,
    dryRun: body["dryRun"] === true,
    license,
    credit,
    forkedFrom: originOf(body["forkedFrom"]),
    assets,
  };
}

/** Where a local session says it was copied from, read as a fork records it. */
function originOf(value: unknown): Omit<ForkOrigin, "share"> | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    fail('forkedFrom: {"title"?, "gallery"?, "license"?}');
  }
  const o = value as Record<string, unknown>;
  const license =
    o["license"] === undefined ? undefined : readStoryLicense(o["license"]);
  if (o["license"] !== undefined && license === undefined) {
    fail("forkedFrom.license: a license as a fork records it");
  }
  return {
    ...(typeof o["title"] === "string" ? { title: o["title"] } : {}),
    ...(typeof o["gallery"] === "string" && /^[\w-]{1,64}$/.test(o["gallery"])
      ? { gallery: o["gallery"] }
      : {}),
    ...(license === undefined ? {} : { license }),
  };
}

function fail(why: string): never {
  throw new UploadError(why);
}

/** What is wrong with one asset, if anything, for its key's kind. */
async function assetProblem(
  key: string,
  type: string,
  bytes: Uint8Array,
): Promise<string | undefined> {
  if (key.endsWith(".json") && AUDIO_KEY.test(key.slice(0, -5))) {
    if (type !== "application/json") {
      return `a line's timing is application/json, not ${type}`;
    }
    return isAlignment(bytes) ? undefined : "not a line's timing";
  }
  if (AUDIO_KEY.test(key)) {
    return AUDIO_TYPES.has(type)
      ? undefined
      : `a line's audio is ${[...AUDIO_TYPES].join(" or ")}, not ${type}`;
  }
  const image = acceptImage(bytes);
  if ("error" in image) {
    return image.error;
  }
  if (image.type !== type) {
    return `it says it is ${type}, and it is ${image.type}`;
  }
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
  );
  const hex = [...digest].map((b) => b.toString(16).padStart(2, "0")).join("");
  return imageKey(hex, image.type) === key
    ? undefined
    : "its bytes are not the picture its key names";
}

/** Whether bytes are a line's timing: characters, with a start and end each. */
function isAlignment(bytes: Uint8Array): boolean {
  let value: unknown;
  try {
    value = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return false;
  }
  const a = value as { chars?: unknown; starts?: unknown; ends?: unknown };
  return (
    value !== null &&
    typeof value === "object" &&
    Array.isArray(a.chars) &&
    Array.isArray(a.starts) &&
    Array.isArray(a.ends) &&
    a.chars.length === a.starts.length &&
    a.chars.length === a.ends.length &&
    a.chars.every((c) => typeof c === "string") &&
    a.starts.every((n) => typeof n === "number" && Number.isFinite(n)) &&
    a.ends.every((n) => typeof n === "number" && Number.isFinite(n))
  );
}

/** Base64, as readPublicStory has checked it is, to bytes. */
function fromBase64(data: string): Uint8Array {
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
