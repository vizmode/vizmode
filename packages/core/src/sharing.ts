/**
 * Sharing by link, as scene_share does it on a host that has links: the
 * hosted service, where a story and a series each have one page on the
 * site, which its owner shares or stops sharing (PLAN.md, "Sharing is a
 * tool the model may call when the person asks"). The host decides who
 * may change what (`Sharer`); this says the answer for the model.
 *
 * A local server has no links, so it has no Sharer and lists no
 * scene_share, as it gives no series link (`ToolOptions.seriesLink`).
 */

import type { Session } from "./session.ts";

/** Whose account a story is in, as the host says. */
export type AccountKind = "personal" | "work";

/** A story's or a series' link, and who it reaches. */
export interface LinkSharing {
  /** Its one page on the site: the link it is shared by. */
  readonly url: string;
  /** Whether anyone with the link may watch it. */
  readonly shared: boolean;
  /** Whether it is in the gallery, where anyone may watch what review approved. */
  readonly published: boolean;
  /**
   * A personal account, or a work account an organization's AI
   * connected, whose link reaches people outside the organization.
   */
  readonly account: AccountKind;
}

/** A story's sharing. */
export interface StorySharing extends LinkSharing {
  /** The code that plays it in a web page, while it is shared or published; null otherwise. */
  readonly embed: string | null;
}

/** A series' sharing. */
export interface SeriesSharing extends LinkSharing {
  /**
   * The session names of its stories that people with its link won't
   * see, since they are private, while the series is shared and not in
   * the gallery; empty otherwise.
   */
  readonly hidden: readonly string[];
}

/** Why the host refused: not the user's, or nothing in it to share. */
export type SharingRefusal = "unknown" | "empty";

/**
 * A host's sharing by link: reads it, or, with `shared`, turns the link
 * on or off and reads it after. The host checks the story or series is
 * the user's own, every call.
 */
export interface Sharer {
  /** The story this call is on. */
  story(
    session: Session,
    shared: boolean | undefined,
  ): Promise<StorySharing | SharingRefusal>;
  /** A series of the user's, by its id (SeriesInfo's). */
  series(
    id: string,
    shared: boolean | undefined,
  ): Promise<SeriesSharing | SharingRefusal>;
}

/** What a work account's link reaches, as the view's Share says it. */
const OUTSIDE = ", people outside the user's organization too";

/** A refusal for a story, written for the model. */
export function storyRefusal(refusal: SharingRefusal): string {
  return refusal === "empty"
    ? "shared: the story has no beats yet, so there is nothing to share; commit a beat first, then share it if the user still asks"
    : "session: this story is not one of the user's own, so it can't be shared; pass \"session\" with the name of one of theirs, which scene_open finds by its title";
}

/** A refusal for a series, written for the model. */
export function seriesRefusal(asked: string): string {
  return `series: no series of the user's is named "${asked.slice(0, 200)}"; scene_series lists them`;
}

/** The answer for a story's sharing, read or changed. */
export function storySharingText(
  title: string | undefined,
  s: StorySharing,
): string {
  const name = title === undefined ? "the story, untitled," : `"${title}"`;
  const where = s.shared
    ? `ok: ${name} is shared by link: anyone who has it can watch the story as it stands, with each beat added later, and copy it${s.account === "work" ? OUTSIDE : ""}.`
    : s.published
      ? `ok: ${name} is not shared by link, but it is in the gallery, where anyone can watch the version review approved.`
      : `ok: ${name} is not shared: only the user can open it.`;
  const link =
    s.shared || s.published
      ? `link: ${s.url}`
      : `link, which works for the user alone until it is shared: ${s.url}`;
  return [
    where,
    link,
    ...(s.embed === null ? [] : [`embed code, for a web page: ${s.embed}`]),
  ].join("\n");
}

/** The answer for a series' sharing, read or changed. */
export function seriesSharingText(title: string, s: SeriesSharing): string {
  const where = s.published
    ? `ok: the series "${title}" is in the gallery: anyone can find it, with its published stories.`
    : s.shared
      ? `ok: the series "${title}" is shared by link: anyone who has it can watch its shared stories${s.account === "work" ? OUTSIDE : ""}.`
      : `ok: the series "${title}" is not shared: only the user can open it.`;
  const link =
    s.shared || s.published
      ? `link: ${s.url}`
      : `link, which works for the user alone until it is shared: ${s.url}`;
  const hidden =
    s.hidden.length === 0
      ? []
      : [
          `${s.hidden.length === 1 ? "1 of its stories is" : `${s.hidden.length} of its stories are`} private, so people with the link won't see ${s.hidden.length === 1 ? "it" : "them"}: ${s.hidden.join(", ")}. Sharing the series shares none of its stories; if the user asks, scene_share with each one's "session" shares it.`,
        ];
  return [where, link, ...hidden, "A series has no embed code."].join("\n");
}
