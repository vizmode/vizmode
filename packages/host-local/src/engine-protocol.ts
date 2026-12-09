/**
 * What the local engine's process (engine-child.ts) and the host that
 * started it (child-engine.ts) say to each other over IPC.
 */

import { createHash } from "node:crypto";
import type {
  BeatEntry,
  EngineCalls,
  JobChapter,
  VideoOptions,
} from "@vizmode/core";
import type { ImageTable } from "@vizmode/scene";

/** Compiled modules by library version, then by name. */
export type Versions = Readonly<
  Record<number, Readonly<Record<string, string>>>
>;

/** What the parent asks. */
export type ChildRequest =
  | {
      readonly id: number;
      readonly op: "call";
      readonly key: string;
      /** Given the first time a key is asked of this process. */
      readonly versions?: Versions;
      readonly method: keyof EngineCalls;
      readonly job: unknown;
    }
  | {
      readonly id: number;
      readonly op: "video";
      readonly key: string;
      readonly versions?: Versions;
      readonly job: VideoRequest;
    }
  | {
      readonly id: number;
      readonly op: "frame" | "describe";
      readonly video: number;
      readonly k: number;
    }
  | {
      readonly id: number;
      readonly op: "sound";
      readonly video: number;
      readonly rate: number;
    }
  | {
      readonly id: number;
      readonly op: "block";
      readonly video: number;
      readonly from: number;
      readonly n: number;
    }
  | { readonly id: number; readonly op: "close"; readonly video: number }
  | { readonly id: number; readonly op: "warm" };

/** A story's video, as the parent describes it. */
export interface VideoRequest {
  readonly chapters: readonly JobChapter[];
  readonly beats: readonly BeatEntry[];
  readonly images: ImageTable;
  /** Each picture's data: URL by asset key. */
  readonly hrefs: Readonly<Record<string, string>>;
  readonly title?: string;
  readonly description?: string;
  readonly options: VideoOptions;
}

export type ChildAnswer =
  | { readonly id: number; readonly ok: true; readonly value: unknown }
  | { readonly id: number; readonly ok: false; readonly error: string };

/** How the process says it no longer has a set of versions, which the host sends again. */
export const MISSING = "no library versions here:";

/** A digest of a set of versions' code: what names it between the two processes. */
export function versionsKey(versions: Versions): string {
  const canonical = JSON.stringify(
    Object.entries(versions)
      .sort(([a], [b]) => Number(a) - Number(b))
      .map(([v, components]) => [
        Number(v),
        Object.entries(components).sort(([a], [b]) => (a < b ? -1 : 1)),
      ]),
  );
  return createHash("sha256").update(canonical).digest("hex").slice(0, 32);
}
