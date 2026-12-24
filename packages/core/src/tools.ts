/**
 * The MCP tools: the same on every host. A host supplies the session
 * and the viewer's address; a host whose client renders MCP Apps adds
 * `scene_show`, the view in the conversation, and the view's own tools.
 */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { isDataName, isModuleName } from "@vizmode/scene/fold";
import {
  FILM_PRIMER,
  FILM_PRIMER_UNVOICED,
  FRAME_PRIMER,
  FROM_PRIMER,
  exportPrimer,
  feedbackPrimer,
  GET_PRIMER,
  GUIDE_PRIMER,
  GUIDE_PRIMER_UNVOICED,
  LIBRARY_PRIMER,
  NEW_PRIMER,
  PICTURE_PRIMER,
  PICTURE_PRIMER_DATA,
  SERIES_FIELD_PRIMER,
  SERIES_PRIMER,
  SHARE_PRIMER,
  SHARE_SERIES_PRIMER,
  SHARE_SHARED_PRIMER,
  SHOW_PRIMER,
  BEAT_PRIMER,
  BEAT_PRIMER_UNVOICED,
  CARRY_PRIMER,
  SEARCH_PRIMER,
  TOPIC_PRIMER,
  TRUST_PRIMER,
  manual,
  seriesChangePrimer,
  standardList,
} from "./primer.ts";
import type { ExportKind, FeedbackReach } from "./primer.ts";
import type { FeedbackSink, SessionStore, ViewerVoice } from "./host.ts";
import type {
  BeatEntry,
  Behind,
  DiscardResult,
  DraftBasis,
  DraftShown,
  DraftResult,
  FromDraft,
  SetDone,
  Session,
  ViewerEvent,
} from "./session.ts";
import {
  ESTIMATE_ERROR,
  STORY_SHEET,
  beatsStamp,
  playbackTimes,
  playedBeats,
  quotedLine,
  replyViews,
  savePrefs,
  sharedTransport,
} from "./session.ts";
import { CATEGORIES } from "./categories.ts";
import {
  STORY_DESCRIPTION_LIMIT,
  STORY_TITLE_LIMIT,
  withoutControls,
} from "./naming.ts";
import type { Carried } from "./fork.ts";
import { carriedLine, originLabel } from "./fork.ts";
import { beatText } from "./patch.ts";
import {
  GUIDE_PAGES,
  guidePage,
  guidePageFor,
  localGuide,
  listedPages,
  noPage,
  pagesNamed,
  quotedName,
  whichPage,
} from "./guides.ts";
import { searchAnswer } from "./catalog.ts";
import { SEARCH_MAX, searchGuides } from "./search.ts";
import { unvoicedText } from "./unvoiced.ts";
import { MAX_ARGUMENTS, MAX_PICTURE_ARGUMENTS } from "./arguments.ts";
import { MAX_IMAGE_BYTES, PICTURE_TOOL, pictureReach } from "./images.ts";
import { servedFromStore } from "./data.ts";
import { signature } from "./signature.ts";
import { base64 } from "./story.ts";
import { faultLine, recordFault, toModel } from "./faults.ts";
import { sourceHash } from "./library.ts";
import type { Region } from "./region.ts";
import { regionProblem } from "./region.ts";
import { seriesChange, seriesRead } from "./series.ts";
import type { Sharer } from "./sharing.ts";
import {
  seriesRefusal,
  seriesSharingText,
  storyRefusal,
  storySharingText,
} from "./sharing.ts";
import type { VideoFile, VideoProgress, VideoRequest } from "./video.ts";

/**
 * The key of scene_beat's result `_meta` that says, for a program, what
 * was committed: `{beat, session, viewer}`. Models are shown the text.
 */
export const BEAT_META = "vizmode.ai/beat";

/**
 * What the server tells the client about itself, on every host: what
 * VizMode is for and what each of its main tools gives, never an order
 * to call one (notebooks/hosting.md, 2026-12-10).
 */
export const SERVER_INSTRUCTIONS =
  "VizMode explains by drawing: a live, narrated, animated scene of the thing being explained, its parts and what they do, with labels, charts and equations in support. It suits an explanation that a picture would carry better than text, or a request to see something. The manual, scene_guide with no topic, gives the beat format and the components, and is what a first beat in a conversation is written from; each kind of visual has its own guide. scene_beat commits a beat or any change to the story's beats, or keeps a larger change as a draft the user does not see, with a picture of it. Where scene_show is available, it opens the view in which one reply's beats play, once per reply that commits beats. While a scene is open, scene_get reports what the user did in the viewer since it was last read.";

/**
 * The server's instructions where it voices nothing (`ToolOptions.unvoiced`):
 * the narration is shown as captions, and nothing promises a voice.
 */
export const SERVER_INSTRUCTIONS_UNVOICED =
  "VizMode explains by drawing: a live, animated scene of the thing being explained, its parts and what they do, with labels, charts and equations in support, and its narration shown as captions. It suits an explanation that a picture would carry better than text, or a request to see something. The manual, scene_guide with no topic, gives the beat format and the components, and is what a first beat in a conversation is written from; each kind of visual has its own guide. scene_beat commits a beat or any change to the story's beats, or keeps a larger change as a draft the user does not see, with a picture of it. Where scene_show is available, it opens the view in which one reply's beats play, once per reply that commits beats. While a scene is open, scene_get reports what the user did in the viewer since it was last read.";

/**
 * The most characters a text the model reads before calling a tool may
 * have: the server's instructions, a tool's description, a description
 * in a tool's input schema. Clients cut longer ones without saying so,
 * and the shortest cut known is OpenAI's, whose API refuses a function
 * description over 1,024 characters; Claude Code cuts at 4,096 (2,048
 * before v2.1.296), and ChatGPT asks for what matters most in the first
 * 512 characters of the instructions. This leaves a margin under the
 * shortest. What does not fit goes in the manual and the guides, which
 * scene_guide returns whole.
 */
export const DESCRIPTION_BUDGET = 900;

/** Where the hosted server's icons are: its own origin (see SERVER_ICONS). */
const ICONS = "https://mcp.vizmode.ai/icons";

/**
 * The server's icons, as MCP clients show beside its name: the brand's
 * MCP tile (brand/kit/upload), a dark tile for a dark theme and a light
 * one for a light theme. Clients that show icons must read PNG and
 * should read SVG, so each theme has both; the dark tile comes first,
 * as it reads on either ground for a client that ignores `theme`.
 *
 * The specification asks a client to check that an icon comes from the
 * server's own origin, so they are served by the hosted endpoint
 * (packages/mcp/scripts/build.ts), not the site. The URLs are the public
 * ones even for a local server, which has no address a client could
 * fetch from.
 */
export const SERVER_ICONS = (["dark", "light"] as const).flatMap((theme) => [
  {
    src: `${ICONS}/vizmode-mcp-icon-${theme}-96.png`,
    mimeType: "image/png",
    sizes: ["96x96"],
    theme,
  },
  {
    src: `${ICONS}/vizmode-mcp-icon-${theme}-48.png`,
    mimeType: "image/png",
    sizes: ["48x48"],
    theme,
  },
  {
    src: `${ICONS}/vizmode-mcp-icon-${theme}.svg`,
    mimeType: "image/svg+xml",
    sizes: ["any"],
    theme,
  },
]);

/**
 * What the server says of itself (its `serverInfo`), on every host: a
 * name for programs, a title for people, what it does, its site, and
 * its icons.
 */
export const SERVER_INFO = {
  name: "vizmode",
  title: "VizMode",
  version: "0.0.0",
  description:
    "An MCP app that gives AI a visual medium: explanations as live, narrated, animated scenes.",
  websiteUrl: "https://vizmode.ai",
  icons: SERVER_ICONS,
};

/** SERVER_INFO where the server voices nothing (`ToolOptions.unvoiced`). */
export const SERVER_INFO_UNVOICED = {
  ...SERVER_INFO,
  description:
    "An MCP app that gives AI a visual medium: explanations as live, animated scenes with captions.",
};

/** The MCP App resource scene_show opens, one view for each reply. */
export const APP_URI = "ui://vizmode/scene.html";

/** The MCP App type the view is (ext-apps' RESOURCE_MIME_TYPE). */
export const APP_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * Whether a client shows a scene's view in the conversation. Any MCP Apps
 * capability it advertises counts, whatever types it lists: the spec
 * renamed the view's type ("text/html+mcp" became APP_MIME_TYPE), and a
 * host that renders views but names the older type, or none, must still
 * get them, or the model is left with no way to show the scene. A client
 * that advertises nothing of MCP Apps (a command-line one) shows none,
 * unless its name is one known to render them (`renders`).
 */
export function clientViews(
  ui: { readonly mimeTypes?: unknown } | undefined,
  name?: string,
): boolean {
  return ui !== undefined || (name !== undefined && RENDERS_VIEWS.test(name));
}

/**
 * Whether a request's metadata says it comes from a host that renders
 * widgets as the OpenAI Apps SDK defines them, by the client-provided
 * fields such hosts send: Microsoft 365 Copilot's MCP Apps support table
 * lists `_meta["openai/userAgent"]` and `_meta["openai/locale"]` as sent,
 * and renders a tool's `_meta.ui.resourceUri` view, but its docs don't
 * say it advertises the MCP Apps capability clientViews reads.
 */
export function appsSdkHost(meta: unknown): boolean {
  if (meta === null || typeof meta !== "object") {
    return false;
  }
  const m = meta as Record<string, unknown>;
  return (
    typeof m["openai/userAgent"] === "string" ||
    typeof m["openai/locale"] === "string"
  );
}

/** Clients known to render MCP Apps views, by the name they give. */
const RENDERS_VIEWS =
  /^(claude[-. ]?ai|claude[-. ]?desktop|claudeai|anthropic\/claudeai)$/i;

/**
 * The session the tools work on, a way to reopen an earlier one, and a
 * way to start another: a restarted server starts a fresh session, a
 * resumed conversation reopens the one it was using, and a conversation
 * that moves on to a new subject starts a new story, empty or copied
 * from a shared one, keeping the one it was on.
 */
export interface Sessions {
  readonly current: Session;
  /** Makes an existing session current; null when there is none by that name. */
  open(id: string): Promise<Session | null>;
  /**
   * What scene_open's argument names among the person's own stories,
   * as the name `open` takes, or the refusal, written for the model
   * (find-story.ts). A host that finds the story before the call reaches
   * a session, as the hosted Worker does, leaves it out, and `open`
   * takes the argument as it came.
   */
  find?(
    asked: string,
  ): Promise<{ readonly id: string } | { readonly refusal: string }>;
  /**
   * Makes a new session current, empty, or copied from the story a
   * fork names (fork.ts), and keeps the one that was current as it is.
   * With `library`, the components and modules it names come from the
   * story the conversation was on, with what they import, as carried
   * (fork.ts's carryLibrary). Rejects with an Error written for the
   * model, naming the field, when the story cannot be copied or a name
   * is not the story's; nothing is made then.
   */
  start(fork?: ForkRequest, library?: readonly string[]): Promise<Started>;
}

/** A story scene_new made, and what `library` brought into it. */
export interface Started {
  readonly session: Session;
  readonly carried?: Omit<Carried, "sources">;
}

/** What scene_new asks to copy. */
export interface ForkRequest {
  /** The link the user pasted, or a bare id. */
  readonly from: string;
  /**
   * Whether the user said they trust the story's author, which a host
   * that would run the story's own components unsandboxed asks first.
   */
  readonly trust: boolean;
}

export interface ToolOptions {
  /** The address of the viewer for a session, pinned to a turn if given. */
  viewerUrl(session: string, beat?: string): string;
  /**
   * Whether the client shows the scene in the conversation, through
   * `scene_show`'s views. Asked at each commit, since a host learns it
   * only once the client has said what it renders.
   */
  viewsRender?(): boolean;
  /**
   * Where the user watches a story when nothing shows it to them by
   * itself: no view in the conversation, and no window the host opens
   * on their computer. The hosted service gives one to a client that
   * renders no views: the story's page, which opens for its owner alone
   * and follows the story as beats commit. Asked at each answer, as
   * `viewsRender` is; absent, or undefined, where the story shows itself.
   */
  storyLink?(session: string): string | undefined;
  /**
   * A series' page, for the person to hand on, where the host has one
   * (the hosted service's /series/<id>); absent where it has none.
   */
  seriesLink?(series: string): string | undefined;
  /**
   * Sharing by link, where the host has links (sharing.ts): the hosted
   * service's, which lists scene_share; absent locally, where a story
   * has no link, and the tool is not listed.
   */
  sharer?: Sharer;
  /**
   * Where scene_feedback's reports go: "developers" where they leave the
   * user's computer, as the hosted service's do, so the tool and the
   * manual offer one only when the user asks; "computer", the default,
   * where they stay until the user shares one.
   */
  feedbackReach?: FeedbackReach;
  /**
   * What scene_export makes, as `exportStory` can: "files", the
   * default, a page or a video at a path; "page", the page alone, as a
   * download, so the tool takes no format, path or video options.
   */
  exportKind?: ExportKind;
  /**
   * Whether this host voices nothing: no line's speech is asked for,
   * every line plays with its caption, and only narration a story
   * already has is heard. Its descriptions, manual and guides then
   * promise no voice (unvoiced.ts), and its readouts say nothing of
   * one. The hosted service's sandbox, `/sandbox`, is such a host
   * (notebooks/hosting.md, 2026-12-11).
   */
  unvoiced?: boolean;
  /**
   * Whether this host fetches pictures by https address: true, the
   * default; false where it fetches nothing from the web (no
   * Host.images), as the hosted service's sandbox, so scene_picture's
   * description offers data alone. The manual, guides and errors follow
   * the host itself (images.ts's pictureReach).
   */
  webPictures?: boolean;
  /**
   * Writes the story as a file the user can keep and share, when the
   * host can: a standalone web page or a video, at `path` or a place of
   * the host's choosing, or, on a host with no file system the user
   * reaches, as a download. A video takes `video`'s options, and
   * reports its progress there. Rejects with a message for the model
   * when it cannot.
   */
  exportStory?(
    session: Session,
    format: "html" | "video",
    path?: string,
    video?: VideoRequest,
  ): Promise<ExportedStory>;
}

/**
 * A story scene_export wrote out: to a file, or, on a host the user
 * reaches only through a browser, to a download alone.
 */
export interface ExportedStory {
  /** The file on the user's computer; absent when there is only `url`. */
  readonly file?: string;
  readonly bytes: number;
  /**
   * Where the user downloads it: while the host serves it, beside the
   * file, or the only place without one.
   */
  readonly url?: string;
  /** For a video, what is in it. */
  readonly video?: VideoFile;
}

/** One {"old", "new"} edit, to a component's source or a beat's JSON. */
const EDIT = z.object({
  old: z.string(),
  new: z.string(),
  all: z.boolean().optional(),
});

/**
 * One edit to a beat's JSON: an {"old", "new"} edit, which "step" keeps
 * to one step, or a step's removal. Loose, and "step" any number, so
 * that what is wrong with one reaches the session's own check, which
 * says how to write it, rather than vanishing or failing as "invalid".
 */
const BEAT_EDIT = z.union([
  z
    .object({
      old: z.string(),
      new: z.string(),
      all: z.boolean().optional(),
      step: z
        .number()
        .optional()
        .describe(
          "Match only in this step of the script, counted from 1; every step number of one call counts the steps as the beat stood before it.",
        ),
    })
    .loose(),
  z
    .object({
      step: z.number(),
      remove: z
        .literal(true)
        .describe("Takes this step out of the script, its comma with it."),
    })
    .loose(),
]);

/** Param values to draw at, every combination: {"st": [3.5, 3.8]}. */
const SWEEP = z
  .record(z.string(), z.array(z.union([z.number(), z.boolean()])))
  .optional();

/** Nodes to list every keyed part of, with where each is drawn. */
const PARTS = z.union([z.string(), z.array(z.string()).min(1)]).optional();

/** Pictures twice as large: a single one wider, a sheet two to a row. */
const LARGE = z
  .boolean()
  .optional()
  .describe(
    "true for larger pictures, to judge small text: a single picture 1600 wide, a contact sheet's two to a row.",
  );

/** What "region" says it takes. */
const REGION_PRIMER =
  'Only this part of the frame, enlarged to the picture\'s width, or with "at" or "sweep" to each tile\'s: [x0, y0, x1, y1] in the frame\'s units (16 by 9, 0,0 its middle, y up), [2, -1, 8, 3] for its right side. To read small text.';

/** Four numbers, as a region is written. */
const FOUR = z.tuple([z.number(), z.number(), z.number(), z.number()]);

/** A part of the frame to enlarge in a picture, or in each tile of a sheet. */
const REGION = FOUR.optional()
  .refine((r) => r === undefined || regionProblem(r) === undefined, {
    message:
      "region: [x0, y0, x1, y1] within the frame, x from -8 to 8 and y from -4.5 to 4.5, each right of and above the one before",
  })
  .describe(REGION_PRIMER);

/** What a beat's "story": {"pronounce"} says, where the host voices. */
const PRONOUNCE_PRIMER =
  'How the voice says words it would guess at, for the whole story: {"Vercingetorix": "ver-sin-jet-or-ix", "π": "pi", "-p": "dash p"}. The voice reads what you give it as written, and capitals as letters. Captions show the words as written; null drops an entry. For one occurrence, mark the line instead: <say ipa="ɑːn">an</say>. Code needs no entry to be read aloud: write --model, /fast, scene_beat or src/tools.ts as code.';

/** What it says where the host voices nothing: no voice reads it. */
const PRONOUNCE_PRIMER_UNVOICED =
  'How names, symbols and acronyms are said, kept with the story: {"π": "pi"}. Captions show the words as written, so it can be left out; null drops an entry.';

/**
 * A beat as Claude sends it, with what "pronounce" says as the host
 * voices. The shape is checked in full by the session.
 */
const beatInput = (pronounce: string) =>
  z
    .object({
      // Optional only so that a patch can leave it out: a beat with
      // neither is refused by the session's own check, which says what
      // to send.
      script: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe("The steps, in the order they happen."),
      library: z
        .record(
          z.string(),
          z.union([z.string(), z.object({ edits: z.array(EDIT) }), z.null()]),
        )
        .optional()
        .describe(
          'New or changed components: name to TypeScript source, or to {"edits": [{"old", "new"}]} to change a committed one in place, or, beside a draft\'s id, the draft\'s own; null drops one. A draft\'s components are its own until it commits.',
        ),
      reach: z
        .string()
        .optional()
        .describe(
          '"story", beside "library": what the call changes in a component reaches every beat that has it, each redrawn as if replaced and checked again, the call refused whole if one would fail. Without it, a change holds from this beat on. For a fix to a component; leave it out for a change the story shows.',
        ),
      data: z
        .record(z.string(), z.unknown())
        .optional()
        .describe(
          'JSON the components import, by name: {"coasts": [[-70.1, 41.2], …]}, read in a component as `import coasts from "data:coasts"`. Stored with the story, so send it once, and again only to change it; null removes it. Where the server runs on your computer, {"coasts": {"file": "/abs/coasts.json"}} reads a file instead.',
        ),
      params: z.record(z.string(), z.unknown()).optional(),
      scene: z
        .record(z.string(), z.unknown())
        .nullable()
        .optional()
        .describe(
          'Present only to open a new scene. Beside "replace", left out keeps the scene the replaced beat opened, and null drops it.',
        ),
      story: z
        .object({
          title: z
            .string()
            .optional()
            .describe(
              `A short name for the whole story, up to ${STORY_TITLE_LIMIT} characters; it titles the story's page.`,
            ),
          description: z
            .string()
            .optional()
            .describe(
              `A sentence on what it explains, up to ${STORY_DESCRIPTION_LIMIT} characters.`,
            ),
          category: z
            .string()
            .optional()
            .describe(
              `The shelf the story belongs on, set on the first beat as the title is, whether or not it is ever shared: ${CATEGORIES.map((c) => `${c.id} (${c.label})`).join(", ")}.`,
            ),
          poster: z
            .object({ beat: z.string().optional(), at: z.string().optional() })
            .loose()
            .optional(),
          pronounce: z
            .record(z.string(), z.string().nullable())
            .optional()
            .describe(pronounce),
          // A title, {"title", "description"} or null, as its description
          // says; any other value goes through to the beat's own check,
          // which says what it takes, where a schema could only say
          // "invalid".
          series: z.unknown().optional().describe(SERIES_FIELD_PRIMER),
        })
        .loose()
        .optional()
        .describe(
          "The story's name, a sentence on what it explains, its category, and its poster: the one moment that shows it best. The name titles its page.",
        ),
      id: z
        .string()
        .optional()
        .describe(
          'A new beat\'s name for good: a short slug, lowercase letters, digits and hyphens, as "fetch" or "memory-map". Every operation then names the beat by it. Without one, it is the next "bN".',
        ),
      replace: z
        .string()
        .optional()
        .describe(
          'A beat to put this one in place of, such as "fetch", to fix it: the whole beat, or "edits" to it. The beat keeps its id.',
        ),
      before: z
        .string()
        .optional()
        .describe(
          'With a beat: insert it in front of this one, such as "chip". With "move": where the moved beat goes. Leave out to add a beat after the latest.',
        ),
      remove: z
        .string()
        .optional()
        .describe(
          "Alone: take this beat out of the story; the beats after it are checked again.",
        ),
      move: z
        .string()
        .optional()
        .describe(
          'Move this beat, as committed, in front of the one "before" names, or without it to the end; the beats from the earlier place on are checked again.',
        ),
      undo: z
        .literal(true)
        .optional()
        .describe(
          "Alone: take back the latest change set committed, whole, bringing back what it replaced or removed, audio and all. Again takes back the one before.",
        ),
      beats: z
        .array(z.record(z.string(), z.unknown()))
        .optional()
        .describe(
          'Several operations committed as one: each a beat, or {"before"}, {"replace"}, {"remove"}, {"move"} or {"story"} as above. Ids name the beats as the story stood before the call; the whole set is checked and committed together or not at all, so changes valid only together go here.',
        ),
      edits: z
        .array(BEAT_EDIT)
        .optional()
        .describe(
          'With "replace", instead of "script": changes to that beat\'s JSON as committed, so only what changes is sent: [{"old": "\\"gap\\": 0.4", "new": "\\"gap\\": 0.8"}]. Applied in order; each "old" is exact text and must occur once, or give "all": true for every place, or "step": 6 to match only in step 6. {"step": 6, "remove": true} takes step 6 out. Steps count from 1, as the beat stood before the call. Spacing outside strings and the order of an object\'s keys are ignored. scene_get with "beat" shows the JSON. "library" and "story" may come too. Beside "draft" or "commit" and a draft\'s id, changes to that draft\'s beat as it now is.',
        ),
      draft: z
        .union([z.literal(true), z.string()])
        .optional()
        .describe(
          'true keeps this change instead of committing it: checked as a commit is, with a picture of where it ends, and invisible to the user. Its answer gives its id, "d3f9a2b", which scene_frame and scene_film draw. A draft\'s id with "edits" (and "library", "story", "params") revises it in place, or with "beats", a list sent again.',
        ),
      commit: z
        .string()
        .optional()
        .describe(
          'A draft\'s id, instead of a beat: commits exactly that draft, "edits" beside it changing it first; never send again edits it holds. A draft the story changed under since (a beat committed, replaced or removed) is checked again, and refused with the reasons if it no longer holds, or if the commit brings a warning the draft did not show.',
        ),
      discard: z
        .union([z.string(), z.array(z.string()).min(1)])
        .optional()
        .describe(
          "Alone: a draft's id, or a list of them, to drop drafts no longer wanted, such as one a rewrite replaced. The user never saw them, so nothing else changes, and the readout stops listing them.",
        ),
    })
    // Unknown keys go through to the beat's own check, which names them
    // and says what a beat has. Stripped here, they would vanish silently.
    .loose();

const BEAT_INPUT = beatInput(PRONOUNCE_PRIMER);
const BEAT_INPUT_UNVOICED = beatInput(PRONOUNCE_PRIMER_UNVOICED);

/** A draft's or still's pictures as `large` and `region` ask. */
function pictures(
  large: boolean | undefined,
  region: Region | undefined,
  width: number,
): { width: number; columns?: number; region?: Region } {
  return {
    width: large === true ? 1600 : width,
    ...(large === true ? { columns: 2 } : {}),
    ...(region === undefined ? {} : { region }),
  };
}

/** A word anchor, in the grammar a step's "at" uses. Never seconds. */
const WORD = z.string().min(1);

/**
 * Param values to draw with instead of the scene's own. The session
 * checks them against the scene's params, so an error can name the
 * param and what it takes, where a schema could only say "invalid".
 */
const PARAMS = z
  .record(z.string(), z.unknown())
  .optional()
  .describe(
    'Draw with these param values, as if the user had set them: {"yaw": 60}. A number, or true or false for a toggle. A clock given a number reads that many seconds at the moment drawn, to see where its motion has got to: {"t": 12}. Nothing is stored.',
  );

type Content =
  | { type: "text"; text: string }
  | { type: "image"; data: string; mimeType: string };

function text(t: string): Content {
  return { type: "text", text: t };
}

/**
 * What a draft was checked against, for its readout: calls sent
 * together may run after a rejection the author has not read yet, and
 * a draft that silently skips the rejected beat passes what will not
 * fit.
 */
function draftedAgainst(basis: DraftBasis): string {
  const where =
    basis.replacing !== undefined
      ? `in place of ${basis.replacing}${basis.after === null ? "" : `, after ${basis.after}`}`
      : basis.after === null
        ? "as the first beat"
        : `after ${basis.after}, the latest committed`;
  const lost =
    basis.lastRejected === true
      ? "; the latest scene_beat was rejected, so none of it is in the scene"
      : "";
  return `checked ${where}${lost}`;
}

/**
 * scene_beat's answer to `{"discard": …}` (#220): the drafts it dropped,
 * and those left, or why none was dropped.
 */
function discardAnswer(r: DiscardResult): {
  isError?: true;
  content: Content[];
} {
  if (!r.ok) {
    return {
      isError: true,
      content: [
        text(
          [
            "rejected; no draft was discarded. Fix these and resubmit:",
            ...r.errors.map((e) => `error: ${e}`),
          ].join("\n"),
        ),
      ],
    };
  }
  const one = r.discarded.length === 1;
  return {
    content: [
      text(
        `ok: discarded ${one ? "draft" : "drafts"} ${r.discarded.join(" · ")}. The story's beats are as they were, and the user saw nothing.\n${r.drafts === "" ? "The story has no draft now." : r.drafts}`,
      ),
    ],
  };
}

/** A draft's id, with the edits this call made to it, for a readout. */
function draftWhat(d: FromDraft): string {
  return d.edits === 0
    ? `draft ${d.id}`
    : `draft ${d.id}, with ${d.edits} ${d.edits === 1 ? "edit" : "edits"}`;
}

/** A draft's first line as a readout quotes it. */
function draftBegins(d: FromDraft): string {
  return d.line === undefined
    ? "which has no narration"
    : `which begins "${quotedLine(d.line)}"`;
}

/**
 * A commit's words for a beat that was a draft, with its first line, so
 * a commit of another beat than the one meant shows at once (#185), and
 * that it was checked again when the story changed under it.
 */
function committedDraftNote(d: FromDraft | undefined): string {
  if (d === undefined) {
    return "";
  }
  const again =
    d.since === undefined
      ? ""
      : ` ${d.since} since it was checked, so it was checked again over the story as it now is, and holds.`;
  return ` It is ${draftWhat(d)}, ${draftBegins(d)}.${again}`;
}

/**
 * A refused commit's words for its draft: what it now holds, and how to
 * fix it and commit it.
 */
function refusedDraftNote(d: FromDraft | undefined): string {
  if (d === undefined) {
    return "";
  }
  if (d.unchanged === true) {
    return ` Draft ${d.id}, ${draftBegins(d)}, is as it was: nothing this call sent was kept, so send all its "edits" and "library" again, fixed.`;
  }
  const since =
    d.since === undefined
      ? ""
      : ` ${d.since} since it was checked, so it was checked again over the story as it now is.`;
  const kept =
    d.edits === 0
      ? ""
      : ` It keeps this call's ${d.edits === 1 ? "edit" : `${d.edits} edits`}, so never send ${d.edits === 1 ? "it" : "them"} again.`;
  return ` Draft ${d.id}, ${draftBegins(d)}, was not committed.${since}${kept} Fix it with {"draft": "${d.id}", "edits": [...]} to see the fix, or {"commit": "${d.id}", "edits": [...]} to commit it.`;
}

/**
 * A replacement's words for where the story stands after it: every beat
 * and the latest, so a readout after one is never read as the story
 * ending at the beat replaced (#186).
 */
function storyNow(beats: readonly string[] | undefined): string {
  if (beats === undefined || beats.length === 0) {
    return "";
  }
  return beats.length === 1
    ? ` ${beats[0]} is the story's only beat.`
    : ` beats: ${beats.join(", ")}.`;
}

/**
 * The note that calls sent beside one wait behind it, so its answer is
 * the story before they run: a batch runs in an order its author cannot
 * see (#185, #186).
 */
function behindNote(r: Behind): string[] {
  const behind = r.behind ?? 0;
  if (behind === 0) {
    return [];
  }
  const one = behind === 1;
  return [
    `note: ${one ? "a scene_beat" : `${behind} scene_beat calls`} sent with this call ${one ? "was" : "were"} still waiting when it ended, and ${one ? "runs" : "run"} after it, in the order ${one ? "it" : "they"} arrived: this answer is the story before ${one ? "it" : "them"}`,
  ];
}

/**
 * The note on a draft that holds "story" fields: a draft stores nothing
 * of the story, so they are held with its beat, and stored when it
 * commits.
 */
function storyHeld(story: unknown, id: string | undefined): string[] {
  if (id === undefined || !isRecord(story)) {
    return [];
  }
  const fields = Object.keys(story).map((k) => `"${k}"`);
  if (fields.length === 0) {
    return [];
  }
  const one = fields.length === 1;
  return [
    `note: draft ${id} holds the story's ${fields.join(", ")}, which ${one ? "is" : "are"} stored when it commits; a beat sent whole instead keeps ${one ? "it" : "them"} only if it carries ${one ? "it" : "them"} again`,
  ];
}

/** Whether a value is a plain object. */
function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * The longest report scene_feedback keeps: pages of it, far past any
 * report a session has sent, so that no call stores or logs megabytes.
 */
export const FEEDBACK_MAX = 20_000;

/**
 * The longest text a view's event or diagnostic keeps, each field cut
 * to it: they are stored with the story and read back to Claude, and a
 * view is anyone's to call.
 */
export const VIEW_TEXT_MAX = 2_000;

export { MAX_ARGUMENTS, MAX_PICTURE_ARGUMENTS } from "./arguments.ts";

/**
 * Makes every tool registered on `server` from now on refuse a call
 * whose arguments are past MAX_ARGUMENTS, or scene_picture's past
 * MAX_PICTURE_ARGUMENTS, before it does anything, in words for the
 * model that name the limit, and, for a picture's data sent where it
 * does not fit, the tool that takes it. Register it before the tools,
 * after guardTools.
 */
export function boundArguments(server: McpServer): void {
  type Handler = (...args: unknown[]) => unknown;
  type Config = { inputSchema?: unknown } & Record<string, unknown>;
  const register = server.registerTool.bind(server) as unknown as (
    name: string,
    config: Config,
    handler: Handler,
  ) => unknown;
  const patched = (name: string, config: Config, handler: Handler) => {
    if (config.inputSchema === undefined) {
      // Called with no arguments to measure.
      return register(name, config, handler);
    }
    const picture = name === PICTURE_TOOL;
    const most = picture ? MAX_PICTURE_ARGUMENTS : MAX_ARGUMENTS;
    return register(name, config, (args: unknown, ...rest: unknown[]) => {
      const json = JSON.stringify(args) ?? "";
      const bytes = new TextEncoder().encode(json).length;
      if (bytes > most) {
        const past = `${name}: this call's arguments are ${kb(bytes)}, past the ${kb(most)} one call may carry, so nothing was done.`;
        // Most of it a beat's data: said how data that large goes in.
        const data = (args as { data?: unknown } | null)?.data;
        const dataBytes =
          data === undefined
            ? 0
            : new TextEncoder().encode(JSON.stringify(data) ?? "").length;
        return {
          isError: true,
          content: [
            text(
              picture
                ? `${past} A picture may be at most ${MAX_IMAGE_BYTES / (1024 * 1024)} MB: make it smaller.`
                : dataBytes > bytes / 2
                  ? `${past} Its "data" is ${kb(dataBytes)}: where the server runs on your computer, give it as {"file": "/abs/name.json"}, read from disk, up to ${MAX_IMAGE_BYTES / (1024 * 1024)} MB; otherwise send less of it, such as fewer points or rounded coordinates, or split it under several names over several beats.`
                  : /"data:image\//i.test(json)
                    ? `${past} A picture's data goes in with scene_picture, which takes one up to ${MAX_IMAGE_BYTES / (1024 * 1024)} MB under a name; then give that name as the Image's "src".`
                    : `${past} The largest beats made so far are under 20 KB: split the work over several beats, and keep each one's text, code and components short.`,
            ),
          ],
        };
      }
      return handler(args, ...rest);
    });
  };
  server.registerTool = patched as unknown as typeof server.registerTool;
}

/** A size in bytes as KB, or as MB past one. */
function kb(bytes: number): string {
  return bytes < 1024 * 1024
    ? `${Math.ceil(bytes / 1024)} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** How a draft is committed without sending it again. */
function commitDraft(id: string): string {
  return `Commit it: scene_beat {"commit": "${id}"}.`;
}

/** How a draft is fixed without sending it again. */
function fixDraft(id: string): string {
  return `Fix it without resending it: {"draft": "${id}", "edits": [...]} to this beat to see the fix, or {"commit": "${id}", "edits": [...]} to commit it.`;
}

/**
 * What a commit asks of the chat, where the story plays by itself:
 * nothing, since the scene says it all.
 */
const IN_CHAT =
  "In chat, write at most one short sentence, or nothing: no recap, no mention of drafts, viewers or links, no next steps.";

function image(png: Uint8Array): Content {
  return { type: "image", data: base64(png), mimeType: "image/png" };
}

/** scene_export's input where it writes files: a page or a video. */
const FILE_EXPORT_INPUT = z.object({
  format: z
    .enum(["html", "video"])
    .describe('"html" for a standalone web page, "video" for an MP4.'),
  path: z
    .string()
    .optional()
    .describe(
      "Where to write it: an absolute path to a new file. Defaults to a new temporary folder.",
    ),
  width: z
    .number()
    .optional()
    .describe(
      "video: the width in pixels, 1920 by default; the height follows the 16:9 frame.",
    ),
  fps: z.number().optional().describe("video: frames a second, 30 by default."),
  captions: z
    .enum(["soft", "burn", "off"])
    .optional()
    .describe(
      'video: "soft" (default) adds a captions track the player can turn on; "burn" draws them into the picture as the viewer does; "off" leaves them out.',
    ),
});

/**
 * A draft's answer: whether it would commit, where, its id and how to
 * fix and commit it, and its picture.
 */
function draftAnswer(
  s: Session,
  r: DraftResult,
  beat: { readonly story?: unknown; readonly replace?: string | undefined },
  unvoiced: boolean,
): { isError?: true; content: Content[] } {
  // What is carried, or an error naming a component, shows every
  // component's state; otherwise nothing is said of them.
  const components = componentsOn(s, r.ok ? [] : r.errors, true);
  const carried =
    components === undefined ? carriedNote(s.carried(), "carried") : "";
  const stated = components === undefined ? [] : [components];
  const d = r.draft;
  const kept = d !== undefined && d.unchanged !== true ? d.id : undefined;
  const name =
    d === undefined
      ? "the beat"
      : d.unchanged === true || d.edits === 0
        ? `draft ${d.id}`
        : `${draftWhat(d)},`;
  const against = r.basis === undefined ? "" : ` (${draftedAgainst(r.basis)})`;
  if (!r.ok && r.fault === true) {
    return { isError: true, content: [text(r.errors.join("\n"))] };
  }
  if (!r.ok) {
    return {
      isError: true,
      content: [
        text(
          [
            `${name} would be rejected${against}:${carried}`,
            ...r.errors.map((e) => `error: ${e}`),
            ...guideHints(r.errors, s),
            ...r.warnings.map((w) => `warning: ${w}`),
            ...(r.notes ?? []).map((n) => `note: ${n}`),
            ...stated,
            ...storyHeld(beat.story, kept),
            ...behindNote(r),
            // Kept, so a fix need not resend it; or its edits did not
            // apply, and nothing was kept.
            kept !== undefined
              ? `Draft ${kept} keeps it, errors and all. ${fixDraft(kept)}`
              : d !== undefined
                ? `Draft ${d.id} is as it was: nothing this call sent was kept, so send all its "edits" and "library" again, fixed.`
                : `Nothing was kept: send it again, fixed, with "draft": true.`,
          ].join("\n"),
        ),
      ],
    };
  }
  // Where it goes, as drafted: a revised draft goes where it did.
  const replacing = r.basis?.replacing ?? beat.replace;
  const ok = `${
    r.outline !== undefined
      ? `ok: ${name} would commit with no warnings, and leave the story as ${r.outline.join(", ")}.`
      : replacing === undefined
        ? `ok: ${name} would commit with no warnings${against}.`
        : `ok: ${name} would replace ${replacing} with no warnings, and the beats after it still work with it${against}.`
  }${kept === undefined ? "" : ` ${commitDraft(kept)}`}${carried}`;
  // How the voice says a line is nothing to a host that voices none.
  const end = `${
    r.spoken === undefined || unvoiced
      ? ""
      : `As the voice is sent each line that it says otherwise than written (code read aloud, <say> markup, the story's "pronounce"), or that holds numbers it reads as it judges, which "pronounce" can settle ({"1956": "nineteen fifty-six"}); captions as written:\n${r.spoken.map((l) => `  ${l}`).join("\n")}\n`
  }Its end:`;
  // Told, not warned: they never stop a beat or count as warnings.
  const notes = [
    ...(r.notes ?? []).map((n) => `note: ${n}`),
    ...storyHeld(beat.story, kept),
    ...behindNote(r),
  ];
  const plain = (r.spoken === undefined || unvoiced) && notes.length === 0;
  return {
    content: [
      text(
        r.warnings.length === 0
          ? `${ok}${plain && components === undefined ? " " : "\n"}${[...notes, ...stated].map((l) => `${l}\n`).join("")}${end}`
          : [
              `ok, but fix these before committing ${name}${against}:${carried}`,
              ...r.warnings.map((w) => `warning: ${w}`),
              ...notes,
              ...stated,
              ...(kept === undefined
                ? []
                : [
                    `${fixDraft(kept)} {"commit": "${kept}"} alone commits it as it is.`,
                  ]),
              end,
            ].join("\n"),
      ),
      image(r.png),
    ],
  };
}

export function registerTools(
  server: McpServer,
  sessions: Sessions,
  options: ToolOptions,
): void {
  const unvoiced = options.unvoiced === true;
  server.registerTool(
    "scene_beat",
    {
      title: "Write a beat",
      description: unvoiced ? BEAT_PRIMER_UNVOICED : BEAT_PRIMER,
      inputSchema: unvoiced ? BEAT_INPUT_UNVOICED : BEAT_INPUT,
      annotations: {
        title: "Write a beat",
        readOnlyHint: true,
        openWorldHint: true,
      },
    },
    async (args) => {
      if (args.discard !== undefined) {
        return discardAnswer(await sessions.current.discard(args));
      }
      if (args.draft !== undefined) {
        return draftAnswer(
          sessions.current,
          await sessions.current.draft(args, { width: 1024 }),
          args,
          unvoiced,
        );
      }
      const r = await sessions.current.submit(args);
      if (!r.ok && r.fault === true) {
        // VizMode failed, not the beat: nothing to fix in it.
        return { isError: true, content: [text(r.errors.join("\n"))] };
      }
      if (!r.ok) {
        const s = sessions.current;
        const components = componentsOn(s, r.errors);
        return {
          isError: true,
          content: [
            text(
              [
                `rejected; nothing was committed.${refusedDraftNote(r.draft)} Fix these and resubmit:${components === undefined ? carriedNote(s.carried(), "carried") : ""}`,
                ...r.errors.map((e) => `error: ${e}`),
                ...guideHints(r.errors, s),
                ...r.warnings.map((w) => `warning: ${w}`),
                ...(components === undefined ? [] : [components]),
                ...behindNote(r),
              ].join("\n"),
            ),
          ],
        };
      }
      // Committed: from here on, whatever fails, the answer says so.
      try {
        const id = sessions.current.record.id;
        const url = options.viewerUrl(id, r.beat);
        const committed = `${r.set === undefined ? `${committedWhat(r.beat, r.replaced, r.at)}${storyNow(r.replaced?.beats)}` : setWhat(r.set, r.at)}${committedDraftNote(r.draft)}${carriedNote(r.carried, "it took")}`;
        const link = options.storyLink?.(id);
        // Where views render, the beat plays in the view scene_show
        // opened. A reply that forgot to open one has its beats played
        // by the view above, so the note asks for one now, for the rest.
        // Where nothing shows the story by itself, the story's first
        // beat hands the model its page, to give the user once.
        const note =
          link === undefined
            ? `${committed}${options.viewsRender?.() === true ? " It plays in the view this reply's scene_show opened; if this reply has not called scene_show, call it now, before the next beat." : ""} The user is watching it play now, and it says everything. ${IN_CHAT}`
            : sessions.current.record.beats.length === 1 &&
                r.replaced === undefined &&
                r.set === undefined
              ? `${committed} ${NO_VIEW} In chat, write one short sentence that gives the user its link, once in this conversation, and nothing else: no recap of the scene or its narration, no mention of drafts, no list of next steps. ${PAGE_LINK}${link}`
              : `${committed} It plays on the story's page, at the link the user was given, and it says everything. ${IN_CHAT}`;
        const faults =
          r.set === undefined
            ? faultNote(r.beat, "committed", r.faults)
            : faultNote("the change", "stored", r.faults);
        const notes = [
          ...(r.set?.seams === undefined || r.set.seams.length === 0
            ? []
            : [
                "Read each join as the listener hears it; a line that leans on what is no longer before it is fixed in the next change set:",
                ...r.set.seams,
              ]),
          ...(r.notes ?? []).map((n) => `note: ${n}`),
          ...behindNote(r),
        ];
        return {
          content: [
            text(
              [
                `ok: ${note}`,
                ...faults,
                ...notes,
                ...r.warnings.map((w) => `warning: ${w}`),
                "",
                r.snapshot,
              ].join("\n"),
            ),
          ],
          // No structuredContent: a client that has one shows the model
          // it in place of the text (Claude Code, Codex, VS Code) or
          // beside it (ChatGPT), and the text is what a model reads
          // best. What a program needs is here, where no model looks
          // (notebooks/authoring.md, #174).
          _meta: { [BEAT_META]: { beat: r.beat, session: id, viewer: url } },
        };
      } catch (err) {
        return afterCommit(sessions.current, r.beat, "committed", err);
      }
    },
  );

  server.registerTool(
    "scene_get",
    {
      title: "Read the scene",
      description: GET_PRIMER,
      inputSchema: z.object({
        beat: z
          .string()
          .optional()
          .describe(
            'A committed beat, such as "fetch", or a draft by its id, "d3f9a2b": read its JSON as stored, which "edits" change, instead of the scene.',
          ),
      }),
      annotations: {
        title: "Read the scene",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ beat }) => {
      const s = sessions.current;
      if (beat !== undefined) {
        return committedBeat(s, beat);
      }
      // An empty story's readout comes before its first beat, so it
      // names everything a first beat may use.
      const empty = s.record.beats.length === 0;
      const out = await s.snapshot({ full: empty });
      return {
        content: [text(empty ? `${out}\n\n${EMPTY_HINT}` : out)],
      };
    },
  );

  server.registerTool(
    "scene_open",
    {
      title: OPEN_TITLE,
      description:
        "Opens one of the user's own stories, made in this conversation or any other, with its turns and components, so this conversation continues it. Name it by its session name (\"session: ...\" heads every scene readout), by any link to it the user gives, or by words from its title; words that fit several of the user's stories open none and list them, each with the session name to pass. Opening changes nothing in the story. A restarted server starts empty: if this conversation used VizMode before, reopening its story continues that scene rather than starting over. Another person's story can't be opened; scene_new with \"from\" copies one they shared.",
      inputSchema: z.object({
        session: z
          .string()
          .min(1)
          .describe(
            "The story: its session name, a link to it, or words from its title.",
          ),
      }),
      annotations: {
        title: OPEN_TITLE,
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ session: asked }) => {
      let id = asked;
      if (sessions.find !== undefined) {
        const found = await sessions.find(asked);
        if ("refusal" in found) {
          return { isError: true, content: [text(found.refusal)] };
        }
        id = found.id;
      }
      const s = await sessions.open(id);
      if (s === null) {
        return {
          isError: true,
          content: [
            text(
              `session: no story of the user's is named "${id.slice(0, 200)}"; pass a story's session name, a link to it, or words from its title`,
            ),
          ],
        };
      }
      // A story with beats shows nothing by itself here; one with none
      // gives its link with its first beat.
      const link =
        s.record.beats.length === 0
          ? undefined
          : options.storyLink?.(s.record.id);
      const where =
        link === undefined
          ? ""
          : ` ${NO_VIEW} Unless you gave the user this story's link earlier in this conversation, give it to them now in one short sentence. ${PAGE_LINK}${link}`;
      return {
        content: [
          text(
            `reopened: ${s.record.beats.length} turns${s.record.title === undefined ? "" : ` of "${s.record.title}"`}. New turns continue this scene.${where}\n\n${await s.snapshot({ full: true })}`,
          ),
        ],
      };
    },
  );

  server.registerTool(
    "scene_new",
    {
      title: "Start a new story",
      description: NEW_PRIMER,
      inputSchema: z.object({
        from: z.string().min(1).optional().describe(FROM_PRIMER),
        trust: z.boolean().optional().describe(TRUST_PRIMER),
        library: z
          .array(z.string().min(1))
          .max(100)
          .optional()
          .describe(CARRY_PRIMER),
      }),
      annotations: {
        title: "Start a new story",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ from, trust, library }) => {
      let s: Session;
      let carried: Started["carried"];
      try {
        ({ session: s, carried } = await sessions.start(
          from === undefined ? undefined : { from, trust: trust === true },
          library === undefined || library.length === 0 ? undefined : library,
        ));
      } catch (err) {
        return {
          isError: true,
          content: [
            text(toModel(err, "starting a new story", sessions.current.host)),
          ],
        };
      }
      // Made: from here on, whatever fails, the answer says so.
      try {
        const origin = s.record.forkedFrom;
        const beats = s.record.beats;
        const what =
          origin === undefined
            ? carried === undefined
              ? "ok: a new story, empty, with no components of its own. Name it on its first beat."
              : `ok: a new story, empty, with ${carriedLine(carried)} Name it on its first beat.`
            : `ok: a new story, copied from ${originLabel(origin)}: ${beats.length} ${beats.length === 1 ? "beat" : "beats"} with their components and narration, now the user's own; the original does not change. To change a beat, send "replace": "${beats[0]?.id ?? "b1"}" with "edits" to its JSON, which scene_get with "beat" shows, or the whole beat; to go on, add beats after ${beats.at(-1)?.id ?? "the latest"}.`;
        const brought =
          origin === undefined || carried === undefined
            ? ""
            : ` It also has ${carriedLine(carried)}`;
        const kept =
          " The story this conversation was on is kept as it was: scene_open reopens it by its session name.";
        // A copy has beats already, so its link comes now rather than
        // with a first beat; an empty story's comes with its first.
        const link =
          beats.length === 0 ? undefined : options.storyLink?.(s.record.id);
        const where =
          options.viewsRender?.() === true
            ? " Call scene_show before this story's first beat in this reply, even if this reply called it already: each view shows one story, and earlier views keep showing theirs."
            : link === undefined
              ? ""
              : ` ${NO_VIEW} Give the user its link now in one short sentence. ${PAGE_LINK}${link}`;
        return {
          content: [
            text(
              `${what}${brought}${kept}${where}${carried === undefined ? "" : `\n${s.componentStates()}`}\n\n${await s.snapshot({ full: true })}`,
            ),
          ],
        };
      } catch (err) {
        recordFault(
          s.host,
          faultLine(`fault in ${s.record.id}: scene_new's answer`, err),
        );
        return {
          content: [
            text(
              `ok: a new story is made, and this conversation is on it, but its answer could not be built, a fault in VizMode. Do not call scene_new again; scene_get reads the story.\n\nsession: ${s.record.id}`,
            ),
          ],
        };
      }
    },
  );

  /** The story the conversation is on, as the series tools take it. */
  const seriesStory = (s: Session) => ({
    id: s.record.id,
    beats: s.record.beats.length,
    title: s.record.title,
  });

  server.registerTool(
    "scene_series",
    {
      title: "List the user's series",
      description: SERIES_PRIMER,
      inputSchema: z.object({
        series: z
          .string()
          .optional()
          .describe(
            "A series of the user's, by its title or id, to list its stories. Leave it out to list the series.",
          ),
      }),
      annotations: {
        title: "List the user's series",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async (ask) => {
      const s = sessions.current;
      try {
        const r = await seriesRead(s.host.series, seriesStory(s), ask, (id) =>
          options.seriesLink?.(id),
        );
        return {
          ...(r.error === true ? { isError: true } : {}),
          content: [text(r.text)],
        };
      } catch (err) {
        return {
          isError: true,
          content: [text(toModel(err, "reading the user's series", s.host))],
        };
      }
    },
  );

  server.registerTool(
    "scene_series_change",
    {
      title: "Change a series",
      description: seriesChangePrimer(options.sharer !== undefined),
      inputSchema: z
        .object({
          series: z
            .string()
            .optional()
            .describe("The series to change, by its title or id."),
          title: z.string().optional().describe("A new title for the series."),
          description: z
            .string()
            .optional()
            .describe(
              'A sentence or two on what the whole series covers; "" for none.',
            ),
          order: z
            .array(z.string().min(1))
            .max(100)
            .optional()
            .describe(
              "Every story of the series by its session name, each once, in the new order.",
            ),
        })
        // "add" and "remove" reach the handler, which says where they went.
        .loose(),
      annotations: {
        title: "Change a series",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async (ask) => {
      const s = sessions.current;
      if ("add" in ask || "remove" in ask) {
        return {
          isError: true,
          content: [
            text(
              'add, remove: a story joins or leaves a series with its own "story" field, sent to scene_beat alone or with a beat: {"story": {"series": "Title"}} puts it at that series\' end, making the series if none has the title, and {"story": {"series": null}} takes it out. This tool changes a series\' title, description and order.',
            ),
          ],
        };
      }
      try {
        const r = await seriesChange(s.host.series, seriesStory(s), ask);
        return {
          ...(r.error === true ? { isError: true } : {}),
          content: [text(r.text)],
        };
      } catch (err) {
        return {
          isError: true,
          content: [text(toModel(err, "working on the user's series", s.host))],
        };
      }
    },
  );

  const sharer = options.sharer;
  if (sharer !== undefined) {
    server.registerTool(
      "scene_share",
      {
        title: SHARE_TITLE,
        description: SHARE_PRIMER,
        inputSchema: z.object({
          shared: z.boolean().optional().describe(SHARE_SHARED_PRIMER),
          series: z.string().min(1).optional().describe(SHARE_SERIES_PRIMER),
        }),
        annotations: {
          title: SHARE_TITLE,
          readOnlyHint: false,
          // Stopping is undone by sharing again: the link is the same.
          destructiveHint: false,
          idempotentHint: true,
          // It changes a setting in VizMode's own store and reaches no
          // one else: what sharing exposes, the description says.
          openWorldHint: false,
        },
      },
      async ({ shared, series }) => {
        const s = sessions.current;
        try {
          if (series !== undefined) {
            const held =
              (await s.host.series?.find(withoutControls(series).trim())) ??
              null;
            if (held === null) {
              return { isError: true, content: [text(seriesRefusal(series))] };
            }
            const r = await sharer.series(held.id, shared);
            return typeof r === "string"
              ? { isError: true, content: [text(seriesRefusal(series))] }
              : { content: [text(seriesSharingText(held.title, r))] };
          }
          const r = await sharer.story(s, shared);
          return typeof r === "string"
            ? { isError: true, content: [text(storyRefusal(r))] }
            : { content: [text(storySharingText(s.record.title, r))] };
        } catch (err) {
          return {
            isError: true,
            content: [text(toModel(err, "sharing by link", s.host))],
          };
        }
      },
    );
  }

  server.registerTool(
    "scene_frame",
    {
      title: "Draw a moment of the scene",
      description: FRAME_PRIMER,
      inputSchema: z.object({
        beat: z
          .string()
          .optional()
          .describe(
            'A beat, such as "fetch", or a draft\'s id, such as "d3f9a2b", to draw the beat it writes as it would commit now. Defaults to the latest.',
          ),
        step: z
          .number()
          .int()
          .positive()
          .optional()
          .describe("Show the state after this step, counted from 1."),
        at: z
          .union([WORD, z.array(WORD).min(1)])
          .optional()
          .describe(
            'Show the picture as this word of the beat\'s narration begins: "spiral", "spiral#2", "l2:spiral", "start" or "end". Instead of step. A list of up to 11 draws a sheet of the beat as each begins, then its end, to see its middle at once: ["opens", "l2:cut"].',
          ),
        params: PARAMS,
        sweep: SWEEP.describe(
          'Draw the moment at each of these param values, as one contact sheet: {"k": [3, 7, 12]}. Several params give every combination, up to 24 pictures.',
        ),
        parts: PARTS.describe(
          'List every keyed element these nodes draw at the moment shown, each with the middle and size of what it draws (and depth, for 3D), and their anchors: "helix" or ["helix", "cell"]. To see which part of a turning drawing is where.',
        ),
        large: LARGE,
        region: REGION,
      }),
      annotations: {
        title: "Draw a moment of the scene",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ beat, step, at, params, sweep, parts, large, region }) => {
      try {
        const asked = pictures(large, region, 1024);
        const still = await sessions.current.frame({
          // One picture at the view's width; a sheet at its own.
          ...(sweep === undefined
            ? asked
            : {
                sweep,
                ...(asked.columns === undefined
                  ? {}
                  : { columns: asked.columns }),
                // Each tile shows the region asked for, enlarged.
                ...(asked.region === undefined ? {} : { region: asked.region }),
              }),
          ...(beat === undefined ? {} : { beat }),
          ...(step === undefined ? {} : { step }),
          ...(at === undefined ? {} : { at }),
          ...(params === undefined ? {} : { params }),
          ...(parts === undefined ? {} : { parts: [parts].flat() }),
        });
        return {
          content: [
            text(
              [
                `${still.label}.`,
                ...drawnLines(still),
                ...(still.warnings ?? []).map((w) => `warning: ${w}`),
                ...(still.parts === undefined ? [] : [still.parts]),
              ].join("\n"),
            ),
            image(still.png),
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            text(toModel(err, "drawing the frame", sessions.current.host)),
          ],
        };
      }
    },
  );

  server.registerTool(
    "scene_film",
    {
      title: "Film a beat",
      description: unvoiced ? FILM_PRIMER_UNVOICED : FILM_PRIMER,
      inputSchema: z.object({
        beat: z
          .string()
          .optional()
          .describe(
            'A beat, such as "fetch", or a draft\'s id, such as "d3f9a2b", to draw the beat it writes as it would commit now. Defaults to the latest.',
          ),
        frames: z
          .number()
          .int()
          .min(2)
          .max(24)
          .optional()
          .describe("How many frames, spread evenly. Defaults to 8."),
        from: WORD.optional().describe(
          'Begin the film at this word ("chirp", "l3:chirp"). Defaults to the beat\'s start. With "story", the first beat to draw.',
        ),
        to: WORD.optional().describe(
          'End it at this word. Defaults to the beat\'s end. With "story", the last beat.',
        ),
        story: z
          .boolean()
          .optional()
          .describe(
            `true to draw the whole story instead, to review it: each beat's end in order, ${STORY_SHEET} to a sheet (${STORY_SHEET / 2} with "large"), with each beat's lines beside it.`,
          ),
        cut: z
          .boolean()
          .optional()
          .describe(
            "true to begin with the scene cut into a beat that opens a scene, as the story plays straight through: a fade, or a zoom through a node.",
          ),
        params: PARAMS,
        large: LARGE,
      }),
      annotations: {
        title: "Film a beat",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ beat, frames, from, to, cut, params, large, story }) => {
      if (story === true) {
        return storySheetAnswer(sessions.current, {
          beat,
          frames,
          from,
          to,
          cut,
          params,
          large,
        });
      }
      try {
        const film = await sessions.current.film({
          ...(large === true ? { columns: 2 } : {}),
          ...(cut === true ? { mode: "sequence" as const } : {}),
          ...(beat === undefined ? {} : { beat }),
          ...(frames === undefined ? {} : { frames }),
          ...(from === undefined ? {} : { from }),
          ...(to === undefined ? {} : { to }),
          ...(params === undefined ? {} : { params }),
        });
        // Where nothing is voiced, a line plays its caption by the
        // estimate, and no audio is to come.
        const timing = film.spoken
          ? "timed by its narration audio"
          : unvoiced
            ? "timed as its captions play"
            : `timed by an estimate, since some of its narration has no audio yet (${ESTIMATE_ERROR})`;
        return {
          content: [
            text(
              [
                `${film.beat}: ${film.times.length} frames from ${film.times[0]!.toFixed(2)} to ${film.times.at(-1)!.toFixed(2)} s of ${film.duration.toFixed(2)} s, ${timing}.${film.opens === undefined ? "" : ` The frame is empty before its first entrance, so the film starts where that shows; "from": "start" films from 0.`}`,
                ...drawnLines(film),
              ].join("\n"),
            ),
            image(film.png),
          ],
        };
      } catch (err) {
        return {
          isError: true,
          content: [
            text(toModel(err, "drawing the film", sessions.current.host)),
          ],
        };
      }
    },
  );

  server.registerTool(
    "scene_library",
    {
      title: "List the components",
      description: LIBRARY_PRIMER,
      inputSchema: z.object({
        assets: z
          .string()
          .min(1)
          .max(200)
          .optional()
          .describe(
            'Finds assets: an animal or plant by its name or kind, "octopus", "birds of prey", "oak", and the figures an Anatomy draws by what they show, "left femur side view", "heart chambers", "knee". A few come back, best first, each with its name, the component that draws it, views, sides and parts.',
          ),
        name: z
          .string()
          .optional()
          .describe(
            "One component: your own one's TypeScript source, or a standard one's full props.",
          ),
        names: z
          .array(z.string())
          .optional()
          .describe(
            'Several at once, each answered as "name" answers it: ["Box", "Arrow", "Gear"].',
          ),
        props: z
          .boolean()
          .optional()
          .describe(
            "With name or names: each component's props alone, without what it is, and your own ones' props in place of their source.",
          ),
        lines: z
          .tuple([z.number().int().min(1), z.number().int().min(1)])
          .optional()
          .describe(
            "With name, of your own component: only those lines of its source, numbered, [40, 90].",
          ),
        find: z
          .string()
          .min(1)
          .optional()
          .describe(
            "With name, of your own component: only the lines of its source holding this text, numbered, each with the line either side.",
          ),
      }),
      annotations: {
        title: "List the components",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ assets, name, names, props, lines, find }) => {
      const s = sessions.current;
      if (assets !== undefined) {
        if ([name, names, props, lines, find].some((v) => v !== undefined)) {
          return {
            isError: true,
            content: [
              text(
                '"assets" searches the assets alone: send it without "name", "names", "props", "lines" or "find"',
              ),
            ],
          };
        }
        const catalog = s.host.catalog;
        if (catalog === undefined) {
          return {
            isError: true,
            content: [text("this server keeps no catalog of assets to search")],
          };
        }
        try {
          const found = await catalog.search(assets);
          return { content: [text(searchAnswer(assets, found))] };
        } catch (err) {
          return {
            isError: true,
            content: [
              text(
                `the catalog could not be searched (${(err as Error).message}); try again`,
              ),
            ],
          };
        }
      }
      const own = s.record.libraries[s.libraryVersion - 1]?.sources ?? {};
      const lib = s.library();
      // The source edits go to: carried, as scene_new brought it, or
      // else the latest beat's.
      const carriedSource = (n: string) =>
        `${n} is carried from the story before; the next commit takes it, and edits go to it:`;
      if (lines !== undefined || find !== undefined) {
        const src = name === undefined ? undefined : s.currentSource(name);
        if (src === undefined || names !== undefined) {
          return {
            isError: true,
            content: [
              text(
                `"lines" and "find" read part of one of your own components' source: give its "name" alone${Object.keys(own).length === 0 ? "; this story has none" : `, one of ${Object.keys(own).join(", ")}`}`,
              ),
            ],
          };
        }
        return {
          content: [
            ...(src.carried ? [text(carriedSource(name!))] : []),
            text(sourcePart(name!, src.source, lines, find)),
          ],
        };
      }
      const asked = [...(name === undefined ? [] : [name]), ...(names ?? [])];
      const alone =
        name !== undefined && names === undefined && props !== true
          ? s.currentSource(name)
          : undefined;
      // The data a component imports, by name, size and mark, never
      // its JSON.
      const imports = (n: string): string => {
        const data = s.dataImports(n);
        return data.length === 0
          ? ""
          : `${n} imports data: ${data.join(" · ")}`;
      };
      if (alone !== undefined) {
        const data = imports(name!);
        return {
          content: [
            ...(alone.carried ? [text(carriedSource(name!))] : []),
            ...(data === "" ? [] : [text(data)]),
            text(alone.source),
          ],
        };
      }
      if (asked.length > 0) {
        const one = (n: string): string | undefined => {
          const src = s.currentSource(n);
          const comp = lib.get(n) ?? s.library(0).get(n);
          if (src !== undefined && (props !== true || comp === undefined)) {
            const head = src.carried
              ? `${carriedSource(n)}\n`
              : asked.length === 1
                ? ""
                : `${n}, its source:\n`;
            const data = imports(n);
            return `${head}${data === "" ? "" : `${data}\n`}${src.source}`;
          }
          if (comp === undefined) {
            return undefined;
          }
          return props === true
            ? signature(n, comp, false)
            : `${signature(n, comp)}\n(a standard component; its source is not part of the session)`;
        };
        const answers = [...new Set(asked)].map((n) => ({ n, a: one(n) }));
        return {
          ...(answers.every((x) => x.a === undefined) ? { isError: true } : {}),
          content: [
            text(
              answers
                .map(({ n, a }) => a ?? `no component "${n}"`)
                .join(props === true ? "\n" : "\n\n"),
            ),
          ],
        };
      }
      // One line each: a list of names to choose from, not their docs;
      // the drawings ready by name are one line, found by "assets".
      const first = (c: { readonly describe?: string }) =>
        (c.describe ?? "").split(/(?<=\.)\s/)[0] ?? "";
      const listed = [
        'Components, one a line, and one line for all that draw a thing by its name. scene_library {"names": ["Box", "Arrow"]} gives their full props ("props": true, the props alone), and "name" your own one\'s source, or part of it with "lines": [40, 90] or "find": "text"; the guide named covers each.',
        ...standardList(lib, (n) => own[n] !== undefined),
        ...[...lib]
          .filter(([n, c]) => c.aliasOf === undefined && own[n] !== undefined)
          .map(([n, c]) => {
            const src = own[n]!;
            const data = s.dataImports(n);
            return `own  ${n}: ${first(c)} ${sourceHash(src)} (${src.split("\n").length} lines)${data.length === 0 ? "" : ` · imports data: ${data.join(", ")}`}`;
          }),
        ...Object.keys(own)
          .filter(isModuleName)
          .map((n) => `module  ${n}  (import from "./${n}")`),
        ...Object.keys(own)
          .filter(isDataName)
          .map((n) => `data  ${n.slice("data:".length)}  (import from "${n}")`),
      ];
      return { content: [text(listed.join("\n"))] };
    },
  );

  server.registerTool(
    "scene_guide",
    {
      title: "Read the manual and guides",
      description: unvoiced ? GUIDE_PRIMER_UNVOICED : GUIDE_PRIMER,
      inputSchema: z.object({
        // A part's own name, as the contents print it, and a page's
        // former name are answered as the page. The schema lists the
        // guides and the pages the contents describe; a page of drawings,
        // as search names it, is taken by its name, checked below.
        topic: z
          .preprocess(
            (v, ctx) => {
              const pages = typeof v === "string" ? pagesNamed(v) : [];
              if (pages.length > 1) {
                ctx.addIssue({
                  code: "custom",
                  message: whichPage(String(v), pages),
                });
                return z.NEVER;
              }
              return pages[0] ?? v;
            },
            z.union([
              z.enum(listedPages() as [string, ...string[]]),
              z.string(),
            ]),
          )
          .optional()
          .describe(TOPIC_PRIMER),
        search: z
          .string()
          .trim()
          .min(1, "search for a few words, or a component's name")
          .max(
            SEARCH_MAX,
            `a search is at most ${SEARCH_MAX} characters: a few words for what you need`,
          )
          .optional()
          .describe(SEARCH_PRIMER),
      }),
      annotations: {
        title: "Read the manual and guides",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    ({ topic, search }) => {
      const s = sessions.current;
      if (topic !== undefined && search !== undefined) {
        return {
          isError: true,
          content: [
            text(
              `give "topic" or "search", not both: {"topic": "${quotedName(topic)}"} reads that page whole, and {"search": "${search}"} finds the sections that answer it across the manual and every guide`,
            ),
          ],
        };
      }
      if (topic !== undefined && !GUIDE_PAGES.includes(topic)) {
        return { isError: true, content: [text(noPage(topic))] };
      }
      s.host.log?.(
        `guide ${s.record.id}: ${search === undefined ? (topic ?? "manual") : `search "${search}"`}`,
      );
      // The manual is the same for every session: the standard
      // components, version 0, and no session's own; search reads it
      // and the same components.
      const theManual = (): string =>
        manual(
          s.library(0),
          options.feedbackReach ?? "computer",
          options.sharer !== undefined,
        );
      const page = localGuide(
        search !== undefined
          ? searchGuides(search, theManual(), s.library(0))
          : topic === undefined
            ? theManual()
            : guidePage(topic, s.library()),
        pictureReach(s.host),
      );
      return { content: [text(unvoiced ? unvoicedText(page) : page)] };
    },
  );

  server.registerTool(
    "scene_feedback",
    {
      title: "Report a problem or a missing capability",
      description: feedbackPrimer(options.feedbackReach ?? "computer"),
      inputSchema: z.object({
        message: z
          .string()
          .min(1)
          .max(
            FEEDBACK_MAX,
            `a report is at most ${FEEDBACK_MAX} characters; say the essentials, and send a second report for the rest`,
          ),
      }),
      annotations: {
        title: "Report a problem or a missing capability",
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: false,
      },
    },
    async ({ message }) => {
      const host = sessions.current.host;
      const entry = {
        session: sessions.current.record.id,
        beat: sessions.current.record.beats.at(-1)?.id ?? "",
        message,
        at: new Date().toISOString(),
      };
      await host.store.appendEvent({
        kind: "feedback",
        beat: entry.beat,
        message,
        at: entry.at,
      });
      // A host that keeps reports keeps their words; its log says only
      // that one came, so clearing the report leaves no copy behind.
      host.log?.(
        host.feedback === undefined
          ? `feedback ${entry.session}: ${message.replace(/\s+/g, " ")}`
          : `feedback ${entry.session} filed`,
      );
      let kept: Awaited<ReturnType<FeedbackSink["record"]>> | undefined;
      try {
        kept = await host.feedback?.record(entry);
      } catch (err) {
        recordFault(
          host,
          faultLine(`fault in ${entry.session}: feedback`, err),
        );
        return {
          isError: true,
          content: [
            text(
              "the report could not be kept, a fault in VizMode: send it once more, later; if it fails again, tell the user, who can file it at https://github.com/vizmode/vizmode/issues",
            ),
          ],
        };
      }
      // Say plainly where it went: a report kept on the user's computer
      // reaches no one unless they share it.
      return {
        content: [
          text(
            kept?.reachesDevelopers === true
              ? `thank you: it is kept ${kept.where}`
              : `thank you: it is saved on this computer${kept === undefined ? "" : `, in ${kept.where}`}, and VizMode's developers see it only if the user shares it. Offer to draft it as an issue at https://github.com/vizmode/vizmode/issues for the user to file; file nothing without their word.`,
          ),
        ],
      };
    },
  );

  server.registerTool(
    "scene_export",
    {
      title: "Export the story",
      description: exportPrimer(options.exportKind ?? "files", unvoiced),
      // Where only the page is made, the tool takes nothing. An older
      // client's "format" or "path" still reaches exportStory, which
      // says what the host does instead, where a schema would refuse
      // them in words that say nothing of it.
      inputSchema: (options.exportKind === "page"
        ? z.object({}).loose()
        : FILE_EXPORT_INPUT) as typeof FILE_EXPORT_INPUT,
      annotations: {
        title: "Export the story",
        readOnlyHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async (asked, ctx) => {
      // As the schema checked them where it takes them, or as an older
      // client may still send them where it does not.
      const format = (asked.format as unknown) === "video" ? "video" : "html";
      const path = typeof asked.path === "string" ? asked.path : undefined;
      const { width, fps, captions } = asked;
      const s = sessions.current;
      if (options.exportStory === undefined) {
        return {
          isError: true,
          content: [text("this VizMode host cannot export a story")],
        };
      }
      // A video takes a while; a client that asked for progress hears
      // of it a second of video at a time.
      const token = ctx.mcpReq._meta?.progressToken;
      const progress =
        token === undefined
          ? undefined
          : (p: VideoProgress) => {
              void ctx.mcpReq
                .notify({
                  method: "notifications/progress",
                  params: {
                    progressToken: token,
                    progress: p.done,
                    total: p.total,
                    message: p.message,
                  },
                })
                .catch(() => undefined);
            };
      try {
        const out = await options.exportStory(
          s,
          format,
          path,
          format === "video"
            ? {
                ...(width === undefined ? {} : { width }),
                ...(fps === undefined ? {} : { fps }),
                ...(captions === undefined ? {} : { captions }),
                ...(progress === undefined ? {} : { progress }),
                signal: ctx.mcpReq.signal,
              }
            : undefined,
        );
        const name =
          s.record.title === undefined
            ? "the story, untitled,"
            : `"${s.record.title}"`;
        // An export narrates nothing: spending voice is the user's
        // choice, made in the player, which says what it costs.
        const silent = unnarratedNote(s.voice().missing);
        if (out.file === undefined) {
          // A host the user reaches only through a browser: the link is
          // the only way to the file, so it is what Claude passes on.
          const what =
            out.video === undefined
              ? `as a standalone web page of ${megabytes(out.bytes)}`
              : `as a video: ${describeVideo(out.video)}`;
          return {
            content: [
              text(
                `ok: made ${name} ${what}. Give the user this link to download it, which works for them while signed in to VizMode: ${out.url ?? "(none)"}${out.video === undefined ? ". The page plays with no server: they can open it from disk or put it on any static host." : ""}${silent}`,
              ),
            ],
          };
        }
        const also =
          out.url === undefined
            ? ""
            : ` While VizMode runs, it also downloads from ${out.url}.`;
        const what =
          out.video === undefined
            ? `as a standalone web page of ${megabytes(out.bytes)} to ${out.file}. It plays with no server: the user can open it from disk or put it on any static host.`
            : `as a video to ${out.file}: ${describeVideo(out.video)}.`;
        return { content: [text(`ok: wrote ${name} ${what}${also}${silent}`)] };
      } catch (err) {
        return {
          isError: true,
          content: [
            text(toModel(err, "exporting the story", sessions.current.host)),
          ],
        };
      }
    },
  );

  server.registerTool(
    PICTURE_TOOL,
    {
      title: "Add a picture",
      description:
        options.webPictures === false ? PICTURE_PRIMER_DATA : PICTURE_PRIMER,
      inputSchema: z.object({
        name: z
          .string()
          .describe(
            'What to call it, as an Image\'s "src" then names it: a word or two joined by dashes, such as "rex".',
          ),
        image: z
          .union([
            z
              .object({
                type: z.string(),
                data: z.string(),
                mimeType: z.string(),
              })
              .loose(),
            z.string(),
          ])
          .describe(
            'The picture: an image another tool returned, {"type": "image", "data": "<base64>", "mimeType": "image/png"}, as it is, or a data: URL, "data:image/png;base64,…". PNG, JPEG, GIF or WebP.',
          ),
      }),
      annotations: {
        title: "Add a picture",
        readOnlyHint: true,
        openWorldHint: false,
      },
    },
    async ({ name, image }) => {
      const s = sessions.current;
      const r = await s.storePicture(name, image);
      if (!r.ok) {
        return { isError: true, content: [text(`error: ${r.error}`)] };
      }
      const e = r.entry;
      const what = `${e.width} by ${e.height} pixels, ${e.type.replace("image/", "").toUpperCase()}, ${kb(e.bytes)}`;
      const done = r.held
        ? `ok: the story holds this picture as "${r.name}" already (${what})`
        : r.replaced
          ? `ok: "${r.name}" now holds this picture (${what}), in place of one no beat showed`
          : `ok: stored "${r.name}" (${what})`;
      return {
        content: [
          text(
            `session: ${s.record.id}\n${done}. Show it with {"use": "Image", "props": {"src": "${r.name}"}}.`,
          ),
        ],
      };
    },
  );
}

/** What is in a video, as an export's result tells it. */
function describeVideo(v: VideoFile): string {
  const s = Math.round(v.duration);
  const length = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  const narration =
    v.voiced === 0
      ? "silent, since no line has narration audio (no speech service), so the captions carry the words"
      : v.voiced < v.lines
        ? `narrated, but ${v.lines - v.voiced} of ${v.lines} lines have no audio and are silent`
        : "narrated";
  const captions =
    v.captions === "soft"
      ? "captions as a track the player can turn on"
      : v.captions === "burn"
        ? "captions drawn into the picture"
        : "no captions";
  return `${length}, ${v.width}×${v.height} at ${v.fps} fps, ${megabytes(v.bytes)}, ${narration}, ${captions}`;
}

function megabytes(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/**
 * scene_get's answer for one beat: its JSON as committed, the text a
 * patch's edits change, without its components, which scene_library
 * reads.
 */
function committedBeat(
  s: Session,
  id: string,
): { isError?: true; content: Content[] } {
  const beats = s.record.beats;
  const shown = s.draftShown(id);
  if (shown !== undefined && shown.committed === undefined) {
    return draftRead(shown);
  }
  // A draft committed is the beat it became.
  const entry = beats.find((b) => b.id === (shown?.committed ?? id));
  if (entry === undefined) {
    const drafts = s
      .drafts()
      .filter((d) => d.committed === undefined)
      .map((d) => d.id);
    const open =
      drafts.length === 0 ? "" : `; the drafts are ${drafts.join(", ")}`;
    return {
      isError: true,
      content: [
        text(
          beats.length === 0
            ? `beat: nothing has been committed yet, so there is no beat "${id}"${open}`
            : `beat: there is no beat or draft "${id}"; the beats are ${beats.map((b) => b.id).join(", ")}${open}`,
        ),
      ],
    };
  }
  const became =
    shown === undefined
      ? ""
      : `Draft ${id} is committed already, as ${entry.id}. `;
  const sent = Object.keys(entry.beat.library ?? {});
  const own = sent.filter((n) => !isDataName(n));
  const data = sent.filter(isDataName).map((n) => n.slice("data:".length));
  const components =
    (own.length === 0
      ? ""
      : ` Its components (${own.join(", ")}) are not part of it: scene_library with a name reads one, and "library" edits change it.`) +
    (data.length === 0
      ? ""
      : ` Nor is its data (${data.join(", ")}): "data" beside "replace" sends it again.`);
  return {
    content: [
      text(
        `${became}${entry.id} as committed, one step per line, steps counted from 1. To change it, send scene_beat "replace": "${entry.id}" with "edits": [{"old", "new"}] to this text.${components}\n\n${beatText(entry.beat)}`,
      ),
    ],
  };
}

/**
 * scene_get's answer for a draft (#220): its JSON as stored, the text
 * the edits beside its id change, then its own components' sources,
 * which no other tool reads, since a draft's components are its own
 * until it commits.
 */
function draftRead(d: DraftShown): { content: Content[] } {
  const names = Object.keys(d.components);
  const how = d.text.startsWith("beats[")
    ? `To change it, send scene_beat {"draft": "${d.id}", "edits": [{"old", "new"}]} to this text, each edit going to the operation that holds it`
    : `To change it, send scene_beat {"draft": "${d.id}", "edits": [{"old", "new"}]} to this text, or {"commit": "${d.id}", "edits": [...]} to commit it changed`;
  const data =
    d.data.length === 0
      ? ""
      : ` Its data (${d.data.join(", ")}) is kept with it, and not shown.`;
  const own =
    names.length === 0
      ? ""
      : ` Its own ${names.length === 1 ? "component follows" : "components follow"} it, ${listed(names)}; "library": {"${names[0]}": {"edits": [...]}} beside its id changes ${names.length === 1 ? "it" : "one"}.`;
  return {
    content: [
      text(
        `draft ${d.label} as stored, one step per line, steps counted from 1; the user has not seen it. ${how}; {"discard": "${d.id}"} drops it.${own}${data}\n\n${d.text}${names.map((n) => `\n\n${n}:\n${d.components[n]}`).join("")}`,
      ),
    ],
  };
}

/** Names as a sentence lists them: "a", "a and b", "a, b and c". */
function listed(names: readonly string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

/**
 * The line stating each of the session's own components (#158's
 * Session.componentStates), where it informs: on errors that name a
 * component, and, `unsettled`, after a draft while any component is
 * carried or was not kept. Undefined everywhere else, so a readout
 * says nothing of components that are simply committed (#157).
 */
function componentsOn(
  s: Session,
  errors: readonly string[],
  unsettled = false,
): string | undefined {
  return (unsettled && s.componentsUnsettled()) ||
    errors.some((e) => s.namesComponent(e))
    ? s.componentStates()
    : undefined;
}

/**
 * Names the components scene_new carried in that the next beat takes,
 * or that a commit took, so a component never joins the library
 * unannounced.
 */
function carriedNote(
  names: readonly string[] | undefined,
  kind: "carried" | "it took",
): string {
  if (names === undefined || names.length === 0) {
    return "";
  }
  const list = names.join(", ");
  const one = names.length === 1;
  return kind === "carried"
    ? ` Carried from the story before: ${list}. The next beat or draft takes ${one ? "it" : "them"} unless it names ${one ? "it" : "them"}, so commit without resending, or send edits.`
    : ` It took ${list} as carried from the story before.`;
}

/**
 * What a picture says of the beats it drew: each one's version, as a
 * commit's answer names it, and a change that came in while it drew.
 */
function drawnLines(drawn: {
  readonly versions?: string;
  readonly changed?: string;
}): string[] {
  return [
    ...(drawn.versions === undefined
      ? []
      : [`versions drawn: ${drawn.versions}.`]),
    ...(drawn.changed === undefined ? [] : [`note: ${drawn.changed}.`]),
  ];
}

/**
 * scene_film's "story": every beat's end in one sheet, and beside it
 * each beat's version and lines, so what a beat says and what it shows
 * are checked together.
 */
async function storySheetAnswer(
  s: Session,
  ask: {
    readonly beat?: string | undefined;
    readonly frames?: number | undefined;
    readonly from?: string | undefined;
    readonly to?: string | undefined;
    readonly cut?: boolean | undefined;
    readonly params?: Record<string, unknown> | undefined;
    readonly large?: boolean | undefined;
  },
): Promise<{ isError?: true; content: Content[] }> {
  const filmOnly = (["frames", "cut", "params"] as const).filter(
    (k) => ask[k] !== undefined,
  );
  if (filmOnly.length > 0) {
    return {
      isError: true,
      content: [
        text(
          `${filmOnly.join(", ")}: "story" draws each beat's end, as committed; ${filmOnly.length === 1 ? "it is" : "they are"} for a film of one beat, without "story"`,
        ),
      ],
    };
  }
  try {
    const sheet = await s.storySheet({
      ...(ask.large === true
        ? { per: STORY_SHEET / 2, columns: 2 }
        : { per: STORY_SHEET }),
      ...(ask.beat === undefined ? {} : { draft: ask.beat }),
      ...(ask.from === undefined ? {} : { from: ask.from }),
      ...(ask.to === undefined ? {} : { to: ask.to }),
    });
    const last = sheet.first + sheet.beats.length - 1;
    const which =
      sheet.count === 1
        ? "its one beat"
        : sheet.beats.length === sheet.count
          ? `all ${sheet.count} beats`
          : `beats ${sheet.first} to ${last} of ${sheet.count}`;
    const head = `${sheet.draft === undefined ? "The story" : `The story as it would stand if draft ${sheet.draft} committed now`}, ${which}, ${sheet.beats.length === 1 ? "at its end" : "each at its end, left to right and top to bottom"}, labeled with its place and id.${sheet.next === undefined ? "" : ` "from": "${sheet.next}" draws the next.`} Each beat's version, the time it was committed, and its lines:`;
    const beats = sheet.beats.map((b, k) =>
      [
        `${sheet.first + k}. ${b.id} ${b.version.startsWith("as ") ? b.version : `of ${b.version}`}${b.opens === undefined ? "" : `, opening scene "${b.opens}"`}`,
        ...(b.lines.length === 0
          ? ["  (no lines)"]
          : b.lines.map((l) => `  ${l.id}: ${l.text}`)),
      ].join("\n"),
    );
    return {
      content: [
        text(
          [
            head,
            ...beats,
            ...(sheet.changed === undefined ? [] : [`note: ${sheet.changed}.`]),
          ].join("\n"),
        ),
        image(sheet.png),
      ],
    };
  } catch (err) {
    return {
      isError: true,
      content: [text(toModel(err, "drawing the story", s.host))],
    };
  }
}

/**
 * What a change set's answer says it did: the operations, the beats it
 * checked again, the story's outline now, and what is left to undo.
 */
function setWhat(set: SetDone, at: string | undefined): string {
  const again =
    set.rechecked.length === 0
      ? ""
      : ` ${set.rechecked.join(", ")} ${set.rechecked.length === 1 ? "was" : "were"} checked again where ${set.rechecked.length === 1 ? "it now goes, and still works" : "they now go, and still work"}.`;
  const left =
    set.undone === true
      ? ` ${set.left === 0 ? "Nothing is left to undo." : `${set.left} more ${set.left === 1 ? "change set" : "change sets"} can be undone, one a call.`}`
      : "";
  return `${set.did}, as one change${at === undefined ? "" : ` at ${at}`}.${again} beats: ${set.beats.length === 0 ? "none" : set.beats.join(", ")}.${left}`;
}

/**
 * What a commit did, as its result opens: "committed b3 at 14:05:40.",
 * the time naming the version pictures draw (versionName).
 */
function committedWhat(
  beat: string,
  replaced:
    | { readonly later: readonly string[]; readonly carried: boolean }
    | undefined,
  at: string | undefined,
): string {
  const when = at === undefined ? "" : ` at ${at}`;
  if (replaced === undefined) {
    return `committed ${beat}${when}.`;
  }
  const later = replaced.later;
  if (later.length === 0) {
    return `replaced ${beat}${when}, which keeps its id.`;
  }
  const one = later.length === 1;
  const which = one
    ? `${later[0]} was checked again after it and still works`
    : `${later.join(", ")} were checked again after it and still work`;
  const carried = replaced.carried
    ? `, and its component changes carry on into ${one ? "it" : "them"}, as if ${beat} had been committed this way`
    : "";
  return `replaced ${beat}${when}, which keeps its id. ${which}${carried}.`;
}

/**
 * The lines that say what failed after a change was stored, which it
 * was: never as a rejection, so it is not sent again.
 */
function faultNote(
  beat: string,
  done: "committed" | "removed" | "stored",
  faults: readonly string[] | undefined,
): string[] {
  if (faults === undefined || faults.length === 0) {
    return [];
  }
  return [
    `note: ${beat} is ${done}, but after that VizMode failed at ${faults.join("; ")}. That is a fault in VizMode, not in the beat: do not send it again. scene_get reads the scene, and scene_feedback reports the fault.`,
  ];
}

/**
 * The answer for a change that was stored when building the answer
 * itself failed: that it was, and nothing else that could fail again.
 */
function afterCommit(
  s: Session,
  beat: string,
  done: "committed" | "removed",
  err: unknown,
): { content: Content[] } {
  recordFault(
    s.host,
    faultLine(`fault in ${s.record.id}: the answer for ${beat}`, err),
  );
  return {
    content: [
      text(
        `ok: ${beat} is ${done}, but its answer could not be built, a fault in VizMode, not in the beat: do not send it again. scene_get reads the scene, and scene_feedback reports the fault.\n\nsession: ${s.record.id}`,
      ),
    ],
  };
}

/**
 * What a readout tells the model where nothing shows the story by
 * itself (ToolOptions.storyLink), before it hands over the link.
 */
const NO_VIEW =
  "This client shows no view of the story, so the user watches it on the story's own page, which opens only for them, signed in to VizMode, and plays each beat as it commits.";

/** The words before the story's link, which ends the line it is on. */
const PAGE_LINK = "The link: ";

const EMPTY_HINT =
  'The scene is empty. If this conversation used VizMode earlier and the server restarted (it starts empty when the app does), reopen that story with scene_open instead of rebuilding it: by the name in the "session: ..." line of an earlier result, a link to it, or words from its title. A story scene_new started is empty until its first beat.';

/** scene_share's title, as a client shows it. */
const SHARE_TITLE = "Share by link";

/** scene_open's title, as a client shows it. */
const OPEN_TITLE = "Open one of your stories";

/**
 * Pointers from errors to the guides that cover what they name: an error
 * about a Connector's props points at the diagrams guide. A rejected
 * first beat points at the manual too, which a model that went straight
 * to scene_beat has not read.
 */
function guideHints(errors: readonly string[], s: Session): string[] {
  const manualHint =
    s.record.beats.length === 0
      ? [
          "guide: the manual, scene_guide with no topic, gives the beat format, every component and how to draw what you are explaining",
        ]
      : [];
  const topics = new Set<string>();
  for (const e of errors) {
    for (const name of e.matchAll(/\b([A-Z][A-Za-z]+)(?=[:(])/g)) {
      const topic = guidePageFor(name[1]!);
      if (topic !== undefined) {
        topics.add(topic);
      }
    }
    // A play step's errors name the step, not a component.
    if (/\(play\b/.test(e)) {
      topics.add("sound");
    }
  }
  // A readout after the story's first names the standard components
  // only by number, so an error naming one that is not there lists
  // them all again.
  // The session's library, version 0, as the manual reads it: a host
  // that evaluates elsewhere has no standard components of its own.
  const unknown = errors.some((e) => /\bunknown component\b/.test(e))
    ? [
        `standard: ${[...s.library(0)]
          .filter(([, c]) => c.aliasOf === undefined)
          .map(([n]) => n)
          .join(", ")}`,
      ]
    : [];
  return [
    ...manualHint,
    ...[...topics].map(
      (t) => `guide: scene_guide {"topic": "${t}"} covers this`,
    ),
    ...unknown,
  ];
}

/**
 * `scene_show`: the view in the conversation, for clients that render
 * MCP Apps. A host makes a view for every call of a tool that declares
 * one, so the view hangs on this tool rather than on scene_beat, and
 * Claude calls it once at the start of each reply that commits beats.
 * The view it opens plays that reply's beats as they commit, so a reply
 * shows as one view however many beats it adds, and each new reply gets
 * a view of its own, where the user is reading.
 */
export function registerShowTool(
  server: McpServer,
  sessions: Sessions,
  appResource: string,
): void {
  server.registerTool(
    "scene_show",
    {
      title: "Show the scene in this reply",
      description: SHOW_PRIMER,
      // The view, under both keys ext-apps' registerAppTool writes: the
      // spec's `ui.resourceUri`, and the flat "ui/resourceUri" that hosts
      // reading the older form still look for (claude.ai's own apps
      // carry both). With only the first, some claude.ai views never
      // mounted though scene_show ran (2026-12-07).
      annotations: {
        title: "Show the scene in this reply",
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: {
        ui: { resourceUri: appResource, visibility: ["model", "app"] },
        "ui/resourceUri": appResource,
      },
    },
    async () => {
      const s = sessions.current;
      const { reply, first } = await s.showReply();
      const from = `b${first + 1}`;
      const note = `the scene shows in this reply's view. Each beat you commit in this reply plays there in order, from ${from}; a beat you replace plays there too. Don't call scene_show again in this reply.`;
      return {
        content: [text(`ok: ${note}\nsession: ${s.record.id}`)],
        structuredContent: {
          ok: true,
          session: s.record.id,
          reply,
          from,
          note,
        },
      };
    },
  );
}

/** The largest piece of an asset one view call returns, in bytes. */
const ASSET_CHUNK = 96 * 1024;

/**
 * One of the viewer's chunks, its fonts or MathJax, by file name, as
 * packages/viewer's scripts/build-chunks.ts names them: a family and a
 * digest of the bytes.
 */
export const CHUNK_FILE = /^[a-z][a-z0-9]*-[0-9a-f]{16}\.(?:js|bin)$/;

/**
 * What a view may ask scene_view_chunk for: one of the viewer's chunks,
 * or an asset version a story draws, by its file in the catalog
 * (scene's ASSET_FILE, "knee/0c2657e8715e4bbd.json"); each named by a
 * digest of its bytes.
 */
export const VIEW_FILE =
  /^(?:[a-z][a-z0-9]*-[0-9a-f]{16}\.(?:js|bin)|[a-z][a-z0-9_]{0,63}\/[0-9a-f]{16}\.json)$/;

/**
 * Where a host reads the viewer's chunks, and the catalog's assets, for
 * its in-chat view (scene_view_chunk), by file name (VIEW_FILE): null
 * for one it does not have.
 */
export type ViewerChunks = (file: string) => Promise<Uint8Array | null>;

/**
 * Chunks gzipped once, by file name, which is their digest and so names
 * the same bytes for good; only a few, as a build has two.
 */
const gzipped = new Map<string, Promise<Uint8Array>>();

async function gzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A chunk's bytes as the view asked for them, or null if the host has none. */
async function chunkBytes(
  chunks: ViewerChunks,
  file: string,
  encoding: "gzip" | "identity",
): Promise<Uint8Array | null> {
  if (encoding === "gzip") {
    const kept = gzipped.get(file);
    if (kept !== undefined) {
      return kept;
    }
  }
  const raw = await chunks(file);
  if (raw === null || encoding === "identity") {
    return raw;
  }
  const made = gzip(new Uint8Array(raw));
  gzipped.set(file, made);
  made.catch(() => gzipped.delete(file));
  while (gzipped.size > 6) {
    gzipped.delete(gzipped.keys().next().value!);
  }
  return made;
}

/**
 * The owner's voice state, short, for a view's stamp: what the player
 * shows of it, so a view looks again when that changes.
 */
/**
 * What an export's answer adds where lines have no narration: an export
 * narrates nothing, so they show captions, and how the user narrates
 * them first. Nothing where every line is narrated.
 */
export function unnarratedNote(missing: number): string {
  if (missing === 0) {
    return "";
  }
  const lines = missing === 1 ? "1 line has" : `${missing} lines have`;
  return ` ${lines} no narration, so ${missing === 1 ? "it shows" : "they show"} captions in it. To narrate ${missing === 1 ? "it" : "them"} first, the user presses "Narrate this story" under the captions button in the player, which says what it costs; then export again.`;
}

function voiceStamp(v: ViewerVoice): string {
  const m = v.minutes;
  const minutes =
    m === undefined
      ? ""
      : `${m.state[0]}${Math.floor(m.left / m.perMinute)}${m.buy ? "b" : ""}`;
  const narrating =
    v.narrating === undefined
      ? ""
      : `n${v.narrating.done}/${v.narrating.total}`;
  const why = Object.entries(v.why)
    .map(([k, n]) => `${k[0]}${n}`)
    .join("");
  return `${v.speaks ? "s" : "q"}${v.missing}${why}c${v.characters}${narrating}${minutes}`;
}

/**
 * Tools only the in-chat view calls, hidden from the model. Through them
 * the view gets everything it plays without any network of its own:
 * hosts like Claude Desktop let a view reach its server only this way.
 *
 * A host may start more than one process of this server and route the
 * view's calls to a different one than the call that committed the turn,
 * so every view tool names its session, and any process serves any
 * session from storage.
 */
export function registerViewTools(
  server: McpServer,
  sessions: Sessions,
  storeFor: (id: string) => SessionStore,
  chunks?: ViewerChunks,
): void {
  const hidden = { ui: { visibility: ["app"] } };
  const storeOf = (id: string): SessionStore =>
    id === sessions.current.record.id
      ? sessions.current.host.store
      : storeFor(id);
  server.registerTool(
    "scene_view_state",
    {
      title: "Read the session",
      description:
        "A session's beats and components. Given the stamp of the state it has, only whether that is still current.",
      inputSchema: z.object({
        session: z.string(),
        known: z.string().optional(),
      }),
      annotations: {
        title: "Read the session",
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: hidden,
    },
    async ({ session: id, known }) => {
      const store = storeOf(id);
      const record =
        id === sessions.current.record.id
          ? sessions.current.record
          : await store.load();
      if (record === null) {
        return { isError: true, content: [text(`no session ${id}`)] };
      }
      // Another session's library, its data read from its store now; the
      // current one's is the session's to give at the moment it is read.
      const theirs =
        id === sessions.current.record.id
          ? undefined
          : await servedFromStore(record.libraries, (key) =>
              store.getAsset(key),
            );
      // A view watching for edits asks often; when nothing changed, the
      // answer is a few bytes rather than the whole session. The viewer
      // settings are in the stamp, so a change in one view reaches the
      // others on their next look. So is the count of replies, so the
      // view of a reply learns its reply is over when the next begins,
      // before any beat of it. So is the owner's voice state, where it
      // is metered, so a view says so when their minutes run low or out,
      // or when the story is being voiced: asked of the host afresh as
      // a view opens, which voices what it can (Session.opened), and as
      // it was last known while it looks.
      const prefs = (await sessions.current.host.prefs?.load()) ?? undefined;
      const own = id === sessions.current.record.id;
      const voice = !own
        ? undefined
        : known === undefined
          ? await sessions.current.opened()
          : sessions.current.voice();
      // The lines on their way are the session's own: a view waits for
      // them, and for no other line without audio. They are in the
      // stamp, so a view learns at its next look that one has failed.
      const stampOf = (
        beats: readonly BeatEntry[],
        speaking: readonly string[],
      ): string =>
        beatsStamp(beats) +
        ` r${record.replies?.length ?? 0}` +
        (speaking.length === 0 ? "" : ` s${speaking.join(",")}`) +
        (prefs === undefined
          ? ""
          : ` c${prefs.captionsOn ? 1 : 0}m${prefs.muted ? 1 : 0}`) +
        (voice === undefined ? "" : ` v${voiceStamp(voice)}`);
      const said = stampOf(
        record.beats,
        own ? sessions.current.speaking() : [],
      );
      if (known === said) {
        return {
          content: [text("ok")],
          structuredContent: { stamp: said, same: true },
        };
      }
      const events = await store.readEvents();
      // The beats and the lines on their way, read again at one moment,
      // after the last wait: a beat committed while the events were read
      // is sent with its lines on their way, never without (#210).
      const beats = [...record.beats];
      const speaking = own ? sessions.current.speaking() : [];
      const stamp = stampOf(beats, speaking);
      const build = sessions.current.host.viewerBuild?.();
      const transport = sharedTransport(events, beats);
      const state = {
        id: record.id,
        beats,
        libraries: theirs ?? sessions.current.servedLibraries(),
        played: playedBeats(events, beats),
        playback: playbackTimes(events, beats),
        replies: replyViews(events, record.replies),
        ...(transport === undefined ? {} : { transport }),
        speech: sessions.current.host.tts !== null,
        ...(speaking.length === 0 ? {} : { speaking }),
        ...(record.title === undefined ? {} : { title: record.title }),
        ...(record.description === undefined
          ? {}
          : { description: record.description }),
        stamp,
        // Not "build", which views made before they could tell what
        // they can't draw take as reason enough to warn; and a view in
        // a conversation is the page from when it was first shown.
        ...(build === undefined ? {} : { viewerBuild: build }),
        ...(prefs === undefined ? {} : { prefs }),
        ...(voice === undefined ? {} : { voice }),
      };
      return { content: [text("ok")], structuredContent: state };
    },
  );
  server.registerTool(
    "scene_view_asset",
    {
      title: "Read stored audio",
      description: "A piece of a session asset, base64.",
      inputSchema: z.object({
        session: z.string(),
        key: z.string(),
        offset: z.number().int().nonnegative().default(0),
      }),
      annotations: {
        title: "Read stored audio",
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: hidden,
    },
    async ({ session: id, key, offset }) => {
      const asset = await storeOf(id).getAsset(key);
      if (asset === null) {
        return { isError: true, content: [text(`no asset ${key}`)] };
      }
      const piece = asset.bytes.subarray(offset, offset + ASSET_CHUNK);
      return {
        content: [text("ok")],
        structuredContent: {
          type: asset.type,
          size: asset.bytes.length,
          offset,
          data: base64(piece),
        },
      };
    },
  );
  if (chunks !== undefined) {
    // The view's fonts and MathJax, which it no longer carries inside
    // itself, for a view that may reach no server (packages/viewer's
    // chat-chunks.ts): gzipped unless it asks otherwise, in pieces of
    // the size an asset comes in, so no answer nears the size a host
    // keeps out of the conversation. A chunk is the same for every
    // story, so the call names no session.
    server.registerTool(
      "scene_view_chunk",
      {
        title: "Read fonts and MathJax",
        description:
          "A piece of the viewer's fonts or MathJax, or of a figure a story draws, base64.",
        inputSchema: z.object({
          file: z.string().regex(VIEW_FILE),
          offset: z.number().int().nonnegative().default(0),
          encoding: z.enum(["gzip", "identity"]).default("gzip"),
        }),
        annotations: {
          title: "Read fonts and MathJax",
          readOnlyHint: true,
          openWorldHint: false,
        },
        _meta: hidden,
      },
      async ({ file, offset, encoding }) => {
        const bytes = await chunkBytes(chunks, file, encoding);
        if (bytes === null) {
          return {
            isError: true,
            content: [
              text(
                `no chunk ${file}: this server has another build of the viewer`,
              ),
            ],
          };
        }
        return {
          content: [text("ok")],
          structuredContent: {
            size: bytes.length,
            offset,
            data: base64(bytes.subarray(offset, offset + ASSET_CHUNK)),
          },
        };
      },
    );
  }
  server.registerTool(
    "scene_view_event",
    {
      title: "Report an interaction",
      description: "Something the user did in the view.",
      inputSchema: z.object({
        session: z.string(),
        kind: z.enum([
          "param",
          "click",
          "play",
          "ended",
          "open",
          "pause",
          "seek",
          "replay",
          "error",
          "prefs",
          "transport",
        ]),
        beat: z.string(),
        param: z.string().optional(),
        value: z.union([z.number(), z.boolean()]).optional(),
        node: z.string().optional(),
        notes: z.string().optional(),
        message: z.string().optional(),
        sound: z.enum(["on", "off"]).optional(),
        captionsOn: z.boolean().optional(),
        muted: z.boolean().optional(),
        reply: z.number().int().nonnegative().optional(),
        t: z.number().nonnegative().optional(),
        end: z.boolean().optional(),
        intent: z.enum(["play", "pause"]).optional(),
        view: z.string().optional(),
      }),
      annotations: {
        title: "Report an interaction",
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: hidden,
    },
    async ({ session: id, ...event }) => {
      if (event.kind === "prefs") {
        await savePrefs(sessions.current.host, event);
        return { content: [text("ok")] };
      }
      await storeOf(id).appendEvent({
        ...cutTexts(stripUndefined(event)),
        at: new Date().toISOString(),
      } as ViewerEvent);
      return { content: [text("ok")] };
    },
  );
  server.registerTool(
    "scene_view_narrate",
    {
      title: "Narrate the story",
      description:
        "The owner asked, from the view, to narrate the story's lines that have none, spending their voice minutes.",
      inputSchema: z.object({ session: z.string() }),
      annotations: {
        title: "Narrate the story",
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: true,
      },
      _meta: hidden,
    },
    ({ session: id }) => {
      // Only the session this server has open is the owner's to voice,
      // and voicing it is the same request however often it is asked.
      if (id !== sessions.current.record.id) {
        return {
          isError: true,
          content: [text(`session ${id} is not open here`)],
        };
      }
      const { voice } = sessions.current.narrateStory();
      return { content: [text("ok")], structuredContent: { voice } };
    },
  );
  server.registerTool(
    "scene_view_report",
    {
      title: "Report diagnostics",
      description: "What the view could and could not do.",
      inputSchema: z.object({
        session: z.string().optional(),
        message: z.string(),
      }),
      annotations: {
        title: "Report diagnostics",
        readOnlyHint: true,
        openWorldHint: false,
      },
      _meta: hidden,
    },
    ({ session: id, message }) => {
      sessions.current.host.log?.(
        `view${id === undefined ? "" : ` ${id.slice(0, 100)}`}: ${message.slice(0, VIEW_TEXT_MAX)}`,
      );
      return { content: [text("ok")] };
    },
  );
}

/** An event with each of its texts cut to VIEW_TEXT_MAX characters. */
function cutTexts<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).map(([k, v]) => [
      k,
      typeof v === "string" ? v.slice(0, VIEW_TEXT_MAX) : v,
    ]),
  ) as T;
}

function stripUndefined<T extends object>(o: T): T {
  return Object.fromEntries(
    Object.entries(o).filter(([, v]) => v !== undefined),
  ) as T;
}

/**
 * Part of a component's source, its lines numbered as an editor numbers
 * them: lines `[from, to]`, or those holding `find` with the line either
 * side. Headed with the component's mark, so a part read now can be told
 * from one read before a change.
 */
export function sourcePart(
  name: string,
  source: string,
  lines: readonly [number, number] | undefined,
  find: string | undefined,
): string {
  const all = source.split("\n");
  const head = `${name} ${sourceHash(source)}, ${all.length} lines`;
  const numbered = (i: number) => `${String(i + 1).padStart(4)}| ${all[i]}`;
  if (lines !== undefined) {
    const from = Math.max(1, Math.min(lines[0], lines[1]));
    const to = Math.min(all.length, Math.max(lines[0], lines[1]));
    if (from > all.length) {
      return `${head}: it has no line ${from}`;
    }
    const shown: string[] = [];
    for (let i = from - 1; i < to; i++) {
      shown.push(numbered(i));
    }
    return `${head}; lines ${from} to ${to}:\n${shown.join("\n")}`;
  }
  const hits = all.flatMap((l, i) => (l.includes(find!) ? [i] : []));
  if (hits.length === 0) {
    return `${head}; no line holds ${JSON.stringify(find)}`;
  }
  const keep = new Set(
    hits
      .flatMap((i) => [i - 1, i, i + 1])
      .filter((i) => i >= 0 && i < all.length),
  );
  const out: string[] = [];
  let last = -2;
  for (const i of [...keep].sort((a, b) => a - b)) {
    if (i > last + 1 && out.length > 0) {
      out.push("    …");
    }
    out.push(numbered(i));
    last = i;
  }
  return `${head}; ${hits.length} ${hits.length === 1 ? "line holds" : "lines hold"} ${JSON.stringify(find)}:\n${out.join("\n")}`;
}
